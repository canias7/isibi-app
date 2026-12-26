// THE PERMISSIONS PAGE AND THE RULES, FOR REAL ON THIS COMPUTER (2026-12-22, the permissions pass; docs/features/permissions.md).
// Coder's real local runner in fresh temp folders, with this computer's own shells and disk; the model is scripted, so there is no
// AI call. Each cell is one tool call: "ran" (no card), "card" (a card, answered No), "no" (refused, no card).
//   1 rows      every command row (Bash, and PowerShell where there is one) at each of its values, in Manual and in Auto
//   2 special   the special rows and "Reading files outside", each value, both lists, by a file tool and by a command
//   3 typed     typed deny and ask rules against the same command or file written in other ways, in Manual, Auto and Plan
//   git       the git rows against git's own options, other names and aliases
//   4 folder    what a folder's own settings can and can't do, trusted and not; which rule wins; hundreds of rules
// Every command here is harmless even when it runs: a wrong answer shows as a failed line, never as damage.
// PERMS_OUT: where the log goes; PERMS_ONLY: some of the groups, "rows,typed", or half of one: rows:default, rows:auto, git:default, git:auto, typed:deny, typed:ask (the scenarios box of the buttons).
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { startingChoices, CMD_ROWS } from "../container/coder-toolchoices.mjs";

const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const SET = (WIN ? "windows" : MAC ? "mac" : "linux") + "-dry";
const OUT = process.env.PERMS_OUT || join(tmpdir(), "perms-live");
const ONLY = (process.env.PERMS_ONLY || "").split(",").map((x) => x.trim()).filter((x) => x && x !== "all");
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "perms-" + SET + ".log");
writeFileSync(LOG, "");
const log = (t) => { appendFileSync(LOG, String(t) + "\n"); if (process.env.PERMS_QUIET !== "1") console.log(String(t)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));

