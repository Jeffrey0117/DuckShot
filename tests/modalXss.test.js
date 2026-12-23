const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const SafeHtml = require("../renderer/js/safeHtml");

// 資安回歸：主視窗的圖片檢視與刪除確認，以前把檔名、路徑直接接進 modal.innerHTML。
// 主視窗沒有 CSP、webSecurity 關閉，裡面的程式讀得到所有金鑰、能永久刪圖。
// mac / Linux 的檔名可以含 < > "，一張取了壞名字的圖被點開就會執行程式；
// 拖進視窗的檔案路徑也沒有編碼過。這裡載入真正的 ui.js 來跑。

const TAG_NAME = `<img src=x onerror="electronAPI.files.deleteFiles(all)">.png`;
const ATTR_NAME = `x" onerror="electronAPI.files.deleteFiles(all)" y=".png`;

// 把寫進頁面的 HTML 拆成標籤，回傳所有不是我們自己寫的屬性／元素
function liveInjection(html) {
  const tags = html.match(/<[a-zA-Z][^>]*>/g) || [];
  // 先拿掉雙引號裡的屬性值：跳脫過的 " 是 &quot;，留在值裡面就只是文字
  const outsideValues = (t) => t.replace(/"[^"]*"/g, '""');
  return tags.filter((t) => /\son\w+\s*=/.test(outsideValues(t)) || /^<img\s+src=x/i.test(t));
}

function loadUi() {
  const source = fs.readFileSync(path.join(__dirname, "..", "renderer", "js", "ui.js"), "utf8");
  const modals = [];
  const overlay = { appendChild() {}, addEventListener() {}, style: {}, innerHTML: "" };
  const sandbox = {
    window: {},
    SafeHtml,
    Utils: { createEventEmitter: () => ({ emit() {}, on() {} }) },
    lucide: { createIcons() {} },
    setTimeout: () => 0,
    document: {
      getElementById: () => overlay,
      createElement: () => {
        const el = {
          innerHTML: "",
          className: "",
          querySelector: () => ({ addEventListener() {} }),
          querySelectorAll: () => [],
        };
        modals.push(el);
        return el;
      },
    },
  };
  vm.runInNewContext(source, sandbox);
  return { ui: new sandbox.window.UIManager(), modals };
}

test("圖片檢視：檔名不會變成元素，也不會跳出屬性", () => {
  for (const name of [TAG_NAME, ATTR_NAME]) {
    const { ui, modals } = loadUi();
    ui.openImageViewer({ name, path: "file:///C:/shots/a.png" });
    const html = modals.at(-1).innerHTML;
    assert.deepEqual(liveInjection(html), [], `檔名 ${name} 注入成功`);
    assert.ok(html.includes(SafeHtml.escapeHtml(name)), "檔名應該以跳脫後的文字出現");
  }
});

test("圖片檢視：拖進來的檔案路徑不會跳出 src 屬性", () => {
  const { ui, modals } = loadUi();
  ui.openImageViewer({ name: "a.png", path: `/tmp/a" onerror="electronAPI.files.deleteFiles(all)" x=".png` });
  assert.deepEqual(liveInjection(modals.at(-1).innerHTML), []);
});

test("刪除確認：檔名不會變成元素", () => {
  const { ui, modals } = loadUi();
  ui.deleteImage({ name: TAG_NAME, path: "file:///C:/shots/a.png" });
  const html = modals.at(-1).innerHTML;
  assert.deepEqual(liveInjection(html), []);
  assert.ok(html.includes("&lt;img"));
});

test("對話框的標題與按鈕文字也當純文字處理", () => {
  const { ui, modals } = loadUi();
  ui.showConfirmDialog(TAG_NAME, "msg", TAG_NAME, TAG_NAME);
  assert.deepEqual(liveInjection(modals.at(-1).innerHTML), []);
});

test("設定對話框傳進來的 HTML 內容照樣是 HTML（createModal 不跳脫 content）", () => {
  const { ui, modals } = loadUi();
  ui.createModal("設定", `<div class="settings-section">x</div>`, []);
  assert.ok(modals.at(-1).innerHTML.includes(`<div class="settings-section">x</div>`));
});
