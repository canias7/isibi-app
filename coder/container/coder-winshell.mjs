// WHICH SHELLS A LOCAL CHAT HAS, AND HOW POWERSHELL STARTS WITHOUT BASH (2026-12-05, the owner approved the PowerShell gaps;
// the reference app's docs, read that day).
//
// setup.md, "Install on native Windows": "Without Git for Windows, Claude Code runs shell commands via the PowerShell tool.
// With Git for Windows, Claude Code uses Git Bash for the Bash tool." / "When Git for Windows is installed, the PowerShell
// tool is available alongside Bash: on by default … Set it to `0` to turn the tool off."
// tools-reference.md, "PowerShell tool": "Windows without Git Bash: the tool is enabled automatically. Windows with Git Bash
// installed: the tool is on by default … or `0` to turn it off. Linux, macOS, and WSL: the tool is opt-in." / "On Windows,
// Claude Code auto-detects `pwsh.exe` for PowerShell 7+ with a fallback to `powershell.exe` for PowerShell 5.1. When the tool
// is enabled, Claude treats PowerShell as the primary shell. The Bash tool remains available for POSIX scripts when Git Bash
// is installed." / "On Linux, macOS, and WSL, the tool requires PowerShell 7 or later: install `pwsh` and ensure it is on
// your `PATH`."
// hooks.md, "PowerShell": "On Windows without Git Bash, the tool is enabled automatically and Claude Code doesn't register
// the Bash tool at all."
// troubleshoot-install.md: "When `CLAUDE_CODE_GIT_BASH_PATH` isn't set, Claude Code looks for `bash.exe` in this order:
// 1. The default install locations `C:\Program Files\Git` and `C:\Program Files (x86)\Git`. 2. The `git` on your `PATH`,
// using the `bin\bash.exe` from that Git installation. In step 2, Claude Code skips a `git` that sits in the folder you
// launched Claude Code from, or below it in a path that contains `node_modules` or a virtual-environment folder such as
// `.venv` or `env`".
// env-vars.md, CLAUDE_CODE_GIT_BASH_PATH: "If the path doesn't exist or the file isn't named `bash.exe`, `sh.exe`, `bash`, or
// `sh`, Claude Code ignores the variable and auto-detects Git Bash as if it were unset".
// changelog: "Windows: Improved start-up time with no Git Bash and no `pwsh` on PATH by checking PowerShell's standard
// install locations at once; System32's `powershell.exe` now wins over one earlier on PATH" / "Windows: PowerShell 7
// installed via the Microsoft Store, MSI without PATH, or `.NET global tool` is now detected".
//
// Everything here is a plain function of what it is given (the platform's name, the environment, a way to ask whether a
// file is there, the path rules to use), so the Windows logic is tried on Linux with a made-up Program Files tree.
import { win32, posix } from "node:path";

/** The path rules and the PATH separator of a platform ("win32": backslashes and ";"). `P`/`delim` given win over it (tests). */
const rulesOf = (platform, P, delim) => ({ P: P || (platform === "win32" ? win32 : posix), delim: delim || (platform === "win32" ? ";" : ":") });
const pathOf = (env) => String((env && (env.PATH || env.Path || env.path)) || "");
const dirsOf = (env, delim) => pathOf(env).split(delim).map((d) => d.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean);

/** The names a Git Bash override may have (the docs' four). */
export const GIT_BASH_NAMES = Object.freeze(["bash.exe", "sh.exe", "bash", "sh"]);
/** Folder names that mark a project's own tools: a `git` under one, below the folder the app was started from, is skipped. */
const PROJECT_TOOL_DIRS = new Set(["node_modules", ".venv", "venv", "env", "virtualenv", ".env"]);

/**
 * GIT BASH ON WINDOWS: `{ path, from, warning }`. `path` "" when there is none. `from`: "override", "default", "git" (the
 * `git` on PATH) or "user" (Git for Windows installed for one user, %LOCALAPPDATA%\Programs\Git: Coder's own extra place,
 * looked at last, as it always was). `override`: Coder's CODER_GIT_BASH_PATH, else the reference app's
 * CLAUDE_CODE_GIT_BASH_PATH. `warning`: an override that was passed over, and why.
 */
