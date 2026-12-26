// THE HOST'S PLACES, MEMORY AND DELETED ACCOUNTS (coder/host): what goes wrong half way. Pretend computers, temporary folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig } from "../host/config.mjs";
import { makePool } from "../host/pool.mjs";
import { openStore, machineName } from "../host/store.mjs";

const KEY = "test-only-backup-key-".repeat(3), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Computers that are files in memory; `m` and `dir` outlast a start of the program. */
function rig(t, over = {}, { m = { disks: new Map(), on: new Set() }, dir = mkdtempSync(join(tmpdir(), "gl-h18-")), pass = KEY, at = 1_800_000_000_000 } = {}) {
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const r = { m, dir, t: at, busy: {}, log: [], failCopyIn: 0, slowSleep: 0 };
  const d = r.driver = {
    name: "pretend", refuse: () => "", image: () => "s1", hasImage: () => true, async ready() {}, async renew() {},
    holders: () => [...m.disks].map(([slot, x]) => ({ slot, name: x.name })), usedGb: (x) => (m.disks.get(x.slot)?.files ? 1 : 0),
    async create(x) { if (!m.disks.has(x.slot)) m.disks.set(x.slot, { name: x.name, files: "" }); assert.equal(m.disks.get(x.slot).name, x.name); },
    async start(x) { const k = m.disks.get(x.slot); if (!k || k.name !== x.name) throw new Error("not its disk"); k.files ||= "new"; m.on.add(x.name); return { url: "http://" + x.name }; },
    async sleep(x) { if (r.slowSleep) await pause(r.slowSleep); m.on.delete(x.name); }, async close(x) { m.on.delete(x.name); }, async kill(x) { m.on.delete(x.name); },
    async alive(x) { return m.on.has(x.name); }, async address(x) { return "http://" + x.name; }, async list() { return [...m.on].map((name) => ({ name, running: true })); },
    async remove(x) { if (m.disks.get(x.slot)?.name === x.name) m.disks.delete(x.slot); },
    async copyOut(x, to) { to.write(m.disks.get(x.slot).files); },
    async copyIn(x, from) { let s = ""; for await (const c of from) s += c; if (r.failCopyIn > 0) { r.failCopyIn--; throw new Error("no"); } m.disks.get(x.slot).files = s; },
  };
  r.config = checkConfig({ dataDir: dir, ...over }); r.store = openStore(join(dir, "host.json"));
  r.pool = makePool({ config: r.config, driver: d, store: r.store, freeDiskGb: async () => 500, askBusy: async ({ key }) => { const x = Object.values(r.store.data.machines).find((y) => y.key === key); return r.busy[x.id] || { working: 0 }; }, now: () => r.t, log: (s) => r.log.push(s), pass });
  r.use = async (a, o) => { const x = await r.pool.get(a, o); if (x.ok) x.end(); return x; };
  r.disk = (a) => [...m.disks.values()].find((x) => x.name === machineName(a));
  r.idle = async (ms = 11 * MIN) => { r.t += ms; await r.pool.sweep(); await pause(15); };
  return r;
}
/** Two places, both taken and asleep for over an hour, "a" for longer. */
async function two(t, over = {}) { const r = rig(t, { maxComputers: 2, ...over }); await r.use("a"); r.disk("a").files = "a's work"; r.t += 1000; await r.use("b"); await r.idle(); r.t += HOUR; return r; }

for (const [what, spoil] of [
  ["its records could not be written", (r) => { const save = r.store.save; let once = true; r.store.save = () => { const a = r.store.data.machines.a; if (once && a && a.away && a.slot === 0) { once = false; throw new Error("full"); } return save(); }; }],
  ["its disk could not be removed", (r) => { const was = r.driver.remove; let once = true; r.driver.remove = async (x) => { if (once && x.account === "a") { once = false; throw new Error("busy"); } return was(x); }; }],
]) test("put away, but " + what + ", and used again right then: what is done from then on is never thrown away", async (t) => {
  const r = await two(t); spoil(r); await r.use("c", { waitMs: 4000 });
  const x = await r.use("a"); assert.equal(x.ok, true, JSON.stringify(x)); assert.equal(r.disk("a").files, "a's work"); r.disk("a").files = "newer work";
  await r.idle(); await r.idle(); assert.equal((await r.use("a")).ok, true); assert.equal(r.disk("a").files, "newer work");
});

test("one that can't come back now holds no place meanwhile: after a failure, and without the key", async (t) => {
  const r = await two(t); await r.use("c"); await r.idle(); r.t += HOUR; await r.pool.places.make(); assert.equal(r.pool.places.free(), 1);
  r.failCopyIn = 1; assert.equal((await r.use("a")).why, "error"); assert.equal((await r.use("a")).why, "error"); assert.equal(r.pool.places.free(), 1, "the place is still free");
  const q = rig(t, { maxComputers: 2 }, { m: r.m, dir: r.dir, pass: "", at: r.t + HOUR }); await q.pool.start();
  assert.match((await q.use("a")).say, /GLOOPY_BACKUP_KEY/); assert.equal(q.pool.places.free(), 1); assert.equal((await q.use("new")).ok, true);
});

test("a deleted account's put-away copy, in a folder of its own that is there: gone, and nothing said to wait", async (t) => {
  const away = mkdtempSync(join(tmpdir(), "gl-h18-")); t.after(() => rmSync(away, { recursive: true, force: true }));
  const r = await two(t, { awayDir: away }); await r.use("c"); assert.equal(readdirSync(away).length, 1);
  assert.equal((await r.pool.eraseAccount("a")).ok, true); assert.deepEqual(readdirSync(away), []); assert.equal(r.pool.status().goneCopies, undefined);
});

test("an account deleted while its message waits for a computer gets none afterwards", async (t) => {
  const r = rig(t, { totalMemoryMb: 8192 }); await r.use("a"); r.t += 2 * MIN; r.slowSleep = 80;
  const waits = r.use("b"); await pause(30); assert.equal((await r.pool.eraseAccount("b")).ok, true); assert.equal((await waits).ok, false);
  assert.deepEqual(r.pool.ids(), ["a"]); assert.equal(r.store.data.line.length, 0); assert.equal((await r.use("b")).ok, true, "somebody new of that name is served");
});

test("a kind no longer in the settings does not stop the others from being woken to save their work", async (t) => {
  const r = rig(t, { maxComputers: 2 }); await r.use("a:coder"); r.t += 1000; await r.use("b"); await r.idle(); for (const m of Object.values(r.store.data.machines)) m.quiet = "";
  r.store.save(); const q = rig(t, { maxComputers: 2, machines: { coder: false } }, { m: r.m, dir: r.dir, at: r.t + 2 * DAY }); await q.pool.start();
  await q.use("c", { waitMs: 300 }); assert.ok(q.log.some((l) => l.includes(machineName("b") + " is woken")), q.log.join("\n"));
});

test("systemd does not answer for a moment: a computer that runs is not taken for stopped", async (t) => {
  const r = rig(t); await r.use("a"); const was = r.driver.alive; r.driver.alive = async () => { throw new Error("systemctl took too long"); };
  r.busy.a = { working: 1, workingMs: 1 }; await r.idle(1000); assert.equal(r.pool.look("a").state, "awake"); r.driver.alive = was; r.m.on.clear(); await r.idle(1000); assert.equal(r.pool.look("a").state, "asleep");
});
