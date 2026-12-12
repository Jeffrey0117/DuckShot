// Copied from doorbell-kit electron/doorbell.js (Jeffrey0117/doorbell-kit, v0.2.0). Update both together.
'use strict';
// doorbell-kit / electron side. Zero dependencies; copy into the app (keep this header).
// The doorbell (a small resident C# program) wakes the app with ONE switch:
//   App.exe --doorbell=<base64url(JSON {cmd, args})>
// One switch, not `--doorbell cmd args`: when the app is already running, Chromium rebuilds the argv it hands
// to 'second-instance' with every switch moved in front of plain arguments (and treats "-1920" as a switch),
// so positional arguments would arrive scrambled.

const { spawnSync, spawn } = require('child_process');
const fs = require('fs');

const PREFIX = '--doorbell=';

function encodeCommand(cmd, args = []) {
  return PREFIX + Buffer.from(JSON.stringify({ cmd, args })).toString('base64url');
}

/** Find and decode `--doorbell=...` anywhere in an argv list. Returns null for anything malformed. */
function parseCommand(argv) {
  if (!Array.isArray(argv)) return null;
  const raw = argv.find((a) => typeof a === 'string' && a.startsWith(PREFIX));
  if (!raw) return null;
  try {
    const o = JSON.parse(Buffer.from(raw.slice(PREFIX.length), 'base64url').toString('utf8'));
    if (!o || typeof o.cmd !== 'string' || !o.cmd) return null;
    const args = Array.isArray(o.args) ? o.args : [];
    if (!args.every((a) => typeof a === 'string')) return null;
    return { cmd: o.cmd, args };
  } catch {
    return null;
  }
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

module.exports = { parseCommand, encodeCommand, isDoorbellRunning, startDoorbell, createIdleQuitter };
