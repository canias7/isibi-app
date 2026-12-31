// A TEAM'S MESSAGES: ITS ROOM (2026-12-25). One SQLite-backed Durable Object for each team (binding TEAM_ROOM): its chats, messages
// and who has read what, and the open pages, each with a WebSocket that sleeps when nothing is said. One room does one thing at a
// time, so messages have one order and none is lost between a page's first look and the next message.
//
// WHO MAY SEE WHAT is decided here, for every answer and every line sent out, from `inchat`: a chat is for the people in it. Anybody
// else is told no more than somebody asking for a chat that does not exist (`gone`). One way past that: the team's Owner, and Premium seats
// if the Owner says so, may look at what a teammate sees, read only, once the team itself has said so ("seat." below; src/team-view.mjs).
//
// NOTHING TWICE, NOTHING MISSED. `n` orders the messages. Every change of any kind takes the next `rev`; a page says the last one it
// has, and gets the lists as they are now and every message changed since. A message carries its sender's own number (`nonce`), so
// one sent again after a lost answer is the first one.
//
// SEALED BEFORE IT IS KEPT (messages-seal.mjs): every word, name, reaction and answer goes into the tables encrypted, and is opened
// again only to answer somebody in its chat. Sealing takes a moment in which something else could happen, so each thing asked of the
// room has its `turn`: one ends before the next begins. What a turn writes is sealed first and then written in one go (`whole`).
import { team } from "./team-ledger.mjs";
import { memberNow, mayWrite, PlaceStop, PLACE_WORDS, TEAM_ID } from "./team-place.mjs";
import { M, RATES, cleanText, cleanGroup, fileKey, picKey, shareKey, roomDir } from "./messages-config.mjs";
import { sniffImage } from "./coder-profile.mjs";
import { called, askText, noCode, sendAsk, lookAsk, lookLater, giftOf, stopAsk } from "./messages-ai.mjs";
import { quietNow, cleanQuiet, pushTo, HM } from "./messages-notify.mjs";
import { attachName } from "./coder-attach.mjs";
import { sealer, SealStop, MARK, AT, openFile, sealFile } from "./messages-seal.mjs";

