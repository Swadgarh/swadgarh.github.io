// SwadGarh Storefront App (classic script — works seamlessly over http:// and file://)
(function () {
  const {
    PRODUCTS,
    CRAFT_PILLARS,
    SIZES,
    COMBO_DISCOUNT_RATE,
    FREE_SHIP_THRESHOLD,
  } = window.SwadGarh.data;
  const {
    state,
    reloadFromStorage,
    getLastStorageError,
    saveBag,
    saveOrders,
    saveReviews,
    computeBagTotals,
    getPriceInfo,
    validateCoupon,
    buildUpiLink,
    formatINR,
    normalizePhone,
    formatNowStamp,
    nextOrderId,
    escapeHTML,
    verifyAdminLogin,
    isAdminAuthed,
    setAdminAuthed,
  } = window.SwadGarh.store;
  const { initAdmin } = window.SwadGarh.admin;

  let toastTimer;
  function showToast(msg) {
    const toast = document.getElementById('toast');
    document.getElementById('toastText').textContent = msg;
    toast.classList.remove('opacity-0', 'translate-y-3');
    toast.classList.add('opacity-100', 'translate-y-0');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-3');
      toast.classList.remove('opacity-100', 'translate-y-0');
    }, 2600);
  }

  function warnIfQuota(ok) {
    if (!ok) {
      const err = getLastStorageError();
      if (err) showToast(err);
    }
    return ok;
  }

  function isInStock(productId) {
    return state.stockMap[productId] !== false;
  }

  function addToBag(productId, size = '200g', customItem = null) {
    if (customItem) {
      if (Array.isArray(customItem.productIds)) {
        const oos = customItem.productIds.filter(id => !isInStock(id));
        if (oos.length) {
          const names = oos.map(id => PRODUCTS.find(p => p.id === id)?.name || id).join(', ');
          showToast(`Out of stock: ${names}`);
          return false;
        }
      }
      const existing = state.bag.find(i => i.key === customItem.key);
      if (existing) existing.qty += 1;
      else state.bag.push({ ...customItem, qty: 1 });
      warnIfQuota(saveBag());
      renderBag();
      showToast(`Added ${customItem.name} to bag`);
      return true;
    }

    const prod = PRODUCTS.find(p => p.id === productId);
    if (!prod) return false;
    if (!isInStock(prod.id)) {
      showToast(`${prod.name} is temporarily out of stock`);
      return false;
    }
    const key = `${prod.id}_${size}`;
    const livePrice = getPriceInfo(prod.id, size).price;
    const existing = state.bag.find(i => i.key === key);
    if (existing) {
      existing.qty += 1;
      existing.price = livePrice;
    } else {
      state.bag.push({
        key,
        id: prod.id,
        name: prod.name,
        size,
        price: livePrice,
        img: prod.img,
        qty: 1,
      });
    }
    warnIfQuota(saveBag());
    renderBag();
    showToast(`Added ${prod.name} (${size}) to bag`);
    return true;
  }

  function renderHeroPriceCTA() {
    const orig = PRODUCTS.reduce((sum, p) => sum + getPriceInfo(p.id, '200g').price, 0);
    const price = Math.round(orig * (1 - COMBO_DISCOUNT_RATE));
    const btn = document.getElementById('heroShopAllBtn');
    const span = btn && btn.querySelector('span');
    if (span) span.textContent = `Add 4-Pack Box · ${formatINR(price)}`;
  }

  function addAll4BoxToBag() {
    const productIds = PRODUCTS.map(p => p.id);
    const orig = PRODUCTS.reduce((sum, p) => sum + getPriceInfo(p.id, '200g').price, 0);
    const price = Math.round(orig * (1 - COMBO_DISCOUNT_RATE));
    const added = addToBag(null, null, {
      key: 'combo_thethari_khurmi_saloni_arsa',
      name: 'SwadGarh 4-Pack Box',
      size: 'Thethari + Khurmi + Saloni + Arsa (200g each)',
      price,
      productIds,
      img: './images/craft.jpg',
    });
    if (added) openBag();
  }

  // ---------- STICKY MOBILE BAR SYNC ----------
  function renderStickyBar() {
    const bar = document.getElementById('mobileStickyBar');
    if (!bar) return;
    const btn = document.getElementById('stickyQuickAddBtn');
    const titleEl = bar.querySelector('p.font-bold');
    const subEl = bar.querySelector('p.text-\\[11px\\]');
    const firstAvailable = PRODUCTS.find(p => isInStock(p.id));
    if (firstAvailable) {
      const pInfo = getPriceInfo(firstAvailable.id, '200g');
      bar.dataset.productId = firstAvailable.id;
      if (titleEl) titleEl.textContent = `${firstAvailable.name} · 200g`;
      if (subEl) subEl.textContent = `${formatINR(pInfo.price)}${pInfo.hasOffer ? ` (${pInfo.discountPct}% OFF)` : ''} • Free shipping ₹${FREE_SHIP_THRESHOLD}+`;
      btn.disabled = false;
      btn.classList.remove('opacity-50', 'cursor-not-allowed');
      btn.innerHTML = `<i data-lucide="plus" class="w-3.5 h-3.5"></i> Add Jar`;
    } else {
      bar.dataset.productId = '';
      if (titleEl) titleEl.textContent = 'Currently Out of Stock';
      if (subEl) subEl.textContent = 'Check back soon for fresh batches';
      btn.disabled = true;
      btn.classList.add('opacity-50', 'cursor-not-allowed');
      btn.textContent = 'Out of Stock';
    }
  }

  // ---------- SPOTLIGHT (NO meters!) ----------
  let spotlightFadeTimer = null;
  function renderSpotlight() {
    const tabsEl = document.getElementById('spotlightTabs');
    tabsEl.innerHTML = PRODUCTS.map(p => {
      const active = p.id === state.activeSpotlightId;
      return `<button type="button" data-spot-id="${p.id}" class="shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
        active ? 'bg-cream text-espresso shadow-sm' : 'text-stone-300 hover:text-white'
      }">${escapeHTML(p.name)}</button>`;
    }).join('');

    tabsEl.querySelectorAll('[data-spot-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeSpotlightId = btn.dataset.spotId;
        renderSpotlight();
      });
    });

    const prod = PRODUCTS.find(p => p.id === state.activeSpotlightId) || PRODUCTS[0];
    const imgEl = document.getElementById('spotlightImg');
    if (imgEl.getAttribute('src') !== prod.img) {
      clearTimeout(spotlightFadeTimer);
      imgEl.style.opacity = '0.35';
      spotlightFadeTimer = setTimeout(() => {
        imgEl.src = prod.img;
        imgEl.alt = prod.name;
        imgEl.style.opacity = '1';
      }, 110);
    }

    document.getElementById('spotlightBadge').textContent = prod.badge;
    document.getElementById('spotlightSubtitle').textContent = prod.subtitle;
    document.getElementById('spotlightTitle').textContent = prod.name;
    document.getElementById('spotlightDesc').textContent = prod.desc;
    document.getElementById('spotlightPairing').textContent = prod.pairing;
    document.getElementById('spotlightShelf').textContent = prod.shelfLife;
    document.getElementById('spotlightHealth').textContent = prod.healthTag;

    const sizeGroup = document.getElementById('spotlightSizeGroup');
    sizeGroup.innerHTML = SIZES.map(sz => {
      const active = sz === state.activeSpotlightSize;
      const info = getPriceInfo(prod.id, sz);
      return `<button type="button" data-spot-size="${sz}" class="py-2.5 px-3 rounded-xl border text-center transition-all cursor-pointer ${
        active
          ? 'border-saffron bg-saffron/20 text-white font-bold'
          : 'border-white/15 bg-white/5 text-stone-300 hover:border-white/40'
      }">
        <span class="block text-xs">${sz}</span>
        <span class="block text-[11px] opacity-90">${formatINR(info.price)}${info.hasOffer ? ` <s class="opacity-60 font-normal">${formatINR(info.mrp)}</s>` : ''}</span>
      </button>`;
    }).join('');

    sizeGroup.querySelectorAll('[data-spot-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeSpotlightSize = btn.dataset.spotSize;
        renderSpotlight();
      });
    });

    const spotInfo = getPriceInfo(prod.id, state.activeSpotlightSize);
    document.getElementById('spotlightPrice').innerHTML = spotInfo.hasOffer
      ? `${formatINR(spotInfo.price)} <span class="text-base font-sans text-stone-400 line-through font-normal ml-1.5">${formatINR(spotInfo.mrp)}</span> <span class="inline-block align-middle text-[11px] font-sans font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 ml-1">${spotInfo.discountPct}% OFF</span>`
      : formatINR(spotInfo.price);

    const addBtn = document.getElementById('spotlightAddBtn');
    const inStock = isInStock(prod.id);
    addBtn.disabled = !inStock;
    addBtn.classList.toggle('opacity-50', !inStock);
    addBtn.classList.toggle('cursor-not-allowed', !inStock);
    addBtn.innerHTML = inStock
      ? `<i data-lucide="shopping-bag" class="w-4 h-4"></i><span>Add to Bag</span>`
      : `<span>Out of Stock</span>`;
    if (window.lucide) window.lucide.createIcons();
  }

  // ---------- COLLECTION SKU GRID ----------
  function renderSkuGrid() {
    const grid = document.getElementById('skuGrid');
    const list = PRODUCTS.filter(p => state.activeFilter === 'all' || p.category === state.activeFilter);

    grid.innerHTML = list
      .map(p => {
        const sz = state.cardSizes[p.id] || '200g';
        const inStock = isInStock(p.id);
        return `<article class="sku-card rounded-[24px] bg-white border border-stone-200/90 overflow-hidden flex flex-col">
          <div class="relative aspect-[4/3] overflow-hidden bg-sand cursor-pointer" role="button" tabindex="0" aria-label="View ${escapeHTML(p.name)}" data-qv-open="${p.id}">
            <img src="${p.img}" alt="${escapeHTML(p.name)}" class="sku-img w-full h-full object-cover" />
            <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold text-white shadow-sm" style="background-color:${p.accent}">${escapeHTML(p.badge)}</span>
            ${!inStock ? `<span class="absolute inset-0 bg-black/45 flex items-center justify-center text-white text-xs font-bold uppercase tracking-widest">Out of Stock</span>` : ''}
          </div>
          <div class="p-5 flex flex-col flex-1 gap-4">
            <div>
              <div class="flex items-start justify-between gap-2">
                <h3 class="font-display text-xl font-semibold text-[#1B1613]">${escapeHTML(p.name)}</h3>
                <span class="veg-mark mt-1.5" aria-hidden="true"></span>
              </div>
              <p class="text-xs font-semibold mt-0.5" style="color:${p.accent}">${escapeHTML(p.taste)}</p>
              <p class="text-xs text-[#6B5D54] mt-2 leading-relaxed line-clamp-2">${escapeHTML(p.desc)}</p>
            </div>

            <div class="flex items-center gap-1.5">
              ${SIZES.map(opt => {
                const active = opt === sz;
                return `<button type="button" data-card-size="${p.id}:${opt}" class="flex-1 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-espresso text-cream border-espresso'
                    : 'bg-cream/60 text-[#4A3E36] border-stone-200 hover:border-stone-400'
                }">${opt}</button>`;
              }).join('')}
            </div>

            <div class="mt-auto pt-3 border-t border-stone-200/70 flex items-center justify-between gap-2">
              <div>
                ${(() => {
                  const info = getPriceInfo(p.id, sz);
                  return `<p class="text-[10px] uppercase tracking-wider text-[#6B5D54]">${sz} Jar ${info.hasOffer ? `<span class="text-emerald-700 font-bold ml-1">${info.discountPct}% OFF</span>` : ''}</p>
                  <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span class="font-display text-xl font-semibold text-[#1B1613]">${formatINR(info.price)}</span>
                    ${info.hasOffer ? `<span class="text-xs text-[#8A7B71] line-through">${formatINR(info.mrp)}</span>` : ''}
                  </div>`;
                })()}
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" data-qv-open="${p.id}" class="p-2.5 rounded-full border border-stone-300 hover:bg-sand text-[#3C312B] cursor-pointer" aria-label="View ${escapeHTML(p.name)} details">
                  <i data-lucide="eye" class="w-4 h-4"></i>
                </button>
                <button type="button" data-card-add="${p.id}" ${!inStock ? 'disabled' : ''} class="px-4 py-2.5 rounded-full text-xs font-bold text-white cursor-pointer transition-colors whitespace-nowrap ${
                  inStock ? 'bg-terracotta hover:bg-terracottaDark' : 'bg-stone-300 cursor-not-allowed'
                }">${inStock ? 'Add' : 'Out of Stock'}</button>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join('');

    grid.querySelectorAll('[data-card-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [id, sz] = btn.dataset.cardSize.split(':');
        state.cardSizes[id] = sz;
        renderSkuGrid();
      });
    });

    grid.querySelectorAll('[data-card-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cardAdd;
        addToBag(id, state.cardSizes[id] || '200g');
      });
    });

    grid.querySelectorAll('[data-qv-open]').forEach(el => {
      el.addEventListener('click', () => openQuickView(el.dataset.qvOpen));
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openQuickView(el.dataset.qvOpen);
        }
      });
    });

    if (window.lucide) window.lucide.createIcons();
  }

  // ---------- CRAFT PILLARS ----------
  function renderCraftPillars() {
    const el = document.getElementById('craftPillars');
    el.innerHTML = CRAFT_PILLARS.map(
      item => `<div class="flex gap-4 p-4 rounded-2xl bg-cream border border-stone-200/80">
        <div class="w-11 h-11 rounded-xl bg-terracotta/10 text-terracotta flex items-center justify-center shrink-0">
          <i data-lucide="${item.icon}" class="w-5 h-5"></i>
        </div>
        <div>
          <p class="font-display text-lg font-semibold text-[#1B1613]">
            <span class="text-xs font-sans font-bold text-[#9F6612] mr-1.5">${item.number}</span>
            ${escapeHTML(item.title)}
          </p>
          <p class="text-sm text-[#564A42] leading-relaxed mt-1">${escapeHTML(item.desc)}</p>
        </div>
      </div>`
    ).join('');
  }

  // ---------- BUILD YOUR BOX (COMBO BUILDER) ----------
  function renderComboBuilder() {
    // Drop out-of-stock products from active combo selection
    PRODUCTS.forEach(p => {
      if (!isInStock(p.id)) state.comboSelection.delete(p.id);
    });

    const optionsEl = document.getElementById('comboOptions');
    optionsEl.innerHTML = PRODUCTS.map(p => {
      const inStock = isInStock(p.id);
      const selected = inStock && state.comboSelection.has(p.id);
      return `<button type="button" data-combo-id="${p.id}" ${!inStock ? 'disabled' : ''} class="text-left p-3.5 rounded-2xl border transition-all flex items-center gap-3 ${
        !inStock
          ? 'border-white/10 bg-white/5 text-stone-500 opacity-55 cursor-not-allowed'
          : selected
          ? 'border-saffron bg-saffron/15 text-white cursor-pointer'
          : 'border-white/10 bg-white/5 text-stone-300 hover:border-white/30 cursor-pointer'
      }">
        <img src="${p.img}" alt="${escapeHTML(p.name)}" class="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10" />
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold truncate">${escapeHTML(p.name)}</p>
          <p class="text-xs text-stone-400">${inStock ? (() => {
            const info = getPriceInfo(p.id, '200g');
            return `200g • ${formatINR(info.price)}${info.hasOffer ? ` <s class="opacity-65">${formatINR(info.mrp)}</s>` : ''}`;
          })() : 'Out of Stock'}</p>
        </div>
        <span class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
          selected ? 'bg-saffron text-espresso' : 'border border-white/30 text-transparent'
        }">✓</span>
      </button>`;
    }).join('');

    optionsEl.querySelectorAll('[data-combo-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.comboId;
        if (!isInStock(id)) return;
        if (state.comboSelection.has(id)) state.comboSelection.delete(id);
        else state.comboSelection.add(id);
        renderComboBuilder();
      });
    });

    const selectedProducts = PRODUCTS.filter(p => state.comboSelection.has(p.id) && isInStock(p.id));
    const count = selectedProducts.length;
    const origTotal = selectedProducts.reduce((sum, p) => sum + getPriceInfo(p.id, '200g').price, 0);
    const eligible = count >= 2;
    const finalTotal = eligible ? Math.round(origTotal * (1 - COMBO_DISCOUNT_RATE)) : origTotal;

    document.getElementById('comboSelectedCount').textContent = `${count} selected`;
    document.getElementById('comboFinalPrice').textContent = formatINR(finalTotal);
    const origEl = document.getElementById('comboOriginalPrice');
    origEl.textContent = formatINR(origTotal);
    origEl.classList.toggle('hidden', !eligible);
    document.getElementById('comboSavingsLabel').textContent =
      count === 0
        ? 'Select at least 2 jars to save 15%'
        : eligible
        ? `You save ${formatINR(origTotal - finalTotal)} (15% bundle discount)`
        : 'Add 1 more jar to unlock 15% off';

    const strip = document.getElementById('comboPreviewStrip');
    strip.innerHTML = count
      ? selectedProducts
          .map(
            p => `<img src="${p.img}" alt="${escapeHTML(p.name)}" title="${escapeHTML(p.name)}" class="w-12 h-12 rounded-xl object-cover border-2 border-saffron shadow-md" />`
          )
          .join('')
      : `<span class="text-xs text-stone-400">No jars selected yet</span>`;

    const addComboBtn = document.getElementById('addComboBtn');
    addComboBtn.disabled = count === 0;
    addComboBtn.classList.toggle('opacity-50', count === 0);
  }

  // ---------- COMPARISON TABLE ----------
  function renderCompareTable() {
    const rows = [
      { label: 'Taste Profile', key: 'taste' },
      { label: 'Main Base', key: 'mainBase' },
      { label: 'Oil / Sweetener', key: 'sweetenerOrOil' },
      { label: 'Best Paired With', key: 'pairing' },
      { label: 'Shelf Life', key: 'shelfLife' },
      { label: '200g Jar Price', render: p => {
        const info = getPriceInfo(p.id, '200g');
        return info.hasOffer
          ? `<strong class="font-display text-lg text-[#1B1613]">${formatINR(info.price)}</strong> <span class="text-xs text-[#8A7B71] line-through">${formatINR(info.mrp)}</span> <span class="text-[10px] font-bold text-emerald-700">${info.discountPct}% OFF</span>`
          : `<strong class="font-display text-lg text-[#1B1613]">${formatINR(info.price)}</strong>`;
      } },
    ];

    const tbody = document.getElementById('compareTableBody');
    tbody.innerHTML = rows
      .map(
        r => `<tr class="hover:bg-white/70 transition-colors">
          <td class="py-4 px-5 text-xs uppercase tracking-[0.1em] font-bold text-[#5D5149] bg-sand/35">${r.label}</td>
          ${PRODUCTS.map(p => `<td class="py-4 px-5 text-sm text-[#3C312B]">${r.render ? r.render(p) : escapeHTML(p[r.key])}</td>`).join('')}
        </tr>`
      )
      .join('');
  }

  // ---------- REVIEWS ----------
  function renderReviews() {
    const count = state.reviews.length;
    const avgNum = count ? state.reviews.reduce((sum, r) => sum + Number(r.rating), 0) / count : 5;
    const avg = avgNum.toFixed(1);
    const fullStars = Math.round(avgNum);
    const starsEl = document.getElementById('reviewsStars');
    if (starsEl) starsEl.textContent = '★'.repeat(fullStars) + '☆'.repeat(Math.max(0, 5 - fullStars));
    const heroStat = document.getElementById('heroRatingStat');
    if (heroStat) heroStat.textContent = `${avg}/5`;
    document.getElementById('avgRatingText').textContent = `${avg} / 5`;
    document.getElementById('reviewCountText').textContent = `${count} customer ${count === 1 ? 'note' : 'notes'}`;

    document.getElementById('reviewsGrid').innerHTML = state.reviews
      .map(r => {
        const stars = '★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)));
        return `<article class="rounded-[22px] bg-white border border-stone-200/90 p-5 flex flex-col justify-between gap-4 shadow-sm">
          <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-saffron text-sm tracking-wider">${stars}</span>
              <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sand text-[#4A3E36]">${escapeHTML(r.product)}</span>
            </div>
            <p class="text-sm text-[#3C312B] leading-relaxed">“${escapeHTML(r.text)}”</p>
          </div>
          <div class="pt-3 border-t border-stone-200/70 text-xs">
            <p class="font-bold text-[#1B1613]">${escapeHTML(r.name)}</p>
            <p class="text-[#6B5D54]">${escapeHTML(r.city)}</p>
          </div>
        </article>`;
      })
      .join('');
  }

  // ---------- QUICK VIEW MODAL ----------
  function openQuickView(productId) {
    const prod = PRODUCTS.find(p => p.id === productId);
    if (!prod) return;
    state.quickViewId = prod.id;
    state.quickViewSize = '200g';
    renderQuickView();
    document.getElementById('quickViewModal').classList.remove('hidden');
  }

  function renderQuickView() {
    const prod = PRODUCTS.find(p => p.id === state.quickViewId);
    if (!prod) return;
    document.getElementById('qvImg').src = prod.img;
    document.getElementById('qvImg').alt = prod.name;
    document.getElementById('qvTag').textContent = prod.badge;
    document.getElementById('qvTitle').textContent = prod.name;
    document.getElementById('qvSub').textContent = prod.subtitle;
    document.getElementById('qvDesc').textContent = prod.desc;
    document.getElementById('qvIngredients').textContent = prod.ingredients;
    document.getElementById('qvShelf').textContent = prod.shelfLife;
    document.getElementById('qvPairing').textContent = prod.pairing;

    const sizesEl = document.getElementById('qvSizes');
    sizesEl.innerHTML = SIZES.map(sz => {
      const active = sz === state.quickViewSize;
      const info = getPriceInfo(prod.id, sz);
      return `<button type="button" data-qv-size="${sz}" class="py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
        active ? 'bg-espresso text-cream border-espresso' : 'bg-white text-[#4A3E36] border-stone-300'
      }">${sz} • ${formatINR(info.price)}</button>`;
    }).join('');

    sizesEl.querySelectorAll('[data-qv-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.quickViewSize = btn.dataset.qvSize;
        renderQuickView();
      });
    });

    const qvInfo = getPriceInfo(prod.id, state.quickViewSize);
    document.getElementById('qvPrice').innerHTML = qvInfo.hasOffer
      ? `${formatINR(qvInfo.price)} <span class="text-xs font-sans text-[#8A7B71] line-through font-normal ml-1">${formatINR(qvInfo.mrp)}</span> <span class="text-[10px] font-sans font-bold text-emerald-700 ml-1">${qvInfo.discountPct}% OFF</span>`
      : formatINR(qvInfo.price);
    const qvAddBtn = document.getElementById('qvAddBtn');
    const inStock = isInStock(prod.id);
    qvAddBtn.disabled = !inStock;
    qvAddBtn.textContent = inStock ? 'Add to Bag' : 'Out of Stock';
    qvAddBtn.className = inStock
      ? 'px-5 py-2.5 rounded-full bg-terracotta hover:bg-terracottaDark text-white text-xs font-bold cursor-pointer'
      : 'px-5 py-2.5 rounded-full bg-stone-300 text-white text-xs font-bold cursor-not-allowed';
  }

  function closeQuickView() {
    document.getElementById('quickViewModal').classList.add('hidden');
  }

  // ---------- BAG DRAWER ----------
  let bagCloseTimer = null;
  function renderBag() {
    const totals = computeBagTotals();
    document.getElementById('bagCountBadge').textContent = String(totals.itemCount);
    document.getElementById('drawerCountLabel').textContent = `(${totals.itemCount})`;

    const promoFeedback = document.getElementById('promoFeedback');
    const removePromoBtn = document.getElementById('removePromoBtn');
    if (totals.appliedCoupon) {
      removePromoBtn.classList.remove('hidden');
      const note = totals.droppedBelowFreeShip ? ` (Shipping ₹${totals.shipping} added below ₹${FREE_SHIP_THRESHOLD})` : '';
      promoFeedback.textContent = `${totals.appliedCoupon.code} applied — ${totals.appliedCoupon.percent}% off!${note}`;
      promoFeedback.className = 'text-[11px] min-h-[14px] text-forest font-semibold';
    } else if (totals.removedCouponReason) {
      removePromoBtn.classList.add('hidden');
      promoFeedback.textContent = totals.removedCouponReason;
      promoFeedback.className = 'text-[11px] min-h-[14px] text-terracotta font-semibold';
    } else {
      removePromoBtn.classList.add('hidden');
      if (state.bag.length === 0) {
        promoFeedback.textContent = '';
        promoFeedback.className = 'text-[11px] min-h-[14px] text-[#6B5D54]';
      }
    }

    document.getElementById('shippingBar').style.width = `${totals.shipPct}%`;
    document.getElementById('shippingMsg').textContent =
      totals.subtotal === 0
        ? `Add ₹${FREE_SHIP_THRESHOLD} for free Pan-India shipping`
        : totals.remainingForFreeShip === 0
        ? 'Unlocked! Free Pan-India shipping applied.'
        : `Add ${formatINR(totals.remainingForFreeShip)} more for free shipping`;

    const listEl = document.getElementById('bagItemsList');
    if (!state.bag.length) {
      listEl.innerHTML = `<div class="h-full flex flex-col items-center justify-center text-center py-14 space-y-3">
        <div class="w-14 h-14 rounded-full bg-sand flex items-center justify-center text-terracotta">
          <i data-lucide="shopping-bag" class="w-6 h-6"></i>
        </div>
        <p class="font-display text-xl font-semibold">Your bag is empty</p>
        <p class="text-xs text-[#6B5D54] max-w-[220px]">Add freshly packed Thethari, Khurmi, Saloni, or Arsa jars to get started.</p>
        <button id="emptyShopBtn" type="button" class="mt-2 px-5 py-2.5 rounded-full bg-terracotta text-white text-xs font-bold cursor-pointer">Browse Snacks</button>
      </div>`;
      const emptyBtn = listEl.querySelector('#emptyShopBtn');
      if (emptyBtn) {
        emptyBtn.addEventListener('click', () => {
          closeBag();
          document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' });
        });
      }
    } else {
      listEl.innerHTML = state.bag
        .map(
          (item, idx) => `<div class="flex gap-3 p-3 rounded-2xl bg-white border border-stone-200/80">
            <img src="${item.img}" alt="${escapeHTML(item.name)}" class="w-16 h-16 rounded-xl object-cover shrink-0 border border-stone-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-start justify-between gap-2">
                <p class="text-sm font-bold text-[#1B1613] truncate">${escapeHTML(item.name)}</p>
                <button type="button" data-bag-remove="${idx}" class="text-stone-400 hover:text-terracotta cursor-pointer" aria-label="Remove ${escapeHTML(item.name)}">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
              <p class="text-[11px] text-[#6B5D54] truncate">${escapeHTML(item.size)}</p>
              <div class="flex items-center justify-between mt-2">
                <div class="inline-flex items-center border border-stone-300 rounded-full overflow-hidden">
                  <button type="button" data-bag-dec="${idx}" aria-label="Decrease quantity" class="w-6 h-6 flex items-center justify-center text-xs hover:bg-sand cursor-pointer">−</button>
                  <span class="px-2 text-xs font-semibold">${item.qty}</span>
                  <button type="button" data-bag-inc="${idx}" aria-label="Increase quantity" class="w-6 h-6 flex items-center justify-center text-xs hover:bg-sand cursor-pointer">+</button>
                </div>
                <span class="text-sm font-bold text-[#1B1613]">${formatINR(item.price * item.qty)}</span>
              </div>
            </div>
          </div>`
        )
        .join('');

      listEl.querySelectorAll('[data-bag-inc]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.bag[Number(btn.dataset.bagInc)].qty += 1;
          warnIfQuota(saveBag());
          renderBag();
        });
      });
      listEl.querySelectorAll('[data-bag-dec]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.bagDec);
          state.bag[i].qty -= 1;
          if (state.bag[i].qty <= 0) state.bag.splice(i, 1);
          warnIfQuota(saveBag());
          renderBag();
        });
      });
      listEl.querySelectorAll('[data-bag-remove]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.bag.splice(Number(btn.dataset.bagRemove), 1);
          warnIfQuota(saveBag());
          renderBag();
        });
      });
    }

    document.getElementById('bagSubtotal').textContent = formatINR(totals.subtotal);
    const hasDiscount = Boolean(totals.appliedCoupon && totals.discount > 0);
    document.getElementById('bagDiscountRow').classList.toggle('hidden', !hasDiscount);
    if (hasDiscount) {
      document.getElementById('bagDiscountLabel').textContent = `Promo (${totals.appliedCoupon.code} — ${totals.appliedCoupon.percent}%)`;
    }
    document.getElementById('bagDiscount').textContent = `-${formatINR(totals.discount)}`;
    document.getElementById('bagShipping').textContent = totals.subtotal === 0 ? '₹0' : totals.shipping === 0 ? 'FREE' : formatINR(totals.shipping);
    document.getElementById('bagTotal').textContent = formatINR(totals.total);

    if (window.lucide) window.lucide.createIcons();
  }

  function openBag() {
    clearTimeout(bagCloseTimer);
    const wrap = document.getElementById('bagDrawerWrap');
    const backdrop = document.getElementById('bagBackdrop');
    const panel = document.getElementById('bagPanel');
    wrap.classList.remove('hidden');
    requestAnimationFrame(() => {
      backdrop.classList.remove('opacity-0');
      panel.classList.remove('translate-x-full');
    });
  }

  function closeBag() {
    clearTimeout(bagCloseTimer);
    const wrap = document.getElementById('bagDrawerWrap');
    const backdrop = document.getElementById('bagBackdrop');
    const panel = document.getElementById('bagPanel');
    backdrop.classList.add('opacity-0');
    panel.classList.add('translate-x-full');
    bagCloseTimer = setTimeout(() => wrap.classList.add('hidden'), 320);
  }

  // ---------- WHATSAPP (Proper full encodeURIComponent) ----------
  function openWhatsAppOrder(fromBag = false) {
    const phone = '91' + state.whatsappNumber.replace(/[^0-9]/g, '').slice(-10);
    let msg = 'Namaste SwadGarh! I saw your Chhattisgarhi snacks (Thethari, Khurmi, Saloni, Arsa) and want to order.';
    if (fromBag && state.bag.length > 0) {
      const totals = computeBagTotals();
      const lines = state.bag.map(
        (item, idx) => `${idx + 1}. ${item.name} (${item.size}) x ${item.qty} = ₹${item.price * item.qty}`
      );
      msg = 'Namaste SwadGarh! I would like to place an order from swadgarh.in:\n\n';
      msg += lines.join('\n');
      msg += `\n\nSubtotal: ₹${totals.subtotal}`;
      if (totals.appliedCoupon && totals.discount > 0) {
        msg += `\nCoupon (${totals.appliedCoupon.code} - ${totals.appliedCoupon.percent}% off): -₹${totals.discount}`;
      }
      msg += `\nShipping: ${totals.shipping === 0 ? 'FREE' : '₹' + totals.shipping}`;
      msg += `\nEstimated Total: ₹${totals.total}\n\nPlease confirm delivery timeline and payment details.`;
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    showToast(fromBag ? 'Opening WhatsApp with your bag...' : 'Opening WhatsApp chat...');
  }

  // ---------- ANNOUNCEMENT & FSSAI ----------
  function renderAnnouncement() {
    const bar = document.getElementById('announcementBar');
    if (!bar) return;
    const enabled = state.announcement && state.announcement.enabled !== false;
    const text = state.announcement ? state.announcement.text : '';
    if (!enabled || !text) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    const parts = text.split('•').map(s => s.trim()).filter(Boolean);
    bar.innerHTML = parts
      .map(p => `<span>${escapeHTML(p)}</span>`)
      .join('<span class="mx-2 text-saffron">•</span>');
  }

  function renderFssai() {
    const el = document.getElementById('footerFssai');
    if (!el) return;
    if (state.fssaiNumber) {
      el.textContent = `• FSSAI Lic. No.: ${state.fssaiNumber}`;
      el.classList.remove('hidden');
    } else {
      el.textContent = '';
      el.classList.add('hidden');
    }
  }

  // ---------- VIEW SWITCHING & ADMIN LOGIN GATE ----------
  const adminAPI = initAdmin({
    showToast,
    onStockChange: () => {
      renderSpotlight();
      renderSkuGrid();
      renderComboBuilder();
      renderStickyBar();
    },
    onPricingChange: () => {
      renderHeroPriceCTA();
      renderSpotlight();
      renderSkuGrid();
      renderComboBuilder();
      renderCompareTable();
      renderStickyBar();
      renderBag();
    },
    onAnnouncementChange: () => renderAnnouncement(),
    onFssaiChange: () => renderFssai(),
    onSwitchView: toAdmin => setAdminMode(toAdmin),
  });

  const adminLoginModal = document.getElementById('adminLoginModal');
  const adminLoginForm = document.getElementById('adminLoginForm');
  const adminLoginError = document.getElementById('adminLoginError');
  const loginPassInput = document.getElementById('loginPassword');
  const toggleLoginPassBtn = document.getElementById('toggleLoginPassBtn');

  function openAdminLogin() {
    adminLoginError.classList.add('hidden');
    adminLoginForm.reset();
    loginPassInput.type = 'password';
    toggleLoginPassBtn.innerHTML = `<i data-lucide="eye" class="w-4 h-4"></i>`;
    adminLoginModal.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
    setTimeout(() => document.getElementById('loginUsername')?.focus(), 50);
  }

  function closeAdminLogin() {
    adminLoginModal.classList.add('hidden');
    state.adminMode = false;
    if (window.location.hash === '#/admin') {
      window.location.hash = '#/';
    }
  }

  document.getElementById('closeAdminLoginBtn').addEventListener('click', closeAdminLogin);
  adminLoginModal.addEventListener('click', e => {
    if (e.target === adminLoginModal) closeAdminLogin();
  });
  toggleLoginPassBtn.addEventListener('click', () => {
    const showing = loginPassInput.type === 'text';
    loginPassInput.type = showing ? 'password' : 'text';
    toggleLoginPassBtn.innerHTML = showing
      ? `<i data-lucide="eye" class="w-4 h-4"></i>`
      : `<i data-lucide="eye-off" class="w-4 h-4"></i>`;
    if (window.lucide) window.lucide.createIcons();
  });
  adminLoginForm.addEventListener('submit', e => {
    e.preventDefault();
    const user = document.getElementById('loginUsername').value.trim();
    const pass = loginPassInput.value;
    if (verifyAdminLogin(user, pass)) {
      setAdminAuthed(true);
      adminLoginModal.classList.add('hidden');
      setAdminMode(true);
      showToast('Welcome to SwadGarh Admin');
    } else {
      adminLoginError.textContent = 'Invalid username or password. Please try again.';
      adminLoginError.classList.remove('hidden');
    }
  });

  function setAdminMode(enabled) {
    if (enabled && !isAdminAuthed()) {
      state.adminMode = false;
      openAdminLogin();
      return;
    }
    state.adminMode = enabled;
    document.getElementById('storefrontView').classList.toggle('hidden', enabled);
    document.getElementById('storeHeader').classList.toggle('hidden', enabled);
    document.getElementById('announcementBar').classList.toggle('hidden', enabled || !state.announcement.enabled || !state.announcement.text);
    document.getElementById('adminView').classList.toggle('hidden', !enabled);
    document.getElementById('floatingWaBtn').classList.toggle('hidden', enabled);
    document.getElementById('mobileStickyBar').classList.toggle('hidden', enabled);
    window.location.hash = enabled ? '#/admin' : '#/';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (enabled) adminAPI.renderAdmin();
  }

  // ---------- WIRE UP EVENTS ----------
  document.getElementById('openAdminBtn').addEventListener('click', () => setAdminMode(true));
  document.getElementById('brandHomeLink').addEventListener('click', e => {
    if (state.adminMode) {
      e.preventDefault();
      setAdminMode(false);
    }
  });

  document.getElementById('openBagBtn').addEventListener('click', openBag);
  document.getElementById('closeBagBtn').addEventListener('click', closeBag);
  document.getElementById('bagBackdrop').addEventListener('click', closeBag);

  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  mobileMenuBtn.addEventListener('click', () => {
    const menu = document.getElementById('mobileMenu');
    const isHidden = menu.classList.toggle('hidden');
    mobileMenuBtn.setAttribute('aria-expanded', String(!isHidden));
  });
  document.querySelectorAll('.mobile-nav-link').forEach(a => {
    a.addEventListener('click', () => {
      document.getElementById('mobileMenu').classList.add('hidden');
      mobileMenuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  document.getElementById('heroShopAllBtn').addEventListener('click', addAll4BoxToBag);
  document.getElementById('spotlightAddBtn').addEventListener('click', () => {
    addToBag(state.activeSpotlightId, state.activeSpotlightSize);
  });
  document.getElementById('spotlightQvBtn').addEventListener('click', () => openQuickView(state.activeSpotlightId));

  document.getElementById('stickyQuickAddBtn').addEventListener('click', () => {
    const id = document.getElementById('mobileStickyBar').dataset.productId;
    if (id) addToBag(id, '200g');
  });

  document.querySelectorAll('#collectionFilters .filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeFilter = btn.dataset.filter;
      document.querySelectorAll('#collectionFilters .filter-btn').forEach(b => {
        const active = b.dataset.filter === state.activeFilter;
        b.className = active
          ? 'filter-btn px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all bg-espresso text-cream'
          : 'filter-btn px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all text-[#4A3E36] hover:text-[#1B1613]';
      });
      renderSkuGrid();
    });
  });

  document.getElementById('presetDuoBtn').addEventListener('click', () => {
    state.comboSelection = new Set(['thethari', 'khurmi'].filter(isInStock));
    renderComboBuilder();
  });
  document.getElementById('presetAll4Btn').addEventListener('click', () => {
    state.comboSelection = new Set(PRODUCTS.filter(p => isInStock(p.id)).map(p => p.id));
    renderComboBuilder();
  });
  document.getElementById('addComboBtn').addEventListener('click', () => {
    const selected = PRODUCTS.filter(p => state.comboSelection.has(p.id) && isInStock(p.id));
    if (!selected.length) return;
    const orig = selected.reduce((s, p) => s + getPriceInfo(p.id, '200g').price, 0);
    const price = selected.length >= 2 ? Math.round(orig * (1 - COMBO_DISCOUNT_RATE)) : orig;
    const names = selected.map(p => p.name.split(' ').pop()).join(' + ');
    const added = addToBag(null, null, {
      key: `combo_${selected.map(p => p.id).join('_')}`,
      name: selected.length === 4 ? 'SwadGarh 4-Pack Box' : `Custom ${selected.length}-Jar Box`,
      size: `${names} (200g each)`,
      price,
      productIds: selected.map(p => p.id),
      img: './images/craft.jpg',
    });
    if (added) openBag();
  });

  document.getElementById('closeQvBtn').addEventListener('click', closeQuickView);
  document.getElementById('quickViewModal').addEventListener('click', e => {
    if (e.target.id === 'quickViewModal') closeQuickView();
  });
  document.getElementById('qvAddBtn').addEventListener('click', () => {
    if (addToBag(state.quickViewId, state.quickViewSize)) closeQuickView();
  });

  // Promo code apply & clear
  document.getElementById('promoForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = document.getElementById('promoInput').value.trim().toUpperCase();
    const fb = document.getElementById('promoFeedback');
    const subtotal = state.bag.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
    const result = validateCoupon(code, subtotal);
    if (result.ok) {
      state.appliedCouponCode = result.coupon.code;
      state.promoApplied = true;
      renderBag();
    } else {
      state.appliedCouponCode = null;
      state.promoApplied = false;
      fb.textContent = result.reason;
      fb.className = 'text-[11px] min-h-[14px] text-terracotta font-semibold';
      renderBag();
    }
  });
  document.getElementById('removePromoBtn').addEventListener('click', () => {
    state.appliedCouponCode = null;
    state.promoApplied = false;
    document.getElementById('promoInput').value = '';
    document.getElementById('promoFeedback').textContent = '';
    renderBag();
    showToast('Coupon removed');
  });

  // ---------- CHECKOUT, UPI QR, SCREENSHOT UPLOAD & UTR ----------
  const checkoutModal = document.getElementById('checkoutModal');
  const coPayment = document.getElementById('coPayment');
  const coCodOption = document.getElementById('coCodOption');
  const coUpiBox = document.getElementById('coUpiBox');
  const coPhoneInput = document.getElementById('coPhone');
  const coPhoneError = document.getElementById('coPhoneError');
  const coPincodeInput = document.getElementById('coPincode');
  const coPincodeError = document.getElementById('coPincodeError');
  const coUtrInput = document.getElementById('coUtr');
  const coUtrError = document.getElementById('coUtrError');
  const coQrImg = document.getElementById('coUpiQrImg');
  const coQrFallback = document.getElementById('coQrFallback');
  const coScreenshotInput = document.getElementById('coScreenshotInput');
  const coScreenshotBtnText = document.getElementById('coScreenshotBtnText');
  const coScreenshotPreviewWrap = document.getElementById('coScreenshotPreviewWrap');
  const coScreenshotPreview = document.getElementById('coScreenshotPreview');
  const coScreenshotName = document.getElementById('coScreenshotName');
  const coClearScreenshotBtn = document.getElementById('coClearScreenshotBtn');
  let uploadedScreenshotData = null;
  let lastPlacedOrder = null;

  coQrImg.addEventListener('error', () => {
    coQrImg.classList.add('hidden');
    coQrFallback.classList.remove('hidden');
  });
  coQrImg.addEventListener('load', () => {
    coQrImg.classList.remove('hidden');
    coQrFallback.classList.add('hidden');
  });

  function compressImageFile(file, maxWidth = 560, quality = 0.58) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          // White backdrop so transparent PNGs never turn black
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function clearScreenshot() {
    uploadedScreenshotData = null;
    if (coScreenshotInput) coScreenshotInput.value = '';
    if (coScreenshotPreview) coScreenshotPreview.src = '';
    if (coScreenshotPreviewWrap) coScreenshotPreviewWrap.classList.add('hidden');
    if (coScreenshotBtnText) coScreenshotBtnText.textContent = 'Choose Payment Screenshot';
  }

  coScreenshotInput.addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      clearScreenshot();
      return;
    }
    const looksLikeImage = (file.type && file.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(file.name);
    if (!looksLikeImage) {
      showToast('Please select an image screenshot (JPG/PNG)');
      clearScreenshot();
      return;
    }
    try {
      uploadedScreenshotData = await compressImageFile(file);
      coScreenshotPreview.src = uploadedScreenshotData;
      coScreenshotName.textContent = `${file.name} attached`;
      coScreenshotBtnText.textContent = 'Change Screenshot';
      coScreenshotPreviewWrap.classList.remove('hidden');
      coUtrError.classList.add('hidden');
      showToast('Payment screenshot attached');
    } catch {
      showToast('Format unsupported (e.g. HEIC). Try JPG/PNG or enter UTR.');
      clearScreenshot();
    }
  });
  coClearScreenshotBtn.addEventListener('click', clearScreenshot);

  function syncCodOption() {
    const codAllowed = state.codEnabled !== false;
    const isAttached = coCodOption.parentNode === coPayment;
    if (codAllowed && !isAttached) coPayment.appendChild(coCodOption);
    if (!codAllowed && isAttached) coPayment.removeChild(coCodOption);
    document.getElementById('coCodPausedNote').classList.toggle('hidden', codAllowed);
    if (!codAllowed) coPayment.value = 'UPI';
  }

  function updateCheckoutUpi() {
    syncCodOption();
    const totals = computeBagTotals();
    const isUpi = coPayment.value === 'UPI';
    coUpiBox.classList.toggle('hidden', !isUpi);
    coUtrError.classList.add('hidden');
    coPhoneError.classList.add('hidden');
    coPincodeError.classList.add('hidden');
    document.getElementById('coUpiAmount').textContent = formatINR(totals.total);
    document.getElementById('coUpiIdText').textContent = state.upi.id;
    const upiUrl = buildUpiLink(totals.total, 'SwadGarh Snack Order');
    document.getElementById('coUpiAppLink').href = upiUrl;
    coQrFallback.classList.add('hidden');
    coQrImg.classList.remove('hidden');
    coQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(upiUrl)}`;
    document.getElementById('coTotalBtn').textContent = isUpi
      ? `Submit Payment & Place Order • ${formatINR(totals.total)}`
      : `Place COD Order • ${formatINR(totals.total)}`;
  }

  coPayment.addEventListener('change', updateCheckoutUpi);
  coUtrInput.addEventListener('input', () => coUtrError.classList.add('hidden'));
  coPhoneInput.addEventListener('input', () => coPhoneError.classList.add('hidden'));
  coPincodeInput.addEventListener('input', () => {
    coPincodeInput.value = coPincodeInput.value.replace(/[^0-9]/g, '').slice(0, 6);
    coPincodeError.classList.add('hidden');
  });
  document.getElementById('coCopyUpiBtn').addEventListener('click', () => {
    const id = state.upi.id;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(id).then(() => showToast(`Copied UPI ID: ${id}`)).catch(() => showToast(`UPI ID: ${id}`));
    } else {
      showToast(`UPI ID: ${id}`);
    }
  });

  document.getElementById('checkoutBtn').addEventListener('click', () => {
    if (!state.bag.length) {
      showToast('Add a snack jar to your bag first');
      return;
    }
    closeBag();
    clearScreenshot();
    coUtrInput.value = '';
    coPayment.value = 'UPI'; // Always open fresh on UPI so QR + Screenshot + UTR are immediately visible
    document.getElementById('checkoutFormWrap').classList.remove('hidden');
    document.getElementById('checkoutSuccessWrap').classList.add('hidden');
    updateCheckoutUpi();
    checkoutModal.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
  });
  document.getElementById('cancelCheckoutBtn').addEventListener('click', () => checkoutModal.classList.add('hidden'));
  document.getElementById('closeCheckoutBtn').addEventListener('click', () => checkoutModal.classList.add('hidden'));

  document.getElementById('sendOrderWaBtn').addEventListener('click', () => {
    if (!lastPlacedOrder) return;
    const phone = '91' + state.whatsappNumber.replace(/[^0-9]/g, '').slice(-10);
    const itemsTxt = lastPlacedOrder.items
      .map((i, idx) => `${idx + 1}. ${i.name} (${i.size}) x ${i.qty} = ₹${i.price * i.qty}`)
      .join('\n');
    const breakdown = [
      `Subtotal: ₹${lastPlacedOrder.subtotal}`,
      lastPlacedOrder.discount > 0 ? `Discount${lastPlacedOrder.couponCode ? ` (${lastPlacedOrder.couponCode})` : ''}: -₹${lastPlacedOrder.discount}` : null,
      `Shipping: ${lastPlacedOrder.shipping === 0 ? 'FREE' : '₹' + lastPlacedOrder.shipping}`,
      `Total: ₹${lastPlacedOrder.total}`,
    ].filter(Boolean).join('\n');
    const screenshotNote = lastPlacedOrder.paymentScreenshot ? '\n(I can also share my payment screenshot here.)' : '';
    const msg = `Namaste SwadGarh! I just placed an order:\n\nOrder ID: ${lastPlacedOrder.id}\nName: ${lastPlacedOrder.customer}\nPhone: ${lastPlacedOrder.phone}\nAddress: ${lastPlacedOrder.address}, ${lastPlacedOrder.city}\nPayment: ${lastPlacedOrder.payment}\n\nItems:\n${itemsTxt}\n\n${breakdown}${screenshotNote}\n\nPlease confirm dispatch!`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  });

  document.getElementById('checkoutForm').addEventListener('submit', e => {
    e.preventDefault();
    const phone = normalizePhone(coPhoneInput.value);
    if (phone.length !== 10) {
      coPhoneError.classList.remove('hidden');
      coPhoneInput.focus();
      showToast('Enter a valid 10-digit phone number');
      return;
    }

    const pincode = coPincodeInput.value.trim();
    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      coPincodeError.classList.remove('hidden');
      coPincodeInput.focus();
      showToast('Enter a valid 6-digit pin code');
      return;
    }

    // Re-check stock before accepting order
    const oosNames = [];
    state.bag.forEach(item => {
      const ids = Array.isArray(item.productIds) ? item.productIds : (item.id ? [item.id] : []);
      ids.forEach(id => {
        if (!isInStock(id)) oosNames.push(PRODUCTS.find(p => p.id === id)?.name || id);
      });
    });
    if (oosNames.length) {
      showToast(`Remove out-of-stock item(s): ${[...new Set(oosNames)].join(', ')}`);
      return;
    }

    const totals = computeBagTotals();
    const isUpi = coPayment.value === 'UPI';
    const utr = (coUtrInput?.value || '').trim().replace(/\s+/g, '');
    const hasScreenshot = Boolean(uploadedScreenshotData);
    const hasValidUtr = /^[A-Za-z0-9_-]{10,36}$/.test(utr);

    if (isUpi && !hasScreenshot && !hasValidUtr) {
      if (!utr) {
        coUtrError.textContent = 'Please upload a payment screenshot OR enter your 12-digit UTR / UPI Transaction ID.';
      } else if (/[^A-Za-z0-9_-]/.test(utr)) {
        coUtrError.textContent = 'Remove spaces or special symbols from the UTR/Txn ID, or upload a screenshot instead.';
      } else {
        coUtrError.textContent = 'UTR / Transaction ID should be 10–36 characters. Check it or upload a screenshot.';
      }
      coUtrError.classList.remove('hidden');
      showToast('Upload screenshot or enter valid UTR first');
      return;
    }

    let paymentLabel = 'COD';
    if (isUpi) {
      if (hasValidUtr && hasScreenshot) paymentLabel = `UPI Pending (UTR: ${utr} + Screenshot)`;
      else if (hasValidUtr) paymentLabel = `UPI Pending (UTR: ${utr})`;
      else paymentLabel = 'UPI Pending (Screenshot Attached)';
    }

    const rawAddress = document.getElementById('coAddress').value.trim();
    const fullAddress = rawAddress.includes(pincode) ? rawAddress : `${rawAddress} - ${pincode}`;
    const order = {
      id: nextOrderId(),
      date: formatNowStamp(),
      customer: document.getElementById('coName').value.trim(),
      phone,
      city: document.getElementById('coCity').value.trim(),
      pincode,
      address: fullAddress,
      channel: 'Website',
      payment: paymentLabel,
      paymentScreenshot: hasScreenshot ? uploadedScreenshotData : null,
      status: 'New',
      items: state.bag.map(i => ({ name: i.name, size: i.size, qty: i.qty, price: i.price })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      couponCode: totals.appliedCoupon ? totals.appliedCoupon.code : null,
      shipping: totals.shipping,
      total: totals.total,
    };
    state.orders.unshift(order);
    const ordersSaved = warnIfQuota(saveOrders());
    if (!ordersSaved && order.paymentScreenshot) {
      // Retry saving without heavy screenshot so the order itself is never lost
      order.paymentScreenshot = null;
      order.payment = hasValidUtr ? `UPI Pending (UTR: ${utr})` : 'UPI Pending (Share Screenshot on WhatsApp)';
      saveOrders();
      showToast('Order saved! Please share screenshot on WhatsApp (browser storage full).');
    }

    lastPlacedOrder = order;
    state.bag = [];
    state.appliedCouponCode = null;
    state.promoApplied = false;
    document.getElementById('promoInput').value = '';
    document.getElementById('promoFeedback').textContent = '';
    saveBag();
    renderBag();
    clearScreenshot();

    document.getElementById('checkoutFormWrap').classList.add('hidden');
    document.getElementById('checkoutSuccessWrap').classList.remove('hidden');
    document.getElementById('checkoutSuccessTitle').textContent = isUpi
      ? 'Order Received — Payment Check Pending'
      : 'COD Order Confirmed!';
    document.getElementById('checkoutSummaryText').textContent = isUpi
      ? `Order ${order.id} (${formatINR(order.total)}) is logged. Tap below to notify us on WhatsApp for faster verification & dispatch!`
      : `Order ${order.id} for ${formatINR(order.total)} (Cash on Delivery) has been logged and queued for fresh batch packing in Raigarh.`;
    e.target.reset();
    if (window.lucide) window.lucide.createIcons();
  });

  // Reviews form
  const reviewFormWrap = document.getElementById('reviewFormWrap');
  document.getElementById('toggleReviewFormBtn').addEventListener('click', () => reviewFormWrap.classList.toggle('hidden'));
  document.getElementById('cancelReviewBtn').addEventListener('click', () => reviewFormWrap.classList.add('hidden'));
  document.getElementById('reviewForm').addEventListener('submit', e => {
    e.preventDefault();
    state.reviews.unshift({
      name: document.getElementById('revName').value.trim(),
      city: document.getElementById('revCity').value.trim(),
      product: document.getElementById('revProduct').value,
      rating: Number(document.getElementById('revRating').value) || 5,
      text: document.getElementById('revText').value.trim(),
    });
    warnIfQuota(saveReviews());
    renderReviews();
    e.target.reset();
    reviewFormWrap.classList.add('hidden');
    showToast('Thank you for your review!');
  });

  document.getElementById('bagWhatsappBtn').addEventListener('click', () => openWhatsAppOrder(true));
  document.getElementById('floatingWaBtn').addEventListener('click', () => openWhatsAppOrder(false));
  document.getElementById('footerWaBtn').addEventListener('click', () => openWhatsAppOrder(false));

  // Escape key closes topmost open modal/drawer
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const lb = document.getElementById('screenshotLightbox');
    if (!lb.classList.contains('hidden')) {
      lb.classList.add('hidden');
      document.getElementById('lightboxImg').src = '';
      return;
    }
    const od = document.getElementById('orderDetailModal');
    if (!od.classList.contains('hidden')) { od.classList.add('hidden'); return; }
    if (!adminLoginModal.classList.contains('hidden')) { closeAdminLogin(); return; }
    const mo = document.getElementById('manualOrderModal');
    if (!mo.classList.contains('hidden')) { mo.classList.add('hidden'); return; }
    if (!checkoutModal.classList.contains('hidden')) { checkoutModal.classList.add('hidden'); return; }
    const qv = document.getElementById('quickViewModal');
    if (!qv.classList.contains('hidden')) { closeQuickView(); return; }
    const bag = document.getElementById('bagDrawerWrap');
    if (!bag.classList.contains('hidden')) closeBag();
  });

  // Cross-tab live sync (Admin tab edits update open Storefront tab automatically)
  window.addEventListener('storage', () => {
    reloadFromStorage();
    renderAnnouncement();
    renderFssai();
    renderHeroPriceCTA();
    renderSpotlight();
    renderSkuGrid();
    renderComboBuilder();
    renderCompareTable();
    renderStickyBar();
    renderReviews();
    renderBag();
    if (state.adminMode) adminAPI.renderAdmin();
  });

  // Initial render (runs immediately whether opened via http:// or file://)
  renderAnnouncement();
  renderFssai();
  renderHeroPriceCTA();
  renderSpotlight();
  renderSkuGrid();
  renderCraftPillars();
  renderComboBuilder();
  renderCompareTable();
  renderReviews();
  renderStickyBar();
  renderBag();
  if (window.location.hash === '#/admin') setAdminMode(true);
  if (window.lucide) window.lucide.createIcons();

  // Safe scroll reveals (never hides content permanently)
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.02, rootMargin: '0px 0px 80px 0px' }
    );
    revealEls.forEach(el => observer.observe(el));
    setTimeout(() => revealEls.forEach(el => el.classList.add('visible')), 900);
  } else {
    revealEls.forEach(el => el.classList.add('visible'));
  }

  // Hero parallax & sticky mobile quick-add bar
  const heroImg = document.getElementById('heroMainImg');
  const stickyBar = document.getElementById('mobileStickyBar');
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      if (heroImg && y < 700) {
        const scale = 1 + y * 0.00014;
        heroImg.style.transform = `translateY(${y * 0.05}px) scale(${scale})`;
      }
      const showSticky = !state.adminMode && y > 420;
      stickyBar.classList.toggle('translate-y-full', !showSticky);
      document.body.classList.toggle('has-sticky-bar', showSticky);
    },
    { passive: true }
  );

  window.addEventListener('hashchange', () => {
    const wantAdmin = window.location.hash === '#/admin';
    if (wantAdmin !== state.adminMode) setAdminMode(wantAdmin);
  });
})();
