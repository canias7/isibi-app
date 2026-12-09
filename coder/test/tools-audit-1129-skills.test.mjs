// THE SKILL TOOL'S GAPS AGAINST CLAUDE CODE'S SKILLS DOCS (tools audit, 2026-11-29; code.claude.com/docs/en/skills.md read
// that day): saved and plugin skills honor disable-model-invocation, user-invocable and hooks; the folder name invokes a
// skill that sets `name`; the reserved anthropic-skills namespace; a saved skill that clashes keeps its full name; the plugin
// variables; "/name" mid-message as permission; stacked skills; "already loaded"; skills re-attached after a summary; long
// injected output saved as Bash's is; the listing keeps every name within its budget. The model is stubbed: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const K = await import("../container/coder-skills.mjs");
const P = await import("../container/coder-plugins.mjs");
const C = await import("../container/coder-compact.mjs");
const A = await import("../container/coder-agent.mjs");
const ROOT = "/work/shop";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const skill = (text, name = "x") => K.skillFrom(text, name, ROOT + "/.coder/skills/" + name);

async function job(steps, { text = "go", skills = [], mode = "acceptEdits", exec = null, deps = {}, opts = {} } = {}) {
  const events = [], seen = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { if (exec) { const r = await exec(x); if (r) return r; } return /--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-1129", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false, ...deps,
  }, { text, mode, skills, ...opts });
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { events, seen, told };
}

test("SK6 a saved or plugin skill honors disable-model-invocation and user-invocable, and keeps its hooks (still asking)", () => {
  const hooks = "hooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n        - type: command\n          command: echo hi\n";
  const got = P.withOwnerSkills([], [
    { name: "mine", body: "---\ndisable-model-invocation: true\n---\nMine." },
    { name: "kit:bg", body: "---\nuser-invocable: false\n" + hooks + "---\nBg.", source: "plugin kit", plugin: "kit@m" },
  ]);
  assert.equal(got[0].model, false);
  assert.equal(got[0].user, true);
  assert.equal(got[0].owner, true);
  assert.equal(got[1].user, false);
  assert.equal(got[1].model, true);
  assert.ok(got[1].hooks, "the frontmatter hooks are kept, to register when it is invoked");
  assert.match(got[1].asks, /hooks/);
  assert.doesNotMatch(K.skillsListing(got), /- mine/);
  assert.equal(K.slashSkill("/kit:bg", got), null);
  assert.ok(K.slashSkill("/mine", got));
});

test("SK7 the folder name also invokes a skill whose frontmatter sets another name", () => {
  const s = skill("---\nname: deploy\ndescription: d\n---\nGo.", "deploy-staging");
  assert.equal(s.name, "deploy");
  assert.deepEqual(s.aliases, ["deploy-staging"]);
  assert.equal(K.slashSkill("/deploy-staging prod", [s]).skill, s);
  assert.equal(K.slashSkill("/deploy prod", [s]).args, "prod");
  assert.equal(K.skillNamed([s], "DEPLOY-STAGING"), s);
  assert.equal(skill("---\ndescription: d\n---\nGo.", "plain").aliases, undefined);
});

