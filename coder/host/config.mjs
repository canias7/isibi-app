// GLOOPY'S HOST: ITS SETTINGS (2026-12-24). Everything that can be changed is here, with what it means and its default.
// They come from a JSON file (/etc/gloopy/host.json, or $GLOOPY_HOST_CONFIG); secrets never do: those are environment
// variables only (SECRETS below), typed in by the person who runs the machine.
import { readFileSync } from "node:fs";
import { isIPv4 } from "node:net";

const KIND_RE = /^[a-z]{2,20}$/;
export const DEFAULTS = Object.freeze({
  // ── The computers, by kind ── An account may have one of each kind listed here, each its own machine with its own size, disk
  // and link: one can't see another. "gloopy": Gloopy's. "coder": Coder's, with all of the account's cloud chats in it. cpus: processors · memoryMb: memory · diskGb: its disk at
  // most (it takes only what is used).
  // (A kind that is not wanted: false. Coder's is left out by itself when totalMemoryMb is smaller than one.)
  machines: Object.freeze({ gloopy: Object.freeze({ cpus: 4, memoryMb: 8192, diskGb: 50 }), coder: Object.freeze({ cpus: 4, memoryMb: 16384, diskGb: 50 }) }),
  // ── The whole host ──
  totalMemoryMb: 24576,    // all awake computers together, of every kind, never go over this: 3 of 8 GB, or one of 16 and one of 8
  overheadMb: 384,         // what each awake computer costs this machine besides its own memory; NOT part of totalMemoryMb
  maxComputers: 10,        // computers with a disk ready here, of every kind, awake or asleep; more accounts than that: see "Places"
  diskFloorGb: 60,         // less free than this on the host's disk: no NEW computers
  diskHardFloorGb: 10,     // less than this: none is woken either
  // ── Sleeping ──
  idleMinutes: 10,         // asleep after this long with nothing to do (never during a job)
  yieldIdleSeconds: 60,    // …or after only this long while somebody else waits for a computer
  reserveSeconds: 120,     // a freed place is kept this long for the first in line, then goes to the next
  turnMinutes: 30,         // while somebody waits, one awake for this long sleeps once its job is done, and goes to the end of the line
  // ── Places (places.mjs) ── When every place is taken and one more is needed, the computer unused for longest is put away as a
  // checked, encrypted copy (GLOOPY_BACKUP_KEY must be set), and comes back whole on its next use.
  awayAfterMinutes: 60,    // never one that was used less than this ago
  awayAfterDays: 14,       // one unused for this long is put away before anybody needs its place; 0: only when somebody does
  awayDir: "",             // where those copies are; empty: <dataDir>/away. Another disk must always be there: it is their only copy
  startSeconds: 75,        // how long one request waits for a computer to start (the tunnel cuts off at 100 s)
  // ── What runs the computers ──
  driver: "microvm",       // "microvm": Firecracker, a kernel of its own for each. "container": Docker, only for ownerAccounts
  ownerAccounts: [],       // the account ids of the host's own owner: the only ones the container driver ever serves
  image: "gloopy-computer:latest", // the Docker image (the microvm's disk is built from the same one)
  dataDir: "/var/lib/gloopy",      // the computers' disks and this program's records
  runDir: "/run/gloopy",           // sockets, and the mark that the network rules are loaded
  // public name servers for the computers (never the home router): Cloudflare's and Quad9's, both of the kind that does not
  // answer for sites known for malware (2026-12-24; plain ones: 1.1.1.1, 9.9.9.10)
  dns: ["1.1.1.2", "9.9.9.9"],
  // ── How much of the home's line one computer may take (2026-12-24) ── (0: no limit)
  uploadMbps: 50,          // megabits a second out. A line slower than about twice this: set it lower
  downloadMbps: 400,       // …and in
  openConnections: 4000,   // connections open at once
  newConnections: 100,     // new ones a second, after ten times as many at once: a scan of the internet or a flood, not work
  // ── The link ──
  listen: "127.0.0.1",     // only this machine: the Cloudflare tunnel connects to it from here
  port: 8790,
  workerUrl: "https://coder.gofarther.dev", // the website: where the every-minute tick goes, and where Coder's computers get their newest code
  tickSeconds: 60,
  // ── Backups ──
  backupDir: "",           // another disk; empty: none unless the command names a folder
  backupKeep: 7,           // copies kept for each account
  backupHour: 4,           // 0 to 23: the hour of the nightly copy, once backupDir is set; -1: only when asked
  windowsDisk: "/mnt/c",   // on WSL: the Windows disk this Linux lives on, looked at by `health` and `update`; empty: not looked at
  // ── Tidying (tidy.mjs) ──
  logsMb: 500,             // this machine's logs, all together
  buildCacheGb: 20,        // what Docker keeps so that the next build is quick
});
/** The secrets, by name only. */
export const SECRETS = Object.freeze({ link: "GLOOPY_HOST_SECRET", backup: "GLOOPY_BACKUP_KEY" });

