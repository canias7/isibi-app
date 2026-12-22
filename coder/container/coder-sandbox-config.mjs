// THE SANDBOX'S SETTINGS (2026-12-05, piece A of the sandbox job; the reference app is Claude Code, its docs read as raw
// text that day: sandboxing.md, settings.md, settings-reference.md, permissions.md). One function, sandboxConfig, reads every
// `sandbox` key from the three settings files and gives the engine (coder-local-sandbox.mjs), the flows and the page one flat
// object. What it follows, in the docs' words:
//   - WHICH FILES, AND WHICH WINS (settings.md): "Settings precedence, highest first: managed settings, command line, project
//     local, shared project, user." Coder has no managed settings and no command line, so: .claude/settings.local.json, then
//     .claude/settings.json, then ~/.claude/settings.json. "A key set at a higher level overrides the same key set lower down";
//     "When you set the same list key ... in more than one file, Claude Code combines the lists instead of picking one".
//   - KEYS A PROJECT'S FILE MAY NOT SET (settings-reference.md, each key's Scope): filesystem.disabled "User or managed" ("Project
//     settings in .claude/settings.json and .claude/settings.local.json can't set it"); network.strictAllowlist "A repository
//     can't turn it on or off"; allowAppleEvents "User or managed"; allowNestedUserNamespaces "Claude Code ignores a `true` in a
//     project's .claude/settings.json or .claude/settings.local.json ... A `false` counts from any file"; tlsTerminate "A
//     repository can't switch it on"; credentials: "Claude Code drops `mask` entries from project .claude/settings.json and
//     local .claude/settings.local.json".
//   - allowUnsandboxedCommands: "A `false` in your user settings holds against a project's `true`".
//   - strictAllowlist in your own file also makes a project's allowedDomains and WebFetch(domain:...) allow rules not count
//     (sandboxing.md, "Locks that apply without an admin-required sandbox").
//   - PATHS (settings-reference.md, "Sandbox path prefixes"): "/" "Absolute path from filesystem root"; "~/" "Relative to home
//     directory"; "./ or no prefix" "Relative to the project root for project settings, or to ~/.claude for user settings";
//     "The //path prefix for absolute paths also works"; "Claude Code strips a trailing slash from a directory path".
//   - WILDCARDS ("Where wildcards work in sandbox paths"): "The wildcards *, ?, and ** work in all four sandbox.filesystem
//     path lists on macOS and in fewer places on Linux and WSL2": denyRead and allowRead, "A trailing /** works ... Any other
//     wildcard works only after the first directory name of the entry's full path"; allowWrite and denyWrite, "Only a trailing
//     /** works" ("./src/* covers only a file or directory in src that is itself named *").
//   - PERMISSION RULES JOIN IN (settings-reference.md, sandbox.filesystem): "`Edit` allow and deny rules to allowWrite and
//     denyWrite, `Read` deny rules to denyRead, and `WebFetch(domain:...)` allow and deny rules to the network domain lists".
//     A rule's path is spelled the rules' way (permissions.md, "How path patterns match"): "//path" absolute, "~/path" home,
//     "/path" "relative to the settings source", "path or ./path" "relative to current directory".
//   - ADDED FOLDERS: sandboxed commands "can write to the working directory, the per-user temp directory, and directories you
//     add with --add-dir, /add-dir, or permissions.additionalDirectories".
//   - SITE LISTS: "an optional :port suffix"; "Write IPv6 literals bracketed"; an unbracketed one: deny lists deny "every
//     reading the entry parses as", allow lists "never allow more than you wrote"; a trailing dot "blocks the same connections".
//   - SAVING (sandboxing.md): the panel "saves it to your project's local settings at .claude/settings.local.json"; "Claude
//     Code adds that file to your global gitignore when it saves a setting there"; "Sandbox settings not changed: <file>
//     couldn't be updated (EACCES)"; "Sandbox settings can't be changed here. Higher-priority settings override them."
// TRUST (Coder's existing gate, the "Trust this folder's settings" tick: a folder's deny rules always apply, its allow rules
// and working folders once ticked): until the tick, a project's .claude/settings.json only ever tightens the sandbox here. The
// local file is the person's own (settings.md: "Its allow rules don't wait for trust while the file stays untracked"), unless
// it is tracked by git or .claude is a link (permissions.md: "treats it as repository-supplied instead").
// NOT HERE (the owner, 2026-12-05): company-managed settings (allowManaged*, bwrapPath, socatPath): read, never applied, and
// listed in `ignored`.
// MASKING (the owner, 2026-12-07, reversing the 2026-12-05 "not here"): `mask` entries, network.tlsTerminate,
// credentials.allowPlaintextInject, awsPairs and sigv4 are read here, "only from user settings" (Coder has no managed settings
// and no --settings flag), and applied by coder-sandbox-mask.mjs. An invalid `mask` entry "is degraded to mode: deny with a
// warning, so the credential stays blocked, not masked" (settings-reference.md, said there of managed settings; Coder does the
// same for the person's own file, the only place a mask is read). "When the same variable is listed with deny in any scope,
// deny takes precedence."
import { statSync, lstatSync, readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync, appendFileSync, unlinkSync, accessSync, constants } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve, isAbsolute, dirname } from "node:path";
import { isIPv6 } from "node:net";
import { listEntry, listProblem } from "./coder-secrets.mjs";

const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const MAX_ENTRIES = 200, MAX_LEN = 1000;
const NOT_TRUSTED = "this folder's settings are not trusted yet, and this would loosen the sandbox";
const USER_ONLY = "only your own ~/.coder/settings.json may set this";
const NOT_BUILT = "Coder does not have this";

/** A settings file read: { json } (null when there is none), or { error } when it is there and is not a JSON object. */
export function readSettings(f) {
  let text;
  try { const st = statSync(f); if (!st.isFile() || st.size > 1_000_000) return { json: null }; text = readFileSync(f, "utf8"); } catch { return { json: null }; }
  try { const j = JSON.parse(text); return isObj(j) ? { json: j } : { json: null, error: "it is not a JSON object", text }; } catch (e) { return { json: null, error: String((e && e.message) || e).slice(0, 160), text }; }
}

