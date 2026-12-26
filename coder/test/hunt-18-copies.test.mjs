// THE HOST'S COPIES (coder/host): putting an older one back, the nightly ones, two at once, and a full disk.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig } from "../host/config.mjs";
import { makePool } from "../host/pool.mjs";
import { memoryStore } from "../host/store.mjs";
import { backupAll, restore } from "../host/backup.mjs";
import { serve, command } from "../host/main.mjs";

const KEY = "test-only-backup-key-".repeat(3), SECRET = "test-only-secret-".repeat(3), pause = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = (t) => { const d = mkdtempSync(join(tmpdir(), "gl-h18c-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
function pretend() {
  const on = new Set(), files = new Map(), d = {
    name: "pretend", files, bad: new Set(), slow: 0, refuse: () => "", image: () => "s1", hasImage: () => true, async ready() {}, async create() {}, usedGb: () => 1,
    async start(m) { on.add(m.name); return { url: "http://127.0.0.1:1" }; }, async sleep(m) { on.delete(m.name); }, async close(m) { on.delete(m.name); }, async kill(m) { on.delete(m.name); }, async alive(m) { return on.has(m.name); },
    async address() { return "http://127.0.0.1:1"; }, async list() { return [...on].map((name) => ({ name, running: true })); }, async remove() {},
    async renew(m, how) { m.renewId = "asked"; m.renewKeep = how === "reset" ? "files" : "all"; },
    async copyOut(m, to) { if (d.slow) await pause(d.slow); if (d.bad.has(m.account)) throw new Error("a damaged disk"); to.write("files"); }, async copyIn(m, from) { for await (const c of from) files.set(m.account, String(c)); },
  };
  return d;
}
const poolOf = (config, driver, store = memoryStore()) => makePool({ config, driver, store, freeDiskGb: async () => 500, askBusy: async () => ({ working: 0 }), pass: KEY });
const use = async (pool, a) => { const x = await pool.get(a); assert.equal(x.ok, true); x.end(); };

test("a copy put back after a reset is whole: the reset of before is not done to it again", async (t) => {
  const dataDir = temp(t), to = temp(t), driver = pretend(), store = memoryStore(), pool = poolOf(checkConfig({ dataDir }), driver, store); await use(pool, "ann");
  const { copies } = await backupAll({ pool, driver, dir: to, dataDir, pass: KEY });
  await pool.renew("ann", "reset"); assert.equal(store.data.machines.ann.renewKeep, "files"); store.data.machines.ann.renewLater = "reset";
  assert.equal((await restore({ pool, driver, file: copies[0].file, pass: KEY })).ok, true);
  assert.notEqual(store.data.machines.ann.renewKeep, "files", "its first program would clear the copy's files (image/guest/init)"); assert.equal(store.data.machines.ann.renewLater, undefined);
});
test("copies on the computers' own disk never fill it", async (t) => {
  const dataDir = temp(t), to = temp(t), driver = pretend(), pool = poolOf(checkConfig({ dataDir }), driver); await use(pool, "ann");
  const go = (freeGb) => backupAll({ pool, driver, dir: to, dataDir, pass: KEY, leaveGb: 20, freeGb: () => freeGb });
  const { copies } = await go(20.9); assert.equal(copies[0].ok, false); assert.match(copies[0].say, /no room/); assert.deepEqual(readdirSync(to).filter((f) => /glbak/.test(f)), []);
  assert.equal((await go(21)).copies[0].ok, true);
});
async function host(t, over = {}, fill = async () => {}) {
  const dir = temp(t), to = temp(t), driver = pretend(), store = memoryStore();
  t.mock.timers.enable({ apis: ["setInterval"] });
  const config = checkConfig({ dataDir: dir, runDir: dir, port: 20000 + (process.pid % 20000), backupDir: to, backupHour: 0, ...over });
  const h = await serve({ config, env: { GLOOPY_HOST_SECRET: SECRET, GLOOPY_BACKUP_KEY: KEY }, driver, store, say: () => {}, freeMb: () => 40_000, freeDiskGb: () => 500, sweepMs: 1e9, fetchFn: async () => new Response("{}") });
  t.after(() => h.stop()); await fill(h.pool);
  const minute = async () => { const was = store.data.copies.at; t.mock.timers.tick(60_000); for (let i = 0; i < 200 && store.data.copies.at === was; i++) await pause(20); return store.data.copies; };
  return { h, driver, store, config, to, minute };
}
test("the nightly copies: one that failed is still said after a busy one was made later; when none could be made, all are tried again", async (t) => {
  const r = await host(t, {}, async (pool) => { for (const a of ["ann", "bob"]) await use(pool, a); });
  r.driver.bad.add("ann"); const held = await r.h.pool.get("bob"); let n = await r.minute(); assert.deepEqual([n.left, n.failed], [["bob"], 1]);
  held.end(); n.at = 1; n = await r.minute(); assert.deepEqual([n.left, n.failed, n.made], [[], 1, 1], "ann has none yet");
  // The other disk is not connected at that hour.
  r.driver.bad.clear(); n.day = ""; r.store.data.copyDisks[0].apart = true; renameSync(r.to, r.to + ".off"); mkdirSync(r.to); n = await r.minute(); assert.match(n.why, /not connected/);
  rmSync(r.to, { recursive: true }); renameSync(r.to + ".off", r.to); n.at = 1; n = await r.minute(); assert.deepEqual([n.why, n.left, n.made, n.failed], ["", [], 2, 0]);
});
test("two copies asked for at once: one after the other, and both whole", async (t) => {
  const r = await host(t, { backupHour: -1 }, async (pool) => { for (const a of ["ann", "bob"]) await use(pool, a); }); r.driver.slow = 60;
  const both = await Promise.all([command(r.config, "backup", {}), pause(30).then(() => command(r.config, "backup", { account: "bob" }))]);
  for (const b of both) { assert.equal(b.error, undefined); for (const c of b.copies) assert.equal(c.ok, true, JSON.stringify(c)); }
});
