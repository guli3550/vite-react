// Intentionally disabled.
// React owns checkout state and the OrderConfirmedModal. The former fetch
// interceptor forced location.reload() immediately after the receipt POST,
// interrupting submitOrderWithCard before setConfirmedOrder() could render.
// Receipt upload and server/R2 persistence remain handled by src/App.tsx.
(() => {
  'use strict';
})();
