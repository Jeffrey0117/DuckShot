'use strict';
// How long a doorbell wake takes, measured from outside:
//   node scripts/startup-bench/run.js <saved|show|saved-then-show> [--runs 6] [--images 87]
//   saved            the doorbell saved a screenshot and wakes DuckShot for the sort toast → time to `toast-shown`
//   show             the user opens the main window from the tray                           → time to `gallery-rendered`
//   saved-then-show  a background wake, the toast closes by itself, then "show" 7 s later: DuckShot must still be
//                    running and must build its main window then (`show-sent` is when the second command went out)
// Each run starts a fresh Electron with its own home folder (USERPROFILE), so the installed DuckShot, its
// settings and its single-instance lock are never touched. The first run warms the caches and is left out.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { encodeCommand } = require('../../src/lib/doorbell');

const REPO = path.join(__dirname, '..', '..');
const RUN_TIMEOUT_MS = 40000;
const FOLLOW_UP_MS = 7000; // the toast closes itself after about 5.3 s

function parseArgs(argv) {
  const num = (flag, fallback) => {
    const i = argv.indexOf(flag);
    const n = i === -1 ? NaN : Number(argv[i + 1]);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  const scenario = argv[0];
  if (!['saved', 'show', 'saved-then-show'].includes(scenario)) throw new Error('usage: run.js <saved|show|saved-then-show> [--runs N] [--images N]');
  return { scenario, runs: Math.max(2, num('--runs', 6)), images: num('--images', 87) }; // run 0 is the warm-up
}

function makeProfile(images) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'duckshot-bench-'));
  const home = path.join(root, 'home');
  const shots = path.join(root, 'shots');
  const other = path.join(root, 'other');
  const settingsDir = path.join(home, 'AppData', 'Local', 'Dukshot');
  for (const d of [settingsDir, shots, other]) fs.mkdirSync(d, { recursive: true });
  const samples = ['duck_01.png', 'duck_02.png'].map((n) => path.join(REPO, 'scripts', n));
  for (let i = 0; i < images; i += 1) {
    fs.copyFileSync(samples[i % samples.length], path.join(shots, `shot-${String(i).padStart(4, '0')}.png`));
  }
  const settings = {
    theme: 'light', saveDirectory: shots, customSavePath: true, minimizeToTray: true,
    galleryTabs: [{ name: 'shots', path: shots }, { name: 'other', path: other }],
  };
  fs.writeFileSync(path.join(settingsDir, 'settings.json'), JSON.stringify(settings, null, 2));
  return { root, home, firstShot: path.join(shots, 'shot-0000.png') };
}

function runOnce({ scenario, profile }) {
  const until = scenario === 'saved' ? 'toast-shown' : 'gallery-rendered';
  const command = scenario === 'show' ? encodeCommand('show') : encodeCommand('saved', [profile.firstShot]);
  const env = { ...process.env, USERPROFILE: profile.home, DUCKSHOT_BENCH: '1', DUCKSHOT_BENCH_UNTIL: until };
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolve, reject) => {
    const marks = {};
    let mem = null;
    let pending = '';
    const t0 = process.hrtime.bigint();
    const child = spawn(require('electron'), ['.', command], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'ignore'] });
    const spawnOpts = { cwd: REPO, env, stdio: 'ignore' };
    const followUp = scenario !== 'saved-then-show' ? null : setTimeout(() => {
      marks['show-sent'] = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
      spawn(require('electron'), ['.', encodeCommand('show')], spawnOpts); // hands over to the first copy and exits
    }, FOLLOW_UP_MS);
    const timer = setTimeout(() => { child.kill(); reject(new Error(`no "${until}" within ${RUN_TIMEOUT_MS} ms`)); }, RUN_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => {
      const now = Number(process.hrtime.bigint() - t0) / 1e6;
      pending += chunk.toString('utf8');
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const m = /^\[bench\] (\S+) (.*)$/.exec(line.trim());
        if (!m) continue;
        if (m[1] === 'mem') mem = JSON.parse(m[2]);
        else marks[m[1]] = Math.round(now);
      }
    });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => { // 'close', not 'exit': the last stdout lines (mem) have been read by then
      clearTimeout(timer);
      clearTimeout(followUp);
      if (marks[until] === undefined) reject(new Error(`exited before "${until}"`));
      else resolve({ marks, mem });
    });
  });
}

function median(values) {
  const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const profile = makeProfile(opts.images);
  const results = [];
  try {
    for (let i = 0; i < opts.runs; i += 1) {
      const r = await runOnce({ scenario: opts.scenario, profile });
      results.push(r);
      process.stdout.write(`run ${i}${i === 0 ? ' (warm-up, left out)' : ''}: ${JSON.stringify(r.marks)} mem ${JSON.stringify(r.mem)}\n`);
    }
  } finally {
    fs.rmSync(profile.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  const kept = results.slice(1);
  const names = [...new Set(kept.flatMap((r) => Object.keys(r.marks)))];
  const summary = { scenario: opts.scenario, images: opts.images, runs: kept.length, medianMs: {}, medianTotalMB: median(kept.map((r) => r.mem && r.mem.totalMB)), medianProcesses: median(kept.map((r) => r.mem && r.mem.processes)) };
  for (const n of names) summary.medianMs[n] = median(kept.map((r) => r.marks[n]));
  process.stdout.write(`SUMMARY ${JSON.stringify(summary)}\n`);
}

main().catch((e) => { process.stderr.write(`${e.message}\n`); process.exit(1); });
