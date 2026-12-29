// MORE ACCOUNTS THAN PLACES (2026-12-25, coder/host): the longest-unused computer is put away as a checked copy and comes back whole;
// turns while others wait; a new system that does not start; records after a power cut. A pretend driver keeps each
// computer's files, as the disk of the real one would: nothing here starts a real computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, symlinkSync, linkSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig } from "../host/config.mjs";
import { makePool, RETRY_IMAGE_MS } from "../host/pool.mjs";
import { AGAIN_AWAY_MS, AGAIN_BACK_MS } from "../host/places.mjs";
import { openStore, machineName } from "../host/store.mjs";
import { backupAll, restore, opensWith } from "../host/backup.mjs";
import { copyOf } from "../host/disks.mjs";
import { microvmDriver } from "../host/driver-microvm.mjs";
import { startNoted, healthOf } from "../host/health.mjs";
import { systemsInUse, tidy } from "../host/tidy.mjs";

const KEY = "test-only-backup-key-".repeat(3), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), temp = () => mkdtempSync(join(tmpdir(), "gl-many-"));

/** The machine under the host: slots with disks (they outlast a crash of the program), systems, and what runs. */
function machine() {
  const m = { disks: new Map(), on: new Map(), systems: new Set(["s1"]), newest: "s1", bad: new Set(), log: [], failCopyIn: 0, slowOut: 0, spoil: false };
  m.driver = {
    name: "pretend", refuse: () => "", image: () => m.newest, hasImage: (i) => m.systems.has(i), async ready() {},
    holders: () => [...m.disks].map(([slot, d]) => ({ slot, name: d.name })), usedGb: (x) => { const d = m.disks.get(x.slot); return d && d.files ? 1 : 0; },
    async create(x) { const d = m.disks.get(x.slot); if (d && d.name !== x.name) throw new Error("slot " + x.slot + " holds another computer's disk"); if (!d) m.disks.set(x.slot, { name: x.name, files: "" }); },
    async start(x, { image }) { const d = m.disks.get(x.slot); if (!d || d.name !== x.name) throw new Error("not its disk"); if (m.bad.has(image)) throw new Error("the system " + image + " stops"); if (!d.files) d.files = "made for " + x.account; m.on.set(x.name, image); m.log.push("start " + x.account + " " + image); return { url: "http://" + x.name }; },
    async sleep(x) { m.on.delete(x.name); m.log.push("sleep " + x.account); }, async close(x) { m.on.delete(x.name); m.log.push("close " + x.account); }, async kill(x) { m.on.delete(x.name); },
    async alive(x) { return m.on.has(x.name); }, async address(x) { return "http://" + x.name; }, async list() { return [...m.on.keys()].map((name) => ({ name, running: true })); },
    async renew(x, how) { m.log.push(how + " " + x.account); }, async remove(x) { if (m.disks.get(x.slot)?.name === x.name) m.disks.delete(x.slot); },
    async copyOut(x, to) { if (m.slowOut) await pause(m.slowOut); to.write(m.disks.get(x.slot).files); },
    async copyIn(x, from) { let s = ""; for await (const c of from) s += c; if (m.failCopyIn > 0) { m.failCopyIn--; throw new Error("the power went"); } m.disks.get(x.slot).files = s; },
  };
  return m;
}
function rig(over = {}, { m = machine(), dir = temp(), pass = KEY, free = 500, t = 1_800_000_000_000 } = {}) {
  const r = { m, dir, t, busy: {}, free, room: [], log: [] };
  r.boot = () => {
    r.config = checkConfig({ dataDir: dir, ...over }); r.store = openStore(join(dir, "host.json"), { log: (s) => r.log.push(s) });
    r.pool = makePool({ config: r.config, driver: m.driver, store: r.store, freeDiskGb: async () => r.free, askBusy: async ({ key }) => { const x = Object.values(r.store.data.machines).find((y) => y.key === key); return r.busy[x.id] === undefined ? { working: 0 } : r.busy[x.id]; }, now: () => r.t, onRoom: (a) => r.room.push(...a), log: (s) => r.log.push(s), pass });
    return r;
  };
  r.use = async (a, o) => { const x = await r.pool.get(a, o); if (x.ok) x.end(); return x; };
  r.sweep = async () => { await r.pool.sweep(); await pause(15); };
  r.away = () => { try { return readdirSync(join(dir, "away")); } catch { return []; } };
  r.files = (a) => [...m.disks.values()].find((d) => d.name === machineName(a))?.files;
  r.write = (a, s) => { [...m.disks.values()].find((d) => d.name === machineName(a)).files = s; };
  return r.boot();
}
const WORKING = { working: 1, workingMs: 1 };
/** Two places, both taken: "a" for longer. */
async function two(over = {}, o = {}) { const r = rig({ maxComputers: 2, ...over }, o); await r.use("a"); r.write("a", "a's work"); r.t += 1000; await r.use("b"); r.write("b", "b's work"); r.t += 11 * MIN; await r.sweep(); r.t += 60 * MIN; return r; }

