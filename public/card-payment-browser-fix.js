(() => {
  'use strict';

  const API = String(window.__GULI_API_URL || 'https://guli-gateway.parizodabaxtiyorov.workers.dev').replace(/\/$/, '');
  let busy = false;

  function getAccessToken() {
    const memory = String(window.__GULI_SUPABASE_ACCESS_TOKEN || '').trim();
    if (memory) return memory;

    const direct = String(localStorage.getItem('guli_access_token') || '').trim();
    if (direct) return direct;

    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) || '';
        if (/supabase.*auth|auth.*token/i.test(key)) keys.push(key);
      }
      for (const key of ['guli_supabase_auth_token', ...keys]) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const token = String(parsed?.access_token || parsed?.currentSession?.access_token || parsed?.session?.access_token || '').trim();
        if (token) return token;
      }
    } catch {}
    return '';
  }

  const authHeaders = () => {
    const token = getAccessToken();
    return token
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
      : { 'Content-Type': 'application/json' };
  };

  const readFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const cart = () => {
    try {
      const value = JSON.parse(localStorage.getItem('cart') || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  };

  const selectedBtsBranch = () => {
    try { return JSON.parse(localStorage.getItem('guli_bts_branch') || 'null'); }
    catch { return null; }
  };

  const promo = () => {
    const success = document.querySelector('.promoSuccess');
    const match = success?.textContent?.match(/✓\s*([A-Z0-9_-]+)\s+promo/i);
    return match?.[1] || '';
  };

  const toast = (message) => {
    let el = document.querySelector('[data-guli-browser-card-fix-toast]');
    if (!el) {
      el = document.createElement('div');
      el.dataset.guliBrowserCardFixToast = '1';
      el.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:100000;background:#261e20;color:#fff;padding:12px 16px;border-radius:14px;font:700 13px system-ui;max-width:calc(100vw - 32px);text-align:center;box-shadow:0 12px 35px rgba(0,0,0,.22)';
      document.body.appendChild(el);
    }
    el.textContent = message;
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.remove(), 3500);
  };

  function findPaymentButton() {
    const modal = [...document.querySelectorAll('.modalCard, [role="dialog"]')]
      .find(el => /Karta orqali to.?lov/i.test(el.textContent || ''));
    if (!modal) return null;
    return [...modal.querySelectorAll('button')]
      .find(btn => /to.?lov qildim/i.test(btn.textContent || '')) || null;
  }

  async function submitBrowserCardOrder(button) {
    if (busy) return;
    const accessToken = getAccessToken();
    if (!accessToken) return toast('Mijoz sessiyasi topilmadi. Email yoki Google orqali qayta kiring.');

    const phone = document.querySelector('.checkoutPage input[type="tel"]')?.value?.trim() || localStorage.getItem('guli_phone') || '';
    const items = cart();
    const branch = selectedBtsBranch();
    const fileInput = document.querySelector('.modalCard input[type="file"], [role="dialog"] input[type="file"]');
    const file = fileInput?.files?.[0] || null;

    if (!phone) return toast('Avval telefon raqamini kiriting.');
    if (!items.length) return toast('Savat bo‘sh.');
    if (!branch?.code) return toast('Iltimos, BTS Pochta filialini tanlang.');
    if (!file) return toast('Iltimos to‘lov cheki rasmini yuklang.');
    if (file.size > 6 * 1024 * 1024) return toast('Chek 6 MB dan kichik bo‘lishi kerak.');

    busy = true;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = '⏳ Buyurtma saqlanmoqda…';

    try {
      const deliveryAddress = {
        region: branch.region,
        district: branch.district,
        street: branch.address,
        landmark: branch.landmark || '',
        formatted_address: branch.address,
        delivery_provider: 'BTS',
        delivery_type: 'bts_branch',
        branch_code: String(branch.code),
        branch_name: branch.name,
        branch_phone: branch.phone || '1230',
        branch_hours: branch.hours || null,
      };
      const orderResponse = await fetch(`${API}/api/auth/orders`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ phone, items, address: deliveryAddress, payment: 'card_manual', status: 'Qabul qilindi', promo_code: promo() || null }),
      });
      const orderResult = await orderResponse.json().catch(() => ({}));
      if (!orderResponse.ok || !orderResult.success) throw new Error(orderResult.message || 'Buyurtmani yaratishda xatolik');

      const order = Array.isArray(orderResult.data) ? orderResult.data[0] : orderResult.data;
      if (!order?.order_number) throw new Error('Buyurtma raqami qaytmadi.');

      button.textContent = '⏳ Chek yuborilmoqda…';
      const data = await readFile(file);
      const extension = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const receiptResponse = await fetch(`${API}/api/auth/orders/${encodeURIComponent(order.order_number)}/receipt`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ data, mimeType: file.type, extension }),
      });
      const receiptResult = await receiptResponse.json().catch(() => ({}));
      if (!receiptResponse.ok || !receiptResult.success) throw new Error(receiptResult.message || 'Chekni yuborishda xatolik');

      button.textContent = '✓ Qabul qilindi';
      localStorage.removeItem('cart');
      localStorage.setItem('guli_last_order_number', order.order_number);
      toast(`✓ ${order.order_number} buyurtma yaratildi va chek yuborildi`);
      setTimeout(() => location.reload(), 900);
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      toast(error instanceof Error ? error.message : 'Buyurtma yaratishda xatolik');
    } finally { busy = false; }
  }

  function scan() {
    const button = findPaymentButton();
    if (!button || button.dataset.guliBrowserCardFix === '1') return;
    button.dataset.guliBrowserCardFix = '1';
    button.addEventListener('click', (event) => {
      if (window.Capacitor?.isNativePlatform?.() || window.Telegram?.WebApp?.initData) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      void submitBrowserCardOrder(button);
    }, true);
  }

  // Debounced: a burst of DOM mutations (route change, portal mount, animations)
  // now costs one scan instead of one scan per mutation batch.
  let scanTimer = 0;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => { scanTimer = 0; scan(); }, 200);
  }

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // Safety net only (was every 700 ms): skip while the tab is hidden.
  setInterval(() => { if (!document.hidden) scan(); }, 3000);
  scan();
})();
