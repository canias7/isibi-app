// GLOOPY'S HOST (2026-12-24, coder/host): the computers (made, asleep, awake, limits, the line, crash and restart, disk full),
// the signed link both ways, the tick, the copies, the settings and each driver's commands. No Docker and no KVM here: a
// pretend driver stands in for them, and the real drivers are given a pretend shell.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { signAsk, checkAsk, checkAnswer, noncesSeen, TO_HOST, TO_WORKER } from "../src/gloopy-link.mjs";
import { checkConfig, DEFAULTS, fitsAtOnce, memoryNeeded, memoryWeHave } from "../host/config.mjs";
import { makePool } from "../host/pool.mjs";
import { memoryStore, openStore, machineName } from "../host/store.mjs";
import { makeServer } from "../host/server.mjs";
import { makeTicker, TICK_PATH } from "../host/ticker.mjs";
import { backupAll, restore, sealer, opener, checkPlace } from "../host/backup.mjs";
import { rules, vmNet, setupSteps, PRIVATE4 } from "../host/net.mjs";
import { createArgs, containerDriver, CAPS } from "../host/driver-container.mjs";
import { bootCalls, bootArgs, settingsPage, microvmDriver } from "../host/driver-microvm.mjs";
import { look, freeMemoryMb } from "../host/check.mjs";
import { serve } from "../host/main.mjs";

const SECRET = "test-only-secret-".repeat(3);
const temp = () => mkdtempSync(join(tmpdir(), "gl-host-"));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Computers that are only records: what was asked of them, and whether each is on. */
function pretend({ slow = 0 } = {}) {
  const on = new Set(), made = new Set(), log = [], files = new Map();
  const d = {
    name: "pretend", on, made, log, files, url: "http://127.0.0.1:1", failStart: 0, failSleep: false,
    refuse: (a) => (a === "stranger" ? "not on this machine" : ""), image: () => "system-1", async ready() {},
    async create(m) { log.push("create " + m.account); made.add(m.name); },
    async start(m) { if (slow) await pause(slow); if (d.failStart > 0) { d.failStart--; throw new Error("no start"); } log.push("start " + m.account); on.add(m.name); return { url: d.url, how: "" }; },
    async sleep(m) { if (d.failSleep) throw new Error("no sleep"); log.push("sleep " + m.account); on.delete(m.name); },
    async close(m) { log.push("close " + m.account); on.delete(m.name); },
    async kill(m) { log.push("kill " + (m.account || m.name)); on.delete(m.name); },
    async alive(m) { return on.has(m.name); }, async address() { return d.url; },
    async list() { return [...on].map((name) => ({ name, running: true })); },
    async renew(m, how) { log.push(how + " " + m.account); }, async remove(m) { log.push("remove " + m.account); made.delete(m.name); },
    async copyOut(m, to) { to.write(files.get(m.name) || "files of " + m.account); }, async copyIn(m, from) { let s = ""; for await (const c of from) s += c; files.set(m.name, s); },
  };
  return d;
}
function rig(over = {}, { driver = pretend(), store = memoryStore(), free = 500 } = {}) {
  const r = { t: 1_800_000_000_000, busy: {}, free, driver, store, room: [], ended: [] };
  r.config = checkConfig(over);
  r.pool = makePool({ config: r.config, driver, store, freeDiskGb: async () => r.free, askBusy: async ({ key }) => r.busy[Object.values(store.data.machines).find((m) => m.key === key).account] || { working: 0 }, now: () => r.t, onRoom: (a) => r.room.push(...a), onEnded: (a) => r.ended.push(a) });
  r.use = async (a, o) => { const x = await r.pool.get(a, o); if (x.ok) x.end(); return x; };
  return r;
}

test("the sizes are the ones chosen: 4 processors, 8 GB, 50 GB at most, 24 GB for all, so 3 awake at once", () => {
  const g = DEFAULTS.machines.gloopy; assert.deepEqual([g.cpus, g.memoryMb, g.diskGb, DEFAULTS.totalMemoryMb, DEFAULTS.idleMinutes], [4, 8192, 50, 24576, 10]);
  assert.deepEqual(DEFAULTS.machines.coder, { cpus: 4, memoryMb: 16384, diskGb: 50 }); assert.deepEqual(Object.keys(checkConfig({ totalMemoryMb: 8192 }).machines), ["gloopy"], "a small host has no Coder computers"); assert.deepEqual(Object.keys(checkConfig({ machines: { gloopy: false } }).machines), ["coder"]); assert.throws(() => checkConfig({ totalMemoryMb: 8192, machines: { coder: {} } }), /none could ever start/);
  assert.equal(fitsAtOnce(checkConfig()), 3);
  assert.equal(checkConfig().driver, "microvm");
});
test("a wrong setting stops the host and is named", () => {
  assert.throws(() => checkConfig({ memoryMb: 1 }), /"memoryMb" is not a setting/);
  assert.throws(() => checkConfig({ machines: { gloopy: { memoryMB: 1 } } }), /memoryMB/); assert.throws(() => checkConfig({ machines: { "x y": {} } }), /not a kind/); assert.throws(() => checkConfig({ machines: [] }), /machines/);
  assert.throws(() => checkConfig({ machines: { gloopy: { memoryMb: 30000 } } }), /none could ever start/);
  assert.deepEqual(checkConfig({ machines: { gloopy: { memoryMb: 6144 } } }).machines.gloopy, { cpus: 4, memoryMb: 6144, diskGb: 50 });
  assert.throws(() => checkConfig({ listen: "0.0.0.0" }), /127\.0\.0\.1/);
  assert.throws(() => checkConfig({ workerUrl: "http://example.com" }), /https/);
  assert.throws(() => checkConfig({ dataDir: "/x; rm -rf" }), /full path/);
});