export function findGitBash({ env = {}, exists = () => false, cwd = "", override, P, delim } = {}) {
  const R = rulesOf("win32", P, delim);
  const o = String(override !== undefined ? override : env.CODER_GIT_BASH_PATH || env.CLAUDE_CODE_GIT_BASH_PATH || "").trim().replace(/^"(.*)"$/, "$1");
  let warning = "";
  if (o) {
    const name = R.P.basename(o).toLowerCase();
    if (!GIT_BASH_NAMES.includes(name)) warning = "The Git Bash path that was set (" + o + ") is not a file named bash.exe, sh.exe, bash or sh, so it was passed over and Git Bash was looked for as usual.";
    else if (!exists(o)) warning = "The Git Bash path that was set (" + o + ") does not exist, so it was passed over and Git Bash was looked for as usual.";
    else return { path: o, from: "override", warning: "" };
  }
  // 1. The default install locations.
  const roots = [...new Set([env.ProgramFiles, env.ProgramW6432, env["ProgramFiles(x86)"], "C:\\Program Files", "C:\\Program Files (x86)"].filter((x) => typeof x === "string" && x))];
  for (const r of roots) { const f = R.P.join(r, "Git", "bin", "bash.exe"); if (exists(f)) return { path: f, from: "default", warning }; }
  // 2. The `git` on PATH: <Git>\cmd\git.exe, <Git>\bin\git.exe or <Git>\mingw64\bin\git.exe, and that Git's bin\bash.exe.
  const from = cwd ? R.P.resolve(cwd) : "";
  const under = (f) => { if (!from) return false; const rel = R.P.relative(from, f); return !!rel && !rel.startsWith("..") && !R.P.isAbsolute(rel); };
  for (const d of dirsOf(env, R.delim)) {
    for (const g of ["git.exe", "git.cmd", "git"]) {
      const f = R.P.join(d, g);
      if (!exists(f)) continue;
      // (One a project placed there is never run: in the folder the app was started from, or below it under node_modules or a
      // virtual-environment folder.)
      if (from && (R.P.resolve(d) === from || (under(f) && R.P.relative(from, f).split(/[\\/]/).some((s) => PROJECT_TOOL_DIRS.has(s.toLowerCase()))))) continue;
      for (const up of [[".."], ["..", ".."]]) { const b = R.P.join(d, ...up, "bin", "bash.exe"); if (exists(b)) return { path: R.P.normalize(b), from: "git", warning }; }
    }
  }
  if (env.LOCALAPPDATA) { const f = R.P.join(env.LOCALAPPDATA, "Programs", "Git", "bin", "bash.exe"); if (exists(f)) return { path: f, from: "user", warning }; }
  return { path: "", from: "", warning };
}

