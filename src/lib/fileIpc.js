// 會動到使用者檔案的三個 IPC 處理函式（純 Node，可單元測試；Electron 的東西由 main.js 注入）。
// 頁面傳來的路徑一律先過 pathGuard：只認主進程知道的圖庫資料夾。
const { canDeleteImage, wantsTrash, resolveOpenableFolder, filterGalleryTabs } = require("./pathGuard");

// file:///C:/a/b.png → C:\a\b.png（頁面偶爾會傳 file URL 上來）
function fileUrlToPath(p, platform = process.platform) {
  if (typeof p !== "string" || !p.startsWith("file:///")) return p;
  try {
    const decoded = decodeURIComponent(p.replace(/^file:\/\/\//, ""));
    return platform === "win32" ? decoded.replace(/\//g, "\\") : "/" + decoded;
  } catch {
    return p;
  }
}

// open-folder：沒給路徑就開預設儲存資料夾
function createOpenFolderHandler({ galleryDirs, defaultDir, stat, openPath }) {
  return async function openFolder(folderPath) {
    try {
      const target = await resolveOpenableFolder(folderPath || (await defaultDir()), {
        allowedDirs: await galleryDirs(),
        stat,
      });
      const error = await openPath(target); // shell.openPath 失敗時回錯誤字串
      if (error) return { success: false, error };
      return { success: true, path: target };
    } catch (e) {
      return { success: false, error: e.message };
    }
  };
}

async function deleteOne(filePath, toTrash, { trashItem, unlink, stat }) {
  // 名字像圖片的資料夾（backup.png\）不能刪：丟回收桶會把整個資料夾連內容一起帶走
  if (!(await stat(filePath)).isFile()) throw new Error("不是檔案");
  if (toTrash) {
    // 丟回收桶失敗就是失敗，不偷偷改成永久刪除
    await trashItem(filePath);
    return;
  }
  await unlink(filePath);
}

// delete-files：預設丟資源回收桶，只有明確傳 toTrash:false 才永久刪除
function createDeleteFilesHandler({ galleryDirs, trashItem, unlink, stat }) {
  return async function deleteFiles(paths, options) {
    try {
      const deleted = [];
      const failed = [];
      if (!Array.isArray(paths) || paths.length === 0) return { success: true, deleted, failed };

      const toTrash = wantsTrash(options);
      const allowedDirs = await galleryDirs();
      for (const raw of paths) {
        if (typeof raw !== "string" || raw.length === 0) continue;
        const filePath = fileUrlToPath(raw);
        if (!canDeleteImage(filePath, allowedDirs)) {
          failed.push({ path: filePath, error: "只能刪除圖庫資料夾內的圖片" });
          continue;
        }
        try {
          await deleteOne(filePath, toTrash, { trashItem, unlink, stat });
          deleted.push({ path: filePath });
        } catch (e) {
          failed.push({ path: filePath, error: (e && e.message) || "Unknown error" });
        }
      }
      return { success: failed.length === 0, deleted, failed };
    } catch (e) {
      return { success: false, error: e.message, deleted: [], failed: [] };
    }
  };
}

// save-gallery-tabs：分頁清單同時是「哪些資料夾可以開、可以刪圖」的白名單，
// 所以頁面只能留下主進程已知的資料夾（既有分頁、儲存資料夾、這次用對話框選的）
function createSaveGalleryTabsHandler({ galleryDirs, pickedDirs, setTabs }) {
  return async function saveGalleryTabs(tabs) {
    try {
      const known = [...(await galleryDirs()), ...pickedDirs()];
      setTabs(filterGalleryTabs(tabs, known));
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  };
}

module.exports = {
  createOpenFolderHandler,
  createDeleteFilesHandler,
  createSaveGalleryTabsHandler,
  fileUrlToPath,
};
