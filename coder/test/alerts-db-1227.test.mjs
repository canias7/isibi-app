// THE ALERTS' DATABASE (2026-12-27; src/alerts-db.mjs, migrations/alerts/), on a real SQLite. Once only, with things happening at the
// same time and with answers that are lost after the write was done.
import test from "node:test";
import assert from "node:assert/strict";
import { d1 } from "./fixtures/d1.mjs";
import * as A from "../src/alerts-db.mjs";

const NOW = Date.UTC(2026, 11, 27, 12), MIN = 60_000, where = (w) => ({ next: w.paused ? null : w.next, repos: w.repos || [] });
const al = (id, o = {}) => ({ id, name: id, next: NOW, ...o });
const start = async (list = [], uid = "u1", side = "mates", db = d1()) => { const env = { ALERTS_DB: db }; await A.moveIn(env, side, uid, "a@x.test", { alerts: list }, where, NOW); return { env, db }; };
const claim = (env, now = NOW) => A.whatIsDue(env, now, 50).then((d) => A.claimAlerts(env, d.ids, now));

test("AD1 taken in from the old files once: two at once make one, with their page and counts; what is deleted afterwards never comes back", async () => {
  const db = d1(), env = { ALERTS_DB: db }, old = { alerts: [al("a", { alerts: [{ at: 1 }] }), al("b", { repos: ["o/r"] })], pages: { a: ["one"] }, reads: { a: { day: 5, n: 3 } } };
  await Promise.all([1, 2, 3].map(() => A.moveIn(env, "mates", "u1", "e@x.test", old, where, NOW)));
  const r = await A.readAlerts(env, "mates", "u1"); assert.deepEqual([r.there, r.list.map((x) => x.id)], [true, ["a", "b"]]); assert.deepEqual(r.list[0].item, old.alerts[0]);
  assert.deepEqual([await A.readPageLines(env, "a"), db.rows("SELECT * FROM counters").length, db.rows("SELECT repo FROM gh_alerts")], [["one"], 1, [{ repo: "o/r" }]]);
  await A.changeAlerts(env, "mates", "u1", "", (l) => { l.shift(); }, where); await A.moveIn(env, "mates", "u1", "", old, where, NOW);
  assert.deepEqual((await A.readAlerts(env, "mates", "u1")).list.map((x) => x.id), ["b"]); assert.equal(await A.readPageLines(env, "a"), null);
});

test("AD2 two ticks at once: each alert is taken by one; a claim runs out by itself, and the one it was taken from can't write any more", async () => {
  const { env } = await start([al("a"), al("b"), al("c", { next: NOW + MIN }), al("d", { paused: true })]);
  const both = await Promise.all([claim(env), claim(env), claim(env)]); assert.equal(both.flat().length, 2); assert.deepEqual(new Set(both.flat().map((x) => x.id)), new Set(["a", "b"]));
  const old = both.flat().find((x) => x.id === "a"); assert.equal((await claim(env, NOW + A.CLAIM_MS - 1)).length, 1, "only the one that came due");
  const late = NOW + A.CLAIM_MS + 1, again = (await claim(env, late)).find((x) => x.id === "a"); assert.ok(again);
  assert.equal(await A.finishLook(env, old, { ...old.item, next: 9e12, by: "old" }, where), false); assert.equal(await A.finishLook(env, again, { ...again.item, next: late + MIN, by: "new" }, where), true);
  assert.equal((await A.readAlerts(env, "mates", "u1")).list[0].item.by, "new");
});

test("AD3 changed, paused or deleted during a look: that look's result, its page and its news are dropped", async () => {
  for (const f of [(l) => { l[0].name = "other"; }, (l) => { l[0].paused = true; }, (l) => { l.splice(0, 1); }]) {
    const { env, db } = await start([al("a")]), [c] = await claim(env); await A.changeAlerts(env, "mates", "u1", "", f, where);
    const was = JSON.stringify((await A.readAlerts(env, "mates", "u1")).list);
    assert.equal(await A.finishLook(env, c, { ...c.item, next: NOW + MIN, seen: 1 }, where, { page: ["x"], news: { id: "n1" }, now: NOW }), false);
    assert.equal(JSON.stringify((await A.readAlerts(env, "mates", "u1")).list), was); assert.deepEqual([db.rows("SELECT * FROM news"), db.rows("SELECT * FROM pages")], [[], []]);
  }
});