test("a computer is made once, kept with its key, sleeps after 10 idle minutes and wakes on the next request", async () => {
  const r = rig();
  const a = await r.use("ann");
  assert.equal(a.ok, true);
  assert.equal((await r.use("ann")).key, a.key);
  assert.deepEqual(r.driver.log, ["create ann", "start ann"]);
  r.t += 9 * 60_000; await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "awake");
  r.t += 61_000; await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "asleep");
  assert.equal(r.pool.status().usedMemoryMb, 0, "asleep takes no memory");
  assert.equal((await r.use("ann")).key, a.key);
  assert.deepEqual(r.driver.log, ["create ann", "start ann", "sleep ann", "start ann"]);
});
test("never asleep during a job, nor while a request is open; an ended job is told at once", async () => {
  const r = rig();
  await r.use("ann");
  r.busy.ann = { working: 1, workingMs: 60_000 };
  r.t += 30 * 60_000; await r.pool.sweep(); await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "awake");
  r.busy.ann = { working: 0, unsaved: 1, unsavedMs: 10 };
  r.t += 11 * 60_000; await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "awake"); assert.ok(r.ended.includes("ann"));
  r.busy.ann = null;
  const open = await r.pool.get("ann");
  r.t += 60 * 60_000; await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "awake");
  open.end(); r.t += 11 * 60_000; await r.pool.sweep(); assert.equal(r.pool.look("ann").state, "asleep");
});
test("three awake at once; the fourth and fifth wait in line, first come first served, and memory is never promised twice", async () => {
  const r = rig({ maxComputers: 10 });
  for (const a of ["a", "b", "c"]) { assert.equal((await r.use(a)).ok, true); r.busy[a] = { working: 1, workingMs: 1000 }; }
  assert.equal(r.pool.status().usedMemoryMb, 24576);
  assert.deepEqual(await r.use("d"), { ok: false, why: "full", place: 1, of: 1 });
  r.t += 1000; assert.deepEqual(await r.use("e"), { ok: false, why: "full", place: 2, of: 2 });
  assert.equal((await r.use("d")).place, 1, "asking again keeps the place");
  assert.equal(r.driver.on.size, 3);
  // b ends: within a minute it gives way, and its place is kept for d, not for e, who asks first.
  r.busy.b = null; r.t += 61_000; await r.pool.sweep();
  assert.equal(r.pool.look("b").state, "asleep"); assert.deepEqual(r.room, ["d"]); assert.ok(r.pool.ready().includes("d"));
  assert.equal((await r.use("e")).ok, false); assert.equal((await r.use("b")).ok, false);
  assert.equal((await r.use("d")).ok, true);
  assert.equal(r.pool.status().usedMemoryMb, 24576);
});
const KINDS = { machines: { coder: { cpus: 4, memoryMb: 16384, diskGb: 100 } } }; // (as it may be one day; only its size matters here)
test("machines of different sizes: one of 16 GB and one of 8 GB run at once in 24 GB, each its own, also for the same account; the next waits", async () => {
  const r = rig(KINDS); const [c, g] = [await r.use("ann:coder"), await r.use("ann")];
  assert.ok(c.ok && g.ok); assert.equal(r.pool.status().usedMemoryMb, 24576); assert.notEqual(c.key, g.key);
  const [a, b] = ["ann:coder", "ann"].map((id) => r.store.data.machines[id]);
  assert.deepEqual([a.kind, a.account, a.memoryMb, a.diskGb], ["coder", "ann", 16384, 100]); assert.deepEqual([b.kind, b.account, b.memoryMb, b.diskGb], ["gloopy", "ann", 8192, 50]);
  assert.notEqual(a.slot, b.slot, "a link and a disk of its own"); assert.notEqual(a.name, b.name);
  assert.deepEqual(await r.use("bob"), { ok: false, why: "full", place: 1, of: 1 }); assert.deepEqual(r.pool.idsOf("ann").sort(), ["ann", "ann:coder"]);
  assert.equal((await rig().use("ann:robot")).why, "not-allowed", "a kind that is not in the settings");
  assert.equal((await r.pool.renew("ann", "reset")).ok, true); assert.equal(r.pool.look("ann:coder").state, "awake", "the other one goes on");
});
test("a big one first in line is not passed for ever by small ones; idle ones make way until it fits", async () => {
  const r = rig({ ...KINDS, maxComputers: 9 }); for (const a of ["a", "b", "c"]) { await r.use(a); r.busy[a] = { working: 1, workingMs: 1 }; }
  assert.equal((await r.use("big:coder")).place, 1); r.t += 1; assert.equal((await r.use("small")).place, 2);
  r.busy.a = null; r.t += 61_000; await r.pool.sweep();
  assert.equal(r.pool.look("a").state, "asleep"); assert.deepEqual(r.room, [], "8 GB is free: kept for the one that needs 16"); assert.equal((await r.use("small")).ok, false);
  r.busy.b = null; r.t += 61_000; await r.pool.sweep(); assert.deepEqual(r.room, ["big:coder"]);
  assert.equal((await r.use("big:coder")).ok, true); assert.equal(r.pool.status().usedMemoryMb, 24576);
});
test("the machine's real memory: each computer's extra is on top of the total; with less free, they get less, and it is never promised", async () => {
  const c = checkConfig(KINDS); assert.equal(memoryNeeded(c), 24576 + 3 * 384); assert.equal(memoryWeHave(c, 26_000), 24576); assert.equal(memoryWeHave(c, 1e6), 24576);
  assert.ok(memoryWeHave(c, 20_000) < 20_000 && memoryNeeded(c, memoryWeHave(c, 20_000)) <= 20_000);
  const r = rig(KINDS); await r.pool.start({ freeMb: 18_000 }); const limit = r.pool.limitMb; assert.ok(limit >= 16384 && limit < 24576);
  assert.equal((await r.use("a")).ok, true); r.busy.a = { working: 1, workingMs: 1 }; assert.equal((await r.use("b")).ok, true); r.busy.b = { working: 1, workingMs: 1 }; assert.equal((await r.use("c")).why, "full"); assert.equal(r.pool.status().wantedMemoryMb, 24576);
  // This program alone starts again: what runs holds memory, so the first look counts.
  await r.pool.start({ freeMb: 1000 }); assert.equal(r.pool.limitMb, limit);
  const s = rig(KINDS); await s.pool.start({ freeMb: 12_000 }); assert.equal((await s.use("ann:coder")).why, "error", "it could never fit: said, not left waiting"); assert.equal((await s.use("ann")).ok, true);
  assert.equal(freeMemoryMb("MemTotal: 1 kB\nMemAvailable:   2097152 kB\n"), 2048);
});
test("somebody waiting makes the longest idle computer go to sleep at once, once it has been idle a minute", async () => {
  const r = rig();
  for (const a of ["a", "b", "c"]) { await r.use(a); r.t += 1000; }
  assert.equal((await r.use("d")).ok, false, "all used a moment ago");
  r.t += 70_000;
  assert.equal((await r.use("d")).ok, true); assert.equal(r.pool.look("a").state, "asleep"); assert.equal(r.pool.look("b").state, "awake");
});
test("a place nobody comes for goes to the next after two minutes", async () => {
  const r = rig({ totalMemoryMb: 8192 });
  await r.use("a"); r.busy.a = { working: 1, workingMs: 1 };
  await r.use("b"); r.t += 1; await r.use("c");
  r.busy.a = null; r.t += 61_000; await r.pool.sweep(); assert.deepEqual(r.room, ["b"]);
  assert.equal((await r.use("c")).ok, false); assert.ok(r.pool.ready().includes("b"), "the website is told, and the two minutes begin (2026-12-29)");
  r.t += 121_000; r.pool.serveLine(); assert.deepEqual(r.room, ["b", "c"]); assert.equal((await r.use("c")).ok, true);
});
test("twenty asking at the same instant never go over the memory", async () => {
  const r = rig({ maxComputers: 30 }, { driver: pretend({ slow: 5 }) });
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => r.pool.get("u" + i)));
  assert.equal(all.filter((x) => x.ok).length, 3); assert.equal(r.driver.on.size, 3);
  assert.deepEqual(all.filter((x) => !x.ok).map((x) => x.place).sort((a, b) => a - b).at(-1), 17);
});
test("two requests at once start one computer once; one that takes long says it is starting", async () => {
  const r = rig({}, { driver: pretend({ slow: 80 }) });
  const [x, y] = await Promise.all([r.use("ann"), r.use("ann")]);
  assert.ok(x.ok && y.ok); assert.deepEqual(r.driver.log, ["create ann", "start ann"]);
  const s = rig({}, { driver: pretend({ slow: 200 }) });
  assert.equal((await s.use("bob", { waitMs: 20 })).why, "starting");
  await pause(300); assert.deepEqual(s.room, ["bob"], "told when it is up");
});
test("a computer that does not start: said, its place freed, and the next try works", async () => {
  const r = rig({ totalMemoryMb: 8192 }); r.driver.failStart = 1;
  assert.deepEqual(await r.use("ann"), { ok: false, why: "error", say: "no start" });
  assert.equal(r.pool.status().usedMemoryMb, 0); assert.equal((await r.use("ann")).ok, true);
});
test("one that will not sleep is stopped, and its memory is free only then", async () => {
  const r = rig(); await r.use("ann"); r.driver.failSleep = true; r.t += 11 * 60_000; await r.pool.sweep();
  assert.ok(r.driver.log.includes("kill ann")); assert.equal(r.pool.status().usedMemoryMb, 0);
});
test("the disk nearly full: no new computers, the old ones still wake; fuller still, none", async () => {
  const r = rig(); await r.use("ann"); r.t += 11 * 60_000; await r.pool.sweep();
  r.free = 40; assert.equal((await r.use("new")).why, "disk"); assert.equal((await r.use("ann")).ok, true);
  r.t += 11 * 60_000; await r.pool.sweep(); r.free = 5; assert.equal((await r.use("ann")).why, "disk");
});
test("no more computers than the settings say, and none for an account the driver refuses", async () => {
  const r = rig({ maxComputers: 1 }); await r.use("ann");
  assert.equal((await r.use("bob")).why, "accounts"); assert.equal((await r.use("stranger")).why, "not-allowed");
});
test("the host restarts: what runs is taken over with its key, what does not answer or has no record is stopped, the line is kept", async () => {
  const dir = temp(), file = join(dir, "host.json");
  const r = rig({}, { store: openStore(file) });
  for (const a of ["a", "b", "c"]) await r.use(a);
  r.busy.a = r.busy.b = r.busy.c = { working: 1, workingMs: 1 }; await r.use("d");
  const key = r.store.data.machines.a.key;
  r.driver.on.add("gl-somebody"); r.driver.on.delete(machineName("c")); // (c stopped with the crash)
  const s = rig({}, { store: openStore(file), driver: r.driver }); s.busy = { a: { working: 1, workingMs: 1 } };
  s.pool = makePool({ config: s.config, driver: r.driver, store: s.store, freeDiskGb: async () => 500, now: () => r.t, askBusy: async ({ key: k }) => (k === key ? { working: 1, workingMs: 1 } : null), onRoom: (x) => s.room.push(...x) });
  await s.pool.start();
  assert.equal(s.pool.look("a").state, "awake"); assert.equal(s.pool.look("b").state, "asleep"); assert.equal(s.pool.look("c").state, "asleep");
  assert.ok(r.driver.log.includes("kill gl-somebody") && r.driver.log.includes("kill b"));
  assert.deepEqual(s.room, ["d"], "whoever waited is still first");
  assert.equal(statSync(file).mode & 0o777, 0o600);
});
test("a computer that stopped by itself is seen, and starts again when asked", async () => {
  const r = rig(); await r.use("ann"); r.driver.on.clear(); await r.pool.sweep();
  assert.equal(r.pool.look("ann").state, "asleep"); assert.equal((await r.use("ann")).ok, true);
});
test("update waits for the job, recover does not, erase takes the disk and the record", async () => {
  const r = rig(); await r.use("ann"); r.busy.ann = { working: 1, workingMs: 1 };
  assert.deepEqual(await r.pool.renew("ann", "update"), { ok: false, why: "busy" });
  assert.equal((await r.pool.renew("ann", "recover")).ok, true); assert.ok(r.driver.log.includes("kill ann") && r.driver.log.includes("recover ann"));
  assert.equal((await r.pool.renew("ann", "reset")).ok, true); assert.equal((await r.pool.renew("nobody", "update")).why, "none"); assert.equal((await r.pool.renew("ann", "format")).ok, false);
  assert.equal((await r.pool.erase("ann")).ok, true); assert.deepEqual(r.pool.ids(), []); assert.ok(r.driver.log.includes("remove ann"));
});

