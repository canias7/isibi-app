// THE ADMIN SITE'S DOOR (2026-12-29, src/admin-door.mjs): every method, every odd thing it can be given, the record, and 10,000 accounts.
// Fakes only: a bucket in memory that lists as R2 does (1,000 names a page, about 100 with the files' metadata). No network, no key, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { METHODS, LOG_PREFIX, NOTES } from "../src/admin-door.mjs";
import { personKey, rememberPerson } from "../src/coder-artifact-share.mjs";
import { PREFIXES, blockedKey, deletedKey, blockedAccounts, accountBlocked } from "../src/coder-account-scope.mjs";
import { classify, maskKey } from "../delete-accounts.mjs";
import { planFor } from "../src/coder-account-delete.mjs";
import { world } from "./team-fakes.mjs";

const BY = "owner@example.com", NOW = Date.UTC(2026, 11, 29, 12), DAY = 86400_000;
const id = (n) => "33333333-3333-4333-8333-" + String(n).padStart(12, "0"), OWNER = id(999999999999), ANA = id(1), BO = id(2);

/** A bucket as R2: conditional writes, pages, metadata only when asked for. `reads`, `lists`: how often it was asked. `break(op, key)`: throw for these. */
function r2() {
  const m = new Map(); let v = 0, names = null;
  const b = {
    m, reads: 0, lists: 0, writes: [], broken: () => false,
    json: (k) => (m.has(k) ? JSON.parse(m.get(k).t) : undefined),
    seed(k, x, custom, at = NOW) { m.set(k, { t: typeof x === "string" ? x : JSON.stringify(x), v: ++v, custom: custom || {}, at }); names = null; },
    async get(k) { b.reads++; if (b.broken("get", k)) throw new Error("R2 internal error"); const x = m.get(k); return x ? { key: k, etag: String(x.v), httpEtag: '"' + x.v + '"', uploaded: new Date(x.at), customMetadata: x.custom, text: async () => x.t } : null; },
    async put(k, t, o = {}) {
      if (b.broken("put", k)) throw new Error("R2 internal error");
      const c = o.onlyIf, had = m.get(k); b.writes.push(k);
      if (c && ((c.get("if-none-match") && had) || (c.get("if-match") && (!had || c.get("if-match") !== '"' + had.v + '"')))) return null;
      m.set(k, { t: String(t), v: ++v, custom: o.customMetadata || {}, at: Date.now() }); if (!had) names = null; return { key: k };
    },
    async delete(k) { if (b.broken("delete", k)) throw new Error("R2 internal error"); for (const x of [].concat(k)) m.delete(x); names = null; },
    async list({ prefix = "", cursor, startAfter = "", limit = 1000, include } = {}) {
      b.lists++; if (b.broken("list", prefix)) throw new Error("R2 internal error");
      names = names || [...m.keys()].sort();
      const from = cursor || startAfter, meta = !!include && include.includes("customMetadata"), max = Math.min(limit, meta ? 100 : 1000), page = [];
      let lo = 0, hi = names.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (names[mid] < prefix || names[mid] <= from) lo = mid + 1; else hi = mid; }
      let i = lo; for (; i < names.length && names[i].startsWith(prefix) && page.length < max; i++) page.push(names[i]);
      const more = i < names.length && names[i].startsWith(prefix);
      return { objects: page.map((key) => ({ key, uploaded: new Date(m.get(key).at), ...(meta ? { customMetadata: m.get(key).custom } : {}) })), truncated: more, ...(more ? { cursor: page.at(-1) } : {}) };
    },
  };
  return b;
}
const person = async (b, uid, email, { old = false, first = NOW - 30 * DAY, seen = NOW - DAY } = {}) => b.seed(await personKey(email), { uid, email, name: email.split("@")[0] }, old ? {} : { uid, email: encodeURIComponent(email), first: String(first), seen: String(seen) }, first);
async function setup(extra = {}) {
  const b = r2(), env = { CODER_BUCKET: b, CODER_ON: "on", ADMIN_EMAILS: " Owner@Example.com ", ...extra };
  await person(b, OWNER, BY); await person(b, ANA, "ana@shop.test"); await person(b, BO, "bo@shop.test", { old: true, first: NOW - 2 * DAY });
  const go = (name, a, how) => METHODS[name](env, a, { now: NOW, ...how });
  return { b, env, go, log: () => [...b.m.keys()].filter((k) => k.startsWith(LOG_PREFIX)).sort().map((k) => b.json(k)) };
}
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; }, bad = (r, rx) => { assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(typeof r.error, "string"); assert.ok(r.error.length > 5 && Object.keys(r).length === 2); if (rx) assert.match(r.error, rx); };

