'use strict';
// What DuckShot builds at start, decided from how it was started. Pure, so it can be tested without Electron.
//
// Woken by the doorbell for background work (sort toast, upload, text recognition), or restarted quietly by
// the memory watchdog while the doorbell owns the hotkeys: nobody asked for the gallery, so the main window
// is not built at all. It is built on first "show". Measured 2026-12-23 with scripts/startup-bench (87 images):
// wake → toast 644 → 383 ms, all processes 450 → 307 MB; cold "show" → window 548 → 203 ms, gallery 817 → 499 ms.
// The screen-source warm-up only serves captures started from DuckShot's own window; in doorbell mode it
// waits until that window is on screen.

const QUIET_RESTART = '--quiet-restart';

function planStart({ doorbellMode, argv, startedQuietly }) {
  const quietRestart = Array.isArray(argv) && argv.includes(QUIET_RESTART);
  const background = !!doorbellMode && (quietRestart || !!startedQuietly(argv));
  return {
    createMainWindow: !background,
    // Build the window but keep it hidden once: only the watchdog restart outside doorbell mode.
    suppressFirstShow: quietRestart && !background,
    warmScreenSources: doorbellMode ? 'when-main-window-shows' : 'now',
  };
}

/** After the last window closes: quit, unless DuckShot never had a main window (background wake → idle quitter decides). */
function shouldQuitWhenWindowsClose({ platform, doorbellMode, mainWindowWasOpened }) {
  if (platform === 'darwin') return false;
  return !doorbellMode || !!mainWindowWasOpened;
}

module.exports = { planStart, shouldQuitWhenWindowsClose };
