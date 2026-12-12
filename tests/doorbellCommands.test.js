const test = require("node:test");
const assert = require("node:assert/strict");
const { createDoorbellCommandHandler } = require("../src/lib/doorbellCommands");

function fakeApp() {
  const calls = [];
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  return {
    calls,
    app: {
      onSaved: rec("onSaved"), onUpload: rec("onUpload"), onOcr: rec("onOcr"),
      show: rec("show"), settings: rec("settings"), quit: rec("quit"),
    },
  };
}

test("routes each doorbell command to the app", async () => {
  const { app, calls } = fakeApp();
  const handle = createDoorbellCommandHandler(app);
  await handle({ cmd: "saved", args: ["C:\\a.png"] });
  await handle({ cmd: "upload", args: ["C:\\t.png"] });
  await handle({ cmd: "ocr", args: ["C:\\t.png", "10", "20", "300", "40"] });
  await handle({ cmd: "show", args: [] });
  await handle({ cmd: "settings", args: [] });
  await handle({ cmd: "quit", args: [] });
  assert.deepEqual(calls, [
    ["onSaved", "C:\\a.png"],
    ["onUpload", "C:\\t.png"],
    ["onOcr", "C:\\t.png", { x: 10, y: 20, width: 300, height: 40 }],
    ["show"], ["settings"], ["quit"],
  ]);
});

test("bad bounds are dropped, missing paths and unknown commands are ignored", async () => {
  const { app, calls } = fakeApp();
  const handle = createDoorbellCommandHandler(app);
  await handle({ cmd: "ocr", args: ["C:\\t.png", "x", "1", "2", "3"] });
  await handle({ cmd: "saved", args: [] });
  await handle({ cmd: "format-disk", args: [] });
  await handle(null);
  assert.deepEqual(calls, [["onOcr", "C:\\t.png", null]]);
});

test("a failing handler does not throw out", async () => {
  const handle = createDoorbellCommandHandler({ show: () => { throw new Error("boom"); } });
  await handle({ cmd: "show", args: [] });
});
