// SKILLS MATCHED TO THE REFERENCE APP, 2026-12-09 (owner: "for the skill ... just add everything that works in local ... match
// for everything"): batch 6's S1..S18 and the local S19+ items. Each test names its item.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  nameRefusal, nameOk, readSkills, skillFrom, skillMissText, pluginSkillByBare, skillsMentioned, mentionedSkillsNote,
  nestedSkillRoots, gitignorePatterns, gitIgnored, renderSkill, controlCharsIn, bodyPieces, skillGrant, skillIssues,
  skillIssueText, skillFilesSig, changedSkillFile, withSkillImports, metaKey, listingBudget, ARG_NAMES_MAX, pathsMatch,
  frontMatter, slashSkill, SKILL_DESC_MAX,
} from "../container/coder-skills.mjs";
import { applySkillSettings, overrideOffText, listingBudgetFor, LISTING_FALLBACK_CHARS } from "../container/coder-skill-settings.mjs";
import { readPlugin } from "../container/local-plugins.mjs";

const here = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const tmp = () => mkdtempSync(join(tmpdir(), "sk1209-"));
const put = (f, t) => { mkdirSync(f.replace(/\/[^/]*$/, ""), { recursive: true }); writeFileSync(f, t); };
const AGENT = here("../container/coder-agent.mjs");
const PAGE = here("../public/coder.js");

test("S1 an unknown /name goes to the model with a note; an unavailable built-in says 'isn’t available in this environment.'", () => {
  assert.match(PAGE, /function unknownCmdNote\(name\)/);
  assert.match(PAGE, /if \(u\) return localSend\(unknownCmdNote\(u\.name\) \+ t, \{ shown: t \}\);/);
  assert.match(PAGE, /' isn’t available in this environment\.'/);
  assert.doesNotMatch(PAGE, /isn’t available in a local chat yet/);
  assert.match(PAGE, /is not a command or skill in this chat, so nothing ran for it/);
});

