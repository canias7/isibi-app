// Page databases match Claude Code's default (owner, 2026-12-07): people a page is shared with (viewers, commenters, editors,
// the public link) only read its database; the owner writes; a rule the owner sets can still grant write.
import { test } from "node:test";
import assert from "node:assert/strict";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { levelFor, dbRuleGate, rulesText } from "../src/coder-artifact-db.mjs";
import { serveArtifactDb, dbPass, withCapabilities } from "../src/gloopy-pages.mjs";
import { dbViewerOp } from "../src/coder-artifact-live.mjs";

const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix } = {}) { return { objects: [...m.keys()].filter((k) => !prefix || k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const env = (b) => ({ CODER_ON: "on", CODER_BUCKET: b, CODER_TOKEN_KEY: "k".repeat(40), APP_ORIGIN: "https://gofarther.dev" });
const html = "<!doctype html><html><head><title>Sheet</title></head><body>x</body></html>";
const publish = async (b, caps) => (await artifactNow(env(b), b, "u1", { kind: "coder" }, { html, title: "Sheet", capabilities: caps }, { chat: "c" })).id;

test("DL1 with no rules: anyone reads, only the owner writes; a viewer's own data/users/ part stays theirs", () => {
  assert.equal(levelFor([], "rows", "a", "write", "u2"), "owner");
  assert.equal(levelFor([], "rows", "a", "read", "u2"), "view");
  assert.equal(levelFor([], "data/users/u2", "a", "write", "u2"), "interact");
  assert.equal(levelFor([], "data/users/u3", "a", "write", "u2"), "owner");
  for (const level of ["view", "interact", "admin"]) assert.match(dbRuleGate([], { op: "set", collection: "rows", doc: "a" }, level, "u2").refuse, /not found/, level);
  assert.deepEqual(dbRuleGate([], { op: "set", collection: "rows", doc: "a" }, "owner", "u1"), {});
  assert.match(dbRuleGate([], { op: "batch", writes: [{ op: "set", collection: "rows", doc: "a" }] }, "interact", "u2").refuse, /not found/);
  assert.match(rulesText([]), /only the owner writes/);
});

test("DL2 through the wrapper: viewer, commenter and editor read but can't write; the owner writes; batch too", async () => {
  const b = memBucket();
  const id = await publish(b, { db: {} });
  const caps = { db: {} };
  const a = (uid, role) => ({ f: { uid: "u1", page: { id } }, user: uid ? { id: uid } : null, role, caps });
  assert.equal((await dbViewerOp(b, a("u1", "owner"), "set", { collection: "rows", doc: "a", data: { n: 1 } })).status, 200);
  for (const role of ["viewer", "commenter", "editor"]) {
    assert.equal((await dbViewerOp(b, a("u2", role), "set", { collection: "rows", doc: "b", data: { n: 2 } })).status, 404, role);
    assert.equal((await dbViewerOp(b, a("u2", role), "batch", { writes: [{ op: "set", collection: "rows", doc: "b", data: {} }] })).status, 404, role);
    const got = await (await dbViewerOp(b, a("u2", role), "get", { collection: "rows", doc: "a" })).json();
    assert.deepEqual(got.value.doc, { n: 1 }, role);
  }
  assert.equal((await dbViewerOp(b, a("u1", "owner"), "batch", { writes: [{ op: "set", collection: "rows", doc: "c", data: { n: 3 } }] })).status, 200);
});

test("DL3 the public signed address only reads; a page sends every call through the wrapper when it answers", async () => {
  const b = memBucket(), e = env(b);
  const id = await publish(b, { db: {} });
  await artifactNow(e, b, "u1", {}, { op: "db", id, dbOp: "set", collection: "rows", doc: "a", data: { n: 1 } });
  const k = await dbPass(e, "u1", id);
  const at = (q) => new URL("https://gofarther.dev/x?k=" + k + q);
  const put = await serveArtifactDb(new Request(at("&collection=rows&doc=z"), { method: "PUT", body: "{}" }), e, b, "u1", id, at("&collection=rows&doc=z"));
  assert.equal(put.status, 400);
  const get = await serveArtifactDb(new Request(at("&collection=rows&doc=a")), e, b, "u1", id, at("&collection=rows&doc=a"));
  assert.deepEqual((await get.json()).doc, { n: 1 });
  const page = await withCapabilities(e, b, "u1", id, "<html><head></head><body></body></html>");
  assert.match(page.html, /RW=1/);
  assert.match(page.html, /batch:function\(w\)\{if\(RW&&W===true\)return V\('batch'/);
});

test("DL4 the owner's rules still grant write: a rule with write interact lets signed-in viewers write; view opens the public link", async () => {
  const b = memBucket(), e = env(b);
  const id = await publish(b, { db: { rules: [{ path: "signups", read: "view", write: "interact" }, { path: "guestbook", read: "view", write: "view" }] } });
  const caps = { db: { rules: [{ path: "signups", read: "view", write: "interact" }, { path: "guestbook", read: "view", write: "view" }] } };
  const a = (uid, role) => ({ f: { uid: "u1", page: { id } }, user: { id: uid }, role, caps });
  assert.equal((await dbViewerOp(b, a("u2", "viewer"), "set", { collection: "signups", doc: "u2", data: { ok: 1 } })).status, 200);
  assert.equal((await dbViewerOp(b, a("u2", "viewer"), "set", { collection: "notes", doc: "x", data: {} })).status, 404, "unruled paths: owner only");
  const k = await dbPass(e, "u1", id);
  const u = new URL("https://gofarther.dev/x?k=" + k + "&collection=guestbook&doc=g1");
  assert.equal((await serveArtifactDb(new Request(u, { method: "PUT", body: "{\"hi\":1}" }), e, b, "u1", id, u)).status, 200);
  // Coder's ArtifactData as_level follows the same default.
  assert.match((await artifactNow(e, b, "u1", {}, { op: "db", id, dbOp: "set", collection: "notes", doc: "x", data: {}, asLevel: "admin" })).error, /not found/);
  assert.equal((await artifactNow(e, b, "u1", {}, { op: "db", id, dbOp: "set", collection: "signups", doc: "x", data: {}, asLevel: "interact" })).ok, true);
});
