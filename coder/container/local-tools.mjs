// THE PROGRAMS A COMPUTER CONNECTOR NEEDS (owner, 2026-12-14: "bundle npm and uv in both desktop apps so computer connectors
// using `npx …` or `uvx …` work with nothing else installed; if the person already has their own Node/npx or uv/uvx, use
// THEIRS; Docker and anything else: a clear message naming the missing program with a link").
//
// Most "On this computer" connectors are started as `npx -y <package>` or `uvx <package>`, and a new Mac or Windows PC has
// neither. The desktop app now carries npm (run by Electron's own Node through small `node`, `npm` and `npx` launchers) and
// uv (with uvx); the app tells the runner where they are (CODER_BUNDLED_NODE_BIN, CODER_BUNDLED_UV_BIN: coder/desktop/
// tool-path.js and local.js). Here, looked at afresh each time a connector starts (so a Node or uv installed while the app is
// open is used at once):
//   1. the person's own `npx` / `uvx` on the PATH the connector gets (on a Mac that PATH already holds the login shell's,
//      coder-local.mjs loginShellEnv, so Homebrew, nvm, volta and the rest set up in the shell profile are seen);
//   2. else one in the usual install folders that PATH can miss (Homebrew, /usr/local/bin, volta, nvm's newest, ~/.local/bin
//      and ~/.cargo/bin for uv; on Windows %ProgramFiles%\nodejs, %AppData%\npm, Volta, uv's %USERPROFILE%\.local\bin,
//      WinGet's links): that folder is added at the END of the connector's PATH;
//   3. else the app's own copy: its folder is added at the END of the connector's PATH (so a person's own tools still win);
//   4. else none: a connector whose command isn't there says which program it needs (missingMessage), with a link.
// Only the connectors' PATH changes: Coder's own agent and the AI's commands are left exactly as they were, and
// ELECTRON_RUN_AS_NODE never reaches a connector except inside the launchers, which set it for the Node they start.
import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";

const present = (p) => { try { lstatSync(p); return true; } catch { return false; } };
const listDir = (d) => { try { return readdirSync(d); } catch { return []; } };

/** The name this environment uses for PATH (Windows: whichever spelling it already has, normally Path). */
export function pathKey(env = {}, platform = process.platform) {
  if (platform !== "win32") return "PATH";
  return Object.keys(env || {}).find((k) => k.toUpperCase() === "PATH") || "Path";
}
const P = (platform) => (platform === "win32" ? path.win32 : path.posix);
const delim = (platform) => (platform === "win32" ? ";" : ":");

/** PATH's folders, in order (absolute ones only: never whatever folder a connector happens to start in). */
export function pathDirs(env = {}, platform = process.platform) {
  return String((env || {})[pathKey(env, platform)] || "").split(delim(platform)).map((d) => d.trim().replace(/^"(.*)"$/, "$1")).filter((d) => d && P(platform).isAbsolute(d));
}
const sameDir = (a, b, platform) => {
  const n = (x) => P(platform).resolve(x).replace(/[\\/]+$/, "");
  return platform === "win32" ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b);
};

/** The file names `name` can be on this system (Windows: each PATHEXT ending, as cmd.exe looks them up). */
export function exeNames(name, platform = process.platform, env = {}) {
  if (platform !== "win32") return [name];
  const exts = String((env && (env.PATHEXT || env.Pathext)) || ".COM;.EXE;.BAT;.CMD").split(";").map((x) => x.trim()).filter(Boolean);
  return [...exts.map((x) => name + x.toLowerCase()), ...(/\.[a-z0-9]+$/i.test(name) ? [name] : [])];
}

/** The first `name` in these folders, or "". */
export function findIn(dirs, name, { platform = process.platform, env = {}, exists = present } = {}) {
  for (const d of dirs) for (const f of exeNames(name, platform, env)) { const p = P(platform).join(d, f); if (exists(p)) return p; }
  return "";
}

