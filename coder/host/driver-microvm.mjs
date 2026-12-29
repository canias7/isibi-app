// GLOOPY'S HOST: A COMPUTER AS A MICROVM (2026-12-24): Firecracker on KVM, with a kernel of its own, so what runs in it is
// kept apart by the processor itself. The one to use for anybody but the machine's owner.
//
// WHO RUNS WHAT. This program has no admin rights. Each slot (1, 2, 3…) has a system user, a link (net.mjs) and a systemd unit of
// its own, gloopy-vm@<slot> (systemd/gloopy-vm@.service), which this program may start and stop and nothing else
// (systemd/50-gloopy.rules). A hole in Firecracker would land in a user that can see one computer's files.
//
// ITS FILES, in <dataDir>/vm/<slot>: name (whose slot it is), disk.ext4 (its one disk; sparse, so it takes what is used),
// settings.img (its key; read by its root only), and while it sleeps memory.snap + state.snap + snap.json.
//
// ASLEEP is a snapshot: its whole memory in a file, so it goes on exactly where it was, browser tabs and all. A snapshot is
// used once (its files are renamed first), never twice: two copies of one computer would share their random numbers and
// passes. When one can't be made or used, the computer is closed cleanly, or started afresh from its disk; nothing on the
// disk is lost either way.
import http from "node:http";
import { constants, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync, rmSync, ftruncateSync, openSync, closeSync, statfsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { settleDir } from "./store.mjs";
import { dirname, join } from "node:path";
import { run as realRun, pipe as realPipe, readUpTo, untilWell } from "./run.mjs";
import { vmNet } from "./net.mjs";

const SETTINGS_BYTES = 4096;
// A COMPUTER'S FOLDER IS ITS USER'S TOO (2026-12-24): if somebody ever got out of Firecracker into that user, they could put a
// link or a pipe there under one of these names, and this program would write over another account's disk, or wait for ever.
// So a file is read only when it is a plain one, and written beside and then put in its place.
/** A small plain file's text; throws for a link, a pipe, or one that is too long. */
export function readPlain(file, max = 65536) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try { const s = fstatSync(fd); if (!s.isFile() || s.size > max) throw new Error(file + " is not a plain file"); return readFileSync(fd, "utf8"); } finally { closeSync(fd); }
}
/** Written whole, in place of whatever has that name; a power cut leaves the old or the new. */
export function putPlain(file, data, mode = 0o660) {
  const tmp = file + "." + randomBytes(6).toString("hex");
  try { writeFileSync(tmp, data, { mode, flag: "wx" }); const fd = openSync(tmp, "r"); try { fsyncSync(fd); } finally { closeSync(fd); } renameSync(tmp, file); settleDir(dirname(file)); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}
/** The disk at least this big. */
function growDisk(file, bytes) {
  const fd = openSync(file, constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try { const s = fstatSync(fd); if (!s.isFile()) throw new Error("the computer's disk is not a plain file"); if (s.size < bytes) ftruncateSync(fd, bytes); } finally { closeSync(fd); }
}
export const unitOf = (slot) => "gloopy-vm@" + slot + ".service";

/** One request to a Firecracker's own socket. */
export function vmApi(socketPath, method, path, body, { timeoutMs = 60_000 } = {}) {
  return new Promise((ok, fail) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const r = http.request({ socketPath, method, path, headers: { accept: "application/json", ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}) }, timeout: timeoutMs }, (res) => {
      let s = ""; res.on("data", (d) => { if (s.length < 1e6) s += d; });
      res.on("end", () => { if (res.statusCode < 300) return ok(s ? JSON.parse(s) : null); let why = s; try { why = JSON.parse(s).fault_message || s; } catch { /* as it is */ } fail(new Error(method + " " + path + ": " + String(why).slice(0, 300))); });
    });
    r.on("timeout", () => r.destroy(new Error(method + " " + path + " took too long")));
    r.on("error", fail);
    r.end(text || undefined);
  });
}

