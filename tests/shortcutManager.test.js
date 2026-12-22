const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ShortcutManager, DEFAULT_KEYS } = require("../src/lib/shortcutManager");

// 假的 globalShortcut：記下呼叫順序；taken 裡的鍵註冊會失敗（像被別的程式佔用）
function makeGlobalShortcut({ taken = [], held = [] } = {}) {
  const registered = new Map();
  const calls = [];
  return {
    calls,
    registered,
    isRegistered: (key) => { calls.push(["isRegistered", key]); return registered.has(key) || held.includes(key); },
    register: (key, cb) => {
      calls.push(["register", key]);
      if (taken.includes(key)) return false;
      registered.set(key, cb);
      return true;
    },
    unregister: (key) => { calls.push(["unregister", key]); registered.delete(key); },
  };
}

function makeStore(initial = {}) {
  const data = { ...initial };
  const sets = [];
  return { data, sets, get: (k) => data[k], set: (k, v) => { sets.push([k, v]); data[k] = v; } };
}

function quiet(t) {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
}

const noop = () => {};
const callbacks = { region: noop, fullscreen: noop, window: noop };

test("預設按鍵", () => {
  assert.deepEqual(DEFAULT_KEYS, { region: "Alt+A", fullscreen: "PrintScreen", window: "Alt+W" });
});

test("register：沒設定時用預設鍵註冊並記下來", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  assert.equal(m.register("region", noop), true);

  assert.equal(gs.registered.has("Alt+A"), true);
  assert.deepEqual(m.registeredKeys(), { region: "Alt+A" });
});

test("register：設定裡的鍵優先；已註冊過的先取消再註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  gs.registered.set("F8", noop);
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore({ shortcuts: { region: { key: "F8" } } }) });

  assert.equal(m.register("region", noop), true);

  assert.deepEqual(gs.calls, [["isRegistered", "F8"], ["unregister", "F8"], ["register", "F8"]]);
});

test("register：該項停用就不註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore({ shortcuts: { region: { key: "F8", enabled: false } } }) });

  assert.equal(m.register("region", noop), false);
  assert.deepEqual(gs.calls, []);
});

test("register：不認得的名稱又沒設定鍵 → 不註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  assert.equal(m.register("nope", noop), false);
  assert.deepEqual(gs.calls, []);
});

test("register：系統拒絕時回 false 且不記錄", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut({ taken: ["Alt+A"] });
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  assert.equal(m.register("region", noop), false);
  assert.equal(m.shortcuts.size, 0);
});

test("register：globalShortcut 丟例外時回 false", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  gs.register = () => { throw new Error("boom"); };
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  assert.equal(m.register("region", noop), false);
});

test("門鈴模式：register 直接回 true，完全不碰 globalShortcut", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });
  m.doorbell = true;

  assert.equal(m.register("region", noop), true);
  assert.deepEqual(gs.calls, []);
  assert.equal(m.shortcuts.size, 0);
});

test("unregister / unregisterAll：取消後清掉記錄", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });
  m.register("region", noop);
  m.register("window", noop);

  assert.equal(m.unregister("nope"), false);
  assert.equal(m.unregister("region"), true);
  assert.deepEqual(m.registeredKeys(), { window: "Alt+W" });

  m.unregisterAll();
  assert.equal(m.shortcuts.size, 0);
  assert.equal(gs.registered.size, 0);
});

test("applyConfig：先全部取消、存檔、再照設定註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const store = makeStore();
  const m = new ShortcutManager({ globalShortcut: gs, store, platform: "win32" });
  m.register("region", noop);
  gs.calls.length = 0;

  const normalized = { enabled: true, region: { key: "Ctrl+Shift+A", enabled: true }, window: { key: "Alt+W", enabled: false } };
  const result = m.applyConfig(normalized, callbacks);

  assert.deepEqual(result, { failures: [], warnings: [] });
  assert.deepEqual(gs.calls[0], ["unregister", "Alt+A"]);
  assert.deepEqual(store.sets, [["shortcuts", normalized]]);
  assert.deepEqual(m.registeredKeys(), { region: "Ctrl+Shift+A" });
});

