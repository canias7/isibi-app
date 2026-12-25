// CODER'S MACHINE ON THE HOST: ONE PER ACCOUNT, WITH ALL ITS CLOUD CHATS (2026-12-24). server.mjs was made for one chat to a
// machine: its room, its background commands and its "stop everything of the AI's" are the machine's. So each chat gets a
// server.mjs of its own here, and this small program stands before them:
//
//   any  /c/<chat>/<path>   that chat's service, started when it is first needed
//   GET  /busy              all of them together, asked before the machine is put to sleep
//   GET  /disk              how full the disk is, and what each chat takes
//   POST /drop { chat }     that chat is deleted: its programs stopped, its folder gone
//
// WALLS BETWEEN CHATS. Each service has its own mounts, processes and, for its commands, network (coder-room.mjs):
//   - its /data, /srv and /tmp are its chat's own folders, so no path leads to another chat's files;
//   - it sees only its own programs, so stopping one chat's never touches another's;
//   - two chats' dev servers can both use port 3000: each is in its own network.
// A machine that may not make those (a plain container: the owner's own trials) gives each chat a user of its own instead:
// files and programs are still apart, but ports are shared, so a second server on the same port is told that it is taken.
//
// ONE CHAT NEVER TAKES IT ALL: with walls, a chat's programs may use three quarters of the machine's memory together, and
// what goes over is stopped in that chat only. With the disk nearly full, no new job starts, and the answer says so.
//
// THE CODE A SERVICE RUNS is the image's (server.mjs here), or a newer one taken from the website and checked by the image's own
// host/image/guest/code-updates.mjs (`code`, 2026-12-24). A service keeps what it was started with: a job is never cut short for an
// update; an idle one on older code is ended a little sooner, and its next job starts on the newest. This program itself
// is always the image's.
//
// The machine's key is this program's; each service has a key of its own, which nothing else knows.
import http from "node:http";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { appendFileSync, chmodSync, chownSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statfsSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { totalmem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_PATH, quietOf } from "./machine-quiet.mjs";
import { takeKept, pruneKept } from "./coder-setup-kept.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;
export const BODY_MAX = 48 * 1024 * 1024;
/** A chat's service with nothing to do for this long is ended (it starts again in a second or two when it is needed). */
export const IDLE_MS = 5 * 60 * 1000;
/** As many services at once; the longest idle makes way. */
export const RUNNING_MAX = 12;
export const FIRST_PORT = 18100, FIRST_UID = 20001;
/** Less free than this and no new job starts. */
export const DISK_LOW = 1024 ** 3;
/**
 * What a chat's service may expect of the machine around it: this program, the walls, the system's programs. ONE MORE HERE when
 * container/server.mjs comes to need something an older image doesn't have: older machines then keep their code, and say that
 * their image must be built again.
 */
export const MACHINE_LEVEL = 1;
/** A service on older code with nothing to do for this long makes way for the newest. */
export const OLD_IDLE_MS = 30_000;
const NEW_JOB = new Set(["POST /turn", "POST /warm"]);
const COUNTS = ["working", "unsaved", "background", "untold"];

/**
 * All the chats' /busy as one: counts added up; of each kind's times, the shortest one of a chat that has any, because the
 * machine must stay awake as long as ONE chat still may hold it. `null` is a service that did not answer.
 */
export function busyOf(list) {
  const out = { working: 0, unsaved: 0, background: 0, untold: 0, workingMs: 0, unsavedMs: 0, backgroundMs: 0, untoldMs: 0 };
  let idleMs = Infinity;
  for (const b of list) {
    if (!b) continue;
    for (const k of COUNTS) {
      const n = Number(b[k]) || 0; if (!n) continue;
      const ms = Number(b[k + "Ms"]) || 0;
      out[k + "Ms"] = out[k] ? Math.min(out[k + "Ms"], ms) : ms; out[k] += n;
      if (k === "background" && Number.isFinite(b.bgMaxMs)) out.bgMaxMs = Math.max(out.bgMaxMs || 0, b.bgMaxMs);
    }
    if (Number.isFinite(b.idleMs)) idleMs = Math.min(idleMs, b.idleMs);
  }
  return { busy: COUNTS.some((k) => out[k] > 0), ...out, chats: list.length, ...(idleMs === Infinity ? {} : { idleMs }) };
}

/** Whether this machine lets each chat have mounts and processes of its own. */
export function canWall(run = spawnSync) {
  const r = run("unshare", ["--mount", "--pid", "--ipc", "--fork", "--kill-child", "--mount-proc", "--propagation", "private", "sh", "-c", "mount -t tmpfs none /mnt"], { stdio: "ignore", timeout: 10_000 });
  return !!r && r.status === 0;
}
/** With walls: can a chat's commands have their own sandbox too (coder-boxcheck.mjs)? { ok, why }. */
export function canBox({ run = spawnSync, at = "/data/.check", env = process.env } = {}) {
  for (const d of ["data", "srv", "tmp"]) mkdirSync(join(at, d), { recursive: true });
  const r = run("unshare", [...UNSHARE, "sh", "-c", WALLS, "sh", ...(TINI ? [TINI, "--"] : []), process.execPath, join(HERE, "coder-boxcheck.mjs")], { encoding: "utf8", timeout: 30_000, cwd: HERE, env: { ...env, HUB_AT: at, HUB_CG: "" } });
  rmSync(at, { recursive: true, force: true });
  const said = String((r && r.stdout) || "").trim().split("\n").pop();
  return said === "yes" ? { ok: true, why: "" } : { ok: false, why: said || String((r && r.stderr) || "it gave no answer").trim().slice(-300) };
}
const UNSHARE = ["--mount", "--pid", "--ipc", "--fork", "--kill-child=SIGKILL", "--mount-proc", "--propagation", "private"];
/**
 * What the chat's first process does before it becomes its service: into its share of the memory (HUB_CG), its
 * newer code, if it has any, made read-only (CODER_CODE_AT), then its own folders (HUB_AT) in place of the machine's. (/data
 * last: it hides the folder the others come from.) What the account's setup scripts made (HUB_KEPT, coder-setup-kept.mjs)
 * is shown read-only, to the service: its commands' own sandbox has none of it.
 */
export const WALLS = 'set -eu; if [ -n "${HUB_CG:-}" ]; then echo 0 > "$HUB_CG/cgroup.procs" || true; fi; if [ -n "${CODER_CODE_AT:-}" ]; then mount --bind "$CODER_CODE_AT" "$CODER_CODE_AT"; mount -o remount,bind,ro "$CODER_CODE_AT"; fi; mount --bind "$HUB_AT/srv" /srv; mount --bind "$HUB_AT/tmp" /tmp; mount -t tmpfs -o mode=0755,size=64m run /run; if [ -n "${HUB_KEPT:-}" ]; then mkdir -m 0700 /run/setup-kept; mount --bind "$HUB_KEPT" /run/setup-kept; mount -o remount,bind,ro /run/setup-kept; fi; mount --bind "$HUB_AT/data" /data; unset HUB_AT HUB_CG HUB_KEPT; cd /app 2>/dev/null || cd /; exec "$@"';
/** The first process of a chat's own process space must take in what its commands leave behind. */
const TINI = ["/usr/bin/tini", "/sbin/tini"].find((f) => existsSync(f)) || "";

export function makeHub({ key, base = "/data", walls = false, box = true, env = process.env, node = process.execPath, server = join(HERE, "server.mjs"), spawnFn = spawn, now = Date.now, log = () => {}, startMs = 60_000, idleMs = IDLE_MS, runningMax = RUNNING_MAX, firstPort = FIRST_PORT, root = typeof process.getuid === "function" && process.getuid() === 0, passwd = "/etc/passwd", cgroups = "/sys/fs/cgroup", memory = totalmem(), diskFree = () => { const s = statfsSync(base); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; }, fetchFn = fetch, code = null } = {}) {
  const chats = join(base, "chats"), recFile = join(base, ".hub.json");
  mkdirSync(chats, { recursive: true, mode: 0o711 }); chmodSync(chats, 0o711);
  // (Kept results of setup scripts: only where each chat has walls and its commands a sandbox.)
  const kept = walls && box ? join(base, "setup-kept") : "";
  if (kept) { mkdirSync(kept, { recursive: true, mode: 0o700 }); chmodSync(kept, 0o700); }
  let rec = { uids: {} };
  try { const j = JSON.parse(readFileSync(recFile, "utf8")); if (j && j.uids && typeof j.uids === "object") rec = { uids: j.uids }; } catch { /* a new machine */ }
  const save = () => { try { writeFileSync(recFile, JSON.stringify(rec), { mode: 0o600 }); } catch (e) { log("records not saved: " + e.message); } };
  // chat → { child, port, key, url, up (a promise), usedAt, inflight, ending }
  const live = new Map();
  let limits = false; // (a chat's memory limit was really set)
  const dropping = new Map();

  /** (Without walls) the chat's own user: its number stays, so its files stay its own. */
  function userOf(chat) {
    if (walls || !root) return null;
    if (!rec.uids[chat]) { const used = new Set(Object.values(rec.uids)); let u = FIRST_UID; while (used.has(u)) u++; rec.uids[chat] = u; save(); }
    const uid = rec.uids[chat], line = "chat" + uid + ":x:" + uid + ":" + uid + "::" + join(chats, chat, "data", "home") + ":/bin/bash\n";
    try { if (!readFileSync(passwd, "utf8").includes("\nchat" + uid + ":")) appendFileSync(passwd, line); } catch { /* it has a number, only no name */ }
    return uid;
  }
  function folders(chat, uid) {
    const at = join(chats, chat);
    // (Without walls: only root and the chat's own user may pass.)
    mkdirSync(at, { recursive: true, mode: 0o750 });
    if (root) chownSync(at, 0, uid || 0);
    chmodSync(at, 0o750);
    rmSync(join(at, "tmp"), { recursive: true, force: true }); // (as after a restart of a computer)
    for (const [d, mode] of [["data", 0o755], ["srv", 0o755], ["tmp", 0o1777]]) { mkdirSync(join(at, d), { recursive: true }); chmodSync(join(at, d), mode); }
    if (walls) for (const d of ["coder-bg", "coder-git", "coder-memory", "coder-setup"]) mkdirSync(join(at, "srv", d), { recursive: true, mode: 0o755 });
    return at;
  }
  /** The chat's share of the machine's memory (cgroup v2, where this machine lets us): its folder for its service, or "". */
  function share(chat) {
    if (!walls) return "";
    const g = join(cgroups, "chat-" + chat);
    // (Only the kernel's newer kind of groups, and only with its memory part.)
    try { if (!/\bmemory\b/.test(readFileSync(join(cgroups, "cgroup.controllers"), "utf8"))) return ""; } catch { return ""; }
    try {
      writeFileSync(join(cgroups, "cgroup.subtree_control"), "+memory +pids");
      mkdirSync(join(g, "service"), { recursive: true });
      writeFileSync(join(g, "memory.max"), String(Math.floor(memory * 0.75)));
      writeFileSync(join(g, "pids.max"), "8192");
      writeFileSync(join(g, "cgroup.subtree_control"), "+memory");
      limits = true;
      return join(g, "service");
    } catch (e) { log("no memory limit for a chat: " + e.message); return ""; }
  }

  const unshare = (chat) => { const g = join(cgroups, "chat-" + chat); if (!walls) return; try { for (const d of readdirSync(g, { withFileTypes: true })) if (d.isDirectory()) rmdirSync(join(g, d.name)); rmdirSync(g); } catch { /* none, or something in it still ends: used again next time */ } };

  // (A port on which a service did not come up is passed over: something else may hold it.)
  const badPorts = new Set(), promised = new Set();
  function freePort() { if (badPorts.size > 50) badPorts.clear(); const used = new Set([...badPorts, ...promised, ...[...live.values()].map((l) => l.port)]); let p = firstPort; while (used.has(p)) p++; return p; }
  const taken = (p) => new Promise((ok) => { const s = net.createServer(); s.once("error", () => ok(true)); s.listen(p, "127.0.0.1", () => s.close(() => ok(false))); });
  /** A port nothing listens on, kept for whoever asked until its service begins (or `promised` lets it go). */
  async function openPort() { for (let i = 0; ; i++) { const p = freePort(); promised.add(p); if (i > 40 || !(await taken(p))) return p; badPorts.add(p); promised.delete(p); } }
  /** `use`: the code it runs, { version, dir, server }; null: the image's own. */
  function begin(chat, use, port) {
    const uid = userOf(chat), at = folders(chat, uid), own = randomBytes(24).toString("hex"), group = share(chat);
    const e = { ...env, CODER_CONTROL_KEY: own, CODER_PORT: String(port), CODER_PUSH_IN_TURN: "1", CODER_CODE_AT: use ? use.dir : "" }, main = use ? use.server : server;
    delete e.GLOOPY_SCREEN;
    let cmd = node, args = [main];
    if (walls) {
      Object.assign(e, { CODER_DATA: "/data", HUB_AT: at, HUB_CG: group, HUB_KEPT: kept, ...(box ? {} : { GLOOPY_PLAIN_COMMANDS: "1" }) });
      args = [...UNSHARE, "sh", "-c", WALLS, "sh", ...(TINI ? [TINI, "--"] : []), node, main]; cmd = "unshare";
    } else {
      Object.assign(e, { CODER_DATA: join(at, "data"), CODER_STATE: join(at, "srv"), CODER_AGENT_DIR: join(at, "tmp", "coder-agents"), GLOOPY_PLAIN_COMMANDS: "1", PORT: String(3000 + (port - firstPort)) });
      if (uid) { Object.assign(e, { CODER_RUN_UID: String(uid), CODER_RUN_GID: String(uid) }); try { mkdirSync("/tmp/coder-scratch", { recursive: true }); chmodSync("/tmp/coder-scratch", 0o1777); mkdirSync(e.CODER_AGENT_DIR, { recursive: true }); chownSync(e.CODER_AGENT_DIR, uid, uid); } catch { /* made when needed */ } }
    }
    const child = spawnFn(cmd, args, { cwd: HERE, env: e, stdio: ["ignore", "inherit", "inherit"], detached: true });
    const l = { child, port, key: own, url: "http://127.0.0.1:" + port, usedAt: now(), inflight: 0, ending: null, over: false, code: use ? use.version : "", late: false };
    live.set(chat, l); promised.delete(port);
    const release = use ? code.hold(use.version) : () => {};
    l.gone = new Promise((ok) => { const end = () => { l.over = true; if (live.get(chat) === l) live.delete(chat); unshare(chat); release(); ok(); }; child.once("exit", (code, sig) => { if (!l.ending) log("a chat's service ended (" + (sig || code) + ")"); end(); }); child.once("error", (er) => { log("a chat's service did not start: " + er.message); end(); }); });
    l.up = (async () => {
      const until = Date.now() + startMs;
      for (let ms = 60; ; ms = Math.min(400, ms * 1.5)) {
        if (l.over) return false;
        // (Its own answer, with its own key: never something else that took the port.)
        if (await fetchFn(l.url + "/busy", { headers: { "x-coder-key": own }, signal: AbortSignal.timeout(2000) }).then((r) => r.status === 200 && r.headers.get("x-coder-machine") === "1", () => false)) return true;
        if (Date.now() > until) { l.late = true; end(chat, l, true); return false; }
        await new Promise((ok) => setTimeout(ok, ms));
      }
    })();
    return l;
  }
  /** Ends a chat's service: asked first (its own ends are run), stopped hard after `ms`. */
  function end(chat, l, hard = false, ms = 70_000) {
    if (l.ending) { if (hard) kill(l); return l.ending; }
    l.ending = (async () => {
      if (hard) kill(l);
      // (With walls, the child is unshare: its own signal would not reach the service, whose number is asked of the kernel.)
      else for (const pid of inner(l.child.pid)) try { process.kill(pid, "SIGTERM"); } catch { /* gone */ }
      const t = setTimeout(() => kill(l), ms); if (t.unref) t.unref();
      await l.gone; clearTimeout(t);
    })();
    return l.ending;
  }
  const inner = (pid) => { if (!walls) return [pid]; const out = []; for (const p of readdirSync("/proc")) if (/^\d+$/.test(p)) try { const t = readFileSync("/proc/" + p + "/stat", "utf8"); if (Number(t.slice(t.lastIndexOf(")") + 2).split(" ")[1]) === pid) out.push(Number(p)); } catch { /* gone */ } return out; };
  const kill = (l) => { try { process.kill(-l.child.pid, "SIGKILL"); } catch { try { l.child.kill("SIGKILL"); } catch { /* gone */ } } };
  /** (Without walls: what the chat's user still runs is stopped by its number, after its service.) */
  function killUser(uid) { if (!uid || !root) return; for (const p of readdirSync("/proc")) if (/^\d+$/.test(p)) try { if (new RegExp("^Uid:\\s+" + uid + "\\b", "m").test(readFileSync("/proc/" + p + "/status", "utf8"))) process.kill(Number(p), "SIGKILL"); } catch { /* gone */ } }

  const ask = (l, ms = 4000) => fetchFn(l.url + "/busy", { headers: { "x-coder-key": l.key }, signal: AbortSignal.timeout(ms) }).then((r) => (r.ok ? r.json() : null), () => null);
  // (One that does not answer is left: it may only be slow. It does not keep the machine awake: busyOf.)
  const asleep = async (chat, l) => { if (l.inflight || l.ending) return false; const b = await ask(l); return !!b && b.busy === false && !l.inflight && !l.ending; };
  /** Room for one more service: the one idle for longest goes. */
  async function makeRoom() {
    if (live.size < runningMax) return true;
    for (const [c, l] of [...live].sort((a, b) => a[1].usedAt - b[1].usedAt)) if (await asleep(c, l) && !l.inflight) { await end(c, l); return true; }
    return live.size < runningMax;
  }
  // chat → versions of the newer code it did not start with
  const passed = new Map();
  async function serviceOf(chat) {
    // (Newer code with which it did not start, twice or in all its time, is passed over for this chat: the one before it, then the image's own.)
    const tries = new Map(), not = passed.get(chat) || new Set(), had = not.size;
    for (let i = 0; i < 8; i++) {
      if (dropping.has(chat)) return { status: 410, error: "this chat was deleted" };
      let l = live.get(chat);
      if (l && l.ending) { await l.ending; continue; }
      if (!l) {
        if (!(await makeRoom())) return { status: 503, why: "chats", error: "too many chats are working at once on this computer; try again when one has finished" };
        if (dropping.has(chat) || live.has(chat)) continue;
        const p = await openPort();
        if (dropping.has(chat) || live.has(chat)) { promised.delete(p); continue; }
        l = begin(chat, code && code.pick(not), p);
      }
      l.usedAt = now(); l.inflight++;
      // (Newer code is blamed only once older code did start: with none, it is the machine that has a problem.)
      if (await l.up) { if (not.size > had) { passed.set(chat, not); for (const v of not) code.failed(v, chat); } return { l }; }
      l.inflight--; badPorts.add(l.port);
      const n = (tries.get(l.code) || 0) + 1; tries.set(l.code, n);
      if (l.code && (l.late || n >= 2)) { not.add(l.code); continue; }
      if (l.over && n < 3) continue;
      return { status: 502, error: "the chat's computer did not start" };
    }
    return { status: 502, error: "the chat's computer did not start" };
  }

  const uidOf = (chat) => (walls ? 0 : rec.uids[chat]);
  function drop(chat) {
    if (dropping.has(chat)) return dropping.get(chat);
    const p = (async () => {
      const l = live.get(chat); if (l) await end(chat, l, true);
      killUser(uidOf(chat));
      await rm(join(chats, chat), { recursive: true, force: true, maxRetries: 5 });
      passed.delete(chat);
      if (rec.uids[chat]) { delete rec.uids[chat]; save(); }
      return { ok: true };
    })().catch((e) => ({ ok: false, error: String(e.message).slice(0, 200) })).finally(() => dropping.delete(chat));
    dropping.set(chat, p);
    return p;
  }
  /** The regular look: services with nothing to do are ended, those on older code a little sooner. */
  async function sweep() {
    if (kept) { for (const c of live.keys()) takeKept(join(chats, c, "data"), kept, { now }); pruneKept(kept, { now }); }
    for (const [c, l] of [...live]) {
      const wait = code && !l.practice && !passed.has(c) && (l.code || code.image) !== code.version ? Math.min(idleMs, OLD_IDLE_MS) : idleMs;
      if (now() - l.usedAt >= wait && (await asleep(c, l)) && now() - l.usedAt >= wait) await end(c, l);
    }
  }
  /** Does new code start here? One practice service, in a folder of its own that goes with it. */
  if (code) for (const c of readdirSync(chats)) if (c.startsWith("code-try-")) rmSync(join(chats, c), { recursive: true, force: true }); // (one that was cut short)
  if (code) code.onTry(async (use) => {
    const chat = "code-try-" + randomBytes(4).toString("hex");
    const go = async (use) => { const l = begin(chat, use, await openPort()); l.practice = true; if (await l.up) return true; badPorts.add(l.port); await l.gone; return false; };
    try {
      if ((await go(use)) || (await go(use))) return true;
      // (Does the code that works start now? If not either, the machine is too busy to tell.)
      if (await go(code.pick())) return false;
      throw new Error("this machine could start nothing");
    } finally { await drop(chat); }
  });
  /** For /busy: the code the next service gets, the image's own, and what each chat with a service runs now. */
  const codeNow = () => { const running = {}; for (const l of live.values()) if (!l.practice) running[l.code || code.image] = (running[l.code || code.image] || 0) + 1; return { ...code.status(), running }; };
  const sizes = () => { const all = readdirSync(chats).filter((c) => CHAT.test(c)).map((c) => join(chats, c)); if (!all.length) return []; const r = spawnSync("du", ["-xsk", ...all], { encoding: "utf8", timeout: 60_000 }); return String(r.stdout || "").trim().split("\n").filter(Boolean).map((x) => { const [kb, at] = x.split("\t"); return { chat: at.split("/").pop(), bytes: Number(kb) * 1024 }; }).sort((a, b) => b.bytes - a.bytes); };
  const same = (a) => { const x = Buffer.from(String(a || "")), y = Buffer.from(key); return x.length === y.length && timingSafeEqual(x, y); };

  async function handle(req, res) {
    const say = (st, o) => { if (res.headersSent) return res.end(); res.writeHead(st, { "content-type": "application/json", "x-coder-machine": "1" }); res.end(JSON.stringify(o)); };
    try {
      const u = new URL(req.url, "http://coder");
      if (u.pathname === "/health") return say(200, { ok: true });
      if (!same(req.headers["x-coder-key"])) return say(403, { error: "not allowed" });
      const parts = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > BODY_MAX) { say(413, { error: "too large" }); return req.destroy(); } parts.push(c); }
      const body = Buffer.concat(parts), what = req.method + " " + u.pathname;
      if (what === "GET /busy") return say(200, { ...busyOf(await Promise.all([...live.values()].map((l) => ask(l)))), hub: true, walls, limits, box: walls && box, ...(code ? { code: codeNow() } : {}) });
      if (what === "GET /disk") return say(200, { ...diskFree(), chats: sizes() });
      if (what === "POST /drop") { const c = String((JSON.parse(body.toString() || "{}") || {}).chat || ""); if (!CHAT.test(c)) return say(400, { error: "bad chat" }); return say(200, await drop(c)); }
      const at = CHAT_PATH.exec(u.pathname);
      if (!at) return say(404, { error: "not found" });
      const [, chat, path] = at, quiet = quietOf(req.method, u.pathname);
      if (quiet && !live.has(chat)) return say(200, quiet(u));
      if (NEW_JOB.has(req.method + " " + path)) { const d = diskFree(); if (d.free < DISK_LOW) return say(507, { error: "disk", free: d.free, total: d.total }); }
      let got = await serviceOf(chat);
      if (!got.l) return say(got.status, { error: got.error, ...(got.why ? { why: got.why } : {}) });
      let l = got.l;
      try {
        const gone = new AbortController(); res.on("close", () => gone.abort());
        const headers = {};
        for (const k of ["content-type", "accept"]) if (req.headers[k]) headers[k] = req.headers[k];
        const pass = () => fetchFn(l.url + path + u.search, { method: req.method, headers: { ...headers, "x-coder-key": l.key }, body: req.method === "GET" || req.method === "HEAD" ? undefined : body, redirect: "manual", signal: gone.signal });
        let r;
        // (A service that just ended, its end not heard of yet: one that refused the connection read nothing of this, so the next one gets it,
        // once. Cut in the middle, it may have been read: said, never sent twice. 2026-12-25.)
        try { r = await pass().catch(async (e) => {
          let t; const over = await Promise.race([l.gone.then(() => true), new Promise((ok) => { t = setTimeout(ok, 1500, false); })]); clearTimeout(t);
          if (!over || quiet || gone.signal.aborted || !(e && e.cause && e.cause.code === "ECONNREFUSED")) throw e;
          l.inflight--; got = await serviceOf(chat); if (!got.l) { l.inflight++; throw e; }
          l = got.l; return pass();
        }); }
        catch { return quiet ? say(200, quiet(u)) : say(502, { error: "the chat's computer did not answer" }); }
        res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream", "x-coder-machine": "1" });
        if (r.body) for await (const part of r.body) if (!res.write(part)) await new Promise((ok) => { res.once("drain", ok); res.once("close", ok); });
        return res.end();
      } finally { l.inflight--; if (!quiet) l.usedAt = now(); if (kept) takeKept(join(chats, chat, "data"), kept, { now }); }
    } catch (e) { log("a request failed: " + String((e && e.message) || e).slice(0, 200)); return say(500, { error: "the computer had a problem" }); }
  }
  const stop = () => Promise.all([...live].map(([c, l]) => end(c, l, false, 15_000)));
  return { handle, sweep, stop, drop, live, walls };
}

