/* ===========================================
   截圖管理器 - 負責所有截圖相關的功能
   =========================================== */

class CaptureManager {
  constructor() {
    this.eventEmitter = Utils.createEventEmitter();
    this.isCapturing = false;
    this.captureWindow = null;
    this.settings = null;
  }

  async startRegionCapture() {
    if (this.isCapturing) return;

    try {
      this.isCapturing = true;
      this.eventEmitter.emit("captureStarted", "region");

      // 調用主程序的截圖功能
      const result = await electronAPI.capture.startRegionCapture();

      if (result.success) {
        this.eventEmitter.emit("captureCompleted", {
          success: true,
          type: "region",
          data: result.data,
        });
      } else {
        throw new Error(result.error || "區域截圖失敗");
      }
    } catch (error) {
      console.error("Region capture failed:", error);
      this.eventEmitter.emit("captureCompleted", {
        success: false,
        error: error.message,
      });
    } finally {
      this.isCapturing = false;
    }
  }

  async startFullscreenCapture() {
    if (this.isCapturing) return;

    try {
      this.isCapturing = true;
      this.eventEmitter.emit("captureStarted", "fullscreen");

      // 調用主程序的全螢幕截圖功能
      const result = await electronAPI.capture.startFullscreenCapture();

      if (result.success) {
        this.eventEmitter.emit("captureCompleted", {
          success: true,
          type: "fullscreen",
          data: result.data,
        });
      } else {
        throw new Error(result.error || "全螢幕截圖失敗");
      }
    } catch (error) {
      console.error("Fullscreen capture failed:", error);
      this.eventEmitter.emit("captureCompleted", {
        success: false,
        error: error.message,
      });
    } finally {
      this.isCapturing = false;
    }
  }

  async startWindowCapture() {
    if (this.isCapturing) return;

    try {
      this.isCapturing = true;
      this.eventEmitter.emit("captureStarted", "window");

      // 調用主程序的視窗截圖功能
      const result = await electronAPI.capture.startWindowCapture();

      if (result.success) {
        this.eventEmitter.emit("captureCompleted", {
          success: true,
          type: "window",
          data: result.data,
          source: result.source,
        });
      } else {
        throw new Error(result.error || "視窗截圖失敗");
      }
    } catch (error) {
      console.error("Window capture failed:", error);
      this.eventEmitter.emit("captureCompleted", {
        success: false,
        error: error.message,
      });
    } finally {
      this.isCapturing = false;
    }
  }

  // 事件監聽
  on(event, callback) {
    this.eventEmitter.on(event, callback);
  }

  off(event, callback) {
    this.eventEmitter.off(event, callback);
  }

  emit(event, ...args) {
    this.eventEmitter.emit(event, ...args);
  }
}

// 全域可用
window.CaptureManager = CaptureManager;