/** Whether a path has a wildcard character (`*`, `?` or `[`). */
export const hasWild = (p) => /[*?[]/.test(String(p || ""));

/**
 * A SANDBOX PATH (the reference app's prefix rules): "~/" is the home folder, "/" an absolute path ("//" too), and a relative
 * path (or "./") is from the settings file's own place: the project's folder for the project's files, ~/.claude for the
 * person's. A trailing slash is dropped. Wildcards are kept as written.
 */
export function sandboxPath(p, { home, base }) {
  let s = String(p || "");
  if (!s) return "";
  if (s.startsWith("//")) s = "/" + s.replace(/^\/+/, "");
  if (s === "~" || s === "~/") return resolve(home);
  if (s.startsWith("~/")) return resolve(home, s.slice(2));
  if (isAbsolute(s)) return resolve(s);
  return resolve(base, s);
}

/**
 * A PERMISSION RULE'S PATH (permissions.md, "How path patterns match"; not the sandbox's own spelling): "//path" absolute,
 * "~/path" from home, "/path" from the settings source's place (`base`), "path" or "./path" from the working folder (`cwd`).
 * "" for a `!` rule or a rule on an input (Read(offset:5)), which name no path to add.
 */
export function rulePath(spec, { home, base, cwd }) {
  const s = String(spec || "").trim();
  if (!s || s === "*" || s.startsWith("!") || /^[A-Za-z_]\w*\s*:/.test(s)) return "";
  if (s.startsWith("//")) return resolve("/" + s.replace(/^\/+/, ""));
  if (s === "~" || s === "~/") return resolve(home);
  if (s.startsWith("~/")) return resolve(home, s.slice(2));
  if (s.startsWith("/")) return resolve(base, "." + s);
  return resolve(cwd, s);
}

/** One `[...]` of a wildcard path, from the `[`: { end, body } when it is a usable set, null when it is plain text ("[user-id]": "the hyphen's left character sorts after its right"). */
function classAt(g, i) {
  const from = g[i + 1] === "!" || g[i + 1] === "^" ? i + 2 : i + 1;
  const j = g.indexOf("]", from + 1);
  if (j < 0) return null;
  const body = g.slice(from, j);
  if (!body || body.includes("/")) return null;
  for (let k = 1; k < body.length - 1; k++) if (body[k] === "-" && body[k - 1] > body[k + 1]) return null;
  return { end: j, body, not: from === i + 2 };
}
/** Whether a path's only wildcards are brackets, and none of them is a usable set (then it is the folder's real name). */
const plainBrackets = (p) => { if (/[*?]/.test(p)) return false; for (let i = 0; i < p.length; i++) if (p[i] === "[" && classAt(p, i)) return false; return true; };

/**
 * A WILDCARD PATH AS A REGULAR EXPRESSION: `**` any folders, `*` any text inside one name, `?` one character, `[abc]` one of a
 * set; braces and parentheses are ordinary characters. A match on a folder covers what is in it ("When a wildcard denyRead
 * entry ... matches a directory, Claude Code blocks reads of its contents as well"). `whole`: no such cover.
 */
export function globRegex(glob, { whole = false } = {}) {
  const g = String(glob || ""), esc = (c) => c.replace(/[.+^${}()|\\\]*?[-]/g, "\\$&");
  let re = "^";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*" && g[i + 1] === "*") { i++; if (g[i + 1] === "/") { i++; re += "(?:.*/)?"; } else re += ".*"; }
    else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[") { const k = classAt(g, i); if (k) { re += "[" + (k.not ? "^" : "") + k.body.replace(/[\\\]^]/g, "\\$&") + "]"; i = k.end; } else re += "\\["; }
    else re += esc(c);
  }
  return new RegExp(re + (whole ? "$" : "(?:/.*)?$"), "s");
}

/**
 * WHAT A WILDCARD PATH NAMES ON THIS COMPUTER NOW (Linux, where bubblewrap takes real paths only; the reference engine looks
 * them up the same way before each command). Walked one name at a time, never through a link, and stopped after `max` looks.
 * → { paths, cut } (`cut`: stopped early, so some may be missing).
 */
export function expandGlob(glob, { max = 20_000, most = 500, list = (d) => readdirSync(d, { withFileTypes: true }) } = {}) {
  const segs = String(glob || "").split("/").filter(Boolean), out = new Set();
  let looks = 0, cut = false;
  const walk = (dir, i) => {
    if (cut) return;
    if (i >= segs.length) { out.add(dir || "/"); return; }
    const seg = segs[i];
    if (!hasWild(seg)) { let st = null; try { st = lstatSync(dir + "/" + seg); } catch { return; } if (i === segs.length - 1) out.add(dir + "/" + seg); else if (st.isDirectory()) walk(dir + "/" + seg, i + 1); return; }
    let names = [];
    try { names = list(dir || "/"); } catch { return; }
    if (seg === "**") {
      walk(dir, i + 1);
      for (const e of names) { if (++looks > max || out.size >= most) { cut = true; return; } if (e.isDirectory()) walk(dir + "/" + e.name, i); }
      return;
    }
    const rx = globRegex(seg, { whole: true });
    for (const e of names) {
      if (++looks > max || out.size >= most) { cut = true; return; }
      if (!rx.test(e.name)) continue;
      if (i === segs.length - 1) out.add(dir + "/" + e.name); else if (e.isDirectory()) walk(dir + "/" + e.name, i + 1);
    }
  };
  walk("", 0);
  return { paths: [...out], cut };
}

/** A wildcard entry for the engine, { glob }. Read as text it is the path as written, so code that still takes every entry as a plain path gets an absolute one. */
const globEntry = (p) => Object.defineProperty({ glob: p }, "toString", { value: () => p, enumerable: false });

/**
 * ONE ENTRY OF A PATH LIST, as the engine takes it: absolute paths, and on macOS `{ glob }` for a wildcard (Seatbelt matches
 * it as a pattern). `kind`: "read" (denyRead, allowRead) or "write" (allowWrite, denyWrite). `full`: the resolved path.
 * → { entries, note }: note "" or "first" (a Linux read wildcard before the first folder name: covers nothing), "write" (a
 * Linux write wildcard: only a file with that very name), "cut" (too many files to look through).
 */
export function pathEntries(full, { platform = process.platform, kind = "read", expand = expandGlob } = {}) {
  let p = String(full || "");
  if (!p) return { entries: [], note: "" };
  // ("A trailing /** works, so ~/build/** covers the same directory as ~/build", on every platform and in every list.)
  while (p.endsWith("/**")) p = p.slice(0, -3) || "/";
  if (!hasWild(p) || plainBrackets(p)) return { entries: [p], note: "" };
  // (Brackets alone, "./app/[slug]": "[slug] is the directory's real name", and "the brackets ... are also a pattern".)
  const named = !/[*?]/.test(p);
  if (platform === "darwin") return { entries: named ? [p, globEntry(p)] : [globEntry(p)], note: "" };
  if (kind === "write") return { entries: [p], note: named ? "" : "write" };
  if (hasWild(p.split("/")[1] || "")) return { entries: [], note: "first" };
  const found = expand(p);
  return { entries: [...new Set([...(named ? [p] : []), ...found.paths])], note: found.cut ? "cut" : "" };
}

/**
 * ONE ENTRY OF A SITE LIST, tidied: lower case, a trailing dot dropped ("example.com." "blocks the same connections as
 * example.com"), an IPv6 address in brackets. An unbracketed IPv6 entry such as "::1:443" can be read two ways: a deny list
 * gets "every reading the entry parses as"; an allow list gets the address-and-port reading only, or nothing ("never allows
 * more than you wrote"). → { entries, why } (`why`: what is wrong, when nothing could be used).
 */
export function domainEntries(raw, kind = "allow") {
  let s = String(raw ?? "").trim().toLowerCase();
  if (!s || s.length > 260) return { entries: [], why: "it is not a site name" };
  if (!s.startsWith("[") && (s.match(/:/g) || []).length >= 2) {
    const k = s.lastIndexOf(":"), host = s.slice(0, k), port = s.slice(k + 1);
    const withPort = isIPv6(host) && /^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535 ? "[" + host + "]:" + Number(port) : "";
    const whole = isIPv6(s) ? "[" + s + "]" : "";
    if (!withPort && !whole) return { entries: [], why: "it is not a site name or an address" };
    if (kind === "deny") return { entries: [whole, withPort].filter(Boolean), why: "" };
    s = withPort || whole;
  } else if (!s.startsWith("[")) {
    const m = /^(.*?)(:\d{1,5})?$/.exec(s);
    s = m[1].replace(/\.$/, "") + (m[2] || "");
  }
  // (A port is 1 to 65535: ":0" is no port.)
  const port = /:(\d{1,5})$/.exec(s);
  if (port && !(Number(port[1]) >= 1 && Number(port[1]) <= 65535)) return { entries: [], why: "its port is not 1 to 65535" };
  if (!listEntry(s)) return { entries: [], why: "it is not a site name (\"example.com\"), a wildcard (\"*.example.com\") or an address, with an optional \":port\"" };
  // (An allow entry that names loopback or an address under another spelling is left out: "may drop the entry entirely rather
  // than widen the allowlist". The same check as a command's own list, coder-secrets.mjs listProblem.)
  if (kind === "allow" && listProblem([s])) return { entries: [], why: "it names an address under a spelling the sandbox would not dial" };
  return { entries: [s], why: "" };
}

// ── WHAT THE CHAT ADDS (its added folders, its permission rules, whether the folder's settings are trusted) ────────────────
// The engine is made once for a runner and reads the settings again for each command; a turn gives it the chat's own part
// here (server.mjs, at the start of each turn). Arguments given to sandboxConfig itself win over this.
const CONTEXT = new Map();
/** Sets what a chat adds for `folder`: { trust, rules, extraDirs, scrub }. `extraDirs` may be the turn's own list, read as it is at each command. */
export function setSandboxContext(folder, ctx) {
  const k = resolve(String(folder || ""));
  if (!isObj(ctx)) { CONTEXT.delete(k); return; }
  CONTEXT.set(k, { trust: ctx.trust === true, rules: ctx.rules || null, extraDirs: Array.isArray(ctx.extraDirs) ? ctx.extraDirs : [], scrub: ctx.scrub === true });
  while (CONTEXT.size > 200) CONTEXT.delete(CONTEXT.keys().next().value);
}
export const sandboxContext = (folder) => CONTEXT.get(resolve(String(folder || ""))) || null;

/** Whether the project's local settings file counts as the repository's own: tracked by git, or .claude is a link. */
export function localIsRepos(folder, { home = homedir(), run = execFileSync } = {}) {
  try { if (lstatSync(join(folder, ".coder")).isSymbolicLink()) return true; } catch { return false; }
  try { lstatSync(join(folder, ".coder", "settings.local.json")); } catch { return false; }
  try { run("git", ["-C", folder, "ls-files", "--error-unmatch", "--", ".coder/settings.local.json"], { stdio: "ignore", timeout: 5000, env: { ...process.env, HOME: home, GIT_OPTIONAL_LOCKS: "0" } }); return true; } catch { return false; }
}

const SCOPE_PLACE = { user: "your ~/.coder/settings.json", project: "this project's .coder/settings.json", local: "this project's .coder/settings.local.json", rules: "this chat's permission rules" };
const settingsFiles = (home, folder) => [
  { scope: "user", f: join(home, ".coder", "settings.json"), base: join(home, ".coder") },
  { scope: "project", f: join(folder, ".coder", "settings.json"), base: folder },
  { scope: "local", f: join(folder, ".coder", "settings.local.json"), base: folder },
];
/** A value as it is shown in a sentence. */
const shown = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return String(s === undefined ? v : s).slice(0, 80); };

// (Each on/off key: its name in the settings file, its name in the config, its default, and the value that tightens.)
const SWITCHES = [
  { key: "enabled", name: "enabled", tight: true },
  { key: "failIfUnavailable", name: "failIfUnavailable", tight: true },
  { key: "autoAllowBashIfSandboxed", name: "autoAllow", tight: false },
  { key: "allowUnsandboxedCommands", name: "allowUnsandboxed", tight: false },
  { key: "enableWeakerNestedSandbox", name: "weakerNested", tight: false },
  { key: "enableWeakerNetworkIsolation", name: "weakerNetwork", tight: false },
  { key: "allowAppleEvents", name: "allowAppleEvents", tight: false, userOnly: true },
  { key: "allowNestedUserNamespaces", name: "allowNestedUserns", tight: false, trueUserOnly: true },
  { key: "allowNewRepositories", name: "allowNewRepos", tight: false, userOnly: true },
  { key: "filesystem.disabled", name: "fsDisabled", tight: false, userOnly: true },
  { key: "network.strictAllowlist", name: "strictAllowlist", tight: true, userOnly: true },
  { key: "network.allowLocalBinding", name: "allowLocalBinding", tight: false },
  { key: "network.allowAllUnixSockets", name: "allowAllUnixSockets", tight: false },
];
// (Keys that are read and never applied, with the reason: company-managed settings, a proxy of the person's own.)
const NOT_APPLIED = {
  bwrapPath: "company-managed settings only", socatPath: "company-managed settings only", ripgrep: NOT_BUILT,
  "filesystem.allowManagedReadPathsOnly": "company-managed settings only", "network.allowManagedDomainsOnly": "company-managed settings only",
  "network.httpProxyPort": "Coder always uses its own proxy", "network.socksProxyPort": "Coder always uses its own proxy",
};
/** What is wrong with a `mask` entry's fields, or "" (settings-reference.md, "Mask fields for files" and "for environment variables"). */
export function maskProblem(e, k) {
  if (e.extract !== undefined) {
    if (typeof e.extract !== "string" || !e.extract) return "its extract is not a regular expression";
    let rx;
    try { rx = new RegExp(e.extract); } catch { return "its extract pattern is not a valid regular expression"; }
    if (new RegExp(rx.source + "|").exec("").length < 2) return "its extract pattern has no capturing group";
  }
  if (e.decode !== undefined && e.decode !== "jwt") return "its decode is not \"jwt\"";
  if (k === "envVars" && e.extract !== undefined && e.decode !== undefined) return "extract and decode can't be combined on the same entry";
  if (e.maskClaims !== undefined) {
    if (!Array.isArray(e.maskClaims) || !e.maskClaims.length || e.maskClaims.some((c) => typeof c !== "string" || !c)) return "its maskClaims is not a list of claim names";
    if (e.decode === undefined) return "maskClaims requires decode";
  }
  if (e.onExtractNoMatch !== undefined) {
    if (!["warn", "deny", "error"].includes(e.onExtractNoMatch)) return "its onExtractNoMatch is not \"warn\", \"deny\" or \"error\"";
    if (k === "envVars" && e.decode !== undefined && e.onExtractNoMatch !== "warn") return "on an entry with decode, only onExtractNoMatch \"warn\" is accepted";
  }
  if (e.maskDuplicates !== undefined && (k !== "files" || typeof e.maskDuplicates !== "boolean")) return k !== "files" ? "maskDuplicates is for files only" : "its maskDuplicates is neither true nor false";
  if (e.injectHosts !== undefined && (!Array.isArray(e.injectHosts) || e.injectHosts.some((h) => typeof h !== "string" || !h.trim()))) return "its injectHosts is not a list of hosts";
  return "";
}
/** An IPv6 address in its canonical compressed form. */
function canonV6(a) { try { return new URL("http://[" + a + "]/").hostname.replace(/^\[|\]$/g, ""); } catch { return a; } }
const plainList = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === "string" && x) : []);
const at = (obj, path) => { let o = obj; for (const k of path.split(".")) { if (!isObj(o) || !Object.hasOwn(o, k)) return undefined; o = o[k]; } return o; };

