<p align="center">
  <img src="assets/icons/app-icon.png" width="120" alt="DuckShot logo" />
</p>

<h1 align="center">DuckShot 截圖鴨鴨 🦆</h1>

<p align="center">Windows 桌面截圖工具 — 區域 / 全螢幕 / 視窗截圖，內建文字辨識（OCR）、自動隱藏游標，一鍵儲存、複製、上傳。</p>

<p align="center">
  <a href="https://github.com/Jeffrey0117/DuckShot/releases/latest"><b>⬇️ 下載 Windows 安裝檔</b></a> ·
  <a href="https://jeffrey0117.github.io/DuckShot/">官方網站</a> ·
  <a href="https://github.com/Jeffrey0117/DuckShot/releases">所有版本</a>
</p>

<p align="center">
  <img src="docs/screenshots/main-window.png" width="720" alt="DuckShot 主視窗：圖庫分頁與截圖縮圖" />
</p>

---

## ✨ 功能特色

- 🎯 **三種截圖模式**：區域、全螢幕、視窗（快捷鍵抓的是當下在最前面的視窗）
- 🖥️ **多螢幕支援** — 區域與全螢幕截圖自動選「游標所在的螢幕」
- 🖼️ HiDPI 感知的高畫質擷取：截下來的一個像素就是螢幕上的一個像素
- ⚡ **常駐小幫手（門鈴）** — 安裝版由一支很小的 C# 程式守著快捷鍵與系統匣，按下快捷鍵到覆蓋層出現約 0.1 秒內（熱機後），框選、複製、存檔都由它完成；只有上傳、文字辨識、分類通知、圖庫、設定才叫醒 DuckShot 本體，本體閒置 10 分鐘自動退出
- 🔤 **文字辨識（OCR）** — 框選後按 `5`，依序嘗試「視窗文字直讀 → PaddleOCR → Tesseract」；填了 Gemini API Key 還能用 AI 重新辨識
  - 純英文結果會自動斷開黏在一起的單字並重新流排；結果可直接編輯、裁切局部再辨識、搜尋
- 🐤 **截圖自動隱藏滑鼠游標**（可在設定頁關閉）
- 📋 **存檔同時複製到剪貼簿**；`Ctrl + Alt + V` 把上一張截圖再放回剪貼簿
- 🗂️ **存檔後快速分類** — 圖庫裡有儲存資料夾以外的分頁時，存檔會跳出通知，點一下或按數字鍵 `1`～`9` 就把截圖移到那個資料夾
- 📁 **圖庫分頁 = 資料夾**：每個分頁瀏覽一個資料夾，可搜尋檔名、多選、刪除到資源回收筒、雙擊放大、右鍵上傳並複製連結
- ☁️ **一鍵上傳圖床**取得分享連結（連結自動複製）：URUSAI! 優先，免金鑰、匿名可用；失敗時改用 duk.tw 備援（要在設定頁填 duk.tw API 金鑰才會啟用）
- 📌 視窗置頂、最小化到系統托盤、開機自動啟動（安裝後預設開啟，可在系統匣選單關掉）
- 🦆 鴨鴨家族面板：偵測、安裝、開啟姊妹 app（RePic / ReVid）

## ⌨️ 快捷鍵

**全域快捷鍵（預設）：**

| 動作 | 快捷鍵 |
|------|--------|
| 區域截圖 | `Alt + A` |
| 全螢幕截圖 | `PrintScreen` |
| 視窗截圖 | `Alt + W` |
| 上一張截圖放回剪貼簿 | `Ctrl + Alt + V` |

> 前三個可在設定頁逐一修改、重設或停用，也有總開關。`Ctrl + Alt + V` 要改或停用請編輯設定檔的 `recopyShortcut`（見下方「設定」）。

**截圖覆蓋層內（先框出選區）：**

