// 記憶體紀錄 + 保險 (2026-12-01)
//   起因: DuckShot 開了快兩週, 主程序吃到 10GB, 整台電腦記憶體被擠光, OBS 開不起來 (D3D11 8007000E)。
//   讀程式碼找不到誰沒放 (截圖點陣圖、OCR、視訊流都排除了), 所以先量:
//   1. 每 10 分鐘記一行: 主程序 / 全部程序吃多少, 這段時間做了幾次截圖、上傳、辨識… → userData/mem.log
//   2. 主程序超過門檻、而且沒在做事 (沒在截圖、上傳、辨識) → 自己安靜地重開 (不跳主視窗)
const fs = require("fs");
const path = require("path");

const MB = 1024 * 1024;
const DEFAULTS = { intervalMs: 10 * 60 * 1000, limitMB: 1536, minUptimeMs: 20 * 60 * 1000, maxLogBytes: 1024 * 1024 };

/** 要不要重開: 超過門檻、開夠久 (剛開就超過 = 不是慢慢漏, 重開也沒用, 別無限重開)、沒在做事 */
function shouldRestart({ mainMB, limitMB, uptimeMs, minUptimeMs, busy }) {
  return mainMB > limitMB && uptimeMs >= minUptimeMs && !busy;
}

/** app.getAppMetrics() → { mainMB, totalMB, byType } (Windows 用 privateBytes, 跟工作管理員的「記憶體」一樣) */
function summarize(metrics) {
  const kb = (m) => (m.memory && (m.memory.privateBytes || m.memory.workingSetSize)) || 0;
  let mainKB = 0, totalKB = 0;
  const byType = {};
  for (const m of metrics || []) {
    const k = kb(m);
    totalKB += k;
    byType[m.type] = Math.round(((byType[m.type] || 0) * 1024 + k) / 1024);
    if (m.type === "Browser") mainKB += k;
  }
  return { mainMB: Math.round(mainKB / 1024), totalMB: Math.round(totalKB / 1024), byType };
}

function createMemWatch({ app, userDataDir, isBusy = () => false, now = () => Date.now(), opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  const startedAt = now();
  const logFile = path.join(userDataDir, "mem.log");
  let counts = {};
  let timer = null;

  /** 做了一件事就記一下 (截圖、上傳、辨識…), 下一行紀錄一起寫 */
  const count = (name) => { counts = { ...counts, [name]: (counts[name] || 0) + 1 }; };

  function write(line) {
    try {
      if (fs.existsSync(logFile) && fs.statSync(logFile).size > o.maxLogBytes) {
        // 太大: 留後半段
        const keep = fs.readFileSync(logFile, "utf8").slice(-o.maxLogBytes / 2);
        fs.writeFileSync(logFile, keep.slice(keep.indexOf("\n") + 1));
      }
      fs.appendFileSync(logFile, JSON.stringify(line) + "\n");
    } catch { /* 寫不了紀錄不影響截圖 */ }
  }

  function tick() {
    const s = summarize(app.getAppMetrics());
    const heap = process.memoryUsage();
    const busy = !!isBusy();
    const uptimeMs = now() - startedAt;
    const restart = shouldRestart({ mainMB: s.mainMB, limitMB: o.limitMB, uptimeMs, minUptimeMs: o.minUptimeMs, busy });
    write({
      at: new Date(now()).toISOString(),
      upMin: Math.round(uptimeMs / 60000),
      mainMB: s.mainMB,
      totalMB: s.totalMB,
      byType: s.byType,
      jsHeapMB: Math.round(heap.heapUsed / MB),
      externalMB: Math.round(heap.external / MB),
      arrayBuffersMB: Math.round((heap.arrayBuffers || 0) / MB),
      did: counts,
      busy,
      ...(restart ? { restart: `主程序 ${s.mainMB}MB > ${o.limitMB}MB, 安靜重開` } : {}),
    });
    counts = {};
    if (restart) {
      app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--quiet-restart").concat("--quiet-restart") });
      app.exit(0);
    }
    return { ...s, restart };
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, o.intervalMs);
    if (timer.unref) timer.unref();
    write({ at: new Date(now()).toISOString(), event: "start", quiet: process.argv.includes("--quiet-restart") });
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  return { start, stop, tick, count, logFile };
}

module.exports = { createMemWatch, shouldRestart, summarize, DEFAULTS };
