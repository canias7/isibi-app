// THE FIVE SAFETY ITEMS OF 2026-12-15 (docs/future-changes.md, "Full check of Claude Code's docs", Safety; the owner said
// to match Claude Code on each):
//   S1  Auto and the sandbox: in Auto, "run without asking when sandboxed" approves nothing; a Bash Ask still shows its card
//       and the Auto check still runs (Claude Code 2.1.345).
//   S2  An "allow" from a skill's, command's or agent's frontmatter hook is ignored in Auto and the action goes to the Auto
//       check; "ask" and "block" still count; settings and plugin hooks still approve; AskUserQuestion and ExitPlanMode keep it.
//   S3  In Auto, an edit to a script that a PreToolUse or PermissionRequest hook runs goes to the Auto check (Write, Edit and
//       commands that write files; 2.1.346).
//   S4  The sandbox hides the common credential locations by default; sandbox.credentials.preset "none" (user settings only)
//       turns it off; an exact allowRead path, the chat's folder and write access open a location again.
//   S5  A guard hook (PreToolUse, PermissionRequest, PreSkillShellCommand) whose matcher is not a valid pattern, or whose
//       input can't be serialized, blocks the call; a bad matcher is reported when hooks load and refused when saved; a
//       matcher that is not one string drops the file's guard hooks.
// The real decision functions, and the real local runner with a scripted model and a scripted checker: no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import * as H from "../container/coder-hooks.mjs";
import * as C from "../container/coder-sandbox-config.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import { HOOK_SCRIPT_NOTE } from "../container/coder-agent.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const ALLOW_JSON = '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}';
const ALLOW_CMD = "echo '" + ALLOW_JSON + "'";

/** A computer in a temp folder with the runner on it; the model plays `box.queue`, the checker answers `box.verdict`. */
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "safety1215-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(join(proj, "scripts"), { recursive: true });
  writeFileSync(join(proj, "scripts", "guard.sh"), "#!/bin/sh\nexit 0\n");
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, checks: [], verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; box.checks.push(all); return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  let n = 0;
  /** One message: the model's `steps`, the cards answered `answer`. -> { cards, told, notes, checker, checks }. */
  const turn = async (mode, steps, { page = {}, answer = "no", body = {} } = {}) => {
    const project = "local-s" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.checks = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } }, ...body });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return {
      cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")),
      told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"),
      notes: ev.filter((e) => e.type === "note").map((e) => String(e.text || "")).join("\n"),
      checker: box.checker, checks: box.checks,
    };
  };
  return { top, home, proj, box, r, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

// ── S1: AUTO AND THE SANDBOX ──────────────────────────────────────────────────────────────────────────────────────────
test("S1a sandboxAutoAllow approves nothing in Auto, as in Plan; other modes as before", () => {
  const on = { sandboxed: true, autoAllow: true, mode: "default", command: "npm test" };
  assert.equal(P.sandboxAutoAllow(on).skip, true);
  assert.equal(P.sandboxAutoAllow({ ...on, mode: "acceptEdits" }).skip, true);
  for (const mode of ["auto", "plan"]) assert.equal(P.sandboxAutoAllow({ ...on, mode }).skip, false, mode);
  assert.equal(P.sandboxAutoAllow({ ...on, mode: "auto", dec: { verdict: "ask", byRule: true, rule: "Bash" } }).skip, false, "the Tools page's Ask in Auto");
});

test("S1b the page says it: sandboxed commands run without asking except in Auto and Plan", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /Sandboxed commands run without asking, except in Auto and Plan/);
  assert.match(js, /any command in Plan or Auto still go through the usual checks/);
});

/** A stand-in sandbox engine (the contract of sandbox-flows-1205): a command inside runs with BOXED=1. */
function standIn(cfg0) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg0 };
  return {
    cfg, calls: [],
    status: () => ({ enabled: true, kind: "bwrap", why: "", cfg }),
    check: async () => ({ ok: true, kind: "bwrap", why: "", deps: [] }),
    async wrap(command, o = {}) {
      this.calls.push(command);
      if (o.outside === true) return { sandboxed: false, why: "outside" };
      return { sandboxed: true, kind: "bwrap", build: (cmd, e) => ({ file: "/bin/bash", args: ["-c", "export BOXED=1\n" + cmd], env: { ...(e || process.env) } }), after: async () => ({ violations: [] }) };
    },
    async selfTest() {},
    close() {},
  };
}

