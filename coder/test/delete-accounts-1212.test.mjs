// DELETE EVERY CODER ACCOUNT'S DATA (owner, 2026-12-12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plan, classify, run, r2, KEEP, maskKey, shortUid } from "../delete-accounts.mjs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

const PERSON = [
  "coder/u1/chat1/meta.json", "coder/u1/chat1/events.jsonl", "coder/u1/settings.json", "coder/u1/me.json", "coder/u1/me-photo",
  "coder/u1/memory/a.md", "coder/u1/plugins.json", "coder/u1/connectors/x.json", "coder/u1/github.json", "coder/u1/environments/e.json",
  "coder/u1/gloopy/vault.json", "coder/u1/voice/2026-12-12.json", "coder/u2/local-chat/meta.json", "coder/u2/instructions.md",
];
const RECORDS = [
  "coder/people/ab.json", "coder/logins/octo.json", "coder/signin-codes/x.json", "coder/signin-sends/y.json", "coder/push/u1.json",
  "coder/page-links/p.json", "coder/page-invites/t.json", "coder/page-wakes/w.json", "coder/trigger-hooks/h.json", "coder/trigger-gh/g.json",
  "coder/trigger-due/d.json", "coder/running-jobs/u1__c__1.json", "coder/background-watch/u1__c.json", "coder/autofix-watch/a.json",
  "coder/cron-due/c.json", "coder/github-jobs/j.json", "coder/github-threads/t.json", "coder/github-branches/b.json",
  "coder/gh-auto-repos/o__r.json", "coder/review/repos/o__r.json", "coder/review/prs/o__r__1.json", "coder/gloopy-hooks/h.json",
  "coder/gloopy-due/d.json", "coder/oauth/flow/s.json", "coder/oauth/done/d.json", "coder/fly-machines/m.json", "coder/fly-spares/s.json",
  "coder-shared/abc.json", "coder-feedback/fbr_1.json",
];
const KEPT = ["coder/push/vapid.json", "coder/loose.json", "coder-shared/voice-samples/v1/eve.mp3"];

function fakeBucket(keys) {
  const m = new Map(keys.map((k) => [k, 10]));
  return { m, async list(prefix) { return [...m].filter(([k]) => k.startsWith(prefix)).map(([key, size]) => ({ key, size })); }, async remove(k) { m.delete(k); return true; } };
}

test("plan picks every person's folder and per-person record, keeps app-wide config", () => {
  const p = plan([...PERSON, ...RECORDS, ...KEPT], Object.fromEntries(PERSON.map((k) => [k, 100])));
  assert.deepEqual(new Set(p.all), new Set([...PERSON, ...RECORDS]));
  assert.deepEqual(new Set(p.kept), new Set(KEPT));
  assert.deepEqual(Object.keys(p.people).sort(), ["u1", "u2"]);
  assert.equal(p.people.u1.keys, 12);
  assert.equal(p.bytes, 1400);
  assert.ok(KEEP.has("coder/push/vapid.json"));
  assert.equal(classify("coder/people/x.json").category, "coder/people");
  assert.equal(classify("sites/abc/index.html"), null);
  assert.equal(classify("coderx/u1/a"), null);
});

test("run only reads Coder's prefixes: the old app's keys are never listed or deleted", async () => {
  const b = fakeBucket([...PERSON, ...RECORDS, ...KEPT, "sites/old/index.html", "other/coder/u1/x"]);
  const r = await run(b, "delete", "DELETE", () => {});
  assert.equal(r.deleted, PERSON.length + RECORDS.length);
  assert.deepEqual([...b.m.keys()].sort(), ["coder-shared/voice-samples/v1/eve.mp3", "coder/loose.json", "coder/push/vapid.json", "other/coder/u1/x", "sites/old/index.html"]);
});

test("list changes nothing; delete without DELETE refuses", async () => {
  const b = fakeBucket([...PERSON, ...RECORDS]);
  const out = [];
  const l = await run(b, "list", "", (s) => out.push(s));
  assert.equal(l.deleted, 0);
  assert.match(out.join("\n"), /List only: nothing was deleted/);
  assert.match(out.join("\n"), /  u1: 12 keys/);
  for (const c of ["", "delete", "yes"]) { const r = await run(b, "delete", c, () => {}); assert.equal(r.refused, true); }
  assert.equal(b.m.size, PERSON.length + RECORDS.length);
});

test("REST adapter lists by prefix with sizes and pages through", async () => {
  const calls = [];
  const fetchFn = async (url, o = {}) => {
    calls.push([o.method || "GET", url]);
    const u = new URL(url);
    const page = u.searchParams.get("cursor") ? { result: [{ key: "coder/u1/b", size: 2 }], result_info: {} } : { result: [{ key: "coder/u1/a", size: 1 }], result_info: { is_truncated: true, cursor: "c1" } };
    return { ok: true, status: 200, json: async () => page };
  };
  const b = r2("acc", "tok", "gofarther-coder", fetchFn);
  assert.deepEqual(await b.list("coder/"), [{ key: "coder/u1/a", size: 1 }, { key: "coder/u1/b", size: 2 }]);
  assert.ok(calls.every(([, u]) => u.includes("/r2/buckets/gofarther-coder/objects")));
});