test("AD4 an answer lost after the write: sent again, and done once", async () => {
  const { env, db } = await start([al("a")]);
  db.fail(1, "after"); const [c] = await A.claimAlerts(env, ["a"], NOW); assert.ok(c);
  db.fail(2, "after"); assert.equal(await A.finishLook(env, c, { ...c.item, next: NOW + MIN }, where, { page: ["x"], news: { id: "n1", what: "Back" }, now: NOW }), true);
  assert.deepEqual([db.rows("SELECT v FROM alerts")[0].v, db.rows("SELECT id FROM news").length], [2, 1]);
  db.fail(1, "after"); assert.equal((await A.changeAlerts(env, "mates", "u1", "", (l) => { l.push(al("b")); l[0].n = (l[0].n || 0) + 1; return "ok"; }, where)).out, "ok");
  const l = (await A.readAlerts(env, "mates", "u1")).list; assert.deepEqual([l.length, l[0].item.n], [2, 1]);
  db.fail(1, "after"); assert.equal(await A.onceOnly(env, "k"), true); assert.equal(await A.onceOnly(env, "k"), false);
  db.fail(1, "after"); assert.ok(await A.takeOne(env, "a", "job", 1, NOW)); assert.equal(await A.takeOne(env, "a", "job", 1, NOW), "");
});

test("AD5 a short fault is tried again; one that lasts says so, and so does SQL that is wrong, at once", async () => {
  const { env, db } = await start([al("a")]); db.fail(3); assert.equal((await A.readAlerts(env, "mates", "u1")).list.length, 1);
  db.down = "Network connection lost."; await assert.rejects(A.onceOnly(env, "x"), A.AlertsDown); db.down = "no such table: x"; const t = Date.now(); await assert.rejects(A.onceOnly(env, "x"), A.AlertsDown); assert.ok(Date.now() - t < 200);
});

test("AD6 a day's most can't be passed by many at once; the next day starts again; one given back counts no more", async () => {
  const { env } = await start(); const got = await Promise.all(Array.from({ length: 30 }, () => A.takeOne(env, "a", "read", 20, NOW)));
  assert.equal(got.filter(Boolean).length, 20); assert.equal(await A.takeOne(env, "a", "read", 20, NOW), ""); assert.ok(await A.takeOne(env, "a", "job", 20, NOW), "each kind has its own");
  const t = await A.takeOne(env, "a", "read", 20, NOW + 86_400_000); assert.ok(t); await A.giveBack(env, "a", "read", t); await A.giveBack(env, "a", "read", t);
  assert.equal((await Promise.all(Array.from({ length: 25 }, () => A.takeOne(env, "a", "read", 20, NOW + 86_400_000)))).filter(Boolean).length, 20);
});

test("AD7 a list changed by many at once loses nothing; a mark goes in with its change, and the same mark again changes nothing", async () => {
  const { env } = await start(); await Promise.all(Array.from({ length: 8 }, (_, i) => A.changeAlerts(env, "mates", "u1", "", (l) => { l.push(al("x" + i)); }, where)));
  assert.equal((await A.readAlerts(env, "mates", "u1")).list.length, 8);
  const add = (id) => A.changeAlerts(env, "mates", "u1", "", (l) => { l[0].times = (l[0].times || 0) + 1; return { change: true, out: "told", news: [{ id, alert: l[0].id }] }; }, where, { marks: ["x0 d1"], now: NOW });
  const r = await Promise.all([add("n1"), add("n2")]); assert.equal(r.filter((x) => x.repeated).length, 1); assert.equal((await A.readAlerts(env, "mates", "u1")).list[0].item.times, 1);
});