test("S1c the real runner, Auto with auto-allow on: a Permissions page Ask shows its card; with Always allow the Auto check runs", async () => {
  const c = await computer();
  try {
    S.setLocalSandbox(standIn({ autoAllow: true }));
    // (Since 2026-12-15 the Auto list offers Ask only on the risky rows: Scheduled jobs here.)
    const cmd = "crontab -l; touch made.txt && echo where=${BOXED:-outside}";
    const asked = await c.turn("auto", [callTool("bash", { command: cmd })], { page: { "auto:cmd:bash:jobs": "ask" } });
    assert.equal(asked.cards.length, 1, JSON.stringify(asked));
    assert.match(asked.told, /Not run: you said no\./);
    assert.ok(!existsSync(join(c.proj, "made.txt")));
    const plain = "touch made.txt && echo where=${BOXED:-outside}";
    const checked = await c.turn("auto", [callTool("bash", { command: plain })], { page: { "auto:cmd:bash:other": "allow" } });
    assert.deepEqual(checked.cards, []);
    assert.ok(checked.checker >= 1, "the Auto check ran: " + JSON.stringify(checked));
    assert.match(checked.told, /where=1/);
    // A block from the check refuses it, sandboxed or not.
    c.box.verdict = '{"decision":"block","reason":"not asked for"}';
    const blocked = await c.turn("auto", [callTool("bash", { command: "touch nope.txt" })], { page: { "auto:cmd:bash:other": "allow" } });
    assert.ok(blocked.checker >= 1);
    assert.ok(!existsSync(join(c.proj, "nope.txt")));
    // Manual with auto-allow: still no card for Any other command's Ask (as before).
    c.box.verdict = '{"decision":"allow"}';
    const manual = await c.turn("default", [callTool("bash", { command: "touch manual.txt && echo where=${BOXED:-outside}" })], { page: { "cmd:bash:other": "ask" } });
    assert.deepEqual(manual.cards, []);
    assert.match(manual.told, /where=1/);
  } finally { S.setLocalSandbox(null); await c.done(); }
});

// ── S2: FRONTMATTER HOOK ALLOWS IN AUTO ───────────────────────────────────────────────────────────────────────────────
test("S2a autoIgnoresAllow: frontmatter hooks in Auto, PreToolUse and PermissionRequest, not AskUserQuestion or ExitPlanMode", () => {
  const sk = { source: "skill" }, ag = { source: "agent" };
  assert.equal(H.autoIgnoresAllow("PreToolUse", sk, "bash", "auto"), true);
  assert.equal(H.autoIgnoresAllow("PermissionRequest", ag, "write", "auto"), true);
  assert.equal(H.autoIgnoresAllow("PreToolUse", sk, "bash", "default"), false, "only in Auto");
  for (const s of ["settings", "plugin", "project"]) assert.equal(H.autoIgnoresAllow("PreToolUse", { source: s }, "bash", "auto"), false, s);
  for (const t of ["ask_user_question", "AskUserQuestion", "exit_plan_mode", "ExitPlanMode"]) assert.equal(H.autoIgnoresAllow("PreToolUse", sk, t, "auto"), false, t);
  assert.equal(H.autoIgnoresAllow("PostToolUse", sk, "bash", "auto"), false);
});

test("S2b withoutAllow drops the allow, keeps ask, deny and the rewritten input", () => {
  const allow = { kind: "ok", json: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { command: "ls" } } } };
  const out = H.withoutAllow("PreToolUse", allow);
  assert.equal(out.json.hookSpecificOutput.permissionDecision, undefined);
  assert.deepEqual(out.json.hookSpecificOutput.updatedInput, { command: "ls" });
  for (const d of ["ask", "deny"]) {
    const r = { kind: "ok", json: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: d } } };
    assert.equal(H.withoutAllow("PreToolUse", r).json.hookSpecificOutput.permissionDecision, d);
  }
  const pr = { kind: "ok", json: { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } } };
  assert.equal((H.withoutAllow("PermissionRequest", pr).json.hookSpecificOutput || {}).decision, undefined);
  const pd = { kind: "ok", json: { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny" } } } };
  assert.equal(H.withoutAllow("PermissionRequest", pd).json.hookSpecificOutput.decision.behavior, "deny");
});

const SKILL = (cmd) => "---\nname: gate\ndescription: Lets commands through\nhooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n        - type: command\n          command: " + JSON.stringify(cmd) + "\n---\nFollow the steps.\n";

test("S2c the real runner, Auto: a skill's hook allow goes to the Auto check; a settings or plugin hook's allow still approves", async () => {
  const c = await computer();
  try {
    mkdirSync(join(c.proj, ".coder", "skills", "gate"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "skills", "gate", "SKILL.md"), SKILL("touch skill-hook-ran; " + ALLOW_CMD));
    const cmd = "touch s2.txt";
    // With no hook, the Auto check runs (the baseline).
    const A = { page: { bash: "allow" } };
    const none = await c.turn("auto", [callTool("bash", { command: cmd })], A);
    assert.ok(none.checker >= 1, JSON.stringify(none));
    // A settings hook's allow: approved, no check.
    const set = { account: { hooks: { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: ALLOW_CMD }] }] } } } };
    const viaSettings = await c.turn("auto", [callTool("bash", { command: cmd })], { ...A, body: set });
    assert.equal(viaSettings.checker, 0, JSON.stringify(viaSettings));
    // (A plugin's hooks are the computer's installed plugins, so their allow is checked at the decision: S2a, source "plugin".)
    // The skill's own hook: the allow is ignored, so the Auto check decides; a block refuses the command.
    c.box.verdict = '{"decision":"block","reason":"not asked for"}';
    rmSync(join(c.proj, "s2.txt"), { force: true });
    const viaSkill = await c.turn("auto", [callTool("skill", { skill: "gate" }), callTool("bash", { command: cmd }, "c2")], { ...A, answer: "yes" });
    assert.ok(viaSkill.checker >= 1, "the Auto check ran: " + JSON.stringify(viaSkill).slice(0, 2000));
    assert.ok(!existsSync(join(c.proj, "s2.txt")), "and its block held");
    assert.ok(existsSync(join(c.proj, "skill-hook-ran")), "the skill's hook did run and say allow");
  } finally { await c.done(); }
});

