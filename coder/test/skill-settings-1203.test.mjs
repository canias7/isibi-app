// SKILL SETTINGS (2026-12-03; container/coder-skill-settings.mjs, coder-run-skills.mjs): skillOverrides, disableBundledSkills,
// the listing budget's setting and variable, the commit instructions' line for a verify or simplify skill, /skill-doctor,
// PreSkillShellCommand hooks, ultrathink in a skill, and the bundled /run, /verify and /run-skill-generator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const S = await import("../container/coder-skill-settings.mjs");
const R = await import("../container/coder-run-skills.mjs");
const K = await import("../container/coder-skills.mjs");
const A = await import("../container/coder-agent.mjs");
const H = await import("../container/coder-hooks.mjs");
const SV = await import("../container/server.mjs");
const ROOT = "/work/shop";

const sk = (name, extra = {}) => ({ name, description: name + " does things", body: "Do " + name + ".", dir: ROOT + "/.coder/skills/" + name, model: true, user: true, ...extra });

test("SS1 skillOverrides: on, name-only, user-invocable-only, off; plugin skills untouched; settings files merge", () => {
  const o = S.skillOverridesFrom({ skillOverrides: { a: "name-only", b: "off", bad: "maybe" } }, null);
  assert.deepEqual(o, { a: "name-only", b: "off" });
  assert.deepEqual(S.skillOverridesFrom({ skillOverrides: { b: "on", c: "user-invocable-only" } }, o), { a: "name-only", b: "on", c: "user-invocable-only" });
  const list = S.applySkillSettings([sk("a"), sk("b"), sk("c"), sk("d"), sk("p", { plugin: "x" })], { overrides: { a: "name-only", b: "off", c: "user-invocable-only", p: "off" } });
  const by = Object.fromEntries(list.map((x) => [x.name, x]));
  assert.equal(by.a.nameOnly, true); assert.equal(by.a.model, true);
  assert.equal(by.b.override, "off"); assert.equal(by.b.model, false); assert.equal(by.b.user, false);
  assert.equal(by.c.model, false); assert.equal(by.c.user, true);
  assert.equal(by.d.model, true);
  assert.equal(by.p.model, true);
  const ls = K.skillsListing(list);
  assert.match(ls, /^- a$/m);
  assert.doesNotMatch(ls, /- b|- c/);
  assert.match(ls, /- d: d does things/);
  // (An off skill's /name is found, so it can say why it did not run.)
  assert.equal(K.slashSkill("/b", list).skill.name, "b");
});

