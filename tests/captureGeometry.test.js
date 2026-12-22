const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { placeToolbar } = require("../renderer/js/captureGeometry");

const VIEW = { width: 1920, height: 1080 };
const BAR = { width: 210, height: 60 };

test("放得下就放選取框上方置中，離選取框 8px", () => {
  const pos = placeToolbar({ x: 500, y: 400, width: 300, height: 200 }, BAR, VIEW);
  assert.deepEqual(pos, { left: 545, top: 332 });
});

test("上方不夠（要留 10px 邊界）就放下方", () => {
  const sel = { x: 500, y: 77, width: 300, height: 200 }; // 77 - 8 - 60 = 9 < 10
  assert.deepEqual(placeToolbar(sel, BAR, VIEW), { left: 545, top: 285 });
  // 剛好 10 就還是上方
  assert.deepEqual(placeToolbar({ ...sel, y: 78 }, BAR, VIEW), { left: 545, top: 10 });
});

test("上下都不夠就放左側垂直置中", () => {
  const sel = { x: 600, y: 20, width: 300, height: 1040 };
  assert.deepEqual(placeToolbar(sel, BAR, VIEW), { left: 382, top: 510 });
});

test("上、下、左都不夠就放右側", () => {
  const sel = { x: 100, y: 20, width: 300, height: 1040 };
  assert.deepEqual(placeToolbar(sel, BAR, VIEW), { left: 408, top: 510 });
});

test("整個螢幕都選了：四邊都放不下，放下方再夾回視窗內", () => {
  const sel = { x: 0, y: 0, width: 1920, height: 1080 };
  assert.deepEqual(placeToolbar(sel, BAR, VIEW), { left: 855, top: 1010 });
});

test("選取框貼著左右邊：水平位置夾在離邊界 10px", () => {
  assert.equal(placeToolbar({ x: 0, y: 400, width: 40, height: 40 }, BAR, VIEW).left, 10);
  assert.equal(placeToolbar({ x: 1880, y: 400, width: 40, height: 40 }, BAR, VIEW).left, 1700);
});

test("工具列比視窗還寬：以左上的 10px 為準", () => {
  const pos = placeToolbar({ x: 50, y: 50, width: 20, height: 20 }, { width: 400, height: 60 }, { width: 300, height: 200 });
  assert.deepEqual(pos, { left: 10, top: 78 });
});

test("小數座標四捨五入", () => {
  const pos = placeToolbar({ x: 500.4, y: 400.6, width: 301, height: 200 }, { width: 210.5, height: 60.25 }, VIEW);
  assert.deepEqual(pos, { left: 546, top: 332 });
});

test("不改到傳進來的物件", () => {
  const sel = Object.freeze({ x: 0, y: 0, width: 1920, height: 1080 });
  const bar = Object.freeze({ ...BAR });
  const view = Object.freeze({ ...VIEW });
  assert.doesNotThrow(() => placeToolbar(sel, bar, view));
});

test("capture.html 在覆蓋層的類別之前載入 captureGeometry.js，兩個定位方法都用它", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "renderer", "capture.html"), "utf8");
  const scriptAt = html.indexOf('<script src="js/captureGeometry.js"></script>');
  assert.ok(scriptAt > 0, "沒載入 captureGeometry.js");
  assert.ok(scriptAt < html.indexOf("class HighDPICaptureSystem"), "要在類別定義之前載入");
  assert.equal((html.match(/CaptureGeometry\.placeToolbar\(/g) || []).length, 1, "定位計算只該有一處");
  assert.equal((html.match(/this\.toolbarPosition\(\)/g) || []).length, 2, "showToolbar 與 updateToolbarPosition 各用一次");
});
