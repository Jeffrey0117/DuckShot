/* ===========================================
   截圖覆蓋層的幾何計算（純函式，不碰 DOM）
   capture.html 用 <script> 載入；tests/captureGeometry.test.js 用 require 載入
   座標一律是 CSS 像素（DIP），跟選取框同一套
   =========================================== */
(function (root) {
  const TOOLBAR_GAP = 8; // 工具列與選取框的距離
  const VIEWPORT_MARGIN = 10; // 工具列與視窗邊界的距離

  // 工具列放哪：選取框上方置中 → 下方 → 左側 → 右側，都放不下就放下方；最後一律夾在視窗範圍內。
  // selection: { x, y, width, height }；toolbar / viewport: { width, height }
  function placeToolbar(selection, toolbar, viewport) {
    const { x, y, width, height } = selection;
    const tw = toolbar.width;
    const th = toolbar.height;
    const vw = viewport.width;
    const vh = viewport.height;

    const centeredLeft = Math.round(x + width / 2 - tw / 2);
    const centeredTop = Math.round(y + height / 2 - th / 2);
    const below = { left: centeredLeft, top: Math.round(y + height + TOOLBAR_GAP) };
    const candidates = [
      { left: centeredLeft, top: Math.round(y - th - TOOLBAR_GAP), fits: y - TOOLBAR_GAP - th >= VIEWPORT_MARGIN },
      { ...below, fits: y + height + TOOLBAR_GAP + th <= vh - VIEWPORT_MARGIN },
      { left: Math.round(x - tw - TOOLBAR_GAP), top: centeredTop, fits: x - TOOLBAR_GAP - tw >= VIEWPORT_MARGIN },
      { left: Math.round(x + width + TOOLBAR_GAP), top: centeredTop, fits: x + width + TOOLBAR_GAP + tw <= vw - VIEWPORT_MARGIN },
    ];
    const chosen = candidates.find((c) => c.fits) || below;

    return {
      left: Math.max(VIEWPORT_MARGIN, Math.min(vw - tw - VIEWPORT_MARGIN, chosen.left)),
      top: Math.max(VIEWPORT_MARGIN, Math.min(vh - th - VIEWPORT_MARGIN, chosen.top)),
    };
  }

  const api = { placeToolbar, TOOLBAR_GAP, VIEWPORT_MARGIN };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CaptureGeometry = api;
})(typeof window !== "undefined" ? window : globalThis);
