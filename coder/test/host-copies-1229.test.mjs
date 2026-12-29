// A COMPUTER'S FILES ARE NEVER LOST (2026-12-29, coder/host): a real disk with real files, copied, and put back on another machine; a damaged
// first page of a disk; room given back after a delete; and what the host says about where its copies are. No computer is started here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync, writeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig, DEFAULTS } from "../host/config.mjs";
import { makePool } from "../host/pool.mjs";
import { memoryStore, machineName } from "../host/store.mjs";
import { backupAll, checkPlace, notWritable, restore, writeCopy } from "../host/backup.mjs";
import { bootCalls, microvmDriver } from "../host/driver-microvm.mjs";
import { healthOf } from "../host/health.mjs";
import { look } from "../host/check.mjs";
import { handleCoder } from "../src/coder-routes.mjs";

const KEY = "test-only-backup-key-".repeat(3), has = (c) => spawnSync("sh", ["-c", "command -v " + c]).status === 0, tools = ["mkfs.ext4", "e2fsck", "debugfs", "tar"].every(has);
const temp = (t) => { const d = mkdtempSync(join(tmpdir(), "gl-c29-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const sh = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8" }); return { code: r.status, out: String(r.stdout) + r.stderr }; };

/** A host with the real driver, and pretend systemd units: nothing ever runs. */
function hostOf(t, { slots = 2, over = {}, api } = {}) {
  const dataDir = temp(t); mkdirSync(join(dataDir, "system")); for (let i = 1; i <= slots; i++) mkdirSync(join(dataDir, "vm", String(i)), { recursive: true });
  const config = checkConfig({ dataDir, runDir: dataDir, maxComputers: slots, machines: { gloopy: { diskGb: 5 } }, ...over });
  const run = async (c, a, o) => { if (c === "systemctl") return { code: a[0] === "is-active" ? 3 : 0, out: "" }; const r = sh(c, a); if (r.code) throw new Error(r.out); return { code: 0, out: r.out, o }; };
  const driver = microvmDriver(config, { run, api: api || (async () => null), well: async () => {}, fetchFn: async () => new Response("{}") }), store = memoryStore();
  const pool = makePool({ config, driver, store, freeDiskGb: async () => 500, askBusy: async () => ({ working: 0 }), pass: KEY });
  return { dataDir, config, driver, store, pool, disk: (slot) => join(dataDir, "vm", String(slot), "disk.ext4") };
}
/** An account's computer with these files on its disk, asleep. */
async function filled(h, id, from) {
  const m = h.store.data.machines[id] = { id, account: id, kind: "gloopy", name: machineName(id), slot: 1, key: "k".repeat(64), at: 1, usedAt: 1, made: true, awake: false, ...h.config.machines.gloopy };
  await h.driver.create(m); const r = sh("mkfs.ext4", ["-q", "-m", "1", "-d", from, h.disk(1)]); assert.equal(r.code, 0, r.out); return m;
}

test("a real disk: copied locked, put back whole on another machine; damaged, cut short or with another key, nothing is changed", { skip: !tools && "needs e2fsprogs" }, async (t) => {
  const src = temp(t), to = temp(t), big = randomBytes(6 * 1024 * 1024), odd = ["späce and ünïcode 日本.txt", "-rf", "new\nline", "quote'\"$(x)", ".hidden"];
  mkdirSync(join(src, "data", "work", "a", "deep"), { recursive: true }); mkdirSync(join(src, "data", "browser")); for (const [i, n] of odd.entries()) writeFileSync(join(src, "data", "work", n), "file " + i);
  writeFileSync(join(src, "data", "work", "big.bin"), big); writeFileSync(join(src, "data", "browser", "Cookies"), "signed-in-as-ann"); writeFileSync(join(src, "data", "work", "empty"), ""); symlinkSync("big.bin", join(src, "data", "work", "link"));
  const a = hostOf(t); await filled(a, "ann", src);
  const { copies } = await backupAll({ pool: a.pool, driver: a.driver, dir: to, dataDir: a.dataDir, pass: KEY }); assert.equal(copies[0].ok, true, JSON.stringify(copies)); const file = copies[0].file, bytes = readFileSync(file);
  assert.equal(statSync(file).mode & 0o077, 0); assert.ok(!bytes.includes("signed-in-as-ann") && !bytes.includes("disk.ext4"), "nothing in it can be read");

  const b = hostOf(t), back = (f, pass = KEY) => restore({ pool: b.pool, driver: b.driver, file: f, pass }), bad = join(to, "bad"), flipped = Buffer.from(bytes); flipped[bytes.length >> 1] ^= 1;
  for (const [data, pass] of [[flipped, KEY], [bytes.subarray(0, bytes.length - 100), KEY], [bytes, KEY + "x"]]) { writeFileSync(bad, data); await assert.rejects(back(bad, pass), /damaged|cut short/); assert.deepEqual(b.pool.ids(), []); assert.ok(!existsSync(b.disk(1))); }
  assert.equal((await back(file)).ok, true);
  assert.ok(statSync(b.disk(1)).size === 5 * 2 ** 30 && statSync(b.disk(1)).blocks * 512 < 200 * 2 ** 20, "its empty part takes no room"); assert.equal(sh("e2fsck", ["-fn", b.disk(1)]).code, 0);
  const got = temp(t); sh("debugfs", ["-R", "rdump /data " + got, b.disk(1)]); const d = sh("diff", ["-r", "--no-dereference", join(src, "data"), join(got, "data")]); assert.equal(d.code, 0, d.out);
  assert.ok(readFileSync(join(got, "data", "work", "big.bin")).equals(big)); assert.equal(b.store.data.machines.ann.check, true, "looked over at its next start");
});