// ── PLACES ──
test("the 3rd account of 2 places: the longest-unused is put away as a copy that opens with the key, and comes back with everything", async () => {
  const r = await two(); const key = r.store.data.machines.a.key;
  assert.equal((await r.use("c")).ok, true); assert.equal(r.pool.look("a").state, "away"); assert.equal(r.pool.look("b").state, "asleep"); assert.equal(r.files("a"), undefined, "its place is free");
  const [f] = r.away(); assert.equal(r.away().length, 1); assert.equal(await opensWith(join(r.dir, "away", f), KEY), true); assert.equal(await opensWith(join(r.dir, "away", f), KEY + "x"), false);
  assert.ok(!readFileSync(join(r.dir, "away", f)).includes("a's work"), "encrypted"); assert.deepEqual(r.pool.status().places, { most: 2, free: 0, away: 1 });
  r.t += 11 * MIN; await r.sweep(); r.t += 60 * MIN;
  const back = await r.use("a"); assert.equal(back.ok, true); assert.equal(back.key, key, "the same computer"); assert.equal(r.files("a"), "a's work"); assert.equal(r.pool.look("b").state, "away"); assert.equal(r.away().length, 1, "only b's copy is left");
});
test("a place is freed only for one that is asleep, quiet and unused for an hour: else a line with numbers, told when it is their turn", async () => {
  const r = rig({ maxComputers: 2 }); await r.use("a"); await r.use("b"); r.busy.a = r.busy.b = WORKING;
  assert.deepEqual(await r.use("c"), { ok: false, why: "accounts", place: 1, of: 1 }); r.t++; assert.deepEqual(await r.use("d"), { ok: false, why: "accounts", place: 2, of: 2 });
  r.t++; assert.equal((await r.use("a")).ok, true, "whoever has a computer is not held up by them"); assert.deepEqual([r.pool.look("c").place, r.pool.look("d").of], [1, 2]);
  r.busy.a = r.busy.b = undefined; r.t += 11 * MIN; await r.sweep(); await r.sweep(); assert.deepEqual(r.away(), [], "used within the hour");
  r.t += 60 * MIN; await r.sweep(); await r.sweep(); await r.sweep(); assert.ok(r.room.includes("c")); assert.equal((await r.use("c")).ok, true); assert.equal((await r.use("d")).ok, true);
  assert.equal(r.pool.status().places.away, 2);
});
test("work not saved is never put away; it is woken once a day so that the website can save it, and then it can be", async () => {
  const r = await two(); r.store.data.machines.a.quiet = ""; r.store.data.machines.b.quiet = "";
  assert.equal((await r.use("c")).why, "accounts"); assert.deepEqual(r.away(), []); assert.equal(r.pool.look("a").state !== "asleep", true, "woken"); await pause(10);
  r.t += 11 * MIN; await r.sweep(); await r.sweep(); await r.sweep(); assert.equal(r.pool.look("a").state, "away", "now it is saved"); assert.equal((await r.use("c")).ok, true);
});
test("without the key no place is freed, and nobody's computer is touched", async () => {
  const r = await two({}, { pass: "" }); assert.equal((await r.use("c")).why, "accounts"); assert.deepEqual(r.away(), []); assert.equal(r.files("a"), "a's work");
});
test("a copy that does not read back as it was: thrown away, the place kept, and not tried again for an hour; the next one is", async () => {
  const r = await two(); const out = r.m.driver.copyOut; let n = 0;
  r.m.driver.copyOut = async (x, to) => { n++; if (x.account === "a") throw new Error("tar: a bad block"); return out(x, to); };
  assert.equal((await r.use("c")).ok, true); assert.equal(r.files("a"), "a's work"); assert.equal(r.pool.look("b").state, "away"); assert.equal(n, 2); assert.ok(r.log.some((l) => /not put away, nothing changed: tar: a bad block/.test(l))); assert.equal(r.away().length, 1);
  assert.equal(r.pool.places.candidates().length, 0); r.t += AGAIN_AWAY_MS + 1; assert.equal(r.pool.places.candidates()[0].id, "a");
});
test("no room on the disk for the copy: nothing changes", async () => { const r = await two(); r.free = 30; assert.notEqual((await r.use("c")).ok, true); assert.equal(r.files("a"), "a's work"); assert.deepEqual(r.away(), []); });
test("whoever has it comes back while it is copied: theirs at once, no copy left", async () => {
  const r = await two(); r.m.slowOut = 150; r.store.data.machines.b.awayFailed = r.t; const c = r.use("c", { waitMs: 400 }); await pause(40);
  assert.equal((await r.use("a")).ok, true); assert.equal(r.files("a"), "a's work"); assert.equal((await c).why, "accounts"); assert.deepEqual(r.away(), []);
});
test("a copy that takes long: the wait says it is on its way back, and the website is told when it is", async () => {
  const r = await two(); await r.use("c"); r.t += 11 * MIN; await r.sweep(); r.t += HOUR; const into = r.m.driver.copyIn; r.m.driver.copyIn = async (x, f) => { await pause(120); return into(x, f); };
  await r.pool.places.make(); assert.equal((await r.use("a", { waitMs: 20 })).why, "back"); assert.equal(r.pool.look("a").state, "back"); await pause(250); assert.ok(r.room.includes("a")); assert.equal((await r.use("a")).ok, true); assert.equal(r.files("a"), "a's work");
});
test("one that does not come back keeps its copy, frees the place, and is tried again after five minutes", async () => {
  const r = await two(); await r.use("c"); r.t += 11 * MIN; await r.sweep(); r.t += HOUR; r.m.failCopyIn = 1;
  assert.equal((await r.use("a")).why, "error"); assert.ok(r.away().some((f) => f.startsWith(machineName("a")))); assert.equal((await r.use("a")).why, "error"); r.t += AGAIN_BACK_MS + 1; assert.equal((await r.use("a")).ok, true); assert.equal(r.files("a"), "a's work");
});
test("the program dies at any step of going away or coming back: the files are always there after it starts again", async () => {
  for (const step of [1, 2, 3, 4, 5, 6, 7, 8]) for (const way of ["away", "back"]) {
    const r = await two(); if (way === "back") { await r.use("c"); r.t += 11 * MIN; await r.sweep(); r.t += HOUR; await r.pool.places.make(); }
    // (From the step's point on nothing is written down any more, on the disks or in the records, as when the power goes.)
    let n = 0; const dead = () => { if (++n >= step) throw new Error("no power"); };
    const save = r.store.save; r.store.save = () => { dead(); return save(); };
    const d = r.m.driver, was = { ...d }; for (const k of ["remove", "create", "copyIn", "copyOut", "start"]) d[k] = async (...a) => { dead(); return was[k](...a); };
    await r.use(way === "back" ? "a" : "c", { waitMs: 2000 }).catch(() => {}); await pause(5);
    Object.assign(d, was); r.m.on.clear(); r.boot(); await r.pool.start(); r.t += 2 * HOUR; r.log.push("--");
    const x = await r.use("a"); assert.equal(x.ok, true, way + " " + step + ": " + JSON.stringify(x) + r.log.join("\n")); assert.equal(r.files("a"), "a's work", way + " " + step);
    r.t += 2 * HOUR; await r.sweep(); r.t += 2 * HOUR; assert.equal((await r.use("b")).ok, true); assert.equal(r.files("b"), "b's work", way + " " + step);
  }
});
test("the records are damaged: the ones before are used, said, and what is on the disk is found again", async () => {
  const r = await two(); await r.use("c"); r.m.on.clear(); const f = join(r.dir, "host.json"); assert.ok(existsSync(f + ".last")); writeFileSync(f, '{"machines":{"a"');
  r.boot(); assert.ok(r.log.some((l) => /newest records could not be read/.test(l))); await r.pool.start(); r.t += 2 * HOUR; assert.equal((await r.use("a")).ok, true); assert.equal(r.files("a"), "a's work"); JSON.parse(readFileSync(f, "utf8"));
  // Both gone: every disk and copy here is still its account's.
  r.t += 2 * HOUR; await r.sweep(); rmSync(f); rmSync(f + ".last"); r.m.on.clear(); r.boot(); await r.pool.start(); for (const [a, s] of [["a", "a's work"], ["b", "b's work"]]) { const x = await r.use(a); assert.equal(x.ok, true, JSON.stringify(x)); assert.equal(r.files(a), s); r.t += 2 * HOUR; await r.sweep(); r.t += 2 * HOUR; }
  writeFileSync(f, "x"); writeFileSync(f + ".last", "x"); assert.throws(() => openStore(f), /can't be read/);
});
test("one unused for two weeks is put away before anybody asks; 0 days: never", async () => {
  const r = await two(); r.t += 13 * DAY; await r.sweep(); assert.deepEqual(r.away(), []); r.t += 2 * DAY; await r.sweep(); await pause(30); assert.equal(r.away().length, 1); await r.sweep(); await pause(20); assert.equal(r.away().length, 1, "one free place is enough");
  const s = await two({ awayAfterDays: 0 }); s.t += 90 * DAY; await s.sweep(); await pause(30); assert.deepEqual(s.away(), []);
});
test("one that was put away: in the nightly copies too, reset when it comes back, erased with its copy", async () => {
  const r = await two(); await r.use("c"); r.t += 11 * MIN; await r.sweep(); const dir = temp();
  const { copies } = await backupAll({ pool: r.pool, driver: r.m.driver, dir, dataDir: r.dir, pass: KEY }); assert.deepEqual(copies.map((c) => [c.id, c.ok]).sort(), [["a", true], ["b", true], ["c", true]]);
  assert.equal((await r.pool.renew("a", "reset")).ok, true); r.t += HOUR; await r.use("a"); assert.ok(r.m.log.includes("reset a"));
  r.t += 11 * MIN; await r.sweep(); assert.equal((await restore({ pool: r.pool, driver: r.m.driver, file: copies.find((c) => c.id === "a").file, pass: KEY })).ok, true); assert.equal(r.files("a"), "a's work");
  const gone = Object.values(r.store.data.machines).find((x) => x.away).id; assert.equal(r.away().length, 1); assert.equal((await r.pool.erase(gone)).ok, true); assert.deepEqual(r.away(), []); assert.equal(r.pool.look(gone).state, "none");
});

// ── TURNS ──
test("while others wait, a computer awake for its half hour sleeps after its job and goes to the end of the line; a job is never cut", async () => {
  const r = rig({ totalMemoryMb: 8192 }); await r.use("a"); r.busy.a = WORKING; assert.equal((await r.use("b")).place, 1); r.t += 31 * MIN; await r.sweep(); assert.equal(r.pool.look("a").state, "awake", "its job goes on"); assert.equal((await r.use("a")).ok, true, "a word to a running job");
  r.busy.a = undefined; const next = await r.use("a"); assert.deepEqual([next.ok, next.why, next.turn], [false, "full", true]); assert.ok(r.room.includes("b")); assert.equal((await r.use("b")).ok, true);
  assert.equal((await rig({ totalMemoryMb: 8192 }).use("a")).ok, true);
});
test("nobody waits: no turn ends; a job just let in is not stopped between its two steps", async () => {
  const r = rig({ totalMemoryMb: 8192 }); await r.use("a"); r.t += 5 * HOUR; assert.equal((await r.use("a")).ok, true); r.busy.b = WORKING; await r.use("b"); assert.equal((await r.use("a", { begun: true })).ok, true); assert.equal((await r.use("a")).why, "full");
});
test("a command left in the background holds a computer only so long after its turn", async () => {
  const r = rig({ totalMemoryMb: 8192 }); await r.use("a"); r.busy.a = { working: 0, background: 1, backgroundMs: 1 }; await r.use("b"); r.t += HOUR; await r.sweep(); assert.equal(r.pool.look("a").state, "awake"); r.t += 2 * HOUR; await r.sweep(); await r.sweep(); assert.equal(r.pool.look("a").state, "asleep"); assert.equal((await r.use("b")).ok, true);
});
test("Coder and Mate of one account fill the memory; a second account comes: the idle one makes way, then the one whose turn is over", async () => {
  const r = rig(); await r.use("a:coder"); await r.use("a"); r.busy["a:coder"] = r.busy.a = WORKING; assert.equal((await r.use("b:coder")).place, 1); r.t += 5 * MIN; r.busy.a = undefined; r.t += 2 * MIN; await r.sweep(); await r.sweep(); await r.sweep();
  assert.equal(r.pool.look("a").state, "asleep"); assert.equal((await r.use("b:coder")).ok, false, "16 GB are not there yet"); assert.equal((await r.use("a")).ok, false, "kept for the one before it");
  r.t += 30 * MIN; r.busy["a:coder"] = undefined; await r.sweep(); assert.equal((await r.use("b:coder")).ok, true);
});
test("25 accounts arrive at once, with 10 places and memory for 3, and never stop asking: all get their turn, fairly, and every file is right", async () => {
  const r = rig(), names = Array.from({ length: 25 }, (_, i) => "p" + i), jobs = {}, until = {}, longest = {}, asked = {}; r.store.save = () => {};
  let away = 0, moved = 0;
  for (let minute = 0; minute < 60 * 24; minute++) {
    r.t += MIN;
    for (const n of names) { if (until[n] && r.t >= until[n]) { until[n] = 0; r.busy[n] = undefined; jobs[n] = (jobs[n] || 0) + 1; } }
    await Promise.all(names.filter((n) => !until[n]).map(async (n) => {
      asked[n] ||= r.t; const x = await r.pool.get(n, { waitMs: 0 }); if (!x.ok) { assert.ok(["accounts", "full", "starting", "back"].includes(x.why), JSON.stringify(x)); return; }
      const f = r.files(n); assert.ok(!f || f === "made for " + n, "its own files"); longest[n] = Math.max(longest[n] || 0, r.t - asked[n]); asked[n] = 0; r.busy[n] = { working: 1, workingMs: 1 }; until[n] = r.t + 12 * MIN; x.end();
    }));
    await r.pool.sweep(); await pause(1); if (r.pool.status().places.away !== away) { away = r.pool.status().places.away; moved++; }
    assert.ok(r.pool.status().usedMemoryMb <= 24576); assert.ok(r.m.on.size <= 3); assert.ok(r.m.disks.size <= 10);
    const n = names.map((x) => jobs[x] || 0); if (process.env.SEE && minute % 60 === 0) console.error(minute, JSON.stringify(r.pool.status().places), n.join(" ")); if (Math.min(...n) >= 2) break;
  }
  const n = names.map((x) => jobs[x] || 0); assert.ok(Math.min(...n) >= 2, "everybody: " + n); assert.ok(Math.max(...n) <= 4 * Math.min(...n), "fairly: " + n); assert.ok(Math.max(...Object.values(longest)) < 12 * HOUR, "nobody waits for ever, after " + moved + ": " + Math.max(...Object.values(longest)) / HOUR);
});
test("memory lent to a practice computer is promised to nobody else", async () => { const r = rig({ totalMemoryMb: 8192 + 3072 }); assert.equal(r.pool.lend(3072), true); await r.use("a"); assert.equal(r.pool.status().usedMemoryMb, 8192 + 3072); assert.equal(r.pool.lend(0), true); assert.equal(r.pool.status().usedMemoryMb, 8192); assert.equal(r.pool.lend(4096), false); });

// ── A NEW SYSTEM ──
test("a new system: each computer takes it once idle; one that does not start with it goes back to the one it had, by itself", async () => {
  const r = rig(); await r.use("a"); await r.use("b"); r.busy.a = WORKING; r.m.systems.add("s2"); r.m.newest = "s2"; r.t += 2 * MIN; await r.sweep(); assert.equal(r.pool.look("a").state, "awake", "its job goes on"); assert.ok(r.m.log.includes("close b")); await r.use("b"); assert.equal(r.m.on.get(machineName("b")), "s2");
  r.m.systems.add("s3"); r.m.newest = "s3"; r.m.bad.add("s3"); r.busy.a = undefined; r.t += 2 * MIN; await r.sweep();
  assert.equal((await r.use("a")).ok, true); assert.equal(r.m.on.get(machineName("a")), "s1"); assert.ok(r.pool.status().computers.find((c) => c.id === "a" || c.account === "a")); assert.equal((await r.use("b")).ok, true); assert.equal(r.m.on.get(machineName("b")), "s2");
  assert.match(r.pool.status().newestSystemBad, /s3 stops/); r.t += 3 * MIN; await r.sweep(); assert.equal(r.pool.look("a").state, "awake", "not closed again and again for it");
  assert.equal((await r.use("new")).ok, true); assert.equal(r.m.on.get(machineName("new")), "s2", "a new account gets the last good one");
  r.m.systems.add("s4"); r.m.newest = "s4"; r.t += 2 * MIN; await r.sweep(); await r.use("a"); assert.equal(r.m.on.get(machineName("a")), "s4"); assert.equal(r.pool.status().newestSystemBad, undefined); assert.ok(RETRY_IMAGE_MS > HOUR);
});

// ── THE REAL DRIVER'S SLOTS ──
test("the real driver: says whose disk is where, removes only the one it is asked about, and tidies half a snapshot", async () => {
  const dir = temp(), d = microvmDriver(checkConfig({ dataDir: dir }), { run: async () => ({ out: "", code: 0 }) }), at = (s, f) => join(dir, "vm", String(s), f); for (const s of [1, 2]) mkdirSync(join(dir, "vm", String(s)), { recursive: true });
  const m = { name: machineName("a"), slot: 1, diskGb: 1, memoryMb: 512, cpus: 1 }; await d.create(m); assert.deepEqual(d.holders(), [{ slot: 1, name: m.name }]); await assert.rejects(d.create({ ...m, name: machineName("b") }), /another computer/);
  await d.remove({ ...m, name: machineName("b") }); assert.ok(existsSync(at(1, "disk.ext4"))); writeFileSync(at(1, "memory.snap"), "half"); mkdirSync(at(1, "in")); writeFileSync(at(1, "snap.json.0123456789ab"), ""); await d.tidy(m); assert.deepEqual(readdirSync(join(dir, "vm", "1")).sort(), ["disk.ext4", "name"]);
  await d.remove(m); assert.deepEqual(d.holders(), []); assert.equal(d.hasImage("../x"), false);
});

// ── HEALTH, TIDYING ──
test("why it started: an update, a crash, a power cut; and how long it was off", () => {
  const d = {}; assert.equal(startNoted(d, { now: 1e6, boot: "A" }).why, "first"); assert.match(startNoted(d, { now: 2e6, boot: "A", lastSeen: 19e5 }).words, /without warning$/); d.running.clean = true; assert.equal(startNoted(d, { now: 3e6, boot: "A" }).why, "stopped");
  const p = startNoted(d, { now: 3e6 + 3 * HOUR, boot: "B", lastSeen: 3e6 }); assert.equal(p.why, "machine"); assert.match(p.words, /power cut, or Windows restarting\); it was off for 3 hours/); assert.equal(p.crashes, 1);
});
test("health in plain words: all is well, and what is wrong with what to type", async () => {
  const r = await two(); await r.use("c"); const config = r.config, status = { ...r.pool.status(), started: { at: r.t - 3 * HOUR, words: "started by itself", crashes: 0 }, link: { lastOk: r.t - 20_000 }, copies: { dir: true, hour: 4, at: r.t - 5 * HOUR, made: 3, left: [] } };
  const ok = healthOf({ config, status, checks: [{ ok: true, name: "Disk", say: "fine" }], freeGb: 400, now: r.t }); assert.equal(ok.ok, true); assert.match(ok.text, /^All is well\.\n/); assert.match(ok.text, /Computers: 1 in use, 1 asleep, 1 put away; 0 free places of 2\./); assert.match(ok.text, /Memory: 8 of 24 GB in use\. Nobody waits\./); assert.match(ok.text, /last made 5 hours ago, 3 computers/);
  const bad = healthOf({ config, status: { away: "x" }, checks: [{ ok: false, name: "The tunnel", say: "cloudflared is not running" }], freeGb: 1, now: r.t }); assert.equal(bad.ok, false); assert.match(bad.text, /^NOT RIGHT \(2\):\n {2}- The host is not running.*sudo systemctl start gloopy-host/);
});
test("tidying keeps the system in use, the one before and any a computer runs; with records it can't read, it deletes nothing", async () => {
  const dir = temp(), s = join(dir, "system"); mkdirSync(s); for (const n of ["s1", "s2", "s3", "s4", "s5"]) writeFileSync(join(s, n + ".ext4"), "x"); writeFileSync(join(s, "current"), "s5"); writeFileSync(join(s, "before"), "s4");
  writeFileSync(join(dir, "host.json"), JSON.stringify({ machines: { a: { image: "s2", awake: true }, b: { image: "s1", awake: false } }, goodImage: "s4" })); assert.deepEqual([...systemsInUse(dir)].sort(), ["s2", "s4", "s5"]);
  const calls = [], go = () => tidy({ config: checkConfig({ dataDir: dir }), run: async (...a) => { calls.push(a.flat().slice(0, 9).join(" ")); return { out: "Total reclaimed space: 1.5GB" }; }, now: () => Date.now() + 2 * HOUR, updateLog: join(dir, "none"), work: dir });
  assert.match(await go(), /2 old systems, Docker's old images, Docker's build store \(3 GB\)/); assert.deepEqual(readdirSync(s).filter((f) => /ext4/.test(f)), ["s2.ext4", "s4.ext4", "s5.ext4"]); assert.ok(calls.some((c) => /keep-storage 20GB/.test(c))); assert.ok(calls.some((c) => /vacuum-size=500M/.test(c)));
  writeFileSync(join(dir, "host.json"), "{"); assert.equal(systemsInUse(dir), null); await go(); assert.equal(readdirSync(s).filter((f) => /ext4/.test(f)).length, 3);
});

