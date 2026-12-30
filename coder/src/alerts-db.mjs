// WHERE THE ALERTS' NOTES ARE KEPT (2026-12-27): Cloudflare D1, the binding ALERTS_DB; its tables are in migrations/alerts/. This file is
// the only one that talks to it, always for one account or by an alert's id, so the accounts can be dealt out over several databases
// later with no other code changing. Two sides share it, 'mates' (gloopy-watches.mjs) and 'coder' (coder-alerts.mjs). Without the
// binding the Mates' alerts stay in files, as before (gloopy-watches.mjs), and Coder's can't be made.
//
// ONCE ONLY. D1 may have done a write although its answer was lost, so every write here can be sent again: it carries an id of its own
// (`token`) and a condition that holds only the first time.
//   - A look: `claimAlerts` takes the alert (a claim runs out by itself when the Worker dies), `finishLook` writes what was seen only
//     while that claim still holds. Any change of the alert meanwhile takes the claim away, so that look's result is dropped.
//   - A change of a person's list: `changeAlerts`, all or nothing, on the list as it is at that moment.
//   - News: kept in the same step as what was seen, so it is neither lost nor told twice (`takeNews`, `dropNews`).
//   - A day's most: `takeOne` counts in one step.
// A short fault (the connection lost, too many at once, the database starting again) is tried again a few times, later each time.

export const SIDES = Object.freeze(["mates", "coder"]);
/** How long a look, or the start of its work, may take before another may have it. */
export const CLAIM_MS = 5 * 60_000;
/** Marks are kept this long: a delivery sent again later than that would count as new. */
export const MARKS_MS = 7 * 86_400_000;
const DAY = 86_400_000, WAITS = [60, 200, 600, 1500];
export const alertsDb = (env) => (env && env.ALERTS_DB && typeof env.ALERTS_DB.prepare === "function" ? env.ALERTS_DB : null);
/** The database did not answer, also after some tries. */
export class AlertsDown extends Error { constructor(cause) { super("the alerts' database did not answer: " + String((cause && cause.message) || cause).slice(0, 200)); this.name = "AlertsDown"; } }
/** This account's old files were not taken in yet. */
export class NotIn extends Error { constructor() { super("this account's alerts were not taken in yet"); this.name = "NotIn"; } }
const SHORT = /network connection lost|overloaded|reset|storage operation exceeded|starting up|timed? ?out|too many requests|replica disconnected|internal error|fetch failed|7429/i;
const token = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);
const nap = (ms) => new Promise((r) => setTimeout(r, ms + Math.floor(Math.random() * ms / 2)));

/** Several statements in one step, all or none; tried again after a short fault. Each: [sql, ...values]. → their results. */
async function step(env, list) {
  const db = alertsDb(env); if (!db) throw new AlertsDown("no binding");
  for (let i = 0; ; i++) {
    try { return await db.batch(list.map(([sql, ...v]) => db.prepare(sql).bind(...v))); }
    catch (e) { if (i >= WAITS.length || !SHORT.test(String((e && e.message) || e) + String((e && e.cause && e.cause.message) || ""))) throw new AlertsDown(e); await nap(WAITS[i]); }
  }
}
const rows = (r) => (r && Array.isArray(r.results) ? r.results : []);
const read = (x) => { try { const item = JSON.parse(x.body); return item && item.id === x.id ? { id: x.id, side: x.side, uid: x.uid, email: x.email, v: Number(x.v), item } : null; } catch { return null; } };
const THIS = "SELECT 1 FROM accounts WHERE uid = ?1 AND side = ?2 AND token = ?3";

