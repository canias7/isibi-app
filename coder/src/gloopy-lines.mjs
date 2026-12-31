// MATE'S PHONE CALLS AND MEETINGS, THE WORKER'S SIDE (2026-12-25): the switches, who may, how many, the record of each one, its live words, what the
// person presses in its bubble, and telling the Mate that asked how it went. Nobody's computer takes part.
//
// OFF UNTIL SET UP. Phone calls (src/gloopy-phone.mjs, Twilio and Grok's voice):
//   CALLS_ON            "on"
//   CALLS_USERS         emails, comma-separated; `everyone`: all who may use Coder; an empty list is nobody
//   TWILIO_ACCOUNT_SID  the phone account's id (AC…)
//   TWILIO_AUTH_TOKEN   a secret, typed in by hand
//   TWILIO_NUMBER       the number calls come from, like +14155550132
//   XAI_API_KEY         the one Coder has already
//   CALL_COUNTRIES      US,CA unless said (container/gloopy-numbers.mjs lists those there are)
//   CALL_MAX_MINUTES (10), CALLS_PER_DAY (10, each account), CALLS_PER_DAY_ALL (50, everybody together)
// Meetings (src/gloopy-meeting.mjs, Recall.ai):
//   MEETINGS_ON, MEETINGS_USERS      the same way
//   RECALL_API_KEY, RECALL_WEBHOOK_SECRET   secrets, typed in by hand (the second is the account's verification secret, whsec_…)
//   RECALL_REGION                    us-east-1, us-west-2, eu-central-1 or ap-northeast-1: where the account is
//   MEETING_MAX_MINUTES (180), MEETINGS_PER_DAY (10), MEETINGS_PER_DAY_ALL (50)
//
//   coder/<uid>/gloopy/lines/<mate>/<id>.json        the record: what was asked, its state, what came of it
//   coder/<uid>/gloopy/lines/<mate>/<id>-text.json   { lines }: what was said
//   coder/gloopy-lines/<uid>.json                    { uid, email, open: [{ id, mate, … }], day, calls, meets, to }: the tick's list, and the day's count
//   coder/gloopy-host/lines-day.json                 { day, calls, meets }: everybody's count
//
// Each call and meeting has a key of its own in the addresses given to the services; what comes to them is also checked by the service's
// own signature. A local Mate's are asked for, followed and told by its page; once told, they are kept on that computer and gone here.
import { permsHere } from "./team-shared.mjs";
import { bucketBlocked } from "./coder-account-scope.mjs";
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { lineStart, lineDue, lineOver, lineDropped } from "./plan-lines.mjs";
import { ABROAD_MINUTE, TICKS } from "./plan-config.mjs";
import { readJson, keysUnder, some, openTo, bodyUpTo, reply as json } from "./host-cloud.mjs";
import { meKey } from "./coder-profile.mjs";
import { cleanPermissions } from "../container/gloopy-permissions.mjs";
import { checkNumber, cleanCountries, nightThere, niceNumber } from "../container/gloopy-numbers.mjs";
import { linesOffered, lineAsk, lineOpen, line, LINE_ID, LINE_CHAIN_MAX } from "../container/gloopy-lines.mjs";
import { sameText, twilioSignature, placeCall, hangUp, putThrough, openVoice, carryCall } from "./gloopy-phone.mjs";
import { REGIONS, sendGuest, guestLeaves, guestState, recallSigned, wordsOf } from "./gloopy-meeting.mjs";

export const LINES_PREFIX = "coder/gloopy-lines/", LINES_DAY = "coder/gloopy-host/lines-day.json";
const MATE_ID = /^[a-z0-9][a-z0-9-]{2,60}$/, UID = /^[\w-]{1,100}$/, KEY = /^[0-9a-f]{40}$/;
const dirOf = (uid, mate) => "coder/" + uid + "/gloopy/lines/" + mate + "/", recKey = (uid, mate, id) => dirOf(uid, mate) + id + ".json", textKey = (uid, mate, id) => dirOf(uid, mate) + id + "-text.json", listKey = (uid) => LINES_PREFIX + uid + ".json";
const MIN = 60_000, KEEP_OPEN_MS = 7 * 24 * 60 * MIN, TEXT_MAX = 1_500_000;
const whole = (v, d, max) => { const n = Math.floor(Number(v)); return n > 0 ? Math.min(n, max) : d; };
const base = (env) => String(env.CODER_PUBLIC_URL || "").replace(/\/+$/, "");

