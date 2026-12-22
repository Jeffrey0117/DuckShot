const test = require("node:test");
const assert = require("node:assert");
const { createBench, sumMemory } = require("../src/lib/bench");

function fakeApp() {
  const app = { exited: null, getAppMetrics: () => [
    { type: "Browser", memory: { workingSetSize: 102400 } },
    { type: "Tab", memory: { workingSetSize: 51200 } },
    { type: "Tab", memory: { workingSetSize: 51200 } },
  ], exit: (code) => { app.exited = code; } };
  return app;
}

test("says nothing and never exits the app unless DUCKSHOT_BENCH=1", () => {
  const out = [];
  const app = fakeApp();
  const timers = [];
  const bench = createBench({ env: { DUCKSHOT_BENCH_UNTIL: "ready" }, write: (s) => out.push(s), getApp: () => app, setTimeout: (fn) => timers.push(fn) });
  bench.mark("ready");
  assert.strictEqual(bench.enabled, false);
  assert.deepStrictEqual(out, []);
  assert.strictEqual(timers.length, 0);
});

test("prints each mark once, and after the awaited mark reports memory and exits", () => {
  const out = [];
  const app = fakeApp();
  const timers = [];
  const bench = createBench({ env: { DUCKSHOT_BENCH: "1", DUCKSHOT_BENCH_UNTIL: "toast-shown" }, write: (s) => out.push(s), getApp: () => app, setTimeout: (fn) => timers.push(fn) });
  bench.mark("ready");
  bench.mark("ready");
  bench.mark("toast-shown", { n: 1 });
  assert.deepStrictEqual(out, ["[bench] ready {}\n", '[bench] toast-shown {"n":1}\n']);
  assert.strictEqual(timers.length, 1);
  timers[0]();
  assert.strictEqual(out[2], '[bench] mem {"totalMB":200,"processes":3,"byType":{"Browser":100,"Tab":100}}\n');
  assert.strictEqual(app.exited, 0);
});

test("sumMemory adds working sets per process type", () => {
  assert.deepStrictEqual(sumMemory([]), { totalMB: 0, processes: 0, byType: {} });
});
