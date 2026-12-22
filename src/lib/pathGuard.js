// 主進程對「渲染端傳來的路徑」做的檢查（純 Node，可單元測試）。
// 渲染端的頁面一旦被塞進別人的程式（XSS），它能呼叫的 IPC 就是攻擊者能做的事，
// 所以開資料夾、刪檔、改圖庫分頁都只認主進程自己知道的資料夾。
const path = require("path");
const { isImageName } = require("./listImages");

const MAX_TAB_NAME = 100;
// 這幾個設定決定「哪些資料夾算圖庫」，只能由主進程自己的對話框寫入
const MAIN_OWNED_KEYS = ["saveDirectory", "customSavePath", "galleryTabs"];

function samePath(a, b) {
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function isAllowedDir(dir, allowedDirs) {
  if (typeof dir !== "string" || !dir.trim()) return false;
  return (allowedDirs || []).some((d) => typeof d === "string" && d.trim() && samePath(d, dir));
}

// 主進程認得的圖庫資料夾：目前的儲存資料夾、設定裡的儲存資料夾、已存的分頁，
// 加上這次執行期間主進程自己交給頁面過的資料夾（使用者改了儲存位置後，
// 主視窗還開著的舊資料夾要繼續能刪圖、能開）。全部來自主進程，頁面加不進來。
function collectGalleryDirs({ validSaveDir, configuredSaveDir, tabs, servedDirs }) {
  const dirs = [validSaveDir, configuredSaveDir];
  if (Array.isArray(tabs)) for (const t of tabs) if (t) dirs.push(t.path);
  if (servedDirs) dirs.push(...servedDirs);
  return dirs.filter((d) => typeof d === "string" && d.trim());
}

// 只能刪：直接放在圖庫資料夾裡的圖片檔
function canDeleteImage(filePath, allowedDirs) {
  if (typeof filePath !== "string" || !filePath.trim()) return false;
  const resolved = path.resolve(filePath);
  return isImageName(path.basename(resolved)) && isAllowedDir(path.dirname(resolved), allowedDirs);
}

// 預設丟資源回收桶；只有明確傳 toTrash:false 才是永久刪除
function wantsTrash(options) {
  return !(options && options.toTrash === false);
}

// open-folder 要開的路徑：必須是圖庫資料夾、而且真的是資料夾（shell.openPath 遇到執行檔會直接執行）
async function resolveOpenableFolder(requested, { allowedDirs, stat }) {
  if (typeof requested !== "string" || !requested.trim()) throw new Error("無效的資料夾路徑");
  if (!isAllowedDir(requested, allowedDirs)) throw new Error("只能開啟圖庫內的資料夾");
  const resolved = path.resolve(requested);
  const st = await stat(resolved);
  if (!st.isDirectory()) throw new Error("不是資料夾");
  return resolved;
}

// 渲染端送來的分頁清單：只留路徑是主進程已知的（既有分頁、儲存資料夾、這次用對話框選的）
function filterGalleryTabs(tabs, knownDirs) {
  if (!Array.isArray(tabs)) return [];
  return tabs
    .filter((t) => t && typeof t.path === "string" && isAllowedDir(t.path, knownDirs))
    .map((t) => ({
      name: String(t.name == null ? path.basename(t.path) : t.name).slice(0, MAX_TAB_NAME),
      path: t.path,
    }));
}

// 渲染端送來的整包設定：路徑類的鍵一律沿用主進程現有的值
function mergeRendererSettings(incoming, current) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw new Error("設定格式不正確");
  }
  const merged = { ...incoming };
  for (const key of MAIN_OWNED_KEYS) {
    if (current && Object.prototype.hasOwnProperty.call(current, key)) merged[key] = current[key];
    else delete merged[key];
  }
  return merged;
}

module.exports = {
  collectGalleryDirs,
  samePath,
  isAllowedDir,
  canDeleteImage,
  wantsTrash,
  resolveOpenableFolder,
  filterGalleryTabs,
  mergeRendererSettings,
  MAIN_OWNED_KEYS,
};
