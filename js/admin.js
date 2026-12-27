// Admin dashboard module (classic script — works over http:// and file://)
(function () {
  const { PRODUCTS, ORDER_STATUSES, SIZES } = window.SwadGarh.data;
  const {
    state,
    getLastStorageError,
    saveOrders,
    saveStock,
    saveCustomPrices,
    saveStoreOffer,
    getBasePrice,
    getPriceInfo,
    saveAnnouncement,
    saveCoupons,
    getCouponStatus,
    saveWhatsapp,
    saveUpi,
    saveCodEnabled,
    saveFssai,
    formatINR,
    normalizePhone,
    formatNowStamp,
    nextOrderId,
    escapeHTML,
    getAdminCreds,
    updateAdminCreds,
    setAdminAuthed,
  } = window.SwadGarh.store;

  function statusBadgeClass(status) {
    switch (status) {
      case 'New':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Packed':
        return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'Shipped':
        return 'bg-violet-100 text-violet-800 border-violet-200';
      case 'Delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  }

  function safeCsvCell(value) {
    let s = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function initAdmin({ showToast, onStockChange, onPricingChange, onAnnouncementChange, onFssaiChange, onSwitchView }) {
    const ordersTabBtn = document.getElementById('tabOrdersBtn');
    const inventoryTabBtn = document.getElementById('tabInventoryBtn');
    const ordersTab = document.getElementById('adminOrdersTab');
    const inventoryTab = document.getElementById('adminInventoryTab');
    const searchInput = document.getElementById('adminSearchInput');
    const waForm = document.getElementById('waNumberForm');
    const waInput = document.getElementById('waNumberInput');
    const upiForm = document.getElementById('upiForm');
    const upiIdInput = document.getElementById('upiIdInput');
    const upiNameInput = document.getElementById('upiNameInput');
    const fssaiInput = document.getElementById('fssaiInput');
    const codEnabledInput = document.getElementById('codEnabledInput');
    const codStatusLabel = document.getElementById('codStatusLabel');
    const authForm = document.getElementById('adminAuthForm');
    const authUserInput = document.getElementById('authNewUser');
    const authPassInput = document.getElementById('authNewPass');
    const annForm = document.getElementById('announcementForm');
    const annTextInput = document.getElementById('announceTextInput');
    const annEnabledInput = document.getElementById('announceEnabledInput');
    const offerForm = document.getElementById('storeOfferForm');
    const offerEnabledInput = document.getElementById('storeOfferEnabledInput');
    const offerStatusLabel = document.getElementById('storeOfferStatusLabel');
    const offerPercentInput = document.getElementById('storeOfferPercentInput');
    const offerLabelInput = document.getElementById('storeOfferLabelInput');
    const couponForm = document.getElementById('couponForm');
    const exportBtn = document.getElementById('adminExportCsvBtn');
    const addOrderBtn = document.getElementById('adminAddOrderBtn');
    const logoutBtn = document.getElementById('adminLogoutBtn');
    const backBtn = document.getElementById('backToStoreBtn');

    function warnIfQuota(ok) {
      if (!ok) {
        const msg = getLastStorageError();
        if (msg) showToast(msg);
      }
      return ok;
    }

    const moProduct = document.getElementById('moProduct');
    function renderManualProductOptions() {
      moProduct.innerHTML = PRODUCTS.map(p => {
        const info = getPriceInfo(p.id, '200g');
        return `<option value="${p.id}">${escapeHTML(p.name)} (200g • ₹${info.price})</option>`;
      }).join('');
    }
    renderManualProductOptions();

    function syncSettingsInputs() {
      waInput.value = state.whatsappNumber;
      upiIdInput.value = state.upi.id;
      upiNameInput.value = state.upi.name;
      fssaiInput.value = state.fssaiNumber;
      codEnabledInput.checked = state.codEnabled !== false;
      codStatusLabel.textContent = codEnabledInput.checked ? 'COD Enabled' : 'COD Off (UPI Only)';
      authUserInput.value = getAdminCreds().username;
      annTextInput.value = state.announcement.text;
      annEnabledInput.checked = state.announcement.enabled !== false;
      offerEnabledInput.checked = Boolean(state.storeOffer && state.storeOffer.enabled);
      offerPercentInput.value = String((state.storeOffer && state.storeOffer.percent) || 20);
      offerLabelInput.value = (state.storeOffer && state.storeOffer.label) || '';
      offerStatusLabel.textContent = offerEnabledInput.checked
        ? `ON (${state.storeOffer.percent}% OFF)`
        : 'Offer Off';
    }
    syncSettingsInputs();

    function applyOfferChange(enabled) {
      const pct = parseInt(offerPercentInput.value, 10);
      if (enabled && (!Number.isFinite(pct) || pct < 1 || pct > 90)) {
        showToast('Enter a discount between 1% and 90%');
        offerEnabledInput.checked = false;
        return;
      }
      warnIfQuota(saveStoreOffer(enabled, pct || 20, offerLabelInput.value));
      offerStatusLabel.textContent = state.storeOffer.enabled
        ? `ON (${state.storeOffer.percent}% OFF)`
        : 'Offer Off';
      renderManualProductOptions();
      renderInventory();
      if (onPricingChange) onPricingChange();
      showToast(state.storeOffer.enabled ? `Storewide ${state.storeOffer.percent}% OFF activated!` : 'Storewide sale offer turned off');
    }

    offerEnabledInput.addEventListener('change', () => applyOfferChange(offerEnabledInput.checked));
    offerForm.addEventListener('submit', e => {
      e.preventDefault();
      applyOfferChange(offerEnabledInput.checked);
    });

    codEnabledInput.addEventListener('change', () => {
      warnIfQuota(saveCodEnabled(codEnabledInput.checked));
      codStatusLabel.textContent = state.codEnabled ? 'COD Enabled' : 'COD Off (UPI Only)';
      showToast(state.codEnabled ? 'Cash on Delivery enabled' : 'Cash on Delivery turned off (UPI only)');
    });

    upiForm.addEventListener('submit', e => {
      e.preventDefault();
      const id = upiIdInput.value.trim();
      const name = upiNameInput.value.trim() || 'SwadGarh';
      if (!/^[^\s@]+@[^\s@]+$/.test(id)) {
        showToast('Enter a valid UPI ID (e.g. 9827729224@ybl)');
        return;
      }
      warnIfQuota(saveUpi(id, name));
      warnIfQuota(saveFssai(fssaiInput.value));
      if (onFssaiChange) onFssaiChange();
      showToast(`Settings saved (${id})`);
    });

    annForm.addEventListener('submit', e => {
      e.preventDefault();
      warnIfQuota(saveAnnouncement(annEnabledInput.checked, annTextInput.value));
      if (onAnnouncementChange) onAnnouncementChange();
      showToast(state.announcement.enabled ? 'Offer bar updated!' : 'Offer bar hidden');
    });

    annEnabledInput.addEventListener('change', () => {
      warnIfQuota(saveAnnouncement(annEnabledInput.checked, annTextInput.value));
      if (onAnnouncementChange) onAnnouncementChange();
      showToast(state.announcement.enabled ? 'Offer bar shown' : 'Offer bar hidden');
    });

    couponForm.addEventListener('submit', e => {
      e.preventDefault();
      const rawCode = document.getElementById('couponCodeInput').value.trim().toUpperCase();
      const code = rawCode.replace(/[^A-Z0-9_-]/g, '');
      const percent = parseInt(document.getElementById('couponPercentInput').value, 10);
      const days = parseInt(document.getElementById('couponDaysInput').value, 10);
      const minOrder = parseInt(document.getElementById('couponMinOrderInput').value || '0', 10);

      if (!code || code !== rawCode) {
        showToast('Use only letters, numbers, - or _ in coupon code');
        return;
      }
      if (!Number.isFinite(percent) || percent < 1 || percent > 90) {
        showToast('Discount % must be between 1 and 90');
        return;
      }
      if (!Number.isFinite(days) || days < 1 || days > 365) {
        showToast('Validity must be between 1 and 365 days');
        return;
      }
      const existingIdx = state.coupons.findIndex(c => c.code === code);
      if (existingIdx >= 0 && !window.confirm(`Coupon ${code} already exists. Replace it?`)) {
        return;
      }
      const entry = {
        code,
        percent,
        minOrder: Number.isFinite(minOrder) && minOrder > 0 ? minOrder : 0,
        active: true,
        createdAt: Date.now(),
        expiresAt: Date.now() + days * 24 * 60 * 60 * 1000,
      };
      if (existingIdx >= 0) state.coupons[existingIdx] = entry;
      else state.coupons.unshift(entry);
      warnIfQuota(saveCoupons());
      couponForm.reset();
      document.getElementById('couponPercentInput').value = '10';
      document.getElementById('couponDaysInput').value = '7';
      document.getElementById('couponMinOrderInput').value = '0';
      renderCoupons();
      showToast(`Coupon ${code} (${percent}% off) valid for ${days} days!`);
    });

    function setTab(tab) {
      state.adminTab = tab;
      const isOrders = tab === 'orders';
      ordersTab.classList.toggle('hidden', !isOrders);
      inventoryTab.classList.toggle('hidden', isOrders);
      ordersTabBtn.className = isOrders
        ? 'px-5 py-2 rounded-full text-xs font-semibold bg-espresso text-cream cursor-pointer'
        : 'px-5 py-2 rounded-full text-xs font-semibold text-[#4A3E36] hover:text-[#1B1613] cursor-pointer';
      inventoryTabBtn.className = !isOrders
        ? 'px-5 py-2 rounded-full text-xs font-semibold bg-espresso text-cream cursor-pointer'
        : 'px-5 py-2 rounded-full text-xs font-semibold text-[#4A3E36] hover:text-[#1B1613] cursor-pointer';
    }

    ordersTabBtn.addEventListener('click', () => setTab('orders'));
    inventoryTabBtn.addEventListener('click', () => setTab('inventory'));
    backBtn.addEventListener('click', () => onSwitchView(false));
    logoutBtn.addEventListener('click', () => {
      setAdminAuthed(false);
      onSwitchView(false);
      showToast('Admin panel locked');
    });

    authForm.addEventListener('submit', e => {
      e.preventDefault();
      const newUser = authUserInput.value.trim();
      const newPass = authPassInput.value;
      if (!newUser || newPass.length < 4) {
        showToast('Password must be at least 4 characters');
        return;
      }
      warnIfQuota(updateAdminCreds(newUser, newPass));
      authPassInput.value = '';
      showToast(`Admin login updated for "${newUser.toLowerCase()}"`);
    });

    searchInput.addEventListener('input', e => {
      state.adminSearch = e.target.value.trim().toLowerCase();
      renderOrders();
    });

    waForm.addEventListener('submit', e => {
      e.preventDefault();
      const digits = normalizePhone(waInput.value);
      if (digits.length !== 10) {
        showToast('Enter a valid 10-digit WhatsApp number');
        return;
      }
      warnIfQuota(saveWhatsapp(digits));
      waInput.value = digits;
      showToast(`WhatsApp updated to +91 ${digits}`);
    });

    exportBtn.addEventListener('click', () => {
      const header = ['Order ID', 'Date', 'Customer', 'Phone', 'City', 'Address', 'Items', 'Channel', 'Payment', 'Screenshot Attached', 'Status', 'Total'];
      const rows = state.orders.map(o => [
        o.id,
        o.date,
        o.customer,
        o.phone,
        o.city,
        o.address,
        o.items.map(i => `${i.name} (${i.size}) x${i.qty}`).join('; '),
        o.channel,
        o.payment,
        o.paymentScreenshot ? 'Yes' : 'No',
        o.status,
        o.total,
      ]);
      const csv = '\uFEFF' + [header, ...rows].map(row => row.map(safeCsvCell).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'swadgarh-orders.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Exported orders CSV');
    });

    const manualModal = document.getElementById('manualOrderModal');
    addOrderBtn.addEventListener('click', () => manualModal.classList.remove('hidden'));
    document.getElementById('closeManualBtn').addEventListener('click', () => manualModal.classList.add('hidden'));
    manualModal.addEventListener('click', e => {
      if (e.target === manualModal) manualModal.classList.add('hidden');
    });

    document.getElementById('manualOrderForm').addEventListener('submit', e => {
      e.preventDefault();
      const phone = normalizePhone(document.getElementById('moPhone').value);
      if (phone.length !== 10) {
        showToast('Enter a valid 10-digit customer phone number');
        return;
      }
      const prod = PRODUCTS.find(p => p.id === moProduct.value) || PRODUCTS[0];
      const qty = Math.max(1, parseInt(document.getElementById('moQty').value, 10) || 1);
      const unitPrice = getPriceInfo(prod.id, '200g').price;
      const subtotal = unitPrice * qty;
      const newOrder = {
        id: nextOrderId(),
        date: formatNowStamp(),
        customer: document.getElementById('moName').value.trim(),
        phone,
        city: document.getElementById('moCity').value.trim(),
        address: document.getElementById('moAddress').value.trim(),
        channel: document.getElementById('moChannel').value,
        payment: document.getElementById('moPayment').value,
        status: 'New',
        items: [{ name: prod.name, size: '200g', qty, price: unitPrice }],
        subtotal,
        discount: 0,
        shipping: 0,
        total: subtotal,
      };
      state.orders.unshift(newOrder);
      warnIfQuota(saveOrders());
      e.target.reset();
      manualModal.classList.add('hidden');
      renderAdmin();
      showToast(`Added manual order ${newOrder.id}`);
    });

    // Dispatch Slip & In-page Screenshot Lightbox
    const slipModal = document.getElementById('orderDetailModal');
    const lightbox = document.getElementById('screenshotLightbox');
    const lightboxImg = document.getElementById('lightboxImg');
    let currentSlipScreenshot = null;

    document.getElementById('closeOdBtn').addEventListener('click', () => slipModal.classList.add('hidden'));
    document.getElementById('odDoneBtn').addEventListener('click', () => slipModal.classList.add('hidden'));
    document.getElementById('odPrintBtn').addEventListener('click', () => {
      document.body.classList.add('printing-slip');
      const cleanup = () => document.body.classList.remove('printing-slip');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 1200);
    });
    slipModal.addEventListener('click', e => {
      if (e.target === slipModal) slipModal.classList.add('hidden');
    });

    document.getElementById('odScreenshotOpenBtn').addEventListener('click', () => {
      if (!currentSlipScreenshot) return;
      lightboxImg.src = currentSlipScreenshot;
      lightbox.classList.remove('hidden');
    });
    document.getElementById('closeLightboxBtn').addEventListener('click', () => {
      lightbox.classList.add('hidden');
      lightboxImg.src = '';
    });
    lightbox.addEventListener('click', e => {
      if (e.target === lightbox) {
        lightbox.classList.add('hidden');
        lightboxImg.src = '';
      }
    });

    function openSlip(orderId) {
      const o = state.orders.find(ord => ord.id === orderId);
      if (!o) return;
      document.getElementById('odId').textContent = o.id;
      document.getElementById('odDate').textContent = o.date;
      document.getElementById('odSellerPhone').textContent = `WhatsApp: +91 ${state.whatsappNumber}`;
      const fssaiEl = document.getElementById('odSellerFssai');
      if (state.fssaiNumber) {
        fssaiEl.textContent = `FSSAI Lic. No.: ${state.fssaiNumber}`;
        fssaiEl.classList.remove('hidden');
      } else {
        fssaiEl.textContent = '';
        fssaiEl.classList.add('hidden');
      }
      document.getElementById('odCustomer').textContent = o.customer;
      document.getElementById('odPhone').textContent = o.phone;
      document.getElementById('odAddress').textContent = `${o.address}, ${o.city}`;
      document.getElementById('odChannel').textContent = o.channel;
      document.getElementById('odStatus').textContent = o.status;
      document.getElementById('odPayment').textContent = o.payment;

      const itemsSubtotal = Number.isFinite(Number(o.subtotal))
        ? Number(o.subtotal)
        : o.items.reduce((sum, i) => sum + Number(i.price) * Number(i.qty), 0);

      document.getElementById('odItems').innerHTML = o.items
        .map(
          (i, idx) => `<tr>
            <td class="py-2.5 px-2 text-[#6B5D54]">${idx + 1}</td>
            <td class="py-2.5 px-2 font-semibold text-[#1B1613]">${escapeHTML(i.name)}</td>
            <td class="py-2.5 px-2 text-[#564A42]">${escapeHTML(i.size)}</td>
            <td class="py-2.5 px-2 text-center font-semibold">${i.qty}</td>
            <td class="py-2.5 px-2 text-right text-[#564A42]">${formatINR(i.price)}</td>
            <td class="py-2.5 px-2 text-right font-semibold text-[#1B1613]">${formatINR(i.price * i.qty)}</td>
          </tr>`
        )
        .join('');

      document.getElementById('odSubtotal').textContent = formatINR(itemsSubtotal);
      const adjRow = document.getElementById('odAdjustRow');
      if (Number.isFinite(Number(o.discount)) && Number.isFinite(Number(o.shipping))) {
        const parts = [];
        if (o.discount > 0) parts.push(`Discount${o.couponCode ? ` (${o.couponCode})` : ''}: -${formatINR(o.discount)}`);
        if (o.shipping > 0) parts.push(`Shipping: +${formatINR(o.shipping)}`);
        if (parts.length) {
          adjRow.classList.remove('hidden');
          document.getElementById('odAdjustLabel').textContent = o.discount > 0 && o.shipping > 0 ? 'Adjustments' : (o.discount > 0 ? `Discount${o.couponCode ? ` (${o.couponCode})` : ''}` : 'Shipping');
          document.getElementById('odAdjustVal').textContent =
            o.discount > 0 && o.shipping > 0
              ? `-${formatINR(o.discount)} / +${formatINR(o.shipping)}`
              : (o.discount > 0 ? `-${formatINR(o.discount)}` : `+${formatINR(o.shipping)}`);
        } else {
          adjRow.classList.add('hidden');
        }
      } else {
        const diff = Number(o.total) - itemsSubtotal;
        if (diff !== 0) {
          adjRow.classList.remove('hidden');
          document.getElementById('odAdjustLabel').textContent = diff > 0 ? 'Shipping' : 'Coupon Discount';
          document.getElementById('odAdjustVal').textContent = diff > 0 ? `+${formatINR(diff)}` : `-${formatINR(Math.abs(diff))}`;
        } else {
          adjRow.classList.add('hidden');
        }
      }
      document.getElementById('odTotal').textContent = formatINR(o.total);

      const payStr = String(o.payment || '').toLowerCase();
      const notice = document.getElementById('odPayNotice');
      if (payStr.includes('cod')) {
        notice.textContent = `COD — Collect ${formatINR(o.total)} on delivery`;
        notice.className = 'px-3.5 py-2 rounded-lg border-2 border-[#1B1613] bg-amber-50 text-[11px] font-bold uppercase tracking-wide text-[#1B1613]';
      } else if (payStr.includes('pending')) {
        notice.textContent = 'Prepaid UPI — Verify before dispatch';
        notice.className = 'px-3.5 py-2 rounded-lg border border-amber-400 bg-amber-50 text-[11px] font-bold uppercase tracking-wide text-amber-900';
      } else {
        notice.textContent = 'Prepaid — Do not collect cash';
        notice.className = 'px-3.5 py-2 rounded-lg border border-emerald-400 bg-emerald-50 text-[11px] font-bold uppercase tracking-wide text-emerald-900';
      }

      const shotWrap = document.getElementById('odScreenshotWrap');
      const shotImg = document.getElementById('odScreenshotImg');
      if (o.paymentScreenshot) {
        currentSlipScreenshot = o.paymentScreenshot;
        shotImg.src = o.paymentScreenshot;
        shotWrap.classList.remove('hidden');
      } else {
        currentSlipScreenshot = null;
        shotImg.src = '';
        shotWrap.classList.add('hidden');
      }

      slipModal.classList.remove('hidden');
      if (window.lucide) window.lucide.createIcons();
    }

    function renderKPIs() {
      const totalOrders = state.orders.length;
      const verifiedRev = state.orders
        .filter(o => !String(o.payment || '').toLowerCase().includes('pending'))
        .reduce((sum, o) => sum + Number(o.total || 0), 0);
      const pendingOrders = state.orders.filter(o => String(o.payment || '').toLowerCase().includes('pending'));
      const pendingRev = pendingOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const pending = state.orders.filter(o => o.status === 'New' || o.status === 'Packed').length;
      const delivered = state.orders.filter(o => o.status === 'Delivered').length;

      document.getElementById('kpiTotalOrders').textContent = String(totalOrders);
      document.getElementById('kpiRevenue').textContent = formatINR(verifiedRev);
      document.getElementById('kpiRevenueNote').textContent = pendingOrders.length
        ? `+ ${formatINR(pendingRev)} pending verification`
        : 'All payments verified / COD';
      document.getElementById('kpiPending').textContent = String(pending);
      document.getElementById('kpiDelivered').textContent = String(delivered);
    }

    function renderFilters() {
      const container = document.getElementById('adminStatusFilters');
      const statuses = ['all', ...ORDER_STATUSES];
      container.innerHTML = statuses
        .map(s => {
          const active = state.adminStatusFilter === s;
          const label = s === 'all' ? 'All' : s;
          const count = s === 'all' ? state.orders.length : state.orders.filter(o => o.status === s).length;
          return `<button type="button" data-status-filter="${s}" class="px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
            active
              ? 'bg-espresso text-cream border-espresso'
              : 'bg-white text-[#4A3E36] border-stone-300 hover:bg-sand'
          }">${label} (${count})</button>`;
        })
        .join('');
      container.querySelectorAll('[data-status-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.adminStatusFilter = btn.dataset.statusFilter;
          renderFilters();
          renderOrders();
        });
      });
    }

    function renderOrders() {
      const tbody = document.getElementById('adminOrdersBody');
      const filtered = state.orders.filter(o => {
        const matchStatus = state.adminStatusFilter === 'all' || o.status === state.adminStatusFilter;
        const q = state.adminSearch;
        const itemsText = o.items.map(i => `${i.name} ${i.size}`).join(' ').toLowerCase();
        const matchSearch =
          !q ||
          o.id.toLowerCase().includes(q) ||
          o.customer.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          String(o.address || '').toLowerCase().includes(q) ||
          String(o.payment || '').toLowerCase().includes(q) ||
          itemsText.includes(q);
        return matchStatus && matchSearch;
      });

      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="py-10 text-center text-sm text-[#6B5D54]">No matching orders found.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered
        .map(o => {
          const isPendingUpi = String(o.payment || '').toLowerCase().includes('pending');
          return `<tr class="hover:bg-cream/50">
            <td class="py-3.5 px-4">
              <p class="font-bold text-[#1B1613]">${escapeHTML(o.id)}</p>
              <p class="text-[11px] text-[#6B5D54]">${escapeHTML(o.date)}</p>
            </td>
            <td class="py-3.5 px-4">
              <p class="font-semibold text-[#1B1613]">${escapeHTML(o.customer)}</p>
              <p class="text-xs text-[#6B5D54]">${escapeHTML(o.city)} • ${escapeHTML(o.phone)}</p>
            </td>
            <td class="py-3.5 px-4">
              <p class="text-xs font-semibold text-[#3C312B]">${escapeHTML(o.channel)}</p>
              <p class="text-[11px] text-[#6B5D54]">${escapeHTML(o.payment)}</p>
              <div class="flex flex-wrap gap-1 mt-1">
                ${o.paymentScreenshot ? `<span class="inline-block px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold">Screenshot</span>` : ''}
                ${isPendingUpi ? `<button type="button" data-verify-upi="${escapeHTML(o.id)}" class="px-2 py-0.5 rounded-full bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[10px] font-bold cursor-pointer">Mark Paid</button>` : ''}
              </div>
            </td>
            <td class="py-3.5 px-4 text-xs text-[#4A3E36]">
              ${o.items.map(i => `${escapeHTML(i.name)} (${escapeHTML(i.size)}) ×${i.qty}`).join('<br/>')}
            </td>
            <td class="py-3.5 px-4 font-bold text-[#1B1613]">${formatINR(o.total)}</td>
            <td class="py-3.5 px-4">
              <select data-order-status="${escapeHTML(o.id)}" class="px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer ${statusBadgeClass(o.status)}">
                ${ORDER_STATUSES.map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </td>
            <td class="py-3.5 px-4 text-right whitespace-nowrap">
              <button type="button" data-open-slip="${escapeHTML(o.id)}" class="px-3 py-1.5 rounded-full border border-stone-300 hover:bg-sand text-xs font-semibold cursor-pointer">View</button>
              <button type="button" data-del-order="${escapeHTML(o.id)}" aria-label="Delete ${escapeHTML(o.id)}" class="ml-1 px-2.5 py-1.5 rounded-full border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer">Del</button>
            </td>
          </tr>`;
        })
        .join('');

      tbody.querySelectorAll('[data-order-status]').forEach(sel => {
        sel.addEventListener('change', () => {
          const ord = state.orders.find(o => o.id === sel.dataset.orderStatus);
          if (!ord) return;
          ord.status = sel.value;
          warnIfQuota(saveOrders());
          renderKPIs();
          renderFilters();
          renderOrders();
          showToast(`${ord.id} marked ${ord.status}`);
        });
      });

      tbody.querySelectorAll('[data-verify-upi]').forEach(btn => {
        btn.addEventListener('click', () => {
          const ord = state.orders.find(o => o.id === btn.dataset.verifyUpi);
          if (!ord) return;
          ord.payment = String(ord.payment).replace(/UPI Pending/i, 'UPI Paid');
          warnIfQuota(saveOrders());
          renderKPIs();
          renderOrders();
          showToast(`${ord.id} marked UPI Paid`);
        });
      });

      tbody.querySelectorAll('[data-del-order]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delOrder;
          if (!window.confirm(`Delete order ${id}?`)) return;
          state.orders = state.orders.filter(o => o.id !== id);
          warnIfQuota(saveOrders());
          renderAdmin();
          showToast(`Deleted order ${id}`);
        });
      });

      tbody.querySelectorAll('[data-open-slip]').forEach(btn => {
        btn.addEventListener('click', () => openSlip(btn.dataset.openSlip));
      });
    }

    const priceDrafts = {};

    function isPriceCardDirty(id) {
      const draft = priceDrafts[id];
      if (!draft) return false;
      return SIZES.some(sz => {
        if (!Object.prototype.hasOwnProperty.call(draft, sz)) return false;
        const raw = String(draft[sz]).trim();
        const num = Math.round(Number(raw));
        return raw === '' || !Number.isFinite(num) || num !== getBasePrice(id, sz);
      });
    }

    function updateSavePriceBtn(btn, id) {
      if (!btn) return;
      const dirty = isPriceCardDirty(id);
      btn.style.opacity = dirty ? '0.45' : '1';
      btn.dataset.dirty = dirty ? 'true' : 'false';
    }

    function renderInventory() {
      const grid = document.getElementById('adminInventoryGrid');
      grid.innerHTML = PRODUCTS.map(p => {
        const inStock = state.stockMap[p.id] !== false;
        const p200 = getPriceInfo(p.id, '200g');
        const draft = priceDrafts[p.id] || {};
        const dirty = isPriceCardDirty(p.id);
        return `<div class="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-sm">
          <img src="${p.img}" alt="${escapeHTML(p.name)}" class="w-full h-36 object-cover" />
          <div class="p-4 space-y-3">
            <div>
              <p class="font-display text-lg font-semibold">${escapeHTML(p.name)}</p>
              <p class="text-xs text-[#6B5D54]">
                200g Sale Price: <strong class="text-[#1B1613]">${formatINR(p200.price)}</strong>
                ${p200.hasOffer ? `<span class="line-through ml-1 opacity-70">${formatINR(p200.mrp)}</span> <span class="text-emerald-700 font-bold">${p200.discountPct}% OFF</span>` : ''}
              </p>
            </div>
            <div class="grid grid-cols-3 gap-1.5" data-price-group="${p.id}">
              ${SIZES.map(sz => {
                const val = Object.prototype.hasOwnProperty.call(draft, sz) ? draft[sz] : getBasePrice(p.id, sz);
                return `<div>
                  <label class="block text-[10px] font-semibold text-[#6B5D54] mb-0.5">${sz} (₹)</label>
                  <input type="number" min="1" data-price-input="${p.id}:${sz}" value="${escapeHTML(String(val))}" class="w-full px-2 py-1.5 rounded-lg border border-stone-300 bg-cream/40 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-terracotta/40" />
                </div>`;
              }).join('')}
            </div>
            <button type="button" data-save-price="${p.id}" data-dirty="${dirty ? 'true' : 'false'}" style="opacity: ${dirty ? '0.45' : '1'}" class="w-full py-2 rounded-full bg-espresso hover:bg-terracotta text-cream text-xs font-bold cursor-pointer transition-all duration-200">Save Prices</button>
            <button type="button" data-toggle-stock="${p.id}" class="w-full py-2 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              inStock
                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
            }">${inStock ? 'In Stock (Tap to Pause)' : 'Out of Stock (Tap to Enable)'}</button>
          </div>
        </div>`;
      }).join('');

      grid.querySelectorAll('[data-price-input]').forEach(inp => {
        inp.addEventListener('input', () => {
          const [id, sz] = inp.dataset.priceInput.split(':');
          if (!priceDrafts[id]) priceDrafts[id] = {};
          const base = getBasePrice(id, sz);
          const trimmed = inp.value.trim();
          const num = Math.round(Number(trimmed));
          if (trimmed !== '' && Number.isFinite(num) && num === base) {
            delete priceDrafts[id][sz];
            if (!Object.keys(priceDrafts[id]).length) delete priceDrafts[id];
          } else {
            priceDrafts[id][sz] = inp.value;
          }
          updateSavePriceBtn(grid.querySelector(`[data-save-price="${id}"]`), id);
        });
      });

      grid.querySelectorAll('[data-save-price]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.savePrice;
          const updated = {};
          let valid = true;
          SIZES.forEach(sz => {
            const inp = grid.querySelector(`[data-price-input="${id}:${sz}"]`);
            const raw = inp ? inp.value.trim() : '';
            const val = Math.round(Number(raw));
            if (raw === '' || !Number.isFinite(val) || val < 1) valid = false;
            updated[sz] = val;
          });
          if (!valid) {
            showToast('Prices must be positive numbers (₹1+)');
            return;
          }
          const prevCustom = state.customPrices[id];
          state.customPrices[id] = updated;
          const savedOk = warnIfQuota(saveCustomPrices());
          if (!savedOk) {
            if (prevCustom) state.customPrices[id] = prevCustom;
            else delete state.customPrices[id];
            return;
          }
          delete priceDrafts[id];
          renderManualProductOptions();
          renderInventory();
          if (onPricingChange) onPricingChange();
          showToast(`Updated prices for ${PRODUCTS.find(p => p.id === id)?.name}`);
        });
      });

      grid.querySelectorAll('[data-toggle-stock]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.toggleStock;
          state.stockMap[id] = state.stockMap[id] === false;
          warnIfQuota(saveStock());
          renderInventory();
          onStockChange();
          showToast(`Stock updated for ${PRODUCTS.find(p => p.id === id)?.name}`);
        });
      });
    }

    function renderCoupons() {
      const list = document.getElementById('adminCouponsList');
      if (!list) return;
      if (!state.coupons.length) {
        list.innerHTML = `<p class="text-xs text-[#6B5D54] col-span-full">No coupons yet. Create your first code above!</p>`;
        return;
      }
      list.innerHTML = state.coupons
        .map(c => {
          const st = getCouponStatus(c);
          const badgeCls =
            st.key === 'active'
              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
              : st.key === 'paused'
              ? 'bg-amber-100 text-amber-800 border-amber-200'
              : 'bg-rose-100 text-rose-800 border-rose-200';
          const expiryDate = new Date(c.expiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
          const daysNote =
            st.key === 'expired'
              ? `Expired ${expiryDate}`
              : `${st.daysLeft} ${st.daysLeft === 1 ? 'day' : 'days'} left • Till ${expiryDate}`;
          return `<div class="rounded-xl border border-stone-200 bg-cream/60 p-3.5 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <p class="font-bold text-sm tracking-wider text-[#1B1613]">${escapeHTML(c.code)}</p>
                <p class="text-xs font-semibold text-terracotta">${c.percent}% Off ${c.minOrder > 0 ? `• Min ${formatINR(c.minOrder)}` : '• No min order'}</p>
              </div>
              <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeCls}">${st.label}</span>
            </div>
            <p class="text-[11px] text-[#5D5149]">${daysNote}</p>
            <div class="flex flex-wrap gap-1.5 pt-1">
              <button type="button" data-coupon-toggle="${escapeHTML(c.code)}" class="px-2.5 py-1 rounded-full bg-white border border-stone-300 hover:bg-sand text-[11px] font-semibold cursor-pointer">${c.active === false ? 'Enable' : 'Pause'}</button>
              <button type="button" data-coupon-extend="${escapeHTML(c.code)}" class="px-2.5 py-1 rounded-full bg-white border border-stone-300 hover:bg-sand text-[11px] font-semibold cursor-pointer">+7 Days</button>
              <button type="button" data-coupon-del="${escapeHTML(c.code)}" class="px-2.5 py-1 rounded-full bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold cursor-pointer">Delete</button>
            </div>
          </div>`;
        })
        .join('');

      list.querySelectorAll('[data-coupon-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const cp = state.coupons.find(x => x.code === btn.dataset.couponToggle);
          if (!cp) return;
          cp.active = cp.active === false;
          warnIfQuota(saveCoupons());
          renderCoupons();
          showToast(`${cp.code} ${cp.active ? 'enabled' : 'paused'}`);
        });
      });

      list.querySelectorAll('[data-coupon-extend]').forEach(btn => {
        btn.addEventListener('click', () => {
          const cp = state.coupons.find(x => x.code === btn.dataset.couponExtend);
          if (!cp) return;
          const base = Math.max(Date.now(), Number(cp.expiresAt || 0));
          cp.expiresAt = base + 7 * 24 * 60 * 60 * 1000;
          warnIfQuota(saveCoupons());
          renderCoupons();
          showToast(cp.active === false ? `${cp.code} extended 7d (still paused)` : `${cp.code} extended by 7 days`);
        });
      });

      list.querySelectorAll('[data-coupon-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          const code = btn.dataset.couponDel;
          state.coupons = state.coupons.filter(x => x.code !== code);
          if (state.appliedCouponCode === code) state.appliedCouponCode = null;
          warnIfQuota(saveCoupons());
          renderCoupons();
          showToast(`Deleted coupon ${code}`);
        });
      });
    }

    function renderAdmin() {
      syncSettingsInputs();
      renderKPIs();
      renderFilters();
      renderOrders();
      renderCoupons();
      renderInventory();
      if (window.lucide) window.lucide.createIcons();
    }

    return { renderAdmin };
  }

  window.SwadGarh.admin = { initAdmin };
})();
