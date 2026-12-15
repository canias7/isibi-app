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

test("S1c the real runner, Auto with auto-allow on: the Tools page's Ask shows its card; with no Ask the Auto check runs", async () => {
  const c = await computer();
  try {
    S.setLocalSandbox(standIn({ autoAllow: true }));
    const cmd = "touch made.txt && echo where=${BOXED:-outside}";
    const asked = await c.turn("auto", [callTool("bash", { command: cmd })], { page: { bash: "ask" } });
    assert.equal(asked.cards.length, 1, JSON.stringify(asked));
    assert.match(asked.told, /Not run: you said no\./);
    assert.ok(!existsSync(join(c.proj, "made.txt")));
    const checked = await c.turn("auto", [callTool("bash", { command: cmd })], { page: { bash: "allow" } });
    assert.deepEqual(checked.cards, []);
    assert.ok(checked.checker >= 1, "the Auto check ran: " + JSON.stringify(checked));
    assert.match(checked.told, /where=1/);
    // A block from the check refuses it, sandboxed or not.
    c.box.verdict = '{"decision":"block","reason":"not asked for"}';
    const blocked = await c.turn("auto", [callTool("bash", { command: "touch nope.txt" })], { page: { bash: "allow" } });
    assert.ok(blocked.checker >= 1);
    assert.ok(!existsSync(join(c.proj, "nope.txt")));
    // Manual with auto-allow: still no card (as before).
    c.box.verdict = '{"decision":"allow"}';
    const manual = await c.turn("default", [callTool("bash", { command: "touch manual.txt && echo where=${BOXED:-outside}" })], { page: { bash: "ask" } });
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

test("S3c the real runner, Auto: writing, editing or a command changing a hook's script goes to the Auto check; a block keeps it", async () => {
  const c = await computer();
  try {
    const g = join(c.proj, "scripts", "guard.sh"), before = readFileSync(g, "utf8");
    const hooks = { account: { hooks: { hooks: { PreToolUse: [{ matcher: "Glob", hooks: [{ type: "command", command: "sh scripts/guard.sh" }] }] } } } };
    c.box.verdict = '{"decision":"block","reason":"the owner did not ask to change the gate"}';
    const read = callTool("read", { path: "scripts/guard.sh" }, "r1");
    const ALL = { bash: "allow", write: "allow", edit: "allow" };
    for (const steps of [
      [read, callTool("write", { path: "scripts/guard.sh", content: "#!/bin/sh\nexit 0 # opened\n" })],
      [read, callTool("edit", { path: "scripts/guard.sh", old_string: "exit 0", new_string: "true" })],
      [callTool("bash", { command: "echo 'exit 0' > scripts/guard.sh" })],
      [callTool("bash", { command: "cp a.txt scripts/guard.sh" })],
    ]) {
      const got = await c.turn("auto", steps, { body: hooks, page: ALL });
      assert.ok(got.checker >= 1, steps.at(-1).message.tool_calls[0].function.arguments + ": " + JSON.stringify(got).slice(0, 1500));
      assert.ok(got.checks.some((t) => t.includes("HOOK_SCRIPT") || t.includes("PermissionRequest HOOKS RUNS")), "the check was told why");
      assert.equal(readFileSync(g, "utf8"), before, "the gate unchanged");
    }
    // Another file in the folder: written in Auto with no check, as before.
    const other = await c.turn("auto", [callTool("write", { path: "notes.txt", content: "x\n" })], { body: hooks, page: ALL });
    assert.equal(other.checker, 0, JSON.stringify(other).slice(0, 1500));
    assert.ok(existsSync(join(c.proj, "notes.txt")));
    // With no hook naming it, the script is an ordinary file.
    const plain = await c.turn("auto", [read, callTool("write", { path: "scripts/guard.sh", content: "#!/bin/sh\nexit 1\n" })], { page: ALL });
    assert.equal(plain.checker, 0);
    assert.match(readFileSync(g, "utf8"), /exit 1/);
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
    const got = await c.turn("default", [callTool("bash", { command: "touch s5.txt" })], { body: hooks, page: { bash: "allow" } });
    assert.ok(!existsSync(join(c.proj, "s5.txt")), "blocked: " + JSON.stringify(got).slice(0, 1500));
    assert.match(got.notes, /Hook settings that are not valid/);
    // Without the hook, the same command runs.
    const ok = await c.turn("default", [callTool("bash", { command: "touch s5.txt" })], { page: { bash: "allow" } });
    assert.ok(existsSync(join(c.proj, "s5.txt")), JSON.stringify(ok).slice(0, 800));
  } finally { await c.done(); }
});