const TABLES = `
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people (uid TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, place TEXT NOT NULL, pic INTEGER NOT NULL, does TEXT NOT NULL, here INTEGER NOT NULL, gone INTEGER NOT NULL, quiet TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, pic INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL, at INTEGER NOT NULL, pair TEXT UNIQUE, ver INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS inchat (chat TEXT NOT NULL, uid TEXT NOT NULL, since INTEGER NOT NULL, seen INTEGER NOT NULL, notify TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, out INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (chat, uid));
CREATE INDEX IF NOT EXISTS inchat_uid ON inchat (uid, out);
CREATE TABLE IF NOT EXISTS msgs (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, chat TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, low TEXT NOT NULL, extra TEXT NOT NULL, reply TEXT NOT NULL, edited INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, nonce TEXT UNIQUE, ver INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS msgs_chat ON msgs (chat, n);
CREATE INDEX IF NOT EXISTS msgs_rev ON msgs (rev);
CREATE TABLE IF NOT EXISTS reacts (msg TEXT NOT NULL, uid TEXT NOT NULL, emoji TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (msg, uid, emoji));
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, chat TEXT NOT NULL, uid TEXT NOT NULL, msg TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS files_msg ON files (msg);
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, ask TEXT NOT NULL, chat TEXT NOT NULL, uid TEXT NOT NULL, stage TEXT NOT NULL, ai TEXT NOT NULL, name TEXT NOT NULL, sent TEXT NOT NULL DEFAULT '', more TEXT NOT NULL DEFAULT '', since INTEGER NOT NULL DEFAULT 0, turn INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, next INTEGER NOT NULL);
`;
const id = (p) => p + [...crypto.getRandomValues(new Uint8Array(10))].map((x) => x.toString(16).padStart(2, "0")).join("");
const no = (why, more = {}) => ({ ok: false, why, ...more });
const EMOJI = /^(?=.{1,24}$)[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\u20e3#*0-9\u{e0020}-\u{e007f}]+$/u;
const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PRESENT = "SELECT c.* FROM chats c WHERE c.id = ?";
/** Said in place of something kept that does not open any more: never an empty message. */
const BAD = "This message can’t be read. What was kept of it is damaged.", BAD_NAME = "(a name that can’t be read)", BAD_FACE = "❔", BUSY = "It was busy for a whole day. Ask it again.";
/** (For the log: what went wrong, and never a piece of what was being read, which a JSON error quotes.) */
const told = (e) => (e instanceof SyntaxError ? "SyntaxError" : String((e && e.message) || e).slice(0, 160));
/** A shared copy's id, and whether it was taken back: these two stand beside what is sealed, to find it and take it away. */
const shareRef = (m) => { const e = parse(m.extra); return typeof e.share === "string" ? { id: e.share, off: !!e.off } : e.share ? { id: String(e.share.id), off: !!e.share.off } : null; };
const shareOff = (m) => { const e = parse(m.extra); return JSON.stringify(typeof e.share === "string" ? { ...e, off: 1 } : { ...e, share: { ...e.share, off: 1 } }); };

export class MessagesRoom {
  /** `coder(request, who)`: Coder's own API, asked as somebody (worker.js). */
  constructor(state, env, { coder = null } = {}) {
    Object.assign(this, { state, env, coder, sql: state.storage.sql, rates: new Map(), tickets: new Map(), turns: new Map(), fresh: 0, syncing: null, seal: null, old: 0, ends: Promise.resolve(), lately: new Map(), latelySize: 0, silent: new Set() });
    // (A room nobody ever used keeps nothing: anybody can knock at the line's address with a made-up team, and that must not make one.)
    this.used = !!this.one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kv'");
    if (this.used) this.sql.exec(TABLES);
    this.team = this.used ? this.get("team", "") : "";
    if (state.setWebSocketAutoResponse && typeof WebSocketRequestResponsePair === "function") state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.rows(q, ...a)[0] || null; }
  get(k, d) { const r = this.one("SELECT v FROM kv WHERE k = ?", k); return r ? JSON.parse(r.v) : d; }
  set(k, v) { this.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v)); }
  /** All of it, or none. */
  whole(fn) { return this.state.storage.transactionSync(fn); }
  up(k) { const n = this.get(k, 0) + 1; this.set(k, n); return n; }
  msg(mid) { return this.one("SELECT * FROM msgs WHERE id = ?", mid); }
  /** One thing at a time: `fn` begins when all that was asked before it is over. (Never called from inside a turn: it would wait for itself.) */
  turn(fn) { const p = this.ends.then(fn); this.ends = p.catch(() => {}); return p; }

  // ── sealed and opened (inside a turn) ──
  /**
   * The team's seal, made once. Throws "locked" when the key is not there or is not the one this room was sealed with: then nothing is
   * read or written, and nothing is ever kept in the clear. `old`: what was written up to then, before anything was sealed, may be
   * plain; a plain value after it was put there by somebody else, and is not believed.
   */
  async unlock() {
    if (this.seal) return;
    const s = await sealer(this.env, this.team), had = this.get("seal", "");
    let old = 0;
    if (had) { try { old = JSON.parse(await s.words(had, AT.room)).old; } catch (e) { throw e instanceof SealStop ? new SealStop("locked") : e; } }
    else {
      const any = this.one("SELECT 1 FROM msgs") || this.one("SELECT 1 FROM files") || this.one("SELECT 1 FROM chats WHERE kind = 'group'"), sealed = this.one("SELECT 1 FROM msgs WHERE substr(text, 1, 4) = ?", MARK);
      old = any && !sealed ? Date.now() : 0;
      this.set("seal", await s.text(JSON.stringify({ old }), AT.room));
    }
    this.old = old; this.seal = s;
  }
  /** A sealed value's words. Those read last are remembered (up to some 8 MB), by all they are tied to: a chat's last message is asked for by everybody in it. */
  async words(v, at, when) {
    if (!v.startsWith(MARK)) { if (when <= this.old) return v; throw new SealStop("broken"); }
    const k = JSON.stringify(at) + v, had = this.lately.get(k);
    if (had !== undefined) { this.lately.delete(k); this.lately.set(k, had); return had; }
    const t = await this.seal.words(v, at);
    this.lately.set(k, t); this.latelySize += k.length + t.length;
    for (const [x, y] of this.lately) { if (this.latelySize <= 4e6) break; this.lately.delete(x); this.latelySize -= x.length + y.length; }
    return t;
  }
  /** → what `fn` opens, or `other` when it does not open. */
  async or(other, fn) { try { return await fn(); } catch (e) { if (e instanceof SealStop) return other; throw e; } }
  /** A message opened: { text, e (its files, share, note, Mate…) }, and `bad` when it does not open. */
  read(m) {
    if (m.deleted) return Promise.resolve({ text: "", e: {} });
    return this.or({ text: BAD, e: {}, bad: true }, async () => {
      const x = parse(m.extra), text = await this.words(m.text, AT.msg(m, "text"), m.at);
      if (x.box === undefined) { if (m.at > this.old) throw new SealStop("broken"); return { text, e: x }; }
      const e = JSON.parse(await this.words(String(x.box), AT.msg(m, "extra"), m.at));
      if (e.share && x.off) e.share.off = 1;
      return { text, e };
    });
  }
  /** What a message says, ready for its row. `m`: { id, chat, uid, kind }. */
  async sealed(m, text, e) {
    const [t, box] = await Promise.all([this.seal.text(text, AT.msg(m, "text")), this.seal.text(JSON.stringify(e), AT.msg(m, "extra"))]);
    return { text: t, extra: JSON.stringify({ ...(e.share ? { share: e.share.id, ...(e.share.off ? { off: 1 } : {}) } : {}), box }) };
  }
  /** What a group is called; "" when nobody gave it a name. */
  givenName(c) { return c.kind === "group" ? this.or(BAD_NAME, () => this.words(c.name, AT.chat(c.id), c.at)) : Promise.resolve(c.name); }
  /** The same for this reader: a group with no name is called by the others in it ("Kim and Leo"). */
  async chatName(c, uid = "") {
    const given = await this.givenName(c); if (given || c.kind !== "group") return given;
    const l = this.inside(c.id).filter((p) => p.uid !== uid).map((p) => this.named(p.uid)).sort((a, b) => a.localeCompare(b, "en")), left = l.length > 4 ? l.length - 3 : 0, some = left ? l.slice(0, 3) : l;
    return left ? some.join(", ") + " and " + left + " others" : some.length > 1 ? some.slice(0, -1).join(", ") + " and " + some.at(-1) : some[0] || "Only you";
  }
  /** A file's name and kind; null when they do not open. */
  about(f) { return this.or(null, async () => (f.name.startsWith(MARK) || f.at > this.old ? JSON.parse(await this.words(f.name, AT.file(f, "about"), f.at)) : { name: f.name, type: f.type, w: f.w, h: f.h })); }
  /** A message's reactions, the first first: [{ uid, emoji, kept (as it is in its row) }]. */
  async faces(m) { return Promise.all(this.rows("SELECT uid, emoji, at FROM reacts WHERE msg = ? ORDER BY at", m.id).map(async (x) => ({ uid: x.uid, kept: x.emoji, emoji: await this.or(BAD_FACE, () => this.words(x.emoji, AT.react(m, x.uid), x.at)) }))); }

  // ── who is in the team ──
  /** The team's own record read again: at most a minute old for whatever goes out, and at once after a change (`now`). */
  sync(now = false) {
    if (!now && Date.now() - this.fresh < M.fresh) return Promise.resolve();
    const next = (this.syncing || Promise.resolve()).catch(() => {}).then(async () => { const at = Date.now(), r = await team(this.env, this.team, "roster"); await this.turn(() => this.take(r)); this.fresh = at; });
    this.syncing = next;
    return next;
  }
  /** (Needs no key: who is out is out, whatever can be read.) */
  async take(r) {
    if (!r.ok || r.id !== this.team) return;
    const out = [], freed = [];
    let changed = false;
    this.whole(() => {
      if (!this.one("SELECT 1 FROM chats WHERE kind = 'all'")) { this.sql.exec("INSERT INTO chats (id, kind, name, by, at) VALUES (?, 'all', 'Everyone', '', ?)", id("c"), Date.now()); changed = true; }
      const all = this.one("SELECT id FROM chats WHERE kind = 'all'").id, over = [r.deleted, r.until];
      if (JSON.stringify(this.get("deleted", [0, 0])) !== JSON.stringify(over)) this.set("deleted", over);
      for (const p of r.people) {
        const had = this.one("SELECT * FROM people WHERE uid = ?", p.uid), x = { name: p.gone ? "" : p.name, role: p.role, place: p.place, pic: p.gone ? 0 : p.pic, does: p.gone ? "" : p.does, here: p.on ? 1 : 0, gone: p.gone ? 1 : 0 };
        if (had && Object.keys(x).every((k) => had[k] === x[k])) continue;
        changed = true;
        this.sql.exec("INSERT INTO people (uid, name, role, place, pic, does, here, gone) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (uid) DO UPDATE SET name = excluded.name, role = excluded.role, place = excluded.place, pic = excluded.pic, does = excluded.does, here = excluded.here, gone = excluded.gone", p.uid, x.name, x.role, x.place, x.pic, x.does, x.here, x.gone);
        if (x.here && !(had && had.here)) {
          // (Back in the team: Everyone and their person-to-person chats are theirs again; a group's people add them themselves.)
          this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, 0, ?) ON CONFLICT (chat, uid) DO UPDATE SET out = 0", all, p.uid, this.get("n", 0));
          this.sql.exec("UPDATE inchat SET out = 0 WHERE uid = ? AND chat IN (SELECT id FROM chats WHERE kind = 'dm')", p.uid);
        }
        if (!x.here && (!had || had.here)) {
          if (!r.deleted) {
            this.sql.exec("UPDATE inchat SET out = 1 WHERE uid = ?", p.uid);
            // (A group they made is looked after by somebody still in it, as when they leave it themselves.)
            for (const c of this.rows("SELECT id FROM chats WHERE kind = 'group' AND by = ?", p.uid)) { const left = this.inside(c.id)[0]; if (left) this.sql.exec("UPDATE chats SET by = ? WHERE id = ?", left.uid, c.id); }
          }
          // (What they had asked a Mate for is looked at at once, and ends there: never a bubble that says "working" for good.)
          this.sql.exec("UPDATE jobs SET next = 0 WHERE uid = ?", p.uid);
          out.push(p.uid);
        }
        // (Their account is deleted: "Former member", and what they had shared is taken back.)
        if (x.gone && !(had && had.gone)) for (const m of this.rows("SELECT * FROM msgs WHERE uid = ? AND kind = 'share' AND deleted = 0", p.uid)) { const x = shareRef(m); if (!x || x.off) continue; freed.push(shareKey(this.team, x.id)); this.alter(m, { extra: shareOff(m) }); }
      }
      if (changed) this.up("rev");
    });
    for (const u of out) for (const ws of this.state.getWebSockets(u)) { try { ws.close(4403, "gone"); } catch { /* closed already */ } }
    this.drop(freed);
    this.arm();
    if (changed && (await this.or(true, () => this.unlock())) !== true) await this.lists();
  }
  drop(keys) { const b = this.env.CODER_BUCKET; if (b && keys.length) this.state.waitUntil((async () => { for (let i = 0; i < keys.length; i += 1000) await b.delete(keys.slice(i, i + 1000)); })().catch((e) => console.log("messages: " + String(e && e.message).slice(0, 120)))); }
  person(uid) { return this.one("SELECT * FROM people WHERE uid = ? AND here = 1", String(uid || "")); }
  /** This person in this chat now, or null: the same for a chat that is not there. */
  seat(chat, uid) { return typeof chat === "string" ? this.one("SELECT i.*, c.kind, c.name, c.by, c.ver FROM inchat i JOIN chats c ON c.id = i.chat WHERE i.chat = ? AND i.uid = ? AND i.out = 0", chat, String(uid || "")) : null; }
  /** A message this person can see, with their seat. */
  mine(mid, uid) { const m = typeof mid === "string" ? this.msg(mid) : null, s = m && this.seat(m.chat, uid); return s && m.n > s.since ? { m, s } : null; }
  inside(chat) { return this.rows("SELECT uid, since, seen, notify, archived FROM inchat WHERE chat = ? AND out = 0", chat); }
  named(uid) { const p = this.one("SELECT name, gone FROM people WHERE uid = ?", uid); return !p || p.gone ? "Former member" : p.name; }
  slow(uid, kind) {
    const [max, ms] = RATES[kind], k = kind + uid, now = Date.now(), l = (this.rates.get(k) || []).filter((t) => now - t < ms);
    if (l.length >= max) return true;
    l.push(now); this.rates.set(k, l);
    if (this.rates.size > 3000) for (const [x, v] of this.rates) if (now - v.at(-1) > 3_600_000) this.rates.delete(x);
    return false;
  }

  // ── what one person is shown ──
  async look(m, uid, since) {
    const base = { id: m.id, chat: m.chat, n: m.n, uid: m.uid, at: m.at, kind: m.kind, ver: m.ver, rev: m.rev };
    if (m.deleted) return { ...base, deleted: true, text: "" };
    const { text, e, bad } = await this.read(m), out = { ...base, ...(bad ? { kind: "text" } : {}), text, ...(m.edited ? { edited: m.edited } : {}) };
    if (m.reply) {
      const q = this.msg(m.reply);
      if (!q || q.n <= since) out.reply = { id: "", uid: "", text: "", gone: q ? "early" : "deleted" };
      else if (q.deleted) out.reply = { id: m.reply, uid: q.uid, text: "", gone: "deleted" };
      else { const { text: said, e: x } = await this.read(q); out.reply = { id: m.reply, uid: q.uid, ...(x.ai ? { ai: x.ai.name } : {}), text: said.slice(0, 200) || (x.files && x.files.length ? x.files[0].name : x.share ? x.share.title : "") }; }
    }
    const r = await this.faces(m);
    if (r.length) { out.reacts = {}; for (const x of r) (out.reacts[x.emoji] = out.reacts[x.emoji] || []).push(x.uid); }
    if (e.files) out.files = e.files;
    if (e.note) out.note = e.note;
    if (e.nonce && m.uid === uid) out.nonce = e.nonce;
    if (e.share) out.share = { id: e.share.off ? "" : e.share.id, kind: e.share.kind, title: e.share.title, ...(e.share.off ? { off: true } : {}) };
    // (What it needs, its chat, and pages only they can open are the asker's alone; the others see that it works, then its answer.)
    if (e.ai) { const { chat, needs, coderNeeds, error, pages = [], ...a } = e.ai; out.ai = m.uid === uid ? { ...a, chat, needs, ...(coderNeeds ? { coderNeeds } : {}), error, pages } : { ...a, state: ["needs", "wait"].includes(a.state) ? "working" : a.state, pages: pages.filter((p) => p.shared && p.link) }; }
    return out;
  }
  unread(cid, uid, me) { return this.one("SELECT count(*) AS k FROM (SELECT 1 FROM msgs WHERE chat = ? AND n > ? AND (uid <> ? OR kind = 'ai') AND deleted = 0 AND kind <> 'note' LIMIT 100)", cid, Math.max(me.seen, me.since), uid).k; }
  async chatFor(cid, uid) {
    const c = this.one(PRESENT, cid), people = this.inside(cid), me = people.find((p) => p.uid === uid), last = this.one("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n DESC LIMIT 1", cid, me.since);
    if (c.kind === "dm" && !last && c.by && c.by !== uid) return null;
    const unread = this.unread(cid, uid, me), given = await this.givenName(c);
    return { id: cid, kind: c.kind, name: given || (await this.chatName(c, uid)), ...(c.kind === "group" && !given ? { unnamed: true } : {}), pic: c.pic, by: c.by, at: c.at, ver: c.ver, unread, notify: me.notify || (c.kind === "dm" ? "all" : "me"), archived: !!me.archived, people: c.kind === "dm" ? c.pair.split(" ") : people.map((p) => p.uid), seen: Object.fromEntries(people.map((p) => [p.uid, p.seen])), last: last ? await this.look(last, uid, me.since) : null };
  }
  async chats(uid) { return (await Promise.all(this.rows("SELECT chat FROM inchat WHERE uid = ? AND out = 0", uid).map((c) => this.chatFor(c.chat, uid)))).filter(Boolean).sort((a, b) => (b.last ? b.last.n : 0) - (a.last ? a.last.n : 0)); }
  people() { const here = this.hereNow(); return this.rows("SELECT uid, name, role, does, pic, here, gone FROM people").map((p) => ({ uid: p.uid, name: p.gone ? "Former member" : p.name, role: p.role, does: p.does, pic: p.pic, in: !!p.here, here: here.has(p.uid) })); }
  async everything(uid) { const chats = await this.chats(uid); return { rev: this.get("rev", 0), me: uid, people: this.people(), chats, quiet: cleanQuiet(parse(this.person(uid).quiet)) }; }
  /** Everything since `since`: the lists as they are now, and each message that changed (`again`: too many, start anew). */
  async since(uid, since) {
    const out = await this.everything(uid), from = Number(since);
    if (!Number.isInteger(from) || from < 1 || from > out.rev) return { ...out, msgs: [], again: true };
    const l = this.rows("SELECT m.*, i.since AS s0 FROM msgs m JOIN inchat i ON i.chat = m.chat AND i.uid = ? AND i.out = 0 WHERE m.rev > ? AND m.n > i.since ORDER BY m.n LIMIT ?", uid, from, M.behind + 1);
    return l.length > M.behind ? { ...out, msgs: [], again: true } : { ...out, msgs: await Promise.all(l.map((m) => this.look(m, uid, m.s0))) };
  }

  // ── the open pages ──
  /** Each open line, once it has said hello: { ws, a } (`a`: whose it is, whether it is in front of them, and which chat it shows). */
  lines(uid) {
    const old = Date.now() - M.lineMs;
    return this.state.getWebSockets(...(uid ? [uid] : [])).map((ws) => ({ ws, a: ws.deserializeAttachment() })).filter((x) => {
      if (!x.a || !x.a.ready) return false;
      if (x.a.at > old) return true;
      // (Whoever has it open may have been signed out since: nothing more is said on it.)
      this.renew(x.ws, x.a); return false;
    });
  }
  renew(ws, a) { try { if (a) ws.serializeAttachment({ ...a, ready: false }); ws.close(4409, "again"); } catch { /* closed */ } if (a && a.ready && a.vis) this.presence(a.uid, true); }
  say(uid, o) { const s = JSON.stringify(o); for (const { ws } of this.lines(uid)) { try { ws.send(s); } catch { /* closing */ } } }
  /** Is this page in front of them? What it said last counts for a while only (its "ping" is answered while the room sleeps, and its time kept there). */
  front({ ws, a }) { const p = this.state.getWebSocketAutoResponseTimestamp ? this.state.getWebSocketAutoResponseTimestamp(ws) : null; return !!a.vis && Date.now() - Math.max(a.live || a.at, p ? p.getTime() : 0) < M.heardMs; }
  hereNow() { return new Set(this.lines().filter((x) => this.front(x)).map((x) => x.a.uid)); }
  /** Everybody's lists again (who is in the team changed, or a chat did). `only`: these people. */
  async lists(only = null) { for (const uid of new Set(this.lines().map((x) => x.a.uid))) if ((!only || only.includes(uid)) && this.person(uid)) this.say(uid, { t: "lists", ...(await this.everything(uid)) }); }
  /** One message as it is now, to everybody in its chat. `tell`: who is to be told of it, too. */
  async out(mid, tell = null) {
    // (With the message's own `rev`: whoever loses their line between two of them is not told that they had both.)
    const m = this.msg(mid), rev = m.rev;
    for (const p of this.inside(m.chat)) if (m.n > p.since && this.state.getWebSockets(p.uid).length) this.say(p.uid, { t: "msg", rev, m: await this.look(m, p.uid, p.since), unread: this.unread(m.chat, p.uid, p), ...(tell && tell.has(p.uid) ? { tell: true } : {}) });
  }
  presence(uid, was) { const on = this.hereNow().has(uid); if (on !== was) for (const { ws, a } of this.lines()) if (a.uid !== uid) { try { ws.send(JSON.stringify({ t: "here", uid, on })); } catch { /* closing */ } } }
  connect(request) {
    if (!this.used) return Response.json({ error: "Open Messages again." }, { status: 403 });
    const [name, t] = String(request.headers.get("sec-websocket-protocol") || "").split(",").map((x) => x.trim()), k = this.tickets.get(t);
    this.tickets.delete(t);
    if (name !== "gf-messages" || !k || Date.now() - k.at > 60_000 || !this.person(k.uid)) return Response.json({ error: "Open Messages again." }, { status: 403 });
    const pair = new WebSocketPair(), had = this.state.getWebSockets(k.uid);
    // (The one opened first goes: which order they are given in is not promised.)
    const first = had.map((ws) => ({ ws, at: (ws.deserializeAttachment() || {}).at || 0 })).sort((x, y) => x.at - y.at)[0];
    if (had.length >= M.sockets) { try { first.ws.close(4408, "too many"); } catch { /* closed */ } }
    this.state.acceptWebSocket(pair[1], [k.uid]);
    pair[1].serializeAttachment({ uid: k.uid, at: Date.now(), ready: false, vis: false, chat: "" });
    return new Response(null, { status: 101, webSocket: pair[0], headers: { "sec-websocket-protocol": "gf-messages" } });
  }
  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment();
    if (!a || typeof data !== "string" || data.length > 500 || this.slow(a.uid, "line")) { ws.close(4400, "no"); return; }
    let b; try { b = JSON.parse(data) || {}; } catch { return; }
    try { await this.sync(); } catch { /* the last word on who is in it still holds */ }
    return this.turn(() => this.heard(ws, b));
  }
  async heard(ws, b) {
    const a = ws.deserializeAttachment();
    if (!this.person(a.uid)) { ws.close(4403, "gone"); return; }
    if (!(a.at > Date.now() - M.lineMs)) return this.renew(ws, a);
    const was = this.hereNow().has(a.uid) && !this.silent.delete(a.uid); a.live = Date.now(); if (a.ready) ws.serializeAttachment(a);
    const at = () => { a.vis = b.vis === true; a.chat = typeof b.chat === "string" ? b.chat.slice(0, 40) : ""; ws.serializeAttachment(a); };
    if (b.t === "hello") {
      if (await this.or(true, () => this.unlock())) { ws.close(4503, "later"); return; }
      const all = await this.since(a.uid, b.since);
      // (Ready only now, with nothing in between: what it is told first is everything, and what comes after is what changed since.)
      if (ws.readyState > 1) return;
      a.ready = true; at(); ws.send(JSON.stringify({ t: "hello", ...all, people: this.people() })); this.presence(a.uid, was);
    }
    else if (!a.ready) return;
    else if (b.t === "at") { at(); this.presence(a.uid, was); }
    else if (b.t === "typing" && this.seat(b.chat, a.uid)) for (const p of this.inside(b.chat)) if (p.uid !== a.uid) this.say(p.uid, { t: "typing", chat: b.chat, uid: a.uid });
  }
  shut(ws) { const a = ws.deserializeAttachment(); if (!a || !a.ready) return; const was = a.vis || this.hereNow().has(a.uid); try { ws.serializeAttachment({ ...a, ready: false }); } catch { /* gone */ } this.presence(a.uid, was); }
  webSocketClose(ws) { this.shut(ws); try { ws.close(1000); } catch { /* closed */ } }
  webSocketError(ws) { this.shut(ws); }

  // ── asked by the Worker, which has just checked the person with the team (memberNow) ──
  async fetch(request) {
    if (request.headers.get("upgrade") === "websocket") return this.connect(request);
    const { op, args = {}, who, team: t } = await request.json();
    if (!TEAM_ID.test(String(t || "")) || (this.team && this.team !== t)) return Response.json(no("gone"));
    if (!this.used) { this.sql.exec(TABLES); this.used = true; }
    if (!this.team) { this.team = t; this.set("team", t); }
    if (op === "renew") { this.tickets.clear(); for (const ws of this.state.getWebSockets()) this.renew(ws, ws.deserializeAttachment()); return Response.json({ ok: true }); }
    if (op === "sync") { await this.sync(true); return Response.json({ ok: true }); }
    const f = who && Object.hasOwn(OPS, op) ? OPS[op] : null;
    if (!f) return Response.json(no("op"), { status: 400 });
    await this.sync();
    if (!this.person(who.uid)) await this.sync(true);
    let me = null;
    const a = args && typeof args === "object" ? args : {}, run = async (go) => {
      me = this.person(who.uid);
      if (!me) return no("out");
      if (f.writes && who.works !== true) return no("unpaid");
      if (f.rate && this.slow(me.uid, f.rate)) return no("slow");
      try { await this.unlock(); } catch (e) { if (!(e instanceof SealStop)) throw e; console.log("messages: the key they are sealed with is not there, or is another one"); return no("locked"); }
      return go();
    };
    // (A search looks through much: it takes turns of its own, and nobody waits for it.)
    if (!f.apart) return Response.json(await this.turn(() => run(() => f.call(this, me, a))));
    return Response.json((await this.turn(() => run(() => null))) || (await f.call(this, me, a)));
  }
  /** A message ready to be put in: sealed, with its id. */
  async made(chat, uid, kind, text, e = {}) { const m = { id: id("m"), chat, uid, kind }; return { ...m, ...(await this.sealed(m, text, e)) }; }
  /** … and put in. → its row (`low`, its words in small letters, is from before they were sealed: a search opens them now.) */
  put(m, reply = "", nonce = null) {
    this.sql.exec("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, nonce, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", this.up("n"), m.id, m.chat, m.uid, Date.now(), m.kind, m.text, "", m.extra, reply, nonce, this.up("rev"));
    return this.msg(m.id);
  }
  note(chat, by, what, more = {}) { return this.made(chat, by, "note", "", { note: { what, ...more } }); }
  /** A message changed: `set` (sealed already) over what it is. */
  alter(m, set) {
    const x = { ...m, ...set };
    this.sql.exec("UPDATE msgs SET text = ?, low = ?, extra = ?, edited = ?, deleted = ?, ver = ver + 1, rev = ?, n = ? WHERE id = ?", x.text, "", x.extra, x.edited, x.deleted, this.up("rev"), x.n, m.id);
  }
  /** Who is named in a message: by @name (the longest name first), or all of them by @everyone. */
  namedIn(text, seats, mates = []) {
    const out = new Set();
    if (!text.includes("@")) return out;
    if (/(^|[^\p{L}\p{N}_@])@(everyone|channel|all)(?![\p{L}\p{N}_])/iu.test(noCode(text))) for (const s of seats) out.add(s.uid);
    let left = noCode(text);
    const not = new Set(mates.map((m) => m.name.toLowerCase())), l = seats.map((s) => ({ uid: s.uid, name: this.named(s.uid).toLowerCase() })).filter((x) => x.name && !not.has(x.name));
    for (const n of [...new Set(l.map((x) => x.name))].sort((a, b) => b.length - a.length)) { const re = new RegExp("(^|[^\\p{L}\\p{N}@])@" + esc(n) + "(?![\\p{L}\\p{N}])", "giu"), was = left; left = left.replace(re, "$1 "); if (left !== was) for (const x of l) if (x.name === n) out.add(x.uid); }
    return out;
  }
  /** Who is told of a message, by each one's choice for the chat, and not in their quiet hours; pushed to those with no page in front of them. */
  async tell(m, seats, named, replied) {
    const chat = this.one(PRESENT, m.chat), tell = new Set(), push = [], { text, e } = await this.read(m), from = e.ai ? e.ai.name : this.named(m.uid);
    for (const s of seats) {
      if (s.uid === m.uid && !e.ai) continue;
      const how = s.notify || (chat.kind === "dm" ? "all" : "me"), p = this.person(s.uid);
      if (!p || how === "off" || (how === "me" && !named.has(s.uid) && replied !== s.uid) || quietNow(parse(p.quiet), Date.now())) continue;
      tell.add(s.uid);
      const open = this.lines(s.uid); if (open.some((x) => this.front(x))) continue;
      push.push({ uid: p.uid, place: p.place });
      // (Their page has gone quiet without a goodbye: the others see that they are away, once.)
      if (open.some((x) => x.a.vis) && !this.silent.has(s.uid)) { this.silent.add(s.uid); this.presence(s.uid, true); }
    }
    if (push.length) {
      const given = await this.givenName(chat), called = new Map(); // (each reader's own name for a group that was given none)
      for (const p of push) { const n = given || (await this.chatName(chat, p.uid)); if (!called.has(n)) called.set(n, []); called.get(n).push(p); }
      const body = text || (e.files && e.files.length ? (/^image\//.test(e.files[0].type) ? "Picture" : e.files[0].name) : e.share ? "Shared a chat: " + e.share.title : e.ai ? (e.ai.elsewhere ? "It answered in its own chat." : "It stopped before it was done.") : "");
      for (const [name, to] of chat.kind === "dm" ? [["", push]] : called) this.state.waitUntil(pushTo(this.env, to, { title: chat.kind === "dm" ? from : from + " in " + name, body, tag: "messages-" + m.chat, url: "/messages?team=" + this.team + "&c=" + m.chat }).catch((x) => console.log("messages push: " + told(x))));
    }
    return tell;
  }

  // ── what does its work later: asks of Mates, a daily tidy, and the end of a deleted team ──
  arm() {
    const j = this.one("SELECT min(next) AS t FROM jobs").t, [deleted, until] = this.get("deleted", [0, 0]);
    this.state.storage.setAlarm(Math.max(Date.now() + 50, Math.min(this.get("tidy", 0) + M.day, j === null ? Infinity : j, deleted ? until : Infinity)));
  }
  async alarm() {
    await this.sync(true).catch(() => {});
    const [deleted, until] = this.get("deleted", [0, 0]);
    if (deleted) {
      // (Only when the team itself has just said so: brought back meanwhile, everything is still here.)
      if (Date.now() >= until && Date.now() - this.fresh < M.fresh) return this.turn(() => this.erase());
      this.state.storage.setAlarm(Math.max(until, Date.now() + 3_600_000));
      return;
    }
    if (Date.now() - this.get("tidy", 0) >= M.day) {
      this.set("tidy", Date.now());
      const old = this.rows("SELECT id FROM files WHERE msg = '' AND at < ?", Date.now() - M.day);
      for (const f of old) this.sql.exec("DELETE FROM files WHERE id = ?", f.id);
      this.drop(old.map((f) => fileKey(this.team, f.id)));
    }
    if (this.coder) await Promise.all(this.rows("SELECT * FROM jobs WHERE next <= ? ORDER BY next LIMIT 12", Date.now()).map((j) => this.job(j).catch((e) => { console.log("messages ask: " + told(e)); this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + 30_000, j.id); })));
    this.arm();
  }
  async erase() {
    const b = this.env.CODER_BUCKET;
    for (let more = true; more;) { const p = await b.list({ prefix: roomDir(this.team) }), keys = (p.objects || []).map((o) => o.key); if (keys.length) await b.delete(keys); more = keys.length > 0 && p.truncated; }
    for (const ws of this.state.getWebSockets()) { try { ws.close(4403, "gone"); } catch { /* closed */ } }
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    this.sql.exec(TABLES); this.team = ""; this.fresh = 0; this.seal = null; this.lately.clear(); this.latelySize = 0;
  }
  /** An ask that is answered: what waits for the same Mate has its turn. It is over, or (`more`) followed for what Coder makes of it. */
  closed(mid, more = null) {
    this.sql.exec("UPDATE jobs SET next = 0 WHERE stage = 'send' AND ai = (SELECT ai FROM jobs WHERE id = ?)", mid);
    if (more) this.sql.exec("UPDATE jobs SET stage = 'coder', more = ?, next = ? WHERE id = ?", JSON.stringify(more), Date.now() + 5000, mid); else this.sql.exec("DELETE FROM jobs WHERE id = ?", mid);
  }
  /** Something new in a chat: whoever had put it away has it back, unless they hear nothing of it. → whose lists change. */
  back(chat, by) { const l = this.inside(chat).filter((x) => x.archived && (x.notify !== "off" || x.uid === by)).map((x) => x.uid); for (const u of l) this.sql.exec("UPDATE inchat SET archived = 0 WHERE chat = ? AND uid = ?", chat, u); return l; }
  /** The files an answer brings are its own. */
  held(mid, files) { for (const f of files) this.sql.exec("UPDATE files SET msg = ? WHERE id = ?", mid, f.id); }
  /** The bubble of an ask, changed; nothing is sent when nothing changed. When it is over it comes after what was written meanwhile. */
  async bubble(mid, set, text = null, { files = [], more = null } = {}) {
    const over = ["done", "failed"].includes(set.state), m = this.msg(mid), was = m && !m.deleted ? await this.read(m) : null;
    if (!was || was.bad) { if (over) this.closed(mid); return; }
    const e = { ...was.e, ...(files.length ? { files } : {}), ai: { ...was.e.ai, ...set } };
    if (JSON.stringify(e) === JSON.stringify(was.e) && (text === null || text === was.text)) { if (over) this.closed(mid, more); return; }
    const x = await this.sealed(m, text === null ? was.text : text, e); let news = [];
    // (That it is over, and what it says, are written as one: never an ask that nobody follows and that says "working".)
    this.whole(() => { if (over) { this.closed(mid, more); this.held(mid, files); news = this.back(m.chat, m.uid); } this.alter(m, { ...x, ...(over ? { n: this.up("n") } : {}) }); });
    if (news.length) await this.lists(news);
    await this.out(mid, over ? await this.tell(this.msg(mid), this.inside(m.chat), new Set(), m.uid) : null);
  }
  /**
   * AN ANSWER WHOSE MATE HAD GIVEN WORK TO CODER: how that goes now (`coder`: "working", "waits" for its person, "elsewhere": it stays in their
   * own chats, or nothing), and `made`: what came of it since, each a message of its own that answers the same one. No `more`: it is over.
   */
  async follow(j, { coder = "", kind = "", made = [], more = null } = {}) {
    const m = this.msg(j.id), was = m && !m.deleted ? await this.read(m) : null; if (!was || was.bad) return this.closed(j.id);
    const { coder: _was, coderNeeds: _kind, ...a } = was.e.ai, ai = { ...a, ...(coder ? { coder } : {}), ...(coder === "waits" ? { coderNeeds: kind || "answer" } : {}) }, x = JSON.stringify(ai) === JSON.stringify(was.e.ai) ? null : await this.sealed(m, was.text, { ...was.e, ai });
    const rows = await Promise.all(made.map(async ({ text = "", files = [], ...y }) => ({ files, x: await this.made(j.chat, j.uid, "ai", text, { ...(files.length ? { files } : {}), ai: { name: a.name, shape: a.shape, ...(a.tint ? { tint: a.tint } : {}), chat: a.chat, after: true, needs: "", ...y } }) })));
    let news = [];
    // (What came, and that it came, are written as one: it is never brought twice.)
    this.whole(() => {
      for (const y of rows) { this.put(y.x, j.ask); this.held(y.x.id, y.files); }
      if (x) this.alter(m, x);
      if (more) this.sql.exec("UPDATE jobs SET more = ?, next = ? WHERE id = ?", JSON.stringify(more), Date.now() + this.pace(j), j.id); else this.closed(j.id);
      if (rows.length) news = this.back(j.chat, j.uid);
    });
    if (news.length) await this.lists(news);
    if (x) await this.out(j.id);
    for (const y of rows) await this.out(y.x.id, await this.tell(this.msg(y.x.id), this.inside(j.chat), new Set(), j.uid));
  }
  /** How long till an ask is looked at again. */
  pace(j) { const age = Date.now() - j.at; return age < 60_000 ? 5000 : age < 600_000 ? 12_000 : age < 3_600_000 ? 30_000 : 60_000; }
  /**
   * THE FILES A MATE GAVE with an answer, put among this chat's own: sealed, in the team's limits, a place first and then the bytes, as when
   * somebody attaches one. → { files, left: what did not come along, in a line }.
   */
  carry(j, who, list) {
    // (One ask's files at a time: a room has little memory, and several asks may end together.)
    const one = (this.carrying || Promise.resolve()).then(() => this.carryAll(j, who, list)); this.carrying = one.catch(() => {}); return one;
  }
  async carryAll(j, who, list) {
    const b = this.env.CODER_BUCKET, files = [], not = {}, skip = (why) => { not[why] = (not[why] || 0) + 1; };
    for (const { id: from } of list) {
      if (files.length >= M.filesPer) { skip("many"); continue; }
      const g = await giftOf(b, who, j.ai, from); if (g.why) { skip(g.why); continue; }
      const f = { id: id("f"), chat: j.chat, uid: j.uid }, x = await sealFile(this.seal, g.body, { max: M.fileMax, sent: g.sent, at: AT.file(f, "bytes") }).catch(() => ({ why: "bad" })); if (x.why) { skip("gone"); continue; }
      const type = sniffImage(x.head) || (/^GIF8[79]a/.test(String.fromCharCode(...x.head.slice(0, 6))) ? "image/gif" : ""), name = await this.seal.text(JSON.stringify({ name: g.name, type, w: 0, h: 0 }), AT.file(f, "about"));
      const ok = await this.turn(() => { if (this.one("SELECT coalesce(sum(size), 0) AS k FROM files").k + g.size > M.teamBytes) return false; this.sql.exec("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES (?, ?, ?, '', ?, '', ?, 0, 0, ?)", f.id, f.chat, f.uid, name, g.size, Date.now()); return true; });
      if (!ok) { if (x.bytes.cancel) await x.bytes.cancel().catch(() => {}); skip("full"); continue; }
      try { await b.put(fileKey(this.team, f.id), x.bytes, { httpMetadata: { contentType: "application/octet-stream" } }); files.push({ id: f.id, name: g.name, type, size: g.size }); } catch { this.uncarry([f]); skip("gone"); }
    }
    const n = Object.values(not).reduce((a, k) => a + k, 0), why = { big: "over " + M.fileMax / 1048576 + " MB", long: "a text over 5 MB can’t be checked for keys", many: "more than " + M.filesPer + " at once", full: "the team’s space for files is full", gone: "could not be read" };
    return { files, ...(n ? { left: (n === 1 ? "A file" : n + " files") + " did not come along (" + Object.keys(why).filter((k) => not[k]).map((k) => why[k]).join(", ") + ")." } : {}) };
  }
  uncarry(files) { for (const f of files) this.sql.exec("DELETE FROM files WHERE id = ? AND msg = ''", f.id); this.drop(files.map((f) => fileKey(this.team, f.id))); }
  /** An ask, a step further. What asks others (the team, Coder's API) is between turns: the room goes on meanwhile, so what may have changed is looked at again. */
  async job(j) {
    // (Put off first: a run that is lost is tried again, and the same `mid` never starts it twice.)
    this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + 120_000, j.id);
    const there = () => !!this.one("SELECT 1 FROM jobs WHERE id = ?", j.id), next = (ms) => this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + ms, j.id);
    const end = (state, text, more = {}, with_ = {}) => this.bubble(j.id, { state, needs: "", ...more }, text, with_);
    // (One that is answered already keeps its answer: nothing more comes.)
    const fail = (why) => (j.stage === "coder" ? this.follow(j) : end("failed", "", { error: why }));
    /** A turn of it, unless its message was deleted: then the ask is over. */
    const step = (fn) => this.turn(async () => { await this.unlock(); if (!there()) return null; const g = this.mine(j.ask, j.uid); if (!g || g.m.deleted) { await fail(g ? "The message was deleted." : "You left this chat."); return null; } return fn(g); });
    if (!(await step(() => true))) return;
    let person;
    try { person = await memberNow(this.env, this.team, { uid: j.uid }); const w = mayWrite(person); if (w) throw w; } catch (e) { if (e instanceof PlaceStop) return this.turn(() => fail(PLACE_WORDS[e.why])); throw e; }
    const who = { id: person.place, email: person.email, person: person.uid, place: person }, b = this.env.CODER_BUCKET, age = Date.now() - j.at, old = age > M.askMs;
    if (j.stage === "send") {
      const go = await step(async ({ m, s }) => {
        // (One at a time to one Mate, in the order they were asked: two that reach it together get one answer between them.)
        if (this.one("SELECT 1 FROM jobs WHERE ai = ? AND id <> ? AND (stage = 'look' OR (stage = 'send' AND rowid < (SELECT rowid FROM jobs WHERE id = ?)))", j.ai, j.id, j.id)) { if (old) await fail(BUSY); else { next(15_000); await this.bubble(j.id, { state: "wait" }); } return null; }
        const along = await this.chain(m, s, j.ai), text = askText((await this.read(m)).text, along, { chat: s.kind === "dm" ? "between two people" : await this.chatName(this.one(PRESENT, m.chat), j.uid), n: j.id, name: await this.or("", () => this.words(j.name, AT.job(j, "name"), j.at)) });
        const files = await Promise.all(this.rows("SELECT * FROM files WHERE msg = ?", m.id).map(async (f) => ({ f, x: await this.about(f) }))), sent = await this.seal.text(text.slice(0, 4000), AT.job(j, "sent"));
        // (What is sent is kept first: it is how its answer is told from the rest of that chat.)
        this.sql.exec("UPDATE jobs SET sent = ? WHERE id = ?", sent, j.id);
        return { text, along, kind: s.kind, files: files.filter((y) => y.x) };
      });
      if (!go) return;
      const r = await sendAsk(b, this.coder, who, { ai: j.ai, text: go.text, mid: "team-" + j.id, n: go.along.length ? j.id : "", private: go.kind !== "all", files: go.files.map(({ f, x }) => ({ name: x.name, bytes: () => this.bytesOf(f) })) })
        .catch((e) => { if (e instanceof SealStop) return { error: "A file with that message can’t be read. What was kept of it is damaged." }; throw e; });
      const gone = await this.turn(async () => {
        if (!there()) return true; // (its message was deleted meanwhile)
        if (r.error) return void (await fail(r.error));
        if (r.wait && old) return void (await fail(BUSY));
        if (r.wait) next(15_000);
        else this.sql.exec("UPDATE jobs SET stage = 'look', turn = ?, since = ?, next = ? WHERE id = ?", r.turn, r.from, Date.now() + 5000, j.id);
        await this.bubble(j.id, { state: r.wait || !r.turn ? "wait" : "working" });
      });
      if (gone && r.turn !== undefined) await stopAsk(b, this.coder, who, { ai: j.ai, mid: "team-" + j.id, turn: r.turn, from: r.from, sent: go.text.slice(0, 4000) });
      return;
    }
    if (j.stage === "coder") {
      const had = parse(j.more), r = await lookLater(b, this.coder, who, { ai: j.ai, turns: had.turns || [], chats: had.chats || [], got: had.got || [] }), made = [];
      for (const x of r.ready) made.push(x.state === "failed" ? { state: "failed", error: x.text, pages: x.pages } : { state: "done", text: x.text, pages: x.pages, ...(x.more ? { more: true } : {}), ...(await this.carry(j, who, x.files)) });
      for (const error of new Set(r.ended)) made.push({ state: "failed", error });
      const chats = [...new Set([...r.chats, ...r.ready.flatMap((x) => x.handed)])], on = chats.length && !old, ins = r.ready.map((x) => x.in);
      if (chats.length && old) made.push({ state: "failed", error: "Coder is still not done after a day. Open it to see where it stands." });
      return this.turn(async () => {
        const g = there() && this.mine(j.ask, j.uid);
        if (!g || g.m.deleted) { this.uncarry(made.flatMap((x) => x.files || [])); return there() ? this.follow(j) : undefined; }
        await this.follow(j, { coder: on ? r.state && r.state !== "elsewhere" ? r.state : "working" : old && chats.length ? "" : r.state, kind: r.kind, made, more: on ? { turns: [...(had.turns || []), ...ins], got: [...(had.got || []), ...ins], chats } : null });
      });
    }
    const sent = await this.turn(() => this.or(null, () => this.words(j.sent, AT.job(j, "sent"), j.at)));
    if (sent === null) return this.turn(() => fail(BAD));
    const s = await lookAsk(b, this.coder, who, { ai: j.ai, mid: "team-" + j.id, turn: j.turn, from: j.since, sent });
    const came = s.state === "done" ? await this.carry(j, who, s.files) : { files: [] }, after = s.handed && s.handed.length ? { more: { turns: [s.turn], got: [], chats: s.handed } } : {}, coder = after.more ? { coder: "working" } : {};
    await this.turn(async () => {
      if (!there()) return this.uncarry(came.files);
      if (s.state === "done") return end("done", s.text, { pages: s.pages, ...(s.more ? { more: true } : {}), ...(s.elsewhere ? { elsewhere: true } : {}), ...(came.left ? { left: came.left } : {}), ...coder }, { files: came.files, ...after });
      if (s.state === "failed") return end("failed", "", { error: s.text, ...coder }, after);
      if (old) return fail("It is still not done after a day. Open it to see where it stands.");
      next(this.pace(j));
      await this.bubble(j.id, { state: s.state, needs: s.state === "needs" ? String(s.kind || "answer") : "" });
    });
  }
  /** A file's own bytes, opened; null when it is not there. */
  async bytesOf(f) {
    const o = await this.env.CODER_BUCKET.get(fileKey(this.team, f.id)); if (!o) return null;
    return f.name.startsWith(MARK) ? openFile(this.seal, o.body, { size: f.size, at: AT.file(f, "bytes") }) : o.arrayBuffer();
  }
  /** The messages an ask replies to, oldest first, up the line of replies back to the first (or to that person's own answer from `ai`, which that chat has): only this chat's, and only what this person can see. */
  async chain(m, s, ai = "") {
    const out = [];
    for (let at = m.reply, i = 0; at && i < M.chain; i++) {
      const q = this.one("SELECT * FROM msgs WHERE id = ? AND chat = ? AND n > ?", at, m.chat, s.since); if (!q) break;
      const { text, e } = await this.read(q);
      if (ai && e.ai && q.uid === m.uid && e.ai.chat === ai) break;
      if (!q.deleted) out.push({ name: e.ai ? e.ai.name + " (" + this.named(q.uid) + "'s Mate)" : this.named(q.uid), text: [text, ...(e.files || []).map((f) => "[file: " + f.name + "]"), ...(e.share ? ["[shared a chat: " + e.share.title + "]"] : [])].filter(Boolean).join("\n") });
      at = q.reply;
    }
    return out.reverse();
  }
  /** Teammates' Mates that have answered in a chat, as this person sees it: { name, uid }. */
  async others(chat, uid, since) { return (await Promise.all(this.rows("SELECT * FROM msgs WHERE chat = ? AND kind = 'ai' AND uid <> ? AND n > ? AND deleted = 0 ORDER BY n DESC LIMIT 200", chat, uid, since).map(async (x) => ({ uid: x.uid, name: ((await this.read(x)).e.ai || {}).name })))).filter((x) => x.name); }
  async stops(me, jobs) { try { const p = await memberNow(this.env, this.team, { uid: me.uid }); for (const j of jobs) await stopAsk(this.env.CODER_BUCKET, this.coder, { id: p.place, email: p.email, person: p.uid, place: p }, { ai: j.ai, mid: "team-" + j.id, turn: j.turn, from: j.since, sent: await this.words(j.sent, AT.job(j, "sent"), j.at) }); } catch { /* it ends by itself */ } }
}

