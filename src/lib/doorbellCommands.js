// What DuckShot does when its doorbell (doorbell/DuckShotDoorbell, C#) wakes it with `--doorbell=<encoded>`.
//   saved <png>                 the doorbell saved a screenshot → sort toast + gallery refresh
//   upload <png>                upload the cropped image, copy the link
//   ocr <png> <x> <y> <w> <h>   text recognition (bounds in screen pixels, for UI Automation)
//   show / settings / quit      tray menu of the doorbell
//
// Any local program can run DuckShot.exe with these arguments, and upload/ocr read and then delete the file,
// so only files the doorbell itself writes are accepted (path guards below).
const path = require("path");

const TEMP_NAME = /^[0-9a-f]{32}\.png$/;

function inside(dir, file) {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** tempDir: %TEMP%\duckshot-doorbell ; saveDirs(): folders the doorbell may save into (configured + fallback). */
function makePathGuards({ tempDir, saveDirs }) {
  return {
    isDoorbellTemp: (p) => typeof p === "string" && inside(tempDir, p) &&
      path.dirname(path.resolve(p)) === path.resolve(tempDir) && TEMP_NAME.test(path.basename(p)),
    isSavedShot: (p) => typeof p === "string" && /\.png$/i.test(p) && saveDirs().some((d) => d && inside(d, p)),
  };
}

/** True for a command that is background work: DuckShot must not pop (or even build) its main window for it. */
function startedQuietlyFrom(command) {
  return !!command && command.cmd !== "show" && command.cmd !== "settings";
}

function toBounds(args) {
  const n = args.map(Number);
  return n.length === 4 && n.every(Number.isFinite) ? { x: n[0], y: n[1], width: n[2], height: n[3] } : null;
}

function createDoorbellCommandHandler(app, guards) {
  const routes = {
    saved: ([p]) => guards.isSavedShot(p) && app.onSaved(p),
    upload: ([p]) => guards.isDoorbellTemp(p) && app.onUpload(p),
    ocr: ([p, ...b]) => guards.isDoorbellTemp(p) && app.onOcr(p, toBounds(b)),
    show: () => app.show(),
    settings: () => app.settings(),
    quit: () => app.quit(),
  };
  return async function handle(command) {
    if (!command || !Object.prototype.hasOwnProperty.call(routes, command.cmd)) return;
    try {
      await routes[command.cmd](command.args || []);
    } catch (e) {
      console.error(`[doorbell] ${command.cmd} failed:`, e);
    }
  };
}

module.exports = { createDoorbellCommandHandler, makePathGuards, startedQuietlyFrom };
