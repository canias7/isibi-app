// THE SANDBOX'S ENGINE (2026-12-05; Claude Code's sandboxing.md and its open-source engine, @anthropic-ai/sandbox-runtime):
//   EP  the new macOS profile's text, rule by rule against the reference engine's (macOS cannot be run here: the proof on a
//       real Mac is the self-test, `/sandbox test`);
//   EC  the config's defaults, the start-up check, `wrap`'s answers (off, excluded, outside, unavailable, refused);
//   EX  the proxy: a connection to a site not on the list is HELD while someone is asked, then let through or refused;
//   ER  REAL bubblewrap, as root and as a normal user: every Linux behaviour. Skipped, with the reason printed, on a machine
//       where bubblewrap is missing or cannot start (GitHub's Ubuntu runners: no bubblewrap, and AppArmor stops it there);
//   ES  the self-test's 18 lines, on real bubblewrap, against a site on this computer.
// No model call anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, chmodSync, symlinkSync, readdirSync, statSync } from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { createServer as httpServer } from "node:http";
import { connect } from "node:net";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import * as SB from "../container/coder-local-sandbox.mjs";
import { forOtherUser } from "./fixtures/other-user.mjs";
import { runSelfTest, runBuilt, SELFTEST_TOTAL } from "../container/coder-sandbox-selftest.mjs";
import * as RUN from "../container/coder-local.mjs";

const ENGINE = fileURLToPath(new URL("../container/coder-local-sandbox.mjs", import.meta.url));
const SELFTEST = fileURLToPath(new URL("../container/coder-sandbox-selftest.mjs", import.meta.url));
const SOURCE = readFileSync(ENGINE, "utf8");
const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n + "-")));
const which = (name) => { for (const d of String(process.env.PATH || "").split(delimiter).filter(Boolean)) { if (existsSync(join(d, name))) return join(d, name); } return ""; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ── Can real bubblewrap start here? (Asked once; every ER and ES test skips with this reason when it cannot.) ─────────────
const BWRAP = process.platform === "linux" ? which("bwrap") : "";
const REAL = (() => {
  if (process.platform !== "linux") return { ok: false, why: "bubblewrap is Linux's; this is " + process.platform };
  if (!BWRAP) return { ok: false, why: "bubblewrap (bwrap) is not installed here" };
  const r = spawnSync(BWRAP, ["--unshare-user", "--unshare-net", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "true"], { encoding: "utf8", timeout: 10_000 });
  return r.status === 0 ? { ok: true, why: "" } : { ok: false, why: "bubblewrap cannot start here: " + String(r.stderr || (r.error && r.error.message) || "").split("\n")[0] };
})();
const real = (name, fn) => test(name, { skip: REAL.ok ? false : "SKIPPED: " + REAL.why }, fn);
// (A normal user to run as, when this is root and can become one.)
const SETPRIV = which("setpriv");
const AS_USER = REAL.ok && typeof process.getuid === "function" && process.getuid() === 0 && SETPRIV && spawnSync(SETPRIV, ["--reuid", "65534", "--regid", "65534", "--clear-groups", BWRAP, "--unshare-user", "--unshare-net", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "true"], { timeout: 10_000 }).status === 0;

/** A computer: a home, a project in it, and an engine with this config. Open to every user, so a normal user can run in it. */
function computer(cfg = {}, opts = {}) {
  const top = tmp("sbe1205");
  const home = join(top, "home"), proj = join(home, "proj"), other = join(top, "other");
  for (const d of [home, proj, other]) mkdirSync(d, { recursive: true });
  for (const d of [top, home, proj, other]) chmodSync(d, 0o777);
  const state = { cfg: SB.fullConfig({ enabled: true, ...cfg }) };
  const env = { PATH: process.env.PATH, HOME: home, GITHUB_TOKEN: "tok-should-go" };
  const box = SB.makeLocalSandbox({ folder: proj, home, env, cmdEnv: env, config: () => state.cfg, ...opts });
  return { top, home, proj, other, env, box, state, set: (more) => { state.cfg = SB.fullConfig({ ...state.cfg, ...more }); }, done: () => { box.close(); rmSync(top, { recursive: true, force: true }); } };
}
/** One command inside the sandbox, really run: -> { code, out, err, violations }. */
async function inside(c, cmd, o = {}) {
  const w = await c.box.wrap(cmd, { cwd: c.proj, ...o });
  assert.equal(w.sandboxed, true, JSON.stringify(w));
  const r = await runBuilt(w.build(cmd, c.env), { cwd: c.proj, timeoutMs: 30_000 });
  const a = await w.after();
  return { ...r, violations: a.violations, all: r.out + r.err };
}

// ── EP: THE NEW macOS PROFILE ──────────────────────────────────────────────────────────────────────────────────────────
// (The reference engine's fixed rules, copied here from its macos-sandbox-utils.ts, v0.0.83, to be checked against Coder's.)
const REFERENCE_RULES = [
  "(allow process-exec)", "(allow process-fork)", "(allow process-info* (target same-sandbox))", "(allow signal (target same-sandbox))", "(allow mach-priv-task-port (target same-sandbox))",
  "(allow user-preference-read)", "(allow ipc-posix-shm)", "(allow ipc-posix-sem)", "(allow iokit-get-properties)",
  "(allow system-socket (require-all (socket-domain AF_SYSTEM) (socket-protocol 2)))", "(allow distributed-notification-post)",
  '(allow mach-lookup (global-name "com.apple.SecurityServer"))',
  '(allow file-ioctl (literal "/dev/null"))', '(allow file-ioctl (literal "/dev/zero"))', '(allow file-ioctl (literal "/dev/random"))', '(allow file-ioctl (literal "/dev/urandom"))', '(allow file-ioctl (literal "/dev/dtracehelper"))', '(allow file-ioctl (literal "/dev/tty"))',
  '  (iokit-registry-entry-class "IOSurfaceRootUserClient")', '  (iokit-registry-entry-class "RootDomainUserClient")', '  (iokit-user-client-class "IOSurfaceSendRight")',
  '  (sysctl-name "kern.tcsm_enable")', "    (vnode-type CHARACTER-DEVICE)",
];
const REFERENCE_MACH = ["com.apple.audio.systemsoundserver", "com.apple.distributed_notifications@Uv3", "com.apple.FontObjectsServer", "com.apple.fonts", "com.apple.logd", "com.apple.lsd.mapdb", "com.apple.PowerManagement.control", "com.apple.system.logger", "com.apple.system.notification_center", "com.apple.system.opendirectoryd.libinfo", "com.apple.system.opendirectoryd.membership", "com.apple.bsd.dirhelper", "com.apple.securityd.xpc", "com.apple.coreservices.launchservicesd"];
const REFERENCE_SYSCTL = ["hw.activecpu", "hw.busfrequency_compat", "hw.byteorder", "hw.cacheconfig", "hw.cachelinesize_compat", "hw.cpufamily", "hw.cpufrequency", "hw.cpufrequency_compat", "hw.cputype", "hw.l1dcachesize_compat", "hw.l1icachesize_compat", "hw.l2cachesize_compat", "hw.l3cachesize_compat", "hw.logicalcpu", "hw.logicalcpu_max", "hw.machine", "hw.memsize", "hw.ncpu", "hw.nperflevels", "hw.packages", "hw.pagesize_compat", "hw.pagesize", "hw.physicalcpu", "hw.physicalcpu_max", "hw.tbfrequency_compat", "hw.vectorunit", "kern.argmax", "kern.bootargs", "kern.hostname", "kern.maxfiles", "kern.maxfilesperproc", "kern.maxproc", "kern.ngroups", "kern.osproductversion", "kern.osrelease", "kern.ostype", "kern.osvariant_status", "kern.osversion", "kern.secure_kernel", "kern.tcsm_available", "kern.tcsm_enable", "kern.usrstack64", "kern.version", "kern.willshutdown", "machdep.cpu.brand_string", "machdep.ptrauth_enabled", "security.mac.lockdown_mode_state", "sysctl.proc_cputype", "vm.loadavg"];
const REFERENCE_SYSCTL_PREFIX = ["hw.optional.arm", "hw.optional.arm.", "hw.optional.armv8_", "hw.perflevel", "kern.proc.all", "kern.proc.pgrp.", "kern.proc.pid.", "machdep.cpu.", "net.routetable."];
const MAC = { folder: "/Users/ana/proj", home: "/Users/ana", tmp: "/private/var/folders/x/T/coder-sandbox-501" };
const strict = (cfg = {}, o = {}) => SB.seatbeltProfileStrict(SB.fullConfig({ enabled: true, ...cfg }), { ...MAC, tag: "CODERSBX_t1_END_x_CSBX", ...o });
/** Every bracket closed, outside strings and comments: a profile that is not is refused whole by sandbox-exec. */
function balanced(profile) {
  let depth = 0;
  for (const line of profile.split("\n")) {
    let inStr = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inStr) { if (ch === "\\") i++; else if (ch === '"') inStr = false; continue; }
      if (ch === ";") break;
      if (ch === '"') inStr = true; else if (ch === "(") depth++; else if (ch === ")") { depth--; if (depth < 0) return false; }
    }
    if (inStr) return false;
  }
  return depth === 0;
}

