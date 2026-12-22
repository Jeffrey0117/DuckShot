const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  SHORTCUT_TYPES,
  normalizeAccelerator,
  isSupportedAccelerator,
  normalizeShortcutKeys,
  normalizeSavedShortcuts,
} = require("../src/lib/shortcutConfig");

test("三種截圖快捷鍵的名稱與順序", () => {
  assert.deepEqual(SHORTCUT_TYPES, ["region", "fullscreen", "window"]);
});

test("normalizeAccelerator：別名換成 Electron 的寫法", () => {
  assert.equal(normalizeAccelerator("Control+A"), "Ctrl+A");
  assert.equal(normalizeAccelerator("Option+W"), "Alt+W");
  assert.equal(normalizeAccelerator("Ctrl+Return"), "Ctrl+Enter");
});

test("normalizeAccelerator：修飾鍵排成固定順序，主鍵放最後", () => {
  assert.equal(normalizeAccelerator("Shift+Alt+Ctrl+S"), "Ctrl+Alt+Shift+S");
  assert.equal(normalizeAccelerator("A+Ctrl"), "Ctrl+A");
  assert.equal(normalizeAccelerator("Super+CommandOrControl+X"), "CommandOrControl+Super+X");
});

test("normalizeAccelerator：多個主鍵只留最後一個，重複的修飾鍵只留一個", () => {
  assert.equal(normalizeAccelerator("Ctrl+A+B"), "Ctrl+B");
  assert.equal(normalizeAccelerator("Ctrl+Ctrl+A"), "Ctrl+A");
  assert.equal(normalizeAccelerator("Ctrl++A"), "Ctrl+A");
});

test("normalizeAccelerator：單鍵與只有修飾鍵的照樣處理", () => {
  assert.equal(normalizeAccelerator("PrintScreen"), "PrintScreen");
  assert.equal(normalizeAccelerator("F5"), "F5");
  assert.equal(normalizeAccelerator("Ctrl+Alt"), "Ctrl+Alt");
});

test("normalizeAccelerator：不是字串或空值原樣回傳", () => {
  assert.equal(normalizeAccelerator(""), "");
  assert.equal(normalizeAccelerator(null), null);
  assert.equal(normalizeAccelerator(undefined), undefined);
  assert.equal(normalizeAccelerator(42), 42);
});

test("isSupportedAccelerator：單鍵、1~2 個修飾鍵加 1 個主鍵才算", () => {
  assert.equal(isSupportedAccelerator("PrintScreen"), true);
  assert.equal(isSupportedAccelerator("Ctrl"), true); // 單一部分一律放行（現況）
  assert.equal(isSupportedAccelerator("Alt+A"), true);
  assert.equal(isSupportedAccelerator("Ctrl+Shift+S"), true);
  assert.equal(isSupportedAccelerator("Ctrl+Alt"), false); // 沒有主鍵
  assert.equal(isSupportedAccelerator("A+B"), false); // 沒有修飾鍵
  assert.equal(isSupportedAccelerator("Ctrl+Alt+Shift+S"), false); // 四鍵
  assert.equal(isSupportedAccelerator("Ctrl+A+B"), false); // 兩個主鍵
  assert.equal(isSupportedAccelerator(""), false);
  assert.equal(isSupportedAccelerator(null), false);
  assert.equal(isSupportedAccelerator(7), false);
});

test("normalizeShortcutKeys：只正規化 key，不補 enabled，也不改到傳進來的物件", () => {
  const input = {
    enabled: false,
    region: { key: "Shift+Control+A" },
    fullscreen: { key: "PrintScreen", enabled: false },
    window: { enabled: true },
    extra: "留著",
  };
  const copy = JSON.parse(JSON.stringify(input));

  const out = normalizeShortcutKeys(input);

  assert.deepEqual(out, {
    enabled: false,
    region: { key: "Ctrl+Shift+A" },
    fullscreen: { key: "PrintScreen", enabled: false },
    window: { enabled: true },
    extra: "留著",
  });
  assert.deepEqual(input, copy);
  assert.notEqual(out.region, input.region);
});

test("normalizeShortcutKeys：沒給東西回空物件", () => {
  assert.deepEqual(normalizeShortcutKeys(undefined), {});
  assert.deepEqual(normalizeShortcutKeys(null), {});
});

test("normalizeSavedShortcuts：新結構補上沒寫的 enabled", () => {
  const out = normalizeSavedShortcuts({
    region: { key: "Control+A" },
    window: { key: "Alt+W", enabled: false },
  });
  assert.deepEqual(out, {
    region: { key: "Ctrl+A", enabled: true },
    window: { key: "Alt+W", enabled: false },
    enabled: true,
  });
});

test("normalizeSavedShortcuts：新結構保留總開關為關", () => {
  const out = normalizeSavedShortcuts({ enabled: false, fullscreen: { key: "F9" } });
  assert.deepEqual(out, { enabled: false, fullscreen: { key: "F9", enabled: true } });
});

test("normalizeSavedShortcuts：舊結構轉成新結構，空字串的不產生", () => {
  const out = normalizeSavedShortcuts({
    regionCapture: " Control+Shift+A ",
    fullScreenCapture: "",
    activeWindowCapture: "Option+W",
  });
  assert.deepEqual(out, {
    enabled: true,
    region: { key: "Ctrl+Shift+A", enabled: true },
    window: { key: "Alt+W", enabled: true },
  });
});

test("normalizeSavedShortcuts：舊結構的 enableHotkeys:false 變成 enabled:false", () => {
  assert.deepEqual(normalizeSavedShortcuts({ enableHotkeys: false, regionCapture: "F8" }), {
    enabled: false,
    region: { key: "F8", enabled: true },
  });
});

test("normalizeSavedShortcuts：只有總開關、沒有任何一種截圖時走舊結構那條路（enabled 會被重設為開）", () => {
  // 現況：{ enabled:false } 沒有 region/fullscreen/window → 當成舊結構，看的是 enableHotkeys
  assert.deepEqual(normalizeSavedShortcuts({ enabled: false }), { enabled: true });
  assert.deepEqual(normalizeSavedShortcuts({}), { enabled: true });
  assert.deepEqual(normalizeSavedShortcuts(undefined), { enabled: true });
});
