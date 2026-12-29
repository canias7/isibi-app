// THE HOST SAYS WHAT IS WRONG, AND KEEPS THE TIME (2026-12-29, coder/host): one person's computer that does not start is in `health`; a clock
// that was moved is told to the awake computers and put right by itself; the computers' programs are renewed; the cloud can be paused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makePool } from "../host/pool.mjs";
import { memoryStore } from "../host/store.mjs";
import { checkConfig } from "../host/config.mjs";
import { healthOf } from "../host/health.mjs";
import { clockOff } from "../host/main.mjs";
import { roomGb } from "../host/check.mjs";

const text = (f) => readFileSync(new URL("../host/" + f, import.meta.url), "utf8");
function rig() {
  const r = { t: 1_800_000_000_000, s: 0, on: new Set(), broken: new Set(), told: [], deaf: new Set() };
  const driver = { name: "pretend", refuse: () => "", image: () => "s1", async create() {}, async start(m) { if (r.broken.has(m.account)) throw new Error("no answer in time"); r.on.add(m.name); return { url: "http://" + m.name }; }, async sleep(m) { r.on.delete(m.name); }, async close(m) { r.on.delete(m.name); }, async kill(m) { r.on.delete(m.name); }, async alive(m) { return r.on.has(m.name); }, async address(m) { return "http://" + m.name; }, async list() { return [...r.on].map((name) => ({ name, running: true })); },
    async clock(m) { if (r.deaf.has(m.account)) throw new Error("no answer"); r.told.push(m.account); } };
  r.config = checkConfig({}); r.store = memoryStore();
  r.boot = () => { r.pool = makePool({ config: r.config, driver, store: r.store, freeDiskGb: async () => 500, askBusy: async () => ({ working: 1, workingMs: 1 }), now: () => r.t, steady: () => r.s }); return r; };
  r.pass = (ms, clock = ms) => { r.s += ms; r.t += clock; };
  r.use = async (a) => { const x = await r.pool.get(a); if (x.ok) x.end(); return x; };
  r.health = () => healthOf({ config: r.config, status: { ...r.pool.status(), link: { lastOk: r.t } }, now: r.t });
  return r.boot();
}
test("HT1 one person's computer that does not start is said, with what to type, until it starts", async () => {
  const r = rig(); assert.equal((await r.use("a")).ok, true); assert.equal(r.health().ok, true);
  r.broken.add("b"); assert.equal((await r.use("b")).ok, false); r.pass(60_000); await r.use("b");
  const h = r.health(); assert.equal(h.ok, false); assert.match(h.text, /One person's computer does not start \(b, 2 times since 1 minute ago: no answer in time\)[^\n]*sudo gloopy-host recover b/); assert.doesNotMatch(h.text, /All is well/);
  r.broken.clear(); assert.equal((await r.use("b")).ok, true); assert.equal(r.health().ok, true);
});
test("HT2 the machine slept, or its clock was put right: each awake computer is told the time, and one that is deaf holds up nobody", async () => {
  const r = rig(); await r.use("a"); await r.use("b");
  r.pass(30_000); await r.pool.sweep(); assert.deepEqual(r.told, []);
  r.deaf.add("a"); r.pass(1000, 3 * 60 * 60_000); await r.pool.sweep(); assert.deepEqual(r.told, ["b"]);
  r.deaf.clear(); r.pass(5000, -90_000); await r.pool.sweep(); assert.deepEqual(r.told.slice(1).sort(), ["a", "b"]);
  r.pass(5000); await r.pool.sweep(); assert.equal(r.told.length, 3);
  // (It may have moved while this program was off.)
  r.boot(); await r.pool.start(); assert.equal(r.told.length, 5);
});
test("HT3 this machine's clock is put right from 20 seconds off, by what the website's front says", () => {
  const at = 1_800_000_000_000; const trace = (s) => "fl=1\nip=9.8.7.6\nts=" + s + "\nvisit_scheme=https\n";
  assert.equal(clockOff(trace("1800000005.123"), at), 0); assert.equal(clockOff(trace("1800003600.5"), at), 3601); assert.equal(clockOff(trace("1799999900.000"), at), -100);
  for (const x of ["", "ts=", "ts=12", "ts=abc", "ts=0000000000.1"]) assert.equal(clockOff(x, at), 0, x);
  assert.match(text("systemd/gloopy-home.service"), /^CapabilityBoundingSet=CAP_NET_ADMIN CAP_SYS_TIME$/m);
});
test("HT4 Ubuntu's newest image is asked for before the system is built, and being offline does not stop the build", () => {
  const dir = mkdtempSync(join(tmpdir(), "gl-build-")), log = join(dir, "log");
  writeFileSync(join(dir, "docker"), "#!/bin/sh\necho \"$1 $2 $3\" >> " + log + "\n[ \"$1\" != pull ]\n"); chmodSync(join(dir, "docker"), 0o755);
  const r = spawnSync("bash", [new URL("../host/image/build.sh", import.meta.url).pathname], { env: { ...process.env, PATH: dir + ":" + process.env.PATH }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); const said = readFileSync(log, "utf8").split("\n");
  assert.equal(said[1], "pull -q ubuntu:24.04"); assert.match(said[2], /^build /); assert.match(said[3], /^build /); assert.match(r.stdout, /built on the one from before/);
  assert.match(readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8"), /^FROM ubuntu:24\.04 AS core$/m);
});
test("HT5 the pause: the task is off before Linux is stopped, or it would start again within five minutes", () => {
  const s = text("windows/keep-running.ps1"), off = s.indexOf("Disable-ScheduledTask"), stop = s.indexOf("wsl.exe --terminate $Distro");
  assert.ok(off > 0 && off < stop && stop < s.indexOf("Register-ScheduledTask -TaskName")); assert.match(s, /hibernate-timeout-ac 0/);
});
test("the room on the disk is what is really there: on Windows the smaller of this Linux's disk and Windows' own, wherever it is looked at", () => {
  const c = checkConfig({}), own = () => 913;
  assert.equal(roomGb(c, { own, windows: () => 109 }), 109); assert.equal(roomGb(c, { own: () => 40, windows: () => 109 }), 40); assert.equal(roomGb(c, { own, windows: () => null }), 913);
  assert.match(text("main.mjs"), /freeDiskGb = \(\) => roomGb\(config\)/); assert.match(text("check.mjs"), /freeGb = \(\) => roomGb\(config\)/); assert.match(text("driver-microvm.mjs"), /freeMb = \(d\) => 1024 \* roomGb/);
});