test("the entrypoint has the methods of the list and no other, with no address of its own", () => {
  const src = readFileSync(new URL("../entry.js", import.meta.url), "utf8"), cls = src.slice(src.indexOf("export class AdminDoor"));
  assert.deepEqual([...cls.matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]).sort(), Object.keys(METHODS).sort());
  for (const m of Object.keys(METHODS)) assert.match(cls, new RegExp("^  " + m + "\\(a\\) \\{ return METHODS\\." + m + "\\(this\\.env, a", "m"));
  const conf = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"); assert.match(conf, /^ {2}"main": "entry\.js"/m); assert.doesNotMatch(conf, /AdminDoor|ADMIN_EMAILS/);
  // (What Cloudflare ran before is all still there.)
  const old = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  for (const c of [...conf.matchAll(/"class_name":\s*"(\w+)"/g)].map((m) => m[1])) { assert.match(src, new RegExp("export \\{[^}]*\\b" + c + "\\b")); assert.match(old, new RegExp("export[^\\n]*\\b" + c + "\\b")); }
  assert.match(src, /export \{ default,/); assert.doesNotMatch(old, /AdminDoor|admin-door/);
});

test("overview: what is known, and null for what isn't", async () => {
  const { b, env, go } = await setup();
  let r = good(await go("overview", {}));
  assert.deepEqual(r, { ok: true, people: { total: 3, newWeek: 1, blocked: 0 }, reports: { open: 0, total: 0 }, skills: { on: false, waiting: 0, stopped: false }, cloud: { set: false, lastHeardAt: null, on: false }, plans: "off", teams: "off", at: NOW });
  b.seed(blockedKey(ANA), { at: 1 }); b.seed("coder/gloopy-host/tick.json", { at: NOW - 60_000 }); b.seed("coder-feedback/fbr_00000000000000aa.json", { uid: ANA, title: "t", details: "d", at: 5 }); b.seed("coder-feedback/fbr_00000000000000ab.json", {}); b.seed("coder-feedback/fbr_00000000000000ab.done.json", {});
  Object.assign(env, { GLOOPY_ON: "on", GLOOPY_USERS: "everyone", GLOOPY_HOST_URL: "https://host.example", GLOOPY_HOST_SECRET: "test-only-".repeat(8) });
  r = good(await go("overview", {})); assert.equal(r.people.blocked, 1); assert.deepEqual(r.reports, { open: 1, total: 2 }); assert.deepEqual(r.cloud, { set: true, lastHeardAt: NOW - 60_000, on: true });
  assert.equal((await go("overview", {}, { now: NOW + 3600_000 })).cloud.on, false);
});

test("people: found by a part of the address, by all of it, by the id; blocked and not", async () => {
  const { b, go } = await setup();
  let r = good(await go("people", { limit: 50 })); assert.equal(r.people.length, 3); assert.equal(r.cursor, null);
  assert.deepEqual(r.people.find((p) => p.uid === ANA), { uid: ANA, email: "ana@shop.test", firstSeenAt: NOW - 30 * DAY, lastSeenAt: NOW - DAY, blocked: null, team: false });
  assert.deepEqual(r.people.find((p) => p.uid === BO), { uid: BO, email: "bo@shop.test", firstSeenAt: NOW - 2 * DAY, lastSeenAt: null, blocked: null, team: false }, "a file from before says less, never a guess");
  const who = async (q) => good(await go("people", { q })).people.map((p) => p.uid).sort();
  assert.deepEqual(await who("SHOP"), [ANA, BO]); assert.deepEqual(await who("ana@shop.test"), [ANA]); assert.deepEqual(await who(BO), [BO]); assert.deepEqual(await who("nobody"), []); assert.deepEqual(await who(id(77)), []);
  b.seed(blockedKey(ANA), { at: 7, why: "Spam\u0000\u202e x" }); assert.deepEqual((await go("people", { q: "ana" })).people[0].blocked, { at: 7, why: "Spam x" });
});

