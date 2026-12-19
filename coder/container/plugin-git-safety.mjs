// HOW PLUGIN AND MARKETPLACE GIT RUNS ARE LOCKED DOWN (2026-12-19; owner approved "make plugin git clones as locked-down as
// Claude Code's"). Pure functions, no node: imports, so the Worker (src/coder-marketplace.mjs) uses the same address check as
// the desktop app's installer (local-plugin-install.mjs).
//
// What the reference app does (plugins/troubleshooting.md, 2026-12-19):
//   - "Claude Code checks every git address before running git. It refuses an address whose protocol it doesn't support. It
//     also refuses an address that git could read as naming a different server or folder than the one the address shows."
//   - "Claude Code turns off git's prompts and askpass programs, including one set in GIT_ASKPASS, and runs SSH in batch mode."
//   - "Claude Code clones with StrictHostKeyChecking=yes, so it refuses a host whose key you haven't accepted yet rather than
//     accepting the key automatically."
// Its program's own refusal wording (read from the installed program, 2026-12-19) names the cases copied below: control
// characters, "%00", broken percent-encoding, a backslash or a square bracket in the server part, user@host:path with "://",
// a scheme without "//", a protocol it doesn't support (its git settings turn off ext, fd, git, ftp and ftps), an ssh host or
// user with other characters, an ssh address with ? or #, and a file: address that names a host or a network path.

/** The protocols a plugin or marketplace may come from. */
export const GIT_URL_SCHEMES = Object.freeze(["https", "http", "ssh", "file"]);
const HOST_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const IPV6_RE = /^\[[0-9A-Fa-f:.]{2,45}\]$/;
const USER_RE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/;
const hostOk = (h) => HOST_RE.test(h) || IPV6_RE.test(h);

/**
 * Why git must not be run on this address, or null when it may. Accepts https://, http://, ssh:// (and git+ssh://),
 * user@host:path and file:///path; refuses every other form, with the reason in plain words.
 */