// ── AN ACCOUNT IS DELETED: EVERY COPY OF ITS COMPUTERS, AND NOTHING ELSE ──
const copyName = (id, at) => machineName(id) + "-" + new Date(at).toISOString().replace(/[-:]|\.\d+/g, "") + ".glbak";
const nightly = (r, dir) => backupAll({ pool: r.pool, driver: r.m.driver, dir, dataDir: r.dir, pass: KEY, now: () => new Date(r.t) });
test("a deleted account: its computers of both kinds, its put-away copy and its nightly copies go; another's never, nor files that only look like its", async () => {
  const to = temp(), r = await two({ backupDir: to }); r.t += 1000; await r.use("c"); assert.equal(r.pool.look("a").state, "away");
  assert.equal((await nightly(r, to)).copies.length, 3); r.t += DAY; await nightly(r, to);
  const a = machineName("a"), b = machineName("b"), of = (n) => readdirSync(to).filter((f) => f.startsWith(n)), hers = of(b).length; assert.ok(of(a).length >= 1 && hers >= 1);
  // Its half-written ones, its other kind's, a link of that name; and what is not its: other names around it, a folder, a link the other way.
  const secret = join(temp(), "family.txt"); writeFileSync(secret, "keep"); const late = copyName("a", r.t - 1000), k = copyName("a:coder", r.t - 5000);
  writeFileSync(join(to, late + ".part"), "half"); writeFileSync(join(to, k), "coder's"); symlinkSync(secret, join(to, copyName("a", r.t - 2000))); writeFileSync(join(r.dir, "away", a + "-5.glbak.part"), "half");
  const others = ["x" + late, late + ".txt", late.slice(0, -1), a + "-notes.glbak", a, a.slice(0, -1) + "-20261224T040000Z.glbak", late.toUpperCase(), "photo.jpg", copyName("b", r.t - 3000) + ".part"]; for (const f of others) writeFileSync(join(to, f), "x");
  const folder = copyName("a", r.t - 4000); mkdirSync(join(to, folder)); writeFileSync(join(to, folder, "in"), "x"); linkSync(join(to, of(b).find((f) => copyOf(f))), join(to, "hard")); symlinkSync(join(to, late + ".txt"), join(to, copyName("b", r.t - 6000)));
  const store = r.store.data; store.copies = { left: ["a", "b"] };
  assert.equal((await r.pool.eraseAccount("a")).ok, true);
  assert.deepEqual(readdirSync(to).filter((f) => (copyOf(f) || {}).name === a), [folder], "a folder is never one of its copies"); assert.ok(!existsSync(join(to, k))); assert.equal(readFileSync(secret, "utf8"), "keep", "what a link leads to stays"); for (const f of others) assert.ok(existsSync(join(to, f)), f); assert.ok(of(b).length >= hers);
  assert.deepEqual(r.away().filter((f) => f.startsWith(a)), []); assert.deepEqual([r.store.data.gone, r.store.data.copies.left, r.pool.status().goneCopies], [[], ["b"], undefined]); assert.ok(!r.pool.ids().includes("a")); assert.equal(r.files("b") || r.away().some((f) => f.startsWith(b)) ? 1 : 0, 1);
});
test("the disk with the copies is away: remembered, also over a restart and a power cut, and done once it is back; an empty folder is not taken for it", async () => {
  const at = temp(), to = join(at, "d"), off = join(at, "off"), r = rig({ backupDir: to }); mkdirSync(to); await r.use("a"); await r.use("b"); r.t += 11 * MIN; await r.sweep(); await nightly(r, to);
  renameSync(to, off); mkdirSync(to); // (the disk is taken out: its empty folder stays)
  r.t += HOUR; assert.equal((await r.pool.eraseAccount("a")).ok, true); assert.deepEqual(r.pool.status().goneCopies, [to]); assert.ok(!JSON.stringify(r.store.data.gone).includes('"a"'), "a computer's name, not whose it was");
  assert.match(healthOf({ config: r.config, status: r.pool.status() }).text, /Copies of deleted accounts are still on a disk that is not connected/);
  r.boot(); await r.pool.start(); assert.equal(r.store.data.gone.length > 0, true, "after a restart too"); r.pool.disks.look(); assert.equal(readdirSync(off).filter(copyOf).length, 2);
  // (Somebody new with the same name since then keeps what is newer.)
  await r.use("a"); r.t += DAY; writeFileSync(join(off, copyName("a", r.t)), "newer");
  rmSync(to, { recursive: true }); r.pool.disks.look(); renameSync(off, to); r.pool.disks.look();
  assert.deepEqual(readdirSync(to).filter(copyOf).sort(), [copyName("a", r.t), copyName("b", 1_800_000_000_000 + 11 * MIN)].sort()); assert.equal(r.store.data.gone.length, 0); assert.equal(r.pool.status().goneCopies, undefined);
});
test("copies from before the disks were known; records that can't be written: not said done; a disk nobody has a record of goes too", async () => {
  const to = temp(), r = rig({ backupDir: to }); await r.use("a"); r.t += HOUR; writeFileSync(join(to, copyName("a", r.t)), "old"); r.t += HOUR;
  const save = r.store.save; r.store.save = () => { throw new Error("full"); }; assert.equal((await r.pool.eraseAccount("a")).ok, false); assert.ok(r.files("a"), "nothing was begun"); r.store.save = save;
  delete r.store.data.machines.a; assert.equal((await r.pool.eraseAccount("a")).ok, true); assert.equal(r.files("a"), undefined); assert.deepEqual(readdirSync(to).filter(copyOf), []);
  assert.equal(copyOf("gl-0123456789abcdef0123-20261225T040506Z.glbak").at, Date.UTC(2026, 11, 25, 4, 5, 6)); for (const f of ["../gl-0123456789abcdef0123-20261225T040506Z.glbak", "gl-0123456789abcdef0123-20261225T040506Z.glbak\n", "gl-0123456789abcdef01234-20261225T040506Z.glbak"]) assert.equal(copyOf(f), null);
});
test("deleted while its nightly copy is made; put-away copies on a disk of their own that is away", async () => {
  const to = temp(), r = await two(); r.m.slowOut = 60; const run = nightly(r, to); await pause(20); assert.equal((await r.pool.eraseAccount("a")).ok, true); await run; assert.deepEqual(readdirSync(to).map((f) => (copyOf(f) || {}).name).filter(Boolean), [machineName("b")]);
  const at = temp(), dir = join(at, "x"), q = await two({ awayDir: dir }); await q.use("c"); assert.equal(readdirSync(dir).length, 1); renameSync(dir, dir + "2"); assert.equal((await q.pool.eraseAccount("a")).ok, true); assert.equal(q.store.data.gone.length, 1); q.pool.disks.look(); renameSync(dir + "2", dir); q.pool.disks.look(); assert.deepEqual(readdirSync(dir), []); assert.equal(q.store.data.gone.length, 0);
});
test("a nightly copy is not written into the empty folder of a disk that is not connected", async () => {
  const to = temp(), r = await two(); await nightly(r, to); for (const f of readdirSync(to)) rmSync(join(to, f)); r.store.data.copyDisks[0].apart = true;
  await assert.rejects(nightly(r, to), /is not connected/); assert.deepEqual(readdirSync(to), []); r.store.data.copyDisks[0].apart = false; assert.equal((await nightly(r, to)).copies.length, 2, "one on this machine's own disk that was emptied goes on");
});

