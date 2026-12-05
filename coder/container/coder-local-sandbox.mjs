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
//   - When the platform can't sandbox (no bwrap, Windows): "Claude Code runs commands without sandboxing", unless
//     `failIfUnavailable` is true, when the command is not started.
// Not done here (said in docs/owner-notes.md): a prompt for a host outside the allowed domains (refused instead, as with
// strictAllowlist), auto-allow mode, the unsandboxed retry (dangerouslyDisableSandbox), credential masking, the /sandbox panel.
import { existsSync, mkdirSync, statSync, readFileSync, realpathSync } from "node:fs";
import { createServer, connect as netConnect, isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { lookup } from "node:dns/promises";
import { tmpdir, homedir } from "node:os";
import { join, resolve, isAbsolute, dirname, delimiter, sep } from "node:path";
import { excludedCall } from "./coder-perms.mjs";

const list = (x, n = 200) => (Array.isArray(x) ? x.filter((y) => typeof y === "string" && y && y.length < 1000).slice(0, n) : []);
const jsonFile = (f) => { try { const st = statSync(f); if (!st.isFile() || st.size > 1_000_000) return null; const j = JSON.parse(readFileSync(f, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; } };

/**
 * A SANDBOX PATH (Claude Code's prefix rules): "~/" is the home folder, "/" an absolute path, and a relative path (or "./")
 * is from the settings file's own place: the project's folder for the project's files, ~/.claude for the user's.
 */
export function sandboxPath(p, { home, base }) {
  const s = String(p || "");
  if (!s) return "";
  if (s === "~" || s === "~/") return home;
  if (s.startsWith("~/")) return resolve(home, s.slice(2));
  if (isAbsolute(s)) return resolve(s);
  return resolve(base, s);
}

/**
 * THE SANDBOX'S SETTINGS for a local chat: the user's ~/.claude/settings.json, then the project's .claude/settings.json and
 * .claude/settings.local.json over it (a later file's value wins for a single value; lists are joined, and a deny "only ever
 * narrows access, so any scope can add one"). Paths resolved here, each against its own file's place.
 */
export function sandboxSettings({ home = homedir(), folder, read = jsonFile } = {}) {
  const files = [
    { f: join(home, ".claude", "settings.json"), base: join(home, ".claude") },
    { f: join(folder, ".claude", "settings.json"), base: folder },
    { f: join(folder, ".claude", "settings.local.json"), base: folder },
  ];
  const out = { enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [] };
  for (const { f, base } of files) {
    const j = read(f);
    const sb = j && j.sandbox && typeof j.sandbox === "object" && !Array.isArray(j.sandbox) ? j.sandbox : null;
    const perms = j && j.permissions && typeof j.permissions === "object" ? j.permissions : null;
    if (perms) for (const d of list(perms.additionalDirectories)) out.dirs.push(sandboxPath(d, { home, base: folder }));
    if (!sb) continue;
    const at = (p) => sandboxPath(p, { home, base });
    if (typeof sb.enabled === "boolean") out.enabled = sb.enabled;
    if (typeof sb.failIfUnavailable === "boolean") out.failIfUnavailable = sb.failIfUnavailable;
    out.excludedCommands.push(...list(sb.excludedCommands));
    const fs = sb.filesystem && typeof sb.filesystem === "object" ? sb.filesystem : {};
    if (typeof fs.disabled === "boolean") out.fsDisabled = fs.disabled;
    out.allowWrite.push(...list(fs.allowWrite).map(at));
    out.denyWrite.push(...list(fs.denyWrite).map(at));
    out.denyRead.push(...list(fs.denyRead).map(at));
    out.allowRead.push(...list(fs.allowRead).map(at));
    const net = sb.network && typeof sb.network === "object" ? sb.network : {};
    out.allowedDomains.push(...list(net.allowedDomains).map((d) => d.toLowerCase()));
    out.deniedDomains.push(...list(net.deniedDomains).map((d) => d.toLowerCase()));
    const cr = sb.credentials && typeof sb.credentials === "object" ? sb.credentials : {};
    for (const e of Array.isArray(cr.files) ? cr.files : []) if (e && e.mode === "deny" && typeof e.path === "string") out.denyRead.push(at(e.path));
    for (const e of Array.isArray(cr.envVars) ? cr.envVars : []) if (e && e.mode === "deny" && typeof e.name === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(e.name)) out.denyEnv.push(e.name);
  }
  for (const k of ["excludedCommands", "allowWrite", "denyWrite", "denyRead", "allowRead", "allowedDomains", "deniedDomains", "denyEnv", "dirs"]) out[k] = [...new Set(out[k])];
  return out;
}

/**
 * Whether a Bash call is taken out of the sandbox by excludedCommands: only when the entries cover EVERY command in it, and
 * never a call with a redirect to a file, a cd, a $(…), a subshell and the other shapes Claude Code keeps sandboxed. The
 * rule is excludedCall in coder-perms.mjs, on the parser the permission rules use. (Before 2026-12-05 this tested the whole
 * line against the pattern, so `docker ps && rm -rf ~` left the sandbox whole.)
 */
export function excluded(command, patterns) { return excludedCall(command, list(patterns)); }

/**
 * PROTECTED PATHS (sandboxing.md): write-denied even inside a writable folder. In the working folder and the folders above it
 * the .claude settings files and its skills, agents, commands, hooks, workflows and scheduled_tasks.json, and .mcp.json; in the
 * working folder only, shell startup files, .gitconfig, .vscode, .idea and .git's hooks and config; and ~/.claude, ~/.claude.json
 * (and Coder's own ~/.coder, where a local chat's records and scheduled tasks are kept).
 */
export function protectedPaths(folder, home) {
  const out = [];
  const claudeBits = [".claude/settings.json", ".claude/settings.local.json", ".claude/skills", ".claude/agents", ".claude/commands", ".claude/hooks", ".claude/workflows", ".claude/scheduled_tasks.json", ".mcp.json"];
  let d = folder;
  for (;;) { for (const b of claudeBits) out.push(join(d, b)); const up = dirname(d); if (up === d) break; d = up; }
  for (const b of [".bashrc", ".bash_profile", ".bash_login", ".profile", ".zshrc", ".zprofile", ".zshenv", ".zlogin", ".gitconfig", ".gitmodules", ".vscode", ".idea", ".git/hooks", ".git/config"]) out.push(join(folder, b));
  out.push(join(home, ".claude"), join(home, ".claude.json"), join(home, ".coder"));
  return [...new Set(out)];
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

/** Read rules in the order they apply: wider first, narrower last, so the narrower one wins (Seatbelt and bwrap: last match). */
export function readRules(cfg) {
  const rules = [...cfg.denyRead.map((p) => ({ p, deny: true })), ...cfg.allowRead.map((p) => ({ p, deny: false }))];
  return rules.sort((a, b) => a.p.length - b.p.length || (a.deny ? 1 : 0) - (b.deny ? 1 : 0));
}

/** The writable folders: the working folder, the temp folder, added folders and allowWrite. */
export const writableOf = (cfg, folder, tmp) => [...new Set([folder, tmp, ...cfg.dirs, ...cfg.allowWrite])];

/**
 * THE SEATBELT PROFILE (macOS). Everything is allowed but: writes outside the writable folders (and the protected paths and
 * denyWrite inside them), reads of denyRead (allowRead re-opening narrower paths), and the network, but for the local bridge
 * when there are allowed domains.
 */
export function seatbeltProfile(cfg, { folder, home, tmp, socket = "" }) {
  const L = ["(version 1)", "(allow default)"];
  if (!cfg.fsDisabled) {
    L.push("(deny file-write*)");
    L.push("(allow file-write* " + writableOf(cfg, folder, tmp).flatMap(both).map((p) => "(subpath " + sbq(p) + ")").join(" ") + " (literal \"/dev/null\") (literal \"/dev/stdout\") (literal \"/dev/stderr\") (literal \"/dev/tty\") (regex #\"^/dev/fd/\") (regex #\"^/dev/ttys\"))");
    const noWrite = [...protectedPaths(folder, home), ...cfg.denyWrite].flatMap(both);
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
 * BUBBLEWRAP'S ARGUMENTS (Linux). The whole machine read-only, its own /dev, /proc and network namespace (no route out), the
 * writable folders bound writable, the protected paths and denyWrite bound read-only again over them, a denied folder hidden
 * under an empty one and a denied file under /dev/null, an allowRead path bound back in after its wider deny.
 */
export function bwrapArgs(cfg, { folder, home, tmp, socket = "", exists = existsSync, isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } } }) {
  const a = ["--die-with-parent", "--unshare-net", "--unshare-pid", "--new-session"];
  if (cfg.fsDisabled) a.push("--bind", "/", "/");
  else a.push("--ro-bind", "/", "/");
  a.push("--dev", "/dev", "--proc", "/proc");
  if (!cfg.fsDisabled) {
    for (const p of writableOf(cfg, folder, tmp)) if (exists(p)) a.push("--bind", p, p);
    for (const p of [...protectedPaths(folder, home), ...cfg.denyWrite]) if (exists(p)) a.push("--ro-bind", p, p);
    for (const r of readRules(cfg)) {
      if (!exists(r.p)) continue;
      if (r.deny) { if (isDir(r.p)) a.push("--tmpfs", r.p); else a.push("--ro-bind", "/dev/null", r.p); }
      else a.push("--ro-bind", r.p, r.p);
    }
  }
  if (socket) a.push("--bind", dirname(socket), dirname(socket));
  return a;
}

/** Whether a host may be reached: not in deniedDomains, and in allowedDomains ("*.example.com" also matches example.com's subdomains; "host:port" one port). */
export function hostAllowed(host, port, cfg) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
  const match = (d) => {
    let name = d, p = "";
    const m = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(d);
    if (m) { name = m[1].replace(/^\[|\]$/g, ""); p = m[2] || ""; }
    if (p && String(port) !== p) return false;
    if (name.startsWith("*.")) return h.endsWith(name.slice(1));
    return h === name;
  };
  if (cfg.deniedDomains.some(match)) return false;
  return cfg.allowedDomains.some(match);
}

const LOOPBACK = /^(127\.|0\.|::1$|::$|169\.254\.|fe80:)/i;
/**
 * THE SANDBOX'S PROXY, outside the sandbox, on a Unix socket only. HTTP CONNECT (HTTPS and other TCP) and plain HTTP requests,
 * each host checked (hostAllowed); "After a hostname passes the allowlist, the sandbox proxy resolves it and refuses the
 * connection when the name resolves only to local addresses" ("localhost" excepted, and an address listed itself).
 * -> { socket, close() }.
 */
export function startProxy(cfg, { dir }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // (A short name: a Unix socket's path is limited to about 100 bytes on macOS.)
  const socket = join(dir, "p-" + process.pid + "-" + Math.random().toString(36).slice(2, 8) + ".s");
  const refuse = (sock, why) => { try { sock.end("HTTP/1.1 403 Forbidden\r\nX-Proxy-Error: blocked-by-allowlist\r\nContent-Type: text/plain\r\nContent-Length: " + Buffer.byteLength(why) + "\r\n\r\n" + why); } catch { /* gone */ } };
  const where = async (host) => {
    const h = host.replace(/^\[|\]$/g, "");
    if (isIP(h)) return h;
    if (h === "localhost" || h.endsWith(".localhost")) return "127.0.0.1";
    const all = await lookup(h, { all: true });
    const ok = all.find((x) => !LOOPBACK.test(x.address));
    if (!ok) throw new Error("local");
    return ok.address;
  };
  const server = createServer((sock) => {
    let buf = Buffer.alloc(0);
    const onData = async (d) => {
      buf = Buffer.concat([buf, d]);
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) { if (buf.length > 65536) sock.destroy(); return; }
      sock.removeListener("data", onData);
      const head = buf.subarray(0, end).toString("latin1"), rest = buf.subarray(end + 4);
      const [method, target] = head.split("\r\n")[0].split(" ");
      let host = "", port = 0;
      if (method === "CONNECT") { const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(target || ""); if (m) { host = m[1]; port = Number(m[2]); } }
      else { try { const u = new URL(target); host = u.hostname; port = Number(u.port) || 80; } catch { /* bad */ } }
      if (!host || !hostAllowed(host, port, cfg)) return refuse(sock, "Connection to " + (host || "that host") + " blocked by the sandbox's network allowlist");
      let addr;
      try { addr = await where(host); } catch { return refuse(sock, "Destination resolves only to local addresses"); }
      const up = netConnect({ host: addr, port }, () => {
        if (method === "CONNECT") { sock.write("HTTP/1.1 200 Connection Established\r\n\r\n"); if (rest.length) up.write(rest); }
        else { const lines = head.split("\r\n"); try { const u = new URL(target); lines[0] = method + " " + (u.pathname + u.search) + " HTTP/1.1"; } catch { /* as sent */ } up.write(lines.filter((l) => !/^proxy-/i.test(l)).join("\r\n") + "\r\n\r\n"); if (rest.length) up.write(rest); }
        sock.pipe(up); up.pipe(sock);
      });
      up.on("error", () => { try { sock.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n"); } catch { /* gone */ } });
      sock.on("error", () => up.destroy());
    };
    sock.on("data", onData);
    sock.on("error", () => {});
  });
  server.listen(socket);
  return { socket, ready: new Promise((ok) => server.once("listening", ok)), close: () => { try { server.close(); } catch { /* closed */ } } };
}

/**
 * THE BRIDGE INSIDE THE SANDBOX: a few lines of Node, run with the same Node as the runner, listening on 127.0.0.1 inside the
 * sandbox (its own network namespace on Linux) and passing each connection to the proxy's socket. Its port, printed, is read by
 * the command's shell, which then sets the proxy variables.
 */
export const BRIDGE_JS = "const n=require('net');const s=n.createServer(c=>{const u=n.connect(process.argv[1]);c.pipe(u);u.pipe(c);u.on('error',()=>c.destroy());c.on('error',()=>u.destroy());});s.listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port)+'\\n');});";

/** The shell lines that start the bridge and set the proxy variables before the command (only with a proxy). */
export function bridgeLines(node, socket) {
  const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  return "__cbf=\"$(mktemp)\"; ELECTRON_RUN_AS_NODE=1 " + q(node) + " -e " + q(BRIDGE_JS) + " " + q(socket) + " >\"$__cbf\" 2>/dev/null &\n__cbp=$!; __cbn=0; while [ ! -s \"$__cbf\" ] && [ $__cbn -lt 100 ]; do sleep 0.02; __cbn=$((__cbn+1)); done; __port=\"$(head -n1 \"$__cbf\")\"; rm -f \"$__cbf\"\n"
    + "trap 'kill $__cbp 2>/dev/null' EXIT\nexport HTTP_PROXY=\"http://127.0.0.1:$__port\" HTTPS_PROXY=\"http://127.0.0.1:$__port\" ALL_PROXY=\"http://127.0.0.1:$__port\" http_proxy=\"http://127.0.0.1:$__port\" https_proxy=\"http://127.0.0.1:$__port\" all_proxy=\"http://127.0.0.1:$__port\" NO_PROXY=\"localhost,127.0.0.1,::1\" no_proxy=\"localhost,127.0.0.1,::1\"\n";
}

/**
 * THE SANDBOX FOR A LOCAL CHAT: `wrap(command, { shell })` -> how to start one AI shell command:
 *   { file, args, env, sandboxed: true } inside it, { sandboxed: false } outside it (sandbox off, an excluded command, or the
 *   platform can't sandbox), or { refused } (failIfUnavailable and no sandbox).
 * Settings are read again for each command, as Claude Code re-reads changed settings.
 */
export function makeLocalSandbox({ folder, home = homedir(), platform = process.platform, env = process.env, cmdEnv = null, node = process.execPath, read = jsonFile, exists = existsSync, dataDir = "" } = {}) {
  let proxy = null, proxyKey = "";
  const tmp = sandboxTmp();
  // (The command's own environment, given by the runner when it runs it: `cmdEnv`, else this process's.)
  const baseEnv = () => ({ ...(cmdEnv || env) });
  const status = () => {
    const cfg = sandboxSettings({ home, folder, read });
    const k = sandboxKind({ platform, env, exists });
    return { enabled: cfg.enabled, kind: k.kind, why: k.why || "", cfg };
  };
  return {
    status,
    close() { if (proxy) proxy.close(); proxy = null; },
    async wrap(command, { shell = "bash", cwd = "", ps = false } = {}) {
      const { enabled, kind, why, cfg } = status();
      if (!enabled) return { sandboxed: false };
      // (`ps`: a PowerShell line. The list is for Bash calls, "Claude Code checks your entries against each Bash and Monitor
      // call", and the Bash parser cannot read PowerShell, so such a line is never taken out.)
      if (!ps && excluded(command, cfg.excludedCommands)) return { sandboxed: false, excluded: true };
      if (!kind) return cfg.failIfUnavailable ? { refused: "The sandbox is required (sandbox.failIfUnavailable) but cannot run on this computer: " + why + ". The command was not started." } : { sandboxed: false, unavailable: why };
      let socket = "";
      if (cfg.allowedDomains.length) {
        const key = JSON.stringify([cfg.allowedDomains, cfg.deniedDomains]);
        if (!proxy || proxyKey !== key) { if (proxy) proxy.close(); proxy = startProxy(cfg, { dir: dataDir || join(tmp, "p") }); proxyKey = key; await proxy.ready; }
        socket = proxy.socket;
      }
      const envFor = (e) => {
        const runEnv = { ...(e || baseEnv()) };
        runEnv.TMPDIR = cfg.fsDisabled ? runEnv.TMPDIR || tmp : tmp;
        for (const k of cfg.denyEnv) delete runEnv[k];
        for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) delete runEnv[k];
        runEnv.CODER_SANDBOX = "1";
        return runEnv;
      };
      const sh = shell && /(^|\/)(bash|zsh)[^/\s]*$/.test(shell) ? shell : "bash";
      const at = cwd || folder;
      // (`build(cmd)`: the final command, with whatever the runner put before it, inside the sandbox.)
      const build = (cmd, e = null) => {
        const runEnv = envFor(e);
        const body = (socket ? bridgeLines(node, socket) : "") + cmd;
        if (kind === "seatbelt") return { file: "/usr/bin/sandbox-exec", args: ["-p", seatbeltProfile(cfg, { folder, home, tmp, socket }), sh, "-c", body], env: runEnv };
        return { file: sandboxKind({ platform, env, exists }).bin, args: [...bwrapArgs(cfg, { folder, home, tmp, socket, exists }), "--chdir", at, "--", sh, "-c", body], env: runEnv };
      };
      return { sandboxed: true, kind, build };
    },
  };
}
// (Kept for the tests: the path separator this module assumes for protected paths.)
export const SEP = sep;
