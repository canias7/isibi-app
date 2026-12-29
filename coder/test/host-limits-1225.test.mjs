// THE CLOUD MACHINES' HOST AT ITS LIMITS (2026-12-25): every setting at its least, its most and one past each; the door's largest request
// and answer to the byte; and accounts, jobs, sleeps, crashes and a full disk in a random order, with a pretend driver that keeps
// each computer's files. Nothing here starts a real computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig, loadConfig, DEFAULTS } from "../host/config.mjs";
import { makePool } from "../host/pool.mjs";
import { openStore, memoryStore, machineName } from "../host/store.mjs";
import { makeServer, BODY_MAX } from "../host/server.mjs";
import { signAsk, checkAnswer, TO_HOST } from "../src/gloopy-link.mjs";

const MIN = 60_000, HOUR = 60 * MIN, KEY = "test-only-backup-key-".repeat(3), SECRET = "test-only-secret-".repeat(3), temp = (t) => { const d = mkdtempSync(join(tmpdir(), "gl-lim-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const says = (over, words) => assert.throws(() => checkConfig(over), (e) => { assert.match(e.message, words); assert.doesNotMatch(e.message, /undefined|TypeError|Cannot read/); return true; }, JSON.stringify(over));

test("every number in the settings: its least and its most are taken, one past either, a half, words or nothing are named", () => {
  const most = { totalMemoryMb: [512, 1048576], overheadMb: [0, 8192], maxComputers: [1, 200], diskFloorGb: [0, 100000], diskHardFloorGb: [0, 100000], idleMinutes: [1, 1440], yieldIdleSeconds: [5, 3600], reserveSeconds: [15, 1800], turnMinutes: [1, 1440], awayAfterMinutes: [5, 100000], awayAfterDays: [0, 3650], logsMb: [50, 100000], buildCacheGb: [0, 2000], startSeconds: [5, 90], port: [1024, 65535], tickSeconds: [15, 300], backupKeep: [1, 365], backupHour: [-1, 23], uploadMbps: [0, 100000], downloadMbps: [0, 100000], openConnections: [0, 1000000], newConnections: [0, 100000] };
  // (Every number there is, so that a new one is added here too.)
  assert.deepEqual(Object.keys(DEFAULTS).filter((k) => typeof DEFAULTS[k] === "number").sort(), Object.keys(most).sort());
  const small = { machines: { gloopy: { memoryMb: 512 }, coder: false } };
  for (const [k, [lo, hi]] of Object.entries(most)) {
    for (const v of [lo, hi]) assert.equal(checkConfig({ ...small, [k]: v })[k], v, k + " " + v);
    for (const v of [lo - 1, hi + 1, lo + 0.5, String(lo), null, NaN, Infinity, [], {}]) says({ ...small, [k]: v }, new RegExp('"' + k + '" must be a whole number from ' + lo + " to " + hi));
  }
  for (const [k, [lo, hi]] of Object.entries({ cpus: [1, 32], memoryMb: [512, 262144], diskGb: [5, 2000] })) {
    for (const v of [lo, hi]) assert.equal(checkConfig({ totalMemoryMb: 1048576, machines: { coder: { [k]: v } } }).machines.coder[k], v);
    for (const v of [lo - 1, hi + 1, "4", null]) says({ totalMemoryMb: 1048576, machines: { coder: { [k]: v } } }, new RegExp("machines.coder." + k));
  }
  assert.equal(checkConfig({ totalMemoryMb: 16384 }).machines.coder.memoryMb, 16384, "exactly one of them fits"); assert.equal(checkConfig({ totalMemoryMb: 16383 }).machines.coder, undefined); says({ totalMemoryMb: 16383, machines: { coder: { cpus: 2 } } }, /more than totalMemoryMb/);
});

test("settings that are not settings: said in words, never a program's own error", (t) => {
  for (const raw of [null, [], "x", 5, true]) says(raw, /must be a list of names and values/);
  for (const [k, v] of Object.entries({ dns: ["999.1.1.1"], listen: "0.0.0.0", driver: "docker", image: "../x", dataDir: "var", awayDir: "x", backupDir: "../x", workerUrl: "http://x.example", ownerAccounts: ["a b"], machines: [] })) says({ [k]: v }, new RegExp('"' + k + '"'));
  for (const v of [[], ["1.1.1"], ["::1"], "1.1.1.1", [null]]) says({ dns: v }, /"dns"/); assert.deepEqual([...checkConfig({ dns: ["255.255.255.255"] }).dns], ["255.255.255.255"]);
  says({ constructor: 1 }, /"constructor" is not a setting/); says({ machines: { coder: { constructor: 1 } } }, /"machines.coder.constructor" is not a setting/); says({ machines: { gloopy: false, coder: false } }, /no kind of computer left/);
  const f = join(temp(t), "host.json"), load = (s) => { writeFileSync(f, s); return loadConfig({ GLOOPY_HOST_CONFIG: f }); };
  assert.equal(load("  \n").port, 8790); assert.equal(load("{}").port, 8790); assert.throws(() => load("null"), /names and values/); assert.throws(() => load("{"), /not valid JSON/); assert.throws(() => loadConfig({ GLOOPY_HOST_CONFIG: f + "-none" }), /could not be read/);
});

test("the door: 48 MB goes in and out whole, a byte more is refused either way; a kind or a word nobody has is answered plainly", { timeout: 90000 }, async (t) => {
  let got = 0, answer = 0; const box = http.createServer(async (q, a) => { got = 0; for await (const c of q) got += c.length; a.writeHead(200, { "content-type": "application/octet-stream" }); a.end(Buffer.alloc(answer, 7)); });
  await new Promise((ok) => box.listen(0, "127.0.0.1", ok)); t.after(() => { box.closeAllConnections(); box.close(); });
  let renewed = 0; const driver = { refuse: () => "", image: () => "s1", async create() {}, async start() { return { url: "http://127.0.0.1:" + box.address().port }; }, async sleep() {}, async close() {}, async kill() {}, async alive() { return true; }, async list() { return []; }, async renew() { renewed++; } };
  const pool = makePool({ config: checkConfig({}), driver, store: memoryStore(), freeDiskGb: async () => 500, askBusy: async () => ({ working: 0 }) });
  const s = makeServer({ pool, secret: SECRET, started: Date.now() - 1000 }); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  const ask = async (path, body, account = "ann") => { const h = await signAsk(SECRET, TO_HOST, { method: "POST", path, account, body }); const r = await fetch("http://127.0.0.1:" + s.address().port + path, { method: "POST", headers: h, body }); const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, n: b.length, own: await checkAnswer(SECRET, TO_HOST, { nonce: h["x-gl-nonce"], status: r.status, headers: r.headers, body: b }), text: b.subarray(0, 200).toString() }; };
  const full = Buffer.alloc(BODY_MAX, 1); let r = await ask("/v1/coder/box/c/x/files", full); assert.deepEqual([r.status, r.own, got], [200, true, BODY_MAX]);
  r = await ask("/v1/coder/box/c/x/files", Buffer.alloc(BODY_MAX + 1)).catch(() => ({ status: 413 })); assert.equal(r.status, 413); assert.equal(got, BODY_MAX, "it never reached the computer");
  answer = BODY_MAX; r = await ask("/v1/coder/box/c/x/files", "{}"); assert.deepEqual([r.status, r.n, r.own], [200, BODY_MAX, true]); answer++; r = await ask("/v1/coder/box/c/x/files", "{}"); assert.deepEqual([r.status, r.own], [502, true]); assert.match(r.text, /too long/);
  for (const kind of ["nothing", "constructor"]) { r = await ask("/v1/" + kind + "/box/health", "{}"); assert.deepEqual([r.status, JSON.parse(r.text).why], [503, "not-allowed"], kind); } assert.deepEqual(pool.ids(), ["ann:coder"], "nothing was made for it");
  answer = 1; for (const how of ["", "constructor", "UPDATE"]) assert.equal((await ask("/v1/coder/renew", JSON.stringify({ do: how }))).status, 409, how); assert.equal(renewed, 0); assert.equal((await ask("/v1/coder/renew", '{"do":"update"}')).status, 200); assert.equal(renewed, 1);
});

test("whoever is told to wait is in the line: a turn that ran out just as it asks again puts it behind the next one, never nowhere", async () => {
  let clock = 1_800_000_000_000; const busy = {}; const on = new Set();
  const driver = { refuse: () => "", image: () => "s1", async create() {}, async start(m) { on.add(m.name); return { url: "http://" + m.name }; }, async sleep(m) { on.delete(m.name); }, async close(m) { on.delete(m.name); }, async kill(m) { on.delete(m.name); }, async alive(m) { return on.has(m.name); }, async list() { return []; } };
  const config = checkConfig({ totalMemoryMb: 8192, machines: { gloopy: { memoryMb: 8192 }, coder: { memoryMb: 8192 } } }), store = memoryStore();
  const pool = makePool({ config, driver, store, freeDiskGb: async () => 500, askBusy: async ({ url }) => ({ working: busy[url] ? 1 : 0, workingMs: 1 }), now: () => clock });
  const a = await pool.get("a"); assert.equal(a.ok, true); busy[a.url] = true; a.end();
  for (const [i, id] of ["b", "c"].entries()) { const r = await pool.get(id, { waitMs: 20 }); assert.deepEqual([r.why, r.place, r.of], ["full", i + 1, i + 1]); }
  busy[a.url] = false; clock += 60 * MIN; await pool.sweep(); pool.ready(); /* the website is told */ const mine = store.data.line.find((x) => x.id === "b"); assert.ok(mine.until > clock, "b's turn");
  clock = mine.until + 1; const r = await pool.get("b", { waitMs: 20 }); assert.deepEqual([r.ok, r.why, r.place, r.of], [false, "full", 1, 1], JSON.stringify([r, store.data.line]));
  const c = await pool.get("c"); assert.equal(c.ok, true); c.end(); clock += 60 * MIN; await pool.sweep(); assert.equal((await pool.get("b")).ok, true);
});

test("accounts, jobs, waits, power cuts and a full disk in any order: memory and places never over, each account its own files, and in the end everybody gets in", { timeout: 100000 }, async (t) => {
  for (const seed of process.env.SEEDS ? Array.from({ length: Number(process.env.SEEDS) }, (_, i) => i + 1) : [1, 2, 3]) {
    let x = seed * 7919; const rnd = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); }, pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const dir = temp(t), disks = new Map(), on = new Map(), busy = {}, wrote = {}; let clock = 1_800_000_000_000, free = 500, pool, store, epoch = 0;
    const config = checkConfig({ dataDir: dir, maxComputers: 4, awayAfterMinutes: 5 }), ids = ["a", "b", "c", "d", "a:coder", "b:coder", "c:coder"];
    const driver = {
      refuse: () => "", image: () => "s1", hasImage: () => true, holders: () => [...disks].map(([slot, d]) => ({ slot, name: d.name })), usedGb: () => 1,
      async create(m) { const d = disks.get(m.slot); assert.ok(!d || d.name === m.name, "a disk of somebody else in its place"); if (!d) disks.set(m.slot, { name: m.name, files: "" }); },
      async start(m) { const d = disks.get(m.slot); assert.equal(d && d.name, m.name, "its own disk"); if (rnd(12) === 0) throw new Error("it stopped"); on.set(m.name, m.memoryMb); return { url: "http://" + m.name }; },
      async sleep(m) { if (rnd(15) === 0) throw new Error("no answer"); on.delete(m.name); }, async close(m) { on.delete(m.name); }, async kill(m) { on.delete(m.name); }, async alive(m) { return on.has(m.name); }, async address(m) { return "http://" + m.name; }, async list() { return [...on.keys()].map((name) => ({ name, running: true })); },
      async renew() {}, async remove(m) { if (disks.get(m.slot)?.name === m.name) disks.delete(m.slot); }, async copyOut(m, to) { if (rnd(8) === 0) throw new Error("a bad block"); to.write(disks.get(m.slot).files || " "); }, async copyIn(m, from, alive) { let s = ""; for await (const c of from) s += c; alive(); disks.get(m.slot).files = s; },
    };
    const boot = async () => {
      const mine = ++epoch; store = openStore(join(dir, "host.json")); const save = store.save; store.save = () => { if (mine === epoch) save(); };
      // (The program before is dead: nothing it had begun goes on, as when the power goes.)
      const alive = () => { if (mine !== epoch) throw new Error("no power"); }, mineOnly = Object.fromEntries(Object.entries(driver).map(([k, f]) => [k, ["create", "start", "sleep", "close", "kill", "remove", "copyOut", "copyIn"].includes(k) ? async (...a) => { alive(); return f(...a, alive); } : f]));
      pool = makePool({ config, driver: mineOnly, store, freeDiskGb: async () => free, askBusy: async ({ url }) => ({ working: busy[url.slice(7)] ? 1 : 0, workingMs: 1 }), now: () => clock, pass: KEY }); await pool.start();
    };
    await boot();
    const look = () => {
      const s = pool.status(); assert.ok(s.usedMemoryMb <= config.totalMemoryMb, "memory " + s.usedMemoryMb); assert.ok([...on.values()].reduce((a, b) => a + b, 0) <= config.totalMemoryMb, "running"); assert.ok(disks.size <= 4, "places " + disks.size);
      const line = store.data.line.map((y) => y.id); assert.equal(new Set(line).size, line.length, "in line once"); assert.equal(new Set(Object.values(store.data.machines).map((m) => m.key)).size, Object.keys(store.data.machines).length, "a key of its own");
    };
    const use = async (id) => {
      const r = await pool.get(id, { waitMs: 200 }); if (!r.ok) { assert.ok(["full", "accounts", "starting", "back", "disk", "error"].includes(r.why), JSON.stringify(r)); if (["full", "accounts"].includes(r.why)) assert.ok(r.place >= 1 && r.place <= r.of, JSON.stringify(r)); return false; }
      assert.equal(r.url, "http://" + machineName(id)); assert.equal(r.key, store.data.machines[id].key); const d = [...disks.values()].find((y) => y.name === machineName(id));
      if (wrote[id]) assert.equal(d.files, wrote[id], "seed " + seed + ": " + id + " finds its files"); d.files = wrote[id] = id + " " + clock + " " + rnd(1e6); r.end(); return true;
    };
    for (let i = 0; i < 250; i++) {
      const id = ids[rnd(ids.length)], what = rnd(20); clock += rnd(4 * MIN);
      if (what < 9) await use(id); else if (what < 11) await Promise.all([use(id), use(ids[rnd(ids.length)]), use(ids[rnd(ids.length)])].map((p) => p.catch((e) => { throw e; })));
      else if (what < 13) busy[machineName(id)] = !busy[machineName(id)]; else if (what < 17) { clock += 6 * MIN; await pool.sweep(); await pause(2); } else if (what === 17) free = free === 500 ? 5 : 500;
      else if (what === 18) on.delete(machineName(id)); else { if (rnd(2)) on.clear(); await boot(); }
      look();
    }
    // Everything calm again: each one gets in, with its files. (Within a day and a bit: one whose last word is not known, after a
    // power cut, keeps its place until it was woken to see that its work is saved, which is done once a day. places.mjs, make)
    free = 500; for (const k of Object.keys(busy)) busy[k] = false;
    for (const id of ids) { let ok = false; for (let i = 0; i < 160 && !ok; i++) { ok = await use(id); clock += 10 * MIN; await pool.sweep(); await pause(1); look(); } assert.ok(ok, "seed " + seed + ": " + id + " never got in: " + JSON.stringify([pool.status(), clock, store.data.line, Object.values(store.data.machines).map((m) => [m.id, m.slot, m.made, m.quiet, clock - (m.usedAt || 0), m.awayFailed && clock - m.awayFailed, m.nudgedAt && clock - m.nudgedAt, m.leaving])])); clock += HOUR; }
  }
});
