// Copied from doorbell-kit electron/doorbell.js (Jeffrey0117/doorbell-kit, v0.1.0). Update both together.
'use strict';
// doorbell-kit / electron side. Zero dependencies; copy into the app (keep this header).
// The doorbell (a small resident C# program) wakes the app with: App.exe --doorbell <cmd> [args...]
// When the app is already running, Electron hands the same argv to the 'second-instance' event.

const { spawnSync, spawn } = require('child_process');
const fs = require('fs');

/** Find `--doorbell <cmd> [args...]` in an argv list. */
function parseCommand(argv) {
  if (!Array.isArray(argv)) return null;
  const i = argv.indexOf('--doorbell');
  if (i === -1 || i + 1 >= argv.length) return null;
  return { cmd: String(argv[i + 1]), args: argv.slice(i + 2).map(String) };
}

/** The doorbell answers `--ping` with exit code 0 when an instance holds its mutex. */
function isDoorbellRunning(exePath) {
  if (!exePath || !fs.existsSync(exePath)) return false;
  try {
    const r = spawnSync(exePath, ['--ping'], { timeout: 3000, windowsHide: true });
    return r.status === 0;
  } catch {
    return false;
  }
}

/** Start the doorbell detached so it outlives the app. Returns false when the exe is missing. */
function startDoorbell(exePath) {
  if (!exePath || !fs.existsSync(exePath)) return false;
  const child = spawn(exePath, [], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return true;
}

/**
 * Quit the app after `minutes` without activity, checked once a minute, only while isIdle() is true.
 * Call touch() whenever the user does something.
 */
function createIdleQuitter({ minutes, isIdle, quit, now = Date.now, setInterval: si = setInterval, clearInterval: ci = clearInterval }) {
  const limit = minutes * 60000;
  let last = now();
  let timer = null;
  let done = false;
  const check = () => {
    if (done) return;
    if (now() - last < limit) return;
    if (!isIdle()) return;
    done = true;
    stop();
    quit();
  };
  function start() { if (!timer) timer = si(check, 60000); }
  function stop() { if (timer) { ci(timer); timer = null; } }
  function touch() { last = now(); }
  return { start, stop, touch };
}

module.exports = { parseCommand, isDoorbellRunning, startDoorbell, createIdleQuitter };
