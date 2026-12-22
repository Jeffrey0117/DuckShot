const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { registerWindowIpc } = require("../src/ipc/windowIpc");
const { registerOcrIpc } = require("../src/ipc/ocrIpc");
const { registerClipboardIpc } = require("../src/ipc/clipboardIpc");

// 假的 ipcMain：記下註冊了什麼，測試直接呼叫 handler
function makeIpcMain() {
  const handlers = new Map();
  const listeners = new Map();
  return {
    handlers,
    listeners,
    handle: (channel, fn) => { assert.ok(!handlers.has(channel), `重複註冊 ${channel}`); handlers.set(channel, fn); },
    on: (channel, fn) => { assert.ok(!listeners.has(channel), `重複註冊 ${channel}`); listeners.set(channel, fn); },
    invoke: (channel, ...args) => handlers.get(channel)({ sender: null }, ...args),
    emit: (channel, event, ...args) => listeners.get(channel)(event || { sender: null }, ...args),
  };
}

function makeStore(initial = {}) {
  const data = { ...initial };
  return { data, get: (k) => data[k], set: (k, v) => { data[k] = v; } };
}

function makeWindow({ maximized = false, onTop = false, destroyed = false } = {}) {
  const calls = [];
  const win = {
    calls,
    webContents: { sent: [], send(channel, payload) { this.sent.push([channel, payload]); } },
    isDestroyed: () => destroyed,
    isMaximized: () => maximized,
    isAlwaysOnTop: () => onTop,
    minimize: () => calls.push(["minimize"]),
    maximize: () => { maximized = true; calls.push(["maximize"]); },
    unmaximize: () => { maximized = false; calls.push(["unmaximize"]); },
    close: () => calls.push(["close"]),
    setAlwaysOnTop: (...args) => { onTop = !!args[0]; calls.push(["setAlwaysOnTop", ...args]); },
    setVisibleOnAllWorkspaces: (v) => calls.push(["setVisibleOnAllWorkspaces", v]),
  };
  return win;
}

function quiet(t) {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
}

// ---- 視窗控制 ----

test("視窗控制：縮小、關閉、最大化會切換", () => {
  const ipcMain = makeIpcMain();
  const app = { mainWindow: makeWindow() };
  registerWindowIpc({ ipcMain, store: makeStore(), app });

  ipcMain.emit("minimize-window");
  ipcMain.emit("maximize-window");
  ipcMain.emit("maximize-window");
  ipcMain.emit("close-window");

  assert.deepEqual(app.mainWindow.calls, [["minimize"], ["maximize"], ["unmaximize"], ["close"]]);
});

test("視窗控制：沒有主視窗時什麼都不做，也不丟例外", () => {
  const ipcMain = makeIpcMain();
  const store = makeStore();
  registerWindowIpc({ ipcMain, store, app: { mainWindow: null } });

  for (const ch of ["minimize-window", "maximize-window", "close-window"]) ipcMain.emit(ch);
  ipcMain.emit("toggle-always-on-top", null, true);
  ipcMain.emit("set-always-on-top", null, true);

  assert.deepEqual(store.data, {}); // 沒有視窗就不存設定
});

test("視窗控制：主視窗是註冊之後才建的也認得（每次呼叫才讀 app.mainWindow）", () => {
  const ipcMain = makeIpcMain();
  const app = { mainWindow: null };
  registerWindowIpc({ ipcMain, store: makeStore(), app });

  app.mainWindow = makeWindow();
  ipcMain.emit("minimize-window");

  assert.deepEqual(app.mainWindow.calls, [["minimize"]]);
});

test("toggle-always-on-top：用 normal 層級、關掉全工作區顯示、存設定", () => {
  const ipcMain = makeIpcMain();
  const store = makeStore();
  const app = { mainWindow: makeWindow() };
  registerWindowIpc({ ipcMain, store, app });

  ipcMain.emit("toggle-always-on-top", null, 1);

  assert.deepEqual(app.mainWindow.calls, [["setAlwaysOnTop", true, "normal"], ["setVisibleOnAllWorkspaces", false]]);
  assert.equal(store.data.alwaysOnTop, true);
});

