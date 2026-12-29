// EVERY TIME, SIZE AND COUNT OF THE HOST, one below, at and one over (coder/host). The settings' own numbers: host-limits-1225.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig, memoryNeeded, memoryWeHave } from "../host/config.mjs";
import { makePool, HELD_MOST_MS, RETRY_IMAGE_MS, GREW_GB } from "../host/pool.mjs";
import { AGAIN_AWAY_MS, AGAIN_BACK_MS } from "../host/places.mjs";
import { memoryStore } from "../host/store.mjs";
import { sealer, opener, restore, KEY_MIN } from "../host/backup.mjs";
import { vmNet, limitRules, rules } from "../host/net.mjs";
import { linkLimits, settingsPage, readPlain } from "../host/driver-microvm.mjs";
import { readUpTo } from "../host/run.mjs";
import { makeServer, ACCOUNT_OPEN } from "../host/server.mjs";
import { signAsk, checkAsk, noncesSeen, TO_HOST, LINK_WINDOW_MS } from "../src/gloopy-link.mjs";
import { serve, command } from "../host/main.mjs";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, KEY = "test-only-backup-key-".repeat(3), SECRET = "test-only-secret-".repeat(3), pause = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = (t) => { const d = mkdtempSync(join(tmpdir(), "gl-h18l-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
function rig(t, over = {}) {
  const on = new Map(), r = { t: 1_800_000_000_000, busy: {}, free: 500, gb: {}, bad: new Set(), log: [], newest: "s1", failOut: 0 }, dir = temp(t);
  r.driver = { name: "pretend", refuse: () => "", image: () => r.newest, hasImage: () => true, usedGb: (m) => r.gb[m.id] ?? 1, async ready() {}, async create() {}, async start(m, { image } = {}) { if (r.bad.has(image)) throw new Error("no start"); on.set(m.name, image); return { url: "http://" + m.id }; }, async sleep(m) { on.delete(m.name); }, async close(m) { on.delete(m.name); }, async kill(m) { on.delete(m.name); }, async alive(m) { return on.has(m.name); }, async address(m) { return "http://" + m.id; }, async list() { return [...on.keys()].map((name) => ({ name, running: true })); }, async renew() {}, async remove() {}, async copyOut(m, to) { if (r.failOut-- > 0) throw new Error("no"); to.write("x"); }, async copyIn(m, from) { for await (const c of from) void c; } };
  r.on = on; r.config = checkConfig({ dataDir: dir, ...over }); r.store = memoryStore();
  r.pool = makePool({ config: r.config, driver: r.driver, store: r.store, freeDiskGb: async () => r.free, askBusy: async ({ url }) => r.busy[url.slice(7)] || { working: 0 }, now: () => r.t, log: (s) => r.log.push(s), pass: KEY });
  r.use = async (a, o) => { const x = await r.pool.get(a, o); if (x.ok) x.end(); return x; }; r.state = (a) => r.pool.look(a).state;
  r.sweep = async () => { await r.pool.sweep(); await pause(10); };
  return r;
}
const ONE = { totalMemoryMb: 8192 }, WORKING = { working: 1, workingMs: 1 };

test("sleep: at 10 minutes, not a millisecond before; with somebody waiting at 60 seconds; the least and the most of both", async (t) => {
  for (const idleMinutes of [1, 10, 1440]) { const r = rig(t, { idleMinutes }); await r.use("a"); r.t += idleMinutes * MIN - 1; await r.sweep(); assert.equal(r.state("a"), "awake", idleMinutes + " less"); r.t += 1; await r.sweep(); assert.equal(r.state("a"), "asleep", idleMinutes + ""); }
  for (const yieldIdleSeconds of [5, 60, 3600]) { const r = rig(t, { ...ONE, yieldIdleSeconds, idleMinutes: 1440, turnMinutes: 1440 }); await r.use("a"); r.t += yieldIdleSeconds * 1000 - 1; assert.equal((await r.use("b")).why, "full"); await r.sweep(); assert.equal(r.state("a"), "awake"); r.t += 1; await r.sweep(); assert.equal(r.state("a"), "asleep", yieldIdleSeconds + ""); assert.equal((await r.use("b")).ok, true); }
});
test("a kept place: for its time to the millisecond, then the next one's; the line forgets who has not asked for a day", async (t) => {
  for (const reserveSeconds of [15, 120, 1800]) {
    const r = rig(t, { ...ONE, reserveSeconds }); await r.use("a"); r.busy.a = WORKING; await r.use("b"); r.t++; await r.use("c"); r.busy.a = null; await r.pool.toSleep("a"); assert.deepEqual(r.pool.ready(), ["b"]);
    r.t += reserveSeconds * 1000 - 1; await r.sweep(); assert.deepEqual(r.pool.ready(), ["b"]); r.t += 1; await r.sweep(); assert.deepEqual(r.pool.ready(), ["c"], reserveSeconds + "");
  }
  const r = rig(t, ONE); await r.use("a"); r.busy.a = WORKING; await r.use("b"); r.t += DAY - 1; await r.sweep(); assert.equal(r.pool.look("b").place, 1); r.t += 1; await r.sweep(); assert.equal(r.pool.look("b").place, 0);
});
test("a turn: over at its minutes, not before; a computer that says it is busy for ever: after its longest", async (t) => {
  for (const turnMinutes of [1, 30, 1440]) { const r = rig(t, { ...ONE, turnMinutes, idleMinutes: 1440, yieldIdleSeconds: 3600 }); await r.use("a"); r.busy.a = WORKING; await r.use("b"); r.busy.a = null; r.t += turnMinutes * MIN - 1; assert.equal((await r.use("a")).ok, true); r.t += 1; await r.use("b"); const x = await r.use("a"); assert.deepEqual([x.why, x.turn], ["full", true], turnMinutes + ""); }
  const r = rig(t); await r.use("a"); r.busy.a = WORKING; r.t += HELD_MOST_MS; await r.sweep(); assert.equal(r.state("a"), "awake"); r.t += 1; await r.sweep(); assert.equal(r.state("a"), "asleep");
});
test("places: taken from one unused for 60 minutes, not 59:59.999; not tried again for an hour after a failed copy", async (t) => {
  for (const awayAfterMinutes of [5, 60, 100000]) { const r = rig(t, { maxComputers: 1, awayAfterMinutes, awayAfterDays: 0 }); await r.use("a"); await r.pool.busy; await r.pool.alone("a", () => {}); const at = r.store.data.machines.a.usedAt; r.t = at + awayAfterMinutes * MIN - 1; assert.equal((await r.use("b", { waitMs: 5000 })).why, "accounts"); r.t += 1; assert.equal((await r.use("b", { waitMs: 5000 })).ok, true, awayAfterMinutes + ""); assert.equal(r.state("a"), "away"); }
  const r = rig(t, { maxComputers: 1 }); await r.use("a"); await r.pool.alone("a", () => {}); r.t += HOUR; r.failOut = 1; assert.equal((await r.use("b", { waitMs: 5000 })).why, "accounts"); const at = r.t; r.t = at + AGAIN_AWAY_MS - 1; assert.equal((await r.use("b", { waitMs: 5000 })).ok, false); r.t = at + AGAIN_AWAY_MS; assert.equal((await r.use("b", { waitMs: 5000 })).ok, true);
  assert.equal(AGAIN_BACK_MS, 5 * MIN);
});
test("the disk: a new one at 60 GB and not under; one that is here at 10 GB and not under; the one that grew by 1 GB is closed under 20", async (t) => {
  const r = rig(t); r.free = 59.99; assert.equal((await r.use("a")).why, "disk"); r.free = 60; assert.equal((await r.use("a")).ok, true); await r.pool.toSleep("a"); r.free = 9.99; assert.equal((await r.use("a")).why, "disk"); r.free = 10; assert.equal((await r.use("a")).ok, true);
  r.free = 19.99; r.gb.a = 1 + GREW_GB - 0.01; await r.sweep(); assert.equal(r.state("a"), "awake"); r.free = 20; r.gb.a = 1 + GREW_GB; await r.sweep(); assert.equal(r.state("a"), "awake"); r.free = 19.99; await r.sweep(); assert.equal(r.state("a"), "asleep"); assert.equal((await r.use("a")).why, "disk"); r.free = 20; assert.equal((await r.use("a")).ok, true);
});
test("memory: exactly full, one MB short; what the machine has, to the megabyte; a loan of nothing, too much, or words", async (t) => {
  const r = rig(t, { totalMemoryMb: 16384, machines: { coder: false } }); assert.equal((await r.use("a")).ok, true); assert.equal((await r.use("b")).ok, true); assert.equal((await r.use("c")).why, "full"); assert.equal(r.pool.status().usedMemoryMb, 16384);
  const q = rig(t, { totalMemoryMb: 16383, machines: { coder: false } }); await q.use("a"); assert.equal((await q.use("b")).why, "full"); assert.equal(q.pool.lend(8192), false); assert.equal(q.pool.lend(8191), true);
  const p = rig(t, ONE); assert.equal(p.pool.lend(8193), false); assert.equal(p.pool.lend(8192), true); assert.equal((await p.use("a")).why, "full"); for (const x of [0, -5, NaN, undefined]) assert.equal(p.pool.lend(x), true); assert.equal(p.pool.status().usedMemoryMb, 8192, "the one in line has it"); assert.equal((await p.use("a")).ok, true);
  const c = checkConfig({}); assert.equal(memoryWeHave(c, memoryNeeded(c)), 24576); assert.ok(memoryWeHave(c, memoryNeeded(c) - 1) < 24576); for (const f of [0, 1, 8192, 8575, 8576, 20000]) { const mb = memoryWeHave(c, f); assert.ok(mb >= 0 && memoryNeeded(c, mb) <= Math.max(f, 0), f + ""); }
});
test("a system that does not start is tried again after a day, not before", async (t) => {
  const r = rig(t); await r.use("a"); await r.pool.toSleep("a"); r.newest = "s2"; r.bad.add("s2"); await r.use("a"); assert.equal(r.store.data.machines.a.image, "s1"); await r.pool.toSleep("a"); r.bad.clear(); r.t += RETRY_IMAGE_MS - 1; await r.use("a"); assert.equal(r.store.data.machines.a.image, "s1"); await r.pool.toSleep("a"); r.t += 1; await r.use("a"); assert.equal(r.store.data.machines.a.image, "s2");
});
test("the keys: 19 letters are too few and 20 enough, spaces around don't count; pieces of exactly 1 MB, one less, one more and none come back whole", async () => {
  assert.throws(() => sealer("x".repeat(KEY_MIN - 1)), /shorter than 20/); assert.throws(() => sealer(" ".repeat(9) + "x".repeat(19)), /shorter/); for (const x of [undefined, null, "", 5]) assert.throws(() => sealer(x), /missing or shorter/); sealer("x".repeat(20)).destroy();
  for (const n of [0, 1, 2 ** 20 - 1, 2 ** 20, 2 ** 20 + 1, 3 * 2 ** 20]) { const s = sealer(KEY), o = opener(KEY), out = []; s.pipe(o); o.on("data", (d) => out.push(d)); s.end(Buffer.alloc(n, 7)); await new Promise((ok, no) => { o.on("end", ok); o.on("error", no); }); assert.ok(Buffer.concat(out).equals(Buffer.alloc(n, 7)), n + ""); }
});
test("a signed request: good for exactly a minute either way; 100 letters of an account, not 101; numbers used once", async () => {
  const now = 1_800_000_000_000, q = { method: "GET", path: "/x", account: "a" }, at = async (ms, more = {}) => (await checkAsk(SECRET, TO_HOST, { ...q, ...more, headers: await signAsk(SECRET, TO_HOST, { ...q, ...more }, { now: now + ms }) }, { now })).why || "ok";
  assert.deepEqual([await at(-LINK_WINDOW_MS), await at(-LINK_WINDOW_MS - 1), await at(LINK_WINDOW_MS), await at(LINK_WINDOW_MS + 1), await at(0, { account: "a".repeat(100) }), await at(0, { account: "a".repeat(101) }), await at(0, { account: "a:coder" })], ["ok", "clock", "ok", "clock", "ok", "signature", "signature"]);
  const s = noncesSeen({ max: 2 }); assert.deepEqual([s.first("1", now), s.first("1", now), s.first("2", now), s.first("3", now), s.first("3", now + 3 * MIN)], [true, false, true, false, true]);
});
test("the door: an account's 64th request at once is taken, the 65th told to come back, another account's is not", async (t) => {
  let go; const wait = new Promise((ok) => { go = ok; }), s = makeServer({ secret: SECRET, started: Date.now() - 1000, fetchFn: async () => new Response("{}"), pool: { peek: () => null, sweep: async () => {}, async get() { await wait; return { ok: true, url: "http://b", key: "k", end() {} }; } } }); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  const path = "/v1/gloopy/box/x", ask = async (account) => (await fetch("http://127.0.0.1:" + s.address().port + path, { headers: await signAsk(SECRET, TO_HOST, { path, account }) })).status, all = Array.from({ length: ACCOUNT_OPEN }, () => ask("ann")); await pause(500);
  assert.equal(await ask("ann"), 503); const bob = ask("bob"); await pause(50); go(); assert.deepEqual([...new Set(await Promise.all(all))], [200]); assert.equal(await bob, 200); assert.equal(await ask("ann"), 200);
});
test("slots, link limits, settings page, small files and answers: at and one over", async (t) => {
  for (const n of [1, 201, 250]) assert.match(vmNet(n).mac, /^02:67:6c:00:00:[0-9a-f]{2}$/); for (const n of [0, 251, 1.5, "1", undefined]) assert.throws(() => vmNet(n), /no such slot/);
  assert.deepEqual(linkLimits({}), {}); assert.equal(linkLimits({ uploadMbps: 1 }).tx_rate_limiter.bandwidth.size, 125_000); assert.equal(linkLimits({ downloadMbps: 100000 }).rx_rate_limiter.bandwidth.size, 12.5e9);
  const base = JSON.parse(settingsPage({ key: "" }, { system: "", dns: [] }).toString().replace(/\0+$/, "")), room = 4096 - Buffer.byteLength(JSON.stringify(base)); assert.equal(settingsPage({ key: "k".repeat(room) }, { system: "", dns: [] }).length, 4096); assert.throws(() => settingsPage({ key: "k".repeat(room + 1) }, { system: "", dns: [] }), /too long/);
  const f = join(temp(t), "f"); writeFileSync(f, "x".repeat(65536)); assert.equal(readPlain(f).length, 65536); writeFileSync(f, "x".repeat(65537)); assert.throws(() => readPlain(f), /not a plain file/);
  const say = async function* () { yield Buffer.alloc(5); yield Buffer.alloc(5); }; assert.equal((await readUpTo(say(), 10)).length, 10); assert.equal(await readUpTo(say(), 9), null); assert.equal((await readUpTo(null, 0)).length, 0);
});
// (nft's own look at the words, in a network of its own that ends with it, and nothing is loaded even there.)
const nft = process.platform === "linux" && process.getuid() === 0 && spawnSync("unshare", ["-n", "nft", "--version"]).status === 0;
test("the network rules read well at the least and the most of each limit, and with none", { skip: !nft && "needs root, unshare and nft" }, () => {
  for (const o of [{}, { openConnections: 0, newConnections: 0 }, { openConnections: 1, newConnections: 1 }, { openConnections: 1000000, newConnections: 100000 }]) { const r = spawnSync("unshare", ["-n", "sh", "-c", "cat | nft -c -f -"], { input: rules() + limitRules(o) }); assert.equal(r.status, 0, JSON.stringify(o) + r.stderr); }
});
test("the commands: no name, a wrong name, no file, not a copy, words for numbers: said, never a crash", async (t) => {
  const dir = temp(t), r = rig(t), config = checkConfig({ dataDir: dir, runDir: dir, port: 20000 + ((process.pid + 7) % 20000) });
  const h = await serve({ config, env: { GLOOPY_HOST_SECRET: SECRET, GLOOPY_BACKUP_KEY: KEY }, driver: r.driver, store: memoryStore(), say: () => {}, freeMb: () => 40_000, freeDiskGb: () => 500, fetchFn: async () => new Response("{}") }); t.after(() => h.stop());
  for (const c of ["update", "recover", "reset"]) for (const id of [undefined, "", "nobody", 5, "__proto__", "constructor"]) assert.equal((await command(config, c, { id })).why, "none", c + " " + id);
  for (const id of [undefined, "nobody"]) assert.equal((await command(config, "sleep", { id })).ok, false);
  assert.match((await command(config, "backup", {})).error, /say where/); assert.match((await command(config, "backup", { to: dir })).error, /outside/); assert.match((await command(config, "nothing", {})).error, /no such command/); assert.match((await command(config, "constructor", {})).error, /no such command/);
  for (const file of [undefined, "", 5]) assert.match((await command(config, "restore", { file })).error, /say which copy/); assert.match((await command(config, "restore", { file: join(dir, "none") })).error, /there is no file .*none/);
  const f = join(dir, "x.glbak"); for (const s of ["", "GLBAK1\n", "hello ".repeat(20)]) { writeFileSync(f, s); assert.match((await command(config, "restore", { file: f })).error, /cut short|not a copy/); }
  for (const mb of ["x", -1, null]) assert.equal((await command(config, "lend", { mb })).ok, true); assert.equal((await command(config, "lend", { mb: 1e9 })).ok, false);
});