/** nvm's newest installed Node's bin folder (~/.nvm/versions/node/vX.Y.Z/bin), or "". */
function nvmNewest(home, readdir) {
  if (!home) return "";
  const root = path.posix.join(home, ".nvm", "versions", "node");
  const v = readdir(root).filter((n) => /^v\d+\.\d+\.\d+$/.test(n)).sort((a, b) => { const x = a.slice(1).split(".").map(Number), y = b.slice(1).split(".").map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }).pop();
  return v ? path.posix.join(root, v, "bin") : "";
}

/** The usual install folders PATH can miss, for one group ("node" or "uv"), in the order they are tried. */
export function commonDirs(group, { platform = process.platform, env = {}, home = "", readdir = listDir } = {}) {
  const W = path.win32, X = path.posix;
  if (platform === "win32") {
    const prof = env.USERPROFILE || home || "";
    const pf = [...new Set([env.ProgramFiles, env.ProgramW6432, "C:\\Program Files"].filter((x) => typeof x === "string" && x))];
    if (group === "node") return [...(env.NVM_SYMLINK ? [env.NVM_SYMLINK] : []), ...pf.map((r) => W.join(r, "nodejs")), ...(env.APPDATA ? [W.join(env.APPDATA, "npm")] : []), ...(env.LOCALAPPDATA ? [W.join(env.LOCALAPPDATA, "Volta", "bin")] : []), ...pf.map((r) => W.join(r, "Volta"))];
    return [...(prof ? [W.join(prof, ".local", "bin"), W.join(prof, ".cargo", "bin")] : []), ...(env.LOCALAPPDATA ? [W.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links")] : [])];
  }
  const brew = ["/opt/homebrew/bin", "/usr/local/bin"];
  if (group === "node") return [...brew, ...(home ? [X.join(home, ".volta", "bin")] : []), ...(nvmNewest(home, readdir) ? [nvmNewest(home, readdir)] : [])];
  return [...(home ? [X.join(home, ".local", "bin"), X.join(home, ".cargo", "bin")] : []), ...brew];
}

/** The launcher or program each group's connectors call, and the app's own copy's file in its folder. */
export const GROUPS = Object.freeze({ node: "npx", uv: "uvx" });

/**
 * WHICH npx AND uvx A COMPUTER CONNECTOR GETS NOW: { node: choice, uv: choice }, each { kind, path, dir }:
 *   kind "user":    the person's own (path); dir "" when it is already on PATH, else its folder, added at PATH's end
 *   kind "bundled": the app's own copy (path); dir its folder, added at PATH's end
 *   kind "none":    neither
 * `bundled`: { node, uv }, the app's folders (the desktop app's CODER_BUNDLED_NODE_BIN / CODER_BUNDLED_UV_BIN; "" when it
 * carries none: a run from source, an older app).
 */
export function chooseTools({ env = {}, platform = process.platform, home = "", exists = present, readdir = listDir, bundled = null } = {}) {
  const b = bundled && typeof bundled === "object" ? bundled : {};
  const out = {};
  for (const [group, cmd] of Object.entries(GROUPS)) {
    const own = typeof b[group] === "string" && b[group] && P(platform).isAbsolute(b[group]) ? b[group] : "";
    const dirs = pathDirs(env, platform).filter((d) => !(own && sameDir(d, own, platform)));
    const onPath = findIn(dirs, cmd, { platform, env, exists });
    if (onPath) { out[group] = { kind: "user", path: onPath, dir: "" }; continue; }
    const usual = commonDirs(group, { platform, env, home, readdir }).filter((d) => !(own && sameDir(d, own, platform)));
    const found = findIn(usual, cmd, { platform, env, exists });
    if (found) { out[group] = { kind: "user", path: found, dir: P(platform).dirname(found) }; continue; }
    const mine = own ? findIn([own], cmd, { platform, env, exists }) : "";
    out[group] = mine ? { kind: "bundled", path: mine, dir: own } : { kind: "none", path: "", dir: "" };
  }
  return out;
}

/**
 * THE ENVIRONMENT A COMPUTER CONNECTOR STARTS WITH: `env` as it is, with the folders `choice` names added at the END of PATH
 * (a person's own install folder that PATH missed first, then the app's own copies), each only once and only if PATH doesn't
 * already have it, under the name this computer already uses for PATH. Unchanged (the same object) when nothing is added.
 */
export function connectorEnv(env, choice, platform = process.platform) {
  const add = [];
  const have = pathDirs(env, platform);
  const order = choice ? [...Object.values(choice).filter((c) => c && c.kind === "user"), ...Object.values(choice).filter((c) => c && c.kind === "bundled")] : [];
  for (const c of order) if (c.dir && !have.some((d) => sameDir(d, c.dir, platform)) && !add.some((d) => sameDir(d, c.dir, platform))) add.push(c.dir);
  if (!add.length) return env;
  const k = pathKey(env, platform);
  const rest = String((env || {})[k] || "");
  const out = { ...env };
  if (platform === "win32") for (const n of Object.keys(out)) if (n !== k && n.toUpperCase() === "PATH") delete out[n];
  out[k] = (rest ? rest.replace(new RegExp("\\" + delim(platform) + "+$"), "") + delim(platform) : "") + add.join(delim(platform));
  return out;
}

/** Programs with a known name and download page; any other is named as its command is written. */
export const PROGRAMS = Object.freeze({
  node: { program: "Node.js", url: "https://nodejs.org" },
  npx: { program: "Node.js", url: "https://nodejs.org" },
  npm: { program: "Node.js", url: "https://nodejs.org" },
  // (uvx is uv's: named as uv. The app carries uv, so this is said only where it has none, such as a run from source.)
  uv: { program: "uv", url: "" },
  uvx: { program: "uv", url: "" },
  docker: { program: "Docker", url: "https://www.docker.com/get-started" },
  python: { program: "Python", url: "https://www.python.org/downloads" },
  python3: { program: "Python", url: "https://www.python.org/downloads" },
  py: { program: "Python", url: "https://www.python.org/downloads" },
  pip: { program: "Python", url: "https://www.python.org/downloads" },
  pip3: { program: "Python", url: "https://www.python.org/downloads" },
  pipx: { program: "Python", url: "https://www.python.org/downloads" },
});

/** The program a command needs, from its first word: "npx" -> Node.js, "C:\\x\\docker.exe" -> Docker, "deno" -> deno. */
export function programOf(command) {
  const first = String(command || "").trim().replace(/^"([^"]*)".*$/, "$1").split(/\s+/)[0] || "";
  const base = first.split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|com|ps1)$/i, "");
  const known = PROGRAMS[base.toLowerCase()];
  return known ? { ...known } : { program: base || "a program", url: "" };
}

