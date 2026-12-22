const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const SafeHtml = require("../renderer/js/safeHtml");

// 資安回歸：圖床回傳的網址與錯誤訊息以前直接接進 innerHTML（XSS）。
// 這裡不只測跳脫函式，也把頁面上真正在跑的那兩段程式載進來跑。

const IMG = `<img src=x onerror="electronAPI.files.openFolder('C:\\\\Windows\\\\System32\\\\calc.exe')">`;
const QUOTE_BREAKOUT = `https://a/');electronAPI.files.openFolder('C:/Windows/System32/calc.exe');//`;

// 沒有被跳脫的標籤 = 會被瀏覽器當成元素的東西
const hasLiveTag = (html, tag) => new RegExp(`<${tag}[\\s>]`, "i").test(html);

function sliceMethod(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `找不到 ${signature}`);
  let depth = 0;
  for (let i = source.indexOf("{", start); i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("括號沒有收尾");
}

test("escapeHtml 把五個會出事的字元都換掉", () => {
  assert.equal(SafeHtml.escapeHtml(`<a href="x" onclick='y'>&</a>`), "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(SafeHtml.escapeHtml(null), "");
});

test("上傳失敗彈窗：圖床的錯誤訊息不會變成元素", () => {
  const html = SafeHtml.uploadModalHtml("error", `上傳失敗（urusai: ${IMG}）`);
  assert.equal(hasLiveTag(html, "img"), false);
  assert.ok(html.includes("&lt;img"));
});

test("上傳成功彈窗：網址不會變成元素，也不會出現在任何行內事件裡", () => {
  for (const url of [`https://a/${IMG}`, QUOTE_BREAKOUT]) {
    const html = SafeHtml.uploadModalHtml("success", { url, providerLabel: `<img src=x onerror=1>` });
    assert.equal(hasLiveTag(html, "img"), false);
    const handlers = html.match(/\son\w+\s*=\s*"[^"]*"/g) || [];
    for (const h of handlers) assert.ok(!h.includes("openFolder"), `行內事件裡有外來字串：${h}`);
    assert.ok(html.includes("data-copy-link"));
  }
});

test("通知：訊息不會變成元素", () => {
  const html = SafeHtml.notificationHtml(`已上傳並複製連結：https://a/${IMG}`, "check");
  assert.equal(hasLiveTag(html, "img"), false);
});

test("主視窗的 showNotification 實際寫進頁面的 HTML 是跳脫過的", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "renderer", "js", "ui.js"), "utf8");
  const created = [];
  const element = () => {
    const el = { innerHTML: "", className: "", querySelector: () => ({ addEventListener() {} }) };
    created.push(el);
    return el;
  };
  const sandbox = {
    window: {},
    SafeHtml,
    Utils: { createEventEmitter: () => ({ emit() {}, on() {} }) },
    lucide: { createIcons() {} },
    setTimeout: () => 0,
    document: {
      getElementById: () => ({ appendChild() {} }),
      createElement: element,
    },
  };
  vm.runInNewContext(source, sandbox);
  const ui = new sandbox.window.UIManager();
  ui.showNotification(`已上傳並複製連結：https://a/${IMG}`, "success", 0);

  assert.equal(created.length, 1);
  assert.equal(hasLiveTag(created[0].innerHTML, "img"), false);
  assert.ok(created[0].innerHTML.includes("&lt;img"));
});

test("截圖覆蓋層的 showUploadModal 實際寫進頁面的 HTML 是跳脫過的", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "renderer", "capture.html"), "utf8");
  assert.ok(html.includes(`<script src="js/safeHtml.js"></script>`), "capture.html 沒有載入 safeHtml.js");

  const method = sliceMethod(html, "showUploadModal(state, data = null)");
  const run = (state, data) => {
    const copied = [];
    const content = {
      innerHTML: "",
      querySelectorAll: () => [{ addEventListener: (_n, fn) => fn() }],
    };
    const sandbox = {
      SafeHtml,
      document: { getElementById: () => content },
      window: { electronAPI: { clipboard: { writeText: (t) => copied.push(t) } } },
    };
    const host = vm.runInNewContext(`({ uploadModal: { classList: { add() {} } }, ${method} })`, sandbox);
    host.showUploadModal(state, data);
    return { html: content.innerHTML, copied };
  };

  const failed = run("error", `上傳失敗（urusai: ${IMG}）`);
  assert.equal(hasLiveTag(failed.html, "img"), false);

  const ok = run("success", { url: QUOTE_BREAKOUT, providerLabel: "URUSAI!" });
  assert.equal(hasLiveTag(ok.html, "img"), false);
  assert.ok(!/\son\w+\s*=\s*"[^"]*openFolder/.test(ok.html));
  // 「複製」複製的是原本的網址，沒有被跳脫成 &amp; 之類
  assert.deepEqual(ok.copied, [QUOTE_BREAKOUT]);
});

test("index.html 在 ui.js 之前載入 safeHtml.js", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "renderer", "index.html"), "utf8");
  const safe = html.indexOf(`<script src="js/safeHtml.js"></script>`);
  assert.ok(safe >= 0 && safe < html.indexOf(`<script src="js/ui.js"></script>`));
});

test("頁面不再把設定裡的金鑰傳給上傳 IPC", () => {
  for (const file of ["renderer/capture.html", "renderer/js/ui.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.ok(!/dukApiKey/.test(source), `${file} 還在讀 dukApiKey`);
  }
});