const OPS = {}, op = (name, fn, o = {}) => { OPS[name] = Object.assign(fn, o); };

op("start", async function (me) { return { ok: true, ...(await this.everything(me.uid)) }; }, { rate: "look" });
op("changes", async function (me, { since }) { return Number(since) === this.get("rev", 0) ? { ok: true, rev: Number(since), same: true, here: [...this.hereNow()] } : { ok: true, ...(await this.since(me.uid, since)) }; }, { rate: "look" });
op("ticket", function (me) {
  const t = id("t") + id("k"), now = Date.now();
  for (const [k, v] of this.tickets) if (now - v.at > 60_000) this.tickets.delete(k);
  this.tickets.set(t, { uid: me.uid, at: now });
  return { ok: true, ticket: t };
}, { rate: "ticket" });
/** A chat's messages: the last ones, those before a number, or those around one that was found. */
op("chat", async function (me, { chat, before, around, after }) {
  const s = this.seat(chat, me.uid); if (!s) return no("gone");
  // (On from a place far back, a page at a time, as far as `cut` says that there is more.)
  if (Number(after) > 0) { const l = this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n LIMIT ?", chat, Math.max(s.since, Number(after)), M.page + 1); return { ok: true, rev: this.get("rev", 0), msgs: await Promise.all(l.slice(0, M.page).map((m) => this.look(m, me.uid, s.since))), ...(l.length > M.page ? { cut: true } : {}) }; }
  const at = around ? this.mine(around, me.uid) : null; if (around && (!at || at.m.chat !== chat)) return no("gone");
  const upTo = at ? at.m.n + 1 : Number(before) > 0 ? Number(before) : Number.MAX_SAFE_INTEGER;
  const up = this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? AND n < ? ORDER BY n DESC LIMIT ?", chat, s.since, upTo, M.page + 1), down = at ? this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n LIMIT ?", chat, at.m.n, M.behind + 1) : [];
  // (Too far back to show everything after it: the page asks on from the last of these, `after`.)
  return { ok: true, rev: this.get("rev", 0), msgs: await Promise.all([...up.slice(0, M.page).reverse(), ...down.slice(0, M.behind)].map((m) => this.look(m, me.uid, s.since))), more: up.length > M.page, ...(down.length > M.behind ? { cut: true } : {}) };
}, { rate: "look" });

