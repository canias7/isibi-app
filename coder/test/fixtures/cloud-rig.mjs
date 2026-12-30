// THE CLOUD RIG OF THE TESTS (2026-12-24): Coder's Worker, the real host door and pool, and the real machine services behind them,
// with a stand-in model that is a list of answers (r.answer(request, chat); chat "gloopy" for Gloopy's computer).
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signAsk, TO_WORKER } from "../../src/gloopy-link.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
import { createApp } from "../../container/server.mjs";
import { makePool } from "../../host/pool.mjs";
import { memoryStore } from "../../host/store.mjs";
import { checkConfig } from "../../host/config.mjs";
import { askBusy } from "../../host/main.mjs";
import { makeServer } from "../../host/server.mjs";
import { TICK_PATH } from "../../host/ticker.mjs";

export const SECRET = "test-only-secret-".repeat(3);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
export const run = (command) => say("", [{ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name: "bash", arguments: JSON.stringify({ command, description: "Runs it" }) } }]);

export function bucketOf() {
  const m = new Map(); let n = 0;
  const cond = (o, k) => { if (o && o.onlyIf && !(o.onlyIf instanceof Headers) && o.onlyIf.etagMatches) return !!m.get(k) && m.get(k).etag === o.onlyIf.etagMatches; const h = o && o.onlyIf instanceof Headers ? o.onlyIf : null, cur = m.get(k); if (!h) return true; if (h.get("if-none-match") === "*") return !cur; const e = h.get("if-match"); return !e || (cur && '"' + cur.etag + '"' === e); };
  return { m, read: (k) => (m.has(k) ? JSON.parse(m.get(k).text) : null),
    async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.text.length, text: async () => o.text, json: async () => JSON.parse(o.text), arrayBuffer: async () => Buffer.from(o.text) } : null; },
    async head(k) { return m.has(k) ? { etag: m.get(k).etag } : null; },
    async put(k, v, o) { if (!cond(o, k)) return null; m.set(k, { text: typeof v === "string" ? v : Buffer.from(v).toString("latin1"), etag: "e" + ++n }); return { etag: "e" + n, httpEtag: '"e' + n + '"' }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
export const LINKED = (url) => ({ CODER_CLOUD_ON: "on", GLOOPY_HOST_URL: url, GLOOPY_HOST_SECRET: SECRET, CODER_CLOUD_USERS: "me@x.y, two@x.y" });
// `remote`: where the machines clone from (a folder of bare repositories); `github`: (path, init) → GitHub's answer.
// `app`: more of the machine's own settings.
// `live`: (rig) → how a machine sends its steps as it works (none by default, as before).
// `real`: the machines ask the AI through the Worker, as in life (fixtures/joined.mjs answers in the AI's place).
export async function rig({ real = false, remote, app = null, github = null, live = null, over = {}, users = { u1: "me@x.y", u2: "two@x.y", u3: "three@x.y" } } = {}) {
  const r = { seen: [], gates: [], hold: null, answer: () => say("Done."), up: true, skew: 0, driverLog: [], calls: [], dropped: [], turnSays: null };
  const machines = new Map();
  const listen = async (h) => { const s = http.createServer(h); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { s, url: "http://127.0.0.1:" + s.address().port }; };
  // One account's machine: /c/<chat>/… goes to that chat's own service.
  const machine = async (name, kind) => {
    if (machines.has(name)) return machines.get(name);
    const chats = new Map(), all = [];
    const service = async (id) => { if (!chats.has(id)) { const t = () => mkdtempSync(join(tmpdir(), "ccl-")); const made = createApp({ previewOnly: (port) => port === r.previewPort, ...(app || {}), ...(remote ? { remote } : {}), ...(live ? { liveFetch: live(r) } : {}), root: t(), gitRoot: t(), memRoot: t(), bgRoot: t(), proxyDir: t(), filesFetch: (u, o) => handleCoder(new Request(u, o), r.env, {}, r.deps), send: real ? null : async (req) => { if (/most likely send you next/.test(String(req.messages.at(-1).content))) return say("NONE"); r.seen.push({ ...req, chat: id, machine: name }); if (r.hold && r.hold(id)) await new Promise((ok) => r.gates.push(ok)); return r.answer(req, id); } }), x = await listen(made); x.app = made; x.chat = id; chats.set(id, x); all.push(x); } return chats.get(id); };
    const front = await listen(async (req, res) => {
      const bits = []; for await (const c of req) bits.push(c); const body = Buffer.concat(bits), out = (st, d) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(d)); };
      const m = /^\/c\/([a-z0-9-]+)(\/.*)$/.exec(req.url);
      if (req.url === "/drop") { const id = JSON.parse(body).chat; r.dropped.push(name + ":" + id); chats.delete(id); return out(200, { ok: true }); }
      if (req.url === "/busy") { const l = await Promise.all([...chats.values()].map((x) => fetch(x.url + "/busy").then((y) => y.json()))); return out(200, { busy: l.some((x) => x.busy), working: l.reduce((n, x) => n + (x.working || 0), 0), workingMs: 0, idleMs: 1e9 }); }
      // (Gloopy's computer is one service for all its chats, with no front.)
      const own = kind === "gloopy" ? [req.url, "gloopy", req.url] : m;
      if (!own) return out(200, { ok: true });
      if (own[2] === "/turn" && r.turnSays) return out(...r.turnSays);
      const a = await fetch((await service(own[1])).url + own[2], { method: req.method, headers: { "content-type": "application/json" }, body: req.method === "GET" ? undefined : body }).catch(() => null);
      if (!a) { res.destroy(); return; } // (the rig is being stopped while a look still waits)
      // (What comes as it is said, a terminal's: passed on as it comes.)
      if (/event-stream/.test(a.headers.get("content-type") || "")) { res.writeHead(a.status, { "content-type": "text/event-stream" }); res.on("close", () => a.body.cancel().catch(() => {})); try { for await (const p of a.body) res.write(p); } catch { /* the page went away */ } return res.end(); }
      res.writeHead(a.status, { "content-type": a.headers.get("content-type") || "application/json" }); res.end(Buffer.from(await a.arrayBuffer().catch(() => new ArrayBuffer(0))));
    });
    machines.set(name, { url: front.url, stop: () => { for (const x of [...all, front]) {
      const end = () => { x.s.closeAllConnections(); x.s.close(); };
      if (!x.app) { end(); continue; }
      // (A turn that waits on a card nobody answers looks for the answer for as long as it is let: stopped first, or the test's process never exits. 2026-12-28.)
      x.app.closeAll(); fetch(x.url + "/stop?project=" + x.chat, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: x.chat }) }).then((a) => a.text()).catch(() => {}).finally(end);
    } } });
    return machines.get(name);
  };
  const driver = { name: "pretend", refuse: () => "", image: () => "s1", async ready() {}, async create(m) { r.driverLog.push("create " + m.account + " " + m.kind); }, async start(m) { r.driverLog.push("start " + m.account + " " + m.kind); return { url: (await machine(m.name, m.kind)).url, how: "" }; }, async sleep(m) { r.driverLog.push("sleep " + m.account + " " + m.kind); return true; }, async kill() {}, async remove(m) { r.driverLog.push("remove " + m.account + " " + m.kind); }, async list() { return []; }, async alive() { return true; } };
  r.pool = makePool({ config: checkConfig(over), driver, store: memoryStore(), freeDiskGb: async () => 500, now: () => Date.now() + r.skew, askBusy });
  const door = makeServer({ pool: r.pool, secret: SECRET, started: Date.now() - 5000 });
  await new Promise((ok) => door.listen(0, "127.0.0.1", ok));
  r.url = "http://127.0.0.1:" + door.address().port;
  r.bucket = bucketOf();
  r.env = { CODER_ON: "on", CODER_USERS: Object.values(users).join(","), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: r.bucket, ...LINKED(r.url) };
  r.deps = { cloudPaused: true, container: () => ({ fetch: async () => Response.json({ error: "no cloud machine", paused: true }, { status: 503 }) }), dropMachine: async () => {}, authUser: async (req) => { const uid = req.headers.get("x-user") || "u1"; return { id: uid, email: users[uid] }; },
    fetchFn: async (u, o) => { if (String(u).startsWith(r.url)) { r.calls.push(new URL(String(u)).pathname); if (r.before) await r.before(new URL(String(u)).pathname); if (!r.up) throw new Error("connect ECONNREFUSED"); return fetch(u, o); } if (github && String(u).startsWith("https://api.github.com")) return github(String(u).slice(22), o || {}); return new Response("{}", { status: 404 }); } };
  r.go = (p, { user = "u1", method = "GET", body } = {}) => handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { method, headers: { Authorization: "Bearer ok", "content-type": "application/json", "x-user": user }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), r.env, {}, r.deps);
  r.json = async (...a) => { const res = await r.go(...a); return { status: res.status, ...(await res.json().catch(() => ({}))) }; };
  r.scratch = async (user) => (await r.json("projects", { method: "POST", body: { scratch: true }, user })).project.id;
  r.send = (id, text, o = {}) => r.json("projects/" + id + "/message", { method: "POST", body: { text, ...o.body }, user: o.user });
  r.state = (id, user) => r.json("projects/" + id + "/state?since=0", { user });
  r.until = async (id, user) => { let s; for (let i = 0; i < 400; i++) { s = await r.state(id, user); if (!s.running && s.project && s.project.status !== "running") return s; await sleep(20); } return s; };
  r.meta = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/meta.json");
  r.queue = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/queue.json") || [];
  r.events = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/events.json") || [];
  r.keys = (s) => [...r.bucket.m.keys()].filter((k) => k.includes(s));
  r.gate = async (n = 1) => { for (let i = 0; i < 400 && r.gates.length < n; i++) await sleep(20); assert.ok(r.gates.length >= n, "the job is working"); };
  r.open = () => { r.hold = null; for (const g of r.gates.splice(0)) g(); };
  let at = 0;
  r.tick = async ({ secret = SECRET } = {}) => {
    at = Math.max(at + 1, Date.now()); const body = '{"ready":[]}';
    const res = await handleCoder(new Request("https://gofarther.dev" + TICK_PATH, { method: "POST", headers: await signAsk(secret, TO_WORKER, { method: "POST", path: TICK_PATH, account: "", body }, { now: at }), body }), r.env, {}, r.deps);
    return { status: res.status, ...(await res.json().catch(() => ({}))) };
  };
  r.settle = async () => { for (let i = 0; i < 150; i++) { await sleep(40); await r.tick(); if (![...r.bucket.m.keys()].some((k) => /\/meta\.json$/.test(k) && r.bucket.read(k).status === "running") && !r.keys("coder/cloud-waiting/").length) return; } };
  r.sleepAll = async () => { r.skew += 20 * 60 * 1000; for (let i = 0; i < 100; i++) { await r.pool.sweep(); await sleep(20); if (!r.pool.status().awake) return; } };
  r.stop = () => { r.open(); door.closeAllConnections(); door.close(); for (const m of machines.values()) m.stop(); };
  return r;
}
export const put = (r, k, v) => r.bucket.put(k, JSON.stringify(v));
