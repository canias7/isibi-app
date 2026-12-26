// WEB SEARCH AND WEB FETCH ONE BELOW, AT AND ONE OVER THEIR LIMITS (bug hunt, 2026-12-26), from a real local server.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const W = await import("../container/coder-webfetch.mjs");
const S = await import("../container/coder-websearch.mjs");
const fetchErr = (a) => W.checkInput({ url: "https://a.example/", prompt: "p", ...a }).error;
const searchErr = (a, ctx) => S.checkInput({ query: "ab", ...a }, ctx).error;

test("H8-20 the inputs: an address's 2,000 characters, offset, a query's 2, the lists, a wrong kind of each", () => {
  const url = (n) => "https://a.example/" + "x".repeat(n - 18);
  assert.equal(url(2000).length, 2000);
  assert.equal(fetchErr({ url: url(1999) }), undefined); assert.equal(fetchErr({ url: url(2000) }), undefined); assert.match(fetchErr({ url: url(2001) }), /Invalid URL/); assert.match(fetchErr({ url: url(90000) }), /Invalid URL/);
  assert.equal(W.urlProblem(url(2000)), ""); assert.equal(W.urlProblem(url(2001)), W.INVALID_URL);
  for (const bad of [{ url: undefined }, { url: 5 }, { url: "" }, { url: "a.example" }, { prompt: undefined }, { prompt: 1 }, { offset: -1 }, { offset: 1.5 }, { offset: "x" }, { offset: 2 ** 53 }, { more: 1 }]) assert.match(String(fetchErr(bad)), /^error: InputValidationError/, JSON.stringify(bad));
  for (const good of [{ offset: 0 }, { offset: "12" }, { offset: null }, { offset: Number.MAX_SAFE_INTEGER }, { prompt: "" }]) assert.equal(fetchErr(good), undefined, JSON.stringify(good));
  for (const bad of [{ query: "" }, { query: "a" }, { query: 7 }, { query: undefined }, { allowed_domains: "a.example" }, { allowed_domains: [1] }, { mode: "fast" }, { more: 1 }]) assert.match(String(searchErr(bad)), /^error: InputValidationError/, JSON.stringify(bad));
  assert.match(searchErr({ allowed_domains: ["a.example"], blocked_domains: ["b.example"] }), /both/);
  assert.equal(searchErr({ query: "é".repeat(2) }), undefined); assert.equal(searchErr({ allowed_domains: [] }), undefined);
  const d = (n) => Array.from({ length: n }, (_, i) => "s" + i + ".example");
  assert.equal(searchErr({ allowed_domains: d(5) }, { searchModes: false }), undefined); assert.match(searchErr({ allowed_domains: d(6) }, { searchModes: false }), /at most 5 domains/); assert.equal(searchErr({ allowed_domains: d(60) }), undefined);
});

test("H8-21 the settings: plain digits only, 0 as each says, a huge one held to what a timer takes", () => {
  const s = (v) => W.webFetchSettings(v);
  assert.deepEqual([s({}).cacheTtlMs, s({}).deadlineMs, s({}).silenceMs], [900000, 300000, 30000]);
  for (const v of ["", "-1", "1.5", "5s", " 7"]) assert.deepEqual([s({ CODER_WEBFETCH_CACHE_TTL_MS: v }).cacheTtlMs, s({ CODER_WEBFETCH_DEADLINE_MS: v }).deadlineMs, s({ CODER_WEBFETCH_SILENCE_MS: v }).silenceMs], [900000, 300000, 30000], v);
  assert.deepEqual([s({ CODER_WEBFETCH_CACHE_TTL_MS: "0" }).cacheTtlMs, s({ CODER_WEBFETCH_DEADLINE_MS: "0" }).deadlineMs, s({ CODER_WEBFETCH_SILENCE_MS: "0" }).silenceMs], [900000, 0, 0]);
  assert.equal(s({ CODER_WEBFETCH_DEADLINE_MS: "99999999999999" }).deadlineMs, 2147483647);
  for (const [v, want] of [["1", 1], ["0", 200], ["-5", 200], ["2.5", 200], ["", 200], [undefined, 200], ["500", 500]]) assert.equal(S.searchMaxOf(v), want, String(v));
  let t = 0; const b = S.searchBudget({ max: 200, refills: 100, now: () => t });
  for (let i = 0; i < 200; i++) assert.ok(b.tryConsume(), "search " + (i + 1));
  assert.equal(b.tryConsume(), false, "the 201st"); t += 36_000; assert.equal(b.tryConsume(), true, "one back after 36 seconds"); assert.equal(b.tryConsume(), false);
});

test("H8-22 a page's size: 10,485,760 bytes taken, one more refused in words, HTML past 1,048,576 characters marked as cut; 10 redirects followed, 11 not", async () => {
  const s = http.createServer((q, r) => {
    const m = /^\/(bytes|html|hop)\/(\d+)$/.exec(q.url), n = Number(m[2]);
    if (m[1] === "hop") { if (n) { r.writeHead(302, { location: "/hop/" + (n - 1) }); return r.end(); } r.writeHead(200, { "content-type": "text/plain" }); return r.end("arrived"); }
    r.writeHead(200, { "content-type": m[1] === "html" ? "text/html" : "text/plain" }); r.end("a".repeat(n));
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  const get = (p) => W.fetchPage({ url: "https://site.example" + p }, { request: (u, o) => W.requestOnce("http://127.0.0.1:" + s.address().port + new URL(u).pathname, { ...o, lookup: undefined }) });
  try {
    const M = W.WEBFETCH_MAX_BYTES, at = await get("/bytes/" + M);
    assert.equal(at.facts.bytes, M); assert.match(at.text.slice(-60), /Content truncated/, "more than is carried back is said to be cut");
    await assert.rejects(get("/bytes/" + (M + 1)), /maxContentLength size of 10485760 exceeded/);
    assert.doesNotMatch((await get("/html/" + W.WEBFETCH_HTML_MAX)).text.slice(-60), /truncated/);
    assert.match((await get("/html/" + (W.WEBFETCH_HTML_MAX + 1))).text.slice(-60), /Content truncated/);
    assert.equal((await get("/hop/10")).text, "arrived");
    await assert.rejects(get("/hop/11"), /Too many redirects \(exceeded 10\)/);
    assert.equal((await get("/bytes/0")).text, "");
  } finally { s.close(); }
});
