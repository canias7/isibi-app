// WHAT IS KEPT FOR A PAGE, AS IT CHANGES (2026-12-26): restoring, watching, people, and who edits a page made from a type.
import test from "node:test";
import assert from "node:assert/strict";
import { site } from "./pages-harness-1222.mjs";
const { artifactNow } = await import("../src/coder-artifacts.mjs");
const { commentsNow } = await import("../src/coder-artifact-live.mjs");
const { watchesOf, WATCH_MAX } = await import("../src/coder-page-watch.mjs");
const html = (b) => "<!doctype html><html><head><title>T</title></head><body>" + b + "</body></html>";
const on = (name, fn) => test(name, { timeout: 60_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const as = (s, who, body, chat = "chat-one") => artifactNow(s.env, s.bucket, s.people[who].id, { kind: "coder" }, body, { chat });
const deck = (t) => ({ title: t, slides: [{ layout: "title", title: t }] });

on("KP1 restoring a version of a page made from a type brings its data back too, and the next publish keeps it", async (s) => {
  const one = await as(s, "ana", { op: "publish", type: "slides", title: "Deck", data: deck("FIRST") });
  await as(s, "ana", { op: "publish", id: one.id, data: deck("SECOND"), force: true });
  const ana = await s.person("ana");
  assert.equal((await ana.api("/pages", { restore: one.id, version: 1 })).status, 200);
  const r = await as(s, "ana", { op: "read", id: one.id });
  assert.match(r.html, /FIRST/); assert.equal(r.data.slides[0].title, "FIRST");
  await as(s, "ana", { op: "publish", id: one.id, title: "Renamed", force: true });
  assert.match((await as(s, "ana", { op: "read", id: one.id })).html, /FIRST/);
});

on("KP2 a chat that has not read a restored page is told of it, not left to write over it", async (s) => {
  const p = await s.publish("ana", "Plan", html("one"));
  await s.publish("ana", "Plan", html("two"), { id: p.id });
  await (await s.person("ana")).api("/pages", { restore: p.id, version: 1 });
  const r = await as(s, "ana", { op: "publish", id: p.id, title: "Plan", html: html("three") });
  assert.equal(r.stale, true); assert.match(r.html, /one/);
});

on("KP3 asked to watch or to stop, the chat's own list of watched pages says the same", async (s) => {
  const uid = s.people.ana.id, p = await s.publish("ana", "Plan", html("one"));
  const say = (op, id) => commentsNow(s.env, s.bucket, uid, { kind: "coder" }, { op, id }, { chat: "chat-one" });
  const list = async () => (await watchesOf(s.bucket, uid, "chat-one")).map((w) => w.id);
  assert.deepEqual(await list(), [p.id]);
  assert.ok((await say("unwatch", p.id)).ok);
  assert.deepEqual(await list(), []);
  assert.ok((await say("watch", p.id)).ok);
  assert.deepEqual(await list(), [p.id]);
});

on("KP4 a deleted page leaves every chat's list of watched pages, and makes room there", async (s) => {
  const uid = s.people.ana.id, p = await s.publish("ana", "Plan", html("one"));
  await as(s, "ana", { op: "read", id: p.id }, "chat-two");
  await (await s.person("ana")).api("/pages", { remove: p.id });
  for (const c of ["chat-one", "chat-two"]) assert.deepEqual(await watchesOf(s.bucket, uid, c), []);
});

on("KP5 at " + WATCH_MAX + " watched pages one more is not watched, and says so", async (s) => {
  const uid = s.people.ana.id, ids = [];
  for (let i = 0; i <= WATCH_MAX; i++) ids.push((await artifactNow(s.env, s.bucket, uid, { kind: "coder" }, { op: "publish", title: "P" + i, html: html("x") }, { chat: "chat-one", now: Date.now() + i * 60_000 })).id);
  const say = (id) => commentsNow(s.env, s.bucket, uid, { kind: "coder" }, { op: "watch", id }, { chat: "chat-three" });
  for (const id of ids.slice(0, WATCH_MAX)) assert.ok((await say(id)).ok);
  assert.match((await say(ids[WATCH_MAX])).error || "", /already watches 25/);
  assert.equal((await watchesOf(s.bucket, uid, "chat-three")).length, WATCH_MAX);
});

on("KP6 someone who can no longer be invited can still be taken off the page, or given another role", async (s) => {
  const p = await s.publish("ana", "Plan", html("one")), ana = await s.person("ana");
  for (const w of ["bo", "cy"]) await ana.api("/page-share/" + p.linkId, { who: w + "@example.com", role: "viewer" });
  s.env.CODER_USERS = "ana@example.com";
  const up = await ana.api("/page-share/" + p.linkId, { who: "cy@example.com", role: "editor" });
  assert.equal(up.status, 200); assert.equal(up.data.people.find((x) => x.name === "cy").role, "editor");
  const off = await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "" });
  assert.equal(off.status, 200); assert.deepEqual(off.data.people.map((x) => x.name), ["cy"]);
  assert.equal((await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "viewer" })).status, 400);
});

on("KP7 a document, a sheet and a whiteboard are edited in place by the people given edit access, and only read by the others", async (s) => {
  const ana = await s.person("ana"), bo = await s.person("bo"), cy = await s.person("cy");
  for (const [type, collection, doc] of [["docs", "doc", "main"], ["sheets", "sheet", "cells"], ["whiteboard", "board", "main"]]) {
    const p = await as(s, "ana", { op: "publish", type, title: type }), link = p.pageLink.split("/page/")[1];
    await ana.api("/page-share/" + link, { who: "bo@example.com", role: "editor" });
    await ana.api("/page-share/" + link, { who: "cy@example.com", role: "viewer" });
    const set = (who) => who.api("/page-cap/" + link, { cap: "db", op: "set", args: { collection, doc, data: { by: "x" } } });
    assert.equal((await set(bo)).status, 200, type + " editor");
    assert.equal((await set(cy)).status, 404, type + " viewer");
    assert.equal((await cy.api("/page-cap/" + link, { cap: "db", op: "get", args: { collection, doc } })).data.value.doc.by, "x");
  }
});

on("KP8 opening the Share box reads no version's whole content", async (s) => {
  const p = await s.publish("ana", "Plan", html("one"));
  await s.publish("ana", "Plan", html("two"), { id: p.id }); await s.publish("ana", "Plan", html("three"), { id: p.id });
  const blobs = []; s.bucket.onGet = (k) => { if (k.includes("/blob/")) blobs.push(k); };
  const r = await (await s.person("ana")).api("/page-share/" + p.linkId);
  assert.deepEqual(r.data.versions.map((v) => v.version), [3, 2, 1]); assert.deepEqual(blobs, []);
});
