// MATES' SKILLS (2026-12-26): the skills a person's Mates have, apart from Coder's own saved skills and plugins (src/coder-plugins.mjs).
// One skill is a name, when to use it, instructions, and files. The same ones work in a Mate's cloud chats and on the person's computer.
//
//   coder/<uid>/mate-skills.json             { skills: [{ id, name, when, text, files: [{ id, name, size, sha256 }], from?, by?, edited, on, at,
//                                              editedAt, rev }], teamOff: [team skills off for oneself], counted: [added from the Marketplace once] }
//   coder/<uid>/mate-skills-used.json        { <skill id>: { at, n } }   apart, so a use never stands in an edit's way
//   coder/<uid>/mate-skill-files/<file>      a file's bytes, never changed: another version is another file
//   coder/<uid>/mate-skill-staged/<file>.json   a file uploaded and in no skill yet; gone after a day (its id begins with when it was made)
//   coder-shared/mate-market/adds-<0…7>.json    how many times each Marketplace skill was added, and on which day; nobody's name
//
// PEOPLE'S SKILLS (2026-12-30, off until SKILL_SUBMIT is "on"): sending one's own to the Marketplace and adding somebody's. A copy of one has
// `from: "cs-…"`, its maker's name in `by` and `hash`, the version it is. The addresses and what the list says more: skill-market-page.mjs.
//
// `uid` is the place's (src/team-place.mjs), so a seat in a team has skills of its own; all of it is in the account's own folder, which
// goes with the account or the seat. A skill a team shares with everybody (src/team-shared.mjs) is not copied: it is read from the team.
//
// THE PAGE'S: handleMateSkills, every /api/coder/mate-skills address. THE MATE'S: skillsForMate (with each cloud turn, and asked for by the
// app on the person's computer), skillFile (a file, once its skill was loaded) and countUses.
import { getJson, updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { sharedFor } from "./team-shared.mjs";
import { meKey } from "./coder-profile.mjs";
import { cleanFields, cleanFileName, fileKey, kindOf, nameKey, mb, readSkill, typeOf, FILES_MAX, FILE_MAX, SKILLS_MAX, SKILL_BYTES_MAX, ZIP_MAX } from "./mate-skill-read.mjs";
import { MARKET, MAKER, categoryOf, marketSkill } from "./mate-market.mjs";
import { firstAdd, given, givenFile, sourceGone, submitOn } from "./skill-market.mjs";
import { listMore, marketAddresses, openMore, ownAddresses } from "./skill-market-page.mjs";

export const skillsKey = (uid) => "coder/" + uid + "/mate-skills.json";
export const usedKey = (uid) => "coder/" + uid + "/mate-skills-used.json";
export const fileKeyOf = (uid, id) => "coder/" + uid + "/mate-skill-files/" + id;
const stagedPrefix = (uid) => "coder/" + uid + "/mate-skill-staged/";
/** WHERE FILES ARE KEPT: a file's bytes, the marks of those that wait for their skill, and which ones a skill has. Coder's own: coder-skills-page.mjs. */
const MATE = { file: (uid, id) => fileKeyOf(uid, id), staged: stagedPrefix, held: async (bucket, uid) => new Set((await readDoc(bucket, uid)).skills.flatMap((s) => s.files.map((f) => f.id))) };
const stagedKey = (uid, id, K = MATE) => K.staged(uid) + id + ".json";
export const addsKey = (n) => "coder-shared/mate-market/adds-" + n + ".json";
export const SHARDS = 8;
const DAY = 86_400_000;
/** A staged file can go into a skill for a day, and is cleaned an hour later: never while somebody is saving it. */
export const STAGED_MS = DAY, STAGED_GONE_MS = DAY + 3_600_000, STAGED_MAX = 100;
const FILE_ID = /^f([0-9a-z]{9})-[0-9a-f]{16}$/, SKILL_ID = /^sk-[0-9a-f]{16}$/, TEAM_PRE = "team-";

const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(8)));
/** Ids for files uploaded together: next to each other in the list's order, which is the order they came in. */
const newFileIds = (now, n) => { const at = "f" + Math.max(0, now).toString(36).padStart(9, "0") + "-" + random().slice(0, 13); return Array.from({ length: n }, (_, i) => at + i.toString(16).padStart(3, "0")); };
const madeAt = (id) => { const m = FILE_ID.exec(id); return m ? parseInt(m[1], 36) : 0; };
const sha = async (b) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", b)));
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const fail = (error, status = 400, more = {}) => ({ error, status, ...more });
/** A storage step of bytes, its trouble said as coder-store.mjs says a record's. */
export const io = async (code, key, p) => { try { return await p; } catch (e) { throw e instanceof StoreError ? e : new StoreError(code, key, e); } };

