// PEOPLE'S SKILLS IN THE MARKETPLACE (2026-12-30): what is kept when a person sends one of their own skills, how it is decided, and how it is given out.
// Off until the Worker's setting SKILL_SUBMIT is "on" (submitOn). The page's addresses are in skill-market-page.mjs, the admin site's methods in
// admin-door.mjs, the automatic check in skill-check.mjs. Nothing here answers a request.
//
//   coder/skill-market/items/<uid>/<id>.json        one skill sent: { id: "cs-…", uid, for, source, n, wait, live, down, note, history, reports, … }
//   coder/skill-market/files/<uid>/<id>/<file>      a file's bytes, frozen: never written twice; another version is another file
//   coder/skill-market/senders/<uid>.json           { sends: [times], waiting: { <id>: time }, reported: [times], blocked: { at, why } | null }
//   coder/skill-market/queue/<time>~<uid>~<id>      an empty mark for each one that waits, so the oldest is first in a list
//   coder/skill-market/live.json                    { skills: { <id>: what a row of the Marketplace shows, uid, v, hash } }
//   coder/skill-market/sketches.json                { <id>: what it is compared by } (skill-check.mjs sketchOf)
//   coder-shared/skill-market/settings.json         { stopped: { at, why } | null }: the switch that stops new ones
//   coder/<uid>/skill-adds.json                     { ids }: which ones this account added, so it counts once
//
// THE RECORD IS WHAT COUNTS. `wait` is the version sent last (state: "review", "changes" or "refused"), `live` the approved one, `down` one that was
// taken down. Each is whole: name, when, about, by, text, category, files (with their sizes and SHA-256), `v` (1, 2, 3…) and `hash`, one SHA-256 over all
// that a person who adds it gets. Changing the skill in one's own list changes nothing here. Every change is made on the version of the record that was
// read, so two at one moment never mix.
//
// WHAT WAS APPROVED IS WHAT IS GIVEN OUT. A decision names the version AND its hash: sent again, taken back or changed meanwhile, it is refused. live.json
// is only the list, made from the records (`publish`). To give one out, the list, the record and the hash worked out again from the words must agree, and each
// file's bytes must give its SHA-256 (`given`, `givenFile`).
import { getJson, readJson, updateJson, StoreError } from "./coder-store.mjs";
import { cleanFields, mb } from "./mate-skill-read.mjs";
import { MARKET, MAKER } from "./mate-market.mjs";
import { SKILL_NAME, skillNameTaken } from "../container/coder-skill-names.mjs";
import { bareName, checkSkill, likeOurs, sketchOf, unseen } from "./skill-check.mjs";
import { SENT_ALL_MAX, fileNo } from "./skill-files.mjs";
import { ours } from "./coder-skills-page.mjs";

/** The Worker's setting: people can send skills and see each other's. Anything but "on" is off. */
export const submitOn = (env) => String((env && env.SKILL_SUBMIT) || "").trim().toLowerCase() === "on";

// ── LIMITS ──
export const WAIT_MAX = 5, DAY_MAX = 10, SENT_MAX = 50, REPORTS_DAY = 20, ABOUT_MAX = 200, BY_MAX = 40, REASON_MAX = 500, NOTE_MAX = 2000;
const DAY = 86_400_000, HISTORY = 60, REPORTS_KEPT = 500;

/** The Marketplace's categories, for Mates and for Coder. */
export const CATEGORIES = Object.freeze({
  mates: Object.freeze([["everyday", "Everyday"], ["money", "Money"], ["travel", "Travel"], ["food", "Food"], ["work", "Work"], ["school", "School"], ["shopping", "Shopping"]].map(([id, name]) => Object.freeze({ id, name }))),
  coder: Object.freeze([["code", "Code"], ["web", "Web pages"], ["data", "Data"], ["testing", "Testing"], ["writing", "Writing"], ["everyday", "Everyday"]].map(([id, name]) => Object.freeze({ id, name }))),
});
export const isCategory = (side, id) => (Object.hasOwn(CATEGORIES, side) ? CATEGORIES[side] : []).some((c) => c.id === id);

// ── WHERE ──
const TOP = "coder/skill-market/";
export const itemsOf = (uid = "") => TOP + "items/" + (uid ? uid + "/" : ""), itemKey = (uid, id) => itemsOf(uid) + id + ".json";
export const bytesKey = (uid, id, f) => TOP + "files/" + uid + "/" + id + "/" + f, senderKey = (uid) => TOP + "senders/" + uid + ".json";
export const QUEUE = TOP + "queue/", LIVE_KEY = TOP + "live.json", SKETCH_KEY = TOP + "sketches.json", SETTINGS_KEY = "coder-shared/skill-market/settings.json", addedKey = (uid) => "coder/" + uid + "/skill-adds.json";
export const MARKET_ID = /^cs-[0-9a-f]{16}$/, HASH = /^[0-9a-f]{64}$/;
const markOf = (at, uid, id) => QUEUE + String(at).padStart(14, "0") + "~" + uid + "~" + id;