/** "This connector needs Docker, which isn't installed on this computer. Get it from https://…, then use Reconnect." */
export function missingMessage(command) {
  const { program, url } = programOf(command);
  return "This connector needs " + program + ", which isn't installed on this computer." + (url ? " Get it from " + url + ", then use Reconnect." : "");
}

/**
 * Did starting the command fail because the program isn't there? Node's "spawn x ENOENT" (Mac, Linux), cmd.exe's "is not
 * recognized as an internal or external command" and its exit code 9009 (Windows), a shell's "command not found" and exit
 * code 127.
 */
export function notFound(err) {
  return /\bENOENT\b|is not recognized as an internal or external command|command not found|exited with code (127|9009)\b/i.test(String((err && err.message) || err || ""));
}

/**
 * BEFORE A COMPUTER CONNECTOR STARTS: its command looked up on the PATH it will get (and, on Windows, the folder it starts in,
 * which cmd.exe looks in first). Its missingMessage when a bare command name (no folder, no spaces) is in none of them; ""
 * when it is there, or when the command names a folder or is a whole command line (it is then simply started, and a failure
 * is read by notFound).
 */
export function missingCommand(command, { env = {}, platform = process.platform, cwd = "", exists = present } = {}) {
  const c = String(command || "").trim();
  if (!c || /[\\/\s"']/.test(c)) return "";
  const dirs = [...(platform === "win32" && cwd ? [cwd] : []), ...pathDirs(env, platform)];
  return findIn(dirs, c, { platform, env, exists }) ? "" : missingMessage(c);
}
