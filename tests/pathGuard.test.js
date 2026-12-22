const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs").promises;
const os = require("os");
const path = require("path");
const {
  canDeleteImage,
  wantsTrash,
  resolveOpenableFolder,
  filterGalleryTabs,
  mergeRendererSettings,
} = require("../src/lib/pathGuard");

// 資安回歸：這些檢查擋的是「頁面被塞進別人的程式之後」能叫主進程做的事。

const gallery = path.join(os.tmpdir(), "duckshot-guard", "gallery");
const other = path.join(os.tmpdir(), "duckshot-guard", "documents");

test("刪檔：圖庫資料夾裡的圖片可以刪", () => {
  assert.equal(canDeleteImage(path.join(gallery, "shot.png"), [gallery]), true);
  assert.equal(canDeleteImage(path.join(gallery, "SHOT.JPG"), [gallery]), true);
});

test("刪檔：圖庫以外的檔案不能刪", () => {
  assert.equal(canDeleteImage(path.join(other, "report.docx"), [gallery]), false);
  assert.equal(canDeleteImage(path.join(other, "photo.png"), [gallery]), false);
});

test("刪檔：用 .. 繞出圖庫、子資料夾、非圖片、非字串都不行", () => {
  assert.equal(canDeleteImage(path.join(gallery, "..", "documents", "photo.png"), [gallery]), false);
  assert.equal(canDeleteImage(path.join(gallery, "sub", "photo.png"), [gallery]), false);
  assert.equal(canDeleteImage(path.join(gallery, "settings.json"), [gallery]), false);
  assert.equal(canDeleteImage(null, [gallery]), false);
  assert.equal(canDeleteImage(path.join(gallery, "shot.png"), []), false);
});

test("刪檔：沒給 options 時是丟資源回收桶，不是永久刪除", () => {
  assert.equal(wantsTrash(undefined), true);
  assert.equal(wantsTrash(null), true);
  assert.equal(wantsTrash({}), true);
  assert.equal(wantsTrash({ toTrash: true }), true);
  assert.equal(wantsTrash({ toTrash: false }), false);
});

test("開資料夾：圖庫資料夾可以開", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "duckshot-open-"));
  const opened = await resolveOpenableFolder(dir, { allowedDirs: [dir], stat: fs.stat });
  assert.equal(opened, path.resolve(dir));
});

test("開資料夾：執行檔、圖庫外的資料夾、網路路徑都拒絕", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "duckshot-open-"));
  const exe = path.join(dir, "evil.exe");
  await fs.writeFile(exe, "x");
  const deps = { allowedDirs: [dir], stat: fs.stat };

  await assert.rejects(resolveOpenableFolder(exe, deps));
  await assert.rejects(resolveOpenableFolder(os.tmpdir(), deps));
  await assert.rejects(resolveOpenableFolder("\\\\attacker\\share\\x.exe", deps));
  await assert.rejects(resolveOpenableFolder("C:\\Windows\\System32\\calc.exe", deps));
  await assert.rejects(resolveOpenableFolder(undefined, deps));
});

test("開資料夾：白名單裡的路徑如果其實是檔案也拒絕", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "duckshot-open-"));
  const file = path.join(dir, "run.bat");
  await fs.writeFile(file, "x");
  await assert.rejects(resolveOpenableFolder(file, { allowedDirs: [file], stat: fs.stat }), /不是資料夾/);
});

test("分頁清單：頁面不能自己加一個主進程沒看過的資料夾", () => {
  const tabs = [
    { name: "DuckShot", path: gallery },
    { name: "偷渡", path: "C:\\Users\\victim\\Documents" },
    { name: "網路", path: "\\\\attacker\\share" },
    null,
    { name: "沒有路徑" },
  ];
  assert.deepEqual(filterGalleryTabs(tabs, [gallery]), [{ name: "DuckShot", path: gallery }]);
  assert.deepEqual(filterGalleryTabs("not-an-array", [gallery]), []);
});

test("分頁清單：用對話框選過的資料夾留得下來", () => {
  const picked = path.join(os.tmpdir(), "duckshot-guard", "picked");
  const tabs = [{ name: "DuckShot", path: gallery }, { name: "picked", path: picked }];
  assert.deepEqual(filterGalleryTabs(tabs, [gallery, picked]), tabs);
});

test("存設定：頁面改不了儲存資料夾和分頁清單", () => {
  const current = { theme: "light", saveDirectory: gallery, customSavePath: true, galleryTabs: [{ name: "a", path: gallery }] };
  const incoming = { theme: "dark", saveDirectory: "\\\\attacker\\share", customSavePath: false, galleryTabs: [{ name: "x", path: "C:\\" }] };
  const merged = mergeRendererSettings(incoming, current);

  assert.equal(merged.theme, "dark");
  assert.equal(merged.saveDirectory, gallery);
  assert.equal(merged.customSavePath, true);
  assert.deepEqual(merged.galleryTabs, current.galleryTabs);
});

test("存設定：主進程沒有的路徑鍵，頁面也塞不進來；不是物件就拒絕", () => {
  const merged = mergeRendererSettings({ theme: "dark", galleryTabs: [{ name: "x", path: "C:\\" }] }, { theme: "light" });
  assert.equal("galleryTabs" in merged, false);
  assert.throws(() => mergeRendererSettings(null, {}));
  assert.throws(() => mergeRendererSettings("x", {}));
  assert.throws(() => mergeRendererSettings([], {}));
});

test("圖庫資料夾：改了儲存位置後，主進程交出去過的舊資料夾仍然算", () => {
  const { collectGalleryDirs } = require("../src/lib/pathGuard");
  const oldDir = path.join(os.tmpdir(), "duckshot-guard", "old");
  const newDir = path.join(os.tmpdir(), "duckshot-guard", "new");
  const dirs = collectGalleryDirs({
    validSaveDir: newDir,
    configuredSaveDir: newDir,
    tabs: undefined, // 第一次啟動還沒存過分頁
    servedDirs: new Set([oldDir]),
  });

  assert.equal(canDeleteImage(path.join(oldDir, "shot.png"), dirs), true);
  assert.equal(canDeleteImage(path.join(newDir, "shot.png"), dirs), true);
  assert.equal(canDeleteImage(path.join(other, "shot.png"), dirs), false);
});

test("圖庫資料夾：空值、非字串、壞掉的分頁都被濾掉", () => {
  const { collectGalleryDirs } = require("../src/lib/pathGuard");
  const dirs = collectGalleryDirs({
    validSaveDir: gallery,
    configuredSaveDir: "",
    tabs: [null, { name: "x" }, { path: 42 }, { path: other }],
    servedDirs: new Set(),
  });
  assert.deepEqual(dirs, [gallery, other]);
});
