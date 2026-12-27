// A CLOUD CHAT'S TERMINAL AND APP PREVIEW THROUGH THE WHOLE CHAIN (2026-12-25): the Worker's routes, the host's door and a real machine.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { rig, sleep, LINKED } from "./fixtures/cloud-rig.mjs";
import { handlePreview, previewHost, previewLabel } from "../src/coder-apppreview.mjs";
import { coderCloudOf } from "../src/coder-cloud.mjs";
import { handleEgress, egressPass } from "../src/coder-egress.mjs";
import { termAlive, termKey, TERM_KEYS_MS } from "../src/coder-termkeys.mjs";
import { reachRunning } from "../src/coder-envroutes.mjs";
import { withPageHeaders, servePage } from "../src/coder-page.mjs";

const HOST = "previews.example";
const until = async (f, ms = 10000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(40)) { const v = await f(); if (v) return v; } assert.fail("never came: " + f); };
async function chat(t) {
  const r = await rig(); t.after(() => r.stop());
  const id = await r.scratch(); await r.send(id, "hello"); await r.until(id);
  r.term = (what, body, user) => r.json("projects/" + id + "/term" + (what ? "/" + what : ""), body ? { method: "POST", body, user } : { user });
  r.id = id; return r;
}
/** The first things a stream says, then it is let go. */
async function hear(r, at, want, user) {
  const res = await r.go("projects/" + r.id + "/term/stream?at=" + at, { user }); if (!/event-stream/.test(res.headers.get("content-type"))) return res.json();
  const rd = res.body.getReader(), d = new TextDecoder(); let s = "", out = ""; const end = Date.now() + 8000;
  while (Date.now() < end) { const x = await Promise.race([rd.read(), sleep(1000).then(() => null)]); if (!x) continue; if (x.done) break; s += d.decode(x.value, { stream: true }); out = s.split("\n\n").filter((l) => l.startsWith("data: ")).flatMap((l) => { try { return [JSON.parse(l.slice(6))]; } catch { return []; } }).map((e) => e.data || "").join(""); if (want.test(out)) break; }
  await rd.cancel(); return out;
}

test("a terminal through the Worker: opened, typed in, read as it comes, closed; its record goes with the chat", async (t) => {
  const r = await chat(t);
  assert.deepEqual((await r.term()).terms, []);
  const o = await r.term("open", { id: "term-one1", cols: 90, rows: 20 }); assert.equal(o.status, 200, JSON.stringify(o)); assert.equal(o.ok, true);
  await r.term("input", { id: "term-one1", from: "a", seq: 1, data: "echo it-$((40+2)); stty size\r" });
  assert.match(await hear(r, "", /20 90/), /it-42\r\n20 90/);
  assert.equal((await r.term()).terms[0].id, "term-one1");
  // Nothing of what was typed is in any record.
  assert.equal([...r.bucket.m.values()].some((o) => /it-(?:\$|42)|stty/.test(o.text)), false);
  assert.ok(r.bucket.m.has(termKey("u1", r.id)));
  await r.term("close", { id: "term-one1" }); assert.deepEqual((await r.term()).terms, []);
  await r.json("projects/" + r.id, { method: "DELETE" }); assert.equal(r.bucket.m.has(termKey("u1", r.id)), false);
});

test("somebody else's account reaches none of it", async (t) => {
  const r = await chat(t); await r.term("open", { id: "term-one1" });
  for (const [what, body] of [["", null], ["open", { id: "term-two2" }], ["input", { id: "term-one1", data: "id\r" }], ["resize", { id: "term-one1", cols: 9 }], ["close", { id: "term-one1" }]]) assert.equal((await r.term(what, body, "u2")).status, 404, what);
  assert.equal((await r.go("projects/" + r.id + "/term/stream", { user: "u2" })).status, 404);
  assert.equal((await r.json("projects/" + r.id + "/preview", { user: "u2" })).status, 404); assert.equal((await r.json("projects/" + r.id + "/preview", { method: "POST", body: { port: 3000 }, user: "u2" })).status, 404);
  assert.equal((await r.term()).terms.length, 1, "it is still there");
});

