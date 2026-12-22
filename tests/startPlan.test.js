const test = require("node:test");
const assert = require("node:assert");
const { planStart, shouldQuitWhenWindowsClose } = require("../src/lib/startPlan");
const { startedQuietlyFrom } = require("../src/lib/doorbellCommands");
const { encodeCommand, parseCommand } = require("../src/lib/doorbell");

const quietly = (argv) => startedQuietlyFrom(parseCommand(argv));
const plan = (doorbellMode, ...args) => planStart({ doorbellMode, argv: ["DuckShot.exe", ...args], startedQuietly: quietly });

test("background wakes from the doorbell do not build the main window", () => {
  for (const cmd of [encodeCommand("saved", ["C:\\shots\\a.png"]), encodeCommand("upload", ["x.png"]), encodeCommand("ocr", ["x.png", "0", "0", "1", "1"])]) {
    const p = plan(true, cmd);
    assert.strictEqual(p.createMainWindow, false, cmd);
    assert.strictEqual(p.suppressFirstShow, false, "the window built later on 'show' must appear");
  }
});

test("show, settings and a plain start build the main window and show it", () => {
  for (const args of [[encodeCommand("show")], [encodeCommand("settings")], []]) {
    const p = plan(true, ...args);
    assert.strictEqual(p.createMainWindow, true);
    assert.strictEqual(p.suppressFirstShow, false);
  }
});

test("watchdog restart: no window in doorbell mode, a hidden one without the doorbell", () => {
  assert.deepStrictEqual(
    { ...plan(true, "--quiet-restart") },
    { createMainWindow: false, suppressFirstShow: false, warmScreenSources: "when-main-window-shows" }
  );
  assert.deepStrictEqual(
    { ...plan(false, "--quiet-restart") },
    { createMainWindow: true, suppressFirstShow: true, warmScreenSources: "now" }
  );
});

test("without the doorbell a doorbell-looking argument changes nothing", () => {
  const p = plan(false, encodeCommand("saved", ["a.png"]));
  assert.strictEqual(p.createMainWindow, true);
  assert.strictEqual(p.warmScreenSources, "now");
});

test("closing the last window quits, except after a background wake that never had a main window", () => {
  const q = (doorbellMode, mainWindowWasOpened, platform = "win32") => shouldQuitWhenWindowsClose({ platform, doorbellMode, mainWindowWasOpened });
  assert.strictEqual(q(false, true), true);
  assert.strictEqual(q(true, true), true);
  assert.strictEqual(q(true, false), false, "the toast closing must not end an upload or the 10 minute wait");
  assert.strictEqual(q(false, true, "darwin"), false);
});
