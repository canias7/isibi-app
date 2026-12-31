// NOTIFICATIONS ON YOUR PHONE AND COMPUTER, LIKE CLAUDE CODE'S (owner, 2026-11-07, item 8: "no phone
// notifications"). Claude Code's docs (mobile, remote-control; read 2026-11-07): a push "when a long-running
// task finishes or when it needs a decision from you", or one asked for in the prompt ("notify me when the
// tests finish"); two switches, "Push when Claude decides" and "Push when actions required" (its questions
// and permission prompts); none while you are focused on the session. Here: Web Push (RFC 8030) from
// Coder's Worker, signed with Coder's own key (VAPID, RFC 8292), each message encrypted for its device
// (RFC 8291); the page's service worker (public/sw.js) shows it, and a tap opens the chat.

import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { updateJson } from "./coder-store.mjs";
import { seal, unseal } from "./coder-github.mjs";
import { phoneKey, sendNative } from "./coder-push-native.mjs";
import { isPlace, teamOf } from "./team-place.mjs";
import { listOf } from "./team-one.mjs";
import { team } from "./team-ledger.mjs";
import { teamsOn } from "./plan-config.mjs";

/** Where a device's subscription may point: the browsers' own push services only (never any other address). */
export const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
/** The owner looking at a chat this recently (its page visible and focused) gets no push about it. */
export const PRESENCE_MS = 45_000;
/** A Mate job this long or longer that finishes is worth a push. (A Coder chat's every finish is, since 2026-12-24.) */
export const LONG_JOB_MS = 3 * 60_000;
export const MAX_DEVICES = 10;
/** Pushes one job may ask for itself (the notify tool). */
export const NOTIFY_MAX = 3;
const VAPID_KEY = "coder/push/vapid.json";
export const pushKey = (uid) => "coder/" + uid + "/push.json";
export const seenKey = (uid) => "coder/" + uid + "/seen.json";
/** What the account's cloud chats had to tell lately, for its open pages and the desktop app (keepNews). */
export const newsKey = (uid) => "coder/" + uid + "/news.json";
export const NEWS_KEEP = 20, NEWS_MAX_AGE_MS = 24 * 3600_000;

const te = new TextEncoder();
export const b64u = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const unb64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/**
 * ONE MESSAGE FOR ONE DEVICE (RFC 8291, "aes128gcm"): `uaPublic` (65 bytes) and `authSecret` (16) come from
 * its subscription. The sender's ECDH key pair (`as`) and the `salt` are made fresh unless given (the RFC's
 * own example, in the tests). Answers the body to send.
 */
export async function encryptPush(uaPublic, authSecret, plaintext, { as = null, salt = null, rs = 4096 } = {}) {
  const pair = as || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const ua = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, pair.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(te.encode("WebPush: info\u0000"), uaPublic, asPublic), 32);
  const s = salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(s, ikm, te.encode("Content-Encoding: aes128gcm\u0000"), 16);
  const nonce = await hkdf(s, ikm, te.encode("Content-Encoding: nonce\u0000"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));
  const head = new Uint8Array(21 + asPublic.length);
  head.set(s, 0);
  new DataView(head.buffer).setUint32(16, rs);
  head[20] = asPublic.length;
  head.set(asPublic, 21);
  return concat(head, ct);
}

/** CODER'S OWN PUSH KEY (VAPID): made the first time, kept sealed. { jwk (private), publicKey (base64url) }. */
export async function vapidKeys(env, bucket) {
  const read = async () => { const o = await bucket.get(VAPID_KEY); if (!o) return null; try { const k = await unseal(env, JSON.parse(await o.text()).box); return k && k.jwk && k.publicKey ? k : null; } catch { return null; } };
  const had = await read();
  if (had) return had;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const made = { jwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicKey: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))) };
  await bucket.put(VAPID_KEY, JSON.stringify({ box: await seal(env, made) }), { httpMetadata: { contentType: "application/json" } });
  // Two first sends at once: whichever key was kept is the one used.
  return (await read()) || made;
}
/** The signed note that says a push comes from Coder (RFC 8292; ES256), for one push service. */
export async function vapidJwt(vapid, endpoint, now = Date.now()) {
  const head = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: "https://gofarther.dev" })));
  const key = await crypto.subtle.importKey("jwk", { ...vapid.jwk, key_ops: ["sign"] }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(head + "." + body)));
  return head + "." + body + "." + b64u(sig);
}
/** One push to one device. */
export async function sendPush(sub, data, vapid, { fetchFn = fetch, urgency = "normal", ttl = 86400, now = Date.now() } = {}) {
  const body = await encryptPush(unb64u(sub.p256dh), unb64u(sub.auth), te.encode(JSON.stringify(data)));
  return fetchFn(sub.endpoint, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(ttl), urgency, authorization: "vapid t=" + (await vapidJwt(vapid, sub.endpoint, now)) + ", k=" + vapid.publicKey }, body });
}