test("set-always-on-top：不指定層級（跟 toggle 不同），存設定", (t) => {
  quiet(t);
  const ipcMain = makeIpcMain();
  const store = makeStore();
  const app = { mainWindow: makeWindow() };
  registerWindowIpc({ ipcMain, store, app });

  ipcMain.emit("set-always-on-top", null, 0);

  assert.deepEqual(app.mainWindow.calls, [["setAlwaysOnTop", false]]);
  assert.equal(store.data.alwaysOnTop, false);
});

test("主視窗已銷毀：置頂不動、不存設定", () => {
  const ipcMain = makeIpcMain();
  const store = makeStore();
  const app = { mainWindow: makeWindow({ destroyed: true }) };
  registerWindowIpc({ ipcMain, store, app });

  ipcMain.emit("toggle-always-on-top", null, true);

  assert.deepEqual(app.mainWindow.calls, []);
  assert.deepEqual(store.data, {});
});

test("get-always-on-top-state：回視窗實際狀態與設定值", () => {
  const ipcMain = makeIpcMain();
  registerWindowIpc({ ipcMain, store: makeStore({ alwaysOnTop: true }), app: { mainWindow: makeWindow({ onTop: false }) } });
  assert.deepEqual(ipcMain.invoke("get-always-on-top-state"), { success: true, winOnTop: false, setting: true });

  const noWindow = makeIpcMain();
  registerWindowIpc({ ipcMain: noWindow, store: makeStore(), app: { mainWindow: null } });
  assert.deepEqual(noWindow.invoke("get-always-on-top-state"), { success: true, winOnTop: null, setting: false });
});

test("force-clear-always-on-top：清掉視窗置頂與設定；沒有視窗也照樣清設定", () => {
  const ipcMain = makeIpcMain();
  const store = makeStore({ alwaysOnTop: true });
  const app = { mainWindow: makeWindow({ onTop: true }) };
  registerWindowIpc({ ipcMain, store, app });

  assert.deepEqual(ipcMain.invoke("force-clear-always-on-top"), { success: true, winOnTop: false, setting: false });
  assert.deepEqual(app.mainWindow.calls, [["setAlwaysOnTop", false, "normal"], ["setVisibleOnAllWorkspaces", false]]);
  assert.equal(store.data.alwaysOnTop, false);

  const noWindow = makeIpcMain();
  const store2 = makeStore({ alwaysOnTop: true });
  registerWindowIpc({ ipcMain: noWindow, store: store2, app: { mainWindow: null } });
  assert.deepEqual(noWindow.invoke("force-clear-always-on-top"), { success: true, winOnTop: null, setting: false });
  assert.equal(store2.data.alwaysOnTop, false);
});

// ---- OCR ----

function makeOcrApp(overrides = {}) {
  const opened = [];
  return {
    opened,
    captureActive: false,
    skipNextMainRestore: false,
    ocrResultWindow: null,
    ocrWindowReady: false,
    ocrPendingMessages: [],
    openOcrResultWindow: async (image, bounds) => { opened.push([image, bounds]); },
    track: async (_name, work) => work(),
    ...overrides,
  };
}

function registerOcr({ app = makeOcrApp(), store = makeStore(), shell = { opened: [], openExternal(u) { this.opened.push(u); } }, extractor } = {}) {
  const ipcMain = makeIpcMain();
  let loads = 0;
  registerOcrIpc({ ipcMain, store, shell, app, loadTextExtractor: () => { loads += 1; return extractor; } });
  return { ipcMain, app, store, shell, loads: () => loads };
}

test("OCR：註冊時不載辨識引擎", () => {
  const { loads } = registerOcr();
  assert.equal(loads(), 0);
});

test("ocr-recognize：圖片資料不合法就拒絕，不開視窗", async () => {
  const { ipcMain, app } = registerOcr();

  for (const bad of ["", null, undefined, 123, {}]) {
    assert.deepEqual(await ipcMain.invoke("ocr-recognize", bad, null), { success: false, error: "無效的圖片資料" });
    assert.deepEqual(await ipcMain.invoke("ocr-recognize-region", bad), { success: false, error: "無效的圖片資料" });
  }
  assert.deepEqual(app.opened, []);
});