/** Where `pwsh` is looked for on a Mac or Linux computer after PATH (Homebrew on Apple Silicon and Intel, Microsoft's packages, snap). */
export const PWSH_PLACES = Object.freeze(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/opt/microsoft/powershell/7", "/snap/bin"]);

/**
 * POWERSHELL: `{ path, edition, from }` or null. `edition` is "core" (PowerShell 7 and later, pwsh) or "desktop" (Windows
 * PowerShell 5.1, powershell.exe). On Windows: `pwsh.exe` on PATH, then PowerShell 7's standard install places (the MSI's
 * folder, the Microsoft Store's, the .NET global tool's), then System32's `powershell.exe`, then one on PATH. On Mac and
 * Linux: `pwsh` on PATH, then the usual places; never 5.1 ("the tool requires PowerShell 7 or later").
 */
export function findPowerShell({ platform = "linux", env = {}, exists = () => false, P, delim, places } = {}) {
  const R = rulesOf(platform, P, delim);
  const dirs = dirsOf(env, R.delim);
  if (platform !== "win32") {
    for (const d of [...dirs, ...(places || PWSH_PLACES)]) { if (!R.P.isAbsolute(d)) continue; const f = R.P.join(d, "pwsh"); if (exists(f)) return { path: f, edition: "core", from: dirs.includes(d) ? "PATH" : "standard" }; }
    return null;
  }
  for (const d of dirs) { const f = R.P.join(d, "pwsh.exe"); if (exists(f)) return { path: f, edition: "core", from: "PATH" }; }
  const std = [
    ...[env.ProgramFiles, env.ProgramW6432, env["ProgramFiles(x86)"]].filter(Boolean).map((r) => R.P.join(r, "PowerShell", "7", "pwsh.exe")),
    env.LOCALAPPDATA && R.P.join(env.LOCALAPPDATA, "Microsoft", "WindowsApps", "pwsh.exe"),
    env.USERPROFILE && R.P.join(env.USERPROFILE, ".dotnet", "tools", "pwsh.exe"),
  ].filter(Boolean);
  for (const f of [...new Set(std)]) if (exists(f)) return { path: f, edition: "core", from: "standard" };
  // (Windows PowerShell 5.1: System32's own first, "wins over one earlier on PATH".)
  const sysRoot = env.SystemRoot || env.SYSTEMROOT || env.windir || env.WINDIR || "C:\\Windows";
  const sys = R.P.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  if (exists(sys)) return { path: sys, edition: "desktop", from: "System32" };
  for (const d of dirs) { const f = R.P.join(d, "powershell.exe"); if (exists(f)) return { path: f, edition: "desktop", from: "PATH" }; }
  return null;
}

/** The reference app's words when a Windows computer has neither shell (troubleshoot-install.md), with Coder's name and what to do. */
export const NO_SHELL_WINDOWS = "Coder on Windows requires either Git for Windows (for bash) or PowerShell. Neither was found on this computer, so no command can run. Install Git for Windows from https://git-scm.com/downloads/win (tick \"Add to PATH\" during setup), or PowerShell 7 from https://aka.ms/powershell, then close and reopen the app. Windows PowerShell's own folder is C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\: if PowerShell is installed but not found, add that folder to PATH. If Git is installed where Coder does not look, set CODER_GIT_BASH_PATH to its bin\\bash.exe.";
/** The reference app's warning when a Bash deny rule leaves no shell tool (tools-reference.md), with Coder's name. */
export const BASH_DENY_NO_SHELL = "Denying Bash also turns off the PowerShell tool, so Coder has neither.";

/** What a switch's value says: "on" (1, true, yes, on), "off" (0, false, no, off) or "" (unset or anything else). */
export const switchOf = (v) => { const s = String(v ?? "").trim().toLowerCase(); return /^(1|true|yes|on)$/.test(s) ? "on" : /^(0|false|no|off)$/.test(s) ? "off" : ""; };

/**
 * WHAT BASH DENY RULES SAY ABOUT POWERSHELL (tools-reference.md, "Bash deny rules also turn off the PowerShell tool": "On
 * Windows with Git Bash installed, denying Bash also turns the PowerShell tool off for the session. This applies to scoped
 * rules such as `Bash(git push *)` as well as a bare `Bash` … To keep the PowerShell tool on alongside a Bash deny rule …
 * Set `CLAUDE_CODE_USE_POWERSHELL_TOOL=1` … [or] Add a scoped `PowerShell` permission rule to a settings file, such as a
 * `PowerShell(git push *)` deny rule."). `rules`: { allow, ask, deny } lists of rule texts.
 * -> { denied: a Bash deny rule is there, whole: it removes the whole Bash tool, psScoped: a scoped PowerShell rule is there }.
 */
export function bashDenyOf(rules) {
  const list = (x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string") : []);
  const r = rules && typeof rules === "object" ? rules : {};
  const deny = list(r.deny).map((x) => x.trim());
  const bash = deny.filter((x) => /^Bash(\(.*\))?$/i.test(x));
  const whole = bash.some((x) => /^Bash(\(\s*\*?\s*\))?$/i.test(x));
  const psScoped = [...list(r.allow), ...list(r.ask), ...deny].some((x) => { const m = /^PowerShell\((.*)\)$/i.exec(x.trim()); return !!m && m[1].trim() !== "" && m[1].trim() !== "*"; });
  return { denied: bash.length > 0, whole, psScoped };
}

/**
 * THE PLAN FOR A LOCAL CHAT: which shell tools are offered and which shell does what.
 *   bash        Git Bash's path on Windows ("" none); on Mac and Linux anything true (the picked zsh or bash runs commands)
 *   ps          findPowerShell's answer or null
 *   usePs       CODER_USE_POWERSHELL_TOOL as switchOf reads it: "on", "off" or ""
 *   deny        bashDenyOf's answer for the chat's rules
 * -> { tools: { bash, powershell }, primary: "bash" | "powershell" | "", noBash, defaultShell, hookShell, edition, error, notes[] }
 * `noBash`: Windows without Git Bash, where PowerShell is started directly and runs everything that needs a shell.
 */
export function shellPlan({ platform = "linux", bash = "", ps = null, usePs = "", deny = null } = {}) {
  const d = deny || { denied: false, whole: false, psScoped: false };
  const notes = [];
  const edition = ps ? ps.edition : "";
  if (platform !== "win32") {
    const on = usePs === "on" && !!ps;
    return { tools: { bash: true, powershell: on }, primary: "bash", noBash: false, defaultShell: "bash", hookShell: "bash", edition, error: "", notes };
  }
  if (!bash && !ps) return { tools: { bash: false, powershell: false }, primary: "", noBash: true, defaultShell: "", hookShell: "", edition: "", error: NO_SHELL_WINDOWS, notes };
  if (!bash) {
    // Windows without Git Bash: "the tool is enabled automatically"; "set to `0` to disable it".
    const on = usePs !== "off";
    if (!on) notes.push("CODER_USE_POWERSHELL_TOOL is set to 0 and Git Bash was not found on this computer, so Coder has no shell tool in this chat. Install Git for Windows, or take the 0 away.");
    return { tools: { bash: false, powershell: on }, primary: on ? "powershell" : "", noBash: true, defaultShell: "powershell", hookShell: "powershell", edition, error: "", notes };
  }
  // Windows with Git Bash: both, PowerShell first, unless it is switched off or a Bash deny rule turns it off.
  let on = !!ps && usePs !== "off";
  if (on && d.denied && usePs !== "on" && !d.psScoped) { on = false; if (d.whole) notes.push(BASH_DENY_NO_SHELL); }
  return { tools: { bash: true, powershell: on }, primary: on ? "powershell" : "bash", noBash: false, defaultShell: "bash", hookShell: "bash", edition, error: "", notes };
}

/**
 * HOW POWERSHELL IS STARTED WITH NO SHELL IN BETWEEN: the program's arguments for one script, as the reference app starts it
 * (tools-reference.md: "spawns PowerShell with `-ExecutionPolicy Bypass` at process scope only"; "PowerShell profiles are
 * not loaded"; "A command whose child process waits on standard input receives end-of-file instead of hanging": its stdin
 * is the null device). `bypass` false with CODER_POWERSHELL_RESPECT_EXECUTION_POLICY.
 */
export const psDirectArgs = (script, { bypass = true } = {}) => ["-NoProfile", "-NonInteractive", ...(bypass ? ["-ExecutionPolicy", "Bypass"] : []), "-Command", String(script ?? "")];
/** The longest script given on the command line (Windows takes 32,767 characters for all of it); a longer one goes in a file. */
export const PS_ARG_MAX = 30000;
/** The command that runs a script file in the same scope, for a script too long for the command line. */
export const psFileRun = (file) => ". '" + String(file).replace(/'/g, "''") + "'";

/**
 * A FOLDER AS GIT BASH PRINTS IT, AS WINDOWS NAMES IT: `/c/Users/me` -> `C:\Users\me` (and Cygwin's `/cygdrive/c/…`); any
 * other text is returned as it is. The folder a bash command ended in comes back in Git Bash's spelling, which no Windows
 * program, Coder among them, can open.
 */
export function msysToWin(p) {
  const s = String(p ?? "");
  const m = /^\/(?:cygdrive\/)?([A-Za-z])(?:\/(.*))?$/.exec(s);
  if (m) return m[1].toUpperCase() + ":\\" + String(m[2] || "").replace(/\//g, "\\");
  if (/^[A-Za-z]:\//.test(s)) return s[0].toUpperCase() + ":\\" + s.slice(3).replace(/\//g, "\\");
  return s;
}

/**
 * THE `cmd` REMOVALS THE POWERSHELL TOOL NEVER RUNS (permission-modes.md, "Remove-Item in PowerShell": "The system-paths
 * case also applies to `rd`, `rmdir`, `del`, and `erase` when Claude runs them through `cmd`, as in `cmd /c rd /s /q
 * C:\Users`. By default, Claude Code denies such a command in every mode, without asking you." / "Claude Code treats a
 * PowerShell variable that follows literal text as empty. That makes `cmd /c rd /s /q "C:\$name"` a removal of `C:\`, so it
 * is denied too. A trailing wildcard counts as the folder it empties, so `cmd /c del /q C:\*` is denied and `cmd /c del /q
 * dist\*` in your project is not."). System paths: "the filesystem root and its top-level directories, drive roots and
 * their top-level directories, and your home directory". -> the target that is refused, or "".
 */
export function cmdRemovalTarget(command, { home = "" } = {}) {
  const s = String(command ?? "");
  const re = /(?:^|[\s;|&({])(?:&\s*)?["']?(?:[A-Za-z]:[\\/][^\s"']*[\\/])?cmd(?:\.exe)?["']?\s+(?:\/[A-Za-z]\S*\s+)*\/[ck]\s+([^\r\n]*)/gi;
  const homes = [home, home && msysToWin(home)].filter(Boolean).map((h) => h.replace(/[\\/]+$/, "").replace(/\//g, "\\").toLowerCase());
  const systemPath = (raw) => {
    // (A PowerShell variable after literal text counts as empty; a trailing wildcard as the folder it empties.)
    let t = String(raw).replace(/^["']|["']$/g, "");
    if (/[^$`]\$(?:\{[^}]*\}|[A-Za-z_][\w:]*)/.test(t)) t = t.replace(/\$(?:\{[^}]*\}|[A-Za-z_][\w:]*)/g, "");
    t = t.replace(/[\\/]\*(?:\.\*)?$/, "\\").replace(/\//g, "\\");
    if (t === "\\" || /^[A-Za-z]:\\?$/.test(t)) return true;
    const body = t.replace(/\\+$/, "");
    if (/^\\[^\\]+$/.test(body) || /^[A-Za-z]:\\[^\\]+$/.test(body)) return true;
    if (/^(~|%userprofile%|\$home|\$env:userprofile)$/i.test(body)) return true;
    return homes.includes(body.toLowerCase());
  };
  let m;
  while ((m = re.exec(s))) {
    let rest = m[1].trim().replace(/^"(.*)"$/, "$1");
    // (Each cmd command on the line: `&`, `&&`, `|` between them.)
    for (const part of rest.split(/&&|\|\||[&|]/)) {
      const words = part.trim().match(/"[^"]*"|'[^']*'|\S+/g) || [];
      if (!words.length || !/^(rd|rmdir|del|erase)$/i.test(words[0])) continue;
      for (const w of words.slice(1)) { if (/^\/[A-Za-z:?-]+$/.test(w)) continue; if (systemPath(w)) return w.replace(/^["']|["']$/g, ""); }
    }
  }
  return "";
}
/** The refusal's words, shaped as Remove-Item's (coder-psparse.mjs psRemovalDenied). */
export const cmdRemovalDenied = (p) => `cmd removal on system path '${p}' is blocked. This path is protected from removal.`;