// ── THE OWNER'S DEVICES AND SWITCHES ─────────────────────────────────────────
/** { decides, actions, subs: [{ endpoint, p256dh, auth, at }] } (the devices kept sealed). */
export async function readPush(env, bucket, uid) {
  const o = await bucket.get(pushKey(uid));
  let rec = null;
  try { rec = o ? JSON.parse(await o.text()) : null; } catch { rec = null; }
  return openPush(env, rec);
}
async function openPush(env, rec) {
  let subs = [];
  if (rec && rec.box) { try { const s = await unseal(env, rec.box); subs = Array.isArray(s) ? s : []; } catch { subs = []; } }
  return { decides: !(rec && rec.decides === false), actions: !(rec && rec.actions === false), subs };
}
/**
 * Changes them as they are at the moment of writing (2026-12-22: two devices turned on at once, or a switch while a device was
 * added, each wrote over what the other had saved). `fn(cfg)` gives the new ones, which are returned.
 */
export async function changePush(env, bucket, uid, fn) {
  let next = null;
  await updateJson(bucket, pushKey(uid), async (rec) => { next = { ...fn(await openPush(env, rec)) }; next.subs = next.subs.slice(-MAX_DEVICES); return { decides: next.decides !== false, actions: next.actions !== false, box: await seal(env, next.subs) }; }, { tries: 10 });
  return next;
}
/** A device's subscription, checked: a browser push service's https address and its two keys. */
export function cleanSub(s) {
  if (!s || typeof s !== "object" || typeof s.endpoint !== "string" || s.endpoint.length > 1000) return null;
  let u;
  try { u = new URL(s.endpoint); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || !PUSH_HOSTS.test(u.hostname)) return null;
  const k = s.keys || {};
  const p256dh = String(k.p256dh || ""), auth = String(k.auth || "");
  if (!/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) return null;
  try { if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) return null; } catch { return null; }
  return { endpoint: u.href, p256dh, auth };
}

/** A phone's token now belongs to this account: another account that had it on the same phone no longer sends there. */
export async function takePhone(env, bucket, uid, sub) {
  const key = await phoneKey(sub.token), o = await bucket.get(key);
  let was = null; try { was = o ? JSON.parse(await o.text()) : null; } catch { was = null; }
  if (was && was.uid && was.uid !== uid) await changePush(env, bucket, was.uid, (c) => ({ ...c, subs: c.subs.filter((x) => x.endpoint !== sub.endpoint) }));
  if (!was || was.uid !== uid) await bucket.put(key, JSON.stringify({ uid }), { httpMetadata: { contentType: "application/json" } });
}
/** Off on this phone: its record goes too, when it is this account's. */
export async function dropPhone(bucket, uid, endpoint) {
  const token = /^(?:ios|android):(.+)$/.exec(String(endpoint || "")); if (!token || typeof bucket.delete !== "function") return;
  const key = await phoneKey(token[1]), o = await bucket.get(key);
  let was = null; try { was = o ? JSON.parse(await o.text()) : null; } catch { was = null; }
  if (was && was.uid === uid) await bucket.delete(key);
}

/**
 * WHERE A PERSON'S DEVICES ARE (2026-12-31): turned on in their own account or in their team's place, as Messages tells them (messages-notify.mjs pushTo).
 * Settings says "On for this computer" in both, and what a team's task had to tell reached no device turned on in Personal. → { at: `uid`, then the
 * other place; link: which place a notification's address is about (public/auth.js goes there), "" without a team }.
 */