const SIZES = { cpus: [1, 32], memoryMb: [512, 262144], diskGb: [5, 2000] };
const LIMITS = {
  totalMemoryMb: [512, 1048576], overheadMb: [0, 8192], maxComputers: [1, 200], diskFloorGb: [0, 100000], diskHardFloorGb: [0, 100000],
  idleMinutes: [1, 1440], yieldIdleSeconds: [5, 3600], reserveSeconds: [15, 1800], turnMinutes: [1, 1440], awayAfterMinutes: [5, 100000], awayAfterDays: [0, 3650], logsMb: [50, 100000], buildCacheGb: [0, 2000], startSeconds: [5, 90], port: [1024, 65535], tickSeconds: [15, 300], backupKeep: [1, 365], backupHour: [-1, 23],
  uploadMbps: [0, 100000], downloadMbps: [0, 100000], openConnections: [0, 1000000], newConnections: [0, 100000],
};
/** Settings checked: a wrong one stops the host with words that say which, never silently replaced. */
export function checkConfig(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The host's settings must be a list of names and values in { }.");
  const c = { ...DEFAULTS, ...raw };
  const bad = [];
  // (Only what is changed needs saying: { "machines": { "gloopy": { "memoryMb": 6144 } } }.)
  const isMap = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isMap(c.machines)) { bad.push('"machines" must be the kinds of computer and their sizes'); c.machines = {}; }
  const said = c.machines;
  c.machines = { ...DEFAULTS.machines, ...said };
  if (!(isMap(raw.machines) && raw.machines.coder) && c.machines.coder && c.machines.coder.memoryMb > Number(c.totalMemoryMb)) delete c.machines.coder;
  for (const kind of Object.keys(c.machines)) if (c.machines[kind] === false) delete c.machines[kind];
  if (!Object.keys(c.machines).length) bad.push('"machines" has no kind of computer left');
  for (const [kind, size] of Object.entries(c.machines)) {
    if (!KIND_RE.test(kind) || !isMap(size)) { bad.push('"machines.' + kind + '" is not a kind of computer and its size'); delete c.machines[kind]; continue; }
    const s = c.machines[kind] = Object.freeze({ ...(DEFAULTS.machines[kind] || DEFAULTS.machines.gloopy), ...size });
    for (const k of Object.keys(size)) if (!Object.hasOwn(SIZES, k)) bad.push('"machines.' + kind + "." + k + '" is not a setting');
    for (const [k, [lo, hi]] of Object.entries(SIZES)) if (!Number.isInteger(s[k]) || s[k] < lo || s[k] > hi) bad.push('"machines.' + kind + "." + k + '" must be a whole number from ' + lo + " to " + hi);
    if (Number(s.memoryMb) > Number(c.totalMemoryMb)) bad.push('"machines.' + kind + '.memoryMb" is more than totalMemoryMb, so none could ever start');
  }
  for (const k of Object.keys(raw)) if (!Object.hasOwn(DEFAULTS, k)) bad.push('"' + k + '" is not a setting');
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (!Number.isInteger(c[k]) || c[k] < lo || c[k] > hi) bad.push('"' + k + '" must be a whole number from ' + lo + " to " + hi);
  if (!["microvm", "container"].includes(c.driver)) bad.push('"driver" must be "microvm" or "container"');
  if (!Array.isArray(c.ownerAccounts) || c.ownerAccounts.some((x) => !/^[\w-]{1,100}$/.test(String(x)))) bad.push('"ownerAccounts" must be a list of account ids');
  if (!Array.isArray(c.dns) || !c.dns.length || c.dns.some((x) => !isIPv4(String(x)))) bad.push('"dns" must be a list of IPv4 addresses');
  for (const k of ["dataDir", "runDir"]) if (!/^\/[\w.-]+(\/[\w.-]+)*$/.test(String(c[k]))) bad.push('"' + k + '" must be a full path');
  for (const k of ["backupDir", "awayDir", "windowsDisk"]) if (c[k] && !/^\/[\w./ -]+$/.test(String(c[k]))) bad.push('"' + k + '" must be a full path');
  if (!/^[a-z0-9][\w./:-]{0,200}$/.test(String(c.image))) bad.push('"image" is not an image name');
  // (Never open to the network: only the tunnel on this same machine connects to it.)
  if (!["127.0.0.1", "::1"].includes(c.listen)) bad.push('"listen" must be 127.0.0.1 (the tunnel connects from this machine)');
  if (!/^https:\/\/[\w.-]+(:\d+)?$/.test(String(c.workerUrl)) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(String(c.workerUrl))) bad.push('"workerUrl" must be an https address without a path');
  if (bad.length) throw new Error("The host's settings: " + bad.join("; ") + ".");
  return Object.freeze({ ...c, machines: Object.freeze(c.machines), ownerAccounts: Object.freeze(c.ownerAccounts.map(String)), dns: Object.freeze(c.dns.slice()) });
}
export function loadConfig(env = process.env) {
  const file = env.GLOOPY_HOST_CONFIG || "/etc/gloopy/host.json";
  let text = "";
  try { text = readFileSync(file, "utf8"); } catch (e) { if (e.code !== "ENOENT" || env.GLOOPY_HOST_CONFIG) throw new Error("The settings file " + file + " could not be read (" + (e.code || e.message) + ")."); }
  let raw = {};
  if (text.trim()) { try { raw = JSON.parse(text); } catch (e) { throw new Error("The settings file " + file + " is not valid JSON: " + e.message); } }
  return checkConfig(raw);
}
/** How many computers of a kind fit awake at once, when no other kind is. */
export const fitsAtOnce = (c, kind = "gloopy") => Math.floor(c.totalMemoryMb / c.machines[kind].memoryMb);
const smallest = (c) => Math.min(...Object.values(c.machines).map((s) => s.memoryMb));
/** What this machine must have free for all of it: the computers' own memory, and each one's extra on top. */
export const memoryNeeded = (c, total = c.totalMemoryMb) => total + Math.floor(total / smallest(c)) * c.overheadMb;
/** How much of totalMemoryMb this machine can really give, when `freeMb` is free now (whole computers' extras left out first). */
export function memoryWeHave(c, freeMb) {
  if (freeMb >= memoryNeeded(c)) return c.totalMemoryMb;
  let mb = Math.max(0, Math.floor(freeMb));
  while (mb > 0 && memoryNeeded(c, mb) > freeMb) mb -= 64;
  return Math.max(0, mb);
}