// ── THE LINK ──
test("a signed request: good once; changed, for the other direction, too old, repeated or with another secret, refused", async () => {
  const seen = noncesSeen(), now = Date.now(), q = { method: "POST", path: "/v1/gloopy/box/turn?x=1", account: "ann", body: '{"a":1}' };
  const headers = await signAsk(SECRET, TO_HOST, q, { now });
  const check = (over = {}, o = {}, secret = SECRET, dir = TO_HOST) => checkAsk(secret, dir, { ...q, headers, ...over }, { now, ...o });
  assert.equal((await check({}, { seen })).ok, true);
  assert.equal((await check({}, { seen })).why, "repeated");
  assert.equal((await check({ path: "/v1/gloopy/box/turn?x=2" })).why, "signature");
  assert.equal((await check({ method: "GET" })).why, "signature");
  assert.equal((await check({ body: '{"a":2}' })).why, "signature");
  assert.equal((await check({ headers: { ...headers, "x-gl-account": "bob" } })).why, "signature");
  assert.equal((await check({}, {}, SECRET + "x")).why, "signature");
  assert.equal((await check({}, {}, SECRET, TO_WORKER)).why, "signature");
  assert.equal((await check({}, { now: now + 61_000 })).why, "clock"); assert.equal((await check({}, { now: now - 61_000 })).why, "clock");
  assert.equal((await check({}, { notBefore: now + 1 })).why, "clock");
  assert.equal((await check({}, {}, "short")).why, "secret");
  await assert.rejects(signAsk("short", TO_HOST, q));
});

