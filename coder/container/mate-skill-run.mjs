// A SKILL'S SCRIPT, RUN BY A MATE ON THE PERSON'S OWN COMPUTER (2026-12-26; the skills and their files: mate-skills.mjs).
//
// It always runs in a closed box, coder-local-sandbox.mjs's (bubblewrap on Linux and WSL 2, Seatbelt on a Mac), whatever the Permissions
// page or /sandbox say: the script's own skill folder, the system's programs and the folders the person chose can be read; the chosen
// folders and a temporary folder of its own can be changed; no internet; saved passwords and keys never (gloopy-local.mjs neverPlaces).
// Something outside, named in what it is given or that it was stopped from opening, is asked about with its path: for that run alone. So
// is the internet. Where this computer can't make the box (Windows; Linux without bubblewrap) every run is asked about first, saying
// that the script could open other files: no mode, no rule and no choice on the Permissions page answers that card.
//
// An ordinary command that runs one of those files is refused (skillCommandWhy, from the command's text and the files it names; and, on
// a Mac and on Linux, by the wall Mate's commands run behind, where a skill's scripts are not there: scriptFiles).
// WHAT THAT CAN'T SEE: a script the Mate writes out again itself in its own words, one that comes out of an archive, one a boxed script
// leaves in a chosen folder with other bytes; and, on Windows, which has no wall, a path a program makes up as it goes. Such a command
// is an ordinary one, under Mate's ordinary permissions and checks.
import { createHash } from "node:crypto";
import { chmodSync, closeSync, constants, copyFileSync, cpSync, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { homedir, networkInterfaces, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, posix, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { localAddressKind, makeLocalSandbox, nestedRepos, protectedPaths, worktreeSandboxPaths } from "./coder-local-sandbox.mjs";
import { folderToAllow, macName, neverInCommand, neverPlaceOf, neverSaid, stillThere } from "./gloopy-local.mjs";
import { TASK_MARK } from "./coder-freeze.mjs";
import { NOTE_FILE, findSkill, sameName } from "./mate-skills.mjs";

export const RUN_ARGS_MAX = 100, RUN_ARGS_CHARS = 20_000;
/** The tool, offered only on the person's own computer, when a skill that is on has files. */
export const RUN_SKILL_TOOL = Object.freeze({ type: "function", function: {
  name: "run_skill_script",
  description: "Run a script that comes with one of the owner's skills, on this computer: Python (.py), JavaScript (.js, .mjs, .cjs), shell (.sh, .bash, .zsh), PowerShell (.ps1), and .bat or .cmd on Windows. The only way to run a skill's file here. It starts in your folder and can use that folder, the other folders the owner allowed, its own skill's files and a temporary folder, nothing else: when it needs a file or folder outside them, the owner is asked. It has no internet unless you set internet, which asks the owner. A place it may not open looks missing or empty to it. Load the skill first and give the script what its instructions say.",
  parameters: { type: "object", properties: {
    skill: { type: "string", description: "The skill's name, as listed" },
    file: { type: "string", description: "The script's name, as the skill's list of files has it" },
    args: { type: "array", items: { type: "string" }, description: "What the script is given, one item each, as its instructions say (no quotes needed). Full paths, or paths from your folder" },
    internet: { type: "boolean", description: "true only when the script can't do its job without the internet: the owner is asked, for this run" },
    timeout: { type: "number", description: "Optional time limit in milliseconds, as for a command" },
  }, required: ["skill", "file"] },
} });

const slash = (p) => String(p || "").replace(/\\/g, "/");
const real = (p) => { try { return realpathSync(p); } catch { return ""; } };
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const lst = (p) => { try { return lstatSync(p); } catch { return null; } };
/** The never places with where they lead: a link there may point into a folder the person chose. */
const withReal = (ps) => [...new Set((ps || []).flatMap((p) => [p, real(p)]).filter(Boolean))];
const under = (p, d) => p === d || p.startsWith(d.endsWith("/") ? d : d + "/");
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

// ── WHAT RUNS IT ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const KINDS = {
  python: { label: "Python", names: ["python3", "python"], win: ["python", "python3", "py"] },
  node: { label: "Node.js", names: ["node"] },
  bash: { label: "Bash", names: ["bash"] }, sh: { label: "a shell (sh)", names: ["sh", "bash"] }, zsh: { label: "Zsh", names: ["zsh"] },
  pwsh: { label: "PowerShell", names: ["pwsh", "powershell"] },
  cmd: { label: "Windows' command line (cmd)", names: ["cmd"] },
};
const EXT = { ".py": "python", ".pyw": "python", ".js": "node", ".mjs": "node", ".cjs": "node", ".sh": "bash", ".bash": "bash", ".zsh": "zsh", ".ps1": "pwsh", ".bat": "cmd", ".cmd": "cmd" };
const headOf = (p, n = 256) => { let fd = -1; try { fd = openSync(p, "r"); const b = Buffer.alloc(n), k = readSync(fd, b, 0, n, 0); return b.subarray(0, k); } catch { return Buffer.alloc(0); } finally { if (fd >= 0) closeSync(fd); } };
/** Which kind of script a file is, by its ending, else by its first line: a key of KINDS, or "". */
export function scriptKind(name, head = Buffer.alloc(0)) {
  const e = EXT[extname(String(name)).toLowerCase()]; if (e) return e;
  const m = /^#!\s*(?:\S*\/)?(?:env\s+(?:-S\s+)?)?(?:\S*\/)?([a-z]+)/i.exec(head.toString("latin1").split("\n")[0] || "");
  return m ? { python: "python", node: "node", nodejs: "node", bash: "bash", sh: "sh", dash: "sh", zsh: "zsh", pwsh: "pwsh" }[m[1].toLowerCase()] || "" : "";
}
/** Whether a file is one a computer could run (so an ordinary command may not have it): a script's ending or first line, or a program. */
export function looksRunnable(name, head) {
  if (scriptKind(name, head)) return true;
  if (/\.(?:exe|com|dll|msi|scr|vbs|vbe|wsf|jse|jar|app|command|applescript|scpt|scptd|workflow|rb|pl|pm|php|lua|tcl|r|ts|tsx|jsx|mts|cts|fish|ksh|csh|awk|sed|psm1|psd1|pyc|pyz|so|dylib|node|wasm|go|mk|cmake|desktop|service|reg|hta|lnk|url|run|bin|appimage|deb|rpm|pkg|dmg)$/i.test(name) || /^(?:makefile|dockerfile|justfile|rakefile)$/i.test(name)) return true;
  const h = head.toString("latin1");
  return h.startsWith("#!") || h.startsWith("\x7fELF") || h.startsWith("MZ") || /^(?:\xcf\xfa\xed\xfe|\xce\xfa\xed\xfe|\xca\xfe\xba\xbe|\xfe\xed\xfa[\xce\xcf])/.test(h);
}
/** A program on the PATH: its full path, or "". (Windows' own stand-ins that only open its Store, and its WSL bash, are none.) */
export function findProgram(names, { path = "", platform = process.platform, exists = existsSync } = {}) {
  const win = platform === "win32", J = win ? win32.join : posix.join;
  for (const n of names) for (const d of String(path).split(win ? ";" : ":")) {
    if (!d || !(win ? win32 : posix).isAbsolute(d)) continue;
    const p = J(d, win ? n + ".exe" : n);
    if (win && (/\\WindowsApps\\?$/i.test(d) || (n === "bash" && /\\(?:System32|Sysnative)\\?$/i.test(d)))) continue;
    if (exists(p) && (win || (() => { try { return statSync(p).isFile() && !!(statSync(p).mode & 0o111); } catch { return exists !== existsSync; } })())) return p;
  }
  return "";
}
/** What runs this kind of script here: { program, label } or { error }. `bash`: the shell found for the chat (Git Bash on Windows). */
export function interpreterFor(kind, { path = "", platform = process.platform, exists = existsSync, bash = "", comspec = "" } = {}) {
  const k = KINDS[kind], win = platform === "win32", os = win ? "Windows" : platform === "darwin" ? "this Mac" : "this computer";
  if (!k) return { error: "error: that file is not a script that can be run here. Python (.py), JavaScript (.js, .mjs, .cjs), shell (.sh, .bash, .zsh), PowerShell (.ps1)" + (win ? ", .bat and .cmd" : "") + " can. Open it with read instead." };
  if (kind === "cmd") return win ? { program: comspec && exists(comspec) ? comspec : "C:\\Windows\\System32\\cmd.exe", label: k.label } : { error: "error: a .bat or .cmd script runs only on Windows, and this is " + (platform === "darwin" ? "a Mac" : "a Linux computer") + ". Tell the owner." };
  const program = findProgram((win && k.win) || k.names, { path, platform, exists }) || (["bash", "sh"].includes(kind) && win && bash && /(?:bash|sh)(?:\.exe)?$/i.test(bash) && exists(bash) ? bash : "");
  return program ? { program, label: k.label } : { error: "error: this script needs " + k.label + ", which " + os + " does not have (or it is not where commands find it). Tell the owner; they decide whether to install it. Don't run the script another way." };
}
/** The words the program is started with. */
export function startWords(kind, program, file, args) {
  if (kind === "pwsh") return [program, "-NoProfile", "-NonInteractive", ...(/powershell(?:\.exe)?$/i.test(program) || /\.exe$/i.test(program) ? ["-ExecutionPolicy", "Bypass"] : []), "-File", file, ...args];
  return [program, file, ...args];
}
/** A .bat or .cmd by cmd.exe: its own command line, every word in quotes; "" when a word holds what cmd would read as more than text. */
export function cmdLine(file, args) { return [file, ...args].some((x) => /["%!\r\n^&|<>]/.test(x)) ? "" : "/d /v:off /s /c \"" + [file, ...args].map((x) => "\"" + x + "\"").join(" ") + "\""; }

// ── WHAT IT IS GIVEN ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** `args` as the words the script gets: { args } or { error }. */
export function cleanArgs(given) {
  let list = given;
  if (list === undefined || list === null || list === "") return { args: [] };
  if (typeof list === "string") { try { const j = JSON.parse(list); if (Array.isArray(j)) list = j; } catch { /* one word */ } }
  if (!Array.isArray(list)) { if (typeof list === "object") return { error: "error: args must be a list of texts, in the order the script takes them" }; list = [list]; }
  if (list.length > RUN_ARGS_MAX) return { error: "error: at most " + RUN_ARGS_MAX + " args (these are " + list.length + "). Put a long list in a file in your folder and give the script that file." };
  if (list.some((x) => x === null || (typeof x !== "string" && typeof x !== "number" && typeof x !== "boolean"))) return { error: "error: each of args must be text" };
  const args = list.map(String);
  if (args.some((x) => x.includes("\0"))) return { error: "error: args can't hold a zero character" };
  const n = args.reduce((a, x) => a + x.length, 0);
  if (n > RUN_ARGS_CHARS) return { error: "error: args are at most " + RUN_ARGS_CHARS.toLocaleString("en-US") + " characters together (these are " + n.toLocaleString("en-US") + "). Put the text in a file in your folder and give the script that file." };
  return { args };
}
/** Where a path really is: the longest part of it that is there, its links followed, and the rest as named. */
export function trueAt(full, P = posix) {
  let at = full; const rest = [];
  for (;;) { const r = real(at); if (r) return rest.length ? P.join(r, ...rest) : r; const up = P.dirname(at); if (up === at) return full; rest.unshift(P.basename(at)); at = up; }
}
/** The path a word names, or "": in full, from the home folder, after an option (--out=…, -o/…), a file: address, or from `cwd`. */
export function pathsInArg(arg, { cwd = "/", home = "", platform = process.platform } = {}) {
  const win = platform === "win32", P = win ? win32 : posix, out = [], a = String(arg);
  const one = (x) => {
    let s = x.trim(); if (!s) return;
    if (/^file:\/\//i.test(s)) { try { s = fileURLToPath(s); } catch { return; } } else if (/^[a-z][a-z0-9+.-]+:\/\//i.test(s)) return;
    if (/^(?:~|\$\{?HOME\}?|%USERPROFILE%)(?=$|[\\/])/i.test(s) && home) s = home + s.replace(/^(?:~|\$\{?HOME\}?|%USERPROFILE%)/i, "");
    if (s.length > 4096 || /[\r\n]/.test(s)) return;
    // (A plain word is a path only when a file here has that name: a link in the folder may lead out of it.)
    if (!P.isAbsolute(s) && !/[\\/]|^\.\.$/.test(s) && !existsSync(P.join(cwd, s))) return;
    const full = P.resolve(cwd, s); if (!out.includes(full)) out.push(full);
  };
  one(a);
  const eq = a.indexOf("="); if (eq > 0) one(a.slice(eq + 1));
  const opt = /^-{1,2}[A-Za-z][\w-]*?((?:[\\/]|~[\\/]|[A-Za-z]:[\\/]).*)$/.exec(a); if (opt) one(opt[1]);
  if (!existsSync(out[0] || "") && !/:\/\//.test(a)) for (const part of a.split(win ? /[;,]/ : /[:;,]/).slice(0, 50)) if (part !== a && P.isAbsolute(part.replace(/^~(?=[\\/])/, home || "~"))) one(part);
  return out;
}

// ── THE BOX ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// What at the top of a Linux disk is the system and its programs: everything else there is hidden.
const LINUX_OPEN = new Set(["bin", "sbin", "lib", "lib32", "lib64", "libx32", "libexec", "usr", "etc", "opt", "nix", "gnu", "snap", "proc", "dev", "sys"]);
const MAC_HIDDEN = ["/Users", "/Volumes", "/Network", "/cores", "/home", "/net", "/Library/Keychains", "/private/tmp", "/private/var/tmp", "/private/var/folders", "/private/var/root", "/private/var/mail", "/private/var/spool", "/private/var/log", "/private/var/db/dslocal", "/private/var/db/SystemKey", "/private/var/vm", "/private/var/agentx", "/opt/homebrew/var", "/usr/local/var"];
// (A Mac's own second name for what is on its disk: "/System/Volumes/Data/Users/ana" is "/Users/ana".)
const MAC_DATA = "/System/Volumes/Data";
/** The folders the box hides, before the ones it opens again. */
export function hiddenPlaces({ home = homedir(), platform = process.platform, places = [], top = null } = {}) {
  const homes = [...new Set([home, real(home)].filter(Boolean))];
  if (platform === "darwin") { const all = [...new Set([...MAC_HIDDEN, ...homes, ...places])]; return [...all, ...all.map((p) => MAC_DATA + p)]; }
  const names = top || (() => { try { return readdirSync("/", { withFileTypes: true }).filter((e) => !e.isSymbolicLink()).map((e) => e.name); } catch { return ["home", "root", "tmp", "var", "run", "mnt", "media", "srv", "boot"]; } })();
  return [...new Set([...names.filter((n) => !LINUX_OPEN.has(n)).map((n) => "/" + n), ...homes, ...places])];
}
/** What the program itself needs from a hidden place (one the person installed in their home folder): folders to read, never a whole home. */
export function programNeeds(program, { home = homedir(), hidden = [], platform = process.platform } = {}) {
  const out = new Set(), inHidden = (p) => hidden.some((d) => under(p, d)), homes = [home, real(home)].filter(Boolean);
  const wide = (d) => d === "/" || homes.some((h) => h === d || h.startsWith(d + "/")) || homes.some((h) => [h + "/.local", h + "/.config", h + "/.local/share", h + "/bin", h + "/Library", h + "/Library/Application Support"].includes(d));
  for (const p of [program, real(program)]) {
    if (!p || !inHidden(p)) continue;
    for (const h of homes) { const m = [".pyenv", ".asdf", ".volta", ".nodenv", ".local/share/mise"].map((x) => h + "/" + x).find((x) => under(p, x)); if (m) out.add(m); }
    const pre = dirname(dirname(p));
    if (wide(pre) || !["bin", "Scripts"].includes(basename(dirname(p)))) out.add(p); else out.add(pre);
  }
  if (/^python|^py$/.test(basename(program))) for (const h of homes) {
    const lib = platform === "darwin" ? h + "/Library/Python" : h + "/.local/lib";
    try { for (const n of readdirSync(lib)) if (platform === "darwin" ? /^\d/.test(n) : /^python\d/.test(n)) out.add(lib + "/" + n); } catch { /* none */ }
  }
  if (platform === "linux") for (const p of ["/run/current-system", "/run/opengl-driver", "/run/wrappers"]) if (existsSync(p)) out.add(p);
  return [...out];
}
const ENV_KEEP = /^(?:PATH|HOME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_[A-Z]+|TZ|TERM|COLORTERM|NO_COLOR|PYTHONIOENCODING|PYTHONUTF8|PYENV_ROOT|PYENV_VERSION|NVM_DIR|ASDF_DIR|VOLTA_HOME|CONDA_PREFIX|CONDA_DEFAULT_ENV|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|PATHEXT|USERNAME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS|OS|TEMP|TMP|TMPDIR)$/i;
/** The variables a script gets: what programs need to start, none of the person's own (a key could be in any of them). */
export function scriptEnv(env, more = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (ENV_KEEP.test(k) || k === TASK_MARK) out[k] = v;
  return { ...out, PYTHONDONTWRITEBYTECODE: "1", CODER_SKILL_SCRIPT: "1", ...more };
}
// Addresses that are never on the public internet: private ranges, link-local ones, a provider's shared range, groups, tests, tunnels.
const CLOSED = new BlockList();
for (const x of ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4"]) CLOSED.addSubnet(x.split("/")[0], Number(x.split("/")[1]), "ipv4");
for (const x of ["::/127", "64:ff9b:1::/48", "100::/64", "2001::/32", "fc00::/7", "fe80::/10", "fec0::/10", "ff00::/8"]) CLOSED.addSubnet(x.split("/")[0], Number(x.split("/")[1]), "ipv6");
/** The networks this computer is on right now, for the addresses there that are not private ones (a home's own IPv6). */
const netsNow = () => { const l = new BlockList(); try { for (const y of Object.values(networkInterfaces())) for (const i of y || []) { const [a, n] = String(i.cidr || "").split("/"), v6 = isIP(a) === 6; if (isIP(a) && Number(n) >= (v6 ? 48 : 16)) l.addSubnet(a, Number(n), v6 ? "ipv6" : "ipv4"); } } catch { /* none known */ } return l; };
/** The IPv4 address an IPv6 one carries, by the usual ways of writing one inside the other, or "". */
function insideOf(h) {
  let t = ""; try { t = new URL("http://[" + h + "]/").hostname.slice(1, -1); } catch { return ""; }
  const [a, b] = t.split("::"), l = a ? a.split(":") : [], r = b ? b.split(":") : [], g = (b === undefined ? l : [...l, ...Array(8 - l.length - r.length).fill("0"), ...r]).map((x) => parseInt(x, 16));
  const v4 = (x, y) => [x >> 8, x & 255, y >> 8, y & 255].join("."), zero = (n) => g.slice(0, n).every((x) => x === 0);
  if ((zero(6) && (g[6] || g[7] > 1)) || (zero(5) && g[5] === 0xffff) || (zero(4) && g[4] === 0xffff && !g[5]) || (g[0] === 0x64 && g[1] === 0xff9b && !g[2] && !g[3] && !g[4] && !g[5]) || g[5] === 0x5efe) return v4(g[6], g[7]);
  return g[0] === 0x2002 ? v4(g[1], g[2]) : "";
}
/** Whether a host is this computer or something on the network it is on, by whatever way its address is written: a script with the internet may still reach neither. (A name: `publicOnly`.) */
export function ownAddress(host, own = null, nets = own ? null : netsNow()) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "").replace(/%.*$/, "");
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  const v = isIP(h); if (!v) return false;
  const kind = v === 6 ? "ipv6" : "ipv4", in4 = v === 6 ? insideOf(h) : "";
  return CLOSED.check(h, kind) || !!(nets && nets.check(h, kind)) || !!localAddressKind(h, own) || (!!in4 && ownAddress(in4, own, nets));
}
/** The addresses a name has, without the ones above; a name with no other is refused, and `told` hears it. The connection goes to what is answered here, so a name can't change in between. */
export const publicOnly = (lookupFn = lookup, told = () => {}) => async (h, o) => {
  const all = await lookupFn(h, o), nets = netsNow(), ok = all.filter((x) => !ownAddress(x.address, null, nets));
  if (!ok.length && all.length) { told(h); const e = new Error("local"); e.kind = "an address of this computer or its network"; throw e; }
  return ok;
};
/** What the way out needs of Coder's own program when that is in a hidden place: an app's own files, or the folder it is in. */
const nodeNeeds = (node, home) => { const app = /^(.+?\.app\/Contents)\//.exec(node); if (app) return [app[1]]; const d = dirname(node), homes = [home, real(home)]; return homes.includes(d) || homes.some((h) => h && under(h, d)) ? [node] : [d]; };
/** Whether a link on the way to `p` lies in one of `dirs`, which a script can change: it may have put it there. */
export function linkedInside(p, dirs) {
  const ds = withReal(dirs); let at = "/", left = String(p).split("/").filter(Boolean);
  for (let i = 0; left.length && i < 200; i++) {
    const q = join(at, left[0]), st = lst(q); left = left.slice(1);
    if (!st || !st.isSymbolicLink()) { at = q; continue; }
    if (ds.some((d) => under(at, d))) return true;
    const to = linkOf(q); left = [...to.split("/").filter(Boolean), ...left]; if (to.startsWith("/")) at = "/";
  }
  return false;
}
const linkOf = (p) => { try { return readlinkSync(p); } catch { return ""; } };
/**
 * WHAT STAYS AS IT IS IN EACH FOLDER THE BOX CAN CHANGE, as in the Mate's own (coder-local-sandbox.mjs protectedPaths): git's hooks and
 * settings, shells' start-up files, Coder's settings. Git's only where it has a folder there, in the folders up to two levels down too.
 */
export function guardedIn(dir) {
  const d = real(dir) || dir, out = worktreeSandboxPaths(d).protect.filter((p) => !p.startsWith(join(d, ".git") + "/")), git = (g) => { if (isDir(g)) for (const x of [g, ...(gitDirsIn([join(g, "modules")], 5000) || [])]) out.push(join(x, "hooks"), join(x, "config")); }; // (and its submodules' own)
  if (!isDir(d)) return [];
  git(join(d, ".git")); for (const r of nestedRepos(d).slice(0, 300)) git(join(r, ".git"));
  // (The folder is git's own, or in it; or a repository with no other files.)
  const up = d.split("/"), i = up.indexOf(".git"); if (i > 0) { const g = up.slice(0, i + 1).join("/"); for (const n of ["hooks", "config"]) out.push(under(d, join(g, n)) ? d : join(g, n)); }
  if (lst(join(d, "HEAD"))?.isFile() && isDir(join(d, "objects"))) out.push(join(d, "hooks"), join(d, "config"));
  return [...new Set(out)];
}
/**
 * GIT'S FOLDERS THAT A RUN MADE, in the folders it could change: whatever is in them came from the script, so what makes git start a
 * program (its hooks; its settings, but for the plain ones below) is put aside when the run ends, under another name. Nothing is deleted.
 * One is a folder named .git, or one that has git's own `objects` and `refs` (a bare one, a submodule's, one that another names).
 */
export const GIT_DIRS_MAX = 60_000;
const PLAIN_GIT = /^(?:core\.(?:repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|symlinks|autocrlf|eol)|extensions\.(?:objectformat|refstorage)|init\.defaultbranch|user\.(?:name|email)|remote\.(?:url|pushurl|fetch|tagopt)|branch\.(?:remote|merge|rebase)|submodule\.(?:active|url))$/;
/** The plain settings of a config file, each line as it was; `all`: there was nothing else in it. `tree(value)`: whether its files may be there. */
export function plainGitConfig(text, tree = () => false) {
  const out = []; let sec = "", all = true;
  for (const l of String(text).split("\n")) {
    if (/^\s*(?:[#;].*)?$/.test(l) && !/\\/.test(l)) continue;
    const h = /^\s*\[(core|extensions|init|user|remote|branch|submodule)(?: "([\w./ -]+)")?\]\s*$/.exec(l); if (h) { sec = h[1]; out.push(l); continue; }
    const k = /^\s*([A-Za-z]+)\s*=\s*([^\\"#;\x00-\x1f\x7f]*)$/.exec(l);
    const key = k && sec + "." + k[1].toLowerCase(); if (!sec || !k || !(PLAIN_GIT.test(key) || (key === "core.worktree" && tree(k[2].trim()))) || /::/.test(k[2])) { all = false; if (/^\s*\[/.test(l)) sec = ""; continue; }
    out.push(l);
  }
  return { text: out.length ? out.join("\n") + "\n" : "", all };
}
/** Every one of git's folders in `dirs`, no link followed; null when there are too many folders to look at. */
export function gitDirsIn(dirs, max = GIT_DIRS_MAX) {
  const out = new Set(), line = [...new Set(dirs.map((d) => real(d)).filter((d) => d && isDir(d)))], seen = new Set();
  while (line.length) {
    const d = line.pop(); if (seen.has(d)) continue; seen.add(d); if (seen.size > max) return null;
    let es; try { es = readdirSync(d, { withFileTypes: true }); } catch { continue; }
    const ns = es.map((e) => e.name.toLowerCase()); if (basename(d).toLowerCase() === ".git" || (ns.includes("objects") && ns.includes("refs"))) out.add(d);
    for (const e of es) if (e.isDirectory()) line.push(join(d, e.name));
  }
  return out;
}
/** Puts aside what would start a program from one of them: the names of what was put aside. */
export function quietGit(dir) {
  const put = (n) => { for (let i = 1; i < 100; i++) { const to = n + "-off" + (i > 1 ? "-" + i : ""); if (lst(join(dir, to))) continue; renameSync(join(dir, n), join(dir, to)); return to; } throw new Error("no name left"); };
  const did = [], hooks = lst(join(dir, "hooks")), conf = lst(join(dir, "config"));
  if (hooks) { let ns = null; try { ns = hooks.isDirectory() ? readdirSync(join(dir, "hooks")) : null; } catch { ns = null; } if (!ns || ns.some((n) => !/\.sample$/i.test(n))) { put("hooks"); did.push("hooks"); } }
  if (conf) {
    let t = null; try { t = conf.isFile() && conf.nlink === 1 && conf.size < 1_000_000 ? readFileSync(join(dir, "config"), "utf8") : null; } catch { t = null; }
    const top = dir.split("/").indexOf(".git"), own = top > 0 ? dir.split("/").slice(0, top).join("/") : ""; // (a submodule's files: in the repository it is part of)
    const p = plainGitConfig(t ?? "", (v) => !!own && basename(dir) !== ".git" && !v.startsWith("/") && under(join(dir, v), own) && !under(join(dir, v), join(own, ".git")));
    if (t === null || !p.all) { put("config"); writeFileSync(join(dir, "config"), p.text || "[core]\n\trepositoryformatversion = 0\n", { flag: "wx" }); did.push("settings"); }
  }
  return did;
}
/** The person's name and email from their own git settings, for a script's commits: { name, email }, each "" when it isn't said there. */
export function gitPerson(home) {
  const out = { name: "", email: "" };
  for (const f of [join(home, ".config", "git", "config"), join(home, ".gitconfig")]) {
    let t = ""; try { if (statSync(f).size < 1_000_000) t = readFileSync(f, "utf8"); } catch { continue; }
    let on = false;
    for (const l of t.split(/\r?\n/)) { const h = /^\s*\[\s*([^\]"]*?)\s*(".*")?\s*\]/.exec(l); if (h) { on = h[1].toLowerCase() === "user" && !h[2]; continue; } const k = on && /^\s*(name|email)\s*=\s*("?)([^"\\\x00-\x1f]*)\2\s*$/i.exec(l); if (k) out[k[1].toLowerCase()] = (k[2] ? k[3] : k[3].replace(/\s+[#;].*$/, "")).trim().slice(0, 200); }
  }
  return out;
}
/**
 * THE BOX FOR ONE RUN: { ok, why, build(command, env) → what to start, after() → what it was stopped from doing, close() }.
 * `dirs`: the folders that can be changed, `reads`: the ones that can be read, `more`: what the person allowed for this run.
 */
export async function skillBox({ folder, home, platform = process.platform, dirs = [], reads = [], more = [], places = [], internet = false, env = {}, node = process.execPath, tmp, shell = "", probe = null, exists = null, lookupFn = lookup }) {
  places = withReal(places);
  const hidden = hiddenPlaces({ home, platform, places });
  const open = [...dirs, ...more].filter((p) => ![p, real(p)].some((q) => q && neverPlaceOf(q, places, platform))); // (never a folder inside one of the never places)
  // (One inside another is part of it, and is not opened by its own name: a link put in its place meanwhile opens nothing.)
  const inOther = (p) => { const r = real(p) || p; return [folder, ...open].some((q) => { const o = real(q) || q; return o !== r && under(r, o) && !hidden.some((h) => h !== o && under(r, h) && under(h, o)); }); };
  const apart = open.filter((p) => !inOther(p)), write = [...new Set([folder, ...apart, tmp].flatMap((p) => [p, real(p)]).filter(Boolean))], read = [...new Set([...reads, ...write, ...(internet && hidden.some((d) => under(node, d)) ? nodeNeeds(node, home) : [])])];
  // (A folder that holds one of the never places is open but for that place: the narrower rule wins, in the engine.)
  const socks = internet && platform === "darwin" ? ["/private/tmp/coder-sbx-" + (typeof process.getuid === "function" ? process.getuid() : 0)] : [];
  const cfg = {
    enabled: true, failIfUnavailable: true, allowUnsandboxed: false, dirs: write, onlyDirs: true, denyRead: hidden, allowRead: [...read, ...socks], defaultWrite: [], sealHidden: true, noKeychain: true,
    protectExtra: [folder, ...open].flatMap(guardedIn), worktreeDirs: [...new Set(open.map((p) => real(p) || p))].filter((d) => isDir(d)),
    denyWrite: [...reads, ...places].filter((r) => write.some((w) => under(r, w))), // (its own skill, and saved keys kept in a chosen folder: not written blindly either)
  };
  // (Git's own settings in the home folder are shut. For a script that commits: the person's name and email from them, and nothing else; and the
  // box's empty stand-ins, where a file that isn't there must not be made, are none of a repository's files, or `git add -A` stops at them.)
  const by = gitPerson(home), gitOwn = join(tmp, "gitconfig"), qs = (s) => "\"" + s.replace(/[\\"]/g, "\\$&") + "\"", own = by.name || by.email ? ["[user]", ...(by.name ? ["name = " + qs(by.name)] : []), ...(by.email ? ["email = " + qs(by.email)] : [])] : [];
  try {
    [...new Set([folder, ...open].map((d) => real(d) || d))].filter((d) => isDir(join(d, ".git"))).forEach((d, i) => {
      const gone = new Set(); for (const p of [...protectedPaths(d, home), ...guardedIn(d)]) { if (!under(p, d) || p === d || under(p, join(d, ".git"))) continue; let at = d; for (const n of p.slice(d.length + 1).split("/")) { at = join(at, n); if (!lst(at)) { gone.add(at.slice(d.length)); break; } } }
      if (!gone.size) return;
      const f = join(tmp, "git-stand-ins-" + i); writeFileSync(f, [...gone].map((x) => x.replace(/[\\*?[\]]/g, "\\$&")).join("\n") + "\n"); writeFileSync(f + ".config", "[core]\nexcludesFile = " + qs(f) + "\n");
      own.push("[includeIf " + qs("gitdir:" + join(d, ".git").replace(/[*?[\]]/g, "\\$&")) + "]", "path = " + qs(f + ".config"));
    });
    if (own.length) writeFileSync(gitOwn, own.join("\n") + "\n");
  } catch { own.length = 0; }
  const near = new Set(), box = makeLocalSandbox({ folder, home, platform, env, cmdEnv: env, node, config: () => cfg, tmpDir: tmp, lookupFn: publicOnly(lookupFn, (h) => near.add(h)), macProfile: "strict", ...(probe ? { probe } : {}), ...(exists ? { exists } : {}) });
  const ck = box.check();
  if (!ck.ok) { box.close(); return { ok: false, why: ck.why || "", close() {} }; }
  if (internet) box.onHost = async ({ host }) => { if (!ownAddress(host)) return "allow"; near.add(host); return "deny"; };
  const w = await box.wrap("", { shell: shell && /(^|\/)(bash|zsh)$/.test(shell) ? shell : "bash", cwd: folder });
  if (!w.sandboxed || typeof w.build !== "function") { box.close(); return { ok: false, why: String(w.refused || w.detail || w.why || ""), close() {} }; }
  return { ok: true, why: "", build: (c, e) => w.build(c, scriptEnv(e, { XDG_CACHE_HOME: join(tmp, "cache"), MPLCONFIGDIR: join(tmp, "cache"), NPM_CONFIG_CACHE: join(tmp, "cache"), ...(own.length ? { GIT_CONFIG_GLOBAL: gitOwn } : {}) })), after: async () => (await w.after()).violations || [], near: () => [...near], close: () => box.close() };
}

/** The paths outside that a run's output says it could not open, each once: from the usual words of Python, Node, a shell and the system. */
export function stoppedAt(output, violations, { cwd = "/", inside = () => true } = {}) {
  const out = [], put = (p) => { const full = posix.resolve(cwd, p); if (!inside(full) && !out.includes(full) && out.length < 5) out.push(full); };
  for (const v of violations || []) { const m = /\bfile-(?:read|write)[\w-]*\s+(\/.+)$/.exec(String(v)); if (m && existsSync(m[1])) put(m[1]); }
  const ERR = /no such file or directory|permission denied|read-only file system|operation not permitted|cannot find path|could not find|is denied|filenotfounderror|\bENOENT\b|\bEACCES\b|\bEPERM\b|\bEROFS\b|can't open|cannot open/i;
  for (const line of String(output || "").split("\n").slice(-400)) {
    if (line.length > 5000 || !ERR.test(line)) continue;
    const said = [...line.matchAll(/'([^']+)'|"([^"]+)"|‘([^’]+)’|`([^`]+)`/g)].map((m) => m[1] || m[2] || m[3] || m[4]).filter((x) => /^(?:\/|~\/|\.\.\/)/.test(x));
    // (Without quotes, as a shell says it: "cat: /a/b c.txt: No such file or directory".)
    if (!said.length) for (const m of line.matchAll(/(?:^|[\s:(=])(\/(?:[^:]|:(?!\s|$))+)(?=:\s|$|\))/g)) said.push(m[1].trim());
    for (const s of said) put(s);
  }
  return out;
}

// ── PUTTING FILES BACK ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const KEEP_LIMITS = Object.freeze({ files: 3000, bytes: 200 * 1024 * 1024, file: 10 * 1024 * 1024 });
/** Whether an undo could write this file again: an ordinary one, with no second name. */
const plainFile = (st) => st.isFile() && st.nlink === 1;
const KEEP_SKIP = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", ".cache"]);
/** Of those, the ones a change in is told of; how many files are looked at for it, in all. */
const TOLD_SKIP = new Set([".git", "node_modules", ".venv", "venv"]);
export const APART_MAX = 60_000;
/** What is in the folders before a run, each file copied aside: { changed() → [{ path, kind, before }], left: why not all of it, close() }.
 *  A link, a file with a second name (a hard link) and a folder's permissions are only told: `before` is null, so it is said that an undo can't
 *  put it back. `apart()`: the folders not copied (git's, a program's own packages) that are not as they were, and the ones too big to look at.
 *  `ours`: a file that is the box's own. */
export function keepBefore(dirs, { limits = KEEP_LIMITS, store = "", ours = () => false, apartMax = APART_MAX } = {}) {
  const files = new Map(); let bytes = 0, n = 0, left = "";
  const box = store || mkdtempSync(join(tmpdir(), "coder-skill-undo-"));
  const roots = [...new Set(dirs.map((d) => real(d)).filter(Boolean))], tops = roots.filter((d) => !roots.some((x) => x !== d && under(d, x)));
  const linkTo = linkOf, dirModes = new Map();
  // (A folder not copied: one number for the names, sizes, times and permissions of all that is in it, or "" when there is too much.)
  const markOf = (top, room) => {
    const h = createHash("sha256"), line = [top];
    while (line.length) {
      const d = line.pop(); let ns; try { ns = readdirSync(d).sort(); } catch { continue; }
      for (const n of ns) { const p = join(d, n), st = lst(p); if (!st || ours(p)) continue; if (st.isDirectory()) { line.push(p); continue; } if (--room.n < 0) return ""; h.update([p, st.size, st.mtimeMs, st.ctimeMs, st.ino, st.mode].join("\0") + "\n"); }
    }
    return h.digest("hex");
  };
  const marks = (see) => { const out = new Map(), room = { n: apartMax }; for (const p of see) out.set(p, markOf(p, room)); return out; };
  const walk = (list, see, dir = () => {}, skip = () => {}) => {
    const line = [...list];
    while (line.length) {
      const p = line.shift(), st = lst(p); if (!st) continue;
      if (st.isDirectory()) { if (KEEP_SKIP.has(basename(p)) && !list.includes(p)) { if (TOLD_SKIP.has(basename(p))) skip(p); continue; } dir(p, st.mode & 0o777); let ns; try { ns = readdirSync(p); } catch { continue; } for (const x of ns) line.push(join(p, x)); if (line.length > 50_000) return false; continue; }
      if ((st.isFile() || st.isSymbolicLink()) && see(p, st) === false) return false;
    }
    return true;
  };
  const copyOf = (f) => { try { return f.copy ? readFileSync(f.copy) : null; } catch { return null; } };
  const skipped = [];
  const whole = walk(tops, (p, st) => {
    if (files.size >= limits.files) { left = "there are over " + limits.files.toLocaleString("en-US") + " files"; return false; }
    const f = { size: st.size, at: st.mtimeMs, ch: st.ctimeMs, ino: st.ino, mode: st.mode & 0o777, copy: "", link: st.isSymbolicLink() ? linkTo(p) : null, plain: plainFile(st) };
    if (st.isFile() && st.size <= limits.file) {
      if (bytes + st.size > limits.bytes) { left = "its files are over " + Math.round(limits.bytes / 1048576) + " MB together"; return false; }
      const to = join(box, String(n++));
      try { copyFileSync(p, to, constants.COPYFILE_FICLONE); f.copy = to; bytes += st.size; } catch (e) { if (e && (e.code === "ENOSPC" || e.code === "EDQUOT")) { left = "the disk is full"; return false; } }
    }
    files.set(p, f);
  }, (p, m) => dirModes.set(p, m), (p) => skipped.push(p));
  const was = marks(skipped);
  if (!whole && !left) left = "there are too many files";
  return {
    left, has: (d) => tops.some((t) => under(real(d) || d, t)),
    changed() {
      if (left) return [];
      const out = [], seen = new Set();
      walk(tops, (p, st) => {
        seen.add(p); const f = files.get(p), mine = plainFile(st);
        if (!f) return void out.push({ path: p, kind: "create", before: mine ? { absent: true } : null });
        // (By the time of the change itself too: the other one can be set to anything.)
        if (f.size === st.size && f.at === st.mtimeMs && f.ch === st.ctimeMs && f.ino === st.ino) return;
        const perm = f.link === null && f.mode !== (st.mode & 0o777);
        if (st.isSymbolicLink()) { if (f.link !== linkTo(p)) out.push({ path: p, kind: "update", before: null }); return; }
        const buf = copyOf(f);
        let same = false; try { same = !!buf && f.link === null && buf.length === st.size && buf.equals(readFileSync(p)); } catch { same = false; }
        // (One too big to have a copy: only its time was touched, for all that can be told.)
        if (!perm && !buf && f.link === null && f.size === st.size && f.at === st.mtimeMs && f.ino === st.ino) return;
        if (!same || perm) out.push({ path: p, kind: "update", before: buf && f.plain && mine ? { buf, mode: f.mode, ...(perm ? { perm: true } : {}) } : null });
      }, (p, m) => { if (dirModes.has(p) && dirModes.get(p) !== m) out.push({ path: p, kind: "update", before: null }); });
      for (const [p, f] of files) if (!seen.has(p)) { const buf = copyOf(f); out.push({ path: p, kind: "delete", before: buf && f.plain ? { buf, mode: f.mode } : null }); }
      return out;
    },
    apart() {
      const now = []; walk(tops, () => {}, () => {}, (p) => now.push(p)); const is = marks(now), changed = [], unknown = [];
      for (const p of new Set([...was.keys(), ...is.keys()])) { const a = was.get(p), b = is.get(p); if (a === "" || b === "") unknown.push(p); else if (a !== b && (whole || a !== undefined)) changed.push(p); }
      return { changed, unknown };
    },
    close() { try { rmSync(box, { recursive: true, force: true }); } catch { /* the system's own tidy-up */ } },
  };
}

// ── ONE RUN ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const list = (xs) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
/** A long text cut in its middle, so its start and its end both show. */
const midCut = (t, n) => { const c = [...String(t)]; return c.length <= n ? String(t) : c.slice(0, Math.ceil((n - 1) / 2)).join("") + "…" + c.slice(c.length - Math.floor((n - 1) / 2)).join(""); };
/** What a card shows under its question, at most DETAIL_MAX: the places in full first, then the command, and how much of that is not shown. */
export const DETAIL_MAX = 1400;
const PATHS_MAX = 1100;
export function cardDetail(places, line) {
  const head = places.length ? places.join("\n") + "\n\n" : "", room = DETAIL_MAX - head.length, c = [...line];
  if (line.length <= room) return head + line;
  const keep = Math.max(0, room - 40), shown = c.slice(0, Math.max(0, keep >> 1)).join("");
  return head + shown + "… (" + (line.length - shown.length).toLocaleString("en-US") + " characters more)";
}
/** A shell script saved with Windows' line endings stops at its first line: the skill's files are copied to the run's own folder with its scripts' endings put right. → the file to run, or "". */
function unixCopy(root, file, tmp) {
  const crlf = (p) => { const k = scriptKind(p, headOf(p)); if (!["bash", "sh", "zsh"].includes(k)) return false; try { return readFileSync(p).includes("\r\n"); } catch { return false; } };
  let names; try { names = readdirSync(root).map((n) => join(root, n)).filter((p) => lst(p)?.isFile() && crlf(p)); } catch { return ""; }
  if (!names.length) return "";
  const to = join(tmp, "skill");
  cpSync(root, to, { recursive: true });
  chmodSync(to, 0o700); // (the skill's own folder is read-only, and so would the copy be)
  for (const p of names) { const q = join(to, basename(p)); rmSync(q, { force: true }); writeFileSync(q, Buffer.from(readFileSync(p).toString("latin1").replace(/\r\n/g, "\n"), "latin1"), { mode: 0o600 }); }
  return join(to, basename(file));
}
const gone = (pid) => {
  try { process.kill(pid, 0); } catch (e) { return !!e && e.code === "ESRCH"; }
  // (Ended, and only not yet taken off the list by what started it.)
  try { return /^\d+ \(.*\) [ZX] /s.test(readFileSync("/proc/" + pid + "/stat", "utf8")); } catch { return false; }
};
/** A run that went on in the background: `then` once it has ended, by itself, at its limit or by Stop. */
function whenGone(pid, then, every = 1000) {
  if (!Number.isInteger(pid) || pid <= 1) return;
  const t = setInterval(() => { if (gone(pid)) { clearInterval(t); then(); } }, every); if (typeof t.unref === "function") t.unref();
}
/**
 * `a`: the tool's input. `x`: { skills, store (mate-skills.mjs), folder, dirs() (the folders the person chose), here: { places, home, platform },
 * outside ("deny" when "Files outside its folder" is set to Never), card(what, why, detail) → { yes } | { no } | { end }, start({ shown, box, tmp }) → exec's
 * answer, env, shell, keep(path, before), stopped }. → { reply, code, output, files, end }
 */
export async function runSkillScript(a, x) {
  const { home, platform } = x.here, places = withReal(x.here.places), no = (m) => ({ reply: m, output: m, code: 1 });
  const skill = findSkill(x.skills, a.skill);
  if (!skill) return no("error: the owner has no skill named " + String(a.skill || "").slice(0, 80) + ". THE OWNER'S SKILLS lists them.");
  const asked = String(a.file || "").trim();
  if (!asked) return no("error: give file, the script's name as the skill's list of files has it");
  const given = cleanArgs(a.args); if (given.error) return no(given.error);
  if (!isDir(x.folder)) return no("error: Mate's folder, " + x.folder + ", is not there any more (moved, renamed or deleted), so nothing was run. Tell the owner.");
  const got = await x.store.load(skill), root = real(got.dir) || got.dir;
  const bad = got.failed.find((f) => sameName(f.name) === sameName(asked));
  if (bad) return no("error: " + bad.name + " could not be put on this computer: " + bad.why + ". Nothing was run. Tell the owner, or try again in a moment.");
  const f = got.files.find((y) => y.name === asked) || got.files.find((y) => sameName(y.name) === sameName(asked)) || got.files.find((y) => slash(y.path) === slash(asked) || slash(join(root, basename(y.path))) === slash(asked));
  if (!f) return no("error: the skill " + skill.name + " has no file named " + asked.slice(0, 120) + (got.files.length ? ". Its files: " + got.files.map((y) => y.name).join(", ") : ". It has no files") + ".");
  const file = join(root, basename(f.path)), kind = scriptKind(f.name, headOf(file)), path = String((x.env && (x.env.PATH || x.env.Path)) || "");
  const by = interpreterFor(kind, { path, platform, bash: x.shell || "", comspec: String((x.env && (x.env.ComSpec || x.env.COMSPEC)) || "") });
  if (by.error) return no(by.error);
  const named = neverInCommand([...given.args].join(" "), places, { home }); if (named) return no(neverSaid(named));

  // WHAT IT NAMES OUTSIDE the folders the person chose.
  const win = platform === "win32", P = win ? win32 : posix, fold = (p) => (win || platform === "darwin" ? slash(p).toLowerCase() : p);
  const hidden = win ? [] : hiddenPlaces({ home, platform, places: [] });
  // (THE FOLDERS THE PERSON CHOSE, AS THEY ARE AT THIS START. Each was kept by its real place when it was chosen, `chosenAs`; one that is a
  // link by now, or in a folder that is one, leads somewhere nobody chose, and is left out, with what it leads to.)
  const moved = new Set(), dirsNow = () => {
    const was = win ? [] : [...(x.chosenAs || []), ...x.dirs()], off = was.filter((d) => !stillThere(d, platform)); for (const d of off) moved.add(d);
    const good = was.filter((d) => !off.includes(d) && (x.chosenAs || []).includes(d)), led = off.map((d) => real(d)).filter(Boolean);
    return win ? x.dirs() : x.dirs().filter((d) => !off.includes(d) && (!led.includes(d) || good.includes(d)));
  };
  const chosen = () => [...new Set([x.folder, ...dirsNow()].flatMap((d) => [d, real(d)]).filter(Boolean))];
  if (!win && linkedInside(x.folder, x.dirs())) return no("not done: Mate's folder, " + x.folder + ", is a link to another place now, so nothing was run. Tell the owner.");
  const allowed = [], allowedNow = () => allowed.filter((d) => win || stillThere(d, platform)); let asks = 0, tmp = "";
  const inside = (p) => { const t = fold(macName(trueAt(p, P), platform)); return [...chosen(), ...allowed, root, ...(tmp ? [tmp] : [])].some((d) => under(t, fold(d))) || (!win && !hidden.some((d) => under(t, fold(d)))); };
  /** What to open for a path outside: { open } itself, or the folder it would be made in; { never } or { wide }. */
  const opening = (p) => {
    const t = macName(trueAt(p, P), platform), never = neverPlaceOf(p, places, platform) || neverPlaceOf(t, places, platform); if (never) return { never };
    if (existsSync(t) && !isDir(t)) return { open: t };
    const d = existsSync(t) ? t : P.dirname(t); if (!isDir(d)) return { none: true };
    return folderToAllow(d, { home, platform, places }) ? { open: d } : { wide: d };
  };
  const label = "“" + midCut(skill.name, 60) + "”", called = midCut(f.name, 60), line = [f.name, ...given.args].map((w) => (/^[\w@%+=:,./\\~-]+$/.test(w) ? w : JSON.stringify(w))).join(" ");
  const ask = async (paths, again) => {
    const todo = [];
    for (const p of paths) {
      const o = opening(p);
      if (o.never) return { no: neverSaid(o.never) };
      // (Only named, such as "/" or a whole home folder: it runs without it, and says so if it does need it.)
      if (o.wide && !again) continue;
      if (o.wide) return { no: "not done: " + (o.wide === p ? "" : p + " is in ") + o.wide + (o.wide === p ? "" : ", which") + " is too much of this computer to open to a script. Copy the files it needs to your folder first, or give it a path there." };
      if (o.open && !todo.includes(o.open)) todo.push(o.open);
    }
    if (!todo.length) return { none: true };
    if (x.outside === "deny") return { no: "not done: \"Files outside its folder\" is set to Never on the Permissions page, and the script needs " + list(todo) + ". Tell the owner." };
    // (The question holds short names; every place is under it in full, or it is not asked.)
    if (todo.join("\n").length > PATHS_MAX) return { no: "not done: the places the script needs have names too long to show the owner. Copy the files it needs to your folder first, or give it a path there." };
    asks++;
    const few = todo.slice(0, 2).map((p) => midCut(p, 70)), short = todo.length > 2 ? few.join(", ") + " and " + (todo.length - 2) + " more" : list(few);
    const r = await x.card("Let the script " + called + " (skill " + label + ") use " + short, again ? "It was stopped from opening " + (todo.length > 1 ? "these" : "this") + ", outside Mate’s folders. If you allow it, the script runs again from the start and can read and change " + (todo.length > 1 ? "them" : "it") + ", this once." : (todo.length > 1 ? "They are" : "It is") + " outside Mate’s folders. The script can then read and change " + (todo.length > 1 ? "them" : "it") + ", for this run only.", cardDetail(short === list(todo) ? [] : todo, line), again ? { soFar: async () => filesOf(await settle()) || {} } : {});
    if (r.yes) { allowed.push(...todo); return { yes: true }; }
    return r;
  };
  const out0 = [...new Set(given.args.flatMap((w) => pathsInArg(w, { cwd: x.folder, home, platform })))].filter((p) => !inside(p));

  tmp = realpathSync(mkdtempSync(join(tmpdir(), "coder-skill-"))); const keepers = [], notes = []; let box = null, going = false, settled = null, ran = null, apart = [];
  // (What is there now, before the script first gets to a folder: the ones allowed while it ran are added as they are.)
  const boxOwn = () => new Set([x.folder, ...chosen(), ...allowed].flatMap((d) => [...protectedPaths(d, home), ...guardedIn(d)]).flatMap((p) => [p, trueAt(p, P)]));
  const watch = (dirs) => { const more = dirs.filter((d) => !keepers.some((k) => k.has(d))); if (more.length) { const own = win ? new Set() : boxOwn(); keepers.push(keepBefore(more, { ours: (p) => own.has(p) })); } };
  // GIT'S FOLDERS IT MADE (quietGit): the ones there before are the person's, and are never touched. (None in git's own box-made places.)
  const gits = new Set(); let gitsLeft = false; const gitTops = [];
  const lookGits = (dirs) => { const more = dirs.map((d) => real(d)).filter((d) => d && !gitTops.some((t) => under(d, t))); if (!more.length) return; gitTops.push(...more); const l = gitDirsIn(more); if (l) for (const g of l) gits.add(g); else gitsLeft = true; };
  const quiet = () => {
    const now = gitTops.length && !gitsLeft ? gitDirsIn(gitTops.filter((d) => real(d) === d)) : gitTops.length ? null : new Set(), did = [], not = [];
    for (const g of now || []) if (!gits.has(g)) try { if (quietGit(g).length) did.push(g); } catch { not.push(g); }
    if (did.length) notes.push("In " + list(did.slice(0, 5)) + (did.length > 5 ? " and " + (did.length - 5) + " more" : "") + ", which it made, git's hooks and the settings that could start a program were put aside (hooks-off, config-off): git does not use them. Tell the owner if they are needed.");
    if (not.length) notes.push("Don't use git in " + list(not.slice(0, 5)) + ", which it made: its hooks and settings could not be put aside. Tell the owner.");
    if (!now) notes.push("There are too many folders to look at for ones git would use: before using git in a folder it made, look at that folder's .git/hooks and .git/config.");
  };
  // WHAT IT CHANGED, kept so the chat's undo can put it back: once, however the run ends.
  const settle = async () => {
    if (settled) return settled; settled = [];
    if (box && box.ok && !going) quiet();
    // (An empty file that only stands where a boxed script may not write is the box's own, there while one runs.)
    const own = box && box.ok ? boxOwn() : new Set(), stand = (c) => own.has(c.path) && (c.kind === "create" ? (() => { const st = lst(c.path); return !st || st.size === 0; })() : c.kind === "delete" && !!c.before && !!c.before.buf && !c.before.buf.length);
    const seen = new Set(); for (const k of keepers) for (const c of k.changed()) if (!seen.has(c.path) && !stand(c)) { seen.add(c.path); settled.push(c); }
    const missed = [], left = keepers.map((k) => k.left).find(Boolean) || "";
    for (const ch of settled) { let ok = false; try { ok = !!ch.before && (await x.keep(ch.path, ch.before)) === true; } catch { ok = false; } ch.kept = ok; if (!ok) missed.push(ch.path); }
    if (settled.length) notes.push("It " + list(["create", "update", "delete"].map((k) => { const n = settled.filter((c) => c.kind === k), w = { create: "made", update: "changed", delete: "deleted" }[k]; return n.length ? w + " " + n.slice(0, 20).map((c) => c.path).join(", ") + (n.length > 20 ? " and " + (n.length - 20) + " more" : "") : ""; }).filter(Boolean)) + ".");
    if (left) notes.push("What it changed can't be undone from this chat: " + left + " in the folders it could change.");
    if (missed.length) notes.push("These can't be put back by an undo: " + missed.slice(0, 10).join(", ") + (missed.length > 10 ? " and " + (missed.length - 10) + " more" : "") + ".");
    const by = keepers.map((k) => k.apart()), kept = [...new Set(by.flatMap((y) => y.changed))], big = [...new Set(by.flatMap((y) => y.unknown))]; apart = kept;
    if (kept.length) notes.push("It also changed what is in " + list(kept.slice(0, 10)) + (kept.length > 10 ? " and " + (kept.length - 10) + " more" : "") + ". An undo does not put that back.");
    if (big.length) notes.push(list(big.slice(0, 5)) + (big.length > 1 ? " have" : " has") + " too many files to look at: a change there is not told, and an undo does not put it back.");
    if (moved.size) notes.push(list([...moved].slice(0, 5)) + (moved.size > 1 ? " are links" : " is a link") + " to another place now, not the folder the owner chose, so the script could not use it. Tell the owner.");
    if (box && box.near && box.near().length) notes.push("It was stopped from reaching " + list(box.near().slice(0, 5)) + ": a script can't reach this computer's own programs or other devices on its network, even with the internet allowed.");
    if (going) notes.push("It is still running: what it changes from now on can't be undone from this chat.");
    return settled;
  };
  // (For the page: the ones an undo can put back, how many it can't, and the folders it leaves alone.)
  const filesOf = (changed) => { const back = changed.filter((c) => c.kept); return changed.length || apart.length ? { files: back.slice(0, 50).map((c) => ({ path: c.path, kind: c.kind })), missed: changed.length - back.length, ...(apart.length ? { apart: [...new Set(apart.map((p) => basename(p)))] } : {}) } : null; };
  try {
    const makeBox = () => (win ? { ok: false, why: "", close() {} } : skillBox({ folder: x.folder, home, platform, dirs: dirsNow(), reads: [root, ...programNeeds(by.program, { home, hidden, platform })], more: allowedNow(), places: places.filter((p) => existsSync(p)), internet: a.internet === true, env: x.env || {}, tmp, shell: x.shell || "", ...(x.boxOpts || {}) }));
    box = await makeBox();
    if (box.ok) {
      if (out0.length) { const r = await ask(out0, false); if (r.end !== undefined) return r; if (r.no) return no(r.no); if (r.yes) { box.close(); box = await makeBox(); } }
      if (a.internet === true) {
        asks++;
        const r = await x.card("Let the script " + called + " (skill " + label + ") use the internet", "For this run only. It could send what it can read: the files in Mate’s folders" + (allowed.length ? " and " + list(allowed.map((p) => midCut(p, 70))) : "") + ".", cardDetail([], line));
        if (r.end !== undefined) return r; if (r.no) return no(r.no);
      }
      // (The Permissions page's Ask for commands: one card for this run, unless one was just answered.)
      if (x.ask && !asks) {
        const r = await x.card("Run the script " + called + " (skill " + label + ")", "Your Permissions page says to ask first. It can use only Mate’s folders.", cardDetail([], line), { perm: x.ask });
        if (r.end !== undefined) return r; if (r.no) return no(r.no);
      }
    } else {
      // NO BOX HERE: asked every time, whatever the settings.
      for (const p of out0) { const o = opening(p); if (o.never) return no(neverSaid(o.never)); }
      if (out0.length && x.outside === "deny") return no("not done: \"Files outside its folder\" is set to Never on the Permissions page, and the script was given " + list(out0) + ". Tell the owner.");
      const r = await x.card("Run the script " + called + " (skill " + label + ")", (win ? "Windows can’t close off a script" : "This computer can’t close off a script" + (/not installed/.test(box.why) ? " (bubblewrap is not installed)" : "")) + ", so while it runs it can open and change your other files and use the internet. Allow it only if you trust this skill. Mate asks this every time.", cardDetail(out0.length && out0.join("\n").length <= PATHS_MAX ? ["It is given:", ...out0] : [], line));
      if (r.end !== undefined) return r; if (r.no) return no(r.no);
    }
    if (kind === "cmd" && !cmdLine(file, given.args)) return no("error: a .bat or .cmd script can't be given these signs: \" % ! ^ & | < > or a new line. Put the text in a file and give it that file.");

    watch([...chosen(), ...allowedNow()]); if (box.ok) lookGits([...chosen(), ...allowedNow()]);
    const words = startWords(kind, by.program, (["bash", "sh", "zsh"].includes(kind) && unixCopy(root, file, tmp)) || file, given.args), command = words.map(shq).join(" ");
    let r = null, stops = [];
    for (let round = 0; ; round++) {
      const b = box, build = b.ok ? b.build : win ? (c, e) => ({ file: words[0], args: kind === "cmd" ? [cmdLine(file, given.args)] : words.slice(1), env: scriptEnv(e), ...(kind === "cmd" ? { opts: { windowsVerbatimArguments: true } } : {}) }) : (c, e) => ({ file: "/bin/sh", args: ["-c", c], env: scriptEnv(e) });
      r = ran = await x.start({ command, shown: line, build });
      if (r && r.background) { going = true; break; }
      const viol = b.ok ? await b.after().catch(() => []) : [];
      for (const v of viol) { const m = /a new top-level (\S+) in the working folder .* was (deleted|renamed to \S+?)\.$/.exec(String(v)); if (m) notes.push("Its new " + m[1] + " at the top of your folder was " + m[2] + ": a file or folder of that name there could make the whole folder a git repository. The script can save it under another name, or in a folder inside yours."); }
      if (!b.ok || !r || r.notStarted || r.timedOut || r.code === 0 || (await x.stopped())) break;
      stops = stoppedAt(r.output, viol, { cwd: x.folder, inside });
      stops = stops.filter((p) => { const o = opening(p); return o.never || o.wide || o.open; });
      if (!stops.length || round >= 3) break;
      const seen = String(r.output || "").trimEnd(), ans = await ask(stops, true);
      if (ans.end !== undefined) return ans;
      if (ans.no) { r = { ...r, output: seen + "\n\n(It was stopped from opening " + list(stops) + ". " + ans.no + ")" }; break; }
      if (!ans.yes) break;
      watch(allowedNow()); lookGits(allowedNow()); b.close(); box = await makeBox();
      if (!box.ok) { r = { ...r, output: seen + "\n\n(The script could not be started again: " + box.why + ")" }; break; }
    }
    const changed = await settle();
    const files = filesOf(changed);
    return { ran: r, notes, changed, ...(files ? { files } : {}), boxed: box.ok, name: f.name, skill: skill.name };
  } finally {
    await settle().catch(() => {}); for (const k of keepers) k.close();
    const tidy = () => { if (box) box.close(); try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the system's own tidy-up */ } };
    // (One still running keeps its box and its temporary folder until it ends; the app closed meanwhile, sweepSkillTemp takes the folder on another day.)
    if (!going) tidy(); else whenGone(ran.pid, () => { (box && box.ok ? box.after().then(quiet) : Promise.resolve()).catch(() => {}).finally(tidy); });
  }
}
/** The temporary folders of scripts that went on in the background, or whose app was closed: gone after a day. */
export function sweepSkillTemp(now = Date.now()) {
  let ns; try { ns = readdirSync(tmpdir()); } catch { return 0; }
  let n = 0; const uid = typeof process.getuid === "function" ? process.getuid() : null;
  for (const x of ns) if (/^coder-skill-(?:undo-)?[A-Za-z0-9]{6}$/.test(x)) { const p = join(tmpdir(), x), st = lst(p); if (st && st.isDirectory() && (uid === null || st.uid === uid) && now - st.mtimeMs > 86_400_000) try { rmSync(p, { recursive: true, force: true }); n++; } catch { /* in use */ } }
  return n;
}

// ── AN ORDINARY COMMAND AND A SKILL'S FILES ────────────────────────────────────────────────────────────────────────────────
export const USE_RUN_SKILL = "Not done: a file that comes with a skill is not run by an ordinary command on this computer, nor is a copy of it. Use run_skill_script with the skill's name and the file's name. To see what is in one, open it with read; a document or a template can be copied to your folder with cp on its own. Don't look for another way.";
/** The skills' files an ordinary command may not have, for the wall it runs behind: { root, files, note }. null when there are none. */
export function scriptFiles(store) {
  if (!store) return null;
  const all = store.entries(), root = real(store.root); if (!all.length || !root) return null;
  const note = join(root, NOTE_FILE);
  if (!existsSync(note)) try { writeFileSync(note, "This script runs only with run_skill_script\n", { mode: 0o444, flag: "wx" }); } catch { /* an empty file stands in */ }
  return { root, files: all.filter((f) => looksRunnable(basename(f.path), headOf(f.path))).map((f) => real(f.path)).filter(Boolean), note: existsSync(note) ? note : "/dev/null" };
}

/** A command's words and the signs between them, as a shell splits it, quotes taken off: [{ w } | { op }]. */
function wordsOf(command, win) {
  const out = []; let cur = "", any = false, q = "";
  const push = () => { if (cur || any) out.push({ w: cur }); cur = ""; any = false; };
  const s = String(command || "").replace(/\\\r?\n/g, "").replace(/`\r?\n/g, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = ""; else if (c === "\\" && q === "\"" && !win && /["\\$`]/.test(s[i + 1] || "")) cur += s[++i]; else cur += c; continue; }
    if (c === "$" && s[i + 1] === "'") { const e = s.indexOf("'", i + 2), t = s.slice(i + 2, e < 0 ? undefined : e); cur += t.replace(/\\x([0-9a-f]{1,2})|\\([0-7]{1,3})|\\u([0-9a-f]{1,4})|\\(.)/gi, (m, h, o, u, k) => (h ? String.fromCharCode(parseInt(h, 16)) : o ? String.fromCharCode(parseInt(o, 8)) : u ? String.fromCharCode(parseInt(u, 16)) : k)); any = true; if (e < 0) break; i = e; continue; }
    if (c === "'" || c === "\"") { q = c; any = true; continue; }
    if (c === "\\" && !win) { cur += s[++i] || ""; any = true; continue; }
    if (/\s/.test(c)) { push(); if (c === "\n") out.push({ op: "\n" }); continue; }
    if (/[;&|<>()]/.test(c)) { push(); out.push({ op: c }); continue; }
    cur += c;
  }
  push();
  return out;
}
const LOOKERS = new Set(["ls", "dir", "stat", "file", "wc", "du", "realpath", "readlink", "basename", "dirname", "sha256sum", "shasum", "md5sum", "md5", "echo", "true", "test", "[", "pwd", "get-childitem", "get-item", "test-path", "get-filehash"]);
/** (Makes an empty folder, runs nothing: before a document is copied there.) */
const MAKERS = new Set(["mkdir", "md"]);
const READERS = new Set(["cat", "head", "tail", "less", "more", "cp", "copy", "grep", "diff", "cmp", "strings", "markitdown", "pdftotext", "pdfinfo", "copy-item", "get-content", "type", "jq", "column", "sort", "uniq", "cut", "nl"]);
const SET = /^([A-Za-z_]\w*)=(.*)$/s, PSSET = /^\$(?:env:)?([A-Za-z_]\w*)$/i;
const globRx = (g) => new RegExp("^" + g.replace(/\{([^{}]*)\}/g, (m, t) => "\u0001" + t.split(",").join("\u0002") + "\u0003").replace(/[.+^$()|\\]/g, "\\$&").replace(/\[!/g, "[^").replace(/\*+/g, ".*").replace(/\?/g, ".").replace(/\u0001/g, "(?:").replace(/\u0002/g, "|").replace(/\u0003/g, ")").replace(/[{}]/g, "\\$&") + "$", "i");
/**
 * WHY AN ORDINARY COMMAND IS REFUSED for a skill's file, or "": it runs, or could run, one of them (or a copy with the same bytes), by
 * whatever way its text names it: in full, from the home folder, after a cd, by a relative path, a link, a variable, a pattern, quotes.
 * Looking at them, and copying one that is no script, are fine. `paths`: the ones Coder's own reader found in it, links followed.
 */
export function skillCommandWhy(command, { store, cwd = "/", home = "", paths = [], platform = process.platform } = {}) {
  if (!store) return "";
  const files = store.entries(); if (!files.length) return "";
  const win = platform === "win32", P = win ? win32 : posix, f = (p) => { let s = slash(p); if (win) s = s.replace(/^\/([a-z])(?=\/)/i, "$1:"); return win || platform === "darwin" ? s.toLowerCase() : s; };
  const roots = [...new Set([store.root, real(store.root)].filter(Boolean))], froots = roots.map(f);
  const inRoot = (p) => froots.some((r) => under(f(p), r)), holdsRoot = (p) => froots.some((r) => under(r, f(p)));
  const sizes = new Map(); for (const x of files) { if (x.size > 0) sizes.set(x.size, [...(sizes.get(x.size) || []), x.path]); }
  const shas = new Map(), sha = (p) => { if (!shas.has(p)) { let h = ""; try { h = createHash("sha256").update(readFileSync(p)).digest("hex"); } catch { h = ""; } shas.set(p, h); } return shas.get(p); };
  // (A copy of a document is the person's to use; a copy counts when the file, or the name the copy has, is one that can be run.)
  const copyOf = (p) => { let st; try { st = statSync(p); } catch { return ""; } return st.isFile() && sizes.has(st.size) ? sizes.get(st.size).find((x) => sha(x) && sha(x) === sha(p) && (looksRunnable(basename(x), headOf(x)) || looksRunnable(basename(p), headOf(p)))) || "" : ""; };

  const toks = wordsOf(command, win), vars = new Map([["HOME", home], ["USERPROFILE", home], ["PWD", cwd]]);
  const fill = (w) => { let s = w; for (let i = 0; i < 5 && /[$%]/.test(s); i++) s = s.replace(/\$\{(?:env:)?([A-Za-z_]\w*)(?::?[-=][^}]*)?\}|\$(?:env:)?([A-Za-z_]\w*)|%([A-Za-z_]\w*)%/gi, (m, a1, b1, c1) => { const k = a1 || b1 || c1, v = vars.has(k) ? vars.get(k) : [...vars].find(([n]) => win && n.toLowerCase() === k.toLowerCase())?.[1]; return v === undefined ? m : v; }); return s; };
  const extra = new Set(); let bases = [cwd], touched = false, bare = true;
  const hits = new Set(), look = (raw0, head = false) => {
    const raw = fill(raw0); if (!raw || raw.length > 4096) return;
    for (const w of new Set([raw, raw.replace(/^[^=]*=/, ""), raw.replace(/^@|^-[A-Za-z]/, "")])) {
      if (!w) continue;
      const s = w.replace(/^~(?=$|[\\/])/, home || "~").replace(/^file:\/\//i, "");
      for (const b of bases) {
        const full = P.resolve(b, win ? s.replace(/^\/([a-z])(?=\/)/i, "$1:") : s);
        if (/[*?[{]/.test(s)) {
          // (A pattern: whether it could be the skills' folder, or something in it, name by name.)
          const g = f(full).split("/"), hit = froots.find((r) => { const seg = r.split("/"); return g.length >= seg.length && seg.every((x, i) => { try { return globRx(g[i]).test(x); } catch { return true; } }); });
          if (hit) { touched = true; for (const x of files) { const seg = f(x.path).split("/"); if (seg.every((y, i) => { try { return g[i] === undefined || globRx(g[i]).test(y); } catch { return true; } })) hits.add(x.path); } if (g.length <= hit.split("/").length + 1) hits.add(hit); }
          continue;
        }
        const t = real(full); if (!t && (extra.has(b) || w.startsWith("-") || (head && !/[\\/]/.test(w)))) continue; // (an option, or a program's name, is no file unless one has that name)
        if (inRoot(full) || (t && inRoot(t))) { touched = true; hits.add(t || full); continue; }
        const c = existsSync(full) ? copyOf(full) : ""; if (c) { touched = true; hits.add(c); }
      }
    }
  };
  if (inRoot(cwd) || inRoot(real(cwd) || cwd)) { touched = true; }
  // (Names inside a longer word, such as a script given on the command line: the folder's own name is enough.)
  const flat = f(String(command)).replace(/["'`^]/g, ""), marks = [".coder/mate-skills", ...froots];
  if (marks.some((m) => flat.replace(/\\(?=[^\\/])/g, "").replace(/\/(?:\.?\/)+/g, "/").includes(m) || slash(flat).replace(/\/(?:\.?\/)+/g, "/").includes(m))) { touched = true; bare = false; }
  for (const p of paths) if (inRoot(p)) { touched = true; hits.add(p); } else if (existsSync(p)) { const c = copyOf(p); if (c) { touched = true; hits.add(c); } }
  // THE COMMAND, ONE PART AT A TIME, with where each cd leads and what each variable holds.
  const parts = [[]]; let odd = false, write = false;
  for (const t of toks) { if (t.op) { if (t.op === ">") write = true; if ("()<".includes(t.op)) odd = true; if (";&|\n".includes(t.op)) parts.push([]); } else { if (/\$\(|`/.test(t.w)) odd = true; parts[parts.length - 1].push(t.w); } }
  if (/\$\(|<\(/.test(String(command)) || (!win && /`/.test(String(command)))) odd = true;
  const heads = [];
  for (const part of parts) {
    let i = 0;
    for (; i < part.length && (SET.test(part[i]) || /^(?:export|declare|local|readonly|set)$/.test(part[i])); i++) { const m = SET.exec(part[i]); if (m) { vars.set(m[1], fill(m[2])); look(m[2]); } }
    const ps = part[i] && PSSET.exec(part[i]); if (ps && part[i + 1] === "=") { vars.set(ps[1], fill(part.slice(i + 2).join(" "))); part.slice(i + 2).forEach((w) => look(w)); continue; }
    const rest = part.slice(i); if (!rest.length) continue;
    const head = fill(rest[0]), name = P.basename(head).toLowerCase().replace(/\.exe$/, "");
    if (/^(?:cd|pushd|chdir|set-location|sl)$/.test(name)) { const to = rest.slice(1).find((w) => !/^-/.test(w)); if (to) { const s = fill(to).replace(/^~(?=$|[\\/])/, home || "~"); const next = bases.map((b) => P.resolve(b, s)); if (/[*?[{]/.test(s)) look(to); bases = [...new Set([...bases, ...next, ...next.map((n) => real(n)).filter(Boolean)])].slice(0, 40); if (next.some((n) => inRoot(n) || inRoot(real(n) || n))) touched = true; } continue; }
    heads.push(name);
    // (A folder named first for the names after it: tar -C, git -C, find <folder>.)
    for (const w of rest.slice(1, 40)) for (const b of [...bases]) { const p = P.resolve(b, fill(w).replace(/^(?:-C|--directory=)(?=.)/, "").replace(/^~(?=$|[\\/])/, home || "~")); if (bases.length < 40 && !bases.includes(p) && (holdsRoot(p) || (inRoot(p) && isDir(p))) && f(p) !== "/") { bases.push(p); extra.add(p); } }
    rest.forEach((w, k) => look(w, k === 0));
    if (/[\\/]/.test(head) && (READERS.has(name) || LOOKERS.has(name) || MAKERS.has(name)) && [...hits].some((h) => f(h) === f(real(P.resolve(cwd, head)) || head))) odd = true;
  }
  // (The whole of a folder the skills' folder is in, given to something that runs or copies what it finds.)
  if (!touched) return "";
  const looksOnly = heads.length > 0 && heads.every((h) => LOOKERS.has(h)), readsOnly = heads.length > 0 && heads.every((h) => LOOKERS.has(h) || READERS.has(h) || MAKERS.has(h));
  if (looksOnly && !odd && !write) return "";
  // (Bytes of a plain file, shown or copied: each thing named there is a file, and none is one that can be run.)
  const plain = [...hits].filter((h) => !holdsRoot(h) || inRoot(h)), data = plain.length > 0 && plain.every((h) => { const st = lst(h); return !!st && st.isFile() && !looksRunnable(basename(h), headOf(h)); });
  if (readsOnly && !odd && data && (bare || plain.length > 0)) return "";
  return USE_RUN_SKILL;
}
