// A LOCAL CHAT'S HISTORY, KEPT ON THIS COMPUTER (2026-12-24). As the reference app keeps a session: plain files under
// ~/.claude/projects/<project>/<session>.jsonl, written on the person's own computer, "not encrypted at rest. OS file permissions are
// the only protection". Before, the page sent every turn's steps and conversation to Coder's server; now it gives them to this, and
// the server keeps only a small record with nothing of the chat in it (src/coder-kept.mjs).
//
// THE FILES, in the project's lasting folder ~/.coder/projects/<project>/ (container/coder-local.mjs localDataRoots), 0600, folders 0700:
//   <chat>.chat.json        the chat's record: whose it is, title, goal, times, side questions (/btw), its cards' answers
//   <chat>.steps.jsonl      what the chat shows, one step a line
//   <chat>.messages.jsonl   the conversation as Coder reads it, one message a line
// The two .jsonl files begin with a line that says how many lines follow, so a file cut short is seen as damaged, never as shorter.
//
// THE RULES:
//   - A file is written whole beside the old one, then takes its place: a crash leaves the old file or the new one. (On Windows a
//     virus scanner may hold the old file for a moment: tried again, then the save FAILS; it is never written in place.)
//   - A file that can't be read, or is damaged, is an error. It is never taken for "empty" and never written over.
//   - A chat's record is written last when it is made and removed first when it goes, so a chat without one is not a chat here.
//   - One change of a chat at a time. The chats of another account that uses this computer are never listed, read or changed.
//   - A chat's id is checked before it is part of a path, and nothing is read through a link.
//
// WHAT A SAVE DOES is the server's saveLocalTurn and localTurnMeta (src/coder-local.mjs), which an app from before still uses:
// desktop/test/chat-store-1224.test.mjs runs the same saves through both and compares.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { projectBase, mainCheckout } = require("./memory.js");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const PRIVATE = /^priv-[a-z0-9]{16}$/;
const OWNER = /^[0-9a-f]{24}$/;
const STEPS_KEPT = 4000, MESSAGES_KEPT = 6000, BTW_KEPT = 20, BTW_HELPER_THREADS = 10, CARDS_KEPT = 100;
const GOAL_MAX = 4000, AUTOCOMPACT_MIN = 100_000, AUTOCOMPACT_MAX = 1_000_000;
const DAY_MS = 86_400_000, HOUR_MS = 3_600_000;
const KEEP_DAYS = [7, 30, 90, 365];
/** What of the server's small record the chat takes over (src/coder-kept.mjs RECORD_FIELDS): only what is changed there. */
const FROM_SERVER = ["pr", "prs", "prRepo", "prHead", "pushed", "watchFull", "visibility"];
const DAMAGED = "This chat's history on this computer could not be read, so nothing was changed. Its files are in ";

