// CODER'S CLOUD CHATS ON THE OWN HOST (2026-12-24): Coder's Worker, the real host door and pool (coder/host), and the real
// machine service of each chat behind them, with a stand-in model that is a list of answers. Pretended: the driver, and the
// front of the machine (container/coder-hub.mjs has its own test), which here only sends each chat's calls to its service.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signAsk, TO_WORKER } from "../src/gloopy-link.mjs";
import { handleCoder, chatScope, SCRATCH_NAME } from "../src/coder-routes.mjs";
import { coderCloudOf, cloudWaitWords, readCloudLine, CLOUD_DROP, DROP_WAKE_MS, DISK_FULL } from "../src/coder-cloud.mjs";
import { noticeChat, peekNotices } from "../src/coder-artifact-share.mjs";
import { createApp } from "../container/server.mjs";
import { makePool } from "../host/pool.mjs";
import { memoryStore } from "../host/store.mjs";
import { checkConfig } from "../host/config.mjs";
import { askBusy } from "../host/main.mjs";
import { makeServer } from "../host/server.mjs";
import { TICK_PATH } from "../host/ticker.mjs";

const SECRET = "test-only-secret-".repeat(3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const run = (command) => say("", [{ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name: "bash", arguments: JSON.stringify({ command, description: "Runs it" }) } }]);