async function hostRig({ box, over = {} } = {}) {
  const inside = http.createServer(box || (async (req, res) => { let s = ""; for await (const c of req) s += c; res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ path: req.url, key: req.headers["x-coder-key"], body: s, sig: req.headers["x-gl-sig"] || "", forwarded: req.headers["x-forwarded-for"] || "" })); }));
  await new Promise((ok) => inside.listen(0, "127.0.0.1", ok));
  const r = rig(over); r.driver.url = "http://127.0.0.1:" + inside.address().port;
  const server = makeServer({ pool: r.pool, secret: SECRET, started: Date.now() - 1000 });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = "http://127.0.0.1:" + server.address().port;
  r.ask = async (method, path, { body = null, account = "ann", headers = {}, secret = SECRET } = {}) => {
    const h = await signAsk(secret, TO_HOST, { method, path, account, body });
    const res = await fetch(at + path, { method, headers: { ...h, ...headers }, body: body === null ? undefined : body });
    const text = await res.text();
    const own = await checkAnswer(SECRET, TO_HOST, { nonce: h["x-gl-nonce"], status: res.status, headers: res.headers, body: res.headers.get("x-gl-state") === "stream" ? null : text });
    return { status: res.status, own, state: res.headers.get("x-gl-state"), text, d: (() => { try { return JSON.parse(text); } catch { return null; } })(), sent: h };
  };
  r.at = at; r.stop = () => { server.closeAllConnections(); inside.closeAllConnections(); server.close(); inside.close(); };
  return r;
}
test("the door: signed requests reach the account's own computer with its own key; everything else is 401 and wakes nothing", async () => {
  const r = await hostRig();
  try {
    const a = await r.ask("POST", "/v1/gloopy/box/turn?x=1", { body: '{"project":"gloopy-main"}', headers: { "content-type": "application/json", "x-coder-key": "guess" } });
    assert.equal(a.status, 200); assert.equal(a.own, true); assert.equal(a.state, "box");
    assert.deepEqual([a.d.path, a.d.body, a.d.sig], ["/turn?x=1", '{"project":"gloopy-main"}', ""]); assert.equal(a.d.key, r.store.data.machines.ann.key);
    const again = await fetch(r.at + "/v1/gloopy/box/turn?x=1", { method: "POST", headers: a.sent, body: '{"project":"gloopy-main"}' });
    assert.equal(again.status, 401);
    const n = r.driver.log.length;
    assert.equal((await r.ask("POST", "/v1/gloopy/box/turn", { account: "bob", body: "{}", secret: "another-secret-".repeat(4) })).status, 401);
    assert.equal((await fetch(r.at + "/v1/gloopy/status")).status, 401); assert.equal((await fetch(r.at + "/anything")).status, 401);
    assert.deepEqual(await (await fetch(r.at + "/health")).json(), { ok: true });
    assert.equal((await r.ask("GET", "/v1/gloopy/status", { account: "" })).status, 400);
    assert.equal(r.driver.log.length, n);
  } finally { r.stop(); }
});
test("a look never wakes a sleeping computer; a message does", async () => {
  const r = await hostRig();
  try {
    for (const [m, p] of [["GET", "/state?since=7&project=gloopy-main"], ["GET", "/gloopy/screen"], ["GET", "/busy"], ["POST", "/stop"], ["POST", "/claim"]]) { const a = await r.ask(m, "/v1/gloopy/box" + p, { body: m === "POST" ? "{}" : null }); assert.equal(a.status, 200, p); assert.equal(a.state, "asleep"); if (p.startsWith("/state")) assert.deepEqual([a.d.running, a.d.next], [false, 7]); }
    assert.deepEqual(r.driver.log, []);
    assert.equal((await r.ask("GET", "/v1/gloopy/status")).d.state, "none");
    await r.ask("POST", "/v1/gloopy/box/turn", { body: "{}" }); assert.deepEqual(r.driver.log, ["create ann", "start ann"]); assert.equal((await r.ask("GET", "/v1/gloopy/status")).d.state, "awake");
  } finally { r.stop(); }
});
test("no computer to give: signed, 503, with why and the place in line; erase and renew over the link", async () => {
  const r = await hostRig({ over: { totalMemoryMb: 8192 } });
  try {
    await r.ask("POST", "/v1/gloopy/box/turn", { body: "{}" }); r.busy.ann = { working: 1, workingMs: 1 };
    const w = await r.ask("POST", "/v1/gloopy/box/turn", { account: "bob", body: "{}" });
    assert.deepEqual([w.status, w.own, w.state, w.d.why, w.d.place], [503, true, "waiting", "full", 1]);
    assert.equal((await r.ask("POST", "/v1/gloopy/renew", { body: '{"do":"update"}' })).d.why, "busy");
    assert.equal((await r.ask("POST", "/v1/coder/box/turn", { body: "{}" })).d.why, "not-allowed"); assert.equal((await r.ask("GET", "/v1/gloopy/else")).status, 404);
    assert.equal((await r.ask("POST", "/v1/erase", { body: "{}" })).d.ok, true); assert.deepEqual(r.pool.ids(), ["bob"], "gone; the one who waits has a place");
  } finally { r.stop(); }
});
test("a stream passes through as it comes", async () => {
  const r = await hostRig({ box: (req, res) => { res.writeHead(200, { "content-type": "text/event-stream" }); res.write("data: 1\n\n"); setTimeout(() => res.end("data: 2\n\n"), 30); } });
  try { const a = await r.ask("POST", "/v1/gloopy/box/x", { body: "{}" }); assert.deepEqual([a.state, a.own, a.text], ["stream", true, "data: 1\n\ndata: 2\n\n"]); } finally { r.stop(); }
});
test("the tick: signed, one at a time, each later than the last, and what comes meanwhile goes next", async () => {
  const got = []; let open = 0, most = 0;
  const t = makeTicker({ url: "https://w.example", secret: SECRET, everyMs: 1e6, now: () => 1_800_000_000_000, ready: () => ["ann"], fetchFn: async (u, o) => { most = Math.max(most, ++open); await pause(10); open--; got.push([u, o]); return new Response("{}"); } });
  t.tick(); t.tick(); t.tick(); await pause(80); await t.stop();
  assert.equal(most, 1); assert.equal(got.length, 2);
  const at = [];
  for (const [u, o] of got) { assert.equal(u, "https://w.example" + TICK_PATH); const c = await checkAsk(SECRET, TO_WORKER, { method: "POST", path: TICK_PATH, headers: o.headers, body: o.body }, { now: 1_800_000_000_000 }); assert.equal(c.ok, true); at.push(c.at); }
  assert.ok(at[1] > at[0]);
});
test("the whole host: started, it answers and ticks; stopped, its computers go on", async () => {
  const dir = temp(), driver = pretend(), ticks = [];
  const config = checkConfig({ dataDir: dir, runDir: dir, port: 20000 + (process.pid % 20000) });
  await assert.rejects(serve({ config, env: {}, driver }), /GLOOPY_HOST_SECRET/);
  const h = await serve({ config, env: { GLOOPY_HOST_SECRET: SECRET }, driver, say: () => {}, freeMb: () => 40_000, freeDiskGb: () => 500, fetchFn: async (u) => { ticks.push(u); return new Response("{}"); } });
  assert.equal(statSync(join(dir, "host.sock")).mode & 0o777, 0o600);
  const status = await new Promise((ok) => { http.request({ socketPath: join(dir, "host.sock"), path: "/status", method: "POST" }, (res) => { let s = ""; res.on("data", (d) => { s += d; }); res.on("end", () => ok(JSON.parse(s))); }).end("{}"); });
  assert.equal(status.totalMemoryMb, 24576);
  assert.deepEqual((await h.pool.get("ann")).ok, true);
  const said = [], low = checkConfig({ dataDir: temp(), runDir: temp(), port: config.port + 1 });
  const h2 = await serve({ config: low, env: { GLOOPY_HOST_SECRET: SECRET }, driver: pretend(), say: (x) => said.push(x), freeMb: () => 12_000, freeDiskGb: () => 500, fetchFn: async () => new Response("{}") }); await h2.stop(); assert.match(said.join("\n"), /NOT ENOUGH MEMORY.*24 GB.*25\.1 GB/);
  await assert.rejects(serve({ config: low, env: { GLOOPY_HOST_SECRET: SECRET }, driver: pretend(), say: () => {}, freeMb: () => 3000, freeDiskGb: () => 500 }), /not have enough free memory/);
  await h.stop(); assert.ok(ticks.length >= 1); assert.equal(driver.on.size, 1); assert.ok(!existsSync(join(dir, "host.sock")));
});