export async function deviceHomes(env, bucket, uid) {
  const only = { at: [uid], link: "" };
  if (!teamsOn(env)) return only;
  try {
    if (isPlace(uid)) { const { person } = await team(env, teamOf(uid), "member", { place: uid }); return person ? { at: [uid, person.uid], link: "at=" + uid + "&by=" + encodeURIComponent(person.uid) } : only; }
    const ids = (await listOf(bucket, uid)).teams.filter((t) => /^[0-9a-f]{12}$/.test(t)).slice(0, 50), all = (await Promise.all(ids.map((id) => team(env, id, "member", { uid })))).map((r) => r.person && r.person.place).filter(isPlace);
    return all.length ? { at: [uid, ...all], link: "at=" + encodeURIComponent(uid) } : only;
  } catch (e) { console.log("coder: devices elsewhere not read: " + String((e && e.message) || e).slice(0, 120)); return only; }
}
/** Whose a place in a team is; anybody else is themselves. */
export const personOf = async (env, uid) => (teamsOn(env) && isPlace(uid) ? ((await team(env, teamOf(uid), "member", { place: uid })).person || { uid }).uid : uid);
/** Their devices, each once: [{ ...sub, of: where it is kept }]. */
export async function devicesAt(env, bucket, at) {
  const out = new Map();
  for (const uid of at) for (const s of (await readPush(env, bucket, uid)).subs) if (!out.has(s.endpoint)) out.set(s.endpoint, { ...s, of: uid });
  return [...out.values()];
}

/**
 * A PUSH TO THE OWNER'S DEVICES. `kind`: "decides" (a long job finished, or Coder was asked to tell them) or
 * "actions" (Coder needs their answer), each with its switch. None about a chat they are looking at. A device
 * the push service says is gone is forgotten.
 */
export async function notifyOwner(env, uid, { kind, title, body, chat = "" }, { fetchFn = fetch, now = Date.now(), force = false } = {}) {
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return { sent: 0, why: "no storage" };
  const cfg = await readPush(env, bucket, uid), { at, link } = await deviceHomes(env, bucket, uid), subs = await devicesAt(env, bucket, at);
  if (!subs.length) return { sent: 0, why: "no devices" };
  if (!force && (kind === "actions" ? !cfg.actions : !cfg.decides)) return { sent: 0, why: "off" };
  if (chat && !force) {
    const o = await bucket.get(seenKey(uid));
    let seen = null;
    try { seen = o ? JSON.parse(await o.text()) : null; } catch { seen = null; }
    if (seen && seen.id === chat && now - Number(seen.at) < PRESENCE_MS) return { sent: 0, why: "watching" };
  }
  const vapid = await vapidKeys(env, bucket);
  // (`tag`: a newer one about the same chat takes the older one's place on the device. The first Mate's chat has one name in every place.)
  // Gloopy's chat (GLOOPY_ID in coder-routes.mjs) opens in its own tab, /gloopy: that one, as there are several (gloopys.js load).
  const data = { title: String(title || "Coder").slice(0, 120), body: String(body || "").replace(/\s+/g, " ").trim().slice(0, 240), tag: (chat || "coder") + (isPlace(uid) ? "-" + teamOf(uid) : ""), url: GLOOPY_CHAT_ID.test(chat) ? "/gloopy?chat=" + encodeURIComponent(chat) : chat ? "/?chat=" + encodeURIComponent(chat) : "/" };
  if (link) data.url += (chat ? "&" : "?") + link; // (which place it is about)
  let sent = 0;
  const gone = [];
  for (const s of subs) {
    // (A PHONE APP, 2026-12-25: through Apple or Google. One that waits for its keys stays on the list.)
    if (s.native) {
      const r = await sendNative(env, s, data, { fetchFn, now, urgent: kind === "actions" }).catch((e) => { try { console.log("coder: phone push " + String((e && e.message) || e).slice(0, 120)); } catch { /* none */ } return null; });
      if (r && r.gone) gone.push(s); else if (r && r.ok) sent++; else if (r && r.why && r.why !== "off") { try { console.log("coder: phone push refused: " + s.native + " " + r.why.slice(0, 80)); } catch { /* none */ } }
      continue;
    }
    const r = await sendPush(s, data, vapid, { fetchFn, urgency: kind === "actions" ? "high" : "normal", now }).catch(() => null);
    if (r && (r.status === 404 || r.status === 410)) gone.push(s);
    else if (r && r.ok) sent++;
  }
  for (const of of new Set(gone.map((s) => s.of))) await changePush(env, bucket, of, (now2) => ({ ...now2, subs: now2.subs.filter((s) => !gone.some((g) => g.endpoint === s.endpoint)) }));
  return { sent, gone: gone.length };
}

