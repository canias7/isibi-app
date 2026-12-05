// THE PERSON'S OWN SETTINGS REACH CODER'S SWITCHES IN A LOCAL CHAT (2026-12-05). Before, a switch for commands worked only
// from the project's .claude/settings.json; the same line in the person's environment or in ~/.claude/settings.json did
// nothing and said nothing. The reference app's docs:
//   env-vars.md "Set variables in your shell": "Set the variable before launching"; "Set variables in settings files": "Add
//     variables under the `env` key in a `settings.json` file … `~/.claude/settings.json`: You, in every project".
//   settings.md "Settings precedence": "3. Project local settings … 4. Shared project settings … 5. User settings"; "An `env`
//     block inside a settings file is an ordinary key and follows the levels above".
//   settings-reference.md "How `env` values interact with your shell": "When the Claude Desktop app … starts the session, the
//     launch environment it builds takes precedence instead. Claude Code ignores an `env` value from a settings file for a
//     variable that environment already sets."
// Tried with the REAL local runner (coder-local.mjs makeLocalRunner) and a scripted model; no model is called.
//
// OS1 each switch from each of the three places: the environment the chat started with, ~/.claude/settings.json, the project
// OS2 the order: started-with, project local, shared project, the person's own file
// OS3 both names: the reference app's and Coder's own (Coder's first where both are set in one place)
// OS4 the settings keys from the person's own file (bashOutputMaxChars, respondToBashCommands), and the key over the variable
// OS5 the rest of the command switches from the person's own places: background off, the folder carry-over, the env file,
//     the command wrapper, the PowerShell switch
// OS6 a value that is refused or out of range is said once in the chat, with where it was set
// OS7 a command never gets an empty $TMPDIR; the person's temp folder override; the app's process number
// OS8 the PowerShell tool's text in a local chat has no "30 minutes, max 2 hours"; the Tools page tip says where the switch goes
// OS9 the background default's own variable
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { personOwn, switchProblems, localTmpdirFor, bashTimeouts, coderMarks, pidMarks, REPO_OWN_ENV, OWN_NOT_PERSON } from "../container/server.mjs";
import { localTool } from "../container/coder-agent.mjs";
import { psDescription } from "../container/coder-ps.mjs";
import { TOOL_ROWS } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "os1205-" + n + "-")));

/** A computer: a home and a project, each with the settings files given (whole files, not only `env`). */
function computer({ user = null, shared = null, local = null } = {}) {
  const home = tmp("home"), proj = tmp("proj");
  mkdirSync(join(home, ".claude")); mkdirSync(join(proj, ".claude")); mkdirSync(join(proj, "sub"));
  if (user) writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify(user));
  if (shared) writeFileSync(join(proj, ".claude", "settings.json"), JSON.stringify(shared));
  if (local) writeFileSync(join(proj, ".claude", "settings.local.json"), JSON.stringify(local));
  return { home, proj };
}
let N = 0;
/** One runner on that computer; `turn(cmds)` sends a message whose scripted model runs each bash command in turn. */
async function runner(c, env = {}) {
  const sent = [];
  let steps = [], i = 0;
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); if (!Array.isArray(req.tools) || !req.tools.length) return say("ok"); sent.push(req); return steps[Math.min(i++, steps.length - 1)]; };
  // (A clean environment, as a desktop app's: nothing of the machine the tests run on but its PATH.)
  const r = await makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", TMPDIR: tmpdir(), CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env }, platform: "linux" });
  const project = "local-os" + (++N);
  const turn = async (cmds = []) => {
    const from = sent.length;
    steps = [...cmds.map((command, k) => callTool("bash", typeof command === "string" ? { command } : command, "c" + from + "-" + k)), say("Done.")]; i = 0;
    const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [], trust: true }, mode: "bypassPermissions", allowBypass: true, project, text: "go" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 2400 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(25); }
    assert.ok(st && st.result, "the turn ended");
    const results = {};
    for (const req of sent.slice(from)) for (const m of req.messages || []) if (m.role === "tool") results[m.tool_call_id] = String(m.content);
    const first = sent[from] || { tools: [] };
    const bash = (first.tools || []).find((x) => x.function.name === "bash");
    return {
      out: cmds.map((_, k) => results["c" + from + "-" + k] || ""),
      tools: (first.tools || []).map((x) => x.function.name),
      bash: bash ? bash.function : { description: "", parameters: { properties: {} } },
      notes: ((st && st.events) || []).filter((e) => e.type === "note").map((e) => String(e.text)),
    };
  };
  return { turn, close: async () => { try { r.endCommands?.(); } catch { /* none */ } try { await r.close?.(); } catch { /* closed */ } } };
}
/** One message on a fresh runner. */
async function once(c, env, cmds) { const r = await runner(c, env); try { return await r.turn(cmds); } finally { await r.close(); } }
const tmo = (x) => (/`timeout` in milliseconds: (\d+) by default, at most (\d+)/.exec(x.bash.description) || []).slice(1).join("/");

