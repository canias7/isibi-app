// REMOTE CONTROL, PHASE 1 (owner, 2026-12-10; docs/owner-notes.md): a local chat that runs in the desktop app can be watched
// and driven from the phone app. Nothing on the computer listens: the desktop app's main process calls these routes
// (outbound only, short polling), signed with its per-install desktop credential (coder-local.mjs desktopOk) and the
// person's sign-in. The phone app reads what the desktop published and leaves commands for it here.
//
// Stored in CODER_BUCKET (R2) only while a chat is connected, scrubbed of secrets, keyed by account + install + chat:
//   coder/<uid>/remote/<install>/computer.json      the computer: name, app version, last heartbeat, why it stopped
//   coder/<uid>/remote/<install>/chat/<chat>.json   one connected chat: title, folder, branch, status, mode, events, cards
//   coder/<uid>/remote/<install>/cmd/<id>.json      a command from the phone, until the desktop says it was done
//   coder/<uid>/remote/<install>/answered/<chat>/<pid>  a card answered from a phone (the first answer wins)
// The owner's kill switch: CODER_REMOTE_OFF = "on" turns every route off at once.
import { SECRET_RULES, privateKeyIn } from "../container/coder-secretscan.mjs";
import { desktopOk, signedIn, INSTALL_ID, DESKTOP_HEADER } from "./coder-local.mjs";
import { queueSync } from "./coder-ghlocal.mjs";
import { condUnsupported } from "./coder-store.mjs";

export const REMOTE_PREFIX = "/api/coder/remote/";
/** The oldest desktop relay this Worker talks to; older apps are told "Update the desktop app". */
export const REMOTE_PROTOCOL = 1;
/** A computer whose heartbeat is older than this is offline. The desktop beats every few seconds while a chat is connected. */
export const OFFLINE_MS = 15_000;
/** The heartbeat is written at most this often (each write is an R2 operation). */
export const BEAT_WRITE_MS = 5_000;
// APP OPEN, NO CHATS CONNECTED (live test 2026-12-10: the phone said "App closed" while the app was open): with "Let my phone
// open the app" on, the open app beats every APP_BEAT_MS with no chats (`app: true`). Each beat is two R2 reads; computer.json
// is written at most every APP_SEEN_MS (or when something changed), and such a computer counts as open for APP_ONLINE_MS.
// Quitting sends `bye`, so it shows closed at once. Per open app per hour: 60 requests, 120 reads (the credential check + computer.json), about 12 writes, no lists.
export const APP_BEAT_MS = 60_000;
export const APP_SEEN_MS = 5 * 60_000;
export const APP_ONLINE_MS = APP_SEEN_MS + 2 * APP_BEAT_MS;
export const MODES = ["default", "plan", "auto"];
export const KINDS = ["send", "stop", "answer", "mode", "rename", "archive"];
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const REMOTE_ID = /^[a-z0-9]{8,40}$/;
const MAX_EVENTS = 4000;
const MAX_CHAT_BYTES = 4_000_000;

// THE OPEN-THE-APP HELPER (owner, 2026-12-10; desktop/launcher/launcher.js): a tiny program on the computer, on only with
// "Let my phone open the app", that asks here every 2 minutes (owner, 2026-12-10) whether the phone wants the app opened. It can do nothing else.
//   coder/<uid>/remote/<install>/launcher.json  { hash, seen, computer, at }  (hash: SHA-256 of the helper's secret)
//   coder/<uid>/remote/<install>/open.json      { id, at }  the phone's one pending "open the app", until acked or stale
// COST (owner, 2026-12-10): a heartbeat is reads only (launcher.json, open.json). "Last seen" is written at most every
// LAUNCHER_SEEN_MS, and otherwise only when the phone asks, when the helper acks, or when a stale request is cleared.
export const LAUNCHER_HEADER = "x-coder-launcher";
/** How often the helper asks. */
export const LAUNCHER_POLL_MS = 120_000;
/** "Last seen" is written at most this often. */
export const LAUNCHER_SEEN_MS = 5 * 60_000;
/** The helper counts as running while its last seen is newer than this (one write interval plus two polls). */
export const LAUNCHER_ONLINE_MS = LAUNCHER_SEEN_MS + 2 * LAUNCHER_POLL_MS;
/** An "open the app" the helper has not acked by then is dropped. */
export const OPEN_TTL_MS = 5 * 60_000;
const UID = /^[A-Za-z0-9_-]{6,64}$/;
const SECRET = /^[A-Za-z0-9_-]{32,64}$/;
const sha256 = async (t) => { const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))); return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join(""); };
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** `<uid>.<install>.<secret>` -> its parts, or null. */
export function launcherParts(cred) {
  const m = /^([^.]+)\.([a-f0-9]{32})\.([^.]+)$/.exec(String(cred || ""));
  if (!m || !UID.test(m[1]) || !SECRET.test(m[3])) return null;
  return { uid: m[1], install: m[2], secret: m[3] };
}
/** Whether the helper behind a launcher record counts as running. */
export const launcherOnline = (rec, now = Date.now()) => !!(rec && rec.hash && now - (Number(rec.seen) || 0) < LAUNCHER_ONLINE_MS);