/**
 * THE OWNER IS LOOKING AT A CHAT, or stopped looking (2026-12-24). A page's live stream says "looking" for minutes with the word
 * it began with (`began`): one that began before the page said it stopped no longer counts. Leaving a chat is told at once, so a
 * turn that ends a moment later is told too (PRESENCE_MS alone kept it quiet for 45 seconds).
 */
export async function markSeen(bucket, uid, id, { now = Date.now(), began = now } = {}) {
  const was = await readJson(bucket, seenKey(uid));
  if (was && was.left === id && began <= Number(was.at)) return;
  if (!was || was.id !== id || now - Number(was.at) > 15_000) await bucket.put(seenKey(uid), JSON.stringify({ id, at: now }), { httpMetadata: { contentType: "application/json" } });
}
export async function markLeft(bucket, uid, id, now = Date.now()) {
  const was = await readJson(bucket, seenKey(uid));
  if (was && was.id && was.id !== id) return;
  await bucket.put(seenKey(uid), JSON.stringify({ id: "", left: id, at: now }), { httpMetadata: { contentType: "application/json" } });
}
const readJson = async (bucket, key) => { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } };

/** The steps a cloud chat waits on the owner with, each closed by its own `permanswer`. */
const ASKS = new Set(["question", "permission", "secret", "writeask", "runask", "elicit"]);
/**
 * THE CLOUD CHATS' NEWS, KEPT FOR THE PAGES THAT ARE OPEN (2026-12-24): the desktop app has no push of its own, and the sidebar
 * showed "Waiting for you" only for the chat on screen. `events`: a chat's new steps; `told`: what of them is worth telling
 * (pushesFor, secrets already hidden). Kept: which chats wait on a card now (`asks`), and the last NEWS_KEEP things to tell.
 */
export async function keepNews(bucket, uid, chat, events, told, now = Date.now()) {
  const list = (Array.isArray(events) ? events : []).filter((e) => e && (ASKS.has(e.type) || ["permanswer", "done", "error", "stopped", "user"].includes(e.type)));
  if (!list.length && !told.length) return;
  await updateJson(bucket, newsKey(uid), (rec) => {
    const asks = { ...((rec && rec.asks) || {}) }, news = rec && Array.isArray(rec.news) ? rec.news : [], had = asks[chat];
    for (const e of list) {
      // (Several can wait at once, its helpers' too: it waits until each has its answer. `more`: those before the newest. 2026-12-31.)
      const was = asks[chat], rest = was ? [...(Array.isArray(was.more) ? was.more : []), was.pid].filter((p) => p !== String(e.pid)).slice(-20) : [];
      if (ASKS.has(e.type) && e.pid) asks[chat] = { pid: String(e.pid), at: now, ...(rest.length ? { more: rest } : {}) };
      else if (e.type === "permanswer") { if (was && rest.length) { const pid = rest.pop(); asks[chat] = { pid, at: was.at, ...(rest.length ? { more: rest } : {}) }; } else delete asks[chat]; }
      else if (e.type !== "error" && !ASKS.has(e.type)) delete asks[chat];
    }
    if (!told.length && JSON.stringify(had) === JSON.stringify(asks[chat])) return undefined;
    // (Two in the same millisecond keep their order: each is a little later than the last.)
    let at = Math.max(now, ...news.map((n) => Number(n.at) + 1));
    const add = told.map((t) => ({ id: chat, at: at++, what: t.kind === "actions" ? "ask" : t.end ? "end" : "tell", kind: t.kind, title: String(t.title || "").slice(0, 120), body: String(t.body || "").replace(/\s+/g, " ").trim().slice(0, 240) }));
    return { asks, news: [...news.filter((n) => now - Number(n.at) < NEWS_MAX_AGE_MS), ...add].slice(-NEWS_KEEP) };
  }).catch(() => {});
}
/** A chat whose job is over (saved, stopped or lost) waits on no card any more; a deleted one leaves nothing here. */
export async function closeNews(bucket, uid, chat, { gone = false } = {}) {
  await updateJson(bucket, newsKey(uid), (rec) => (rec && ((rec.asks && rec.asks[chat]) || (gone && (rec.news || []).some((n) => n.id === chat))) ? { asks: Object.fromEntries(Object.entries(rec.asks || {}).filter(([k]) => k !== chat)), news: (rec.news || []).filter((n) => !gone || n.id !== chat) } : undefined)).catch(() => {});
}
export async function readNews(bucket, uid, now = Date.now()) {
  const rec = await readJson(bucket, newsKey(uid));
  return { asks: Object.keys((rec && rec.asks) || {}), news: ((rec && rec.news) || []).filter((n) => now - Number(n.at) < NEWS_MAX_AGE_MS) };
}
/** A Coder turn that ended with an error, no answer after it: its words, else "". */
export function brokeOff(events) {
  const last = (Array.isArray(events) ? events : []).filter((e) => e && ["done", "error", "stopped", "question", "permission", "secret"].includes(e.type)).at(-1);
  return last && last.type === "error" ? String(last.text || "It ended with an error.") : "";
}
/** The push for such a turn. */
export const brokePush = (meta, text) => ({ kind: "decides", end: true, title: "Coder stopped · " + String((meta && (meta.title || meta.repo)) || "a chat").slice(0, 80), body: text });

