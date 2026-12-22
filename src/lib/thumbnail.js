// get-thumbnail IPC 的實作：依檔案路徑產生縮圖 data URL，結果放記憶體 LRU。
// 讀檔資訊與載圖由外面注入（Electron 的 nativeImage），測試不需要 Electron。
const { createLruCache } = require("./lruCache");

const DEFAULT_WIDTH = 300;
const DEFAULT_MAX_ENTRIES = 300;

function createThumbnailHandler({ stat, createFromPath, onRequest = () => {}, maxEntries = DEFAULT_MAX_ENTRIES }) {
  const cache = createLruCache(maxEntries);

  return async function getThumbnail(filePath, width = DEFAULT_WIDTH) {
    onRequest();
    try {
      if (!filePath || typeof filePath !== "string") {
        console.warn("[get-thumbnail] Invalid filePath:", filePath);
        return null;
      }

      let fileStat;
      try {
        fileStat = await stat(filePath);
      } catch (statError) {
        console.warn("[get-thumbnail] File not found:", filePath, statError.message);
        return null;
      }

      // 檔案改過（mtime 變）或要的寬度不同就重新產生
      const key = `${filePath}|${fileStat.mtimeMs}|w${width}`;
      const cached = cache.get(key);
      if (cached) return cached;

      const image = createFromPath(filePath);
      if (image.isEmpty()) {
        console.warn("[get-thumbnail] nativeImage is empty for:", filePath);
        return null;
      }

      const resized = image.resize({ width, quality: "good" });
      if (resized.isEmpty()) {
        console.warn("[get-thumbnail] Resized image is empty for:", filePath);
        return null;
      }

      const dataUrl = resized.toDataURL();
      cache.set(key, dataUrl);
      return dataUrl;
    } catch (error) {
      console.error("[get-thumbnail] Error generating thumbnail:", error, "for file:", filePath);
      return null;
    }
  };
}

module.exports = { createThumbnailHandler };