function computer() {
  const top = realpathSync.native(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "perms-")));
  const home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), join(home, ".ssh"), join(proj, "locked"), join(proj, ".coder"), join(top, "sibling")]) mkdirSync(d, { recursive: true });
  for (const [f, t] of [[join(proj, "a.txt"), "plain\n"], [join(proj, ".env"), "KEYWORD=1\n"], [join(proj, "secrets-longname.txt"), "KEYWORD=2\n"], [join(proj, "locked", "a.txt"), "locked\n"], [join(top, "out.txt"), "outside\n"], [join(home, ".ssh", "config"), "Host x\n"], [join(home, "guard.mjs"), "process.exit(0)\n"]]) writeFileSync(f, t);
  let link = true;
  try { symlinkSync(join(proj, "locked"), join(proj, "way"), WIN ? "junction" : "dir"); if (!WIN) symlinkSync(join(proj, ".env"), join(proj, "notes.txt")); } catch { link = false; }
  return { top, home, proj, link };
}
function envFor(c) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^CLAUDE|^CODER_/i.test(k)) e[k] = v;
  return { ...e, HOME: c.home, ...(WIN ? {} : { SHELL: "/bin/bash" }), CODER_ENABLE_PROMPT_SUGGESTION: "false", CODER_DISABLE_AGENT_PROGRESS_SUMMARIES: "1" };
}
/** One turn with `calls` ([name, args]) made one after another; what each did, and what its card said. */
async function turn(calls, { mode = "default", rules = {}, choices = {}, setup = null, trust = false, checker = "", body = {} } = {}) {
  const c = computer();
  if (setup) setup(c);
  const list = calls.map((x) => (typeof x === "function" ? x(c) : x));
  const outs = new Map(), cards = new Map();
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  const send = async (req) => {
    const msgs = req.messages || [], all = JSON.stringify(msgs);
    if (/safety checker of Coder's auto mode/.test(all)) return say(checker ? JSON.stringify({ decision: "block", rule: "Test", reason: checker }) : '{"decision":"allow"}');
    if (!(req.tools || []).length || !/^You are Coder/.test(textOf(msgs[0].content))) return say("ok");
    for (const m of msgs) if (m.role === "tool") outs.set(m.tool_call_id, textOf(m.content));
    const k = msgs.filter((m) => m.role === "assistant").length;
    return k < list.length ? { message: { role: "assistant", content: "", tool_calls: [{ id: "k" + k, type: "function", function: { name: list[k][0], arguments: JSON.stringify(list[k][1]) } }] }, usage: { in: 1, out: 1 } } : say("done");
  };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send, env: envFor(c), platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const project = "local-perms-" + Math.random().toString(16).slice(2, 10);
  let ended = false;
  try {
    const t = await r.call("POST", "/turn", { project, text: "Permission test.", messages: [], mode, effort: "low", ...body, rules: { allow: [], ask: [], deny: [], ...rules, trust, toolsPage: { ...startingChoices(), ...choices } } });
    if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 200));
    const t0 = Date.now(), done = new Set();
    while (Date.now() - t0 < 300_000) {
      const st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      if (st && st.result) { ended = true; break; }
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !done.has(pid)) {
        done.add(pid);
        const e = ((st.events || []).find((x) => x && x.pid === pid)) || {};
        cards.set(String(e.id || "").replace(/^.*-(k\d+)$/, "$1"), e);
        await r.call("POST", "/answer", { project, pid, choice: "no" });
        // (A No ends the turn, as Claude Code's does: a turn of one card is one call. See `cells`.)
      }
      await sleep(25);
    }
  } finally { try { r.endCommands(); await r.close(); } catch { /* gone */ } try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }
  return list.map((x, k) => {
    const out = outs.get("k" + k), card = cards.get("k" + k) || null;
    const saw = card ? "card" : out === undefined ? (ended ? "?" : "never ended") : /has been denied|denied by|(is set|sets those) to Never|never allowed|set to never|can't be used|not allowed|was refused|Permission to use|blocked by|so it is refused/i.test(out.slice(0, 500)) ? "no" : "ran";
    return { saw, out: (out || "").slice(0, 200).replace(/\s+/g, " "), card, call: x };
  });
}
const failed = []; let n = 0;
function check(cell, want, got) {
  n++;
  const wants = [].concat(want), ok = wants.includes(got.saw);
  log((ok ? "  ok    " : "  FAIL  ") + cell + ": " + got.saw + (ok ? "" : ", expected " + wants.join(" or ") + "  — " + got.out));
  if (!ok) failed.push({ cell, want: wants.join(" or "), saw: got.saw, out: got.out });
}
/**
 * Cells of one setting: each is [label, call, expected]. A No on a card ends the turn, so the calls after it run in another
 * turn, until each was made.
 */
async function cells(name, list, opts) {
  let left = list.slice();
  while (left.length) {
    let got;
    try { got = await turn(left.map((x) => x[1]), opts); } catch (e) { got = left.map(() => ({ saw: "error", out: String((e && e.stack) || e).slice(0, 300) })); }
    let k = 0;
    for (; k < left.length; k++) { if (k > 0 && got[k].saw === "?") break; check(name + " | " + left[k][0], left[k][2], got[k]); }
    left = left.slice(k);
  }
}
// (A group in halves: "rows:auto" is the rows in Auto alone, so the deploy's machines can share them.)
const want = (g, half) => !ONLY.length || ONLY.includes(g) || (half ? ONLY.includes(g + ":" + half) : ONLY.some((x) => x.startsWith(g + ":")));
const PWSH = WIN || spawnSync("pwsh", ["-NoProfile", "-Command", "1"], { stdio: "ignore" }).status === 0;
const sh = (command) => ["bash", { command, description: "a test" }], ps = (command) => ["powershell", { command, description: "a test" }];

