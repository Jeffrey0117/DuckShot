const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { createDoorbellCommandHandler, makePathGuards } = require("../src/lib/doorbellCommands");

const TMP = path.join("C:\\", "Temp", "duckshot-doorbell");
const SAVE = path.join("C:\\", "Users", "x", "Pictures", "DuckShot");
const PNG = path.join(TMP, "0123456789abcdef0123456789abcdef.png");
const SAVED = path.join(SAVE, "Dukshot-2026-12-12T14-49-36-123Z.png");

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
const guards = makePathGuards({ tempDir: TMP, saveDirs: () => [SAVE] });

test("routes each doorbell command to the app", async () => {
  const { app, calls } = fakeApp();
  const handle = createDoorbellCommandHandler(app, guards);
  await handle({ cmd: "saved", args: [SAVED] });
  await handle({ cmd: "upload", args: [PNG] });
  await handle({ cmd: "ocr", args: [PNG, "-1920", "20", "300", "40"] });
  await handle({ cmd: "show", args: [] });
  await handle({ cmd: "settings", args: [] });
  await handle({ cmd: "quit", args: [] });
  assert.deepEqual(calls, [
    ["onSaved", SAVED],
    ["onUpload", PNG],
    ["onOcr", PNG, { x: -1920, y: 20, width: 300, height: 40 }],
    ["show"], ["settings"], ["quit"],
  ]);
});

test("files outside the doorbell's own folders are refused (no upload / delete of arbitrary files)", async () => {
  const { app, calls } = fakeApp();
  const handle = createDoorbellCommandHandler(app, guards);
  await handle({ cmd: "upload", args: ["C:\\Users\\x\\Documents\\secret.pdf"] });
  await handle({ cmd: "upload", args: [path.join(TMP, "..", "evil.png")] });
  await handle({ cmd: "upload", args: [path.join(TMP, "notahexname.png")] });
  await handle({ cmd: "ocr", args: ["C:\\Windows\\x.png", "1", "2", "3", "4"] });
  await handle({ cmd: "saved", args: ["C:\\Users\\x\\Documents\\a.png"] });
  await handle({ cmd: "saved", args: [path.join(SAVE, "notes.txt")] });
  assert.deepEqual(calls, []);
});

test("bad bounds are dropped, missing paths and unknown commands are ignored", async () => {
  const { app, calls } = fakeApp();
  const handle = createDoorbellCommandHandler(app, guards);
  await handle({ cmd: "ocr", args: [PNG, "x", "1", "2", "3"] });
  await handle({ cmd: "saved", args: [] });
  await handle({ cmd: "format-disk", args: [] });
  await handle(null);
  assert.deepEqual(calls, [["onOcr", PNG, null]]);
});

test("a failing handler does not throw out", async () => {
  const handle = createDoorbellCommandHandler({ show: () => { throw new Error("boom"); } }, guards);
  await handle({ cmd: "show", args: [] });
});