/** One line for a card that waits: what Coder wants to do. */
export function permissionLine(e) {
  const cut = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (e.tool === "plan") return "Approve it, or say what to change.";
  if (e.tool === "bash") return "Run: " + cut(e.desc || (Array.isArray(e.lines) ? e.lines[0] : ""));
  if (e.tool === "write" || e.tool === "edit") return (e.tool === "edit" ? "Edit " : "Write ") + cut(e.path);
  if (e.tool === "web_fetch") { let host = ""; try { host = new URL(String(e.url)).hostname; } catch { host = cut(e.url); } return "Fetch a page from " + host; }
  // (A CONNECTOR'S TOOL IN PLAIN WORDS, 2026-12-30: "Use Linear: create_issue" was its own name for computers. A task's time as well: "0 9 * * *".)
  if (e.tool === "connector") return appStep(cut(e.what)) || "It asks to use one of your apps.";
  if (e.tool === "cron_create") return cut(e.what).replace(/^Schedule a prompt \([^)]*\)/, "Schedule a message");
  if (e.tool === "create_scheduled_task") return cut(String(e.what || "").replace(/^(Create the scheduled task “[^”]*”), [\s\S]*$/, "$1"));
  return cut(e.what) || "It needs your OK.";
}
/** "Use Linear: create_issue": Linear: Create issue. */
const appStep = (what) => { const m = /^(?:Use )?([^:]{1,120}): (\S[\s\S]*)$/.exec(String(what || "")), t = m ? toolWords(m[2]) : ""; return m && t ? m[1] + ": " + t : String(what || ""); };
/** "create_issue", "createIssue", "Create-Issue": Create issue. */
const toolWords = (t) => { const w = String(t).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_\-./]+/g, " ").replace(/\s+/g, " ").trim(), l = /[a-z]/.test(w) && !/ /.test(String(t).trim()) ? w.toLowerCase().replace(/\b(?:id|url|sql|api|pdf|csv)\b/g, (x) => x.toUpperCase()) : w; return l ? l[0].toUpperCase() + l.slice(1) : ""; };
/**
 * WHAT A JOB'S NEW STEPS ASK TO BE PUSHED (they reach Coder's Worker every few seconds as the job goes):
 * Coder's own `notify` (asked for, or news worth it), its question, a key it needs or an environment change it
 * proposes (actions required), and the end of the turn (a Mate's: of a long one only). At most a few.
 */