| 按鍵 | 動作 |
|------|------|
| `1` / `Ctrl+C` | 複製到剪貼簿 |
| `2` / `Enter` | 儲存 |
| `3` | 上傳圖床 |
| `4` | 連續截圖（存檔後再截一張） |
| `5` | 文字辨識（OCR） |
| 拖曳選區內 / 八個控制點 | 移動 / 調整選區 |
| 在選區內雙擊 | 儲存（快捷鍵開出來的覆蓋層） |
| 右鍵 | 有選區時清掉選區；沒有選區時關閉（從主視窗按鈕開的覆蓋層要再按一次） |
| `Esc` | 取消 |

**存檔通知出現時：** `1`～`9` 把剛存的截圖移到對應的分類資料夾。

**主視窗（圖庫）：**

| 按鍵 | 動作 |
|------|------|
| `Ctrl+N` / `Ctrl+W` | 新增分頁（選一個資料夾）/ 關閉目前分頁 |
| `F5` | 重新整理 |
| `Ctrl+A` / `Esc` | 全選 / 取消選取 |
| `Delete` / `Shift+Delete` | 刪除到資源回收筒 / 永久刪除（都會先確認） |
| `F11` | 隱藏工具列、分頁列與狀態列 |

**文字辨識結果視窗：** `Ctrl+C` 沒選取文字時複製全部、`Ctrl+P` 釘選、`Esc` 關閉。

## ⚙️ 設定

在系統匣的鴨鴨圖示上按右鍵 →「設定」開啟設定頁。

<p align="center">
  <img src="docs/screenshots/settings.png" width="640" alt="DuckShot 設定頁：視窗設定與快捷鍵設定" />
</p>

| 區塊 | 項目 | 預設 |
|------|------|------|
| 視窗設定 | 啟動時置頂 | 關 |
| 視窗設定 | 最小化到系統托盤 | 關 |
| 快捷鍵設定 | 啟用全域快捷鍵（總開關） | 開 |
| 快捷鍵設定 | 區域截圖 / 全螢幕截圖 / 視窗截圖（各自可開關、編輯、重設） | `Alt+A` / `PrintScreen` / `Alt+W` |
| 一般設定 | 儲存位置 | 圖片\DuckShot |
| 一般設定 | 截圖時隱藏滑鼠游標 | 開 |
| 一般設定 | Gemini API Key（選填，OCR 的 AI 重新辨識用） | 空 |
| 上傳圖床 | URUSAI! Token（選填，沒填就匿名上傳） | 空 |
| 上傳圖床 | duk.tw API 金鑰（選填） | 空 |
| 上傳圖床 | 啟用 duk.tw 備援 | 開 |

設定存在 `%LOCALAPPDATA%\Dukshot\settings.json`，下面幾項沒有畫面，要直接改這個檔：

| 鍵 | 預設 | 作用 |
|----|------|------|
| `doorbellEnabled` | `true` | 設成 `false` 就不用門鈴，快捷鍵、系統匣與覆蓋層改由 DuckShot 本體負責 |
| `recopyShortcut` | `"Ctrl+Alt+V"` | 「上一張截圖放回剪貼簿」的快捷鍵，設成 `""` 停用 |
| `highDpiCapture` | `true` | 設成 `false` 改用邏輯像素擷取 |
| `openDevTools` | `false` | 設成 `true` 且以 `npm run dev` 啟動時才會開 DevTools |

上傳金鑰也可以用環境變數給：`URUSAI_TOKEN`、`DUK_API_KEY`（或 `UPIMG_UPLOAD_KEY`）；設定頁有填的話以設定頁為準。

## 📥 安裝

