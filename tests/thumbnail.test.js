const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createThumbnailHandler } = require("../src/lib/thumbnail");

// 假的 nativeImage：記下 resize 次數；empty / emptyAfterResize 模擬載不出來的圖
function makeImages({ empty = new Set(), emptyAfterResize = new Set(), throwOnResize = new Set() } = {}) {
  const resizes = [];
  const createFromPath = (p) => ({
    isEmpty: () => empty.has(p),
    resize: (opts) => {
      if (throwOnResize.has(p)) throw new Error("resize boom");
      resizes.push([p, opts]);
      return { isEmpty: () => emptyAfterResize.has(p), toDataURL: () => `data:${p}@${opts.width}#${resizes.length}` };
    },
  });
  return { createFromPath, resizes };
}

function makeStat(mtimes) {
  const calls = [];
  const stat = async (p) => {
    calls.push(p);
    if (!(p in mtimes)) throw new Error("ENOENT");
    return { mtimeMs: mtimes[p] };
  };
  return { stat, calls };
}

function quiet(t) {
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
}

test("產生縮圖：預設寬 300、quality good", async () => {
  const { createFromPath, resizes } = makeImages();
  const { stat } = makeStat({ "a.png": 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath });

  const url = await getThumbnail("a.png");

  assert.equal(url, "data:a.png@300#1");
  assert.deepEqual(resizes, [["a.png", { width: 300, quality: "good" }]]);
});

test("同一張圖同樣寬度第二次走快取：照樣問檔案資訊，但不重新縮", async () => {
  const { createFromPath, resizes } = makeImages();
  const { stat, calls } = makeStat({ "a.png": 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath });

  const first = await getThumbnail("a.png", 128);
  const second = await getThumbnail("a.png", 128);

  assert.equal(second, first);
  assert.equal(calls.length, 2);
  assert.equal(resizes.length, 1);
});

test("檔案改過（mtime 變）或寬度不同就重新產生", async () => {
  const { createFromPath, resizes } = makeImages();
  const mtimes = { "a.png": 1 };
  const { stat } = makeStat(mtimes);
  const getThumbnail = createThumbnailHandler({ stat, createFromPath });

  await getThumbnail("a.png", 128);
  await getThumbnail("a.png", 240);
  mtimes["a.png"] = 2;
  await getThumbnail("a.png", 128);

  assert.equal(resizes.length, 3);
});

test("快取滿了丟最久沒用的：A B A C 之後 B 要重做、A 不用", async () => {
  const { createFromPath, resizes } = makeImages();
  const { stat } = makeStat({ A: 1, B: 1, C: 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath, maxEntries: 2 });

  for (const p of ["A", "B", "A", "C"]) await getThumbnail(p);
  assert.equal(resizes.length, 3);

  await getThumbnail("A");
  assert.equal(resizes.length, 3);
  await getThumbnail("B");
  assert.equal(resizes.length, 4);
});

test("路徑不合法、檔案不存在、圖是空的、縮完是空的、縮圖丟例外 → 都回 null", async (t) => {
  quiet(t);
  const { createFromPath } = makeImages({
    empty: new Set(["empty.png"]),
    emptyAfterResize: new Set(["tiny.png"]),
    throwOnResize: new Set(["bad.png"]),
  });
  const { stat } = makeStat({ "empty.png": 1, "tiny.png": 1, "bad.png": 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath });

  for (const input of ["", null, undefined, 42, "missing.png", "empty.png", "tiny.png", "bad.png"]) {
    assert.equal(await getThumbnail(input), null, String(input));
  }
});

test("失敗的結果不進快取：下次照樣重試", async (t) => {
  quiet(t);
  const emptyAfterResize = new Set(["a.png"]);
  const { createFromPath, resizes } = makeImages({ emptyAfterResize });
  const { stat } = makeStat({ "a.png": 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath });

  assert.equal(await getThumbnail("a.png"), null);
  emptyAfterResize.clear();
  assert.equal(await getThumbnail("a.png"), "data:a.png@300#2");
  assert.equal(resizes.length, 2);
});

test("每次呼叫都通知 onRequest（含不合法的輸入）", async (t) => {
  quiet(t);
  let count = 0;
  const { createFromPath } = makeImages();
  const { stat } = makeStat({ "a.png": 1 });
  const getThumbnail = createThumbnailHandler({ stat, createFromPath, onRequest: () => { count += 1; } });

  await getThumbnail("a.png");
  await getThumbnail(null);

  assert.equal(count, 2);
});
