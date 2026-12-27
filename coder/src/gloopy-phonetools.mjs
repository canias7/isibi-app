// MATE USES THE PERSON'S PHONE (2026-12-25): the Worker's side, between Mate's computer and the phone app's page. The words and the
// checks both share are in container/gloopy-phonetools.mjs; the page's side is public/phone-tools.js.
//
//   coder/<uid>/gloopy/phones.json        { phones: [{ id, hash, platform, name, app, things, acts, chat, seen, at }] }
//   coder/<uid>/gloopy/phone-asks.json    { asks: [{ id, chat, turn, act, args, to, by, at, until, state, done?, error? }] }
//   coder/<uid>/gloopy/phone/<ask>.json   an answer, until Mate's computer has read it (then it is deleted)
//
// A phone is known by an id and a secret of its own, made on it and kept only there (here: its hash). Everything it asks needs the
// person's sign-in and that secret, so a request is only ever answered by the phone that took it, in the account it belongs to.
//
// A request's state: waiting → taken (one phone, once: a second look, tap or phone is refused) → done, read and gone.
//   later: no phone could be reached; kept an hour for a card there. dropped: taken back (Stop, or the time is over).
//   told: an answer that came after Mate had stopped waiting; Mate gets it as a message, when it is free.
import { visible } from "../container/mate-core.mjs";
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { phoneAsk, cleanAnswer, phoneWords, phoneReport, forPerson, keepable, PHONE_THINGS, PHONE_CODES, PHONE_TOOL_NAMES, PHONE_NEWER, ASK_MS, PERSON_MS, LATER_MS, PHOTO_MAX } from "../container/gloopy-phonetools.mjs";
import { toolPermission, modeOf } from "../container/gloopy-permissions.mjs";

export const phonesKey = (uid) => "coder/" + uid + "/gloopy/phones.json";
export const asksKey = (uid) => "coder/" + uid + "/gloopy/phone-asks.json";
export const answerKey = (uid, id) => "coder/" + uid + "/gloopy/phone/" + id + ".json";
/** A phone that has asked for its requests this recently has Go Farther open. */
export const REACH_MS = 45_000;
export const PHONES_MAX = 5, OPEN_MAX = 5, KEEP_ASKS = 40;
const SEEN_EVERY = 15_000, HOLD_MS = 15_000, STEP_MS = 1000, PUSH_WAIT_MS = 60_000, FORGET_MS = 60 * 24 * 3600_000;
const STATES = ["on", "ask", "denied", "off", "no"];
const line = (s, n) => visible(s, " ").replace(/\s+/g, " ").trim().slice(0, n);
const phonesOf = (d) => (d && Array.isArray(d.phones) ? d.phones.filter((p) => p && typeof p.id === "string" && typeof p.hash === "string") : []);
const asksOf = (d) => (d && Array.isArray(d.asks) ? d.asks.filter((a) => a && typeof a.id === "string") : []);
export const readPhones = async (bucket, uid, now = Date.now()) => phonesOf(await getJson(bucket, phonesKey(uid), null)).filter((p) => now - Number(p.seen) < FORGET_MS);
const readAsks = async (bucket, uid) => asksOf(await getJson(bucket, asksKey(uid), null));
/** One request changed as it is at the moment of writing. `fn(ask)` → what to set, or null to leave it. → the new one, or null. */
async function change(bucket, uid, id, fn) {
  let out = null;
  await updateJson(bucket, asksKey(uid), (d) => { out = null; const l = asksOf(d), i = l.findIndex((a) => a.id === id); if (i < 0) return undefined; const set = fn(l[i]); if (!set) return undefined; out = { ...l[i], ...set }; return { asks: l.map((a, k) => (k === i ? out : a)) }; }, { tries: 8 });
  return out;
}
/** At most this many are kept (the old ones go at a beat, with their answers). */
const fresh = (l) => l.slice(-KEEP_ASKS);
const thingOf = (act) => act.split(".")[0];
const reach = (p, now) => now - Number(p.seen) < REACH_MS;
/** Whether its app is older than this act. (The first ones say nothing of `acts`.) */
const tooOld = (p, act) => PHONE_NEWER.includes(act) && !(Array.isArray(p.acts) && p.acts.includes(act));
/** Whether a phone could do it at all (its own switch and the phone's settings aside). */
const can = (p, act) => !tooOld(p, act) && has(p, act);
const has = (p, act) => { const s = (p.things || {})[thingOf(act)]; return !!s && s !== "no" && !(p.platform === "android" && (act === "alarm.list" || act === "alarm.cancel")); };
/** Whether the Permissions page never allows it: looked at when it is asked, and again before the phone does it. */
const never = (act, args, perms) => { const row = toolPermission("phone_" + thingOf(act), { ...args, op: act.split(".")[1] }); return !!row && modeOf(row, perms).mode === "deny"; };
const live = (a, now) => ["waiting", "taken"].includes(a.state) && now < Number(a.until);