/**
 * THE SANDBOX'S SETTINGS for a local chat, as one flat object (the contract in the 2026-12-05 plan).
 * `home`, `folder`: the person's home and the chat's folder. `extraDirs`: the chat's added folders (absolute). `rules`: the
 * chat's own permission rules, { allow, deny } or a list of such. `trust`: the "Trust this folder's settings" tick.
 * `scrub`: the subprocess secret scrub is on (it "turns auto-allow off", and filesystem.disabled and a `true`
 * allowNestedUserNamespaces are then ignored "from every source"). `read`: a stand-in file reader for tests, (file) → object.
 * → { enabled, failIfUnavailable, excludedCommands, fsDisabled, allowWrite, denyWrite, denyRead, allowRead, allowedDomains,
 *     deniedDomains, denyEnv, dirs, autoAllow, allowUnsandboxed, strictAllowlist, ignoreViolations, allowLocalBinding,
 *     allowUnixSockets, allowAllUnixSockets, allowMachLookup, weakerNested, weakerNetwork, allowAppleEvents, allowNestedUserns, allowNewRepos,
 *     sources, listFrom, ignored, problems }
 */
export function sandboxConfig({ home = homedir(), folder, extraDirs, rules, read = null, platform = process.platform, trust, scrub, tracked = null, expand = expandGlob } = {}) {
  folder = resolve(String(folder || "."));
  const ctx = sandboxContext(folder) || {};
  if (trust === undefined) trust = ctx.trust === true;
  if (rules === undefined) rules = ctx.rules || null;
  if (extraDirs === undefined) extraDirs = ctx.extraDirs || [];
  if (scrub === undefined) scrub = ctx.scrub === true;
  const out = {
    enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false,
    allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [],
    autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {},
    allowLocalBinding: false, allowUnixSockets: [], allowAllUnixSockets: false, allowMachLookup: [],
    weakerNested: false, weakerNetwork: false, allowAppleEvents: false, allowNestedUserns: false, allowNewRepos: false,
    sources: {}, listFrom: { allowedDomains: {} }, ignored: [], problems: [],
    maskEnv: [], maskFiles: [], tlsTerminate: null, allowPlaintextInject: false, awsPairs: null, sigv4: {},
    credPreset: "standard", credHidden: [], credOpen: [],
  };
  const problem = (key, said) => { if (!out.problems.some((p) => p.key === key && p.said === said)) out.problems.push({ key, said }); };
  const ignore = (key, from, why) => { if (!out.ignored.some((p) => p.key === key && p.from === from)) out.ignored.push({ key, from, why }); };
  let userStrictOff = false, localRepos = null;
  const isRepos = () => { if (localRepos === null) localRepos = typeof tracked === "function" ? !!tracked(folder) : localIsRepos(folder, { home }); return localRepos; };

  // One path of a list, added: resolved, its wildcards worked out for this platform, and what is wrong with it said.
  const addPath = (listName, full, { key, place, kind, rule = "", raw = "" }) => {
    const r = pathEntries(full, { platform, kind, expand });
    out[listName].push(...r.entries);
    if (!r.note) return;
    const lead = rule ? "The rule " + rule + " in " + place : key + " in " + place + " has " + shown(raw || full);
    if (r.note === "first") problem(key, lead + ": a wildcard before the first folder name covers nothing for sandboxed commands on Linux. Write one entry for each top folder, such as /srv/**/*.pem.");
    else if (r.note === "write") problem(key, lead + ": a wildcard does not work for what sandboxed commands may change on Linux (only a trailing /** does). Write the folder itself, or one entry for each path.");
    else problem(key, lead + ": the wildcard matches too many files to look through, so only the first ones found are covered. Write a narrower entry.");
  };
  const addSite = (listName, raw, { key, place, scope, kind }) => {
    const r = domainEntries(raw, kind);
    if (!r.entries.length) { problem(key, key + " in " + place + " has " + shown(raw) + ", but " + r.why + ", so it is skipped."); return; }
    out[listName].push(...r.entries);
    if (listName === "allowedDomains") for (const e of r.entries) (out.listFrom.allowedDomains[e] ||= []).includes(scope) || out.listFrom.allowedDomains[e].push(scope);
  };
  // A list of text entries from a settings file: [] and a sentence when it is not one.
  const texts = (v, key, place) => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) { problem(key, key + " is set to " + shown(v) + " in " + place + ", which is not a list, so it is ignored."); return []; }
    const good = v.filter((x) => typeof x === "string" && x.trim() && x.length < MAX_LEN).slice(0, MAX_ENTRIES);
    if (good.length !== v.length) problem(key, key + " in " + place + " has " + (v.length - good.length === 1 ? "an entry that is" : (v.length - good.length) + " entries that are") + " not text (or too long, or over " + MAX_ENTRIES + "), skipped.");
    return good;
  };
  // The permission rules that join the sandbox's lists, from one place.
  const addRules = (perms, { scope, place, base, own, locked }) => {
    if (!isObj(perms)) return;
    for (const kind of ["allow", "deny"]) {
      let held = 0;
      for (const text of Array.isArray(perms[kind]) ? perms[kind].slice(0, 2000) : []) {
        const m = typeof text === "string" && text.length <= 400 ? /^(Edit|Read|WebFetch)\(([\s\S]+)\)$/.exec(text.trim()) : null;
        if (!m || (m[1] === "Read" && kind === "allow")) continue;
        const key = "permissions." + kind;
        if (m[1] === "WebFetch") {
          const d = /^domain\s*:\s*(.+)$/i.exec(m[2].trim());
          if (!d) continue;
          const host = d[1].trim().toLowerCase().replace(/\.$/, "");
          // (A rule's wildcard anywhere but a leading "*." has no spelling in the sandbox's site lists.)
          if (host === "*" || host.replace(/^\*\./, "").includes("*")) { if (kind === "deny") problem(key, "The rule " + text.trim() + " in " + place + " has a wildcard the sandbox's site lists cannot hold, so sandboxed commands are not held by it. Add each site to sandbox.network.deniedDomains."); else ignore(key + " " + text.trim(), scope, "a wildcard the sandbox's site lists cannot hold"); continue; }
          if (kind === "allow" && !own) { held++; continue; }
          if (kind === "allow" && locked) { ignore(key + " " + text.trim(), scope, "your own settings file turns on strictAllowlist, so a project's allowed sites do not count"); continue; }
          addSite(kind === "allow" ? "allowedDomains" : "deniedDomains", host, { key, place, scope, kind });
          continue;
        }
        const full = rulePath(m[2], { home, base, cwd: folder });
        if (!full) continue;
        if (kind === "allow" && !own) { held++; continue; }
        addPath(m[1] === "Read" ? "denyRead" : kind === "allow" ? "allowWrite" : "denyWrite", full, { key, place, kind: m[1] === "Read" ? "read" : "write", rule: text.trim() });
      }
      if (held) ignore("permissions.allow", scope, NOT_TRUSTED);
    }
  };

  for (const { scope, f, base } of settingsFiles(home, folder)) {
    const place = SCOPE_PLACE[scope];
    let j = null;
    if (typeof read === "function") j = read(f);
    else { const r = readSettings(f); j = r.json; if (r.error && /"sandbox"/.test(r.text || "")) problem("file", place.charAt(0).toUpperCase() + place.slice(1) + " could not be read as JSON (" + r.error + "), so its sandbox settings are not used."); }
    if (!isObj(j)) continue;
    // (Widening values count from the person's own file; from the project's once its settings are trusted; and from the local
    // file when it is the person's own, not the repository's.)
    const own = scope === "user" || trust === true || (scope === "local" && !isRepos());
    const locked = scope !== "user" && out.strictAllowlist === true && out.sources.strictAllowlist === "user";
    const perms = isObj(j.permissions) ? j.permissions : null;
    if (perms) {
      const dirs = texts(perms.additionalDirectories, "permissions.additionalDirectories", place);
      if (dirs.length && !own) ignore("permissions.additionalDirectories", scope, NOT_TRUSTED);
      else for (const d of dirs) out.dirs.push(sandboxPath(d, { home, base: folder }));
      addRules(perms, { scope, place, base, own, locked });
    }
    if (j.sandbox === undefined) continue;
    const sb = j.sandbox;
    if (!isObj(sb)) { problem("sandbox", "sandbox is set to " + shown(sb) + " in " + place + ", which is not a block of settings, so it is ignored."); continue; }
    for (const part of ["filesystem", "network", "credentials"]) if (sb[part] !== undefined && !isObj(sb[part])) problem("sandbox." + part, "sandbox." + part + " is set to " + shown(sb[part]) + " in " + place + ", which is not a block of settings, so it is ignored.");
    const pathOf = (p) => sandboxPath(p, { home, base });

    for (const s of SWITCHES) {
      const v = at(sb, s.key), key = "sandbox." + s.key;
      if (v === undefined) continue;
      if (typeof v !== "boolean") { problem(key, key + " is set to " + shown(v) + " in " + place + ", which is neither true nor false, so it is ignored."); continue; }
      if (s.userOnly && scope !== "user") { ignore(key, scope, USER_ONLY); continue; }
      if (s.trueUserOnly && v === true && scope !== "user") { ignore(key, scope, USER_ONLY + " to true"); continue; }
      if (!own && v !== s.tight) { ignore(key, scope, NOT_TRUSTED); continue; }
      if (s.name === "allowUnsandboxed" && scope === "user" && v === false) userStrictOff = true;
      out[s.name] = v; out.sources[s.name] = scope;
    }
    for (const [k, why] of Object.entries(NOT_APPLIED)) if (at(sb, k) !== undefined) ignore("sandbox." + k, scope, why);

    // (Lists that widen wait for trust; lists that deny "only ever narrow access, so any scope can add one".)
    const wide = (k) => { const v = texts(at(sb, k), "sandbox." + k, place); if (v.length && !own) { ignore("sandbox." + k, scope, NOT_TRUSTED); return []; } return v; };
    out.excludedCommands.push(...wide("excludedCommands").map((x) => x.trim()));
    for (const p of wide("filesystem.allowWrite")) addPath("allowWrite", pathOf(p), { key: "sandbox.filesystem.allowWrite", place, kind: "write", raw: p });
    for (const p of wide("filesystem.allowRead")) addPath("allowRead", pathOf(p), { key: "sandbox.filesystem.allowRead", place, kind: "read", raw: p });
    for (const p of texts(at(sb, "filesystem.denyWrite"), "sandbox.filesystem.denyWrite", place)) addPath("denyWrite", pathOf(p), { key: "sandbox.filesystem.denyWrite", place, kind: "write", raw: p });
    for (const p of texts(at(sb, "filesystem.denyRead"), "sandbox.filesystem.denyRead", place)) addPath("denyRead", pathOf(p), { key: "sandbox.filesystem.denyRead", place, kind: "read", raw: p });
    {
      const sites = wide("network.allowedDomains");
      if (sites.length && locked) ignore("sandbox.network.allowedDomains", scope, "your own settings file turns on strictAllowlist, so a project's allowed sites do not count");
      else for (const d of sites) addSite("allowedDomains", d, { key: "sandbox.network.allowedDomains", place, scope, kind: "allow" });
    }
    for (const d of texts(at(sb, "network.deniedDomains"), "sandbox.network.deniedDomains", place)) addSite("deniedDomains", d, { key: "sandbox.network.deniedDomains", place, scope, kind: "deny" });
    for (const p of wide("network.allowUnixSockets")) out.allowUnixSockets.push(pathOf(p));
    for (const n of wide("network.allowMachLookup")) {
      // ("each a service name; a single trailing * matches a prefix, and "*" alone matches every service")
      if (/^(\*|[A-Za-z0-9._-]+\*?)$/.test(n.trim())) out.allowMachLookup.push(n.trim());
      else problem("sandbox.network.allowMachLookup", "sandbox.network.allowMachLookup in " + place + " has " + shown(n) + ", which is not a service name (a single * may end it), so it is skipped.");
    }
    if (sb.ignoreViolations !== undefined) {
      const iv = sb.ignoreViolations;
      if (!isObj(iv)) problem("sandbox.ignoreViolations", "sandbox.ignoreViolations is set to " + shown(iv) + " in " + place + ", which is not a list of commands with what to ignore for each, so it is ignored.");
      else if (!own) ignore("sandbox.ignoreViolations", scope, NOT_TRUSTED);
      else for (const [cmd, v] of Object.entries(iv).slice(0, MAX_ENTRIES)) { const got = texts(v, "sandbox.ignoreViolations", place); if (cmd && got.length) out.ignoreViolations[cmd] = [...new Set([...(out.ignoreViolations[cmd] || []), ...got])]; }
    }
    const cr = isObj(sb.credentials) ? sb.credentials : {};
    for (const [k, id, ok] of [["files", "path", (x) => typeof x === "string" && x && x.length < MAX_LEN], ["envVars", "name", (x) => typeof x === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(x)]]) {
      const key = "sandbox.credentials." + k, v = cr[k];
      if (v === undefined) continue;
      if (!Array.isArray(v)) { problem(key, key + " is set to " + shown(v) + " in " + place + ", which is not a list, so it is ignored."); continue; }
      for (const e of v.slice(0, MAX_ENTRIES)) {
        if (!isObj(e) || !ok(e[id]) || !["deny", "mask"].includes(e.mode)) { problem(key, key + " in " + place + " has " + shown(e) + ", which is not { \"" + id + "\": …, \"mode\": \"deny\" }, so it is skipped."); continue; }
        if (e.mode === "mask") {
          // ("Claude Code drops mask entries from project .claude/settings.json and local .claude/settings.local.json".)
          if (scope !== "user") { ignore(key + " " + e[id] + " (mask)", scope, USER_ONLY); continue; }
          const bad = maskProblem(e, k);
          if (!bad) {
            const m = { injectHosts: Array.isArray(e.injectHosts) ? e.injectHosts.map((h) => String(h).trim()).filter(Boolean) : null, extract: e.extract || "", decode: e.decode || "", maskClaims: e.maskClaims || null, onExtractNoMatch: e.onExtractNoMatch || "warn" };
            if (k === "files") out.maskFiles.push({ ...m, path: pathOf(e.path), raw: e.path, maskDuplicates: e.maskDuplicates === true });
            else out.maskEnv.push({ ...m, name: e.name });
            continue;
          }
          problem(key, key + " in " + place + " has " + e[id] + " with the mode \"mask\", but " + bad + ", so it is blocked (deny) instead of masked until you fix the entry.");
        }
        if (k === "files") addPath("denyRead", pathOf(e.path), { key, place, kind: "read", raw: e.path }); else out.denyEnv.push(e.name);
      }
    }
    // (credentials.preset: "standard" hides the common credential locations, "none" leaves them readable; "User or managed".
    // Safety item 4 of 2026-12-15.)
    if (cr.preset !== undefined) {
      const key = "sandbox.credentials.preset";
      if (cr.preset !== "standard" && cr.preset !== "none") problem(key, key + " is set to " + shown(cr.preset) + " in " + place + ", which is neither \"standard\" nor \"none\", so the common credential locations stay hidden.");
      else if (scope !== "user") ignore(key, scope, USER_ONLY);
      else { out.credPreset = cr.preset; out.sources.credPreset = scope; }
    }
    // (The rest of masking: "only from user settings, managed settings, and the --settings flag"; "A repository can't switch it on or supply a certificate authority".)
    for (const [k, v] of [["network.tlsTerminate", at(sb, "network.tlsTerminate")], ["credentials.allowPlaintextInject", cr.allowPlaintextInject], ["credentials.awsPairs", cr.awsPairs], ["credentials.sigv4", cr.sigv4]]) {
      if (v === undefined) continue;
      const key = "sandbox." + k;
      if (scope !== "user") { ignore(key, scope, USER_ONLY); continue; }
      const no = (why) => problem(key, key + " in " + place + " " + why + ", so it is ignored.");
      if (k === "network.tlsTerminate") {
        if (!isObj(v)) { no("is not a block of settings ({} or { \"caCertPath\": …, \"caKeyPath\": … })"); continue; }
        const c = v.caCertPath, kk = v.caKeyPath;
        if ((c === undefined) !== (kk === undefined)) { no("sets one of caCertPath and caKeyPath without the other"); continue; }
        if (c !== undefined && (typeof c !== "string" || !c || typeof kk !== "string" || !kk)) { no("has a caCertPath or caKeyPath that is not a file path"); continue; }
        out.tlsTerminate = c === undefined ? {} : { caCertPath: pathOf(c), caKeyPath: pathOf(kk) };
        // (The authority's key is the proxy's alone: a sandboxed command may not read it.)
        if (kk !== undefined) addPath("denyRead", pathOf(kk), { key, place, kind: "read", raw: kk });
      } else if (k === "credentials.allowPlaintextInject") {
        if (typeof v !== "boolean") { no("is neither true nor false"); continue; }
        out.allowPlaintextInject = v;
      } else if (k === "credentials.awsPairs") {
        if (!Array.isArray(v)) { no("is not a list"); continue; }
        const okName = (x) => typeof x === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(x);
        out.awsPairs = [];
        for (const p of v.slice(0, MAX_ENTRIES)) {
          if (!isObj(p) || !okName(p.accessKeyIdVar) || !okName(p.secretAccessKeyVar) || (p.sessionTokenVar !== undefined && !okName(p.sessionTokenVar))) { problem(key, key + " in " + place + " has " + shown(p) + ", which is not { \"accessKeyIdVar\": …, \"secretAccessKeyVar\": … }, so it is skipped."); continue; }
          out.awsPairs.push({ accessKeyIdVar: p.accessKeyIdVar, secretAccessKeyVar: p.secretAccessKeyVar, ...(p.sessionTokenVar ? { sessionTokenVar: p.sessionTokenVar } : {}) });
        }
      } else {
        if (!isObj(v)) { no("is not a block of settings"); continue; }
        const got = {};
        for (const [f, x] of Object.entries(v)) {
          if (!["streaming", "presigned", "sigv4a"].includes(f)) { problem(key, key + " in " + place + " has " + shown(f) + ", which is not streaming, presigned or sigv4a, so it is skipped."); continue; }
          if (x !== "deny" && x !== "passthrough") { problem(key, key + "." + f + " in " + place + " is " + shown(x) + ", which is neither \"deny\" nor \"passthrough\", so it stays \"deny\"."); continue; }
          got[f] = x;
        }
        out.sigv4 = got;
      }
    }
  }

  // MASKING, all files read: "deny takes precedence"; the pairs checked; what can never work said.
  {
    const deniedPaths = new Set(plainList(out.denyRead));
    out.maskEnv = out.maskEnv.filter((e) => !out.denyEnv.includes(e.name)).filter((e, i, a) => a.findIndex((x) => x.name === e.name) === i);
    out.maskFiles = out.maskFiles.filter((e) => !deniedPaths.has(e.path)).filter((e, i, a) => a.findIndex((x) => x.path === e.path) === i);
    if (Array.isArray(out.awsPairs)) {
      const whole = new Set(out.maskEnv.filter((e) => !e.extract && !e.decode).map((e) => e.name)), used = new Set();
      out.awsPairs = out.awsPairs.filter((p) => {
        const names = [p.accessKeyIdVar, p.secretAccessKeyVar, p.sessionTokenVar].filter(Boolean);
        const notMask = names.find((n) => !whole.has(n)), twice = names.find((n) => used.has(n));
        const why = notMask ? notMask + " is not a whole-value mask entry in sandbox.credentials.envVars" : twice ? twice + " already fills a slot in another pair" : "";
        if (why) { problem("sandbox.credentials.awsPairs", "sandbox.credentials.awsPairs has a pair where " + why + ", so that pair is not re-signed."); return false; }
        names.forEach((n) => used.add(n));
        return true;
      });
    }
    const listedHost = (h) => out.allowedDomains.some((d) => { const x = String(d).replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase(); return x === h || (x.startsWith("*.") && h.endsWith(x.slice(1))); });
    const never = [];
    for (const e of [...out.maskEnv, ...out.maskFiles]) for (const h of e.injectHosts || []) {
      const hl = h.toLowerCase();
      if (/^\[|%/.test(hl) || (isIPv6(hl) && hl !== canonV6(hl))) never.push(h);
      else if (!listedHost(hl)) problem("sandbox.credentials", "The mask entry for " + (e.name || e.raw) + " lists " + h + " in injectHosts, but sandbox.network.allowedDomains does not admit it, so the real value never goes there.");
    }
    if (never.length) problem("sandbox.credentials", "Sandbox credential injectHosts entries can never match their destination: " + never.join(", ") + ". Write an IPv6 destination as the bare compressed address, such as \"::1\".");
    if ((out.maskEnv.length || out.maskFiles.length) && !out.tlsTerminate && !out.allowPlaintextInject) problem("sandbox.network.tlsTerminate", "TLS termination is unavailable: sandbox.credentials has mask entries but your ~/.coder/settings.json does not set sandbox.network.tlsTerminate, so sandboxed commands see only the placeholders and servers receive them unchanged. Add \"tlsTerminate\": {} under sandbox.network.");
  }

  // The chat's own rules (the Permission rules page and "don't ask again" answers) and its added folders: the person's own.
  for (const r of Array.isArray(rules) ? rules : [rules]) addRules(r, { scope: "rules", place: SCOPE_PLACE.rules, base: folder, own: true, locked: false });
  for (const d of Array.isArray(extraDirs) ? extraDirs : []) if (typeof d === "string" && d && isAbsolute(d)) out.dirs.push(resolve(d));

  // ("A `false` in your user settings holds against a project's `true`".)
  if (userStrictOff && out.allowUnsandboxed !== false) { ignore("sandbox.allowUnsandboxedCommands", out.sources.allowUnsandboxed, "your own settings file sets it to false, which holds"); out.allowUnsandboxed = false; out.sources.allowUnsandboxed = "user"; }
  // (The subprocess secret scrub: "turns auto-allow off"; "ignores filesystem.disabled from every source"; "ignores a `true`
  // from every source" for allowNestedUserNamespaces.)
  if (scrub) for (const [name, key] of [["autoAllow", "sandbox.autoAllowBashIfSandboxed"], ["fsDisabled", "sandbox.filesystem.disabled"], ["allowNestedUserns", "sandbox.allowNestedUserNamespaces"]]) {
    if (out[name] === true) { ignore(key, out.sources[name], "the subprocess secret scrub is on"); out[name] = false; delete out.sources[name]; }
  }
  // CREDENTIALS HIDDEN BY DEFAULT (safety item 4 of 2026-12-15; Claude Code's sandbox-reference.md, "Credentials hidden by
  // default", 2.1.341): sandboxed commands cannot read these unless sandbox.credentials.preset is "none" in the person's own
  // file. A location is readable again when filesystem.allowRead lists its exact path ("To let sandboxed commands read one
  // location again, add its exact path to filesystem.allowRead"), when the chat's folder is inside it, or when write access
  // covers it ("A location is also readable if you start Claude Code inside it or grant write access to it, such as with
  // filesystem.allowWrite or --add-dir"); not with the subprocess secret scrub on Linux ("The list doesn't apply ... on Linux
  // and WSL2 if you set CLAUDE_CODE_SUBPROCESS_ENV_SCRUB"). In ~/.ssh, known_hosts, allowed_signers and up to 100 *.pub files
  // stay readable (`credOpen`). Claude Code's own sign-in token files have no Coder twin: the desktop app keeps its sign-in in
  // memory, not in a file. Kept apart from denyRead (the engine joins them, coder-local-sandbox.mjs readRules), so the
  // person's own lists stay as they wrote them.
  if (out.credPreset === "standard" && !(scrub && platform !== "darwin" && platform !== "win32")) {
    const h = resolve(String(home || homedir()));
    const ssh = join(h, ".ssh");
    const spots = [ssh, join(h, ".aws"), join(h, ".config", "gcloud"), join(h, ".azure"), join(h, ".okta"), join(h, ".vault-token"), join(h, ".terraform.d", "credentials.tfrc.json"), join(h, ".terraformrc"), join(h, ".gnupg")];
    const inside = (p, d) => p === d || p.startsWith(d.replace(/\/+$/, "") + "/");
    const writable = [folder, ...plainList(out.dirs), ...plainList(out.allowWrite)];
    const opened = new Set(plainList(out.allowRead));
    out.credHidden = spots.filter((p) => !inside(folder, p) && !writable.some((w) => inside(p, w)) && !opened.has(p));
    if (out.credHidden.includes(ssh)) {
      let pubs = [];
      try { pubs = readdirSync(ssh).filter((n) => n.endsWith(".pub")).sort().slice(0, 100); } catch { pubs = []; }
      out.credOpen = [join(ssh, "known_hosts"), join(ssh, "allowed_signers"), ...pubs.map((n) => join(ssh, n))];
    }
  }
  const same = (x) => (typeof x === "string" ? x : "glob:" + x.glob);
  for (const k of ["excludedCommands", "allowWrite", "denyWrite", "denyRead", "allowRead", "allowedDomains", "deniedDomains", "denyEnv", "dirs", "allowUnixSockets", "allowMachLookup"]) {
    const seen = new Set();
    out[k] = out[k].filter((x) => { const s = same(x); if (seen.has(s)) return false; seen.add(s); return true; });
  }
  return out;
}