/** The five plain errors, each with the one button the phone shows. */
export const REMOTE_ERRORS = Object.freeze({
  signedout: { code: "signedout", title: "Signed out on the computer", text: "Sign in to the desktop app on that computer again.", button: "Try again" },
  offline: { code: "offline", title: "Computer offline", text: "The desktop app on that computer is closed, asleep or has no internet. A closed app can't be woken from here.", button: "Try again" },
  folder: { code: "folder", title: "Folder no longer exists", text: "This chat's folder was moved or deleted on the computer.", button: "Archive chat" },
  update: { code: "update", title: "Update the desktop app", text: "The desktop app on that computer is too old for remote control.", button: "Get the update" },
  off: { code: "off", title: "Remote control is turned off", text: "Remote control is turned off for now.", button: "Back to chats" },
});

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (code, status, extra = {}) => json({ error: (REMOTE_ERRORS[code] && REMOTE_ERRORS[code].title) || code, code, ...extra }, status);
const getJson = async (bucket, k, d) => { try { const o = await bucket.get(k); return o ? JSON.parse(await o.text()) : d; } catch { return d; } };
const putJson = (bucket, k, v) => bucket.put(k, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const base = (uid, install) => "coder/" + uid + "/remote/" + install + "/";
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

/** Whether the owner's kill switch is on. */
export const remoteOff = (env) => /^(on|1|true|yes)$/i.test(String((env && env.CODER_REMOTE_OFF) || "").trim());

/** Every secret the scanner knows, and private key blocks, hidden in a text. */
const RULES_G = SECRET_RULES.map((r) => new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : r.re.flags + "g"));
export function scrubText(s) {
  let t = String(s);
  for (const re of RULES_G) t = t.replace(re, "[secret hidden]");
  if (privateKeyIn(t)) t = t.replace(/-----BEGIN[ A-Z0-9_-]*PRIVATE KEY-----[\s\S]*?-----END[ A-Z0-9_-]*PRIVATE KEY-----/g, "[secret hidden]");
  return t;
}
/** A value with every string in it scrubbed (events and cards are plain JSON). */
export function scrub(v, depth = 0) {
  if (typeof v === "string") return scrubText(v);
  if (depth > 12 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => scrub(x, depth + 1));
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = scrub(x, depth + 1);
  return o;
}

/** A chat as the desktop published it, kept to what the phone needs, scrubbed. Null when it is not usable. */
export function chatSnap(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object" || !CHAT_ID.test(String(raw.chat || ""))) return null;
  const events = Array.isArray(raw.events) ? raw.events.filter((e) => e && typeof e === "object" && typeof e.type === "string").slice(-MAX_EVENTS) : [];
  const cards = Array.isArray(raw.cards) ? raw.cards.filter((c) => c && typeof c === "object" && typeof c.pid === "string" && c.pid).slice(0, 20) : [];
  const snap = scrub({
    chat: raw.chat, remoteId: REMOTE_ID.test(String(raw.remoteId || "")) ? raw.remoteId : "",
    name: str(raw.name, 80), title: str(raw.title, 200), folder: str(raw.folder, 1000), branch: str(raw.branch, 200),
    status: ["idle", "working", "waiting", "error"].includes(raw.status) ? raw.status : "idle",
    mode: MODES.includes(raw.mode) ? raw.mode : "default", folderGone: raw.folderGone === true, events, cards, at: now,
  });
  return snap;
}