// ── THE LIST ──
export const list = (v) => (Array.isArray(v) ? v : []);
const docOf = (v) => { const d = v && typeof v === "object" && !Array.isArray(v) ? v : {}; return { ...d, skills: list(d.skills).filter((s) => s && typeof s.id === "string" && typeof s.name === "string").map((s) => ({ ...s, files: list(s.files).filter((f) => f && typeof f.id === "string" && typeof f.name === "string") })), teamOff: list(d.teamOff), counted: list(d.counted) }; };
const readDoc = async (bucket, uid) => docOf(await getJson(bucket, skillsKey(uid), null));
const changeDoc = (bucket, uid, fn) => updateJson(bucket, skillsKey(uid), (v) => fn(docOf(v)), { fallback: null, tries: 12 });
/**
 * The same, for a change that comes with files. A write can be kept though its answer was lost, so when one fails the list is looked at again:
 * `landed(doc)` says whether the change is there. If not it throws, with `unsure` when the list could not be looked at either.
 */
async function changeWithFiles(bucket, uid, fn, landed) {
  try { await changeDoc(bucket, uid, fn); } catch (e) {
    if (!(e instanceof StoreError) || e.code !== "write") throw e;
    const doc = await readDoc(bucket, uid).catch(() => null); if (doc && landed(doc)) return;
    e.unsure = !doc; throw e;
  }
}
const readUsed = async (bucket, uid) => { const v = await getJson(bucket, usedKey(uid), null); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
const teamId = (name) => TEAM_PRE + String(name).toLowerCase();
/** The skills the team shares with everybody in it: [{ id, name, when, text }]. */
async function teamSkills(bucket, uid) {
  const s = await sharedFor(bucket, uid);
  return s ? s.skills.filter((x) => x && x.on !== false && typeof x.name === "string" && typeof x.body === "string").map((x) => ({ id: teamId(x.name), name: x.name, when: String(x.description || ""), text: x.body, files: [] })) : [];
}
/** Whose names go beside "By": the person's own and the team's. `user`: who is signed in, when known. */
export async function names(bucket, uid, user) {
  const me = await getJson(bucket, meKey(uid), null).catch(() => null), place = (user && user.place) || null;
  return { me: String((me && me.name) || (place && place.name) || (user && user.name) || "").trim() || "you", team: String((place && place.teamName) || "").trim() || "your team" };
}
export const fileOut = (f) => ({ id: f.id, name: f.name, size: f.size, kind: kindOf(f.name), type: typeOf(f.name).split(";")[0] });
function skillOut(s, used, who) {
  const u = (Object.hasOwn(used, s.id) && used[s.id]) || {}, more = s.from ? { from: s.from } : {};
  return { id: s.id, name: s.name, when: s.when, by: s.by || who.me, mine: !s.from, ...more, reviewed: !!s.from && s.edited !== true, edited: s.edited === true, on: s.on !== false, at: s.at || 0, editedAt: s.editedAt || 0, usedAt: Number(u.at) || 0, uses: Number(u.n) || 0, files: s.files.length, rev: s.rev || 1 };
}
const teamOut = (s, off, used, who) => ({ ...skillOut({ ...s, by: who.team, on: !off.includes(s.id) }, used, who), mine: false, team: true });

// ── FILES WAITING FOR THEIR SKILL ──
async function stagedIds(bucket, uid, K = MATE) {
  const out = []; let cursor;
  do { const p = await io("read", K.staged(uid), bucket.list({ prefix: K.staged(uid), ...(cursor ? { cursor } : {}) })); for (const o of p.objects || []) { const id = o.key.slice(K.staged(uid).length, -5); if (FILE_ID.test(id)) out.push(id); } cursor = p.truncated ? p.cursor : undefined; } while (cursor);
  return out;
}
/** Bytes no skill holds any more. One that can't be deleted now is marked, and goes with the next cleaning. */
export async function dropFiles(bucket, uid, files, now = Date.now(), K = MATE) {
  for (const f of files) { try { await bucket.delete(K.file(uid, f.id)); await bucket.delete(stagedKey(uid, f.id, K)).catch(() => {}); } catch { await bucket.put(stagedKey(uid, f.id, K), JSON.stringify({ id: f.id, name: f.name, size: f.size, at: now })).catch(() => {}); } }
}
/** The files uploaded over a day ago that no skill took. Never in the way of what it was called from. */
export async function sweepStaged(bucket, uid, now = Date.now(), K = MATE) {
  try {
    const old = (await stagedIds(bucket, uid, K)).filter((id) => now - madeAt(id) > STAGED_GONE_MS); if (!old.length) return 0;
    const kept = await K.held(bucket, uid);
    for (const id of old) { if (!kept.has(id)) await bucket.delete(K.file(uid, id)); await bucket.delete(stagedKey(uid, id, K)); }
    return old.length;
  } catch { return 0; }
}
/**
 * Whether files whose marks are written have room among those that wait. MANY CAN COME AT THE SAME MOMENT, so it is looked at after the marks are
 * there: nobody stays who sees too many. The ones past the last place go at once; the others look again until those are gone.
 */
async function haveRoom(bucket, uid, ids, K = MATE) {
  for (let i = 0; i < 12; i++) {
    const all = (await stagedIds(bucket, uid, K)).sort(); if (all.length <= STAGED_MAX) return true;
    if (all.indexOf(ids.at(-1)) >= STAGED_MAX) return false;
    await new Promise((ok) => setTimeout(ok, 40 * (i + 1) + Math.floor(Math.random() * 40)));
  }
  return false;
}
const TOO_MANY = "Too many files are waiting to be saved in a skill (" + STAGED_MAX + " at most). Save the ones you need, or try again tomorrow.";
/** Files kept until their skill is saved: their records, or { error }. All of them or none. */
export async function stage(bucket, uid, files, now, K = MATE) {
  if (!files.length) return { files: [] };
  await sweepStaged(bucket, uid, now, K); if ((await stagedIds(bucket, uid, K)).length + files.length > STAGED_MAX) return fail(TOO_MANY, 413);
  const out = [], ids = newFileIds(now, files.length);
  try {
    // (Their marks first: bytes with no mark would never be cleaned.)
    for (const [i, { name, bytes }] of files.entries()) {
      const f = { id: ids[i], name, size: bytes.length, sha256: await sha(bytes) }; out.push(f);
      await io("write", stagedKey(uid, f.id, K), bucket.put(stagedKey(uid, f.id, K), JSON.stringify({ ...f, at: now }), { httpMetadata: { contentType: "application/json" } }));
    }
    if (!(await haveRoom(bucket, uid, ids, K))) { await dropFiles(bucket, uid, out, now, K); return fail(TOO_MANY, 413); }
    for (const [i, f] of out.entries()) await io("write", K.file(uid, f.id), bucket.put(K.file(uid, f.id), files[i].bytes, { httpMetadata: { contentType: "application/octet-stream" } }));
  } catch (e) { await dropFiles(bucket, uid, out, now, K); throw e; }
  return { files: out };
}
/** The files with these ids that wait for a skill: id → { id, name, size, sha256 }. */
export async function waitingFiles(bucket, uid, ids, now = Date.now(), K = MATE) {
  const out = new Map();
  for (const x of ids.filter((x) => FILE_ID.test(x) && now - madeAt(x) <= STAGED_MS)) { const r = await getJson(bucket, stagedKey(uid, x, K), null); if (r && r.id === x && r.sha256) out.set(x, { id: x, name: r.name, size: r.size, sha256: r.sha256 }); }
  return out;
}
export const unmark = async (bucket, uid, ids, K = MATE) => { for (const x of ids) await bucket.delete(stagedKey(uid, x, K)).catch(() => {}); };
/** Why these can't be a skill's files together, or null. */
export function filesNo(files) {
  if (files.some((x) => !x)) return fail(FILE_GONE, 400, { field: "files" });
  const seen = new Set(); for (const x of files) { if (seen.has(fileKey(x.name))) return fail("Two files are called “" + x.name + "”. Take one off, or give it another name.", 400, { field: "files" }); seen.add(fileKey(x.name)); }
  const total = files.reduce((n, x) => n + x.size, 0); return total > SKILL_BYTES_MAX ? fail("These files are " + mb(total) + " together. A skill’s files can be 25 MB at most.", 413, { field: "files" }) : null;
}
/** The ids a request names, once each: { ids } (null when it names none) or { error }. */
export function fileIdsIn(b) {
  if (b.files !== undefined && b.files !== null && (!Array.isArray(b.files) || b.files.some((x) => typeof x !== "string"))) return fail("The files must be a list.", 400, { field: "files" });
  const ids = Array.isArray(b.files) ? [...new Set(b.files)] : null;
  return ids && ids.length > FILES_MAX ? fail("A skill can have " + FILES_MAX + " files at most. This one has " + ids.length.toLocaleString("en-US") + ".", 413, { field: "files" }) : { ids };
}

// ── CHANGES ──
const GONE = "That skill isn’t there any more.", FULL = "You have " + SKILLS_MAX + " skills, the most there can be. Delete one first.", TEAMS = "Your team’s admin looks after this skill.", FILE_GONE = "One of the files isn’t there any more. Add it again.";
/** How long the same new skill, sent again, is the first one's answer that was lost. */
const AGAIN_MS = 10 * 60_000;
const sameName = (doc, name, but = "") => doc.skills.find((s) => s.id !== but && nameKey(s.name) === nameKey(name));
const taken = (s) => fail("You already have a skill called " + s.name + ". Pick another name.", 409, { field: "name", exists: true });

/** A new skill (`id` "") or a changed one, whole: { skill } or { error, status }. Nothing is saved unless all of it can be. */
export async function saveSkill(bucket, uid, id, b, now = Date.now()) {
  const f = cleanFields(b); if (f.error) return f;
  const given = fileIdsIn(b); if (given.error && given.field === "files" && given.status === 400) return given;
  const rev = Number(b.rev); if (id && !(Number.isInteger(rev) && rev > 0)) return fail("Open the skill again, then change it.");
  if (given.error) return given;
  const wanted = given.ids;
  // (Read before the change, which may run more than once.)
  const held = await MATE.held(bucket, uid), waiting = await waitingFiles(bucket, uid, (wanted || []).filter((x) => !held.has(x)), now);
  let out = null, gone = [];
  await changeWithFiles(bucket, uid, (doc) => {
    gone = []; const stop = (r) => { out = r; return undefined; };
    const was = id ? doc.skills.find((s) => s.id === id) : null; if (id && !was) return stop(fail(GONE, 404));
    const mine = new Map((was ? was.files : []).map((x) => [x.id, x])), elsewhere = new Set(doc.skills.filter((s) => s !== was).flatMap((s) => s.files.map((x) => x.id)));
    const files = wanted ? wanted.map((x) => mine.get(x) || (elsewhere.has(x) ? null : waiting.get(x))) : [...mine.values()];
    const same = was && was.name === f.name && was.when === f.when && was.text === f.text && !files.includes(undefined) && files.length === was.files.length && files.every((x, i) => x && x.id === was.files[i].id);
    // (Pressed again because the first answer was lost: it is saved as asked.)
    if (same && (rev === was.rev || rev + 1 === was.rev)) return stop({ skill: was });
    if (!was) { const t = doc.skills.find((s) => s.name === f.name && s.when === f.when && s.text === f.text && !s.from && s.rev === 1 && Math.abs(now - s.at) <= AGAIN_MS && s.files.length === (wanted || []).length && s.files.every((x, i) => x.id === wanted[i])); if (t) return stop({ skill: t }); }
    if (was && rev !== was.rev) return stop(fail("This skill was changed somewhere else since you opened it.", 409, { changed: true }));
    if (files.some((x) => !x)) return stop(fail(FILE_GONE, 400, { field: "files" }));
    const other = sameName(doc, f.name, id); if (other) return stop(taken(other));
    if (!was && doc.skills.length >= SKILLS_MAX) return stop(fail(FULL, 409));
    const not = filesNo(files); if (not) return stop(not);
    const next = was ? { ...was, ...f, files, ...(was.from ? { edited: true } : {}), editedAt: now, rev: was.rev + 1 } : { id: "sk-" + random(), ...f, files, on: true, at: now, editedAt: 0, rev: 1 };
    gone = was ? was.files.filter((x) => !files.some((y) => y.id === x.id)) : []; out = { skill: next };
    return { ...doc, skills: was ? doc.skills.map((s) => (s === was ? next : s)) : [...doc.skills, next] };
  }, (doc) => !!(out && out.skill) && doc.skills.some((s) => JSON.stringify(s) === JSON.stringify(out.skill)));
  if (out.skill) { await unmark(bucket, uid, waiting.keys()); await dropFiles(bucket, uid, gone, now); }
  return out;
}
/** On or off, for the person themselves; a team's skill too. → the new state, or null when there is no such skill. */
export async function setOn(bucket, uid, id, on) {
  if (id.startsWith(TEAM_PRE)) { if (!(await teamSkills(bucket, uid)).some((s) => s.id === id)) return null; await changeDoc(bucket, uid, (d) => (d.teamOff.includes(id) === !on ? undefined : { ...d, teamOff: on ? d.teamOff.filter((x) => x !== id) : [...d.teamOff, id].slice(-200) })); return on; }
  let found = false;
  await changeDoc(bucket, uid, (d) => { const s = d.skills.find((x) => x.id === id); found = !!s; return !s || (s.on !== false) === on ? undefined : { ...d, skills: d.skills.map((x) => (x === s ? { ...x, on } : x)) }; });
  return found ? on : null;
}
export async function removeSkill(bucket, uid, id) {
  let files = null;
  await changeWithFiles(bucket, uid, (d) => { const s = d.skills.find((x) => x.id === id); files = s ? s.files : null; return s ? { ...d, skills: d.skills.filter((x) => x !== s) } : undefined; }, (d) => !d.skills.some((x) => x.id === id));
  if (!files) return false;
  await dropFiles(bucket, uid, files);
  await updateJson(bucket, usedKey(uid), (u) => { if (!u || !Object.hasOwn(u, id)) return undefined; const { [id]: _g, ...rest } = u; return rest; }).catch(() => {});
  return true;
}

// ── THE MARKETPLACE ──
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const record = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
/** One more add. In one of several records, another when that one is busy, so many people adding at once are each counted. */
export async function countAdd(bucket, id, now) {
  const start = Math.floor(Math.random() * SHARDS), day = dayOf(now), old = dayOf(now - 8 * DAY);
  const more = (v) => { const d = record(v), adds = record(d.adds), days = Object.fromEntries(Object.entries(record(d.days)).filter(([k]) => k >= old)), t = record(days[day]); return { adds: { ...adds, [id]: (Number(adds[id]) || 0) + 1 }, days: { ...days, [day]: { ...t, [id]: (Number(t[id]) || 0) + 1 } } }; };
  for (let i = 0; i < SHARDS * 3; i++) { try { await updateJson(bucket, addsKey((start + i) % SHARDS), more, { fallback: {}, tries: 2 }); return true; } catch (e) { if (!(e instanceof StoreError) || !["busy", "bad"].includes(e.code)) break; } }
  console.log("mate market: an add of " + id + " was not counted"); return false;
}
/** { <skill>: { adds, week } }: added ever, and in these seven days. */
export async function readAdds(bucket, now = Date.now()) {
  const from = dayOf(now - 6 * DAY), out = Object.create(null), at = (id) => (out[id] ||= { adds: 0, week: 0 });
  // (A record that is damaged is left out; one that can't be read now is trouble, never a smaller number.)
  for (const v of await Promise.all(Array.from({ length: SHARDS }, (_, n) => getJson(bucket, addsKey(n), {}).catch((e) => { if (e.code === "bad") return {}; throw e; })))) {
    for (const [id, n] of Object.entries(record(record(v).adds))) at(id).adds += Number(n) || 0;
    for (const [d, m] of Object.entries(record(record(v).days))) if (d >= from) for (const [id, n] of Object.entries(record(m))) at(id).week += Number(n) || 0;
  }
  return out;
}
const marketOut = (m, adds, doc) => ({ id: m.id, name: m.name, when: m.when, by: MAKER, adds: (adds[m.id] || {}).adds || 0, week: (adds[m.id] || {}).week || 0, at: m.at, updatedAt: m.updatedAt, added: doc.skills.some((s) => s.from === m.id) });
/** The files of a Marketplace skill, ours or a person's: [{ name, bytes }], or null when one of a person's is not what was approved. */
export async function marketFiles(bucket, m) {
  const out = [], enc = new TextEncoder(); for (const f of m.files) { const bytes = m.uid ? await givenFile(bucket, m, f) : enc.encode(f.text); if (!bytes) return null; out.push({ name: f.name, bytes }); } return out;
}
const NOT_NOW = "This skill can’t be added just now. Try again later.";
/** A copy of a Marketplace skill in the person's own list. `theirs`: a person's skill as skill-market.mjs gives it out; `who`: the account that adds it, for the count. */
export async function addFromMarket(bucket, uid, id, now = Date.now(), { theirs = null, who = uid } = {}) {
  const m = theirs || marketSkill(id); if (!m) return fail("That skill isn’t in the Marketplace.", 404);
  const had = (await readDoc(bucket, uid)).skills.find((s) => s.from === id); if (had) return { skill: had, already: true };
  const files = await marketFiles(bucket, m); if (!files) return fail(NOT_NOW, 409);
  const put = await stage(bucket, uid, files, now); if (put.error) return put;
  let out = null, first = false;
  try {
    await changeWithFiles(bucket, uid, (doc) => {
      first = false; const there = doc.skills.find((s) => s.from === id), other = sameName(doc, m.name);
      if (there) { out = { skill: there, already: true }; return undefined; }
      if (other) { out = fail("You already have a skill called " + other.name + ". Rename or delete it, then add this one.", 409, { exists: true }); return undefined; }
      if (doc.skills.length >= SKILLS_MAX) { out = fail(FULL, 409); return undefined; }
      const s = { id: "sk-" + random(), name: m.name, when: m.when, text: m.text, files: put.files, from: id, by: theirs ? m.by : MAKER, ...(theirs ? { hash: m.hash } : {}), edited: false, on: true, at: now, editedAt: 0, rev: 1 };
      out = { skill: s }; first = !theirs && !doc.counted.includes(id);
      return { ...doc, skills: [...doc.skills, s], ...(first ? { counted: [...doc.counted, id].slice(-1000) } : {}) };
    }, (doc) => !!(out && out.skill) && doc.skills.some((s) => s.id === out.skill.id));
    // (Not known whether it was kept: its files stay, and are cleaned in a day if no skill has them.)
  } catch (e) { if (!e.unsure) await dropFiles(bucket, uid, put.files, now); throw e; }
  if (!out.skill || out.already) await dropFiles(bucket, uid, put.files, now); else for (const f of put.files) await bucket.delete(stagedKey(uid, f.id)).catch(() => {});
  // (One person counts once, however often they take it off and add it again.)
  if (first || (theirs && out.skill && !out.already && (await firstAdd(bucket, who, m).catch(() => false)))) await countAdd(bucket, id, now);
  return out;
}
/** A copy of a person's skill made the version that is in the Marketplace now, because its owner asked for it. `over`: also when they changed theirs. */
async function updateCopy(bucket, uid, id, over, now) {
  const was = (await readDoc(bucket, uid)).skills.find((s) => s.id === id); if (!was) return fail(GONE, 404); const m = was.from ? await given(bucket, was.from, "mates") : null; if (!m) return fail("That skill isn’t in the Marketplace any more. Your copy stays as it is.", 404);
  if (m.hash === was.hash) return { skill: was, already: true }; const changed = fail("You changed this skill. The new version would replace your changes.", 409, { edited: true }); if (was.edited && !over) return changed;
  const files = await marketFiles(bucket, m); if (!files) return fail(NOT_NOW, 409); const put = await stage(bucket, uid, files, now); if (put.error) return put;
  let out = null, gone = [];
  try {
    await changeWithFiles(bucket, uid, (doc) => {
      gone = []; const s = doc.skills.find((x) => x.id === id), other = sameName(doc, m.name, id); if (!s) { out = fail(GONE, 404); return undefined; } if (s.edited && !over) { out = changed; return undefined; }
      if (other) { out = fail("You already have a skill called " + other.name + ". Rename or delete it, then update this one.", 409, { exists: true }); return undefined; }
      const next = { ...s, name: m.name, when: m.when, text: m.text, files: put.files, by: m.by, hash: m.hash, edited: false, editedAt: now, rev: s.rev + 1 }; gone = s.files; out = { skill: next }; return { ...doc, skills: doc.skills.map((x) => (x === s ? next : x)) };
    }, (doc) => !!(out && out.skill) && doc.skills.some((s) => s.id === id && s.rev === out.skill.rev && s.hash === m.hash));
  } catch (e) { if (!e.unsure) await dropFiles(bucket, uid, put.files, now); throw e; }
  if (!out.skill) await dropFiles(bucket, uid, put.files, now); else { await unmark(bucket, uid, put.files.map((f) => f.id)); await dropFiles(bucket, uid, gone, now); }
  return out;
}

// ── THE MATE'S ──
/**
 * What a Mate is told of: only the skills that are on, [{ id, name, when, text, by, reviewed, files: [{ id, name, size, sha256 }] }]. `old`: for an
 * app from before, { name, description, body }. The person's own comes before a team's of the same name.
 */
export async function skillsForMate(bucket, uid, { user = null, old = false } = {}) {
  const doc = await readDoc(bucket, uid), who = await names(bucket, uid, user), own = doc.skills.filter((s) => s.on !== false).reverse(), have = new Set(own.map((s) => nameKey(s.name)));
  const all = [...own.map((s) => ({ ...s, by: s.by || who.me, reviewed: !!s.from && s.edited !== true })), ...(await teamSkills(bucket, uid)).filter((s) => !doc.teamOff.includes(s.id) && !have.has(nameKey(s.name))).map((s) => ({ ...s, by: who.team, reviewed: false }))];
  return all.map((s) => (old ? { name: s.name, description: s.when, body: s.text } : { id: s.id, name: s.name, when: s.when, text: s.text, by: s.by, reviewed: s.reviewed, files: s.files.map(({ id, name, size, sha256 }) => ({ id, name, size, sha256 })) }));
}
/**
 * The same for a cloud turn as it starts: { mateSkills }. Storage that fails is asked again twice, a moment apart; when it still fails the turn
 * goes on with { mateSkillsDown: true }, and the Mate is told that its skills could not be loaded.
 */
export async function skillsForTurn(bucket, uid, { user = null, waits = [150, 500] } = {}) {
  for (let i = 0; ; i++) {
    try { return { mateSkills: await skillsForMate(bucket, uid, { user }) }; } catch (e) {
      // (A list that is damaged reads the same each time.)
      if (i >= waits.length || (e instanceof StoreError && e.code === "bad")) { console.log("mate skills: not loaded for a turn (" + ((e && e.code) || "error") + ")"); return { mateSkillsDown: true }; }
      await new Promise((ok) => setTimeout(ok, waits[i]));
    }
  }
}
/** One file's bytes for a Mate that loaded its skill: only a file of a skill of this account's that is on. */
export async function skillFile(bucket, uid, ask) {
  const a = ask && typeof ask === "object" ? ask : {};
  try {
    const s = (await readDoc(bucket, uid)).skills.find((x) => x.id === a.skill && x.on !== false), f = s && s.files.find((x) => x.id === a.file);
    if (!f) return json({ error: "error: that file is not in one of the owner's skills that are on" }, 404);
    const o = await io("read", fileKeyOf(uid, f.id), bucket.get(fileKeyOf(uid, f.id)));
    if (!o) return json({ error: "error: that file is gone; the owner can add it to the skill again" }, 404);
    return new Response(await io("read", f.id, o.arrayBuffer()), { status: 200, headers: { "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  } catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
}
/** A skill was loaded: { <id>: how many times }. An id that is not one of the account's is left out. → how many counted. */
export async function countUses(bucket, uid, times, now = Date.now()) {
  const asked = Object.entries(times).filter(([, n]) => n > 0); if (!asked.length) return 0;
  const known = new Set([...(await readDoc(bucket, uid)).skills, ...(await teamSkills(bucket, uid))].map((s) => s.id)), real = asked.filter(([id]) => known.has(id)); if (!real.length) return 0;
  await updateJson(bucket, usedKey(uid), (v) => { const u = { ...record(v) }; for (const [id, n] of real) u[id] = { at: Math.max(now, Number(record(u[id]).at) || 0), n: (Number((record(u[id])).n) || 0) + n }; return u; }, { fallback: {}, tries: 12 });
  return real.length;
}
/** The same from a finished turn's steps: each `skill` step that loaded one, by the id it carries (`mateSkill`) or the name it shows. */
export async function countTurn(bucket, uid, events, now = Date.now()) {
  const steps = list(events).filter((e) => e && e.type === "bash" && e.tool === "skill"); if (!steps.length) return 0;
  const good = new Map(list(events).filter((e) => e && e.type === "result" && e.code === 0).map((e) => [e.id, e])), times = Object.create(null); let byName = null;
  for (const e of steps) {
    const done = good.get(e.id); if (!done) continue;
    let id = typeof done.mateSkill === "string" ? done.mateSkill : typeof e.mateSkill === "string" ? e.mateSkill : "";
    if (!id) { byName ||= new Map((await skillsForMate(bucket, uid)).reverse().map((s) => [nameKey(s.name), s.id])); id = byName.get(nameKey(e.command)) || ""; }
    if (id) times[id] = (times[id] || 0) + 1;
  }
  return countUses(bucket, uid, times, now);
}
/** The person's own skills, as a Mate's share link picks from them (src/mate-share.mjs), and one put in the list from such a link. */
export const ownSkills = async (bucket, uid) => (await readDoc(bucket, uid)).skills;

// ── THE PAGE'S ──
/** A file for the person to look at or keep: never a page that can run here. */
export function sendFile(name, type, body) {
  const plain = name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return new Response(body, { status: 200, headers: { "content-type": type, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": 'attachment; filename="' + plain + "\"; filename*=UTF-8''" + encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase()) } });
}
/** Every /mate-skills address, signed in; null when the path is not one. `env`: for people's skills; `check`: the automatic check, for the tests. */
export async function handleMateSkills(request, bucket, user, parts, { now = Date.now(), env = null, check } = {}) {
  if (parts[0] !== "mate-skills") return null;
  if (!bucket) return json({ error: "storage is not available" }, 503);
  try { return await routes(request, bucket, user, parts, now, env, check); }
  catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
}
/** POST …/upload?name= one file, kept until its skill is saved; POST …/read?name= a whole skill read from a file. `settings`: with what its settings block says. */
export async function uploadRoute(request, bucket, uid, id, now, K = MATE, settings = false) {
  const say = (r, more = {}) => { const { status = 400, ...rest } = r; return r.error ? json(rest, status) : json({ ok: true, ...more }); };
  const name = cleanFileName(new URL(request.url).searchParams.get("name") ?? undefined); if (name.error) return json({ error: name.error, field: "files" }, 400);
  const zip = id === "read" && /\.(?:zip|skill)$/i.test(name.name), bytes = await bodyUpTo(request, zip ? ZIP_MAX : FILE_MAX);
  if (!bytes) return json({ error: zip ? "This file is too big. A skill’s files can be 25 MB together at most." : "“" + name.name + "” is over 10 MB, the most a file can be.", field: "files" }, 413);
  if (id === "upload") { const r = await stage(bucket, uid, [{ name: name.name, bytes }], now, K); return say(r, r.error ? {} : { file: fileOut(r.files[0]) }); }
  const s = await readSkill(bytes, name.name, { settings }); if (s.error) return say(s); if (s.notSkill) return json({ ok: true, notSkill: true });
  const r = await stage(bucket, uid, s.files, now, K); return say(r, r.error ? {} : { name: s.name, when: s.when, text: (settings && s.settings) || s.text, files: r.files.map(fileOut) });
}
async function routes(request, bucket, user, parts, now, env, check) {
  const m = request.method, uid = user.id, id = parts[1] || "", what = parts[2] || "", none = () => json({ error: "not found" }, 404), method = () => json({ error: "method" }, 405);
  const say = (r, more = {}) => { const { status = 400, ...rest } = r; return r.error ? json(rest, status) : json({ ok: true, ...more }); };
  const body = async () => { const b = await bodyUpTo(request, 1_000_000); if (!b) return fail("That is too much for one skill. Shorten the instructions.", 413); try { const v = JSON.parse(new TextDecoder().decode(b)); if (v && typeof v === "object" && !Array.isArray(v)) return { v }; } catch { /* said below */ } return fail("That could not be read. Try again."); };
  const one = async (s) => skillOut(s, await readUsed(bucket, uid), await names(bucket, uid, user));

  if (id === "upload" || id === "read") {
    if (parts.length !== 2) return none(); if (m !== "POST") return method();
    return uploadRoute(request, bucket, uid, id, now);
  }
  if (id === "market") {
    const k = marketSkill(what), theirs = await marketAddresses({ request, env, bucket, user, side: "mates", parts, now, ours: k && { id: k.id, name: k.name, by: MAKER }, added: async () => new Set((await readDoc(bucket, uid)).skills.map((s) => s.from)), add: async (g) => { const r = await addFromMarket(bucket, uid, g.id, now, { theirs: g, who: user.person || uid }); return say(r, r.error ? {} : { skill: await one(r.skill), ...(r.already ? { already: true } : {}) }); } });
    if (theirs) return theirs; if (!k) return none();
    if (parts.length === 4 && parts[3] === "add") { if (m !== "POST") return method(); const r = await addFromMarket(bucket, uid, what, now); return say(r, r.error ? {} : { skill: await one(r.skill), ...(r.already ? { already: true } : {}) }); }
    const enc = new TextEncoder(), files = k.files.map((f, i) => ({ id: k.id + "-" + (i + 1), name: f.name, bytes: enc.encode(f.text) }));
    if (parts.length === 5 && parts[3] === "files") { if (m !== "GET") return method(); const f = files.find((x) => x.id === parts[4]); return f ? sendFile(f.name, typeOf(f.name), f.bytes) : none(); }
    if (parts.length !== 3) return none(); if (m !== "GET") return method();
    return json({ ok: true, skill: { ...marketOut(k, await readAdds(bucket, now), await readDoc(bucket, uid)), ...(submitOn(env) ? { category: categoryOf(k.id) } : {}), when: k.when, text: k.text, files: files.map((f) => fileOut({ ...f, size: f.bytes.length })) } });
  }
  if (!id) {
    if (m === "POST") { const b = await body(); if (b.error) return say(b); const r = await saveSkill(bucket, uid, "", b.v, now); return say(r, r.error ? {} : { skill: await one(r.skill) }); }
    if (m !== "GET") return method();
    await sweepStaged(bucket, uid, now);
    const [doc, used, who, team, adds] = await Promise.all([readDoc(bucket, uid), readUsed(bucket, uid), names(bucket, uid, user), teamSkills(bucket, uid), readAdds(bucket, now)]);
    const more = await listMore(env, bucket, user, "mates", { has: doc.skills.filter((s) => s.from), adds, own: new Map(doc.skills.filter((s) => !s.from && !s.by).map((s) => [s.id, s.editedAt || s.at])), who, now }), also = (s) => { const sent = more && more.sent(s.id); return { ...(sent ? { sent } : {}), ...(more && more.update(s.id) ? { update: true } : {}) }; };
    return json({ ok: true, upload: false, skills: [...doc.skills.map((s) => ({ ...skillOut(s, used, who), ...also(s) })).reverse(), ...team.map((s) => teamOut(s, doc.teamOff, used, who))], market: [...(more ? more.market : []), ...MARKET.map((x) => ({ ...marketOut(x, adds, doc), ...(more ? { category: categoryOf(x.id) } : {}) }))], ...(more ? more.more : {}) });
  }
  // (Sent to the Marketplace, taken back, removed from it: skill-market-page.mjs.)
  const whose = async () => { const s = (await readDoc(bucket, uid)).skills.find((x) => x.id === id); return s ? { source: s.id, name: s.name, when: s.when, text: s.text, files: s.files, theirs: !!(s.from || s.by) } : null; };
  { const p = await ownAddresses({ request, env, bucket, user, side: "mates", parts, now, own: whose, bytes: async (f) => { const o = await io("read", fileKeyOf(uid, f.id), bucket.get(fileKeyOf(uid, f.id))); return o ? new Uint8Array(await io("read", f.id, o.arrayBuffer())) : null; }, check }); if (p) return p; }
  const team = id.startsWith(TEAM_PRE); if (!team && !SKILL_ID.test(id)) return json({ error: GONE }, 404);
  if (parts.length === 3 && what === "update" && submitOn(env)) { if (m !== "POST") return method(); const b = await body(); if (b.error) return say(b); const r = await updateCopy(bucket, uid, id, b.v.over === true, now); return say(r, r.error ? {} : { skill: await one(r.skill), ...(r.already ? { already: true } : {}) }); }
  if (parts.length === 3 && what === "on") {
    if (m !== "POST") return method(); const b = await body(); if (b.error) return say(b); if (typeof b.v.on !== "boolean") return json({ error: "Say on or off." }, 400);
    const on = await setOn(bucket, uid, id, b.v.on); return on === null ? json({ error: GONE }, 404) : json({ ok: true, on });
  }
  if (parts.length === 4 && what === "files") {
    if (m !== "GET") return method();
    const s = (await readDoc(bucket, uid)).skills.find((x) => x.id === id), f = s && s.files.find((x) => x.id === parts[3]), o = f ? await io("read", fileKeyOf(uid, f.id), bucket.get(fileKeyOf(uid, f.id))) : null;
    return o ? sendFile(f.name, typeOf(f.name), await io("read", f.id, o.arrayBuffer())) : json({ error: "That file isn’t there any more." }, 404);
  }
  if (parts.length !== 2) return none();
  if (m === "GET") {
    const doc = await readDoc(bucket, uid), s = team ? (await teamSkills(bucket, uid)).find((x) => x.id === id) : doc.skills.find((x) => x.id === id); if (!s) return json({ error: GONE }, 404);
    const used = await readUsed(bucket, uid), who = await names(bucket, uid, user);
    return json({ ok: true, skill: { ...(team ? teamOut(s, doc.teamOff, used, who) : skillOut(s, used, who)), text: s.text, files: s.files.map(fileOut), ...(team || s.from || s.by ? {} : await openMore(env, bucket, user, "mates", { source: s.id, ...s }, now)) } });
  }
  if (m !== "PUT" && m !== "DELETE") return method();
  if (team) return json({ error: TEAMS }, 409);
  // (Deleted: what waits for an answer is taken back. One in the Marketplace stays until it is removed from there.)
  if (m === "DELETE") { if (!(await removeSkill(bucket, uid, id))) return json({ error: GONE }, 404); if (!user.place) await sourceGone(bucket, "mates", uid, id, now).catch(() => {}); return json({ ok: true }); }
  const b = await body(); if (b.error) return say(b); const r = await saveSkill(bucket, uid, id, b.v, now); return say(r, r.error ? {} : { skill: await one(r.skill) });
}
