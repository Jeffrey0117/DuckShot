// 由主進程寫入剪貼簿（不需視窗焦點，避免 "Document is not focused" 錯誤）。
// toImageBuffer：把 renderer 送來的位元組轉成 Buffer（main.js 的同名函式）。
function registerClipboardIpc({ ipcMain, clipboard, nativeImage, toImageBuffer }) {
  ipcMain.handle("clipboard-write-text", (_event, text) => {
    try {
      clipboard.writeText(String(text == null ? "" : text));
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // 接受 data URL 字串或 PNG 位元組
  ipcMain.handle("clipboard-write-image", (_event, image) => {
    try {
      if (!image) return { success: false, error: "缺少影像資料" };
      const img =
        typeof image === "string"
          ? nativeImage.createFromDataURL(image)
          : nativeImage.createFromBuffer(toImageBuffer(image));
      if (img.isEmpty()) return { success: false, error: "影像為空" };
      clipboard.writeImage(img);
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });
}

module.exports = { registerClipboardIpc };
