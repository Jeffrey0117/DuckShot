/* ===========================================
   把外面來的字串安全地放進頁面
   index.html / capture.html 用 <script> 載入；tests/safeHtml.test.js 用 require 載入

   外面來的字串 = 圖床回傳的網址與錯誤訊息、檔名。它們以前直接接進 innerHTML，
   圖床（或攔截 TLS 的代理）回一段 <img onerror=...> 就能在頁面裡執行程式。
   =========================================== */
(function (root) {
  const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
  }

  // 上傳結果彈窗的內容。外來字串只會出現在文字位置（已跳脫），
  // 絕不放進 onclick 這類行內事件：瀏覽器會先把 &#39; 解回 ' 再編譯，跳脫擋不住。
  // 「複製」由呼叫端用 addEventListener 綁在 [data-copy-link] 上。
  function uploadModalHtml(state, data) {
    if (state === "loading") {
      return `
        <div class="upload-title">正在上傳...</div>
        <div class="upload-loading">
          <img src="../assets/icons/logo-imgup2.png" alt="Duk Upload" style="width:48px;height:48px;margin-bottom:8px;object-fit:contain;" />
          <div class="spinner"></div>
          <div>請稍候，正在上傳截圖到伺服器</div>
        </div>
      `;
    }
    if (state === "success") {
      const url = data && data.url ? escapeHtml(data.url) : "";
      const label = data && data.providerLabel ? `到 ${escapeHtml(data.providerLabel)}` : "";
      return `
        <div class="upload-title upload-success">✓ 上傳成功！</div>
        <div style="color: #28a745; text-align: center; margin: 20px 0; font-size: 16px;">
          圖片已成功上傳${label}<br>
          <span style="font-size: 14px; color: #666; margin-top: 8px; display: block;">
            連結已複製到剪貼簿
          </span>
        </div>
        ${url ? `
        <div class="upload-links">
          <div class="link-row">
            <div class="link-label">直連</div>
            <div class="link-value" data-copy-link>${url}</div>
            <button class="copy-btn-small" data-copy-link>複製</button>
          </div>
        </div>` : ""}
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-primary" onclick="window.captureSystem.dismiss()">完成</button>
        </div>
      `;
    }
    if (state === "error") {
      return `
        <div class="upload-title upload-error">✗ 上傳失敗</div>
        <div class="error-message">${escapeHtml(data || "發生未知錯誤")}</div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-primary" onclick="document.getElementById('uploadModal').classList.remove('show'); window.captureSystem.uploadScreenshot()">重試</button>
          <button class="modal-btn modal-btn-secondary" onclick="document.getElementById('uploadModal').classList.remove('show')">取消</button>
        </div>
      `;
    }
    return "";
  }

  // 主視窗右上角通知的內容
  function notificationHtml(message, iconName) {
    return `
      <div class="notification-icon">
        <i data-lucide="${escapeHtml(iconName)}" class="icon"></i>
      </div>
      <div class="notification-content">
        <div class="notification-message">${escapeHtml(message)}</div>
      </div>
      <button class="notification-close">
        <i data-lucide="x" class="icon-xs"></i>
      </button>
    `;
  }

  const api = { escapeHtml, uploadModalHtml, notificationHtml };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SafeHtml = api;
})(typeof window !== "undefined" ? window : globalThis);