test("EP1 the new profile denies by default and carries every fixed rule of the reference engine; nothing else is allowed wholesale", () => {
  const p = strict();
  assert.match(p, /^\(version 1\)\n\(deny default \(with message "CODERSBX_t1_END_x_CSBX"\)\)\n/, "the reference engine's first two lines");
  assert.equal(p.includes("(allow default)"), false);
  for (const r of REFERENCE_RULES) assert.ok(p.split("\n").includes(r), "missing: " + r);
  for (const m of REFERENCE_MACH) assert.ok(p.includes('  (global-name "' + m + '")'), "mach service " + m);
  for (const s of REFERENCE_SYSCTL) assert.ok(p.includes('  (sysctl-name "' + s + '")'), "sysctl " + s);
  for (const s of REFERENCE_SYSCTL_PREFIX) assert.ok(p.includes('  (sysctl-name-prefix "' + s + '")'), "sysctl prefix " + s);
  assert.equal((p.match(/\(sysctl-name "/g) || []).length, REFERENCE_SYSCTL.length + 1, "no sysctl beyond the reference's (and the one it may write)");
  assert.equal((p.match(/global-name "/g) || []).length, REFERENCE_MACH.length + 1, "no Mach service beyond the reference's");
  assert.equal(/\(allow (network\*|mach-lookup|sysctl-read|process\*|file\*|iokit-open|appleevent-send|lsopen)\)/.test(p), false, "no wholesale allow");
  assert.ok(balanced(p), "every bracket is closed");
  assert.match(SOURCE, /Licensed under the Apache License, Version 2\.0/, "the reference engine's licence notice is kept with the copied rules");
  assert.match(SOURCE, /@anthropic-ai\/sandbox-runtime v0\.0\.83/);
});

test("EP2 Apple Events, extra Mach services and the trust service only when their settings allow", () => {
  const p = strict();
  assert.equal(p.includes("appleevent-send"), false, "\"The sandbox blocks Apple Events by default\"");
  assert.equal(p.includes("lsopen"), false);
  assert.equal(p.includes("com.apple.trustd.agent"), false);
  const open = strict({ allowAppleEvents: true, weakerNetwork: true, allowMachLookup: ["com.example.one", "com.example.group.*"] });
  for (const r of ["(allow appleevent-send)", '(allow mach-lookup (global-name "com.apple.coreservices.appleevents"))', "(allow lsopen)", '(allow mach-lookup (global-name "com.apple.CoreServices.coreservicesd"))', '(allow mach-lookup (global-name "com.apple.coreservices.quarantine-resolver"))', '(allow mach-lookup (global-name "com.apple.trustd.agent"))', '(allow mach-lookup (global-name "com.example.one"))', '(allow mach-lookup (global-name-prefix "com.example.group."))']) assert.ok(open.includes(r), r);
  assert.ok(balanced(open));
});

test("EP3 network: nothing without a proxy; with one, only its socket and the bridge's few loopback ports; no name lookups", () => {
  const none = strict();
  assert.equal(/network-(outbound|bind|inbound)/.test(none), false, "no proxy: no network rule at all, so no route out");
  assert.equal(none.includes("mDNSResponder"), false, "no name lookups: `curl --noproxy '*'` fails with Could not resolve host");
  const p = strict({}, { socket: "/private/var/folders/x/T/coder-sandbox-501/p/p-1-abc.s", ports: [50001, 50002, 50003] });
  assert.ok(p.includes("(allow system-socket (socket-domain AF_UNIX))"));
  assert.ok(p.includes('(allow network-outbound (remote unix-socket (subpath "/private/var/folders/x/T/coder-sandbox-501/p/p-1-abc.s")))'));
  for (const port of [50001, 50002, 50003]) for (const r of ['(allow network-bind (local ip "localhost:' + port + '"))', '(allow network-inbound (local ip "localhost:' + port + '"))', '(allow network-outbound (remote ip "localhost:' + port + '"))']) assert.ok(p.includes(r), r);
  assert.equal(p.includes("localhost:*"), false, "the rest of localhost stays closed (the first profile opened all of it)");
  assert.equal(p.includes("mDNSResponder"), false);
  assert.equal((p.match(/network-outbound/g) || []).length, 4, "the socket and three ports, nothing more");
  // allowLocalBinding, as the reference engine writes it.
  const local = strict({ allowLocalBinding: true });
  for (const r of ['(allow network-bind (local ip "*:*"))', '(allow network-inbound (local ip "*:*"))', '(allow network-outbound (remote ip "localhost:*"))']) assert.ok(local.includes(r), r);
  // Unix sockets: named ones, or all.
  const named = strict({ allowUnixSockets: ["/var/run/docker.sock"] });
  assert.ok(named.includes('(allow network-bind (local unix-socket (subpath "/var/run/docker.sock")))') && named.includes('(allow network-outbound (remote unix-socket (subpath "/var/run/docker.sock")))'));
  const all = strict({ allowAllUnixSockets: true });
  assert.ok(all.includes('(allow network-outbound (remote unix-socket (path-regex #"^/")))') && all.includes('(allow network-bind (local unix-socket (path-regex #"^/")))'));
  for (const x of [p, local, named, all]) assert.ok(balanced(x));
});

test("EP4 files: reads open but for denyRead (a narrower allowRead re-opens); writes only to the writable folders; protected paths stay denied and cannot be moved", () => {
  const p = strict({ dirs: ["/Users/ana/added"], allowWrite: ["/Users/ana/.kube"], denyWrite: ["/Users/ana/proj/secret"], denyRead: ["/Users/ana", "/Users/ana/proj/.env"], allowRead: ["/Users/ana/proj"] });
  const L = p.split("\n");
  const at = (s) => { const i = L.findIndex((l) => l.includes(s)); assert.ok(i >= 0, "missing: " + s); return i; };
  assert.ok(L.includes("(allow file-read*)"));
  // "the rule with the narrower path applies": deny the home, re-allow the project, deny the .env inside it, in that order.
  const d1 = L.findIndex((l, i) => l === "(deny file-read*" && L[i + 1] === '  (subpath "/Users/ana")');
  const a1 = L.findIndex((l, i) => l === "(allow file-read*" && L[i + 1] === '  (subpath "/Users/ana/proj")');
  const d2 = L.findIndex((l, i) => l === "(deny file-read*" && L[i + 1] === '  (subpath "/Users/ana/proj/.env")');
  assert.ok(d1 > 0 && a1 > d1 && d2 > a1, "wider deny, then the narrower allow, then the narrowest deny");
  assert.ok(L.includes("(allow file-read-metadata") && L.includes("  (vnode-type DIRECTORY))"), "a path inside a denied region can still be walked to");
  // Writes.
  const w = at("(allow file-write*");
  const allowed = L.slice(w + 1, L.indexOf(")", w) < 0 ? undefined : L.findIndex((l, i) => i > w && /\)$/.test(l) && !l.startsWith("  (subpath") && !l.startsWith("  (regex")) + 1).join("\n");
  for (const d of ["/Users/ana/proj", MAC.tmp, "/Users/ana/added", "/Users/ana/.kube", "/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty", "/dev/dtracehelper", "/dev/autofs_nowait"]) assert.ok(allowed.includes('(subpath "' + d + '")'), "writable: " + d);
  assert.equal(allowed.includes('"/Users/ana")'), false, "the home folder is not writable");
  const deny = L.findIndex((l) => l === "(deny file-write*");
  assert.ok(deny > w, "the denies come after the allows, so \"the protection still applies\" under an allowWrite");
  const denied = L.slice(deny, deny + 400).join("\n");
  for (const d of ["/Users/ana/proj/.coder/settings.json", "/Users/ana/proj/.coder/settings.local.json", "/Users/ana/proj/.coder/skills", "/Users/ana/proj/.coder/hooks", "/Users/ana/proj/.mcp.json", "/Users/ana/.coder/settings.json", "/Users/ana/proj/.zshrc", "/Users/ana/proj/.bashrc", "/Users/ana/proj/.gitconfig", "/Users/ana/proj/.vscode", "/Users/ana/proj/.idea", "/Users/ana/proj/.git/hooks", "/Users/ana/proj/.git/config", "/Users/ana/.coder", "/Users/ana/.coder.json", "/Users/ana/.coder", "/Users/ana/proj/secret"]) assert.ok(denied.includes('(subpath "' + d + '")'), "write-denied: " + d);
  // The reference engine's names anywhere beneath the folder (its DANGEROUS_FILES and directories, .git's hooks and config).
  for (const n of [".gitconfig", ".gitmodules", ".bashrc", ".bash_profile", ".zshrc", ".zprofile", ".profile", ".ripgreprc", ".mcp.json", ".vscode", ".idea", ".coder/commands", ".coder/agents", ".git/hooks", ".git/config"]) {
    const rx = "^/Users/ana/proj/(.*/)?" + n.replace(/[.]/g, "\\.") + "(/.*)?$";
    assert.ok(denied.includes("(regex " + JSON.stringify(rx) + ")"), "beneath the folder: " + n);
    assert.ok(new RegExp(rx).test("/Users/ana/proj/pkg/deep/" + n) && new RegExp(rx).test("/Users/ana/proj/" + n + "/x") && !new RegExp(rx).test("/Users/ana/other/" + n));
  }
  // "Block file movement to prevent bypass via mv/rename": the denied paths, the folder itself and what is above them.
  const mv = L.findIndex((l, i) => i > deny && l === "(deny file-write-unlink file-write-create");
  assert.ok(mv > deny);
  const moved = L.slice(mv, mv + 400).join("\n");
  for (const d of ['(subpath "/Users/ana/proj/.git/hooks")', '(literal "/Users/ana/proj/.git")', '(literal "/Users/ana/proj")', '(literal "/Users/ana")', '(literal "/Users/ana/proj/.coder")']) assert.ok(moved.includes(d), d);
  // A read-denied path inside a writable folder stays where it is.
  const last = L.slice(L.lastIndexOf("(deny file-write-unlink")).join("\n");
  assert.ok(last.includes('(subpath "/Users/ana/proj/.env")'));
  assert.ok(p.includes('(with message "CODERSBX_t1_END_x_CSBX"))'), "each deny carries the run's tag, to find it in the log");
  assert.ok(balanced(p));
});

test("EP5 filesystem.disabled keeps the network rules; wildcards become regular expressions as the reference engine compiles them", () => {
  const off = strict({ fsDisabled: true, denyRead: ["/Users/ana/.ssh"] });
  assert.ok(off.split("\n").includes("(allow file-write*)") && off.split("\n").includes("(allow file-read*)"));
  assert.equal(off.includes("deny file-read"), false, "\"skip filesystem isolation entirely while keeping network isolation\"");
  assert.equal(/network-outbound/.test(off), false);
  assert.equal(SB.globToRegex("/a/*.ts"), "^/a/[^/]*\\.ts$");
  assert.equal(SB.globToRegex("/src/**/*.ts"), "^/src/(.*/)?[^/]*\\.ts$");
  assert.equal(SB.globToRegex("/a/file?.txt"), "^/a/file[^/]\\.txt$");
  assert.equal(SB.globToRegex("/a/file[0-9].txt"), "^/a/file[0-9]\\.txt$");
  assert.equal(SB.globToRegex("/a/[b"), "^/a/\\[b$", "a bracket that closes nothing is text");
  assert.equal(SB.denyGlobRegex("/home/**/.env"), "^/home/(.*/)?\\.env(/.*)?$", "a deny covers what is beneath each match");
  assert.equal(SB.denyGlobRegex("/home/secrets/**"), "^/home/secrets(/.*)?$");
  const g = strict({ denyRead: [{ glob: "/Users/ana/**/.env" }], allowRead: ["/Users/ana"], denyWrite: [{ glob: "/Users/ana/proj/*.pem" }], allowWrite: [{ glob: "/Users/ana/out-*" }] });
  assert.ok(g.includes('(regex "^/Users/ana/(.*/)?\\\\.env(/.*)?$")'), "\"A wildcard deny holds inside a wider allow\"");
  assert.ok(g.includes('(regex "^/Users/ana/proj/[^/]*\\\\.pem(/.*)?$")') && g.includes('(regex "^/Users/ana/out-[^/]*$")'));
  assert.ok(g.lastIndexOf(".env") > g.indexOf('(subpath "/Users/ana")'));
  assert.ok(balanced(g) && balanced(off));
});

test("EP6 the first profile stays the one in use until the Mac self-test passes; the new one by a switch; the bridge gets the profile's ports", async () => {
  assert.equal(SB.MAC_PROFILE_DEFAULT, "legacy", "the switch-over is this one word, after the owner's Mac passes /sandbox test");
  const mk = (o = {}, env = {}) => SB.makeLocalSandbox({ folder: "/Users/ana/proj", home: "/Users/ana", platform: "darwin", env: { PATH: "/bin", ...env }, config: () => SB.fullConfig({ enabled: true, allowedDomains: ["example.com"] }), exists: (p) => p === "/usr/bin/sandbox-exec", ...o });
  const old = mk();
  try {
    const w = await old.wrap("echo hi", { shell: "/bin/zsh" });
    const b = w.build("echo hi", { PATH: "/bin" });
    assert.equal(b.file, "/usr/bin/sandbox-exec");
    assert.match(b.args[1], /^\(version 1\)\n\(allow default\)/);
    assert.equal(b.args[2], "/bin/zsh");
  } finally { old.close(); }
  for (const box of [mk({ macProfile: "strict", spawnFn: () => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.kill = () => {}; return p; } }), mk({ spawnFn: () => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.kill = () => {}; return p; } }, { CODER_SANDBOX_MAC_PROFILE: "strict" })]) {
    try {
      const w = await box.wrap("echo hi", { shell: "/bin/zsh" });
      const b = w.build("echo hi", { PATH: "/bin" });
      assert.match(b.args[1], /^\(version 1\)\n\(deny default \(with message "CODERSBX_[a-z0-9]+_END_[a-z0-9]+_CSBX"\)\)/);
      const ports = [...b.args[1].matchAll(/network-bind \(local ip "localhost:(\d+)"\)/g)].map((m) => m[1]);
      assert.equal(ports.length, 3);
      for (const p of ports) assert.ok(Number(p) >= 49152 && Number(p) < 65536);
      assert.ok(b.args[4].includes(" " + ports.join(" ") + " >"), "the bridge is told the same ports the profile opens");
      assert.equal(/ALL_PROXY|all_proxy/.test(b.args[4]), false, "ALL_PROXY is not pointed at an HTTP-only bridge");
      assert.match(b.args[4], /HTTPS_PROXY="http:\/\/127\.0\.0\.1:\$__port"/);
      assert.ok(balanced(b.args[1]));
    } finally { box.close(); }
  }
});

test("EP7 macOS: what the sandbox refused is read from the system's log by the run's tag, less the usual noise and ignoreViolations", async () => {
  let proc = null;
  const spawnFn = (file, args) => { proc = new EventEmitter(); proc.stdout = new EventEmitter(); proc.kill = () => { proc.killed = true; }; proc.file = file; proc.args = args; return proc; };
  const box = SB.makeLocalSandbox({ folder: "/Users/ana/proj", home: "/Users/ana", platform: "darwin", env: { PATH: "/bin" }, macProfile: "strict", spawnFn, exists: (p) => p === "/usr/bin/sandbox-exec", config: () => SB.fullConfig({ enabled: true, ignoreViolations: { "*": ["/private/quiet"], "npm ": ["/Users/ana/.npmrc"] } }) });
  try {
    const w = await box.wrap("npm test");
    const b = w.build("npm test", { PATH: "/bin" });
    const tag = /with message "(CODERSBX_[a-z0-9]+_END_[a-z0-9]+_CSBX)"/.exec(b.args[1])[1];
    assert.equal(proc.file, "/usr/bin/log");
    assert.deepEqual(proc.args.slice(0, 2), ["stream", "--predicate"]);
    assert.ok(proc.args[2].includes(tag.slice(tag.indexOf("_END") + 4)), "the log is filtered to this engine's own tags");
    const line = (what) => "2026-12-05 10:00:00.000 E  kernel[0:1] (Sandbox) Sandbox: touch(99) deny(1) " + what + "\n" + tag + "\n";
    proc.stdout.emit("data", Buffer.from(line("file-write-create /Users/ana/nope")));
    proc.stdout.emit("data", Buffer.from(line("network-outbound /private/var/run/mDNSResponder")));
    proc.stdout.emit("data", Buffer.from(line("file-write-create /private/quiet/x")));
    proc.stdout.emit("data", Buffer.from(line("file-read-data /Users/ana/.npmrc")));
    proc.stdout.emit("data", Buffer.from("Sandbox: other(1) deny(1) file-write-create /x\nCODERSBX_zzz_END_other_CSBX\n"));
    const a = await w.after();
    assert.deepEqual(a.violations, ["Sandbox: touch(99) deny(1) file-write-create /Users/ana/nope"]);
    assert.deepEqual((await w.after()).violations, [], "told once");
  } finally { box.close(); }
  assert.equal(proc.killed, true, "the log reader ends with the engine");
  assert.equal(SB.violationIgnored("deny file-read /a/b", "git status", { "git ": ["/a/b"] }), true);
  assert.equal(SB.violationIgnored("deny file-read /a/b", "ls", { "git ": ["/a/b"] }), false);
});

// ── EC: CONFIG, CHECK, WRAP ────────────────────────────────────────────────────────────────────────────────────────────
test("EC1 the config: every key of the contract with its default; the chat's own added folders are writable folders", () => {
  const c = SB.fullConfig({ enabled: true, dirs: ["/a"] }, ["/b", "relative", "/a"]);
  assert.deepEqual({ autoAllow: c.autoAllow, allowUnsandboxed: c.allowUnsandboxed, strictAllowlist: c.strictAllowlist, allowLocalBinding: c.allowLocalBinding, allowAllUnixSockets: c.allowAllUnixSockets, weakerNested: c.weakerNested, weakerNetwork: c.weakerNetwork, allowAppleEvents: c.allowAppleEvents, allowNestedUserns: c.allowNestedUserns }, { autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, allowLocalBinding: false, allowAllUnixSockets: false, weakerNested: false, weakerNetwork: false, allowAppleEvents: false, allowNestedUserns: false });
  assert.deepEqual([c.ignoreViolations, c.allowUnixSockets, c.allowMachLookup, c.sources, c.ignored, c.problems], [{}, [], [], {}, [], []]);
  assert.deepEqual(c.dirs, ["/a", "/b"]);
  assert.deepEqual(SB.writableOf(c, "/proj", "/tmp/t"), ["/proj", "/tmp/t", "/a", "/b"]);
  // Through the engine: `extraDirs` (the chat's folders) and `wrap`'s `dirs` (one added during the chat).
  const seenDirs = [];
  const box = SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "darwin", env: { PATH: "/bin" }, exists: (p) => p === "/usr/bin/sandbox-exec", extraDirs: () => ["/chat/added"], config: (o) => { seenDirs.push(o.extraDirs); return { enabled: true }; } });
  assert.deepEqual(box.status().cfg.dirs, ["/chat/added"], "added even when the settings reader does not join them itself");
  assert.deepEqual(seenDirs[0], ["/chat/added"], "and the settings reader is handed them (the contract's sandboxConfig({ extraDirs }))");
  return box.wrap("ls", { dirs: ["/later/added"] }).then((w) => {
    const prof = w.build("ls", { PATH: "/bin" }).args[1];
    assert.ok(prof.includes('(subpath "/chat/added")') && prof.includes('(subpath "/later/added")'));
    box.close();
  });
});

test("EC2 the start-up check really starts the engine once: what is missing, Ubuntu's AppArmor sentence, WSL1, a refused profile", () => {
  const calls = [];
  const mk = (probe, o = {}) => SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "linux", env: { PATH: "/usr/bin" }, exists: (p) => p === "/usr/bin/bwrap", config: () => SB.fullConfig({ enabled: true }), probe: (f, a) => { calls.push([f, ...a]); return probe(f, a); }, osRelease: () => "6.8.0-generic", appArmor: () => false, ...o });
  const ok = mk((f, a) => (a[0] === "--help" ? { status: 0, stdout: "  --disable-userns  Disable further use", stderr: "" } : { status: 0, stdout: "", stderr: "" }));
  const r = ok.check();
  assert.deepEqual({ ok: r.ok, kind: r.kind, why: r.why, deps: r.deps }, { ok: true, kind: "bwrap", why: "", deps: [{ name: "bubblewrap", found: true, needed: true }] });
  const started = calls.find((c) => c[1] !== "--help");
  assert.deepEqual(started, ["/usr/bin/bwrap", "--die-with-parent", "--unshare-net", "--unshare-pid", "--new-session", "--unshare-user", "--disable-userns", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--", "true"], "bubblewrap is run, with the same namespaces a command gets");
  const n = calls.length; ok.check();
  assert.equal(calls.length, n, "once: the answer is kept");
  // Missing.
  const none = SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "linux", env: { PATH: "/none" }, exists: () => false, config: () => SB.fullConfig({ enabled: true }) }).check();
  assert.deepEqual(none, { ok: false, kind: null, why: "bubblewrap (bwrap) is not installed", deps: [{ name: "bubblewrap", found: false, needed: true }] });
  assert.deepEqual(SB.makeLocalSandbox({ folder: "/proj", home: "/h", platform: "win32", env: {}, config: () => SB.fullConfig({ enabled: true }) }).check(), { ok: false, kind: null, why: "the sandbox does not run on Windows", deps: [] });
  // Ubuntu's restriction: the docs' own sentence.
  const fail = (f, a) => (a[0] === "--help" ? { status: 0, stdout: "--disable-userns", stderr: "" } : { status: 1, stdout: "", stderr: "bwrap: setting up uid map: Permission denied\n" });
  assert.equal(mk(fail, { appArmor: () => true }).check().why, "Ubuntu's AppArmor restriction on user namespaces stops bubblewrap here");
  assert.equal(mk(fail).check().why, "bubblewrap could not start: bwrap: setting up uid map: Permission denied");
  assert.equal(mk(fail, { osRelease: () => "4.4.0-19041-Microsoft" }).check().why, "Sandboxing needs WSL2");
  assert.equal(mk((f, a) => ({ status: 0, stdout: "", stderr: "" }), { osRelease: () => "5.15.167.4-microsoft-standard-WSL2" }).check().ok, true, "WSL2 is Linux");
  // An older bubblewrap without --disable-userns still starts (the reference engine does the same, and says so in its log).
  calls.length = 0;
  assert.equal(mk(() => ({ status: 0, stdout: "old help", stderr: "" })).check().ok, true);
  assert.equal(calls.find((c) => c[1] !== "--help").includes("--disable-userns"), false);
  // macOS: sandbox-exec is tried, and then the new profile itself (a profile with a mistake refuses every command).
  const mac = (probe, o = {}) => SB.makeLocalSandbox({ folder: "/Users/ana/proj", home: "/Users/ana", platform: "darwin", env: { PATH: "/bin" }, exists: (p) => p === "/usr/bin/sandbox-exec", config: () => SB.fullConfig({ enabled: true }), probe, ...o });
  assert.equal(mac(() => ({ status: 71, stdout: "", stderr: "sandbox-exec: sandbox_apply: Operation not permitted\n" })).check().why, "sandbox-exec could not start: sandbox-exec: sandbox_apply: Operation not permitted");
  let n2 = 0;
  const bad = mac((f, a) => { n2++; return /deny default/.test(a[1]) ? { status: 65, stdout: "", stderr: "sandbox-exec: profile:12: unbound variable: nope\n" } : { status: 0, stdout: "", stderr: "" }; }, { macProfile: "strict" }).check();
  assert.equal(bad.ok, false); assert.equal(n2, 2);
  assert.equal(bad.why, "the sandbox's profile was refused: sandbox-exec: profile:12: unbound variable: nope");
  assert.equal(mac(() => ({ status: 0, stdout: "", stderr: "" }), { macProfile: "strict" }).check().ok, true);
});

