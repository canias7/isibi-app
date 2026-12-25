// CODER'S MACHINE ON THE HOST, WITH ALL OF AN ACCOUNT'S CLOUD CHATS IN IT (2026-12-24): container/coder-hub.mjs, with a small
// stand-in for each chat's service. (The walls themselves need a machine that may make them: host/trial-coder.mjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeHub, busyOf, WALLS } from "../container/coder-hub.mjs";
import { quietOf } from "../container/machine-quiet.mjs";
import { holdDecision } from "../src/coder-watch.mjs";
import { createArgs, KEEP_CHATS } from "../host/driver-container.mjs";
import { settingsPage } from "../host/driver-microvm.mjs";

const KEY = "machine-key-0123456789";
// Its files are in its own CODER_DATA; /say answers what it was started with; /hang never ends; /work makes it busy.
const FAKE = `import http from "node:http"; import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
let busy = 0; const D = process.env.CODER_DATA; mkdirSync(D, { recursive: true });
const s = http.createServer(async (q, r) => { let b = ""; for await (const c of q) b += c; const p = q.url.split("?")[0]; const out = (x, st = 200) => { r.writeHead(st, { "content-type": "application/json", "x-coder-machine": "1" }); r.end(JSON.stringify(x)); };
  if (q.headers["x-coder-key"] !== process.env.CODER_CONTROL_KEY) return out({ error: "not allowed" }, 403);
  if (p === "/busy") return out({ busy: busy > 0, working: busy, workingMs: busy ? 5 : 0, idleMs: 1 });
  if (p === "/work") { busy = Number(b); return out({ ok: true }); }
  if (p === "/crash") process.exit(3);
  if (p === "/keep") { writeFileSync(D + "/kept", b); return out({ ok: true }); }
  if (p === "/stream") { r.writeHead(200, { "content-type": "text/event-stream" }); r.write("data: 1\\n\\n"); return setTimeout(() => r.end("data: 2\\n\\n"), 20); }
  let kept = ""; try { kept = readFileSync(D + "/kept", "utf8"); } catch {}
  out({ pid: process.pid, data: D, port: process.env.CODER_PORT, dev: process.env.PORT, key: process.env.CODER_CONTROL_KEY, path: q.url, body: b, kept, secret: process.env.HUB_SECRET || "" }); });
s.listen(Number(process.env.CODER_PORT), "127.0.0.1"); process.on("SIGTERM", () => process.exit(0));`;
let nextPort = 21000 + (process.pid % 200) * 40;
async function rig(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hub-")), server = join(dir, "service.mjs"), r = { disk: { free: 9e9, total: 5e10 }, skew: 0, log: [] };
  writeFileSync(server, FAKE);
  r.base = join(dir, "data"); mkdirSync(r.base);
  r.hub = makeHub({ key: KEY, base: r.base, server, env: { PATH: process.env.PATH }, root: false, firstPort: (nextPort += 40), diskFree: () => r.disk, now: () => Date.now() + r.skew, log: (s) => r.log.push(s), ...over });
  const srv = http.createServer(r.hub.handle); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  r.ask = async (method, path, body, key = KEY) => { const x = await fetch("http://127.0.0.1:" + srv.address().port + path, { method, headers: { "x-coder-key": key }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }); const t = await x.text(); let d = null; try { d = JSON.parse(t); } catch { /* text */ } return { status: x.status, d, t }; };
  r.stop = async () => { await r.hub.stop(); srv.closeAllConnections(); srv.close(); };
  return r;
}

