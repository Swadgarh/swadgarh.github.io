// Shared reactive state & persistence helpers (classic script — works over http:// and file://)
(function () {
  const {
    STORAGE_KEYS,
    PRODUCTS,
    DEFAULT_ORDERS,
    DEFAULT_REVIEWS,
    DEFAULT_ANNOUNCEMENT,
    DEFAULT_STORE_OFFER,
    DEFAULT_COUPONS,
    DEFAULT_WHATSAPP,
    DEFAULT_UPI,
    FREE_SHIP_THRESHOLD,
    SHIPPING_FEE,
  } = window.SwadGarh.data;

  function loadJSON(key, fallback, validator) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (validator && !validator(parsed)) return fallback;
      return parsed;
    } catch {
      return fallback;
    }
  }

  const isArr = v => Array.isArray(v);
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

  let lastStorageError = null;
  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      lastStorageError = null;
      return true;
    } catch (err) {
      lastStorageError = err && (err.name === 'QuotaExceededError' || err.code === 22)
        ? 'Browser storage is full! Export orders CSV or delete old orders with screenshots.'
        : 'Could not save data locally in this browser.';
      return false;
    }
  }

  function loadWhatsapp() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.whatsapp);
      return saved && saved !== '9876543210' ? saved : DEFAULT_WHATSAPP;
    } catch {
      return DEFAULT_WHATSAPP;
    }
  }

  function loadFssai() {
    try {
      return localStorage.getItem(STORAGE_KEYS.fssai) || '';
    } catch {
      return '';
    }
  }

  const state = {
    activeSpotlightId: 'thethari',
    activeSpotlightSize: '200g',
    activeFilter: 'all',
    cardSizes: {
      thethari: '200g',
      khurmi: '200g',
      saloni: '200g',
      arsa: '200g',
    },
    comboSelection: new Set(['thethari', 'khurmi']),
    bag: loadJSON(STORAGE_KEYS.bag, [], isArr),
    appliedCouponCode: null,
    promoApplied: false,
    coupons: loadJSON(STORAGE_KEYS.coupons, DEFAULT_COUPONS.map(c => ({ ...c })), isArr),
    quickViewId: null,
    quickViewSize: '200g',
    reviews: loadJSON(STORAGE_KEYS.reviews, DEFAULT_REVIEWS.map(r => ({ ...r })), isArr),
    orders: loadJSON(STORAGE_KEYS.orders, DEFAULT_ORDERS.map(o => ({ ...o, items: o.items.map(i => ({ ...i })) })), isArr),
    stockMap: loadJSON(STORAGE_KEYS.stock, { thethari: true, khurmi: true, saloni: true, arsa: true }, isObj),
    customPrices: loadJSON(STORAGE_KEYS.customPrices, {}, isObj),
    storeOffer: loadJSON(STORAGE_KEYS.storeOffer, { ...DEFAULT_STORE_OFFER }, isObj),
    announcement: loadJSON(STORAGE_KEYS.announcement, { ...DEFAULT_ANNOUNCEMENT }, isObj),
    upi: loadJSON(STORAGE_KEYS.upi, { ...DEFAULT_UPI }, isObj),
    codEnabled: loadJSON(STORAGE_KEYS.cod, true, v => typeof v === 'boolean'),
    fssaiNumber: loadFssai(),
    whatsappNumber: loadWhatsapp(),
    // Always start false; init in app.js checks hash + auth gate
    adminMode: false,
    adminTab: 'orders',
    adminStatusFilter: 'all',
    adminSearch: '',
  };

  function reloadFromStorage() {
    state.bag = loadJSON(STORAGE_KEYS.bag, [], isArr);
    state.coupons = loadJSON(STORAGE_KEYS.coupons, DEFAULT_COUPONS.map(c => ({ ...c })), isArr);
    state.reviews = loadJSON(STORAGE_KEYS.reviews, DEFAULT_REVIEWS.map(r => ({ ...r })), isArr);
    state.orders = loadJSON(STORAGE_KEYS.orders, DEFAULT_ORDERS.map(o => ({ ...o, items: o.items.map(i => ({ ...i })) })), isArr);
    state.stockMap = loadJSON(STORAGE_KEYS.stock, { thethari: true, khurmi: true, saloni: true, arsa: true }, isObj);
    state.customPrices = loadJSON(STORAGE_KEYS.customPrices, {}, isObj);
    state.storeOffer = loadJSON(STORAGE_KEYS.storeOffer, { ...DEFAULT_STORE_OFFER }, isObj);
    state.announcement = loadJSON(STORAGE_KEYS.announcement, { ...DEFAULT_ANNOUNCEMENT }, isObj);
    state.upi = loadJSON(STORAGE_KEYS.upi, { ...DEFAULT_UPI }, isObj);
    state.codEnabled = loadJSON(STORAGE_KEYS.cod, true, v => typeof v === 'boolean');
    state.fssaiNumber = loadFssai();
    state.whatsappNumber = loadWhatsapp();
  }

  function saveBag() { return saveJSON(STORAGE_KEYS.bag, state.bag); }
  function saveOrders() { return saveJSON(STORAGE_KEYS.orders, state.orders); }
  function saveReviews() { return saveJSON(STORAGE_KEYS.reviews, state.reviews); }
  function saveStock() { return saveJSON(STORAGE_KEYS.stock, state.stockMap); }
  function saveCustomPrices() { return saveJSON(STORAGE_KEYS.customPrices, state.customPrices); }
  function saveStoreOffer(enabled, percent, label) {
    const pct = Math.max(0, Math.min(90, Math.round(Number(percent) || 0)));
    state.storeOffer = {
      enabled: Boolean(enabled) && pct > 0,
      percent: pct,
      label: String(label || 'Special Offer').trim() || 'Special Offer',
    };
    return saveJSON(STORAGE_KEYS.storeOffer, state.storeOffer);
  }
  function getBasePrice(productId, size = '200g') {
    const prod = PRODUCTS.find(p => p.id === productId);
    const custom = state.customPrices && state.customPrices[productId] && Number(state.customPrices[productId][size]);
    if (Number.isFinite(custom) && custom > 0) return Math.round(custom);
    return prod ? Number(prod.prices[size]) : 0;
  }
  function getPriceInfo(productId, size = '200g') {
    const mrp = getBasePrice(productId, size);
    const pct = state.storeOffer && state.storeOffer.enabled ? Math.max(0, Math.min(90, Number(state.storeOffer.percent) || 0)) : 0;
    const price = pct > 0 ? Math.max(1, Math.round(mrp * (1 - pct / 100))) : mrp;
    const hasOffer = pct > 0 && price < mrp;
    return {
      mrp,
      price,
      discountPct: hasOffer ? pct : 0,
      hasOffer,
      label: state.storeOffer?.label || 'Special Offer',
    };
  }
  function saveAnnouncement(enabled, text) {
    state.announcement = { enabled: Boolean(enabled), text: String(text).trim() };
    return saveJSON(STORAGE_KEYS.announcement, state.announcement);
  }
  function saveCoupons() { return saveJSON(STORAGE_KEYS.coupons, state.coupons); }

  function getCouponStatus(coupon) {
    if (!coupon) return { key: 'invalid', label: 'Invalid', daysLeft: 0 };
    const now = Date.now();
    const diffMs = Number(coupon.expiresAt || 0) - now;
    const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
    if (coupon.active === false) return { key: 'paused', label: 'Paused', daysLeft: Math.max(0, daysLeft) };
    if (diffMs <= 0) return { key: 'expired', label: 'Expired', daysLeft: 0 };
    return { key: 'active', label: 'Active', daysLeft };
  }

  function validateCoupon(code, subtotal) {
    const clean = String(code || '').trim().toUpperCase();
    const coupon = state.coupons.find(c => c.code === clean);
    if (!coupon) return { ok: false, reason: 'Invalid coupon code.' };
    const st = getCouponStatus(coupon);
    if (st.key === 'paused') return { ok: false, reason: `Coupon ${clean} is currently paused.` };
    if (st.key === 'expired') {
      const dt = new Date(coupon.expiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      return { ok: false, reason: `Coupon ${clean} expired on ${dt}.` };
    }
    const minOrder = Number(coupon.minOrder || 0);
    if (subtotal < minOrder) {
      return { ok: false, reason: `Add ${formatINR(minOrder - subtotal)} more to use ${clean}.` };
    }
    return { ok: true, coupon, daysLeft: st.daysLeft };
  }

  function saveWhatsapp(digits) {
    state.whatsappNumber = digits;
    try {
      localStorage.setItem(STORAGE_KEYS.whatsapp, digits);
      return true;
    } catch {
      return false;
    }
  }

  function saveUpi(id, name) {
    state.upi = {
      id: String(id || '').trim(),
      name: String(name || 'SwadGarh').trim() || 'SwadGarh',
    };
    return saveJSON(STORAGE_KEYS.upi, state.upi);
  }

  function saveCodEnabled(enabled) {
    state.codEnabled = Boolean(enabled);
    return saveJSON(STORAGE_KEYS.cod, state.codEnabled);
  }

  function saveFssai(num) {
    state.fssaiNumber = String(num || '').trim();
    try {
      if (state.fssaiNumber) localStorage.setItem(STORAGE_KEYS.fssai, state.fssaiNumber);
      else localStorage.removeItem(STORAGE_KEYS.fssai);
      return true;
    } catch {
      return false;
    }
  }

  function buildUpiLink(amount, note = 'SwadGarh Snack Order') {
    const pa = encodeURIComponent(state.upi.id || DEFAULT_UPI.id);
    const pn = encodeURIComponent(state.upi.name || DEFAULT_UPI.name);
    const am = encodeURIComponent(Number(amount || 0).toFixed(2));
    const tn = encodeURIComponent(note);
    return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
  }

  function computeBagTotals() {
    const subtotal = state.bag.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
    let appliedCoupon = null;
    let discount = 0;
    let removedCouponReason = null;
    if (state.appliedCouponCode) {
      const check = validateCoupon(state.appliedCouponCode, subtotal);
      if (check.ok) {
        appliedCoupon = check.coupon;
        discount = Math.round(subtotal * (Number(check.coupon.percent) / 100));
        state.promoApplied = true;
      } else {
        removedCouponReason = `Coupon ${state.appliedCouponCode} removed: ${check.reason}`;
        state.appliedCouponCode = null;
        state.promoApplied = false;
      }
    } else {
      state.promoApplied = false;
    }
    const afterDiscount = Math.max(0, subtotal - discount);
    const shipping = subtotal === 0 ? 0 : (afterDiscount >= FREE_SHIP_THRESHOLD ? 0 : SHIPPING_FEE);
    const total = afterDiscount + shipping;
    const itemCount = state.bag.reduce((sum, item) => sum + Number(item.qty), 0);
    const remainingForFreeShip = Math.max(0, FREE_SHIP_THRESHOLD - afterDiscount);
    const shipPct = subtotal === 0 ? 0 : Math.min(100, Math.round((afterDiscount / FREE_SHIP_THRESHOLD) * 100));
    const droppedBelowFreeShip = subtotal >= FREE_SHIP_THRESHOLD && afterDiscount < FREE_SHIP_THRESHOLD && discount > 0;
    return {
      subtotal,
      discount,
      appliedCoupon,
      removedCouponReason,
      afterDiscount,
      shipping,
      total,
      itemCount,
      remainingForFreeShip,
      shipPct,
      droppedBelowFreeShip,
    };
  }

  function formatINR(amount) {
    return '₹' + Number(amount).toLocaleString('en-IN');
  }

  function normalizePhone(raw) {
    const digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    return digits;
  }

  function formatNowStamp() {
    const now = new Date();
    const datePart = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    const timePart = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
    return `${datePart}, ${timePart}`;
  }

  function nextOrderId() {
    const maxNum = state.orders.reduce((max, o) => {
      const n = parseInt(String(o.id).replace(/[^0-9]/g, ''), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 1042);
    return `SG-${maxNum + 1}`;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hashCreds(username, password) {
    // Lightweight client-side hash (works on http:// and file://).
    // For live production orders, replace with real backend auth (e.g. Supabase Auth).
    const raw = `sg_v1:${String(username).trim().toLowerCase()}:${String(password)}`;
    let h1 = 0xdeadbeef ^ raw.length;
    let h2 = 0x41c6ce57 ^ raw.length;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  const DEFAULT_ADMIN_USER = 'admin';
  const DEFAULT_ADMIN_HASH = hashCreds('admin', '12345');

  function getAdminCreds() {
    const saved = loadJSON(STORAGE_KEYS.adminCreds, null, isObj);
    if (saved && saved.username && saved.hash) return saved;
    return { username: DEFAULT_ADMIN_USER, hash: DEFAULT_ADMIN_HASH };
  }

  function verifyAdminLogin(username, password) {
    const creds = getAdminCreds();
    return hashCreds(username, password) === creds.hash;
  }

  function updateAdminCreds(username, password) {
    const cleanUser = String(username).trim().toLowerCase();
    return saveJSON(STORAGE_KEYS.adminCreds, {
      username: cleanUser,
      hash: hashCreds(cleanUser, password),
    });
  }

  function isAdminAuthed() {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.adminSession) === '1';
    } catch {
      return false;
    }
  }

  function setAdminAuthed(authed) {
    try {
      if (authed) sessionStorage.setItem(STORAGE_KEYS.adminSession, '1');
      else sessionStorage.removeItem(STORAGE_KEYS.adminSession);
    } catch {
      // ignore
    }
  }

  window.SwadGarh.store = {
    state,
    reloadFromStorage,
    getLastStorageError: () => lastStorageError,
    saveBag,
    saveOrders,
    saveReviews,
    saveStock,
    saveCustomPrices,
    saveStoreOffer,
    getBasePrice,
    getPriceInfo,
    saveAnnouncement,
    saveCoupons,
    getCouponStatus,
    validateCoupon,
    saveWhatsapp,
    saveUpi,
    saveCodEnabled,
    saveFssai,
    buildUpiLink,
    computeBagTotals,
    formatINR,
    normalizePhone,
    formatNowStamp,
    nextOrderId,
    escapeHTML,
    getAdminCreds,
    verifyAdminLogin,
    updateAdminCreds,
    isAdminAuthed,
    setAdminAuthed,
  };
})();