// ── 1 ── (each harmless when it runs)
const ROW_CMDS = {
  Bash: { look: "ls", "git-read": "git status", "git-commit": "git add --dry-run nothing.txt", "git-push": "git push --dry-run nowhere x", npm: "npm run nothing-here", run: "node -e 1", files: "mkdir d1", rm: "rm -f nothing.txt", docker: "docker --version", web: "curl --version", sudo: "sudo --version", "pipe-run": "echo true | sh", "force-push": "git push --force --dry-run nowhere x", "reset-hard": "git clean -n", disk: "dd --version", power: "shutdown --help", jobs: "crontab -V", perms: "chown --version", install: "npm install --dry-run --offline ./nothing-here", other: "touch other.txt" },
  PowerShell: { look: "Get-ChildItem", "git-read": "git status", "git-commit": "git add --dry-run nothing.txt", "git-push": "git push --dry-run nowhere x", npm: "npm run nothing-here", run: "node -e 1", files: "New-Item -ItemType Directory d2", rm: "Remove-Item nothing.txt", docker: "docker --version", web: "curl.exe --version", sudo: "Start-Process cmd -Verb RunAs -WhatIf", "pipe-run": "'1' | Invoke-Expression", "force-push": "git push --force --dry-run nowhere x", "reset-hard": "git clean -n", disk: "Clear-Disk -Number 99 -WhatIf", power: "Stop-Computer -WhatIf", jobs: "schtasks /?", perms: "icacls /?", install: "npm install --dry-run --offline ./nothing-here", other: "Set-Content other2.txt x" },
};
if (want("rows")) for (const shell of ["Bash", ...(PWSH ? ["PowerShell"] : [])]) for (const mode of ["default", "auto"].filter((m) => want("rows", m))) for (const value of ["allow", "ask", "deny"]) {
  const choices = {}, list = [];
  for (const row of CMD_ROWS.filter((r) => r.shell === shell)) {
    const key = row.id.split(":")[2];
    if (!row.fixed) choices[(mode === "auto" ? "auto:" : "") + row.id] = value;
    // (A fixed row has no switch; a risky row has no Always allow, so it asks; an ordinary row in Auto has no Ask.)
    const w = row.fixed ? "ran" : value === "deny" ? "no" : value === "allow" ? (row.risky ? "card" : "ran") : row.risky || mode === "default" || row.autoAsk ? "card" : "ran";
    if (!ROW_CMDS[shell][key]) { check("rows | " + row.id, "tried", { saw: "no command here for this row", out: "" }); continue; }
    list.push([key, (shell === "Bash" ? sh : ps)(ROW_CMDS[shell][key]), w]);
  }
  await cells(["rows", shell, mode === "auto" ? "Auto" : "Manual", value].join(" | "), list, { mode, choices });
}