// ── ONE ACCOUNT'S LIST ──
/** { there, v, list: [{ id, v, item }], had }: `there`: its old files were taken in already; `had`: which of `marks` are taken. */
export async function readAlerts(env, side, uid, marks = []) {
  const [a, l, m] = await step(env, [["SELECT v FROM accounts WHERE uid = ?1 AND side = ?2", uid, side], ["SELECT id, side, uid, email, v, body FROM alerts WHERE side = ?1 AND uid = ?2 ORDER BY rowid", side, uid], ...(marks.length ? [["SELECT key FROM marks WHERE key IN (SELECT value FROM json_each(?1))", JSON.stringify(marks)]] : [])]);
  return { there: rows(a).length > 0, v: rows(a).length ? Number(rows(a)[0].v) : 0, list: rows(l).map(read).filter(Boolean), had: rows(m).map((x) => x.key) };
}
/** `where(item)`: { next: number | null, repos: [] }, what the clock and GitHub's news find it by. */
const putRow = (w, side, uid, email, item, v) => { const at = w(item); return [item.id, side, uid, String(email || ""), at.next === null || !Number.isFinite(at.next) ? null : Math.round(at.next), v, JSON.stringify(item)]; };
const NEWS_IN = "INSERT INTO news (id, side, uid, email, alert, at, claim, claim_by, body) SELECT ";
/**
 * TAKEN IN FROM THE OLD FILES, ONCE (`alerts`: [item], `pages`: { id: lines }, `reads`: { id: { day, n } }): two at once, and one of them does
 * it; what the person deletes afterwards never comes back. An account with nothing to take in is marked as well.
 */
export async function moveIn(env, side, uid, email, { alerts = [], pages = {}, reads = {} }, where, now = Date.now()) {
  const free = "NOT EXISTS (SELECT 1 FROM accounts WHERE uid = ?1 AND side = ?2)", out = [];
  for (const it of alerts) {
    const r = putRow(where, side, uid, email, it, 1);
    out.push(["INSERT INTO alerts (id, side, uid, email, next, v, body) SELECT ?3, ?2, ?1, ?4, ?5, ?6, ?7 WHERE " + free + " ON CONFLICT (id) DO NOTHING", uid, side, r[0], r[3], r[4], r[5], r[6]]);
    for (const repo of where(it).repos) out.push(["INSERT INTO gh_alerts (repo, id, side, uid) SELECT ?3, ?4, ?2, ?1 WHERE " + free + " ON CONFLICT DO NOTHING", uid, side, repo, it.id]);
    if (pages[it.id]) out.push(["INSERT INTO pages (id, lines) SELECT ?3, ?4 WHERE " + free + " ON CONFLICT DO NOTHING", uid, side, it.id, JSON.stringify(pages[it.id])]);
    if (reads[it.id]) out.push(["INSERT INTO counters (id, kind, day, n) SELECT ?3, 'read', ?4, ?5 WHERE " + free + " ON CONFLICT DO NOTHING", uid, side, it.id, reads[it.id].day, reads[it.id].n]);
  }
  await step(env, [...out, ["INSERT INTO accounts (uid, side, v, at) VALUES (?1, ?2, 1, ?3) ON CONFLICT DO NOTHING", uid, side, now]]);
}
/**
 * A PERSON'S LIST CHANGED IN ONE STEP. `f(items)` changes them as they are now (and may be asked again when somebody else was first);
 * false: nothing is written. With it, all or nothing: `marks` (taken already: { repeated: true }, nothing is written), `news` (rows for
 * takeNews), `pages` { id: lines | null }. `f` may answer { out, news, pages } to give those itself. → { out, items, repeated? }.
 */