op("send", async function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone");
  if (!/^[\w-]{8,64}$/.test(String(b.nonce || ""))) return no("bad");
  const nonce = me.uid + " " + b.nonce, had = this.one("SELECT * FROM msgs WHERE nonce = ?", nonce);
  if (had) return had.chat === b.chat ? { ok: true, m: await this.look(had, me.uid, s.since), again: true } : no("bad");
  if (this.slow(me.uid, "send")) return no("slow");
  if (b.text != null && typeof b.text !== "string") return no("bad");
  if (b.text && b.text.length > M.textMax * 2) return no("big");
  const text = cleanText(b.text), ids = Array.isArray(b.files) ? [...new Set(b.files.filter((x) => typeof x === "string"))] : [], share = b.share && typeof b.share === "object" ? b.share : null;
  if (text.length > M.textMax) return no("big");
  if (ids.length > M.filesPer) return no("files");
  if (!text && !ids.length && !share) return no("empty");
  const seats = this.inside(b.chat), first = !this.one("SELECT 1 FROM msgs WHERE chat = ?", b.chat);
  if (s.kind === "dm" && !seats.some((x) => x.uid !== me.uid && this.person(x.uid))) return no("left");
  const files = ids.map((x) => this.one("SELECT * FROM files WHERE id = ? AND chat = ? AND uid = ? AND msg = ''", x, b.chat, me.uid));
  if (files.some((x) => !x)) return no("file");
  const about = await Promise.all(files.map((f) => this.about(f))); if (about.some((x) => !x)) return no("file");
  let to = null;
  if (b.reply) { to = this.mine(b.reply, me.uid); if (!to || to.m.chat !== b.chat || to.m.kind === "note") return no("reply"); }
  // (`own`: the writer's Mates, looked up by this server; `mates`: which of them they picked from the list.)
  const { call: asks, quiet } = share ? { call: [], quiet: [] } : called(text, { own: b.own || [], picked: Array.isArray(b.mates) ? b.mates : [], people: seats.map((x) => this.named(x.uid)), others: text.includes("@") ? await this.others(b.chat, me.uid, s.since) : [] });
  if (asks.length && this.slow(me.uid, "ask")) return no("asks");
  // (All of it sealed first, then put in as one.)
  const one = await this.made(b.chat, me.uid, share ? "share" : "text", text, { nonce: String(b.nonce), ...(files.length ? { files: files.map((f, i) => ({ id: f.id, name: about[i].name, type: about[i].type, size: f.size, ...(about[i].w ? { w: about[i].w, h: about[i].h } : {}) })) } : {}), ...(share ? { share: { id: share.id, kind: share.kind, title: share.title } } : {}) });
  const calls = await Promise.all(asks.map(async (mate) => { const x = await this.made(b.chat, me.uid, "ai", "", { ai: { name: mate.name, shape: mate.shape, ...(mate.tint ? { tint: mate.tint } : {}), state: "working", chat: mate.id } }); return { x, ai: mate.id, name: await this.seal.text(mate.name, AT.job(x, "name")) }; }));
  // (Whose list changes with it: a first message brings the chat to both, on every device, the writer's others too; and one that was put away comes back.)
  const news = new Set(first && s.kind === "dm" ? seats.map((x) => x.uid) : []);
  const { m, ais } = this.whole(() => {
    const m = this.put(one, to ? to.m.id : "", nonce);
    for (const f of files) this.sql.exec("UPDATE files SET msg = ? WHERE id = ?", m.id, f.id);
    const ais = calls.map((c) => {
      const x = this.put(c.x, m.id), now = Date.now();
      this.sql.exec("INSERT INTO jobs (id, ask, chat, uid, stage, ai, name, at, next) VALUES (?, ?, ?, ?, 'send', ?, ?, ?, ?)", x.id, m.id, b.chat, me.uid, c.ai, c.name, now, now);
      return x;
    });
    this.sql.exec("UPDATE inchat SET seen = ? WHERE chat = ? AND uid = ?", this.get("n", 0), b.chat, me.uid);
    for (const u of this.back(b.chat, me.uid)) news.add(u);
    return { m, ais };
  });
  if (news.size) await this.lists([...news]);
  if (ais.length) this.arm();
  await this.out(m.id, await this.tell(m, seats, this.namedIn(text, seats, asks), to ? to.m.uid : ""));
  for (const x of ais) await this.out(x.id);
  return { ok: true, m: await this.look(m, me.uid, s.since), ...(ais.length ? { ais: await Promise.all(ais.map((x) => this.look(x, me.uid, s.since))) } : {}), ...(quiet.length ? { quiet } : {}) };
}, { writes: true });
op("edit", async function (me, { id: mid, text: t, ver }) {
  const g = this.mine(mid, me.uid); if (!g) return no("gone");
  if (t != null && typeof t !== "string") return no("bad");
  const { m, s } = g, text = cleanText(t);
  if (m.uid !== me.uid || !["text", "share"].includes(m.kind) || m.deleted) return no("role");
  if (text.length > M.textMax) return no("big");
  const was = await this.read(m); if (was.bad) return no("broken");
  if (!text && !was.e.files && m.kind !== "share") return no("empty");
  if (Number(ver) !== m.ver) return no("ver", { m: await this.look(m, me.uid, s.since) });
  if (text !== was.text) {
    // (The bubbles that quote it have the new words too.)
    const x = await this.sealed(m, text, was.e), quotes = this.rows("SELECT id FROM msgs WHERE chat = ? AND reply = ? AND deleted = 0", m.chat, m.id);
    this.whole(() => { this.alter(m, { ...x, edited: Date.now() }); for (const q of quotes) this.sql.exec("UPDATE msgs SET rev = ? WHERE id = ?", this.up("rev"), q.id); });
    for (const q of [m, ...quotes]) await this.out(q.id);
  }
  return { ok: true, m: await this.look(this.msg(m.id), me.uid, s.since) };
}, { writes: true, rate: "change" });
/** Deleted for everybody: its words, files, reactions and shared copy go; that there was one stays. An ask that is not over stops. */
op("delete", async function (me, { id: mid }) {
  const g = this.mine(mid, me.uid); if (!g) return no("gone");
  if (g.m.uid !== me.uid || g.m.kind === "note") return no("role");
  const all = [g.m, ...this.rows("SELECT m.* FROM msgs m JOIN jobs j ON j.id = m.id WHERE j.ask = ? AND j.stage <> 'coder'", mid)].filter((m) => !m.deleted), keys = [], stop = [];
  // (The bubbles that quote it lose its words too.)
  const quotes = this.rows("SELECT id FROM msgs WHERE chat = ? AND reply = ? AND deleted = 0", g.m.chat, mid).filter((x) => !all.some((m) => m.id === x.id));
  this.whole(() => { for (const m of all) {
    const e = shareRef(m), j = this.one("SELECT * FROM jobs WHERE id = ?", m.id);
    for (const f of this.rows("SELECT id FROM files WHERE msg = ?", m.id)) keys.push(fileKey(this.team, f.id));
    if (e) keys.push(shareKey(this.team, e.id));
    if (j && j.ai && j.stage === "look") stop.push(j);
    this.sql.exec("DELETE FROM files WHERE msg = ?", m.id); this.sql.exec("DELETE FROM reacts WHERE msg = ?", m.id); this.closed(m.id);
    this.alter(m, { text: "", extra: "{}", deleted: 1 });
  } this.sql.exec("UPDATE jobs SET next = 0 WHERE ask = ?", mid); for (const x of quotes) this.sql.exec("UPDATE msgs SET rev = ? WHERE id = ?", this.up("rev"), x.id); });
  this.drop(keys);
  this.arm();
  for (const m of [...all, ...quotes]) await this.out(m.id);
  if (stop.length) this.state.waitUntil(this.stops(me, stop));
  return { ok: true };
}, { rate: "change" });
op("react", async function (me, { id: mid, emoji, on }) {
  const g = this.mine(mid, me.uid); if (!g || g.m.deleted || g.m.kind === "note") return no("gone");
  if (typeof emoji !== "string" || !EMOJI.test(emoji) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(emoji)) return no("bad");
  const l = await this.faces(g.m), mine = l.filter((x) => x.uid === me.uid && x.emoji === emoji), put = on && !mine.length ? await this.seal.text(emoji, AT.react(g.m, me.uid)) : "";
  if (put && new Set(l.map((x) => x.emoji)).size >= 12 && !l.some((x) => x.emoji === emoji)) return no("many");
  this.whole(() => {
    if (put) this.sql.exec("INSERT INTO reacts (msg, uid, emoji, at) VALUES (?, ?, ?, ?)", mid, me.uid, put, Date.now());
    if (!on) for (const x of mine) this.sql.exec("DELETE FROM reacts WHERE msg = ? AND uid = ? AND emoji = ?", mid, me.uid, x.kept);
    this.sql.exec("UPDATE msgs SET rev = ? WHERE id = ?", this.up("rev"), mid);
  });
  await this.out(mid);
  return { ok: true, m: await this.look(this.msg(mid), me.uid, g.s.since) };
}, { writes: true, rate: "react" });
op("read", function (me, { chat, n }) {
  const s = this.seat(chat, me.uid); if (!s) return no("gone");
  const to = Math.min(this.one("SELECT max(n) AS n FROM msgs WHERE chat = ?", chat).n || 0, Math.floor(Number(n)) || 0);
  if (to <= s.seen) return { ok: true, n: s.seen };
  this.sql.exec("UPDATE inchat SET seen = ? WHERE chat = ? AND uid = ?", to, chat, me.uid);
  const rev = this.up("rev");
  for (const p of this.inside(chat)) this.say(p.uid, { t: "read", rev, chat, uid: me.uid, n: to });
  return { ok: true, n: to };
}, { rate: "look" });
/**
 * WORDS IN ONE'S CHATS, the newest first. What is kept is sealed, so a search opens the messages one after the other: 200 at a time, and at most
 * FIND of them, or some 8 MB, for one question. `next`: where to go on from, when there is `more`.
 */