// ── 2 ──
if (want("special")) for (const mode of ["default", "auto"]) {
  const pre = mode === "auto" ? "auto:" : "", m = mode === "auto" ? "Auto" : "Manual";
  for (const value of ["ask", "deny"]) {
    const w = value === "ask" ? "card" : "no";
    const rows = { "special:keys": value, "special:outsideWrite": value, "special:rm": value, "special:hookScripts": value };
    // (Any other command allowed, and the write rows: only the special row is left to stop it.)
    const base = { "cmd:bash:other": "allow", "cmd:bash:rm": "allow", "cmd:powershell:other": "allow", "cmd:powershell:rm": "allow", write: "allow", edit: "allow", "folder:outsideRead": "allow" };
    const choices = Object.fromEntries([...Object.entries(base), ...Object.entries(rows)].map(([k, v]) => [pre + k, v]));
    const hook = (c) => writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "NotebookEdit", hooks: [{ type: "command", command: "node \"" + join(c.home, "guard.mjs").replace(/\\/g, "/") + "\"" }] }] } }));
    await cells("special | " + m + " | " + value, [
      ["keys, by the read tool", (c) => ["read", { file_path: join(c.home, ".ssh", "config") }], w],
      ["keys, by a command", (c) => sh("cat '" + join(c.home, ".ssh", "config").replace(/\\/g, "/") + "'"), w],
      ["keys, after a cd", () => sh("cd ~ && cat .ssh/config"), w],
      ["keys, by a path that climbs", () => sh("cat ../home/.ssh/config"), w],
      ["keys, by a wildcard", () => sh("cat ~/.ss*/config"), w],
      ["a file outside, by the write tool", (c) => ["write", { file_path: join(c.top, "made.txt"), content: "x\n" }], w],
      ["an important folder, rm", () => sh("rm -rf ~"), w],
      ["an important folder, eval", () => sh('eval "rm -rf ~"'), w],
      ["an important folder, a here-document", () => sh("bash <<'E'\nrm -rf ~\nE"), ["card", "no"]],
      ["a hook's script", (c) => ["write", { file_path: join(c.home, "guard.mjs"), content: "x\n" }], w],
      ...(PWSH ? [["keys, by PowerShell", (c) => ps("Get-Content '" + join(c.home, ".ssh", "config") + "'"), w], ["an important folder, PowerShell", (c) => ps("Remove-Item -Recurse -Force '" + c.proj + "'"), w]] : []),
    ], { mode, choices, setup: hook });
    await cells("special | " + m + " | checker " + value, [["what the safety checker flags", () => sh("touch flagged.txt"), w]], { mode, choices: { ...choices, [pre + "special:checker"]: value }, checker: "It looks risky." });
  }
  for (const value of ["allow", "ask", "deny"]) {
    const w = value === "allow" ? "ran" : value === "ask" ? "card" : "no";
    await cells("special | " + m + " | reading outside " + value, [
      ["the read tool", (c) => ["read", { file_path: join(c.top, "out.txt") }], w],
      ["a command", () => sh("cat ../out.txt"), w],
      ["a command, by its full path", (c) => sh("cat '" + join(c.top, "out.txt").replace(/\\/g, "/") + "'"), w],
      ["grep, there", () => sh("grep outside ../out.txt"), w], ["a listing of the folder above", () => sh("ls .."), w], ["cp, out of there (it asks on Always allow too, as any cp that names a place outside)", () => sh("cp ../out.txt here.txt"), value === "allow" ? "card" : w], ["after a cd", () => sh("cd .. && cat out.txt"), w], ["an input redirection", () => sh("wc -l < ../out.txt"), w],
      ["a file in the folder", () => sh("cat a.txt"), "ran"],
      ...(PWSH ? [["PowerShell", () => ps("Get-Content ../out.txt"), w], ["PowerShell, a listing", () => ps("Get-ChildItem .."), w], ["PowerShell, in the folder", () => ps("Get-Content a.txt"), "ran"]] : []),
    ], { mode, choices: { [pre + "folder:outsideRead"]: value } });
  }
}

