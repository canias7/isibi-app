// A TEAM'S MESSAGES: ITS ROOM (2026-12-25). One SQLite-backed Durable Object for each team (binding TEAM_ROOM): its chats, messages
// and who has read what, and the open pages, each with a WebSocket that sleeps when nothing is said. One room does one thing at a
// time, so messages have one order and none is lost between a page's first look and the next message.
//
// WHO MAY SEE WHAT is decided here, for every answer and every line sent out, from `inchat`: a chat is for the people in it. Nobody
// else, the team's Owner among them, is told more than somebody asking for a chat that does not exist (`gone`).
//
// NOTHING TWICE, NOTHING MISSED. `n` orders the messages. Every change of any kind takes the next `rev`; a page says the last one it
// has, and gets the lists as they are now and every message changed since. A message carries its sender's own number (`nonce`), so
// one sent again after a lost answer is the first one.
import { team } from "./team-ledger.mjs";
import { memberNow, mayWrite, PlaceStop, PLACE_WORDS, TEAM_ID } from "./team-place.mjs";
import { M, RATES, cleanText, cleanGroup, fileKey, picKey, shareKey, roomDir } from "./messages-config.mjs";
import { called, askText, sendAsk, lookAsk, stopAsk } from "./messages-ai.mjs";
import { quietNow, cleanQuiet, pushTo } from "./messages-notify.mjs";
import { attachName } from "./coder-attach.mjs";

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
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, ask TEXT NOT NULL, chat TEXT NOT NULL, uid TEXT NOT NULL, stage TEXT NOT NULL, ai TEXT NOT NULL, name TEXT NOT NULL, sent TEXT NOT NULL DEFAULT '', since INTEGER NOT NULL DEFAULT 0, turn INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, next INTEGER NOT NULL);
`;
const id = (p) => p + [...crypto.getRandomValues(new Uint8Array(10))].map((x) => x.toString(16).padStart(2, "0")).join("");
const no = (why, more = {}) => ({ ok: false, why, ...more });
const EMOJI = /^(?=.{1,24}$)[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\u20e3#*0-9\u{e0020}-\u{e007f}]+$/u;
const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PRESENT = "SELECT c.* FROM chats c WHERE c.id = ?";

export class MessagesRoom {
  /** `coder(request, who)`: Coder's own API, asked as somebody (worker.js). */
  constructor(state, env, { coder = null } = {}) {
    Object.assign(this, { state, env, coder, sql: state.storage.sql, rates: new Map(), tickets: new Map(), turns: new Map(), fresh: 0, syncing: null });
    this.sql.exec(TABLES);
    this.team = this.get("team", "");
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

  // ── who is in the team ──
  /** The team's own record read again: at most a minute old for whatever goes out, and at once after a change (`now`). */
  sync(now = false) {
    if (!now && Date.now() - this.fresh < M.fresh) return Promise.resolve();
    const next = (this.syncing || Promise.resolve()).catch(() => {}).then(async () => { const at = Date.now(), r = await team(this.env, this.team, "roster"); this.take(r); this.fresh = at; });
    this.syncing = next;
    return next;
  }
  take(r) {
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
          if (!r.deleted) this.sql.exec("UPDATE inchat SET out = 1 WHERE uid = ?", p.uid);
          this.sql.exec("DELETE FROM jobs WHERE uid = ?", p.uid);
          out.push(p.uid);
        }
        // (Their account is deleted: "Former member", and what they had shared is taken back.)
        if (x.gone && !(had && had.gone)) for (const m of this.rows("SELECT * FROM msgs WHERE uid = ? AND kind = 'share' AND deleted = 0", p.uid)) { const e = parse(m.extra); if (!e.share || e.share.off) continue; freed.push(shareKey(this.team, e.share.id)); this.alter(m, { extra: JSON.stringify({ ...e, share: { ...e.share, off: 1 } }) }); }
      }
      if (changed) this.up("rev");
    });
    for (const u of out) for (const ws of this.state.getWebSockets(u)) { try { ws.close(4403, "gone"); } catch { /* closed already */ } }
    this.drop(freed);
    if (changed) this.lists();
    this.arm();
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
  look(m, uid, since) {
    const base = { id: m.id, chat: m.chat, n: m.n, uid: m.uid, at: m.at, kind: m.kind, ver: m.ver, rev: m.rev };
    if (m.deleted) return { ...base, deleted: true, text: "" };
    const e = parse(m.extra), out = { ...base, text: m.text, ...(m.edited ? { edited: m.edited } : {}) };
    if (m.reply) {
      const q = this.msg(m.reply);
      if (!q || q.n <= since) out.reply = { id: "", uid: "", text: "", gone: q ? "early" : "deleted" };
      else if (q.deleted) out.reply = { id: m.reply, uid: q.uid, text: "", gone: "deleted" };
      else { const x = parse(q.extra); out.reply = { id: m.reply, uid: q.uid, ...(x.ai ? { ai: x.ai.name } : {}), text: q.text.slice(0, 200) || (x.files && x.files.length ? x.files[0].name : x.share ? x.share.title : "") }; }
    }
    const r = this.rows("SELECT uid, emoji FROM reacts WHERE msg = ? ORDER BY at", m.id);
    if (r.length) { out.reacts = {}; for (const x of r) (out.reacts[x.emoji] = out.reacts[x.emoji] || []).push(x.uid); }
    if (e.files) out.files = e.files;
    if (e.note) out.note = e.note;
    if (e.nonce && m.uid === uid) out.nonce = e.nonce;
    if (e.share) out.share = { id: e.share.off ? "" : e.share.id, kind: e.share.kind, title: e.share.title, ...(e.share.off ? { off: true } : {}) };
    // (What it needs, its chat, and pages only they can open are the asker's alone; the others see that it works, then its answer.)
    if (e.ai) { const { chat, needs, error, pages = [], ...a } = e.ai; out.ai = m.uid === uid ? { ...a, chat, needs, error, pages } : { ...a, state: ["needs", "wait"].includes(a.state) ? "working" : a.state, pages: pages.filter((p) => p.shared && p.link) }; }
    return out;
  }
  chatFor(cid, uid) {
    const c = this.one(PRESENT, cid), people = this.inside(cid), me = people.find((p) => p.uid === uid), last = this.one("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n DESC LIMIT 1", cid, me.since);
    if (c.kind === "dm" && !last && c.by !== uid) return null;
    const unread = this.one("SELECT count(*) AS k FROM (SELECT 1 FROM msgs WHERE chat = ? AND n > ? AND (uid <> ? OR kind = 'ai') AND deleted = 0 AND kind <> 'note' LIMIT 100)", cid, Math.max(me.seen, me.since), uid).k;
    return { id: cid, kind: c.kind, name: c.name, pic: c.pic, by: c.by, at: c.at, ver: c.ver, unread, notify: me.notify || (c.kind === "dm" ? "all" : "me"), archived: !!me.archived, people: c.kind === "dm" ? c.pair.split(" ") : people.map((p) => p.uid), seen: Object.fromEntries(people.map((p) => [p.uid, p.seen])), last: last ? this.look(last, uid, me.since) : null };
  }
  chats(uid) { return this.rows("SELECT chat FROM inchat WHERE uid = ? AND out = 0", uid).map((c) => this.chatFor(c.chat, uid)).filter(Boolean).sort((a, b) => (b.last ? b.last.n : 0) - (a.last ? a.last.n : 0)); }
  people() { const here = this.hereNow(); return this.rows("SELECT uid, name, role, does, pic, here, gone FROM people").map((p) => ({ uid: p.uid, name: p.gone ? "Former member" : p.name, role: p.role, does: p.does, pic: p.pic, in: !!p.here, here: here.has(p.uid) })); }
  everything(uid) { return { rev: this.get("rev", 0), me: uid, people: this.people(), chats: this.chats(uid), quiet: cleanQuiet(parse(this.person(uid).quiet)) }; }
  /** Everything since `since`: the lists as they are now, and each message that changed (`again`: too many, start anew). */
  since(uid, since) {
    const out = this.everything(uid), from = Number(since);
    if (!Number.isInteger(from) || from < 1 || from > out.rev) return { ...out, msgs: [], again: true };
    const l = this.rows("SELECT m.*, i.since AS s0 FROM msgs m JOIN inchat i ON i.chat = m.chat AND i.uid = ? AND i.out = 0 WHERE m.rev > ? AND m.n > i.since ORDER BY m.n LIMIT ?", uid, from, M.behind + 1);
    return l.length > M.behind ? { ...out, msgs: [], again: true } : { ...out, msgs: l.map((m) => this.look(m, uid, m.s0)) };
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
  hereNow() { return new Set(this.lines().filter((x) => x.a.vis).map((x) => x.a.uid)); }
  /** Everybody's lists again (who is in the team changed, or a chat did). `only`: these people. */
  lists(only = null) { for (const uid of new Set(this.lines().map((x) => x.a.uid))) if ((!only || only.includes(uid)) && this.person(uid)) this.say(uid, { t: "lists", ...this.everything(uid) }); }
  /** One message as it is now, to everybody in its chat. `tell`: who is to be told of it, too. */
  out(mid, tell = null) {
    const m = this.msg(mid), rev = this.get("rev", 0);
    for (const p of this.inside(m.chat)) if (m.n > p.since && this.state.getWebSockets(p.uid).length) this.say(p.uid, { t: "msg", rev, m: this.look(m, p.uid, p.since), ...(tell && tell.has(p.uid) ? { tell: true } : {}) });
  }
  presence(uid, was) { const on = this.hereNow().has(uid); if (on !== was) for (const { ws, a } of this.lines()) if (a.uid !== uid) { try { ws.send(JSON.stringify({ t: "here", uid, on })); } catch { /* closing */ } } }
  connect(request) {
    const [name, t] = String(request.headers.get("sec-websocket-protocol") || "").split(",").map((x) => x.trim()), k = this.tickets.get(t);
    this.tickets.delete(t);
    if (name !== "gf-messages" || !k || Date.now() - k.at > 60_000 || !this.person(k.uid)) return Response.json({ error: "Open Messages again." }, { status: 403 });
    const pair = new WebSocketPair(), had = this.state.getWebSockets(k.uid);
    if (had.length >= M.sockets) { try { had[0].close(4408, "too many"); } catch { /* closed */ } }
    this.state.acceptWebSocket(pair[1], [k.uid]);
    pair[1].serializeAttachment({ uid: k.uid, at: Date.now(), ready: false, vis: false, chat: "" });
    return new Response(null, { status: 101, webSocket: pair[0], headers: { "sec-websocket-protocol": "gf-messages" } });
  }
  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment();
    if (!a || typeof data !== "string" || data.length > 500 || this.slow(a.uid, "look")) { ws.close(4400, "no"); return; }
    let b; try { b = JSON.parse(data) || {}; } catch { return; }
    try { await this.sync(); } catch { /* the last word on who is in it still holds */ }
    if (!this.person(a.uid)) { ws.close(4403, "gone"); return; }
    if (!(a.at > Date.now() - M.lineMs)) return this.renew(ws, a);
    const was = this.hereNow().has(a.uid), at = () => { a.vis = b.vis === true; a.chat = typeof b.chat === "string" ? b.chat.slice(0, 40) : ""; ws.serializeAttachment(a); };
    if (b.t === "hello") { a.ready = true; at(); ws.send(JSON.stringify({ t: "hello", ...this.since(a.uid, b.since) })); this.presence(a.uid, was); }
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
    if (!this.team) { this.team = t; this.set("team", t); }
    if (op === "renew") { this.tickets.clear(); for (const ws of this.state.getWebSockets()) this.renew(ws, ws.deserializeAttachment()); return Response.json({ ok: true }); }
    if (op === "sync") { await this.sync(true); return Response.json({ ok: true }); }
    const f = who && Object.hasOwn(OPS, op) ? OPS[op] : null;
    if (!f) return Response.json(no("op"), { status: 400 });
    await this.sync();
    if (!this.person(who.uid)) await this.sync(true);
    const me = this.person(who.uid);
    if (!me) return Response.json(no("out"));
    if (f.writes && who.works !== true) return Response.json(no("unpaid"));
    if (f.rate && this.slow(me.uid, f.rate)) return Response.json(no("slow"));
    return Response.json(await f.call(this, me, args && typeof args === "object" ? args : {}));
  }
  /** A message put in. → its row */
  put(chat, uid, kind, text, extra = {}, reply = "", nonce = null) {
    const mid = id("m");
    this.sql.exec("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, nonce, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", this.up("n"), mid, chat, uid, Date.now(), kind, text, text.toLowerCase(), JSON.stringify(extra), reply, nonce, this.up("rev"));
    return this.msg(mid);
  }
  note(chat, by, what, more = {}) { return this.put(chat, by, "note", "", { note: { what, ...more } }); }
  /** A message changed: `set` over what it is. */
  alter(m, set) {
    const x = { ...m, ...set };
    this.sql.exec("UPDATE msgs SET text = ?, low = ?, extra = ?, edited = ?, deleted = ?, ver = ver + 1, rev = ?, n = ? WHERE id = ?", x.text, x.text.toLowerCase(), x.extra, x.edited, x.deleted, this.up("rev"), x.n, m.id);
  }
  /** Who is named in a message: by @name (the longest name first), or all of them by @everyone. */
  namedIn(text, seats, mates = []) {
    const out = new Set();
    if (!text.includes("@")) return out;
    if (/(^|[^\w@])@(everyone|channel|all)(?!\w)/i.test(text)) for (const s of seats) out.add(s.uid);
    let left = text;
    const not = new Set(mates.map((m) => m.name.toLowerCase())), l = seats.map((s) => ({ uid: s.uid, name: this.named(s.uid).toLowerCase() })).filter((x) => x.name && !not.has(x.name));
    for (const n of [...new Set(l.map((x) => x.name))].sort((a, b) => b.length - a.length)) { const re = new RegExp("(^|[^\\p{L}\\p{N}@])@" + esc(n) + "(?![\\p{L}\\p{N}])", "giu"), was = left; left = left.replace(re, "$1 "); if (left !== was) for (const x of l) if (x.name === n) out.add(x.uid); }
    return out;
  }
  /** Who is told of a message, by each one's choice for the chat, and not in their quiet hours; pushed to those with no page in front of them. */
  tell(m, chat, seats, named, replied) {
    const tell = new Set(), push = [], e = parse(m.extra), from = e.ai ? e.ai.name : this.named(m.uid);
    for (const s of seats) {
      if (s.uid === m.uid && !e.ai) continue;
      const how = s.notify || (chat.kind === "dm" ? "all" : "me"), p = this.person(s.uid);
      if (!p || how === "off" || (how === "me" && !named.has(s.uid) && replied !== s.uid) || quietNow(parse(p.quiet), Date.now())) continue;
      tell.add(s.uid);
      if (!this.lines(s.uid).some((x) => x.a.vis)) push.push({ uid: p.uid, place: p.place });
    }
    if (push.length) {
      const body = m.text || (e.files && e.files.length ? (/^image\//.test(e.files[0].type) ? "Picture" : e.files[0].name) : e.share ? "Shared a chat: " + e.share.title : e.ai ? "It stopped before it was done." : "");
      this.state.waitUntil(pushTo(this.env, push, { title: chat.kind === "dm" ? from : from + " in " + chat.name, body, tag: "messages-" + m.chat, url: "/messages?team=" + this.team + "&c=" + m.chat }).catch((x) => console.log("messages push: " + String(x && x.message).slice(0, 120))));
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
      if (Date.now() >= until && Date.now() - this.fresh < M.fresh) return this.erase();
      this.state.storage.setAlarm(Math.max(until, Date.now() + 3_600_000));
      return;
    }
    if (Date.now() - this.get("tidy", 0) >= M.day) {
      this.set("tidy", Date.now());
      const old = this.rows("SELECT id FROM files WHERE msg = '' AND at < ?", Date.now() - M.day);
      for (const f of old) this.sql.exec("DELETE FROM files WHERE id = ?", f.id);
      this.drop(old.map((f) => fileKey(this.team, f.id)));
    }
    if (this.coder) await Promise.all(this.rows("SELECT * FROM jobs WHERE next <= ? ORDER BY next LIMIT 12", Date.now()).map((j) => this.job(j).catch((e) => { console.log("messages ask: " + String(e && e.message).slice(0, 160)); this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + 30_000, j.id); })));
    this.arm();
  }
  async erase() {
    const b = this.env.CODER_BUCKET;
    for (let more = true; more;) { const p = await b.list({ prefix: roomDir(this.team) }), keys = (p.objects || []).map((o) => o.key); if (keys.length) await b.delete(keys); more = keys.length > 0 && p.truncated; }
    for (const ws of this.state.getWebSockets()) { try { ws.close(4403, "gone"); } catch { /* closed */ } }
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    this.sql.exec(TABLES); this.team = ""; this.fresh = 0;
  }
  /** The bubble of an ask, changed; nothing is sent when nothing changed. When it is over it comes after what was written meanwhile. */
  bubble(mid, set, text = null) {
    const m = this.msg(mid); if (!m || m.deleted) return;
    const e = parse(m.extra), ai = { ...e.ai, ...set }, extra = JSON.stringify({ ...e, ai }), over = ["done", "failed"].includes(ai.state);
    if (extra === m.extra && (text === null || text === m.text)) return;
    this.whole(() => this.alter(m, { extra, ...(text === null ? {} : { text }), ...(over ? { n: this.up("n") } : {}) }));
    this.out(mid, over ? this.tell(this.msg(mid), this.one(PRESENT, m.chat), this.inside(m.chat), new Set(), m.uid) : null);
  }
  async job(j) {
    // (Put off first: a run that is lost is tried again, and the same `mid` never starts it twice.)
    this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + 120_000, j.id);
    const end = (state, text, more = {}) => { this.sql.exec("DELETE FROM jobs WHERE id = ?", j.id); this.bubble(j.id, { state, needs: "", ...more }, text); }, fail = (why) => end("failed", "", { error: why });
    const there = () => !!this.one("SELECT 1 FROM jobs WHERE id = ?", j.id), got = this.mine(j.ask, j.uid);
    if (!got || got.m.deleted) return fail("The message was deleted.");
    let person;
    try { person = await memberNow(this.env, this.team, { uid: j.uid }); const w = mayWrite(person); if (w) throw w; } catch (e) { if (e instanceof PlaceStop) return fail(PLACE_WORDS[e.why]); throw e; }
    const who = { id: person.place, email: person.email, person: person.uid, place: person }, b = this.env.CODER_BUCKET, age = Date.now() - j.at, old = age > M.askMs;
    if (j.stage === "send") {
      const { m, s } = got, along = this.chain(m, s, j.ai), files = this.rows("SELECT * FROM files WHERE msg = ?", m.id), text = askText(m.text, along, { chat: s.kind === "dm" ? "between two people" : s.name, n: j.id, name: j.name });
      // (What is sent is kept first: it is how its answer is told from the rest of that chat.)
      this.sql.exec("UPDATE jobs SET sent = ? WHERE id = ?", text.slice(0, 4000), j.id);
      const r = await sendAsk(b, this.coder, who, { ai: j.ai, text, mid: "team-" + j.id, n: along.length ? j.id : "", private: s.kind !== "all", files: files.map((f) => ({ name: f.name, bytes: async () => { const o = await b.get(fileKey(this.team, f.id)); return o ? o.arrayBuffer() : null; } })) });
      if (!there()) { if (r.turn) await stopAsk(this.coder, who, j.ai); return; } // (its message was deleted meanwhile)
      if (r.error) return fail(r.error);
      if (r.wait && old) return fail("It was busy for a whole day. Ask it again.");
      if (r.wait) this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + 15_000, j.id);
      else this.sql.exec("UPDATE jobs SET stage = 'look', turn = ?, since = ?, next = ? WHERE id = ?", r.turn, r.from, Date.now() + 5000, j.id);
      return this.bubble(j.id, { state: r.wait ? "wait" : "working" });
    }
    const s = await lookAsk(b, this.coder, who, { ai: j.ai, turn: j.turn, from: j.since, sent: j.sent });
    if (!there()) return;
    if (s.state === "done") return end("done", s.text, { pages: s.pages, ...(s.more ? { more: true } : {}), ...(s.elsewhere ? { elsewhere: true } : {}) });
    if (s.state === "failed") return fail(s.text);
    if (old) return fail("It is still not done after a day. Open it to see where it stands.");
    this.sql.exec("UPDATE jobs SET next = ? WHERE id = ?", Date.now() + (age < 60_000 ? 5000 : age < 600_000 ? 12_000 : 30_000), j.id);
    this.bubble(j.id, { state: s.state, needs: s.state === "needs" ? String(s.kind || "answer") : "" });
  }
  /** Up the line of replies from a message, nearest first: only this chat's, and only what this person can see. */
  *above(m, s) { for (let at = m.reply, i = 0; at && i < M.chain; i++) { const q = this.one("SELECT * FROM msgs WHERE id = ? AND chat = ? AND n > ?", at, m.chat, s.since); if (!q) return; yield { q, e: parse(q.extra) }; at = q.reply; } }
  /** The messages an ask replies to, oldest first, back to the first (or to that person's own answer from `ai`, which that chat has). */
  chain(m, s, ai = "") {
    const out = [];
    for (const { q, e } of this.above(m, s)) {
      if (ai && e.ai && q.uid === m.uid && e.ai.chat === ai) break;
      if (!q.deleted) out.push({ name: e.ai ? e.ai.name + " (" + this.named(q.uid) + "'s Mate)" : this.named(q.uid), text: [q.text, ...(e.files || []).map((f) => "[file: " + f.name + "]"), ...(e.share ? ["[shared a chat: " + e.share.title + "]"] : [])].filter(Boolean).join("\n") });
    }
    return out.reverse();
  }
  /** Teammates' Mates that have answered in a chat, as this person sees it: { name, uid }. */
  others(chat, uid, since) { return this.rows("SELECT uid, extra FROM msgs WHERE chat = ? AND kind = 'ai' AND uid <> ? AND n > ? AND deleted = 0 ORDER BY n DESC LIMIT 200", chat, uid, since).map((x) => ({ uid: x.uid, name: parse(x.extra).ai.name })); }
  async stops(me, ids) { try { const p = await memberNow(this.env, this.team, { uid: me.uid }); for (const x of ids) await stopAsk(this.coder, { id: p.place, email: p.email, person: p.uid, place: p }, x); } catch { /* it ends by itself */ } }
}

const OPS = {}, op = (name, fn, o = {}) => { OPS[name] = Object.assign(fn, o); };

op("start", function (me) { return { ok: true, ...this.everything(me.uid) }; }, { rate: "look" });
op("changes", function (me, { since }) { return Number(since) === this.get("rev", 0) ? { ok: true, rev: Number(since), same: true, here: [...this.hereNow()] } : { ok: true, ...this.since(me.uid, since) }; }, { rate: "look" });
op("ticket", function (me) {
  const t = id("t") + id("k"), now = Date.now();
  for (const [k, v] of this.tickets) if (now - v.at > 60_000) this.tickets.delete(k);
  this.tickets.set(t, { uid: me.uid, at: now });
  return { ok: true, ticket: t };
}, { rate: "ticket" });
/** A chat's messages: the last ones, those before a number, or those around one that was found. */
op("chat", function (me, { chat, before, around }) {
  const s = this.seat(chat, me.uid); if (!s) return no("gone");
  const at = around ? this.mine(around, me.uid) : null; if (around && (!at || at.m.chat !== chat)) return no("gone");
  const upTo = at ? at.m.n + 1 : Number(before) > 0 ? Number(before) : Number.MAX_SAFE_INTEGER;
  const up = this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? AND n < ? ORDER BY n DESC LIMIT ?", chat, s.since, upTo, M.page + 1), down = at ? this.rows("SELECT * FROM msgs WHERE chat = ? AND n > ? ORDER BY n LIMIT ?", chat, at.m.n, M.behind + 1) : [];
  // (Too far back to show everything after it: the page asks for the last ones again when it leaves.)
  return { ok: true, rev: this.get("rev", 0), msgs: [...up.slice(0, M.page).reverse(), ...down.slice(0, M.behind)].map((m) => this.look(m, me.uid, s.since)), more: up.length > M.page, ...(down.length > M.behind ? { cut: true } : {}) };
}, { rate: "look" });

op("send", function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone");
  if (!/^[\w-]{8,64}$/.test(String(b.nonce || ""))) return no("bad");
  const nonce = me.uid + " " + b.nonce, had = this.one("SELECT * FROM msgs WHERE nonce = ?", nonce);
  if (had) return had.chat === b.chat ? { ok: true, m: this.look(had, me.uid, s.since), again: true } : no("bad");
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
  let to = null;
  if (b.reply) { to = this.mine(b.reply, me.uid); if (!to || to.m.chat !== b.chat || to.m.kind === "note") return no("reply"); }
  // (`own`: the writer's Mates, looked up by this server; `mates`: which of them they picked from the list.)
  const { call: asks, quiet } = share ? { call: [], quiet: [] } : called(text, { own: b.own || [], picked: Array.isArray(b.mates) ? b.mates : [], people: seats.map((x) => this.named(x.uid)), others: text.includes("@") ? this.others(b.chat, me.uid, s.since) : [] });
  if (asks.length && this.slow(me.uid, "ask")) return no("asks");
  const { m, ais } = this.whole(() => {
    const m = this.put(b.chat, me.uid, share ? "share" : "text", text, { nonce: String(b.nonce), ...(files.length ? { files: files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, ...(f.w ? { w: f.w, h: f.h } : {}) })) } : {}), ...(share ? { share: { id: share.id, kind: share.kind, title: share.title } } : {}) }, to ? to.m.id : "", nonce);
    for (const f of files) this.sql.exec("UPDATE files SET msg = ? WHERE id = ?", m.id, f.id);
    const ais = asks.map((mate) => {
      const x = this.put(b.chat, me.uid, "ai", "", { ai: { name: mate.name, shape: mate.shape, state: "working", chat: mate.id } }, m.id), now = Date.now();
      this.sql.exec("INSERT INTO jobs (id, ask, chat, uid, stage, ai, name, at, next) VALUES (?, ?, ?, ?, 'send', ?, ?, ?, ?)", x.id, m.id, b.chat, me.uid, mate.id, mate.name, now, now);
      return x;
    });
    this.sql.exec("UPDATE inchat SET seen = ? WHERE chat = ? AND uid = ?", this.get("n", 0), b.chat, me.uid);
    this.sql.exec("UPDATE inchat SET archived = 0 WHERE chat = ? AND archived = 1 AND (notify <> 'off' OR uid = ?)", b.chat, me.uid);
    return { m, ais };
  });
  if (first && s.kind === "dm") this.lists(seats.map((x) => x.uid).filter((u) => u !== me.uid));
  this.out(m.id, this.tell(m, s, seats, this.namedIn(text, seats, asks), to ? to.m.uid : ""));
  for (const x of ais) this.out(x.id);
  if (ais.length) this.arm();
  return { ok: true, m: this.look(m, me.uid, s.since), ...(ais.length ? { ais: ais.map((x) => this.look(x, me.uid, s.since)) } : {}), ...(quiet.length ? { quiet } : {}) };
}, { writes: true });
op("edit", function (me, { id: mid, text: t, ver }) {
  const g = this.mine(mid, me.uid); if (!g) return no("gone");
  if (t != null && typeof t !== "string") return no("bad");
  const { m, s } = g, text = cleanText(t);
  if (m.uid !== me.uid || !["text", "share"].includes(m.kind) || m.deleted) return no("role");
  if (text.length > M.textMax) return no("big");
  if (!text && !parse(m.extra).files && m.kind !== "share") return no("empty");
  if (Number(ver) !== m.ver) return no("ver", { m: this.look(m, me.uid, s.since) });
  if (text !== m.text) { this.alter(m, { text, edited: Date.now() }); this.out(m.id); }
  return { ok: true, m: this.look(this.msg(m.id), me.uid, s.since) };
}, { writes: true, rate: "change" });
/** Deleted for everybody: its words, files, reactions and shared copy go; that there was one stays. An ask that is not over stops. */
op("delete", function (me, { id: mid }) {
  const g = this.mine(mid, me.uid); if (!g) return no("gone");
  if (g.m.uid !== me.uid || g.m.kind === "note") return no("role");
  const all = [g.m, ...this.rows("SELECT m.* FROM msgs m JOIN jobs j ON j.id = m.id WHERE j.ask = ?", mid)].filter((m) => !m.deleted), keys = [], stop = [];
  this.whole(() => { for (const m of all) {
    const e = parse(m.extra), j = this.one("SELECT * FROM jobs WHERE id = ?", m.id);
    for (const f of this.rows("SELECT id FROM files WHERE msg = ?", m.id)) keys.push(fileKey(this.team, f.id));
    if (e.share) keys.push(shareKey(this.team, e.share.id));
    if (j && j.ai && j.stage === "look") stop.push(j.ai);
    this.sql.exec("DELETE FROM files WHERE msg = ?", m.id); this.sql.exec("DELETE FROM reacts WHERE msg = ?", m.id); this.sql.exec("DELETE FROM jobs WHERE id = ?", m.id);
    this.alter(m, { text: "", extra: "{}", deleted: 1 });
  } });
  this.drop(keys);
  for (const m of all) this.out(m.id);
  // (The bubbles that quote it lose its words too.)
  for (const x of this.rows("SELECT id FROM msgs WHERE chat = ? AND reply = ? AND deleted = 0", g.m.chat, mid)) { this.sql.exec("UPDATE msgs SET rev = ? WHERE id = ?", this.up("rev"), x.id); this.out(x.id); }
  if (stop.length) this.state.waitUntil(this.stops(me, stop));
  return { ok: true };
}, { rate: "change" });
op("react", function (me, { id: mid, emoji, on }) {
  const g = this.mine(mid, me.uid); if (!g || g.m.deleted || g.m.kind === "note") return no("gone");
  if (typeof emoji !== "string" || !EMOJI.test(emoji) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(emoji)) return no("bad");
  if (on) { const l = this.rows("SELECT DISTINCT emoji FROM reacts WHERE msg = ?", mid); if (l.length >= 12 && !l.some((x) => x.emoji === emoji)) return no("many"); this.sql.exec("INSERT OR IGNORE INTO reacts (msg, uid, emoji, at) VALUES (?, ?, ?, ?)", mid, me.uid, emoji, Date.now()); }
  else this.sql.exec("DELETE FROM reacts WHERE msg = ? AND uid = ? AND emoji = ?", mid, me.uid, emoji);
  this.sql.exec("UPDATE msgs SET rev = ? WHERE id = ?", this.up("rev"), mid);
  this.out(mid);
  return { ok: true, m: this.look(this.msg(mid), me.uid, g.s.since) };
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
op("find", function (me, { q, before }) {
  const w = cleanText(q).toLowerCase().slice(0, 100); if (w.length < 2) return { ok: true, found: [] };
  const l = this.rows("SELECT m.*, i.since AS s0 FROM inchat i JOIN msgs m ON m.chat = i.chat AND m.n > i.since WHERE i.uid = ? AND i.out = 0 AND m.n < ? AND m.deleted = 0 AND instr(m.low, ?) > 0 ORDER BY m.n DESC LIMIT 31", me.uid, Number(before) || Number.MAX_SAFE_INTEGER, w);
  return { ok: true, found: l.slice(0, 30).map((m) => this.look(m, me.uid, m.s0)), more: l.length > 30 };
}, { rate: "find" });

op("dm", function (me, { uid }) {
  if (uid === me.uid) return no("bad");
  const pair = [me.uid, String(uid)].sort().join(" "), had = this.one("SELECT id FROM chats WHERE pair = ?", pair);
  // (One nobody has written in yet is shown only to whoever opened it.)
  if (had) { if (!this.one("SELECT 1 FROM msgs WHERE chat = ?", had.id)) this.sql.exec("UPDATE chats SET by = ? WHERE id = ?", me.uid, had.id); return { ok: true, id: had.id, chat: this.chatFor(had.id, me.uid) }; }
  if (!this.person(uid)) return no("gone");
  const c = id("c");
  this.whole(() => { this.sql.exec("INSERT INTO chats (id, kind, name, by, at, pair) VALUES (?, 'dm', '', ?, ?, ?)", c, me.uid, Date.now(), pair); for (const u of [me.uid, uid]) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, 0, 0)", c, u); this.up("rev"); });
  return { ok: true, id: c, chat: this.chatFor(c, me.uid) };
}, { writes: true, rate: "change" });
const peopleOf = (room, me, l) => { const u = [...new Set((Array.isArray(l) ? l : []).filter((x) => typeof x === "string" && x !== me.uid))].slice(0, 200); return u.every((x) => room.person(x)) ? u : null; };
op("group", function (me, b) {
  const name = cleanGroup(b.name), people = peopleOf(this, me, b.people);
  if (!name) return no("name");
  if (!people) return no("gone");
  if (!people.length) return no("alone");
  if (this.one("SELECT count(*) AS k FROM chats WHERE kind = 'group'").k >= M.groups) return no("groups");
  const c = id("c");
  this.whole(() => { this.sql.exec("INSERT INTO chats (id, kind, name, by, at) VALUES (?, 'group', ?, ?, ?)", c, name, me.uid, Date.now()); for (const u of [me.uid, ...people]) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, 0, 0)", c, u); this.note(c, me.uid, "made", { name }); });
  this.lists([me.uid, ...people]);
  return { ok: true, id: c, chat: this.chatFor(c, me.uid) };
}, { writes: true, rate: "group" });
/** A group's name and picture. Two people at once: the second is told, and sees what it is now. */
op("set", function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone");
  if (b.placed === true) this.turns.delete(b.chat); // (its picture's bytes are there: what it is now was asked just before)
  else if (Number(b.ver) !== s.ver) return no("ver", { chat: this.chatFor(b.chat, me.uid) });
  if (s.kind !== "group") return no("role");
  const name = b.name === undefined ? s.name : cleanGroup(b.name);
  if (!name) return no("name");
  const rows = [];
  this.whole(() => {
    this.sql.exec("UPDATE chats SET name = ?, ver = ver + 1 WHERE id = ?", name, b.chat);
    if (name !== s.name) rows.push(this.note(b.chat, me.uid, "named", { name }));
    if (b.pic !== undefined) { this.sql.exec("UPDATE chats SET pic = ? WHERE id = ?", b.pic ? Date.now() : 0, b.chat); rows.push(this.note(b.chat, me.uid, "pic")); }
    this.up("rev");
  });
  for (const m of rows) this.out(m.id);
  this.lists(this.inside(b.chat).map((p) => p.uid));
  return { ok: true, chat: this.chatFor(b.chat, me.uid) };
}, { writes: true, rate: "change" });
op("add", function (me, b) {
  const s = this.seat(b.chat, me.uid); if (!s) return no("gone"); if (s.kind !== "group") return no("role");
  const people = peopleOf(this, me, b.people), into = new Set(this.inside(b.chat).map((p) => p.uid)); if (!people) return no("gone");
  const add = people.filter((u) => !into.has(u));
  if (add.length) {
    // (What was written before they came stays between those who were there.)
    const m = this.whole(() => { const n = this.get("n", 0); for (const u of add) this.sql.exec("INSERT INTO inchat (chat, uid, since, seen) VALUES (?, ?, ?, ?) ON CONFLICT (chat, uid) DO UPDATE SET out = 0, since = excluded.since, seen = excluded.seen, archived = 0, notify = ''", b.chat, u, n, n); this.sql.exec("UPDATE chats SET ver = ver + 1 WHERE id = ?", b.chat); return this.note(b.chat, me.uid, "added", { who: add }); });
    this.lists(this.inside(b.chat).map((p) => p.uid)); this.out(m.id);
  }
  return { ok: true, chat: this.chatFor(b.chat, me.uid) };
}, { writes: true, rate: "change" });
/** Somebody out of a group: themselves, or by whoever made it, or by the team's Owner if they are in it. */
op("out", function (me, b) {
  const s = this.seat(b.chat, me.uid), self = b.uid === me.uid; if (!s) return no("gone");
  if (s.kind !== "group" || (!self && s.by !== me.uid && me.role !== "owner")) return no("role");
  if (!this.seat(b.chat, b.uid)) return no("gone");
  let keys = [], m = null;
  this.whole(() => {
    this.sql.exec("UPDATE inchat SET out = 1 WHERE chat = ? AND uid = ?", b.chat, b.uid);
    this.sql.exec("DELETE FROM jobs WHERE chat = ? AND uid = ?", b.chat, b.uid);
    const left = this.inside(b.chat);
    // (The last one out: nobody can ever read it again, so it goes.)
    if (!left.length) {
      keys = [...this.rows("SELECT id FROM files WHERE chat = ?", b.chat).map((f) => fileKey(this.team, f.id)), ...this.rows("SELECT extra FROM msgs WHERE chat = ? AND kind = 'share'", b.chat).map((x) => parse(x.extra).share).filter(Boolean).map((x) => shareKey(this.team, x.id)), picKey(this.team, b.chat)];
      this.sql.exec("DELETE FROM reacts WHERE msg IN (SELECT id FROM msgs WHERE chat = ?)", b.chat);
      for (const t of ["msgs", "files", "inchat"]) this.sql.exec("DELETE FROM " + t + " WHERE chat = ?", b.chat);
      this.sql.exec("DELETE FROM chats WHERE id = ?", b.chat); this.up("rev"); return;
    }
    if (s.by === b.uid) this.sql.exec("UPDATE chats SET by = ? WHERE id = ?", left[0].uid, b.chat);
    this.sql.exec("UPDATE chats SET ver = ver + 1 WHERE id = ?", b.chat);
    m = this.note(b.chat, me.uid, self ? "left" : "removed", self ? {} : { who: [b.uid] });
  });
  this.drop(keys);
  this.lists([b.uid, ...this.inside(b.chat).map((p) => p.uid)]); if (m) this.out(m.id);
  return { ok: true };
}, { rate: "change" });
/** A person's own: quiet hours, and for a chat what they are told of and whether it is put away. */
op("own", function (me, b) {
  if (b.chat !== undefined) {
    if (!this.seat(b.chat, me.uid)) return no("gone");
    if (b.notify !== undefined && !["all", "me", "off"].includes(b.notify)) return no("bad");
    if (b.archived !== undefined) this.sql.exec("UPDATE inchat SET archived = ? WHERE chat = ? AND uid = ?", b.archived === true ? 1 : 0, b.chat, me.uid);
    if (b.notify !== undefined) this.sql.exec("UPDATE inchat SET notify = ? WHERE chat = ? AND uid = ?", b.notify, b.chat, me.uid);
  }
  if (b.quiet !== undefined) this.sql.exec("UPDATE people SET quiet = ? WHERE uid = ?", JSON.stringify(cleanQuiet(b.quiet)), me.uid);
  this.up("rev"); this.lists([me.uid]);
  return { ok: true, ...this.everything(me.uid) };
}, { rate: "change" });

// Files: a place kept first, then their bytes (the Worker puts them), then a message names them.
op("filenew", function (me, b) {
  const s = this.seat(b.chat, me.uid), name = attachName(b.name), size = Math.floor(Number(b.size)) || 0, px = (v) => Math.min(20000, Math.max(0, Math.floor(Number(v)) || 0)); if (!s) return no("gone");
  if (!name) return no("bad");
  if (size < 1) return no("nofile");
  if (size > M.fileMax) return no("bigfile");
  if (this.one("SELECT coalesce(sum(size), 0) AS k FROM files").k + size > M.teamBytes) return no("full");
  const f = { id: id("f"), name, size, type: String(b.type || ""), w: px(b.w), h: px(b.h) };
  this.sql.exec("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?)", f.id, b.chat, me.uid, f.name, f.type, f.size, f.w, f.h, Date.now());
  return { ok: true, file: f };
}, { writes: true, rate: "file" });
op("fileout", function (me, { id: f }) { const x = this.one("SELECT * FROM files WHERE id = ? AND uid = ? AND msg = ''", String(f), me.uid); if (!x) return no("gone"); this.sql.exec("DELETE FROM files WHERE id = ?", x.id); this.drop([fileKey(this.team, x.id)]); return { ok: true }; });
op("file", function (me, { id: f }) {
  const x = this.one("SELECT * FROM files WHERE id = ?", String(f || ""));
  if (!x || (x.msg ? !this.mine(x.msg, me.uid) : x.uid !== me.uid || !this.seat(x.chat, me.uid))) return no("gone");
  return { ok: true, name: x.name, type: x.type, size: x.size };
}, { rate: "look" });
op("pic", function (me, { chat }) { return this.seat(chat, me.uid) && this.one(PRESENT, chat).pic ? { ok: true } : no("gone"); }, { rate: "look" });
op("sharing", function (me, { chat }) { return this.seat(chat, me.uid) ? { ok: true, id: id("s") } : no("gone"); }, { writes: true, rate: "share" });
op("mayread", function (me, { chat }) { return this.seat(chat, me.uid) ? { ok: true } : no("gone"); }, { writes: true });
// (Asked before a picture's bytes are put over the one that is there: somebody who would be told that it changed meanwhile puts nothing. The
// turn is held for whoever asked till they are done, or half a minute.)
op("mayset", function (me, { chat, ver }) {
  const s = this.seat(chat, me.uid); if (!s) return no("gone"); if (s.kind !== "group") return no("role");
  const t = this.turns.get(chat), now = Date.now();
  if (Number(ver) !== s.ver || (t && t.until > now)) return no("ver", { chat: this.chatFor(chat, me.uid) });
  this.turns.set(chat, { uid: me.uid, until: now + 30_000 });
  return { ok: true };
}, { writes: true, rate: "change" });
op("shared", function (me, { id: x }) {
  for (const m of this.rows("SELECT m.* FROM inchat i JOIN msgs m ON m.chat = i.chat AND m.n > i.since WHERE i.uid = ? AND i.out = 0 AND m.kind = 'share' AND m.deleted = 0 AND instr(m.extra, ?) > 0", me.uid, String(x || "-"))) { const e = parse(m.extra).share; if (e && e.id === x && !e.off) return { ok: true, by: this.named(m.uid), at: m.at }; }
  return no("gone");
}, { rate: "look" });
op("unshare", function (me, { id: mid }) {
  const g = this.mine(mid, me.uid), e = g && parse(g.m.extra); if (!g || !e.share) return no("gone"); if (g.m.uid !== me.uid) return no("role");
  if (!e.share.off) { this.alter(g.m, { extra: JSON.stringify({ ...e, share: { ...e.share, off: 1 } }) }); this.drop([shareKey(this.team, e.share.id)]); this.out(mid); }
  return { ok: true };
}, { rate: "change" });

/** A Mate at work, stopped by its person. */
op("halt", async function (me, { id: mid }) {
  const g = this.mine(mid, me.uid), j = this.one("SELECT * FROM jobs WHERE id = ? AND uid = ?", String(mid), me.uid); if (!g || !j) return no("gone");
  this.sql.exec("DELETE FROM jobs WHERE id = ?", j.id);
  this.bubble(j.id, { state: "failed", needs: "", error: "You stopped it." });
  if (j.ai && j.stage === "look") await this.stops(me, [j.ai]);
  return { ok: true };
}, { rate: "change" });
/** A person's own copy of the chats they are in, a part at a time. */
op("export", function (me, { after }) {
  const l = this.rows("SELECT m.*, i.since AS s0 FROM msgs m JOIN inchat i ON i.chat = m.chat AND i.uid = ? AND i.out = 0 WHERE m.n > ? AND m.n > i.since AND m.deleted = 0 AND m.kind <> 'note' ORDER BY m.n LIMIT 500", me.uid, Number(after) || 0);
  return { ok: true, next: l.length === 500 ? l.at(-1).n : 0, ...(Number(after) ? {} : { chats: this.chats(me.uid).map((c) => ({ id: c.id, name: c.kind === "dm" ? this.named(c.people.find((u) => u !== me.uid)) : c.name })) }), messages: l.map((m) => { const e = parse(m.extra); return { chat: m.chat, at: m.at, from: e.ai ? e.ai.name + " (" + this.named(m.uid) + "'s Mate)" : this.named(m.uid), text: m.text, ...(e.files ? { files: e.files.map((f) => f.name) } : {}), ...(e.share ? { shared: e.share.title } : {}) }; }) };
}, { rate: "look" });