export function gitUrlError(raw) {
  if (typeof raw !== "string" || !raw) return "Invalid git URL: the address is empty";
  const u = raw;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(u)) return "Invalid git URL: control characters are not allowed";
  if (u.startsWith("-")) return "Invalid git URL: an address can't start with \"-\", because git would read it as an option";
  // (git's "<transport>::<address>" form runs a helper program: ext:: runs any command, fd:: uses open file descriptors.)
  const tr = /^([A-Za-z][A-Za-z0-9+.-]*)::/.exec(u);
  if (tr) return "Invalid git URL protocol: \"" + tr[1].toLowerCase() + "::\" runs a git helper program instead of fetching from a server, so it is not allowed";
  if (/[\s\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f\u2060\u3000\ufeff]/.test(u)) return "Invalid git URL: spaces and other blank characters are not allowed";
  if (/%00/.test(u)) return "Invalid git URL: \"%00\" in a git address means different things to different versions of git, so it is not allowed. Remove it.";
  if (/%(?![0-9A-Fa-f]{2})/.test(u)) return "Invalid git URL: it has a \"%\" that isn't followed by two hex digits (malformed percent-encoding)";
  const sch = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(u);
  if (sch && sch[1].length > 1) {
    const scheme = sch[1].toLowerCase();
    if (!u.slice(sch[0].length).startsWith("//")) {
      // (user@host:path is handled below; "https:github.com/x" is not.)
      if (!/^[^@/:]+@/.test(u)) return "Invalid git URL: a scheme URL must be spelled scheme:// (\"" + scheme + ":\" without //)";
    } else {
      const sc = scheme === "git+ssh" || scheme === "ssh+git" ? "ssh" : scheme;
      if (!GIT_URL_SCHEMES.includes(sc)) return "Invalid git URL protocol: " + scheme + "://. Supported: https://, http://, ssh://, user@host:path and file:///path";
      const rest = u.slice(sch[0].length + 2);
      const slash = rest.search(/[/?#]/);
      const auth = slash < 0 ? rest : rest.slice(0, slash), tail = slash < 0 ? "" : rest.slice(slash);
      if (auth.includes("\\")) return "Invalid git URL: a backslash before the first \"/\" can make git connect to a different server than this address names. Remove it, or write it as %5C if it is part of a user name.";
      if (sc === "file") {
        if (auth && auth.toLowerCase() !== "localhost") return "Invalid git URL: a file: URL must name a local path (no host, no network-shaped path).";
        if (/^\/[\\/]/.test(tail) || tail.includes("\\")) return "Invalid git URL: a file: URL must name a local path (no host, no network-shaped path).";
        if (!tail || tail === "/") return "Invalid git URL: a file: URL must name a folder";
        return null;
      }
      const at = auth.lastIndexOf("@");
      const user = at < 0 ? "" : auth.slice(0, at), hostPort = at < 0 ? auth : auth.slice(at + 1);
      if (user.includes("@")) return "Invalid git URL: it has more than one \"@\" before the host, so git could read a different server than the one it shows";
      const hp = /^(\[[^\]]*\]|[^:[\]]*)(?::(\d{1,5}))?$/.exec(hostPort);
      if (/[[\]]/.test(hostPort) && !(hp && IPV6_RE.test(hp[1]))) return "Invalid git URL: git URL has a square bracket that git could read as the host";
      if (!hp || !hp[1]) return "Invalid git URL: it names no server";
      if (!hostOk(hp[1])) return "Invalid git URL: the host \"" + hp[1].slice(0, 80) + "\" isn't a hostname or a bracketed IPv6 address";
      if (hp[2] && (+hp[2] < 1 || +hp[2] > 65535)) return "Invalid git URL: the port must be 1 to 65535";
      if (sc === "ssh") {
        if (user && !USER_RE.test(user)) return "Invalid ssh git URL: the host must be a hostname or bracketed IPv6 literal (optionally :port), the user a plain name, and the URL may not carry ? or #";
        if (/[?#]/.test(tail)) return "Invalid ssh git URL: the host must be a hostname or bracketed IPv6 literal (optionally :port), the user a plain name, and the URL may not carry ? or #";
      }
      if (!tail || /^\/?$/.test(tail.replace(/[?#].*$/, ""))) return "Invalid git URL: it names a server but no repository";
      return null;
    }
  }
  // (scp-like: user@host:path. git reads text before "://" as a protocol, so that can't appear.)
  const scp = /^([^@/:]+)@(\[[^\]]*\]|[^:/]+):(.*)$/.exec(u);
  if (scp) {
    if (scp[3].includes("://")) return "Invalid git URL: an address written as user@host:path can't contain \"://\", because git then reads the text before \"://\" as a protocol name, as in https://. Remove the \"://\".";
    if (scp[2].includes("\\") || scp[1].includes("\\")) return "Invalid git URL: a backslash before the first \"/\" can make git connect to a different server than this address names. Remove it, or write it as %5C if it is part of a user name.";
    if (!USER_RE.test(scp[1]) || !hostOk(scp[2])) return "Invalid ssh git URL: the host must be a hostname or bracketed IPv6 literal (optionally :port), the user a plain name, and the URL may not carry ? or #";
    if (/[?#]/.test(scp[3])) return "Invalid ssh git URL: the host must be a hostname or bracketed IPv6 literal (optionally :port), the user a plain name, and the URL may not carry ? or #";
    if (!scp[3] || scp[3].startsWith("-")) return "Invalid git URL: the path after \":\" must name a repository";
    return null;
  }
  if (/[[\]]/.test(u)) return "Invalid git URL: git URL has a square bracket that git could read as the host";
  if (/^[A-Za-z]:[\\/]/.test(u)) return "Invalid git URL: a drive letter such as C: is a folder on this computer, not a git address; give the folder itself";
  return "Invalid git URL (it could not be read as a URL). Supported: https://, http://, ssh://, user@host:path and file:///path";
}

/** A branch or tag name git may be given (never an option, never a range or a path trick). */
export function gitRefError(ref) {
  const r = String(ref ?? "");
  if (!r) return null;
  if (r.startsWith("-")) return "The ref \"" + r.slice(0, 80) + "\" can't start with \"-\", because git would read it as an option";
  if (!/^[\w./-]{1,200}$/.test(r) || r.includes("..") || r.includes("//") || r.startsWith("/") || r.endsWith("/") || r.endsWith(".") || r.endsWith(".lock")) return "The ref \"" + r.slice(0, 80) + "\" is not a branch, tag or commit name git accepts";
  return null;
}

/**
 * The `-c` settings every plugin and marketplace git command runs with: only https, http and ssh (and, for a file:/// source
 * the person named, its own top level, never a submodule), never ext, fd, git, ftp or ftps; no askpass program; no bundle
 * URIs; no local hard links. Put them right after "git".
 */
export function gitSafetyArgs(url = "") {
  const file = /^file:/i.test(String(url));
  return [
    "-c", "protocol.allow=never",
    "-c", "protocol.https.allow=always",
    "-c", "protocol.http.allow=always",
    "-c", "protocol.ssh.allow=always",
    "-c", "protocol.file.allow=" + (file ? "user" : "never"),
    "-c", "protocol.ext.allow=never",
    "-c", "protocol.fd.allow=never",
    "-c", "protocol.git.allow=never",
    "-c", "protocol.ftp.allow=never",
    "-c", "protocol.ftps.allow=never",
    "-c", "core.askPass=",
    "-c", "credential.interactive=false",
    "-c", "transfer.bundleURI=false",
  ];
}

/** The ssh program git runs: never asks, never accepts a host key it hasn't seen. */
export const GIT_SSH_SAFE = "ssh -o BatchMode=yes -o StrictHostKeyChecking=yes";

/**
 * The environment for plugin and marketplace git commands, from `base` (the app's own): no terminal prompt, no askpass
 * program (GIT_ASKPASS and SSH_ASKPASS empty), no sign-in window (GCM_INTERACTIVE=never), ssh in batch mode with strict host
 * keys, and nothing from outside that would widen the protocols (GIT_ALLOW_PROTOCOL) or swap the ssh program (GIT_SSH).
 */
export function gitSafeEnv(base = {}) {
  const env = { ...base };
  for (const k of ["GIT_ALLOW_PROTOCOL", "GIT_SSH", "GIT_SSH_VARIANT", "GIT_PROTOCOL_FROM_USER", "GIT_CONFIG_PARAMETERS"]) delete env[k];
  return {
    ...env,
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    SSH_ASKPASS_REQUIRE: "never",
    GIT_SSH_COMMAND: GIT_SSH_SAFE,
  };
}