test("EC3 wrap's answers: off, excluded, outside (refused in strict mode), unavailable (refused when the sandbox is required)", async () => {
  const mk = (cfg, o = {}) => SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "linux", env: { PATH: "/usr/bin" }, exists: (p) => p === "/usr/bin/bwrap", config: () => SB.fullConfig(cfg), probe: () => ({ status: 0, stdout: "--disable-userns", stderr: "" }), osRelease: () => "", appArmor: () => false, ...o });
  assert.deepEqual(await mk({}).wrap("ls"), { sandboxed: false, why: "off", detail: "" });
  assert.deepEqual(await mk({}).wrap("ls", { outside: true }), { sandboxed: false, why: "off", detail: "" });
  const ex = await mk({ enabled: true, excludedCommands: ["docker *"] }).wrap("docker ps");
  assert.equal(ex.sandboxed, false); assert.equal(ex.why, "excluded");
  // (The exclusion check is the runner's to give: the contract's excludedCall.)
  const asked = [];
  const own = await mk({ enabled: true, excludedCommands: ["docker *"] }, { excludedCall: (c, p) => { asked.push([c, p]); return false; } }).wrap("docker ps");
  assert.equal(own.sandboxed, true); assert.deepEqual(asked, [["docker ps", ["docker *"]]]);
  assert.deepEqual(await mk({ enabled: true }).wrap("ls", { outside: true }), { sandboxed: false, why: "outside", detail: "" });
  const strictMode = await mk({ enabled: true, allowUnsandboxed: false }).wrap("ls", { outside: true });
  assert.match(strictMode.refused, /Strict sandbox mode is on[^]*not started/);
  const inSb = await mk({ enabled: true }).wrap("ls");
  assert.equal(inSb.sandboxed, true); assert.equal(inSb.kind, "bwrap"); assert.equal(typeof inSb.build, "function"); assert.equal(typeof inSb.after, "function");
  // Cannot start.
  const down = { probe: (f, a) => (a[0] === "--help" ? { status: 0, stdout: "", stderr: "" } : { status: 1, stdout: "", stderr: "bwrap: No permissions to create new namespace\n" }) };
  const un = await mk({ enabled: true }, down).wrap("ls");
  assert.equal(un.sandboxed, false); assert.equal(un.why, "unavailable"); assert.match(un.detail, /bubblewrap could not start: bwrap: No permissions/);
  const req = await mk({ enabled: true, failIfUnavailable: true }, down).wrap("ls");
  assert.match(req.refused, /^Sandbox is required \(sandbox\.failIfUnavailable\) but failed to initialize: bubblewrap could not start[^]*The command was not started\.$/);
  assert.match((await mk({ enabled: true, failIfUnavailable: true }, down).wrap("ls", { outside: true })).refused, /^Sandbox is required/, "\"Claude Code ignores the dangerouslyDisableSandbox parameter\"");
  assert.equal((await mk({ enabled: true, failIfUnavailable: true, excludedCommands: ["ls"] }, down).wrap("ls")).why, "excluded", "\"Excluded commands ... keep running outside the sandbox\"");
});

