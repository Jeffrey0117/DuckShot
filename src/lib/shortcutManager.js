// 全域截圖快捷鍵的註冊與套用。globalShortcut 與設定存放處由外面注入，測試不需要 Electron。
const { SHORTCUT_TYPES, isSupportedAccelerator } = require("./shortcutConfig");

const DEFAULT_KEYS = {
  region: "Alt+A",
  fullscreen: "PrintScreen",
  window: "Alt+W",
};

const UNSUPPORTED_REASON = "本版本僅支援單鍵（F1~F12/PrintScreen）或 2 鍵（1 修飾鍵 + 1 主鍵）";

class ShortcutManager {
  constructor({ globalShortcut, store, platform = process.platform }) {
    this.globalShortcut = globalShortcut;
    this.store = store;
    this.platform = platform;
    this.shortcuts = new Map();
    this.enabled = true;
    // 門鈴模式由 main 在啟動時設成 true：快捷鍵歸門鈴 (doorbell/DuckShotDoorbell) 管
    this.doorbell = false;
    this.defaultKeys = { ...DEFAULT_KEYS };
  }

  register(shortcut, callback) {
    // 門鈴模式：快捷鍵由門鈴從 settings.json 讀去註冊，這裡不搶
    if (this.doorbell) return true;
    const shortcuts = this.store.get("shortcuts") || {};
    const shortcutConfig = shortcuts[shortcut];
    const isEnabled = shortcutConfig ? shortcutConfig.enabled !== false : true;

    if (!isEnabled || !this.enabled) {
      console.log(`快捷鍵 ${shortcut} 已停用`);
      return false;
    }

    const key = shortcutConfig?.key || this.defaultKeys[shortcut];
    if (!key) {
      console.log(`快捷鍵 ${shortcut} 無有效按鍵組合`);
      return false;
    }

    try {
      // 先取消註冊（避免重複）
      if (this.globalShortcut.isRegistered(key)) {
        this.globalShortcut.unregister(key);
      }

      console.log(`嘗試註冊快捷鍵: ${shortcut} -> ${key}`);
      const success = this.globalShortcut.register(key, callback);
      if (success) {
        this.shortcuts.set(shortcut, { key, callback });
        console.log(`成功註冊快捷鍵: ${shortcut} -> ${key}`);
      } else {
        console.error(`註冊快捷鍵失敗: ${shortcut} -> ${key}`);
      }
      return success;
    } catch (error) {
      console.error(`Failed to register shortcut ${shortcut}:`, error);
      return false;
    }
  }

  unregister(shortcut) {
    const data = this.shortcuts.get(shortcut);
    if (!data) return false;
    try {
      this.globalShortcut.unregister(data.key);
      this.shortcuts.delete(shortcut);
      return true;
    } catch (error) {
      console.error(`Failed to unregister shortcut ${shortcut}:`, error);
      return false;
    }
  }

  unregisterAll() {
    this.shortcuts.forEach((data, shortcut) => {
      this.unregister(shortcut);
    });
  }

  // 目前註冊了哪些（設定頁診斷用）：{ region: "Alt+A", ... }
  registeredKeys() {
    const registered = {};
    this.shortcuts.forEach((val, type) => {
      registered[type] = val?.key || null;
    });
    return registered;
  }

  // 套用一份已正規化的快捷鍵設定：全部取消 → 存檔 → 照設定重新註冊。
  // 回傳逐項的失敗與警告，設定頁拿來提示；不需要提示的呼叫端可以不看。
  applyConfig(normalized, callbacks) {
    const failures = [];
    const warnings = [];
    this.unregisterAll();
    this.store.set("shortcuts", normalized);
    if (normalized.enabled === false) return { failures, warnings };

    SHORTCUT_TYPES.forEach((type) => {
      const cfg = normalized[type];
      if (!cfg || cfg.enabled === false) return;
      const key = cfg.key || this.defaultKeys[type];
      if (!isSupportedAccelerator(key)) {
        failures.push({ type, key, reason: UNSUPPORTED_REASON });
        return;
      }
      // Windows 上 PrintScreen 搭配修飾鍵在部分系統可能無法註冊
      if (this.platform === "win32" && key.includes("PrintScreen") && key.includes("+")) {
        warnings.push({ type, key, reason: "Windows 可能不支援帶修飾鍵的 PrintScreen 快捷鍵" });
      }
      if (this.register(type, callbacks[type])) return;
      failures.push({
        type,
        key,
        reason: this.globalShortcut.isRegistered(key)
          ? "按鍵已被其他程式或系統佔用"
          : "Electron 無法註冊該快捷鍵（可能被系統保留）",
      });
    });
    return { failures, warnings };
  }

  // 已啟用卻一個都沒註冊到時補註冊（視窗取得焦點時的自我修復）
  reRegisterMissing(shortcuts, callbacks) {
    SHORTCUT_TYPES.forEach((type) => {
      const cfg = shortcuts[type];
      if (!cfg || cfg.enabled === false) return;
      const key = cfg.key || this.defaultKeys[type];
      if (!this.globalShortcut.isRegistered(key)) {
        this.register(type, callbacks[type]);
      }
    });
  }
}

module.exports = { ShortcutManager, DEFAULT_KEYS };
