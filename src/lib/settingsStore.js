// settings.json 的讀寫。檔案位置與家目錄由外面注入，測試可以指到暫存資料夾。
const fsSync = require("fs");
const path = require("path");

const fs = fsSync.promises;

function defaultSaveDirectory(homedir) {
  return path.join(homedir, "Pictures", "DuckShot");
}

class SettingsStore {
  constructor({ settingsPath, homedir }) {
    this.settingsPath = settingsPath;
    this.homedir = homedir;
    // 同步載入設定，確保 app 啟動時（註冊全域快捷鍵前）設定已就緒，
    // 避免快捷鍵以預設值註冊、要重新儲存設定才生效的問題。
    this.settings = {};
    this.loadSync();
  }

  loadSync() {
    try {
      const data = fsSync.readFileSync(this.settingsPath, "utf8");
      this.settings = JSON.parse(data);
      this.migrate();
    } catch (error) {
      this.settings = this.defaultSettings();
      this.save();
    }
  }

  // 設定遷移：把舊版的桌面預設儲存路徑改為新的「圖片/DuckShot」
  migrate() {
    try {
      const sd = this.settings.saveDirectory;
      const isOldDesktopDefault =
        typeof sd === "string" && /[\\/](Desktop|桌面)\/?$/i.test(sd.trim());
      // 只有在使用者沒有自訂儲存路徑時才遷移，避免覆蓋使用者的選擇
      const userCustomized = this.settings.customSavePath === true;
      if (isOldDesktopDefault && !userCustomized) {
        this.settings.saveDirectory = defaultSaveDirectory(this.homedir);
        this.save();
        console.log("[settings] migrated saveDirectory: Desktop -> Pictures/DuckShot");
      }
    } catch (e) {
      console.warn("[settings] migrate failed:", e.message);
    }
  }

  defaultSettings() {
    return {
      theme: "light",
      // 預設儲存到「圖片」資料夾下的 DuckShot 子目錄（可在設定中覆蓋）
      saveDirectory: defaultSaveDirectory(this.homedir),
      // 僅在開發模式且此設定為 true 時才會自動開啟 DevTools
      openDevTools: false,
      // 影像/畫質相關設定
      highDpiCapture: true, // 啟用高 DPI 擷取（DPR 感知）
      smoothing: false, // 預設關閉影像平滑，避免文字模糊
      captureQuality: "highest", // 擷取品質：highest, high, medium
    };
  }

  async save() {
    try {
      await fs.mkdir(path.dirname(this.settingsPath), { recursive: true });
      await fs.writeFile(this.settingsPath, JSON.stringify(this.settings, null, 2));
    } catch (error) {
      console.error("Error saving settings:", error);
    }
  }

  get(key) {
    return this.settings[key];
  }

  set(key, value) {
    this.settings[key] = value;
    this.save();
  }

  get store() {
    return this.settings;
  }

  set store(newSettings) {
    this.settings = newSettings;
    this.save();
  }
}

module.exports = { SettingsStore };