test("each chat has a service, a folder, a port and a key of its own; the machine's key opens the hub only", async () => {
  const r = await rig();
  try {
    assert.equal((await r.ask("POST", "/c/chat-a/say", "x", "wrong")).status, 403);
    const [a, b] = await Promise.all(["chat-a", "chat-b"].map((c) => r.ask("POST", "/c/" + c + "/say?x=1", "hello")));
    assert.deepEqual([a.status, a.d.path, a.d.body], [200, "/say?x=1", "hello"]);
    for (const k of ["pid", "data", "port", "dev", "key"]) assert.notEqual(a.d[k], b.d[k], k);
    assert.ok(a.d.key !== KEY && a.d.data === join(r.base, "chats", "chat-a", "data"));
    await r.ask("POST", "/c/chat-a/keep", "mine"); assert.equal((await r.ask("POST", "/c/chat-b/say")).d.kept, "");
    assert.equal((await r.ask("POST", "/c/chat-a/say")).d.pid, a.d.pid, "the same service goes on");
    assert.equal((await r.ask("GET", "/c/chat-a/stream")).t, "data: 1\n\ndata: 2\n\n");
    for (const p of ["/c/../say", "/c/A/say", "/say", "/c/chat-a"]) assert.equal((await r.ask("POST", p)).status, 404, p);
  } finally { await r.stop(); }
});
test("a look starts nothing", async () => {
  const r = await rig();
  try {
    const s = await r.ask("GET", "/c/chat-a/state?project=chat-a&since=7"); assert.deepEqual([s.d.running, s.d.next, s.d.asleep], [false, 7, true]);
    assert.equal((await r.ask("POST", "/c/chat-a/stop")).d.running, false); assert.equal(r.hub.live.size, 0);
    assert.equal((await r.ask("GET", "/busy")).d.busy, false);
  } finally { await r.stop(); }
});
test("a service that ends is started again, with its chat's files", async () => {
  const r = await rig();
  try {
    await r.ask("POST", "/c/chat-a/keep", "still here"); assert.equal((await r.ask("POST", "/c/chat-a/crash")).status, 502);
    assert.equal((await r.ask("POST", "/c/chat-a/say")).d.kept, "still here");
  } finally { await r.stop(); }
});
test("a message that finds its chat's service just ended starts it again and arrives once; one cut in the middle is said, never sent twice", async () => {
  let code = "", n = 0; const r = await rig({ fetchFn: async (u, o) => {
    if (code && /\/say$/.test(String(u))) { const c = code; code = ""; n++; for (const l of r.hub.live.values()) l.child.kill("SIGKILL"); throw Object.assign(new TypeError("fetch failed"), { cause: { code: c } }); }
    return fetch(u, o);
  } });
  try {
    await r.ask("POST", "/c/chat-a/keep", "still here"); const first = (await r.ask("POST", "/c/chat-a/say")).d;
    code = "ECONNREFUSED"; const a = await r.ask("POST", "/c/chat-a/say", "hello");
    assert.deepEqual([a.status, a.d.body, a.d.kept, n], [200, "hello", "still here", 1]); assert.notEqual(a.d.pid, first.pid);
    code = "ECONNRESET"; assert.deepEqual([(await r.ask("POST", "/c/chat-a/say", "again")).status, n], [502, 2]);
    assert.equal((await r.ask("POST", "/c/chat-a/say", "next")).d.body, "next");
    assert.ok([...r.hub.live.values()].every((l) => l.inflight === 0), "nothing counted as still going");
  } finally { await r.stop(); }
});
test("asleep only when no chat works; an idle chat's service is ended, a working one's never", async () => {
  const r = await rig();
  try {
    await r.ask("POST", "/c/chat-a/say"); await r.ask("POST", "/c/chat-b/work", "1");
    const b = (await r.ask("GET", "/busy")).d; assert.deepEqual([b.working, b.chats, holdDecision(b).hold], [1, 2, true]);
    r.skew = 6 * 60 * 1000; await r.hub.sweep(); assert.deepEqual([...r.hub.live.keys()], ["chat-b"]);
    await r.ask("POST", "/c/chat-b/work", "0"); assert.equal(holdDecision((await r.ask("GET", "/busy")).d).hold, false);
  } finally { await r.stop(); }
});
test("all the chats' news as one: one stuck for hours does not end the wait for one just begun, and holds nothing alone", () => {
  const stuck = { working: 1, workingMs: 9 * 3600e3 }, young = { working: 1, workingMs: 1000 };
  assert.equal(holdDecision(busyOf([stuck, young, null])).hold, true); assert.equal(holdDecision(busyOf([stuck])).hold, false); assert.equal(busyOf([]).busy, false);
});
test("at most so many at once: the longest idle makes way, and with all of them working the next is told", async () => {
  const r = await rig({ runningMax: 2 });
  try {
    await r.ask("POST", "/c/chat-a/say"); await r.ask("POST", "/c/chat-b/work", "1"); await r.ask("POST", "/c/chat-c/work", "1");
    assert.deepEqual([...r.hub.live.keys()].sort(), ["chat-b", "chat-c"]);
    const d = await r.ask("POST", "/c/chat-d/say"); assert.equal(d.status, 503); assert.match(d.d.error, /too many chats/);
  } finally { await r.stop(); }
});
test("the disk nearly full: no new job, the rest goes on", async () => {
  const r = await rig();
  try { r.disk = { free: 1e8, total: 5e10 }; const t = await r.ask("POST", "/c/chat-a/turn", "{}"); assert.deepEqual([t.status, t.d.error], [507, "disk"]); assert.equal((await r.ask("POST", "/c/chat-a/say")).status, 200); } finally { await r.stop(); }
});
test("a deleted chat: its service ended while it works, its folder gone, the others untouched", async () => {
  const r = await rig();
  try {
    await r.ask("POST", "/c/chat-a/work", "1"); await r.ask("POST", "/c/chat-b/keep", "b");
    assert.equal((await r.ask("POST", "/drop", { chat: "../x" })).status, 400);
    assert.deepEqual((await r.ask("POST", "/drop", { chat: "chat-a" })).d, { ok: true });
    assert.equal(existsSync(join(r.base, "chats", "chat-a")), false); assert.equal((await r.ask("POST", "/c/chat-b/say")).d.kept, "b");
    assert.deepEqual((await r.ask("POST", "/drop", { chat: "never-was" })).d, { ok: true });
    const disk = (await r.ask("GET", "/disk")).d; assert.deepEqual(disk.chats.map((c) => c.chat), ["chat-b"]);
  } finally { await r.stop(); }
});
test("a sleeping machine's quiet answers know the chat's paths", () => {
  assert.ok(quietOf("GET", "/c/chat-a/state")); assert.ok(quietOf("POST", "/drop")); assert.ok(quietOf("GET", "/state"));
  for (const [m, p] of [["POST", "/c/chat-a/turn"], ["GET", "/c/chat-a/health"], ["POST", "/c/chat-a/c/x/stop"], ["GET", "/health"]]) assert.equal(quietOf(m, p), null, p);
});
test("the host starts the right program for each kind, and a reset keeps each chat's project, git and memory", () => {
  const m = { name: "gl-1", slot: 1, key: "K".repeat(64), cpus: 4, memoryMb: 16384, diskGb: 50 };
  assert.deepEqual(createArgs({ ...m, kind: "coder" }, { image: "i", dns: ["1.1.1.1"] }).slice(-3), ["i", "node", "/app/coder-hub.mjs"]);
  assert.equal(createArgs({ ...m, kind: "gloopy" }, { image: "i", dns: ["1.1.1.1"] }).at(-1), "i");
  const page = (kind) => JSON.parse(settingsPage({ ...m, kind }, { system: "s", dns: [] }).toString().replace(/\0+$/, "")); assert.equal(page("coder").kind, "coder"); assert.equal(page("gloopy").kind, undefined);
  const file = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  for (const t of [KEEP_CHATS, file("../host/image/guest/init")]) assert.match(t, /! -name work ! -name git ! -name memory/);
  assert.match(file("../host/image/guest/agent.mjs"), /conf\.kind === "coder" \? "\/app\/coder-hub\.mjs"/);
  assert.match(file("../container/Dockerfile"), /COPY package\.json server\.mjs coder-hub\.mjs coder-boxcheck\.mjs machine-quiet\.mjs /);
  assert.match(WALLS, /mount --bind "\$HUB_AT\/data" \/data; unset/, "the last one: it hides the others' source");
});