test("the workflow: list by default, delete only when the box says DELETE, secrets only by name", () => {
  const y = read(".github/workflows/delete-accounts.yml");
  assert.match(y, /default: list/);
  assert.match(y, /confirm != 'DELETE'/);
  assert.match(y, /confirm == 'DELETE'/);
  assert.match(y, /confirm == 'DELETE' && github\.ref == 'refs\/heads\/main'\n/);
  assert.match(y, /- name: "Delete runs only from main"\n\s+if: github\.event\.inputs\.mode == 'delete' && github\.ref != 'refs\/heads\/main'/);
  assert.match(y, /BUCKET: gofarther-coder/);
  assert.match(y, /node coder\/delete-accounts\.mjs list/);
  assert.match(y, /secrets\.CLOUDFLARE_API_TOKEN/);
});

test("(2026-12-18) the voice samples in coder-shared/voice-samples/ are kept; a share record goes only when it names an account", async () => {
  assert.equal(classify("coder-shared/voice-samples/v1/eve.mp3"), null);
  assert.equal(classify("coder-shared/abc.json").category, "coder-shared");
  const store = { "coder-shared/a.json": { uid: "u1", id: "a" }, "coder-shared/b.json": { id: "b" }, "coder-shared/c.json": null, "coder-shared/voice-samples/v1/eve.mp3": "mp3", "coder/u1/me.json": {} };
  const b = fakeBucket(Object.keys(store));
  b.readJson = async (k) => store[k] ?? null;
  const r = await run(b, "delete", "DELETE", () => {});
  assert.equal(r.deleted, 2);
  assert.deepEqual([...b.m.keys()].sort(), ["coder-shared/b.json", "coder-shared/c.json", "coder-shared/voice-samples/v1/eve.mp3"]);
});

test("(2026-12-18) the public log: no full uid, page link, invite token or share id; masked keys only", async () => {
  const uid = "abcdefghijklmnop1234";
  const keys = ["coder/" + uid + "/me.json", "coder/page-links/LINKSECRET123456.json", "coder/page-invites/INVITETOKEN98765.json", "coder-shared/SHAREID000111222.json", "coder/loose-SECRETNAME.json"];
  const b = fakeBucket(keys);
  b.remove = async () => false; // every delete fails, so the warnings are printed too
  const out = [];
  await run(b, "list", "", (s) => out.push(s));
  await run(b, "delete", "DELETE", (s) => out.push(s));
  const text = out.join("\n");
  for (const secret of [uid, "LINKSECRET", "INVITETOKEN", "SHAREID", "SECRETNAME"]) assert.doesNotMatch(text, new RegExp(secret), secret);
  assert.match(text, new RegExp("  " + shortUid(uid) + ": 1 keys"));
  assert.match(text, /::warning::not deleted: coder\/page-links\/…/);
  assert.equal(maskKey("coder/" + uid + "/repo-aaaa1111bbbb/events/x.json"), "coder/abcdefgh…/repo-aaa…/events/x.json");
  assert.equal(maskKey("coder-shared/voice-samples/v1/eve.mp3"), "coder-shared/voice-samples/v1/…");
});

test("(2026-12-26) every account's connectors go too: the list, its settings, its notes and the sign-ins begun; nothing else under connectors/", async () => {
  const uid = "11111111-aaaa-4aaa-8aaa-111111111111", place = "22222222-bbbb-8bbb-8bbb-222222222222";
  const go = ["connectors/" + uid + ".json", "connectors/" + uid + "-settings.json", "connectors/" + uid + "/auth-notes.json", "connectors/" + place + ".json", "connectors/pending/STATESECRET0000000000000.json", "coder/mfa-tries/HASHSECRET.json"];
  const keep = ["connectors/readme.txt", "connectors/a.json", "connectors/logos/x/y.svg", "connectorsx/" + uid + ".json"];
  for (const k of go.slice(0, 5)) assert.equal(classify(k).category, "connectors", k);
  assert.deepEqual(classify(go[5]), { category: "coder/mfa-tries" });
  const b = fakeBucket([...go, ...keep]), out = [];
  await run(b, "list", "", (s) => out.push(s)); assert.equal(b.m.size, go.length + keep.length);
  const stuck = { ...b, remove: async () => false }; await run(stuck, "delete", "DELETE", (s) => out.push(s));
  for (const secret of [uid, place, "STATESECRET", "HASHSECRET"]) assert.ok(!out.join("\n").includes(secret), secret);
  assert.equal((await run(b, "delete", "DELETE", () => {})).deleted, go.length); assert.deepEqual([...b.m.keys()].sort(), keep.sort());
});
