// THE FIXES OF THE PLUGIN AND SKILL FINDINGS (2026-12-22; docs/tool-by-tool.md, section 16): what plugins-limits-1222.test.mjs can't
// show on this machine, a Windows folder's paths first of all (PSW1, PSW2), read here with Windows spellings on any system; then
// the rules on a skill with two names, the YAML that doesn't parse, and the account's own skills and cards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isFullPath, relInside } from "../container/coder-winpath.mjs";
import * as K from "../container/coder-skills.mjs";
import * as Y from "../container/coder-yaml.mjs";
import * as SET from "../container/coder-skill-settings.mjs";
import { parseRule } from "../container/coder-perms.mjs";
import { inputCheckFor } from "../container/coder-inputs.mjs";
import { withOwnerSkills, pluginTool } from "../container/coder-plugins.mjs";
import { lspConfigError } from "../container/coder-lsp-plugins.mjs";
import * as W from "../src/coder-plugins.mjs";
import { execFileSync } from "node:child_process";
import { listedDirs, listedSkillDirs, localFileProblem } from "../container/coder-listed-dirs.mjs";

const put = (f, t) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, t); };
const temp = (fn) => { const d = mkdtempSync(join(tmpdir(), "psfix-")); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };

test("PSW1, PSW2: a full path and a path inside a folder, in every Windows spelling", () => {
  for (const p of ["/x", "D:\\a\\x", "D:/a/x", "\\\\server\\share\\x"]) assert.ok(isFullPath(p), p);
  for (const p of ["x", "./x", "D:x", "(saved: no folder)", "", null]) assert.ok(!isFullPath(p), String(p));
  assert.equal(relInside("D:\\a\\proj", "D:\\a\\proj\\web\\page.txt"), "web/page.txt");
  assert.equal(relInside("D:\\a\\proj", "d:/A/Proj/web/page.txt"), "web/page.txt");
  assert.equal(relInside("D:\\a\\proj", "/d/a/proj/web/page.txt"), "web/page.txt");
  assert.equal(relInside("D:\\a\\proj\\", "D:\\a\\proj"), "");
  assert.equal(relInside("D:\\a\\proj", "D:\\a\\project\\x"), null);
  assert.equal(relInside("D:\\a\\proj", "D:\\a\\proj\\..\\other\\x"), null, "never out of it with ..");
  assert.equal(relInside("\\\\srv\\s\\proj", "\\\\SRV\\s\\proj\\a\\b"), "a/b");
  assert.equal(relInside("/home/a", "/home/a/b/c"), "b/c");
  assert.equal(relInside("/home/a", "/home/A/b"), null, "a Mac's or Linux's letters count");
  assert.equal(relInside("/home/a", "/home/ab"), null);
  assert.equal(relInside("/", "/x"), "x");
});

test("PSW1: a skill in a Windows folder is told its folder; the Skills page names its file from the project", () => {
  const dir = "D:\\a\\proj\\.coder\\skills\\one", sk = K.skillFrom("---\ndescription: One\n---\nTEXT", "one", dir);
  assert.match(K.skillLoaded(sk), /^Base directory for this skill: D:\\a\\proj\\\.coder\\skills\\one\n/);
  assert.match(K.skillLoaded({ ...sk, dir: "(saved: no folder)" }), /^This skill has no folder of its own/);
  assert.equal(K.skillEventList([sk], "D:\\a\\proj")[0].file, ".coder/skills/one/SKILL.md");
  assert.equal(K.skillEventList([{ ...sk, source: "personal", dir: "C:\\Users\\ana\\.coder\\skills\\one" }], "D:\\a\\proj", undefined, { home: "C:\\Users\\ana" })[0].file, "~/.coder/skills/one/SKILL.md");
  assert.equal(K.skillLoaded({ ...sk, body: "cat ${CLAUDE_SKILL_DIR}/a.txt" }).split("\n\n")[1], "cat D:/a/proj/.coder/skills/one/a.txt", "no \\ for Git Bash to take as an escape");
  assert.equal(lspConfigError({ command: "C:\\Program Files\\ls.exe", extensionToLanguage: { ".x": "x" } }), "");
  assert.equal(K.mainCheckoutOf("D:\\a\\proj\\.coder\\worktrees\\fix-1"), "D:\\a\\proj");
  assert.equal(K.mainCheckoutOf("/a/proj/.coder/worktrees/fix-1"), "/a/proj");
  assert.equal(K.mainCheckoutOf("D:\\a\\proj"), "");
});