const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""), random = () => hex(crypto.getRandomValues(new Uint8Array(8))), enc = new TextEncoder();
export const sha = async (b) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", typeof b === "string" ? enc.encode(b) : b)));
const rec = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}), list = (v) => (Array.isArray(v) ? v : []);
const no = (error, status = 400, more = {}) => ({ error, status, ...more }), io = async (code, key, p) => { try { return await p; } catch (e) { throw e instanceof StoreError ? e : new StoreError(code, key, e); } };
/** One number for everything that is given out: a different word, name or file is a different hash. The category is not in it: it can be put right later. */
export const hashOf = (side, c) => sha(JSON.stringify(["go-farther-skill-1", side, c.name, c.when, c.about, c.by, c.text, c.files.map((f) => [f.name, f.size, f.sha256])]));

// ── THE RECORD ──
/** What a list shows of a record, kept beside it (its metadata), so that a list is read without opening each. */
const cardOf = (r) => ({ id: r.id, uid: r.uid, for: r.for, source: r.source || "", state: stateOf(r), live: !!r.live, name: (r.wait || r.live || r.down || r).name, by: (r.wait || r.live || r.down || r).by, category: (r.wait || r.live || r.down || {}).category || "", v: (r.wait || r.live || r.down || r).v || 0, light: (r.wait && r.wait.check && r.wait.check.light) || "", reason: r.wait ? r.wait.reason || "" : r.live ? "" : (r.down && r.down.reason) || "", at: r.at, sentAt: r.wait ? r.wait.at : 0, liveAt: r.live ? r.live.approvedAt : 0, updatedAt: r.updatedAt, featured: r.featured === true, reports: list(r.reports).length });
/** review, changes, refused (of the version that waits); live; down; back (taken back or removed by the person). */
export const stateOf = (r) => (r.wait ? r.wait.state : r.live ? "live" : r.down ? "down" : "back");
const packed = (o) => { let s = ""; for (const b of enc.encode(JSON.stringify(o))) s += String.fromCharCode(b); return btoa(s); };
const unpacked = (s) => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))); } catch { return null; } };
export const readItem = async (bucket, uid, id) => (MARKET_ID.test(id) ? getJson(bucket, itemKey(uid, id), null) : null);
/**
 * The record changed on the version that was read: `fn(record or null)` → the new record, or undefined to leave it. It may run more than once.
 * → the record as it is now. (As updateJson in coder-store.mjs, with the list's line beside it.)
 */
async function change(bucket, uid, id, fn, now) {
  const key = itemKey(uid, id);
  for (let i = 0; i < 12; i++) {
    const was = await readJson(bucket, key, null), next = fn(was.value); if (next === undefined) return was.value;
    const r = { ...next, updatedAt: now, history: list(next.history).slice(-HISTORY) }, onlyIf = was.found ? new Headers({ "if-match": was.httpEtag }) : new Headers({ "if-none-match": "*" });
    let put; try { put = await bucket.put(key, JSON.stringify(r), { httpMetadata: { contentType: "application/json" }, customMetadata: { card: packed(cardOf(r)) }, onlyIf }); } catch (e) { throw new StoreError("write", key, e); }
    if (put !== null) return r;
    await new Promise((ok) => setTimeout(ok, 15 * (i + 1) + Math.floor(Math.random() * 15)));
  }
  throw new StoreError("busy", key);
}
const card = async (bucket, o) => { const c = unpacked((o.customMetadata || {}).card || ""); if (c) return c; const r = await getJson(bucket, o.key, null).catch(() => null); return r ? cardOf(r) : null; };
/** Every skill this person sent, as a list shows them. */
export async function ownCards(bucket, uid) {
  const out = []; let cursor;
  do { const p = await io("read", itemsOf(uid), bucket.list({ prefix: itemsOf(uid), include: ["customMetadata"], ...(cursor ? { cursor } : {}) })); for (const o of p.objects || []) { const c = await card(bucket, o); if (c) out.push(c); } cursor = p.truncated ? p.cursor : undefined; } while (cursor);
  return out;
}
const said = (r, at, what, who, more = {}) => ({ ...r, history: [...list(r.history), { at, what, who, ...more }] });
const drop = async (bucket, uid, id, files, but = []) => { const keep = new Set(but.map((f) => f.id)); for (const f of files) if (!keep.has(f.id)) await bucket.delete(bytesKey(uid, id, f.id)).catch(() => {}); };
const filesOf = (r) => [r && r.wait, r && r.live, r && r.down].filter(Boolean).flatMap((c) => c.files);
/** The files no version of the record has any more. */
const tidy = (bucket, was, now) => (was ? drop(bucket, was.uid, was.id, filesOf(was), filesOf(now)) : null);

