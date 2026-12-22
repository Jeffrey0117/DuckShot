const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { SettingsStore } = require("../src/lib/settingsStore");

const HOME = path.join("C:", "Users", "u");
const DEFAULT_DIR = path.join(HOME, "Pictures", "DuckShot");

function tempSettingsPath(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "duckshot-settings-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "nested", "settings.json");
}

function writeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

const readSettings = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// store 的寫檔是「發出去不等」。測試要等它自己發出的每一次寫入都落地再讀檔，
// 不能另外再呼叫一次 save()：兩個寫入同時打同一個檔，磁碟慢的時候會讀到寫一半的內容。
function trackSaves(t) {
  const pending = [];
  const realSave = SettingsStore.prototype.save;
  t.mock.method(SettingsStore.prototype, "save", function trackedSave() {
    const p = realSave.call(this);
    pending.push(p);
    return p;
  });
  return async () => {
    while (pending.length) await pending.shift();
  };
}

function quiet(t) {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "warn", () => {});
}

test("沒有設定檔：用預設值，並把預設值寫成檔案（資料夾一併建立）", async (t) => {
  const settled = trackSaves(t);
  const file = tempSettingsPath(t);

  const store = new SettingsStore({ settingsPath: file, homedir: HOME });
  await settled();

  const expected = {
    theme: "light",
    saveDirectory: DEFAULT_DIR,
    openDevTools: false,
    highDpiCapture: true,
    smoothing: false,
    captureQuality: "highest",
  };
  assert.deepEqual(store.store, expected);
  assert.deepEqual(readSettings(file), expected);
});

test("設定檔壞掉：退回預設值", async (t) => {
  const settled = trackSaves(t);
  const file = tempSettingsPath(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{ not json");

  const store = new SettingsStore({ settingsPath: file, homedir: HOME });
  await settled();

  assert.equal(store.get("theme"), "light");
  assert.equal(store.get("saveDirectory"), DEFAULT_DIR);
});

test("有設定檔：照檔案內容載入，不補預設值", (t) => {
  const file = tempSettingsPath(t);
  writeSettings(file, { theme: "dark", saveDirectory: "D:\\shots" });

  const store = new SettingsStore({ settingsPath: file, homedir: HOME });

  assert.deepEqual(store.store, { theme: "dark", saveDirectory: "D:\\shots" });
  assert.equal(store.get("highDpiCapture"), undefined);
});

test("遷移：舊的桌面預設路徑改成 圖片/DuckShot", async (t) => {
  const settled = trackSaves(t);
  quiet(t);
  for (const old of ["C:\\Users\\u\\Desktop", "C:/Users/u/Desktop/", "C:\\Users\\u\\桌面", "  C:\\Users\\u\\desktop  "]) {
    const file = tempSettingsPath(t);
    writeSettings(file, { saveDirectory: old });

    const store = new SettingsStore({ settingsPath: file, homedir: HOME });
    await settled();

    assert.equal(store.get("saveDirectory"), DEFAULT_DIR, old);
    assert.equal(readSettings(file).saveDirectory, DEFAULT_DIR, old);
  }
});

test("遷移：使用者自訂過（customSavePath）就不動", (t) => {
  quiet(t);
  const file = tempSettingsPath(t);
  writeSettings(file, { saveDirectory: "C:\\Users\\u\\Desktop", customSavePath: true });

  const store = new SettingsStore({ settingsPath: file, homedir: HOME });

  assert.equal(store.get("saveDirectory"), "C:\\Users\\u\\Desktop");
});

test("遷移：桌面底下的子資料夾、別的路徑都不動", (t) => {
  quiet(t);
  for (const dir of ["C:\\Users\\u\\Desktop\\shots", "D:\\MyDesktop", "D:\\pics"]) {
    const file = tempSettingsPath(t);
    writeSettings(file, { saveDirectory: dir });

    const store = new SettingsStore({ settingsPath: file, homedir: HOME });

    assert.equal(store.get("saveDirectory"), dir);
  }
});

test("set 會寫回檔案", async (t) => {
  const settled = trackSaves(t);
  const file = tempSettingsPath(t);
  writeSettings(file, { theme: "light" });
  const store = new SettingsStore({ settingsPath: file, homedir: HOME });

  store.set("theme", "dark");
  await settled();

  assert.equal(store.get("theme"), "dark");
  assert.equal(readSettings(file).theme, "dark");
});

test("store = {...} 整份換掉並寫回檔案", async (t) => {
  const settled = trackSaves(t);
  const file = tempSettingsPath(t);
  writeSettings(file, { theme: "light", alwaysOnTop: true });
  const store = new SettingsStore({ settingsPath: file, homedir: HOME });

  store.store = { theme: "dark" };
  await settled();

  assert.deepEqual(store.store, { theme: "dark" });
  assert.deepEqual(readSettings(file), { theme: "dark" });
});

test("寫檔失敗不丟例外（只記錯誤）", async (t) => {
  const settled = trackSaves(t);
  const errors = t.mock.method(console, "error", () => {});
  const file = tempSettingsPath(t);
  writeSettings(file, { theme: "light" });
  const store = new SettingsStore({ settingsPath: file, homedir: HOME });
  // 把設定檔的位置換成一個資料夾 → writeFile 一定失敗
  store.settingsPath = path.dirname(file);

  await store.save();
  await settled();

  assert.equal(errors.mock.callCount(), 1);
});
