// 主視窗的視窗控制與置頂 IPC。app 是 DukshotApp（只讀 app.mainWindow，每次呼叫時才讀：主視窗可能晚建、可能重建）。
function registerWindowIpc({ ipcMain, store, app }) {
  const liveMainWindow = () =>
    app.mainWindow && !app.mainWindow.isDestroyed() ? app.mainWindow : null;

  ipcMain.on("minimize-window", () => {
    if (app.mainWindow) app.mainWindow.minimize();
  });

  ipcMain.on("maximize-window", () => {
    if (!app.mainWindow) return;
    if (app.mainWindow.isMaximized()) {
      app.mainWindow.unmaximize();
    } else {
      app.mainWindow.maximize();
    }
  });

  ipcMain.on("close-window", () => {
    if (app.mainWindow) app.mainWindow.close();
  });

  // 視窗置頂功能
  ipcMain.on("toggle-always-on-top", (event, isOnTop) => {
    const win = liveMainWindow();
    if (!win) return;
    // 使用 normal 層級明確覆寫，並確保不在所有工作區顯示
    win.setAlwaysOnTop(!!isOnTop, "normal");
    try { win.setVisibleOnAllWorkspaces(false); } catch {}
    store.set("alwaysOnTop", !!isOnTop);
  });

  // 讀取目前置頂狀態（診斷用）
  ipcMain.handle("get-always-on-top-state", () => {
    try {
      const win = liveMainWindow();
      const winOnTop = win ? win.isAlwaysOnTop() : null;
      const setting = store.get("alwaysOnTop") === true;
      return { success: true, winOnTop, setting };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // 強制清除置頂（診斷/修復）
  ipcMain.handle("force-clear-always-on-top", () => {
    try {
      const win = liveMainWindow();
      if (win) {
        win.setAlwaysOnTop(false, "normal");
        try { win.setVisibleOnAllWorkspaces(false); } catch {}
      }
      store.set("alwaysOnTop", false);
      const after = liveMainWindow();
      const winOnTop = after ? after.isAlwaysOnTop() : null;
      return { success: true, winOnTop, setting: false };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // 直接設定置頂（提供設定頁使用的別名事件）。注意：這條不指定層級，跟 toggle-always-on-top 不同
  ipcMain.on("set-always-on-top", (event, isOnTop) => {
    try {
      const win = liveMainWindow();
      if (!win) return;
      win.setAlwaysOnTop(!!isOnTop);
      store.set("alwaysOnTop", !!isOnTop);
      console.log("[set-always-on-top] aot=", !!isOnTop);
    } catch (e) {
      console.warn("[set-always-on-top] failed:", e.message);
    }
  });
}

module.exports = { registerWindowIpc };
