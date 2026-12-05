// CODER'S OWN SCRIPTS AS SHELL COMMANDS, ON THE PERSON'S COMPUTER (2026-12-04, the local tool check). The file tools, the
// language servers' keeper and the design-sync script are started through the chat's shell. Two things broke that in the
// installed desktop app, whose name is "Go Farther":
//   1. THE SPACE. The scripts live in ".../Go Farther.app/Contents/Resources/coder-agent/" (or, updated over the air, in
//      ".../Application Support/Go Farther/agent/"), and the path went into the command unquoted, so the shell cut it at the
//      space ("Cannot find module '/Applications/Go'"). shArg quotes whatever the shell would not take as one word.
//   2. `node`. The command started with a bare `node`, which is only there when the person installed Node themselves. The
//      app's own runtime is used instead (process.execPath: Electron's program, told to act as Node by ELECTRON_RUN_AS_NODE,
//      the way the desktop app starts the runner itself; the variable changes nothing for a plain node).
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** One shell word: as it is when the shell takes it whole, else single-quoted. */
export const shArg = (s) => (/^[A-Za-z0-9_@%+=:,.\/-]+$/.test(String(s)) ? String(s) : "'" + String(s).replace(/'/g, "'\\''") + "'");
/** The start of a command that runs one of Coder's own scripts with the program that runs Coder itself. */
export const ownNode = (execPath = process.execPath) => "ELECTRON_RUN_AS_NODE=1 " + shArg(execPath) + " --no-warnings";
/** `<the app's own Node> <script>`, each quoted when it must be. */
export const ownScript = (script, execPath = process.execPath) => ownNode(execPath) + " " + shArg(script);
/**
 * IS THIS FILE THE ONE THAT WAS STARTED (`node file.mjs`), not imported? import.meta.url is a file: URL, in which a space is
 * "%20", so comparing it with "file://" + process.argv[1] never matched under "Go Farther" and the script did nothing, with
 * no error. Compared as paths, and through links (a Mac's /tmp is a link to /private/tmp).
 */
export function isMain(metaUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  let me = "";
  try { me = fileURLToPath(metaUrl); } catch { return false; }
  const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  return resolve(argv1) === me || real(argv1) === real(me);
}
/**
 * A script started as above is Node from here on: what it starts itself (git, rg, a language server, the person's own
 * programs) must not be told to "act as Node" too, or an Electron app among them would not open.
 */
export function dropOwnNodeEnv(env = process.env) { delete env.ELECTRON_RUN_AS_NODE; }
/** The longest wait a timer takes: setTimeout past 2^31-1 ms (Infinity too, a local turn's "no limit") fires after 1 ms. */
export const TIMER_MAX_MS = 2 ** 31 - 1;
export const TIMER_MAX_S = Math.floor(TIMER_MAX_MS / 1000);
/**
 * ONE OF CODER'S OWN SCRIPTS, STARTED WITH NO SHELL (2026-12-05: Windows without Git Bash has no shell to hand `ownScript`'s
 * line to, so the file tools never ran there). The same line read back: `{ file, args, env }` to start the app's own Node
 * with, or null for any other command (one with a pipe, a redirect, a variable or a second command needs a shell).
 */
export function ownDirect(command, execPath = process.execPath) {
  const head = ownNode(execPath) + " ";
  const s = String(command ?? "");
  if (!s.startsWith(head)) return null;
  const args = [];
  let cur = "", open = false, any = false;
  for (let i = head.length; i < s.length; i++) {
    const ch = s[i];
    if (open) { if (ch === "'") open = false; else cur += ch; continue; }
    if (ch === "'") { open = true; any = true; continue; }
    if (ch === "\\" && s[i + 1] === "'") { cur += "'"; i++; any = true; continue; }
    if (ch === " ") { if (cur || any) args.push(cur); cur = ""; any = false; continue; }
    if (/[\s;&|<>$`"\\(){}*?~#!]/.test(ch)) return null;
    cur += ch; any = true;
  }
  if (open) return null;
  if (cur || any) args.push(cur);
  if (!args.length) return null;
  return { file: execPath, args: ["--no-warnings", ...args], env: { ELECTRON_RUN_AS_NODE: "1" } };
}
