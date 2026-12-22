const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildChainForRequest, uploadWithFallback, URUSAI_ENDPOINT, DUK_ENDPOINT } = require("../src/upload/providers");

// 資安回歸：渲染端以前把 duk.tw 金鑰當成 apiKey 傳上來，主進程把它覆寫成 URUSAI token，
// 於是自家金鑰每次上傳都被送到第三方圖床。金鑰只能送給它所屬的那一家。

function recordingFetch(calls, { failUrusai = false } = {}) {
  return async (url, init) => {
    calls.push({ url, headers: init.headers, token: init.body.get("token") });
    if (url === URUSAI_ENDPOINT) {
      if (failUrusai) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ status: "success", data: { url_direct: "https://i.urusai.cc/a.png" } }) };
    }
    return { ok: true, status: 200, json: async () => ({ shortUrl: "https://duk.tw/abc" }) };
  };
}

const ctx = (fetch) => ({ bytes: Buffer.from("x"), filename: "a.png", contentType: "image/png", fetch, version: "t" });

test("渲染端傳來的 apiKey 不會變成 URUSAI token", async () => {
  const settings = { upload: { dukApiKey: "duk-secret", urusaiToken: "urusai-own" } };
  const chain = buildChainForRequest(settings, {}, { apiKey: "duk-secret" });
  const calls = [];
  await uploadWithFallback(chain, ctx(recordingFetch(calls)));

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, URUSAI_ENDPOINT);
  assert.equal(calls[0].token, "urusai-own");
});

test("沒設 URUSAI token 時，送給 URUSAI 的請求裡完全沒有 duk 金鑰", async () => {
  const settings = { upload: { dukApiKey: "duk-secret" } };
  const chain = buildChainForRequest(settings, {}, { apiKey: "duk-secret" });
  const calls = [];
  await uploadWithFallback(chain, ctx(recordingFetch(calls)));

  assert.equal(calls[0].url, URUSAI_ENDPOINT);
  assert.equal(calls[0].token, null);
  assert.ok(!JSON.stringify(calls[0].headers).includes("duk-secret"));
});

test("duk 金鑰只出現在送給 duk.tw 的 x-api-key", async () => {
  const settings = { upload: { dukApiKey: "duk-secret", urusaiToken: "urusai-own" } };
  const chain = buildChainForRequest(settings, {}, { apiKey: "duk-secret" });
  const calls = [];
  await uploadWithFallback(chain, ctx(recordingFetch(calls, { failUrusai: true })));

  const urusai = calls.find((c) => c.url === URUSAI_ENDPOINT);
  const duk = calls.find((c) => c.url === DUK_ENDPOINT);
  assert.equal(urusai.token, "urusai-own");
  assert.equal(duk.headers["x-api-key"], "duk-secret");
});

// 資安回歸：圖床回傳的連結會被複製、顯示在頁面上，只收 https 網址。
const { createUrusaiProvider, createDukProvider, httpsUrlOrNull } = require("../src/upload/providers");

const replyWith = (json) => async () => ({ ok: true, status: 200, json: async () => json });

test("httpsUrlOrNull 只放行 https 網址", () => {
  assert.equal(httpsUrlOrNull("https://i.urusai.cc/a.png"), "https://i.urusai.cc/a.png");
  assert.equal(httpsUrlOrNull("http://i.urusai.cc/a.png"), null);
  assert.equal(httpsUrlOrNull("javascript:alert(1)"), null);
  assert.equal(httpsUrlOrNull("file:///C:/Windows/win.ini"), null);
  assert.equal(httpsUrlOrNull(`"><img src=x onerror=alert(1)>`), null);
  assert.equal(httpsUrlOrNull({ toString: () => "https://a/" }), null);
});

test("URUSAI 回的不是 https 網址就當失敗，換下一家", async () => {
  for (const bad of ["javascript:alert(1)", "http://a/b.png", `<img src=x onerror=alert(1)>`]) {
    const chain = [createUrusaiProvider(), createDukProvider({ apiKey: "k" })];
    const fetch = async (url, init) =>
      url === URUSAI_ENDPOINT
        ? replyWith({ status: "success", data: { url_direct: bad, url_delete: "javascript:alert(2)" } })()
        : replyWith({ shortUrl: "https://duk.tw/ok" })();
    const result = await uploadWithFallback(chain, ctx(fetch));
    assert.equal(result.provider, "duk");
    assert.equal(result.url, "https://duk.tw/ok");
  }
});

test("duk.tw 回的不是 https 網址也當失敗；刪除連結不是 https 就丟掉", async () => {
  await assert.rejects(
    uploadWithFallback([createDukProvider({ apiKey: "k" })], ctx(replyWith({ shortUrl: "javascript:alert(1)" })))
  );
  const ok = await uploadWithFallback(
    [createUrusaiProvider()],
    ctx(replyWith({ status: "success", data: { url_direct: "https://i.urusai.cc/a.png", url_delete: "javascript:alert(2)" } }))
  );
  assert.equal(ok.deleteUrl, null);
});

test("圖床的錯誤訊息被截短", async () => {
  const long = "x".repeat(5000);
  await assert.rejects(
    uploadWithFallback([createUrusaiProvider()], ctx(replyWith({ status: "error", message: long }))),
    (e) => e.message.length < 400
  );
});

test("duk.tw 的短網址不合格時，退回用另一個合格的 https 網址", async () => {
  const result = await uploadWithFallback(
    [createDukProvider({ apiKey: "k" })],
    ctx(replyWith({ shortUrl: "http://duk.tw/abc", url: "https://duk.tw/images/abc.png" }))
  );
  assert.equal(result.url, "https://duk.tw/images/abc.png");
});
