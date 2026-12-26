// A PAGE OPENED BY ITS LINK, WITH THE ROLE IT WAS SHARED WITH (2026-12-26): what a chat may do to someone else's page.
import test from "node:test";
import assert from "node:assert/strict";
import { site } from "./pages-harness-1222.mjs";
const { artifactNow } = await import("../src/coder-artifacts.mjs");
const html = (b) => "<!doctype html><html><head><title>T</title></head><body>" + b + "</body></html>";
const b64 = (t) => Buffer.from(t).toString("base64");
const on = (name, fn) => test(name, { timeout: 60_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const as = (s, who, body) => artifactNow(s.env, s.bucket, s.people[who].id, { kind: "coder" }, body, { chat: "chat-" + who });

on("LR1 a viewer's and a commenter's chat only read the page; an editor's chat changes it; only the owner pins it or changes the files uploaded to it", async (s) => {
  const p = await s.publish("ana", "Plan", html("one"));
  await s.publish("ana", "Plan", html("two"), { id: p.id });
  const up = await as(s, "ana", { op: "asset_upload", id: p.id, name: "a.txt", data: b64("a") });
  const ana = await s.person("ana"), link = p.linkId;
  const change = { restore: { op: "restore", version: 1 }, asset_upload: { op: "asset_upload", name: "b.txt", data: b64("b") }, asset_copy: { op: "asset_copy", from: p.id, asset_ids: [up.id] }, asset_delete: { op: "asset_delete", asset: up.id } };
  for (const role of ["viewer", "commenter"]) {
    await ana.api("/page-share/" + link, { who: "bo@example.com", role });
    for (const [k, b] of Object.entries({ ...change, pin: { op: "pin" }, unpin: { op: "unpin" } })) { const r = await as(s, "bo", { ...b, link }); assert.ok(r.error && !r.ok, role + " " + k); }
    assert.equal((await as(s, "bo", { op: "files", link })).ok, true);
    for (const op of ["list", "types", "quickstart", "delete", "db", "nonsense"]) assert.ok((await as(s, "bo", { op, link, intent: "slides" })).error, role + " " + op);
  }
  await ana.api("/page-share/" + link, { who: "bo@example.com", role: "editor" });
  for (const op of ["pin", "unpin"]) assert.ok((await as(s, "bo", { op, link })).error, "editor " + op);
  for (const [k, b] of Object.entries(change)) { const r = await as(s, "bo", { ...b, link }); if (k === "restore") assert.equal(r.ok, true); else assert.match(r.error || "", /only the page's owner can change the files uploaded/, "editor " + k); }
  const rows = (await ana.api("/pages")).data.pages;
  assert.equal(rows[0].version, 3); assert.ok(!rows[0].pinned);
});

on("LR2 an editor's chat copies files only from the page it edits, never from the owner's other pages", async (s) => {
  const other = await s.publish("ana", "Private", html("x"), { files: { "s.txt": { data: b64("secret") } } });
  const pic = await as(s, "ana", { op: "asset_upload", id: other.id, name: "a.txt", data: b64("secret") });
  const p = await s.publish("ana", "Shared", html("y"), { files: { "mine.txt": { data: b64("fine") } } });
  await (await s.person("ana")).api("/page-share/" + p.linkId, { who: "bo@example.com", role: "editor" });
  const base = { op: "publish", title: "Shared", html: html("z"), force: true };
  assert.match((await as(s, "bo", { ...base, link: p.linkId, files: { "got.txt": { artifact: other.id, path: "s.txt" } } })).error || "", /not one of|not this page/);
  assert.ok((await as(s, "bo", { op: "asset_copy", link: p.linkId, from: other.id, asset_ids: [pic.id] })).error);
  assert.equal((await as(s, "bo", { ...base, link: p.linkId, files: { "copy.txt": { artifact: p.id, path: "mine.txt" } } })).ok, true);
  assert.equal((await as(s, "ana", { ...base, id: p.id, files: { "got.txt": { artifact: other.id, path: "s.txt" } } })).ok, true);
});

on("LR3 while the owner shares one version, everyone but the owner and editors gets that version from the tool and from the public address", async (s) => {
  const p = await s.publish("ana", "Notes", html("FIRST"), { public: true });
  const two = await s.publish("ana", "Notes", html("SECOND"), { id: p.id });
  const ana = await s.person("ana"), link = p.linkId;
  await ana.api("/page-share/" + link, { who: "bo@example.com", role: "viewer" });
  await ana.api("/page-share/" + link, { shareVersion: 1 });
  for (const who of ["bo", "cy"]) {
    const r = await as(s, who, { op: "read", link });
    assert.match(r.html, /FIRST/, who); assert.equal(r.version, 1); assert.deepEqual(r.versions.map((v) => v.version), [1]);
  }
  assert.ok((await as(s, "bo", { op: "read", link, ver: 2 })).error);
  assert.match((await as(s, "bo", { op: "read", link, ver: 1 })).html || "", /FIRST/);
  assert.ok((await as(s, "bo", { op: "file", link, path: "index.html", ver: 2 })).error);
  assert.match((await as(s, "bo", { op: "file", link, path: "index.html" })).text || "", /FIRST/);
  const { WORKER } = await import("./pages-harness-1222.mjs");
  const open = async () => (await WORKER.fetch(new Request(two.link), s.env, { waitUntil() {} })).text();
  assert.match(await open(), /FIRST/);
  await ana.api("/page-share/" + link, { who: "bo@example.com", role: "editor" });
  assert.match((await as(s, "bo", { op: "read", link })).html, /SECOND/);
  await ana.api("/page-share/" + link, { shareVersion: "latest" });
  assert.match(await open(), /SECOND/);
  assert.match((await as(s, "cy", { op: "read", link })).html, /SECOND/);
});
