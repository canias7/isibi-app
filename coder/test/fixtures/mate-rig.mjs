// MATE'S CLOUD WHOLE, FOR TESTS (2026-12-24): Coder's Worker, the real host door and pool (coder/host), and the real machine service
// behind them, with a stand-in model that is a list of answers. Only the driver is pretended (every account's "computer" is a machine
// service in this process). No network, no AI call.
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signAsk, TO_WORKER } from "../../src/gloopy-link.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
import { handleEnvApi, ENV_PATH } from "../../src/coder-envapi.mjs";
import { createApp } from "../../container/server.mjs";
import { canSet } from "../../container/gloopy-permissions.mjs";
import { makePool } from "../../host/pool.mjs";
import { memoryStore } from "../../host/store.mjs";
import { checkConfig } from "../../host/config.mjs";
import { askBusy } from "../../host/main.mjs";
import { makeServer } from "../../host/server.mjs";
import { TICK_PATH } from "../../host/ticker.mjs";

export const SECRET = "test-only-secret-".repeat(3);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

/** Storage with versions and conditional writes, as the live one has. */
export function bucketOf() {
  const m = new Map(); let n = 0;
  const cond = (o, k) => { if (o && o.onlyIf && !(o.onlyIf instanceof Headers) && o.onlyIf.etagMatches) return !!m.get(k) && m.get(k).etag === o.onlyIf.etagMatches; const h = o && o.onlyIf instanceof Headers ? o.onlyIf : null, cur = m.get(k); if (!h) return true; if (h.get("if-none-match") === "*") return !cur; const e = h.get("if-match"); return !e || (cur && '"' + cur.etag + '"' === e); };
  return { m, read: (k) => (m.has(k) ? JSON.parse(m.get(k).text) : null),
    async get(k, how) { const o = m.get(k), g = how && how.range; if (o && o.raw) { const b = g ? o.raw.subarray(g.offset, g.offset + g.length) : o.raw; return { etag: o.etag, httpEtag: '"' + o.etag + '"', size: b.length, body: b, text: async () => o.text, arrayBuffer: async () => b }; } return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.text.length, text: async () => o.text, json: async () => JSON.parse(o.text), arrayBuffer: async () => Buffer.from(o.text) } : null; },
    async head(k) { return m.has(k) ? { etag: m.get(k).etag } : null; },
    async put(k, v, o) { if (!cond(o, k)) return null; m.set(k, { text: typeof v === "string" ? v : Buffer.from(v).toString("latin1"), ...(typeof v === "string" ? {} : { raw: Buffer.from(v) }), etag: "e" + ++n }); return { etag: "e" + n, httpEtag: '"e' + n + '"' }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}

// (Each start of the service after a crash is a module of its own: it knows nothing of the jobs before.)
let fresh = 0;
/** The service's module as the computers run it now: each has its own list of jobs. */
export const serviceNow = () => import("../../container/server.mjs" + (fresh ? "?again=" + fresh : ""));
const madeBy = async () => (fresh ? (await serviceNow()).createApp : createApp);
export const LINKED = (url) => ({ GLOOPY_ON: "on", GLOOPY_HOST_URL: url, GLOOPY_HOST_SECRET: SECRET, GLOOPY_USERS: "me@x.y, two@x.y" });
// (`service`: more for each computer's own service, as a browser's folder.)
// (`home`: each computer has a home folder of its own, for what is kept there: a skill's files.)
export async function rig({ over = {}, users = { u1: "me@x.y", u2: "two@x.y", u3: "three@x.y" }, home = false, service = {} } = {}) {
  const r = { seen: [], gates: [], lost: [], hold: null, answer: () => say("Done."), up: true, skew: 0, driverLog: [], calls: [] };
  const machines = new Map(), on = new Set();
  const machine = async (name) => {
    if (machines.has(name)) return machines.get(name);
    const t = () => mkdtempSync(join(tmpdir(), "glc-")), dirs = { root: t(), gitRoot: t(), memRoot: t(), bgRoot: t() }, own = home ? t() : "";
    // (What its service asks of the Worker, files, the Vault and copies, goes to this one: never out to the internet. 2026-12-25.)
    // (A job's own calls go where worker.js sends them: that is where a skill's files come from. 2026-12-26.)
    const toWorker = async (u, o) => { const q = new Request(String(u), { ...o, body: o && o.body ? await new Response(o.body).arrayBuffer() : undefined }); return new URL(q.url).pathname === ENV_PATH ? handleEnvApi(q, r.env) : handleCoder(q, r.env, {}, r.deps); };
    const app = (make) => make({ ...dirs, ...service, ...(own ? { home: own } : {}), filesFetch: toWorker, vaultFetch: toWorker, send: async (req) => { r.seen.push(req); if (r.hold && r.hold(req)) await new Promise((ok) => r.gates.push(ok)); return r.answer(req); } });
    const m = { dirs, app: app(await madeBy()), off: false, async again() { fresh++; m.app = app(await madeBy()); } }, srv = http.createServer((q, s) => (m.off ? q.socket.destroy() : m.app(q, s)));
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    machines.set(name, { srv, m, url: "http://127.0.0.1:" + srv.address().port });
    return machines.get(name);
  };
  const driver = { name: "pretend", refuse: () => "", image: () => "s1", async ready() {}, async create(m) { r.driverLog.push("create " + m.account); }, async start(m) { r.driverLog.push("start " + m.account); on.add(m.name); const c = await machine(m.name); c.m.off = false; return { url: c.url, how: "" }; }, async sleep(m) { r.driverLog.push("sleep " + m.account); on.delete(m.name); }, async close(m) { on.delete(m.name); }, async kill(m) { on.delete(m.name); }, async alive(m) { return on.has(m.name); }, async address(m) { return machines.get(m.name).url; }, async list() { return []; }, async renew(m, how) { r.driverLog.push(how + " " + m.account); }, async remove(m) { r.driverLog.push("remove " + m.account); } };
  r.driver = driver; r.machine = machine;
  r.pool = makePool({ config: checkConfig(over), driver, store: memoryStore(), freeDiskGb: async () => 500, now: () => Date.now() + r.skew, askBusy });
  const door = makeServer({ pool: r.pool, secret: SECRET, started: Date.now() - 5000 });
  await new Promise((ok) => door.listen(0, "127.0.0.1", ok));
  r.url = "http://127.0.0.1:" + door.address().port;
  r.bucket = bucketOf();
  r.env = { CODER_ON: "on", CODER_USERS: Object.values(users).join(","), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: r.bucket, ...LINKED(r.url) };
  r.deps = { cloudPaused: true, container: () => { throw new Error("Coder's cloud is paused: no machine of its own"); }, authUser: async (req) => { const uid = req.headers.get("x-user") || "u1"; return { id: uid, email: users[uid] }; },
    fetchFn: async (u, o) => { if (String(u).startsWith(r.url)) { r.calls.push(new URL(String(u)).pathname); if (r.before) await r.before(new URL(String(u)).pathname); if (!r.up) throw new Error("connect ECONNREFUSED"); return fetch(u, o); } if (r.world) { const a = await r.world(String(u), o); if (a) return a; } return new Response("{}", { status: 404 }); } };
  r.go = (p, { user = "u1", method = "GET", body } = {}) => handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { method, headers: { Authorization: "Bearer ok", "content-type": "application/json", "x-user": user }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), r.env, {}, r.deps);
  r.json = async (...a) => { const res = await r.go(...a); return { status: res.status, ...(await res.json().catch(() => ({}))) }; };
  r.send = (id, text, o = {}) => r.json("projects/" + id + "/message", { method: "POST", body: { text, ...o.body }, user: o.user });
  r.state = (id, user) => r.json("projects/" + id + "/state?since=0", { user });
  r.until = async (id, user) => { let s; for (let i = 0; i < 300; i++) { s = await r.state(id, user); if (!s.running && s.project && s.project.status !== "running") return s; await sleep(20); } return s; };
  r.meta = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/meta.json");
  // THE PERMISSIONS PAGE'S CHOICES: a row on the page is set as the page sets it; one that is off the page is as somebody left it before,
  // written in the record itself (2026-12-28).
  r.perms = async (set, { user = "u1", at = "coder/" + user + "/gloopy/permissions.json", id = "gloopy-main" } = {}) => {
    const has = Object.fromEntries(Object.entries(set).filter(([k, m]) => canSet(k, m))), was = Object.fromEntries(Object.entries(set).filter(([k]) => !(k in has)));
    if (Object.keys(was).length) await r.bucket.put(at, JSON.stringify({ ...(r.bucket.read(at) || {}), ...was }));
    return Object.keys(has).length ? r.json("projects/" + id + "/permissions", { method: "POST", body: { set: has }, user }) : r.json("projects/" + id + "/permissions", { user });
  };
  r.queue = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/queue.json") || [];
  r.events = (id, uid = "u1") => r.bucket.read("coder/" + uid + "/" + id + "/events.json") || [];
  // (What each job was asked: the owner's words since the last answer.)
  r.words = () => r.seen.map((q) => q.messages.slice(q.messages.findLastIndex((m) => m.role === "assistant") + 1).filter((m) => m.role === "user").map((m) => String(m.content)).join("\n"));
  r.gate = async (n = 1) => { for (let i = 0; i < 300 && r.gates.length < n; i++) await sleep(20); assert.ok(r.gates.length >= n, "the job is working"); };
  r.open = () => { r.hold = null; for (const g of r.gates.splice(0)) g(); };
  // THE COMPUTER STOPS IN THE MIDDLE: its service alone (it starts again at once, on the same disk) or, `whole`, the computer too, which
  // then sleeps until the next message wakes it. The job it ran is gone either way.
  r.crash = async ({ whole = false } = {}) => { for (const [name, x] of [...machines]) { await x.m.again(); if (whole) { on.delete(name); x.m.off = true; x.srv.closeAllConnections(); } } r.hold = null; r.lost.push(...r.gates.splice(0)); };
  let at = 0;
  r.tickAsk = async ({ secret = SECRET, now, body = '{"ready":[]}' } = {}) => { at = Math.max(at + 1, now === undefined ? Date.now() : now); return new Request("https://gofarther.dev" + TICK_PATH, { method: "POST", headers: await signAsk(secret, TO_WORKER, { method: "POST", path: TICK_PATH, account: "", body }, { now: now === undefined ? at : now }), body }); };
  r.tick = async (o) => { const res = await handleCoder(await r.tickAsk(o), r.env, {}, r.deps); return { status: res.status, ...(await res.json()) }; };
  // (Ticks until every chat is still, as the host does with every tab closed.)
  r.settle = async () => { for (let i = 0; i < 100; i++) { await sleep(40); await r.tick(); const busy = [...r.bucket.m.keys()].filter((k) => /\/gloopy-[^/]+\/meta\.json$/.test(k)).some((k) => r.bucket.read(k).status === "running"); if (!busy && ![...r.bucket.m.keys()].some((k) => k.startsWith("coder/gloopy-waiting/"))) return; } throw new Error("never still: " + JSON.stringify([...r.bucket.m.keys()].filter((k) => k.startsWith("coder/gloopy-waiting/") || /\/gloopy-[^/]+\/meta\.json$/.test(k)).map((k) => [k, r.bucket.read(k)])).slice(0, 1500)); };
  r.schedule = (uid, over2) => { const s = { id: "s" + Math.random().toString(36).slice(2, 12).padEnd(10, "0"), name: "News", task: "Read the news.", tz: "UTC", every: "day", time: "09:00", next: Date.now() - 1000, at: Date.now() - 86400000, last: 0, runs: 0, ...over2 }; return s; };
  r.stop = () => { r.open(); for (const g of r.lost.splice(0)) g(); /* (a crashed job's model call ends too, or its look for a Stop keeps this process alive) */ door.closeAllConnections(); door.close(); for (const m of machines.values()) { m.srv.closeAllConnections(); m.srv.close(); } };
  return r;
}
