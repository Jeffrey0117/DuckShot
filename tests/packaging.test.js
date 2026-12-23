// What goes into the installer is decided by package.json "build". Nothing else checks a bad exclusion:
// a file left out only shows up as a feature that fails on someone's machine.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const pkg = require("../package.json");
const excludes = pkg.build.files.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
const isExcluded = (file) => excludes.some((glob) => path.posix.matchesGlob(file, glob));
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");

test("tesseract：Node 端實際會載入的核心都留在安裝包裡", () => {
  // tesseract.js 7.0.0 hands getCore the boolean lstmOnly where it compares against OEM numbers, so the
  // non-LSTM cores are the ones loaded: relaxedsimd where the CPU has SIMD, the plain one where it has not.
  for (const core of ["tesseract-core-relaxedsimd", "tesseract-core"]) {
    for (const ext of ["js", "wasm"]) {
      const file = `node_modules/tesseract.js-core/${core}.${ext}`;
      assert.equal(isExcluded(file), false, `${file} 被排除了，Tesseract 會載入失敗`);
      assert.ok(fs.existsSync(path.join(root, file)), `${file} 不存在`);
    }
  }
});

test("tesseract：選核心的寫法沒變（變了就要重看要留哪幾個核心）", () => {
  const worker = read("node_modules", "tesseract.js", "src", "worker-script", "index.js");
  const getCore = read("node_modules", "tesseract.js", "src", "worker-script", "node", "getCore.js");
  assert.match(worker, /adapter\.getCore\(lstmOnly,/);
  assert.match(getCore, /\[OEM\.DEFAULT, OEM\.LSTM_ONLY\]\.includes\(oem\)/);
});

test("用不到的大檔不進安裝包", () => {
  const unused = [
    "node_modules/tesseract.js-core/tesseract-core-relaxedsimd.wasm.js",
    "node_modules/tesseract.js-core/tesseract-core.wasm.js",
    "node_modules/tesseract.js-core/tesseract-core-lstm.wasm",
    "node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.js",
    "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
    "node_modules/zlibjs/bin/zlib.pretty.dev.js",
    "node_modules/@gutenye/ocr-models/assets/ch_ppocr_mobile_v2.0_cls_infer.onnx",
    "node_modules/tesseract.js/dist/worker.min.js",
    "node_modules/js-clipper/demo.js",
    "node_modules/sharp/dist/index.d.cts",
    "node_modules/global-agent/dist/utilities/parseProxyUrl.test.js",
    "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
    "node_modules/some-package/lib/index.js.map",
  ];
  for (const file of unused) assert.equal(isExcluded(file), true, `${file} 應該被排除`);
});

test("執行時要用的檔案沒有被排除規則掃到", () => {
  const needed = [
    "node_modules/tesseract.js/src/index.js",
    "node_modules/tesseract.js/src/worker-script/node/index.js",
    "node_modules/tesseract.js-core/package.json",
    "node_modules/@gutenye/ocr-node/build/index.js",
    "node_modules/@gutenye/ocr-models/node.js",
    "node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_det_infer.onnx",
    "node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_rec_infer.onnx",
    "node_modules/@gutenye/ocr-models/assets/ppocr_keys_v1.txt",
    "node_modules/@techstark/opencv-js/dist/opencv.js",
    "node_modules/js-clipper/clipper.js",
    "node_modules/js-clipper/package.json",
    "node_modules/onnxruntime-node/dist/index.js",
    "node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime.dll",
    "node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node",
    "node_modules/onnxruntime-common/dist/esm/index.js",
    "node_modules/onnxruntime-common/dist/cjs/index.js",
    "node_modules/sharp/dist/index.cjs",
    "node_modules/sharp/dist/index.mjs",
    "node_modules/@img/sharp-win32-x64/lib/libvips-42.dll",
    "node_modules/family-kit/renderer.js",
    "node_modules/family-kit/family.json",
  ];
  for (const file of needed) assert.equal(isExcluded(file), false, `${file} 被排除了`);
});

test("npm run build 會先建門鈴再打包", () => {
  assert.match(pkg.scripts.build, /build:win|build:doorbell/);
  assert.match(pkg.scripts["build:win"], /build:doorbell.*electron-builder/);
});

test("安裝腳本：更新時不清掉開機啟動的設定，解除安裝才清", () => {
  const nsh = read("build", "installer.nsh");
  const guard = nsh.indexOf("${ifNot} ${isUpdated}");
  const end = nsh.indexOf("${endIf}", guard);
  assert.ok(guard > -1 && end > guard, "找不到 ${ifNot} ${isUpdated} ... ${endIf}");
  for (const line of ["DeleteRegValue HKCU", "doorbell-autostart-set"]) {
    const at = nsh.indexOf(line);
    assert.ok(at > guard && at < end, `「${line}」要在更新時跳過`);
  }
});

test("安裝腳本：開機啟動原本開著的，更新後指到新的安裝位置", () => {
  const nsh = read("build", "installer.nsh");
  const install = nsh.slice(nsh.indexOf("!macro customInstall"));
  assert.match(install, /ReadRegStr \$0 HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "Doorbell-duckshot"/);
  // Same value the doorbell writes itself: the exe path in double quotes.
  assert.match(install, /WriteRegStr HKCU "[^"]+" "Doorbell-duckshot" '"\$INSTDIR\\resources\\doorbell\\DuckShotDoorbell\.exe"'/);
});

test("安裝檔不用差量更新的壓縮方式（沒有東西會下載差量，白白大 11 MB）", () => {
  // Turn this back on only together with an updater that reads the .blockmap.
  assert.equal(pkg.build.nsis.differentialPackage, false);
  assert.equal(fs.existsSync(path.join(root, "node_modules", "electron-updater")), false);
});