// ── WHO MAY SEND ──
export const readSettings = async (bucket) => { const s = rec(await getJson(bucket, SETTINGS_KEY, null)); return { stopped: s.stopped && typeof s.stopped === "object" ? s.stopped : null }; };
export const setStopped = (bucket, stopped, why, now) => updateJson(bucket, SETTINGS_KEY, (v) => (!!rec(v).stopped === stopped ? undefined : { ...rec(v), stopped: stopped ? { at: now, why } : null }), { fallback: null, tries: 12 });
export const readSender = async (bucket, uid) => { const s = rec(await getJson(bucket, senderKey(uid), null)); return { sends: list(s.sends), waiting: rec(s.waiting), reported: list(s.reported), blocked: s.blocked && typeof s.blocked === "object" ? s.blocked : null }; };
const changeSender = (bucket, uid, fn) => updateJson(bucket, senderKey(uid), (v) => fn({ ...rec(v), sends: list(rec(v).sends), waiting: rec(rec(v).waiting), reported: list(rec(v).reported) }), { fallback: null, tries: 12 });
export const setSenderBlocked = (bucket, uid, blocked, why, now) => changeSender(bucket, uid, (s) => (!!s.blocked === blocked ? undefined : { ...s, blocked: blocked ? { at: now, why } : null }));
export const STOPPED = "New skills can’t be sent just now. Try again later.", SHUT = "You can’t send skills to the Marketplace. If you think that is a mistake, write to us.", IN_TEAM = "A team’s skills can’t be sent to the Marketplace yet. Send it from your own account.";
/** Why this person can't send one now, or "". `user`: who is signed in. */
export async function sendNo(bucket, user) {
  if (user.place) return IN_TEAM; const [set, me] = await Promise.all([readSettings(bucket), readSender(bucket, user.id)]);
  return me.blocked ? SHUT : set.stopped ? STOPPED : "";
}
const notWaiting = (bucket, uid, id) => changeSender(bucket, uid, (s) => { if (!Object.hasOwn(s.waiting, id)) return undefined; const { [id]: _g, ...waiting } = s.waiting; return { ...s, waiting }; }).catch(() => {});
/** A place among those that wait, and one of today's sends, taken before anything is kept: many at one moment never pass the limit. → null, or why not. */
async function takePlace(bucket, uid, id, now) {
  for (let again = false; ; again = true) {
    let why = null, full = false;
    await changeSender(bucket, uid, (s) => {
      why = null; full = false; const sends = s.sends.filter((t) => now - t < DAY); if (s.blocked) { why = no(SHUT, 403, { shut: true }); return undefined; }
      if (sends.length >= DAY_MAX) { why = no("You sent " + DAY_MAX + " skills in the last day, the most there can be. Try again tomorrow.", 429); return undefined; }
      if (!Object.hasOwn(s.waiting, id) && Object.keys(s.waiting).length >= WAIT_MAX) { full = true; why = no("You have " + WAIT_MAX + " skills in review, the most there can be. Wait for an answer, or take one back.", 429); return undefined; }
      return { ...s, sends: [...sends, now], waiting: { ...s.waiting, [id]: now } };
    });
    if (!full || again) return why;
    // (One counted as waiting that isn't, after a step that broke: looked at once, then tried again.)
    const waits = new Set((await ownCards(bucket, uid)).filter((c) => c.state === "review").map((c) => c.id)); let freed = false;
    await changeSender(bucket, uid, (s) => { const left = Object.fromEntries(Object.entries(s.waiting).filter(([k, t]) => waits.has(k) || now - t < 120_000)); freed = Object.keys(left).length < Object.keys(s.waiting).length; return freed ? { ...s, waiting: left } : undefined; }); if (!freed) return why;
  }
}