到 [Releases](https://github.com/Jeffrey0117/DuckShot/releases/latest) 下載 `DuckShot-Setup-<版本>.exe` 執行即可，安裝時可以選安裝位置。只提供 Windows x64 版。

第一次用到 Tesseract 引擎時會連網下載語言檔；上傳圖床與 Gemini 重新辨識也需要網路。

## 📦 技術棧

- **框架**：Electron 43
- **門鈴**：C#（.NET Framework 4.8，WinForms），與 [doorbell-kit](https://github.com/Jeffrey0117/doorbell-kit) 一起編譯
- **前端**：HTML / CSS / JavaScript；圖示取自 lucide-static，建置時抽成 `renderer/js/icons.js`
- **文字辨識**：Windows UI Automation、PaddleOCR（`@gutenye/ocr-node`）、`tesseract.js`、`sharp` 前處理、`@google/generative-ai`（選用）
- **打包**：electron-builder（NSIS 安裝檔）

## 🗂️ 專案結構

```
├── src/                    # 主進程
│   ├── main.js             # 應用程式入口、視窗、截圖流程
│   ├── preload.js          # 安全橋接 API
│   ├── doorbellSide.js     # 門鈴交辦的事：存檔通知、上傳、OCR、開視窗
│   ├── ipc/                # 依功能分的 IPC（剪貼簿、OCR、視窗）
│   ├── lib/                # 可單獨測試的小模組（設定、快捷鍵、縮圖、路徑檢查…）
│   ├── ocr/                # OCR 引擎、影像前處理、英文斷詞
│   └── upload/providers.js # 圖床上傳鏈（URUSAI! → duk.tw）
├── renderer/               # 渲染進程（UI）
│   ├── index.html          # 主視窗（圖庫）
│   ├── capture.html        # 截圖覆蓋層（不用門鈴時、或從主視窗按鈕截圖時）
│   ├── settings.html       # 設定頁
│   ├── toast.html          # 存檔後的分類通知
│   ├── ocrResult.html      # 文字辨識結果視窗
│   └── css/ js/            # 樣式與模組
├── doorbell/               # 常駐的 C# 門鈴與它的測試（建置輸出在 doorbell/bin）
├── scripts/                # 建置與量測腳本
├── tests/                  # 單元測試（node --test）
├── build/installer.nsh     # 安裝/移除時停掉門鈴、移除開機啟動
├── docs/                   # 設計文件、README 截圖
├── assets/icons/           # 應用圖示
├── index.html              # 官方網站（GitHub Pages）
└── package.json            # 專案與打包設定
```

## 🛠️ 開發

```bash
npm install      # 安裝依賴（family-kit 從 GitHub 抓）
npm run dev      # 開發模式：不用門鈴、可與安裝版同時開
npm start        # 一般啟動：doorbell/bin 有門鈴就用門鈴
npm test         # 單元測試
```

- `npm run dev` 與安裝版共用同一份設定（`%LOCALAPPDATA%\Dukshot`）。要開 DevTools 請把設定檔的 `openDevTools` 設成 `true`。
- 門鈴的 C# 測試：`dotnet test doorbell/DuckShotDoorbell.Tests`。

其他工具：

```bash
npm run leak-check -- A 40                    # 重複擷取螢幕、印出記憶體成長（A / N / T 三種變體）
node scripts/startup-bench/run.js show        # 量門鈴叫醒 DuckShot 要多久（saved / show / saved-then-show），用獨立的暫存設定
node scripts/build-icons.js                   # 改了用到的圖示後重新產生 renderer/js/icons.js
npx electron scripts/make-icons.js            # 從 scripts/duck_01.png、duck_02.png 重新產生 assets/icons 的應用圖示
```

## 🚀 打包（Windows）

```bash
npm run build:win        # 先建門鈴，再產出 dist/DuckShot-Setup-<version>.exe
```

`build:win` 會先跑 `npm run build:doorbell`，需要：

- .NET 8 SDK（在 PATH，或裝在 `%LOCALAPPDATA%\Microsoft\dotnet`）
- 把 [doorbell-kit](https://github.com/Jeffrey0117/doorbell-kit) clone 在這個 repo 的隔壁（`../doorbell-kit`）

缺任何一個，建置會直接失敗，不會打包出沒有門鈴的安裝檔。

## 📄 授權

MIT License