function bucketOf() {
  const m = new Map(); let n = 0;
  const cond = (o, k) => { const h = o && o.onlyIf instanceof Headers ? o.onlyIf : null, cur = m.get(k); if (!h) return true; if (h.get("if-none-match") === "*") return !cur; const e = h.get("if-match"); return !e || (cur && '"' + cur.etag + '"' === e); };
  return { m, read: (k) => (m.has(k) ? JSON.parse(m.get(k).text) : null),
    async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.text.length, text: async () => o.text, json: async () => JSON.parse(o.text), arrayBuffer: async () => Buffer.from(o.text) } : null; },
    async head(k) { return m.has(k) ? { etag: m.get(k).etag } : null; },
    async put(k, v, o) { if (!cond(o, k)) return null; m.set(k, { text: typeof v === "string" ? v : Buffer.from(v).toString("latin1"), etag: "e" + ++n }); return { etag: "e" + n, httpEtag: '"e' + n + '"' }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const LINKED = (url) => ({ CODER_CLOUD_ON: "on", GLOOPY_HOST_URL: url, GLOOPY_HOST_SECRET: SECRET, CODER_CLOUD_USERS: "me@x.y, two@x.y" });
async function rig({ over = {}, users = { u1: "me@x.y", u2: "two@x.y", u3: "three@x.y" } } = {}) {
  const r = { seen: [], gates: [], hold: null, answer: () => say("Done."), up: true, skew: 0, driverLog: [], calls: [], dropped: [], turnSays: null };
  const machines = new Map();
  const listen = async (h) => { const s = http.createServer(h); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { s, url: "http://127.0.0.1:" + s.address().port }; };
  // One account's machine: /c/<chat>/… goes to that chat's own service.
  const machine = async (name) => {
    if (machines.has(name)) return machines.get(name);
    const chats = new Map(), all = [];
    const service = async (id) => { if (!chats.has(id)) { const t = () => mkdtempSync(join(tmpdir(), "ccl-")); const x = await listen(createApp({ root: t(), gitRoot: t(), memRoot: t(), bgRoot: t(), send: async (req) => { if (/most likely send you next/.test(String(req.messages.at(-1).content))) return say("NONE"); r.seen.push({ ...req, chat: id, machine: name }); if (r.hold && r.hold(id)) await new Promise((ok) => r.gates.push(ok)); return r.answer(req, id); } })); chats.set(id, x); all.push(x); } return chats.get(id); };
    const front = await listen(async (req, res) => {
      const bits = []; for await (const c of req) bits.push(c); const body = Buffer.concat(bits), out = (st, d) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(d)); };
      const m = /^\/c\/([a-z0-9-]+)(\/.*)$/.exec(req.url);
      if (req.url === "/drop") { const id = JSON.parse(body).chat; r.dropped.push(name + ":" + id); chats.delete(id); return out(200, { ok: true }); }
      if (req.url === "/busy") { const l = await Promise.all([...chats.values()].map((x) => fetch(x.url + "/busy").then((y) => y.json()))); return out(200, { busy: l.some((x) => x.busy), working: l.reduce((n, x) => n + (x.working || 0), 0), workingMs: 0, idleMs: 1e9 }); }
      if (!m) return out(200, { ok: true });
      if (m[2] === "/turn" && r.turnSays) return out(...r.turnSays);
      const a = await fetch((await service(m[1])).url + m[2], { method: req.method, headers: { "content-type": "application/json" }, body: req.method === "GET" ? undefined : body });
      res.writeHead(a.status, { "content-type": a.headers.get("content-type") || "application/json" }); res.end(Buffer.from(await a.arrayBuffer()));
    });
    machines.set(name, { url: front.url, stop: () => { for (const x of [...all, front]) { x.s.closeAllConnections(); x.s.close(); } } });
    return machines.get(name);
  };
  const driver = { name: "pretend", refuse: () => "", image: () => "s1", async ready() {}, async create(m) { r.driverLog.push("create " + m.account + " " + m.kind); }, async start(m) { r.driverLog.push("start " + m.account + " " + m.kind); return { url: (await machine(m.name)).url, how: "" }; }, async sleep(m) { r.driverLog.push("sleep " + m.account + " " + m.kind); return true; }, async kill() {}, async remove(m) { r.driverLog.push("remove " + m.account + " " + m.kind); }, async list() { return []; }, async alive() { return true; } };
  r.pool = makePool({ config: checkConfig(over), driver, store: memoryStore(), freeDiskGb: async () => 500, now: () => Date.now() + r.skew, askBusy });
  const door = makeServer({ pool: r.pool, secret: SECRET, started: Date.now() - 5000 });
  await new Promise((ok) => door.listen(0, "127.0.0.1", ok));
  r.url = "http://127.0.0.1:" + door.address().port;
  r.bucket = bucketOf();
  r.env = { CODER_ON: "on", CODER_USERS: Object.values(users).join(","), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: r.bucket, ...LINKED(r.url) };
  r.deps = { cloudPaused: true, container: () => ({ fetch: async () => Response.json({ error: "no cloud machine", paused: true }, { status: 503 }) }), dropMachine: async () => {}, authUser: async (req) => { const uid = req.headers.get("x-user") || "u1"; return { id: uid, email: users[uid] }; },
    fetchFn: async (u, o) => { if (String(u).startsWith(r.url)) { r.calls.push(new URL(String(u)).pathname); if (!r.up) throw new Error("connect ECONNREFUSED"); return fetch(u, o); } return new Response("{}", { status: 404 }); } };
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
const put = (r, k, v) => r.bucket.put(k, JSON.stringify(v));