// ── SENDING ──
/** What the form says, clean: { name, about, by, category } or { error, field }. `own`: the skill as it is in the person's list. */
export function cleanForm(side, own, b) {
  const one = (k) => (typeof b[k] === "string" ? b[k].toWellFormed().normalize("NFC").replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim() : ""), bad = (error, field) => no(error, 400, { field }), n = (s) => [...s].length;
  if (b.mine !== true) return bad("Say that you made this skill and that anyone can use it.", "mine");
  const f = cleanFields({ name: b.name === undefined ? own.name : b.name, when: own.when, text: own.text }); if (f.error) return no(f.error, f.status, { field: f.field });
  if (side === "coder") { if (!SKILL_NAME.test(f.name)) return bad("The name can have letters, digits, - and _, and no spaces.", "name"); const t = skillNameTaken(f.name); if (t) return bad(t, "name"); if (ours().some((s) => s.name === f.name.toLowerCase())) return bad("Coder has a skill called " + f.name.toLowerCase() + " already. Give yours another name.", "name"); }
  const about = one("about"), by = one("by"); if (n(about) < 3) return bad("Say in one or two lines what it does.", "about"); if (n(about) > ABOUT_MAX) return bad("“What it does” is " + n(about) + " characters. It can have " + ABOUT_MAX + " at most.", "about");
  if (n(by) < 2) return bad("Give the name to show as its maker.", "by"); if (n(by) > BY_MAX) return bad("The name shown can have " + BY_MAX + " characters at most.", "by");
  if (/[@＠]|\bhttps?:|\bwww\.|\(at\)/i.test(by) || !/\p{L}/u.test(by)) return bad("The name shown can’t be an email or an address. Use a name.", "by"); if (likeOurs(by) === "ours") return bad("That name is ours. Use your own.", "by");
  for (const [k, v] of [["about", about], ["by", by]]) if (unseen(v).length) return bad("There are characters in it that can’t be seen. Type it again.", k);
  if (!isCategory(side, b.category)) return bad("Pick a category.", "category");
  return { name: f.name, when: f.when, text: f.text, about, by, category: b.category };
}
const OURS = {};
/** What a new one is compared with: ours and the ones that are live. */
async function others(bucket, side, uid, id) {
  OURS[side] ||= (side === "coder" ? ours() : MARKET).map((m) => ({ name: m.name, by: MAKER, sketch: sketchOf(m.text) }));
  const [live, sk] = await Promise.all([readLive(bucket), getJson(bucket, SKETCH_KEY, {}).catch(() => ({}))]);
  return [...OURS[side], ...Object.entries(live).filter(([k, x]) => k !== id && x.for === side).map(([k, x]) => ({ name: x.name, by: x.by, own: x.uid === uid, sketch: list(rec(sk)[k]) }))];
}
/** The check's result as it is kept. One that could not run is kept as that: { light: "none" }, and the skill waits. */
async function checked(bucket, side, uid, id, c, files, now, check) {
  try {
    const near = await others(bucket, side, uid, id), r = await check({ for: side, ...c, files }, { others: near }); if (r.no) return r;
    const twin = near.find((o) => !o.own && o.by !== MAKER && bareName(o.by) === bareName(c.by)); if (twin) { r.found.push({ kind: "name", level: "yellow", says: "Another maker in the Marketplace has this name.", shown: c.by, where: { part: "by", line: 1, from: 0, to: c.by.length } }); if (r.light === "green") r.light = "yellow"; }
    return { ...r, at: now };
  } catch (e) { console.log("skill market: the check of " + id + " could not run (" + ((e && e.name) || "error") + ")"); return { light: "none", found: [], more: 0, does: { sites: [], tools: [], commands: false, sends: false }, sketch: [], at: now }; }
}
/** Why these files can't go, by their names, sizes and first bytes alone, or null: asked whether the check runs or not. */
function filesNo(files) {
  const all = files.reduce((n, f) => n + f.bytes.length, 0); if (all > SENT_ALL_MAX) return no("These files are " + mb(all) + " together. In the Marketplace a skill’s files can be " + mb(SENT_ALL_MAX) + " at most.", 413, { field: "files" });
  for (const f of files) { const w = fileNo(f.name, f.bytes); if (w) return no(w, 400, { field: "files" }); } return null;
}
/** Looked through before it is sent, for the person: { found: [passwords and personal details, with their place] } or { error }. Nothing is kept. */
export async function lookFirst(bucket, side, uid, own, files, { now = Date.now(), check = checkSkill } = {}) {
  const w = filesNo(files); if (w) return w; const r = await checked(bucket, side, uid, "", { name: own.name, when: own.when, about: "", by: "", text: own.text }, files, now, check);
  return r.no ? no(r.no, 400, { field: "files" }) : { light: r.light, found: r.found.filter((f) => ["secret", "person"].includes(f.kind)).slice(0, 30).map((f) => ({ says: f.says, ...f.where, ...(f.where.file === undefined ? {} : { name: files[f.where.file].name }) })) };
}
/**
 * One skill sent: `own` { source, name, when, text } and `files` [{ name, bytes }] as they are in the person's list now, `form` what the person filled in.
 * → { item } (with `already` when this very version waits) or { error, status, field? }.
 */