test("person: counts only; nothing they wrote", async () => {
  const { b, env, go } = await setup(), P = "coder/" + ANA + "/";
  for (const k of ["p-aaaa/meta.json", "p-bbbb/meta.json", "gloopy-main/meta.json"]) b.seed(P + k, { title: "SECRET TITLE" });
  for (const k of ["p-aaaa/events.json", "gloopy/memory.md", "connectors.json", "profile.json"]) b.seed(P + k, { email: "ana@shop.test", text: "SECRET WORDS" });
  b.seed(P + "desktop-installs.json", [], {}, NOW - 5000); b.seed(P + "local-calls/2026-12-29.json", {}, {}, NOW - 1000);
  const r = good(await go("person", { uid: ANA }));
  assert.deepEqual(r.person, { uid: ANA, email: "ana@shop.test", firstSeenAt: NOW - 30 * DAY, lastSeenAt: NOW - 1000, blocked: null, team: false, chats: 3, computers: { mates: null, coder: null }, plan: null });
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  bad(await go("person", { uid: id(5) }), /No account/);
  // (Known by its folder alone.)
  b.seed("coder/" + id(6) + "/settings.json", {}); assert.equal(good(await go("person", { uid: id(6) })).person.email, "");
  Object.assign(env, { GLOOPY_ON: "on", GLOOPY_USERS: "everyone", GLOOPY_HOST_URL: "https://host.example", GLOOPY_HOST_SECRET: "test-only-".repeat(8) });
  assert.deepEqual((await go("person", { uid: ANA }, { fetchFn: async () => { throw new Error("off"); } })).person.computers, { mates: null, coder: null }, "a host that is off: not known");
});

test("block and unblock: written down first, then done; the mark is there, then gone; nothing else is touched", async () => {
  const { b, env, go, log } = await setup(), before = [...b.m.keys()].sort();
  const r = good(await go("block", { uid: ANA, why: "  Sends \n spam ", by: "OWNER@example.com" }));
  assert.deepEqual(r.person.blocked, { at: NOW, why: "Sends spam" }); assert.equal(await accountBlocked(env, ANA), true); assert.deepEqual([...(await blockedAccounts(env))], [ANA]);
  assert.ok(b.writes[0].startsWith(LOG_PREFIX) && b.writes[1] === blockedKey(ANA), "the record comes first");
  assert.deepEqual(log(), [{ at: NOW, by: BY, what: "block", target: ANA, why: "Sends spam" }]);
  assert.doesNotMatch(JSON.stringify(b.json(blockedKey(ANA))), /@/, "no address in the mark");
  bad(await go("block", { uid: ANA, why: "again", by: BY }), /blocked already/); assert.equal(log().length, 1);
  const u = good(await go("unblock", { uid: ANA, why: "Sorted out", by: BY })); assert.equal(u.person.blocked, null); assert.equal(await accountBlocked(env, ANA), false);
  bad(await go("unblock", { uid: ANA, why: "x", by: BY }), /isn’t blocked/);
  assert.deepEqual([...b.m.keys()].filter((k) => !k.startsWith(LOG_PREFIX)).sort(), before); assert.equal(log().length, 2);
});