test("applyConfig：總開關關掉 → 存檔但一個都不註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const store = makeStore();
  const m = new ShortcutManager({ globalShortcut: gs, store });

  const result = m.applyConfig({ enabled: false, region: { key: "F8" } }, callbacks);

  assert.deepEqual(result, { failures: [], warnings: [] });
  assert.equal(store.sets.length, 1);
  assert.deepEqual(gs.calls, []);
});

test("applyConfig：沒寫 key 的用預設鍵", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  m.applyConfig({ fullscreen: { enabled: true } }, callbacks);

  assert.deepEqual(m.registeredKeys(), { fullscreen: "PrintScreen" });
});

test("applyConfig：不支援的組合記成失敗，不嘗試註冊", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  const { failures } = m.applyConfig({ region: { key: "Ctrl+Alt+Shift+S" } }, callbacks);

  assert.deepEqual(failures, [{
    type: "region",
    key: "Ctrl+Alt+Shift+S",
    reason: "本版本僅支援單鍵（F1~F12/PrintScreen）或 2 鍵（1 修飾鍵 + 1 主鍵）",
  }]);
  assert.deepEqual(gs.calls, []);
});

test("applyConfig：Windows 上帶修飾鍵的 PrintScreen 給警告但照樣註冊", (t) => {
  quiet(t);
  const win = new ShortcutManager({ globalShortcut: makeGlobalShortcut(), store: makeStore(), platform: "win32" });
  const mac = new ShortcutManager({ globalShortcut: makeGlobalShortcut(), store: makeStore(), platform: "darwin" });
  const cfg = { fullscreen: { key: "Ctrl+PrintScreen" } };

  const onWin = win.applyConfig(cfg, callbacks);
  const onMac = mac.applyConfig(cfg, callbacks);

  assert.deepEqual(onWin.warnings, [{ type: "fullscreen", key: "Ctrl+PrintScreen", reason: "Windows 可能不支援帶修飾鍵的 PrintScreen 快捷鍵" }]);
  assert.deepEqual(onWin.failures, []);
  assert.deepEqual(win.registeredKeys(), { fullscreen: "Ctrl+PrintScreen" });
  assert.deepEqual(onMac.warnings, []);
});

test("applyConfig：註冊失敗時分辨「被佔用」與「系統保留」", (t) => {
  quiet(t);
  const occupied = new ShortcutManager({ globalShortcut: makeGlobalShortcut({ taken: ["Alt+A"], held: ["Alt+A"] }), store: makeStore({ shortcuts: { region: { key: "Alt+A" } } }) });
  const reserved = new ShortcutManager({ globalShortcut: makeGlobalShortcut({ taken: ["Alt+A"] }), store: makeStore({ shortcuts: { region: { key: "Alt+A" } } }) });
  const cfg = { region: { key: "Alt+A" } };

  assert.equal(occupied.applyConfig(cfg, callbacks).failures[0].reason, "按鍵已被其他程式或系統佔用");
  assert.equal(reserved.applyConfig(cfg, callbacks).failures[0].reason, "Electron 無法註冊該快捷鍵（可能被系統保留）");
});

test("reRegisterMissing：只補還沒註冊到的、沒停用的", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut({ held: ["Alt+W"] });
  const shortcuts = { region: { key: "F8" }, fullscreen: { key: "F9", enabled: false }, window: { key: "Alt+W" } };
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore({ shortcuts }) });

  m.reRegisterMissing(shortcuts, callbacks);

  assert.deepEqual(m.registeredKeys(), { region: "F8" });
});

test("reRegisterMissing：設定裡沒有的種類不補", (t) => {
  quiet(t);
  const gs = makeGlobalShortcut();
  const m = new ShortcutManager({ globalShortcut: gs, store: makeStore() });

  m.reRegisterMissing({}, callbacks);

  assert.deepEqual(gs.calls, []);
});