export async function sendSkill(bucket, side, uid, own, files, form, { now = Date.now(), check = checkSkill } = {}) {
  const c = cleanForm(side, own, form); if (c.error) return c; const w = filesNo(files); if (w) return w;
  const cards = await ownCards(bucket, uid), mine = cards.find((x) => x.for === side && x.source === own.source); if (!mine && cards.length >= SENT_MAX) return no("You have sent " + SENT_MAX + " different skills, the most there can be.", 409);
  // (The same skill has the same id however often Send is pressed at one moment. A Coder skill's name can be another's later: then the next id.)
  let id = mine ? mine.id : ""; for (let k = 0; !id; k++) { const x = "cs-" + (await sha([uid, side, own.source, k].join("|"))).slice(0, 16); if (!cards.some((y) => y.id === x)) id = x; }
  const kept = await Promise.all(files.map(async (f) => ({ id: "f-" + random(), name: f.name, size: f.bytes.length, sha256: await sha(f.bytes) }))), body = { name: c.name, when: c.when, about: c.about, by: c.by, text: c.text, category: c.category, files: kept }, hash = await hashOf(side, body);
  const same = (r) => (!r || !r.wait || r.wait.hash !== hash ? "" : r.wait.state === "review" ? "waits" : "answered"), was = mine ? await readItem(bucket, uid, id) : null;
  if (same(was) === "waits" && was.wait.category === c.category) return { item: was, already: true }; if (same(was) === "answered") return no("Nothing has changed since our answer. Change the skill, then send it again.", 409); if (was && !was.wait && was.live && was.live.hash === hash) return no("This version is in the Marketplace already.", 409);
  const r = await checked(bucket, side, uid, id, c, files, now, check); if (r.no) return no(r.no, 400, { field: "files" });
  const full = await takePlace(bucket, uid, id, now); if (full) return full;
  const mark = markOf(now, uid, id); let before = null, item = null, twice = false;
  try {
    for (const [i, f] of kept.entries()) await io("write", bytesKey(uid, id, f.id), bucket.put(bytesKey(uid, id, f.id), files[i].bytes, { httpMetadata: { contentType: "application/octet-stream" } }));
    // (Its mark first: one that waits without a mark would never be seen.)
    await io("write", mark, bucket.put(mark, ""));
    item = await change(bucket, uid, id, (x) => {
      before = x; twice = same(x) === "waits" && x.wait.category === c.category; if (twice) return undefined; const n = ((x && x.n) || 0) + 1;
      return said({ ...(x || { id, uid, for: side, at: now, live: null, down: null, note: "", featured: false, reports: [] }), source: own.source, name: c.name, by: c.by, n, wait: { v: n, hash, ...body, at: now, state: "review", reason: "", check: r } }, now, x && x.wait && x.wait.state === "review" ? "sent again" : "sent", "maker", { v: n });
    }, now);
  } catch (e) {
    // (Not kept, or not known whether: looked at before anything is taken away.)
    const there = await readItem(bucket, uid, id).catch(() => undefined); if (there && there.wait && there.wait.files.some((f) => kept.some((k) => k.id === f.id)) || (there && there.wait && there.wait.at === now && there.wait.hash === hash)) return { item: there };
    if (there !== undefined) { await drop(bucket, uid, id, kept); await bucket.delete(mark).catch(() => {}); if (!there || !there.wait || there.wait.state !== "review") await notWaiting(bucket, uid, id); } throw e;
  }
  if (twice) { await drop(bucket, uid, id, kept); if (item.wait.at !== now) await bucket.delete(mark).catch(() => {}); return { item, already: true }; }
  if (before) { await tidy(bucket, before, item); if (before.wait && before.wait.at !== now) await bucket.delete(markOf(before.wait.at, uid, id)).catch(() => {}); }
  return { item };
}
/** The version that waits (or got an answer) taken back by the person. A live one stays. → the record, or null when there is none. */
export async function takeBack(bucket, uid, id, now = Date.now()) {
  let was = null; const r = await change(bucket, uid, id, (x) => { was = x; return x && x.wait ? said({ ...x, wait: null }, now, "taken back", "maker", { v: x.wait.v }) : undefined; }, now); if (!r) return null;
  if (was.wait) { await bucket.delete(markOf(was.wait.at, uid, id)).catch(() => {}); await notWaiting(bucket, uid, id); await tidy(bucket, was, r); } return r;
}
/** Out of the Marketplace, by the person: the live one, and a newer version that waits. People who added it keep their copy. */
export async function unlist(bucket, uid, id, now = Date.now()) {
  let was = null; const r = await change(bucket, uid, id, (x) => { was = x; return x && (x.live || x.wait || x.down) ? said({ ...x, wait: null, live: null, down: null, featured: false }, now, x.live ? "removed" : "taken back", "maker") : undefined; }, now); if (!r) return null;
  await publish(bucket, uid, id, now); if (was.wait) { await bucket.delete(markOf(was.wait.at, uid, id)).catch(() => {}); await notWaiting(bucket, uid, id); } await tidy(bucket, was, r); return r;
}
/** The person's own skill was deleted: what waits is taken back, a live one stays. Or it has another name now (Coder's id is its name). */
export async function sourceGone(bucket, side, uid, source, now = Date.now()) { for (const c of (await ownCards(bucket, uid)).filter((x) => x.for === side && x.source === source)) { await takeBack(bucket, uid, c.id, now); await change(bucket, uid, c.id, (x) => (x && x.source ? { ...x, source: "" } : undefined), now); } }
export async function sourceMoved(bucket, side, uid, from, to, now = Date.now()) { for (const c of (await ownCards(bucket, uid)).filter((x) => x.for === side && x.source === from)) await change(bucket, uid, c.id, (x) => (x && x.source === from ? { ...x, source: to } : undefined), now); }