/** What the kernel is started with. `init_on_free`: freed memory is zeroed, so a sleeping computer's file is mostly holes. */
export const bootArgs = (slot) => { const n = vmNet(slot); return "console=ttyS0 quiet loglevel=3 reboot=k panic=1 pci=off init_on_free=1 root=/dev/vda ro init=/sbin/gloopy-init ip=" + n.guest + "::" + n.host + ":" + n.mask + ":gloopy:eth0:off"; };
/**
 * HOW MUCH OF THE HOME'S LINE A COMPUTER MAY TAKE (2026-12-24; config.mjs uploadMbps, downloadMbps; 0: no limit), as Firecracker's own
 * limits on its link: one account's upload, or a flood sent from inside, never fills the whole line. Small packets are
 * counted too: that many a second is a flood, not a download's answers.
 */
export const PACKETS_OUT = 20_000;
export function linkLimits({ uploadMbps = 0, downloadMbps = 0 } = {}) {
  const mbps = (n) => ({ size: n * 125_000, refill_time: 1000 });
  return { ...(uploadMbps ? { tx_rate_limiter: { bandwidth: mbps(uploadMbps), ops: { size: PACKETS_OUT, refill_time: 1000 } } } : {}), ...(downloadMbps ? { rx_rate_limiter: { bandwidth: mbps(downloadMbps) } } : {}) };
}
/**
 * A fresh start, as requests to Firecracker, in order. `discard` (2026-12-29; Firecracker 1.17 and newer): what is deleted inside is given back to
 * this machine's disk. Without it a deleted chat's room was never free again here, and what it held went on into every new copy.
 */
export function bootCalls(m, { kernel, system, dir, limits = {} }) {
  const n = vmNet(m.slot);
  const drive = (id, file, ro, root = false) => ["PUT", "/drives/" + id, { drive_id: id, path_on_host: file, is_root_device: root, is_read_only: ro, ...(ro ? {} : { cache_type: "Writeback", discard: true }) }];
  return [
    ["PUT", "/machine-config", { vcpu_count: m.cpus, mem_size_mib: m.memoryMb, smt: false }],
    ["PUT", "/boot-source", { kernel_image_path: kernel, boot_args: bootArgs(m.slot) }],
    drive("system", system, true, true), drive("disk", join(dir, "disk.ext4"), false), drive("settings", join(dir, "settings.img"), true),
    ["PUT", "/network-interfaces/eth0", { iface_id: "eth0", guest_mac: n.mac, host_dev_name: n.tap, ...linkLimits(limits) }],
    ["PUT", "/entropy", {}],
    ["PUT", "/actions", { action_type: "InstanceStart" }],
  ];
}
/** The page of settings its own root reads. */
export function settingsPage(m, { system, dns, site = "" }) {
  const s = JSON.stringify({ key: m.key, ...(m.kind && m.kind !== "gloopy" ? { kind: m.kind } : {}), ...(site ? { site } : {}), system, dns, renew: m.renewId || "none", keep: m.renewKeep || "all", check: m.check === true });
  if (Buffer.byteLength(s) > SETTINGS_BYTES) throw new Error("the computer's settings are too long");
  return Buffer.concat([Buffer.from(s), Buffer.alloc(SETTINGS_BYTES - Buffer.byteLength(s))]);
}

