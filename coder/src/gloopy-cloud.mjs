// GLOOPY ON A COMPUTER OF ITS OWN (2026-12-24): the Worker's side of coder/host, the program on a Linux machine that keeps one
// computer for each account. Off unless everything it needs is set, and then only for the accounts on its list:
//
//   GLOOPY_ON           "on"
//   GLOOPY_HOST_URL     the host's address (its Cloudflare tunnel), https
//   GLOOPY_USERS        emails, comma-separated; an empty list is nobody
//   GLOOPY_HOST_SECRET  a secret, typed in by hand here and on the host: the same on both
//
// Coder's cloud chats stay paused whatever these say (`cloudPaused`).
//
// WHEN THERE IS NO COMPUTER NOW (the host is off, every computer is in use, one is still starting, or Gloopy works in
// another chat) a message is kept in its chat's queue and the account's line, coder/gloopy-waiting/<uid>.json, says which
// chats wait, first come first served. The line moves when a job ends and at each tick.
//
// THE TICK: the host calls POST /api/coder/gloopy-host every minute, and at once when a computer gets free. The Worker has no
// timer of its own for this, so with the host off nothing runs, and nothing is lost: what waits, waits.
import { signAsk, checkAsk, checkAnswer, secretOk, TO_HOST, TO_WORKER } from "./gloopy-link.mjs";
import { updateJson } from "./coder-store.mjs";
import { runWatchedJobs } from "./coder-watch.mjs";
import { runGloopySchedules, RUNS_PREFIX } from "./gloopy-schedules.mjs";
import { GLOOPY_ID, GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";

export const WAITING_PREFIX = "coder/gloopy-waiting/", ERASE_PREFIX = "coder/gloopy-erase/", TICK_KEY = "coder/gloopy-host/tick.json";
/** The host waits up to 75 seconds for a computer to start; Cloudflare gives up on a silent answer at 100. */
const ASK_MS = 95_000;
/** No tick for this long: the host was off, and what was due meanwhile is not "late". */
export const GAP_MS = 5 * 60 * 1000;
const AT_ONCE = 5;

const emails = (raw) => String(raw || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
/** Why no message can start now, in words for the person. `place`: in the host's line. */
export function waitWords({ why, place = 0 } = {}) {
  const kept = "Your message is kept";
  return {
    offline: "Gloopy's computer is off right now. " + kept + ", and goes out by itself when it is back on.",
    full: "Every computer is busy right now, so Gloopy is waiting for one" + (place > 1 ? " (number " + place + " in line)" : "") + ". " + kept + ", and goes out by itself.",
    starting: "Gloopy's computer is still starting. " + kept + ", and goes out as soon as it is ready.",
    elsewhere: "Another of your Gloopys is using the computer. " + kept + ", and goes out when that is done.",
    disk: "There is no room for Gloopy's computer right now. " + kept + ", and goes out when there is.",
    accounts: "There is no room for another computer right now. " + kept + ", and goes out when there is.",
    "not-allowed": "Gloopy's computer isn't open to this account yet.",
  }[why] || "Gloopy's computer could not be started. " + kept + ", and is tried again every minute.";
}
const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** The first sentence alone, for something that can't wait (a card, a picture). */
export const shortWords = (w) => waitWords(w).split(". Your message")[0].replace(/\.$/, "") + ".";
const waiting = (w) => json({ waiting: true, why: w.why, ...(w.place ? { place: w.place } : {}), error: shortWords(w) }, 503);

/** The host as this Worker knows it, or null: the switch is off, or something it needs is missing. */
export function gloopyCloudOf(env, { fetchFn = fetch, now = Date.now } = {}) {
  if (!env || env.GLOOPY_ON !== "on" || !secretOk(env.GLOOPY_HOST_SECRET)) return null;
  let base = "";
  try { const u = new URL(String(env.GLOOPY_HOST_URL || "")); if (u.protocol === "https:" || u.hostname === "127.0.0.1") base = u.origin; } catch { base = ""; }
  if (!base) return null;
  const secret = env.GLOOPY_HOST_SECRET, users = emails(env.GLOOPY_USERS);
  /** One signed request; what comes back unsigned is not the host's, and counts as the host being away. */
  async function ask(uid, method, path, { body = null, headers = {}, signal } = {}) {
    let r;
    try {
      const signed = await signAsk(secret, TO_HOST, { method, path, account: uid, body }, { now: now() });
      r = await fetchFn(base + path, { method, headers: { ...headers, ...signed }, body: body === null ? undefined : body, redirect: "manual", signal: signal || AbortSignal.timeout(ASK_MS) });
      const stream = r.headers.get("x-gl-state") === "stream";
      const bytes = stream ? null : new Uint8Array(await r.arrayBuffer());
      const own = await checkAnswer(secret, TO_HOST, { nonce: signed["x-gl-nonce"], status: r.status, headers: r.headers, body: bytes });
      if (!own) {
        let why = ""; try { why = String(JSON.parse(new TextDecoder().decode(bytes)).why || ""); } catch { why = ""; }
        console.warn("gloopy host: no answer of its own (" + r.status + (why ? ", " + why : "") + ")");
        return { state: "away" };
      }
      return { state: r.headers.get("x-gl-state"), status: r.status, headers: r.headers, body: stream ? r.body : bytes };
    } catch (e) { console.warn("gloopy host: not reached (" + String((e && e.message) || e).slice(0, 120) + ")"); return { state: "away" }; }
  }
  const read = (r) => { try { return JSON.parse(new TextDecoder().decode(r.body)); } catch { return {}; } };
  return {
    allowed: (user) => !!user && users.includes(String(user.email || "").trim().toLowerCase()),
    /** The account's computer, used as the cloud machines were: fetch(new Request("http://coder/state?…")). */
    box: (uid) => ({
      async fetch(req) {
        const u = new URL(req.url), headers = {};
        for (const k of ["content-type", "accept"]) { const v = req.headers.get(k); if (v) headers[k] = v; }
        const body = req.method === "GET" || req.method === "HEAD" ? null : new Uint8Array(await req.arrayBuffer());
        const r = await ask(uid, req.method, "/v1/gloopy/box" + u.pathname + u.search, { body, headers });
        if (r.state === "away") return waiting({ why: "offline" });
        if (r.state === "waiting") return waiting(read(r));
        const type = r.headers.get("content-type") || "application/json";
        return new Response(r.body, { status: r.status, headers: { "content-type": type, "cache-control": r.state === "stream" ? "no-cache, no-transform" : "no-store" } });
      },
    }),
    /** { state, place, old? } from the host's own records (never wakes it), or null when the host is away. */
    async status(uid) { const r = await ask(uid, "GET", "/v1/gloopy/status", { signal: AbortSignal.timeout(8000) }); return r.state === "host" && r.status === 200 ? read(r) : null; },
    async awake(uid) { const s = await this.status(uid); return !!s && s.state === "awake"; },
    async renew(uid, how) { const r = await ask(uid, "POST", "/v1/gloopy/renew", { body: JSON.stringify({ do: how }) }); return r.state === "host" ? read(r) : { ok: false, why: "offline" }; },
    async erase(uid) { const r = await ask(uid, "POST", "/v1/erase", { body: "{}" }); return r.state === "host" ? read(r) : { ok: false, why: "offline" }; },
    /** A tick's signature: { ok, at } or { ok: false }. */
    check: (request, body) => checkAsk(secret, TO_WORKER, { method: request.method, path: new URL(request.url).pathname, headers: request.headers, body }, { now: now() }),
  };
}

// ── THE LINE ──
const lineKey = (uid) => WAITING_PREFIX + uid + ".json";
async function readJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }
export async function readLine(bucket, uid) { const d = await readJson(bucket, lineKey(uid)); return d && Array.isArray(d.chats) ? d.chats.filter((x) => x && GLOOPY_CHAT_ID.test(String(x.id))) : []; }
/** A chat joins the line (once). True when it was not in it. */
export async function joinLine(bucket, user, id, why, now = Date.now()) {
  let joined = false;
  await updateJson(bucket, lineKey(user.id), (d) => {
    const chats = d && Array.isArray(d.chats) ? d.chats : [];
    joined = !chats.some((x) => x && x.id === id);
    return { uid: user.id, email: String(user.email || ""), chats: joined ? [...chats, { id, at: now, why }] : chats.map((x) => (x.id === id ? { ...x, why } : x)) };
  });
  return joined;
}
export async function leaveLine(bucket, uid, id) {
  if (!(await readLine(bucket, uid)).some((x) => x.id === id)) return;
  const r = await updateJson(bucket, lineKey(uid), (d) => (d && Array.isArray(d.chats) ? { ...d, chats: d.chats.filter((x) => x && x.id !== id) } : undefined));
  if (r && r.value && Array.isArray(r.value.chats) && !r.value.chats.length) await bucket.delete(lineKey(uid)).catch(() => {});
}
/**
 * THE LINE MOVES: the first chat in it sends what it kept (one job at a time: the next one goes when that ends). `coder`:
 * Coder's own API as that person. A chat whose start fails for a reason of its own is passed over after a while, its
 * messages still in its queue. Answers "sent", "waiting" or "none".
 */
export async function moveLine(bucket, coder, user) {
  for (const x of (await readLine(bucket, user.id)).sort((a, b) => a.at - b.at)) {
    const r = await coder(new Request("https://gofarther.dev/api/coder/projects/" + x.id + "/queue", { method: "POST", headers: { "content-type": "application/json" }, body: '{"flush":true}' }), user).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (r && r.status === 404) { await leaveLine(bucket, user.id, x.id); continue; }
    if (d.waiting === true) return "waiting";
    if (d.sent === true) { await leaveLine(bucket, user.id, x.id); return "sent"; }
    // (Nothing left to send, or that chat works already and sends it itself when it ends.)
    if (d.ok === true) { await leaveLine(bucket, user.id, x.id); continue; }
    return "waiting";
  }
  return "none";
}

// ── THE TICK ──
async function keysUnder(bucket, prefix) {
  const out = []; let cursor;
  do { const page = await bucket.list({ prefix, cursor }); out.push(...(page.objects || [])); cursor = page.truncated ? page.cursor : undefined; } while (cursor);
  return out;
}
const some = async (list, f) => { for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map((x) => f(x).catch(() => {}))); };
/**
 * Once a minute, from the host. Each tick is taken once: its time must be later than the last one's, in one conditional
 * write, so a request sent again (or two at once) does nothing. Only Gloopy's jobs, and only of accounts on the list.
 */