test("ocr-recognize：座標四個數字都有限才傳下去，多餘欄位丟掉", async () => {
  const { ipcMain, app } = registerOcr();

  await ipcMain.invoke("ocr-recognize", "data:x", { x: 1, y: 2, width: 3, height: 4, extra: "no" });
  await ipcMain.invoke("ocr-recognize", "data:x", { x: 1, y: 2, width: NaN, height: 4 });
  await ipcMain.invoke("ocr-recognize", "data:x", { x: "1", y: 2, width: 3, height: 4 });
  await ipcMain.invoke("ocr-recognize", "data:x", "not an object");
  await ipcMain.invoke("ocr-recognize", "data:x", null);

  assert.deepEqual(app.opened, [
    ["data:x", { x: 1, y: 2, width: 3, height: 4 }],
    ["data:x", null],
    ["data:x", null],
    ["data:x", null],
    ["data:x", null],
  ]);
});

test("ocr-recognize：截圖進行中才標記「先不要還原主視窗」", async () => {
  const idle = registerOcr();
  await idle.ipcMain.invoke("ocr-recognize", "data:x", null);
  assert.equal(idle.app.skipNextMainRestore, false);

  const capturing = registerOcr({ app: makeOcrApp({ captureActive: true }) });
  await capturing.ipcMain.invoke("ocr-recognize", "data:x", null);
  assert.equal(capturing.app.skipNextMainRestore, true);
});

test("ocr-recognize-region：不帶座標，也不動還原旗標", async () => {
  const { ipcMain, app } = registerOcr({ app: makeOcrApp({ captureActive: true }) });

  assert.deepEqual(await ipcMain.invoke("ocr-recognize-region", "data:y"), { success: true });

  assert.deepEqual(app.opened, [["data:y", null]]);
  assert.equal(app.skipNextMainRestore, false);
});

test("ocr-recognize：開視窗失敗不影響回傳（只記錯誤）", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const app = makeOcrApp({ openOcrResultWindow: async () => { throw new Error("no window"); } });
  const { ipcMain } = registerOcr({ app });

  assert.deepEqual(await ipcMain.invoke("ocr-recognize", "data:x", null), { success: true });
  await new Promise((r) => setImmediate(r));

  assert.equal(errors.mock.callCount(), 1);
});

test("ocr-ready：只認結果視窗自己送來的；照順序送出緩衝的訊息並清空", () => {
  const win = makeWindow();
  const app = makeOcrApp({ ocrResultWindow: win, ocrPendingMessages: [["ocr-start", { a: 1 }], ["ocr-result", { b: 2 }]] });
  const { ipcMain } = registerOcr({ app });

  ipcMain.emit("ocr-ready", { sender: {} });
  assert.equal(app.ocrWindowReady, false);
  assert.equal(app.ocrPendingMessages.length, 2);

  ipcMain.emit("ocr-ready", { sender: win.webContents });
  assert.equal(app.ocrWindowReady, true);
  assert.deepEqual(app.ocrPendingMessages, []);
  assert.deepEqual(win.webContents.sent, [["ocr-start", { a: 1 }], ["ocr-result", { b: 2 }]]);
});

test("ocr-ready：沒有結果視窗時不做事", () => {
  const app = makeOcrApp({ ocrPendingMessages: [["ocr-start", {}]] });
  const { ipcMain } = registerOcr({ app });

  ipcMain.emit("ocr-ready", { sender: {} });

  assert.equal(app.ocrWindowReady, false);
  assert.equal(app.ocrPendingMessages.length, 1);
});

test("ocr-gemini：有文字回文字與顯示用的方法；沒有回錯誤；金鑰從設定讀", async () => {
  const seen = [];
  const tracked = [];
  const extractor = {
    extractWithGemini: async (image, key) => { seen.push([image, key]); return image === "empty" ? { error: "額度用完" } : { text: "你好", method: "gemini", confidence: 0.9 }; },
    formatConfidence: (method, confidence) => `${method}:${confidence}`,
  };
  const app = makeOcrApp({ track: async (name, work) => { tracked.push(name); return work(); } });
  const { ipcMain, loads } = registerOcr({ app, store: makeStore({ geminiApiKey: "k" }), extractor });

  assert.deepEqual(await ipcMain.invoke("ocr-gemini", "img"), { success: true, text: "你好", methodDisplay: "gemini:0.9" });
  assert.deepEqual(await ipcMain.invoke("ocr-gemini", "empty"), { success: false, error: "額度用完" });
  assert.deepEqual(seen, [["img", "k"], ["empty", "k"]]);
  assert.deepEqual(tracked, ["ocrGemini", "ocrGemini"]);
  assert.equal(loads(), 2);
});

