// Fakes for the tests of a team's Messages: the room on a real SQLite in memory, with its open lines and its alarm; Coder and Mates
// scripted (no AI call, no network). The people, the team and the Worker are the teams' own fakes (team-fakes.mjs).
import { DatabaseSync } from "node:sqlite";
import { world } from "./team-fakes.mjs";
import { MessagesRoom } from "../src/messages-room.mjs";
import { TeamRoom } from "../worker.js";
import { askedOfCoder, handedTick } from "../src/gloopy-coder.mjs";
import { reportShown } from "../container/gloopy-coder.mjs";
import { keepFile } from "../src/gloopy-files.mjs";

class Sock {
  constructor() { this.got = []; this.open = true; this.att = null; }
  serializeAttachment(a) { this.att = structuredClone(a); } deserializeAttachment() { return this.att && structuredClone(this.att); }
  send(s) { if (!this.open) throw new Error("closed"); this.got.push(JSON.parse(s)); if (this.onmessage) this.onmessage(s); }
  close(code) { this.open = false; this.code = code; if (this.gone) this.gone(this); }
}
export function installSockets() {
  globalThis.WebSocketPair = class { constructor() { const s = new Sock(); this[0] = s; this[1] = s; } };
  const Real = globalThis.Response;
  if (!Real.gf101) {
    const R = new Proxy(Real, { construct(T, [body, init]) { return init && init.status === 101 ? { status: 101, ok: false, webSocket: init.webSocket, headers: new Headers(init.headers) } : Reflect.construct(T, [body, init]); }, get: (T, k) => (k === "gf101" ? true : T[k]) });
    globalThis.Response = R;
  }
}
/** The namespace TEAM_ROOM: each room once, kept through a "sleep" (a new object over the same storage and lines). */
export function rooms(make) {
  const all = new Map();
  const build = (n) => {
    const r = { socks: [], alarm: null, later: [] };
    let db = new DatabaseSync(":memory:");
    r.db = () => db;
    r.state = {
      waitUntil: (p) => { r.later.push(p); },
      acceptWebSocket: (ws, tags) => { ws.tags = tags; ws.gone = (x) => { r.socks = r.socks.filter((y) => y !== x); }; r.socks.push(ws); },
      getWebSockets: (tag) => r.socks.filter((s) => s.open && (!tag || s.tags.includes(tag))),
      // (When the runtime itself last answered this line's "ping": the room is not asked, and may sleep.)
      getWebSocketAutoResponseTimestamp: (ws) => ws.pinged || null,
      storage: {
        sql: { exec(q, ...a) { if (!a.length && (q.match(/;/g) || []).length > 1) { db.exec(q); return { toArray: () => [] }; } const st = db.prepare(q); if (/^\s*(select|with)/i.test(q)) { const l = st.all(...a).map((x) => ({ ...x })); return { toArray: () => l }; } st.run(...a); return { toArray: () => [] }; } },
        transactionSync(fn) { const top = !r.deep; r.deep = (r.deep || 0) + 1; const name = "s" + r.deep; db.exec("SAVEPOINT " + name); try { const v = fn(); db.exec("RELEASE " + name); return v; } catch (e) { db.exec("ROLLBACK TO " + name); db.exec("RELEASE " + name); throw e; } finally { r.deep--; void top; } },
        setAlarm: async (t) => { r.alarm = t; }, deleteAlarm: async () => { r.alarm = null; }, deleteAll: async () => { db = new DatabaseSync(":memory:"); r.wiped = true; },
      },
    };
    r.it = make(r.state);
    r.settle = async () => { while (r.later.length) await Promise.allSettled(r.later.splice(0)); };
    r.sleep = () => { r.it = make(r.state); };
    /** The alarm, if it is due. */
    r.tick = async () => { if (r.alarm === null || r.alarm > Date.now()) return false; r.alarm = null; await r.it.alarm(); await r.settle(); return true; };
    return r;
  };
  return { all, idFromName: (n) => n, get(n) { if (!all.has(n)) all.set(n, build(n)); return { fetch: async (a, init) => { const r = all.get(n), out = await r.it.fetch(a instanceof Request ? a : new Request(a, init)); await r.settle(); return out; } }; } };
}
/**
 * Coder's own API and the Mates, scripted: a Mate is there (`ai.mate`), takes a message, and is as the test says (`ai.turn`). What was
 * asked, and as whom, is in `ai.asked`.
 */
