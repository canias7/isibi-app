// GLOOPY ON A COMPUTER OF ITS OWN (2026-12-24): the Worker's side of coder/host, the program on a Linux machine that keeps one
// computer for each account. Off unless everything it needs is set, and then only for the accounts on its list:
//
//   GLOOPY_ON           "on"
//   GLOOPY_HOST_URL     the host's address (its Cloudflare tunnel), https
//   GLOOPY_USERS        emails, comma-separated; `everyone`: all who may use Coder; an empty list is nobody
//   GLOOPY_HOST_SECRET  a secret, typed in by hand here and on the host: the same on both
//
// Coder's cloud chats have a switch and a list of their own (coder-cloud.mjs).
//
// WHEN THERE IS NO COMPUTER NOW (the host is off, every computer is in use, one is still starting, or Gloopy works in
// another chat) a message is kept in its chat's queue and the account's line, coder/gloopy-waiting/<uid>.json, says which
// chats wait, first come first served. The line moves when a job ends and at each tick.
//
// THE TICK: the host calls POST /api/coder/gloopy-host every minute, and at once when a computer gets free. The Worker has no
// timer of its own for this, so with the host off nothing runs, and nothing is lost: what waits, waits.
import { eraseDue } from "./team-routes.mjs";
import { blockedAccounts } from "./coder-account-scope.mjs";
import { watchTick } from "./gloopy-watches.mjs";
import { hostLink, waitingLine, flushChat, openTo, bodyUpTo, reply as json, readJson, keysUnder, some } from "./host-cloud.mjs";
import { updateJson } from "./coder-store.mjs";
import { handedTick } from "./gloopy-coder.mjs";
import { matesTick } from "./mate-groups.mjs";
import { linesTick } from "./gloopy-lines.mjs";
import { coderTick } from "./coder-cloud.mjs";
import { runWatchedJobs, runBackgroundJobs, WATCH_PREFIX, BG_PREFIX, BG_MAX_CAP_MS, bgWatchFor } from "./coder-watch.mjs";
import { openToEmail } from "./coder-open.mjs";
import { isPlace, placeShut } from "./team-place.mjs";
import { cardHolds, runGloopySchedules, RUNS_PREFIX } from "./gloopy-schedules.mjs";
import { GLOOPY_ID, GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";

export const WAITING_PREFIX = "coder/gloopy-waiting/", ERASE_PREFIX = "coder/gloopy-erase/", TICK_KEY = "coder/gloopy-host/tick.json";
/** No tick for this long: the host was off, and what was due meanwhile is not "late". */
export const GAP_MS = 5 * 60 * 1000;
/** Why no message can start now, in words for the person. `place`: in the host's line. */
export function waitWords({ why, place = 0 } = {}) {
  const kept = "Your message is kept";
  return {
    offline: "Mate's computer is off right now. " + kept + ", and goes out by itself when it is back on.",
    full: "Every computer is busy right now, so Mate is waiting for one" + (place > 1 ? " (number " + place + " in line)" : "") + ". " + kept + ", and goes out by itself.",
    starting: "Mate's computer is still starting. " + kept + ", and goes out as soon as it is ready.",
    elsewhere: "Another of your Mates is using the computer. " + kept + ", and goes out when that is done.",
    disk: "There is no room for Mate's computer right now. " + kept + ", and goes out when there is.",
    accounts: "Every computer is in use right now, so Mate is waiting for one" + (place > 1 ? " (number " + place + " in line)" : "") + ". " + kept + ", and goes out by itself.",
    turn: "Others are waiting for a computer too, so Mate waits for its next turn. " + kept + ", and goes out by itself.",
    back: "Mate's computer was put away while you were gone and is on its way back, with everything on it. " + kept + ", and goes out in a few minutes.",
    "not-allowed": "Mate's computer isn't open to this account yet.",
  }[why] || "Mate's computer could not be started. " + kept + ", and is tried again every minute.";
}
/** The first sentence alone, for something that can't wait (a card, a picture). */
export const shortWords = (w) => waitWords(w).split(". Your message")[0].replace(/\.$/, "") + ".";

/** The host as this Worker knows it, or null: the switch is off, or something it needs is missing. */
export function gloopyCloudOf(env, { fetchFn = fetch, now = Date.now } = {}) {
  if (!env || env.GLOOPY_ON !== "on") return null;
  const link = hostLink(env, "gloopy", { fetchFn, now, shortWords });
  if (!link) return null;
  return { ...link, allowed: openTo(env.GLOOPY_USERS, env) };
}

// ── THE LINE ──
const line = waitingLine(WAITING_PREFIX, (id) => GLOOPY_CHAT_ID.test(id));
export const readLine = line.read, joinLine = line.join, leaveLine = line.leave;
/**
 * THE LINE MOVES: the first chat in it sends what it kept (one job at a time: the next one goes when that ends). `coder`:
 * Coder's own API as that person. A chat whose start fails for a reason of its own is passed over after a while, its
 * messages still in its queue. Answers "sent", "waiting" or "none".
 */
export async function moveLine(bucket, coder, user) {
  for (const x of (await readLine(bucket, user.id)).sort((a, b) => a.at - b.at)) {
    const r = await flushChat(coder, user, x.id);
    if (r === "sent" || r === "none") await leaveLine(bucket, user.id, x.id);
    if (r === "sent") return "sent";
    if (r !== "none") return "waiting";
  }
  return "none";
}

// ── THE TICK ──
/**
 * Once a minute, from the host. Each tick is taken once: its time must be later than the last one's, in one conditional
 * write, so a request sent again (or two at once) does nothing. Only of accounts on each product's list. `cloud`: Gloopy's
 * host, `coderCloud`: Coder's (`more`: its way to GitHub, { fetchFn, installToken }); the same host, either may be null (its switch is off), and then its part is left alone.
 */
export async function hostTick(request, env, bucket, { cloud: mates = null, coderCloud: coders = null }, coder, now = Date.now(), more = {}) {
  const link = mates || coders;
  // (Anybody can call this address: no more is read than a tick can have. 2026-12-24.)
  const body = await bodyUpTo(request, 100_000);
  if (!body) return json({ error: "too large" }, 413);
  const c = await link.check(request, body);
  if (!c.ok) return json({ error: "not allowed", why: c.why === "clock" ? "clock" : "signature" }, 401);
  // THE BLOCKED ACCOUNTS (2026-12-29), read once for the whole minute: nothing of theirs starts, whatever a list says. Read before the tick is taken: with
  // storage away nothing begins, and the next minute's tick does it all.
  const blocked = await blockedAccounts(env), open = (c) => c && { ...c, allowed: (x) => !blocked.has(x && x.uid) && c.allowed(x) }, cloud = open(mates), coderCloud = open(coders);
  let taken = false, back = 0;
  await updateJson(bucket, TICK_KEY, (d) => {
    const last = Number(d && d.at) || 0;
    taken = c.at > last;
    if (!taken) return undefined;
    back = last && c.at - last <= GAP_MS ? Number(d.back) || 0 : c.at;
    return { at: c.at, back };
  });
  if (!taken) return json({ error: "not allowed", why: "repeated" }, 409);
  const out = { ok: true };
  // The accounts that are gone: their computers go too, before anything else (whatever the list says).
  await some(await keysUnder(bucket, ERASE_PREFIX), async ({ key }) => { const uid = key.slice(ERASE_PREFIX.length).replace(/\.json$/, ""); const r = await link.erase(uid); if (r.ok) await bucket.delete(key); });
  await restShut(env, bucket, { cloud: mates, coderCloud: coders, blocked }, now).catch((e) => console.log("rest: " + String((e && e.message) || e).slice(0, 120)));
  const [g, k] = await Promise.all([cloud ? gloopyTick(env, bucket, cloud, coder, back, now, { ...more, coders: coderCloud ? (x) => coderCloud.allowed(x) : null }) : {}, coderCloud ? coderTick(env, bucket, coderCloud, coder, now, more) : null]);
  // (What Gloopy handed to Coder: after both, so a job that just ended is told in the same minute.)
  if (cloud && coderCloud) out.handed = await handedTick(bucket, coder, { only: (x) => cloud.allowed(x) && coderCloud.allowed(x), free: (m) => m.status !== "running" && !cardHolds(m, now) }, now);
  // (Deleted teams whose days are over: team-routes.mjs.)
  await eraseDue(env, now, more).catch((e) => console.log("team erase: " + String(e.message).slice(0, 120)));
  // (And its calls and meetings: the ones that are over are told, gloopy-lines.mjs.)
  out.lines = await linesTick({ env, bucket, fetchFn: more.fetchFn || fetch }, coder, { only: (x) => !!cloud && cloud.allowed(x), blocked, free: (m) => m.status !== "running" && !cardHolds(m, now) }, now);
  return json({ ...out, ...g, ...(k ? { coder: k } : {}) }, 200);
}
/**
 * WHOM THE CLOUD IS NO LONGER OPEN TO (2026-12-29: taken off a product's list or Coder's, or out of the team whose place it is): what
 * still works for them is not left to run out. Their computer sleeps at once; the job ends, and their files are there if they are let back in.
 * Known by the jobs and background commands written down, so an account with nothing running costs nothing.
 */
export async function restShut(env, bucket, { cloud = null, coderCloud = null, blocked = new Set() }, now = Date.now()) {
  const todo = new Map();
  await some([...(await keysUnder(bucket, WATCH_PREFIX)), ...(await keysUnder(bucket, BG_PREFIX))], async ({ key }) => {
    const d = await readJson(bucket, key), link = d && (GLOOPY_CHAT_ID.test(String(d.id)) ? cloud : coderCloud);
    if (!link || typeof d.uid !== "string" || !d.uid || !d.email) return;
    // (A blocked one's record stays: with the account opened again the chat says how its job ended.)
    if (blocked.has(d.uid)) { if (now - Number(d.at) <= bgWatchFor(BG_MAX_CAP_MS)) todo.set((link === cloud ? "m " : "c ") + d.uid, () => link.renew(d.uid, "rest")); return; }
    if (openToEmail(env, d.email) && link.allowed({ email: d.email }) && !(isPlace(d.uid) && (await placeShut(env, d.uid)))) return;
    if (now - Number(d.at) > bgWatchFor(BG_MAX_CAP_MS)) return void (await bucket.delete(key));
    todo.set((link === cloud ? "m " : "c ") + d.uid, () => link.renew(d.uid, "rest"));
  });
  await some([...todo.values()], (f) => f());
  return todo.size;
}
async function gloopyTick(env, bucket, cloud, coder, back, now, more = {}) {
  const mine = (x) => !!x && typeof x.uid === "string" && openToEmail(env, x.email) && cloud.allowed(x);
  const out = {};
  // The jobs that ended are saved, tab open or not.
  out.jobs = await runWatchedJobs(env, { coder, only: (job) => GLOOPY_CHAT_ID.test(String(job.id)) && mine(job) }, now);
  // Background commands of a Mate's that ended after its answer are told to it (coder-watch.mjs).
  out.background = await runBackgroundJobs(env, { coder, only: (x) => GLOOPY_CHAT_ID.test(String(x && x.id)) && mine(x) }, now);
  // What waited goes out, then the schedules that are due.
  let moved = 0;
  await some(await keysUnder(bucket, WAITING_PREFIX), async ({ key }) => { const d = await readJson(bucket, key); if (mine(d) && (await moveLine(bucket, coder, { id: d.uid, email: d.email })) === "sent") moved++; });
  out.sent = moved;
  // (Group chats, and what one Mate handed another: mate-groups.mjs.)
  await matesTick(bucket, coder, { only: mine });
  out.schedules = await runGloopySchedules(env, { coder, fetchFn: more.fetchFn || fetch }, now, { only: mine, back, once: true });
  // What it watches (gloopy-watches.mjs): pages and apps whose look is due.
  out.watches = await watchTick(env, { coder, fetchFn: more.fetchFn || fetch, only: mine, coders: more.coders }, now);
  // (Once an hour: the marks of runs from more than two days ago.)
  if (new Date(now).getUTCMinutes() === 7) for (const o of await keysUnder(bucket, RUNS_PREFIX)) { const at = Number((/-(\d{10,16})\.json$/.exec(o.key) || [])[1]); if (at && now - at > 2 * 24 * 60 * 60 * 1000) await bucket.delete(o.key).catch(() => {}); }
  return out;
}
export { GLOOPY_ID, GLOOPY_CHAT_ID };