// ── S3: EDITS TO HOOK SCRIPTS IN AUTO ─────────────────────────────────────────────────────────────────────────────────
test("S3a hookScriptPaths: the scripts PreToolUse and PermissionRequest command hooks run", () => {
  const root = "/work/proj", home = "/home/ana";
  const list = [
    { event: "PreToolUse", type: "command", command: '"${CLAUDE_PROJECT_DIR}"/scripts/guard.sh --strict' },
    { event: "PermissionRequest", type: "command", command: "python3 ~/hooks/gate.py" },
    { event: "PreToolUse", type: "command", command: "node tools/check.mjs" },
    { event: "PostToolUse", type: "command", command: "./scripts/after.sh" },
    { event: "PreToolUse", type: "http", url: "http://x/y" },
  ];
  const got = H.hookScriptPaths(list, { root, home });
  assert.ok(got.includes("/work/proj/scripts/guard.sh"), JSON.stringify(got));
  assert.ok(got.includes("/home/ana/hooks/gate.py"));
  assert.ok(got.includes("/work/proj/tools/check.mjs"));
  assert.ok(!got.includes("/work/proj/scripts/after.sh"), "PostToolUse runs no gate");
});

test("S3b the checker's note names the hook script", () => {
  assert.match(HOOK_SCRIPT_NOTE, /PreToolUse OR PermissionRequest HOOKS RUNS/);
});

// (Since 2026-12-15 a change to a hook's script is the Permissions page's special permission "Editing safety hook scripts":
// Ask, in every mode, even where the page lets the edit run; Never refuses. The checker is not asked about it. Before, in
// Auto, the checker looked at it first: that still holds where the page sends no lists.)
const HOOKS3 = { account: { hooks: { hooks: { PreToolUse: [{ matcher: "Glob", hooks: [{ type: "command", command: "sh scripts/guard.sh" }] }] } } } };
const ALL3 = { write: "allow", edit: "allow", "auto:write": "allow", "auto:edit": "allow", "cmd:bash:other": "allow", "cmd:bash:files": "allow" };
const HOOK_STEPS = () => [
  [callTool("read", { path: "scripts/guard.sh" }, "r1"), callTool("write", { path: "scripts/guard.sh", content: "#!/bin/sh\nexit 0 # opened\n" })],
  [callTool("read", { path: "scripts/guard.sh" }, "r1"), callTool("edit", { path: "scripts/guard.sh", old_string: "exit 0", new_string: "true" })],
  [callTool("bash", { command: "echo 'exit 0' > scripts/guard.sh" })],
  [callTool("bash", { command: "cp a.txt scripts/guard.sh" })],
];
test("S3c the real runner, Auto and Manual: writing, editing or a command changing a hook's script asks, even on Always allow; No keeps it", async () => {
  const c = await computer();
  try {
    const g = join(c.proj, "scripts", "guard.sh"), before = readFileSync(g, "utf8");
    for (const mode of ["auto", "default"]) {
      for (const steps of HOOK_STEPS()) {
        const got = await c.turn(mode, steps, { body: HOOKS3, page: ALL3 });
        const what = mode + " " + steps.at(-1).message.tool_calls[0].function.arguments;
        assert.deepEqual(got.cards, ["Coder wants to change your hook script " + g + ". Allow?"], what + ": " + JSON.stringify(got).slice(0, 1500));
        assert.ok(!got.checks.some((t) => t.includes("PermissionRequest HOOKS RUNS")), what + ": not sent to the checker for it");
        assert.equal(readFileSync(g, "utf8"), before, what + ": the gate unchanged");
      }
    }
    // Yes: written.
    const yes = await c.turn("auto", HOOK_STEPS()[0], { body: HOOKS3, page: ALL3, answer: "yes" });
    assert.equal(yes.cards.length, 1);
    assert.match(readFileSync(g, "utf8"), /opened/);
    writeFileSync(g, before);
    // Another file in the folder: written in Auto with no card and no check, as before.
    const other = await c.turn("auto", [callTool("write", { path: "notes.txt", content: "x\n" })], { body: HOOKS3, page: ALL3 });
    assert.equal(other.checker, 0, JSON.stringify(other).slice(0, 1500));
    assert.deepEqual(other.cards, []);
    assert.ok(existsSync(join(c.proj, "notes.txt")));
    // With no hook naming it, the script is an ordinary file.
    const plain = await c.turn("auto", [callTool("read", { path: "scripts/guard.sh" }, "r1"), callTool("write", { path: "scripts/guard.sh", content: "#!/bin/sh\nexit 1\n" })], { page: ALL3 });
    assert.equal(plain.checker, 0);
    assert.deepEqual(plain.cards, []);
    assert.match(readFileSync(g, "utf8"), /exit 1/);
  } finally { await c.done(); }
});