/**
 * WHAT THE CHAT IS TOLD, once (server.mjs, with the other switches' notes): the settings Coder could not use. Only while the
 * sandbox is on, or when the value that turns it on is itself wrong: a note about a sandbox that is off helps no one.
 */
export function sandboxNotes(cfg) {
  const ps = cfg && Array.isArray(cfg.problems) ? cfg.problems : [];
  return ps.filter((p) => cfg.enabled || ["sandbox", "sandbox.enabled", "file"].includes(p.key)).map((p) => "Sandbox settings: " + p.said).slice(0, 20);
}

/** Where git keeps the person's own ignore list: core.excludesFile when it is "an absolute or ~-prefixed path", else $XDG_CONFIG_HOME/git/ignore, else ~/.config/git/ignore. */
export function globalIgnoreFile({ home = homedir(), env = process.env, run = execFileSync } = {}) {
  let set = "";
  try { set = String(run("git", ["config", "--global", "--get", "core.excludesFile"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], env: { ...env, HOME: home } }) || "").trim(); } catch { /* not set */ }
  if (set.startsWith("~/")) return join(home, set.slice(2));
  if (set && isAbsolute(set)) return set;
  const xdg = String(env.XDG_CONFIG_HOME || "").trim();
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".config"), "git", "ignore");
}
export const LOCAL_IGNORE_LINE = "**/.coder/settings.local.json";
/** Keeps the local settings file out of commits: "in a git repository that doesn't already ignore it, it adds [LOCAL_IGNORE_LINE] to your global git excludes file". → "added", "already", "none" (no git repository) or "failed". */
export function ignoreLocalSettings(folder, { home = homedir(), env = process.env, run = execFileSync } = {}) {
  const git = (args) => run("git", ["-C", folder, ...args], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], env: { ...env, HOME: home, GIT_OPTIONAL_LOCKS: "0" } });
  try { if (String(git(["rev-parse", "--is-inside-work-tree"])).trim() !== "true") return "none"; } catch { return "none"; }
  try { git(["check-ignore", "-q", "--no-index", "--", ".coder/settings.local.json"]); return "already"; } catch (e) { if (e && e.status !== 1) return "failed"; }
  try {
    const f = globalIgnoreFile({ home, env, run });
    let had = "";
    try { had = readFileSync(f, "utf8"); } catch { /* a new file */ }
    if (had.split(/\r?\n/).some((l) => l.trim() === LOCAL_IGNORE_LINE)) return "already";
    mkdirSync(dirname(f), { recursive: true });
    appendFileSync(f, (had && !had.endsWith("\n") ? "\n" : "") + LOCAL_IGNORE_LINE + "\n");
    return "added";
  } catch { return "failed"; }
}

