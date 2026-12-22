const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const {
  createOpenFolderHandler,
  createDeleteFilesHandler,
  createSaveGalleryTabsHandler,
  fileUrlToPath,
} = require("../src/lib/fileIpc");

// 資安回歸：頁面被塞進別人的程式之後，能叫主進程做的事。
// 這裡用真的暫存資料夾、真的刪檔，只有 Electron 的 shell 換成記錄用的替身。

async function sandbox() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "duckshot-ipc-"));
  const gallery = path.join(root, "gallery");
  const outside = path.join(root, "documents");
  await fsp.mkdir(gallery);
  await fsp.mkdir(outside);
  return { root, gallery, outside };
}

function deleter(gallery, { trashFails = false } = {}) {
  const trashed = [];
  const handler = createDeleteFilesHandler({
    galleryDirs: async () => [gallery],
    trashItem: async (p) => {
      if (trashFails) throw new Error("no recycle bin on this drive");
      trashed.push(p);
    },
    unlink: (p) => fsp.unlink(p),
    stat: (p) => fsp.stat(p),
  });
  return { handler, trashed };
}

test("刪檔：圖庫外的檔案刪不掉，就算要求永久刪除", async () => {
  const { gallery, outside } = await sandbox();
  const victim = path.join(outside, "tax-return.pdf");
  const victimImage = path.join(outside, "family.png");
  await fsp.writeFile(victim, "important");
  await fsp.writeFile(victimImage, "important");
  const { handler, trashed } = deleter(gallery);

  const result = await handler([victim, victimImage, path.join(gallery, "..", "documents", "family.png")], { toTrash: false });

  assert.equal(result.success, false);
  assert.equal(result.deleted.length, 0);
  assert.equal(result.failed.length, 3);
  assert.equal(trashed.length, 0);
  assert.equal(await fsp.readFile(victim, "utf8"), "important");
  assert.equal(await fsp.readFile(victimImage, "utf8"), "important");
});

test("刪檔：圖庫裡的圖片照常可以丟回收桶、也可以永久刪除", async () => {
  const { gallery } = await sandbox();
  const a = path.join(gallery, "a.png");
  const b = path.join(gallery, "b.png");
  await fsp.writeFile(a, "x");
  await fsp.writeFile(b, "x");
  const { handler, trashed } = deleter(gallery);

  assert.equal((await handler([a], { toTrash: true })).success, true);
  assert.deepEqual(trashed, [a]);

  assert.equal((await handler([b], { toTrash: false })).success, true);
  assert.equal(fs.existsSync(b), false);
});

test("刪檔：沒給 options 是丟回收桶，檔案不會被永久刪掉", async () => {
  const { gallery } = await sandbox();
  const a = path.join(gallery, "a.png");
  await fsp.writeFile(a, "x");
  const { handler, trashed } = deleter(gallery);

  const result = await handler([a]);

  assert.equal(result.success, true);
  assert.deepEqual(trashed, [a]);
  assert.equal(fs.existsSync(a), true); // 替身沒有真的搬走；重點是沒走 unlink
});

test("刪檔：丟回收桶失敗就回報失敗，不會偷偷改成永久刪除", async () => {
  const { gallery } = await sandbox();
  const a = path.join(gallery, "a.png");
  await fsp.writeFile(a, "x");
  const { handler } = deleter(gallery, { trashFails: true });

  const result = await handler([a], { toTrash: true });

  assert.equal(result.success, false);
  assert.match(result.failed[0].error, /recycle bin/);
  assert.equal(fs.existsSync(a), true);
});

test("刪檔：名字像圖片的資料夾不會被整個丟掉", async () => {
  const { gallery } = await sandbox();
  const folder = path.join(gallery, "backup.png");
  await fsp.mkdir(folder);
  await fsp.writeFile(path.join(folder, "keep.txt"), "important");
  const { handler, trashed } = deleter(gallery);

  for (const options of [{ toTrash: true }, { toTrash: false }]) {
    const result = await handler([folder], options);
    assert.equal(result.success, false);
    assert.match(result.failed[0].error, /不是檔案/);
  }
  assert.deepEqual(trashed, []);
  assert.equal(await fsp.readFile(path.join(folder, "keep.txt"), "utf8"), "important");
});