export function pushesFor(events, meta, now = Date.now()) {
  const name = String((meta && (meta.title || meta.repo)) || "a chat").slice(0, 80);
  // GLOOPY'S (owner, 2026-11-09): from the Gloopy it is, by its name (2026-12-24: there are several); Coder's are as before.
  const gl = !!meta && meta.kind === "gloopy";
  const who = gl ? String(meta.name || "Mate").slice(0, 60) : "Coder", tail = gl ? "" : " · " + name;
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== "object") continue;
    // A card from a run the owner did not start waits 30 minutes for them (the audit, 2026-11-10): the push says so.
    const until = Number(e.expires) > now ? " · answer within " + Math.max(1, Math.round((Number(e.expires) - now) / 60000)) + " min" : "";
    // A card filled in from the owner's Vault (2026-11-13) waits for nothing.
    if (e.type === "pay" && e.filled) continue;
    if (until && ["approval", "signin", "pay", "handoff", "elicit"].includes(e.type)) { const one = pushesFor([{ ...e, expires: 0 }], meta, now)[0]; if (one) out.push({ ...one, title: one.title + until }); continue; }
    if (e.type === "notify" && e.text) out.push({ kind: "decides", title: who + tail, body: e.text });
    else if (e.type === "question") out.push({ kind: "actions", title: who + " needs your answer" + tail, body: (e.text || "") + (Array.isArray(e.questions) && e.questions.length > 1 ? " (and " + (e.questions.length - 1) + " more)" : "") });
    // THE ORDER CARD (2026-11-13): what it would pay, and where.
    else if (e.type === "approval" && e.order && typeof e.order === "object") out.push({ kind: "actions", title: who + " needs your OK to " + (e.order.kind === "book" ? "book" : "pay") + tail, body: String(e.order.total || (e.order.kind === "book" ? "Free" : "")) + (e.site ? " on " + e.site : "") + (e.order.reason ? ": " + e.order.reason : "") });
    else if (e.type === "approval" && e.sure && typeof e.sure === "object") out.push({ kind: "actions", title: who + " needs your OK" + tail, body: String(e.sure.title || e.step || "").slice(0, 200) + (Array.isArray(e.sure.lines) && e.sure.lines.length ? " " + String(e.sure.lines[e.sure.lines.length - 1]).slice(0, 200) : "") });
    else if (e.type === "approval") out.push({ kind: "actions", title: who + " needs your OK" + tail, body: e.kind === "connector" ? appStep(e.step) : String(e.step || "") + (e.site ? " on " + e.site : "") + (e.why ? ": " + e.why : "") });
    else if (e.type === "signin") out.push({ kind: "actions", title: who + " asks you to sign in" + tail, body: "To " + String(e.site || "a site") + (e.reason ? ": " + e.reason : "") });
    else if (e.type === "pay") out.push({ kind: "actions", title: who + " needs your card" + tail, body: "To pay " + String(e.total || "") + " on " + String(e.site || "a site") + (e.reason ? ": " + e.reason : "") });
    else if (e.type === "handoff") out.push({ kind: "actions", title: who + " needs you in its browser" + tail, body: String(e.task || "A step only you can do") + (e.site ? " on " + e.site : "") });
    // ITS MONITOR PAUSED A RUN (2026-11-10): the owner reviews it and says how to carry on.
    else if (e.type === "paused") out.push({ kind: "actions", title: who + " paused a task" + tail, body: String(e.why || "Something in it looked wrong.") });
    else if (e.type === "secret") out.push({ kind: "actions", title: who + " needs a key" + tail, body: "For " + String(e.host || "a site") + (e.reason ? ": " + e.reason : "") });
    else if (e.type === "writeask") out.push({ kind: "actions", title: who + " asks to change a protected file" + tail, body: "Allow it to change " + String(e.path || "a file") + "?" });
    // A COMMAND'S CARD (tool 4): one that writes a protected file, or one over 10,000 characters.
    else if (e.type === "runask") out.push({ kind: "actions", title: who + " asks to run a command" + tail, body: Array.isArray(e.paths) && e.paths.length ? "It would change " + e.paths.slice(0, 3).map(String).join(", ") + "." : "It is over 10,000 characters." });
    // A STEP WAITING ON THE OWNER'S YES (the permission modes, 2026-11-09; Claude Code's push "when Claude needs your input"):
    // a command, a file, a web page, or the plan to approve.
    else if (e.type === "permission") out.push({ kind: "actions", title: (e.tool === "plan" ? who + "'s plan is ready" : who + " needs your approval") + tail, body: permissionLine(e) });
    // A CONNECTOR'S QUESTION FOR THE OWNER (MCP elicitation; Claude Code's cloud says "Claude needs your input" and "Answer the
    // MCP server's question to continue"), and which connector asks.
    else if (e.type === "elicit") out.push({ kind: "actions", title: who + " needs your input" + tail, body: (e.connector ? String(e.connector).slice(0, 80) : "A connector") + (e.mode === "url" ? " asks you to open a page." : " asks you something.") + " Answer it to continue." });
    // (EVERY FINISH OF A CODER CHAT, 2026-12-24, as the desktop app tells it; an owner looking at the chat is told nothing.)
    else if (e.type === "done" && meta && (!gl || now - Number(meta.at || now) >= LONG_JOB_MS)) out.push({ kind: "decides", ...(gl ? {} : { end: true }), title: who + " finished" + tail, body: e.text || "" });
  }
  return out.slice(0, NOTIFY_MAX + 1);
}
