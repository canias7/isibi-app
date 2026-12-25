// THE APP PREVIEW OF A CLOUD CHAT AT ITS LIMITS (2026-12-25): ports, paths, how big a request and an answer may be, how long its ticket and
// cookie last, and an app that breaks off, through the Worker, the host and the computer's real parts. No AI, no network.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { rig } from "./fixtures/cloud-rig.mjs";
import { coderCloudOf } from "../src/coder-cloud.mjs";
import { handlePreview } from "../src/coder-apppreview.mjs";
import { portsOf } from "../container/coder-apppreview.mjs";

const HOST = "previews.example", MB = 1024 * 1024;
async function shown(t) {
  const r = await rig(); t.after(() => r.stop()); const id = await r.scratch(); await r.send(id, "hello"); await r.until(id);
  const got = [], s = http.createServer(async (q, a) => {
    let n = 0; for await (const c of q) n += c.length; got.push({ url: q.url, n });
    const size = /^\/size\/(\d+)/.exec(q.url); if (size) { a.writeHead(200, { "content-type": "application/octet-stream", "content-length": size[1] }); return a.end(Buffer.alloc(Number(size[1]), 1)); }
    if (q.url === "/cut") { a.writeHead(200, { "content-length": "1000" }); a.write("half"); return setTimeout(() => a.destroy(), 50); }
    if (q.url === "/none") return a.destroy();
    a.end("ok");
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  r.env.CODER_PREVIEW_HOST = HOST; r.previewPort = s.address().port; r.app = s; r.got = got; r.port = s.address().port;
  r.at = (body, user) => r.json("projects/" + id + "/preview", { method: "POST", body, user });
  r.ask = (url, init = {}, o = {}) => handlePreview(new Request(url, { redirect: "manual", ...init }), r.env, { chatOf: (u, c) => coderCloudOf(r.env, { fetchFn: r.deps.fetchFn }).chat(u, c), ...o });
  const { url } = await r.at({ port: r.port }), now = Date.now(), set = (await r.ask(url)).headers.get("set-cookie"); r.base = new URL(url).origin; r.H = { cookie: set.split(";")[0] }; r.made = now;
  return r;
}

test("ports 1 to 65535 and nothing else, said in plain words; at most 20 are offered, a page's likely ones first, databases never", async (t) => {
  const r = await shown(t);
  for (const port of [1, 80, 65535, "3000"]) assert.equal((await r.at({ port })).status, 200, String(port));
  for (const port of [0, -1, 65536, 70000, 3000.5, "abc", null, undefined, {}, [], 1e99]) { const x = await r.at({ port }); assert.equal(x.status, 400, String(port)); assert.match(x.error, /from 1 to 65535/); }
  const rows = [5432, 9229, 40000, ...Array.from({ length: 30 }, (_, i) => 9500 + i), 3000].map((port) => ({ port, uid: 7 })), l = portsOf([...rows, { port: 5173, uid: 8 }], (u) => u === 7);
  assert.equal(l.length, 20); assert.equal(l[0], 3000); assert.ok(!l.includes(5432) && !l.includes(9229) && !l.includes(5173));
});

test("a path of 1,000 characters is opened, a longer or strange one opens the start page; every page's words can be in it", async (t) => {
  const r = await shown(t), to = async (path) => new URL((await r.at({ port: r.port, path })).url).searchParams.get("to");
  const long = "/" + "p".repeat(1000); assert.equal(await to(long), long); assert.equal(await to(long + "p"), "/");
  for (const p of ["//evil.example", "/\\evil", "shop", "", null, 5, "/a b", "javascript:alert(1)"]) assert.equal(await to(p), "/", String(p));
  assert.equal(await to("/متجر?x=🚀&y=1#z"), "/متجر?x=🚀&y=1#z");
  const go = await r.ask(r.base + "/__preview/go?to=" + encodeURIComponent("/shop?x=1&y=2"), { headers: r.H }); assert.equal(go.headers.get("location"), "/shop?x=1&y=2");
});

test("10 MB can be sent to the app and not a byte more, read no further than that; 40 MB can come back, and more is said", { timeout: 90000 }, async (t) => {
  const r = await shown(t), send = (body, more = {}) => r.ask(r.base + "/up", { method: "POST", headers: { ...r.H, origin: r.base }, body, ...more });
  assert.equal((await send(new Uint8Array(10 * MB))).status, 200); assert.equal(r.got.at(-1).n, 10 * MB); const n = r.got.length;
  assert.equal((await send(new Uint8Array(10 * MB + 1))).status, 413); assert.equal((await send("")).status, 200); assert.equal(r.got.length, n + 1);
  let gave = 0; const endless = new ReadableStream({ pull(c) { gave += MB; if (gave > 200 * MB) return c.close(); c.enqueue(new Uint8Array(MB)); } });
  assert.equal((await send(endless, { duplex: "half" })).status, 413); assert.ok(gave < 20 * MB, "it stopped reading: " + gave / MB + " MB");
  const big = await r.ask(r.base + "/size/" + 40 * MB, { headers: r.H }); assert.equal(big.status, 200); assert.equal((await big.arrayBuffer()).byteLength, 40 * MB);
  const over = await r.ask(r.base + "/size/" + (40 * MB + 1), { headers: r.H }); assert.equal(over.status, 502); assert.match(await over.text(), /Too big for the preview/);
});

test("the address is good for a minute and the cookie for eight hours, to the second; an app that breaks off or stops is said", async (t) => {
  const r = await shown(t), { url } = await r.at({ port: r.port }), at = Date.now(), T = (ms) => ({ now: () => at + ms });
  assert.equal((await r.ask(url, {}, T(58_000))).status, 302); assert.equal((await r.ask(url, {}, T(60_001))).status, 403);
  assert.equal((await r.ask(r.base + "/", { headers: r.H }, T(8 * 3600_000 - 5000))).status, 200); assert.equal((await r.ask(r.base + "/", { headers: r.H }, T(8 * 3600_000 + 1))).status, 403);
  for (const c of ["", "__Host-gfpv=", "__Host-gfpv=x", "__Host-gfpv=" + "a".repeat(5000) + ".b", r.H.cookie + "x", r.H.cookie.slice(0, -1)]) assert.equal((await r.ask(r.base + "/", { headers: { cookie: c } })).status, 403);
  assert.match(await (await r.ask(r.base + "/none", { headers: r.H })).text(), /couldn’t be reached/);
  const cut = await r.ask(r.base + "/cut", { headers: r.H }); assert.equal(cut.status, 502, "half an answer is never shown as a whole one"); assert.match(await cut.text(), /couldn’t be reached/);
  r.app.closeAllConnections(); await new Promise((ok) => r.app.close(ok));
  const off = await r.ask(r.base + "/", { headers: r.H }); assert.equal(off.status, 502); assert.match(await off.text(), /Nothing is running on localhost/);
});