export async function changeAlerts(env, side, uid, email, f, where, { marks = [], now = Date.now() } = {}) {
  for (let i = 0; i < 12; i++) {
    const was = await readAlerts(env, side, uid, marks); if (was.had.length) return { out: false, repeated: true, items: was.list.map((x) => x.item) };
    if (!was.there) throw new NotIn();
    const items = was.list.map((x) => structuredClone(x.item)); let out = await f(items), more = {};
    if (out && typeof out === "object" && out.change === true) { more = out; out = out.out; }
    if (out === false) return { out, items: was.list.map((x) => x.item) };
    const old = new Map(was.list.map((x) => [x.id, x])), left = new Set(items.map((x) => x.id)), t = token(), sql = [], on = [];
    const mine = (s, ...v) => sql.push([s, uid, side, t, ...v]);
    for (const it of items) {
      const o = old.get(it.id), r = putRow(where, side, uid, email, it, o ? o.v + 1 : 1);
      if (o && JSON.stringify(o.item) === r[6]) continue;
      if (o) { on.push([it.id, o.v]); mine("UPDATE alerts SET email = ?4, next = ?5, v = ?6, body = ?7, claim = 0, claim_by = '' WHERE id = ?8 AND v = ?9 AND EXISTS (" + THIS + ")", r[3], r[4], r[5], r[6], it.id, o.v); }
      else mine("INSERT INTO alerts (id, side, uid, email, next, v, body) SELECT ?4, ?2, ?1, ?5, ?6, ?7, ?8 WHERE EXISTS (" + THIS + ") ON CONFLICT (id) DO NOTHING", it.id, r[3], r[4], r[5], r[6]);
      const repos = where(it).repos, had = o ? where(o.item).repos : [];
      for (const x of had.filter((y) => !repos.includes(y))) mine("DELETE FROM gh_alerts WHERE repo = ?4 AND id = ?5 AND EXISTS (" + THIS + ")", x, it.id);
      for (const x of repos.filter((y) => !had.includes(y))) mine("INSERT INTO gh_alerts (repo, id, side, uid) SELECT ?4, ?5, ?2, ?1 WHERE EXISTS (" + THIS + ") ON CONFLICT DO NOTHING", x, it.id);
    }
    for (const o of was.list.filter((x) => !left.has(x.id))) {
      on.push([o.id, o.v]);
      for (const [table, k] of [["alerts", "id"], ["gh_alerts", "id"], ["pages", "id"], ["counters", "id"], ["news", "alert"]]) mine("DELETE FROM " + table + " WHERE " + k + " = ?4 AND EXISTS (" + THIS + ")", o.id);
    }
    for (const [id, lines] of Object.entries(more.pages || {})) if (lines) mine("INSERT INTO pages (id, lines) SELECT ?4, ?5 WHERE EXISTS (" + THIS + ") ON CONFLICT (id) DO UPDATE SET lines = excluded.lines", id, JSON.stringify(lines)); else mine("DELETE FROM pages WHERE id = ?4 AND EXISTS (" + THIS + ")", id);
    for (const n of more.news || []) mine(NEWS_IN + "?4, ?2, ?1, ?5, ?6, ?7, ?8, ?9, ?10 WHERE EXISTS (" + THIS + ") ON CONFLICT (id) DO NOTHING", n.id, String(email || ""), n.alert, now, now + CLAIM_MS, n.id, JSON.stringify(n));
    for (const k of marks) mine("INSERT INTO marks (key, who, at) SELECT ?4, ?3, ?5 WHERE EXISTS (" + THIS + ") ON CONFLICT DO NOTHING", k, now);
    if (!sql.length) return { out, items };
    // (First the one that decides: the list, and each alert that changes, must still be as they were read, and no mark taken.)
    const first = ["UPDATE accounts SET v = v + 1, token = ?3 WHERE uid = ?1 AND side = ?2 AND v = ?4 AND (SELECT COUNT(*) FROM json_each(?5) j JOIN alerts a ON a.id = json_extract(j.value, '$[0]') AND a.v = json_extract(j.value, '$[1]')) = ?6 AND NOT EXISTS (SELECT 1 FROM marks WHERE key IN (SELECT value FROM json_each(?7)))", uid, side, t, was.v, JSON.stringify(on), on.length, JSON.stringify(marks)];
    const r = await step(env, [first, ...sql, [THIS, uid, side, t]]);
    if (rows(r.at(-1)).length) return { out, items };
  }
  throw new AlertsDown("the list kept changing");
}

// ── LOOKING ──
/**
 * WHAT IS DUE, FOR EVERYBODY: one question, answered from an index. `ids` of alerts to look at, at most `most`, dealt out between the
 * accounts (each one's oldest first), `news` whose work never began, and whether every old file was taken in (`moved`).
 */