test("said plainly: no folder yet, too much pasted, the cloud away, the cloud off", async (t) => {
  const r = await rig(); t.after(() => r.stop()); const id = await r.scratch(), open = () => r.json("projects/" + id + "/term/open", { method: "POST", body: { id: "term-one1" } });
  const n = await open(); assert.equal(n.status, 409); assert.match(n.error, /Send it a message first/);
  assert.equal((await r.json("projects/" + id + "/term/input", { method: "POST", body: { id: "term-one1", data: "x".repeat(70000) } })).status, 413);
  r.up = false; const w = await open(); assert.equal(w.status, 503); assert.match(w.error, /can't be reached/); r.up = true;
  r.env.CODER_CLOUD_ON = "off"; assert.equal((await open()).paused, true);
});

test("the saved keys work in an open terminal between messages, for a while, and never after a job from GitHub", async (t) => {
  const r = await chat(t), m = r.meta(r.id), chatName = "u1/" + r.id, egress = async () => (await handleEgress(new Request("https://gofarther.dev/api/coder-egress", { method: "POST", headers: { "x-coder-chat": chatName, "x-coder-turn": String(m.turn), "x-coder-egress": await egressPass(r.env, chatName, m.turn), "x-coder-url": "https://keys.example/x" } }), r.env, { fetchFn: async () => new Response("no") }));
  assert.match(await (await egress()).text(), /not running/);
  await r.term("open", { id: "term-one1" }); assert.match(await (await egress()).text(), /no key is saved/, "let through to the keys");
  assert.equal(await termAlive(r.bucket, "u1", r.id, m.turn, Date.now() + TERM_KEYS_MS + 1), false); assert.equal(await termAlive(r.bucket, "u1", r.id, m.turn + 1), false);
  const k = "coder/u1/" + r.id + "/meta.json"; await r.bucket.delete(termKey("u1", r.id)); await r.bucket.put(k, JSON.stringify({ ...m, jobFromGithub: true }));
  await r.term("open", { id: "term-two2" }); assert.equal(r.bucket.m.has(termKey("u1", r.id)), false);
});

test("a network change reaches a chat with an open terminal and no job", async (t) => {
  const r = await chat(t); await r.term("open", { id: "term-one1" }); const sent = [];
  const container = (n) => ({ fetch: async (q) => { sent.push([n, await q.json()]); return Response.json({ ok: true, applied: true }); } });
  const envId = r.meta(r.id).envId || (await import("../src/coder-environments.mjs").then((x) => x.envIdOf(r.bucket, "u1", r.meta(r.id))));
  assert.equal(await reachRunning({ env: r.env, bucket: r.bucket, uid: "u1", envId, cur: { network: { mode: "none" }, secrets: [] }, container }), 1);
  assert.equal(sent.length, 1); assert.equal(sent[0][1].setup.network.mode, "none");
  await r.bucket.delete(termKey("u1", r.id)); assert.equal(await reachRunning({ env: r.env, bucket: r.bucket, uid: "u1", envId, cur: { network: { mode: "none" }, secrets: [] }, container }), 0);
});

// ── The preview ──
async function app(t) {
  const got = [], s = http.createServer(async (q, a) => {
    const b = []; for await (const c of q) b.push(c); got.push({ url: q.url, method: q.method, headers: q.headers, body: Buffer.concat(b) });
    if (q.url === "/live") { a.writeHead(200, { "content-type": "text/event-stream" }); a.write("data: one\n\n"); return; }
    if (q.url === "/go") { a.writeHead(302, { location: "http://localhost:" + s.address().port + "/there" }); return a.end(); }
    if (q.url === "/pic") { a.writeHead(200, { "content-type": "image/png" }); return a.end(Buffer.from([0, 10, 13, 255, 10])); }
    a.writeHead(200, { "content-type": "text/html", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "set-cookie": ["a=1; Domain=" + HOST + "; Path=/", "__Host-gfpv=evil; Path=/; Secure"] }); a.end("<h1>Shop</h1>");
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  return { port: s.address().port, got };
}
const show = (r, o = {}) => ({
  ask: (url, init = {}) => handlePreview(new Request(url, { redirect: "manual", ...init }), r.env, { chatOf: (u, c) => coderCloudOf(r.env, { fetchFn: r.deps.fetchFn }).chat(u, c), ...o }),
});

test("off until its domain is set, and never on this site's own", async (t) => {
  const r = await chat(t); assert.equal((await r.json("projects/" + r.id + "/preview")).off, true); assert.equal((await r.json("projects/" + r.id + "/preview", { method: "POST", body: { port: 3000 } })).status, 409);
  const e = (h) => previewHost({ CODER_PREVIEW_HOST: h, CODER_TOKEN_KEY: "k".repeat(44) });
  assert.equal(e(HOST), HOST); for (const h of ["", "gofarther.dev", "apps.gofarther.dev", "localhost", "a/b.example", "*.x.example"]) assert.equal(e(h), "", h);
  assert.equal(previewHost({ CODER_PREVIEW_HOST: HOST }), ""); const env = { CODER_PREVIEW_HOST: HOST, CODER_TOKEN_KEY: "k".repeat(44) };
  assert.equal(previewLabel(env, "p1-a." + HOST), "p1-a"); assert.equal(previewLabel(env, "gofarther.dev"), ""); assert.equal(previewLabel(env, "x" + HOST), "");
});

test("the app, live, on its own address: only with its owner's ticket, only that port", async (t) => {
  const r = await chat(t), a = await app(t); r.env.CODER_PREVIEW_HOST = HOST; r.previewPort = a.port; const P = show(r);
  assert.deepEqual((await r.json("projects/" + r.id + "/preview")).ports, [a.port]);
  const { url } = await r.json("projects/" + r.id + "/preview", { method: "POST", body: { port: a.port, path: "/shop?x=1" } }), base = new URL(url).origin;
  assert.match(base, new RegExp("^https://p" + a.port + "-[0-9a-f]{32}\\." + HOST.replace(".", "\\.") + "$"));
  // No ticket, no cookie: nothing, and the app is never asked.
  assert.equal((await P.ask(base + "/")).status, 403); assert.equal((await P.ask(base + "/__preview/open?t=x.y")).status, 403); assert.equal(a.got.length, 0);
  const o = await P.ask(url); assert.equal(o.status, 302); const set = o.headers.get("set-cookie"); assert.match(set, /^__Host-gfpv=[^;]+; Path=\/; Max-Age=28800; Secure; HttpOnly; SameSite=None; Partitioned$/); assert.equal(o.headers.get("location"), "/__preview/go?to=%2Fshop%3Fx%3D1");
  const cookie = set.split(";")[0], H = { cookie: cookie + "; mine=2" };
  assert.equal((await P.ask(base + "/__preview/go?to=/shop", { headers: H })).headers.get("location"), "/shop"); assert.equal((await P.ask(base + "/__preview/go?to=//evil.example", { headers: H })).headers.get("location"), "/");
  assert.match(await (await P.ask(base + "/__preview/go?to=/")).text(), /new tab/);
  const pg = await P.ask(base + "/shop?x=1", { headers: { ...H, referer: base + "/a", "x-forwarded-for": "1.2.3.4" } });
  assert.equal(pg.status, 200); assert.equal(await pg.text(), "<h1>Shop</h1>");
  assert.equal(pg.headers.get("x-frame-options"), null); assert.match(pg.headers.get("content-security-policy"), /^default-src 'self', frame-ancestors https:\/\/gofarther\.dev/);
  assert.deepEqual(pg.headers.getSetCookie(), ["a=1; Path=/"]);
  const q = a.got.at(-1); assert.equal(q.url, "/shop?x=1"); assert.equal(q.headers.host, "localhost:" + a.port); assert.equal(q.headers.cookie, "mine=2"); assert.equal(q.headers.referer, "http://localhost:" + a.port + "/a"); assert.equal(q.headers["x-forwarded-for"], undefined);
  assert.equal((await P.ask(base + "/go", { headers: H })).headers.get("location"), base + "/there");
  assert.deepEqual([...new Uint8Array(await (await P.ask(base + "/pic", { headers: H })).arrayBuffer())], [0, 10, 13, 255, 10]);
  await P.ask(base + "/save", { method: "POST", headers: { ...H, origin: base, "content-type": "application/octet-stream" }, body: new Uint8Array([1, 0, 255]) }); assert.deepEqual([...a.got.at(-1).body], [1, 0, 255]);
  const live = await P.ask(base + "/live", { headers: H }), rd = live.body.getReader(); assert.match(live.headers.get("content-type"), /event-stream/); assert.equal(new TextDecoder().decode((await rd.read()).value), "data: one\n\n"); await rd.cancel();
  // Another site can't use the cookie.
  const n = a.got.length; for (const h of [{ "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" }, { "sec-fetch-site": "same-site", "sec-fetch-mode": "no-cors" }]) assert.equal((await P.ask(base + "/", { headers: { ...H, ...h } })).status, 403);
  assert.equal((await P.ask(base + "/", { method: "POST", headers: { ...H, origin: "https://evil.example" }, body: "x" })).status, 403); assert.equal(a.got.length, n);
  assert.equal((await P.ask(base + "/", { headers: { ...H, "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" } })).status, 200);
  // The cookie of one address says nothing at another.
  const two = await r.json("projects/" + r.id + "/preview", { method: "POST", body: { port: a.port + 1 } }), b2 = new URL(two.url).origin;
  assert.equal((await P.ask(b2 + "/", { headers: H })).status, 403); assert.equal((await P.ask(two.url.replace(b2, base))).status, 403);
  const c2 = (await P.ask(two.url)).headers.get("set-cookie").split(";")[0]; const none = await P.ask(b2 + "/", { headers: { cookie: c2 } }); assert.equal(none.status, 502); assert.match(await none.text(), /Nothing is running on localhost/);
  // A ticket is good for a minute, the cookie for some hours.
  assert.equal((await show(r, { now: () => Date.now() + 61_000 }).ask(url)).status, 403); assert.equal((await show(r, { now: () => Date.now() + 9 * 3600_000 }).ask(base + "/", { headers: H })).status, 403);
  // The chat is deleted: gone.
  await r.json("projects/" + r.id, { method: "DELETE" }); assert.equal((await P.ask(base + "/", { headers: H })).status, 403);
});

test("the page may show those addresses, and only when there is a domain for them", async () => {
  const ASSETS = { fetch: async () => new Response("x") }, csp = async (env) => (await servePage(new Request("https://gofarther.dev/"), { ASSETS, ...env })).headers.get("content-security-policy");
  assert.equal(await csp({}), withPageHeaders(new Response("x")).headers.get("content-security-policy"));
  assert.match(await csp({ CODER_PREVIEW_HOST: HOST, CODER_TOKEN_KEY: "k".repeat(44) }), /; frame-src 'self' https:\/\/\*\.previews\.example$/);
});