test("刪檔：file:/// 形式的圖庫路徑照樣認得", async () => {
  const { gallery } = await sandbox();
  const a = path.join(gallery, "a b.png");
  await fsp.writeFile(a, "x");
  const { handler, trashed } = deleter(gallery);
  const url = "file:///" + a.replace(/\\/g, "/").replace(/^\//, "").replace(/ /g, "%20");

  assert.equal((await handler([url], { toTrash: true })).success, true);
  assert.equal(path.resolve(trashed[0]), path.resolve(a));
  assert.equal(fileUrlToPath("file:///C:/a/b%20c.png", "win32"), "C:\\a\\b c.png");
});

function opener(gallery) {
  const opened = [];
  const handler = createOpenFolderHandler({
    galleryDirs: async () => [gallery],
    defaultDir: async () => gallery,
    stat: (p) => fsp.stat(p),
    openPath: async (p) => {
      opened.push(p);
      return "";
    },
  });
  return { handler, opened };
}

test("開資料夾：執行檔、圖庫外的路徑、網路路徑都不會交給 shell.openPath", async () => {
  const { gallery, outside } = await sandbox();
  const exe = path.join(gallery, "evil.exe");
  await fsp.writeFile(exe, "x");
  const { handler, opened } = opener(gallery);

  for (const target of [exe, outside, "C:\\Windows\\System32\\calc.exe", "\\\\attacker\\share\\x.exe", 42, { path: gallery }]) {
    const result = await handler(target);
    assert.equal(result.success, false, `不該開得了 ${String(target)}`);
  }
  assert.deepEqual(opened, []);
});

test("開資料夾：圖庫資料夾可以開；沒給路徑就開預設資料夾", async () => {
  const { gallery } = await sandbox();
  const { handler, opened } = opener(gallery);

  assert.deepEqual(await handler(gallery), { success: true, path: path.resolve(gallery) });
  assert.deepEqual(await handler(undefined), { success: true, path: path.resolve(gallery) });
  assert.equal(opened.length, 2);
});

test("存分頁：頁面自己塞進來的資料夾不會被存下來", async () => {
  const { gallery, outside } = await sandbox();
  const picked = new Set();
  let stored = null;
  const handler = createSaveGalleryTabsHandler({
    galleryDirs: async () => [gallery],
    pickedDirs: () => picked,
    setTabs: (tabs) => { stored = tabs; },
  });

  await handler([{ name: "DuckShot", path: gallery }, { name: "偷渡", path: outside }]);
  assert.deepEqual(stored, [{ name: "DuckShot", path: gallery }]);

  picked.add(outside); // 使用者用對話框選過之後才認
  await handler([{ name: "DuckShot", path: gallery }, { name: "文件", path: outside }]);
  assert.deepEqual(stored, [{ name: "DuckShot", path: gallery }, { name: "文件", path: outside }]);
});

// main.js 要 Electron 才載得起來，這裡直接讀原始碼確認各個 IPC 真的接在上面的函式上
test("main.js 的 IPC 接在有檢查的函式上", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const handlerBody = (channel) => {
    const start = main.indexOf(`ipcMain.handle("${channel}"`);
    assert.ok(start >= 0, `找不到 ${channel}`);
    const next = main.indexOf("ipcMain.", start + 10);
    return main.slice(start, next < 0 ? undefined : next);
  };

  assert.match(handlerBody("open-folder"), /=> openFolder\(folderPath\)/);
  assert.match(handlerBody("delete-files"), /await deleteFiles\(paths, options\)/);
  assert.match(handlerBody("save-gallery-tabs"), /=> saveGalleryTabs\(tabs\)/);
  assert.match(main, /const openFolder = createOpenFolderHandler\(/);
  assert.match(main, /const deleteFiles = createDeleteFilesHandler\(/);
  assert.match(main, /const saveGalleryTabs = createSaveGalleryTabsHandler\(/);
  // 整個 main.js 只有這兩處能開路徑 / 刪檔，而且都在注入給上面函式的地方
  assert.equal((main.match(/shell\.openPath\(/g) || []).length, 1);
  assert.equal((main.match(/shell\.trashItem\(/g) || []).length, 1);
  assert.equal((main.match(/fs\.unlink\(/g) || []).length, 1);

  const save = handlerBody("save-settings");
  assert.match(save, /settings = mergeRendererSettings\(incoming, store\.store\)/);
  assert.ok(!/store\.store = incoming/.test(save));

  const upload = handlerBody("upload-duk");
  assert.match(upload, /buildChainForRequest\(/);
  assert.ok(!/urusaiToken/.test(upload), "upload-duk 不該再拿頁面傳來的金鑰當 URUSAI token");

  assert.match(main, /createDeleteFilesHandler\(\{[^}]*stat: \(p\) => fs\.stat\(p\)/);
  assert.match(main, /servedDirs: this\.servedDirs/);
  assert.match(handlerBody("get-gallery-tabs"), /this\.servedDirs\.add\(saveDir\)/);

  const pick = handlerBody("pick-directory");
  assert.match(pick, /this\.pickedDirs\.add\(/);
});