test("off, half set up, or not on the list: exactly as before, and no host is asked", async () => {
  const r = await rig();
  try {
    await put(r, "coder/u1/old-cloud-1/meta.json", { id: "old-cloud-1", title: "x", status: "idle", turn: 1, repo: "a/b", branch: "coder/old-cloud-1", base: "main" });
    await put(r, "coder/u3/old-cloud-1/meta.json", { id: "old-cloud-1", title: "x", status: "idle", turn: 1, repo: "a/b", branch: "coder/old-cloud-1", base: "main" });
    const full = r.env, base = { ...full }; for (const k of Object.keys(LINKED(""))) delete base[k];
    const all = async (user) => { const out = []; for (const [p, o] of [["projects", {}], ["projects", { method: "POST", body: { scratch: true } }], ["projects", { method: "POST", body: { repo: "a/b" } }], ["projects/old-cloud-1", {}], ["projects/old-cloud-1/message", { method: "POST", body: { text: "hi" } }], ["projects/old-cloud-1/state?since=0", {}], ["projects/old-cloud-1/queue", { method: "POST", body: { flush: true } }]]) { const x = await r.go(p, { user, ...o }); out.push([p, x.status, await x.text()]); } return out; };
    r.env = base; const today = await all("u1");
    assert.match(today[0][2], /"cloudPaused":true/); for (const x of today.slice(1).filter((y) => y[0] !== "projects/old-cloud-1")) assert.deepEqual([x[1], JSON.parse(x[2]).paused], [503, true], x[0]);
    assert.equal((await r.tick()).status, 404, "the tick's address is not there");
    for (const change of [{ CODER_CLOUD_ON: "" }, { CODER_CLOUD_ON: "true" }, { GLOOPY_HOST_SECRET: "short" }, { GLOOPY_HOST_URL: "http://host.example" }, { CODER_CLOUD_USERS: "" }]) { r.env = { ...full, ...change }; assert.deepEqual(await all("u1"), today, JSON.stringify(change)); }
    r.env = full; assert.deepEqual(await all("u3"), today, "not on the list");
    assert.deepEqual(r.calls, []);
    const p = await r.json("projects"); assert.ok(p.cloud === true && !p.cloudPaused);
    assert.equal((await r.json("gloopy")).paused, true, "Gloopy has its own switch");
    r.env = { ...full, CODER_CLOUD_ON: "", GLOOPY_ON: "on", GLOOPY_USERS: "me@x.y" }; assert.equal((await r.json("projects")).cloudPaused, true, "and Gloopy's opens nothing for Coder");
  } finally { r.stop(); }
});
test("from scratch: no GitHub, a chat of its own with its files kept between messages; asked for twice, made once", async () => {
  const r = await rig();
  try {
    const [a, b] = [await r.json("projects", { method: "POST", body: { scratch: true, cid: "new-chat-0001" } }), await r.json("projects", { method: "POST", body: { scratch: true, cid: "new-chat-0001" } })];
    assert.equal(a.project.id, b.project.id); assert.equal(a.project.name, SCRATCH_NAME); assert.ok(!a.project.where); const id = a.project.id;
    await put(r, "coder/u1/rules/" + chatScope(a.project) + ".json", { allow: ["Bash", "Edit"] });
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("Made it.") : run("echo one > a.txt; ls"));
    assert.equal((await r.send(id, "make a file")).status, 200); const s = await r.until(id); assert.equal(s.project.turn, 1); assert.match(JSON.stringify(r.events(id)), /Made it/);
    const sys = JSON.stringify(r.seen[0].messages[0]); assert.match(sys, /STARTED FROM SCRATCH/); const tools = r.seen[0].tools.map((t) => t.function.name); for (const n of ["pull_request", "push_branch", "remote_trigger"]) assert.ok(!tools.includes(n), n);
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("It says: " + JSON.stringify(q.messages.at(-1).content)) : run("cat a.txt"));
    await r.send(id, "read it"); await r.until(id); assert.match(JSON.stringify(r.events(id)), /It says: .*one/);
    assert.equal(r.meta(id).pr, null); assert.ok(!r.events(id).some((e) => /GitHub/.test(String(e.text))), "not a word of GitHub");
    assert.equal(chatScope(r.meta(id)), "scratch-" + id, "its memory and rules are its own");
  } finally { r.stop(); }
});
test("one machine for an account, all its chats at once in it; another account's never, by any address", async () => {
  const r = await rig({ over: { totalMemoryMb: 32768 } });
  try {
    const [a, b, c] = [await r.scratch(), await r.scratch(), await r.scratch("u2")]; r.hold = () => true;
    await Promise.all([r.send(a, "job a"), r.send(b, "job b"), r.send(c, "job c", { user: "u2" })]); await r.gate(3);
    assert.deepEqual(r.driverLog.filter((x) => /^create/.test(x)).sort(), ["create u1 coder", "create u2 coder"]);
    assert.equal(new Set(r.seen.map((x) => x.machine)).size, 2); r.open(); await r.until(a); await r.until(b); await r.until(c, "u2");
    const calls = r.calls.length;
    for (const [p, o] of [["", {}], ["/state?since=0", {}], ["/message", { method: "POST", body: { text: "hi" } }], ["/stop", { method: "POST", body: {} }], ["/queue", { method: "POST", body: { flush: true } }], ["", { method: "DELETE" }]]) assert.equal((await r.json("projects/" + c + p, o)).status, 404, p);
    assert.equal(r.calls.length, calls, "the host was not even asked"); assert.ok(r.meta(c, "u2"));
    assert.throws(() => coderCloudOf(r.env).chat("u1", "../busy"), /not a chat/); assert.throws(() => coderCloudOf(r.env).chat("u1", c + "/../../x"), /not a chat/);
  } finally { r.stop(); }
});
test("the host is off: the message is kept and said once, the chat shows in the list, what comes after goes behind it, and all goes out in order when it is back", async () => {
  const r = await rig();
  try {
    const id = await r.scratch(); r.up = false;
    const w = await r.send(id, "build a shop", { body: { mid: "mid-shop-0001" } }); assert.deepEqual([w.status, w.queued, w.project.status, w.project.title], [200, true, "idle", "build a shop"]);
    await r.send(id, "build a shop", { body: { mid: "mid-shop-0001" } }); await r.send(id, "with a cart");
    assert.deepEqual(r.queue(id).map((q) => q.text), ["build a shop", "with a cart"]);
    const notes = r.events(id).filter((e) => e.type === "note"); assert.deepEqual(notes.map((n) => n.text), [cloudWaitWords({ why: "offline" })]);
    assert.ok(!(await r.json("projects")).projects.find((p) => p.id === id).empty);
    const pic = await r.send(await r.scratch(), "look", { body: { images: [{ type: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==" }] } }); assert.equal(pic.status, 503); assert.match(pic.error, /can't wait/);
    await r.tick(); assert.equal(r.queue(id).length, 2); r.up = true; await r.settle();
    assert.equal(r.seen.length, 1); assert.match(JSON.stringify(r.seen[0].messages), /build a shop\\n\\nwith a cart/); assert.deepEqual(r.queue(id), []); assert.deepEqual(await readCloudLine(r.bucket, "u1"), []); assert.equal(r.meta(id).turn, 1);
  } finally { r.stop(); }
});
test("a watched page's news is kept while a message waits in line, or doesn't start, and goes with it once", async () => {
  const r = await rig();
  try {
    const id = await r.scratch(); await noticeChat(r.bucket, "u1", id, "The page Plan has a new version."); r.up = false;
    assert.equal((await r.send(id, "carry on")).queued, true); assert.ok(await peekNotices(r.bucket, "u1", id), "still there");
    assert.notEqual((await r.json("projects/" + id + "/message", { method: "POST", body: { pageNotice: true } })).status, 200); assert.ok(await peekNotices(r.bucket, "u1", id));
    r.up = true; r.turnSays = [500, { error: "no" }]; await r.tick(); assert.ok(await peekNotices(r.bucket, "u1", id), "a start that failed took nothing");
    r.turnSays = null; await r.settle(); assert.match(JSON.stringify(r.seen[0].messages), /Plan has a new version[^]*carry on/); assert.equal(await peekNotices(r.bucket, "u1", id), null);
    await r.send(id, "and now"); await r.until(id); const times = (words) => JSON.stringify(r.seen.at(-1).messages).split(words).length - 1; assert.equal(times("Plan has a new version"), 1, "told once");
    await noticeChat(r.bucket, "u1", id, "The page Plan has a comment."); await r.json("projects/" + id + "/message", { method: "POST", body: { pageNotice: true } }); await r.until(id);
    assert.equal(times("Plan has a comment"), 1, "its own turn says it once"); assert.equal(await peekNotices(r.bucket, "u1", id), null);
  } finally { r.stop(); }
});
test("every machine in use: the next account waits, told its place, and starts by itself when one is free", async () => {
  const r = await rig();
  try {
    const a = await r.scratch(), b = await r.scratch("u2"); r.hold = (id) => id === a; await r.send(a, "long job"); await r.gate();
    const w = await r.send(b, "mine too", { user: "u2" }); assert.equal(w.queued, true); assert.match(r.events(b, "u2")[0].text, /^Every cloud computer is busy right now/);
    assert.deepEqual([r.driverLog.includes("start u2 coder"), r.meta(b, "u2").status], [false, "idle"]);
    r.open(); await r.until(a); await r.sleepAll(); await r.settle(); assert.equal(r.meta(b, "u2").turn, 1); assert.match(JSON.stringify(r.events(b, "u2")), /Done\./);
  } finally { r.stop(); }
});
test("the disk is full: said, with what to do, and the chat can go on", async () => {
  const r = await rig();
  try { const id = await r.scratch(); r.turnSays = [507, { error: "disk", free: 1, total: 2 }]; const w = await r.send(id, "hi"); assert.deepEqual([w.status, w.error], [507, DISK_FULL]); assert.equal(r.meta(id).status, "idle"); r.turnSays = null; assert.equal((await r.send(id, "hi")).status, 200); await r.until(id); assert.equal(r.meta(id).turn, 1); } finally { r.stop(); }
});
test("a deleted chat's files go at once, or later when the machine sleeps; never a machine made only for that", async () => {
  const r = await rig();
  try {
    const [a, b, c] = [await r.scratch(), await r.scratch(), await r.scratch()];
    assert.equal((await r.json("projects/" + c, { method: "DELETE" })).ok, true); assert.deepEqual([r.keys(CLOUD_DROP), r.driverLog], [[], []], "nothing to delete, no machine");
    for (const id of [a, b]) { await r.send(id, "hi"); await r.until(id); }
    await r.json("projects/" + a, { method: "DELETE" }); assert.match(r.dropped[0], new RegExp(":" + a + "$")); assert.deepEqual(r.keys(a), []);
    await r.sleepAll(); assert.equal(r.pool.look("u1:coder").state, "asleep");
    await r.json("projects/" + b, { method: "DELETE" }); const [k] = r.keys(CLOUD_DROP); assert.ok(k); assert.equal(r.dropped.length, 1);
    await r.tick(); assert.equal(r.pool.look("u1:coder").state, "asleep", "not woken for it yet");
    await put(r, k, { ...r.bucket.read(k), at: Date.now() - DROP_WAKE_MS - 1 }); await r.tick(); assert.match(r.dropped[1], new RegExp(":" + b + "$")); assert.deepEqual(r.keys(CLOUD_DROP), []);
  } finally { r.stop(); }
});
test("the tick: signed or refused; a job is saved with every tab closed; a chat's scheduled prompt runs, a cloud scheduled task never", async () => {
  const r = await rig();
  try {
    assert.equal((await r.tick({ secret: "another-secret-".repeat(4) })).status, 401);
    const id = await r.scratch(); await r.send(id, "hi"); for (let i = 0; i < 100 && r.meta(id).status === "running"; i++) { await sleep(40); await r.tick(); }
    assert.equal(r.meta(id).status, "idle"); assert.match(JSON.stringify(r.events(id)), /Done\./);
    const cron = { id: "abcd1234", cron: "* * * * *", prompt: "look again", recurring: false, next: Date.now() - 1000, at: Date.now() - 60000, tz: "UTC" };
    await put(r, "coder/u1/" + id + "/crons.json", { items: [cron] }); await put(r, "coder/cron-due/u1__" + id + ".json", { uid: "u1", email: "me@x.y", chat: id, next: cron.next });
    await put(r, "coder/cron-due/u3__zzz-1.json", { uid: "u3", email: "three@x.y", chat: "zzz-1", next: 1 }); await put(r, "coder/trigger-due/u1.json", { uid: "u1", email: "me@x.y", next: 1 });
    const t = await r.tick(); assert.equal(t.coder.prompts.started, 1, JSON.stringify(t)); assert.equal(t.coder.prompts.triggers, 0); await r.until(id); assert.match(JSON.stringify(r.seen.at(-1).messages), /look again/);
    assert.ok(r.bucket.read("coder/trigger-due/u1.json") && r.bucket.read("coder/cron-due/u3__zzz-1.json"), "left as they are");
  } finally { r.stop(); }
});
test("an account that is gone: its machines go at the next tick, with Gloopy's switch off too", async () => {
  const r = await rig();
  try { const id = await r.scratch(); await r.send(id, "hi"); await r.until(id); await put(r, "coder/gloopy-erase/u1.json", { at: 1 }); await r.tick(); assert.ok(r.driverLog.includes("remove u1 coder"), r.driverLog.join()); assert.deepEqual(r.keys("gloopy-erase"), []); } finally { r.stop(); }
});
test("a local chat never reaches the host, deleted or not", async () => {
  const r = await rig();
  try {
    const c = (await r.json("projects", { method: "POST", body: { where: "local", folder: "/home/me/x", computer: "Mine", computerId: "a1b2c3d4e5f60718a1b2c3d4e5f60718" } })).project; assert.equal(c.where, "local");
    await r.json("projects/" + c.id + "/message", { method: "POST", body: { text: "hi" } }); await r.json("projects/" + c.id, { method: "DELETE" }); assert.deepEqual(r.calls, []); assert.deepEqual(r.keys(CLOUD_DROP), []);
  } finally { r.stop(); }
});

test("a project's branches for the page: only while cloud chats are on, only with GitHub connected; the sign-in stays on the Worker", async () => {
  const { saveConnection } = await import("../src/coder-github.mjs");
  const r = await rig(), asked = [], KEY = Buffer.alloc(32, 7).toString("base64"), bucket = bucketOf();
  const ask = async (uid, q, over = {}) => {
    const env = { CODER_ON: "on", CODER_USERS: "me@x.y,two@x.y,three@x.y", CODER_TOKEN_KEY: KEY, GITHUB_APP_CLIENT_ID: "practice", GITHUB_APP_CLIENT_SECRET: "practice", CODER_PUBLIC_URL: "https://gofarther.dev", CODER_BUCKET: bucket, ...LINKED("http://127.0.0.1:1"), ...over };
    const fetchFn = async (url, init) => {
      asked.push([String(url), new Headers(init && init.headers).get("authorization")]);
      if (/\/branches/.test(url)) return Response.json([{ name: "next" }, { name: "main" }, { name: "coder/shop-1" }, { name: "bad name;rm" }]);
      return /\/repos\/me\/shop$/.test(url) ? Response.json({ default_branch: "main" }) : new Response("{}", { status: 404 });
    };
    return handleCoder(new Request("https://gofarther.dev/api/coder/github/branches?repo=" + encodeURIComponent(q)), env, { waitUntil() {} }, { authUser: async () => ({ id: uid, email: { u1: "me@x.y", u3: "three@x.y" }[uid] }), cloudPaused: true, fetchFn });
  };
  try {
    assert.equal((await ask("u1", "me/shop", { CODER_CLOUD_ON: "" })).status, 503); assert.equal((await ask("u3", "me/shop")).status, 503, "not on the list");
    { const x = await ask("u1", "me/shop"); assert.equal(x.status, 409, await x.text()); } assert.equal(asked.length, 0);
    await saveConnection({ CODER_TOKEN_KEY: KEY }, bucket, "u1", { access: "practice-token-1224", refresh: "", expires: 0, refreshExpires: 0 }, "me");
    assert.equal((await ask("u1", "../../user")).status, 400); assert.equal(asked.length, 0);
    const a = await ask("u1", "me/shop"), text = await a.text();
    assert.deepEqual(JSON.parse(text), { ok: true, base: "main", branches: ["main", "next"] }, "none of Coder's own, no odd names");
    assert.ok(asked.every(([u, h]) => u.startsWith("https://api.github.com/repos/me/shop") && /practice-token-1224/.test(h))); assert.doesNotMatch(text, /practice-token/);
    assert.equal((await ask("u1", "me/other")).status, 404);
  } finally { r.stop(); }
});
