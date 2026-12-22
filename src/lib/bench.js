'use strict';
// Start-up measurement marks. Silent unless DUCKSHOT_BENCH=1, which scripts/startup-bench/run.js sets
// on a copy it starts with its own profile folder. A mark is one stdout line; the runner stamps the time.
//   DUCKSHOT_BENCH_UNTIL=<mark>  after that mark: wait, print the memory of every process, exit.

const SETTLE_MS = 5000;

function sumMemory(metrics) {
  const byType = {};
  let totalKb = 0;
  for (const m of metrics) {
    const kb = (m.memory && m.memory.workingSetSize) || 0;
    totalKb += kb;
    byType[m.type] = Math.round(((byType[m.type] || 0) * 1024 + kb) / 1024);
  }
  return { totalMB: Math.round(totalKb / 1024), processes: metrics.length, byType };
}

function createBench({ env = process.env, write = (s) => process.stdout.write(s), getApp, setTimeout: st = setTimeout } = {}) {
  const enabled = env.DUCKSHOT_BENCH === '1';
  const until = env.DUCKSHOT_BENCH_UNTIL || '';
  const seen = new Set();
  let finishing = false;

  function mark(name, data) {
    if (!enabled || seen.has(name)) return;
    seen.add(name);
    write(`[bench] ${name} ${JSON.stringify(data || {})}\n`);
    if (name === until && !finishing) {
      finishing = true;
      st(() => {
        const app = getApp();
        write(`[bench] mem ${JSON.stringify(sumMemory(app.getAppMetrics()))}\n`);
        app.exit(0);
      }, SETTLE_MS);
    }
  }

  /** Mark `gallery-rendered` once the main window has drawn its cards (the bench folder is never empty). */
  function watchGallery(win) {
    if (!enabled) return;
    const probe = `new Promise((resolve) => {
      const t0 = performance.now();
      (function check() {
        const cards = document.querySelectorAll('.file-item').length;
        if (cards > 0 || performance.now() - t0 > 15000) {
          requestAnimationFrame(() => resolve({ cards, sinceNavMs: Math.round(performance.now()) }));
        } else requestAnimationFrame(check);
      })();
    })`;
    win.webContents.once('did-finish-load', () => {
      mark('main-loaded');
      win.webContents.executeJavaScript(probe).then((r) => mark(r.cards > 0 ? 'gallery-rendered' : 'gallery-timeout', r)).catch(() => {});
    });
  }

  return { enabled, mark, watchGallery };
}

module.exports = { createBench, sumMemory };
