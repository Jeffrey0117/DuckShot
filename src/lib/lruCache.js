// 小型 LRU 快取（縮圖 data URL 用）：超過上限就丟最久沒用到的那一筆。
function createLruCache(max) {
  const entries = new Map();

  function get(key) {
    if (!entries.has(key)) return null;
    const value = entries.get(key);
    // 移到尾端 = 最近用過
    entries.delete(key);
    entries.set(key, value);
    return value;
  }

  function set(key, value) {
    entries.set(key, value);
    if (entries.size > max) {
      entries.delete(entries.keys().next().value);
    }
  }

  return { get, set, size: () => entries.size };
}

module.exports = { createLruCache };
