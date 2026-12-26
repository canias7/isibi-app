// WHEN ACCESS TO A PAGE ENDS (2026-12-26): the addresses somebody was given stop, and nobody else's page breaks.
import test from "node:test";
import assert from "node:assert/strict";
import { site, WORKER, ORIGIN } from "./pages-harness-1222.mjs";
const { dbPass } = await import("../src/gloopy-pages.mjs");
const { artifactNow } = await import("../src/coder-artifacts.mjs");
const html = "<!doctype html><html><head><title>T</title></head><body>x</body></html>";
const on = (name, fn) => test(name, { timeout: 60_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const get = async (s, url, init) => (await WORKER.fetch(new Request(url.startsWith("/") ? ORIGIN + url : url, init), s.env, { waitUntil() {} }));
/** The database's address as the page itself was given it. */
const address = async (s, me, link) => { const r = await me.api("/page-link/" + link), t = await (await get(s, r.data.content)).text(); return JSON.parse(/var A=("[^"]+")/.exec(t)[1]) + "&collection=c&doc=d"; };

on("AE1 somebody taken off a page can't go on using the address of its database; the others' pages still work", async (s) => {
  const p = await s.publish("ana", "T", html, { capabilities: { db: { rules: [{ path: "c", read: "view", write: "view" }] } } }), ana = await s.person("ana"), bo = await s.person("bo"), cy = await s.person("cy");
  for (const w of ["bo", "cy"]) await ana.api("/page-share/" + p.linkId, { who: w + "@example.com", role: "viewer" });
  const at = await address(s, bo, p.linkId), put = { method: "PUT", body: '{"a":1}' };
  assert.equal((await get(s, at, put)).status, 200); assert.equal((await get(s, at)).status, 200);
  await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "" });
  assert.equal((await get(s, at)).status, 404); assert.equal((await get(s, at, put)).status, 404);
  assert.equal((await cy.api("/page-cap/" + p.linkId, { cap: "db", op: "set", args: { collection: "c", doc: "d", data: { b: 2 } } })).status, 200, "a page already open calls through its viewer");
  assert.equal((await get(s, await address(s, cy, p.linkId))).status, 200, "and one opened now has the new address");
  assert.equal((await bo.api("/page-link/" + p.linkId)).status, 404);
});

on("AE2 a page made private stops the address every visitor had; somebody taken off a public page breaks nobody's", async (s) => {
  const p = await s.publish("ana", "T", html, { public: true, capabilities: { db: {} } }), ana = await s.person("ana"), out = await s.person("");
  await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "viewer" });
  const at = await address(s, out, p.linkId);
  await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "" });
  assert.equal((await get(s, at)).status, 200);
  await ana.api("/page-share/" + p.linkId, { public: false });
  assert.equal((await get(s, at)).status, 404);
  assert.ok(await dbPass(s.env, s.people.ana.id, p.id));
});

for (const [how, flip] of [["the Share box", (s, me, p, on) => me.api("/page-share/" + p.linkId, { public: on })], ["the Pages list", (s, me, p, on) => me.api("/pages", { share: p.id, public: on })], ["a publish", (s, me, p, on) => artifactNow(s.env, s.bucket, s.people.ana.id, null, { op: "publish", id: p.id, title: "T", html: html.replace("x", String(on)), public: on, force: true }, { chat: "c" })]])
  on("AE3 made public again from " + how + ", a page has new links; the ones from before open for its owner and its people only", async (s) => {
    const p = await s.publish("ana", "T", html), ana = await s.person("ana"), bo = await s.person("bo"), out = await s.person("");
    await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "viewer" });
    const now = async () => { const r = await artifactNow(s.env, s.bucket, s.people.ana.id, null, { op: "get", id: p.id }, { chat: "c" }); return { page: r.pageLink.split("/page/")[1], bare: r.link }; };
    await flip(s, ana, p, true);
    const one = await now(); assert.equal(one.page, p.linkId, "the first time, the link it has");
    assert.equal((await out.api("/page-link/" + one.page)).status, 200); assert.equal((await get(s, one.bare)).status, 200);
    await flip(s, ana, p, true); assert.deepEqual(await now(), one, "public already: nothing changes");
    await flip(s, ana, p, false);
    assert.equal((await out.api("/page-link/" + one.page)).status, 404); assert.equal((await get(s, one.bare)).status, 404);
    await flip(s, ana, p, true);
    const two = await now(); assert.notEqual(two.page, one.page); assert.notEqual(two.bare, one.bare);
    assert.equal((await out.api("/page-link/" + one.page)).status, 404); assert.equal((await get(s, "/page/" + one.page + "/content")).status, 404); assert.equal((await get(s, one.bare)).status, 404);
    assert.equal((await out.api("/page-comments/" + one.page)).status, 404);
    assert.ok((await artifactNow(s.env, s.bucket, s.people.cy.id, null, { op: "read", link: one.page }, { chat: "c" })).error);
    assert.equal((await out.api("/page-link/" + two.page)).status, 200); assert.equal((await get(s, two.bare)).status, 200);
    for (const who of [ana, bo]) { const r = await who.api("/page-link/" + one.page); assert.equal(r.status, 200); assert.ok(r.data.link.endsWith(two.page)); assert.equal((await get(s, r.data.content)).status, 200); }
    assert.equal((await ana.api("/page-share/" + one.page)).data.link, r2(two.page));
    await ana.api("/pages", { remove: p.id });
    assert.deepEqual([...s.bucket.m.keys()].filter((k) => k.startsWith("coder/page-links/")), []);
  });
const r2 = (l) => ORIGIN + "/page/" + l;

on("AE4 a page with files beside it gets a new public address too", async (s) => {
  const p = await s.publish("ana", "T", html, { public: true, files: { "a.txt": { data: "YQ==" } } }), ana = await s.person("ana"), out = await s.person("");
  const at = (await out.api("/page-link/" + p.linkId)).data.content; assert.equal((await get(s, at)).status, 200);
  await ana.api("/page-share/" + p.linkId, { public: false }); const link = (await ana.api("/page-share/" + p.linkId, { public: true })).data.link.split("/page/")[1];
  assert.equal((await get(s, at)).status, 404); assert.equal((await get(s, (await out.api("/page-link/" + link)).data.content)).status, 200);
});