/** What Mate's computer is told of the phones at the start of a job, or null when there is none: { things, platforms }. */
export async function phoneForTurn(bucket, uid, now = Date.now()) {
  const l = await readPhones(bucket, uid, now).catch(() => []);
  if (!l.length) return null;
  const things = {};
  for (const k of Object.keys(PHONE_THINGS)) { const s = l.map((p) => (p.things || {})[k]).filter((x) => x && x !== "no"); if (s.length) things[k] = s.every((x) => x === "off") ? "off" : "on"; }
  return Object.keys(things).length ? { things, platforms: [...new Set(l.map((p) => p.platform))] } : null;
}

/**
 * FROM MATE'S COMPUTER, with the running job's own pass (checked by the caller): { op: "ask", tool, args } → { id } or { error };
 * { op: "wait", id } → { wait: true }, { ok, answer } or { error }; { op: "drop", id }. `job`: { uid, chat, turn }.
 * `push(words)`: the person's devices are told → how many got it.
 */
export async function phoneJob({ bucket, job, body, perms = {}, push = async () => 0, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const { uid, chat, turn } = job, b = body && typeof body === "object" ? body : {}, mine = (a) => a.chat === chat && a.turn === turn;
  if (b.op === "ask") {
    const a = PHONE_TOOL_NAMES.includes(b.tool) ? phoneAsk(b.tool, { ...(b.args || {}), op: String(b.act || "").split(".")[1], ...(b.args && Number(b.args.seconds) ? { minutes: Number(b.args.seconds) / 60 } : {}) }) : { error: "no such thing on a phone" };
    if (a.error) return { error: "", says: a.error };
    // (The Permissions page's Never, looked at here too: Mate's computer is not taken at its word.)
    if (never(a.act, a.args, perms)) return { error: "never" };
    const t = now(), all = await readPhones(bucket, uid, t);
    if (!all.length) return { error: "none" };
    const able = all.filter((p) => can(p, a.act)); if (!able.length) return { error: all.some((p) => has(p, a.act)) ? "old" : "no" };
    const on = able.filter((p) => p.things[thingOf(a.act)] !== "off"); if (!on.length) return { error: "off" };
    if ((await readAsks(bucket, uid)).filter((x) => mine(x) && live(x, t)).length >= OPEN_MAX) return { error: "many" };
    // The phone this chat is open on, else one that may use it already, else the one used last.
    const rank = (p) => (p.chat === chat ? 4 : 0) + (p.things[thingOf(a.act)] === "on" ? 2 : 0) - (p.things[thingOf(a.act)] === "denied" ? 3 : 0);
    const to = on.filter((p) => reach(p, t)).sort((x, y) => rank(y) - rank(x) || y.seen - x.seen)[0];
    const id = "ph" + crypto.randomUUID().replace(/-/g, "").slice(0, 20), base = { id, chat, turn, act: a.act, args: a.args, at: t };
    const add = (x) => updateJson(bucket, asksKey(uid), (d) => ({ asks: [...fresh(asksOf(d)), x] }), { tries: 8 });
    if (to) { await add({ ...base, to: to.id, state: "waiting", until: t + (forPerson(a.act) ? PERSON_MS : ASK_MS) }); return { id }; }
    // NOT REACHABLE: the person is told, and has a minute to open the app; without a notification there is nothing to wait for.
    await add({ ...base, to: "", state: "waiting", until: t + PUSH_WAIT_MS, away: true });
    const sent = Number(await Promise.resolve().then(() => push(phoneWords(a.act, a.args))).catch(() => 0)) || 0;
    if (sent > 0) { await change(bucket, uid, id, () => ({ pushed: true })); return { id }; }
    return over(bucket, uid, id, now());
  }
  const id = String(b.id || "");
  if (!/^ph[0-9a-f]{20}$/.test(id)) return { error: "", says: "no such request" };
  if (b.op === "drop") { await change(bucket, uid, id, (a) => (mine(a) && ["waiting", "taken", "later"].includes(a.state) ? { state: "dropped" } : null)); await bucket.delete(answerKey(uid, id)).catch(() => {}); return { ok: true }; }
  if (b.op !== "wait") return { error: "", says: "op" };
  for (const end = now() + HOLD_MS; ;) {
    const a = (await readAsks(bucket, uid)).find((x) => x.id === id && mine(x));
    if (!a || a.state === "dropped") return { error: "time" };
    if (a.state === "done") {
      if (a.error) return { error: a.error };
      const answer = await getJson(bucket, answerKey(uid, id), null);
      await bucket.delete(answerKey(uid, id)).catch(() => {});
      return answer ? { ok: true, answer } : { error: "late" };
    }
    if (a.state === "later") return { error: "away", kept: true, pushed: !!a.pushed };
    if (now() >= Number(a.until)) return over(bucket, uid, id, now());
    if (now() >= end) return { wait: true };
    await sleep(STEP_MS);
  }
}

/** Its time is over: never taken → kept for later, or taken back; taken and silent → nobody knows. The phone may be answering this very moment. */
async function over(bucket, uid, id, t) {
  let how = null;
  await change(bucket, uid, id, (a) => {
    how = null;
    if (a.state === "waiting") { how = keepable(a.act) ? { error: a.away ? "away" : "time", kept: true, pushed: !!a.pushed } : { error: a.away ? "away" : "time", pushed: !!a.pushed }; return keepable(a.act) ? { state: "later", to: "", until: t + LATER_MS } : { state: "dropped" }; }
    // (Taken: an answer that still comes is passed on as a message.)
    if (a.state === "taken") { how = { error: "late" }; return { state: "overdue" }; }
    return null;
  });
  return how || { wait: true };
}

const hashOf = async (key) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("phone:" + key)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const same = (a, b) => { let d = a.length === b.length ? 0 : 1; for (let i = 0; !d && i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };
const no = (error, status = 400) => ({ status, body: { error } });
const yes = (body = {}) => ({ status: 200, body: { ok: true, ...body } });
const cleanThings = (x) => Object.fromEntries(Object.keys(PHONE_THINGS).map((k) => [k, x && STATES.includes(x[k]) ? x[k] : "no"]));
const shown = (p, now) => ({ id: p.id, platform: p.platform, name: p.name, things: p.things, seen: p.seen, open: reach(p, now) });
/** What the page needs of a request. */
const given = (a) => ({ id: a.id, act: a.act, args: a.args, chat: a.chat, words: phoneWords(a.act, a.args), until: a.until });

/**
 * FROM THE PERSON'S OWN PAGE, signed in: /gloopy/phone…
 *   GET                      their phones, for Settings
 *   POST beat                a phone that has the app open: how it is, and what it is asked → { asks, later, busy }
 *   POST take|more|answer|decline    { ask }: takes one (once), says a person is answering, answers it, or says Not now
 *   POST leave, DELETE <id>  this phone signs out; or one is taken off the list, from anywhere
 * `tell(ask, r)`: a message in Mate's chat → whether it took it. `busy()`: whether a Mate works now. `perms()`: the Permissions page as it
 * is now, asked for only when something waits: what was set to Never since is not done any more, nor shown as a card (2026-12-26).
 */
export async function phonePage({ bucket, uid, method, path, body, perms = async () => ({}), tell = async () => false, busy = async () => false, now = Date.now }) {
  const t = now(), b = body && typeof body === "object" ? body : {};
  if (method === "GET" && !path.length) return yes({ phones: (await readPhones(bucket, uid, t)).sort((x, y) => y.seen - x.seen).map((p) => shown(p, t)) });
  const forget = (id) => updateJson(bucket, phonesKey(uid), (d) => (phonesOf(d).some((p) => p.id === id) ? { phones: phonesOf(d).filter((p) => p.id !== id) } : undefined));
  if (method === "DELETE" && path.length === 1) { await forget(path[0]); return yes(); }
  if (method !== "POST" || path.length !== 1) return no("not found", 404);
  const id = String(b.id || ""), key = String(b.key || "");
  if (!/^[a-f0-9]{16}$/.test(id) || !/^[a-f0-9]{64}$/.test(key)) return no("not a phone");
  const hash = await hashOf(key), known = phonesOf(await getJson(bucket, phonesKey(uid), null)).find((p) => p.id === id);
  if (known && !same(known.hash, hash)) return no("not this phone", 403);
  /** The requests, those set to Never since taken back. */
  const allowed = async (l) => {
    const open = l.filter((a) => ["waiting", "later"].includes(a.state) && t < Number(a.until)); if (!open.length) return l;
    const p = await perms(), off = open.filter((a) => never(a.act, a.args, p)).map((a) => a.id);
    for (const x of off) await change(bucket, uid, x, (a) => (a.state === "waiting" ? { state: "done", error: "never" } : a.state === "later" ? { state: "dropped" } : null));
    return off.length ? l.filter((a) => !off.includes(a.id)) : l;
  };
  if (path[0] === "beat") {
    if (!["ios", "android"].includes(b.platform)) return no("not a phone");
    const next = { id, hash, platform: b.platform, name: line(b.name, 60) || (b.platform === "ios" ? "iPhone" : "Android phone"), app: line(b.app, 20), things: cleanThings(b.things), acts: PHONE_NEWER.filter((x) => Array.isArray(b.acts) && b.acts.includes(x)), chat: /^gloopy-[\w-]{1,40}$/.test(String(b.chat || "")) ? b.chat : "" };
    // (Written only when something changed or it was a while ago: this comes every few seconds.)
    const mineNow = known && JSON.stringify({ ...known, seen: 0, at: 0 }) === JSON.stringify({ ...known, ...next, seen: 0, at: 0 });
    if (!mineNow || t - Number(known.seen) >= SEEN_EVERY) await updateJson(bucket, phonesKey(uid), (d) => { const l = phonesOf(d), was = l.find((p) => p.id === id); if (was && !same(was.hash, hash)) return undefined; return { phones: [...l.filter((p) => p.id !== id), { ...next, seen: t, at: (was && was.at) || t }].sort((x, y) => x.seen - y.seen).slice(-PHONES_MAX) }; }, { tries: 8 });
    const all = await allowed(await readAsks(bucket, uid)), fits = (a) => can(next, a.act) && next.things[thingOf(a.act)] !== "off";
    // (An answer that came late, while Mate was busy: tried again.)
    for (const a of all.filter((x) => x.state === "told" && t < Number(x.until))) await pass(bucket, uid, a, tell);
    // (What nobody will read any more is not kept.)
    const old = all.filter((a) => t - Number(a.at) > 2 * LATER_MS);
    if (old.length) { for (const a of old) await bucket.delete(answerKey(uid, a.id)).catch(() => {}); await updateJson(bucket, asksKey(uid), (d) => ({ asks: asksOf(d).filter((a) => t - Number(a.at) <= 2 * LATER_MS) }), { tries: 8 }); }
    return yes({
      asks: all.filter((a) => a.state === "waiting" && t < Number(a.until) && (a.to ? a.to === id : fits(a))).map(given),
      later: all.filter((a) => a.state === "later" && t < Number(a.until) && fits(a)).map(given),
      // (Taken, then the app was closed under it, as Android may while its camera is open: the card for a photo comes back.)
      mine: all.filter((a) => a.by === id && live(a, t) && a.state === "taken" && forPerson(a.act)).map(given),
      busy: !!(await busy()),
    });
  }
  if (path[0] === "leave") { if (known) await forget(id); return yes(); }
  if (!known) return no("not this phone", 403);
  const askId = String(b.ask || ""), gone = () => no("that request is over", 409);
  if (!/^ph[0-9a-f]{20}$/.test(askId)) return no("which request");
  if (path[0] === "take") {
    const was = (await allowed((await readAsks(bucket, uid)).filter((a) => a.id === askId)))[0]; if (!was) return gone();
    // (Taken by this very phone, whose answer was lost on the way: it asks again, and is told the same.)
    if (b.again === true && was.by === id && t < Number(was.until) && (was.state === "taken" || (was.state === "overdue" && b.later === true))) return yes({ ask: given(was) });
    const a = await change(bucket, uid, askId, (x) => (t < Number(x.until) && can(known, x.act) && ((x.state === "waiting" && (!x.to || x.to === id)) || (x.state === "later" && b.later === true)) ? { state: x.state === "later" ? "overdue" : "taken", by: id, until: x.state === "later" ? t + PERSON_MS : Math.max(Number(x.until), t + 30_000) } : null));
    return a ? yes({ ask: given(a) }) : gone();
  }
  if (path[0] === "more") { const a = await change(bucket, uid, askId, (x) => (x.state === "taken" && x.by === id ? { until: Math.max(Number(x.until), t + PERSON_MS) } : null)); return a ? yes() : gone(); }
  if (path[0] === "decline") {
    const a = await change(bucket, uid, askId, (x) => (x.state === "later" ? { state: "dropped" } : x.state === "waiting" && (!x.to || x.to === id) ? { state: "done", by: id, error: "declined" } : x.state === "taken" && x.by === id ? { state: "done", error: "declined" } : null));
    return a ? yes() : gone();
  }
  if (path[0] === "answer") {
    const cur = (await readAsks(bucket, uid)).find((x) => x.id === askId && x.by === id && ["taken", "overdue"].includes(x.state));
    if (!cur) return gone();
    let error = b.error === undefined ? "" : PHONE_CODES.includes(b.error) ? b.error : "failed", answer = error ? null : cleanAnswer(cur.act, b.result);
    if (answer && answer.bad) { error = cur.act === "location.now" ? "place" : "failed"; answer = null; }
    // (Finding people is set to Never: who is there already is not told, only that someone is.)
    if (answer && answer.double && never("contacts.find", {}, await perms())) answer.people = [];
    if (answer) await putJson(bucket, answerKey(uid, askId), answer);
    const a = await change(bucket, uid, askId, (x) => (x.by === id && ["taken", "overdue"].includes(x.state) ? { state: x.state === "taken" ? "done" : "told", ...(error ? { error } : {}), ...(x.state === "overdue" ? { until: t + LATER_MS } : {}) } : null));
    // (Taken back while it was on its way: nothing of it is kept.)
    if (!a) { await bucket.delete(answerKey(uid, askId)).catch(() => {}); return gone(); }
    if (a.state === "told") await pass(bucket, uid, a, tell);
    return yes();
  }
  return no("not found", 404);
}
/** The largest a page's request may be: a photo and a little. */
export const PAGE_BODY_MAX = PHOTO_MAX + 20_000;

/** An answer Mate no longer waits for, given as a message once; kept while Mate is busy. */
async function pass(bucket, uid, a, tell) {
  // (Taken first, so two beats never tell it twice; put back when Mate can't take it now.)
  if (!(await change(bucket, uid, a.id, (x) => (x.state === "told" ? { state: "telling" } : null)))) return;
  const answer = a.error ? null : await getJson(bucket, answerKey(uid, a.id), null);
  const r = a.error ? { error: a.error } : answer ? { ok: true, answer } : { error: "late" };
  const took = await Promise.resolve().then(() => tell(a, { text: phoneReport(a.act, a.args, r), photo: (answer && answer.photo) || "" })).catch(() => false);
  if (took) await bucket.delete(answerKey(uid, a.id)).catch(() => {});
  await change(bucket, uid, a.id, (x) => (x.state === "telling" ? { state: took ? "dropped" : "told" } : null));
}
