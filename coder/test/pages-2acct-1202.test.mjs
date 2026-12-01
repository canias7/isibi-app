// PAGES, TWO-ACCOUNT LIVE TEST, 2026-12-02: the bugs it found.
// 1. A publish's result states the page's real link (/page/<link>), so Coder can't build gofarther.dev/<id>.
// 2. Reading another account's public page: the url is filled in and it says "a public page by <owner>, not shared with you".
// 3. A page shared with someone says Shared (not Private) on its chat card and in the owner's bar, as the Pages list does.
// 4. A page step that asked first is drawn after its card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson } from "../src/coder-artifact-share.mjs";
const R = await import("../container/coder-resources.mjs");

const ENV = { CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" };
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";
function fakeBucket() {
  const m = new Map();
  return {
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => v, json: async () => JSON.parse(v) }; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
async function people(bucket) { for (const u of [{ id: "u1", email: "ana@test.dev" }, { id: "u2", email: "bo@test.dev" }]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); } }

test("2A-1 a publish's result names the page's real link; its url fact is that link, not the bare id", async () => {
  const b = fakeBucket(); await people(b);
  const r = await artifactNow(ENV, b, "u1", {}, { html: PAGE, title: "Plan" }, { chat: "c1" });
  assert.ok(r.ok);
  assert.match(r.pageLink, /^https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}$/);
  assert.equal(r.url, r.pageLink);
  assert.ok(r.text.includes("Its link (give the owner exactly this; no other address opens it): " + r.pageLink));
  assert.match(r.text, /not a web address/);
  const src = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.match(src, /const facts = \{ url: r\.pageLink \|\| r\.url \|\| r\.id, id: r\.id/);
});

test("2A-2 another account's public page reads with its url and as a public page by its owner, not shared", async () => {
  const b = fakeBucket(); await people(b);
  const p = await artifactNow(ENV, b, "u2", {}, { html: PAGE, title: "LT7 Public", public: true }, { chat: "cb" });
  const link = p.pageLink.split("/page/")[1];
  const r = await artifactNow(ENV, b, "u1", {}, { op: "read", link }, { chat: "c1" });
  assert.equal(r.role, "public");
  assert.equal(r.url, p.pageLink);
  assert.equal(R.theirRole(r), "no, a public page by " + r.owner + ", not shared with you");
  assert.ok(r.owner);
  assert.doesNotMatch(R.theirRole(r), /shared with this account/);
  assert.equal(R.theirRole({ role: "viewer" }), "no, shared with this account as viewer");
  const src = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.ok(!src.includes('"” (url " + id + ", version " + r.version + "; writer: "'), "the read's line uses r.url");
});

test("2A-3 a shared page says Shared on its card and in the owner's bar", async () => {
  const b = fakeBucket(); await people(b);
  const p = await artifactNow(ENV, b, "u1", {}, { html: PAGE, title: "Plan" }, { chat: "c1" });
  assert.equal(p.sharedWithOthers, undefined);
  await setPerson(ENV, b, "u1", p.id, "bo", "viewer");
  const again = await artifactNow(ENV, b, "u1", {}, { html: PAGE, title: "Plan", id: p.id }, { chat: "c1" });
  assert.equal(again.sharedWithOthers, true);
  const got = await artifactNow(ENV, b, "u1", {}, { op: "get", id: p.id }, { chat: "c1" });
  assert.equal(got.sharedWithOthers, true);
  assert.equal(got.shared, undefined, "not mistaken for someone else's page");
  const res = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.equal((res.match(/r\.sharedWithOthers \? \{ shared: true \}/g) || []).length, 2);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(js.includes("e.public ? ' · Public' : e.shared ? ' · Shared' : e.artifact ? ' · Private'"));
  const pv = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.ok(pv.includes("d.shared ? 'Shared' : 'Private'"));
  const ca = readFileSync(new URL("../src/coder-artifacts.mjs", import.meta.url), "utf8");
  assert.match(ca, /if \(role === "owner"\) facts\.shared = /);
});

test("2A-4 a page step that asked first is drawn after its card", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /x\.type === 'permission' && x\.id && cardAfter\[x\.id\] === undefined && lastStep\[x\.id\] !== undefined && lastStep\[x\.id\] < k/);
  assert.match(js, /cardAfter\[e\.id\] > i && !heldStep\[e\.id\]\) \{ heldStep\[e\.id\] = \[e, i\]; return; \}/);
  assert.match(js, /out\.push\(permFrom\(e, permHTML\(e\)\)\); const hs = /);
});