test("AD8 many due: dealt out between the accounts, each one's oldest first, and the two sides never mix", async () => {
  const db = d1(); await start(Array.from({ length: 40 }, (_, i) => al("big" + i, { next: NOW - 1000 + i })), "big", "mates", db); await start([al("small", { next: NOW - 1 })], "small", "mates", db); await start([al("code", { next: NOW })], "big", "coder", db);
  const env = { ALERTS_DB: db }, d = await A.whatIsDue(env, NOW, 5); assert.equal(d.ids.length, 5); assert.ok(d.ids.includes("small") && d.ids.includes("code")); assert.deepEqual(d.ids.filter((x) => x.startsWith("big")), ["big0", "big1", "big2"]);
  assert.deepEqual((await A.readAlerts(env, "coder", "big")).list.map((x) => x.id), ["code"]);
  const plan = db.rows("EXPLAIN QUERY PLAN SELECT id FROM alerts WHERE next <= 5 AND claim <= 5").map((x) => x.detail).join(); assert.match(plan, /alerts_due/);
});

test("AD9 news whose Worker died is taken again once, by one; and it is gone when it was handled", async () => {
  const { env } = await start([al("a")]), [c] = await claim(env); await A.finishLook(env, c, { ...c.item, next: NOW + MIN }, where, { news: { id: "n1", what: "Back" }, now: NOW });
  assert.deepEqual((await A.whatIsDue(env, NOW + 1, 9)).news, []); const late = NOW + A.CLAIM_MS + 1; assert.deepEqual((await A.whatIsDue(env, late, 9)).news, ["n1"]);
  const r = (await Promise.all([A.takeNews(env, ["n1"], late), A.takeNews(env, ["n1"], late)])).flat(); assert.deepEqual([r.length, r[0].what, r[0].tries, r[0].uid], [1, "Back", 1, "u1"]);
  await A.dropNews(env, "n1"); assert.deepEqual((await A.whatIsDue(env, late * 2, 9)).news, []);
});

test("AD10 a repository's news finds the alerts that name it, and those on any repository of an account whose installation it is", async () => {
  const db = d1(); await start([al("named", { next: null, repos: ["o/r"] })], "u1", "coder", db); await start([al("any", { next: null, repos: ["*"] })], "u2", "coder", db); await start([al("mate", { next: null, repos: ["o/r"] })], "u1", "mates", db);
  const env = { ALERTS_DB: db }, ids = async (repo, i) => (await A.alertsForRepo(env, "coder", repo, i)).list.map((x) => x.id).sort();
  await A.setInstalls(env, "u2", [7, 8]); assert.deepEqual([await ids("O/R", 7), await ids("o/r", 9), await ids("o/other", 8)], [["any", "named"], ["named"], ["any"]]);
  await A.setInstalls(env, "u2", [7]); assert.deepEqual(await ids("o/other", 8), []);
});

test("AD11 an account deleted leaves nothing; one put away is no longer looked at, and keeps its alerts", async () => {
  const { env, db } = await start([al("a", { repos: ["o/r"] })]); await A.setInstalls(env, "u1", [7]); await A.takeOne(env, "a", "read", 9, NOW); await start([al("z")], "u2", "mates", db);
  await A.restAlerts(env, "u1"); assert.deepEqual((await A.whatIsDue(env, NOW, 9)).ids, ["z"]); assert.equal((await A.readAlerts(env, "mates", "u1")).list.length, 1); assert.deepEqual((await A.alertsForRepo(env, "mates", "o/r")).list, []);
  await A.eraseAlerts(env, "u1"); for (const t of ["alerts", "gh_alerts", "gh_installs", "accounts", "pages", "counters", "news"]) assert.equal(db.rows("SELECT * FROM " + t).filter((r) => r.uid === "u1" || r.id === "a").length, 0, t);
  await A.eraseAlerts({}, "u1"); await A.restAlerts({}, "u1");
});

test("AD12 old marks and counts are swept; the mark that the old files were taken in stays", async () => {
  const { env, db } = await start(); await A.setMark(env, "moved", 1); await A.onceOnly(env, "old", 1); await A.onceOnly(env, "new", NOW); await A.takeOne(env, "a", "read", 9, 1); await A.sweepAlerts(env, NOW);
  assert.deepEqual([db.rows("SELECT key FROM marks").map((x) => x.key).sort(), db.rows("SELECT * FROM counters").length], [["moved", "new"], 0]);
});
