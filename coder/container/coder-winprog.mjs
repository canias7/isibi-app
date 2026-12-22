// A PROGRAM THE PERSON INSTALLED, STARTED BY NAME ON WINDOWS (FC8, 2026-12-22: lsp never found the TypeScript and Python language
// servers there). npm installs a program as `<name>.cmd`, a small script, and Windows starts only `.exe` files without a shell, so
// starting "typescript-language-server" by its name said it was not installed. Here the name is looked up on the PATH the way
// Windows' own shell does (each folder, each of .exe, .com, .cmd, .bat), and a `.cmd` made by npm is read for the JavaScript file it
// runs, which is then started with Node directly: no window, no quoting by cmd.exe, and ending it ends the server itself. Any other
// `.cmd` or `.bat` is run by cmd.exe, its words quoted for it.
//
// Plain functions of what they are given (the environment, a way to ask for a file), so they are tried on Linux with a made-up PATH.
import { readFileSync, statSync } from "node:fs";
import { win32 } from "node:path";

const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
const readText = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
/** A Windows environment's variable, whatever the case of its name (when two spellings are there, the first by name, as Node takes it). */
export const winEnv = (env, name) => { const k = Object.keys(env || {}).filter((x) => x.toUpperCase() === name.toUpperCase()).sort()[0]; return k === undefined ? "" : String(env[k] ?? ""); };
const EXTS = [".exe", ".com", ".cmd", ".bat"];

/** The file a program's name means on Windows, or "". `name` may be a full path; a relative one is never looked for in a project. */
export function findWinProgram(name, env = process.env, { exists = isFile } = {}) {
  const n = String(name || ""), has = EXTS.includes(win32.extname(n).toLowerCase());
  const tries = (base) => (has ? [base] : EXTS.map((e) => base + e)).find((f) => exists(f)) || "";
  if (win32.isAbsolute(n)) return tries(n);
  if (/[\\/]/.test(n)) return "";
  // (Only whole folders of the PATH: an empty or relative one would be the project's own.)
  for (const d of winEnv(env, "PATH").split(";").map((x) => x.trim().replace(/^"(.*)"$/, "$1"))) { if (!d || !/^([A-Za-z]:[\\/]|\\\\)/.test(d)) continue; const f = tries(win32.join(d, n)); if (f) return f; }
  return "";
}

/**
 * THE JAVASCRIPT FILE AN npm (or pnpm, or yarn) `.cmd` RUNS WITH NODE: `{ script, flags }`, or null for any other script. Their last
 * line is `"%_prog%"  "%dp0%\node_modules\x\cli.mjs" %*` (older: `"%~dp0\node.exe"  "%~dp0\node_modules\…" %*`).
 */
export function npmShim(text) {
  const t = String(text || "");
  if (!/SET\s+"?_prog=node"?\s*$/im.test(t) && !/"%~?dp0%?\\node\.exe"/i.test(t)) return null;
  const m = [...t.matchAll(/"(?:%_prog%|%~?dp0%?\\node\.exe)"[ \t]+([^"\r\n]*)"%~?dp0%?\\([^"\r\n]+)"[ \t]+%\*/gi)].pop();
  return m ? { script: m[2], flags: m[1].trim().split(/\s+/).filter(Boolean) } : null;
}

/** One word of a cmd.exe command line: quoted for the program, then each character cmd.exe reads itself escaped (twice, as a script's `%*` reads it again). */
const cmdWord = (a) => { let s = '"' + String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1") + '"'; for (let i = 0; i < 2; i++) s = s.replace(/([()\][%!^"`<>&|;, *?])/g, "^$1"); return s; };

/**
 * HOW TO START A PROGRAM BY NAME, with no shell where one can be left out: `{ file, args, env, verbatim, tree }`. Off Windows, and for
 * an `.exe` or a name that is not found (so the start fails with its usual "not found"), as given. `env`: what to add to its
 * environment. `tree`: cmd.exe is in between, so ending it takes its whole tree.
 */
export function programToStart(command, args = [], env = process.env, { platform = process.platform, exists = isFile, read = readText, own = process.execPath } = {}) {
  if (platform !== "win32") return { file: command, args, env: {} };
  const f = findWinProgram(command, env, { exists });
  if (!f) return { file: command, args, env: {} };
  if (!/\.(cmd|bat)$/i.test(f)) return { file: f, args, env: {} };
  const s = npmShim(read(f)), dir = win32.dirname(f), script = s ? win32.join(dir, s.script) : "";
  if (script && exists(script)) {
    const beside = win32.join(dir, "node.exe"), node = exists(beside) ? beside : findWinProgram("node.exe", env, { exists });
    // (No Node of their own: the one Coder's app itself runs on.)
    return node ? { file: node, args: [...s.flags, script, ...args], env: {} } : { file: own, args: [...s.flags, script, ...args], env: { ELECTRON_RUN_AS_NODE: "1" } };
  }
  return { file: winEnv(env, "ComSpec") || "cmd.exe", args: ["/d", "/s", "/c", '"' + [f.replace(/([()\][%!^"`<>&|;, *?])/g, "^$1"), ...args.map(cmdWord)].join(" ") + '"'], env: {}, verbatim: true, tree: true };
}