/** A phone's command, checked: `{ kind, ... }` or null. Only Manual, Plan and Auto may be picked. */
export function commandOf(b) {
  if (!b || typeof b !== "object" || !KINDS.includes(b.kind)) return null;
  const c = { kind: b.kind };
  if (b.kind === "send") { c.text = str(b.text, 20_000).trim(); if (!c.text) return null; }
  if (b.kind === "answer") {
    c.pid = str(b.pid, 200); c.choice = str(b.choice, 40); if (!c.pid || !c.choice) return null;
    if (Array.isArray(b.answers)) c.answers = JSON.parse(JSON.stringify(b.answers)).slice(0, 4);
    if (typeof b.comment === "string") c.comment = b.comment.slice(0, 4000);
  }
  if (b.kind === "mode") { if (!MODES.includes(b.mode)) return null; c.mode = b.mode; }
  if (b.kind === "rename") { c.title = str(b.title, 80).trim(); if (!c.title) return null; }
  return c;
}

/** A computer's state as the phone sees it: online, or why not. */
export function computerState(comp, now = Date.now()) {
  if (!comp) return { online: false, reason: "offline" };
  if (comp.reason === "update") return { online: false, reason: "update" };
  if (comp.reason === "signedout") return { online: false, reason: "signedout" };
  const online = !comp.bye && now - (Number(comp.seen) || 0) < (comp.app ? APP_ONLINE_MS : OFFLINE_MS);
  return { online, reason: online ? "" : "offline" };
}

async function listKeys(bucket, prefix) {
  const out = []; let cursor;
  for (let i = 0; i < 20; i++) {
    const r = await bucket.list({ prefix, cursor });
    for (const o of r.objects || []) out.push(o.key);
    if (!r.truncated) break; cursor = r.cursor;
  }
  return out;
}
const randomId = () => { const b = new Uint8Array(9); crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); };

/** POST /api/coder/remote/sync from the desktop app's main process: publish, heartbeat and pull the commands, in one call. */
async function desktopSync(request, env, bucket, uid, install, now) {
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  const k = base(uid, install);
  const was = await getJson(bucket, k + "computer.json", null);
  if (!(Number(b.protocol) >= REMOTE_PROTOCOL)) {
    await putJson(bucket, k + "computer.json", { ...(was || {}), install, reason: "update", seen: now });
    return fail("update", 426);
  }
  const bye = ["quit", "signedout", "off"].includes(b.bye) ? b.bye : "";
  // (`app`: only "the app is open", no chats to publish, no commands to pull: no list, a write at most every APP_SEEN_MS.)
  const app = b.app === true && !bye && !(Array.isArray(b.chats) && b.chats.length) && !(Array.isArray(b.gone) && b.gone.length) && !(Array.isArray(b.done) && b.done.length);
  const comp = { install, computer: str(b.computer, 80) || (was && was.computer) || "", version: str(b.version, 40), seen: now, reason: bye === "signedout" ? "signedout" : "", bye: !!bye, hidden: b.hidden === true, ...(app ? { app: true } : {}) };
  const changed = !was || was.computer !== comp.computer || was.version !== comp.version || was.reason !== comp.reason || !!was.bye !== comp.bye || !!was.hidden !== comp.hidden || !!was.app !== app;
  if (changed || now - (Number(was.seen) || 0) >= (app ? APP_SEEN_MS : BEAT_WRITE_MS)) await putJson(bucket, k + "computer.json", comp);
  // GITHUB'S COMMANDS FOR THIS ACCOUNT (2026-12-10, src/coder-ghlocal.mjs): asked for with `gh: true` (one read), done ones
  // sent back in `ghDone` (a write only then). They belong to the account, not to a chat or a computer: the first open
  // desktop app to pick one up runs it.
  const gh = b.gh === true || (Array.isArray(b.ghDone) && b.ghDone.length) ? await queueSync(bucket, uid, (Array.isArray(b.ghDone) ? b.ghDone : []).slice(0, 50)) : [];
  if (app) return json({ ok: true, commands: [], gh, poll: APP_BEAT_MS });
  // The chats that changed since the last call; a chat keeps the remote id it was first given (reopening reattaches).
  for (const raw of (Array.isArray(b.chats) ? b.chats : []).slice(0, 50)) {
    const s = chatSnap(raw, now);
    if (!s) continue;
    const old = await getJson(bucket, k + "chat/" + s.chat + ".json", null);
    if (old && old.remoteId) s.remoteId = old.remoteId;
    if (!s.remoteId) s.remoteId = randomId();
    let text = JSON.stringify(s);
    while (text.length > MAX_CHAT_BYTES && s.events.length > 10) { s.events = s.events.slice(Math.ceil(s.events.length / 4)); text = JSON.stringify(s); }
    await bucket.put(k + "chat/" + s.chat + ".json", text, { httpMetadata: { contentType: "application/json" } });
  }
  // Chats disconnected or archived on the computer: nothing left behind.
  for (const chat of (Array.isArray(b.gone) ? b.gone : []).filter((c) => CHAT_ID.test(String(c))).slice(0, 50)) await dropChat(bucket, k, chat);
  const done = new Set((Array.isArray(b.done) ? b.done : []).map(String));
  for (const id of done) if (/^[\w-]{6,60}$/.test(id)) await bucket.delete(k + "cmd/" + id + ".json");
  const commands = [];
  for (const key of (await listKeys(bucket, k + "cmd/")).sort()) {
    const id = key.slice((k + "cmd/").length).replace(/\.json$/, "");
    if (done.has(id)) continue;
    const c = await getJson(bucket, key, null);
    if (c) commands.push(c);
  }
  return json({ ok: true, commands, gh, poll: commands.length ? 1000 : 3000 });
}