export async function whatIsDue(env, now, most) {
  const [a, n, m] = await step(env, [
    ["SELECT id FROM (SELECT id, next, ROW_NUMBER() OVER (PARTITION BY side, uid ORDER BY next) AS turn FROM alerts WHERE next <= ?1 AND claim <= ?1) ORDER BY turn, next LIMIT ?2", now, most],
    ["SELECT id FROM news WHERE claim <= ?1 ORDER BY at LIMIT 50", now],
    ["SELECT 1 FROM marks WHERE key = 'moved'"]]);
  return { ids: rows(a).map((x) => x.id), news: rows(n).map((x) => x.id), moved: rows(m).length > 0 };
}
/** These alerts taken for a look, the ones nobody else has: [{ id, side, uid, email, v, item, claim }]. */
export async function claimAlerts(env, ids, now = Date.now(), ms = CLAIM_MS) {
  if (!ids.length) return [];
  const t = token(), l = JSON.stringify(ids);
  const r = await step(env, [["UPDATE alerts SET claim = ?1, claim_by = ?2 WHERE id IN (SELECT value FROM json_each(?3)) AND claim <= ?4", now + ms, t, l, now], ["SELECT id, side, uid, email, v, body FROM alerts WHERE id IN (SELECT value FROM json_each(?1)) AND claim_by = ?2 AND claim > 0", l, t]]);
  return rows(r[1]).map(read).filter(Boolean).map((x) => ({ ...x, claim: t }));
}
/**
 * WHAT A LOOK SAW, KEPT (`item`: the alert as it is now), with the page's new words and the news in the same step. false: the alert was
 * changed, paused or deleted meanwhile, or the claim ran out and somebody else has it, and nothing is written.
 */
export async function finishLook(env, c, item, where, { page = null, news = null, now = Date.now() } = {}) {
  const w = where(item), held = "EXISTS (SELECT 1 FROM alerts WHERE id = ?1 AND claim_by = ?2 AND claim = 0)";
  const r = await step(env, [
    ["UPDATE alerts SET next = ?3, v = v + 1, body = ?4, claim = 0 WHERE id = ?1 AND claim_by = ?2 AND claim > 0", c.id, c.claim, Number.isFinite(w.next) && w.next !== null ? Math.round(w.next) : null, JSON.stringify(item)],
    ...(page ? [["INSERT INTO pages (id, lines) SELECT ?1, ?3 WHERE " + held + " ON CONFLICT (id) DO UPDATE SET lines = excluded.lines", c.id, c.claim, JSON.stringify(page)]] : []),
    ...(news ? [[NEWS_IN + "?3, ?4, ?5, ?6, ?1, ?7, ?8, ?3, ?9 WHERE " + held + " ON CONFLICT (id) DO NOTHING", c.id, c.claim, news.id, c.side, c.uid, c.email, now, now + CLAIM_MS, JSON.stringify(news)]] : []),
    ["SELECT 1 FROM alerts WHERE id = ?1 AND claim_by = ?2 AND claim = 0", c.id, c.claim]]);
  return rows(r.at(-1)).length > 0;
}
/** Not looked at after all: the claims go, and the next look is at `next`. */
export const putOff = (env, claims, next) => (claims.length ? step(env, [["UPDATE alerts SET next = ?1, claim = 0, claim_by = '' WHERE id IN (SELECT value FROM json_each(?2)) AND claim_by = ?3", Math.round(next), JSON.stringify(claims.map((c) => c.id)), claims[0].claim]]) : null);
export async function readPageLines(env, id) { const [r] = await step(env, [["SELECT lines FROM pages WHERE id = ?1", id]]); try { return JSON.parse(rows(r)[0].lines); } catch { return null; } }