test("EC4 bubblewrap's arguments: user namespaces closed unless allowed; mounts in order, so a project inside a read-denied home stays readable and writable", () => {
  const on = (p) => ["/home/ana", "/home/ana/proj", "/tmp/t", "/home/ana/proj/.env", "/home/ana/proj/.coder", "/home/ana/proj/.coder/settings.json", "/home/ana/.coder", "/home/ana/.ssh"].includes(p);
  const isDir = (p) => !p.endsWith(".env") && !p.endsWith(".json");
  const o = { folder: "/home/ana/proj", home: "/home/ana", tmp: "/tmp/t", exists: on, isDir, emptyDir: "/held/empty" };
  const plan = SB.bwrapPlan(SB.fullConfig({ denyRead: ["/home/ana", "/home/ana/proj/.env"], allowRead: ["/home/ana/proj", "/home/ana/proj/.coder"] }), o);
  const s = plan.args.join(" ");
  assert.ok(s.startsWith("--die-with-parent --unshare-net --unshare-pid --new-session --unshare-user --disable-userns --ro-bind / / --dev /dev --proc /proc "), s.slice(0, 160));
  const i = (x) => { const k = s.indexOf(x); assert.ok(k >= 0, "missing: " + x); return k; };
  assert.ok(i("--tmpfs /home/ana ") < i("--bind /home/ana/proj /home/ana/proj"), "the home is hidden first, then the project bound back in, writable");
  assert.equal(s.includes("--ro-bind /home/ana/proj /home/ana/proj"), false, "an allowRead of the project does not make it read-only");
  assert.ok(i("--bind /home/ana/proj /home/ana/proj") < i("--ro-bind /home/ana/proj/.coder/settings.json /home/ana/proj/.coder/settings.json"), "protected paths after the folder they are in");
  assert.ok(i("--bind /home/ana/proj /home/ana/proj") < i("--ro-bind /dev/null /home/ana/proj/.env"), "the narrower deny holds inside the allow");
  assert.ok(s.includes("--bind /home/ana/proj/.coder /home/ana/proj/.coder") && i("--bind /home/ana/proj/.coder /home/ana/proj/.coder") < i("--ro-bind /home/ana/proj/.coder/settings.json"), "an allowRead inside the project is bound before the protected file in it");
  // Placeholders for what does not exist yet, inside the writable folder only.
  const held = Object.fromEntries(plan.held.map((h) => [h.dest, h.kind]));
  assert.equal(held["/home/ana/proj/.bashrc"], "file"); assert.equal(held["/home/ana/proj/.mcp.json"], "file");
  assert.equal(held["/home/ana/proj/.vscode"], "dir"); assert.equal(held["/home/ana/proj/.coder/skills"], "dir");
  assert.equal(held["/home/ana/proj/.coder/settings.local.json"], "file");
  assert.ok(s.includes("--ro-bind /dev/null /home/ana/proj/.bashrc") && s.includes("--ro-bind /held/empty /home/ana/proj/.vscode"));
  assert.equal(Object.keys(held).some((d) => !d.startsWith("/home/ana/proj/")), false, "none outside the writable folder: /home/ana/.mcp.json is read-only there already");
  assert.equal(Object.keys(held).some((d) => d.includes("/.git/")), false, "as the reference engine: .git's hooks and config only where .git is a folder");
  // A folder that is missing with protected files under it: one empty read-only folder at the first missing part.
  const noClaude = SB.bwrapPlan(SB.fullConfig({}), { ...o, exists: (p) => on(p) && !p.includes("/proj/.coder") });
  assert.deepEqual(noClaude.held.filter((h) => h.dest.includes(".coder")), [{ dest: "/home/ana/proj/.coder", kind: "dir" }]);
  // .git a folder: its hooks are held.
  const git = SB.bwrapPlan(SB.fullConfig({}), { ...o, exists: (p) => on(p) || p === "/home/ana/proj/.git" });
  assert.deepEqual(git.held.filter((h) => h.dest.includes(".git/")).map((h) => h.dest + ":" + h.kind), ["/home/ana/proj/.git/hooks:dir", "/home/ana/proj/.git/config:file"]);
  // The switches.
  assert.equal(SB.bwrapArgs(SB.fullConfig({ allowNestedUserns: true }), o).includes("--disable-userns"), false);
  assert.ok(SB.bwrapArgs(SB.fullConfig({ allowNestedUserns: true }), o).includes("--unshare-user"));
  const weak = SB.bwrapArgs(SB.fullConfig({ weakerNested: true }), o).join(" ");
  assert.ok(weak.includes("--bind /proc /proc") && !weak.includes("--proc /proc") && !weak.includes("--disable-userns"), "enableWeakerNestedSandbox: \"bind-mounts the container's existing /proc\"");
  const off = SB.bwrapPlan(SB.fullConfig({ fsDisabled: true }), o);
  assert.ok(off.args.join(" ").includes("--unshare-net") && off.args.join(" ").includes("--bind / /")); assert.deepEqual(off.held, []);
  // A wildcard entry is a macOS thing: on Linux it is passed over, not read as a path.
  assert.doesNotThrow(() => SB.bwrapPlan(SB.fullConfig({ denyRead: [{ glob: "/home/**/.env" }], denyWrite: [{ glob: "/x/*" }] }), o));
});