test("PS4: a rule on either of a skill's names holds, whichever it is called by; an allow rule only for the listed one", () => {
  const sk = K.skillFrom("---\nname: named-x\ndescription: X\n---\nX", "folder-x", "/p/.coder/skills/folder-x");
  assert.deepEqual(sk.aliases, ["folder-x"]);
  for (const kind of ["deny", "ask"]) {
    for (const r of ["Skill(folder-x)", "Skill(named-x)", "Skill(folder-*)", "Skill(skill:folder-x)"]) assert.equal(K.skillRule({ [kind]: [r] }, kind, sk, parseRule), r, kind + " " + r);
    assert.equal(K.skillRule({ [kind]: ["Skill(other)"] }, kind, sk, parseRule), "");
  }
  assert.equal(K.skillRule({ allow: ["Skill(folder-x)"] }, "allow", sk, parseRule), "");
  assert.equal(K.skillRule({ allow: ["Skill(named-x)"] }, "allow", sk, parseRule), "Skill(named-x)");
  // An account's skill answers to its full name too.
  const [saved] = withOwnerSkills([], [{ name: "pdf", description: "d", body: "B", source: "saved" }]);
  assert.equal(K.skillRule({ deny: ["Skill(anthropic-skills:*)"] }, "deny", saved, parseRule), "Skill(anthropic-skills:*)");
});

test("PS8: the folders above, up to the one with .git; none of them outside a repository", () => temp((d) => {
  const app = join(d, "repo", "pkg", "app");
  mkdirSync(app, { recursive: true });
  assert.deepEqual(K.skillRootsOf(app), [app]);
  writeFileSync(join(d, "repo", ".git"), "gitdir: elsewhere\n");
  assert.deepEqual(K.skillRootsOf(app), [app, join(d, "repo", "pkg"), join(d, "repo")]);
  for (const x of ["a", "b"]) put(join(d, x, "cli", ".coder", "skills", "verify", "SKILL.md"), x.toUpperCase());
  put(join(d, "a", "cli", ".coder", "commands", "home.md"), "CMD");
  const list = K.readChatSkills(app, { added: [join(d, "a", "cli"), join(d, "b", "cli")], taken: ["home"] });
  assert.deepEqual(list.map((s) => [s.name, s.body]), [["verify", "A"], ["b/cli:verify", "B"]], "the first added keeps the name; a command of a taken name is left out");
}));

test("PS8 on Windows: a folder added by its Windows path is taken, never a whole drive nor a path with ..", async () => {
  const { extraDirsOf } = await import("../container/server.mjs");
  const seen = async (l) => l.map((x) => (x.includes("gone") ? "" : x));
  const got = await extraDirsOf(["D:\\work\\cli", "D:/work/two", "C:\\", "D:\\a\\..\\b", "D:\\gone", "rel\\x"], "C:\\Users\\ana", { seen });
  assert.deepEqual([[...got], got.missing], [["D:\\work\\cli", "D:/work/two"], ["D:\\gone"]]);
});

test("PS10: $N is one digit, and stays after one or two capitals", () => {
  const t = (body, args) => K.skillLoaded({ body, dir: "" }, args).split("\n\n").slice(1).join("\n\n");
  const many = Array.from({ length: 22 }, (_, k) => "w" + k).join(" ");
  assert.equal(t("$20 $1 $ARGUMENTS[20]", many), "$20 w1 w20");
  assert.equal(t("ID$1 US$0 USD$0 x$0 X1$0 $0", "a b"), "ID$1 US$0 USDa xa X1a a");
  assert.equal(t("AB\\$0 $0", "a"), "AB$0 a");
});

test("PS21: a quote, [ or { that never closes leaves no field set; a bracketed word in a sentence is still text", () => {
  for (const v of ["\"never closed", "'never closed", "[x", "{x"]) assert.equal(Y.yamlParse("a: b\nname: " + v), undefined, v);
  assert.equal(Y.yamlParse("- [x"), undefined);
  assert.deepEqual(Y.yamlParse("a: [BETA] Does things\nb: \"q\" # c\nc: [x, y]\nd: 'it''s'\ne: Say [x"), { a: "[BETA] Does things", b: "q", c: ["x", "y"], d: "it's", e: "Say [x" });
});

