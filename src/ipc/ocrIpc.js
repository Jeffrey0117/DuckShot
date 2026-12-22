// 文字辨識（OCR）相關 IPC。app 是 DukshotApp：用到 captureActive、skipNextMainRestore、
// ocrResultWindow、ocrWindowReady、ocrPendingMessages、openOcrResultWindow、track。
// loadTextExtractor 由外面給，而且每次用到才呼叫：辨識引擎很重，不能在啟動時就載。

// OCR 影像資料上限（base64 字串長度，~48MB 原始圖），防 renderer 餵超大資料
const MAX_OCR_IMAGE_CHARS = 64 * 1024 * 1024;
// 結果視窗的 🔍 搜尋 / 📷 IG 只准開這幾個網域
const EXTERNAL_HOSTS = ["www.google.com", "www.instagram.com"];

const isValidOcrImage = (d) =>
  typeof d === "string" && d.length > 0 && d.length <= MAX_OCR_IMAGE_CHARS;

// 在 IPC 信任邊界驗證 screenBounds 形狀（4 個有限數字），不合法就回 null（跳過 UIA）
function validScreenBounds(b) {
  return b && typeof b === "object" &&
    [b.x, b.y, b.width, b.height].every((n) => Number.isFinite(n))
    ? { x: b.x, y: b.y, width: b.width, height: b.height }
    : null;
}

function registerOcrIpc({ ipcMain, store, shell, app, loadTextExtractor }) {
  const startOcr = (imageData, bounds) => {
    app.openOcrResultWindow(imageData, bounds).catch((e) =>
      console.error("openOcrResultWindow failed:", e)
    );
  };

  // 截圖 overlay 按 5 → 開結果視窗並辨識
  ipcMain.handle("ocr-recognize", async (_event, imageData, screenBounds) => {
    if (!isValidOcrImage(imageData)) {
      return { success: false, error: "無效的圖片資料" };
    }
    // 從截圖 overlay 觸發：overlay 關閉時主視窗先不要跳出來
    if (app.captureActive) {
      app.skipNextMainRestore = true;
    }
    startOcr(imageData, validScreenBounds(screenBounds));
    return { success: true };
  });

  // 結果視窗內重新框選後對子圖重新辨識（子圖沒有螢幕座標，跳過 UIA）
  ipcMain.handle("ocr-recognize-region", async (_event, imageData) => {
    if (!isValidOcrImage(imageData)) {
      return { success: false, error: "無效的圖片資料" };
    }
    startOcr(imageData, null);
    return { success: true };
  });

  // 結果視窗 renderer 註冊好監聽後通知主進程 flush 緩衝訊息
  ipcMain.on("ocr-ready", (event) => {
    if (!app.ocrResultWindow || app.ocrResultWindow.isDestroyed()) return;
    if (event.sender !== app.ocrResultWindow.webContents) return;
    app.ocrWindowReady = true;
    const pending = app.ocrPendingMessages;
    app.ocrPendingMessages = [];
    pending.forEach(([channel, payload]) =>
      app.ocrResultWindow.webContents.send(channel, payload)
    );
  });

  // Gemini 手動重辨識
  ipcMain.handle("ocr-gemini", async (_event, imageData) => {
    try {
      const { extractWithGemini, formatConfidence } = loadTextExtractor();
      const apiKey = store.get("geminiApiKey") || "";
      const result = await app.track("ocrGemini", () => extractWithGemini(imageData, apiKey));
      if (result.text) {
        return {
          success: true,
          text: result.text,
          methodDisplay: formatConfidence(result.method, result.confidence),
        };
      }
      return { success: false, error: result.error || "辨識不到文字" };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // 結果視窗釘選切換
  ipcMain.handle("ocr-toggle-pin", () => {
    if (!app.ocrResultWindow || app.ocrResultWindow.isDestroyed()) return false;
    const next = !app.ocrResultWindow.isAlwaysOnTop();
    app.ocrResultWindow.setAlwaysOnTop(next);
    return next;
  });

  ipcMain.handle("ocr-is-gemini-available", () => !!store.get("geminiApiKey"));

  // 以預設瀏覽器開啟（僅允許已知目標網域）
  ipcMain.handle("ocr-open-external", (_event, url) => {
    try {
      const u = new URL(url);
      if (u.protocol === "https:" && EXTERNAL_HOSTS.includes(u.hostname)) {
        shell.openExternal(u.href);
      }
    } catch {
      // 非法 URL 直接忽略
    }
  });
}

module.exports = { registerOcrIpc };
