// DuckShot ↔ doorbell (doorbell-kit). When the doorbell is installed and on, it owns the capture hotkeys,
// the tray icon and the freeze/select/copy/save part; DuckShot only does what the doorbell hands over,
// then quits after 10 idle minutes. With `doorbellEnabled: false` in settings.json DuckShot runs as before.
const electron = require("electron");
const { app, net, clipboard, BrowserWindow, Notification } = electron;
const path = require("path");
const os = require("os");
const fsSync = require("fs");
const fs = fsSync.promises;
const { parseCommand, isDoorbellRunning, startDoorbell, createIdleQuitter } = require("./lib/doorbell");
const { createDoorbellCommandHandler, makePathGuards, startedQuietlyFrom } = require("./lib/doorbellCommands");
const { imageEntryId } = require("./lib/listImages");
const { buildProviderChain, uploadWithFallback } = require("./upload/providers");

const IDLE_MINUTES = 10;

function doorbellExePath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "doorbell", "DuckShotDoorbell.exe")
    : path.join(__dirname, "../doorbell/bin/DuckShotDoorbell.exe");
}

/** Doorbell mode: Windows, not `--dev`, not switched off, and the doorbell exe is there. */
function shouldUseDoorbell({ store, isDevRun }) {
  return process.platform === "win32" && !isDevRun && store.get("doorbellEnabled") !== false && fsSync.existsSync(doorbellExePath());
}

/** True when DuckShot was started by the doorbell for background work (do not pop the main window). */
function startedQuietly(argv) {
  return startedQuietlyFrom(parseCommand(argv));
}

function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body, silent: true }).show(); } catch {}
}

function attachDoorbell(dukApp, { store }) {
  const exe = doorbellExePath();

  async function onSaved(filePath) {
    const st = await fs.stat(filePath).catch(() => null);
    if (!st) return;
    dukApp.memWatch?.count("save");
    const entry = {
      id: imageEntryId(filePath, st.mtimeMs), name: path.basename(filePath), path: filePath,
      size: st.size, mtimeMs: st.mtimeMs, type: "image/png",
    };
    const mw = dukApp.mainWindow;
    if (mw && !mw.isDestroyed()) mw.webContents.send("capture-completed", { success: true, ...entry });
    dukApp.showSortToast(filePath);
  }

  async function onUpload(pngPath) {
    try {
      const bytes = await fs.readFile(pngPath);
      const chain = buildProviderChain({ ...store.store }, process.env);
      const result = await dukApp.track("upload", () => uploadWithFallback(chain, {
        bytes, filename: "screenshot.png", contentType: "image/png",
        fetch: (url, init) => net.fetch(url, init), version: app.getVersion?.() || "1.0",
      }));
      clipboard.writeText(result.url);
      notify("已上傳，連結已複製", result.url);
    } catch (e) {
      notify("上傳失敗", e.message || String(e));
    } finally {
      fs.unlink(pngPath).catch(() => {});
    }
  }

  async function onOcr(pngPath, bounds) {
    const buf = await fs.readFile(pngPath);
    fs.unlink(pngPath).catch(() => {});
    await dukApp.openOcrResultWindow("data:image/png;base64," + buf.toString("base64"), bounds);
  }

  const quit = () => { dukApp.isQuitting = true; app.quit(); };
  // Same folders the doorbell uses: %TEMP%\duckshot-doorbell, and the save folder or its Pictures\DuckShot fallback.
  const guards = makePathGuards({
    tempDir: path.join(os.tmpdir(), "duckshot-doorbell"),
    saveDirs: () => [store.get("saveDirectory"), path.join(app.getPath("pictures"), "DuckShot")],
  });
  const handle = createDoorbellCommandHandler({
    onSaved, onUpload, onOcr, quit,
    show: () => dukApp.focusMainWindow(),
    settings: () => dukApp.openSettingsWindow(),
  }, guards);

  const idle = createIdleQuitter({
    minutes: IDLE_MINUTES,
    isIdle: () => !dukApp.isBusy() && BrowserWindow.getAllWindows().every((w) => w.isDestroyed() || !w.isVisible()),
    quit: () => { console.log("[doorbell] idle, quitting"); quit(); },
  });
  idle.start();
  app.on("browser-window-focus", () => idle.touch());

  // The doorbell normally starts with Windows; bring it back if it is not running (e.g. first run after install).
  // Not in a measurement run (DUCKSHOT_BENCH): that copy must never start a second doorbell.
  if (process.env.DUCKSHOT_BENCH !== "1") setTimeout(() => { if (!isDoorbellRunning(exe)) startDoorbell(exe); }, 3000);

  return function run(argv) {
    const c = parseCommand(argv);
    if (!c) return false;
    idle.touch();
    handle(c);
    return true;
  };
}

module.exports = { attachDoorbell, shouldUseDoorbell, startedQuietly, doorbellExePath };