export function scripted(bucket) {
  const S = { asked: [], refuse: null };
  const put = (who, id, f, v) => bucket.put("coder/" + who + "/" + id + "/" + f, JSON.stringify(v)), read = (who, id, f) => bucket.json("coder/" + who + "/" + id + "/" + f);
  /** A Mate of somebody's (`who`: their place in the team). */
  S.mate = async (who, id, name, more = {}) => { await put(who, id, "meta.json", { id, kind: "gloopy", name, title: name, look: { shape: "cat" }, status: "idle", turn: 0, at: Date.now(), ...more }); await put(who, id, "events.json", []); return id; };
  S.coder = async (req, who) => {
    const path = new URL(req.url).pathname.replace("/api/coder", ""), b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    S.asked.push({ m: req.method, path, b, who: who.id, person: who.person, email: who.email });
    if (S.refuse && req.method === "POST") return Response.json(S.refuse.body, { status: S.refuse.status });
    if (req.method === "GET" && path === "/projects") return Response.json({ ok: true, projects: S.list || [] });
    if (req.method === "GET" && path === "/gloopy/chats") return Response.json({ ok: true, chats: bucket.keys("coder/" + who.id + "/").filter((k) => /\/gloopy-[^/]+\/meta\.json$/.test(k)).map((k) => bucket.json(k)) });
    if (req.method === "POST" && path === "/projects") { const id = "project-" + String(S.asked.length).padStart(12, "0"); await put(who.id, id, "meta.json", { id, title: "", status: "idle", turn: 0, at: Date.now() }); await put(who.id, id, "events.json", []); return Response.json({ ok: true, project: read(who.id, id, "meta.json") }); }
    const m = /^\/projects\/([^/]+)\/(message|stop|state|queue)$/.exec(path), id = m && m[1], meta = id && read(who.id, id, "meta.json");
    if (!meta) return Response.json({ error: "not found" }, { status: 404 });
    if (m[2] === "message") {
      if (meta.status === "running" && meta.mid !== b.mid) return Response.json({ error: "busy" }, { status: 409 });
      // (Its computer is off: kept in the chat's own line, and it begins by itself later: S.on.)
      if (S.off && meta.mid !== b.mid) { await put(who.id, id, "queue.json", [...(read(who.id, id, "queue.json") || []), { qid: "q" + S.asked.length + "aaaaaa", text: b.text, mid: b.mid }]); return Response.json({ ok: true, queued: true, project: meta }); }
      if (meta.mid !== b.mid) await S.begin(who.id, id, b.fromCoder ? { type: "note", text: reportShown(b.fromCoder) } : b.fromGloopy ? { type: "chatmsg", kind: "gloopy", from: b.fromGloopy, text: b.text } : { type: "user", text: b.text }, b.mid);
      return Response.json({ ok: true, project: read(who.id, id, "meta.json") });
    }
    if (m[2] === "queue") {
      const l = read(who.id, id, "queue.json") || []; if (!b.remove) return Response.json({ ok: true });
      if (!l.some((x) => x.qid === b.remove)) return Response.json({ ok: false }, { status: 409 });
      await put(who.id, id, "queue.json", l.filter((x) => x.qid !== b.remove)); return Response.json({ ok: true, removed: true });
    }
    if (m[2] === "stop") { await S.turn(who.id, id, "stopped", "You stopped it."); return Response.json({ ok: true }); }
    return Response.json({ ok: true, running: meta.status === "running", asking: S.asking === id, events: [], next: 0 });
  };
  /** A turn begins, opened by `first` (a step), as the real one writes it down: `marks` say where each turn's steps begin. */
  S.begin = async (who, id, first, mid = "") => { const meta = read(who, id, "meta.json"), evs = read(who, id, "events.json") || []; await put(who, id, "events.json", [...evs, first]); await put(who, id, "meta.json", { ...meta, status: "running", turn: meta.turn + 1, waiting: "", root: meta.waiting ? meta.root : id + ":" + (meta.turn + 1), mid, mids: [...(meta.mids || []), mid].slice(-20), marks: [...(meta.marks || []), { turn: meta.turn + 1, ev: evs.length, msg: 0 }] }); };
  /** Its person writes in it themselves. */
  S.own = (who, id, text) => S.begin(who, id, { type: "user", text }, "own-" + S.asked.length + "-" + text.length);
  /** The computer is on again: what stood in that chat's line goes out, each in a turn of its own (`joined`: all in one). */
  S.on = async (who, id, joined = false) => { S.off = false; const l = read(who, id, "queue.json") || []; for (const [i, x] of l.entries()) { if (joined && i) { await put(who, id, "events.json", [...read(who, id, "events.json"), { type: "user", text: x.text, queued: true }]); continue; } await S.begin(who, id, { type: "user", text: x.text }, joined && l.length > 1 ? "qsjoined" + i : x.mid); } await put(who, id, "queue.json", []); };
  /** The Mate gives work to Coder with its tool, or asks for more in a chat it began. → that chat's id. */
  S.hand = async (who, mate, args) => { const r = await askedOfCoder({ bucket, coder: S.coder, who: { id: who, email: "x@example.com" }, gloopy: mate, args }); if (r.error) throw new Error(r.error); await put(who, mate, "events.json", [...read(who, mate, "events.json"), { type: "coder", chat: r.chat, title: r.title }]); return r.chat; };
  /** The minute's check: what Coder has finished is told to the Mate that asked. */
  S.minute = () => handedTick(bucket, S.coder, { only: () => true, free: (m) => m.status !== "running" && !m.waiting });
  /** The Mate gives its person a file it made. → that step. */
  S.gift = async (who, mate, name, bytes, more = {}) => { const f = await keepFile(bucket, who, { name, bytes: typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes, dir: "out", chat: mate, max: 40 * 1024 * 1024, ...more }); if (f.error) throw new Error(f.error); return { type: "file", id: f.id, name: f.name, size: f.size }; };
  /** The turn ends: "done", "error" or "stopped", with these words. */
  S.turn = async (who, id, how, text, more = []) => { await put(who, id, "events.json", [...read(who, id, "events.json"), ...more, { type: how, text }]); await put(who, id, "meta.json", { ...read(who, id, "meta.json"), status: "idle" }); };
  return S;
}
/** The teams' world with Messages on. `w.ai`: the scripted Coder, unless `real` (then the Worker's own room, with Coder's real routes). */
export function talk({ real = false, messages = "on", ...o } = {}) {
  installSockets();
  const w = world({ ...o, more: { CODER_MESSAGES: messages, GLOOPY_ON: "on", GLOOPY_USERS: "everyone", GLOOPY_HOST_URL: "http://127.0.0.1:1", GLOOPY_HOST_SECRET: "test-only-".repeat(8), ...(o.more || {}) } });
  // (They press Join, which says that the admin can view what they write: src/team-ledger.mjs accept.)
  const join = w.join; w.join = (t, by, p, x = {}) => join(t, by, p, { agree: "admin", ...x });
  w.ai = scripted(w.bucket);
  w.env.TEAM_ROOM = rooms((state) => (real ? new TeamRoom(state, w.env) : new MessagesRoom(state, w.env, { coder: w.ai.coder })));
  w.room = (t) => w.env.TEAM_ROOM.all.get(t.id);
  /** Time goes by, and the room does what is due. */
  w.pass = async (t, ms = 0) => { w.forward(ms); const r = w.room(t); for (let i = 0; i < 3 && (await r.tick()); i++); await r.settle(); };
  let n = 0; const ALL = new Map();
  /** `at(p, t)`: this person's Messages in team t. */
  w.at = (p, t) => {
    const base = "/messages/" + t.id;
    const a = { p, get: (x) => p.get(base + x), post: (x, b) => p.post(base + x, b), start: async () => (await p.get(base + "/start")).d,
      say: async (chat, text, more = {}) => p.post(base + "/send", { chat, text, nonce: "nonce-" + (++n) + "-xx", ...more }),
      dm: async (q) => (await p.post(base + "/dm", { uid: q.id })).d.id, group: async (name, ...ps) => (await p.post(base + "/group", { name, people: ps.map((x) => x.id) })).d.id,
      // (A group with everybody who is in the team, made by the first one who asks for it; who joined since is put in.)
      all: async () => {
        const s = await a.start(), had = s.chats.find((c) => c.id === ALL.get(t.id)), rest = s.people.filter((x) => x.in && x.uid !== s.me && !(had && had.people.includes(x.uid))).map((x) => x.uid);
        if (had) { if (rest.length) await p.post(base + "/add", { chat: had.id, people: rest }); return had.id; }
        const id = (await p.post(base + "/group", { name: "All of us", people: rest })).d.id; ALL.set(t.id, id); return id;
      },
      find: async (q, before) => p.post(base + "/find", { q, ...(before ? { before } : {}) }), 
      // (Without the line that says who made a group: what is asked about is what was written.)
      msgs: async (chat) => (await p.get(base + "/chat?id=" + chat)).d.msgs.filter((m) => !(m.note && m.note.what === "made")),
      file: async (chat, name, bytes, more = "") => { const r = await w.raw(p, base + "/files?chat=" + chat + more, bytes, name); return r; },
      /** An open line: what came in is in `.got`. */
      async line({ since = 0, vis = true, chat = "" } = {}) {
        const k = (await p.post(base + "/ticket")).d.ticket, r = await w.fetch(new Request("https://coder.test/api/coder" + base + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + k } }));
        if (r.status !== 101) return r;
        const ws = r.webSocket; ws.tell = async (o) => { await w.room(t).it.webSocketMessage(ws, JSON.stringify(o)); }; ws.of = (x) => ws.got.filter((y) => y.t === x);
        ws.ping = () => { ws.pinged = new Date(Date.now()); }; ws.leave = () => { ws.open = false; w.room(t).it.webSocketClose(ws, 1006); ws.gone(ws); };
        await ws.tell({ t: "hello", since, vis, chat }); return ws;
      } };
    return a;
  };
  /** A call with bytes. */
  w.raw = async (p, path, bytes, name) => {
    const { proofFor } = await import("../src/coder-auth.mjs"), n = new TextEncoder().encode(name || "");
    // (A file goes with its name before its bytes, as the page sends it.)
    if (path.includes("/files?")) bytes = Buffer.concat([Buffer.from([n.length >> 8, n.length & 255]), n, typeof bytes === "string" ? Buffer.from(bytes) : bytes]);
    const r = await w.fetch(new Request("https://coder.test/api/coder" + path, { method: "POST", headers: { authorization: "Bearer " + p.token, "x-coder-proof": await proofFor(w.env, "sid-" + p.name), "content-type": "application/octet-stream" }, body: bytes }));
    return { status: r.status, d: await r.json() };
  };
  return w;
}
export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