test("OS1 the command timeout from each of the three places: the environment, ~/.claude/settings.json, the project", async () => {
  assert.equal(tmo(await once(computer(), {}, [])), "120000/600000", "nothing set: the usual");
  assert.equal(tmo(await once(computer(), { BASH_DEFAULT_TIMEOUT_MS: "300000" }, [])), "300000/600000", "the environment the chat started with (ignored before)");
  assert.equal(tmo(await once(computer({ user: { env: { BASH_DEFAULT_TIMEOUT_MS: "300000", BASH_MAX_TIMEOUT_MS: "900000" } } }), {}, [])), "300000/900000", "the person's own file (ignored before)");
  assert.equal(tmo(await once(computer({ shared: { env: { BASH_DEFAULT_TIMEOUT_MS: "300000" } } }), {}, [])), "300000/600000", "the project's file, as before");
  // (And it is the real limit, not only the text: a 1-second default moves a 3-second command to the background.)
  const moved = await once(computer({ user: { env: { BASH_DEFAULT_TIMEOUT_MS: "1000" } } }), {}, ["node -e \"setTimeout(()=>{},3000)\""]);
  assert.match(moved.out[0], /did not complete within its 1s timeout and was moved to the background/);
});

test("OS2 the order: what the chat started with, then project local, then shared project, then the person's own file", async () => {
  const all = { user: { env: { BASH_DEFAULT_TIMEOUT_MS: "200000" } }, shared: { env: { BASH_DEFAULT_TIMEOUT_MS: "300000" } }, local: { env: { BASH_DEFAULT_TIMEOUT_MS: "400000" } } };
  assert.equal(tmo(await once(computer(all), { BASH_DEFAULT_TIMEOUT_MS: "500000" }, [])), "500000/600000", "started-with wins over every file");
  assert.equal(tmo(await once(computer(all), {}, [])), "400000/600000", "project local over shared and the person's own");
  assert.equal(tmo(await once(computer({ user: all.user, shared: all.shared }), {}, [])), "300000/600000", "shared project over the person's own");
  assert.equal(tmo(await once(computer({ user: all.user }), {}, [])), "200000/600000", "the person's own when nothing else sets it");
  // (The rule itself.)
  const own = personOwn({ env: { BASH_DEFAULT_TIMEOUT_MS: "5", BASH_MAX_TIMEOUT_MS: "6", FROM_FILE_AT_START: "x" }, launch: new Set(["BASH_DEFAULT_TIMEOUT_MS"]), settings: { env: { BASH_DEFAULT_TIMEOUT_MS: "7" } } });
  assert.equal(own.launch.BASH_DEFAULT_TIMEOUT_MS, "5");
  assert.equal(own.user.BASH_DEFAULT_TIMEOUT_MS, "7");
  assert.equal(own.user.BASH_MAX_TIMEOUT_MS, "6", "a name the runner took from the file at its start counts as the file's, not as started-with");
  assert.equal(own.launch.BASH_MAX_TIMEOUT_MS, undefined);
});