// ── DECIDING ── (admin-door.mjs, which writes down who decided what before any of these is called)
export const MOVED = "This skill was sent again, taken back or decided since you opened it. Open it again.";
/** The words and every file of a version, still what its hash says. */
async function whole(bucket, r, c) {
  if ((await hashOf(r.for, c)) !== c.hash) return false;
  for (const f of c.files) if (!(await bytesOf(bucket, r.uid, r.id, f))) return false; return true;
}
/** A file's bytes, only when they are the ones that were sent. */
export async function bytesOf(bucket, uid, id, f) {
  const key = bytesKey(uid, id, f.id), o = await io("read", key, bucket.get(key)); if (!o) return null; const b = new Uint8Array(await io("read", key, o.arrayBuffer()));
  return b.length === f.size && (await sha(b)) === f.sha256 ? b : null;
}
/** `what`: "approve", "changes" or "refuse". Only the version `v` with this `hash`, only while it waits. Pressed twice, the second answers as the first. */
export async function decide(bucket, uid, id, { v, hash, what, reason = "", now = Date.now() }) {
  const is = (c) => !!c && c.v === v && c.hash === hash, first = await readItem(bucket, uid, id); if (!first) return no("This skill isn’t there any more.", 404);
  if (what === "approve" && is(first.live) && !is(first.wait)) { await publish(bucket, uid, id, now); return { item: first, already: true }; }
  if (!is(first.wait) || first.wait.state !== "review") return no(MOVED, 409, { moved: true });
  if (what === "approve") { if (!first.wait.check || first.wait.check.light === "none") return no("The automatic check has not run on it yet. Run it first.", 409); if (!(await whole(bucket, first, first.wait))) return no("Its files are not the ones that were sent. It can’t be approved: ask for it to be sent again.", 409); }
  let ok = false, was = null; const r = await change(bucket, uid, id, (x) => {
    was = x; ok = !!x && is(x.wait) && x.wait.state === "review"; if (!ok) return undefined;
    if (what !== "approve") return said({ ...x, wait: { ...x.wait, state: what === "changes" ? "changes" : "refused", reason, decidedAt: now } }, now, what === "changes" ? "asked for changes" : "not approved", "admin", { v, reason });
    const { state: _s, reason: _r, ...c } = x.wait; return said({ ...x, wait: null, down: null, live: { ...c, approvedAt: now, firstAt: (x.live && x.live.firstAt) || now } }, now, "approved", "admin", { v });
  }, now); if (!ok) return no(MOVED, 409, { moved: true });
  if (what === "approve") await publish(bucket, uid, id, now); await bucket.delete(markOf(was.wait.at, uid, id)).catch(() => {}); await notWaiting(bucket, uid, id); await tidy(bucket, was, r); return { item: r };
}
/** A live one taken down: this version only. It is kept in the record, so what was taken down can still be read. */
export async function takeDown(bucket, uid, id, { v, hash, reason = "", now = Date.now() }) {
  let ok = false, again = false, was = null; const is = (c) => !!c && c.v === v && c.hash === hash;
  const r = await change(bucket, uid, id, (x) => { was = x; ok = !!x && is(x.live); again = !!x && !x.live && is(x.down); return ok ? said({ ...x, live: null, featured: false, down: { ...x.live, at: now, reason } }, now, "taken down", "admin", { v, reason }) : undefined; }, now);
  if (!r) return no("This skill isn’t there any more.", 404); if (!ok && !again) return no("Another version is in the Marketplace now, or none. Open it again.", 409, { moved: true });
  await publish(bucket, uid, id, now); await tidy(bucket, was, r); return { item: r, ...(again ? { already: true } : {}) };
}
/** What isn't part of what was approved: its category, whether it stands first, the admin's own note. */
export async function adjust(bucket, uid, id, { category, featured, note }, now = Date.now()) {
  const r = await change(bucket, uid, id, (x) => { if (!x) return undefined; const to = (c) => (c && category !== undefined ? { ...c, category } : c); return { ...x, wait: to(x.wait), live: to(x.live), ...(featured !== undefined ? { featured: featured && !!x.live } : {}), ...(note !== undefined ? { note } : {}), history: note !== undefined ? x.history : [...list(x.history), { at: now, what: category !== undefined ? "category changed" : featured ? "featured" : "not featured any more", who: "admin" }] }; }, now);
  if (!r) return no("This skill isn’t there any more.", 404); if (note === undefined) await publish(bucket, uid, id, now); return { item: r };
}
/** The check once more, on the version that waits as it was sent. */
export async function checkAgain(bucket, uid, id, { v, hash, now = Date.now(), check = checkSkill }) {
  const r = await readItem(bucket, uid, id), c = r && r.wait; if (!c || c.v !== v || c.hash !== hash) return no(MOVED, 409, { moved: true });
  const files = []; for (const f of c.files) { const bytes = await bytesOf(bucket, uid, id, f); if (!bytes) return no("One of its files can’t be read. Ask for it to be sent again.", 409); files.push({ name: f.name, bytes }); }
  let k = await checked(bucket, r.for, uid, id, c, files, now, check); if (k.no) k = { light: "red", found: [{ kind: "runs", level: "red", says: k.no, shown: "", where: { part: "text", line: 0, from: 0, to: 0 } }], more: 0, does: { sites: [], tools: [], commands: false, sends: false }, sketch: [], at: now };
  const next = await change(bucket, uid, id, (x) => (x && x.wait && x.wait.v === v && x.wait.hash === hash ? { ...x, wait: { ...x.wait, check: k } } : undefined), now); return { item: next, ran: k.light !== "none" };
}