test("S2 'Unknown skill' suggests the full name: a plugin skill's bare name, a wrong anthropic-skills: prefix", () => {
  const skills = [{ name: "tools:deploy", plugin: "tools@m", source: "plugin tools", model: true, user: true }, { name: "notes", model: true, user: true }];
  assert.equal(skillMissText("deploy", skills), "Unknown skill: deploy. Did you mean tools:deploy?");
  assert.equal(skillMissText("anthropic-skills:notes", skills), "Unknown skill: anthropic-skills:notes. Did you mean notes?");
  assert.equal(skillMissText("nothing", skills), "Unknown skill: nothing");
  // (Two plugins with the same short name: no guess.)
  assert.equal(pluginSkillByBare([...skills, { name: "other:deploy", plugin: "o", model: true }], "deploy"), null);
  // (Mid-message /deploy finds the one plugin skill by its bare name.)
  assert.deepEqual([...skillsMentioned("please run /deploy now", skills)], ["tools:deploy"]);
  assert.match(AGENT, /skillMissText\(nm, skillList, \{ found: sk, failed:/);
});

test("S3 a disable-model-invocation skill: Coder is told to ask the owner to run it, not to copy its workflow", () => {
  const sk = { name: "release", model: false, user: true };
  const t = skillMissText("release", [sk], { found: sk });
  assert.match(t, /can only be run by the owner/);
  assert.match(t, /ask the owner to run \/release/);
  assert.match(t, /Do not do its steps yourself or copy its workflow/);
  assert.doesNotMatch(t, /Unknown skill/);
  // (A hidden one, user-invocable false too, stays unknown.)
  assert.match(skillMissText("x", [], { found: { name: "x", model: false, user: false } }), /^Unknown skill: x/);
});

test("S4 a skill of a plugin that failed to load: 'the plugin could not be loaded', not unknown", () => {
  const t = skillMissText("broken:lint", [], { failed: [{ plugin: "broken", why: "its folder is missing" }] });
  assert.match(t, /belongs to the plugin broken, which could not be loaded \(its folder is missing\)/);
  assert.match(t, /It is not uninstalled/);
  assert.match(here("../container/local-plugins.mjs"), /fail\(x, "its folder is missing"\)/);
  assert.match(here("../container/coder-local.mjs"), /failedPlugins: Array\.isArray\(plugins\.failed\)/);
  assert.match(here("../container/server.mjs"), /failedPlugins: Array\.isArray\(body\.failedPlugins\)/);
});

test("S5 two skills of one name: the first is used and the owner is told both files; a symlinked folder loads once", () => {
  const r = tmp();
  put(join(r, ".coder/skills/fmt/SKILL.md"), "---\ndescription: Format\n---\nFormat it.");
  put(join(r, ".coder/commands/fmt.md"), "Other fmt");
  const real = join(r, "shared/one");
  put(join(real, "SKILL.md"), "---\nname: one\ndescription: One\n---\nOne.");
  symlinkSync(real, join(r, ".coder/skills/a-link"));
  symlinkSync(real, join(r, ".coder/skills/b-link"));
  const issues = [];
  const got = readSkills(r, { issues });
  assert.equal(got.filter((s) => s.name === "fmt").length, 1);
  assert.equal(got.find((s) => s.name === "fmt").description, "Format");
  assert.equal(got.filter((s) => s.name === "one").length, 1);
  const d = issues.find((x) => x.kind === "duplicate");
  assert.ok(d && d.files[0].endsWith("skills/fmt/SKILL.md") && d.files[1].endsWith("commands/fmt.md"));
  assert.match(skillIssueText(d), /^Two skills are named fmt: .* and .*\. The first one is used\.$/);
  // (A plugin with two folders of one skill name.)
  const p = tmp();
  put(join(p, ".coder-plugin/plugin.json"), JSON.stringify({ name: "pk", skills: ["./more"] }));
  put(join(p, "skills/x/SKILL.md"), "---\nname: same\n---\nA");
  put(join(p, "more/y/SKILL.md"), "---\nname: same\n---\nB");
  const pl = readPlugin(tmp(), "pk@m", p);
  assert.equal(pl.skills.filter((s) => s.name === "pk:same").length, 1);
  assert.equal(pl.skillIssues[0].kind, "duplicate");
});

test("S6 skill names: only the characters the reference refuses are refused, and the owner is told", () => {
  assert.equal(nameRefusal("my skill"), "");
  assert.equal(nameRefusal("café-notes"), "");
  assert.match(nameRefusal("a​b"), /zero-width/);
  assert.match(nameRefusal("a‮b"), /direction/);
  assert.match(nameRefusal("x"), /private-use/);
  assert.match(nameRefusal("a  b"), /blank/);
  assert.match(nameRefusal(" a"), /blank/);
  assert.match(nameRefusal("a b"), /blank/);
  assert.match(nameRefusal("a<b"), /< or >/);
  assert.equal(nameOk("a/b"), false);
  const r = tmp();
  put(join(r, ".coder/skills/bad​name/SKILL.md"), "x");
  put(join(r, ".coder/skills/good/SKILL.md"), "---\nname: \"we<ird\"\n---\nbody");
  put(join(r, ".coder/skills/café/SKILL.md"), "---\nname: Café Notes\n---\nbody");
  const issues = [];
  const got = readSkills(r, { issues });
  assert.deepEqual(got.map((s) => s.name).sort(), ["Café Notes", "good"]);
  assert.equal(issues.filter((x) => x.kind === "name").length, 2);
  assert.match(skillIssueText(issues.find((x) => x.name === "bad​name")), /Skill name refused: "bad\\u200bname"/);
  // (A /name typed with letters outside A-Z.)
  assert.equal(slashSkill("/café args", [{ name: "café", user: true, model: true, body: "" }]).skill.name, "café");
});

test("S7 nested skill discovery skips folders the .gitignore files ignore", () => {
  const r = tmp();
  put(join(r, ".gitignore"), "# deps\ngenerated/\n/out\n");
  put(join(r, "pkg/.gitignore"), "cache\n");
  for (const d of ["generated/lib", "out", "app", "pkg/cache", "pkg/src"]) mkdirSync(join(r, d, ".coder/skills"), { recursive: true });
  assert.deepEqual(nestedSkillRoots(r).sort(), ["app", "pkg/src"]);
  assert.equal(gitIgnored([{ at: "", pats: gitignorePatterns("/build\n") }], "a/build"), false);
  assert.equal(gitIgnored([{ at: "", pats: gitignorePatterns("build\n!keep\n") }], "a/build"), true);
});

test("S8 a description over 1,536 characters is cut and the owner warned", () => {
  const issues = [];
  const sk = skillFrom("---\ndescription: " + "d".repeat(1600) + "\n---\nbody", "long", "/x/long", { issues });
  assert.equal(sk.description.length, SKILL_DESC_MAX);
  assert.equal(issues[0].kind, "cut");
  assert.match(skillIssueText(issues[0]), /is 1600 characters, so the skill listing cuts it at 1536/);
  assert.match(AGENT, /skillIssues\(deps\.root, \{ home: local && local\.home/);
});

test("S9 @path imports in a skill: files in its folder or the project are put in, code is skipped, four hops", () => {
  const r = tmp();
  const dir = join(r, ".coder/skills/doc");
  put(join(dir, "SKILL.md"), "x");
  put(join(dir, "ref.md"), "REF TEXT\n@deep.md");
  put(join(dir, "deep.md"), "DEEP TEXT");
  put(join(r, "README.md"), "PROJECT README");
  const out = withSkillImports("Read @ref.md first.\nAlso @/" + join(r, "README.md").slice(1) + "\n`@ref.md` in code\n```\n@ref.md\n```\nMail me@x.com @/etc/passwd", { dir }, { root: r });
  assert.match(out, /Read @ref\.md first\.\nREF TEXT\n@deep\.md\nDEEP TEXT/);
  assert.match(out, /PROJECT README/);
  assert.equal(out.split("REF TEXT").length, 2);
  assert.doesNotMatch(out, /root:/);
  assert.equal(withSkillImports("@ref.md", { dir: "(saved: no folder)" }), "@ref.md");
  assert.match(AGENT, /withSkillImports\(r\.text, sk, \{ root: String\(deps\.root \|\| ""\) \}\)/);
});

test("S10 a skill file changing mid-turn runs ConfigChange (source skills); a block skips the reload", () => {
  const r = tmp();
  put(join(r, ".coder/skills/a/SKILL.md"), "one");
  const a = skillFilesSig(r);
  put(join(r, ".coder/skills/a/SKILL.md"), "one two");
  utimesSync(join(r, ".coder/skills/a/SKILL.md"), new Date(), new Date(Date.now() + 5000));
  const b = skillFilesSig(r);
  assert.notEqual(a.sig, b.sig);
  assert.ok(changedSkillFile(a, b).endsWith(".coder/skills/a/SKILL.md"));
  put(join(r, ".coder/commands/new.md"), "c");
  assert.ok(changedSkillFile(b, skillFilesSig(r)).endsWith("commands/new.md"));
  assert.match(AGENT, /runHooks\("ConfigChange", "skills", \{ source: "skills"/);
  assert.match(AGENT, /if \(blocked\) emit\(\{ type: "note", text: scrub\("A ConfigChange hook blocked reloading the skills/);
});

test("S11 a ! command with a raw control character is refused with where it is; CRLF ``` ! blocks work", async () => {
  assert.equal(controlCharsIn("echo a\tb\nc"), "");
  assert.equal(controlCharsIn("echo a\x07b"), "U+0007 at line 1, column 7");
  const r = await renderSkill({ name: "s", dir: "/x", body: "Before !`echo a\x1bb` after" }, "", { run: async () => ({ output: "ran" }) });
  assert.match(r.error, /it holds a raw control character other than tab and newline \(U\+001B at line 1, column 7\)/);
  const pieces = bodyPieces("x\r\n```!\r\necho one\r\necho two\r\n```\r\ny");
  assert.deepEqual(pieces.filter((p) => p.cmd).map((p) => p.cmd), ["echo one\necho two"]);
});

test("S12 display-name, default-enabled, fallback and metadata in kebab, snake or camel case", () => {
  assert.equal(metaKey({ displayName: "A" }, "display-name"), "A");
  assert.equal(metaKey({ display_name: "B" }, "display-name"), "B");
  const sk = skillFrom("---\ndisplayName: Pretty Name\ndefault_enabled: false\nfallback: other\nmetadata:\n  ownerTeam: core\n---\nbody", "p", "/x/p");
  assert.equal(sk.displayName, "Pretty Name");
  assert.equal(sk.defaultEnabled, false);
  assert.equal(sk.fallback, "other");
  assert.deepEqual(sk.metadata, { "owner-team": "core" });
  const [off] = applySkillSettings([sk]);
  assert.equal(off.override, "off");
  assert.equal(off.defaultOff, true);
  assert.match(overrideOffText("p", true), /off by default \(default-enabled: false/);
  const [on] = applySkillSettings([sk], { overrides: { p: "on" } });
  assert.equal(on.override, undefined);
});

test("S13 skill files that failed to load are listed for the Skills page and the chat", () => {
  const r = tmp();
  put(join(r, ".coder/skills/yaml/SKILL.md"), "---\n- x\ny: 1\n---\nbody");
  put(join(r, ".coder/skills/big/SKILL.md"), "x".repeat(300 * 1024));
  const t = skillIssues(r).map(skillIssueText);
  assert.ok(t.some((x) => /yaml\/SKILL\.md \(its frontmatter is not valid YAML/.test(x)));
  assert.ok(t.some((x) => /big\/SKILL\.md \(it is over 256 KB\)/.test(x)));
  assert.match(here("../container/coder-local.mjs"), /issues: issues\.slice\(0, 50\)/);
  assert.match(here("../public/coder-plugins.js"), /sk-issue/);
});

test("S14 a forked skill with background: false stays in the conversation (no Run in background)", () => {
  assert.match(AGENT, /\.\.\.\(sk\.background === false \? \{ keep_in_chat: true \} : \{\}\)/);
  assert.match(here("../container/coder-agents.mjs"), /const canMove = !bgVerb && !k\.isSub && args\.keep_in_chat !== true/);
});

test("S15 allowed-tools never pre-approves a question tool", () => {
  assert.deepEqual(skillGrant({ allowed: ["Bash(git *)", "ask_user", "AskUserQuestion", "read"], dir: "/x" }), ["Bash(git *)", "read"]);
});

test("S16 injected commands on a first load, in a subagent or a fork run without the skill's own hooks", () => {
  assert.match(AGENT, /const withoutOwn = !loadedBefore \|\| !!subagent \|\| !!sk\.fork;/);
  assert.match(AGENT, /command_source: source, invoked_by: by \}, call, null, skipOwn\);/);
  assert.match(AGENT, /hooksFor\(typeof skip === "function" \? hookList\.filter\(\(h\) => !skip\(h\)\) : hookList/);
});

test("S17 in Auto, a skill's ! command is judged by the default-mode rules and one needing approval doesn't run while loading", () => {
  assert.match(AGENT, /const skMode = \(\) => \(modeNow\(\) === "auto" \? "default" : modeNow\(\)\);/);
  assert.match(AGENT, /Before you follow this skill, run this command with bash/);
});

test("S18 up to 64 argument names, each up to 64 characters", () => {
  const names = Array.from({ length: 70 }, (_, i) => "a" + i);
  const sk = skillFrom("---\narguments: [" + names.join(", ") + ", " + "z".repeat(65) + "]\n---\n$a0", "s", "/x");
  assert.equal(ARG_NAMES_MAX, 64);
  assert.equal(sk.argNames.length, 64);
  assert.ok(!sk.argNames.includes("z".repeat(65)));
});

test("S19 the listing budget falls back to 8,000 characters; a fork in a subagent returns to it; preload warnings", () => {
  assert.equal(listingBudget(0), 8000);
  assert.equal(listingBudgetFor(0, {}), LISTING_FALLBACK_CHARS);
  assert.match(AGENT, /run_in_background: !subagent && sk\.background !== false/);
  assert.match(here("../container/coder-agents.mjs"), /did not preload the skill/);
});

test("S19 /skill names typed mid-message: Coder is told they are skills, owner-only ones too", () => {
  const skills = [{ name: "ship", model: false, user: true }, { name: "lint", model: true, user: true }];
  const n = mentionedSkillsNote("first do this then /ship and /lint", skills);
  assert.match(n, /\/ship, \/lint are skills/);
  assert.match(n, /even for a skill only the owner may run/);
  assert.equal(mentionedSkillsNote("/lint now", skills), "");
  assert.match(AGENT, /const mn = mentionedSkillsNote\(text, skillList\)/);
});

test("S19 CRLF frontmatter keeps its fields; nested braces in paths; a '.' plugin skills path", () => {
  const { meta } = frontMatter("---\r\nname: crlf\r\npaths: src/**/*.ts\r\n---\r\nbody");
  assert.equal(meta.name, "crlf");
  assert.equal(pathsMatch({ paths: ["src/{a,b/{c,d}}/*.ts"] }, "src/b/d/x.ts"), true);
  assert.equal(pathsMatch({ paths: ["src/{a,b/{c,d}}/*.ts"] }, "src/a/x.ts"), true);
  const p = tmp();
  put(join(p, ".coder-plugin/plugin.json"), JSON.stringify({ name: "solo", skills: "." }));
  put(join(p, "SKILL.md"), "---\nname: review\ndescription: Review\n---\nbody");
  assert.deepEqual(readPlugin(tmp(), "solo@m", p).skills.map((s) => s.name), ["solo:review"]);
});

test("the page code names no other company", () => {
  assert.doesNotMatch(PAGE, /Claude|Anthropic/);
});
