// GIT IN THE WINDOWS APP, THE RUNNER'S SIDE (owner, 2026-12-14; coder/desktop/git-path.js). The app's own MinGit has no bash:
// when it is the only git, its cmd folder is first on the runner's PATH, and the AI's shell commands must run in PowerShell,
// cleanly, with Coder told it is PowerShell. Full Git for Windows: as before (Git Bash, PowerShell primary). Neither: PowerShell.
// Also: the runner's own git commands never let Git Credential Manager open a sign-in window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { win32 } from "node:path";
import * as W from "../container/coder-winshell.mjs";
import * as RUN from "../container/coder-local.mjs";
import { localShellNote } from "../container/coder-agent.mjs";
import { runIn } from "../container/local-git.mjs";

const RES = "C:\\Users\\ana\\AppData\\Local\\Programs\\Go Farther\\resources";
const MINGIT = win32.join(RES, "git");
// What MinGit 2.56.1.2 holds (from its zip): cmd\git.exe, ucrt64\bin\git.exe, usr\bin\sh.exe and dash.exe; no bin\bash.exe.
const MINGIT_FILES = ["cmd\\git.exe", "ucrt64\\bin\\git.exe", "usr\\bin\\sh.exe", "usr\\bin\\dash.exe", "mingw64\\bin\\git-credential-manager.exe"].map((f) => win32.join(MINGIT, f));
const PS51 = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const GFW = ["C:\\Program Files\\Git\\cmd\\git.exe", "C:\\Program Files\\Git\\bin\\bash.exe"];
const has = (files) => { const s = new Set(files.map((f) => f.toLowerCase())); return (p) => s.has(String(p).toLowerCase()); };
const env = (Path) => ({ Path, PATH: Path, ProgramFiles: "C:\\Program Files", SystemRoot: "C:\\Windows", LOCALAPPDATA: "C:\\Users\\ana\\AppData\\Local" });
const shells = (files, Path) => RUN.localShells("win32", env(Path), has(files), { P: win32, delim: ";" });

test("BGS1 full Git for Windows: Git Bash as before, PowerShell primary beside it", () => {
  const s = shells([...GFW, PS51], "C:\\Program Files\\Git\\cmd;C:\\Windows\\system32");
  assert.equal(s.bash, "C:\\Program Files\\Git\\bin\\bash.exe");
  assert.equal(s.noBash, false);
  const plan = W.shellPlan({ platform: "win32", bash: s.bash, ps: s.ps });
  assert.deepEqual(plan.tools, { bash: true, powershell: true });
  assert.equal(plan.primary, "powershell");
});

test("BGS2 only the app's MinGit, its cmd folder first on PATH: no bash is found, PowerShell runs everything, cleanly", () => {
  const s = shells([...MINGIT_FILES, PS51], win32.join(MINGIT, "cmd") + ";C:\\Windows\\system32");
  assert.equal(s.bash, "", "MinGit's usr\\bin\\sh.exe is never taken for Git Bash");
  assert.equal(s.noBash, true);
  assert.equal(s.ps.path, PS51);
  const plan = W.shellPlan({ platform: "win32", bash: s.bash, ps: s.ps });
  assert.deepEqual(plan.tools, { bash: false, powershell: true });
  assert.equal(plan.primary, "powershell");
  assert.equal(plan.error, "");
  assert.deepEqual(plan.notes, []);
  // Coder is told it is PowerShell, and that git itself works.
  const note = localShellNote({ platform: "win32", noBash: !plan.tools.bash, psPrimary: plan.primary === "powershell", gitBundled: true });
  assert.match(note, /Every command runs in PowerShell, through the powershell tool/);
  assert.match(note, /The git command itself works\./);
  assert.match(note, /no bash tool in this chat/);
  assert.doesNotMatch(note, /Claude|Anthropic/);
});

test("BGS3 no git at all: PowerShell, and Coder is told so (as before)", () => {
  const s = shells([PS51], "C:\\Windows\\system32");
  assert.equal(s.noBash, true);
  const plan = W.shellPlan({ platform: "win32", bash: s.bash, ps: s.ps });
  assert.equal(plan.primary, "powershell");
  assert.deepEqual(plan.tools, { bash: false, powershell: true });
  const note = localShellNote({ platform: "win32", noBash: true, psPrimary: true });
  assert.match(note, /Git for Windows is not installed\), so there is no bash tool/);
  assert.doesNotMatch(note, /git command itself works/);
});

test("BGS4 the runner hears of the carried copy (server.mjs local.gitBundled) and keeps that name from the chat's commands", async () => {
  const { readFileSync } = await import("node:fs");
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /process\.env\.CODER_GIT_BUNDLED === "1" \? \{ gitBundled: true \} : \{\}/);
  assert.ok(RUN.LOCAL_ENV_DROP.includes("CODER_GIT_BUNDLED"));
});

test("BGS5 the runner's own git commands (the background fetch, push, pull) never open a sign-in window", async () => {
  const r = await runIn(process.cwd(), { ...process.env, GCM_INTERACTIVE: "always" })(process.execPath, ["-e", "process.stdout.write(process.env.GCM_INTERACTIVE + ' ' + process.env.GIT_TERMINAL_PROMPT)"]);
  assert.equal(r.out, "never 0");
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../container/local-plugin-install.mjs", import.meta.url), "utf8"), /GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never"/);
});