test("nobody can lock the admin out, and nobody else can change a thing", async () => {
  const { b, env, go, log } = await setup();
  bad(await go("block", { uid: OWNER, why: "x", by: BY }), /admin’s own/);
  // (Known by the account's own profile alone, and by the account behind an admin's address.)
  b.seed("coder/" + id(8) + "/profile.json", { email: "Owner@example.com" }); bad(await go("block", { uid: id(8), why: "x", by: BY }), /admin’s own/);
  for (const by of [undefined, "", "ana@shop.test", "owner@example.com.evil.test", "owner@example.com,x", 5, BY + "\u0000", "x".repeat(4000)]) for (const [m, a] of [["block", { uid: ANA, why: "x" }], ["unblock", { uid: ANA, why: "x" }], ["reportDone", { id: "fbr_00000000000000aa", done: true }]]) bad(await go(m, { ...a, by }));
  env.ADMIN_EMAILS = ""; bad(await go("block", { uid: ANA, why: "x", by: BY }), /ADMIN_EMAILS/); delete env.ADMIN_EMAILS; bad(await go("block", { uid: ANA, why: "x", by: BY }), /ADMIN_EMAILS/);
  assert.equal(log().length, 0); assert.equal((await blockedAccounts(env)).size, 0);
  env.ADMIN_EMAILS = BY; bad(await go("people", { by: "ana@shop.test" }), /Only an admin/); good(await go("people", { by: BY }));
});

test("odd things given: refused in words, nothing thrown, nothing written", async () => {
  const { b, go } = await setup(), was = b.m.size;
  const ids = ["", "x", "../" + ANA, ANA + "/", ANA + "/../" + BO, ANA + ".json", "__proto__", "constructor", "background-watch", "github-reviews-again", ANA.toUpperCase() + "x", "a".repeat(3000), 5, true, {}, [ANA], null, undefined, "33333333-3333-8333-8333-00000000000g", "%2e%2e%2f", "11111111-1111-4111-8111-111111111111\n"];
  for (const uid of ids) for (const m of ["person", "block", "unblock"]) bad(await go(m, { uid, why: "x", by: BY }));
  for (const why of ["", "   ", "\u0000\u202e", undefined, 5, {}, "x".repeat(501), "x".repeat(100000)]) for (const m of ["block", "unblock"]) bad(await go(m, { uid: ANA, why, by: BY }));
  for (const i of ["", "fbr_", "fbr_00000000000000aa.done", "fbr_../x", "../coder/x", "__proto__", "fbr_" + "a".repeat(99), 7, null, {}]) for (const m of ["report", "reportDone"]) bad(await go(m, { id: i, done: true, by: BY }));
  for (const done of ["true", 1, null, undefined, {}]) bad(await go("reportDone", { id: "fbr_00000000000000aa", done, by: BY }));
  for (const limit of [0, -1, 51, 1e9, 1.5, NaN, Infinity, "5", true, {}]) for (const m of ["people", "reports", "history"]) bad(await go(m, { limit }));
  for (const cursor of ["x", "0", "../", "9".repeat(4000), "a".repeat(63) + "/", 5, true, {}, "zz-fbr_00000000000000aa", "__proto__"]) for (const m of ["people", "reports", "history"]) bad(await go(m, { cursor }));
  for (const state of ["", "OPEN", "__proto__", 5, {}]) bad(await go("reports", { state }));
  for (const q of [{}, 5, ["a"], "x".repeat(5000), "x".repeat(255)]) bad(await go("people", { q }));
  for (const what of ["", "block", "unblock", "report-done", "SIGNED-IN", "__proto__", undefined, 5, {}]) bad(await go("note", { by: BY, what }));
  for (const a of ["x", 5, [], [{}], () => 1, Symbol.iterator, new Map()]) for (const m of Object.keys(METHODS)) if (m !== "overview" && !(a instanceof Map)) bad(await go(m, a));
  // (Nothing inherited counts, and a getter is not run.)
  let ran = false; bad(await go("block", Object.create({ uid: ANA, why: "x", by: BY }))); bad(await go("block", Object.defineProperty({ why: "x", by: BY }, "uid", { get() { ran = true; return ANA; }, enumerable: true }))); assert.equal(ran, false);
  bad(await go("block", JSON.parse('{"__proto__":{"uid":"' + ANA + '"},"why":"x","by":"' + BY + '"}')));
  assert.equal(b.m.size, was);
  bad(await METHODS.overview({}, {})); bad(await METHODS.overview(null, null));
});