test("OS3 both names work in the person's own places: the reference app's and Coder's own", async () => {
  const c1 = computer();
  const ref = await once(c1, { CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR: "1" }, ["cd sub && pwd", "pwd"]);
  assert.match(ref.out[0], /\/sub/); assert.doesNotMatch(ref.out[1], /\/sub/, "the reference name, in the environment: a cd lasts one command");
  const c2 = computer({ user: { env: { CODER_BASH_MAINTAIN_PROJECT_WORKING_DIR: "1" } } });
  const own = await once(c2, {}, ["cd sub && pwd", "pwd"]);
  assert.doesNotMatch(own.out[1], /\/sub/, "Coder's own name, in the person's file");
  const plain = await once(computer(), {}, ["cd sub && pwd", "pwd"]);
  assert.match(plain.out[1], /\/sub/, "unset: the cd carries over");
  const p = personOwn({ env: { CODER_SHELL_PREFIX: "/a", CLAUDE_CODE_SHELL_PREFIX: "/b" }, settings: { env: { CLAUDE_CODE_SHELL_PREFIX: "/c" } } });
  assert.equal(p.launch.CODER_SHELL_PREFIX, "/a", "Coder's own name first where both are set in one place");
  assert.equal(p.names.CODER_SHELL_PREFIX, "CODER_SHELL_PREFIX");
  assert.equal(p.user.CODER_SHELL_PREFIX, "/c"); assert.equal(p.userNames.CODER_SHELL_PREFIX, "CLAUDE_CODE_SHELL_PREFIX");
  // (Every command switch of the project's table has its two names here; the memory and instruction switches not yet.)
  const every = personOwn({ env: Object.fromEntries(Object.keys(REPO_OWN_ENV).map((k) => [k, "1"])) });
  for (const [cc, c] of Object.entries(REPO_OWN_ENV)) assert.equal(every.launch[c], OWN_NOT_PERSON.includes(c) ? undefined : "1", cc);
  assert.equal(personOwn({ env: { BASH_DEFAULT_TIMEOUT_MS: "" } }).launch.BASH_DEFAULT_TIMEOUT_MS, undefined, "an empty value is not set");
});

test("OS4 the person's own file's keys: bashOutputMaxChars and respondToBashCommands; the project's key over theirs", async () => {
  const mine = await once(computer({ user: { bashOutputMaxChars: 50000 } }), {}, []);
  assert.match(mine.bash.description, /Output past 50,000 characters/);
  const both = await once(computer({ user: { bashOutputMaxChars: 50000 }, shared: { bashOutputMaxChars: 60000 } }), {}, []);
  assert.match(both.bash.description, /Output past 60,000 characters/, "the project's file is the higher level");
  const p = personOwn({ settings: { bashOutputMaxChars: 50000, respondToBashCommands: false, defaultShell: "powershell" } });
  assert.deepEqual(p.user, { CODER_BASH_OUTPUT_MAX_CHARS: "50000", CODER_DEFAULT_SHELL: "powershell", CODER_RESPOND_TO_BASH_COMMANDS: "false" });
  assert.equal(p.userNames.CODER_BASH_OUTPUT_MAX_CHARS, "bashOutputMaxChars");
});