// ── THE SWITCHES ──
/** Phone calls as this Worker can make them, or null: off, or something they need is missing. */
export function phoneOf(env) {
  if (!env || env.CALLS_ON !== "on" || !/^https:\/\//.test(base(env))) return null;
  const sid = String(env.TWILIO_ACCOUNT_SID || "").trim(), token = String(env.TWILIO_AUTH_TOKEN || "").trim(), from = String(env.TWILIO_NUMBER || "").replace(/[\s().-]/g, ""), voiceKey = String(env.XAI_API_KEY || "");
  if (!/^AC[0-9a-f]{32}$/i.test(sid) || !token || !/^\+\d{8,15}$/.test(from) || !voiceKey) return null;
  return { sid, token, from, voiceKey, base: base(env), allowed: openTo(env.CALLS_USERS, env), countries: cleanCountries(env.CALL_COUNTRIES), seconds: whole(env.CALL_MAX_MINUTES, 10, 60) * 60, day: whole(env.CALLS_PER_DAY, 10, 1000), dayAll: whole(env.CALLS_PER_DAY_ALL, 50, 100_000) };
}
/** Meetings, the same way. */
export function meetOf(env) {
  if (!env || env.MEETINGS_ON !== "on" || !/^https:\/\//.test(base(env))) return null;
  const key = String(env.RECALL_API_KEY || "").trim(), secret = String(env.RECALL_WEBHOOK_SECRET || "").trim(), region = String(env.RECALL_REGION || "").trim();
  if (!key || !/^whsec_./.test(secret) || !REGIONS.includes(region)) return null;
  return { key, secret, region, base: base(env), allowed: openTo(env.MEETINGS_USERS, env), seconds: whole(env.MEETING_MAX_MINUTES, 180, 600) * 60, day: whole(env.MEETINGS_PER_DAY, 10, 1000), dayAll: whole(env.MEETINGS_PER_DAY_ALL, 50, 100_000) };
}
export const NOT_SET = Object.freeze({ call: "Phone calls aren't set up yet.", meeting: "Joining meetings isn't set up yet." });
/** What of these this person can't use yet, for the Permissions page: { t_call?, t_meet? } in words. */
export function linesOff(env, user) { const p = phoneOf(env), m = meetOf(env); return { ...(p && p.allowed(user) ? {} : { t_call: NOT_SET.call }), ...(m && m.allowed(user) ? {} : { t_meet: NOT_SET.meeting }) }; }

// ── THE RECORDS ──
const readRec = (bucket, x) => getJson(bucket, recKey(x.uid, x.mate, x.id), null);
const linesOf = (d) => (d && Array.isArray(d.lines) ? d.lines : []);
const readLines = async (bucket, x) => linesOf(await getJson(bucket, textKey(x.uid, x.mate, x.id), null));
/** Changes a record that is there; `set` may be what to put, or a function of it (undefined: leave it). */
const patch = async (bucket, x, set) => (await updateJson(bucket, recKey(x.uid, x.mate, x.id), (d) => { if (!d) return undefined; const s = typeof set === "function" ? set(d) : set; return s ? { ...d, ...s } : undefined; }, { tries: 8 })).value;
const today = (now) => new Date(now).toISOString().slice(0, 10);
const dayOf = (d, now) => { const x = d && typeof d === "object" ? d : {}; return x.day === today(now) ? x : { ...x, day: today(now), calls: 0, meets: 0, to: {} }; };
/** Whether the Permissions page never allows calls, or meetings, here. */
const neverHere = async (bucket, uid, kind) => (await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", {})))[kind === "call" ? "t_call" : "t_meet"] === "deny";
const forgetOpen = (bucket, uid, id) => updateJson(bucket, listKey(uid), (d) => (d && Array.isArray(d.open) && d.open.some((x) => x.id === id) ? { ...d, open: d.open.filter((x) => x.id !== id) } : undefined));

// (A meeting every week has one link for all its days: only the same day's is the same meeting. One planned weeks ahead stays on the list till it is over.)
/** A place in the day's count, for this account and for everybody: "" or why not. Taken before anything is dialled. */
async function takePlace(bucket, who, item, p, now) {
  const f = item.kind === "call" ? "calls" : "meets"; let no = "";
  await updateJson(bucket, listKey(who.id), (d) => {
    const x = dayOf(d, now), open = (Array.isArray(x.open) ? x.open : []).filter((o) => now - Math.max(o.at, o.joinAt || 0) < KEEP_OPEN_MS); no = "";
    if ((x[f] || 0) >= p.day) no = "that is all the " + (f === "calls" ? "calls" : "meetings") + " for today (" + p.day + "). They start again tomorrow";
    else if (item.kind === "call" && open.some((o) => o.kind === "call" && !o.over && now - o.at < (p.seconds + 600) * 1000)) no = "another call is still going. One at a time";
    else if (item.kind === "call" && ((x.to || {})[item.to] || 0) >= 3) no = "that number was called 3 times today already";
    else if (item.kind === "meeting" && open.some((o) => o.kind === "meeting" && !o.over && o.to === item.to && Math.abs((o.joinAt || o.at) - (item.joinAt || now)) < p.seconds * 1000)) no = "it is joining that meeting already";
    else if (item.kind === "meeting" && open.filter((o) => o.kind === "meeting" && !o.over).length >= 10) no = "it has 10 meetings to join already";
    return no ? undefined : { ...x, uid: who.id, email: who.email, open: [...open, { ...item, at: now }], [f]: (x[f] || 0) + 1, ...(item.kind === "call" ? { to: { ...(x.to || {}), [item.to]: ((x.to || {})[item.to] || 0) + 1 } } : {}) };
  });
  if (no) return no;
  await updateJson(bucket, LINES_DAY, (d) => { const x = dayOf(d, now); no = (x[f] || 0) >= p.dayAll ? "there are too many " + (f === "calls" ? "calls" : "meetings") + " today. Try again tomorrow" : ""; return no ? undefined : { day: x.day, calls: x.calls || 0, meets: x.meets || 0, [f]: (x[f] || 0) + 1 }; });
  if (no) await forgetOpen(bucket, who.id, item.id);
  return no;
}

const newId = (kind) => (kind === "call" ? "c" : "m") + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
const newKey = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
const at = (p, route, x) => p.base + "/api/coder/" + route + "/" + x.uid + "/" + x.mate + "/" + x.id + "/" + x.key;

/**
 * WHAT MATE ASKED, from its running job in the cloud or its page on the person's own computer. `L`: { env, bucket, fetchFn }; `who`:
 * { id, email }; `mate`: the Mate; `here`: a Mate on the person's own computer; `turn`, `from`: its job, and since when the person
 * hasn't written. → { ok, … } or { error }.
 */
export async function askedOfLines(L, { who, mate, here = false, turn = 0, from = 0, ask }, now = Date.now()) {
  const { env, bucket, fetchFn } = L, raw = ask && typeof ask === "object" ? ask : {}, kind = raw.kind === "meeting" ? "meeting" : "call";
  if (!MATE_ID.test(String(mate))) return { error: "there is no such Mate" };
  // (Checked again here: what a machine or a page sends is never taken as checked.)
  const a = lineAsk(kind === "call" ? "phone_call" : "meeting", { ...raw, op: raw.op === "state" ? "state" : raw.op === "end" ? (kind === "call" ? "hang_up" : "leave") : kind === "call" ? "call" : "join", may_agree: raw.agree, at_night: raw.atNight, language: raw.lang, at: Number(raw.at) ? new Date(Number(raw.at)).toISOString() : undefined });
  if (a.error) return a;
  const uid = who.id, p = kind === "call" ? phoneOf(env) : meetOf(env);
  if (a.op === "state") {
    const list = await getJson(bucket, listKey(uid), null), ids = a.id ? [a.id] : (Array.isArray(list && list.open) ? list.open : []).filter((o) => o.mate === mate && o.kind === kind).map((o) => o.id).slice(-10), out = [];
    for (const id of ids) { const r = id[0] === (kind === "call" ? "c" : "m") ? await lookAt(L, { uid, mate, id }, now) : null; if (r) out.push({ id, title: r.title, state: r.state, said: sayState(r), ...(r.why ? { why: r.why } : {}), last: linesOf(r).slice(-3).map((l) => l.who + ": " + l.text).join(" / ").slice(0, 600) }); }
    return a.id && !out.length ? { error: "you have no " + kind + " with that id" } : { ok: true, lines: out };
  }
  if (a.op === "end") return endLine(L, { uid, mate, id: a.id }, now);
  if (!linesOffered(env) || !p || !p.allowed(who)) return { error: NOT_SET[kind].replace(/\.$/, "") + " here. Tell the owner, and offer another way" };
  if (await neverHere(bucket, uid, kind)) return { error: "the owner's Permissions page never allows this" };
  const name = line((await getJson(bucket, meKey(uid), {}) || {}).name, 40), id = newId(kind), x = { uid, mate, id, key: newKey() };
  if (!here && from) { const done = ((await getJson(bucket, listKey(uid), null)) || {}).chain || {}; if (done[mate] && done[mate].from === from && done[mate].n >= LINE_CHAIN_MAX) return { error: "you have made " + LINE_CHAIN_MAX + " calls or meetings since the owner last wrote: say where things stand and wait for them" }; }
  const rec = { ...x, email: who.email, kind, here, at: now, turn, lang: a.lang, name };
  if (kind === "call") {
    const n = checkNumber(a.number, p.countries); if (n.error) return n;
    if (n.number === p.from) return { error: "that is the number calls are made from" };
    const night = a.atNight ? "" : nightThere(n.zones, now);
    if (night) return { error: "it is " + night + " there. Calls are made between 8:00 and 21:00 there. Offer to call then (a schedule), and call now only if the owner asks for this very hour (at_night)" };
    Object.assign(rec, { state: "calling", title: a.who, number: n.number, country: n.country, zone: n.zones[0] || "", goal: a.goal, agree: a.agree, facts: a.facts });
  } else {
    if (a.at && a.at < now - 6 * 60 * MIN) return { error: "that time is past" };
    if (a.at > now + 30 * 24 * 60 * MIN) return { error: "that is more than 30 days ahead: set a schedule for the day itself" };
    // (Under 10 minutes ahead the service has nothing to book: it goes now, and waits to be let in.)
    const later = a.at > now + 10 * MIN;
    Object.assign(rec, { state: later ? "planned" : "joining", title: a.title, service: a.service, link: a.link, joinAt: later ? a.at : 0 });
  }
  const full = await takePlace(bucket, who, { id, mate, kind, here, to: kind === "call" ? rec.number : rec.link, ...(rec.joinAt ? { joinAt: rec.joinAt } : {}) }, p, now); if (full) return { error: full };
  // (Its cost counts on the account's plan, once plans are on: plan-lines.mjs.)
  const stop = await lineStart(env, rec, p.seconds, now); if (stop) { await forgetOpen(bucket, uid, id); return { error: stop }; }
  await putJson(bucket, recKey(uid, mate, id), rec);
  const got = kind === "call" ? await placeCall(p, fetchFn, { to: rec.number, stream: at(p, "phone-line", x).replace(/^https/, "wss"), state: at(p, "phone-state", x), seconds: p.seconds }) : await sendGuest(p, fetchFn, guestOf(p, rec), now);
  if (got.error) { await bucket.delete(recKey(uid, mate, id)).catch(() => {}); await forgetOpen(bucket, uid, id); await lineOver(env, rec, now).catch(() => {}); return { error: got.error }; }
  const ref = got.sid || got.bot || "";
  await patch(bucket, x, ref ? { ref } : { againAt: now + 30_000 });
  await updateJson(bucket, listKey(uid), (d) => { if (!d) return undefined; const c = (d.chain || {})[mate], n = c && c.from === from ? c.n : 0; return { ...d, open: (d.open || []).map((o) => (o.id === id ? { ...o, ref } : o)), ...(from ? { chain: { ...(d.chain || {}), [mate]: { from, n: n + 1 } } } : {}) }; });
  return { ok: true, id, kind, title: rec.title, state: rec.state };
}
const guestOf = (p, r) => ({ link: r.link, person: r.name, at: r.joinAt, words: at(p, "meeting-words", r), lang: r.lang, seconds: p.seconds, id: r.id });

// ── HOW ONE GOES ──
const VOICE_MIN = 0.08, PHONE_MIN = 0.0184, SECOND_MIN = 0.014, MEET_HOUR = 0.65; // (dollars, 2026-12: the live voice; a US call with its sound sent here; the call to the person's own US phone when they take one over; the meeting guest with its words)
const NO_ANSWER = { busy: "The line was busy.", "no-answer": "Nobody answered.", canceled: "It was ended before anybody answered.", failed: "The call could not be connected." };
/** What the second call cost, to the phone of a person who took one over: by its own minutes, begun ones whole. */
const secondCall = (r, till) => (r.taken ? Math.max(1, Math.ceil((till - r.taken.at) / MIN)) * (r.taken.home ? SECOND_MIN : ABROAD_MINUTE / TICKS) : 0);
/** A call's record with what is known now put together: the same one, or one that is over. */
export function settleCall(r, now) {
  if (r.kind !== "call" || !lineOpen(r.state)) return r;
  const over = r.over, end = (set) => ({ ...r, state: "done", endedAt: over ? over.at : now, ...set });
  if (over && (!r.joined || r.bridged || r.state === "taken" || now - over.at > 20_000)) {
    if (!r.joined) return end({ state: "failed", seconds: 0, why: r.ended ? NO_ANSWER.canceled : NO_ANSWER[over.status] || "Nobody was reached." });
    const b = r.bridged || {}, mins = Math.max(1, Math.ceil(over.seconds / 60)), voice = (Number(b.seconds) || (r.state === "taken" ? 0 : over.seconds)) / 60, home = r.country === "US" || r.country === "CA";
    return end({ seconds: over.seconds, cost: Math.round((voice * VOICE_MIN + (home ? mins * PHONE_MIN : 0) + secondCall(r, over.at)) * 100) / 100, ...(home ? {} : { more: true }), outcome: b.outcome || "", why: r.state === "taken" ? "You took it over." : b.summary || (r.ended ? "You ended it." : { time: "It reached the longest time a call may take.", voice: "The voice was cut off.", left: "They hung up." }[b.how] || "") });
  }
  // (The phone service never said it ended: a while after our side did, or long after any call can last.)
  if (r.bridged && r.state !== "taken" && now - r.bridged.at > 90_000) return settleCall({ ...r, over: { at: r.bridged.at, status: "completed", seconds: r.bridged.seconds } }, now);
  return now - r.at > 90 * MIN ? end({ state: "failed", why: "It is not known how it ended." }) : r;
}
/** A meeting asked about at its service, and its record as it is now. */
async function lookMeeting(L, r, now, every) {
  const m = meetOf(L.env); if (!lineOpen(r.state)) return r;
  if (r.state === "ending") return now >= r.tellAt ? patch(L.bucket, r, (d) => (d.state === "ending" ? { state: "done" } : undefined)) : r;
  if (!m || now - (r.lookedAt || 0) < every) return r;
  if (!r.ref) {
    if (now < (r.againAt || 0)) return r;
    if (now - r.at > 10 * MIN) return patch(L.bucket, r, { state: "failed", endedAt: now, why: "The meeting service had no guest free." });
    // (Its next try is marked first, so two looks at once send one guest.)
    let mine = false; await patch(L.bucket, r, (d) => { mine = !d.ref && now >= (d.againAt || 0); return mine ? { againAt: now + 30_000 } : undefined; });
    const got = mine ? await sendGuest(m, L.fetchFn, guestOf(m, r), now) : { busy: true };
    if (got.bot) await updateJson(L.bucket, listKey(r.uid), (d) => (d && (d.open || []).some((o) => o.id === r.id) ? { ...d, open: d.open.map((o) => (o.id === r.id ? { ...o, ref: got.bot } : o)) } : undefined));
    return got.busy ? r : patch(L.bucket, r, got.error ? { state: "failed", endedAt: now, why: line(got.error, 200) } : { ref: got.bot });
  }
  if (r.joinAt > now + 2 * MIN) return r;
  // (Booked before, and the plan is used up now: it is called off, and its chat says why.)
  // (Or Join meetings was set to Never since. 2026-12-26.)
  if (r.state === "planned" && !r.due) {
    const why = (await neverHere(L.bucket, r.uid, "meeting")) ? "Join meetings is set to Never on your Permissions page." : await lineDue(L.env, r, now);
    if (why) return (await guestLeaves(m, L.fetchFn, r.ref, true)) ? patch(L.bucket, r, { state: "failed", endedAt: now, why }) : r;
    await patch(L.bucket, r, { due: true });
  }
  const s = await guestState(m, L.fetchFn, r.ref);
  return patch(L.bucket, r, (d) => {
    if (!lineOpen(d.state) || d.state === "ending") return undefined;
    if (!s) return { lookedAt: now };
    const secs = s.from && s.to ? Math.max(0, Math.round((s.to - s.from) / 1000)) : 0, cost = Math.round((secs / 3600) * MEET_HOUR * 100) / 100, why = s.why || (d.ended ? "You had it leave." : "");
    if (s.state === "failed") return { state: "failed", lookedAt: now, endedAt: s.to || now, seconds: secs, cost, why: d.ended ? "You had it leave." : s.why };
    // (Its last words are still on their way: seconds in English, minutes in another language.)
    if (s.state === "over") return { state: "ending", lookedAt: now, endedAt: s.to || now, startedAt: s.from, seconds: secs, cost, why, tellAt: (s.to || now) + (d.lang ? 11 * MIN : 20_000) };
    return { state: s.state === "planned" && d.state !== "planned" ? d.state : s.state, lookedAt: now, ...(s.from ? { startedAt: s.from } : {}) };
  });
}
/** One of them as it is now, with what was said, or null. `every`: how often its service may be asked. */
export async function lookAt(L, x, now = Date.now(), every = 5000) {
  let r = await readRec(L.bucket, x); if (!r) return null;
  if (r.kind === "meeting") r = (await lookMeeting(L, r, now, every)) || r;
  else { const s = settleCall(r, now); if (s !== r) r = await patch(L.bucket, r, (d) => { const y = settleCall(d, now); return y === d ? undefined : y; }); }
  if (!lineOpen(r.state) && !r.counted) await lineOver(L.env, r, now).then((did) => did && patch(L.bucket, r, { counted: true })).catch(() => {});
  if (!lineOpen(r.state)) await updateJson(L.bucket, listKey(x.uid), (d) => (d && (d.open || []).some((o) => o.id === x.id && !o.over) ? { ...d, open: d.open.map((o) => (o.id === x.id ? { ...o, over: true } : o)) } : undefined)).catch(() => {});
  return { ...r, lines: await readLines(L.bucket, x) };
}
const SAID = { planned: "Will join", calling: "Calling", joining: "Joining", waiting: "Waiting to be let in", taken: "You're on it", ending: "Finishing the notes", done: "Ended", failed: "Did not work" };
export const sayState = (r) => (r.state === "on" ? (r.kind === "call" ? "On the call" : "Taking notes") : SAID[r.state] || "");
/** What the page gets of one: never its key, its ids at the services or its link. */
export const lineView = (r) => ({ id: r.id, kind: r.kind, title: r.title, state: r.state, said: sayState(r), at: r.at, ...(r.kind === "call" ? { number: niceNumber(r.number), goal: r.goal } : { service: r.service, ...(r.joinAt ? { joinAt: r.joinAt } : {}) }), ...(r.startedAt ? { startedAt: r.startedAt } : {}), ...(r.endedAt ? { endedAt: r.endedAt } : {}), ...(r.seconds ? { seconds: r.seconds } : {}), ...(r.cost ? { cost: r.cost } : {}), ...(r.more ? { more: true } : {}), ...(r.outcome ? { outcome: r.outcome } : {}), ...(r.why ? { why: r.why } : {}), ...(r.ended && lineOpen(r.state) ? { ending: true } : {}), lines: linesOf(r).map((l) => ({ who: l.who, text: l.text, at: l.at || 0 })) });

/** Ends one: the call is hung up, the guest leaves. The same twice does nothing more. */
async function endLine(L, x, now = Date.now()) {
  const r = await readRec(L.bucket, x); if (!r) return { error: "you have no " + (x.id[0] === "c" ? "call" : "meeting") + " with that id" };
  if (!lineOpen(r.state) || r.state === "ending") return { ok: true, id: r.id, title: r.title, was: r.state, state: r.state };
  await patch(L.bucket, x, { ended: now });
  const p = r.kind === "call" ? phoneOf(L.env) : meetOf(L.env), planned = r.state === "planned";
  const did = !r.ref || (p ? (r.kind === "call" ? await hangUp(p, L.fetchFn, r.ref) : await guestLeaves(p, L.fetchFn, r.ref, planned)) : false);
  if (!did) { await patch(L.bucket, x, { ended: 0 }); return { error: "it could not be ended just now. Try again" }; }
  if (planned || (r.kind === "meeting" && !r.ref)) await patch(L.bucket, x, { state: "failed", endedAt: now, why: "You called it off.", told: true }).then(() => lineOver(L.env, r, now)).catch(() => {});
  return { ok: true, id: r.id, title: r.title, was: r.state, state: r.state };
}
/** The person takes a call over on their own phone. */
async function takeOver(L, x, number, now = Date.now()) {
  const p = phoneOf(L.env), r = await readRec(L.bucket, x); if (!p || !r || r.kind !== "call") return { error: "That call isn't there." };
  if (r.state !== "on") return { error: r.state === "taken" ? "You have taken it over already." : "The call isn't going." };
  const n = checkNumber(number, p.countries); if (n.error) return { error: n.error.charAt(0).toUpperCase() + n.error.slice(1) + "." };
  if (n.number === r.number || n.number === p.from) return { error: "Give your own phone number." };
  let mine = false; await patch(L.bucket, x, (d) => { mine = d.state === "on"; return mine ? { state: "taken", taken: { at: now, home: n.country === "US" || n.country === "CA" } } : undefined; });
  if (mine && !(await putThrough(p, L.fetchFn, r.ref, n.number, r.lang))) { await patch(L.bucket, x, (d) => (d.state === "taken" && !d.bridged ? { state: "on", taken: undefined } : undefined)); return { error: "It could not be put through. Try again." }; }
  return { ok: true };
}

// ── WHAT THE SERVICES SEND ──
const partsOf = (parts) => { const [, uid, mate, id, key] = parts.map((s) => { try { return decodeURIComponent(s); } catch { return ""; } }); return parts.length === 5 && UID.test(uid) && MATE_ID.test(mate) && LINE_ID.test(id) && KEY.test(key) ? { uid, mate, id, key } : null; };
const notTold = (e) => console.warn("mate line: not told now (" + String((e && e.message) || e).slice(0, 160) + ")");
const refused = () => json({ error: "not allowed" }, 403);
/** The record a service's address names, its key right; or null. */
const byKey = async (bucket, parts) => { const x = partsOf(parts), r = x && (await readRec(bucket, x)); return r && sameText(r.key, x.key) && !(await bucketBlocked(bucket, x.uid)) ? r : null; };
const later = (ctx, p) => { if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p); return p; };

/** GET phone-line/…: the sound of a call somebody answered, as a WebSocket from the phone service; once for each call. */
export async function phoneLineRoute(L, request, ctx, deps, parts, tell) {
  const p = phoneOf(L.env); if (!p) return refused();
  if (String(request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return json({ error: "This is for the phone service." }, 426);
  const r = await byKey(L.bucket, parts); if (!r || r.kind !== "call") return refused();
  const url = at(p, "phone-line", r), sig = request.headers.get("x-twilio-signature");
  if (!sameText(sig, await twilioSignature(p.token, url.replace(/^https/, "wss"))) && !sameText(sig, await twilioSignature(p.token, url))) return refused();
  const now = Date.now(); let mine = false;
  await patch(L.bucket, r, (d) => { mine = d.state === "calling" && !d.joined && !d.ended && !d.over; return mine ? { state: "on", joined: now, startedAt: now } : undefined; });
  if (!mine) return json({ error: "over" }, 409);
  const Pair = deps.socketPair || globalThis.WebSocketPair, pair = new Pair(), phone = pair[1];
  phone.accept();
  // (Its words are written down as they come, one write at a time.)
  let dirty = null, writing = null;
  const save = async () => { while (dirty) { const l = dirty; dirty = null; await putJson(L.bucket, textKey(r.uid, r.mate, r.id), { lines: l }).catch(() => {}); await new Promise((ok) => setTimeout(ok, deps.lineSaveMs === undefined ? 1200 : deps.lineSaveMs)); } writing = null; };
  const run = async () => {
    const out = await carryCall({ phone, voice: openVoice(p, L.fetchFn), call: { name: r.name, title: r.title, goal: r.goal, agree: r.agree, facts: r.facts, lang: r.lang, ...(r.zone ? { zone: r.zone } : {}) }, seconds: p.seconds, onLines: (l) => { dirty = l.map((y) => ({ ...y })); if (!writing) writing = save(); } });
    const d = await patch(L.bucket, r, (y) => ({ bridged: { at: Date.now(), how: y.ended && out.how === "left" ? "you" : out.how, outcome: out.outcome, summary: out.summary, seconds: out.seconds } })).catch(() => null);
    // (Ended by the voice, it is hung up. Cut off or too long, its socket closes and the phone service says sorry and goodbye.)
    const ref = (d && d.ref) || r.ref; if (out.how === "hung" && ref && !(d && d.state === "taken")) await hangUp(p, L.fetchFn, ref).catch(() => {});
    if (writing) await writing;
    if (out.lines.length) await putJson(L.bucket, textKey(r.uid, r.mate, r.id), { lines: out.lines }).catch(() => {});
    try { phone.close(1000, "done"); } catch { /* gone */ }
    await tell(r).catch(notTold);
  };
  later(ctx, run());
  return typeof deps.switching === "function" ? deps.switching(pair[0]) : new Response(null, { status: 101, webSocket: pair[0] });
}
/** POST phone-state/…: the phone service says a call is over, and how. */
export async function phoneStateRoute(L, request, ctx, parts, tell) {
  const p = phoneOf(L.env); if (!p) return refused();
  const body = await bodyUpTo(request, 20_000); if (body === null) return json({ error: "too large" }, 413);
  const r = await byKey(L.bucket, parts); if (!r || r.kind !== "call") return refused();
  const form = Object.fromEntries(new URLSearchParams(typeof body === "string" ? body : new TextDecoder().decode(body)));
  if (!sameText(request.headers.get("x-twilio-signature"), await twilioSignature(p.token, at(p, "phone-state", r), form)) || (r.ref && form.CallSid !== r.ref)) return refused();
  const status = String(form.CallStatus || "");
  if (["completed", "busy", "no-answer", "failed", "canceled"].includes(status)) {
    await patch(L.bucket, r, (d) => (d.over ? undefined : { over: { at: Date.now(), status, seconds: Math.max(0, Math.floor(Number(form.CallDuration) || 0)) } }));
    later(ctx, tell(r).catch(notTold));
  }
  return new Response(null, { status: 204 });
}
/** POST meeting-words/…: what somebody just said in a meeting. Sent again when it wasn't taken, so each is taken once. */
export async function meetingWordsRoute(L, request, parts) {
  const m = meetOf(L.env); if (!m) return refused();
  const raw = await bodyUpTo(request, 200_000); if (raw === null) return json({ error: "too large" }, 413);
  const body = typeof raw === "string" ? raw : new TextDecoder().decode(raw), mid = await recallSigned(m.secret, request.headers, body);
  const r = mid ? await byKey(L.bucket, parts) : null; if (!r || r.kind !== "meeting") return refused();
  let d = null; try { d = JSON.parse(body); } catch { d = null; }
  const w = wordsOf(d); if (!w || (r.ref && w.bot && w.bot !== r.ref)) return json({ ok: true }, 200);
  await updateJson(L.bucket, textKey(r.uid, r.mate, r.id), (o) => {
    const was = linesOf(o), seen = Array.isArray(o && o.seen) ? o.seen : []; if (seen.includes(mid)) return undefined;
    if (JSON.stringify(was).length > TEXT_MAX) return undefined;
    const l = was.slice(); let i = l.length; while (i > 0 && l[i - 1].t > w.t) i--;
    const before = l[i - 1], clock = (r.startedAt || r.at) + Math.round(w.t * 1000);
    if (i === l.length && before && before.who === w.who && before.text.length < 500) l[i - 1] = { ...before, text: before.text + " " + w.text }; else l.splice(i, 0, { who: w.who, text: w.text, t: w.t, at: clock });
    return { lines: l, seen: [...seen, mid].slice(-60) };
  }, { tries: 10, pause: 40 });
  return json({ ok: true }, 200);
}

// ── TOLD TO THE MATE THAT ASKED ──
/** The record a Mate's turn is about, its words with it, only one that is over (coder-routes.mjs builds the report from it). */
export async function lineForTurn(bucket, uid, mate, id) { const x = { uid, mate, id: String(id) }; if (!LINE_ID.test(x.id) || !MATE_ID.test(mate)) return null; const r = await readRec(bucket, x); return r && !lineOpen(r.state) ? { ...r, lines: await readLines(bucket, x) } : null; }
/** Tells a cloud Mate about one that is over, when it can take it. `coder`: Coder's own API as that person. → whether it was told. */
export async function tellMate(L, coder, x, free = () => true, now = Date.now()) {
  const r = await lookAt(L, x, now, 20_000); if (!r) return false;
  if (r.here || r.told || lineOpen(r.state)) return !!r.told;
  const meta = await getJson(L.bucket, "coder/" + r.uid + "/" + r.mate + "/meta.json", null); if (!meta || !free(meta)) return false;
  const res = await coder(new Request("https://gofarther.dev/api/coder/projects/" + r.mate + "/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fromLine: r.id, mid: "line-" + r.id }) }), { id: r.uid, email: r.email }).catch(() => null);
  if (!res || res.status !== 200) return false;
  const d = await res.json().catch(() => ({})); if (d && d.waiting === true) return false;
  await patch(L.bucket, r, { told: true }); await forgetOpen(L.bucket, r.uid, r.id); return true;
}
/** EVERY MINUTE, FROM THE HOST'S TICK, with every tab closed. */
export async function linesTick(L, coder, { only = () => true, free = () => true, blocked = new Set() } = {}, now = Date.now()) {
  const out = { told: 0 };
  await some(await keysUnder(L.bucket, LINES_PREFIX), async ({ key }) => {
    const d = await readJson(L.bucket, key); if (!d || typeof d.uid !== "string" || !Array.isArray(d.open) || !d.open.length) { if (!d || d.day !== today(now)) await L.bucket.delete(key); return; }
    for (const o of d.open) {
      const x = { uid: d.uid, mate: o.mate, id: o.id }, r = await readRec(L.bucket, x);
      // (Its chat was deleted while it went on: it is ended, and nothing is told.)
      if (!r) { await endGone(L, o); await forgetOpen(L.bucket, d.uid, o.id); continue; }
      if (now - r.at > KEEP_OPEN_MS && !(r.joinAt > now - KEEP_OPEN_MS)) { await forgetOpen(L.bucket, d.uid, o.id); continue; }
      if (r.told) { await forgetOpen(L.bucket, d.uid, o.id); continue; }
      // (A blocked account's call or meeting that still goes on is ended, and told once the account is opened again.)
      if (blocked.has(d.uid)) { await endGone(L, o); continue; }
      if (r.here) { await lookAt(L, x, now, 20_000); continue; }
      if (only(d) && (await tellMate(L, coder, x, free, now))) out.told++;
    }
  });
  return out;
}
async function endGone(L, o) { if (!o.ref || o.over) return; const p = o.kind === "call" ? phoneOf(L.env) : meetOf(L.env); if (p) await (o.kind === "call" ? hangUp(p, L.fetchFn, o.ref) : guestLeaves(p, L.fetchFn, o.ref, true)).catch(() => {}); }
/** A Mate's calls and meetings, gone with its chat: what still goes on is ended. */
export async function dropLines(L, uid, mate) {
  const d = await getJson(L.bucket, listKey(uid), null), open = d && Array.isArray(d.open) ? d.open.filter((o) => o.mate === mate) : [];
  for (const o of open) { await lineDropped(L.env, await readRec(L.bucket, { uid, mate, id: o.id })); await endGone(L, o); await forgetOpen(L.bucket, uid, o.id); }
  for (const { key } of await keysUnder(L.bucket, dirOf(uid, mate))) await L.bucket.delete(key);
}

// ── THE PAGE ──
/**
 * GET gloopy/lines?chat=<mate>&ids=a,b     { lines: { <id>: … }, mine? }  (`mine`: their own number, while a call can be taken over)
 * GET gloopy/lines?here=1                  { open: [{ id, mate }] } those of the Mates on this person's own computers
 * POST gloopy/lines { chat, ask }          what a Mate on their computer asked
 * POST gloopy/lines { chat, drop: true }     that Mate was deleted: what goes on is ended
 * POST gloopy/lines/<id> { chat, do: "end" | "take" (number) | "forget" }
 */
export async function linesRoute(L, request, url, user, parts, { phone = async () => "" } = {}) {
  const uid = user.id, who = { id: uid, email: user.email }, post = request.method === "POST";
  if (request.method === "GET" && parts.length === 2) {
    if (url.searchParams.get("here") === "1") { const d = await getJson(L.bucket, listKey(uid), null); return json({ ok: true, open: ((d && d.open) || []).filter((o) => o.here).map((o) => ({ id: o.id, mate: o.mate })) }, 200); }
    const mate = String(url.searchParams.get("chat") || ""), ids = [...new Set(String(url.searchParams.get("ids") || "").split(","))].filter((s) => LINE_ID.test(s)).slice(0, 20); if (!MATE_ID.test(mate)) return json({ error: "Which Mate?" }, 400);
    const got = (await Promise.all(ids.map((id) => lookAt(L, { uid, mate, id })))).filter(Boolean);
    return json({ ok: true, lines: Object.fromEntries(got.map((r) => [r.id, lineView(r)])), ...(got.some((r) => r.kind === "call" && r.state === "on") ? { mine: await phone().catch(() => "") } : {}) }, 200);
  }
  if (!post) return json({ error: "not found" }, 404);
  const raw = await bodyUpTo(request, 50_000); if (raw === null) return json({ error: "That is too long." }, 413);
  let b = null; try { b = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { b = null; }
  const mate = String((b && b.chat) || ""); if (!MATE_ID.test(mate)) return json({ error: "Which Mate?" }, 400);
  if (parts.length === 2 && b.drop === true) { await dropLines(L, uid, mate); return json({ ok: true }, 200); }
  if (parts.length === 2) return json(await askedOfLines(L, { who, mate, here: true, ask: b.ask }), 200);
  const x = { uid, mate, id: String(parts[2]) }; if (parts.length !== 3 || !LINE_ID.test(x.id)) return json({ error: "not found" }, 404);
  if (b.do === "forget") { const r = await readRec(L.bucket, x); if (r && (!r.here || lineOpen(r.state))) return json({ error: "It is still going." }, 409); await L.bucket.delete(recKey(uid, mate, x.id)); await L.bucket.delete(textKey(uid, mate, x.id)); await forgetOpen(L.bucket, uid, x.id); return json({ ok: true }, 200); }
  const r = b.do === "take" ? await takeOver(L, x, b.number) : b.do === "end" ? await endLine(L, x) : { error: "Give do." };
  if (r.error) return json({ error: r.error.charAt(0).toUpperCase() + r.error.slice(1).replace(/\.?$/, ".") }, 409);
  const now = await lookAt(L, x, Date.now(), 0); return json({ ok: true, ...(now ? { line: lineView(now) } : {}) }, 200);
}
