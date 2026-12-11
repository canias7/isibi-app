// SKILLS MATCHED TO THE REFERENCE APP, PART 2 (2026-12-09, owner approved): the items left over from skills-match-1209.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { summaryMessage, contextUsage, COMPACT_SKILLS_NOTE, COMPACT_LEAD } from "../container/coder-compact.mjs";
import { readPlugin, pluginOptionValues } from "../container/local-plugins.mjs";

const here = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const AGENT = here("../container/coder-agent.mjs");
const PAGE = here("../public/coder.js");
const put = (f, t) => { mkdirSync(f.replace(/\/[^/]*$/, ""), { recursive: true }); writeFileSync(f, t); };

test("an inline skill gets Run in background while it runs (not background: false, not in a helper)", () => {
  assert.match(AGENT, /sk && !sk\.fork && sk\.background !== false && !subagent && sk\.model \? \{ skillBg: sk\.name \}/);
  assert.doesNotMatch(PAGE, /data-skill-bg="' \+ esc\(e\.skillBg\)/); // (no button on a Skill step since 2026-12-11: it is only for commands)
  assert.match(PAGE, /function skillBgNow\(e\)/);
  assert.match(PAGE, /localSend\(skillBgPrompt\(name\), \{ shown: 'Run \/' \+ name \+ ' in the background' \}\)/);
  assert.match(PAGE, /const skillBgPrompt = \(name\) => '\/subtask Finish the \//);
});

test("a skill's model lasts only while it runs: helpers, forks and compaction stay on the chat's model", () => {
  assert.match(AGENT, /if \(!modelBeforeSkill\) modelBeforeSkill = model; model = sk\.modelName;/);
  assert.match(AGENT, /model: m \|\| sessionModel\(\)/);
  assert.match(AGENT, /deps\.send\(\{ model: sessionModel\(\), \.\.\.\(effort \? \{ effort \} : \{\}\)/);
  assert.match(AGENT, /deps\.send\(\{ model: sessionModel\(\), \.\.\.summaryRequest\(/);
});

test("a skill's allowed-tools stay this turn's: never saved as a rule that could come back later", () => {
  const grant = AGENT.split("\n").find((l) => l.includes("for (const r of skillGrant(sk, skillVars(sk)))"));
  assert.ok(grant && /turnGrants\.push\(r\)/.test(grant) && !/rulesAdded|addRule|upRule/.test(grant));
  assert.match(AGENT, /const turnGrants = \[\], turnDenies = \[\];/);
});

test("compaction: the summary reminds that skills already ran, and a /name in it gives no permission", () => {
  const part = [{ role: "user", content: "Launching skill: fix\n\nSteps" }, { role: "assistant", content: "done" }];
  const m = summaryMessage("We ran /fix 12.", "the start", [], part);
  assert.ok(m.content.includes(COMPACT_SKILLS_NOTE));
  assert.ok(!summaryMessage("No skills.", "the start", [], [{ role: "user", content: "hi" }]).content.includes(COMPACT_SKILLS_NOTE));
  assert.match(AGENT, /!text\.includes\(COMPACT_LEAD\) && skillsMentioned\(text, skillList\)/);
  assert.ok(COMPACT_LEAD.length > 20);
});

test("/context says how many skills made the listing", () => {
  const ls = "The following skills are available for use with the skill tool:\n\n- a: does a\n- b\n- c: does c";
  const u = contextUsage({ messages: [{ role: "user", appNote: true, skillsList: ls, content: ls }], window: 100000 });
  assert.deepEqual(u.skillsListed, { listed: 3, described: 2 });
  assert.match(PAGE, /'Skills: ' \+ n \+ ' in the listing' \+ \(d < n \? ' \(' \+ d \+ ' with their description, '/);
  assert.match(PAGE, /cd-ctxc-sk/);
});

test("your own commands file named like a built-in command replaces it, listed once", () => {
  assert.match(PAGE, /function ownShadows\(\)/);
  assert.match(PAGE, /\.\.\.SLASH\.filter\(\(\[c\]\) => !sh\.has\(c\.slice\(1\)\.toLowerCase\(\)\)\)/);
  assert.match(PAGE, /ownShadows\(\)\.has\(m0\[1\]\.toLowerCase\(\)\) && \(LOCAL_TURN_CMDS\.test\(t\) \|\| LOCAL_PAGE_CMDS\.test\(t\)\)\) return localSend\(t\);/);
});

test("plugin ${user_config.KEY}: the saved value, else the declared default; a sensitive one a placeholder", () => {
  const home = mkdtempSync(join(tmpdir(), "uc-")), p = mkdtempSync(join(tmpdir(), "ucp-"));
  put(join(p, ".coder-plugin/plugin.json"), JSON.stringify({ name: "cfg", userConfig: { region: { type: "string", title: "R", description: "d", default: "eu" }, team: { type: "string", title: "T", description: "d", default: "a" }, token: { type: "string", title: "K", description: "d", sensitive: true } } }));
  put(join(p, "skills/go/SKILL.md"), "---\nname: go\n---\nRegion ${user_config.region}, team ${user_config.team}, key ${user_config.token}, other ${user_config.nope}");
  put(join(home, ".coder/settings.json"), JSON.stringify({ pluginConfigs: { "cfg@m": { options: { team: "core" } } } }));
  assert.deepEqual(pluginOptionValues(home, "cfg@m", JSON.parse(readFileSync(join(p, ".coder-plugin/plugin.json"), "utf8"))), { region: "eu", team: "core", token: "[sensitive option token]" });
  const body = readPlugin(home, "cfg@m", p).skills[0].body;
  assert.match(body, /Region eu, team core, key \[sensitive option token\], other \$\{user_config\.nope\}/);
});

test("/status lists the skill files with problems", () => {
  assert.match(PAGE, /async function statusCmd\(\)/);
  assert.match(PAGE, /'\\n\\nSkill files with problems\\n'/);
});

test("the page code names no other company", () => {
  assert.doesNotMatch(PAGE, /Claude|Anthropic/);
});
