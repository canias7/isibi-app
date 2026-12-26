// A PAGE THAT IS NOT IN UTF-8 (bug hunt, 2026-12-26), from a real local server: read in the encoding it names.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const W = await import("../container/coder-webfetch.mjs");
const T = await import("../container/coder-tools.mjs");
const PAGES = {
  "/latin": ["text/html; charset=ISO-8859-1", Buffer.from("<title>Café</title><p>Málaga \u20ac5</p>".replace("\u20ac", "\x80"), "latin1")],
  "/meta": ["text/html", Buffer.concat([Buffer.from('<html><head><meta charset="shift_jis"><title>'), Buffer.from([0x93, 0xfa, 0x96, 0x7b]), Buffer.from("</title></head><p>"), Buffer.from([0x93, 0xfa, 0x96, 0x7b]), Buffer.from("</p>")])],
  "/equiv": ["text/html", Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=windows-1251"><p>\xcf\xf0\xe8</p>', "latin1")],
  "/text": ['text/plain; charset="windows-1252"', Buffer.from("na\xefve", "latin1")],
  "/utf8": ["text/html", Buffer.from("<p>日本 é</p>")],
  "/odd": ["text/html; charset=klingon", Buffer.from("<p>é</p>")],
  "/bom16": ["text/plain; charset=utf-16", Buffer.from("\ufeffhé", "utf16le")],
};
async function served(run) {
  const s = http.createServer((q, r) => {
    const [t, b] = PAGES[q.url]; r.writeHead(200, { "content-type": t }); r.end(b);
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  const here = "http://127.0.0.1:" + s.address().port;
  try { await run((path) => W.fetchPage({ url: "https://site.example" + path }, { request: (u, o) => W.requestOnce(here + new URL(u).pathname, { ...o, lookup: undefined }) }).then((x) => x.text), here); } finally { s.close(); }
}

test("H8-5 web_fetch reads a page in the encoding its header or its meta tag names; UTF-8 otherwise", () => served(async (get) => {
  assert.match(await get("/latin"), /Málaga €5/);
  assert.match(await get("/meta"), /日本/);
  assert.match(await get("/equiv"), /При/);
  assert.equal(await get("/text"), "naïve");
  assert.match(await get("/utf8"), /日本 é/);
  assert.match(await get("/odd"), /é/);
  assert.equal(await get("/bom16"), "hé");
}));

test("H8-6 a search link's title in the page's encoding", () => served(async (_get, here) => {
  const got = JSON.parse(await T.toolPageTitles({ urls: ["https://a.example/latin", "https://a.example/meta"] }, { get: (u, headers, onRes) => http.get(here + u.pathname, { headers }, onRes) }));
  assert.deepEqual(got, { "https://a.example/latin": "Café", "https://a.example/meta": "日本" });
}));
