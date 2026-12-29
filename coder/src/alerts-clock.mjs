// THE ALERTS' CLOCK (2026-12-27): once a minute, from Cloudflare's own timer (worker.js `scheduled`), so an alert is looked at whether the
// computer that runs the cloud chats is on or not. The host's tick asks the same (gloopy-watches.mjs watchTick), which does no harm: each
// alert is taken by one of them (alerts-db.mjs). With nothing due it is one question to the database, for everybody.
//
// In one tick: the news whose work was cut off, GitHub's deliveries that came while the database didn't answer, and the looks that are due,
// at most LOOKS_A_TICK, dealt out between the accounts; the rest a minute later. (Cloudflare: 10,000 requests and 30 seconds of computing a
// run; a look is at most some 15 requests, most of them waiting.)
import { alertsDb, AlertsDown, whatIsDue, claimAlerts, putOff, takeNews, dropNews, restAlerts, setMark, whoIsIn, sweepAlerts } from "./alerts-db.mjs";
import { lookAtMine, takeIn, after, isOff, WATCH_DUE, WATCH_GH } from "./gloopy-watches.mjs";
import { overTold } from "./alert-tell.mjs";
import { placeShut } from "./team-place.mjs";
import { getJson, putJson } from "./coder-store.mjs";

export const LOOKS_A_TICK = 150, KEPT = "coder/alerts-kept/";
const TOGETHER = 10, START_FOR_MS = 40_000, NEWS_TRIES = 10, KEPT_MS = 3 * 86_400_000, MOVE_A_TICK = 100, HOUR = 3_600_000;
const each = async (l, n, f) => { const todo = [...l]; await Promise.all(Array.from({ length: Math.min(n, todo.length) }, async () => { while (todo.length) { const x = todo.shift(); await f(x).catch((e) => console.log("alerts: " + String((e && e.message) || e).slice(0, 200))); } })); };
async function under(bucket, prefix) { const out = []; let cursor; do { const p = await bucket.list({ prefix, cursor }); out.push(...(p.objects || []).map((o) => o.key)); cursor = p.truncated ? p.cursor : undefined; } while (cursor); return out; }

/**
 * `mates(rec)`, `coders(rec)`: whether an account's Mates and its Coder have the cloud (none: that side is left alone); `coder(request, who)`: Coder's
 * own API as that person; `github(event, payload, delivery)`: a delivery that was kept, handled now.
 */
export async function alertsClock(env, { coder, fetchFn = fetch, mates = null, coders = null, github = null, ctx }, now = Date.now()) {
  const bucket = env.CODER_BUCKET, out = { looked: 0, found: 0 }, began = Date.now();
  if (!alertsDb(env)) return out;
  try {
    const due = await whatIsDue(env, now, LOOKS_A_TICK);
    if (!due.moved && mates) await moveAll(env, now);
    if (github) await keptOnes(env, github, now);
    const how = { coder, fetchFn, ctx, now };
    if (due.news.length) await each(await takeNews(env, due.news, now), TOGETHER, (n) => goOn(env, n, how));
    const people = new Map(), person = (c) => { const k = c.side + " " + c.uid; if (!people.has(k)) people.set(k, how1(env, c, { mates, coders })); return people.get(k); };
    // (Taken a few at a time, just before they are looked at: a claim must not run out while it waits here.)
    for (let i = 0; i < due.ids.length && Date.now() - began < START_FOR_MS; i += TOGETHER * 2) {
      const got = await claimAlerts(env, due.ids.slice(i, i + TOGETHER * 2), now), later = [];
      await each(got, TOGETHER, async (c) => {
        const p = await person(c);
        if (p === "shut") return;
        if (p === "closed") { later.push(c); return; }
        const r = c.side === "mates" ? await lookAtMine(env, c, { ...how, off: p === "off" }) : await COD.lookAtOne(env, c, how);
        out.looked += r.looked; out.found += r.found;
      });
      if (later.length) await putOff(env, later, now + HOUR);
    }
    if (new Date(now).getUTCMinutes() === 11 && new Date(now).getUTCHours() === 4) await sweepAlerts(env, now);
  } catch (e) { if (!(e instanceof AlertsDown)) throw e; console.log("alerts: " + e.message); }
  return out;
}
/** How it stands with an account: "" (looked at), "off" (paused, or Never), "closed" (the cloud isn't open to it, or it is blocked), "shut" (its person left that team: nothing more is looked at). */
async function how1(env, c, { mates, coders }) {
  const open = c.side === "mates" ? mates : coders;
  if (!open || !open({ uid: c.uid, email: c.email })) return "closed";
  const shut = await placeShut(env, c.uid);
  if (shut === "blocked") return "closed"; // (its alerts stay: it can be opened again)
  if (shut) { await restAlerts(env, c.uid); return "shut"; }
  return c.side === "mates" && (await isOff(env, c.uid)) ? "off" : "";
}
/** News whose work was cut off, or could not begin. */
async function goOn(env, n, how) {
  if (n.bad || n.tries > NEWS_TRIES) { console.log("alerts: news given up: " + n.id); if (!n.bad && n.side === "coder" && n.kind !== "over") await COD.gaveUp(env, n, how).catch(() => {}); return dropNews(env, n.id); }
  if (await placeShut(env, n.uid)) return dropNews(env, n.id);
  if (n.kind === "over") return overTold(env, n, how);
  return n.side === "coder" ? COD.goOnWith(env, n, how) : after(env, { uid: n.uid, email: n.email, ...how }, n, how.now);
}
/** The Mates' old files of everybody, taken in once; an account asked for before its turn is taken in then (gloopy-watches.mjs). */
async function moveAll(env, now) {
  const bucket = env.CODER_BUCKET, who = new Map((await under(bucket, WATCH_DUE)).map((k) => [k.slice(WATCH_DUE.length).replace(/\.json$/, ""), ""]));
  for (const k of await under(bucket, WATCH_GH)) for (const x of (await getJson(bucket, k, null)) || []) if (x && typeof x.uid === "string" && !who.get(x.uid)) who.set(x.uid, String(x.email || ""));
  const there = await whoIsIn(env, "mates"), left = [...who].filter(([uid]) => uid && !there.has(uid)); let bad = 0;
  await each(left.slice(0, MOVE_A_TICK), 5, ([uid, email]) => takeIn(env, uid, email, now).catch((e) => { bad++; throw e; }));
  if (!bad && left.length <= MOVE_A_TICK) await setMark(env, "moved", now);
}

// ── GITHUB'S DELIVERIES, WHEN THE DATABASE DOESN'T ANSWER ── (GitHub sends each once: it is kept as a small file, and handled a minute later.)
export async function keepDelivery(env, { event, delivery, payload }, now = Date.now()) {
  const id = String(delivery || crypto.randomUUID()).replace(/[^A-Za-z0-9-]/g, "").slice(0, 80);
  await putJson(env.CODER_BUCKET, KEPT + id + ".json", { event, delivery: String(delivery || ""), at: now, payload });
}
async function keptOnes(env, github, now) {
  const bucket = env.CODER_BUCKET;
  for (const key of (await under(bucket, KEPT)).slice(0, 50)) {
    const k = await getJson(bucket, key, null);
    if (k && k.payload && now - Number(k.at) < KEPT_MS) try { await github(k.event, k.payload, k.delivery); } catch (e) { if (e instanceof AlertsDown) return; console.log("alerts: a kept delivery failed: " + String((e && e.message) || e).slice(0, 200)); continue; }
    await bucket.delete(key);
  }
}
import * as COD from "./coder-alerts.mjs";