const FIND = 10_000, FIND_PART = 200, FIND_SIZE = 8e6;
op("find", async function (me, { q, before }) {
  const w = cleanText(q).toLowerCase().slice(0, 100), hits = []; if (w.length < 2) return { ok: true, found: [] };
  let at = Number(before) || Number.MAX_SAFE_INTEGER, more = true;
  for (let seen = 0, size = 0; more && hits.length < 30 && seen < FIND && size < FIND_SIZE; seen += FIND_PART) {
    // (CROSS JOIN: from the newest message down, so that each part reads only its own.)
    const l = this.rows("SELECT m.id, m.n, m.chat, m.uid, m.kind, m.at, m.text FROM msgs m CROSS JOIN inchat i ON i.chat = m.chat AND i.uid = ? WHERE i.out = 0 AND m.n > i.since AND m.n < ? AND m.deleted = 0 AND m.kind <> 'note' ORDER BY m.n DESC LIMIT ?", me.uid, at, FIND_PART);
    const t = await Promise.all(l.map((m) => this.or("", async () => (m.text.startsWith(MARK) ? this.seal.words(m.text, AT.msg(m, "text")) : this.words(m.text, null, m.at)))));
    more = l.length === FIND_PART; size += l.reduce((n, m) => n + m.text.length, 0);
    for (const [i, m] of l.entries()) { at = m.n; if (t[i].toLowerCase().includes(w)) hits.push(m.id); if (hits.length === 30) { more = more || i < l.length - 1; break; } }
    await new Promise((ok) => setTimeout(ok, 0)); // (messages go in and out between two parts)
  }
  // (As they are now, and only if they are still this person's to see.)
  return this.turn(async () => { const l = hits.map((x) => this.mine(x, me.uid)).filter((g) => g && !g.m.deleted); return { ok: true, found: await Promise.all(l.map((g) => this.look(g.m, me.uid, g.s.since))), more, ...(more ? { next: at } : {}) }; });
}, { rate: "find", apart: true });