// ── COPIES ──
const through = async (pass, data, make) => { const t = make(pass), out = []; t.on("data", (d) => out.push(d)); const done = new Promise((ok, fail) => { t.on("end", ok); t.on("error", fail); }); t.end(data); await done; return Buffer.concat(out); };
test("a copy opens only with its key, and never when changed or cut short", async () => {
  const pass = "a long backup key for tests", data = Buffer.alloc(2_500_000, "gloopy ");
  const sealed = await through(pass, data, sealer);
  assert.ok(!sealed.includes("gloopy ")); assert.deepEqual(await through(pass, sealed, opener), data);
  await assert.rejects(through(pass + "x", sealed, opener), /key/);
  const bad = Buffer.from(sealed); bad[1_500_000] ^= 1; await assert.rejects(through(pass, bad, opener), /damaged/);
  await assert.rejects(through(pass, sealed.subarray(0, 1_048_576 + 23 + 20), opener), /cut short/); // (exactly at a piece's end)
  await assert.rejects(through(pass, Buffer.from("hello, not a copy of anything at all"), opener), /not a copy/);
  assert.throws(() => sealer("short"), /GLOOPY_BACKUP_KEY/);
});
test("copies: asleep first, a busy one next time, the newest 7 kept, never inside the computers' own folder; put back whole", async () => {
  const dir = temp(), dataDir = join(dir, "data"), to = join(dir, "copies"); mkdirSync(dataDir);
  assert.throws(() => checkPlace(join(dataDir, "x"), dataDir), /outside/); assert.throws(() => checkPlace(dir, dataDir), /outside/);
  const r = rig(); await r.use("ann"); await r.use("bob"); r.busy.bob = { working: 1, workingMs: 1 };
  r.driver.files.set(machineName("ann"), "ann's files and sign-ins");
  let day = 1; const go = () => backupAll({ pool: r.pool, driver: r.driver, dir: to, dataDir, pass: "a long backup key for tests", now: () => new Date(Date.UTC(2027, 0, day++)) });
  const one = await go(); assert.match(one.warning, /same disk/); assert.deepEqual(one.copies.map((c) => [c.id, c.ok, c.why]), [["ann", true, undefined], ["bob", false, "busy"]]);
  assert.ok(r.driver.log.includes("sleep ann"));
  for (let i = 0; i < 9; i++) await go();
  const files = readdirSync(to).filter((f) => f !== ".gloopy-copies").sort(); /* (the folder keeps its mark: host/disks.mjs) */ assert.equal(files.length, 7); assert.ok(files.every((f) => f.startsWith(machineName("ann")) && f.endsWith(".glbak")));
  assert.ok(!readFileSync(join(to, files[0])).includes("ann"));
  r.driver.files.set(machineName("ann"), "lost");
  assert.equal((await restore({ pool: r.pool, driver: r.driver, file: join(to, files.at(-1)), pass: "a long backup key for tests" })).ok, true);
  assert.equal(r.driver.files.get(machineName("ann")), "ann's files and sign-ins");
  // On a new machine that never knew the account, too.
  const n = rig(); assert.equal((await restore({ pool: n.pool, driver: n.driver, file: join(to, files.at(-1)), pass: "a long backup key for tests" })).ok, true); assert.deepEqual(n.pool.ids(), ["ann"]);
  const cut = join(to, "cut"); writeFileSync(cut, readFileSync(join(to, files[0])).subarray(0, 60)); r.driver.log.length = 0;
  await assert.rejects(restore({ pool: r.pool, driver: r.driver, file: cut, pass: "a long backup key for tests" })); assert.deepEqual(r.driver.log, [], "nothing touched by a bad copy");
});