test("PS6, PS22: the person's own skill settings under the project's; names in any alphabet, however é was typed", () => {
  const repo = SET.withUserSkillSettings({ skillOverrides: { a: "on" }, listFraction: null }, { skillOverrides: { a: "off", "cafe\u0301": "off", "日本": "name-only" }, disableSkillShellExecution: true, disableBundledSkills: true, skillListingBudgetFraction: 0.5 });
  assert.deepEqual({ ...repo }, { skillOverrides: { a: "on", "caf\u00e9": "off", "日本": "name-only" }, listFraction: 0.5, skillShellOff: true, bundledOff: true });
  assert.equal(SET.withUserSkillSettings({ listFraction: 0.1 }, { skillListingBudgetFraction: 0.5 }).listFraction, 0.1);
  assert.equal(SET.applySkillSettings([{ name: "caf\u00e9", model: true, user: true }], { overrides: repo.skillOverrides })[0].override, "off");
  assert.equal(SET.withUserSkillSettings({ x: 1 }, null).x, 1);
});

test("PS11, PS12: the input checks", () => {
  const bad = (n, a, re) => assert.match(String(inputCheckFor(n)(a).error), re, n + " " + JSON.stringify(a));
  bad("skill", {}, /InputValidationError: skill failed[\s\S]*required parameter `skill` is missing/);
  bad("skill", { skill: "x", args: { a: 1 } }, /`args` type is expected as `string`/);
  assert.equal(inputCheckFor("skill")({ skill: "x", bogus: 1 }).error, undefined);
  bad("search_plugins", { query: "x" }, /unexpected parameter `query`/);
  bad("tool_search", { query: "x", bogus: 1 }, /unexpected parameter `bogus`/);
  bad("propose_skills", { skills: [{ name: "a", instructions: "b" }] }, /description` is missing/);
  assert.equal(inputCheckFor("suggest_connectors")({}).error, undefined);
});

function bucketOf() { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); } }; }
const route = async (b, parts, body, method = "POST") => { const r = await W.handlePluginRoutes(new Request("https://x.test/api/coder/" + parts.join("/"), { method, body: JSON.stringify(body) }), b, "u1", parts); return [r.status, await r.json()]; };

test("PS2: a saved skill is replaced only when asked to; the same text again is no question", async () => {
  const b = bucketOf();
  assert.equal((await route(b, ["owner-skills"], { name: "Mine", description: "Old", body: "OLD" }))[0], 200);
  const [status, said] = await route(b, ["owner-skills"], { name: "mine", description: "New", body: "NEW" });
  assert.equal(status, 409);
  assert.deepEqual(said.was, { name: "Mine", description: "Old" });
  assert.equal((await W.readSavedSkills(b, "u1"))[0].body, "OLD");
  assert.equal((await route(b, ["owner-skills"], { name: "Mine", description: "Old", body: "OLD" }))[0], 200);
  for (const v of ["yes", 1, "true"]) assert.equal((await route(b, ["owner-skills"], { name: "mine", body: "NEW", replace: v }))[0], 409);
  const [ok, done] = await route(b, ["owner-skills"], { name: "mine", description: "New", body: "NEW", replace: true });
  assert.deepEqual([ok, done.replaced, (await W.readSavedSkills(b, "u1")).map((s) => s.body)], [200, true, ["NEW"]]);
});

test("PS15: a suggestion card's answers are kept with its chat, added up, and only well-formed ones", async () => {
  const b = bucketOf();
  assert.equal((await route(b, ["suggest-cards"], { project: "local-abc", card: "call-1-0", added: ["x"] }))[0], 200);
  await route(b, ["suggest-cards"], { project: "local-abc", card: "call-1-0", saved: [1, -1, "2"], closed: true });
  const c = (await W.readSuggestCards(b, "u1", "local-abc"))["call-1-0"];
  assert.deepEqual([c.closed, c.added, c.saved], [true, ["x"], [1]]);
  for (const bad of [{ project: "../x", card: "a" }, { card: "a" }, { project: "local-abc", card: "a/b" }, { project: "local-abc", card: "__proto__" }]) assert.equal((await route(b, ["suggest-cards"], bad))[0], 400, JSON.stringify(bad));
  await route(b, ["suggest-cards"], { project: "priv-abcdefgh12345678", card: "c", closed: true });
  assert.ok(![...b.m.keys()].some((k) => k.includes("priv-")), "nothing of a private chat is kept");
  for (let k = 0; k < 120; k++) await W.saveSuggestCard(b, "u1", "local-abc", "c" + k, { closed: true }, 1000 + k);
  assert.equal(Object.keys(await W.readSuggestCards(b, "u1", "local-abc")).length, 100);
});

test("PS13, PS14: what is left out, cut or refused is said", async () => {
  const run = async (name, args, skills = []) => { const ev = []; let said = ""; await pluginTool(name, { args, id: "i", deps: { envApi: async (q) => (q.action === "plugins_search" ? { plugins: (q.names || []).map((n) => ({ name: n, description: "d", contents: "1 skill" })) } : { skills: [] }) }, emit: (e) => ev.push(e), reply: (t) => { said = t; }, skills }); return { said, ev }; };
  const p = await run("suggest_plugin_install", { plugins: ["a", "A", "b", "c", "d"] });
  assert.match(p.said, /suggesting a, b, c [\s\S]*At most 3 at a time, so left out: d\./);
  const long = await run("propose_skills", { skills: [{ name: "x", description: "d", instructions: "i".repeat(20_001) }] });
  assert.match(long.said, /^error: a skill's instructions can be 20,000 characters at most \(x: 20,001\)/);
  assert.equal(long.ev.filter((e) => e.type === "skills_propose").length, 0);
  assert.match((await run("propose_skills", { skills: [{ name: "s", description: "d", instructions: "1" }, { name: "S", description: "d", instructions: "2" }] })).said, /^error: two of these skills have the same name/);
  assert.match((await run("propose_skills", { skills: [{ name: "x", description: "d".repeat(300), instructions: "1" }] })).said, /it was cut for: x\./);
  assert.match((await run("propose_skills", { skills: [{ name: "mine", description: "d", instructions: "1" }] }, [{ name: "mine", owner: true }])).said, /already have a saved skill called mine/);
});

test("PS8: skills from a folder .coder/settings.local.json lists: which entries count, who must trust it, and what git must say", async () => {
  const file = (name, list) => ({ file: name, json: { permissions: { additionalDirectories: list } } });
  assert.deepEqual(listedDirs([file("settings.json", ["/shared"]), file("settings.local.json", [" ../a ", 5, "", "~/b"])]), ["../a", "~/b"], "the shared file never counts");
  for (const bad of [null, [], [{ file: "settings.local.json", json: { permissions: [] } }], [file("settings.local.json", "../a")]]) assert.deepEqual(listedDirs(bad), []);
  const d = mkdtempSync(join(tmpdir(), "pslist-"));
  try {
    const root = join(d, "proj"), git = (...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { cwd: root, stdio: "pipe" });
    const local = join(root, ".coder", "settings.local.json");
    put(local, "{}");
    const at = (more) => listedSkillDirs({ root, files: [file("settings.local.json", ["../a"])], projectTrusted: true, trusted: [join(d, "a")], roots: [], realDirs: async (l) => l, ...more });
    assert.match((await at()).left[0].why, /not in a git repository/);
    git("init", "-q", "."); put(join(root, "x"), "x"); git("add", "x"); git("commit", "-qm", "one");
    assert.deepEqual(await at(), { dirs: [join(d, "a")], left: [] });
    assert.deepEqual(await at({ projectTrusted: false }), { dirs: [], left: [] }, "a project whose settings are not trusted: nothing, nothing said");
    assert.match((await at({ trusted: [] })).left[0].why, /not trusted that folder yet/);
    assert.match((await at({ trusted: [d] })).left[0].why, /not trusted/, "a folder above it being trusted is not enough");
    assert.deepEqual((await at({ roots: [join(d, "a")] })).dirs, [], "one already added to the chat loads in its own way");
    git("add", "-f", ".coder/settings.local.json"); assert.match(await localFileProblem(root), /git tracks/);
    git("commit", "-qm", "two"); git("rm", "-q", "--cached", ".coder/settings.local.json"); git("commit", "-qm", "three");
    assert.match(await localFileProblem(root), /has tracked .* before/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
