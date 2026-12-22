/* ===========================================
   工具函數集合
   =========================================== */

class Utils {
  // 格式化檔案大小
  static formatFileSize(bytes) {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }

  // 格式化日期
  static formatDate(date) {
    return new Intl.DateTimeFormat("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(date));
  }

  // 生成唯一 ID
  static generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  // 防抖函數
  static debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  // 檢查是否為有效的圖片檔案
  static isImageFile(filename) {
    const imageExtensions = [
      ".jpg",
      ".jpeg",
      ".png",
      ".gif",
      ".bmp",
      ".webp",
      ".svg",
    ];
    const ext = filename.toLowerCase().substring(filename.lastIndexOf("."));
    return imageExtensions.includes(ext);
  }

  // 複製文字到剪貼簿
  static async copyToClipboard(text) {
    // 優先用主進程剪貼簿（不需視窗焦點）
    try {
      if (window.electronAPI?.clipboard?.writeText) {
        const r = await window.electronAPI.clipboard.writeText(text);
        if (r?.success) return true;
      }
    } catch (e) {}
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // 降級方案
      const textArea = document.createElement("textarea");
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand("copy");
        return true;
      } catch (err) {
        return false;
      } finally {
        document.body.removeChild(textArea);
      }
    }
  }

  // 下載檔案
  static downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 取得圖片尺寸
  static getImageDimensions(file) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.src = URL.createObjectURL(file);
    });
  }

  // 事件發射器
  static createEventEmitter() {
    const events = {};

    return {
      on(event, callback) {
        if (!events[event]) {
          events[event] = [];
        }
        events[event].push(callback);
      },

      off(event, callback) {
        if (events[event]) {
          events[event] = events[event].filter((cb) => cb !== callback);
        }
      },

      emit(event, ...args) {
        if (events[event]) {
          events[event].forEach((callback) => callback(...args));
        }
      },

      once(event, callback) {
        const onceCallback = (...args) => {
          callback(...args);
          this.off(event, onceCallback);
        };
        this.on(event, onceCallback);
      },
    };
  }
  // DataURL 轉 Blob
  static dataUrlToBlob(dataUrl) {
    try {
      const parts = dataUrl.split(",");
      const header = parts[0] || "";
      const data = parts[1] || "";
      const mimeMatch = header.match(/data:(.*?);base64/);
      const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
      const binary = atob(data);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    } catch (e) {
      throw new Error("無法解析 DataURL");
    }
  }

  // 將圖片來源（data: 或 file:///）轉為 Blob（以原尺寸繪製）
  static async imageSourceToBlob(src) {
    if (typeof src !== "string" || src.length === 0) {
      throw new Error("無效的圖片來源");
    }
    if (src.startsWith("data:")) {
      return Utils.dataUrlToBlob(src);
    }
    // 透過 Image + Canvas 載入本機檔案（Electron 的 file:// 可用）
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("轉換 Blob 失敗"));
          }, "image/png");
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = () => reject(new Error("圖片載入失敗"));
      img.src = src;
    });
  }
}

 
// 全域可用
window.Utils = Utils;