async function dropChat(bucket, k, chat) {
  await bucket.delete(k + "chat/" + chat + ".json");
  for (const key of await listKeys(bucket, k + "answered/" + chat + "/")) await bucket.delete(key);
}

/** POST /api/coder/remote/launcher-key from the desktop app's main process: `{ on }`. On: a new secret for the helper (only
 *  its hash is kept); off: the helper's record and any pending request are deleted, so its secret stops working at once. */
async function launcherKey(request, bucket, uid, install, now) {
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  const k = base(uid, install);
  if (b.on !== true) { await bucket.delete(k + "launcher.json"); await bucket.delete(k + "open.json"); return json({ ok: true, on: false }); }
  if (!UID.test(uid)) return json({ error: "this account can't use the helper" }, 400);
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
  const secret = b64u(bytes);
  await putJson(bucket, k + "launcher.json", { hash: await sha256(secret), seen: 0, computer: str(b.computer, 80), at: now });
  return json({ ok: true, on: true, credential: uid + "." + install + "." + secret, poll: LAUNCHER_POLL_MS });
}

/** POST /api/coder/remote/launcher from the helper: `{ installId, ack? }`. Heartbeat + the pending "open", or an ack. Nothing else. */
async function launcherCall(request, bucket, now) {
  if (request.headers.get("origin") !== null) return json({ error: "only the helper can do this" }, 403);
  const p = launcherParts(request.headers.get(LAUNCHER_HEADER));
  if (!p) return json({ error: "not the helper" }, 401);
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  if (!b || typeof b !== "object" || String(b.installId || "") !== p.install) return json({ error: "not the helper" }, 401);
  // (Only a heartbeat or an ack: any other field is refused, so this route can never carry a command, a file or a message.)
  if (Object.keys(b).some((x) => x !== "installId" && x !== "ack")) return json({ error: "the helper can only ask whether to open the app" }, 400);
  if (b.ack !== undefined && typeof b.ack !== "string") return json({ error: "bad ack" }, 400);
  const k = base(p.uid, p.install);
  const rec = await getJson(bucket, k + "launcher.json", null);
  if (!rec || !rec.hash || rec.hash !== (await sha256(p.secret))) return json({ error: "turned off on this computer", code: "revoked" }, 401);
  let open = await getJson(bucket, k + "open.json", null);
  if (open && b.ack !== undefined && b.ack === String(open.id)) { await bucket.delete(k + "open.json"); open = null; }
  if (open && now - (Number(open.at) || 0) > OPEN_TTL_MS) { await bucket.delete(k + "open.json"); open = null; }
  if (now - (Number(rec.seen) || 0) >= LAUNCHER_SEEN_MS) await putJson(bucket, k + "launcher.json", { ...rec, seen: now });
  return json({ ok: true, open: open ? { kind: "open", id: open.id } : null, poll: LAUNCHER_POLL_MS });
}