test("ocr-gemini：沒設金鑰傳空字串；沒文字也沒錯誤訊息時給預設訊息；丟例外回錯誤", async () => {
  const keys = [];
  const extractor = { extractWithGemini: async (_i, key) => { keys.push(key); return {}; }, formatConfidence: () => "" };
  const ok = registerOcr({ extractor });
  assert.deepEqual(await ok.ipcMain.invoke("ocr-gemini", "img"), { success: false, error: "辨識不到文字" });
  assert.deepEqual(keys, [""]);

  const boom = registerOcr({ extractor: { extractWithGemini: async () => { throw new Error("網路斷了"); }, formatConfidence: () => "" } });
  assert.deepEqual(await boom.ipcMain.invoke("ocr-gemini", "img"), { success: false, error: "網路斷了" });
});

test("ocr-toggle-pin：切換結果視窗置頂並回新狀態；沒有視窗回 false", () => {
  const win = makeWindow({ onTop: false });
  const { ipcMain } = registerOcr({ app: makeOcrApp({ ocrResultWindow: win }) });

  assert.equal(ipcMain.invoke("ocr-toggle-pin"), true);
  assert.equal(ipcMain.invoke("ocr-toggle-pin"), false);
  assert.deepEqual(win.calls, [["setAlwaysOnTop", true], ["setAlwaysOnTop", false]]);

  assert.equal(registerOcr().ipcMain.invoke("ocr-toggle-pin"), false);
});

test("ocr-is-gemini-available：看設定裡有沒有金鑰", () => {
  assert.equal(registerOcr().ipcMain.invoke("ocr-is-gemini-available"), false);
  assert.equal(registerOcr({ store: makeStore({ geminiApiKey: "k" }) }).ipcMain.invoke("ocr-is-gemini-available"), true);
});

test("ocr-open-external：只開 https 的 Google 與 Instagram", () => {
  const { ipcMain, shell } = registerOcr();

  for (const url of [
    "https://www.google.com/search?q=a",
    "https://www.instagram.com/someone/",
    "http://www.google.com/search?q=a",
    "https://google.com/",
    "https://www.google.com.evil.tw/",
    "file:///C:/Windows/System32/calc.exe",
    "javascript:alert(1)",
    "不是網址",
    null,
  ]) ipcMain.invoke("ocr-open-external", url);

  assert.deepEqual(shell.opened, ["https://www.google.com/search?q=a", "https://www.instagram.com/someone/"]);
});

// ---- 剪貼簿 ----

function registerClipboard({ emptyImage = false, throwOnWrite = false } = {}) {
  const ipcMain = makeIpcMain();
  const written = [];
  const clipboard = {
    writeText: (t) => { if (throwOnWrite) throw new Error("剪貼簿被鎖住"); written.push(["text", t]); },
    writeImage: (img) => written.push(["image", img.from]),
  };
  const nativeImage = {
    createFromDataURL: (url) => ({ from: ["dataURL", url], isEmpty: () => emptyImage }),
    createFromBuffer: (buf) => ({ from: ["buffer", buf], isEmpty: () => emptyImage }),
  };
  registerClipboardIpc({ ipcMain, clipboard, nativeImage, toImageBuffer: (x) => `buf(${x.length})` });
  return { ipcMain, written };
}

test("clipboard-write-text：轉成字串寫入；null / undefined 寫空字串", () => {
  const { ipcMain, written } = registerClipboard();

  assert.deepEqual(ipcMain.invoke("clipboard-write-text", "hi"), { success: true });
  ipcMain.invoke("clipboard-write-text", 42);
  ipcMain.invoke("clipboard-write-text", null);
  ipcMain.invoke("clipboard-write-text", undefined);

  assert.deepEqual(written, [["text", "hi"], ["text", "42"], ["text", ""], ["text", ""]]);
});

