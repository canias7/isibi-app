// WHAT A "NOT NOW" COVERS (2026-12-29). Said to a connector's card, it is for that tool and whoever or whatever it was about: "email Ana and
// Bob" with a no to Ana's still asks about Bob's. Anything for the same person, place or thing stays refused, however it is worded, and so
// does a call that doesn't clearly say it is about another one. Kept with the chat as one line of text: the step, then what it was about. No AI.
//
// Looked at in this order, and the first that either of them has decides: whom it goes to, other people, places (a channel, a group), things by
// their id, address or path, and last what holds them (a calendar, a project). A title alone tells nothing apart: it is only words.
const LONG = /^(?:body|text|message|content|contents|html|markdown|description|note|notes|comment|snippet|raw|caption|summary|details)$/;
const SKIP = /(?:^|_)(?:token|secret|password|passcode|api_?key|idempotency_?key|request_id|trace_id|nonce|client_id|connector_account|account|account_id|from|sender|reply_to|currency|time_?zone|locale|language)$/;
const TAIL = "(?:_(?:ids?|names?|e?mails?|address(?:es)?|numbers?|list|keys?))*$";
const TO = new RegExp("(?:^|_)(?:to|cc|bcc|recipients?|attendees?|guests?|invitees?|participants?|assignees?|payees?|beneficiary|receivers?|destination)" + TAIL);
const PEOPLE = new RegExp("(?:^|_)(?:members?|users?|people|persons?|contacts?|customers?|clients?|leads?|candidates?|e?mails?|phones?|mobile|handle|username)" + TAIL);
const PLACES = /(?:^|_)(?:channels?|chats?|rooms?|groups?|conversations?|audiences?|segments?|lists?|subreddit|threads?)(?:_(?:ids?|names?|keys?))?$/;
const HOLDS = /(?:^|_)(?:calendars?|workspaces?|teams?|projects?|repos?|repository|owner|organi[sz]ation|org|folders?|databases?|sites?|stores?|mailbox|labels?|parent|boards?|drive|bucket|zone|region)(?:_(?:ids?|names?|keys?|slug))?$/;
const THINGS = /(?:^|_)(?:ids?|uuid|uri|urls?|links?|href|paths?|slug|sha|sku|(?:issue|pull|pr|ticket|order|invoice|row|page|item|record)_?(?:number|no|key)|number|key|files?|file_?names?|documents?|docs?|events?|issues?|tasks?|tickets?|records?|orders?|products?|invoices?|drafts?|messages?|branch|domain)$/;
export const EMAIL = /[\p{L}\p{N}._%+'-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/gu;
/** (The person's own place, which is in every call: it tells nothing apart.) */
const OWN = new Set(["me", "self", "primary", "default", "inbox"]);
const TIERS = ["to", "people", "places", "things", "holds"], VALUES = 60, VALUE = 200, KEPT = 4000;

const fold = (t) => String(t == null ? "" : t).normalize("NFKD").replace(/[\u0300-\u036f]|[\p{Cf}]/gu, "").toLowerCase().trim();
export const keyOf = (k) => fold(String(k).replace(/([\p{Ll}\d])(?=\p{Lu})/gu, "$1_")).replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "");
/** Whether a field says whom it goes to, or is the letter itself. `key`: as keyOf gives it. */
export const isWho = (key) => TO.test(key) || PEOPLE.test(key), isLetter = (key) => LONG.test(key);
const words = (t) => fold(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** An email address as the one inbox it reaches: no "+something", and none of the dots Gmail doesn't count. */
function inbox(a) {
  let [who, at] = fold(a).split("@"); who = who.replace(/^['.]+|\+.*$/g, ""); if (at === "googlemail.com") at = "gmail.com";
  return (at === "gmail.com" ? who.replace(/\./g, "") : who) + "@" + at;
}
/** Whom, where and what a call is about: { to: [...], people, places, things, holds }. */
export function aboutOf(args) {
  const out = { to: [], people: [], places: [], things: [], holds: [] };
  const add = (k, v) => { const t = fold(v).slice(0, VALUE); if (/[\p{L}\p{N}]/u.test(t) && !OWN.has(t) && !out[k].includes(t)) out[k].push(t); };
  const walk = (v, key, under, deep) => {
    if (v === null || v === undefined || typeof v === "boolean" || deep > 8 || SKIP.test(key)) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, key, under, deep + 1); return; }
    const kind = LONG.test(key) ? "" : TO.test(key) ? "to" : PEOPLE.test(key) ? "people" : PLACES.test(key) ? "places" : HOLDS.test(key) ? "holds" : THINGS.test(key) ? "things" : "";
    if (typeof v === "object") { for (const [k, x] of Object.entries(v)) walk(x, keyOf(k), under || (["to", "people", "places"].includes(kind) ? kind : ""), deep + 1); return; }
    if (LONG.test(key)) return;
    const s = String(v), as = under || kind, mails = [...new Set((s.match(EMAIL) || []).map(inbox))];
    // (An address anywhere but in the letter itself is somebody it is about.)
    for (const m of mails) add(as === "to" ? "to" : "people", m);
    if (as === "to" || as === "people") { for (const p of s.replace(EMAIL, " ").split(/[,;<>()"\n]+/)) add(as, p); } else if (as && s.length <= VALUE) add(as, s);
  };
  walk(args && typeof args === "object" ? args : {}, "", "", 0);
  return out;
}
/** What somebody is given by, so only the same kinds are told apart: an address, a phone number, an id, a name. */
const wayOf = (t) => (t.includes("@") && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) ? "email" : /^\+?[\d\s().-]{7,}$/.test(t) ? "phone" : /\d/.test(t) && !/\s/.test(t) ? "id" : "name");
function samePeople(a, b) {
  const ways = (l) => new Set(l.map(wayOf)), B = ways(b);
  if (![...ways(a)].some((w) => B.has(w))) return true; // (An address and a name: it can't be told that they are two people.)
  const one = (x, y) => {
    if (x === y) return true;
    const p = wayOf(x), q = wayOf(y);
    if (p === "email" && q === "email") return false;
    if (p === "phone" && q === "phone") { const m = x.replace(/\D/g, ""), n = y.replace(/\D/g, ""); return m.endsWith(n) || n.endsWith(m); }
    const m = words(p === "email" ? x.split("@")[0] : x), n = words(q === "email" ? y.split("@")[0] : y);
    return m.some((w) => w.length > 1 && n.includes(w));
  };
  return a.some((x) => b.some((y) => one(x, y)));
}
/** One id, address or path in the other: "a.txt" and "/docs/a.txt", a page's id and its link. */
const within = (x, y) => { const [s, l] = x.length < y.length ? [x, y] : [y, x], i = l.indexOf(s), edge = (c) => !c || /[^\p{L}\p{N}]/u.test(c); return x === y || (s.length > 2 && i >= 0 && edge(l[i - 1]) && edge(l[i + s.length])); };
/** Whether `b` is for the same person, place or thing as `a`, or can't be told apart from it. */
export function sameAim(a, b) {
  for (const k of TIERS) {
    const x = a[k] || [], y = b[k] || []; if (!x.length && !y.length) continue;
    if (!x.length || !y.length) return true;
    if (k === "to") return samePeople(x, y) || x.some((p) => p.includes("@") && (b.people || []).includes(p));
    if (k === "people") return samePeople(x, y);
    return x.some((p) => y.some((q) => within(p.replace(/^[#@]/, ""), q.replace(/^[#@]/, ""))));
  }
  return true;
}
/** A no to a step, as it is kept: the step alone where it covers any call of it. */
export function noTo(step, args) {
  const s = String(step || ""), a = aboutOf(args);
  if (!TIERS.some((k) => a[k].length) || TIERS.some((k) => a[k].length > VALUES)) return s;
  const kept = JSON.stringify(Object.fromEntries(Object.entries(a).filter(([, l]) => l.length).map(([k, l]) => [k, l.slice(0, VALUES)])));
  return kept.length > KEPT ? s : s + "\n" + kept;
}
/** Whether what the owner said no to (`list`) covers this call of `step`. With no `args`: whether any no was about that step at all. */
export function saidNo(list, step, args) {
  for (const d of list || []) {
    const [s, kept] = String(d).split("\n"); if (s !== step) continue;
    if (!kept || args === undefined) return true;
    let a = null; try { a = JSON.parse(kept); } catch { return true; }
    if (sameAim(a, aboutOf(args))) return true;
  }
  return false;
}
/**
 * A NO WITH A NOTE (2026-12-30: "Decline and send", what the person wants instead). The very same call stays refused, and so does the step while
 * nothing was done about their words; a call that was changed, or made after something else was done, is asked about on a card of its own.
 * Kept beside the no, as one line more: a computer with older code takes it for a step nobody makes. `call`: the declined call's mark.
 */
const NOTED = "\u0001note\n";
export const withNote = (step, call) => NOTED + String(step || "") + "\n" + (/^[0-9a-f]{32}$/.test(String(call || "")) ? call : "");
/** The notes in a list of noes: step → { call }. */
export const notesOf = (list) => new Map((Array.isArray(list) ? list : []).filter((x) => typeof x === "string" && x.startsWith(NOTED)).map((x) => { const [step, call] = x.slice(NOTED.length).split("\n"); return [step, { call: call || "" }]; }));
/** The same list without the notes of an earlier no to `step`: the last answer counts. */
export const dropNotes = (list, step) => (Array.isArray(list) ? list : []).filter((x) => !String(x).startsWith(NOTED + String(step || "") + "\n"));