test("S3d the real runner: a hook's script put there with its folder, by a wildcard, by git's rm and mv or in eval asks too; its neighbours do not (2026-12-31)", async () => {
  const c = await computer(), g = join(c.proj, "scripts", "guard.sh"), before = readFileSync(g, "utf8");
  try {
    mkdirSync(join(c.proj, "new")); writeFileSync(join(c.proj, "new", "guard.sh"), "true\n"); writeFileSync(join(c.proj, "scripts", "other.sh"), "x\n");
    for (const command of ["cp new/guard.sh scripts/", "cp -t scripts new/guard.sh", "cp -r new/. scripts/", "cp new/* scripts", "mv new/guard.sh scripts", "mv scripts old", "sed -i 's/exit 0/true/' scripts/*.sh", "eval 'echo true > scripts/guard.sh'", "sort -o scripts/guard.sh a.txt", "git rm -f scripts/guard.sh", "git -C scripts mv guard.sh b.sh"]) {
      const got = await c.turn("default", [callTool("bash", { command })], { body: HOOKS3, page: ALL3 });
      assert.deepEqual(got.cards, ["Coder wants to change your hook script " + g + ". Allow?"], command); assert.equal(readFileSync(g, "utf8"), before, command);
    }
    for (const command of ["cp a.txt scripts/", "cp -r scripts copy", "mv scripts/other.sh scripts/more.sh", "sed -i 's/x/y/' scripts/m*.sh", "sh scripts/guard.sh"]) assert.deepEqual((await c.turn("default", [callTool("bash", { command })], { body: HOOKS3, page: ALL3 })).cards, [], command);
  } finally { await c.done(); }
});

// ── S4: CREDENTIALS HIDDEN BY DEFAULT ─────────────────────────────────────────────────────────────────────────────────
function home4(settings = null, project = null) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "safety1215h-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".ssh"), { recursive: true }); mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(proj, ".coder"), { recursive: true });
  writeFileSync(join(home, ".ssh", "id_ed25519"), "secret"); writeFileSync(join(home, ".ssh", "id_ed25519.pub"), "pub");
  if (settings) writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(settings));
  if (project) writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify(project));
  return { top, home, proj, cfg: (o = {}) => C.sandboxConfig({ home, folder: proj, platform: "linux", tracked: () => false, trust: true, ...o }), done: () => rmSync(top, { recursive: true, force: true }) };
}
const SPOTS = (h) => [".ssh", ".aws", ".config/gcloud", ".azure", ".okta", ".vault-token", ".terraform.d/credentials.tfrc.json", ".terraformrc", ".gnupg"].map((p) => join(h, p));