// ── NEWS ──
/** News whose work never began (its Worker died), taken: [the news, with uid, email, side, tries]. */
export async function takeNews(env, ids, now = Date.now()) {
  if (!ids.length) return [];
  const t = token(), l = JSON.stringify(ids);
  const r = await step(env, [["UPDATE news SET claim = ?1, claim_by = ?2, tries = tries + 1 WHERE id IN (SELECT value FROM json_each(?3)) AND claim <= ?4", now + CLAIM_MS, t, l, now], ["SELECT * FROM news WHERE id IN (SELECT value FROM json_each(?1)) AND claim_by = ?2", l, t]]);
  return rows(r[1]).map((x) => { try { return { ...JSON.parse(x.body), side: x.side, uid: x.uid, email: x.email, tries: Number(x.tries), at: Number(x.at) }; } catch { return { id: x.id, bad: true }; } });
}
/** News of its own (an alert's job is over), already taken by whoever says so. */
export const addNews = (env, { side, uid, email }, n, now = Date.now()) => step(env, [["INSERT INTO news (id, side, uid, email, alert, at, claim, claim_by, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?1, ?8) ON CONFLICT (id) DO NOTHING", n.id, side, uid, String(email || ""), String(n.alert || ""), now, now + CLAIM_MS, JSON.stringify(n)]]);
/** How far it got, kept with it: taken up again from there. */
export const keepNewsAt = (env, id, body) => step(env, [["UPDATE news SET body = ?2 WHERE id = ?1", id, JSON.stringify(body)]]);
export const dropNews = (env, id) => step(env, [["DELETE FROM news WHERE id = ?1", id]]);

// ── ONCE, AND A DAY'S MOST ──
/** Whether this is the first time. (Sent again after a lost answer, it is still the first.) */
export async function onceOnly(env, key, now = Date.now()) {
  const t = token(), k = String(key).slice(0, 400), r = await step(env, [["INSERT INTO marks (key, who, at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING", k, t, now], ["SELECT who FROM marks WHERE key = ?1", k]]);
  return rows(r[1]).length > 0 && rows(r[1])[0].who === t;
}
export const notOnce = (env, key) => step(env, [["DELETE FROM marks WHERE key = ?1", String(key).slice(0, 400)]]);
/** The accounts whose old files were taken in. */
export const whoIsIn = async (env, side) => { const [r] = await step(env, [["SELECT uid FROM accounts WHERE side = ?1", side]]); return new Set(rows(r).map((x) => x.uid)); };
/** A mark whose time counts: the last time it was put is the one kept. And when each of `keys` was put last. */
export const stampMarks = (env, keys, now = Date.now()) => step(env, [["INSERT INTO marks (key, at) SELECT value, ?2 FROM json_each(?1) WHERE true ON CONFLICT (key) DO UPDATE SET at = excluded.at", JSON.stringify(keys), now]]);
export const marksAt = async (env, keys) => { const [r] = await step(env, [["SELECT key, at FROM marks WHERE key IN (SELECT value FROM json_each(?1))", JSON.stringify(keys)]]); return new Map(rows(r).map((x) => [x.key, Number(x.at)])); };
export const setMark = (env, key, now = Date.now()) => step(env, [["INSERT INTO marks (key, at) VALUES (?1, ?2) ON CONFLICT DO NOTHING", key, now]]);
/** One more of today's `max`, counted: its token, or "" when the day has no more. */
export async function takeOne(env, id, kind, max, now = Date.now()) {
  const t = token(), day = Math.floor(now / DAY);
  const r = await step(env, [["INSERT INTO counters (id, kind, day, n, last) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT (id, kind) DO UPDATE SET n = CASE WHEN day = excluded.day THEN n + 1 ELSE 1 END, day = excluded.day, last = excluded.last WHERE last <> excluded.last AND (day <> excluded.day OR n < ?5)", id, kind, day, t, max], ["SELECT last FROM counters WHERE id = ?1 AND kind = ?2", id, kind]]);
  return rows(r[1]).length && rows(r[1])[0].last === t ? t : "";
}
/** It was not used after all. (Only the last one taken: one of others stays counted, never one too few.) */
export const giveBack = (env, id, kind, t) => step(env, [["UPDATE counters SET n = n - 1, last = '' WHERE id = ?1 AND kind = ?2 AND last = ?3 AND n > 0", id, kind, t]]);