// ── THE MARKETPLACE'S LIST ──
export const readLive = async (bucket) => rec(rec(await getJson(bucket, LIVE_KEY, null)).skills);
/** live.json made to say what the record says, and looked at again afterwards: whoever changed the record meanwhile is never undone by an older look. */
export async function publish(bucket, uid, id, now = Date.now()) {
  for (let i = 0, last = null; i < 8; i++) {
    const r = await readItem(bucket, uid, id), l = r && r.live, row = l ? { uid, for: r.for, v: l.v, hash: l.hash, name: l.name, when: l.when, about: l.about, by: l.by, category: l.category, featured: r.featured === true, at: l.firstAt || l.approvedAt, updatedAt: l.approvedAt } : null, text = JSON.stringify(row); if (last === text) return;
    await updateJson(bucket, LIVE_KEY, (v) => { const s = rec(rec(v).skills), had = s[id]; if (JSON.stringify(had ?? null) === text) return undefined; const { [id]: _g, ...rest } = s; return { ...rec(v), skills: row ? { ...rest, [id]: row } : rest }; }, { fallback: null, tries: 20 });
    await updateJson(bucket, SKETCH_KEY, (v) => { const { [id]: _g, ...rest } = rec(v), k = row && l.check ? list(l.check.sketch) : []; return k.length ? { ...rest, [id]: k } : Object.hasOwn(rec(v), id) ? rest : undefined; }, { fallback: {}, tries: 12 }).catch(() => {});
    last = text;
  }
}
/** An approved skill to give out, or null: { id, uid, for, name, when, about, by, text, files, category, hash, at, updatedAt }. */
export async function given(bucket, id, side = "") {
  if (!MARKET_ID.test(id)) return null; const all = await readLive(bucket), row = Object.hasOwn(all, id) ? all[id] : null; if (!row || (side && row.for !== side)) return null;
  const r = await readItem(bucket, row.uid, id), l = r && r.live; if (l && l.hash === row.hash && l.v === row.v && (await hashOf(r.for, l)) === l.hash) return { ...row, id, text: l.text, name: l.name, when: l.when, about: l.about, by: l.by, files: l.files };
  if (!l || l.hash !== row.hash) await publish(bucket, row.uid, id).catch(() => {}); else console.log("skill market: " + id + " is not what was approved, and is not given out"); return null;
}
/** One file of it: its bytes, or null when they are not the ones that were approved. */
export const givenFile = (bucket, g, f) => bytesOf(bucket, g.uid, g.id, f);

/** Whether this add is this account's first of that skill: then it counts. Never its maker's own. `who`: the person, not their place in a team. */
export async function firstAdd(bucket, who, g) {
  if (g.uid === who) return false; let first = false;
  await updateJson(bucket, addedKey(who), (v) => { const ids = list(rec(v).ids); first = !ids.includes(g.id); return first ? { ids: [...ids, g.id].slice(-2000) } : undefined; }, { fallback: null, tries: 12 }); return first;
}

// ── REPORTS ──
/**
 * "Report this skill": one for each person and skill, on the admin site with the other reports. `m`: { id, name, by, uid? (of a person's skill) }.
 * → { ok, already? } or { error }.
 */