op("dm", async function (me, { uid }) {
  if (typeof uid !== "string") return no("gone");
  if (uid === me.uid) return no("bad");
  const pair = [me.uid, uid].sort().join(" "), had = this.one("SELECT id FROM chats WHERE pair = ?", pair);
  // (One nobody has written in yet is shown only to whoever opened it: `by`, or "" when both have.)
  if (had) { if (!this.one("SELECT 1 FROM msgs WHERE chat = ?", had.id)) this.sql.exec("UPDATE chats SET by = CASE WHEN by = ? THEN by ELSE '' END WHERE id = ?", me.uid, had.id); return { ok: true, id: had.id, chat: await this.chatFor(had.id, me.uid) }; }
  if (!this.person(uid)) return no("gone");
  const c = id("c");
  this.whole(() => { this.sql.exec("INSERT INTO chats (id, kind, name, by, at, pair) VALUES (?, 'dm', '', ?, ?, ?)", c, me.uid, Date.now(), pair); for (const u of [me.uid, uid]) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, 0, 0)", c, u); this.up("rev"); });
  return { ok: true, id: c, chat: await this.chatFor(c, me.uid) };
}, { writes: true, rate: "change" });
const peopleOf = (room, me, l) => { const u = [...new Set((Array.isArray(l) ? l : []).filter((x) => typeof x === "string" && x !== me.uid))].slice(0, 200); return u.every((x) => room.person(x)) ? u : null; };
op("group", async function (me, b) {
  // (Sent again after a lost answer, by the sender's own number: the group that was made then, never a second one.)
  if (b.nonce !== undefined && !/^[\w-]{8,64}$/.test(String(b.nonce))) return no("bad");
  const nonce = b.nonce === undefined ? null : me.uid + " group:" + b.nonce, had = nonce && this.one("SELECT chat FROM msgs WHERE nonce = ?", nonce);
  if (had) return this.seat(had.chat, me.uid) ? { ok: true, id: had.chat, chat: await this.chatFor(had.chat, me.uid), again: true } : no("gone");
  const name = cleanGroup(b.name), people = peopleOf(this, me, b.people);
  if (!people) return no("gone");
  if (!people.length) return no("alone");
  if (this.one("SELECT count(*) AS k FROM chats WHERE kind = 'group'").k >= M.groups) return no("groups");
  const c = id("c"), kept = await this.seal.text(name, AT.chat(c)), made = await this.note(c, me.uid, "made", name ? { name } : {});
  this.whole(() => { this.sql.exec("INSERT INTO chats (id, kind, name, by, at) VALUES (?, 'group', ?, ?, ?)", c, kept, me.uid, Date.now()); for (const u of [me.uid, ...people]) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, 0, 0)", c, u); this.put(made, "", nonce); });
  await this.lists([me.uid, ...people]);
  return { ok: true, id: c, chat: await this.chatFor(c, me.uid) };
}, { writes: true, rate: "group" });
/** A group's name and picture. Two people at once: the second is told, and sees what it is now. */
op("set", async function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone");
  if (b.placed === true) this.turns.delete(b.chat); // (its picture's bytes are there: what it is now was asked just before)
  else if (Number(b.ver) !== s.ver) return no("ver", { chat: await this.chatFor(b.chat, me.uid) });
  if (s.kind !== "group") return no("role");
  const was = await this.givenName(this.one(PRESENT, b.chat)), name = b.name === undefined ? was : cleanGroup(b.name);
  if (!name && was) return no("name");
  const kept = name === was ? null : await this.seal.text(name, AT.chat(b.chat)), rows = [];
  if (kept) rows.push(await this.note(b.chat, me.uid, "named", { name }));
  if (b.pic !== undefined) rows.push(await this.note(b.chat, me.uid, "pic"));
  this.whole(() => {
    this.sql.exec("UPDATE chats SET name = coalesce(?, name), ver = ver + 1 WHERE id = ?", kept, b.chat);
    if (b.pic !== undefined) this.sql.exec("UPDATE chats SET pic = ? WHERE id = ?", b.pic ? Date.now() : 0, b.chat);
    for (const m of rows) this.put(m);
    this.up("rev");
  });
  for (const m of rows) await this.out(m.id);
  await this.lists(this.inside(b.chat).map((p) => p.uid));
  return { ok: true, chat: await this.chatFor(b.chat, me.uid) };
}, { writes: true, rate: "change" });
op("add", async function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone"); if (s.kind !== "group") return no("role");
  const people = peopleOf(this, me, b.people), into = new Set(this.inside(b.chat).map((p) => p.uid)); if (!people) return no("gone");
  const add = people.filter((u) => !into.has(u));
  if (add.length) {
    // (What was written before they came stays between those who were there.)
    const m = await this.note(b.chat, me.uid, "added", { who: add });
    this.whole(() => { const n = this.get("n", 0); for (const u of add) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, ?, ?) ON CONFLICT (chat, uid) DO UPDATE SET out = 0, since = excluded.since, seen = excluded.seen, archived = 0, notify = ''", b.chat, u, n, n); this.sql.exec("UPDATE chats SET ver = ver + 1 WHERE id = ?", b.chat); this.put(m); });
    await this.lists(this.inside(b.chat).map((p) => p.uid)); await this.out(m.id);
  }
  return { ok: true, chat: await this.chatFor(b.chat, me.uid) };
}, { writes: true, rate: "change" });
/** Somebody out of a group: themselves, or by whoever made it, or by the team's Owner if they are in it. */
op("out", async function (me, b) {
  const s = this.seat(b.chat, me.uid), self = b.uid === me.uid; if (!s) return no("gone");
  if (s.kind !== "group" || (!self && s.by !== me.uid && me.role !== "owner")) return no("role");
  if (!this.seat(b.chat, b.uid)) return no("gone");
  let keys = [], m = await this.note(b.chat, me.uid, self ? "left" : "removed", self ? {} : { who: [b.uid] });
  this.whole(() => {
    this.sql.exec("UPDATE inchat SET out = 1 WHERE chat = ? AND uid = ?", b.chat, b.uid);
    this.sql.exec("UPDATE jobs SET next = 0 WHERE chat = ? AND uid = ?", b.chat, b.uid);
    const left = this.inside(b.chat);
    // (The last one out: nobody can ever read it again, so it goes.)
    if (!left.length) {
      keys = [...this.rows("SELECT id FROM files WHERE chat = ?", b.chat).map((f) => fileKey(this.team, f.id)), ...this.rows("SELECT extra FROM msgs WHERE chat = ? AND kind = 'share'", b.chat).map(shareRef).filter(Boolean).map((x) => shareKey(this.team, x.id)), picKey(this.team, b.chat)];
      this.sql.exec("DELETE FROM reacts WHERE msg IN (SELECT id FROM msgs WHERE chat = ?)", b.chat);
      for (const t of ["msgs", "files", "inchat", "jobs"]) this.sql.exec("DELETE FROM " + t + " WHERE chat = ?", b.chat);
      this.sql.exec("DELETE FROM chats WHERE id = ?", b.chat); this.up("rev"); m = null; return;
    }
    if (s.by === b.uid) this.sql.exec("UPDATE chats SET by = ? WHERE id = ?", left[0].uid, b.chat);
    this.sql.exec("UPDATE chats SET ver = ver + 1 WHERE id = ?", b.chat);
    this.put(m);
  });
  this.drop(keys); this.arm();
  await this.lists([b.uid, ...this.inside(b.chat).map((p) => p.uid)]); if (m) await this.out(m.id);
  return { ok: true };
}, { rate: "change" });
/** A person's own: quiet hours, and for a chat what they are told of and whether it is put away. */
op("own", async function (me, b) {
  // (An hour that is none is said, and nothing is changed. One that is not sent stays as it was.)
  if (b.quiet !== undefined && ["from", "to"].some((k) => b.quiet && b.quiet[k] !== undefined && !HM.test(b.quiet[k]))) return no("hour");
  if (b.chat !== undefined) {
    if (!this.seat(b.chat, me.uid)) return no("gone");
    if (b.notify !== undefined && !["all", "me", "off"].includes(b.notify)) return no("bad");
    if (b.archived !== undefined) this.sql.exec("UPDATE inchat SET archived = ? WHERE chat = ? AND uid = ?", b.archived === true ? 1 : 0, b.chat, me.uid);
    if (b.notify !== undefined) this.sql.exec("UPDATE inchat SET notify = ? WHERE chat = ? AND uid = ?", b.notify, b.chat, me.uid);
  }
  if (b.quiet !== undefined) this.sql.exec("UPDATE people SET quiet = ? WHERE uid = ?", JSON.stringify(cleanQuiet({ ...parse(me.quiet), ...b.quiet })), me.uid);
  this.up("rev"); await this.lists([me.uid]);
  return { ok: true, ...(await this.everything(me.uid)) };
}, { rate: "change" });

// Files: an id (`mayread`: the Worker seals the bytes to it), a place kept, then their bytes (the Worker puts them), then a message names them.
op("filenew", async function (me, b) {
  const s = this.seat(b.chat, me.uid), name = attachName(b.name) || "file", size = Math.floor(Number(b.size)) || 0, px = (v) => Math.min(20000, Math.max(0, Math.floor(Number(v)) || 0)); if (!s) return no("gone");
  if (!/^f[0-9a-f]{20}$/.test(String(b.id)) || this.one("SELECT 1 FROM files WHERE id = ?", b.id)) return no("bad");
  if (size < 1) return no("nofile");
  if (size > M.fileMax) return no("bigfile");
  if (this.one("SELECT coalesce(sum(size), 0) AS k FROM files").k + size > M.teamBytes) return no("full");
  const f = { id: b.id, name, size, type: String(b.type || ""), w: px(b.w), h: px(b.h) };
  this.sql.exec("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES (?, ?, ?, '', ?, '', ?, 0, 0, ?)", f.id, b.chat, me.uid, await this.seal.text(JSON.stringify({ name, type: f.type, w: f.w, h: f.h }), AT.file({ id: f.id, chat: b.chat, uid: me.uid }, "about")), f.size, Date.now());
  return { ok: true, file: f };
}, { writes: true, rate: "file" });
op("fileout", function (me, { id: f }) { const x = this.one("SELECT * FROM files WHERE id = ? AND uid = ? AND msg = ''", String(f), me.uid); if (!x) return no("gone"); this.sql.exec("DELETE FROM files WHERE id = ?", x.id); this.drop([fileKey(this.team, x.id)]); return { ok: true }; });
op("file", async function (me, { id: f }) {
  const x = this.one("SELECT * FROM files WHERE id = ?", String(f || ""));
  if (!x || (x.msg ? !this.mine(x.msg, me.uid) : x.uid !== me.uid || !this.seat(x.chat, me.uid))) return no("gone");
  const a = await this.about(x); if (!a) return no("broken");
  return { ok: true, name: a.name, type: a.type, size: x.size, chat: x.chat, uid: x.uid, plain: !x.name.startsWith(MARK) };
}, { rate: "bytes" });
op("pic", function (me, { chat }) { const c = this.seat(chat, me.uid) && this.one(PRESENT, chat); return c && c.pic ? { ok: true, plain: c.pic <= this.old } : no("gone"); }, { rate: "bytes" });
op("sharing", function (me, { chat }) { return this.seat(chat, me.uid) ? { ok: true, id: id("s") } : no("gone"); }, { writes: true, rate: "share" });
op("mayread", function (me, { chat }) { return this.seat(chat, me.uid) ? { ok: true, id: id("f") } : no("gone"); }, { writes: true });
// (Asked before a picture's bytes are put over the one that is there: somebody who would be told that it changed meanwhile puts nothing. The
// turn is held for whoever asked till they are done, or half a minute.)
op("mayset", async function (me, { chat, ver }) {
  const s = this.seat(chat, me.uid); if (!s) return no("gone"); if (s.kind !== "group") return no("role");
  const t = this.turns.get(chat), now = Date.now();
  if (Number(ver) !== s.ver || (t && t.until > now)) return no("ver", { chat: await this.chatFor(chat, me.uid) });
  this.turns.set(chat, { uid: me.uid, until: now + 30_000 });
  return { ok: true };
}, { writes: true, rate: "change" });
op("shared", function (me, { id: x }) {
  for (const m of this.rows("SELECT m.* FROM inchat i JOIN msgs m ON m.chat = i.chat AND m.n > i.since WHERE i.uid = ? AND i.out = 0 AND m.kind = 'share' AND m.deleted = 0 AND instr(m.extra, ?) > 0", me.uid, String(x || "-"))) { const e = shareRef(m); if (e && e.id === x && !e.off) return { ok: true, by: this.named(m.uid), at: m.at, chat: m.chat, plain: m.at <= this.old }; }
  return no("gone");
}, { rate: "look" });
op("unshare", async function (me, { id: mid }) {
  const g = this.mine(mid, me.uid), e = g && shareRef(g.m); if (!e) return no("gone"); if (g.m.uid !== me.uid) return no("role");
  if (!e.off) { this.whole(() => this.alter(g.m, { extra: shareOff(g.m) })); this.drop([shareKey(this.team, e.id)]); await this.out(mid); }
  return { ok: true };
}, { rate: "change" });

// ── A TEAMMATE'S SEAT, READ ONLY (src/team-view.mjs) ── The team has just said that `me` may look at `uid`'s Messages since `from`, and which people's
// private chats with them stay shut (`hide`: for a Premium reader, those they may not open themselves). Nothing is marked, sent or said
// to anybody. What a look shows is what a third person in that chat would be shown: never the asker's own part of a Mate's answer.
/** A chat of theirs as the reader may see it: their seat in it, with `since` moved up to `from`; or null. */
function lookedAt(room, me, { uid, from, hide }, chat) {
  const s = uid !== me.uid && Number(from) > 0 && room.person(uid) && room.seat(chat, uid); if (!s) return null;
  if (s.kind !== "all" && Array.isArray(hide) && hide.length && !room.seat(chat, me.uid) && room.rows("SELECT uid FROM inchat WHERE chat = ?", chat).some((p) => hide.includes(p.uid))) return null;
  return { ...s, since: Math.max(s.since, room.one("SELECT max(n) AS n FROM msgs WHERE chat = ? AND at < ?", chat, Number(from)).n || 0) };
}
op("seat.chats", async function (me, a) {
  const out = [];
  for (const c of this.rows("SELECT chat FROM inchat WHERE uid = ? AND out = 0", String(a.uid || ""))) {
    const s = lookedAt(this, me, a, c.chat), last = s && this.one("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n DESC LIMIT 1", c.chat, s.since); if (!s || (!last && s.kind !== "all")) continue;
    const row = this.one(PRESENT, c.chat);
    out.push({ id: c.chat, kind: s.kind, name: s.kind === "dm" ? this.named(row.pair.split(" ").find((u) => u !== a.uid)) : await this.chatName(row, a.uid), last: last ? await this.look(last, "", s.since) : null });
  }
  return { ok: true, chats: out.sort((x, y) => (y.last ? y.last.n : 0) - (x.last ? x.last.n : 0)), people: this.people().map(({ uid, name, pic, in: here }) => ({ uid, name, pic, in: here })) };
}, { rate: "look" });
op("seat.chat", async function (me, a) {
  const s = lookedAt(this, me, a, a.chat); if (!s) return no("gone");
  const l = this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? AND n < ? ORDER BY n DESC LIMIT ?", a.chat, s.since, Number(a.before) > 0 ? Number(a.before) : Number.MAX_SAFE_INTEGER, M.page + 1);
  return { ok: true, msgs: await Promise.all(l.slice(0, M.page).reverse().map((m) => this.look(m, "", s.since))), more: l.length > M.page };
}, { rate: "look" });
op("seat.file", async function (me, a) {
  const x = this.one("SELECT * FROM files WHERE id = ? AND msg <> ''", String(a.id || "")), m = x && this.msg(x.msg), s = m && lookedAt(this, me, a, m.chat);
  if (!s || m.deleted || m.n <= s.since) return no("gone");
  const f = await this.about(x); if (!f) return no("broken");
  return { ok: true, name: f.name, type: f.type, size: x.size, chat: x.chat, uid: x.uid, plain: !x.name.startsWith(MARK) };
}, { rate: "bytes" });

/** A Mate at work, stopped by its person. */
op("halt", async function (me, { id: mid }) {
  const g = this.mine(mid, me.uid), j = this.one("SELECT * FROM jobs WHERE id = ? AND uid = ?", String(mid), me.uid); if (!g || !j || j.stage === "coder") return no("gone");
  await this.bubble(j.id, { state: "failed", needs: "", error: "You stopped it." });
  this.arm();
  if (j.ai && j.stage === "look") this.state.waitUntil(this.stops(me, [j]));
  return { ok: true };
}, { rate: "change" });
/** A person's own copy of the chats they are in, a part at a time. */
op("export", async function (me, { after }) {
  const l = this.rows("SELECT m.*, i.since AS s0 FROM msgs m JOIN inchat i ON i.chat = m.chat AND i.uid = ? AND i.out = 0 WHERE m.n > ? AND m.n > i.since AND m.deleted = 0 AND m.kind <> 'note' ORDER BY m.n LIMIT 500", me.uid, Number(after) || 0);
  return { ok: true, next: l.length === 500 ? l.at(-1).n : 0, ...(Number(after) ? {} : { chats: (await this.chats(me.uid)).map((c) => ({ id: c.id, name: c.kind === "dm" ? this.named(c.people.find((u) => u !== me.uid)) : c.name })) }), messages: await Promise.all(l.map(async (m) => { const { text, e } = await this.read(m); return { chat: m.chat, at: m.at, from: e.ai ? e.ai.name + " (" + this.named(m.uid) + "'s Mate)" : this.named(m.uid), text, ...(e.files ? { files: e.files.map((f) => f.name) } : {}), ...(e.share ? { shared: e.share.title } : {}) }; })) };
}, { rate: "look" });