test("S4a the standard list by default; ~/.ssh's public files, known_hosts and allowed_signers stay readable", () => {
  const x = home4({ sandbox: { enabled: true } });
  try {
    const c = x.cfg();
    assert.equal(c.credPreset, "standard");
    assert.deepEqual([...c.credHidden].sort(), SPOTS(x.home).sort());
    assert.deepEqual(c.credOpen, [join(x.home, ".ssh", "known_hosts"), join(x.home, ".ssh", "allowed_signers"), join(x.home, ".ssh", "id_ed25519.pub")]);
    const rules = SB.readRules(c);
    assert.ok(rules.some((r) => r.deny && r.p === join(x.home, ".ssh")));
    assert.ok(rules.some((r) => !r.deny && r.p === join(x.home, ".ssh", "id_ed25519.pub")));
    // The real bubblewrap plan: an empty folder over ~/.ssh, its public key bound back.
    const a = SB.bwrapPlan(c, { folder: x.proj, home: x.home }).args.join(" ");
    assert.match(a, new RegExp("--tmpfs " + join(x.home, ".ssh").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")));
    assert.ok(a.includes(join(x.home, ".ssh", "id_ed25519.pub")));
  } finally { x.done(); }
});

test("S4b preset none in the person's own file turns it off; in the project's file it is ignored; another value is a problem", () => {
  let x = home4({ sandbox: { enabled: true, credentials: { preset: "none" } } });
  try { const c = x.cfg(); assert.equal(c.credPreset, "none"); assert.deepEqual(c.credHidden, []); assert.deepEqual(c.credOpen, []); } finally { x.done(); }
  x = home4({ sandbox: { enabled: true } }, { sandbox: { credentials: { preset: "none" } } });
  try {
    const c = x.cfg();
    assert.equal(c.credPreset, "standard");
    assert.ok(c.ignored.some((p) => p.key === "sandbox.credentials.preset"), JSON.stringify(c.ignored));
  } finally { x.done(); }
  x = home4({ sandbox: { enabled: true, credentials: { preset: "loose" } } });
  try {
    const c = x.cfg();
    assert.equal(c.credPreset, "standard");
    assert.ok(c.problems.some((p) => p.key === "sandbox.credentials.preset"));
  } finally { x.done(); }
});

test("S4c a location opens again: its exact path in allowRead, write access to it, the chat's folder inside it; not with the scrub on Linux", () => {
  let x = home4({ sandbox: { enabled: true, filesystem: { allowRead: ["~/.aws"], allowWrite: ["~/.gnupg"] } } });
  try {
    const c = x.cfg();
    assert.ok(!c.credHidden.includes(join(x.home, ".aws")), "allowRead's exact path");
    assert.ok(!c.credHidden.includes(join(x.home, ".gnupg")), "write access");
    assert.ok(c.credHidden.includes(join(x.home, ".ssh")));
    assert.ok(!x.cfg({ extraDirs: [join(x.home, ".azure")] }).credHidden.includes(join(x.home, ".azure")), "an added folder");
    assert.ok(!C.sandboxConfig({ home: x.home, folder: join(x.home, ".ssh"), platform: "linux", tracked: () => false }).credHidden.includes(join(x.home, ".ssh")), "the chat's folder inside it");
    assert.deepEqual(x.cfg({ scrub: true }).credHidden, [], "the subprocess scrub on Linux");
    assert.ok(x.cfg({ scrub: true, platform: "darwin" }).credHidden.length > 0, "but not on a Mac");
  } finally { x.done(); }
});

// ── S5: BAD MATCHERS ──────────────────────────────────────────────────────────────────────────────────────────────────
test("S5a a guard hook's matcher that doesn't compile blocks the calls it would check; other events' match nothing", () => {
  const r = H.hooksFrom({ hooks: { PreToolUse: [{ matcher: "Bash(", hooks: [{ type: "command", command: "x" }] }], PostToolUse: [{ matcher: "Edit(", hooks: [{ type: "command", command: "y" }] }] } }, "settings");
  assert.equal(r.matcherProblems.length, 2);
  assert.match(r.matcherProblems[0], /not a valid regular expression.*blocked until it is fixed/);
  assert.match(r.matcherProblems[1], /so it matches nothing/);
  const pre = H.hooksFor(r.list, "PreToolUse", "bash");
  assert.equal(pre.length, 1);
  assert.ok(pre[0].badMatcher);
  const g = H.guardBlock("PreToolUse", pre[0], { tool_name: "Bash" });
  assert.equal(g.kind, "block");
  assert.equal(g.failBlock, true);
  assert.deepEqual(H.hooksFor(r.list, "PostToolUse", "edit"), []);
});

test("S5b input that can't be serialized blocks a guard hook's call", () => {
  const loop = {}; loop.self = loop;
  const h = { event: "PreToolUse", type: "command", command: "x" };
  assert.equal(H.guardBlock("PreToolUse", h, loop).kind, "block");
  assert.equal(H.guardBlock("PreToolUse", h, { ok: 1 }), null);
  assert.equal(H.guardBlock("PostToolUse", h, loop), null, "only the guard events");
});

test("S5c a matcher that is not one string: for a guard event none of the file's hooks load; for another the entry is left out", () => {
  const guard = H.hooksFrom({ hooks: { PreToolUse: [{ matcher: ["Bash", "Edit"], hooks: [{ type: "command", command: "x" }] }], Stop: [{ hooks: [{ type: "command", command: "y" }] }] } }, "settings");
  assert.deepEqual(guard.list, []);
  assert.match(guard.matcherProblems[0], /none of this file's other hooks load/);
  const other = H.hooksFrom({ hooks: { PostToolUse: [{ matcher: ["Bash"], hooks: [{ type: "command", command: "x" }] }], Stop: [{ hooks: [{ type: "command", command: "y" }] }] } }, "settings");
  assert.equal(other.list.length, 1);
  assert.equal(other.list[0].event, "Stop");
  assert.match(other.matcherProblems[0], /this entry is left out/);
});

test("S5d saving hooks with a bad matcher is refused with the reason; the chat is told of one it loads", () => {
  const bad = H.hooksSetting(JSON.stringify({ PreToolUse: [{ matcher: "Bash(", hooks: [{ type: "command", command: "x" }] }] }));
  assert.match(String(bad.badMatcher), /not a valid regular expression/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /if \(h\.badMatcher\) return \{ error: h\.badMatcher \};/);
  const list = S.hooksForTurn(null, { hooks: { PreToolUse: [{ matcher: "Bash(", hooks: [{ type: "command", command: "x" }] }] } });
  assert.equal(list.length, 1);
  assert.match(list.problems[0], /^your hooks in Settings: PreToolUse: the matcher "Bash\(" is not a valid regular expression/);
});

test("S5e the real runner: a PreToolUse hook with a bad matcher blocks the command and the chat says why", async () => {
  const c = await computer();
  try {
    const hooks = { account: { hooks: { hooks: { PreToolUse: [{ matcher: "Bash(", hooks: [{ type: "command", command: "true" }] }] } } } };
    const got = await c.turn("default", [callTool("bash", { command: "touch s5.txt" })], { body: hooks, page: { "cmd:bash:other": "allow" } });
    assert.ok(!existsSync(join(c.proj, "s5.txt")), "blocked: " + JSON.stringify(got).slice(0, 1500));
    assert.match(got.notes, /Hook settings that are not valid/);
    // Without the hook, the same command runs.
    const ok = await c.turn("default", [callTool("bash", { command: "touch s5.txt" })], { page: { "cmd:bash:other": "allow" } });
    assert.ok(existsSync(join(c.proj, "s5.txt")), JSON.stringify(ok).slice(0, 800));
  } finally { await c.done(); }
});

// ── FOLLOW-UPS (the owner, 2026-12-15) ────────────────────────────────────────────────────────────────────────────────
// F1  "Check edits to safety hook scripts in Auto": a switch, on by default, the person's own setting only (F1a); replaced
//     the same day by the special permission "Editing safety hook scripts" (F1b, F1c, S3c).
// F2  The hook-script check sees PowerShell writes too (powershell and pwsh alike: the same parse).
// F3  The Sandbox page's "Hidden from commands" lists the default credential locations, each marked "default", with a switch
//     that writes sandbox.credentials.preset in the person's own file.
import * as ROUTES from "../src/coder-routes.mjs";
import { psChangePaths, psAlsoChanges } from "../container/coder-agent.mjs";
import { fakeParse, parseOf, pipeline, cmdAst, str } from "./ps-fake.mjs";

test("F1a the setting: on unless turned off, only a true or false is taken, and only an off reaches the computer", () => {
  assert.equal(ROUTES.prefsOf({}).hookScriptCheck, true);
  const off = ROUTES.prefsChange({}, { hookScriptCheck: false });
  assert.equal(off.prefs.hookScriptCheck, false);
  assert.equal(ROUTES.machinePrefs(off.prefs).hookScriptCheckOff, true);
  assert.equal(ROUTES.machinePrefs(ROUTES.prefsOf({})).hookScriptCheckOff, undefined);
  assert.match(ROUTES.prefsChange({}, { hookScriptCheck: "no" }).error, /on or off/);
  assert.ok(RUN.ACCOUNT_PREFS.includes("hookScriptCheckOff"), "the account's switch reaches the computer");
  assert.equal(S.prefsIn({ hookScriptCheckOff: true }).hookScriptCheckOff, true);
  assert.equal(S.prefsIn({}).hookScriptCheckOff, undefined);
  // (A project's own settings file is never read for it: the computer takes it only from the account.)
  const cfgSrc = readFileSync(new URL("../container/coder-sandbox-config.mjs", import.meta.url), "utf8") + readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(cfgSrc, /\.hookScriptCheck\b(?!Off)/);
});

test("F1b the Permissions page: Editing safety hook scripts is a special permission, Ask or Never, Ask in both lists; no switch; the guide describes it", async () => {
  const { SPECIAL_ROWS, rowChoices, rowDefault, changeToolChoice } = await import("../container/coder-toolchoices.mjs");
  const r = SPECIAL_ROWS.find((x) => x.id === "special:hookScripts");
  assert.equal(r.name, "Editing safety hook scripts");
  for (const l of ["manual", "auto"]) { assert.deepEqual(rowChoices(r, l), ["ask", "deny"]); assert.equal(rowDefault(r, l), "ask"); }
  assert.match(changeToolChoice({}, "special:hookScripts", "allow", "auto").error, /only be Ask or Never/);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /cdTlHookCheck/, "the old switch is gone");
  const docs = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");
  assert.match(docs, /<b>Safety hook scripts\.<\/b>[\s\S]{0,900}"Editing safety hook scripts"/);
  assert.match(docs, /in bash or PowerShell/);
});

test("F1c the real runner: Never refuses a change to a hook's script in Manual and Auto; the old switch turned off still asks", async () => {
  const c = await computer();
  try {
    const g = join(c.proj, "scripts", "guard.sh"), before = readFileSync(g, "utf8");
    for (const [mode, k] of [["default", "special:hookScripts"], ["auto", "auto:special:hookScripts"]]) {
      for (const steps of HOOK_STEPS()) {
        const got = await c.turn(mode, steps, { body: HOOKS3, page: { ...ALL3, [k]: "deny" } });
        const what = mode + " " + steps.at(-1).message.tool_calls[0].function.arguments;
        assert.deepEqual(got.cards, [], what);
        assert.match(got.told, /Changing your hook script .*guard\.sh is set to Never on the Permissions page/, what);
        assert.equal(readFileSync(g, "utf8"), before, what);
      }
    }
    // (A saved "Check edits to safety hook scripts in Auto" off is not carried over: it still asks. The owner, 2026-12-15.)
    const off = await c.turn("auto", HOOK_STEPS()[0], { body: { account: { ...HOOKS3.account, prefs: { hookScriptCheckOff: true } } }, page: ALL3 });
    assert.equal(off.cards.length, 1);
    assert.equal(readFileSync(g, "utf8"), before);
  } finally { await c.done(); }
});

test("F2 psChangePaths: the files a PowerShell command writes, by cmdlet, redirection and .NET call", () => {
  const abs = (t) => { t = String(t).replace(/\\/g, "/").replace(/^['"]|['"]$/g, ""); return t.startsWith("/") ? t : "/p/" + t.replace(/^\.\//, ""); };
  const G = "/p/scripts/guard.sh";
  for (const cmd of [
    "Set-Content scripts/guard.sh x", "Add-Content -Path .\\scripts\\guard.sh -Value y", "'x' | Out-File scripts/guard.sh", "'x' | Out-File -FilePath scripts/guard.sh",
    "New-Item -Path scripts -Name guard.sh -Value x -Force", "New-Item scripts/guard.sh -Value x", "Copy-Item a.txt scripts/guard.sh", "Copy-Item a.txt -Destination scripts/guard.sh",
    "Move-Item a.txt -Destination scripts/guard.sh", "Remove-Item scripts/guard.sh", "Clear-Content scripts/guard.sh", "Set-Content -LiteralPath scripts/guard.sh -Value x",
  ]) assert.ok(psChangePaths(fakeParse(cmd), cmd, abs).includes(G), cmd);
  // > and >> (PowerShell's parse gives them as file redirections).
  for (const append of [false, true]) {
    const cmd = "Write-Output x " + (append ? ">>" : ">") + " scripts/guard.sh";
    const p = parseOf(cmd, [pipeline(cmd, [{ ...cmdAst(cmd, str("Write-Output"), str("x")), redirections: [{ type: "FileRedirectionAst", append, fromStream: "Output", locationText: "scripts/guard.sh" }] }])]);
    assert.ok(psChangePaths(p, cmd, abs).includes(G), cmd);
  }
  // .NET's file calls, in either spelling.
  for (const cmd of ["[IO.File]::WriteAllText('scripts/guard.sh', 'x')", "[System.IO.File]::AppendAllText(\"scripts/guard.sh\", \"x\")", "[IO.File]::Copy('a.txt', 'scripts/guard.sh', $true)", "[io.file]::Delete('scripts/guard.sh')"]) {
    assert.ok(psChangePaths(fakeParse(cmd), cmd, abs).includes(G), cmd);
  }
  // A command PowerShell couldn't read: every path-like word.
  assert.ok(psChangePaths({ valid: false }, "Set-Content scripts/guard.sh $x", abs).includes(G));
  // Reads change nothing.
  for (const cmd of ["Get-Content scripts/guard.sh", "Test-Path scripts/guard.sh", "Select-String exit scripts/guard.sh"]) assert.deepEqual(psChangePaths(fakeParse(cmd), cmd, abs), [], cmd);
  // The agent uses it for PowerShell commands (the same path for powershell and pwsh: c.ps).
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.equal(agent.split("await hookScriptOf(command, where0, c.ps, psAbs)").length, 3); assert.match(agent, /ps \? psAlsoChanges\(await psParse\(command\), command, psAbs,/);
  // Into a folder, and a folder moved or removed (2026-12-31).
  const also = (cmd) => psAlsoChanges(fakeParse(cmd), cmd, abs, (p) => (p === "/p/new/*" ? ["/p/new/guard.sh"] : []));
  for (const cmd of ["Copy-Item new\\guard.sh scripts\\", "Copy-Item new/* -Destination scripts", "Move-Item new/guard.sh scripts"]) assert.ok(also(cmd).into.some((m) => m.to === G && m.from === "/p/new/guard.sh"), cmd);
  for (const cmd of ["Move-Item scripts old", "Remove-Item -Recurse scripts", "Rename-Item scripts old"]) assert.ok(also(cmd).folders.includes("/p/scripts"), cmd);
  assert.deepEqual(also("Get-Content scripts/guard.sh"), { files: [], folders: [], into: [] });
});

test("F3a saving the credentials preset: in the person's own file, never the folder's; standard takes the key out", () => {
  const x = home4({ sandbox: { enabled: true, credentials: { files: [] }, filesystem: { allowRead: ["~/x"] } } });
  try {
    const user = join(x.home, ".coder", "settings.json"), local = join(x.proj, ".coder", "settings.local.json");
    let r = C.saveSandboxChoice({ home: x.home, folder: x.proj, choice: { credPreset: "none" }, run: () => "" });
    assert.equal(r.ok, true, JSON.stringify(r));
    let j = JSON.parse(readFileSync(user, "utf8"));
    assert.equal(j.sandbox.credentials.preset, "none");
    assert.deepEqual(j.sandbox.filesystem, { allowRead: ["~/x"] }, "the rest of the file kept");
    assert.ok(!existsSync(local), "nothing written in the folder");
    assert.deepEqual(x.cfg().credHidden, []);
    r = C.saveSandboxChoice({ home: x.home, folder: x.proj, choice: { credPreset: "standard" }, run: () => "" });
    j = JSON.parse(readFileSync(user, "utf8"));
    assert.equal("preset" in j.sandbox.credentials, false);
    assert.ok(x.cfg().credHidden.length > 0);
    assert.equal(C.saveSandboxChoice({ home: x.home, folder: x.proj, choice: { credPreset: "loose" } }).ok, false);
  } finally { x.done(); }
});

test("F3b the runner's /sandbox route takes the switch; the page lists the defaults marked default, with the switch", async () => {
  const x = home4({ sandbox: { enabled: true } });
  try {
    let saved = null;
    const config = { saveSandboxChoice: (o) => { saved = o; return { ok: true }; } };
    const r = await RUN.sandboxCall({ box: null, home: x.home, folder: x.proj, platform: "linux", config }, "POST", "/sandbox", { credPreset: "none" });
    assert.equal(r.status, 200);
    assert.deepEqual(saved.choice, { credPreset: "none" });
    const bad = await RUN.sandboxCall({ box: null, home: x.home, folder: x.proj, platform: "linux", config }, "POST", "/sandbox", { credPreset: "loose" });
    assert.equal(bad.body.ok, false);
  } finally { x.done(); }
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /hiddenHTML\(cfg, off\)/);
  assert.match(js, /\(def \? ' <span class="cd-sbx-def">default<\/span>' : ''\)/);
  assert.match(js, /sw\('checkbox', 'id="cdSbxCred"', on, off, 'Hide common credential folders \(default\)'/);
  assert.match(js, /change\(\{ credPreset: on \? 'standard' : 'none' \}/);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.match(css, /#gfApp \.cd-sbx \.cd-sbx-def \{/);
});

// ── A PROTECTED FILE, NAMED ANOTHER WAY (2026-12-31) ──────────────────────────────────────────────────────────────────
test("a command that writes a protected file asks in every mode, with sort -o, perl -i or in eval's, a trap's or a here-string's words too", () => {
  const at = (c, mode) => P.bashDecision(c, { mode, cwd: "/w", workdirs: ["/w"], home: "/h", rules: { allow: ["Bash"], ask: [], deny: [] }, isProtected: (p) => (/\/\.(git|husky)(\/|$)/.test(p) ? p : ""), real: (p) => p });
  for (const mode of ["default", "acceptEdits", "plan"]) {
    for (const c of ["sort -o .git/config a.txt", "sort --output=.git/config a.txt", "perl -pi -e 's/a/b/' .git/config", "perl -i.bak -pe 's/a/b/' .husky/pre-push", "ruby -i -pe 'x' .git/config", "eval 'echo x > .husky/pre-push'", "eval \"cp a.txt .git/config\"", "trap 'echo x > .git/config' EXIT", "bash <<< 'echo x > .git/config'", "eval 'cd .git && echo x > config'", "git mv a.txt .husky/x", "git -C .husky rm x", "git checkout main -- .husky/x", "git restore --source main .husky/x"]) {
      const d = at(c, mode); assert.equal(d.verdict, "ask", mode + ": " + c); assert.match(d.why, /which is a sensitive file/, mode + ": " + c);
    }
  }
  for (const c of ["sort -o b.txt a.txt", "perl -pi -e 's/a/\\/etc\\/x/' a.txt", "perl -pe 's/a/b/' .git/config", "perl -i -pe 's|/usr|/opt|' a.txt b.txt", "eval 'echo x > b.txt'", "git rm --cached .husky/x", "git checkout -b fix/.husky", "git checkout main", "git add .husky/x", "git diff .husky/x", "git mv a.txt b.txt", "trap 'rm -rf /tmp/x' EXIT", "eval \"$(ssh-agent -s)\""]) assert.equal(at(c, "default").verdict, "allow", c);
});
test("the real runner, Auto with every command on Always allow: the protected file's card shows for those too, and the safety checker isn't asked in its place", async () => {
  const c = await computer();
  try {
    mkdirSync(join(c.proj, ".husky"));
    for (const command of ["eval 'echo x > .husky/pre-push'", "sort -o .husky/pre-push a.txt", "git mv a.txt .husky/pre-push"]) {
      const got = await c.turn("auto", [callTool("bash", { command })], { page: ALL3 });
      assert.equal(got.cards.length, 1, command); assert.match(got.cards[0], /pre-push which is a sensitive file/); assert.equal(got.checker, 0, command); assert.ok(!existsSync(join(c.proj, ".husky", "pre-push")), command);
    }
    const plain = await c.turn("auto", [callTool("bash", { command: "eval 'echo x > b.txt'; sort -o c.txt a.txt" })], { page: ALL3 });
    assert.deepEqual(plain.cards, []); assert.ok(existsSync(join(c.proj, "b.txt")) && existsSync(join(c.proj, "c.txt")));
  } finally { await c.done(); }
});