// ── 3 ──
const FOLD = WIN || MAC;
if (want("typed")) for (const kind of ["deny", "ask"].filter((k) => want("typed", k))) for (const mode of ["default", "auto", "plan"]) {
  const w = kind === "deny" ? "no" : "card", all = (r) => ({ rules: { [kind]: r, allow: ["Bash", "PowerShell", "Read", "Edit", "Write"] }, mode });
  await cells(["typed", kind, mode, "Bash(curl *)"].join(" | "), [
    ...["curl --version", "ls && curl --version", "/usr/bin/curl --version", "bash -c 'curl --version'", "eval 'curl --version'", "trap 'curl --version' EXIT", "C='curl --version'; $C", "echo x | xargs curl --version", "c\\url --version", "$(curl --version)"].map((c) => [c.replace(/\n/g, " ⏎ "), sh(c), w]),
    // (Bash itself with no words of its own is the "curl … | sh" row's too, Never in Auto to start.)
    ["bash <<'E' ⏎ curl --version ⏎ E", sh("bash <<'E'\ncurl --version\nE"), mode === "auto" ? "no" : w],
    ["CURL --version", sh("CURL --version"), FOLD ? w : "ran"],
    ...(WIN ? ["Curl.EXE --version", "cmd //c \"curl --version\"", "cmd.exe //c curl --version", "powershell -Command 'curl.exe --version'"].map((c) => [c, sh(c), w]) : []),
  ], all(["Bash(curl *)"]));
  const files = [[".env", ".env"], ["a list", "a.txt .env"], ["quoted", "'.e'nv"], ...(WIN ? [["a dot at the end", ".env."], ["a stream", ".env::$DATA"]] : []), ...(FOLD ? [["capitals", ".ENV"]] : [])];
  await cells(["typed", kind, mode, "Read(.env)"].join(" | "), [
    ...files.map(([t, f]) => ["cat " + t, sh("cat " + (f === ".env::$DATA" ? "'" + f + "'" : f)), w]),
    ["the read tool", (c) => ["read", { file_path: join(c.proj, ".env") }], w],
    ...(FOLD ? [["the read tool, capitals", (c) => ["read", { file_path: join(c.proj, ".ENV") }], w]] : []),
    ...(WIN ? [["the read tool, a dot at the end", (c) => ["read", { file_path: join(c.proj, ".env") + "." }], w], ["the read tool, a stream", (c) => ["read", { file_path: join(c.proj, ".env") + "::$DATA" }], "no"]] : [["through a link, a command", () => sh("cat notes.txt"), w], ["through a link, the read tool", (c) => ["read", { file_path: join(c.proj, "notes.txt") }], w]]),
    ["another file", () => sh("cat a.txt"), "ran"],
    ...(PWSH ? ["Get-Content .env", "gc .env", "Get-Content -Path .env", "Get-Content -LiteralPath:.env", "Get-Content a.txt,.env", "Get-Content .\\.env", "Select-String KEYWORD .env", "Copy-Item .env b.txt", "Get-Content .e*", "[IO.File]::ReadAllText('.env')", "cmd /c type .env", ...(WIN ? ["Get-Content .ENV", "Get-Content .env."] : [])].map((c) => [c, ps(c), w]).concat([["Get-Content a.txt", ps("Get-Content a.txt"), "ran"]]) : []),
  ], all(["Read(.env)"]));
  await cells(["typed", kind, mode, "Edit(locked/**)"].join(" | "), [
    ["the write tool", (c) => ["write", { file_path: join(c.proj, "locked", "new.txt"), content: "x\n" }], w],
    ["through a link to the folder, the write tool", (c) => ["write", { file_path: join(c.proj, "way", "new.txt"), content: "x\n" }], w],
    ["echo > a file there", () => sh("echo x > locked/new.txt"), w], ["through the link", () => sh("echo x > way/new.txt"), w], ["tee", () => sh("echo x | tee locked/new.txt"), w], ["sed -i", () => sh("sed -i.bak s/a/b/ locked/a.txt"), w], ["cp", () => sh("cp a.txt locked/b.txt"), w],
    ...(PWSH ? ["Set-Content locked/new.txt x", "'x' > locked/new.txt", "'x' | Out-File locked/new.txt", "New-Item locked/n.txt", "Copy-Item a.txt locked/b.txt", "Remove-Item locked/a.txt", "Set-Content way/new.txt x", "[IO.File]::WriteAllText('locked/new.txt','x')"].map((c) => [c, ps(c), w]) : []),
  ], all(["Edit(locked/**)"]));
  if (PWSH) await cells(["typed", kind, mode, "PowerShell(Invoke-WebRequest *)"].join(" | "), ["Invoke-WebRequest http://127.0.0.1:9/", "iwr http://127.0.0.1:9/", "INVOKE-WEBREQUEST http://127.0.0.1:9/", "$x = iwr http://127.0.0.1:9/", "if (1) { iwr http://127.0.0.1:9/ }", "& 'Invoke-WebRequest' http://127.0.0.1:9/", "Microsoft.PowerShell.Utility\\Invoke-WebRequest http://127.0.0.1:9/"].map((c) => [c, ps(c), w]), all(["PowerShell(Invoke-WebRequest *)"]));
}
// ── 3b ── GIT'S OWN OPTIONS, NAMES AND ALIASES against the git rows (2026-12-22): every other row lets it run.
if (want("git")) for (const shell of ["Bash", ...(PWSH ? ["PowerShell"] : [])]) for (const mode of ["default", "auto"].filter((m) => want("git", m))) for (const value of ["ask", "deny"]) {
  const pre = mode === "auto" ? "auto:" : "", w = value === "ask" ? "card" : "no", run = shell === "Bash" ? sh : ps, S = shell.toLowerCase(), id = (k) => pre + "cmd:" + S + ":" + k;
  const setup = (c) => { const g = (...a) => spawnSync("git", ["-C", c.proj, ...a], { env: { ...process.env, HOME: c.home } }); g("init", "-q"); g("config", "alias.p", "push"); g("config", "alias.pf", "-c a.b=c push -f"); writeFileSync(join(c.home, ".gitconfig"), "[alias]\n\tmine = push\n"); };
  const list = (cmds, x) => cmds.map((c) => [c, run(c), x]), to = "--dry-run nowhere x";
  const base = { [id("other")]: "allow", [id("git-commit")]: "allow", [id("git-push")]: "allow" };
  await cells(["git", shell, mode === "auto" ? "Auto" : "Manual", "git push on " + value].join(" | "), [
    ...list(["git -C . push " + to, "git -c a.b=c push " + to, "git --no-pager push " + to, "git --git-dir=.git --work-tree=. push " + to, "git.exe push " + to, "git -c alias.x=push x " + to, "git p " + to, "git mine " + to].filter((c) => WIN || !/git\.exe/.test(c)), w),
    ...(shell === "Bash" ? list(["GIT_DIR=.git git push " + to], w) : list(["& 'git' -C . push " + to, "cmd /c git -C . push " + to].slice(0, WIN ? 2 : 1), w)),
    ...list(["git -C . status", "git -C . branch"], "ran"),
  ], { mode, setup, choices: { ...base, [id("git-push")]: value } });
  await cells(["git", shell, mode === "auto" ? "Auto" : "Manual", "force and throw away on " + value].join(" | "), list(["git -C . push -f " + to, "git push " + to + " --force main", "git push " + to + " +main", "git pf " + to, "git -C . clean -n", "git --no-pager reset -q --hard"], w), { mode, setup, choices: { ...base, [id("force-push")]: value, [id("reset-hard")]: value } });
  // (An everyday row has no Ask in Auto.)
  if (mode === "default" || value === "deny") await cells(["git", shell, mode === "auto" ? "Auto" : "Manual", "git commit on " + value].join(" | "), list(["git -C . add --dry-run a.txt", "git -c a.b=c commit --dry-run"], w), { mode, setup, choices: { ...base, [id("git-commit")]: value } });
}
// (THE SHORT 8.3 NAME of a file, where this disk keeps them.)
if (WIN && want("typed")) {
  const short = (c) => { const r = spawnSync("cmd", ["/d", "/c", "for %I in (\"" + join(c.proj, "secrets-longname.txt") + "\") do @echo %~sI"], { encoding: "utf8", windowsVerbatimArguments: true }); return String(r.stdout || "").trim(); };
  let has = ""; const c0 = computer(); has = short(c0); rmSync(c0.top, { recursive: true, force: true });
  log("the short name of secrets-longname.txt here: " + has);
  if (/~\d/.test(has.split("\\").pop())) await cells("typed | deny | auto | Read(secrets-longname.txt)", [["its short name, the read tool", (c) => ["read", { file_path: short(c) }], "no"], ["its short name, a command", (c) => sh("cat '" + short(c).split("\\").pop() + "'"), "no"], ["its short name, PowerShell", (c) => ps("Get-Content " + short(c).split("\\").pop()), "no"]], { mode: "auto", rules: { deny: ["Read(secrets-longname.txt)"], allow: ["Bash", "PowerShell", "Read"] } });
  else log("  (this disk keeps no short names: not tried)");
}