/** The phone's "Open the app on my computer": one pending request, for a computer whose helper is running and app is not. */
async function phoneOpenApp(bucket, uid, install, now) {
  if (!INSTALL_ID.test(install)) return json({ error: "bad computer" }, 400);
  const k = base(uid, install);
  const rec = await getJson(bucket, k + "launcher.json", null);
  if (!launcherOnline(rec, now)) return json({ error: "The helper on that computer isn't running.", code: "nohelper" }, 409);
  const comp = await getJson(bucket, k + "computer.json", null);
  if (computerState(comp, now).online) return json({ ok: true, already: true });
  const old = await getJson(bucket, k + "open.json", null);
  if (old && now - (Number(old.at) || 0) <= OPEN_TTL_MS) return json({ ok: true, id: old.id });
  const id = String(now).padStart(14, "0") + "-" + randomId();
  await putJson(bucket, k + "open.json", { id, at: now });
  return json({ ok: true, id });
}

/** The phone's list: each computer with its connected chats, grouped by computer. */
async function phoneList(bucket, uid, now) {
  const root = "coder/" + uid + "/remote/";
  const keys = await listKeys(bucket, root);
  const installs = [...new Set(keys.map((x) => x.slice(root.length).split("/")[0]).filter((x) => INSTALL_ID.test(x)))];
  const computers = [];
  for (const install of installs) {
    const k = base(uid, install);
    const comp = await getJson(bucket, k + "computer.json", null);
    const chats = [];
    for (const key of keys.filter((x) => x.startsWith(k + "chat/"))) {
      const c = await getJson(bucket, key, null);
      if (!c || !c.chat) continue;
      chats.push({ chat: c.chat, remoteId: c.remoteId, title: c.title || c.name || "Local chat", folder: c.folder, branch: c.branch, status: c.status, mode: c.mode, waiting: (c.cards || []).length > 0, at: c.at });
    }
    // APP CLOSED (2026-12-10): the helper is running but the app is not, so the phone can open it.
    const st = computerState(comp, now);
    let rec = null, opening = false;
    if (!st.online && st.reason === "offline") {
      rec = await getJson(bucket, k + "launcher.json", null);
      if (!launcherOnline(rec, now)) rec = null;
      else { const o = await getJson(bucket, k + "open.json", null); opening = !!(o && now - (Number(o.at) || 0) <= OPEN_TTL_MS); }
    }
    // (No empty computers, except an open app with the helper on: "Online, no chats connected", no Open button.)
    const appOpen = !!(st.online && comp && comp.app);
    if (!chats.length && !rec && !appOpen) continue;
    const name = (comp && comp.computer) || (rec && rec.computer) || "Computer";
    computers.push({ install, computer: name, ...st, ...(appOpen ? { appOpen: true } : {}), ...(rec ? { reason: "appclosed", appClosed: true, opening } : {}), chats: chats.sort((a, b) => (b.at || 0) - (a.at || 0)) });
  }
  return json({ ok: true, computers });
}

async function phoneChat(bucket, uid, install, chat, now) {
  const k = base(uid, install);
  const c = await getJson(bucket, k + "chat/" + chat + ".json", null);
  if (!c) return json({ error: "This chat is no longer connected.", code: "gone" }, 404);
  const comp = await getJson(bucket, k + "computer.json", null);
  const answered = (await listKeys(bucket, k + "answered/" + chat + "/")).map((x) => x.split("/").pop());
  const queued = [];
  for (const key of await listKeys(bucket, k + "cmd/")) { const x = await getJson(bucket, key, null); if (x && x.chat === chat && x.kind === "send") queued.push({ id: x.id, text: x.text }); }
  const st = computerState(comp, now);
  const reason = c.folderGone ? "folder" : st.reason;
  return json({ ok: true, chat: { ...c, cards: (c.cards || []).filter((x) => !answered.includes(x.pid)) }, computer: (comp && comp.computer) || "Computer", online: st.online && !c.folderGone, reason, error: reason ? REMOTE_ERRORS[reason] : null, queued });
}