test("two blocks at one moment: one is it, the other is told, and the record says both", async () => {
  const { b, go, log } = await setup();
  // (Both have looked, and both are written down, before either makes the mark.)
  const put = b.put; let n = 0, open; const both = new Promise((r) => { open = r; }); b.put = async (k, ...a) => { if (k.startsWith(LOG_PREFIX) && ++n <= 2) { if (n === 2) open(); await both; } return put(k, ...a); };
  const r = await Promise.all([go("block", { uid: ANA, why: "one", by: BY }), go("block", { uid: ANA, why: "two", by: BY })]);
  assert.deepEqual(r.map((x) => x.ok).sort(), [false, true]); bad(r.find((x) => !x.ok), /blocked already/);
  assert.deepEqual(log().map((e) => e.what).sort(), ["block", "block", "block-failed"]);
  assert.equal(b.json(blockedKey(ANA)).why, r[0].ok ? "one" : "two");
});

test("storage that fails: at the record, nothing is done; half way, it is said and written down; an answer lost on its way is looked at", async () => {
  const { b, env, go, log } = await setup();
  b.broken = (op, k) => op === "put" && k.startsWith(LOG_PREFIX);
  bad(await go("block", { uid: ANA, why: "x", by: BY }), /storage/); bad(await go("note", { by: BY, what: "signed-in" }), /storage/); assert.equal(b.m.has(blockedKey(ANA)), false, "what can't be written down isn't done");
  b.broken = (op, k) => op === "put" && k === blockedKey(ANA);
  bad(await go("block", { uid: ANA, why: "x", by: BY }), /storage/); assert.deepEqual(log().map((e) => e.what).sort(), ["block", "block-failed"]); assert.equal(await accountBlocked(env, ANA), false);
  // (Written, but the answer never came: it counts.)
  b.broken = () => false; const put = b.put; b.put = async (k, ...a) => { const r = await put(k, ...a); if (k === blockedKey(ANA)) throw new Error("network"); return r; };
  good(await go("block", { uid: ANA, why: "x", by: BY })); b.put = put;
  b.broken = (op, k) => op === "delete" && k === blockedKey(ANA);
  bad(await go("unblock", { uid: ANA, why: "y", by: BY }), /storage/); assert.ok(log().some((e) => e.what === "unblock-failed")); assert.equal(await accountBlocked(env, ANA), true);
  b.broken = () => false; good(await go("unblock", { uid: ANA, why: "y", by: BY }));
  // (Reading fails: nothing is said that isn't known.)
  b.broken = () => true; for (const m of ["overview", "people", "history", "reports"]) bad(await go(m, {}), /storage/); bad(await go("person", { uid: ANA }), /storage/);
});

