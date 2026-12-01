(() => {
  'use strict';

  // React owns storefront and checkout DOM. The former checkout enhancer moved
  // .checkoutTotal and removed payment buttons from React's tree, which could
  // desynchronize React reconciliation and trigger the insertBefore DOMException.
  // Keep only the legacy admin address display compatibility behavior.

  function normalizeAdminOrderAddress() {
    // Customer sessions never set this; skip the document-wide DOM queries entirely.
    // (Previously every DOM mutation on every customer screen triggered them.)
    if (!window.__GULI_LAST_ADMIN_ORDER) return;
    const roots = document.querySelectorAll('.drawer, .modalCard, [role="dialog"]');
    for (const root of roots) {
      const heading = [...root.querySelectorAll('h3,h2')].find((el) => /Yetkazib berish manzili/i.test(el.textContent || ''));
      if (!heading) continue;
      const section = heading.closest('.detailSection') || heading.parentElement;
      if (!section) continue;
      if (!/Manzil ko.?rsatilmagan/i.test(String(section.textContent || ''))) continue;
      const order = window.__GULI_LAST_ADMIN_ORDER;
      const address = order?.address || order?.delivery_address || order?.deliveryAddress;
      if (!address) continue;
      const values = [address.region, address.district, address.street, address.house, address.apartment, address.landmark, address.address, address.formatted_address].filter(Boolean);
      if (!values.length) continue;
      const p = section.querySelector('.addressText');
      if (p && p.textContent !== `📍 ${values.join(', ')}`) p.textContent = `📍 ${values.join(', ')}`;
    }
  }

  let scanTimer = 0;
  let scanning = false;
  function scan() {
    if (scanning) return;
    scanning = true;
    try { normalizeAdminOrderAddress(); }
    finally { scanning = false; }
  }
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => { scanTimer = 0; scan(); }, 120);
  }
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(scan, 250);
  setTimeout(scan, 1000);
  setTimeout(scan, 2500);
})();