test("SS2 disableBundledSkills drops the bundled skills; the repository's settings files and the variable turn it on", () => {
  const d = mkdtempSync(join(tmpdir(), "coder-ss2-"));
  try {
    mkdirSync(join(d, ".coder"), { recursive: true });
    writeFileSync(join(d, ".coder/settings.json"), JSON.stringify({ disableBundledSkills: true, skillOverrides: { mine: "name-only" }, skillListingBudgetFraction: 0.02 }));
    writeFileSync(join(d, ".coder/settings.local.json"), JSON.stringify({ skillOverrides: { other: "off" } }));
    const set = SV.repoSettings(d);
    assert.equal(set.bundledOff, true);
    assert.deepEqual(set.skillOverrides, { mine: "name-only", other: "off" });
    assert.equal(set.listFraction, 0.02);
    const all = SV.withSkillSettings([sk("mine")], set, {});
    assert.deepEqual(all.map((x) => x.name), ["mine"]);
    const on = SV.withSkillSettings([sk("mine")], {}, {});
    assert.deepEqual(on.map((x) => x.name), ["mine", "run", "verify", "run-skill-generator", "fewer-permission-prompts", "update-config", "debug", "dataviz"]);
    assert.deepEqual(SV.withSkillSettings([sk("mine")], {}, { CODER_DISABLE_BUNDLED_SKILLS: "1" }).map((x) => x.name), ["mine"]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("SS3 the listing budget: skillListingBudgetFraction of the window, or CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET characters", () => {
  assert.equal(S.listingBudgetFor(100_000, {}), 4000);
  assert.equal(S.listingBudgetFor(100_000, { fraction: 0.02 }), 8000);
  assert.equal(S.listingBudgetFor(100_000, { fraction: 0.02, chars: 500 }), 500);
  assert.equal(S.charBudgetOf("1200"), 1200);
  assert.equal(S.charBudgetOf("x"), 0);
  assert.equal(S.budgetFractionFrom({ skillListingBudgetFraction: 2 }), null);
});

test("SS4 a project verify or simplify skill puts a line in the commit instructions; bundled, plugin, account and hidden ones don't", () => {
  assert.deepEqual(S.preCommitSkills([sk("verify"), sk("simplify"), sk("other")]), ["verify", "simplify"]);
  assert.deepEqual(S.preCommitSkills([{ ...R.RUN_SKILLS.find((x) => x.name === "verify") }, sk("simplify", { plugin: "p" }), sk("verify", { owner: true })]), []);
  assert.deepEqual(S.preCommitSkills([sk("verify", { model: false })]), []);
  assert.match(S.preCommitNote(["verify"]), /Run it with the skill tool right before each commit.*except when the change is only to docs or tests/);
  assert.equal(S.preCommitNote([]), "");
});

test("SS5 ultrathink in a skill's content raises its turn to xhigh, never lowers it", () => {
  assert.equal(S.skillEffort(sk("a", { body: "Please ultrathink about it." })), "xhigh");
  assert.equal(S.skillEffort(sk("a", { body: "ultrathink", effort: "max" })), "max");
  assert.equal(S.skillEffort(sk("a", { body: "think hard", effort: "low" })), "low");
  assert.equal(S.skillEffort(sk("a", { body: "see ultrathink-notes.md" })), "");
});

test("SS6 /skill-doctor: cost and uses per skill, bundled ones left out, never-invoked ones flagged with where to turn them off", () => {
  const d = mkdtempSync(join(tmpdir(), "coder-ss6-"));
  try {
    const u = S.usageStore(join(d, "m", "skill-usage.json"), () => 1000);
    u.bump("used"); u.bump("used");
    assert.deepEqual(u.get(), { used: { uses: 2, last: 1000 } });
    const rep = S.skillDoctorReport([sk("used"), sk("idle", { description: "x".repeat(400) }), ...R.RUN_SKILLS], u.get(), 1000 + 3 * 86_400_000);
    assert.match(rep, /- used: ~\d+ tokens, listed, used 2 times, last 3 days ago/);
    assert.match(rep, /Never invoked[\s\S]*- idle .*"idle": "off".*skillOverrides in \.coder\/settings\.local\.json/);
    assert.doesNotMatch(rep, /run-skill-generator/);
    assert.ok(rep.indexOf("- idle") < rep.indexOf("- used"));
    assert.ok(S.isSkillDoctor("/skill-doctor ")); assert.ok(!S.isSkillDoctor("/skill-doctor now"));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("SS7 the bundled /run, /verify and /run-skill-generator; a repository's verify replaces the bundled one", () => {
  const names = R.RUN_SKILLS.map((x) => x.name);
  assert.deepEqual(names, ["run", "verify", "run-skill-generator"]);
  for (const s of R.RUN_SKILLS) { assert.equal(s.builtin, true); assert.ok(s.model && s.user); assert.doesNotMatch(s.body + s.description, /claude code|anthropic/i); }
  const v = R.RUN_SKILLS.find((x) => x.name === "verify");
  assert.match(v.body, /\.coder\/skills\/verify\/SKILL\.md/);
  assert.match(R.RUN_SKILLS[2].body, /\.coder\/skills\/run-<name>\/SKILL\.md/);
  const mine = sk("verify");
  const out = R.withRunSkills([mine]);
  assert.equal(out.filter((x) => x.name === "verify").length, 1);
  assert.equal(out.find((x) => x.name === "verify"), mine);
  assert.match(readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8"), / coder-skill-settings\.mjs coder-run-skills\.mjs /);
});

test("SS8 PreSkillShellCommand: an event with if; exit 2, deny, ask, defer and updatedInput block; continue false stops", () => {
  assert.ok(H.HOOK_EVENTS.includes("PreSkillShellCommand"));
  const parsed = H.hooksFrom({ hooks: { PreSkillShellCommand: [{ matcher: "Bash|PowerShell", hooks: [{ type: "command", command: "x", if: "Bash(rm *)" }] }] } }).list;
  assert.equal(parsed.length, 1);
  assert.equal(H.hooksFor(parsed, "PreSkillShellCommand", "Bash", { tool: "Bash", input: { command: "rm -rf x" }, ctx: { cwd: ROOT, root: ROOT, home: "/h" } }).length, 1);
  assert.equal(H.hooksFor(parsed, "PreSkillShellCommand", "Bash", { tool: "Bash", input: { command: "echo hi" }, ctx: { cwd: ROOT, root: ROOT, home: "/h" } }).length, 0);
  const h = parsed[0];
  const out = (result) => H.hooksOutcome("PreSkillShellCommand", [{ hook: h, result }], { tool: "Bash" });
  assert.equal(out({ kind: "block", json: null, reason: "Destructive command blocked by hook" }).reason, "Destructive command blocked by hook");
  for (const pd of ["deny", "ask", "defer"]) assert.equal(out({ kind: "ok", json: { hookSpecificOutput: { hookEventName: "PreSkillShellCommand", permissionDecision: pd } } }).decision, "deny");
  assert.equal(out({ kind: "ok", json: { hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { command: "x" } } } }).decision, "deny");
  assert.equal(out({ kind: "ok", json: { hookSpecificOutput: { hookEventName: "PreSkillShellCommand", permissionDecision: "allow" } } }).decision, "");
  assert.equal(out({ kind: "ok", json: { continue: false, stopReason: "no" } }).stop.reason, "no");
  assert.equal(H.wrongEvent("PreSkillShellCommand", { hookSpecificOutput: { hookEventName: "PreToolUse" } }), "");
});

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function job(steps, { text = "go", skills = [], hooks = null, hookRun = () => ({}), extra = {}, deps = {} } = {}) {
  const events = [], seen = [], hookCalls = [], ran = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) { const input = JSON.parse(x.payload); hookCalls.push(input); const a = (await hookRun(input)) || {}; return { code: Number.isInteger(a.code) ? a.code : 0, output: String(a.stdout || "") + "\n" + mark[0] + "\n" + String(a.stderr || "") }; }
      if (/--porcelain=v1/.test(x.command)) return { code: 0, output: "__git_rc=128\n" };
      ran.push(x.command);
      return { code: 0, output: "out:" + x.command + "\n" };
    },
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-ss", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }),
    ...deps,
  }, { text, mode: "acceptEdits", skills, ...(hooks ? { hooks: H.hooksFrom({ hooks }, "settings").list } : {}), ...extra });
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return m.content; return ""; };
  return { events, seen, told, hookCalls, ran };
}

test("SS9 in a chat: a PreSkillShellCommand hook blocks one injected command, the skill still loads; its input names the skill", async () => {
  const skill = sk("info", { body: "Where: !`pwd`\nGone: !`echo rm-me`" });
  const t = await job([say("", [call("skill", { skill: "info" }, "s1")]), say("done")], {
    skills: [skill], extra: { rules: { allow: ["Bash(pwd)", "Bash(echo *)"] } },
    hooks: { PreSkillShellCommand: [{ matcher: "Bash", hooks: [{ type: "command", command: "check" }] }] },
    hookRun: (input) => (/rm-me/.test(input.tool_input.command) ? { code: 2, stderr: "Destructive command blocked by hook" } : {}),
  });
  const txt = t.told("s1");
  assert.match(txt, /Where: out:pwd/);
  assert.match(txt, /Gone: \[not run: blocked by hook: Destructive command blocked by hook\]/);
  assert.ok(!t.ran.some((c) => /rm-me/.test(c)));
  const inp = t.hookCalls.find((x) => x.hook_event_name === "PreSkillShellCommand");
  assert.equal(inp.tool_name, "Bash"); assert.equal(inp.command_name, "info"); assert.equal(inp.command_source, "projectSettings"); assert.equal(inp.invoked_by, "claude");
  // (continue: false: the invocation fails and none of its commands runs.)
  const s = await job([say("", [call("skill", { skill: "info" }, "s2")]), say("done")], {
    skills: [sk("info", { body: "Where: !`pwd`\nGone: !`echo rm-me`" })], extra: { rules: { allow: ["Bash(pwd)", "Bash(echo *)"] } },
    hooks: { PreSkillShellCommand: [{ matcher: "Bash", hooks: [{ type: "command", command: "check" }] }] },
    hookRun: (input) => (/rm-me/.test(input.tool_input.command) ? { stdout: JSON.stringify({ continue: false, stopReason: "nope" }) } : {}),
  });
  assert.match(s.told("s2"), /Operation stopped by hook: nope/);
  assert.ok(!s.ran.some((c) => c === "pwd"));
});

test("SS10 in a chat: an off skill's /name says why; name-only is listed bare; the verify line is in the instructions; ultrathink raises effort", async () => {
  const skills = S.applySkillSettings([sk("gone"), sk("short"), sk("verify"), sk("deep", { body: "ultrathink: plan it." })], { overrides: { gone: "off", short: "name-only" } });
  const t = await job([say("ok")], { text: "/gone", skills });
  assert.ok(t.events.some((e) => e.type === "note" && /\/gone is turned off by skillOverrides/.test(e.text)));
  const first = JSON.stringify(t.seen[0].messages);
  assert.match(first, /- short\\n/);
  assert.doesNotMatch(first, /- gone/);
  assert.match(t.seen[0].messages[0].content, /Before each commit: this project has the skill \/verify\./);
  const u = await job([say("ok")], { text: "/deep", skills, extra: { model: "grok-4.7", effort: "low" } });
  const req = u.seen[u.seen.length - 1];
  assert.equal(req.effort, "xhigh");
});

test("SS11 in a chat: /skill-doctor shows the report and counts uses through the machine's store", async () => {
  const d = mkdtempSync(join(tmpdir(), "coder-ss11-"));
  try {
    const store = S.usageStore(join(d, "u.json"));
    await job([say("ok")], { text: "/short", skills: [sk("short"), sk("idle")], deps: { skillUsage: store } });
    assert.equal(store.get().short.uses, 1);
    const t = await job([say("ok")], { text: "/skill-doctor", skills: [sk("short"), sk("idle")], deps: { skillUsage: store } });
    const note = t.events.find((e) => e.type === "note" && /^Skill usage/.test(e.text));
    assert.ok(note);
    assert.match(note.text, /- short: .*used 1 time/);
    assert.match(note.text, /Never invoked[\s\S]*- idle/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
