// 重現區域截圖的記憶體漏洞（不動正在用的 DuckShot）。
// 用法: npm run leak-check -- <A|B|T> <次數>
//   A = 跟 capture.html 一樣開桌面串流並清掉影片元素；N = 不清影片元素 (GPU 每次 +約 4 MB)；T = 主程序縮圖後備路徑
//   預設跟 DuckShot 一樣關掉 WGC；設 WGC=1 看修之前的樣子（每次 +約 21 MB）
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');
const path = require('path');

const variant = process.argv[2] || 'A';
if (process.env.WGC !== '1') app.commandLine.appendSwitch('disable-features', 'AllowWgcScreenCapturer');
const rounds = Number(process.argv[3] || 40);
app.setPath('userData', path.join(require('os').tmpdir(), 'duckshot-leak-check-' + variant));

function browserMB() {
  let kb = 0;
  for (const m of app.getAppMetrics()) if (m.type === 'Browser') kb += m.memory.privateBytes || m.memory.workingSetSize;
  return Math.round(kb / 1024);
}
function allMB() {
  const by = {};
  for (const m of app.getAppMetrics()) by[m.type] = (by[m.type] || 0) + Math.round((m.memory.privateBytes || m.memory.workingSetSize) / 1024);
  return by;
}

app.whenReady().then(async () => {
  const d = screen.getPrimaryDisplay();
  const w = Math.round(d.bounds.width * d.scaleFactor), h = Math.round(d.bounds.height * d.scaleFactor);
  const win = new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, 'page.html'));
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  const sourceId = (sources.find((s) => String(s.display_id) === String(d.id)) || sources[0]).id;
  const start = browserMB();
  console.log(`variant ${variant} ${w}x${h} start Browser ${start}MB`);
  const t0 = Date.now();
  for (let i = 1; i <= rounds; i++) {
    if (variant === 'T') {
      const s = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } });
      s[0].thumbnail.toDataURL();
    } else {
      const r = await win.webContents.executeJavaScript(`grab(${JSON.stringify({ sourceId, w, h, variant })})`);
      if (r !== 'ok') { console.log('grab failed', r); break; }
    }
    if (i % 10 === 0) console.log(`round ${i} Browser ${browserMB()}MB  (+${browserMB() - start})`, JSON.stringify(allMB()));
  }
  console.log(`avg ${Math.round((Date.now()-t0)/rounds)}ms per grab`);
  await new Promise((r) => setTimeout(r, 20000));
  console.log(`after 20s idle Browser ${browserMB()}MB (+${browserMB() - start})`, JSON.stringify(allMB()));
  app.quit();
});