export async function hostTick(request, env, bucket, cloud, coder, now = Date.now()) {
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length > 100_000) return json({ error: "too large" }, 413);
  const c = await cloud.check(request, body);
  if (!c.ok) return json({ error: "not allowed", why: c.why === "clock" ? "clock" : "signature" }, 401);
  let taken = false, back = 0;
  await updateJson(bucket, TICK_KEY, (d) => {
    const last = Number(d && d.at) || 0;
    taken = c.at > last;
    if (!taken) return undefined;
    back = last && c.at - last <= GAP_MS ? Number(d.back) || 0 : c.at;
    return { at: c.at, back };
  });
  if (!taken) return json({ error: "not allowed", why: "repeated" }, 409);
  const mine = (x) => !!x && typeof x.uid === "string" && cloud.allowed({ email: x.email });
  const out = { ok: true };
  // The accounts that are gone: their computers go too, before anything else (whatever the list says).
  await some(await keysUnder(bucket, ERASE_PREFIX), async ({ key }) => { const uid = key.slice(ERASE_PREFIX.length).replace(/\.json$/, ""); const r = await cloud.erase(uid); if (r.ok) await bucket.delete(key); });
  // The jobs that ended are saved, tab open or not.
  out.jobs = await runWatchedJobs(env, { coder, only: (job) => GLOOPY_CHAT_ID.test(String(job.id)) && mine(job) }, now);
  // What waited goes out, then the schedules that are due.
  let moved = 0;
  await some(await keysUnder(bucket, WAITING_PREFIX), async ({ key }) => { const d = await readJson(bucket, key); if (mine(d) && (await moveLine(bucket, coder, { id: d.uid, email: d.email })) === "sent") moved++; });
  out.sent = moved;
  out.schedules = await runGloopySchedules(env, { coder }, now, { only: mine, back, once: true });
  // (Once an hour: the marks of runs from more than two days ago.)
  if (new Date(now).getUTCMinutes() === 7) for (const o of await keysUnder(bucket, RUNS_PREFIX)) { const at = Number((/-(\d{10,16})\.json$/.exec(o.key) || [])[1]); if (at && now - at > 2 * 24 * 60 * 60 * 1000) await bucket.delete(o.key).catch(() => {}); }
  return json(out, 200);
}
export { GLOOPY_ID, GLOOPY_CHAT_ID };