async function phoneCommand(request, bucket, uid, now) {
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  if (b && b.kind === "openApp") return phoneOpenApp(bucket, uid, String(b.install || ""), now);
  const install = String(b.install || ""), chat = String(b.chat || "");
  if (!INSTALL_ID.test(install) || !CHAT_ID.test(chat)) return json({ error: "bad chat" }, 400);
  const c = commandOf(b);
  if (!c) return json({ error: "That can't be done from the phone." }, 400);
  const k = base(uid, install);
  const rec = await getJson(bucket, k + "chat/" + chat + ".json", null);
  if (!rec) return json({ error: "This chat is no longer connected.", code: "gone" }, 404);
  if (c.kind === "answer") {
    // FIRST ANSWER WINS: a card already answered (here, or on the computer, which drops it from the published cards) is closed.
    if (!(rec.cards || []).some((x) => x.pid === c.pid)) return json({ error: "Already answered.", code: "answered" }, 409);
    const mark = k + "answered/" + chat + "/" + encodeURIComponent(c.pid);
    // (2026-12-18: the mark is written only if it is not there yet (If-None-Match: *, as coder-store.mjs updateJson writes a
    //  new file), so two answers sent at the same moment can't both be taken: the second finds the mark made and is closed.)
    let made;
    try { made = await bucket.put(mark, String(now), { onlyIf: new Headers({ "if-none-match": "*" }) }); }
    catch (e) {
      if (!condUnsupported(e)) throw e;
      if (await bucket.head(mark)) return json({ error: "Already answered.", code: "answered" }, 409);
      made = await bucket.put(mark, String(now));
    }
    if (made === null) return json({ error: "Already answered.", code: "answered" }, 409);
  }
  const id = String(now).padStart(14, "0") + "-" + randomId();
  await putJson(bucket, k + "cmd/" + id + ".json", { id, chat, at: now, ...c });
  // ARCHIVED FROM THE PHONE: gone from the list at once (no dead entry); the computer archives its own copy when it pulls this.
  if (c.kind === "archive") await dropChat(bucket, k, chat);
  const comp = await getJson(bucket, k + "computer.json", null);
  const st = computerState(comp, now);
  return json({ ok: true, id, queued: !st.online });
}

/** Every /api/coder/remote/* call. `deps`: authUser and coderAllowed, as the other routes take them. */
export async function handleRemote(request, env, deps, { now = Date.now() } = {}) {
  if (remoteOff(env)) return fail("off", 403);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return json({ error: "storage is not available" }, 503);
  const url = new URL(request.url);
  const what = url.pathname.slice(REMOTE_PREFIX.length);
  // THE HELPER: its own narrow secret, no sign-in (the app is closed). Before the sign-in check on purpose.
  if (what === "launcher") return request.method === "POST" ? launcherCall(request, bucket, now) : json({ error: "method" }, 405);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  if (what === "launcher-key") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    if (request.headers.get("origin") !== null) return json({ error: "only the desktop app can do this" }, 403);
    const cred = String(request.headers.get(DESKTOP_HEADER) || "");
    if (!(await desktopOk(env, bucket, uid, cred))) return json({ error: "only the desktop app can do this" }, 403);
    return launcherKey(request, bucket, uid, cred.split(".")[0], now);
  }
  if (what === "sync") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    // ONLY THE DESKTOP APP'S MAIN PROCESS (a page's POST always has an Origin) with this account's credential for its install.
    if (request.headers.get("origin") !== null) return json({ error: "only the desktop app can do this" }, 403);
    const cred = String(request.headers.get(DESKTOP_HEADER) || "");
    if (!(await desktopOk(env, bucket, uid, cred))) return json({ error: "only the desktop app can do this" }, 403);
    return desktopSync(request, env, bucket, uid, cred.split(".")[0], now);
  }
  if (what === "list" && request.method === "GET") return phoneList(bucket, uid, now);
  if (what === "chat" && request.method === "GET") {
    const install = String(url.searchParams.get("install") || ""), chat = String(url.searchParams.get("chat") || "");
    if (!INSTALL_ID.test(install) || !CHAT_ID.test(chat)) return json({ error: "bad chat" }, 400);
    return phoneChat(bucket, uid, install, chat, now);
  }
  if (what === "command" && request.method === "POST") return phoneCommand(request, bucket, uid, now);
  return json({ error: "not found" }, 404);
}