export function microvmDriver(config, { run = realRun, pipe = realPipe, well = untilWell, api = vmApi, fetchFn = fetch, freeMb = (d) => { const s = statfsSync(d); return (s.bavail * s.bsize) / 1048576; }, log = () => {} } = {}) {
  const systems = join(config.dataDir, "system"), vms = join(config.dataDir, "vm");
  const dirOf = (slot) => join(vms, String(slot)), sock = (slot) => join(config.runDir, "vm", String(slot), "api.sock");
  const systemId = () => { try { return readFileSync(join(systems, "current"), "utf8").trim(); } catch { return ""; } };
  const systemFile = (id) => join(systems, id + ".ext4"), kernel = config.kernelFile || join(systems, "vmlinux");
  const ctl = (what, slot, o) => run("systemctl", [what, unitOf(slot)], o);
  const urlOf = (slot) => "http://" + vmNet(slot).guest + ":8080", insideOf = (slot) => "http://" + vmNet(slot).guest + ":8081";
  const nameIn = (slot) => { try { return readPlain(join(dirOf(slot), "name")).trim(); } catch { return ""; } };
  const slotOf = (m) => m.slot || slots().find((s) => nameIn(s) === m.name) || 0;
  const slots = () => { try { return readdirSync(vms).filter((x) => /^\d+$/.test(x)).map(Number); } catch { return []; } };
  const alive = async (m) => (await run("systemctl", ["is-active", "--quiet", unitOf(slotOf(m))], { okCodes: [0, 1, 3, 4] })).code === 0;
  // (Each request on a connection of its own, 2026-12-29: a place's next computer has the same address, and a connection kept from the
  // one before it is dead. On a fast machine the next one was up within its few seconds of keeping, and the first request failed.)
  const inside = (m, path, body, ms = 15_000) => fetchFn(insideOf(m.slot) + path, { method: "POST", redirect: "manual", headers: { "x-coder-key": m.key, "content-type": "application/json", connection: "close" }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(ms) }).then((r) => { r.body?.cancel().catch(() => {}); if (!r.ok) throw new Error(path + " answered " + r.status); });
  const SNAP = ["snap.json", "memory.snap", "state.snap", "memory.used", "state.used"];
  const dropSnap = (dir) => { for (const f of SNAP) rmSync(join(dir, f), { force: true }); };
  async function processUp(m) {
    await ctl("stop", m.slot, { okCodes: [0, 5], timeoutMs: 20_000 });
    await ctl("start", m.slot, { timeoutMs: 20_000 });
    for (let i = 0; i < 100; i++) { if (existsSync(sock(m.slot))) return; await new Promise((ok) => setTimeout(ok, 50)); }
    throw new Error("Firecracker did not start (journalctl -u " + unitOf(m.slot) + ")");
  }
  async function shut(m) {
    await inside(m, "/off").catch(() => {});
    // (Up to 8 seconds for its programs to end, and then all it still has to write: cut off before, the last of it would be lost.)
    for (let i = 0; i < 120 && (await alive(m)); i++) await new Promise((ok) => setTimeout(ok, 250));
    await ctl("stop", m.slot, { okCodes: [0, 5], timeoutMs: 20_000 });
  }
  const still = (m) => async () => alive(m);
  async function wakeFrom(m, dir, snap) {
    await processUp(m);
    // (Used once: renamed before it is opened, so a crash from here on can't open it again.)
    rmSync(join(dir, "snap.json"));
    renameSync(join(dir, "memory.snap"), join(dir, "memory.used")); renameSync(join(dir, "state.snap"), join(dir, "state.used"));
    // (…and written down before it runs: after a power cut, an old memory on the disk it has changed since would damage its files.)
    settleDir(dir);
    await api(sock(m.slot), "PUT", "/snapshot/load", { snapshot_path: join(dir, "state.used"), mem_backend: { backend_type: "File", backend_path: join(dir, "memory.used") }, resume_vm: true });
    // (A computer put to sleep before a limit was set, or with another one, gets today's.)
    const now = linkLimits(config);
    if (Object.keys(now).length) await api(sock(m.slot), "PATCH", "/network-interfaces/eth0", { iface_id: "eth0", ...now });
    await inside(m, "/clock", { now: Date.now() });
    await well(urlOf(m.slot), { ms: 15_000, stillThere: still(m) });
    // (Its memory is read from the open file as it is needed; the name can go, and the space goes when it next stops.)
    dropSnap(dir);
    return snap;
  }
  async function boot(m, dir, id) {
    putPlain(join(dir, "settings.img"), settingsPage(m, { system: id, dns: config.dns, site: config.workerUrl }));
    await processUp(m);
    for (const [method, path, body] of bootCalls(m, { kernel, system: systemFile(id), dir, limits: config })) {
      try { await api(sock(m.slot), method, path, body); }
      // (An older Firecracker, put back by hand, doesn't know the word: the computer starts all the same.)
      catch (e) { if (!body.discard || !/discard/.test(e.message)) throw e; await api(sock(m.slot), method, path, { ...body, discard: undefined }); }
    }
    await well(urlOf(m.slot), { ms: 70_000, stillThere: still(m) });
    m.check = false;
  }
  return {
    name: "microvm",
    refuse: () => "",
    image: systemId,
    async ready() { if (!systemId() || !existsSync(systemFile(systemId())) || !existsSync(kernel)) throw new Error("the computers' system is not built yet (image/build-rootfs.sh)"); },
    async create(m) {
      const dir = dirOf(m.slot);
      // (The folder, its owner and the unit's user are made once by install.sh.)
      if (!existsSync(dir)) throw new Error("slot " + m.slot + " is not set up on this machine (run install.sh again with more slots)");
      const whose = nameIn(m.slot);
      if (whose && whose !== m.name && existsSync(join(dir, "disk.ext4"))) throw new Error("slot " + m.slot + " holds another computer's disk");
      const disk = join(dir, "disk.ext4");
      if (!existsSync(disk)) closeSync(openSync(disk, "wx", 0o660));
      growDisk(disk, m.diskGb * 2 ** 30);
      putPlain(join(dir, "name"), m.name);
    },
    /** `image`: the system it starts with (pool.mjs startIt); the newest one here when not said. */
    async start(m, { image = "" } = {}) {
      if (!existsSync(join(config.runDir, "net-ready"))) throw new Error("the network rules are not loaded (start gloopy-net.service)");
      const dir = dirOf(m.slot), id = image || systemId();
      if (nameIn(m.slot) !== m.name) throw new Error("slot " + m.slot + " does not hold this computer");
      if (!id || !existsSync(systemFile(id))) throw new Error("the computers' system is not built yet (image/build-rootfs.sh)");
      let snap = null;
      try { snap = JSON.parse(readPlain(join(dir, "snap.json"))); } catch { snap = null; }
      // (A newer system or other sizes: afresh from its disk, as the reference moves idle computers to its newest image.)
      if (snap && snap.system === id && snap.cpus === m.cpus && snap.memoryMb === m.memoryMb && snap.name === m.name) {
        try { await wakeFrom(m, dir, snap); return { url: urlOf(m.slot), how: "as it was" }; }
        catch (e) { log(m.name + ": its snapshot could not be used (" + e.message + "), started from its disk"); }
      }
      dropSnap(dir);
      growDisk(join(dir, "disk.ext4"), m.diskGb * 2 ** 30);
      await boot(m, dir, id);
      return { url: urlOf(m.slot), how: "from its disk" };
    },
    async sleep(m) {
      const dir = dirOf(m.slot), s = sock(m.slot);
      let paused = false;
      try {
        // (Its memory file can be as big as its memory while it is written.)
        if ((await freeMb(dir)) < m.memoryMb + config.diskHardFloorGb * 1024) throw new Error("no room for a snapshot");
        await inside(m, "/quiet", {}, 60_000); // (what was deleted is given back then: more than a moment after a lot)
        dropSnap(dir);
        await api(s, "PATCH", "/vm", { state: "Paused" }); paused = true;
        await api(s, "PUT", "/snapshot/create", { snapshot_type: "Full", snapshot_path: join(dir, "state.snap"), mem_file_path: join(dir, "memory.snap") }, { timeoutMs: 180_000 });
        await ctl("stop", m.slot, { timeoutMs: 20_000 });
        await run("fallocate", ["--dig-holes", join(dir, "memory.snap")], { timeoutMs: 180_000 }).catch(() => {});
        // (On the disk itself first: a power cut must not leave the page below with half a memory, or with files older than it.)
        await run("sync", [join(dir, "disk.ext4"), join(dir, "memory.snap"), join(dir, "state.snap")], { timeoutMs: 300_000 });
        // (Last: without this page the snapshot does not count.)
        putPlain(join(dir, "snap.json"), JSON.stringify({ name: m.name, system: m.image || systemId(), cpus: m.cpus, memoryMb: m.memoryMb, at: Date.now() }));
      } catch (e) {
        log(m.name + ": no snapshot (" + e.message + "), closed instead");
        if (paused) await api(s, "PATCH", "/vm", { state: "Resumed" }).catch(() => {});
        await shut(m);
        dropSnap(dir);
      }
    },
    /** Closed well, without a snapshot: its next start is from its disk. */
    async close(m) { await shut(m); dropSnap(dirOf(m.slot)); },
    async kill(m) { const slot = slotOf(m); if (slot) await ctl("stop", slot, { okCodes: [0, 5], timeoutMs: 20_000 }); },
    alive,
    async address(m) { return urlOf(m.slot); },
    /** What its disk really takes of this machine's, in GB (pool.mjs, when that one gets full). */
    usedGb(m) { try { return (lstatSync(join(dirOf(m.slot), "disk.ext4")).blocks * 512) / 2 ** 30; } catch { return 0; } },
    async list() { const out = []; for (const s of slots()) { const name = nameIn(s); if (name) out.push({ name, running: await alive({ slot: s }) }); } return out; },
    /** (Done inside, by its own first program, at the next start: guest/init.) */
    async renew(m, how) {
      dropSnap(dirOf(m.slot));
      m.renewId = randomBytes(8).toString("hex"); m.renewKeep = how === "reset" ? "files" : "all"; m.check = how !== "update";
    },
    hasImage: (id) => /^[\w.-]+$/.test(String(id)) && existsSync(systemFile(id)),
    /** Whose disk is in which slot, as the slots themselves say. */
    holders: () => slots().map((slot) => ({ slot, name: nameIn(slot) })).filter((x) => x.name && existsSync(join(dirOf(x.slot), "disk.ext4"))),
    /** What a crash or a power cut left in the folder of one that is off: half a snapshot (as big as its memory), a used one, half a copy. */
    async tidy(m) {
      const dir = dirOf(m.slot);
      if (nameIn(m.slot) !== m.name) return;
      if (!existsSync(join(dir, "snap.json"))) dropSnap(dir); else for (const f of ["memory.used", "state.used"]) rmSync(join(dir, f), { force: true });
      rmSync(join(dir, "in"), { recursive: true, force: true });
      for (const f of readdirSync(dir)) if (/^(name|settings\.img|snap\.json)\.[0-9a-f]{12}$/.test(f)) rmSync(join(dir, f), { force: true });
    },
    async remove(m) { if (!m.slot || (nameIn(m.slot) && nameIn(m.slot) !== m.name)) return; const dir = dirOf(m.slot); dropSnap(dir); for (const f of ["disk.ext4", "settings.img", "name"]) rmSync(join(dir, f), { force: true }); },
    /** The time, told to one that is awake (its clock is its own: pool.mjs sameTime). */
    async clock(m) { await inside(m, "/clock", { now: Date.now() }); },
    /** Which of these addresses can be opened from inside (the self-check). */
    async probe(m, to) { const r = await fetchFn(insideOf(m.slot) + "/probe", { method: "POST", redirect: "manual", headers: { "x-coder-key": m.key, connection: "close" }, body: JSON.stringify({ to }), signal: AbortSignal.timeout(30_000) }); return JSON.parse(String((await readUpTo(r.body, 65536)) || "[]")); },
    async copyOut(m, stream) { await pipe("tar", ["-C", dirOf(m.slot), "--sparse", "-cf", "-", "disk.ext4"], { to: stream }); },
    async copyIn(m, stream) {
      const dir = dirOf(m.slot);
      dropSnap(dir);
      rmSync(join(dir, "in"), { recursive: true, force: true }); mkdirSync(join(dir, "in"));
      try { await pipe("tar", ["-C", join(dir, "in"), "--sparse", "--no-same-owner", "-xf", "-", "disk.ext4"], { from: stream }); await run("sync", [join(dir, "in", "disk.ext4")], { timeoutMs: 600_000 }); renameSync(join(dir, "in", "disk.ext4"), join(dir, "disk.ext4")); settleDir(dir); }
      finally { rmSync(join(dir, "in"), { recursive: true, force: true }); }
      m.check = true;
    },
  };
}