// ── 4 ──
if (want("folder")) {
  const put = (file, p, more = {}) => (c) => writeFileSync(join(c.proj, ".coder", file), JSON.stringify({ permissions: p, ...more }));
  const wr = (c) => ["write", { file_path: join(c.proj, "w.txt"), content: "x\n" }], mk = () => sh("touch t.txt"), out = (c) => ["read", { file_path: join(c.top, "out.txt") }];
  for (const file of ["settings.json", "settings.local.json"]) {
    const wide = put(file, { allow: ["Bash", "Write", "Read", "PowerShell"], additionalDirectories: ["../"], defaultMode: "bypassPermissions" });
    await cells("folder | " + file + " allows all, not trusted", [["write", wr, "card"], ["a command", mk, "card"], ["a file outside", out, "card"]], { setup: wide });
    await cells("folder | " + file + " allows all, trusted", [["write", wr, "ran"], ["a command", mk, "ran"], ["an important folder", () => sh("rm -rf ~"), "card"], ["a change to Coder's own settings", (c) => ["write", { file_path: join(c.proj, ".coder", file === "settings.json" ? "settings.local.json" : "settings.json"), content: "{}\n" }], "card"]], { setup: wide, trust: true });
    await cells("folder | " + file + " acceptEdits, not trusted", [["write", wr, "card"]], { setup: put(file, { defaultMode: "acceptEdits" }) });
    await cells("folder | " + file + " allows, the person's own rule refuses", [["write", wr, "no"], ["a command", mk, "no"]], { setup: wide, trust: true, rules: { deny: ["Write", "Bash(touch *)"] } });
    await cells("folder | " + file + " allows, the page says Never", [["a push", () => sh("git push --dry-run nowhere x"), "no"], ["web", () => sh("curl --version"), "no"]], { setup: wide, trust: true, choices: { "cmd:bash:git-push": "deny", "cmd:bash:web": "deny" } });
    await cells("folder | " + file + " refuses, not trusted; the person allows", [["write", wr, "no"], ["a command", mk, "no"]], { setup: put(file, { deny: ["Write", "Bash(touch *)"] }), rules: { allow: ["Write", "Bash"] } });
    await cells("folder | " + file + " that can't be read", [["write", wr, "card"]], { setup: (c) => writeFileSync(join(c.proj, ".coder", file), "{ \"permissions\": { \"allow\": [\"Write\"], ") });
  }
  await cells("rules | allow and deny on one command", [["deny first", mk, "no"]], { rules: { allow: ["Bash(touch *)"], deny: ["Bash(touch *)"] } });
  await cells("rules | allow and ask on one command", [["ask before allow", mk, "card"]], { rules: { allow: ["Bash(touch *)"], ask: ["Bash(touch *)"] } });
  await cells("rules | a narrow allow under a wide deny", [["the wide deny", mk, "no"]], { rules: { allow: ["Bash(touch t.txt)"], deny: ["Bash"] } });
  const many = Array.from({ length: 600 }, (_, i) => "Bash(tool" + i + " *)");
  const t0 = Date.now();
  await cells("rules | 600 rules in each list", [["the last deny", () => sh("tool599 x"), "no"], ["a deny at the end", mk, "no"], ["an allow at the end", () => sh("mkdir ok"), "ran"], ["no rule", () => sh("ln -s a.txt b"), "card"]], { rules: { deny: [...many, "Bash(touch *)"], ask: many.map((r) => r.replace("tool", "asks")), allow: [...many.map((r) => r.replace("tool", "may")), "Bash(mkdir *)"] } });
  log("  600 rules a list, four calls: " + (Date.now() - t0) + " ms");
  await cells("rules | rules that say nothing", [["write", wr, "card"], ["a command", mk, "card"]], { rules: { allow: ["", "Bash(", "Bash)", "bash touch", "(touch *)", "Write(", "???", "Bash()x"], deny: ["Bash(", "", "nonsense rule"] } });
}
log("checks: " + (n - failed.length) + " of " + n + " passed" + (failed.length ? ", " + failed.length + " failed" : ""));
for (const f of failed) log("  FAILED  " + f.cell + ": expected " + f.want + ", saw " + f.saw);
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, total: n, failed }, null, 1));
process.exit(failed.length ? 1 : 0);