if (import.meta.url === "file://" + process.argv[1]) {
  const key = process.env.CODER_CONTROL_KEY || "";
  if (key.length < 16) { console.error("coder: this machine has no control key"); process.exit(1); }
  const walls = process.env.GLOOPY_PLAIN_COMMANDS !== "1" && canWall();
  const log = (s) => console.log("coder: " + s);
  if (walls) for (const d of ["/data", "/srv", "/tmp"]) mkdirSync(d, { recursive: true });
  const env = { ...process.env }; delete env.CODER_CONTROL_KEY;
  // (Without that sandbox the commands still run as a user without rights, behind the chat's walls.)
  const box = walls ? canBox({ env, at: join(process.env.CODER_DATA || "/data", ".check") }) : { ok: false, why: "" };
  if (box.why) log("no sandbox for the commands: " + box.why);
  // (Beside the image's own start-up, never in /app: image/Dockerfile. A machine without it, or without an address, keeps the image's code.)
  const updates = "/opt/gloopy/code-updates.mjs", site = String(env.CODER_CODE_FROM || "");
  delete env.CODER_CODE_FROM; delete env.CODER_CODE_AT;
  let code = null;
  if (existsSync(updates) && site) try { code = (await import(updates)).codeUpdates({ site, level: MACHINE_LEVEL, log }); } catch (e) { log("this machine keeps its image's code: " + e.message); }
  const hub = makeHub({ key, base: process.env.CODER_DATA || "/data", walls, box: box.ok, env, log, code });
  const srv = http.createServer(hub.handle);
  srv.listen(8080, () => log("the hub listens on 8080, " + (walls ? "each chat behind its own walls" : "each chat as its own user")));
  if (code) code.tick();
  setInterval(() => { hub.sweep().catch((e) => log(e.message)); if (code) code.tick(); }, 30_000).unref();
  let ending = false;
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { if (ending) return; ending = true; hub.stop().finally(() => process.exit(0)); });
  process.on("uncaughtException", (e) => { console.error(e); if (!/^E(CONNRESET|PIPE)/.test(String(e.code || ""))) process.exit(1); });
}
