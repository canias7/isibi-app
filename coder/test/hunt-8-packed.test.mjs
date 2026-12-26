// PACKED ANSWERS (bug hunt, 2026-12-26), from a real local server: "deflate" sent without its header, and an empty page said to be packed.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
const W = await import("../container/coder-webfetch.mjs");
async function served(run) {
  const s = http.createServer((q, r) => {
    if (q.url === "/rawdeflate") { r.writeHead(200, { "content-type": "text/plain", "content-encoding": "deflate" }); return r.end(zlib.deflateRawSync("raw words")); }
    if (q.url === "/zdeflate") { r.writeHead(200, { "content-type": "text/plain", "content-encoding": "deflate" }); return r.end(zlib.deflateSync("zlib words")); }
    if (q.url === "/emptygz") { r.writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" }); return r.end(); }
    if (q.url === "/emptybr") { r.writeHead(200, { "content-type": "text/plain", "content-encoding": "br" }); return r.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  const here = "http://127.0.0.1:" + s.address().port;
  try { await run((path) => W.fetchPage({ url: "https://site.example" + path }, { request: (u, o) => W.requestOnce(here + new URL(u).pathname, { ...o, lookup: undefined }) }).then((x) => x.text)); } finally { s.close(); }
}

test("H8-7 deflate with and without its header, and an empty page said to be gzip", () => served(async (get) => {
  assert.equal(await get("/zdeflate"), "zlib words");
  assert.equal(await get("/rawdeflate"), "raw words");
  assert.equal(await get("/emptygz"), "");
  assert.equal(await get("/emptybr"), "");
}));
