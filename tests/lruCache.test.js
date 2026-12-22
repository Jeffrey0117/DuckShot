const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createLruCache } = require("../src/lib/lruCache");

test("沒有的鍵回 null", () => {
  assert.equal(createLruCache(2).get("x"), null);
});

test("超過上限丟掉最早放進去的", () => {
  const cache = createLruCache(2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);

  assert.equal(cache.get("a"), null);
  assert.equal(cache.get("b"), 2);
  assert.equal(cache.get("c"), 3);
  assert.equal(cache.size(), 2);
});

test("讀過的算最近用過，不會先被丟", () => {
  const cache = createLruCache(2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.get("a");
  cache.set("c", 3);

  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("b"), null);
});

test("同一個鍵再放一次是更新，不佔新位置", () => {
  const cache = createLruCache(2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("a", 9);

  assert.equal(cache.size(), 2);
  assert.equal(cache.get("a"), 9);
  assert.equal(cache.get("b"), 2);
});
