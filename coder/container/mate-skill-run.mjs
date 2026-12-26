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
import { closeSync, constants, copyFileSync, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, posix, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { makeLocalSandbox } from "./coder-local-sandbox.mjs";
import { folderToAllow, neverInCommand, neverPlaceOf, neverSaid } from "./gloopy-local.mjs";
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
const MAC_HIDDEN = ["/Users", "/Volumes", "/Network", "/cores", "/home", "/net", "/Library/Keychains", "/private/tmp", "/private/var/tmp", "/private/var/folders", "/private/var/root", "/private/var/mail", "/private/var/spool", "/private/var/log", "/private/var/db/dslocal", "/private/var/db/SystemKey", "/private/var/vm", "/private/var/agentx"];
/** The folders the box hides, before the ones it opens again. */
export function hiddenPlaces({ home = homedir(), platform = process.platform, places = [], top = null } = {}) {
  const homes = [...new Set([home, real(home)].filter(Boolean))];
  if (platform === "darwin") return [...new Set([...MAC_HIDDEN, ...homes, ...places])];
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
/**
 * THE BOX FOR ONE RUN: { ok, why, build(command, env) → what to start, after() → what it was stopped from doing, close() }.
 * `dirs`: the folders that can be changed, `reads`: the ones that can be read, `more`: what the person allowed for this run.
 */
export async function skillBox({ folder, home, platform = process.platform, dirs = [], reads = [], more = [], places = [], internet = false, env = {}, node = process.execPath, tmp, shell = "", probe = null, exists = null }) {
  const hidden = hiddenPlaces({ home, platform, places });
  const open = [...dirs, ...more].filter((p) => ![p, real(p)].some((q) => q && neverPlaceOf(q, places, platform))); // (never a folder inside one of the never places)
  const write = [...new Set([folder, ...open, tmp].flatMap((p) => [p, real(p)]).filter(Boolean))], read = [...new Set([...reads, ...write, ...(hidden.some((d) => under(node, d)) ? [dirname(node)] : [])])];
  // (A folder that holds one of the never places is open but for that place: the narrower rule wins, in the engine.)
  const socks = internet && platform === "darwin" ? ["/private/tmp/coder-sbx-" + (typeof process.getuid === "function" ? process.getuid() : 0)] : [];
  const cfg = {
    enabled: true, failIfUnavailable: true, allowUnsandboxed: false, dirs: write, onlyDirs: true, denyRead: hidden, allowRead: [...read, ...socks], defaultWrite: [], sealHidden: true, noKeychain: true,
    denyWrite: reads.filter((r) => write.some((w) => under(r, w))),
  };
  const box = makeLocalSandbox({ folder, home, platform, env, cmdEnv: env, node, config: () => cfg, tmpDir: tmp, macProfile: "strict", ...(probe ? { probe } : {}), ...(exists ? { exists } : {}) });
  const ck = box.check();
  if (!ck.ok) { box.close(); return { ok: false, why: ck.why || "", close() {} }; }
  if (internet) box.onHost = async () => "allow";
  const w = await box.wrap("", { shell: shell && /(^|\/)(bash|zsh)$/.test(shell) ? shell : "bash", cwd: folder });
  if (!w.sandboxed || typeof w.build !== "function") { box.close(); return { ok: false, why: String(w.refused || w.detail || w.why || ""), close() {} }; }
  return { ok: true, why: "", build: (c, e) => w.build(c, scriptEnv(e, { XDG_CACHE_HOME: join(tmp, "cache"), MPLCONFIGDIR: join(tmp, "cache"), NPM_CONFIG_CACHE: join(tmp, "cache") })), after: async () => (await w.after()).violations || [], close: () => box.close() };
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
const KEEP_SKIP = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", ".cache"]);
/** What is in the folders before a run, each file copied aside: { changed() → [{ path, kind, before }], left: why not all of it, close() }. */
export function keepBefore(dirs, { limits = KEEP_LIMITS, store = "" } = {}) {
  const files = new Map(); let bytes = 0, n = 0, left = "";
  const box = store || mkdtempSync(join(tmpdir(), "coder-skill-undo-"));
  const roots = [...new Set(dirs.map((d) => real(d)).filter(Boolean))], tops = roots.filter((d) => !roots.some((x) => x !== d && under(d, x)));
  const walk = (list, see) => {
    const line = [...list];
    while (line.length) {
      const p = line.shift(), st = lst(p); if (!st) continue;
      if (st.isDirectory()) { if (KEEP_SKIP.has(basename(p)) && !list.includes(p)) continue; let ns; try { ns = readdirSync(p); } catch { continue; } for (const x of ns) line.push(join(p, x)); if (line.length > 50_000) return false; continue; }
      if (st.isFile() && st.nlink === 1 && see(p, st) === false) return false;
    }
    return true;
  };
  const whole = walk(tops, (p, st) => {
    if (files.size >= limits.files) { left = "there are over " + limits.files.toLocaleString("en-US") + " files"; return false; }
    const f = { size: st.size, at: st.mtimeMs, ino: st.ino, mode: st.mode & 0o777, copy: "" };
    if (st.size <= limits.file) {
      if (bytes + st.size > limits.bytes) { left = "its files are over " + Math.round(limits.bytes / 1048576) + " MB together"; return false; }
      const to = join(box, String(n++));
      try { copyFileSync(p, to, constants.COPYFILE_FICLONE); f.copy = to; bytes += st.size; } catch (e) { if (e && (e.code === "ENOSPC" || e.code === "EDQUOT")) { left = "the disk is full"; return false; } }
    }
    files.set(p, f);
  });
  if (!whole && !left) left = "there are too many files";
  return {
    left,
    changed() {
      if (left) return [];
      const out = [], seen = new Set();
      walk(tops, (p, st) => {
        seen.add(p); const f = files.get(p);
        if (!f) out.push({ path: p, kind: "create", before: { absent: true } });
        else if (f.size !== st.size || f.at !== st.mtimeMs || f.ino !== st.ino) {
          let buf = null; try { if (f.copy) buf = readFileSync(f.copy); } catch { buf = null; }
          let same = false; try { same = !!buf && buf.length === st.size && buf.equals(readFileSync(p)); } catch { same = false; }
          if (!same) out.push({ path: p, kind: "update", before: buf ? { buf, mode: f.mode } : null });
        }
      });
      for (const [p, f] of files) if (!seen.has(p)) { let buf = null; try { if (f.copy) buf = readFileSync(f.copy); } catch { buf = null; } out.push({ path: p, kind: "delete", before: buf ? { buf, mode: f.mode } : null }); }
      return out;
    },
    close() { try { rmSync(box, { recursive: true, force: true }); } catch { /* the system's own tidy-up */ } },
  };
}

// ── ONE RUN ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const list = (xs) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
/**
 * `a`: the tool's input. `x`: { skills, store (mate-skills.mjs), folder, dirs() (the folders the person chose), here: { places, home, platform },
 * outside ("deny" when "Files outside its folder" is set to Never), card(what, why, detail) → { yes } | { no } | { end }, start({ shown, box, tmp }) → exec's
 * answer, env, shell, keep(path, before), stopped }. → { reply, code, output, files, end }
 */
export async function runSkillScript(a, x) {
  const { home, platform, places } = x.here, no = (m) => ({ reply: m, output: m, code: 1 });
  const skill = findSkill(x.skills, a.skill);
  if (!skill) return no("error: the owner has no skill named " + String(a.skill || "").slice(0, 80) + ". THE OWNER'S SKILLS lists them.");
  const asked = String(a.file || "").trim();
  if (!asked) return no("error: give file, the script's name as the skill's list of files has it");
  const given = cleanArgs(a.args); if (given.error) return no(given.error);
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
  const chosen = () => [...new Set([x.folder, ...x.dirs()].flatMap((d) => [d, real(d)]).filter(Boolean))];
  const allowed = []; let asks = 0;
  const inside = (p) => { const t = fold(trueAt(p, P)); return [...chosen(), ...allowed, root].some((d) => under(t, fold(d))) || (!win && !hidden.some((d) => under(t, fold(d)))); };
  /** What to open for a path outside: { open } itself, or the folder it would be made in; { never } or { wide }. */
  const opening = (p) => {
    const t = trueAt(p, P), never = neverPlaceOf(p, places, platform) || neverPlaceOf(t, places, platform); if (never) return { never };
    if (existsSync(t) && !isDir(t)) return { open: t };
    const d = existsSync(t) ? t : P.dirname(t); if (!isDir(d)) return { none: true };
    return folderToAllow(d, { home, platform, places }) ? { open: d } : { wide: d };
  };
  const label = "“" + skill.name + "”", line = [f.name, ...given.args].map((w) => (/^[\w@%+=:,./\\~-]+$/.test(w) ? w : JSON.stringify(w))).join(" ");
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
    asks++;
    const r = await x.card("Let the script " + f.name + " (skill " + label + ") use " + list(todo), again ? "It was stopped from opening " + (todo.length > 1 ? "these" : "this") + ", outside Mate’s folders. If you allow it, the script runs again from the start and can read and change " + (todo.length > 1 ? "them" : "it") + ", this once." : (todo.length > 1 ? "They are" : "It is") + " outside Mate’s folders. The script can then read and change " + (todo.length > 1 ? "them" : "it") + ", for this run only.", line);
    if (r.yes) { allowed.push(...todo); return { yes: true }; }
    return r;
  };
  const out0 = [...new Set(given.args.flatMap((w) => pathsInArg(w, { cwd: x.folder, home, platform })))].filter((p) => !inside(p));

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "coder-skill-"))); let keeper = null, box = null, going = false;
  try {
    const makeBox = () => (win ? { ok: false, why: "", close() {} } : skillBox({ folder: x.folder, home, platform, dirs: x.dirs(), reads: [root, ...programNeeds(by.program, { home, hidden, platform })], more: allowed, places: places.filter((p) => existsSync(p)), internet: a.internet === true, env: x.env || {}, tmp, shell: x.shell || "", ...(x.boxOpts || {}) }));
    box = await makeBox();
    if (box.ok) {
      if (out0.length) { const r = await ask(out0, false); if (r.end !== undefined) return r; if (r.no) return no(r.no); if (r.yes) { box.close(); box = await makeBox(); } }
      if (a.internet === true) {
        asks++;
        const r = await x.card("Let the script " + f.name + " (skill " + label + ") use the internet", "For this run only. It could send what it can read: the files in Mate’s folders" + (allowed.length ? " and " + list(allowed) : "") + ".", line);
        if (r.end !== undefined) return r; if (r.no) return no(r.no);
      }
      // (The Permissions page's Ask for commands: one card for this run, unless one was just answered.)
      if (x.ask && !asks) {
        const r = await x.card("Run the script " + f.name + " (skill " + label + ")", "Your Permissions page says to ask first. It can use only Mate’s folders.", line, { perm: x.ask });
        if (r.end !== undefined) return r; if (r.no) return no(r.no);
      }
    } else {
      // NO BOX HERE: asked every time, whatever the settings.
      for (const p of out0) { const o = opening(p); if (o.never) return no(neverSaid(o.never)); }
      if (out0.length && x.outside === "deny") return no("not done: \"Files outside its folder\" is set to Never on the Permissions page, and the script was given " + list(out0) + ". Tell the owner.");
      const r = await x.card("Run the script " + f.name + " (skill " + label + ")", (win ? "Windows can’t close off a script" : "This computer can’t close off a script" + (/not installed/.test(box.why) ? " (bubblewrap is not installed)" : "")) + ", so while it runs it can open and change your other files and use the internet. Allow it only if you trust this skill. Mate asks this every time.", line + (out0.length ? "\nIt is given: " + list(out0) : ""));
      if (r.end !== undefined) return r; if (r.no) return no(r.no);
    }
    if (kind === "cmd" && !cmdLine(file, given.args)) return no("error: a .bat or .cmd script can't be given these signs: \" % ! ^ & | < > or a new line. Put the text in a file and give it that file.");

    keeper = keepBefore([...chosen(), ...allowed]);
    const words = startWords(kind, by.program, file, given.args), command = words.map(shq).join(" ");
    let r = null, stops = [];
    for (let round = 0; ; round++) {
      const b = box, build = b.ok ? b.build : win ? (c, e) => ({ file: words[0], args: kind === "cmd" ? [cmdLine(file, given.args)] : words.slice(1), env: scriptEnv(e), ...(kind === "cmd" ? { opts: { windowsVerbatimArguments: true } } : {}) }) : (c, e) => ({ file: "/bin/sh", args: ["-c", c], env: scriptEnv(e) });
      r = await x.start({ command, shown: line, build });
      if (r && r.background) { going = true; break; }
      const viol = b.ok ? await b.after().catch(() => []) : [];
      if (!b.ok || !r || r.notStarted || r.timedOut || r.code === 0 || (await x.stopped())) break;
      stops = stoppedAt(r.output, viol, { cwd: x.folder, inside });
      stops = stops.filter((p) => { const o = opening(p); return o.never || o.wide || o.open; });
      if (!stops.length || round >= 3) break;
      const seen = String(r.output || "").trimEnd(), ans = await ask(stops, true);
      if (ans.end !== undefined) return ans;
      if (ans.no) { r = { ...r, output: seen + "\n\n(It was stopped from opening " + list(stops) + ". " + ans.no + ")" }; break; }
      if (!ans.yes) break;
      b.close(); box = await makeBox();
      if (!box.ok) return no("not done: the script could not be started again: " + box.why);
    }
    // WHAT IT CHANGED, kept so the chat's undo can put it back.
    const notes = [], changed = keeper.changed(), missed = [];
    for (const ch of changed) { let ok = false; try { ok = !!ch.before && (await x.keep(ch.path, ch.before)) === true; } catch { ok = false; } if (!ok) missed.push(ch.path); }
    if (changed.length) notes.push("It " + list(["create", "update", "delete"].map((k) => { const n = changed.filter((c) => c.kind === k), w = { create: "made", update: "changed", delete: "deleted" }[k]; return n.length ? w + " " + n.slice(0, 20).map((c) => c.path).join(", ") + (n.length > 20 ? " and " + (n.length - 20) + " more" : "") : ""; }).filter(Boolean)) + ".");
    if (keeper.left) notes.push("What it changed can't be undone from this chat: " + keeper.left + " in the folders it could change.");
    else if (missed.length) notes.push("These can't be put back by an undo: " + missed.slice(0, 10).join(", ") + (missed.length > 10 ? " and " + (missed.length - 10) + " more" : "") + ".");
    if (going) notes.push("It is still running: what it changes from now on can't be undone from this chat.");
    return { ran: r, notes, changed, boxed: box.ok, name: f.name, skill: skill.name };
  } finally {
    if (keeper) keeper.close();
    // (One still running keeps its box and its temporary folder: sweepSkillTemp takes the folder on another day.)
    if (!going) { if (box) box.close(); try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the system's own tidy-up */ } }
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
  const hits = new Set(), look = (raw0) => {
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
        const t = real(full); if (!t && extra.has(b)) continue;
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
    const ps = part[i] && PSSET.exec(part[i]); if (ps && part[i + 1] === "=") { vars.set(ps[1], fill(part.slice(i + 2).join(" "))); part.slice(i + 2).forEach(look); continue; }
    const rest = part.slice(i); if (!rest.length) continue;
    const head = fill(rest[0]), name = P.basename(head).toLowerCase().replace(/\.exe$/, "");
    if (/^(?:cd|pushd|chdir|set-location|sl)$/.test(name)) { const to = rest.slice(1).find((w) => !/^-/.test(w)); if (to) { const s = fill(to).replace(/^~(?=$|[\\/])/, home || "~"); const next = bases.map((b) => P.resolve(b, s)); if (/[*?[{]/.test(s)) look(to); bases = [...new Set([...bases, ...next, ...next.map((n) => real(n)).filter(Boolean)])].slice(0, 40); if (next.some((n) => inRoot(n) || inRoot(real(n) || n))) touched = true; } continue; }
    heads.push(name);
    // (A folder named first for the names after it: tar -C, git -C, find <folder>.)
    for (const w of rest.slice(1, 40)) for (const b of [...bases]) { const p = P.resolve(b, fill(w).replace(/^(?:-C|--directory=)(?=.)/, "").replace(/^~(?=$|[\\/])/, home || "~")); if (bases.length < 40 && !bases.includes(p) && (holdsRoot(p) || (inRoot(p) && isDir(p))) && f(p) !== "/") { bases.push(p); extra.add(p); } }
    rest.forEach(look);
    if (/[\\/]/.test(head) && (READERS.has(name) || LOOKERS.has(name)) && [...hits].some((h) => f(h) === f(real(P.resolve(cwd, head)) || head))) odd = true;
  }
  // (The whole of a folder the skills' folder is in, given to something that runs or copies what it finds.)
  if (!touched) return "";
  const looksOnly = heads.length > 0 && heads.every((h) => LOOKERS.has(h)), readsOnly = heads.length > 0 && heads.every((h) => LOOKERS.has(h) || READERS.has(h));
  if (looksOnly && !odd && !write) return "";
  // (Bytes of a plain file, shown or copied: each thing named there is a file, and none is one that can be run.)
  const plain = [...hits].filter((h) => !holdsRoot(h) || inRoot(h)), data = plain.length > 0 && plain.every((h) => { const st = lst(h); return !!st && st.isFile() && !looksRunnable(basename(h), headOf(h)); });
  if (readsOnly && !odd && data && (bare || plain.length > 0)) return "";
  return USE_RUN_SKILL;
}