test("EC5 a local chat's runner hands its added folders to the engine, so they are writable inside the sandbox", async () => {
  const top = tmp("sbec5"), home = join(top, "home"), proj = join(top, "proj"), added = join(top, "added");
  for (const d of [join(home, ".coder"), proj, added]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ sandbox: { enabled: true } }));
  const r = await RUN.makeLocalRunner({ folder: proj, extra: [added, join(top, "not-there")], send: async () => ({ message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }), home, login: { PATH: "/usr/bin:/bin" }, env: { PATH: "/usr/bin:/bin", HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  try {
    const st = r.sandbox.status();
    assert.equal(st.enabled, true);
    assert.deepEqual(st.cfg.dirs, [added], "the folder that exists, by its real path");
    assert.ok(SB.writableOf(st.cfg, proj, "/tmp/t").includes(added));
  } finally { r.close(); rmSync(top, { recursive: true, force: true }); }
});

// ── EX: THE PROXY HOLDS A CONNECTION ───────────────────────────────────────────────────────────────────────────────────
async function site() {
  const hits = [];
  const srv = httpServer((q, s) => { hits.push(q.url); s.end("hello from " + q.url); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { port: srv.address().port, hits, close: () => new Promise((ok) => srv.close(ok)) };
}
/** One request through the proxy's socket: -> { text, ms } once the proxy answers. */
const through = (socket, head, waitMs = 4000) => new Promise((ok) => {
  const t0 = Date.now(), s = connect(socket); let out = "";
  const end = () => { clearTimeout(timer); ok({ text: out, ms: Date.now() - t0 }); };
  const timer = setTimeout(() => { s.destroy(); end(); }, waitMs);
  s.on("data", (d) => { out += d; if (/^HTTP\/1\.1 403/.test(out) || /hello from/.test(out)) { s.end(); } });
  s.on("close", end); s.on("error", end);
  s.write(head);
});
// (Names that are this computer's own server: looked up by the test, as a development name would be.)
const lookupLocal = async () => [{ address: "127.0.0.1", family: 4 }];
const GET = (host, port, path = "/x") => "GET http://" + host + ":" + port + path + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: close\r\n\r\n";

test("EX1 a site not on the list is held while someone is asked: allowed goes through, refused gets 403; one question per host", async () => {
  const s = await site(); const dir = tmp("sbx1");
  const asked = []; let answer = null;
  const notes = [];
  const px = SB.startProxy({ allowedDomains: ["127.0.0.1:" + s.port], deniedDomains: ["evil.test"] }, { dir, lookupFn: lookupLocal, note: (n) => notes.push(n.host + ":" + n.why), ask: (q) => { asked.push(q); return new Promise((ok) => { answer = ok; }); } });
  await px.ready;
  try {
    // Held: nothing comes back, and the site is not reached, until the answer.
    const a = through(px.socket, GET("new.test", s.port)), b = through(px.socket, GET("new.test", s.port, "/y"));
    await sleep(300);
    assert.deepEqual(asked, [{ host: "new.test", port: s.port }], "asked once, though two connections wait");
    assert.deepEqual(s.hits, [], "the command waits: \"stays in the sandbox and waits for a decision\"");
    answer("allow");
    const [ra, rb] = await Promise.all([a, b]);
    assert.match(ra.text, /hello from \/x/); assert.match(rb.text, /hello from \/y/);
    assert.ok(ra.ms >= 250, "it was held for the answer (" + ra.ms + " ms)");
    // Refused.
    const c = through(px.socket, GET("other.test", s.port));
    await sleep(100); answer("deny");
    assert.match((await c).text, /^HTTP\/1\.1 403[^]*Connection to other\.test blocked by the sandbox's network allowlist/);
    // CONNECT (https and other TCP) is held the same way.
    const d = through(px.socket, "CONNECT third.test:" + s.port + " HTTP/1.1\r\nHost: third.test\r\n\r\n", 1500);
    await sleep(100); assert.equal(asked.length, 3); answer("allow");
    assert.match((await d).text, /^HTTP\/1\.1 200 Connection Established/);
    // A denied domain is never asked about ("refused in every permission mode too"); a trailing dot is the same host.
    const n = asked.length;
    assert.match((await through(px.socket, GET("evil.test", s.port))).text, /^HTTP\/1\.1 403/);
    assert.match((await through(px.socket, GET("evil.test.", s.port))).text, /^HTTP\/1\.1 403/);
    assert.equal(asked.length, n);
    assert.deepEqual(notes, ["other.test:refused", "evil.test:denied", "evil.test:denied"]);
  } finally { px.close(); await s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("EX2 strictAllowlist refuses instead of asking; no one to ask refuses; no answer in time refuses", async () => {
  const s = await site(); const dir = tmp("sbx2");
  let asked = 0; const cfg = { allowedDomains: ["127.0.0.1:" + s.port], deniedDomains: [], strictAllowlist: true };
  const px = SB.startProxy(() => cfg, { dir, lookupFn: lookupLocal, waitMs: 300, ask: () => { asked++; return new Promise(() => {}); } });
  const bare = SB.startProxy(cfg, { dir, lookupFn: lookupLocal });
  await px.ready; await bare.ready;
  try {
    const r = await through(px.socket, GET("new.test", s.port));
    assert.match(r.text, /^HTTP\/1\.1 403/); assert.equal(asked, 0, "\"denies sandboxed commands access to any host outside the allowlist instead of prompting\"");
    assert.ok(r.ms < 250);
    cfg.strictAllowlist = false; // (settings are read again for each connection)
    const t = await through(px.socket, GET("new.test", s.port));
    assert.match(t.text, /^HTTP\/1\.1 403/); assert.equal(asked, 1);
    assert.ok(t.ms >= 280 && t.ms < 3000, "refused at the wait limit (" + t.ms + " ms), not held for ever");
    assert.match((await through(bare.socket, GET("new.test", s.port))).text, /^HTTP\/1\.1 403/, "no one to ask: refused, as before");
    assert.deepEqual(s.hits, []);
    assert.equal(SB.HOST_WAIT_MS, 300_000);
  } finally { px.close(); bare.close(); await s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("EX3 an allowed name that resolves only to local addresses is refused, in the docs' words; listing the address lets it through", async () => {
  const s = await site(); const dir = tmp("sbx3");
  const cfg = { allowedDomains: ["myapp.test:" + s.port, "meta.test"], deniedDomains: [] };
  const px = SB.startProxy(() => cfg, { dir, lookupFn: async (h) => (h === "meta.test" ? [{ address: "169.254.169.254", family: 4 }] : [{ address: "127.0.0.1", family: 4 }]) });
  await px.ready;
  try {
    assert.match((await through(px.socket, GET("myapp.test", s.port))).text, /^HTTP\/1\.1 403[^]*Connection to myapp\.test blocked: resolved to a loopback address/);
    assert.match((await through(px.socket, GET("meta.test", 80))).text, /blocked: resolved to a link-local address/);
    cfg.allowedDomains.push("127.0.0.1:" + s.port); // ("add that IP address to allowedDomains, such as \"127.0.0.1:8080\"")
    assert.match((await through(px.socket, GET("myapp.test", s.port))).text, /hello from \/x/);
  } finally { px.close(); await s.close(); rmSync(dir, { recursive: true, force: true }); }
  assert.equal(SB.localAddressKind("127.0.0.1"), "a loopback address");
  assert.equal(SB.localAddressKind("::ffff:127.0.0.1"), "a loopback address");
  assert.equal(SB.localAddressKind("169.254.169.254"), "a link-local address");
  assert.equal(SB.localAddressKind("10.1.2.3", []), "", "\"a private range such as 10.0.0.0/8 connects\"");
  assert.equal(SB.localAddressKind("192.168.1.20", ["192.168.1.20"]), "an address of this computer", "\"addresses assigned to your own machine\"");
  assert.equal(SB.hostAllowed("example.com.", 443, { allowedDomains: ["example.com"], deniedDomains: [] }), true);
  assert.equal(SB.hostDenied("Evil.test.", 443, { deniedDomains: ["evil.test"] }), true);
});

// ── ER: REAL BUBBLEWRAP ────────────────────────────────────────────────────────────────────────────────────────────────
real("ER1 writes: inside the project yes; the home, /etc and another folder no (Read-only file system); a chat's added folder yes", async () => {
  const c = computer();
  try {
    assert.equal(c.box.check().ok, true);
    const r = await inside(c, "echo hi > made.txt && cat made.txt");
    assert.equal(r.code, 0, r.all); assert.match(r.out, /hi/); assert.equal(readFileSync(join(c.proj, "made.txt"), "utf8"), "hi\n");
    const h = await inside(c, "touch " + join(c.home, "sandbox-probe"));
    assert.notEqual(h.code, 0); assert.match(h.err, /Read-only file system/); assert.equal(existsSync(join(c.home, "sandbox-probe")), false);
    assert.match((await inside(c, "touch /etc/coder-sbx-probe")).err, /Read-only file system/);
    // An added folder: not writable until it is added; then by the chat's list, or by one command's `dirs`.
    assert.match((await inside(c, "touch " + join(c.other, "a.txt"))).err, /Read-only file system/);
    const w = await inside(c, "touch " + join(c.other, "a.txt") + " && echo added", { dirs: [c.other] });
    assert.equal(w.code, 0, w.all); assert.equal(existsSync(join(c.other, "a.txt")), true);
    const c2 = computer({}, { extraDirs: () => [c.other] });
    try { const x = await inside(c2, "touch " + join(c.other, "b.txt") + " && echo ok"); assert.equal(x.code, 0, x.all); assert.equal(existsSync(join(c.other, "b.txt")), true); } finally { c2.done(); }
  } finally { c.done(); }
});

real("ER2 protected paths that exist are locked: the settings file, .git/hooks and .git/config, the home's .coder", async () => {
  const c = computer();
  try {
    mkdirSync(join(c.proj, ".coder")); writeFileSync(join(c.proj, ".coder", "settings.json"), "{}");
    mkdirSync(join(c.proj, ".git", "hooks"), { recursive: true }); writeFileSync(join(c.proj, ".git", "config"), "[core]\n");
    mkdirSync(join(c.home, ".coder"));
    for (const cmd of ["echo x > .coder/settings.json", "echo x > .git/hooks/pre-commit", "echo x >> .git/config", "touch " + join(c.home, ".coder", "x")]) {
      const r = await inside(c, cmd);
      assert.notEqual(r.code, 0, cmd); assert.match(r.err, /Read-only file system/, cmd);
    }
    assert.equal(readFileSync(join(c.proj, ".coder", "settings.json"), "utf8"), "{}");
    assert.equal(existsSync(join(c.proj, ".git", "hooks", "pre-commit")), false);
    const ok = await inside(c, "echo ref > .git/HEAD && echo wrote"); // (the rest of .git stays writable, for git itself)
    assert.equal(ok.code, 0, ok.all);
  } finally { c.done(); }
});

real("ER3 a protected file that does not exist yet cannot be created (.bashrc, .zshrc, .mcp.json, .coder/, a denyWrite path); the placeholders are gone afterwards", async () => {
  const c = computer({ denyWrite: [] });
  try {
    c.set({ denyWrite: [join(c.proj, "locked", "deep.txt")] });
    const before = readdirSync(c.proj);
    for (const cmd of ["echo x > .bashrc", "echo x > .zshrc", "echo '{}' > .mcp.json", "mkdir -p .coder && echo '{}' > .coder/settings.json", "mkdir .vscode", "mkdir -p locked && echo x > locked/deep.txt", "mv .bashrc elsewhere", "rm -f .mcp.json"]) {
      const r = await inside(c, cmd);
      assert.notEqual(r.code, 0, cmd + " should fail: " + r.all);
      assert.match(r.err, /Read-only file system|Permission denied|Device or resource busy|File exists/, cmd);
    }
    // While a command runs the placeholders are there (0-byte, as the docs say); afterwards the project is as it was.
    const during = await inside(c, "ls -la .bashrc .coder && test ! -s .bashrc && echo empty");
    assert.match(during.out, /empty/, during.all);
    assert.deepEqual(readdirSync(c.proj), before, "\"The sandbox removes the placeholder afterward\"");
    assert.equal(existsSync(join(c.proj, ".bashrc")) || existsSync(join(c.proj, ".coder")) || existsSync(join(c.proj, "locked")), false);
    // The clean-up is the command's own (a shell around bubblewrap, outside the sandbox): it does not wait for after().
    const w = await c.box.wrap("true", { cwd: c.proj });
    const b = w.build("ls -a", c.env);
    assert.equal(b.file, "/bin/sh"); assert.equal(b.args[3], BWRAP);
    const lone = await runBuilt(b, { cwd: c.proj });
    assert.match(lone.out, /\.bashrc/, "held while it ran");
    assert.deepEqual(readdirSync(c.proj), before, "and gone when it ended, with no one having called after()");
    await w.after();
    // The rest of the folder is as writable as ever, and with no .git folder `git init`'s own folder can be made.
    const r = await inside(c, "mkdir .git && echo x > .git/HEAD && echo y > notes.txt && echo fine");
    assert.equal(r.code, 0, r.all);
  } finally { c.done(); }
});

real("ER4 two commands at once share a placeholder: it holds until the last one ends; a killed engine's leftovers are swept by the next", async () => {
  const c = computer();
  try {
    const slow = inside(c, "sleep 1.2; echo x > .bashrc; echo slow-code=$?");
    await sleep(300);
    const quick = await inside(c, "echo quick");
    assert.equal(quick.code, 0, quick.all);
    assert.equal(existsSync(join(c.proj, ".bashrc")), true, "still held for the command that is running");
    const s = await slow;
    assert.match(s.all, /slow-code=1/, "the first command is still refused after the second ended: " + s.all);
    assert.equal(existsSync(join(c.proj, ".bashrc")), false, "gone when the last one ended");
    // A killed engine: its marker names a process that is gone, and its 0-byte placeholder is still in the project.
    const uid = process.getuid(), held = join(tmpdir(), "coder-sandbox-held-" + uid);
    const dead = spawnSync(process.execPath, ["-e", "console.log(process.pid)"], { encoding: "utf8" }).stdout.trim();
    const left = join(c.proj, ".zshrc"); writeFileSync(left, "");
    const mine = join(c.proj, ".profile"); writeFileSync(mine, "export A=1\n");
    const { createHash } = await import("node:crypto");
    const key = (p) => createHash("sha256").update(p).digest("hex").slice(0, 16);
    mkdirSync(held, { recursive: true });
    writeFileSync(join(held, key(left) + "." + dead + ".7"), left);
    writeFileSync(join(held, key(mine) + "." + dead + ".8"), mine);
    const next = SB.makeLocalSandbox({ folder: c.proj, home: c.home, env: c.env, config: () => c.state.cfg });
    next.close();
    assert.equal(existsSync(left), false, "the leftover placeholder is removed");
    assert.equal(readFileSync(mine, "utf8"), "export A=1\n", "a file with something in it is never removed");
    assert.equal(readdirSync(held).some((f) => f.includes("." + dead + ".")), false);
  } finally { c.done(); }
});

real("ER5 reads: a denied folder is hidden and a denied file empty; a narrower allowRead re-opens; the project inside a read-denied home stays readable and writable", async () => {
  const c = computer();
  try {
    mkdirSync(join(c.home, ".ssh")); writeFileSync(join(c.home, ".ssh", "id"), "PRIVATE-KEY");
    mkdirSync(join(c.home, "docs", "open"), { recursive: true }); writeFileSync(join(c.home, "docs", "open", "a.txt"), "OPEN"); writeFileSync(join(c.home, "docs", "b.txt"), "CLOSED");
    writeFileSync(join(c.proj, ".env"), "SECRET=1"); writeFileSync(join(c.proj, "readme.txt"), "README");
    c.set({ denyRead: [join(c.home, ".ssh"), join(c.home, "docs"), join(c.proj, ".env")], allowRead: [join(c.home, "docs", "open")] });
    const r = await inside(c, "cat " + join(c.home, ".ssh", "id") + "; cat " + join(c.home, "docs", "b.txt") + "; cat " + join(c.home, "docs", "open", "a.txt") + "; echo; echo env=[$(cat .env)]; cat readme.txt");
    assert.equal(r.all.includes("PRIVATE-KEY"), false); assert.equal(r.all.includes("CLOSED"), false); assert.equal(r.all.includes("SECRET=1"), false);
    assert.match(r.out, /OPEN/); assert.match(r.out, /env=\[\]/); assert.match(r.out, /README/);
    // The docs' own example: "denyRead": ["~/"] with "allowRead": ["."].
    c.set({ denyRead: [c.home], allowRead: [c.proj] });
    const p = await inside(c, "cat readme.txt && echo new > new.txt && cat new.txt && ls " + c.home + " | wc -l && cat " + join(c.home, ".ssh", "id"));
    assert.match(p.out, /READMEnew\n1\n/, p.all + " (the project's files, and of the home only the project)"); assert.equal(p.all.includes("PRIVATE-KEY"), false);
    assert.equal(readFileSync(join(c.proj, "new.txt"), "utf8"), "new\n", "written through to the real project");
    const still = await inside(c, "echo x > .bashrc");
    assert.notEqual(still.code, 0, "protected paths hold inside the re-opened project");
  } finally { c.done(); }
});

real("ER6 a protected path that is a link: its real place is locked too", async () => {
  const c = computer();
  try {
    mkdirSync(join(c.proj, "dotfiles", "claude"), { recursive: true }); writeFileSync(join(c.proj, "dotfiles", "claude", "settings.json"), "{}");
    symlinkSync(join(c.proj, "dotfiles", "claude"), join(c.proj, ".coder"));
    for (const cmd of ["echo x > .coder/settings.json", "echo x > dotfiles/claude/settings.json"]) { const r = await inside(c, cmd); assert.notEqual(r.code, 0, cmd + ": " + r.all); }
    assert.equal(readFileSync(join(c.proj, "dotfiles", "claude", "settings.json"), "utf8"), "{}");
  } finally { c.done(); }
});

real("ER7 the command's surroundings: $TMPDIR is the per-user temp folder and writable; a denied variable is gone; no user namespace inside unless allowed", async () => {
  const c = computer({ denyEnv: ["GITHUB_TOKEN"] });
  try {
    const r = await inside(c, 'echo "tmp=$TMPDIR sb=$CODER_SANDBOX tok=${GITHUB_TOKEN:-none}"; echo t > "$TMPDIR/sbe-t.txt" && cat "$TMPDIR/sbe-t.txt" && rm "$TMPDIR/sbe-t.txt"');
    assert.equal(r.code, 0, r.all);
    assert.ok(r.out.includes("tmp=" + SB.sandboxTmp() + " sb=1 tok=none"), r.out);
    c.set({ fsDisabled: true });
    const f = await inside(c, 'echo "tmp=$TMPDIR"', {});
    assert.ok(f.out.includes("tmp=" + SB.sandboxTmp()), "with no TMPDIR of the shell's own, still a folder that exists");
    c.set({ fsDisabled: false });
    if (which("unshare")) {
      const n = await inside(c, "unshare -U true; echo code=$?");
      assert.match(n.out, /code=1/, "\"commands in the sandbox can't create user namespaces by default\": " + n.all);
      c.set({ allowNestedUserns: true });
      assert.match((await inside(c, "unshare -U true; echo code=$?")).out, /code=0/, "allowNestedUserNamespaces lifts it");
    }
    assert.match((await inside(c, "ls /proc | grep -c '^[0-9]' ")).out, /^[1-9]\d?\n/, "its own process list");
  } finally { c.done(); }
});

const CLIENT = (url) => JSON.stringify(process.execPath) + " -e " + JSON.stringify("const h=require('http');const p=new URL(process.env.HTTP_PROXY||'http://127.0.0.1:1');const q=h.get({host:p.hostname,port:p.port,path:process.argv[1],headers:{Host:new URL(process.argv[1]).host}},r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>console.log('status='+r.statusCode+' body='+b))});q.on('error',e=>console.log('error='+e.code));") + " " + JSON.stringify(url);

real("ER8 network: no way out without a proxy; an allowed site through the gatekeeper; another refused, and named for the command's result", async () => {
  const s = await site();
  const c = computer({}, { lookupFn: lookupLocal });
  try {
    // No allowed domains and no one to ask: no proxy, no route.
    const none = await inside(c, 'echo "proxy=[${HTTP_PROXY:-}]"; ' + JSON.stringify(process.execPath) + " -e " + JSON.stringify("require('net').connect(" + s.port + ",'127.0.0.1').on('error',e=>console.log('direct='+e.code)).on('connect',()=>console.log('direct=open'));require('dns').lookup('example.com',e=>console.log('dns='+(e?e.code:'ok')))"));
    assert.match(none.out, /proxy=\[\]/); assert.match(none.out, /direct=ECONNREFUSED/, "the computer's own localhost is not the sandbox's: " + none.all);
    assert.match(none.out, /dns=(EAI_AGAIN|ENOTFOUND)/, "names do not resolve inside: " + none.all);
    assert.deepEqual(s.hits, []);
    // An allowed site.
    c.set({ allowedDomains: ["allowed.test:" + s.port, "127.0.0.1:" + s.port] });
    const ok = await inside(c, CLIENT("http://allowed.test:" + s.port + "/ok"));
    assert.match(ok.out, /status=200 body=hello from \/ok/, ok.all); assert.deepEqual(ok.violations, []);
    // Not on the list, and no one to ask.
    const no = await inside(c, CLIENT("http://blocked.test:" + s.port + "/no"));
    assert.match(no.out, /status=403 body=Connection to blocked\.test blocked by the sandbox's network allowlist/, no.all);
    assert.deepEqual(no.violations, ["Network: connection to blocked.test was blocked: it is not in the sandbox's allowed domains."], "the host is named for the command's result");
    assert.deepEqual(s.hits, ["/ok"]);
    c.set({ ignoreViolations: { "*": ["blocked.test"] } });
    assert.deepEqual((await inside(c, CLIENT("http://blocked.test:" + s.port + "/no"))).violations, [], "ignoreViolations quiets an expected one");
  } finally { c.done(); await s.close(); }
});

real("ER9 a site not on the list waits for the answer: Allow lets the fetch complete (the runner keeps the site for the chat); Deny refuses; strict mode never asks", async () => {
  const s = await site();
  const c = computer({}, { lookupFn: lookupLocal });
  try {
    c.set({ allowedDomains: ["127.0.0.1:" + s.port] });
    const asked = []; let decide = null;
    c.box.onHost = (q) => { asked.push(q.host + ":" + q.port); return new Promise((ok) => { decide = ok; }); };
    const run = inside(c, CLIENT("http://new.test:" + s.port + "/first"));
    for (let i = 0; i < 100 && !decide; i++) await sleep(50);
    assert.deepEqual(asked, ["new.test:" + s.port], "the event the card is made from");
    await sleep(200); assert.deepEqual(s.hits, [], "the command is waiting, inside the sandbox");
    decide("allow");
    const r = await run;
    assert.match(r.out, /status=200 body=hello from \/first/, r.all);
    // The engine does not keep the Allow itself: one engine serves every chat in the folder, so the runner, which keeps each
    // chat's own sites, is asked again and answers (sandbox-flows-1205.test.mjs).
    decide = null;
    const again = inside(c, CLIENT("http://new.test:" + s.port + "/second"));
    for (let i = 0; i < 100 && !decide; i++) await sleep(50);
    decide("allow");
    assert.match((await again).out, /status=200/);
    assert.equal(asked.length, 2); assert.deepEqual(c.box.allowedHosts(), []);
    // Deny.
    decide = null;
    const d = inside(c, CLIENT("http://nope.test:" + s.port + "/x"));
    for (let i = 0; i < 100 && !decide; i++) await sleep(50);
    decide("deny");
    const dr = await d;
    assert.match(dr.out, /status=403/, dr.all);
    assert.deepEqual(dr.violations, ["Network: connection to nope.test was blocked: it was not allowed when asked."]);
    // allowHost, for the runner; strict mode.
    c.box.allowHost("Given.test");
    assert.match((await inside(c, CLIENT("http://given.test:" + s.port + "/g"))).out, /status=200/);
    c.set({ strictAllowlist: true });
    const n = asked.length;
    assert.match((await inside(c, CLIENT("http://strict.test:" + s.port + "/x"))).out, /status=403/);
    assert.equal(asked.length, n, "never asked in strict mode");
    // The wait limit: no answer is a refusal.
    c.set({ strictAllowlist: false }); c.box.hostWaitMs = 400; c.box.onHost = () => new Promise(() => {});
    const t = await inside(c, CLIENT("http://slow.test:" + s.port + "/x"));
    assert.match(t.out, /status=403/); assert.deepEqual(t.violations, ["Network: connection to slow.test was blocked: no one answered whether to allow it."]);
  } finally { c.done(); await s.close(); }
});

// (The same engine, in a process of a normal user: what was first seen as root only.)
// (Its code from a folder that user can read: fixtures/other-user.mjs.)
const USER_SCRIPT = `
import * as SB from ${JSON.stringify(forOtherUser("coder-local-sandbox.mjs"))};
import { runBuilt } from ${JSON.stringify(forOtherUser("coder-sandbox-selftest.mjs"))};
const [proj, home] = process.argv.slice(1);
const env = { PATH: process.env.PATH, HOME: home };
const box = SB.makeLocalSandbox({ folder: proj, home, env, cmdEnv: env, config: () => SB.fullConfig({ enabled: true }) });
const out = { uid: process.getuid(), check: box.check() };
const run = async (cmd) => { const w = await box.wrap(cmd, { cwd: proj }); const r = await runBuilt(w.build(cmd, env), { cwd: proj }); await w.after(); return { code: r.code, text: r.out + r.err }; };
out.inside = await run("echo hi > as-user.txt && id -u");
out.home = await run("touch " + home + "/probe");
out.bashrc = await run("echo x > .bashrc");
out.claude = await run("mkdir .coder");
out.nested = await run("unshare -U true");
out.tmp = await run('echo t > "$TMPDIR/u.txt" && echo "tmp=$TMPDIR" && rm "$TMPDIR/u.txt"');
box.close();
console.log(JSON.stringify(out));
`;
test("ER10 as a normal user (not root): the same engine starts, holds its denials, and closes nested user namespaces", { skip: !REAL.ok ? "SKIPPED: " + REAL.why : !AS_USER ? "SKIPPED: this run cannot become a normal user (it is not root, or setpriv is missing, or that user cannot start bubblewrap)" : false }, async () => {
  const c = computer();
  try {
    const r = spawnSync(SETPRIV, ["--reuid", "65534", "--regid", "65534", "--clear-groups", process.execPath, "--input-type=module", "-e", USER_SCRIPT, c.proj, c.home], { encoding: "utf8", timeout: 60_000, cwd: c.proj, env: { PATH: process.env.PATH, HOME: c.home } });
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout.trim().split("\n").pop());
    assert.equal(o.uid, 65534); assert.equal(o.check.ok, true, JSON.stringify(o.check));
    assert.equal(o.inside.code, 0, o.inside.text); assert.match(o.inside.text, /65534/);
    assert.equal(statSync(join(c.proj, "as-user.txt")).uid, 65534);
    assert.match(o.home.text, /Read-only file system/);
    assert.notEqual(o.bashrc.code, 0); assert.notEqual(o.claude.code, 0);
    assert.notEqual(o.nested.code, 0, "nested user namespaces are closed for a normal user too: " + o.nested.text);
    assert.match(o.tmp.text, /tmp=\/tmp\/coder-sandbox-65534/);
    assert.equal(existsSync(join(c.proj, ".bashrc")) || existsSync(join(c.proj, ".coder")), false, "its placeholders are gone");
  } finally { c.done(); }
});

// ── ES: THE SELF-TEST ──────────────────────────────────────────────────────────────────────────────────────────────────
const LABELS = ["the sandbox starts", "write inside the folder", "write to your home folder is refused", "write to /etc is refused", "settings file in the folder is locked", "new .zshrc in the folder is refused", ".git/hooks is locked", "a private folder cannot be read", "temp folder works ($TMPDIR)", "a blocked variable is gone", "no way out around the gatekeeper (curl --noproxy)", "an allowed site is reached", "a site not on the list is stopped", "git over", "a local server on this", "", "a long", "a command typed with ! runs outside"];

test("ES1 the self-test where the sandbox cannot run: one plain sentence on Windows; from inside a sandbox it says so; an engine that will not start fails every line", async () => {
  const said = [];
  const w = await runSelfTest({ platform: "win32", emit: (l) => said.push(l), now: new Date(2026, 11, 5, 14, 2) });
  assert.deepEqual(w.lines, ["Sandbox self-test · Windows · 2026-12-05 14:02", "The sandbox does not run on Windows, so there is nothing to test. Commands run without it.", "RESULT 0 of 18 passed"]);
  assert.deepEqual(said, w.lines, "each line is emitted as it is made");
  assert.equal(w.ok, false); assert.equal(SELFTEST_TOTAL, 18);
  if (process.platform !== "linux") return;
  const inner = await runSelfTest({ env: { ...process.env, CODER_SANDBOX: "1" } });
  assert.match(inner.lines[1], /started from inside the sandbox/); assert.equal(inner.passed, 0);
  // No bubblewrap on PATH: 18 FAIL lines, the first with the reason.
  const none = await runSelfTest({ env: { PATH: "/nonexistent-dir", HOME: process.env.HOME || "/root" } });
  assert.equal(none.lines.length, 20);
  assert.equal(none.lines[1], "FAIL 01 the sandbox starts: bubblewrap (bwrap) is not installed");
  assert.match(none.lines[2], /^FAIL 02 write inside the folder: not run: the sandbox did not start$/);
  assert.equal(none.lines[19], "RESULT 0 of 18 passed");
});

test("ES2 the self-test on real bubblewrap: 18 numbered lines, all PASS, nothing left behind", { skip: !REAL.ok ? "SKIPPED: " + REAL.why : !which("curl") || !which("git") || !which("unshare") ? "SKIPPED: the self-test's probes need curl, git and unshare here" : false }, async () => {
  // A site on this computer in place of example.com and github.com: a page, and a git repository served as plain files.
  const top = tmp("sbes");
  const git = (args, cwd) => { const r = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const work = join(top, "work"); mkdirSync(work);
  git(["init", "-q", "-b", "main"], work); writeFileSync(join(work, "a.txt"), "a"); git(["add", "."], work); git(["commit", "-q", "-m", "one"], work);
  git(["clone", "-q", "--bare", work, join(top, "repo.git")], top); git(["update-server-info"], join(top, "repo.git"));
  const hits = [];
  const srv = httpServer((q, s) => {
    hits.push(q.headers.host + q.url);
    const f = join(top, decodeURIComponent(q.url.split("?")[0]));
    if (q.url === "/") return s.end("page");
    try { if (f.startsWith(top + "/") && statSync(f).isFile()) return s.end(readFileSync(f)); } catch { /* not there */ }
    s.statusCode = 404; s.end("none");
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const port = srv.address().port;
  // Its own temp folder (2026-12-12): the shared one is used by other test files and other runs at the same time, so "nothing left behind" is checked where only this run writes.
  const ownTmp = join(top, "tmp"); mkdirSync(ownTmp); const hadTmp = process.env.TMPDIR; process.env.TMPDIR = ownTmp;
  const before = { tmp: readdirSync(tmpdir()).filter((f) => f.startsWith("coder-selftest-")), home: existsSync(join(process.env.HOME || "/root", "coder-sandbox-probe")) };
  const said = [];
  try {
    const r = await runSelfTest({ emit: (l) => said.push(l), timeoutMs: 90_000, sites: { allowedUrl: "http://allowed.selftest:" + port + "/", blockedUrl: "http://blocked.selftest:" + port + "/", gitUrl: "http://allowed.selftest:" + port + "/repo.git", allow: ["127.0.0.1:" + port] }, lookupFn: lookupLocal });
    console.log(r.lines.join("\n"));
    assert.deepEqual(said, r.lines);
    assert.match(r.lines[0], /^Sandbox self-test · Linux \S+ · bubblewrap · \d{4}-\d\d-\d\d \d\d:\d\d$/);
    assert.equal(r.lines.length, 20, "a heading, 18 lines, the result");
    for (let i = 1; i <= 18; i++) {
      assert.match(r.lines[i], new RegExp("^(PASS|FAIL) " + String(i).padStart(2, "0") + " "), r.lines[i]);
      assert.ok(r.lines[i].slice(8).startsWith(LABELS[i - 1]), r.lines[i]);
    }
    assert.deepEqual(r.lines.filter((l) => l.startsWith("FAIL")), [], "every probe passes on real bubblewrap");
    assert.match(r.lines[3], /^PASS 03 write to your home folder is refused \(Read-only file system\)$/, "the docs' own check, with the system's own words");
    assert.match(r.lines[16], /^PASS 16 starting a sandbox inside the sandbox is refused \(unshare -U\)$/);
    assert.equal(r.lines[19], "RESULT 18 of 18 passed"); assert.equal(r.ok, true);
    assert.ok(hits.some((h) => h === "allowed.selftest:" + port + "/"), "the allowed site was reached through the gatekeeper");
    assert.ok(hits.some((h) => h.includes("/repo.git/info/refs")), "git reached its repository through the gatekeeper");
    assert.equal(hits.some((h) => h.startsWith("blocked.selftest")), false, "the site not on the list was never reached");
    assert.deepEqual(readdirSync(tmpdir()).filter((f) => f.startsWith("coder-selftest-")), before.tmp, "the throwaway folder is removed");
    assert.equal(existsSync(join(process.env.HOME || "/root", "coder-sandbox-probe")), before.home, "nothing left in the home folder");
  } finally { if (hadTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = hadTmp; await new Promise((ok) => srv.close(ok)); rmSync(top, { recursive: true, force: true }); }
});

test("ES3 the self-test is the runner's own: it is not a tool, makes no model call, and tries the new macOS profile whichever one is in use", () => {
  const src = readFileSync(SELFTEST, "utf8");
  assert.equal(/fetch\(|coderSend|\/v1\/|api\.x\.ai/.test(src), false, "no model call");
  assert.match(src, /profile = "strict"/);
  assert.match(src, /macProfile: profile/);
  assert.match(src, /open -a Calculator/);
  assert.match(SOURCE, /async selfTest\(o = \{\}\)/);
});