test("reports: open and done, newest first, a page at a time; the conversation never comes; hostile words are cut and cleaned", async () => {
  const { b, go, log } = await setup(), R = (n) => "fbr_" + String(n).padStart(16, "0");
  for (let i = 1; i <= 7; i++) b.seed("coder-feedback/" + R(i) + ".json", { receipt: R(i), uid: i === 7 ? "../../etc" : ANA, title: "T" + i, details: "D", env: { version: "1", os: "Mac", model: "m" }, at: NOW + i, ...(i === 1 ? { transcript: [{ text: "SECRET CHAT" }], scope: "chat" } : {}) }, {}, NOW + i);
  b.seed("coder-feedback/" + R(8) + ".json", { uid: BO, title: "a\u202eb\u0000\n" + "x".repeat(9000), details: "line one\r\nline two\u0007\ud800 <script>" + "y".repeat(50000), area: { a: 1 }, env: "no", at: "soon" }, {}, NOW + 8);
  b.seed("coder-feedback/" + R(9) + ".json", "not json", {}, NOW + 9); b.seed("coder-feedback/other/x.json", {}); b.seed("coder-feedback/__proto__.json", {});
  let r = good(await go("reports", { limit: 3 })); assert.deepEqual(r.reports.map((x) => x.id), [R(8), R(7)], "a broken one is left out"); assert.equal(r.reports[1].uid, ""); assert.equal(r.reports[0].email, "bo@shop.test");
  assert.ok(r.reports[0].title.length <= 200 && !/[\u0000-\u001f\u202e]/.test(r.reports[0].title)); assert.equal(r.reports[0].area, ""); assert.equal(r.reports[0].at, null);
  const all = [...r.reports]; while (r.cursor) { r = good(await go("reports", { limit: 3, cursor: r.cursor })); all.push(...r.reports); } assert.deepEqual(all.map((x) => x.id), [8, 7, 6, 5, 4, 3, 2, 1].map(R));
  const one = good(await go("report", { id: R(1) })); assert.deepEqual(one.report, { id: R(1), at: NOW + 1, title: "T1", area: "", email: "ana@shop.test", uid: ANA, done: false, hasConversation: true, details: "D", version: "1", os: "Mac", model: "m", skill: null });
  const nasty = good(await go("report", { id: R(8) })).report; assert.ok(nasty.details.startsWith("line one\nline two") && nasty.details.length <= 8000 && nasty.details.isWellFormed()); assert.equal(nasty.version, "");
  bad(await go("report", { id: R(9) }), /any more/); bad(await go("report", { id: R(55) }), /any more/);
  const was = b.m.get("coder-feedback/" + R(1) + ".json").t;
  assert.equal(good(await go("reportDone", { id: R(1), done: true, by: BY })).report.done, true); assert.equal(b.m.get("coder-feedback/" + R(1) + ".json").t, was, "what they wrote is never written again");
  good(await go("reportDone", { id: R(1), done: true, by: BY })); assert.equal(log().length, 1, "done already: nothing to write");
  assert.deepEqual((await go("reports", { state: "done" })).reports.map((x) => x.id), [R(1)]); assert.equal((await go("reports", { state: "open" })).reports.some((x) => x.id === R(1)), false); assert.equal((await go("reports", { state: "all" })).reports.length, 8);
  b.broken = (op, k) => op === "delete" && /done/.test(k); bad(await go("reportDone", { id: R(1), done: false, by: BY })); b.broken = () => false; good(await go("reportDone", { id: R(1), done: false, by: BY }));
  assert.deepEqual(log().map((e) => e.what).sort(), ["report-done", "report-failed", "report-open", "report-open"]);
  for (const x of [await go("reports", { state: "all" }), one, await go("history", {})]) assert.doesNotMatch(JSON.stringify(x), /SECRET CHAT/);
  // (Its account deleted: the report goes, and what stands beside it.)
  good(await go("reportDone", { id: R(1), done: true, by: BY })); const plan = await planFor({}, b, ANA, "ana@shop.test"); assert.ok(plan.remove.includes("coder-feedback/" + R(1) + ".json") && plan.remove.includes("coder-feedback/" + R(1) + ".done.json"));
});