class ChatError extends Error { constructor(code, message) { super(message); this.name = "ChatError"; this.code = code; } }
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ── WHAT A SAVE CHANGES (src/coder-local.mjs) ──
function notYetStored(was, add) {
  const a = add.map((e) => JSON.stringify(e)), w = was.slice(-a.length).map((e) => JSON.stringify(e));
  for (let n = Math.min(a.length, w.length); n > 0; n--) {
    let same = true;
    for (let i = 0; i < n && same; i++) same = w[w.length - n + i] === a[i];
    if (same) return add.slice(n);
  }
  return add;
}
function keptMessages(list) {
  const all = list.filter((m) => m && typeof m === "object");
  if (all.length <= MESSAGES_KEPT) return all;
  const last = all.slice(-MESSAGES_KEPT), at = last.findIndex((m) => m.role === "user");
  return at > 0 ? last.slice(at) : last;
}
function keptSteps(old, more, max = STEPS_KEPT) {
  const all = [...old, ...more];
  if (all.length <= max) return all;
  const kept = all.filter((e) => !(e && e.trimmed === true)).slice(-(max - 1));
  return [{ at: Number(kept[0] && kept[0].at) || 0, type: "note", trimmed: true, text: "This chat is very long: only its last " + max.toLocaleString("en-US") + " steps are kept here. The earlier ones are no longer shown." }, ...kept];
}
/** container/coder-goal.mjs goalAfter. */
function goalAfter(goal, out, now) {
  if (!goal || typeof goal.condition !== "string" || !out || typeof out !== "object") return {};
  if (Number(out.at) > 0 && Number(out.at) !== Number(goal.at)) return {};
  const turns = (Number(goal.turns) || 0) + (Number(out.turns) || 0), tokens = (Number(goal.tokens) || 0) + (Number(out.tokens) || 0);
  const reason = typeof out.reason === "string" ? out.reason.slice(0, 1000) : goal.reason || "";
  if (out.state === "met" || out.state === "impossible") return { goal: null, goalDone: { condition: goal.condition, state: out.state, reason, turns, tokens, ms: Math.max(0, now - Number(goal.at || now)) } };
  return { goal: { ...goal, turns, tokens, reason } };
}
const firstTitle = (meta, body) => (typeof body.title === "string" && body.title.trim() && !meta.title ? [...body.title.trim()].slice(0, 80).join("") : meta.title);
function turnMeta(meta, body, now) {
  if (body.note === true && body.replace !== true) return meta;
  if (body.after === true && body.replace !== true) return meta;
  if (body.partial === true && body.replace !== true) return { ...meta, title: firstTitle(meta, body), convoEnded: undefined, turnOpen: Number(meta.turnOpen) > 0 ? meta.turnOpen : now, at: now };
  const saveId = typeof body.saveId === "string" && /^[\w-]{6,64}$/.test(body.saveId) ? body.saveId : "";
  if (body.again === true && saveId && meta.lastSave === saveId) return meta;
  const clean = (t, n) => (typeof t === "string" && t.trim() ? t.trim().replace(/\s+/g, " ").slice(0, n) : "");
  const hookTitle = clean(body.sessionTitle, 200), planTitle = hookTitle || meta.titleCustom === true ? "" : clean(body.planTitle, 80);
  const named = hookTitle ? { title: hookTitle, titleCustom: true } : planTitle ? { title: planTitle } : {};
  const ctx = body.context === null ? { context: null } : isObj(body.context) && JSON.stringify(body.context).length < 200_000 ? { context: body.context } : {};
  const goal = body.cleared === true ? { goal: null } : body.goal && typeof body.goal === "object" ? goalAfter(meta.goal, body.goal, now) : {};
  const turnAt = Number.isFinite(Number(body.turnAt)) && Number(body.turnAt) > 0 ? { localTurnAt: Math.round(Number(body.turnAt)) } : {};
  const cwd = body.cwd === null ? { cwd: undefined } : typeof body.cwd === "string" && /^(\/|[A-Za-z]:[\\/])/.test(body.cwd) && body.cwd.length <= 1000 ? { cwd: body.cwd } : {};
  const out = { ...meta, title: firstTitle(meta, body), ...named, ...ctx, ...goal, ...turnAt, ...cwd, ...(saveId ? { lastSave: saveId } : {}), turn: (Number(meta.turn) || 0) + 1, status: "idle", at: now };
  delete out.convoEnded;
  delete out.turnOpen;
  return out;
}
/** src/coder-routes.mjs parseAutoCompact. */
function parseAutoCompact(arg) {
  const a = String(arg ?? "").trim();
  if (/^auto$/i.test(a)) return { window: null };
  const m = /^(\d+(?:\.\d+)?)\s*([kKmM]?)$/.exec(a), bad = { error: "Usage: /autocompact [auto|<tokens>]. Give a window of 100K tokens or more, such as 200000, 500k or 1M, or auto." };
  if (!m) return bad;
  let n = Number(m[1]) * (/k/i.test(m[2]) ? 1e3 : /m/i.test(m[2]) ? 1e6 : 1);
  if (!m[2] && n >= 100 && n <= 1000) n *= 1000;
  n = Math.round(n);
  return n < AUTOCOMPACT_MIN ? bad : { window: Math.min(n, AUTOCOMPACT_MAX) };
}
/** src/coder-plugins.mjs saveSuggestCard: what was answered on a chat's suggestion cards, with one more answer. */
function cardsWith(all, id, want, now) {
  const was = Object.hasOwn(all, id) && isObj(all[id]) ? all[id] : {};
  const names = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x.length <= 200), nums = (v) => (Array.isArray(v) ? v : []).filter((x) => Number.isInteger(x) && x >= 0 && x < 20);
  const NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
  const as = Object.entries({ ...(was.savedAs || {}), ...(want && isObj(want.savedAs) ? want.savedAs : {}) }).filter(([k, n]) => /^\d{1,2}$/.test(k) && NAME.test(String(n))).slice(0, 20), gone = [...new Set([...names(was.removed), ...names(want && want.removed).filter((n) => NAME.test(n))])].slice(0, 20);
  const st = { ...(was.closed || (want && want.closed === true) ? { closed: true } : {}), added: [...new Set([...names(was.added), ...names(want && want.added)])].slice(0, 20), saved: [...new Set([...nums(was.saved), ...nums(want && want.saved)])], ...(as.length ? { savedAs: Object.fromEntries(as) } : {}), ...(gone.length ? { removed: gone } : {}), at: now };
  const kept = Object.entries(all).filter(([k]) => k !== id).sort((a, b) => (Number(a[1] && a[1].at) || 0) - (Number(b[1] && b[1].at) || 0)).slice(-(CARDS_KEPT - 1));
  return { state: st, cards: Object.fromEntries([...kept, [id, st]]) };
}
/** The side threads with one more question: the main one and the helpers' asked from most recently, each its newest. */
function threadsWith(all, row) {
  const rows = [...all, row], helpers = [...new Set(rows.filter((x) => x.h).map((x) => x.h).reverse())].slice(0, BTW_HELPER_THREADS);
  return ["", ...helpers].flatMap((h) => rows.filter((x) => (x.h || "") === h).slice(-BTW_KEPT)).sort((x, y) => (Number(x.at) || 0) - (Number(y.at) || 0));
}
const scopeOf = (v) => (typeof v === "string" && /^[\w:.-]{1,80}$/.test(v) ? v : "");
const plainName = (t) => String(typeof t === "string" ? t : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
/** Which Gloopy a chat is with: { name, job, look } as the cloud's records hold them (container/gloopy-chats.mjs), or null. */
function whichGloopy(g) {
  if (!isObj(g)) return null;
  const word = (v, re, d) => (typeof v === "string" && re.test(v) ? v : d), l = isObj(g.look) ? g.look : {};
  return { name: [...plainName(g.name)].slice(0, 40).join("") || "Mate", job: typeof g.job === "string" ? g.job.trim().slice(0, 2000) : "", look: { shape: word(l.shape, /^[a-z][a-z0-9-]{0,23}$/, "drip"), color: word(l.color, /^(?:#[0-9a-f]{6}|pick-(?:black|pink|blue|teal|green|gold|orange|purple)|(?!pick-)[a-z][a-z0-9-]{0,23})$/, "blue") }, ...(isObj(g.sound) ? { sound: { voice: word(g.sound.voice, /^[a-z]{2,20}$/, "ara"), lang: word(g.sound.lang, /^(?:[a-z]{2}(?:-[A-Z]{2})?)?$/, ""), speed: Number(g.sound.speed) >= 0.7 && Number(g.sound.speed) <= 1.5 ? Number(g.sound.speed) : 1 } } : {}), ...(Number(g.made) > 0 ? { made: Number(g.made) } : {}) };
}
/** A chat that is working or waiting on the person is never deleted by age (src/coder-retention.mjs chatBusy). */
const GLOOPY_LINE = 120;
/** The last thing Gloopy said, as one short plain line for its row in the sidebar (container/gloopy-chats.mjs lastLine). */
function gloopyLast(events) {
  const e = [...events].reverse().find((x) => x && (x.type === "text" || x.type === "done") && !x.agent && typeof x.text === "string" && x.text.trim());
  const s = e ? [...plainName(e.text.slice(0, 2000).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "").replace(/[*_`~|]+/g, ""))] : [];
  return s.length > GLOOPY_LINE ? s.slice(0, GLOOPY_LINE - 1).join("").trimEnd() + "…" : s.join("");
}
const busyChat = (p) => p.status === "running" || p.status === "starting" || !!p.waiting || Number(p.turnOpen) > 0 || !!p.pending;
const isEmpty = (p) => !(Number(p.turn) > 0) && !String(p.title || "").trim() && !(Number(p.turnOpen) > 0) && p.status !== "running";

/**
 * `home`: the person's home folder. `owner()`: the signed-in account's short name (account-data.js nameOf), "" when nobody is.
 * Every op answers `{ ok: true, … }` or `{ ok: false, code, error }`; none throws.
 */
function makeChatStore({ home, owner = () => "", now = () => Date.now(), fsx = fs, waits = [20, 60, 150, 300, 500] } = {}) {
  const root = path.join(home, ".coder", "projects"), P = fsx.promises;
  const file = (dir, id, what) => path.join(dir, id + "." + what);
  const REC = "chat.json", STEPS = "steps.jsonl", MSGS = "messages.jsonl";
  const place = new Map(); // a chat's id → its project folder
  const recs = new Map();  // a record's file → { mark, rec }: read again only when the file changed
  const chains = new Map();

  const ownerNow = () => { const o = String(owner() || ""); if (!OWNER.test(o)) throw new ChatError("signedout", "Sign in to Go Farther to see this computer's chats."); return o; };
  const good = (id) => { if (typeof id !== "string" || !CHAT_ID.test(id) || PRIVATE.test(id)) throw new ChatError("bad", "That is not a chat of this computer."); return id; };
  const missing = (e) => !!e && (e.code === "ENOENT" || e.code === "ENOTDIR");
  const damaged = (dir) => new ChatError("damaged", DAMAGED + dir + ".");

  // ── FILES ──
  /** A plain file's text; null when it is not there. Anything else that keeps it from being read throws. */
  async function text(p) {
    let st;
    try { st = await P.lstat(p); } catch (e) { if (missing(e)) return null; throw damaged(path.dirname(p)); }
    if (!st.isFile()) throw damaged(path.dirname(p));
    try { return await P.readFile(p, "utf8"); } catch { throw damaged(path.dirname(p)); }
  }
  const noWrite = (e) => new ChatError("write", "This chat could not be saved on this computer" + (e && e.code === "ENOSPC" ? ": its disk is full." : " (" + String((e && e.code) || "it could not be written") + ")."));
  async function write(p, body) {
    const part = p + ".part";
    try {
      await P.rm(part, { force: true });
      // ("wx": a new file of ours, never one that is there or a link.)
      const h = await P.open(part, "wx", 0o600);
      try { await h.writeFile(body); await h.sync(); } finally { await h.close(); }
      for (let i = 0; ; i++) {
        try { await P.rename(part, p); break; } catch (e) { if (!/^(EPERM|EACCES|EBUSY)$/.test(String(e && e.code)) || i >= waits.length) throw e; await pause(waits[i]); }
      }
    } catch (e) {
      await P.rm(part, { force: true }).catch(() => {});
      throw noWrite(e);
    }
  }
  const lines = (list) => [JSON.stringify({ v: 1, count: list.length }), ...list.map((x) => JSON.stringify(x))].join("\n") + "\n";
  function unline(t, dir) {
    if (t === null) throw damaged(dir); // (its record is there, so this must be too)
    try {
      const rows = t.split("\n"), last = rows.pop(), head = JSON.parse(rows.shift());
      if (last !== "" || !isObj(head) || head.v !== 1 || head.count !== rows.length) throw new Error("cut");
      return rows.map((r) => JSON.parse(r));
    } catch { throw damaged(dir); }
  }
  const readList = async (dir, id, what) => unline(await text(file(dir, id, what)), dir);
  async function readRec(dir, id) {
    const p = file(dir, id, REC);
    let st; try { st = await P.lstat(p); } catch (e) { if (missing(e)) { recs.delete(p); return null; } throw damaged(dir); }
    const mark = st.mtimeMs + ":" + st.size + ":" + st.ino, had = recs.get(p);
    if (had && had.mark === mark) return had.rec;
    const t = await text(p);
    if (t === null) return null;
    let rec; try { rec = JSON.parse(t); } catch { throw damaged(dir); }
    if (!isObj(rec) || rec.v !== 1 || !OWNER.test(String(rec.owner)) || !isObj(rec.project) || rec.project.id !== id || rec.project.where !== "local") throw damaged(dir);
    recs.set(p, { mark, rec });
    return rec;
  }
  async function writeRec(dir, id, rec) { recs.delete(file(dir, id, REC)); await write(file(dir, id, REC), JSON.stringify(rec) + "\n"); }

  // ── WHERE A CHAT IS ──
  /** Every chat with a record here → Map(id → its project folder). A folder that can't be opened is passed over, and named in `unread`. */
  let unread = [];
  async function scan() {
    let dirs;
    try { dirs = await P.readdir(root, { withFileTypes: true }); } catch (e) { if (missing(e)) return new Map(); throw new ChatError("read", "This computer's chats could not be read (" + String(e && e.code) + ")."); }
    const records = new Map(), shut = [];
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const dir = path.join(root, d.name);
      let names; try { names = await P.readdir(dir); } catch (e) { if (!missing(e)) { shut.push(d.name); if (!unread.includes(d.name)) console.log("chats: " + d.name + " could not be read (" + String(e && e.code) + ")"); } continue; }
      for (const n of names) {
        const m = /^([a-z0-9][a-z0-9-]{2,40})\.chat\.json$/.exec(n);
        if (m && !PRIVATE.test(m[1]) && !records.has(m[1])) records.set(m[1], dir);
      }
    }
    unread = shut.sort();
    place.clear(); for (const [id, dir] of records) place.set(id, dir);
    return records;
  }
  async function dirOf(id) {
    const dir = place.get(id);
    if (dir) { try { await P.lstat(file(dir, id, REC)); return dir; } catch (e) { if (!missing(e)) throw damaged(dir); } }
    const at = (await scan()).get(id) || "";
    // (It may be in a folder that can't be opened: never said to be gone.)
    if (!at && unread.length) throw new ChatError("read", "A folder of this computer's chats could not be read: " + path.join(root, unread[0]) + ".");
    return at;
  }
  /** The chat's folder and record, for the account signed in now. */
  async function own(id) {
    const me = ownerNow(), dir = await dirOf(good(id)), rec = dir ? await readRec(dir, id) : null;
    if (!rec) throw new ChatError("none", "That chat is no longer on this computer.");
    if (rec.owner !== me) throw new ChatError("other", "That chat is another account's.");
    return { dir, rec };
  }
  /** The project folder a new chat of `folder` goes in: the runner's own (localDataRoots). */
  function newDir(folder) {
    if (typeof folder !== "string" || !folder || folder.length > 1000 || folder.includes("\0")) throw new ChatError("bad", "That chat has no folder.");
    let real = folder; try { real = fsx.realpathSync(folder); } catch { /* its folder is gone: by its name */ }
    let dir;
    try { dir = projectBase(home, mainCheckout(real), { claim: true }).base; fsx.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch (e) { throw noWrite(e); } // (a full disk is said as one, not as chats that can't be read)
    if (!fsx.lstatSync(dir).isDirectory() || path.dirname(dir) !== root) throw new ChatError("bad", "That chat's folder can't be used.");
    return dir;
  }
  /** One change of a chat at a time. */
  function inTurn(id, f) {
    const p = (chains.get(id) || Promise.resolve()).then(f, f), tail = p.catch(() => {}).finally(() => { if (chains.get(id) === tail) chains.delete(id); });
    chains.set(id, tail);
    return p;
  }
  const plain = (v) => JSON.parse(JSON.stringify(v));
  /** The record changed by `f(project, rec)` → the new project (or undefined: as it is). `also`: other fields of the record. */
  async function change(id, f) {
    const { dir, rec } = await own(id), r = await f(rec.project, rec);
    if (!r) return { project: rec.project };
    const next = { ...rec, ...r, project: plain(r.project || rec.project) };
    await writeRec(dir, id, next);
    return { project: next.project };
  }
  const entry = (p) => ({ id: p.id, name: p.name || "", repo: "", title: p.title || "", status: p.status || "idle", pr: p.pr ? p.pr.number : null, at: p.at, turn: Number(p.turn) || 0, waiting: p.waiting || null, ran: 0, ...(p.archived ? { archived: true } : {}), where: "local", computer: p.computer || "", computerId: p.computerId || "", kind: p.kind || "", folder: p.folder || "", ...(p.gloopy ? { gloopy: p.gloopy, last: p.last || "" } : {}), kept: "computer", ...(isEmpty(p) ? { empty: true } : {}), ...(p.goal && typeof p.goal.condition === "string" ? { goal: { condition: p.goal.condition, at: Number(p.goal.at) || 0 } } : {}) });
  async function make(dir, id, project, events = [], messages = []) {
    await write(file(dir, id, STEPS), lines(events));
    await write(file(dir, id, MSGS), lines(messages));
    await writeRec(dir, id, { v: 1, owner: ownerNow(), project, btw: [], cards: {} });
    place.set(id, dir);
  }
  const project0 = (p, id) => { if (!isObj(p) || p.id !== id || p.where !== "local") throw new ChatError("bad", "That is not a local chat."); return plain({ ...p, kept: "computer" }); };

  const ops = {
    /** "kept" (this account's, on this computer), "none", "other" (another account's) or "damaged". */
    async state({ id }) {
      const me = ownerNow(), dir = await dirOf(good(id));
      if (!dir) return { state: "none" };
      try { const rec = await readRec(dir, id); return !rec ? { state: "none" } : rec.owner === me ? { state: "kept", project: rec.project } : { state: "other" }; } catch (e) { if (e.code === "damaged") return { state: "damaged", error: e.message }; throw e; }
    },
    async list() {
      const me = ownerNow(), records = await scan(), chats = [], bad = [];
      for (const [id, dir] of records) {
        try { const rec = await readRec(dir, id); if (!rec) continue; if (rec.owner === me) chats.push(entry(rec.project)); } catch { bad.push(id); }
      }
      return { chats: chats.sort((a, b) => (b.at || 0) - (a.at || 0)), damaged: bad, ...(unread.length ? { unread } : {}) };
    },
    // (`gloopy`: a chat with Gloopy, which of the person's Gloopys it is. Kept in the chat's record here only, never on the server. 2026-12-24.)
    // (`events`, `messages`: its first words, and the note that tells Gloopy they were said: src/gloopy-hello.mjs.)
    async create({ id, project, gloopy, events, messages }) {
      good(id); const p = project0(project, id), g = whichGloopy(gloopy), dir = newDir(p.folder);
      const first = (l, ok) => (g && Array.isArray(l) ? plain(l.filter((x) => isObj(x) && typeof x[ok] === "string").slice(0, 10)) : []), said = first(events, "type");
      if (g) Object.assign(p, { gloopy: { ...g, made: now() }, title: g.name, titleCustom: true, last: gloopyLast(said) });
      if ((await scan()).get(id)) throw new ChatError("exists", "That chat is already on this computer.");
      await make(dir, id, p, said, first(messages, "role"));
      return { project: p };
    },
    async read({ id }) {
      const { dir, rec } = await own(id);
      const [events, messages] = await Promise.all([readList(dir, id, STEPS), readList(dir, id, MSGS)]);
      return { project: rec.project, events, messages, btw: Array.isArray(rec.btw) ? rec.btw : [], suggestCards: isObj(rec.cards) ? rec.cards : {} };
    },
    /** A turn's steps, or its end: what POST local-save did on the server. */
    async save({ id, body }) {
      const b = isObj(body) ? body : {}, at = now(), replace = b.replace === true;
      if (b.note === true && !replace) return { project: (await own(id)).rec.project };
      const steps = (Array.isArray(b.events) ? b.events : []).filter((e) => e && typeof e === "object" && typeof e.type === "string");
      const add = plain(b.after === true && !replace ? steps.slice(0, 20) : steps.slice(-STEPS_KEPT));
      const { dir } = await own(id);
      // (Every file is read before any is written: a damaged one fails the whole save.)
      const old = await readList(dir, id, STEPS);
      if (replace) await write(file(dir, id, STEPS), lines(add));
      else { const more = b.again === true ? notYetStored(old, add) : add; if (more.length) await write(file(dir, id, STEPS), lines(keptSteps(old, more))); }
      const short = !replace && (b.after === true || b.partial === true);
      if (!short && Array.isArray(b.messages)) await write(file(dir, id, MSGS), lines(plain(keptMessages(b.messages))));
      // (`said`: what was said in a voice chat, added to what it remembers of the talk; no turn of its own.)
      if (b.after === true && !replace && Array.isArray(b.said)) { const said = plain(b.said.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(0, 400).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))); if (said.length) await write(file(dir, id, MSGS), lines(plain(keptMessages([...(await readList(dir, id, MSGS)), ...said])))); }
      return change(id, (p0) => { const last = p0.gloopy ? gloopyLast(add) : "", p = last && last !== p0.last ? { ...p0, last } : p0, next = turnMeta(p, b, at); if (p !== p0 && next === p) return { project: next }; return next === p && !(b.after === true && add.length) ? undefined : { project: next }; });
    },
    async rename({ id, title }) {
      const t = plainName(title);
      if (!t || [...t].length > 80) throw new ChatError("bad", "a chat's name is 1 to 80 characters");
      return change(id, (p) => ({ project: { ...p, title: t, titleCustom: true } }));
    },
    /** A Gloopy's name, job or look, changed. */
    async gloopy({ id, set }) {
      return change(id, (p) => {
        const s = isObj(set) ? set : {};
        if (!p.gloopy) throw new ChatError("bad", "That chat is not one with Mate.");
        if (s.name !== undefined && !plainName(s.name)) throw new ChatError("bad", "A name is 1 to 40 characters.");
        const g = whichGloopy({ ...p.gloopy, ...s, ...(isObj(s.look) ? { look: { ...p.gloopy.look, ...s.look } } : {}) }); // (a colour not said again is kept)
        return { project: { ...p, gloopy: g, title: g.name, titleCustom: true } };
      });
    },
    async archive({ id, archived }) {
      return change(id, (p) => { const n = { ...p }; if (archived === true) n.archived = now(); else delete n.archived; return { project: n }; });
    },
    async goal({ id, condition, clear }) {
      if (clear === true) { let was = ""; const r = await change(id, (p) => { was = p.goal && typeof p.goal.condition === "string" ? p.goal.condition : ""; return { project: { ...p, goal: null } }; }); return { ...r, cleared: was }; }
      const c = String(condition || "").trim();
      if (!c) throw new ChatError("bad", "Usage: /goal <condition>");
      if (c.length > GOAL_MAX) throw new ChatError("bad", "A goal condition can be up to 4,000 characters (this one has " + c.length.toLocaleString("en-US") + ").");
      return change(id, (p) => ({ project: { ...p, goal: { condition: c, at: now(), turns: 0, tokens: 0, reason: "" } } }));
    },
    async autocompact({ id, value }) {
      const got = parseAutoCompact(value);
      if (got.error) throw new ChatError("bad", got.error);
      return { window: got.window, ...(await change(id, (p) => { const n = { ...p }; if (got.window) n.autoCompactWindow = got.window; else delete n.autoCompactWindow; return { project: n }; })) };
    },
    /** A side question's thread (`helper`: that helper's); with `row`, one more question in it. */
    async btw({ id, helper, row }) {
      const h = scopeOf(helper), of = (all) => all.filter((x) => (x.h || "") === h).slice(-BTW_KEPT).map(({ h: _h, ...x }) => x);
      if (!row) return { thread: of((await own(id)).rec.btw || []) };
      if (!isObj(row) || typeof row.q !== "string" || typeof row.a !== "string") throw new ChatError("bad", "That is not a side question.");
      let all = [];
      await change(id, (p, rec) => { all = threadsWith(Array.isArray(rec.btw) ? rec.btw : [], { q: row.q.slice(0, 4000), a: row.a.slice(0, 20000), at: Number(row.at) || now(), ...(h ? { h } : {}) }); return { btw: all }; });
      return { thread: of(all) };
    },
    async card({ id, card, want }) {
      const c = String(card || "");
      if (!/^[\w.:-]{1,120}$/.test(c) || c === "__proto__") throw new ChatError("bad", "No card has that id.");
      let state = null;
      await change(id, (p, rec) => { const r = cardsWith(isObj(rec.cards) ? rec.cards : {}, c, want, now()); state = r.state; return { cards: r.cards }; });
      return { state };
    },
    /** What the server's small record says now: the chat's pull request, its question about watched pages, whether it is shared. */
    async small({ id, set }) {
      const s = isObj(set) ? set : {};
      return change(id, (p) => {
        const n = { ...p };
        for (const k of FROM_SERVER) { if (s[k] === undefined || s[k] === null) delete n[k]; else n[k] = s[k]; }
        if (n.pr === undefined) n.pr = null;
        return JSON.stringify(n) === JSON.stringify(p) ? undefined : { project: n };
      });
    },
    /** Lines about the chat's pages the server held for it, each added once. → the ones added. */
    async lines({ id, list }) {
      const add = (Array.isArray(list) ? list : []).filter((e) => isObj(e) && typeof e.type === "string" && typeof e.nid === "string").slice(0, 100);
      const { dir } = await own(id), old = await readList(dir, id, STEPS), have = new Set(old.map((e) => e && e.nid).filter(Boolean)), more = plain(add.filter((e) => !have.has(e.nid)));
      if (!more.length) return { added: [], project: (await own(id)).rec.project };
      await write(file(dir, id, STEPS), lines(keptSteps(old, more)));
      return { added: more, ...(await change(id, (p) => ({ project: { ...p, noteAt: now() } }))) };
    },
    // (`damaged`: the person deletes a chat whose files here can't be read. Never another account's that can.)
    async remove({ id, damaged: broken }) {
      let dir, gloopy = false; try { const o = await own(id); dir = o.dir; gloopy = !!o.rec.project.gloopy; } catch (e) { if (!(broken === true && e.code === "damaged")) throw e; dir = await dirOf(id); }
      await drop(dir, id);
      return gloopy ? { gloopy } : {};
    },
  };
  /** The record first: then it is no chat any more, whatever happens to the rest. */
  async function drop(dir, id) {
    place.delete(id); recs.delete(file(dir, id, REC));
    try { for (const w of [REC, STEPS, MSGS]) for (const p of [file(dir, id, w), file(dir, id, w) + ".part"]) await P.rm(p, { force: true }); await P.rm(path.join(dir, "memory", "mine-" + id + ".md"), { force: true }); } catch (e) { throw new ChatError("write", "This chat's files could not be deleted (" + String(e && e.code) + ")."); }
  }

  /**
   * KEEP CHATS FOR, for the chats kept here (src/coder-retention.mjs says what goes and what never does): quiet since before the
   * cutoff, never one working or waiting, with a runner open (`running`), pinned on any device, or in use on the page. Until the
   * first-time notice is answered (`asked`) they are only counted. A chat made and never used goes after an hour.
   * → { pending, forgot: [ids] }.
   */
  async function sweep({ keep, asked, pinned = [], inUse = [], running = [] } = {}) {
    const out = { pending: 0, forgot: [] };
    let l; try { l = await ops.list(); } catch { return out; }
    const safe = new Set([...pinned, ...inUse, ...running].map(String)), cut = KEEP_DAYS.includes(keep) ? now() - keep * DAY_MS : null;
    for (const c of l.chats) {
      // (A GLOOPY IS NOT A CHAT THAT GROWS OLD, 2026-12-24: it stays until the person deletes it.)
      if (safe.has(c.id) || c.gloopy) continue;
      const old = cut !== null && Number(c.at) > 0 && Number(c.at) < cut, unused = c.empty === true && !c.archived && Number(c.at) > 0 && Number(c.at) < now() - HOUR_MS;
      if (!old && !unused) continue;
      await inTurn(c.id, async () => {
        const { dir, rec } = await own(c.id), p = rec.project;
        if (busyChat(p) || Number(p.at) !== Number(c.at)) return;
        if (unused && isEmpty(p) && !(await readList(dir, c.id, STEPS)).length) { await drop(dir, c.id); return; }
        if (!old) return;
        if (asked !== true) { out.pending++; return; }
        await drop(dir, c.id); out.forgot.push(c.id);
      }).catch(() => { /* a damaged one, or one that could not be deleted: left */ });
    }
    return out;
  }

  const QUIET = new Set(["state", "list"]);
  /** One op from the page: { op, id, … }. */
  async function run(o) {
    const op = isObj(o) ? String(o.op || "") : "";
    try {
      if (!Object.hasOwn(ops, op)) throw new ChatError("bad", "The desktop app can't do that.");
      const r = QUIET.has(op) ? await ops[op](o) : await inTurn(good(o.id), () => ops[op](o));
      return { ok: true, ...r };
    } catch (e) {
      if (e instanceof ChatError) return { ok: false, code: e.code, error: e.message };
      return { ok: false, code: "read", error: "This computer's chats could not be read (" + String((e && e.code) || (e && e.message) || e).slice(0, 100) + ")." };
    }
  }
  return { run, sweep };
}


module.exports = { makeChatStore, turnMeta, keptSteps, keptMessages, parseAutoCompact, cardsWith, threadsWith };