test("every place taken: a copy that can't be put back says what to do", { skip: !tools && "needs e2fsprogs" }, async (t) => {
  const src = temp(t), to = temp(t); writeFileSync(join(src, "f"), "x"); const a = hostOf(t); const m = await filled(a, "ann", src), file = join(to, "c.glbak"); await writeCopy({ driver: a.driver, rec: m, file, pass: KEY });
  const b = hostOf(t, { slots: 1 }); await filled(b, "bob", src); const r = await restore({ pool: b.pool, driver: b.driver, file, pass: KEY }); assert.equal(r.ok, false); assert.match(r.say, /maxComputers/); assert.deepEqual(b.pool.ids(), ["bob"]);
  await assert.rejects(restore({ pool: b.pool, driver: b.driver, file: join(to, "none"), pass: KEY }), /there is no file/);
});

/** The part of a computer's first program that looks at its disk, on a file in the disk's place. */
function firstLook(img) {
  const s = readFileSync(new URL("../host/image/guest/init", import.meta.url), "utf8"), from = s.indexOf("chmod 600 /dev/vda"), to = s.indexOf("resize2fs /dev/vdb"); assert.ok(from > 0 && to > from);
  const part = s.slice(s.indexOf("\n", from) + 1, to).replace(/^say\(\).*$/m, "say() { echo false; }").replaceAll("/dev/vdb", img);
  return sh("sh", ["-c", 'set -eu; die() { echo "DIED $*"; exit 9; }\n' + part + "\necho READY"]);
}
test("a computer's disk whose first page is damaged is put right with its files; only one that never had any is made new", { skip: !tools && "needs e2fsprogs" }, (t) => {
  const d = temp(t), src = temp(t), img = join(d, "disk"); writeFileSync(join(src, "work.txt"), "months of work");
  const read = () => sh("debugfs", ["-R", "cat /work.txt", img]).out, spoil = (at, bytes) => { const fd = openSync(img, "r+"); writeSync(fd, bytes, 0, bytes.length, at); closeSync(fd); };
  for (const [what, at, bytes] of [["nothing", 5000, Buffer.alloc(0)], ["one byte of it", 1024 + 0x20c, Buffer.from([0x55])], ["all of it", 0, Buffer.alloc(4096)], ["other bytes there", 1024, randomBytes(1024)]]) {
    rmSync(img, { force: true }); sh("truncate", ["-s", "5G", img]); assert.equal(sh("mkfs.ext4", ["-q", "-d", src, img]).code, 0); spoil(at, bytes);
    const r = firstLook(img); assert.match(r.out, /READY/, what + ": " + r.out.slice(-300)); assert.match(read(), /months of work/, what);
  }
  rmSync(img); sh("truncate", ["-s", "5G", img]); assert.match(firstLook(img).out, /READY/); assert.equal(sh("e2fsck", ["-fn", img]).code, 0); assert.match(sh("debugfs", ["-R", "ls /", img]).out, /lost\+found/);
});