test("history: newest first, page by page, nothing lost or twice; the address is looked up, never kept; no method changes a line", async () => {
  const { b, go } = await setup();
  for (let i = 0; i < 23; i++) good(await go("note", { by: BY, what: NOTES[i % NOTES.length] }, { now: NOW + i * 1000 }));
  good(await go("block", { uid: ANA, why: "Spam", by: BY }, { now: NOW + 60_000 })); good(await go("note", { by: "", what: "sign-in-refused" }, { now: NOW + 61_000 })); bad(await go("note", { by: "", what: "signed-in" }));
  const all = []; let r, cursor; do { r = good(await go("history", { limit: 7, cursor })); all.push(...r.entries); cursor = r.cursor; assert.ok(r.entries.length <= 7); } while (cursor);
  assert.equal(all.length, 25); assert.equal(new Set(all.map((e) => e.id)).size, 25); assert.deepEqual(all.map((e) => e.at), all.map((e) => e.at).toSorted((x, y) => y - x));
  assert.deepEqual({ ...all[1], id: 0 }, { id: 0, at: NOW + 60_000, by: BY, what: "block", target: ANA, targetEmail: "ana@shop.test", targetName: null, why: "Spam" }); assert.equal(all[0].by, "");
  for (const [k, x] of b.m) if (k.startsWith(LOG_PREFIX)) assert.doesNotMatch(x.t, /shop\.test/);
  const lines = new Map([...b.m].filter(([k]) => k.startsWith(LOG_PREFIX)).map(([k, x]) => [k, x.t]));
  for (const m of Object.keys(METHODS)) await go(m, { uid: ANA, why: "x", by: BY, id: "fbr_00000000000000aa", done: true, what: "signed-in" });
  for (const [k, t] of lines) assert.equal(b.m.get(k).t, t);
  assert.doesNotMatch(readFileSync(new URL("../src/admin-door.mjs", import.meta.url), "utf8"), /delete\([^)]*LOG_PREFIX/);
});

