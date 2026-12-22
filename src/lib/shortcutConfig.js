// 截圖快捷鍵設定的正規化（純函式，可單元測試）。
// save-settings 與 update-shortcuts 兩個 IPC 原本各自內嵌一份一樣的邏輯，改一邊就會漏另一邊。

const SHORTCUT_TYPES = ["region", "fullscreen", "window"];
// 修飾鍵，同時是輸出時的固定順序
const MODIFIERS = ["CommandOrControl", "Command", "Ctrl", "Alt", "Shift", "Super"];
const MODIFIER_SET = new Set(MODIFIERS);

// 轉成 Electron Accelerator：別名換掉、修飾鍵排成固定順序、主鍵只留最後一個
function normalizeAccelerator(acc) {
  if (!acc || typeof acc !== "string") return acc;
  const parts = acc
    .replace(/\bControl\b/g, "Ctrl")
    .replace(/\bOption\b/g, "Alt")
    .replace(/\bReturn\b/g, "Enter")
    .split("+")
    .filter(Boolean);
  const ordered = MODIFIERS.filter((m) => parts.includes(m));
  const keys = parts.filter((p) => !MODIFIER_SET.has(p));
  const key = keys.length ? keys[keys.length - 1] : "";
  return [...ordered, key].filter(Boolean).join("+");
}

// 單鍵允許（F 鍵／功能鍵等），或 2~3 鍵：1~2 個修飾鍵 + 1 個主鍵
function isSupportedAccelerator(acc) {
  if (!acc || typeof acc !== "string") return false;
  const parts = acc.split("+").filter(Boolean);
  if (parts.length === 1) return true;
  if (parts.length < 2 || parts.length > 3) return false;
  const mainKeys = parts.filter((p) => !MODIFIER_SET.has(p));
  const modKeys = parts.filter((p) => MODIFIER_SET.has(p));
  return mainKeys.length === 1 && modKeys.length >= 1 && modKeys.length <= 2;
}

// update-shortcuts 用：回傳一份副本，三種截圖的 key 都正規化，其餘欄位原樣
function normalizeShortcutKeys(shortcuts) {
  const normalized = JSON.parse(JSON.stringify(shortcuts || {}));
  SHORTCUT_TYPES.forEach((type) => {
    if (normalized[type] && typeof normalized[type].key === "string") {
      normalized[type].key = normalizeAccelerator(normalized[type].key);
    }
  });
  return normalized;
}

// 舊結構 { regionCapture, fullScreenCapture, activeWindowCapture, enableHotkeys } → 新結構
function fromLegacyShortcuts(legacy) {
  const keyOf = {
    region: legacy.regionCapture,
    fullscreen: legacy.fullScreenCapture,
    window: legacy.activeWindowCapture,
  };
  const normalized = { enabled: legacy.enableHotkeys !== false };
  SHORTCUT_TYPES.forEach((type) => {
    const keyStr = keyOf[type];
    if (typeof keyStr === "string" && keyStr.trim().length > 0) {
      normalized[type] = { key: normalizeAccelerator(keyStr.trim()), enabled: true };
    }
  });
  return normalized;
}

// save-settings 用：兩種結構都收，沒寫 enabled 的一律當成開啟
function normalizeSavedShortcuts(shortcuts) {
  const s = shortcuts || {};
  if (!(s.region || s.fullscreen || s.window)) return fromLegacyShortcuts(s);
  const normalized = normalizeShortcutKeys(s);
  SHORTCUT_TYPES.forEach((type) => {
    if (normalized[type] && typeof normalized[type].enabled === "undefined") {
      normalized[type].enabled = true;
    }
  });
  if (typeof normalized.enabled === "undefined") normalized.enabled = true;
  return normalized;
}

module.exports = {
  SHORTCUT_TYPES,
  normalizeAccelerator,
  isSupportedAccelerator,
  normalizeShortcutKeys,
  normalizeSavedShortcuts,
};
