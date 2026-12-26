// A LOCAL CHAT'S OPTIONAL SANDBOX (2026-12-02; Claude Code's sandboxing.md, for a session on the person's own computer).
// "The sandbox is off by default"; it is turned on with `sandbox.enabled: true` in a settings file (~/.claude/settings.json, or
// the project's .claude/settings.json or .claude/settings.local.json). While it is on, the AI's shell commands, and what they
// start, run inside an OS boundary:
//   - macOS: Seatbelt (sandbox-exec with a profile made here); Linux and WSL2: bubblewrap (bwrap, the first on PATH).
//   - Writes: "The working directory, a per-user temp directory, and directories you've added", plus filesystem.allowWrite;
//     filesystem.denyWrite and the protected paths stay write-denied ("If you add an allowWrite entry ... that covers one of
//     these paths, the protection still applies").
//   - Reads: "Most of the machine", minus filesystem.denyRead and credentials.files deny entries; filesystem.allowRead re-opens
//     a narrower path inside a denied one, and a narrower deny holds inside a wider allow ("the rule with the narrower path
//     applies").
//   - Network: "No direct route out". Connections go through a proxy outside the sandbox that checks each host against
//     network.allowedDomains (which "start empty") and network.deniedDomains. The proxy listens only on a Unix socket in a
//     private folder (nothing on this computer listens on the network: owner rule, 2026-11-30); inside the sandbox a small
//     bridge, started with the command, turns HTTP_PROXY/HTTPS_PROXY on 127.0.0.1 into that socket (Claude Code uses socat for
//     the same on Linux). With no allowed domains there is no proxy at all, and no route out.
//   - "Commands that match excludedCommands run unsandboxed"; `filesystem.disabled: true` skips the filesystem layer and keeps
//     the network one; credentials.envVars deny entries are unset before each sandboxed command.
//   - Credential masking (2026-12-07, the owner's word; Claude Code's "Mask credentials"): `mask` entries in the person's own
//     settings show sandboxed commands a per-session sentinel; with network.tlsTerminate the proxy terminates TLS with its own
//     certificate authority and swaps the real value in on requests to the allowed hosts (coder-sandbox-mask.mjs,
//     coder-sandbox-certs.mjs).
//   - When the platform can't sandbox (no bwrap, Windows): "Claude Code runs commands without sandboxing", unless
//     `failIfUnavailable` is true, when the command is not started.
// 2026-12-05: the engine was finished (the section "THE ENGINE, FINISHED" below): a deny-by-default macOS profile from the
// reference engine's rules, placeholders and closed user namespaces on Linux, a real start-up check, a proxy that can hold a
// connection while the person is asked, what was blocked given back after a command, and the self-test.
// 2026-12-07: the worktree rules (worktreeSandboxPaths) and the bare-repository rules (bareRepoPaths, bareRepoSnapshot,
// bareRepoCleanup) were added.
// Not done here (said in docs/owner-notes.md): credential masking, a SOCKS proxy, an upstream company proxy; and the flows and
// the panel, which are the runner's and the page's.
import { existsSync, mkdirSync, statSync, readFileSync, realpathSync } from "node:fs";
import { createServer, connect as netConnect, isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { lookup } from "node:dns/promises";
import { tmpdir, homedir } from "node:os";
import { join, resolve, isAbsolute, dirname, delimiter, sep } from "node:path";
import { excludedCall } from "./coder-perms.mjs";
import { sandboxConfig, sandboxPath, sandboxContext } from "./coder-sandbox-config.mjs";
import { withEnvNet } from "./coder-envnet.mjs";

const list = (x, n = 200) => (Array.isArray(x) ? x.filter((y) => typeof y === "string" && y && y.length < 1000).slice(0, n) : []);
const jsonFile = (f) => { try { const st = statSync(f); if (!st.isFile() || st.size > 1_000_000) return null; const j = JSON.parse(readFileSync(f, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; } };

// THE SETTINGS ARE READ IN coder-sandbox-config.mjs (2026-12-05: every `sandbox` key, which file wins, which keys a project's
// file may not set, path spelling and wildcards, permission rules and the chat's added folders joined in). The old names stay
// here, so what uses them is as it was.
export { sandboxPath };
/** The sandbox's settings for a local chat: sandboxConfig (coder-sandbox-config.mjs), under its first name. */
export const sandboxSettings = (o = {}) => sandboxConfig({ ...o, ...(o.read === jsonFile ? { read: null } : {}) });

/**
 * Whether a Bash call is taken out of the sandbox by excludedCommands: only when the entries cover EVERY command in it, and
 * never a call with a redirect to a file, a cd, a $(…), a subshell and the other shapes Claude Code keeps sandboxed. The
 * rule is excludedCall in coder-perms.mjs, on the parser the permission rules use. (Before 2026-12-05 this tested the whole
 * line against the pattern, so `docker ps && rm -rf ~` left the sandbox whole.)
 */
export function excluded(command, patterns) { return excludedCall(command, list(patterns)); }


// ── THE ENGINE, FINISHED (2026-12-05; owner: "mirror Claude Code's docs": keep Coder's own engine, copy the reference engine's
// macOS rules, no socat and no listening port on the computer's network, the proxy stays on a Unix socket). What was added:
//   - macOS: a second profile, `seatbeltProfileStrict`, deny-by-default, its rules taken from the reference engine
//     (@anthropic-ai/sandbox-runtime, Apache-2.0: the notice is at SEATBELT_BASE). The first profile (`seatbeltProfile`,
//     "(allow default)") stays the one in use until the owner's Mac self-test passes: MAC_PROFILE_DEFAULT below.
//   - Linux: "the sandbox holds a write denial on a file that doesn't exist yet by creating a 0-byte read-only placeholder
//     there while a sandboxed command runs. The sandbox removes the placeholder afterward"; "commands in the sandbox can't
//     create user namespaces by default"; mounts put in order, so `"denyRead": ["~/"]` with `"allowRead": ["."]` leaves the
//     project readable and writable.
//   - `check()`: the engine is really started once ("The dependency check runs at startup").
//   - The proxy can hold a connection: "When a sandboxed command connects to a host that isn't in your allowed domains, the
//     command stays in the sandbox and waits for a decision" (box.onHost); `strictAllowlist` refuses instead.
//   - `wrap(..., { outside })`, `after()` with what was blocked, `selfTest()` (coder-sandbox-selftest.mjs).
import { spawnSync, spawn as spawnChild } from "node:child_process";
import { lstatSync, readdirSync, rmdirSync, unlinkSync, writeFileSync, renameSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { basename } from "node:path";
import { connect as tlsConnect, TLSSocket, createSecureContext } from "node:tls";
import { Duplex } from "node:stream";
import { makeMasker, caEnv, pumpRequests, rewriteRequest, requestBytes } from "./coder-sandbox-mask.mjs";
import { makeAuthority } from "./coder-sandbox-certs.mjs";

/**
 * PROTECTED PATHS (sandboxing.md): write-denied even inside a writable folder. In the working folder and the folders above it
 * the .claude settings files and its skills, agents, commands, hooks, workflows and scheduled_tasks.json, and .mcp.json; in the
 * working folder only, shell startup files, .gitconfig, .vscode, .idea and .git's hooks and config; and ~/.claude, ~/.claude.json
 * (and Coder's own ~/.coder, where a local chat's records and scheduled tasks are kept).
 */
export function protectedPaths(folder, home, extra = []) {
  const out = [...plain(extra)];
  const claudeBits = [".coder/settings.json", ".coder/settings.local.json", ".coder/skills", ".coder/agents", ".coder/commands", ".coder/hooks", ".coder/workflows", ".coder/scheduled_tasks.json", ".mcp.json"];
  let d = folder;
  for (;;) { for (const b of claudeBits) out.push(join(d, b)); const up = dirname(d); if (up === d) break; d = up; }
  for (const b of [".bashrc", ".bash_profile", ".bash_login", ".profile", ".zshrc", ".zprofile", ".zshenv", ".zlogin", ".gitconfig", ".gitmodules", ".vscode", ".idea", ".git/hooks", ".git/config"]) out.push(join(folder, b));
  out.push(join(home, ".coder"), join(home, ".coder.json"));
  return [...new Set(out)];
}

/**
 * A WORKTREE HELPER'S OWN PART OF THE SANDBOX (2026-12-07; sandbox gaps 2 and 4): a helper started with isolation "worktree"
 * works in its own git worktree, which lies outside the chat's folder whenever the chat is in a subfolder of the repository
 * or in a worktree of its own. For that helper's commands only: the worktree is writable, and so is the repository's own git
 * folder that its `.git` file points into (git keeps the worktree's index, HEAD, the branch and the new objects there), so its
 * commits work; and the protected paths are worked out for the worktree too (its settings files, agents, skills, hooks and
 * startup files, and, its .git being a file, the repository's git hooks and config).
 *   -> { write: [paths], protect: [paths] }
 */
export function worktreeSandboxPaths(wt, { read = (f) => readFileSync(f, "utf8"), exists = existsSync } = {}) {
  if (typeof wt !== "string" || !isAbsolute(wt)) return { write: [], protect: [] };
  const write = [wt];
  const noHome = "/nonexistent-coder-home";
  const protect = protectedPaths(wt, noHome).filter((p) => !p.startsWith(noHome) && p !== join(wt, ".git", "hooks") && p !== join(wt, ".git", "config"));
  let common = "";
  try {
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(read(join(wt, ".git")));
    if (m) {
      const gd = isAbsolute(m[1]) ? m[1] : join(wt, m[1]);
      let c = gd;
      try { const cd = read(join(gd, "commondir")).trim(); if (cd) c = isAbsolute(cd) ? cd : join(gd, cd); } catch { /* a worktree's gitdir always has one; else its own */ }
      common = c;
    }
  } catch { /* .git is a folder, or not there */ }
  if (common && exists(common)) { write.push(common); protect.push(join(common, "hooks"), join(common, "config")); }
  else if (exists(join(wt, ".git"))) protect.push(join(wt, ".git", "hooks"), join(wt, ".git", "config"));
  return { write, protect: [...new Set(protect)] };
}

/**
 * BARE-REPOSITORY RULES (2026-12-07; sandboxing.md "Protected paths" and "When the sandbox deletes HEAD, objects, or refs"):
 * "Files that would turn your working directory into a bare git repository: HEAD, objects, and refs at the top level, plus
 * existing config and hooks entries there when a HEAD file or symlink sits beside them. A file named config is denied even with
 * no HEAD." "On Linux and WSL2, a sandboxed command can create one where none exists": there only what exists is held.
 *   -> [paths] (macOS: all of them; `existingOnly`: those there now)
 */
export const BARE_NAMES = ["HEAD", "objects", "refs"];
const lexists = (p) => { try { lstatSync(p); return true; } catch { return false; } };
const headThere = (folder) => { try { const st = lstatSync(join(folder, "HEAD")); return st.isFile() || st.isSymbolicLink(); } catch { return false; } };
export function bareRepoPaths(folder, { existingOnly = false, exists = lexists } = {}) {
  if (typeof folder !== "string" || !folder) return [];
  const out = BARE_NAMES.map((n) => join(folder, n));
  const head = headThere(folder), cfgPath = join(folder, "config");
  // (A `config` folder, common in projects, is held only beside a HEAD; a `config` file always.)
  let cfgDir = false; try { cfgDir = lstatSync(cfgPath).isDirectory(); } catch { /* not there */ }
  if (head || (lexists(cfgPath) && !cfgDir)) out.push(cfgPath);
  if (head) out.push(join(folder, "hooks"));
  return existingOnly ? out.filter((p) => exists(p)) : out;
}
/** What was at the top of the folder when the sandbox's configuration was built: { names: [present], head: bool }. */
export function bareRepoSnapshot(folder) {
  return { names: BARE_NAMES.filter((n) => lexists(join(folder, n))), head: headThere(folder) };
}
/**
 * After a sandboxed command: "a newer top-level HEAD, objects, or refs entry in your working directory is deleted unless it's
 * a folder with contents"; "When a HEAD file or symlink was there the last time the sandbox built its configuration, a newer
 * objects or refs folder is instead renamed to <name>.claude-sandbox-quarantine-<hex>" (here `.coder-sandbox-quarantine-`).
 *   -> [{ name, action: "deleted" | "renamed", to? }]
 */
export function bareRepoCleanup(folder, snap) {
  const done = [];
  if (!snap || typeof folder !== "string" || !folder) return done;
  for (const n of BARE_NAMES) {
    if (snap.names.includes(n)) continue;
    const p = join(folder, n);
    let st; try { st = lstatSync(p); } catch { continue; }
    const isDir = st.isDirectory();
    try {
      if (isDir && snap.head && n !== "HEAD") {
        const to = n + ".coder-sandbox-quarantine-" + randomBytes(6).toString("hex");
        renameSync(p, join(folder, to)); done.push({ name: n, action: "renamed", to });
      } else if (isDir) {
        if (readdirSync(p).length) continue;
        rmdirSync(p); done.push({ name: n, action: "deleted" });
      } else { unlinkSync(p); done.push({ name: n, action: "deleted" }); }
    } catch { /* left as it is */ }
  }
  return done;
}

/** The per-user temp folder sandboxed commands write to (their $TMPDIR). */
export function sandboxTmp(uid = typeof process.getuid === "function" ? process.getuid() : 0) {
  const d = join(tmpdir(), "coder-sandbox-" + uid);
  try { mkdirSync(d, { recursive: true, mode: 0o700 }); } catch { /* used as it is */ }
  return d;
}

/** Where the sandbox could run: "seatbelt", "bwrap" (with its path), or null (and why). */
export function sandboxKind({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  if (platform === "darwin") return exists("/usr/bin/sandbox-exec") ? { kind: "seatbelt", bin: "/usr/bin/sandbox-exec" } : { kind: null, why: "sandbox-exec was not found" };
  if (platform === "linux") {
    for (const d of String(env.PATH || "").split(delimiter).filter(Boolean)) { const b = join(d, "bwrap"); if (exists(b)) return { kind: "bwrap", bin: b }; }
    return { kind: null, why: "bubblewrap (bwrap) is not installed" };
  }
  return { kind: null, why: "the sandbox does not run on " + (platform === "win32" ? "Windows" : platform) };
}

const sbq = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
/** A path and, when it differs, its real place ("when a denied path passes through a symlink, the sandbox also denies the path's real location"). */
const both = (p) => [...new Set([p, real(p)])];
const under = (p, dir) => p === dir || p.startsWith(dir === "/" ? "/" : dir + "/");
/** A list's plain paths, and its wildcard entries (`{ glob }`, from the settings reader: used on macOS only). */
const plain = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === "string" && x) : []);
const globs = (xs) => (Array.isArray(xs) ? xs.filter((x) => x && typeof x === "object" && typeof x.glob === "string" && x.glob.startsWith("/")).map((x) => x.glob) : []);
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

/**
 * THE WHOLE CONFIG, every key with its default (the contract's object: what the settings reader gives, with the newer keys
 * filled in when an older reader made it), and the chat's own added folders joined to `dirs` ("any directories you've added
 * with `--add-dir`, `/add-dir`, or `permissions.additionalDirectories`").
 */
export function fullConfig(cfg, extraDirs = []) {
  const c = {
    enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], credHidden: [], credOpen: [],
    autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, allowLocalBinding: false, allowUnixSockets: [], allowAllUnixSockets: false, allowMachLookup: [],
    weakerNested: false, weakerNetwork: false, allowAppleEvents: false, allowNestedUserns: false, allowNewRepos: false, sources: {}, ignored: [], problems: [],
    maskEnv: [], maskFiles: [], tlsTerminate: null, allowPlaintextInject: false, awsPairs: null, sigv4: {},
    ...(cfg && typeof cfg === "object" ? cfg : {}),
  };
  c.dirs = [...new Set([...plain(c.dirs), ...plain(extraDirs).filter((d) => isAbsolute(d))])];
  return c;
}

/**
 * Read rules in the order they apply: wider first, narrower last, so the narrower one wins (Seatbelt and bwrap: last match).
 * With the credential locations hidden by default (`credHidden`, and the files in them that stay readable, `credOpen`:
 * coder-sandbox-config.mjs, safety item 4 of 2026-12-15).
 */
export function readRules(cfg) {
  const rules = [...plain(cfg.denyRead).map((p) => ({ p, deny: true })), ...plain(cfg.credHidden).map((p) => ({ p, deny: true })), ...plain(cfg.allowRead).map((p) => ({ p, deny: false })), ...plain(cfg.credOpen).map((p) => ({ p, deny: false }))];
  return rules.sort((a, b) => a.p.length - b.p.length || (a.deny ? 1 : 0) - (b.deny ? 1 : 0));
}

/** The writable folders: the working folder, the temp folder, added folders, allowWrite and the default ones (npm's logs). */
export const writableOf = (cfg, folder, tmp) => [...new Set([folder, tmp, ...plain(cfg.dirs), ...plain(cfg.allowWrite), ...plain(cfg.defaultWrite)])];

/**
 * THE FIRST SEATBELT PROFILE (macOS, 2026-12-02), still the one in use (MAC_PROFILE_DEFAULT). Everything is allowed but: writes
 * outside the writable folders (and the protected paths and denyWrite inside them), reads of denyRead (allowRead re-opening
 * narrower paths), and the network, but for the local bridge when there are allowed domains.
 */
export function seatbeltProfile(cfg, { folder, home, tmp, socket = "" }) {
  const L = ["(version 1)", "(allow default)"];
  if (!cfg.fsDisabled) {
    L.push("(deny file-write*)");
    L.push("(allow file-write* " + writableOf(cfg, folder, tmp).flatMap(both).map((p) => "(subpath " + sbq(p) + ")").join(" ") + " (literal \"/dev/null\") (literal \"/dev/stdout\") (literal \"/dev/stderr\") (literal \"/dev/tty\") (regex #\"^/dev/fd/\") (regex #\"^/dev/ttys\"))");
    const noWrite = [...protectedPaths(folder, home, cfg.protectExtra), ...bareRepoPaths(folder), ...plain(cfg.denyWrite)].flatMap(both);
    if (noWrite.length) L.push("(deny file-write* " + noWrite.map((p) => "(subpath " + sbq(p) + ")").join(" ") + ")");
    for (const r of readRules(cfg)) L.push("(" + (r.deny ? "deny" : "allow") + " file-read* " + both(r.p).map((p) => "(subpath " + sbq(p) + ")").join(" ") + ")");
  }
  L.push("(deny network*)");
  // (Name lookups through the system's own service, and the bridge's own loopback port, only with a proxy to reach.)
  L.push("(allow network* (remote unix-socket (path-literal \"/private/var/run/mDNSResponder\")))");
  if (socket) {
    L.push("(allow network* (remote unix-socket (path-literal " + sbq(socket) + ")))");
    L.push("(allow network-bind (local ip \"localhost:*\"))", "(allow network-inbound (local ip \"localhost:*\"))", "(allow network-outbound (remote ip \"localhost:*\"))");
  }
  return L.join("\n");
}

/**
 * WHICH macOS PROFILE RUNS: "legacy" (the first one, above) until the owner's Mac self-test of the new one passes; then this
 * one word becomes "strict" and the new profile runs for everyone. Until then: `macProfile: "strict"` to makeLocalSandbox, or
 * CODER_SANDBOX_MAC_PROFILE=strict in the runner's environment. The self-test always tries the new one.
 */
export const MAC_PROFILE_DEFAULT = "legacy";

// ── The rules below, down to the end of SEATBELT_BASE, are copied from the reference engine: ─────────────────────────────────
//   @anthropic-ai/sandbox-runtime v0.0.83, src/sandbox/macos-sandbox-utils.ts (generateSandboxProfile) and
//   src/sandbox/sandbox-utils.ts (DANGEROUS_FILES, SANDBOX_OWN_WRITE_PATHS), https://github.com/anthropics/sandbox-runtime
//   Copyright 2025 Anthropic. Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except
//   in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
//   Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an
//   "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// Changed here: the rules are kept as a list of lines; the proxy is reached through a Unix socket and a bridge on a few
// loopback ports inside the sandbox, in place of the reference engine's proxy ports; Coder's own protected paths are added.
export const SEATBELT_BASE = [
  "; Essential permissions - based on Chrome sandbox policy",
  "; Process permissions",
  "(allow process-exec)",
  "(allow process-fork)",
  "(allow process-info* (target same-sandbox))",
  "(allow signal (target same-sandbox))",
  "(allow mach-priv-task-port (target same-sandbox))",
  "",
  "; User preferences",
  "(allow user-preference-read)",
  "",
  "; Mach IPC - specific services only (no wildcard)",
  "(allow mach-lookup",
  '  (global-name "com.apple.audio.systemsoundserver")',
  '  (global-name "com.apple.distributed_notifications@Uv3")',
  '  (global-name "com.apple.FontObjectsServer")',
  '  (global-name "com.apple.fonts")',
  '  (global-name "com.apple.logd")',
  '  (global-name "com.apple.lsd.mapdb")',
  '  (global-name "com.apple.PowerManagement.control")',
  '  (global-name "com.apple.system.logger")',
  '  (global-name "com.apple.system.notification_center")',
  '  (global-name "com.apple.system.opendirectoryd.libinfo")',
  '  (global-name "com.apple.system.opendirectoryd.membership")',
  '  (global-name "com.apple.bsd.dirhelper")',
  '  (global-name "com.apple.securityd.xpc")',
  '  (global-name "com.apple.coreservices.launchservicesd")',
  ")",
  "",
  "; POSIX IPC - shared memory",
  "(allow ipc-posix-shm)",
  "",
  "; POSIX IPC - semaphores for Python multiprocessing",
  "(allow ipc-posix-sem)",
  "",
  "; IOKit - specific operations only",
  "(allow iokit-open",
  '  (iokit-registry-entry-class "IOSurfaceRootUserClient")',
  '  (iokit-registry-entry-class "RootDomainUserClient")',
  '  (iokit-user-client-class "IOSurfaceSendRight")',
  ")",
  "",
  "; IOKit properties",
  "(allow iokit-get-properties)",
  "",
  "; Specific safe system-sockets, doesn't allow network access",
  "(allow system-socket (require-all (socket-domain AF_SYSTEM) (socket-protocol 2)))",
  "",
  "; sysctl - specific sysctls only",
  "(allow sysctl-read",
  ...["hw.activecpu", "hw.busfrequency_compat", "hw.byteorder", "hw.cacheconfig", "hw.cachelinesize_compat", "hw.cpufamily", "hw.cpufrequency", "hw.cpufrequency_compat", "hw.cputype", "hw.l1dcachesize_compat", "hw.l1icachesize_compat", "hw.l2cachesize_compat", "hw.l3cachesize_compat", "hw.logicalcpu", "hw.logicalcpu_max", "hw.machine", "hw.memsize", "hw.ncpu", "hw.nperflevels", "hw.packages", "hw.pagesize_compat", "hw.pagesize", "hw.physicalcpu", "hw.physicalcpu_max", "hw.tbfrequency_compat", "hw.vectorunit", "kern.argmax", "kern.bootargs", "kern.hostname", "kern.maxfiles", "kern.maxfilesperproc", "kern.maxproc", "kern.ngroups", "kern.osproductversion", "kern.osrelease", "kern.ostype", "kern.osvariant_status", "kern.osversion", "kern.secure_kernel", "kern.tcsm_available", "kern.tcsm_enable", "kern.usrstack64", "kern.version", "kern.willshutdown", "machdep.cpu.brand_string", "machdep.ptrauth_enabled", "security.mac.lockdown_mode_state", "sysctl.proc_cputype", "vm.loadavg"].map((n) => '  (sysctl-name "' + n + '")'),
  ...["hw.optional.arm", "hw.optional.arm.", "hw.optional.armv8_", "hw.perflevel", "kern.proc.all", "kern.proc.pgrp.", "kern.proc.pid.", "machdep.cpu.", "net.routetable."].map((n) => '  (sysctl-name-prefix "' + n + '")'),
  ")",
  "",
  "; V8 thread calculations",
  "(allow sysctl-write",
  '  (sysctl-name "kern.tcsm_enable")',
  ")",
  "",
  "; Distributed notifications",
  "(allow distributed-notification-post)",
  "",
  "; Specific mach-lookup permissions for security operations",
  '(allow mach-lookup (global-name "com.apple.SecurityServer"))',
  "",
  "; File I/O on device files",
  '(allow file-ioctl (literal "/dev/null"))',
  '(allow file-ioctl (literal "/dev/zero"))',
  '(allow file-ioctl (literal "/dev/random"))',
  '(allow file-ioctl (literal "/dev/urandom"))',
  '(allow file-ioctl (literal "/dev/dtracehelper"))',
  '(allow file-ioctl (literal "/dev/tty"))',
  "",
  "(allow file-ioctl file-read-data file-write-data",
  "  (require-all",
  '    (literal "/dev/null")',
  "    (vnode-type CHARACTER-DEVICE)",
  "  )",
  ")",
];
/** What a sandboxed command may always write, besides its folders (the reference engine's own list, less its temp folder). */
export const SEATBELT_OWN_WRITES = ["/dev/stdout", "/dev/stderr", "/dev/null", "/dev/tty", "/dev/dtracehelper", "/dev/autofs_nowait"];
/** Names write-denied anywhere beneath the working folder on macOS (the reference engine's DANGEROUS_FILES and directories, and Coder's other shell start-up files). */
export const MAC_DENY_NAMES = { files: [".gitconfig", ".gitmodules", ".bashrc", ".bash_profile", ".bash_login", ".zshrc", ".zprofile", ".zshenv", ".zlogin", ".profile", ".ripgreprc", ".mcp.json"], dirs: [".vscode", ".idea", ".coder/commands", ".coder/agents"] };
// ── (end of the copied rules) ────────────────────────────────────────────────────────────────────────────────────────────────

const rxLit = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * A WILDCARD PATH AS A REGULAR EXPRESSION (the reference engine's globToRegex): `*` any characters but "/", `**` any
 * characters (and `**` with a slash after it also nothing), `?` one character but "/", `[abc]` one of a set.
 */
export function globToRegex(glob) {
  const g = String(glob || "");
  let out = "^";
  for (let i = 0; i < g.length;) {
    const ch = g[i];
    if (ch === "*") {
      if (g[i + 1] === "*") { if (g[i + 2] === "/") { out += "(.*/)?"; i += 3; } else { out += ".*"; i += 2; } }
      else { out += "[^/]*"; i++; }
    } else if (ch === "?") { out += "[^/]"; i++; }
    else if (ch === "[") {
      const close = g.indexOf("]", i + 2);
      if (close < 0) { out += "\\["; i++; } else { out += "[" + g.slice(i + 1, close).replace(/[.^$+{}()|\\]/g, "\\$&") + "]"; i = close + 1; }
    } else { out += rxLit(ch); i++; }
  }
  return out + "$";
}
/** The same for a deny: what matches, and everything beneath it (a trailing `/**` says the same). */
export const denyGlobRegex = (glob) => globToRegex(String(glob || "").replace(/\/\*\*$/, "")).slice(0, -1) + "(/.*)?$";
/** A name anywhere beneath a folder: the folder is a name on disk (kept as it is), only the tail is a pattern. */
const beneath = (dir, tail) => "^" + rxLit(dir) + denyGlobRegex("/" + tail).slice(1);
/** The repositories already in a folder, up to two levels down (not under a name that starts with a dot): allowNewRepositories. */
export function nestedRepos(dir) {
  const out = [], names = (d) => { try { return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => d + "/" + e.name); } catch { return []; } };
  for (const a of names(dir)) { if (existsSync(a + "/.git")) out.push(a); for (const b of names(a)) if (existsSync(b + "/.git")) out.push(b); }
  return out;
}
const ancestors = (p) => { const out = []; let d = dirname(p); while (d !== "/" && d !== "." && dirname(d) !== d) { out.push(d); d = dirname(d); } return out; };
const sub = (p) => "(subpath " + JSON.stringify(p) + ")";
const lit = (p) => "(literal " + JSON.stringify(p) + ")";
const rgx = (r) => "(regex " + JSON.stringify(r) + ")";
/** One rule for each of `ops` on any path matching one of `filters`, with the run's tag on a deny; nothing for no filters (a rule with no filter would match every path). */
function rule(action, ops, filters, tag) {
  const f = [...new Set(filters)];
  if (!f.length) return [];
  return ["(" + action + " " + ops.join(" "), ...f.map((x) => "  " + x), action === "deny" && tag ? '  (with message "' + tag + '"))' : ")"];
}

/**
 * THE NEW SEATBELT PROFILE (macOS): nothing is allowed but what is listed (the reference engine's `(deny default)`).
 *   - What everyday tools need to start (zsh, git, node, npm, brew, python): SEATBELT_BASE, as the reference engine has it.
 *   - Apple Events only with `allowAppleEvents` ("The sandbox blocks Apple Events by default"); extra Mach services only with
 *     `allowMachLookup`; the trust service only with `enableWeakerNetworkIsolation`.
 *   - Network: nothing but the proxy's Unix socket and the bridge's own loopback ports (`ports`); no name lookups, so
 *     `curl --noproxy '*' https://example.com` "Fails with `Could not resolve host`"; localhost only with `allowLocalBinding`;
 *     other Unix sockets by `allowUnixSockets` / `allowAllUnixSockets`.
 *   - Reads: everything, less denyRead (allowRead re-opening a narrower path, "the rule with the narrower path applies").
 *   - Writes: the writable folders and a few devices; the protected paths and denyWrite stay denied, with their real places,
 *     and may not be moved or replaced either.
 */
export function seatbeltProfileStrict(cfg, { folder, home, tmp, socket = "", ports = [], tag = "CODERSBX" }) {
  const L = ["(version 1)", '(deny default (with message "' + tag + '"))', "", "; LogTag: " + tag, "", ...SEATBELT_BASE, ""];
  if (cfg.weakerNetwork) L.push("; trustd.agent - needed for Go TLS certificate verification (weaker network isolation)", '(allow mach-lookup (global-name "com.apple.trustd.agent"))');
  if (cfg.allowAppleEvents) L.push("; Apple Events - opt-in; needed for open/osascript to talk to other apps (appleeventsd)", "(allow appleevent-send)", '(allow mach-lookup (global-name "com.apple.coreservices.appleevents"))', "(allow lsopen)", '(allow mach-lookup (global-name "com.apple.CoreServices.coreservicesd"))', '(allow mach-lookup (global-name "com.apple.coreservices.quarantine-resolver"))');
  for (const name of plain(cfg.allowMachLookup)) L.push(name.endsWith("*") ? "(allow mach-lookup (global-name-prefix " + JSON.stringify(name.slice(0, -1)) + "))" : "(allow mach-lookup (global-name " + JSON.stringify(name) + "))");

  // (`noKeychain`, a skill's script: not the system's own password store by its services either; the later rule wins. 2026-12-26.)
  if (cfg.noKeychain) L.push("; Saved passwords - never", '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc") (global-name "com.apple.secd"))');

  L.push("", "; Network");
  if (cfg.allowLocalBinding) L.push('(allow network-bind (local ip "*:*"))', '(allow network-inbound (local ip "*:*"))', '(allow network-outbound (remote ip "localhost:*"))');
  const socks = [...(socket ? both(socket) : []), ...(cfg.allowAllUnixSockets ? [] : plain(cfg.allowUnixSockets).flatMap(both))];
  if (cfg.allowAllUnixSockets) L.push("(allow system-socket (socket-domain AF_UNIX))", '(allow network-bind (local unix-socket (path-regex #"^/")))', '(allow network-outbound (remote unix-socket (path-regex #"^/")))');
  else if (socks.length) {
    L.push("(allow system-socket (socket-domain AF_UNIX))");
    for (const s of plain(cfg.allowUnixSockets).flatMap(both)) L.push("(allow network-bind (local unix-socket " + sub(s) + "))");
    for (const s of socks) L.push("(allow network-outbound (remote unix-socket " + sub(s) + "))");
  }
  // (The bridge inside the sandbox, on one of these loopback ports: where the reference engine has its proxy's port.)
  if (socket) for (const p of ports) L.push('(allow network-bind (local ip "localhost:' + p + '"))', '(allow network-inbound (local ip "localhost:' + p + '"))', '(allow network-outbound (remote ip "localhost:' + p + '"))');

  L.push("", "; File read");
  L.push("(allow file-read*)");
  const roots = cfg.fsDisabled ? [] : writableOf(cfg, folder, tmp).flatMap(both);
  const rootFilters = [...roots.map(sub), ...(cfg.fsDisabled ? [] : globs(cfg.allowWrite).map((g) => rgx(globToRegex(g))))];
  if (!cfg.fsDisabled) {
    const rr = readRules(cfg);
    for (const r of rr) L.push(...rule(r.deny ? "deny" : "allow", ["file-read*"], both(r.p).map(sub), tag));
    // (Wildcards: allows first, denies last, so "A wildcard deny holds inside a wider allow the same way an exact path does".)
    L.push(...rule("allow", ["file-read*"], globs(cfg.allowRead).map((g) => rgx(globToRegex(g))), tag));
    L.push(...rule("deny", ["file-read*"], globs(cfg.denyRead).map((g) => rgx(denyGlobRegex(g))), tag));
    const denied = rr.filter((r) => r.deny).flatMap((r) => both(r.p));
    if (denied.includes("/")) L.push('(allow file-read* (literal "/"))');
    if (denied.length || globs(cfg.denyRead).length) {
      // (So a path inside a denied region can still be walked to; and a denied path may not be moved out from under its deny.)
      L.push("(allow file-read-metadata", "  (vnode-type DIRECTORY))");
      L.push(...rule("deny", ["file-write-unlink", "file-write-create"], [...denied.map(sub), ...globs(cfg.denyRead).map((g) => rgx(denyGlobRegex(g))), ...denied.flatMap(ancestors).map(lit)], tag));
      L.push(...rule("allow", ["file-write-unlink", "file-write-create"], rootFilters, tag));
    }
  }

  L.push("", "; File write");
  if (cfg.fsDisabled) L.push("(allow file-write*)");
  else {
    L.push(...rule("allow", ["file-write*"], [...rootFilters, ...SEATBELT_OWN_WRITES.map(sub)], tag));
    const noWrite = [...protectedPaths(folder, home, cfg.protectExtra), ...bareRepoPaths(folder), ...plain(cfg.denyWrite)].flatMap(both);
    const here = [folder, ...plain(cfg.worktreeDirs)].flatMap(both);
    const patterns = [
      ...globs(cfg.denyWrite).map((g) => denyGlobRegex(g)),
      ...here.flatMap((d) => [...MAC_DENY_NAMES.files.map((n) => beneath(d, "**/" + n)), ...MAC_DENY_NAMES.dirs.map((n) => beneath(d, "**/" + n)), beneath(d, "**/.git/hooks"), beneath(d, "**/.git/config")]),
    ];
    const filters = [...noWrite.map(sub), ...patterns.map(rgx)];
    L.push(...rule("deny", ["file-write*"], filters, tag));
    L.push(...rule("deny", ["file-write-unlink", "file-write-create"], [...filters, ...here.map(lit), ...noWrite.flatMap(ancestors).map(lit)], tag));
    // (`allowNewRepositories`, the person's own file only: a clone or `git init` in a new folder up to two levels inside the
    // chat's folder may write its .git/hooks and .git/config, never under a name that starts with a dot; a repository already
    // there keeps its own locked. The later rule wins. Claude Code 2.1.346; 2026-12-22.)
    if (cfg.allowNewRepos) {
      L.push(...rule("allow", ["file-write*"], here.map((d) => rgx("^" + rxLit(d) + "/[^./][^/]*(/[^./][^/]*)?/\\.git/(hooks|config)(/.*)?$")), tag));
      const old = [folder, ...plain(cfg.worktreeDirs)].flatMap(nestedRepos).flatMap(both);
      L.push(...rule("deny", ["file-write*"], old.flatMap((d) => [sub(d + "/.git/hooks"), sub(d + "/.git/config")]), tag));
    }
    // (A read-denied path inside a writable folder stays where it is: the re-allow above must not let it be renamed away.)
    const inside = readRules(cfg).filter((r) => r.deny).flatMap((r) => both(r.p)).filter((p) => roots.some((w) => p !== w && under(p, w)));
    L.push(...rule("deny", ["file-write-unlink"], [...inside.map(sub), ...inside.flatMap((p) => ancestors(p).filter((a) => roots.some((w) => a !== w && under(a, w)))).map(lit)], tag));
  }
  return L.join("\n");
}

/** Bubblewrap's first arguments: the namespaces, the machine read-only (or as it is, with `filesystem.disabled`), /dev and /proc. */
export function bwrapBase(cfg, canDisableUserns = true) {
  const a = ["--die-with-parent", "--unshare-net", "--unshare-pid", "--new-session", "--unshare-user"];
  if (!cfg.allowNestedUserns && !cfg.weakerNested && canDisableUserns) a.push("--disable-userns");
  a.push(...(cfg.fsDisabled ? ["--bind", "/", "/"] : ["--ro-bind", "/", "/"]), "--dev", "/dev");
  // (`sealHidden`, a skill's script: not the memory other programs share by System V's calls either. 2026-12-26.)
  if (cfg.sealHidden) a.unshift("--unshare-ipc");
  // ("bubblewrap can't mount a fresh /proc filesystem" in an unprivileged container: enableWeakerNestedSandbox binds the existing one.)
  a.push(...(cfg.weakerNested ? ["--bind", "/proc", "/proc"] : ["--proc", "/proc"]));
  return a;
}
/** Where a path leads, whether or not all of it is there: the longest part that is, its links followed, and the rest as named. */
const leadsTo = (p) => { let at = p, rest = ""; for (;;) { try { return join(realpathSync(at), rest); } catch { /* not there */ } const up = dirname(at); if (up === at) return p; rest = join(basename(at), rest); at = up; } };
const NO_DIR = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
/** Names a placeholder holds as an empty folder: a file there "breaks tools that expect a directory". */
const DIR_NAMES = new Set([".vscode", ".idea", "hooks", "skills", "agents", "commands", "workflows", ".coder"]);

/**
 * BUBBLEWRAP'S ARGUMENTS (Linux) -> { args, held }. Its own network, process and user namespaces (no route out; "commands in
 * the sandbox can't create user namespaces by default", lifted by `allowNestedUserNamespaces`); the whole machine read-only;
 * then, parents before what is inside them: the writable folders bound writable, an allowRead path bound back in after its
 * wider deny (writable where it lies in a writable folder), the protected paths and denyWrite bound read-only, a denied folder
 * hidden under an empty one and a denied file under /dev/null. A protected or denyWrite path that does not exist yet, inside a
 * writable folder, gets a placeholder at its first missing part (/dev/null for a file, an empty read-only folder where a
 * folder belongs): `held` lists them, to be removed afterwards. As the reference engine, .git's hooks and config are held
 * only where .git is a folder. Wildcard entries are not applied on Linux.
 */
export function bwrapPlan(cfg, { folder, home, tmp, socket = "", exists = existsSync, isDir = NO_DIR, emptyDir = "", isHeld = () => false, canDisableUserns = true }) {
  const a = bwrapBase(cfg, canDisableUserns);
  const held = [];
  if (!cfg.fsDisabled) {
    const ops = [];
    const roots = writableOf(cfg, folder, tmp).filter((p) => exists(p));
    const rootsReal = [...new Set(roots.flatMap(both))];
    const inRoot = (p) => rootsReal.some((w) => under(p, w));
    for (const p of roots) ops.push({ p, rank: 0, args: ["--bind", p, p] });
    const denies = [...new Set([...protectedPaths(folder, home, cfg.protectExtra), ...plain(cfg.denyWrite)])];
    const gitIsDir = exists(join(folder, ".git")) && isDir(join(folder, ".git"));
    const decided = [];
    // (With `sealHidden`, a protected path inside a hidden folder stays hidden: bound back read-only it could be read.)
    const rr = cfg.sealHidden ? readRules(cfg).flatMap((x) => both(x.p).map((q) => ({ q, deny: x.deny }))) : [];
    const shut = (p) => { let best = null; for (const x of rr) if (under(p, x.q) && (!best || x.q.length >= best.q.length)) best = x; return !!best && best.deny; };
    for (const p0 of denies) {
      // (With `sealHidden`, where the path leads counts, a link on the way followed: to a hidden place, it stays hidden; to one that can
      // only be read, there is nothing to hold.)
      const p = cfg.sealHidden && !exists(p0) ? leadsTo(p0) : p0;
      if (cfg.sealHidden && (shut(leadsTo(p0)) || (p !== p0 && !inRoot(p)))) continue;
      if (exists(p) && !isHeld(p)) { const r = real(p); ops.push({ p: r, rank: 2, args: ["--ro-bind", r, r] }); continue; }
      if (!inRoot(p)) continue; // (read-only there already)
      // (A link that leads nowhere cannot carry a mount: bubblewrap would refuse to start. Left as it is.)
      try { if (lstatSync(p).isSymbolicLink()) continue; } catch { /* nothing there: the usual case */ }
      if ((p0 === join(folder, ".git", "hooks") || p0 === join(folder, ".git", "config")) && !gitIsDir) continue;
      let dest = p;
      while (dirname(dest) !== dest && (!exists(dirname(dest)) || isHeld(dirname(dest)))) dest = dirname(dest);
      if (!inRoot(dest) || rootsReal.includes(dest)) continue;
      if (decided.some((d) => under(dest, d))) continue;
      decided.push(dest);
      const kind = emptyDir && (dest !== p || DIR_NAMES.has(basename(dest))) ? "dir" : "file";
      ops.push({ p: dest, rank: 2, args: ["--ro-bind", kind === "dir" ? emptyDir : "/dev/null", dest] });
      held.push({ dest, kind });
    }
    // (The bare-repository entries that exist are held read-only; one that does not can be created: bareRepoCleanup after.)
    for (const p of bareRepoPaths(folder, { existingOnly: true, exists })) if (inRoot(p) && !isHeld(p) && !(cfg.sealHidden && shut(leadsTo(p)))) { const r = real(p); ops.push({ p: r, rank: 2, args: ["--ro-bind", r, r] }); }
    const noWrite = denies.flatMap(both);
    for (const r of readRules(cfg)) for (const p of both(r.p)) {
      if (!exists(p)) continue;
      if (r.deny) ops.push({ p, rank: 3, args: isDir(p) ? ["--tmpfs", p] : ["--ro-bind", "/dev/null", p] });
      else ops.push({ p, rank: 1, args: [inRoot(p) && !noWrite.some((d) => under(p, d)) ? "--bind" : "--ro-bind", p, p] });
    }
    ops.sort((x, y) => x.p.length - y.p.length || x.rank - y.rank);
    const seen = new Set();
    // (`sealHidden`, a skill's script: what a hidden folder shows can't be written either, or a file saved there would be lost without a
    // word. Last, once what is opened inside one is in its place. 2026-12-26.)
    if (cfg.sealHidden) for (const o of ops.filter((x) => x.args[0] === "--tmpfs" && !ops.some((y) => y.p === x.p && /^--(?:ro-)?bind/.test(y.args[0])))) ops.push({ p: o.p, rank: 9, args: ["--remount-ro", o.p] });
    for (const o of ops) { const k = o.args.join("\0"); if (seen.has(k)) continue; seen.add(k); a.push(...o.args); }
  }
  if (socket) a.push("--bind", dirname(socket), dirname(socket));
  return { args: a, held };
}
/** (The arguments alone.) */
export const bwrapArgs = (cfg, o) => bwrapPlan(cfg, o).args;

const hostName = (h) => String(h || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
const entryMatch = (host, port) => (d) => {
  let name = String(d || "").toLowerCase(), p = "";
  const m = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(name);
  if (m) { name = m[1].replace(/^\[|\]$/g, ""); p = m[2] || ""; }
  name = name.replace(/\.$/, "");
  if (p && String(port) !== p) return false;
  if (name.startsWith("*.")) return host.endsWith(name.slice(1));
  return host === name;
};
/** Whether a host is in deniedDomains ("A connection to a host in deniedDomains is refused in every permission mode too"; a trailing dot is the same host). */
export function hostDenied(host, port, cfg) { return (cfg.deniedDomains || []).some(entryMatch(hostName(host), port)); }
/** Whether a host may be reached: not in deniedDomains, and in allowedDomains ("*.example.com" also matches example.com's subdomains; "host:port" one port). */
export function hostAllowed(host, port, cfg) {
  const match = entryMatch(hostName(host), port);
  if ((cfg.deniedDomains || []).some(match)) return false;
  return (cfg.allowedDomains || []).some(match);
}

/**
 * WHAT KIND OF LOCAL ADDRESS ("Local addresses include loopback addresses such as `127.0.0.1`, link-local addresses such as
 * the `169.254.169.254` cloud metadata endpoint, and addresses assigned to your own machine"): "" for any other ("An allowed
 * intranet hostname that resolves to a private range such as `10.0.0.0/8` connects").
 */
export function localAddressKind(address, own = null) {
  const a = String(address || "").toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  const x = v4 ? v4[1] : a;
  if (/^127\./.test(x) || x === "::1" || /^0\./.test(x) || x === "::") return "a loopback address";
  if (/^169\.254\./.test(x) || /^fe[89ab][0-9a-f]:/.test(x)) return "a link-local address";
  let mine = own;
  if (!mine) { mine = []; try { for (const l of Object.values(networkInterfaces())) for (const i of l || []) mine.push(String(i.address).toLowerCase()); } catch { /* none known */ } }
  return mine.includes(x) ? "an address of this computer" : "";
}

/** How long a held connection waits for the person's answer before it is refused (the proxy's own limit; the card may end sooner). */
export const HOST_WAIT_MS = 300_000;

/**
 * THE SANDBOX'S PROXY, outside the sandbox, on a Unix socket only. HTTP CONNECT (HTTPS and other TCP) and plain HTTP requests,
 * each host checked: a deniedDomains host is refused; an allowed one (the list, or `allowed(host, port)`: sites allowed for
 * this chat) goes through; any other is HELD while `ask({ host, port })` is answered ("the command stays in the sandbox and
 * waits for a decision"), unless there is no one to ask or `strictAllowlist` is on ("denies sandboxed commands access to any
 * host outside the allowlist instead of prompting"). One question per host at a time; no answer in `waitMs` is a refusal.
 * "After a hostname passes the allowlist, the sandbox proxy resolves it and refuses the connection when the name resolves
 * only to local addresses" ("localhost" and "*.localhost" excepted; a connection to an IP address is decided by the list).
 * `note({ host, port, why })` hears each refusal. `cfg` may be a function, read for each connection.
 * MASKING (2026-12-07): `mask()` → null, or { view, authority, upstreamCa }. With an `authority` (network.tlsTerminate) an
 * allowed CONNECT whose first bytes are a TLS hello is terminated here with a certificate for the host, a verified TLS
 * connection is made to the real host, and each request in it is rewritten (rewriteRequest: sentinels swapped for real values
 * where the entry may go, SigV4 re-signed). Bytes that are not TLS go through as they are. With `view.plaintext`
 * (allowPlaintextInject) plain-HTTP requests are rewritten too. -> { socket, ready, close() }.
 */
export function startProxy(cfg, { dir, ask = null, allowed = null, note = null, waitMs = HOST_WAIT_MS, lookupFn = lookup, own = null, mask = null } = {}) {
  const waitNow = () => Math.max(1, Number(typeof waitMs === "function" ? waitMs() : waitMs) || HOST_WAIT_MS);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // (A short name: a Unix socket's path is limited to about 100 bytes on macOS.)
  const socket = join(dir, "p-" + process.pid + "-" + Math.random().toString(36).slice(2, 8) + ".s");
  const now = () => (typeof cfg === "function" ? cfg() : cfg);
  const said = (o) => { try { if (note) note({ ...o, at: Date.now() }); } catch { /* the note is not the proxy's job */ } };
  const mine403 = (why) => "HTTP/1.1 403 Forbidden\r\nX-Proxy-Error: sandbox-credential-mask\r\nContent-Type: text/plain\r\nConnection: close\r\nContent-Length: " + Buffer.byteLength(why) + "\r\n\r\n" + why;
  const rewrite = (view, host, port) => (req) => { const r = rewriteRequest(req, { host, port, view }); return r.refuse ? r : requestBytes(r); };
  /** An allowed CONNECT, terminated: the client's TLS ends here, a new one goes to the host, each request rewritten. */
  const terminate = async (sock, rest, host, port, addr, mv) => {
    sock.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    const first = rest.length ? rest : await new Promise((ok) => { sock.once("data", ok); sock.once("close", () => ok(null)); sock.resume(); });
    sock.pause();
    if (!first || sock.destroyed) return;
    if (first[0] !== 0x16) { // (not TLS: as it is)
      const up = netConnect({ host: addr, port }, () => { up.write(first); sock.pipe(up); up.pipe(sock); sock.resume(); });
      up.on("error", () => sock.destroy()); sock.on("error", () => up.destroy()); sock.on("close", () => up.destroy());
      return;
    }
    const h = hostName(host);
    const d = new Duplex({ read() { sock.resume(); }, write(c, e, cb) { sock.write(c, cb); }, final(cb) { sock.end(); cb(); }, destroy(err, cb) { sock.destroy(); cb(err); } });
    d.push(first);
    sock.on("data", (c) => { if (!d.push(c)) sock.pause(); });
    sock.on("end", () => d.push(null));
    sock.on("error", () => d.destroy());
    let leaf;
    try { leaf = mv.authority.issue(h); } catch { return sock.destroy(); }
    const inner = new TLSSocket(d, { isServer: true, secureContext: createSecureContext({ cert: leaf.cert, key: leaf.key }), ALPNProtocols: ["http/1.1"] });
    // (The real host is checked as usual: the real value never goes to a host whose certificate does not verify.)
    const up = tlsConnect({ host: addr, port, servername: isIP(h) ? undefined : h, ALPNProtocols: ["http/1.1"], ...(mv.upstreamCa ? { ca: mv.upstreamCa } : {}) });
    up.on("secureConnect", () => {
      up.pipe(inner);
      pumpRequests(inner, up, rewrite(mv.view, h, port), { refuse: (why) => { try { inner.end(mine403(why)); } catch { /* gone */ } up.destroy(); said({ host: h, port, why: "mask" }); } });
    });
    up.on("error", () => inner.destroy());
    inner.on("error", () => up.destroy());
    inner.on("close", () => up.destroy());
  };
  const refuse = (sock, why) => { try { sock.end("HTTP/1.1 403 Forbidden\r\nX-Proxy-Error: blocked-by-allowlist\r\nContent-Type: text/plain\r\nContent-Length: " + Buffer.byteLength(why) + "\r\n\r\n" + why); } catch { /* gone */ } };
  const where = async (host, port) => {
    const h = host.replace(/^\[|\]$/g, "");
    if (isIP(h)) return h;
    if (h === "localhost" || h.endsWith(".localhost")) return "127.0.0.1";
    const all = await lookupFn(h, { all: true });
    const ok = all.find((x) => !localAddressKind(x.address, own));
    if (ok) return ok.address;
    // ("To let a name resolve to a refused address, add that IP address to allowedDomains".)
    const listed = all.find((x) => hostAllowed(x.address, port, now()));
    if (listed) return listed.address;
    const e = new Error("local"); e.kind = (all[0] && localAddressKind(all[0].address, own)) || "a local address"; throw e;
  };
  const waiting = new Map();
  /** "allow", or why not: "denied" (deniedDomains), "not-allowed" (no one to ask, or strict), "refused" (the person said no), "timeout". */
  const decide = async (host, port) => {
    const c = now();
    if (hostDenied(host, port, c)) return "denied";
    if (hostAllowed(host, port, c) || (allowed && allowed(hostName(host), port))) return "allow";
    if (c.strictAllowlist || typeof ask !== "function") return "not-allowed";
    const key = hostName(host);
    if (!waiting.has(key)) {
      let timer = null;
      const p = Promise.race([
        Promise.resolve().then(() => ask({ host: key, port })).then((a) => (a === "allow" || a === true ? "allow" : a === "unasked" ? "not-allowed" : "refused"), () => "refused"),
        new Promise((ok) => { timer = setTimeout(() => ok("timeout"), waitNow()); if (typeof timer.unref === "function") timer.unref(); }),
      ]).finally(() => { clearTimeout(timer); waiting.delete(key); });
      waiting.set(key, p);
    }
    return waiting.get(key);
  };
  const server = createServer((sock) => {
    let buf = Buffer.alloc(0);
    const onData = async (d) => {
      buf = Buffer.concat([buf, d]);
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) { if (buf.length > 65536) sock.destroy(); return; }
      sock.removeListener("data", onData);
      sock.pause();
      const head = buf.subarray(0, end).toString("latin1"), rest = buf.subarray(end + 4);
      const [method, target] = head.split("\r\n")[0].split(" ");
      let host = "", port = 0;
      if (method === "CONNECT") { const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(target || ""); if (m) { host = m[1]; port = Number(m[2]); } }
      else { try { const u = new URL(target); host = u.hostname; port = Number(u.port) || 80; } catch { /* bad */ } }
      if (!host) return refuse(sock, "Connection to that host blocked by the sandbox's network allowlist");
      const verdict = await decide(host, port);
      if (sock.destroyed) return;
      if (verdict !== "allow") { said({ host: hostName(host), port, why: verdict }); return refuse(sock, "Connection to " + host + " blocked by the sandbox's network allowlist"); }
      let addr;
      try { addr = await where(host, port); } catch (e) { const kind = (e && e.kind) || "a local address"; said({ host: hostName(host), port, why: "local", kind }); return refuse(sock, "Connection to " + host + " blocked: resolved to " + kind); }
      const mv = typeof mask === "function" ? mask() : null;
      if (mv && mv.authority && method === "CONNECT") return terminate(sock, rest, host, port, addr, mv);
      if (mv && mv.view && mv.view.plaintext && method !== "CONNECT") {
        // ("allowPlaintextInject": plain-HTTP requests rewritten too; each one must be for the same host and port.)
        const h = hostName(host);
        const up = netConnect({ host: addr, port }, () => {
          up.pipe(sock);
          const inner = rewrite(mv.view, h, port);
          pumpRequests(sock, up, (req) => {
            let u;
            try { u = new URL(req.target); } catch { return { refuse: "The sandbox proxy expects a full URL in each plain-HTTP request." }; }
            if (hostName(u.hostname) !== h || (Number(u.port) || 80) !== port) return { refuse: "The sandbox proxy refused a plain-HTTP request for another host on the same connection." };
            return inner({ ...req, target: u.pathname + u.search, headers: req.headers.filter(([k]) => !/^proxy-/i.test(k)) });
          }, { initial: buf, refuse: (why) => { try { sock.end(mine403(why)); } catch { /* gone */ } up.destroy(); } });
          sock.resume();
        });
        up.on("error", () => { try { sock.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n"); } catch { /* gone */ } });
        sock.on("error", () => up.destroy());
        sock.on("close", () => up.destroy());
        return;
      }
      const up = netConnect({ host: addr, port }, () => {
        if (method === "CONNECT") { sock.write("HTTP/1.1 200 Connection Established\r\n\r\n"); if (rest.length) up.write(rest); }
        else { const lines = head.split("\r\n"); try { const u = new URL(target); lines[0] = method + " " + (u.pathname + u.search) + " HTTP/1.1"; } catch { /* as sent */ } up.write(lines.filter((l) => !/^proxy-/i.test(l)).join("\r\n") + "\r\n\r\n"); if (rest.length) up.write(rest); }
        sock.pipe(up); up.pipe(sock); sock.resume();
      });
      up.on("error", () => { try { sock.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n"); } catch { /* gone */ } });
      sock.on("error", () => up.destroy());
      sock.on("close", () => up.destroy());
    };
    sock.on("data", onData);
    sock.on("error", () => {});
  });
  server.listen(socket);
  return { socket, ready: new Promise((ok) => server.once("listening", ok)), close: () => { try { server.close(); } catch { /* closed */ } try { unlinkSync(socket); } catch { /* gone */ } } };
}

/**
 * THE BRIDGE INSIDE THE SANDBOX: a few lines of Node, run with the same Node as the runner, listening on 127.0.0.1 inside the
 * sandbox (its own network namespace on Linux; on macOS one of the few loopback ports its profile names, for as long as the
 * command runs) and passing each connection to the proxy's socket. Its port, printed, is read by the command's shell, which
 * then sets the proxy variables. It is not one of the shell's own jobs (a command's bare `wait` would otherwise wait for it for
 * ever: found by the self-test's line 17), so it is told the shell's process and ends when that is gone.
 */
export const BRIDGE_JS = "const n=require('net');const a=process.argv.slice(1);const pp=Number(a[1])||0;const ps=a.slice(2).map(Number);if(!ps.length)ps.push(0);let i=0;const s=n.createServer(c=>{const u=n.connect(a[0]);c.pipe(u);u.pipe(c);u.on('error',()=>c.destroy());c.on('error',()=>u.destroy());});s.on('error',()=>{i++;if(i<ps.length)s.listen(ps[i],'127.0.0.1');else process.exit(1);});s.on('listening',()=>{process.stdout.write(String(s.address().port)+'\\n');});s.listen(ps[0],'127.0.0.1');if(pp)setInterval(()=>{try{process.kill(pp,0)}catch(e){if(e.code!=='EPERM')process.exit(0)}},1000);";

/**
 * The shell lines that start the bridge and set the proxy variables before the command (only with a proxy). ALL_PROXY is not
 * set: the bridge speaks HTTP only, and a tool that reads ALL_PROXY expects SOCKS.
 * (The port's file is named in $TMPDIR in full: a Mac's `mktemp` alone goes to the system's own temp folder whatever $TMPDIR says,
 * which the sandbox refuses, so on a Mac no sandboxed command reached any site. Found by the real Mac run of 2026-12-22.)
 */
export function bridgeLines(node, socket, ports = []) {
  return "__cbf=\"$(mktemp \"${TMPDIR:-/tmp}/coder-net.XXXXXX\")\"; __cbp=\"$( (ELECTRON_RUN_AS_NODE=1 " + shq(node) + " -e " + shq(BRIDGE_JS) + " " + shq(socket) + " $$" + ports.map((p) => " " + Number(p)).join("") + " >\"$__cbf\" 2>/dev/null </dev/null & echo $!) )\"\n__cbn=0; while [ ! -s \"$__cbf\" ] && [ $__cbn -lt 100 ]; do sleep 0.02; __cbn=$((__cbn+1)); done; __port=\"$(head -n1 \"$__cbf\")\"; rm -f \"$__cbf\"\n"
    + "trap 'kill $__cbp 2>/dev/null' EXIT\nexport HTTP_PROXY=\"http://127.0.0.1:$__port\" HTTPS_PROXY=\"http://127.0.0.1:$__port\" http_proxy=\"http://127.0.0.1:$__port\" https_proxy=\"http://127.0.0.1:$__port\" NO_PROXY=\"localhost,127.0.0.1,::1\" no_proxy=\"localhost,127.0.0.1,::1\"\n";
}

/** (zsh lowers the priority of what it starts with `&`, which the new Mac profile refuses: "nice(5) failed" in every command's answer. 2026-12-22.) */
export const ZSH_NO_NICE = "if [ -n \"${ZSH_VERSION:-}\" ]; then setopt NO_BG_NICE; fi\n";
/** Whether a violation is one the settings say to keep quiet (`ignoreViolations`: "*" for every command, else a part of the command; then parts of the line). */
export function violationIgnored(line, command, ignore) {
  if (!ignore || typeof ignore !== "object") return false;
  const has = (list) => plain(list).some((p) => String(line).includes(p));
  if (has(ignore["*"])) return true;
  return Object.entries(ignore).some(([k, list]) => k !== "*" && String(command || "").includes(k) && has(list));
}

const PROBE = (file, args) => { const r = spawnSync(file, args, { timeout: 10_000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); return { status: r.error ? -1 : r.status, stdout: String(r.stdout || ""), stderr: String(r.stderr || (r.error && r.error.message) || "") }; };
const firstLine = (s) => String(s || "").split("\n").map((l) => l.trim()).find(Boolean) || "";
/** The docs' own sentence for Ubuntu's restriction ("the message `Ubuntu's AppArmor restriction on user namespaces stops bubblewrap here`"). */
export const APPARMOR_SAID = "Ubuntu's AppArmor restriction on user namespaces stops bubblewrap here";
export const WSL1_SAID = "Sandboxing needs WSL2";

/**
 * THE SANDBOX FOR A LOCAL CHAT (the contract's engine):
 *   status()  -> { enabled, kind, why, cfg, tmp }
 *   check()   -> { ok, kind, why, deps: [{ name, found, needed }] }: the engine really started once (cached until what it
 *                depends on changes).
 *   wrap(command, { shell, cwd, outside, dirs }) ->
 *       { sandboxed: true, kind, build(cmd, env) -> { file, args, env }, after() -> { violations: [text] } }
 *       { sandboxed: false, why: "off" | "excluded" | "outside" | "unavailable", detail }
 *       { refused: "<sentence>" }
 *   onHost    = async ({ host, port }) => "allow" | "deny" (set by the runner; unset means a host not on the list is refused)
 *   allowHost(host): for this runner's life.   selfTest({ emit }): the PASS / FAIL lines.   close().
 * Settings are read again for each command, as Claude Code re-reads changed settings ("the next sandboxed command runs under
 * the new paths"). `extraDirs` (a list, or a function giving one) and `wrap`'s `dirs` are the chat's own added folders.
 */
export function makeLocalSandbox({ folder, home = homedir(), platform = process.platform, env = process.env, cmdEnv = null, node = process.execPath, read = jsonFile, exists = existsSync, dataDir = "", extraDirs = null, rules = null, config = null, net = null, excludedCall = null, macProfile = "", tmpDir = "", probe = null, spawnFn = spawnChild, hostWaitMs = HOST_WAIT_MS, lookupFn = lookup, osRelease = () => { try { return readFileSync("/proc/sys/kernel/osrelease", "utf8"); } catch { return ""; } }, appArmor = () => { try { return readFileSync("/proc/sys/kernel/apparmor_restrict_unprivileged_userns", "utf8").trim() === "1"; } catch { return false; } } } = {}) {
  let proxy = null;
  // (`tmpDir`: a temporary folder of this engine's own, already made, instead of the one all sandboxed commands share: mate-skill-run.mjs.)
  const tmp = tmpDir || sandboxTmp();
  // (Credential masking: this session's sentinels and sentinel copies, in Coder's own data folder; the proxy's authority, made
  // when network.tlsTerminate is first seen, and again only if that setting changes.)
  const masker = makeMasker({ dataDir: dataDir || join(home, ".coder"), platform });
  let auth = null, authKey = "", caPaths = null;
  const authorityFor = (cfg) => {
    if (!cfg.tlsTerminate) return null;
    const k = JSON.stringify(cfg.tlsTerminate);
    if (auth && authKey === k) return auth;
    const t = cfg.tlsTerminate;
    let certPem = "", keyPem = "";
    if (t.caCertPath) {
      try { certPem = readFileSync(t.caCertPath, "utf8"); } catch { throw new Error("caCertPath " + t.caCertPath + " could not be read"); }
      try { keyPem = readFileSync(t.caKeyPath, "utf8"); } catch { throw new Error("caKeyPath " + t.caKeyPath + " could not be read"); }
    }
    auth = makeAuthority({ certPem, keyPem }); authKey = k;
    caPaths = masker.caFiles(auth.certPem);
    return auth;
  };
  // (This engine's own run numbers, apart from another engine's in the same process.)
  const base = Math.floor(Math.random() * 1_000_000) * 1_000_000;
  const uid = typeof process.getuid === "function" ? process.getuid() : 0;
  const sessionHosts = new Set();
  const blocked = [];
  const checks = new Map();
  let runs = 0;
  // (What was at the folder's top when this sandbox was set up: "Newer means the entry wasn't there when the sandbox last built its configuration".)
  const bareSnap = bareRepoSnapshot(folder);
  // (The command's own environment, given by the runner when it runs it: `cmdEnv`, else this process's.)
  const baseEnv = () => ({ ...(cmdEnv || env) });
  const dirsNow = (more) => [...plain(typeof extraDirs === "function" ? extraDirs() : extraDirs), ...plain(more)];
  const rulesNow = () => (typeof rules === "function" ? rules() : rules);
  const cfgNow = (more = null) => {
    // (The chat's own part, set by the runner at the start of each turn (setSandboxContext): its added folders join this
    // engine's, and its rules are used unless this engine was given its own.)
    const ctx = sandboxContext(folder), r = rulesNow();
    const dirs = [...new Set([...dirsNow(more), ...plain(ctx && ctx.extraDirs)])];
    const own = r ? { rules: r } : {};
    const raw = typeof config === "function" ? config({ home, folder, extraDirs: dirs, rules: r, read, platform }) : sandboxSettings({ home, folder, read, extraDirs: dirs, ...own, platform });
    // (A SAVED ENVIRONMENT'S NETWORK ACCESS, Limited or None, 2026-12-14: on, with exactly its sites; another site asks
    // (Limited) or is refused (None); coder-envnet.mjs.)
    // (THE DEFAULT WRITE PATHS BESIDES THE FOLDER AND THE TEMP FOLDER, 2026-12-16: Claude Code's settings-reference.md,
    // sandbox.filesystem, "write to paths such as these: ... /tmp/claude and ~/.npm/_logs". Coder's temp folder stands for
    // /tmp/claude; npm's log folder is added here, `defaultWrite`, apart from the added folders.)
    const full = withEnvNet(fullConfig(raw, dirs), typeof net === "function" ? net() : net, platform);
    // (`onlyDirs`, a skill's script: the folders its own config names, none of the chat's added ones. 2026-12-26.)
    return { ...full, ...(raw && raw.onlyDirs ? { dirs: plain(raw.dirs) } : {}), defaultWrite: raw && Array.isArray(raw.defaultWrite) ? raw.defaultWrite : [join(home, ".npm", "_logs")] };
  };
  const kindNow = () => sandboxKind({ platform, env, exists });
  // (`tmp`: the commands' own temp folder, one of the folders a sandboxed command may write to; sandboxPlan in server.mjs.)
  const status = () => { const cfg = cfgNow(); const k = kindNow(); return { enabled: cfg.enabled, kind: k.kind, why: k.why || "", cfg, tmp }; };
  const profileNow = () => { const p = String(macProfile || env.CODER_SANDBOX_MAC_PROFILE || MAC_PROFILE_DEFAULT).toLowerCase(); return p === "strict" ? "strict" : "legacy"; };
  const run = typeof probe === "function" ? probe : PROBE;

  // ── Linux: placeholders, held outside anything a sandboxed command can write ──────────────────────────────────────────
  const heldDir = join(tmpdir(), "coder-sandbox-held-" + uid);
  const keyOf = (dest) => createHash("sha256").update(dest).digest("hex").slice(0, 16);
  // (Believed only when it is this user's own folder, closed to everyone else: its name can be guessed, and /tmp is shared.)
  const heldOk = () => { try { const st = lstatSync(heldDir); return st.isDirectory() && st.uid === uid && (st.mode & 0o077) === 0; } catch { return false; } };
  const markers = () => { try { return heldOk() ? readdirSync(heldDir).filter((f) => /^[0-9a-f]{16}\.\d+\.\d+$/.test(f)) : []; } catch { return []; } };
  const dropPlaceholder = (dest) => {
    try { const st = lstatSync(dest); if (st.isDirectory()) rmdirSync(dest); else if (st.isFile() && st.size === 0) unlinkSync(dest); } catch { /* not there, or no longer ours */ }
  };
  /** One marker gone; its placeholder too, when no other running command holds it. */
  const release = (name) => {
    let dest = "";
    try { dest = readFileSync(join(heldDir, name), "utf8"); } catch { return; }
    try { unlinkSync(join(heldDir, name)); } catch { /* gone */ }
    const key = name.split(".")[0];
    if (dest && !markers().some((f) => f.startsWith(key + "."))) dropPlaceholder(dest);
  };
  const emptyDir = () => {
    const d = join(heldDir, "empty");
    try { mkdirSync(d, { recursive: true, mode: 0o700 }); const st = lstatSync(d); if (!heldOk() || !st.isDirectory() || st.uid !== uid || readdirSync(d).length) return ""; } catch { return ""; }
    return d;
  };
  // (What an engine that was killed left behind: "A placeholder can stay behind ... The session is killed before that cleanup runs".)
  if (platform === "linux") for (const f of markers()) { const pid = Number(f.split(".")[1]); if (pid === process.pid) continue; let alive = true; try { process.kill(pid, 0); } catch (e) { alive = e && e.code === "EPERM"; } if (!alive) release(f); }

  // ── macOS: what the sandbox refused, read from the system's log by each run's tag (the reference engine's way) ─────────
  const suffix = "_" + Math.random().toString(36).slice(2, 11) + "_CSBX";
  const seen = new Map();
  let logProc = null;
  const startLog = () => {
    if (logProc || platform !== "darwin") return;
    try {
      logProc = spawnFn("/usr/bin/log", ["stream", "--predicate", '(eventMessage ENDSWITH "' + suffix + '")', "--style", "compact"], { stdio: ["ignore", "pipe", "ignore"] });
      logProc.stdout.on("data", (d) => {
        const text = String(d), lines = text.split("\n");
        const v = lines.find((l) => l.includes("Sandbox:") && l.includes("deny"));
        const m = v && /Sandbox:\s+(.+)$/.exec(v), t = /CODERSBX_([a-z0-9]+)_END/.exec(text);
        if (!m || !t) return;
        const line = m[1].replace(/\s*CODERSBX_[a-z0-9]+_END\S*/, "").trim();
        // (The reference engine's noise: lookups every program makes.)
        if (line.includes("mDNSResponder") || line.includes("mach-lookup com.apple.diagnosticd") || line.includes("mach-lookup com.apple.analyticsd")) return;
        const list = seen.get(t[1]); if (list && list.length < 20 && !list.includes(line)) list.push(line.slice(0, 300));
      });
      logProc.on("error", () => { logProc = null; });
      logProc.on("exit", () => { logProc = null; });
      if (typeof logProc.unref === "function") logProc.unref();
      if (logProc.stdout && typeof logProc.stdout.unref === "function") logProc.stdout.unref();
    } catch { logProc = null; }
  };

  const check = () => {
    const cfg = cfgNow(), k = kindNow();
    const dep = (name, found) => ({ name, found, needed: true });
    if (!k.kind) return { ok: false, kind: null, why: k.why || "", deps: platform === "linux" ? [dep("bubblewrap", false)] : platform === "darwin" ? [dep("sandbox-exec", false)] : [] };
    const deps = [dep(k.kind === "bwrap" ? "bubblewrap" : "sandbox-exec", true)];
    // (An engine of another system than this one cannot be tried from here: a test's stand-in.)
    if (platform !== process.platform && typeof probe !== "function") return { ok: true, kind: k.kind, why: "", deps };
    const strict = k.kind === "seatbelt" && profileNow() === "strict";
    const prof = strict ? seatbeltProfileStrict(cfg, { folder, home, tmp, socket: join(tmp, "p", "probe.s"), ports: [49152], tag: "CODERSBX_probe_END" }) : "";
    const key = [k.kind, k.bin, cfg.weakerNested, cfg.allowNestedUserns, strict ? createHash("sha256").update(prof).digest("hex") : ""].join("|");
    if (checks.has(key)) return checks.get(key);
    let out;
    if (k.kind === "bwrap") {
      const rel = String(osRelease() || "");
      if (/Microsoft/.test(rel) && !/WSL2|microsoft-standard/i.test(rel)) out = { ok: false, kind: k.kind, why: WSL1_SAID, deps };
      else {
        const canDisableUserns = /--disable-userns/.test(run(k.bin, ["--help"]).stdout);
        const r = run(k.bin, [...bwrapBase({ ...cfg, fsDisabled: false }, canDisableUserns), "--", "true"]);
        if (r.status === 0) out = { ok: true, kind: k.kind, why: "", deps, canDisableUserns };
        else {
          const said = appArmor() && /uid map|RTM_NEWADDR|namespace|Permission denied|Operation not permitted/i.test(r.stderr) ? APPARMOR_SAID : "bubblewrap could not start" + (firstLine(r.stderr) ? ": " + firstLine(r.stderr).slice(0, 200) : "");
          out = { ok: false, kind: k.kind, why: said, deps };
        }
      }
    } else {
      let r = run(k.bin, ["-p", "(version 1)(allow default)", "/usr/bin/true"]);
      if (r.status !== 0) out = { ok: false, kind: k.kind, why: "sandbox-exec could not start" + (firstLine(r.stderr) ? ": " + firstLine(r.stderr).slice(0, 200) : ""), deps };
      else if (strict && (r = run(k.bin, ["-p", prof, "/usr/bin/true"])).status !== 0) out = { ok: false, kind: k.kind, why: "the sandbox's profile was refused" + (firstLine(r.stderr) ? ": " + firstLine(r.stderr).slice(0, 200) : ""), deps };
      else out = { ok: true, kind: k.kind, why: "", deps };
    }
    checks.set(key, out);
    return out;
  };

  const box = {
    status,
    check,
    onHost: null,
    hostWaitMs,
    allowHost(host) { const h = hostName(host); if (h) sessionHosts.add(h); },
    allowedHosts: () => [...sessionHosts],
    close() {
      if (proxy) proxy.close(); proxy = null;
      masker.close(); auth = null; caPaths = null;
      if (logProc) { try { logProc.kill("SIGTERM"); } catch { /* gone */ } logProc = null; }
      for (const f of markers()) if (Number(f.split(".")[1]) === process.pid && Number(f.split(".")[2]) >= base && Number(f.split(".")[2]) < base + 1_000_000) release(f);
    },
    async selfTest(o = {}) { const m = await import("./coder-sandbox-selftest.mjs"); return m.runSelfTest({ platform, env: cmdEnv || env, node, home, ...o }); },
    async wrap(command, { shell = "bash", cwd = "", outside = false, dirs = null, ps = false, worktree = "", hide = null } = {}) {
      // (`worktree`: a worktree helper's own folder, writable for this command alone, with its protected paths: worktreeSandboxPaths.)
      const wtp = worktree ? worktreeSandboxPaths(worktree, { exists }) : { write: [], protect: [] };
      const cfg = cfgNow([...plain(dirs), ...wtp.write]), k = kindNow();
      if (wtp.protect.length) { cfg.protectExtra = wtp.protect; cfg.worktreeDirs = [worktree]; }
      // (`hide`: files this command may not read: the scripts of a Mate's skills, mate-skill-run.mjs scriptFiles.)
      if (Array.isArray(hide) && hide.length) cfg.denyRead = [...cfg.denyRead, ...plain(hide)];
      if (!cfg.enabled) return { sandboxed: false, why: "off", detail: "" };
      const isExcluded = typeof excludedCall === "function" ? excludedCall : excluded;
      // (`ps`: a PowerShell line. The list is for Bash calls, and the Bash parser cannot read PowerShell, so such a line is never taken out.)
      if (!ps && isExcluded(command, cfg.excludedCommands)) return { sandboxed: false, why: "excluded", detail: "", excluded: true };
      const ck = check();
      // ("Sandbox is required but failed to initialize: <reason>": the command "doesn't run unsandboxed", and an unsandboxed
      // retry is ignored: "Claude Code ignores the dangerouslyDisableSandbox parameter".)
      if (!ck.ok && cfg.envNet && cfg.failIfUnavailable) return { refused: "This chat's environment limits network access, and the sandbox that does it could not start here: " + ck.why + ". The command was not started." };
      if (!ck.ok) return cfg.failIfUnavailable ? { refused: "Sandbox is required (sandbox.failIfUnavailable) but failed to initialize: " + ck.why + ". The command was not started." } : { sandboxed: false, why: "unavailable", detail: ck.why, unavailable: ck.why };
      if (outside && cfg.envNet) return { refused: "This chat's environment limits network access, so no command may run outside the sandbox. The command was not started." };
      if (outside) return cfg.allowUnsandboxed ? { sandboxed: false, why: "outside", detail: "" } : { refused: "Strict sandbox mode is on (sandbox.allowUnsandboxedCommands is false), so no command may run outside the sandbox. The command was not started." };
      const kind = k.kind;
      // MASKING: the sentinels for this command, and the proxy's authority when TLS is terminated. A setting that cannot be
      // used stops the command, as "error stops sandbox setup until you fix the configuration".
      const masking = cfg.maskEnv.length || cfg.maskFiles.length || cfg.tlsTerminate;
      const mk = masking ? masker.prepare(cfg, baseEnv()) : { set: {}, unset: [], binds: [], deny: [], refuse: "", notes: [] };
      if (mk.refuse) return { refused: mk.refuse + " The command was not started." };
      if (masking) {
        try { authorityFor(cfg); } catch (e) { return { refused: "Sandbox credentials: sandbox.network.tlsTerminate can't be used: " + String((e && e.message) || e) + ". Fix it in your ~/.coder/settings.json. The command was not started." }; }
      }
      if (mk.deny.length) cfg.denyRead = [...cfg.denyRead, ...mk.deny];
      let socket = "";
      // (A proxy when a host could be reached: one on the list or allowed for this chat, or someone to ask. Otherwise none,
      // and no route out.)
      if (plain(cfg.allowedDomains).length || sessionHosts.size || (typeof box.onHost === "function" && !cfg.strictAllowlist)) {
        if (!proxy) {
          let dir = dataDir || join(tmp, "p");
          if (Buffer.byteLength(join(real(dir), "p-" + process.pid + "-abcdef.s")) > 100) dir = join("/tmp", "coder-sbx-" + uid);
          proxy = startProxy(() => cfgNow(), {
            dir: real((mkdirSync(dir, { recursive: true, mode: 0o700 }), dir)), lookupFn, waitMs: () => box.hostWaitMs,
            allowed: (h) => sessionHosts.has(h),
            // (An Allow is not kept here: one engine serves every chat in the folder, and the runner keeps each chat's own sites and is asked each time.)
            ask: async (q) => { if (typeof box.onHost !== "function") return "unasked"; const a = await box.onHost(q); return a === "allow" ? "allow" : "deny"; },
            note: (b) => { blocked.push(b); if (blocked.length > 200) blocked.shift(); },
            // (Read for each connection: the settings of the moment, this session's sentinels.)
            mask: () => { const c = cfgNow(); if (!c.maskEnv.length && !c.maskFiles.length && !c.tlsTerminate) return null; let a = null; try { a = authorityFor(c); } catch { a = null; } return { authority: a, upstreamCa: box.upstreamCa || null, view: masker.view(c, (h, p) => hostAllowed(h, p, c)) }; },
          });
          await proxy.ready;
        }
        socket = proxy.socket;
      }
      const envFor = (e) => {
        const runEnv = { ...(e || baseEnv()) };
        // ("Unless you disable filesystem isolation, Claude Code sets `$TMPDIR` to this directory for sandboxed commands".)
        runEnv.TMPDIR = cfg.fsDisabled ? runEnv.TMPDIR || tmp : tmp;
        for (const n of cfg.denyEnv) delete runEnv[n];
        // (Masked variables hold their sentinels; the proxy's certificate is trusted when TLS is terminated.)
        for (const [n, v] of Object.entries(mk.set)) if (Object.hasOwn(runEnv, n)) runEnv[n] = v;
        for (const n of mk.unset) delete runEnv[n];
        if (cfg.tlsTerminate && caPaths) Object.assign(runEnv, caEnv(caPaths));
        for (const n of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) delete runEnv[n];
        runEnv.CODER_SANDBOX = "1";
        return runEnv;
      };
      const sh = shell && /(^|\/)(bash|zsh)[^/\s]*$/.test(shell) ? shell : "bash";
      const at = cwd || folder;
      const id = base + ++runs, started = Date.now();
      const tagId = id.toString(36) + Math.random().toString(36).slice(2, 8);
      const mine = [];
      // (`build(cmd)`: the final command, with whatever the runner put before it, inside the sandbox.)
      const build = (cmd, e = null) => {
        const runEnv = envFor(e);
        if (kind === "seatbelt") {
          // ("The read block holds even when you disable filesystem isolation": masked files, last, so they win.)
          const maskDeny = mk.deny.length ? "\n" + mk.deny.flatMap(both).map((p) => "(deny file-read* (literal " + sbq(p) + "))").join("\n") : "";
          if (profileNow() !== "strict") return { file: "/usr/bin/sandbox-exec", args: ["-p", seatbeltProfile(cfg, { folder, home, tmp, socket }) + maskDeny, sh, "-c", (socket ? bridgeLines(node, socket) : "") + cmd], env: runEnv };
          // (A few loopback ports the profile names; the bridge takes the first that is free.)
          const ports = socket ? [0, 1, 2].map(() => 49152 + Math.floor(Math.random() * 16000)) : [];
          const tag = "CODERSBX_" + tagId + "_END" + suffix;
          seen.set(tagId, []); startLog();
          return { file: "/usr/bin/sandbox-exec", args: ["-p", seatbeltProfileStrict(cfg, { folder, home, tmp, socket, ports, tag }) + maskDeny, sh, "-c", ZSH_NO_NICE + (socket ? bridgeLines(node, socket, ports) : "") + cmd], env: runEnv };
        }
        const body = (socket ? bridgeLines(node, socket) : "") + cmd;
        const names = markers();
        const plan = bwrapPlan(cfg, { folder, home, tmp, socket, exists, emptyDir: emptyDir(), isHeld: (p) => names.some((f) => f.startsWith(keyOf(p) + ".")), canDisableUserns: ck.canDisableUserns !== false });
        // (Masked files: their sentinel copies, bound read-only over the real ones, last, so they win; with filesystem.disabled too.)
        const args = [...plan.args, ...mk.binds.flatMap((b) => ["--ro-bind", b.copy, b.path]), "--chdir", at, "--", sh, "-c", body];
        if (!plan.held.length) return { file: k.bin, args, env: runEnv };
        // (The placeholders go when bubblewrap ends, unless another running command still holds one: a shell around it, outside
        // the sandbox. after() and close() do the same for a command that was killed.)
        let script = '"$@"; rc=$?; ';
        for (const h of plan.held) {
          const name = keyOf(h.dest) + "." + process.pid + "." + id;
          try { mkdirSync(heldDir, { recursive: true, mode: 0o700 }); if (heldOk()) { writeFileSync(join(heldDir, name), h.dest, { mode: 0o600 }); if (!mine.includes(name)) mine.push(name); } } catch { /* held for this command only */ }
          script += "rm -f " + shq(join(heldDir, name)) + "; ls " + shq(join(heldDir, keyOf(h.dest))) + ".* >/dev/null 2>&1 || { if [ -d " + shq(h.dest) + " ] && [ ! -L " + shq(h.dest) + " ]; then rmdir " + shq(h.dest) + " 2>/dev/null; elif [ -f " + shq(h.dest) + " ] && [ ! -L " + shq(h.dest) + " ] && [ ! -s " + shq(h.dest) + " ]; then rm -f " + shq(h.dest) + "; fi; }; ";
        }
        return { file: "/bin/sh", args: ["-c", script + "exit $rc", "coder-sandbox", k.bin, ...args], env: runEnv };
      };
      /** Once the command has ended: what is left of its placeholders goes, and what the sandbox refused is given back. */
      const after = async () => {
        for (const name of mine.splice(0)) release(name);
        const violations = [];
        if (!cfg.fsDisabled) for (const d of bareRepoCleanup(folder, bareSnap)) violations.push("Sandbox: a new top-level " + d.name + " in the working folder (it could make the folder a bare git repository) was " + (d.action === "renamed" ? "renamed to " + d.to : "deleted") + ".");
        for (const b of blocked) {
          if (b.at < started || b.told) continue;
          const line = b.why === "local" ? "Network: connection to " + b.host + " was blocked: it resolved to " + b.kind + "."
            : b.why === "denied" ? "Network: connection to " + b.host + " was blocked: it is in the sandbox's denied domains."
            : b.why === "timeout" ? "Network: connection to " + b.host + " was blocked: no one answered whether to allow it."
            : b.why === "refused" ? "Network: connection to " + b.host + " was blocked: it was not allowed when asked."
            : "Network: connection to " + b.host + " was blocked: it is not in the sandbox's allowed domains.";
          b.told = true;
          if (!violations.includes(line) && !violationIgnored(line, command, cfg.ignoreViolations)) violations.push(line);
        }
        if (seen.has(tagId)) {
          if (logProc) await new Promise((ok) => setTimeout(ok, 150));
          for (const l of seen.get(tagId)) if (!violationIgnored(l, command, cfg.ignoreViolations)) violations.push("Sandbox: " + l);
          seen.delete(tagId);
        }
        return { violations };
      };
      return { sandboxed: true, kind, build, after, ...(mk.notes.length ? { maskNotes: mk.notes } : {}) };
    },
  };
  return box;
}
// (Kept for the tests: the path separator this module assumes for protected paths.)
export const SEP = sep;