test("clipboard-write-text：寫入失敗回錯誤，不丟例外", () => {
  const { ipcMain } = registerClipboard({ throwOnWrite: true });
  assert.deepEqual(ipcMain.invoke("clipboard-write-text", "hi"), { success: false, error: "剪貼簿被鎖住" });
});

test("clipboard-write-image：字串當 data URL，其他當位元組", () => {
  const { ipcMain, written } = registerClipboard();

  assert.deepEqual(ipcMain.invoke("clipboard-write-image", "data:image/png;base64,AA"), { success: true });
  assert.deepEqual(ipcMain.invoke("clipboard-write-image", new Uint8Array(3)), { success: true });

  assert.deepEqual(written, [["image", ["dataURL", "data:image/png;base64,AA"]], ["image", ["buffer", "buf(3)"]]]);
});

test("clipboard-write-image：沒給資料或圖是空的 → 回錯誤，不寫入", () => {
  const missing = registerClipboard();
  assert.deepEqual(missing.ipcMain.invoke("clipboard-write-image", null), { success: false, error: "缺少影像資料" });
  assert.deepEqual(missing.ipcMain.invoke("clipboard-write-image", ""), { success: false, error: "缺少影像資料" });

  const empty = registerClipboard({ emptyImage: true });
  assert.deepEqual(empty.ipcMain.invoke("clipboard-write-image", "data:x"), { success: false, error: "影像為空" });
  assert.deepEqual(empty.written, []);
});

// ---- 頻道清單：主程序註冊的 IPC 頻道就是這 43 個，搬檔案時一個都不能多、不能少 ----

const EXPECTED_CHANNELS = [
  "handle choose-save-directory", "handle clipboard-write-image", "handle clipboard-write-text",
  "handle continue-region-capture", "handle delete-files", "handle force-clear-always-on-top",
  "handle get-always-on-top-state", "handle get-desktop-sources", "handle get-gallery-tabs",
  "handle get-registered-shortcuts", "handle get-save-directory", "handle get-settings",
  "handle get-thumbnail", "handle list-screenshots", "handle move-screenshot", "handle ocr-gemini",
  "handle ocr-is-gemini-available", "handle ocr-open-external", "handle ocr-recognize",
  "handle ocr-recognize-region", "handle ocr-toggle-pin", "handle open-folder",
  "handle open-settings-window", "handle pick-directory", "handle region-capture-fallback",
  "handle save-gallery-tabs", "handle save-screenshot", "handle save-settings",
  "handle start-fullscreen-capture", "handle start-region-capture", "handle start-window-capture",
  "handle update-shortcuts", "handle upload-duk", "handle watch-folder",
  "on capture-dismiss", "on capture-drawn", "on close-window", "on maximize-window",
  "on minimize-window", "on ocr-ready", "on set-always-on-top", "on toast-resize",
  "on toggle-always-on-top",
];

function registeredChannels() {
  const srcDir = path.join(__dirname, "..", "src");
  const files = [path.join(srcDir, "main.js"), ...fs.readdirSync(path.join(srcDir, "ipc")).map((f) => path.join(srcDir, "ipc", f))];
  const found = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/ipcMain\.(handle|on)\("([^"]+)"/g)) found.push(`${m[1]} ${m[2]}`);
  }
  return found.sort();
}

test("主程序註冊的 IPC 頻道清單沒有變，也沒有重複", () => {
  assert.deepEqual(registeredChannels(), EXPECTED_CHANNELS);
});

test("preload 會 invoke 的頻道，主程序都有 handler", () => {
  const preload = fs.readFileSync(path.join(__dirname, "..", "src", "preload.js"), "utf8");
  const handled = new Set(EXPECTED_CHANNELS.filter((c) => c.startsWith("handle ")).map((c) => c.slice(7)));
  const invoked = [...preload.matchAll(/ipcRenderer\.invoke\(\s*"([^"]+)"/g)].map((m) => m[1]).filter((c) => !c.startsWith("family:"));

  assert.ok(invoked.length > 20);
  for (const channel of invoked) assert.ok(handled.has(channel), `preload 呼叫了沒人處理的 ${channel}`);
});