export const CANT_CHANGE = "Sandbox settings can't be changed here. Higher-priority settings override them.";
/**
 * SAVES A SANDBOX CHOICE to the project's .claude/settings.local.json, keeping everything else in the file.
 * `choice`: { enabled?, autoAllow?, allowUnsandboxed? } (true or false each), and allowedDomains? (the whole list of allowed
 * sites this file is to hold). → { ok: true, file, gitignore } or { ok: false, said } with the file left as it was.
 */
/**
 * SAVES sandbox.credentials.preset IN THE PERSON'S OWN FILE (~/.coder/settings.json): "none" leaves the common credential
 * locations readable; "standard", the default, is saved by taking the key out (an emptied `credentials` block goes with it).
 */
export function saveCredPreset({ home = homedir(), preset } = {}) {
  if (preset !== "standard" && preset !== "none") return { ok: false, said: "Sandbox settings not changed: the credentials preset is \"standard\" or \"none\"." };
  const file = join(String(home), ".coder", "settings.json");
  const no = (why) => ({ ok: false, said: "Sandbox settings not changed: " + file + " couldn't be updated (" + why + ")." });
  const was = readSettings(file);
  if (was.error) return no("Invalid JSON syntax in settings file: " + was.error);
  const j = isObj(was.json) ? was.json : {};
  if (j.sandbox !== undefined && !isObj(j.sandbox)) return no("\"sandbox\" is not a block of settings");
  const sb = { ...(j.sandbox || {}) };
  if (sb.credentials !== undefined && !isObj(sb.credentials)) return no("\"sandbox.credentials\" is not a block of settings");
  const cr = { ...(sb.credentials || {}) };
  if (preset === "none") cr.preset = "none"; else delete cr.preset;
  if (Object.keys(cr).length) sb.credentials = cr; else delete sb.credentials;
  const out = { ...j }; if (Object.keys(sb).length) out.sandbox = sb; else delete out.sandbox;
  const tmpFile = file + ".coder-" + process.pid + "-" + Date.now() + ".tmp";
  try {
    mkdirSync(dirname(file), { recursive: true });
    try { accessSync(file, constants.W_OK); } catch (e) { if (e && e.code !== "ENOENT") throw e; }
    writeFileSync(tmpFile, JSON.stringify(out, null, 2) + "\n");
    renameSync(tmpFile, file);
  } catch (e) {
    try { unlinkSync(tmpFile); } catch { /* none was made */ }
    return no(String((e && e.code) || (e && e.message) || e).slice(0, 80));
  }
  return { ok: true, file };
}
export function saveSandboxChoice({ folder, home = homedir(), choice, env = process.env, run = execFileSync } = {}) {
  // (THE COMMON CREDENTIAL LOCATIONS, hidden or not: sandbox.credentials.preset, which counts only from the person's own
  // file, so it is saved there, never in the folder's. Safety item 4 of 2026-12-15, the owner's follow-up.)
  if (isObj(choice) && choice.credPreset !== undefined) {
    const r = saveCredPreset({ home, preset: choice.credPreset });
    if (!r.ok) return r;
    const rest = { ...choice }; delete rest.credPreset;
    if (!Object.keys(rest).length) return r;
    choice = rest;
  }
  const file = join(resolve(String(folder || ".")), ".coder", "settings.local.json");
  const no = (why, fix) => ({ ok: false, said: "Sandbox settings not changed: " + file + " couldn't be updated (" + why + "). " + fix });
  if (!isObj(choice)) return { ok: false, said: "Sandbox settings not changed: nothing to save." };
  const keys = { enabled: "enabled", autoAllow: "autoAllowBashIfSandboxed", allowUnsandboxed: "allowUnsandboxedCommands" };
  for (const k of Object.keys(keys)) if (choice[k] !== undefined && typeof choice[k] !== "boolean") return { ok: false, said: "Sandbox settings not changed: " + k + " must be true or false." };
  let sites = null;
  if (choice.allowedDomains !== undefined) {
    if (!Array.isArray(choice.allowedDomains) || choice.allowedDomains.length > MAX_ENTRIES) return { ok: false, said: "Sandbox settings not changed: the allowed sites must be a list." };
    sites = [];
    for (const d of choice.allowedDomains) { const r = domainEntries(d, "allow"); if (!r.entries.length) return { ok: false, said: "Sandbox settings not changed: " + shown(d) + " can't be an allowed site, " + r.why + "." }; sites.push(...r.entries); }
    sites = [...new Set(sites)];
  }
  // ("A `false` in your user settings holds even when a project's settings set `true`": saving `true` here would change nothing.)
  if (choice.allowUnsandboxed === true) { const u = readSettings(join(home, ".coder", "settings.json")).json; if (isObj(u) && isObj(u.sandbox) && u.sandbox.allowUnsandboxedCommands === false) return { ok: false, said: CANT_CHANGE }; }
  const was = readSettings(file);
  if (was.error) return no("Invalid JSON syntax in settings file: " + was.error, "Correct the JSON in that file, then try again.");
  const j = isObj(was.json) ? was.json : {};
  if (j.sandbox !== undefined && !isObj(j.sandbox)) return no("Invalid JSON syntax in settings file: \"sandbox\" is not a block of settings", "Correct that file, then try again.");
  const sb = { ...(j.sandbox || {}) };
  for (const [k, name] of Object.entries(keys)) if (choice[k] !== undefined) sb[name] = choice[k];
  if (sites) { if (sb.network !== undefined && !isObj(sb.network)) return no("Invalid JSON syntax in settings file: \"sandbox.network\" is not a block of settings", "Correct that file, then try again."); sb.network = { ...(sb.network || {}), allowedDomains: sites };
    // (NOTHING EMPTY LEFT BEHIND, 2026-12-05: removing the last allowed site left `"network": {"allowedDomains": []}` in the
    // file. An empty list is dropped, and `network` with it when the list was all it held; whatever else the person wrote
    // there stays.)
    if (!sites.length) { delete sb.network.allowedDomains; if (!Object.keys(sb.network).length) delete sb.network; }
  }
  const tmpFile = file + ".coder-" + process.pid + "-" + Date.now() + ".tmp";
  try {
    mkdirSync(dirname(file), { recursive: true });
    // (A file the person made read-only stays as it is: the save is refused, not swapped in around it.)
    try { accessSync(file, constants.W_OK); } catch (e) { if (e && e.code !== "ENOENT") throw e; }
    writeFileSync(tmpFile, JSON.stringify({ ...j, sandbox: sb }, null, 2) + "\n");
    renameSync(tmpFile, file);
  } catch (e) {
    try { unlinkSync(tmpFile); } catch { /* none was made */ }
    return no(String((e && e.code) || (e && e.message) || e).slice(0, 80), "Choose a project folder you can write to.");
  }
  return { ok: true, file, gitignore: ignoreLocalSettings(resolve(String(folder)), { home, env, run }) };
}
