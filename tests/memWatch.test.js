// 記憶體紀錄 + 保險 (src/lib/memWatch.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createMemWatch, shouldRestart, summarize } = require("../src/lib/memWatch");

test("重開條件: 超過門檻 + 開夠久 + 沒在做事 才重開", () => {
  const base = { mainMB: 2000, limitMB: 1536, uptimeMs: 3600000, minUptimeMs: 1200000, busy: false };
  assert.equal(shouldRestart(base), true);
  assert.equal(shouldRestart({ ...base, mainMB: 800 }), false, "沒超過");
  assert.equal(shouldRestart({ ...base, busy: true }), false, "正在截圖 / 上傳 → 等一下");
  assert.equal(shouldRestart({ ...base, uptimeMs: 60000 }), false, "剛開就超過 → 不是慢慢漏, 別一直重開");
});

test("整理程序記憶體: 主程序 = Browser, 加總全部", () => {
  const s = summarize([
    { type: "Browser", memory: { privateBytes: 2048 * 1024 } },
    { type: "GPU", memory: { privateBytes: 512 * 1024 } },
    { type: "Tab", memory: { workingSetSize: 100 * 1024 } },
  ]);
  assert.equal(s.mainMB, 2048);
  assert.equal(s.totalMB, 2660);
  assert.equal(s.byType.GPU, 512);
});

function fakeApp(mainKB) {
  const calls = { relaunch: 0, exit: 0 };
  return {
    calls,
    getAppMetrics: () => [{ type: "Browser", memory: { privateBytes: mainKB } }],
    relaunch: () => { calls.relaunch++; },
    exit: () => { calls.exit++; },
  };
}

test("每次記一行 (含這段時間做了什麼), 記完計數歸零; 超過就安靜重開", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memwatch-"));
  let t = 0;
  const app = fakeApp(3000 * 1024);
  const w = createMemWatch({ app, userDataDir: dir, now: () => t, opts: { limitMB: 1536, minUptimeMs: 1000 } });
  w.count("capture"); w.count("capture"); w.count("upload");
  t = 500;
  const r1 = w.tick();
  assert.equal(r1.restart, false, "還沒開夠久");
  t = 5000;
  w.count("ocr");
  const r2 = w.tick();
  assert.equal(r2.restart, true);
  assert.equal(app.calls.relaunch, 1);
  assert.equal(app.calls.exit, 1);
  const lines = fs.readFileSync(w.logFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lines[0].did, { capture: 2, upload: 1 });
  assert.deepEqual(lines[1].did, { ocr: 1 }, "上一行記完歸零");
  assert.match(lines[1].restart, /安靜重開/);
});

test("正在做事就不重開", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memwatch-"));
  const app = fakeApp(3000 * 1024);
  let t = 0;
  const w = createMemWatch({ app, userDataDir: dir, isBusy: () => true, now: () => t, opts: { minUptimeMs: 0 } });
  t = 10;
  assert.equal(w.tick().restart, false);
  assert.equal(app.calls.relaunch, 0);
});
