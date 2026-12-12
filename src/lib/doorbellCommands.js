// What DuckShot does when its doorbell (doorbell/DuckShotDoorbell, C#) wakes it with `--doorbell <cmd> ...`.
//   saved <png>                 the doorbell saved a screenshot → sort toast + gallery refresh
//   upload <png>                upload the cropped image, copy the link
//   ocr <png> <x> <y> <w> <h>   text recognition (bounds in screen pixels, for UI Automation)
//   show / settings / quit      tray menu of the doorbell

function toBounds(args) {
  const n = args.map(Number);
  return n.length === 4 && n.every(Number.isFinite) ? { x: n[0], y: n[1], width: n[2], height: n[3] } : null;
}

function createDoorbellCommandHandler(app) {
  const routes = {
    saved: ([p]) => p && app.onSaved(p),
    upload: ([p]) => p && app.onUpload(p),
    ocr: ([p, ...b]) => p && app.onOcr(p, toBounds(b)),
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

module.exports = { createDoorbellCommandHandler };