test("SK8 the anthropic-skills namespace is reserved; other names beginning with it, and synced, are as the docs say", () => {
  const dir = mkdtempSync(join(tmpdir(), "coder-sk8-"));
  try {
    const mk = (rel, text) => { mkdirSync(join(dir, rel, ".."), { recursive: true }); writeFileSync(join(dir, rel), text); };
    mk(".coder/skills/anthropic-skills/SKILL.md", "a");
    mk(".coder/skills/Synced/SKILL.md", "b");
    mk(".coder/skills/anthropic-skillset/SKILL.md", "---\ndescription: allowed\n---\nc");
    mk(".coder/skills/named/SKILL.md", "---\nname: anthropic-skills:pdf\n---\nd");
    mk(".coder/skills/named2/SKILL.md", "---\nname: anthropic-skills\n---\nd");
    mk(".coder/commands/anthropic-skills.md", "e");
    mk(".coder/commands/anthropic-skills/x.md", "f");
    mk(".coder/commands/ok.md", "g");
    const names = K.readSkills(dir).map((s) => s.name).sort();
    assert.deepEqual(names, ["anthropic-skillset", "ok"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // (A plugin may: "A plugin named anthropic-skills: it loads".)
  assert.ok(K.skillFrom("---\nname: anthropic-skills\n---\nx", "p", "/opt/coder-plugins/cache/m/p/1", { plugin: true }));
});

test("SK9 a saved skill whose name clashes stays reachable as /anthropic-skills:<name>; without a clash it answers to both", () => {
  const repo = [{ ...skill("---\ndescription: repo\n---\nRepo.", "deploy"), model: true, user: true }];
  const got = P.withOwnerSkills(repo, [{ name: "deploy", description: "saved", body: "Saved." }, { name: "notes", description: "n", body: "N." }]);
  assert.deepEqual(got.map((s) => s.name), ["deploy", "anthropic-skills:deploy", "notes"]);
  assert.equal(K.slashSkill("/deploy", got).skill.description, "repo");
  assert.equal(K.slashSkill("/anthropic-skills:deploy", got).skill.description, "saved");
  assert.equal(K.slashSkill("/anthropic-skills:notes", got).skill.name, "notes");
  assert.equal(K.slashSkill("/notes", got).skill.name, "notes");
  // (A plugin's that clashes is still left out: its name is plugin:skill.)
  assert.equal(P.withOwnerSkills(repo, [{ name: "deploy", body: "p", source: "plugin x", plugin: "x" }]).length, 1);
});

test("SK10 ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PLUGIN_DATA} in a plugin skill's text and allowed-tools; never in another's", async () => {
  const body = "---\nallowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/run *)\n---\nRun ${CLAUDE_PLUGIN_ROOT}/bin/run into ${CLAUDE_PLUGIN_DATA}/out";
  const [pl] = P.withOwnerSkills([], [{ name: "kit:run", body, source: "plugin kit", plugin: "kit@market", dir: "/opt/coder-plugins/cache/market/kit/1.0.0/skills/run" }]);
  assert.equal(pl.pluginRoot, "/opt/coder-plugins/cache/market/kit/1.0.0");
  assert.equal(pl.pluginData, "/opt/coder-plugins/data/kit-market");
  const vars = { pluginRoot: pl.pluginRoot, pluginData: pl.pluginData };
  assert.match(K.skillLoaded(pl, "", vars), /Run \/opt\/coder-plugins\/cache\/market\/kit\/1\.0\.0\/bin\/run into \/opt\/coder-plugins\/data\/kit-market\/out/);
  assert.deepEqual(K.skillGrant(pl, vars), ["Bash(/opt/coder-plugins/cache/market/kit/1.0.0/bin/run *)"]);
  // (The Worker's root and data are taken when given.)
  const [w] = P.withOwnerSkills([], [{ name: "kit:w", body: "x", plugin: "kit@m", source: "plugin kit", root: "/opt/coder-plugins/cache/m/kit/2", data: "/opt/coder-plugins/data/kit-m" }]);
  assert.equal(w.pluginRoot, "/opt/coder-plugins/cache/m/kit/2");
  // (A repository skill leaves them as written.)
  assert.match(K.skillLoaded(skill("${CLAUDE_PLUGIN_ROOT}/x", "r"), "", {}), /\$\{CLAUDE_PLUGIN_ROOT\}\/x/);
  // (The agent passes them for a plugin skill only, and the Worker sends them.)
  assert.match(read("container/coder-agent.mjs"), /sk && sk\.plugin && sk\.pluginRoot \? \{ pluginRoot: sk\.pluginRoot \}/);
  assert.match(read("src/coder-plugins.mjs"), /root: pluginRootOf\(p\.marketplace, p\.name, p\.version \|\| "unknown"\), data: pluginDataOf\(pluginId\(p\)\)/);
});

test("SK11 '/name' after plain text, as a separate word, lets Coder invoke even a disable-model-invocation skill that message", async () => {
  const sk = { ...skill("---\ndescription: ship it\ndisable-model-invocation: true\n---\nShip steps.", "deploy") };
  assert.deepEqual([...K.skillsMentioned("go ahead and /deploy to staging", [sk])], ["deploy"]);
  assert.deepEqual([...K.skillsMentioned("go ahead and /deploy, please", [sk])], []);
  assert.deepEqual([...K.skillsMentioned("see x/deploy", [sk])], []);
  const ok = await job([say("", [call("skill", { skill: "deploy" }, "s1")]), say("done")], { text: "go ahead and /deploy to staging", skills: [sk] });
  assert.match(ok.told("s1"), /^Launching skill: deploy\n\n[\s\S]*Ship steps\./);
  const no = await job([say("", [call("skill", { skill: "deploy" }, "s1")]), say("done")], { text: "go ahead and deploy to staging", skills: [sk] });
  assert.match(no.told("s1"), /^The skill deploy can only be run by the owner/); // (2026-12-09, skills-match-1209 S3)
});

test("SK12 stacked skills: '/write-tests /fix-issue 123' loads both, each with 123; at most the first plus five; a forked one ends it", async () => {
  const mk = (n, extra = "") => ({ ...skill("---\ndescription: " + n + "\n" + extra + "---\n" + n + " for $ARGUMENTS", n) });
  const wt = mk("write-tests"), fi = mk("fix-issue"), fk = mk("review", "context: fork\n");
  const r = K.slashSkill("/write-tests /fix-issue 123", [wt, fi]);
  assert.deepEqual([r.skill.name, r.more.map((s) => s.name), r.args], ["write-tests", ["fix-issue"], "123"]);
  const many = ["a", "b", "c", "d", "e", "f", "g"].map((n) => mk(n));
  const m = K.slashSkill("/a /b /c /d /e /f /g x", many);
  assert.equal(m.more.length, 5);
  assert.equal(m.args, "/g x");
  const f = K.slashSkill("/write-tests /review /fix-issue 1", [wt, fi, fk]);
  assert.deepEqual([f.more.length, f.args], [0, "/review /fix-issue 1"]);
  const j = await job([say("done")], { text: "/write-tests /fix-issue 123", skills: [wt, fi] });
  const notes = j.seen[0].messages.filter((x) => x.role === "user" && /^<command-name>/.test(String(x.content))).map((x) => x.content);
  assert.equal(notes.length, 2);
  assert.match(notes[0], /^<command-name>\/write-tests<\/command-name>\n[\s\S]*write-tests for 123/);
  assert.match(notes[1], /^<command-name>\/fix-issue<\/command-name>\n[\s\S]*fix-issue for 123/);
});

test("SK13 re-invoking a skill with the same rendered text gives a short 'already loaded' note; new arguments load it again", async () => {
  const sk = { ...skill("---\ndescription: d\n---\nSteps for $ARGUMENTS", "steps") };
  const j = await job([say("", [call("skill", { skill: "steps", args: "a" }, "s1")]), say("", [call("skill", { skill: "steps", args: "a" }, "s2")]), say("", [call("skill", { skill: "steps", args: "b" }, "s3")]), say("done")], { skills: [sk] });
  assert.match(j.told("s1"), /Steps for a/);
  assert.equal(j.told("s2"), K.alreadyLoaded("steps"));
  assert.match(j.told("s3"), /Steps for b/);
});

test("SK14 after a summary, each skill's last invocation is re-attached: 5,000 tokens each, 25,000 in all, newest first", () => {
  const big = (c) => c.repeat(30_000);
  const msgs = [
    { role: "tool", tool_call_id: "1", content: "Launching skill: old\n\nOld v1" },
    { role: "user", appNote: true, content: "<command-name>/slash</command-name>\nSlash text" },
    { role: "tool", tool_call_id: "2", content: "Launching skill: old\n\nOld v2" },
    { role: "user", appNote: true, content: "<command-name>/failed</command-name>\n(Note from Coder's app: the skill did not load: x)" },
    ...["a", "b", "c", "d", "e", "f"].map((n, i) => ({ role: "tool", tool_call_id: "b" + i, content: "Launching skill: " + n + "\n\n" + big(n) })),
  ];
  const out = C.skillsReattached(msgs);
  const names = out.map((m) => m.skillLoad);
  // (25,000 tokens = five whole 5,000-token pieces: the newest five; the older ones are dropped.)
  assert.deepEqual(names, ["b", "c", "d", "e", "f"]);
  assert.ok(out.every((m) => m.content.length < 20_000 + 300 && m.appNote));
  assert.ok(out[4].content.includes("their first 5,000 tokens"));
  const small = C.skillsReattached(msgs.slice(0, 4));
  assert.deepEqual(small.map((m) => m.skillLoad), ["slash", "old"]);
  assert.match(small[1].content, /Old v2$/);
  assert.equal(small[1].skillText, "Old v2");
  // (Found again at a later summary, and counted as in context for "already loaded".)
  assert.deepEqual(C.skillsReattached(small).map((m) => m.skillLoad), ["slash", "old"]);
  assert.ok(K.skillInContext(small, "old", "Old v2"));
  assert.equal((read("container/coder-agent.mjs").match(/for \(const m of skillsReattached\((?:part|history)\)\) convo\.push\(m\)/g) || []).length, 2);
});

test("SK15 an injected command's long output comes back as Bash's saved file and preview, not cut", async () => {
  const sk = { ...skill("---\ndescription: d\nallowed-tools: Bash(make-log)\n---\nLog:\n!`make-log`", "logs") };
  const long = "line\n".repeat(10_000);
  const j = await job([say("", [call("skill", { skill: "logs" }, "s1")]), say("done")], { skills: [sk], exec: async (x) => (x.command === "make-log" ? { code: 0, output: long } : null), deps: { saveText: () => "/tmp/coder-out/skill-1.txt" } });
  const t = j.told("s1");
  assert.match(t, /<persisted-output>\nOutput too large \([^)]+\)\. Full output saved to: \/tmp\/coder-out\/skill-1\.txt\n\nPreview \(first 2KB\):/);
  assert.doesNotMatch(t, /output cut at 30,000/);
  assert.ok(t.length < 5_000);
});

test("SK16 the listing keeps every skill's name, dropping descriptions (least used first) to fit 1% of the context window", () => {
  const list = Array.from({ length: 300 }, (_, i) => ({ name: "s" + i, description: "describes skill number " + i + " at some length to fill the budget", model: true, user: true }));
  list[299].uses = 5;
  const full = K.skillsListing(list);
  const fit = K.skillsListing(list, { budget: 4000 });
  for (let i = 0; i < 300; i++) assert.match(fit, new RegExp("^- s" + i + "(:|$)", "m"));
  assert.ok(fit.length < full.length);
  assert.ok(fit.length <= 4000 + 200);
  assert.match(fit, /^- s299: describes skill number 299/m);
  assert.match(fit, /^- s298$/m);
  assert.equal(K.listingBudget(500_000), 20_000);
  assert.ok(K.SKILLS_MAX >= 1000 && K.SKILL_TEXT_MAX === K.SKILL_FILE_MAX);
  assert.equal(P.withOwnerSkills([], Array.from({ length: 150 }, (_, i) => ({ name: "o" + i, body: "b" }))).length, 150);
  assert.doesNotMatch(read("container/coder-plugins.mjs"), /out\.slice\(0, 100\)/);
});