test("OS5 the other command switches from the person's own places", async () => {
  // Background commands off, from the person's file.
  const noBg = await once(computer({ user: { env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" } } }), {}, []);
  assert.equal("run_in_background" in noBg.bash.parameters.properties, false);
  assert.equal("run_in_background" in (await once(computer(), {}, [])).bash.parameters.properties, true);
  // The env file, named in the person's file: its exports are in every command.
  const c = computer();
  writeFileSync(join(c.home, "my-env.sh"), "export OS_FROM_ENV_FILE=yes\n");
  writeFileSync(join(c.home, ".claude", "settings.json"), JSON.stringify({ env: { CLAUDE_ENV_FILE: join(c.home, "my-env.sh") } }));
  assert.match((await once(c, {}, ["echo got=[$OS_FROM_ENV_FILE]"])).out[0], /got=\[yes\]/);
  // The command wrapper, from the environment: it sees each command.
  const w = computer(), log = join(w.home, "wrapped.log"), wrap = join(w.home, "wrap.sh");
  writeFileSync(wrap, "#!/bin/bash\necho ran >> " + JSON.stringify(log) + "\nexec bash -c \"$1\"\n"); chmodSync(wrap, 0o755);
  const wr = await once(w, { CLAUDE_CODE_SHELL_PREFIX: wrap }, ["echo wrapped-ok"]);
  assert.match(wr.out[0], /wrapped-ok/); assert.ok(existsSync(log) && /ran/.test(readFileSync(log, "utf8")), "the wrapper ran the command");
  // The PowerShell switch, from the environment and from the person's file: read now (the tool is there on a machine with
  // PowerShell, and the chat says so on one without).
  for (const [cc, env] of [[computer(), { CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" }], [computer({ user: { env: { CODER_USE_POWERSHELL_TOOL: "1" } } }), {}]]) {
    const ps = await once(cc, env, []);
    assert.ok(ps.tools.includes("powershell") || ps.notes.some((n) => /PowerShell/.test(n)), "the switch was read: " + JSON.stringify(ps.notes));
  }
  const off = await once(computer(), {}, []);
  assert.ok(!off.tools.includes("powershell") && !off.notes.some((n) => /PowerShell/.test(n)), "unset: no PowerShell tool and no note");
});

test("OS6 a value that is refused or out of range is said once in the chat, with where it was set", async () => {
  const c = computer({ user: { env: { BASH_DEFAULT_TIMEOUT_MS: "soon" }, bashOutputMaxChars: 999999 }, shared: { env: { CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR: "maybe" } } });
  const r = await runner(c, { BASH_MAX_TIMEOUT_MS: "99999999" });
  try {
    const a = await r.turn([]);
    assert.equal(tmo(a), "120000/2400000");
    assert.ok(a.notes.some((n) => /^BASH_DEFAULT_TIMEOUT_MS is set to "soon" in your ~\/\.claude\/settings\.json, which is not a number of milliseconds above 0, so it is ignored/.test(n)), JSON.stringify(a.notes));
    assert.ok(a.notes.some((n) => /^BASH_MAX_TIMEOUT_MS is set to "99999999" in your computer's environment, which is more than the 40 minutes/.test(n)), JSON.stringify(a.notes));
    assert.ok(a.notes.some((n) => /^bashOutputMaxChars is set to "999999" in your ~\/\.claude\/settings\.json, which is outside 4,000 to 128,000, so 128,000 is used\./.test(n)), JSON.stringify(a.notes));
    assert.ok(a.notes.some((n) => /^CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR is set to "maybe" in this project's \.claude\/settings\.json, which is neither on/.test(n)), JSON.stringify(a.notes));
    assert.match(a.bash.description, /Output past 128,000 characters/);
    // (Once: the next message of the chat does not say them again.)
    const b = await r.turn([]);
    assert.deepEqual(b.notes.filter((n) => / is set to /.test(n)), [], "said once for the chat, not with every message");
    assert.equal(tmo(b), "120000/2400000", "and the values in use stay the same");
  } finally { await r.close(); }
  // (Values that are fine say nothing.)
  const fine = await once(computer({ user: { env: { BASH_DEFAULT_TIMEOUT_MS: "300000" }, bashOutputMaxChars: 50000 } }), { BASH_MAX_OUTPUT_LENGTH: "40000" }, []);
  assert.deepEqual(fine.notes.filter((n) => / is set to /.test(n)), []);
  // The rule itself, with the rest of the checks.
  const p = (raw, o) => switchProblems(raw, { platform: "linux", ...o }).map((x) => x.name + ": " + x.said);
  assert.deepEqual(p({ BASH_DEFAULT_TIMEOUT_MS: "300000", BASH_MAX_OUTPUT_LENGTH: "150000", CODER_USE_POWERSHELL_TOOL: "0", CODER_TOOL_MEMORY_LIMIT: "off" }), []);
  assert.match(p({ BASH_DEFAULT_TIMEOUT_MS: "5" })[0], /under 1 second, so 1000/);
  assert.match(p({ BASH_MAX_OUTPUT_LENGTH: "999999" })[0], /over the most, so 150,000 is used/);
  assert.deepEqual(p({ BASH_MAX_OUTPUT_LENGTH: "x", CODER_BASH_OUTPUT_MAX_CHARS: "50000" }), [], "with the key set the variable is not read at all");
  assert.match(p({ CODER_DEFAULT_SHELL: "fish" })[0], /neither bash nor powershell/);
  assert.match(p({ CODER_SHELL_PREFIX: "a\nb" })[0], /more than one line/);
  assert.match(p({ CODER_TOOL_MEMORY_LIMIT: "lots" })[0], /not a size such as 4G/);
  assert.match(p({ CODER_TOOL_MEMORY_LIMIT: "4G" }, { platform: "darwin" })[0], /works on Linux only/);
  assert.match(p({ CODER_TOOL_MEMORY_LIMIT: "4G" }, { memWhy: "EACCES" })[0], /could not be set up on this computer \(EACCES\)/);
  assert.match(p({ CODER_TMPDIR: "relative/x" })[0], /not the full path of a folder that exists/);
  assert.match(p({ BASH_DEFAULT_BACKGROUND_TIMEOUT_MS: "-1" })[0], /not a number of milliseconds above 0/);
});

test("OS7 a command never gets an empty $TMPDIR; the person's own temp folder; the app's process number", async () => {
  const show = ["echo \"TMPDIR=[$TMPDIR] CLAUDE_PID=[$CLAUDE_PID] OWN=[$GOFARTHER_CODER_PID]\""];
  // The shell has none: the system's temp folder, never empty (it was empty before).
  const none = await once(computer(), { TMPDIR: "" }, show);
  assert.match(none.out[0], new RegExp("TMPDIR=\\[" + tmpdir().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\]"));
  assert.match(none.out[0], new RegExp("CLAUDE_PID=\\[" + process.pid + "\\] OWN=\\[" + process.pid + "\\]"), "the runner's own process number, under both names");
  // The shell has one: inherited as it is.
  const mineDir = tmp("mytmp");
  assert.match((await once(computer(), { TMPDIR: mineDir }, show)).out[0], new RegExp("TMPDIR=\\[" + mineDir + "\\]"));
  // The person's override, from their file and from the environment; only when the shell has none.
  const over = tmp("override");
  assert.match((await once(computer({ user: { env: { CLAUDE_CODE_TMPDIR: over } } }), { TMPDIR: "" }, show)).out[0], new RegExp("TMPDIR=\\[" + over + "\\]"));
  assert.match((await once(computer(), { TMPDIR: "", CODER_TMPDIR: over }, show)).out[0], new RegExp("TMPDIR=\\[" + over + "\\]"));
  assert.match((await once(computer({ user: { env: { CLAUDE_CODE_TMPDIR: over } } }), { TMPDIR: mineDir }, show)).out[0], new RegExp("TMPDIR=\\[" + mineDir + "\\]"));
  // A project's file may not move it (the reference app: "Ignored in project and local settings").
  const proj = await once(computer({ shared: { env: { CLAUDE_CODE_TMPDIR: over, TMPDIR: over } } }), { TMPDIR: "" }, show);
  assert.doesNotMatch(proj.out[0], new RegExp(over));
  assert.equal(localTmpdirFor({ TMPDIR: "/x" }, "/y"), "");
  assert.equal(localTmpdirFor({}, "", { sys: "/sys-tmp" }), "/sys-tmp");
  assert.equal(localTmpdirFor({}, "/nope/missing", { sys: "/sys-tmp" }), "/sys-tmp", "an override that is no folder is passed over");
  // (The marks: only a local chat has the process number.)
  assert.equal("CLAUDE_PID" in coderMarks("p1", "", "", { local: true }), false, "the chat's marks are as they were");
  assert.deepEqual(pidMarks(42), { GOFARTHER_CODER_PID: "42", CLAUDE_PID: "42" });
  assert.deepEqual(pidMarks(0), {});
});

test("OS8 the PowerShell tool's text in a local chat; the Tools page tip", () => {
  const ps = { type: "function", function: { name: "powershell", description: psDescription({}), parameters: { type: "object", properties: {} } } };
  assert.match(ps.function.description, /30 minutes, max 7200000ms \/ 2 hours\); at that limit it is stopped/, "the cloud's words, as before");
  const local = localTool(ps).function.description;
  assert.doesNotMatch(local, /30 minutes|2 hours|at that limit it is stopped/);
  assert.match(local, /On the owner's computer a background command has no time limit, and the timeout is not used with `run_in_background`\./);
  // (With the environment's own limits in the text, too.)
  assert.doesNotMatch(localTool({ ...ps, function: { ...ps.function, description: psDescription({ bgDefaultMs: 3_600_000, bgMaxMs: 10_800_000 }) } }).function.description, /at that limit it is stopped/);
  const row = TOOL_ROWS.find((r) => r.id === "powershell");
  assert.match(row.note, /CODER_USE_POWERSHELL_TOOL=1/);
  assert.match(row.note, /on your computer: in its environment, or in the env block of your own settings file or the project's/);
  assert.doesNotMatch(row.note + row.tip, /claude|anthropic/i, "nothing of the reference app in what the page shows");
});

test("OS9 the background default's own variable lengthens the background default only", () => {
  assert.equal(bashTimeouts({}).bgDefaultMs, 1_800_000);
  const t = bashTimeouts({ BASH_DEFAULT_BACKGROUND_TIMEOUT_MS: "3600000" });
  assert.equal(t.bgDefaultMs, 3_600_000); assert.equal(t.defaultMs, 120_000, "the foreground default is left alone");
  assert.equal(bashTimeouts({ BASH_DEFAULT_BACKGROUND_TIMEOUT_MS: "1000" }).bgDefaultMs, 1_800_000, "never shorter");
  assert.equal(bashTimeouts({ BASH_DEFAULT_BACKGROUND_TIMEOUT_MS: "99999999" }).bgDefaultMs, 7_200_000, "within the longest a background command may run");
  assert.equal(REPO_OWN_ENV.BASH_DEFAULT_BACKGROUND_TIMEOUT_MS, "BASH_DEFAULT_BACKGROUND_TIMEOUT_MS");
});