// ── FAIR TURNS, MANY AT ONCE (2026-12-29) ──
test("several chats whose jobs overlap: once the turn is over the next job waits in line, the running ones go on, and the other account gets its computer", async () => {
  const r = rig({ maxComputers: 4 }), ends = []; let other = 0;
  r.busy["x:coder"] = { working: 1, workingMs: 1 }; const job = (a) => r.use(a, { job: true, waitMs: 500 });
  assert.equal((await job("x:coder")).ok, true); ends.push(r.t + 20 * MIN);
  for (let m = 1; m <= 120 && !other; m++) {
    r.t += MIN; const n = ends.filter((e) => e > r.t).length; r.busy["x:coder"] = n ? { working: n, workingMs: 1 } : { working: 0 };
    if (m % 10 === 0) { const a = await job("x:coder"); if (a.ok) ends.push(r.t + 20 * MIN); else { assert.equal(a.why, "full"); if (n) assert.equal((await r.use("x:coder")).ok, true, "what already runs is still reached"); } }
    if ((await r.use("y:coder", { waitMs: 0 })).ok) other = m;
    await r.sweep();
  }
  assert.ok(other >= 30 && other <= 60, "after minutes: " + other);
});
test("a computer that says it works for ever gives its memory up once its turn is long over", async () => {
  const r = rig({ maxComputers: 4 }); r.busy["x:coder"] = { working: 1, workingMs: 1 }; assert.equal((await r.use("x:coder", { job: true })).ok, true); let got = 0;
  for (let m = 5; m <= 26 * 60 && !got; m += 5) { r.t += 5 * MIN; await r.use("x:coder", { waitMs: 0 }); if ((await r.use("y:coder", { waitMs: 0 })).ok) got = m; await r.sweep(); }
  assert.ok(got > 30 && got <= 5 * 60, "after minutes: " + got);
});
test("a place kept for somebody waits for the website to be told, ten minutes at most, and then two minutes more", async () => {
  const start = async () => { const r = rig({ maxComputers: 4 }); await r.use("x:coder"); assert.equal((await r.use("y:coder")).why, "full"); r.t++; assert.equal((await r.use("z:coder")).why, "full"); r.t += 11 * MIN; await r.sweep(); await r.sweep(); assert.deepEqual(r.room, ["y:coder"]); return r; };
  let r = await start(); r.t += 4 * MIN; await r.sweep(); assert.deepEqual(r.room, ["y:coder"], "a slow tick costs nobody their place");
  assert.ok(r.pool.ready().includes("y:coder")); r.t += MIN; assert.equal((await r.use("y:coder")).ok, true);
  r = await start(); r.pool.ready(); r.t += 3 * MIN; await r.sweep(); assert.deepEqual(r.room, ["y:coder", "z:coder"], "told, and did not come");
  r = await start(); r.t += 11 * MIN; await r.sweep(); assert.deepEqual(r.room, ["y:coder", "z:coder"], "never told: not kept for ever");
});
test("36 accounts in the same minute, some working for ever, some deleted, one that never starts: everybody gets a turn, nothing starts twice, every place and all memory is given back", async () => {
  const r = rig({ maxComputers: 10 }, { t: 1_800_000_000_000 }), m = r.m, start = m.driver.start; let twice = 0, seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  m.driver.start = async (x, o) => { if (m.on.has(x.name)) twice++; if (x.account === "p4") throw new Error("does not start"); return start(x, o); };
  const ids = Array.from({ length: 36 }, (_, i) => "p" + i + (i % 3 ? "" : ":coder")), stuck = new Set(["p1", "p6:coder"]), gone = new Set(), until = {}, jobs = {};
  const left = () => ids.filter((a) => a !== "p4" && !gone.has(a) && (jobs[a] || 0) < (stuck.has(a) ? 1 : 2));
  let next = 0, t = 0;
  for (; t < 48 * 60 && (left().length || t < 210); t += 2) {
    r.t += 2 * MIN; if (t === 30 || t === 200) { const a = t === 30 ? "p10" : "p13"; gone.add(a); assert.equal((await r.pool.eraseAccount(a)).ok, true); }
    if (t >= next) { next = t + (rnd(6) ? 2 : 4); r.pool.ready(); for (const a of ids) { if (gone.has(a) || until[a] > r.t || (stuck.has(a) && jobs[a]) || jobs[a] >= 2) continue; const g = await r.use(a, { waitMs: 50, job: true }); if (g.ok) { jobs[a] = (jobs[a] || 0) + 1; until[a] = r.t + (5 + rnd(40)) * MIN; } } }
    for (const a of ids) r.busy[a] = (stuck.has(a) && jobs[a]) || until[a] > r.t ? WORKING : { working: 0 };
    await r.pool.sweep(); await pause(0); assert.ok(r.pool.status().usedMemoryMb <= r.config.totalMemoryMb);
  }
  assert.deepEqual(left(), [], "nobody is left without a turn"); assert.equal(twice, 0);
  for (const a of ids) r.busy[a] = { working: 0 }; for (let i = 0; i < 60; i++) { r.t += 5 * MIN; await r.pool.sweep(); await pause(0); }
  assert.equal(r.pool.status().usedMemoryMb, 0); assert.equal(m.on.size, 0); assert.deepEqual(r.pool.status().line, []);
});
