// renderer 的幾個類別是 <script> 直接載的全域類別，沒有 bundler 也沒有型別檢查：
// 刪掉或改名一個方法，要到使用者按下那顆按鈕才會發現。這裡把類別載起來，
// 確認整個 renderer 裡呼叫到的方法都還在。
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RENDERER = path.join(__dirname, "..", "renderer");
const read = (rel) => fs.readFileSync(path.join(RENDERER, rel), "utf8");

// 在空的沙盒裡執行檔案，取出它宣告的類別（類別本體只是定義，不會碰 DOM）
function loadClass(rel, className, globals = {}) {
  const listeners = [];
  const sandbox = {
    window: { addEventListener: (...a) => listeners.push(a) },
    document: { addEventListener: (...a) => listeners.push(a) },
    console,
    ...globals,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${read(rel)}\n;globalThis.__class = ${className};`, sandbox, { filename: rel });
  return sandbox.__class;
}

const instanceMethods = (cls) => Object.getOwnPropertyNames(cls.prototype).filter((n) => n !== "constructor");
const staticMethods = (cls) => Object.getOwnPropertyNames(cls).filter((n) => typeof cls[n] === "function");

// 所有會在 renderer 執行的程式（js 檔 + html 裡的行內 script）
function rendererSources() {
  const sources = [];
  for (const name of fs.readdirSync(path.join(RENDERER, "js"))) {
    if (name.endsWith(".js")) sources.push([`js/${name}`, read(`js/${name}`)]);
  }
  for (const name of fs.readdirSync(RENDERER)) {
    if (name.endsWith(".html")) sources.push([name, read(name)]);
  }
  return sources;
}

// 找出 `<前綴>.<名字>(` 形式的呼叫
function calledNames(prefixPattern) {
  const re = new RegExp(`${prefixPattern}\\??\\.([A-Za-z_$][\\w$]*)\\s*\\(`, "g");
  const calls = [];
  for (const [file, text] of rendererSources()) {
    for (const m of text.matchAll(re)) calls.push({ file, name: m[1] });
  }
  return calls;
}

function assertAllExist(calls, available, what) {
  assert.ok(calls.length > 0, `${what}：一個呼叫都沒找到，比對規則可能壞了`);
  for (const { file, name } of calls) {
    assert.ok(available.includes(name), `${file} 呼叫了 ${what}.${name}()，但這個方法不存在`);
  }
}

test("Utils：renderer 裡用到的靜態方法都存在", () => {
  const Utils = loadClass("js/utils.js", "Utils");
  assertAllExist(calledNames("(?<![\\w$.])Utils"), staticMethods(Utils), "Utils");
});

test("FileManager：app 透過 fileManager 呼叫的方法都存在", () => {
  const FileManager = loadClass("js/fileManager.js", "FileManager");
  assertAllExist(calledNames("\\bfileManager"), instanceMethods(FileManager), "fileManager");
});

test("FileManager：自己內部 this.xxx() 呼叫的方法都存在", () => {
  const FileManager = loadClass("js/fileManager.js", "FileManager");
  const own = [...read("js/fileManager.js").matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
  const methods = instanceMethods(FileManager);
  for (const name of own) assert.ok(methods.includes(name), `fileManager.js 裡的 this.${name}() 不存在`);
});

test("CaptureManager：app 透過 capture 呼叫的方法都存在", () => {
  const CaptureManager = loadClass("js/capture.js", "CaptureManager");
  const calls = calledNames("\\b(?:this|app)\\.capture");
  assertAllExist(calls, instanceMethods(CaptureManager), "capture");
  // 主視窗三顆截圖按鈕與事件訂閱
  for (const name of ["startRegionCapture", "startFullscreenCapture", "startWindowCapture", "on"]) {
    assert.ok(instanceMethods(CaptureManager).includes(name), name);
  }
});

test("CaptureManager：自己內部 this.xxx() 呼叫的方法都存在", () => {
  const CaptureManager = loadClass("js/capture.js", "CaptureManager");
  const own = [...read("js/capture.js").matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
  const methods = instanceMethods(CaptureManager);
  for (const name of own) assert.ok(methods.includes(name), `capture.js 裡的 this.${name}() 不存在`);
});

test("DukshotApp（renderer/js/main.js）：自己內部與別的檔透過 window.DukshotApp 呼叫的方法都存在", () => {
  // main.js 一載入就 new 一個 app，建構子會用到 Utils
  const App = loadClass("js/main.js", "DukshotApp", { Utils: loadClass("js/utils.js", "Utils") });
  const methods = instanceMethods(App);
  const own = [...read("js/main.js").matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
  for (const name of own) assert.ok(methods.includes(name), `main.js 裡的 this.${name}() 不存在`);
  for (const { file, name } of calledNames("\\bwindow\\.DukshotApp")) {
    assert.ok(methods.includes(name), `${file} 呼叫了 window.DukshotApp.${name}()，但這個方法不存在`);
  }
});