export async function reportSkill(bucket, user, m, { why, details }, now = Date.now()) {
  const who = user.person || user.id, clean = (s, n) => [...String(typeof s === "string" ? s : "").toWellFormed().replace(/[^\P{C}\n]/gu, "").trim()].slice(0, n).join(""), say = clean(why, 80), more = clean(details, 2000); if (!say && !more) return no("Say what is wrong with it.", 400, { field: "details" });
  const receipt = "fbr_" + (await sha(who + "|" + m.id)).slice(0, 16), key = "coder-feedback/" + receipt + ".json"; if (await io("read", key, bucket.head(key))) return { ok: true, already: true };
  let many = false; await changeSender(bucket, who, (s) => { const t = s.reported.filter((x) => now - x < DAY); many = t.length >= REPORTS_DAY; return many ? undefined : { ...s, reported: [...t, now] }; }); if (many) return no("You sent " + REPORTS_DAY + " reports in the last day, the most there can be. Try again tomorrow.", 429);
  const wrote = await io("write", key, bucket.put(key, JSON.stringify({ receipt, uid: who, title: "Skill: " + m.name, area: "Marketplace", details: [say, more].filter(Boolean).join("\n\n"), skill: { id: m.id, name: m.name, by: m.by, ...(m.uid ? { uid: m.uid } : {}) }, env: {}, at: now, emailed: false }), { httpMetadata: { contentType: "application/json" }, onlyIf: new Headers({ "if-none-match": "*" }) })); if (wrote === null) return { ok: true, already: true };
  // (Counted beside the skill. When that can't be written the report itself is there.)
  if (m.uid) await change(bucket, m.uid, m.id, (x) => (x && !list(x.reports).some((y) => y.receipt === receipt) ? { ...x, reports: [...list(x.reports), { receipt, at: now }].slice(-REPORTS_KEPT) } : undefined), now).catch(() => {});
  return { ok: true };
}

// ── THE ADMIN SITE'S LISTS ──
/** How many wait, up to a thousand (`more` says there are others). */
export async function waitingCount(bucket) { const p = await io("read", QUEUE, bucket.list({ prefix: QUEUE, limit: 1000 })); return { n: (p.objects || []).length, more: !!p.truncated }; }
/** Those that wait, oldest first: { cards, cursor }; `after`: the cursor of the page before. A mark whose skill doesn't wait any more is taken away on the way. */
export async function waiting(bucket, { after = "", limit = 30 } = {}, now = Date.now()) {
  const p = await io("read", QUEUE, bucket.list({ prefix: QUEUE, limit, ...(after ? { startAfter: QUEUE + after } : {}) })), all = p.objects || [], cards = await Promise.all(all.map(async (o) => {
    const [at, uid, id] = o.key.slice(QUEUE.length).split("~"), r = await readItem(bucket, uid || "", id || "").catch((e) => { if (e.code === "bad") return null; throw e; });
    if (r && r.wait && r.wait.state === "review" && r.wait.at === Number(at)) return cardOf(r); if (now - Number(at) > 600_000) await bucket.delete(o.key).catch(() => {}); return null; })); return { cards: cards.filter(Boolean), cursor: p.truncated && all.length ? all.at(-1).key.slice(QUEUE.length) : "" };
}
/**
 * Every one of them, by their lines alone: { cards, whole }. With many, they are listed in sixteen equal parts, six at a time (an account's id begins with
 * any of sixteen signs). `whole` false: there are more than `pages` lists hold (about 20,000).
 */
export async function allCards(bucket, { pages = 240 } = {}) {
  const top = itemsOf(), cards = []; let left = pages, out = false;
  const go = async (prefix, one) => { let cursor; do { if (left-- <= 0) { out = true; return true; } const p = await io("read", prefix, bucket.list({ prefix, include: ["customMetadata"], ...(cursor ? { cursor } : {}) })); if (one && p.truncated) return false; for (const o of p.objects || []) { const c = await card(bucket, o); if (c) cards.push(c); } cursor = p.truncated ? p.cursor : undefined; } while (cursor); return true; };
  if (!(await go(top, true))) { const parts = [..."0123456789abcdef"]; await Promise.all(Array.from({ length: 6 }, async () => { for (let d; (d = parts.shift()); ) await go(top + d); })); }
  return { cards, whole: !out };
}

// ── AN ACCOUNT THAT GOES ── (coder-account-delete.mjs)
/** Its keys here, by their names alone: everything it sent, the bytes, the marks. */
export async function marketKeys(bucket, uid) {
  const out = [], all = async (prefix, keep = () => true) => { let cursor; do { const p = await io("read", prefix, bucket.list({ prefix, ...(cursor ? { cursor } : {}) })); for (const o of p.objects || []) if (keep(o.key)) out.push(o.key); cursor = p.truncated ? p.cursor : undefined; } while (cursor); };
  await all(itemsOf(uid)); await all(TOP + "files/" + uid + "/"); await all(senderKey(uid)); await all(QUEUE, (k) => k.includes("~" + uid + "~")); return out;
}
/** Its skills out of the Marketplace's list. Before its records go: a skill in the list with no record is never given out, but it would still be shown. */
export async function leaveMarket(bucket, uid) {
  const mine = Object.entries(await readLive(bucket)).filter(([, x]) => x.uid === uid).map(([id]) => id); if (!mine.length) return 0; const without = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !mine.includes(k)));
  await updateJson(bucket, LIVE_KEY, (v) => ({ ...rec(v), skills: Object.fromEntries(Object.entries(rec(rec(v).skills)).filter(([, x]) => x.uid !== uid)) }), { fallback: null, tries: 20 }); await updateJson(bucket, SKETCH_KEY, (v) => without(rec(v)), { fallback: {}, tries: 12 }).catch(() => {}); return mine.length;
}