test("what is deleted in a computer is given back to this machine's disk; with an older Firecracker it starts all the same", async (t) => {
  const calls = bootCalls({ slot: 1, cpus: 1, memoryMb: 512 }, { kernel: "k", system: "s", dir: "/d" }), of = (id) => calls.find((c) => c[1] === "/drives/" + id)[2];
  assert.equal(of("disk").discard, true); for (const id of ["system", "settings"]) assert.ok(!("discard" in of(id)), "one that is only read can't have it");
  const got = [], h = hostOf(t, { api: async (s, method, path, body) => { if (body.discard) throw new Error("PUT /drives/disk: unknown field `discard`"); got.push([path, JSON.stringify(body)]); } });
  const sys = join(h.dataDir, "system"); for (const f of ["s1.ext4", "vmlinux"]) writeFileSync(join(sys, f), ""); writeFileSync(join(sys, "current"), "s1"); writeFileSync(join(h.dataDir, "net-ready"), ""); mkdirSync(join(h.dataDir, "vm", "1"), { recursive: true }); writeFileSync(join(h.dataDir, "vm", "1", "api.sock"), "");
  const x = await h.pool.get("ann"); assert.equal(x.ok, true, x.say); x.end(); assert.ok(got.some(([p, b]) => p === "/drives/disk" && !b.includes("discard"))); assert.equal(got.at(-1)[0], "/actions");
});

test("the copies: each night once a folder is set; Windows' own disk is no other disk; a folder it may not write in is said", async (t) => {
  assert.equal(DEFAULTS.backupHour, 4); assert.equal(DEFAULTS.backupDir, "");
  const data = temp(t), win = temp(t); assert.equal(checkPlace(join(win, "copies"), data, win).sameDisk, true); assert.ok(readdirSync(win).includes("copies"));
  const status = (copies) => ({ places: { most: 10, free: 10, away: 0 }, computers: [], usedMemoryMb: 0, totalMemoryMb: 8192, copies }), say = (c) => healthOf({ config: checkConfig({}), status: status(c) });
  assert.match(say({ dir: false, hour: 4 }).text, /No copies are made on another disk\. If this machine's disk breaks/); assert.match(say({ dir: true, hour: 4, at: 1, same: true }).text, /same disk as the computers/); assert.doesNotMatch(say({ dir: true, hour: 4, at: 1 }).text, /disk breaks|same disk/);
  const at = "/mnt/usb/copies", e = (code) => Object.assign(new Error(code), { code }); assert.match(notWritable(at, e("EROFS")).message, /may not write.*ReadWritePaths=-\/mnt\/usb\/copies/); assert.equal(notWritable(at, e("ENOSPC")).message, "ENOSPC");
});

test("the check tries the newest copy with the key, and never shows it", async (t) => {
  const dir = temp(t), away = join(dir, "away"); mkdirSync(away); const name = machineName("ann") + "-1800000000000.glbak";
  await writeCopy({ driver: { name: "pretend", copyOut: async (m, to) => { to.write("files"); } }, rec: { id: "ann" }, file: join(away, name), pass: KEY });
  const line = async (pass) => (await look({ config: checkConfig({ dataDir: dir, runDir: dir }), driver: { ready: async () => {}, image: () => "s" }, env: { GLOOPY_BACKUP_KEY: pass }, run: async () => ({ out: "", code: 0 }), fetchFn: async () => new Response("{}"), uid: 1000 })).find((x) => x.name === "The copies open with the key");
  assert.equal((await line(KEY)).ok, true); const no = await line("another-key-".repeat(4)); assert.equal(no.ok, false); assert.match(no.say, /does not open/); assert.ok(!no.say.includes("another-key"));
});

test("a deleted account's computers are asked for again when the storage fails for a moment", async () => {
  const m = new Map(); let fails = 2;
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), etag: "1" } : null; }, async head() { return null; }, async put(k, v) { if (k.includes("gloopy-erase") && fails-- > 0) throw new Error("storage: try again"); m.set(k, String(v)); return { etag: "1" }; }, async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const uid = "11111111-1111-4111-8111-111111111111", env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: "a@example.com", GLOOPY_HOST_URL: "https://host.example", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
  const r = await handleCoder(new Request("https://gofarther.dev/api/coder/account/delete", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer t" }, body: '{"confirm":"DELETE"}' }), env, {}, { authUser: async () => ({ id: uid, email: "a@example.com" }), fetchFn: async () => new Response("{}") });
  assert.equal(r.status, 200, await r.text()); assert.ok(m.has("coder/gloopy-erase/" + uid + ".json"));
});