// ── WALLS ──
test("the rules: a computer reaches only the public internet", () => {
  const t = rules();
  for (const x of ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "224.0.0.0/4"]) assert.ok(PRIVATE4.includes(x) && t.includes(x), x);
  const chain = (n) => t.split("chain " + n + " {")[1].split("\n  }")[0].split("\n").map((x) => x.trim());
  const across = chain("across"), at = (re) => across.findIndex((l) => re.test(l));
  // (Every refusal comes before the one line that lets it out.)
  const out = across.indexOf('iifname "gl-*" accept');
  for (const re of [/nfproto ipv6 counter drop/, /iifname "gl-\*" oifname "gl-\*" counter drop/, /@not_public counter drop/, /dport 25 counter drop/]) assert.ok(at(re) >= 0 && at(re) < out, String(re));
  assert.ok(chain("in").includes('iifname "gl-*" counter drop'), "nothing on the machine itself"); assert.match(across.at(-1), /oifname "gl-\*" counter drop/);
  assert.ok(rules({ publicHost: ["203.0.114.9", "x; flush"] }).includes("203.0.114.9")); assert.ok(!rules({ publicHost: ["x; flush"] }).includes("flush"));
  const steps = setupSteps({ slots: 2, driver: "microvm", runDir: "/run/gloopy" });
  assert.match(steps[0][1].join(" "), /cat \| nft -f -/); assert.match(steps.at(-1)[1][1], /net-ready/, "the mark is the last step"); assert.throws(() => vmNet(0)); assert.notEqual(vmNet(1).guest, vmNet(2).guest);
});
test("the container driver: only for the owner's accounts, few rights, its key never in a command, and closed without the rules", async () => {
  const asked = [], config = checkConfig({ driver: "container", ownerAccounts: ["me"] });
  let ready = false;
  const run = async (c, args, o = {}) => { asked.push([c, args, o]); if (args[0] === "container") return { out: '[{"Image":"i","State":{"Running":true},"HostConfig":{"Memory":' + 8192 * 1048576 + ',"NanoCpus":4000000000}}]' }; if (args[0] === "port") return { out: "127.0.0.1:4000\n" }; return { out: args[0] === "image" ? "i" : "", code: 0 }; };
  const d = containerDriver(config, { run, well: async () => {}, netReady: () => ready });
  assert.equal(d.refuse("me"), ""); assert.match(d.refuse("you"), /microvm/);
  const m = { name: "gl-1", slot: 1, key: "K".repeat(64), cpus: 4, memoryMb: 8192, diskGb: 50 };
  await assert.rejects(d.start(m), /network rules/); ready = true;
  assert.equal((await d.start(m)).url, "http://127.0.0.1:4000");
  const a = createArgs(m, config).join(" ");
  assert.ok(!a.includes(m.key)); for (const x of ["--cap-drop ALL", "no-new-privileges", "--memory 8192m --memory-swap 8192m", "--cpus 4", "--publish 127.0.0.1::8080", "--pids-limit", "--dns 1.1.1.2"]) assert.ok(a.includes(x), x);
  for (const x of ["--privileged", "docker.sock", "--network host", "--pid host", "SYS_ADMIN", "NET_ADMIN"]) assert.ok(!a.includes(x), x);
  // (The exact list. SYS_PTRACE reads the machine's own processes, to know the screen's programs from a turn's: coder-freeze.mjs; nothing outside its box.)
  assert.deepEqual([...CAPS], ["CHOWN", "DAC_OVERRIDE", "FOWNER", "FSETID", "KILL", "SETGID", "SETUID", "SYS_PTRACE"]); assert.ok(asked.every(([, args]) => !args.join(" ").includes(m.key)));
});
function vmRig(over = {}) {
  const dataDir = temp(), runDir = temp(), calls = [], ctl = []; let active = false;
  mkdirSync(join(dataDir, "system")); mkdirSync(join(dataDir, "vm", "1"), { recursive: true }); mkdirSync(join(runDir, "vm", "1"), { recursive: true });
  writeFileSync(join(dataDir, "system", "current"), "sys1"); writeFileSync(join(dataDir, "system", "sys1.ext4"), ""); writeFileSync(join(dataDir, "system", "vmlinux"), ""); writeFileSync(join(runDir, "net-ready"), "x"); writeFileSync(join(runDir, "vm", "1", "api.sock"), "");
  const v = { dataDir, runDir, calls, ctl, inside: [], fail: null, dir: join(dataDir, "vm", "1") };
  v.d = microvmDriver(checkConfig({ dataDir, runDir, ...over }), {
    run: async (c, a) => { if (c === "systemctl") { ctl.push(a.join(" ")); if (a[0] === "start") active = true; if (a[0] === "stop") active = false; if (a[0] === "is-active") return { code: active ? 0 : 3, out: "" }; } return { code: 0, out: "" }; },
    api: async (s, method, path, body) => { calls.push([method, path, body]); if (v.fail === path) throw new Error("refused"); if (path === "/snapshot/create") { writeFileSync(body.snapshot_path, "s"); writeFileSync(body.mem_file_path, "m"); } },
    well: async () => {}, fetchFn: async (u, o) => { v.inside.push([new URL(u).pathname, o.headers["x-coder-key"]]); if (u.endsWith("/off")) active = false; return new Response("{}"); }, freeMb: () => 1e6,
  });
  v.m = { name: "gl-1", slot: 1, key: "k".repeat(64), cpus: 4, memoryMb: 8192, diskGb: 50, image: "sys1" };
  return v;
}
test("the microVM driver: its own kernel, sizes, disk and link; the disk takes only what is used", async () => {
  const v = vmRig(); await v.d.create(v.m);
  const st = statSync(join(v.dir, "disk.ext4")); assert.equal(st.size, 50 * 2 ** 30); assert.equal(st.blocks, 0);
  assert.equal((await v.d.start(v.m)).how, "from its disk");
  const by = Object.fromEntries(v.calls.map(([, p, b]) => [p, b]));
  assert.deepEqual([by["/machine-config"].vcpu_count, by["/machine-config"].mem_size_mib], [4, 8192]);
  assert.equal(by["/drives/system"].is_read_only, true); assert.equal(by["/drives/disk"].is_read_only, false); assert.equal(by["/network-interfaces/eth0"].host_dev_name, "gl-t1");
  assert.equal(v.calls.at(-1)[2].action_type, "InstanceStart"); assert.ok(!JSON.stringify(v.calls).includes(v.m.key), "its key is on its settings page, not in a command"); assert.ok(!bootArgs(1).includes("key"));
  const page = readFileSync(join(v.dir, "settings.img")); assert.equal(page.length, 4096); assert.equal(JSON.parse(page.toString().replace(/\0+$/, "")).key, v.m.key);
  assert.throws(() => settingsPage({ ...v.m, key: "x".repeat(5000) }, { system: "s", dns: [] }), /too long/);
  assert.equal(bootCalls(v.m, { kernel: "k", system: "s", dir: "/d" }).length, 8);
});
test("the microVM driver: asleep is a snapshot, used once, with the clock set; another system or size starts afresh from the disk", async () => {
  const v = vmRig(); await v.d.create(v.m); await v.d.start(v.m); await v.d.sleep(v.m);
  assert.ok(existsSync(join(v.dir, "snap.json"))); assert.equal(await v.d.alive(v.m), false); assert.equal(v.inside[0][0], "/quiet"); assert.equal(v.inside[0][1], v.m.key);
  v.calls.length = 0; assert.equal((await v.d.start(v.m)).how, "as it was"); assert.deepEqual(v.calls.map((c) => c[1]), ["/snapshot/load", "/network-interfaces/eth0"]); assert.equal(v.inside.at(-1)[0], "/clock"); assert.ok(!existsSync(join(v.dir, "snap.json")) && !existsSync(join(v.dir, "memory.used")));
  await v.d.sleep(v.m); writeFileSync(join(v.dataDir, "system", "sys2.ext4"), ""); writeFileSync(join(v.dataDir, "system", "current"), "sys2"); assert.equal((await v.d.start(v.m)).how, "from its disk");
  v.m.image = "sys2"; await v.d.sleep(v.m); v.fail = "/snapshot/load"; assert.equal((await v.d.start(v.m)).how, "from its disk"); assert.ok(!existsSync(join(v.dir, "snap.json")), "a snapshot that failed is never tried again");
  v.fail = "/snapshot/create"; await v.d.sleep(v.m); assert.ok(v.inside.some((x) => x[0] === "/off")); assert.equal(await v.d.alive(v.m), false); assert.ok(!existsSync(join(v.dir, "snap.json")));
  v.fail = null; await assert.rejects(v.d.create({ ...v.m, name: "gl-other" }), /another computer/); await assert.rejects(v.d.create({ ...v.m, slot: 9 }), /not set up/);
  await v.d.renew(v.m, "reset"); assert.deepEqual([v.m.renewKeep, v.m.check], ["files", true]);
  await v.d.remove(v.m); assert.ok(!existsSync(join(v.dir, "disk.ext4")));
});
test("the self-check names what is missing and never shows a secret", async () => {
  const dir = temp(), config = checkConfig({ dataDir: dir, runDir: dir });
  const l = await look({ config, driver: { ready: async () => { throw new Error("not built"); }, image: () => "" }, env: { GLOOPY_HOST_SECRET: SECRET }, totalMb: 16000, freeMb: () => 9000, freeGb: () => 5, run: async () => { throw new Error("no such program"); }, fetchFn: async () => new Response("", { headers: { date: new Date(Date.now() - 300_000).toUTCString() } }) });
  const by = Object.fromEntries(l.map((x) => [x.name, x]));
  assert.equal(by.GLOOPY_HOST_SECRET.ok, true); for (const n of ["Memory", "Disk", "Network rules", "Firecracker", "The computers' system", "The clock and the Worker"]) assert.equal(by[n].ok, false, n);
  assert.match(by.Memory.say, /24 GB together.*needs 25\.1 GB free; 8\.8 GB of this machine's 15\.6 GB is free\. NOT ENOUGH/);
  assert.match(by["The clock and the Worker"].say, /(300|301|302) s off/); assert.ok(!JSON.stringify(l).includes(SECRET));
});

test("what root installs: the program and rules are root's, each slot has its own user, the secrets file is root's alone, and the self-check writes files a computer's user can use", () => {
  const read = (f) => readFileSync(new URL("../host/" + f, import.meta.url), "utf8"), sh = read("install.sh"), vm = read("systemd/gloopy-vm@.service"), host = read("systemd/gloopy-host.service");
  assert.match(sh, /umask 077; printf 'GLOOPY_HOST_SECRET=\\nGLOOPY_BACKUP_KEY=\\n'/); assert.match(sh, /chmod 600 \/etc\/gloopy\/secrets\.env/); assert.match(sh, /c\.maxComputers \+ 1/); assert.match(sh, /\+ c\.overheadMb/);
  assert.match(vm, /User=gloopy-vm%i/); assert.match(vm, /DevicePolicy=closed/); assert.match(vm, /InaccessiblePaths=.*\/etc\/gloopy/); assert.match(vm, /MemorySwapMax=0/);
  for (const u of [vm, host]) { assert.match(u, /NoNewPrivileges=yes/); assert.match(u, /CapabilityBoundingSet=\n/); assert.match(u, /ProtectSystem=strict/); assert.match(u, /UMask=0007/); }
  assert.match(read("main.mjs"), /cmd === "check"\) \{\n\s+process\.umask\(0o007\)/);
  // Every module the machine's service uses is copied into its image.
  const inBox = (f) => readFileSync(new URL("../container/" + f, import.meta.url), "utf8"), seen = new Set(), go = ["server.mjs"], docker = inBox("Dockerfile");
  while (go.length) { const f = go.pop(); if (seen.has(f)) continue; seen.add(f); for (const m of inBox(f).matchAll(/(?:from|import\()\s*"\.\/([\w.-]+\.mjs)"/g)) go.push(m[1]); }
  assert.deepEqual([...seen].filter((f) => !docker.includes(" " + f + " ")), []);
});

test("GH-buildx the build stops at its start, and names the program, when Docker's builder is missing; the guide installs it", () => {
  const dir = temp(), log = join(dir, "log"), build = new URL("../host/image/build.sh", import.meta.url).pathname;
  const run = (has) => { writeFileSync(log, ""); writeFileSync(join(dir, "docker"), '#!/bin/sh\necho "$1" >> ' + log + '\n[ "$1" = buildx ] && exit ' + (has ? 0 : 1) + "\nexit 0\n", { mode: 0o755 }); return spawnSync("bash", [build], { env: { ...process.env, PATH: dir + ":" + process.env.PATH }, encoding: "utf8" }); };
  const no = run(false); assert.equal(no.status, 1); assert.match(no.stderr, /apt install -y docker-buildx/); assert.equal(readFileSync(log, "utf8"), "buildx\n");
  assert.equal(run(true).status, 0); assert.equal(readFileSync(log, "utf8"), "buildx\npull\nbuild\nbuild\n");
  assert.match(readFileSync(new URL("../host/README.md", import.meta.url), "utf8"), /apt install -y .*docker\.io docker-buildx/);
});

test("GH-tmpfiles the folders in /run: none of root's stands inside another user's, which systemd refuses (the first real install stopped there)", () => {
  const sh = readFileSync(new URL("../host/install.sh", import.meta.url), "utf8"), own = new Map([...sh.matchAll(/echo "d (\S+) \d+ (\S+) \S+ -"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual([...own.keys()], ["/run/gloopy", "/run/gloopy/vm", "/run/gloopy/vm/$n"]);
  for (const [d, who] of own) { const up = own.get(d.replace(/\/[^/]+$/, "")); assert.ok(!up || up === "root" || up === who, d); }
  assert.match(sh, /d \/run\/gloopy 1775 root gloopy -/); // (its group may add the socket, and take away nothing of root's)
});

test("GH-check run with sudo, as the guide says: the service's own user and its secrets file count, and no secret is shown", async () => {
  const dir = temp(), config = checkConfig({ dataDir: dir, runDir: dir }), key = "k".repeat(64);
  const go = async (user, text) => { const l = await look({ config, driver: { ready: async () => {}, image: () => "x" }, env: {}, uid: 0, secretsText: () => text, totalMb: 32000, freeMb: () => 30000, freeGb: () => 500, run: async (c) => ({ out: c === "systemctl" ? user + "\n" : "v1" }), fetchFn: async () => new Response("", { headers: { date: new Date().toUTCString() } }) }); assert.ok(!JSON.stringify(l).includes(SECRET) && !JSON.stringify(l).includes(key)); return Object.fromEntries(l.map((x) => [x.name, x])); };
  let by = await go("gloopy", "GLOOPY_HOST_SECRET=" + SECRET + "\nGLOOPY_BACKUP_KEY=" + key + "\n");
  assert.deepEqual([by["No admin rights"].ok, by["No admin rights"].say, by.GLOOPY_HOST_SECRET.ok, by.GLOOPY_BACKUP_KEY.say], [true, "the host runs as gloopy", true, "is set"]);
  by = await go("", "GLOOPY_HOST_SECRET=\nGLOOPY_BACKUP_KEY=\n"); assert.equal(by["No admin rights"].ok, false); assert.equal(by.GLOOPY_HOST_SECRET.ok, false);
});
test("GH-pivot a computer's first program enters its system with pivot_root: inside a chroot Linux makes no user namespace, and Coder's sandbox had none", () => {
  const sh = readFileSync(new URL("../host/image/guest/init", import.meta.url), "utf8").replace(/^#.*$/gm, "");
  assert.doesNotMatch(sh, /\bchroot\b/);
  assert.match(sh, /cd "\$r"; pivot_root \. run\/old\ncd \/; umount -l \/run\/old; rmdir \/run\/old\nexec \/usr\/bin\/env -i /);
});