// ── GITHUB ──
/** The alerts a repository's news may be about: named, or "any of mine" of an account whose installation it is. [{ id, uid, email, item }]. */
export async function alertsForRepo(env, side, repo, install = 0) {
  const [r, m] = await step(env, [["SELECT a.id, a.side, a.uid, a.email, a.v, a.body FROM gh_alerts g JOIN alerts a ON a.id = g.id WHERE g.repo = ?1 AND g.side = ?2 UNION SELECT a.id, a.side, a.uid, a.email, a.v, a.body FROM gh_installs i JOIN gh_alerts g ON g.uid = i.uid AND g.side = ?2 AND g.repo = '*' JOIN alerts a ON a.id = g.id WHERE i.install = ?3 LIMIT 500", String(repo).toLowerCase(), side, Number(install) || 0], ["SELECT 1 FROM marks WHERE key = 'moved'"]]);
  return { list: rows(r).map(read).filter(Boolean), moved: rows(m).length > 0 };
}
/** Which of GitHub's installations an account sees, as it is now. */
export const setInstalls = (env, uid, ids, now = Date.now()) => step(env, [["DELETE FROM gh_installs WHERE uid = ?1 AND install NOT IN (SELECT value FROM json_each(?2))", uid, JSON.stringify(ids)], ["INSERT INTO gh_installs (install, uid, at) SELECT value, ?1, ?3 FROM json_each(?2) WHERE true ON CONFLICT DO NOTHING", uid, JSON.stringify(ids), now]]);

// ── GONE, PUT AWAY, SWEPT ──
/** Everything of an account, both sides: it was deleted. */
export async function eraseAlerts(env, uid) {
  if (!alertsDb(env)) return;
  const mine = "(SELECT id FROM alerts WHERE side IN ('mates', 'coder') AND uid = ?1)";
  await step(env, [["DELETE FROM pages WHERE id IN " + mine, uid], ["DELETE FROM counters WHERE id IN " + mine, uid], ["DELETE FROM news WHERE uid = ?1", uid], ["DELETE FROM gh_alerts WHERE uid = ?1", uid], ["DELETE FROM gh_installs WHERE uid = ?1", uid], ["DELETE FROM alerts WHERE side IN ('mates', 'coder') AND uid = ?1", uid], ["DELETE FROM accounts WHERE uid = ?1", uid]]);
}
/** Its person left the team: nothing of it is looked at or started any more; the alerts themselves stay, as the rest of that place does. */
export async function restAlerts(env, uid) {
  if (!alertsDb(env)) return;
  await step(env, [["UPDATE alerts SET next = NULL, claim = 0, claim_by = '', v = v + 1 WHERE side IN ('mates', 'coder') AND uid = ?1", uid], ["DELETE FROM news WHERE uid = ?1", uid], ["DELETE FROM gh_alerts WHERE uid = ?1", uid]]);
}
/** The place is there again: each alert has its next look once more, and GitHub's news finds it. `where`: each side's, as changeAlerts has it. */
export async function wakeAlerts(env, uid, where) {
  if (!alertsDb(env)) return;
  for (const [side, at] of Object.entries(where)) {
    const sql = [];
    for (const { id, item } of (await readAlerts(env, side, uid)).list) {
      const w = at(item);
      if (w.next !== null && Number.isFinite(w.next)) sql.push(["UPDATE alerts SET next = ?2 WHERE id = ?1 AND next IS NULL", id, Math.round(w.next)]);
      for (const repo of w.repos) sql.push(["INSERT INTO gh_alerts (repo, id, side, uid) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING", repo, id, side, uid]);
    }
    if (sql.length) await step(env, sql);
  }
}
/** Old marks, and the counts of days gone by. */
export const sweepAlerts = (env, now = Date.now()) => step(env, [["DELETE FROM marks WHERE at < ?1 AND key <> 'moved'", now - MARKS_MS], ["DELETE FROM counters WHERE day < ?1", Math.floor(now / DAY) - 2]]);