test("the record and the marks are nobody's data: no way of deleting accounts lists or takes them", async () => {
  const { b, env, go } = await setup(); good(await go("block", { uid: ANA, why: "x", by: BY }));
  assert.ok(PREFIXES.every((p) => !LOG_PREFIX.startsWith(p))); assert.equal(classify(blockedKey(ANA)), null); assert.equal(classify(deletedKey(ANA)), null); assert.doesNotMatch(maskKey(blockedKey(ANA)), new RegExp(ANA));
  const plan = await planFor(env, b, ANA, "ana@shop.test"); assert.ok(plan.remove.length); assert.ok(![...plan.remove, ...Object.keys(plan.rewrite)].some((k) => k.startsWith("coder-admin/") || k === blockedKey(ANA)));
  // (No other code of the app's names that folder.)
  for (const f of ["../worker.js", "../src/coder-routes.mjs", "../delete-accounts.mjs", "../delete-cloud-chats.mjs", "../delete-local-chats.mjs", "../delete-cloud-memory.mjs"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /coder-admin/);
});

test("10,000 accounts: counted, paged and searched, with a bounded number of reads for each call", async () => {
  const { b, env, go } = await setup();
  for (let i = 10; i < 10_010; i++) await person(b, id(i), "p" + i + "@many.test", { first: i % 10 ? NOW - 30 * DAY : NOW - DAY });
  const cost = async (f) => { b.reads = b.lists = 0; const r = good(await f()); return [r, b.reads + b.lists]; };
  let [r, n] = await cost(() => go("overview", {})); assert.deepEqual(r.people, { total: 10_003, newWeek: 1001, blocked: 0 }); assert.ok(n < 300, "overview: " + n);
  [r, n] = await cost(() => go("people", { q: "p9999@" })); assert.deepEqual(r.people.map((p) => p.uid), [id(9999)]); assert.equal(r.cursor, null); assert.ok(n < 300, "search: " + n);
  [r, n] = await cost(() => go("people", { q: "P12", limit: 50 })); assert.equal(r.people.length, 50); assert.ok(r.cursor); assert.ok(n < 400);
  const got = new Set(r.people.map((p) => p.uid)); while (r.cursor) { r = good(await go("people", { q: "p12", limit: 50, cursor: r.cursor })); for (const p of r.people) { assert.ok(!got.has(p.uid)); got.add(p.uid); } } assert.equal(got.size, 111);
  const seen = new Set(); let calls = 0, worst = 0, cursor; do { [r, n] = await cost(() => go("people", { limit: 50, cursor })); worst = Math.max(worst, n); calls++; for (const p of r.people) seen.add(p.uid); cursor = r.cursor; } while (cursor);
  assert.equal(seen.size, 10_003); assert.ok(calls <= 202, String(calls)); assert.ok(worst < 130, "a page: " + worst);
  [r, n] = await cost(() => go("block", { uid: id(5000), why: "x", by: BY })); assert.ok(n < 350, "block: " + n); assert.equal(await accountBlocked(env, id(5000)), true);
  // (As many files from before, without the metadata: as far as one call may read, and on from there.)
  const old = r2(), o = { CODER_BUCKET: old }; for (let i = 0; i < 700; i++) await person(old, id(i), "o" + i + "@old.test", { old: true });
  const all = new Set(); cursor = undefined; calls = 0; do { old.reads = 0; r = good(await METHODS.people(o, { q: "@old", limit: 50, cursor })); assert.ok(old.reads < 800, String(old.reads)); for (const p of r.people) all.add(p.uid); cursor = r.cursor; calls++; } while (cursor && calls < 60); assert.equal(all.size, 700);
  assert.equal((await METHODS.overview(o, {})).people.total, 700); assert.equal((await METHODS.overview(o, {})).people.newWeek, null, "not known: not made up");
});

test("who was here first and last is kept with the person's file: written once, then at most once a day", async () => {
  const { b, go } = await setup(), u = { id: BO, email: "Bo@shop.test" }, key = await personKey(u.email); b.writes.length = 0;
  await rememberPerson(b, u, NOW); assert.deepEqual(b.writes, [key]); assert.deepEqual(b.m.get(key).custom, { uid: BO, email: "bo%40shop.test", first: String(NOW - 2 * DAY), seen: String(NOW) }, "first here: the time the old file had"); assert.deepEqual(b.json(key), { uid: BO, email: "bo@shop.test", name: "bo" });
  for (const h of [1, 5, 7, 12, 23]) await rememberPerson(b, u, NOW + h * 3600_000); assert.equal(b.writes.length, 1);
  await rememberPerson(b, u, NOW + 30 * 3600_000); assert.equal(b.writes.length, 2); assert.equal(b.m.get(key).custom.first, String(NOW - 2 * DAY));
  assert.equal((await go("people", { q: "bo@shop.test" })).people[0].lastSeenAt, NOW + 30 * 3600_000);
});

test("in a team: said so; its places are blocked and opened with it; a place itself can't be named", async () => {
  const w = world(); try {
    w.env.ADMIN_EMAILS = BY; const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), at = await w.join(t, ana, leo); await leo.get("/profile");
    const go = (m, a) => METHODS[m](w.env, a), p = good(await go("person", { uid: leo.id })).person; assert.equal(p.team, true); assert.equal(p.email, leo.email);
    good(await go("block", { uid: leo.id, why: "x", by: BY })); assert.deepEqual([...(await blockedAccounts(w.env))].sort(), [leo.id, at.place].sort()); assert.equal((await go("overview", {})).people.blocked, 1);
    bad(await go("block", { uid: at.place, why: "x", by: BY }), /place in a team/); bad(await go("unblock", { uid: at.place, why: "x", by: BY }), /place in a team/);
    // (A place's mark that is missing: pressing Block again puts it there.)
    await w.bucket.delete(blockedKey(at.place)); good(await go("block", { uid: leo.id, why: "x", by: BY })); bad(await go("block", { uid: leo.id, why: "x", by: BY }), /already/); assert.equal((await blockedAccounts(w.env)).size, 2);
    // (Taken out of the team meanwhile: its mark goes all the same.)
    await ana.post("/team/" + t.id + "/remove", { uid: leo.id }); good(await go("unblock", { uid: leo.id, why: "x", by: BY })); assert.equal((await blockedAccounts(w.env)).size, 0);
    // (The team can't be asked: the account is blocked all the same, and that is said.)
    w.env.TEAM.fail = true; bad(await go("block", { uid: ana.id, why: "x", by: BY }), /is blocked, but/); assert.equal(await accountBlocked(w.env, ana.id), true); w.env.TEAM.fail = false; good(await go("block", { uid: ana.id, why: "x", by: BY }));
  } finally { w.end(); }
});
