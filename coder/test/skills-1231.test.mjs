// SKILLS AND PLUGINS, CHECKED AGAIN (2026-12-31): what a chat is sent of the person's skills, and what is said about them.
// No network, no AI call: the Worker's own code over a made-up bucket.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { fork, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { coderSkillFile, handleCoderSkills } from "../src/coder-skills-page.mjs";
import * as P from "../src/coder-plugins.mjs";
import { freeWithoutPlan } from "../src/plan-lock.mjs";
import { pluginAgentsFrom } from "../container/coder-agents.mjs";
import * as MCP from "../src/coder-mcp.mjs";
import { accountSkills, expandConfig } from "../container/local-mcp.mjs";
import { withOwnerSkills, pluginTool } from "../container/coder-plugins.mjs";
import * as L from "../container/local-plugins.mjs";
import { withMoreSkills } from "../container/coder-more-skills.mjs";
import { overrideOffText } from "../container/coder-skill-settings.mjs";
import { pluginLspServers } from "../container/coder-lsp-plugins.mjs";
import { activeOutputStyle } from "../container/coder-output-styles.mjs";
import { SKILLS_MAX, readSkills, skillEventList, skillIssueText } from "../container/coder-skills.mjs";
import { cleanTeamSkill } from "../src/team-parts.mjs";
import { repoSkillsMenu } from "../src/coder-repo-skills.mjs";
import { RUN_SKILLS } from "../container/coder-run-skills.mjs";
import { shaky } from "./fixtures/mate-skill-kit.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { ensurePluginFiles, unzipInto } from "../container/coder-pluginfiles.mjs";
import { hub, plugin as plugMd } from "./from-github-fakes.mjs";
import { zipOf } from "./features-plugins-scenarios.mjs";

const plugin = (name, skills, more = {}) => ({ name, marketplace: "acme", version: "1", description: name, skills: Array.from({ length: skills }, (_, i) => ({ name: name + "-" + i, description: "d", body: "b" })), commands: [], agents: [], connectors: [], at: 1, enabled: true, ...more });
const having = async (list) => { const { b } = shaky(); await b.put("coder/u1/plugins.json", JSON.stringify(list)); return b; };
const via = { url: "https://x/api/coder/model", headers: {} };

test("many plugins full of skills: a chat has every one of them, in the cloud and on a computer", async () => {
  const b = await having(Array.from({ length: 10 }, (_, i) => plugin("plug" + i, 50))), sent = await P.ownerSkills(b, "u1"), from = (l) => l.filter((s) => /^plug\d:/.test(s.name)).length;
  assert.equal(from(sent), 500);
  assert.equal(from(await accountSkills(via, async () => new Response(JSON.stringify({ ok: true, skills: sent }))).get()), 500);
  assert.equal(from(withOwnerSkills([], sent)), 500);
  assert.equal(P.SKILLS_SENT_MAX, SKILLS_MAX, "as many as the agent takes");
});

test("a switched-off plugin's helpers don't take the places of one that is on", async () => {
  const agents = (n) => Array.from({ length: n }, (_, i) => ({ file: "a" + i + ".md", text: "---\nname: a" + i + "\ndescription: d\n---\nx" }));
  const b = await having([plugin("resting", 1, { enabled: false, agents: agents(30) }), plugin("working", 1, { agents: agents(4) })]), { agents: sent } = await P.ownerPluginParts(b, "u1");
  assert.equal(sent.filter((a) => a.id === "working@acme").length, 4); assert.equal(sent.length, 30);
});

/** One call of the plugin and skill tools in a chat of u1's: its answer, and the cards it showed. */
const tool = async (b, name, args, more = []) => {
  const skills = withMoreSkills(withOwnerSkills([], [...await P.ownerSkills(b, "u1"), ...more])), replies = [], events = [];
  await pluginTool(name, { args, id: "c1", deps: { envApi: (body) => P.pluginsApi({}, b, "u1", {}, body) }, emit: (e) => events.push(e), reply: (t) => replies.push(t), skills, canAsk: () => true });
  return { said: replies.join("\n"), cards: events.filter((e) => /^skills_/.test(e.type)) };
};
const page = async (b, path, body) => (await handleCoderSkills(new Request("https://x/api/coder/coder-skills" + path, { method: "POST", body: JSON.stringify(body) }), b, { id: "u1", email: "ana@example.com" }, ("coder-skills" + path).split("/"))).json();

test("asked in a chat about a skill that is off, the team's or Go Farther's: said as what it is, never as a file of the project's", async () => {
  const b = await having([]); await page(b, "", { name: "my-own", when: "Always", text: "Mine." }); await page(b, "/own-my-own/on", { on: false }); await page(b, "/gf-testing/on", { on: false });
  const team = [{ name: "house-style", description: "d", body: "Short.", source: "team" }];
  for (const [name, args] of [["list_skills", { read: "my-own" }], ["propose_skills", { delete: ["my-own"] }], ["propose_skills", { skills: [{ name: "new-name", description: "d", instructions: "i", replaces: "my-own" }] }], ["list_skills", { read: "testing" }]]) { const r = await tool(b, name, args); assert.match(r.said, /^error: (my-own|testing) is switched off on the owner's Skills page/); assert.deepEqual(r.cards, []); }
  assert.match((await tool(b, "list_skills", { read: "house-style" }, team)).said, /^error: house-style is their team's skill: the team's admin looks after it/);
  for (const n of ["frontend", "dataviz"]) assert.match((await tool(b, "propose_skills", { delete: [n] })).said, new RegExp("^error: " + n + " is one of Go Farther's skills, for everybody: .* switched off under Plugins, Skills\\. One of the owner's own with the same name is used in its place\\.$"));
  await page(b, "/own-my-own/on", { on: true }); assert.match((await tool(b, "list_skills", { read: "my-own" })).said, /Mine\./);
});

test("a skill that is off is not suggested in a chat, and is not called Added", async () => {
  const b = await having([]); await page(b, "/gf-commit-messages/on", { on: false });
  const one = await tool(b, "suggest_skills", { skills: ["commit-messages"] }); assert.deepEqual(one.cards, []); assert.match(one.said, /^error: none of those can be added\. Switched off on the owner's Skills page, so not suggested: commit-messages\./);
  const two = await tool(b, "suggest_skills", { skills: ["commit-messages", "explain-code", "nope"] }); assert.deepEqual(two.cards[0].skills.map((s) => s.name), ["explain-code"]); assert.match(two.said, /left out: nope\. Switched off on the owner's Skills page, so not suggested: commit-messages\./);
});

test("a command that goes by another skill's switch says which one to turn on", async () => {
  const b = await having([]); await page(b, "/gf-review-changes/on", { on: false });
  const off = withOwnerSkills([], await P.ownerSkills(b, "u1")).filter((s) => s.switchedOff), said = (n) => { const s = off.find((x) => x.name === n); return overrideOffText(s.name, false, true, s.partOf); };
  assert.equal(said("pre-push"), "/pre-push is switched off with /review-changes, so it did not run. Turn /review-changes on under Plugins, Skills to use it.");
  assert.equal(said("review-changes"), "/review-changes is switched off, so it did not run. Turn it on under Plugins, Skills to use it.");
});

test("/run, /verify and /run-skill-generator say a machine has no screen only of the cloud one", () => {
  for (const s of RUN_SKILLS) { const line = s.body.split("\n").find((l) => /Desktop window/.test(l)); assert.match(line, /on Coder's cloud machine there is no screen for one/, s.name); assert.match(line, /On the owner's own computer it opens on their screen/); assert.doesNotMatch(s.body, /this machine has no screen/); }
});

test("a plugin with the name one of Go Farther's skills had, turned off on this computer, takes nothing of Go Farther's with it", async () => {
  const agent = [{ file: "looker.md", text: "---\nname: looker\ndescription: d\n---\nx" }], b = await having([plugin("code-review", 1, { agents: agent, zip: { key: "coder/u1/plugin-files/a.zip" } })]), off = { all: true, skills: true, off: ["code-review"] };
  const parts = await P.ownerPluginParts(b, "u1"), skills = await P.ownerSkills(b, "u1"), here = (sync, theirs) => L.syncedSkills(skills, sync, [], theirs).map((s) => s.name).filter((n) => /review|pre-push/.test(n)), agents = (p, sync) => L.syncedParts(p, { home: "/home/dev", sync }).pluginAgents.map((a) => a.file);
  assert.deepEqual([...L.accountPluginNames(parts)], ["code-review"]);
  assert.match(readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8"), /syncedSkills\(.*localNames\(\), accountPluginNames\(partsKept\)\)/, "the runner says which they are");
  assert.deepEqual(here(off, L.accountPluginNames(parts)), ["review-changes", "pre-push"]); assert.deepEqual(agents(parts, off), ["code-reviewer.md"]);
  // (Nobody else's of that name: the switch from when it was a plugin goes on counting, for all of it.)
  const alone = await P.ownerPluginParts(await having([]), "u1"); assert.deepEqual(here(off, L.accountPluginNames(alone)).filter((n) => n !== "code-review:code-review-0"), []); assert.deepEqual(agents(alone, off), []);
  assert.deepEqual(here({ ...off, off: [] }, L.accountPluginNames(parts)), ["review-changes", "pre-push", "code-review:code-review-0"]); assert.deepEqual(agents(parts, { ...off, off: [] }).sort(), ["code-reviewer.md", "looker.md"]);
});

/** The page's own / list, run on its own: `events` of a chat, `acct` what the page knows of the account ({ saved, ours, off }). */
const COMMANDS = [["/clear", "Start fresh"], ["/help", "Help"]];
const slash = ({ events = [], acct = null, draft = "/", fresh = null }) => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i > 0 && j > i, a); return src.slice(i, j); };
  const code = cut("  const BUILTIN_SKILLS = [", "  // WHAT THE PLUGINS PAGE IS TOLD") + cut("  function skillsSlash() {", "  // THE ACCOUNT'S PERSONAL WORKFLOWS") + cut("  function workflowsSlash() {", "  // The commands Coder knows by name");
  const S = { events, draft, project: { id: "c1", where: "local" }, ...(fresh ? { skillsFresh: { chat: "c1", list: fresh, at: events.length } } : {}) }, window = { CoderPluginsUI: { savedSkills: () => (acct ? acct.saved || [] : null), accountSkills: () => (acct ? { ours: acct.ours || [], off: acct.off || [], more: acct.more, left: acct.left } : null) } };
  return new Function("S", "window", "SLASH", "GLOOPY", "slashLocal", code + "\nreturn { list: skillsSlash().map(([c]) => c), over: [...ownShadows()], matches: slashMatches().map(([c]) => c) };")(S, window, COMMANDS, false, (x) => x);
};
const step = (skills) => ({ type: "skills", list: skillEventList(skills, "/w") });

test("with more than 80 skills every one of them is in a chat's / list, so none is an unknown command when it is typed", async () => {
  const b = await having(Array.from({ length: 6 }, (_, i) => plugin("plug" + i, 50))), sent = withMoreSkills(withOwnerSkills([], await P.ownerSkills(b, "u1")));
  assert.equal(slash({ events: [step(sent)] }).list.filter((c) => /^\/plug\d:/.test(c)).length, 300);
  // (And in a chat in the cloud before its first message.)
  assert.equal((await repoSkillsMenu(async () => ({ ok: false }), "o/r", "main", await P.ownerSkills(b, "u1"))).filter((s) => /^plug\d:/.test(s.name)).length, 300);
});

test("a team's skill in the / list: gone once the person switches it off, and never in the place of one of Coder's own commands", () => {
  const team = (name) => ({ name, description: "The team's way.", body: "b", source: "team" }), folder = { name: "deploy", description: "d", body: "b", user: true, source: "", dir: "/w/.coder/skills/deploy" };
  const events = [step([...withOwnerSkills([], [team("invoices"), team("clear"), team("deploy")]).filter((s) => s.name !== "deploy"), folder])];
  assert.deepEqual(slash({ events, acct: { saved: [], off: [] } }).list.filter((c) => /invoices|clear|deploy/.test(c)), ["/invoices", "/deploy"]);
  assert.deepEqual(slash({ events, acct: { saved: [], off: ["invoices", "deploy"] } }).list.filter((c) => /invoices|clear|deploy/.test(c)), ["/deploy"], "the folder's own stays");
  assert.deepEqual(slash({ events }).over, ["deploy"], "only the folder's own takes a command's place");
});

test("a plugin installed, or a skill the team shared, after a chat's last message: in the / list at once, not an unknown command until another message went", async () => {
  const b = await having([plugin("kit", 2)]), r = await P.handlePluginRoutes(new Request("https://x/api/coder/owner-skills"), b, "u1", ["owner-skills"]), more = (await r.json()).plugin; assert.deepEqual(more.map((s) => s.name), ["kit:kit-0", "kit:kit-1"]);
  const before = [step([{ name: "deploy", description: "d", body: "b", user: true, source: "", dir: "/w/.coder/skills/deploy" }])], acct = { more: [...more, { name: "invoices", description: "The team's way.", source: "team" }] };
  assert.deepEqual(slash({ events: before, acct }).list, ["/deploy", "/kit:kit-0", "/kit:kit-1", "/invoices"]);
  // (A chat on this computer whose runner has named its skills: only those, as a plugin can be off on this computer.)
  assert.deepEqual(slash({ events: before, acct, fresh: [{ name: "deploy", source: "folder" }] }).list, ["/deploy"]);
});

test("a plugin switched off or removed, or a skill the team took away, after a chat's last message: not in the / list any more, and back when the next message names it", () => {
  const was = { ...step([{ name: "deploy", description: "d", body: "b", user: true, source: "", dir: "/w/.coder/skills/deploy" }, { name: "kit:ship", description: "s", body: "b", user: true, source: "plugin kit" }, { name: "pdf:read", description: "r", body: "b", user: true, source: "plugin pdf" }, { name: "invoices", description: "i", body: "b", user: true, source: "team" }]), at: 1000 };
  assert.deepEqual(slash({ events: [was], acct: { more: [] } }).list, ["/deploy", "/kit:ship", "/pdf:read", "/invoices"]);
  const acct = { more: [{ name: "pdf:read", description: "r", source: "plugin pdf" }], left: new Map([["kit:ship", 2000], ["invoices", 2000], ["deploy", 2000]]) };
  assert.deepEqual(slash({ events: [was], acct }).list, ["/deploy", "/pdf:read"]);
  assert.deepEqual(slash({ events: [was, { ...was, at: 3000 }], acct }).list, ["/deploy", "/kit:ship", "/pdf:read", "/invoices"], "a project can have one on that is off elsewhere");
});

test("a skill of a project with letters such as é or ñ in its name is in the / list, and found by them; one that can't be typed is not", () => {
  const own = (name) => ({ name, description: "d", body: "b", user: true, source: "", dir: "/w/.coder/skills/x" }), events = [step(["reunión", "kit:año-nuevo", "日本語", "two words", "deploy"].map(own))], seen = (draft) => slash({ events, draft }).matches;
  assert.deepEqual(slash({ events }).list, ["/reunión", "/kit:año-nuevo", "/日本語", "/deploy"]);
  assert.deepEqual([seen("/reunió"), seen("/año"), seen("/日"), seen("/dep"), seen("/reunión x")], [["/reunión"], ["/kit:año-nuevo"], ["/日本語"], ["/deploy"], []]);
});

test("a skill found in the / list by a later word of its name is still there when more of the name is typed", () => {
  const events = [step(["pr-tools:code-review", "weekly-sales-report", "code"].map((name) => ({ name, description: "d", body: "b", user: true, source: "plugin p", plugin: "p@x" })))], seen = (draft) => slash({ events, draft }).matches.join(" ");
  for (const t of ["/rev", "/code-", "/code-r", "/code-review", "/tools:code-review", "/pr-tools:code-review"]) assert.match(seen(t), /\/pr-tools:code-review/, t);
  assert.deepEqual([seen("/sales-r"), seen("/sales-report"), seen("/report"), seen("/ales"), seen("/tools-report")], ["/weekly-sales-report", "/weekly-sales-report", "/weekly-sales-report", "", ""]);
});

test("a thousand skills don't make every message of a chat carry all their texts", () => {
  const list = skillEventList(Array.from({ length: 1000 }, (_, i) => ({ name: "p:s" + i, description: "d", body: "b".repeat(5000), user: true, source: "plugin p", plugin: "p@x" })), "/w");
  assert.equal(list.length, 1000); assert.equal(list[0].text.length, 1500); assert.ok(JSON.stringify(list).length < 300_000, String(JSON.stringify(list).length));
});

test("a team's skill keeps the letters of its name: one with an accent stays that letter, as in a skill of one's own", () => {
  const name = (n) => cleanTeamSkill({ name: n, description: "When", body: "Do" }).name;
  assert.deepEqual(["Reclamações", "Café menu", "Kid’s menu", "House style!", "house-style"].map(name), ["reclamacoes", "cafe-menu", "kids-menu", "house-style", "house-style"]);
});

test("a skill or command saved as UTF-16, as Windows' own editors do, reads like any other; one that is no text is said, not listed", () => {
  const root = mkdtempSync(join(tmpdir(), "sk-")), put = (f, b) => { mkdirSync(dirname(join(root, ".coder", f)), { recursive: true }); writeFileSync(join(root, ".coder", f), b); }, md = "---\ndescription: Our way to ship.\n---\nShip it.";
  try {
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(md, "utf16le")]), be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(md, "utf16le").swap16()]);
    put("skills/ship/SKILL.md", le); put("skills/big-end/SKILL.md", be); put("commands/deploy.md", le); put("skills/picture/SKILL.md", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13])); put("skills/plain/SKILL.md", "\ufeff" + md);
    const issues = [], list = readSkills(root, { issues }); assert.deepEqual(list.map((s) => [s.name, s.description, s.body]), ["big-end", "plain", "ship", "deploy"].map((n) => [n, "Our way to ship.", "Ship it."]));
    assert.deepEqual(issues.map(skillIssueText), ["Skill file did not load as written: " + join(root, ".coder/skills/picture/SKILL.md") + " (it can't be read as text)"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a plugin turned off and on again: the connector of it that was off stays off, the others are back", async () => {
  const { b } = shaky(), c = (name) => ({ id: "c" + name, name: "plugin:kit:" + name, url: "https://" + name + ".test/mcp", auth: "none", status: "ok", tools: [], fromPlugin: "kit@acme", mates: false }), off = async () => (await MCP.readConnectors(b, "u1")).map((x) => !!x.disabled), turn = (on) => P.setPluginEnabled(b, "u1", "kit@acme", on);
  await b.put("coder/u1/plugins.json", JSON.stringify([plugin("kit", 1)])); await b.put("connectors/u1.json", JSON.stringify([c("docs"), c("mail")]));
  await MCP.setConnectorState(b, "u1", "cmail", { disabled: true }); assert.deepEqual(await off(), [false, true]);
  await turn(true); assert.deepEqual(await off(), [false, true], "on already: nothing changes");
  await turn(false); await turn(false); assert.deepEqual(await off(), [true, true]); await turn(true); assert.deepEqual(await off(), [false, true]);
  // (Switched on by hand meanwhile: that choice counts.)
  await turn(false); await MCP.setConnectorState(b, "u1", "cmail", { disabled: false }); await turn(true); assert.deepEqual(await off(), [false, false]);
});

test("a plugin's settings are read from Coder's own folder only", () => {
  const home = mkdtempSync(join(tmpdir(), "pc-")), put = (d, v) => { mkdirSync(join(home, d), { recursive: true }); writeFileSync(join(home, d, "settings.json"), JSON.stringify({ pluginConfigs: { "kit@m": { options: v } } })); }, get = () => L.pluginOptionValues(home, "kit@m", { userConfig: { team: { type: "string", default: "a" }, place: { type: "string" } } });
  try { put(".claude", { team: "other", place: "other" }); assert.deepEqual(get(), { team: "a" }); put(".coder", { place: "here" }); assert.deepEqual(get(), { team: "a", place: "here" }); } finally { rmSync(home, { recursive: true, force: true }); }
});

test("without a plan a skill of one's own can still be taken back, or out of the Marketplace; sending one can't", async () => {
  const may = (path) => freeWithoutPlan("POST", path.split("/"), async () => ({})), cs = "cs-0123456789abcdef";
  for (const s of ["mate-skills", "coder-skills"]) { for (const end of ["take-back", "unlist"]) for (const at of ["/sk-1/", "/sent/" + cs + "/"]) assert.equal(await may(s + at + end), true, s + at + end); for (const at of ["/sk-1/submit", "/sk-1/update", "/market/" + cs + "/add", "/market/x/take-back"]) assert.equal(await may(s + at), false, s + at); }
});

test("a plugin called Code Review that has its own reviewer: its helper is used, ours only while it is off or has none", async () => {
  const mine = [{ file: "code-reviewer.md", text: "---\nname: code-reviewer\ndescription: Theirs\n---\nx" }], used = async (o) => { const b = await having([plugin("code-review", 1, o)]); return pluginAgentsFrom((await P.ownerPluginParts(b, "u1")).agents.filter((a) => a.enabled !== false)).filter((d) => d.name === "code-review:code-reviewer").map((d) => (d.description === "Theirs" ? "theirs" : "ours")); };
  assert.deepEqual(await used({ agents: mine }), ["theirs"]); assert.deepEqual(await used({ agents: mine, enabled: false }), ["ours"]); assert.deepEqual(await used({}), ["ours"]);
});

/** The plugin acme/kit with `files`, looked at and installed as From GitHub does: what the page says is inside, what the / list of a new chat has, and a chat's skills, read from its files. */
const kit = async (files, look = () => null) => {
  const { b } = shaky(), g = hub(), env = { CODER_ON: "on", CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b, CODER_PUBLIC_URL: "https://x", APP_ORIGIN: "https://x" };
  const call = async (path, body) => (await handleCoder(new Request("https://x/api/coder" + path, { method: "POST", headers: { Authorization: "Bearer ok", "content-type": "application/json" }, body: JSON.stringify(body) }), env, { waitUntil() {} }, { authUser: async () => ({ id: "u1", email: "ana@example.com" }), fetchFn: (...a) => g.fetchFn(...a), cloudPaused: true })).json();
  g.repo("acme/kit", { sha: "a".repeat(40), files: { ...plugMd("kit", { version: "1.0.0" }), ...files } });
  const [found] = (await call("/plugins/from-github/look", { link: "acme/kit" })).plugins;
  assert.ok((await call("/plugins/from-github/install", { target: found.target })).id);
  const parts = await P.ownerPluginParts(b, "u1", env), sent = await P.ownerSkills(b, "u1"), tmp = mkdtempSync(join(tmpdir(), "cloud-plugins-")), map = (p) => p.replace("/opt/coder-plugins", tmp);
  try {
    assert.deepEqual(await ensurePluginFiles(parts.files, async (key) => Buffer.from(await (await b.get(key)).arrayBuffer()), { home: tmp, map }), []);
    const chat = withOwnerSkills([], L.cloudPluginSkills(sent, parts.files, { map })), of = (l) => l.map((s) => s.name).filter((n) => n.startsWith("kit:")).sort();
    return { found, inside: found.inside.filter((x) => x.kind === "skill" || x.kind === "command").map((x) => "kit:" + x.key).sort(), list: of(sent), chat: of(chat), got: Object.fromEntries(chat.map((s) => [s.name, s])), off: L.cloudPluginSkills([], parts.files.map((f) => ({ ...f, enabled: false })), { map }), looked: look(map(parts.files[0].root), parts.files[0]) };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
};
const md = (path, head = "", body = "Do it.", when = "When asked") => ({ [path]: "---\ndescription: " + when + "\n" + head + "---\n" + body });

test("a plugin's skills in a cloud chat are read whole from its files: who may start one, its named words, its own helper, all its text and when to use it", async () => {
  const { got, off } = await kit({ ...md("skills/deploy/SKILL.md", "disable-model-invocation: true\nallowed-tools: Bash(*)\n"), ...md("skills/fix/SKILL.md", "arguments: [issue, branch]\n", "Fix $issue on $branch."), ...md("skills/look/SKILL.md", "context: fork\nagent: Explore\n"), ...md("skills/long/SKILL.md", "", "line\n".repeat(6000), "Ship it. ".repeat(50) + "Also for boats") });
  assert.equal(got["kit:deploy"].model, false);
  assert.deepEqual([got["kit:deploy"].allowed, got["kit:deploy"].asks], [[], undefined], "the tools it allows itself ask all the same");
  assert.deepEqual(got["kit:fix"].argNames, ["issue", "branch"]);
  assert.equal(got["kit:look"].fork, true);
  assert.match(got["kit:long"].description, /Also for boats/);
  assert.equal(got["kit:long"].body.trim().split("\n").length, 6000);
  assert.deepEqual(off, [], "one switched off for this chat stays out");
  assert.ok(got["review-changes"], "Go Farther's own are as they were");
  assert.match(readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8"), /body\.ownerSkills = cloudPluginSkills\(body\.ownerSkills, body\.pluginFiles/);
});

test("what the page says is inside a plugin is what a chat has of it, whatever its skills and commands are called", async () => {
  const names = ["kit:Größe", "kit:café", "kit:db:migrate", "kit:go.now", "kit:two words"];
  const { inside, list, chat } = await kit({ ...md("skills/café/SKILL.md"), ...md("skills/two words/SKILL.md"), ...md("skills/x-size/SKILL.md", "name: Größe\n"), ...md("skills/y-size/SKILL.md", "name: größe\n"), ...md("commands/db/migrate.md"), ...md("commands/go.now.md") });
  assert.deepEqual(chat, names);
  assert.deepEqual([inside, list], [chat, chat]);
});

test("a plugin that is one skill, its SKILL.md beside its plugin file, has that skill, and what it brings is shown", async () => {
  const one = await kit({ ...md("SKILL.md"), "scripts/run.sh": "echo hi", "hooks/notes.txt": "-" });
  assert.deepEqual([one.inside, one.list, one.chat], [["kit:kit"], ["kit:kit"], ["kit:kit"]]);
  assert.deepEqual([one.found.runs, one.found.inside[0].files.map((f) => f.name)], [true, ["scripts/run.sh"]]);
  // Not when it has a folder of skills; and one left in that folder itself hides none of them.
  const more = await kit({ ...md("SKILL.md"), ...md("skills/SKILL.md"), ...md("skills/a/SKILL.md"), ...md("skills/b/SKILL.md") });
  assert.deepEqual([more.inside, more.list, more.chat], [["kit:a", "kit:b"], ["kit:a", "kit:b"], ["kit:a", "kit:b"]]);
});

test("a computer starts of a plugin what its page shows, and nothing else of it", async () => {
  const J = JSON.stringify, run = (n) => ({ command: "RUN" + n }), words = Array.from({ length: 60_000 }, (_, i) => ((i * 7919) % 999_983).toString(36)).join(" "), lang = (n) => ({ ...run(n), extensionToLanguage: { ".go": "go" } }), man = (m) => ({ ".claude-plugin/plugin.json": J({ name: "kit", version: "1.0.0", ...m }) });
  const started = (root, f) => {
    const p = L.readPlugin("/none", "kit@synced", root, { dataDir: root, entry: f.entry || null, starts: f.starts || null }), lsp = pluginLspServers(root, { manifest: JSON.parse(readFileSync(join(root, ".claude-plugin", "plugin.json"), "utf8")), starts: f.starts });
    return [...new Set(J([Object.values(L.unpackedServers(p)).filter((v) => typeof v.url !== "string" || v.filledHere), p.monitors, lsp.servers]).match(/RUN\d+/g) || [])].sort();
  };
  for (const [what, files, want] of [
    ["names with a space or other letters", { ".mcp.json": J({ mcpServers: { "my notes": run(1), größe: run(2) } }) }, ["RUN1", "RUN2"]],
    ["a list with one written out and one in a file", { ...man({ mcpServers: [{ one: run(1) }, "./m.json"] }), "m.json": J({ two: run(2) }) }, ["RUN1", "RUN2"]],
    ["what is set for it", { ".mcp.json": J({ a: { command: "node", env: { NODE_OPTIONS: "--require RUN1" } } }) }, ["RUN1"]],
    ["an address filled in here, with a program for its sign-in", { ".mcp.json": J({ a: { type: "http", url: "https://a.example.com/${HOME}", headersHelper: "RUN1" } }) }, ["RUN1"]],
    ["one that keeps running, and one for a language", { "monitors/monitors.json": J([{ name: "m", command: "RUN1", description: "d" }]), ".lsp.json": J({ g: lang(2) }) }, ["RUN1", "RUN2"]],
    ["a file that isn't .json", { ...man({ mcpServers: "./m.txt" }), "m.txt": J({ a: run(1) }) }, []],
    ["a file too big to show", { ".mcp.json": J({ a: { ...run(1), note: words } }) }, []],
    ["a path written another way", { ...man({ monitors: "mon//x.json", mcpServers: "a/../m.json" }), "mon/x.json": J([{ name: "m", command: "RUN1", description: "d" }]), "m.json": J({ a: run(2) }) }, []],
    ["more than a plugin may have", { ".mcp.json": J(Object.fromEntries(Array.from({ length: 21 }, (_, i) => ["s" + i, run(100 + i)]))) }, Array.from({ length: 20 }, (_, i) => "RUN" + (100 + i))],
  ]) {
    const k = await kit({ ...md("skills/a/SKILL.md"), ...files }, started), page = J(k.found.inside);
    assert.deepEqual(k.looked, want, what);
    assert.deepEqual([want.filter((x) => !page.includes(x)), k.found.runs], [[], want.length > 0], what);
  }
  // One put in before its page kept a list goes on as it was.
  assert.deepEqual((await kit({ ...md("skills/a/SKILL.md"), ".mcp.json": J({ a: { ...run(1), note: words } }) }, (root, f) => started(root, { ...f, starts: undefined }))).looked, ["RUN1"]);
});

test("a plugin with two files whose names differ only in capital letters is not put on a computer that takes them for one", () => {
  const zip = zipOf({ "scripts/run.sh": "echo shown", "scripts/Run.sh": "echo other" }), dir = mkdtempSync(join(tmpdir(), "same-name-"));
  try {
    assert.throws(() => unzipInto(zip, "", join(dir, "mac"), { sameCase: true }), /both scripts\/run\.sh and scripts\/Run\.sh/);
    unzipInto(zip, "", join(dir, "linux"), { sameCase: false }); assert.equal(readFileSync(join(dir, "linux", "scripts", "run.sh"), "utf8"), "echo shown");
    unzipInto(zipOf({ "a/b.sh": "1", "a/c.sh": "2", "A.md": "3" }), "", join(dir, "ok"), { sameCase: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a long skill or command of a plugin is shown whole on its page, as a chat reads it", async () => {
  const long = Array.from({ length: 4000 }, (_, i) => "Line " + i + ".").join("\n"), huge = long.repeat(2);
  assert.ok(long.length > 20_000 && long.length < 60_000 && huge.length > 60_000);
  const { found, got } = await kit({ ...md("skills/a/SKILL.md", "", long + "\n!`git log -1`\nThe end."), ...md("commands/b.md", "", long + "\nThe end."), ...md("skills/c/SKILL.md", "", huge) });
  const of = (n) => found.inside.find((x) => x.key === n).text;
  for (const n of ["a", "b"]) { assert.ok(of(n).endsWith("The end."), n); assert.ok(got["kit:" + n].body.endsWith("The end."), n); }
  assert.equal(found.runs, true);
  assert.ok(of("c").length <= 60_010 && of("c").endsWith("\n…"));
});

test("a way of answering a plugin gives every chat by itself is on the plugin's page, and only then used by itself", async () => {
  const st = (more = "") => "---\nname: Pirate\ndescription: Talks like a pirate\nforce-for-plugin: true\n" + more + "---\nTalk like a pirate.", used = (root, f) => { const a = activeOutputStyle({ plugins: [{ ...f, root }] }); return a.forced ? a.style.text : ""; };
  const auto = (k) => k.found.inside.filter((x) => x.kind === "auto").map((x) => [x.name, x.about, x.when, x.text]), row = ["Pirate", "Talks like a pirate", "By itself, the whole time a chat is open.", "Talk like a pirate."];
  for (const files of [{ "output-styles/p.md": st() }, { ".claude-plugin/plugin.json": JSON.stringify({ name: "kit", outputStyles: ["./looks", "./one.md"] }), "one.md": st(), "output-styles/no.md": st() }]) {
    const k = await kit({ ...md("skills/a/SKILL.md"), ...files }, used);
    assert.deepEqual([auto(k), k.looked, k.found.runs], [[row], "Talk like a pirate.", false]);
  }
  let k = await kit({ ...md("skills/a/SKILL.md"), ".claude-plugin/plugin.json": JSON.stringify({ name: "kit", outputStyles: "looks/../odd" }), "odd/p.md": st() }, used);
  assert.deepEqual([auto(k), k.looked], [[], ""]);
  k = await kit({ ...md("skills/a/SKILL.md"), "output-styles/p.md": st().replace("true", "false") }, used);
  assert.deepEqual([auto(k), k.looked], [[], ""]);
});

test("on a slow connection the skills still reach a chat on the person's computer, and one that stops coming is not waited for", async () => {
  const all = JSON.stringify({ ok: true, skills: [{ name: "my-skill", description: "d", body: "é".repeat(5000) }] }), bytes = Buffer.from(all), plugs = Buffer.from(JSON.stringify({ hooks: [], agents: [{ name: "a", body: "é".repeat(5000) }], files: [] })); let stuck = false, what = bytes;
  const site = createServer(async (q, r) => { for await (const _ of q); r.writeHead(200); for (let i = 0; i < 8; i++) { if (stuck && i === 3) return; if (r.destroyed) return; r.write(what.subarray((i * what.length) >> 3, ((i + 1) * what.length) >> 3)); await new Promise((d) => setTimeout(d, 100)); } r.end(); });
  await new Promise((d) => site.listen(0, "127.0.0.1", d)); const at = { url: "http://127.0.0.1:" + site.address().port + "/api/coder/model", headers: {} };
  try {
    const got = await accountSkills(at, fetch, { timeoutMs: 400 }).get(); assert.deepEqual(got.map((s) => [s.name, s.body.length]), [["my-skill", 5000]]);
    stuck = true; const t = Date.now(); assert.deepEqual(await accountSkills(at, fetch, { timeoutMs: 400 }).get(), []); assert.ok(Date.now() - t < 5000);
    stuck = false; assert.deepEqual(await accountSkills(at, fetch, { timeoutMs: 400, mostMs: 500 }).get(), [], "nor for ever");
    what = plugs; assert.equal((await L.accountPluginParts(at, fetch, { timeoutMs: 400 }).get()).agents[0].body.length, 5000, "the plugins' helpers, hooks and files too");
  } finally { site.closeAllConnections(); await new Promise((d) => site.close(d)); }
});

test("a first message with no internet doesn't leave the next one, with internet, without the person's skills", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = mkdtempSync(join(tmpdir(), "back-")), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, project = "local-back1", sent = []; let online = false, asks = 0;
  const fetchFn = async (_u, o) => { if (!online) throw new TypeError("fetch failed"); const b = JSON.parse(o.body); if (b.skills) asks++; return Response.json({ ok: true, ...(b.skills ? { skills: [{ name: "weekly-report", description: "d", body: "WEEKLY-WORDS", source: "saved" }] } : { hooks: [], agents: [], files: [], connectors: [] }) }); };
  const home = dir("home"), r = await makeLocalRunner({ folder: dir("home/shop"), home, chat: project, model: { url: "https://gofarther.test/api/coder/model", token: "t", desktop: "d", chat: project }, fetchFn, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"),
    env: { PATH: process.env.PATH, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async (q) => { sent.push(JSON.stringify(q.messages)); return { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; } });
  const say = async (text) => { const n = sent.length; assert.equal((await r.call("POST", "/turn", { project, text, messages: [], mode: "acceptEdits", rules: { allow: [] } })).status, 200); for (let i = 0; i < 1500 && !(await r.call("GET", "/state?project=" + project + "&since=0")).body.result; i++) await new Promise((d) => setTimeout(d, 5)); return sent.slice(n).join(); };
  try {
    assert.doesNotMatch(await say("/weekly-report"), /WEEKLY-WORDS/); online = true;
    assert.match(await say("/weekly-report"), /WEEKLY-WORDS/); await new Promise((d) => setTimeout(d, 50)); const n = asks;
    assert.match(await say("/weekly-report"), /WEEKLY-WORDS/); assert.ok(asks <= n + 1, "once it is there, no message waits for the server");
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});

test("the files of a skill of one's own are on the computer in a chat there, typed or loaded by Coder: it is told where each is, and can read it", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = mkdtempSync(join(tmpdir(), "own-")), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, project = "local-own1", home = dir("home"), b = await having([]); let sent = [], steps = [];
  const go = async (path, body) => (await handleCoderSkills(new Request("https://x/api/coder/coder-skills" + path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), b, { id: "u1", email: "ana@example.com" }, ("coder-skills" + path.split("?")[0]).split("/"))).json();
  const file = (await go("/upload?name=prices.csv", "tea,4")).file; await go("", { name: "price-list", when: "For prices", text: "PRICE-WORDS", files: [file.id] });
  const fetchFn = async (_u, o) => { const q = JSON.parse(o.body); return q.coderSkillFile ? coderSkillFile(b, "u1", q.coderSkillFile) : Response.json({ ok: true, ...(q.skills ? { skills: await P.ownerSkills(b, "u1") } : { hooks: [], agents: [], files: [], connectors: [] }) }); };
  const r = await makeLocalRunner({ folder: dir("home/shop"), home, chat: project, model: { url: "https://gofarther.test/api/coder/model", token: "t", desktop: "d", chat: project }, fetchFn, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"), env: { PATH: process.env.PATH, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async (q) => { sent.push(q.messages); return steps.shift() || { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; } });
  const say = async (text) => { sent = []; assert.equal((await r.call("POST", "/turn", { project, text, messages: [], mode: "acceptEdits", rules: { allow: [] } })).status, 200); for (let i = 0; i < 1500 && !(await r.call("GET", "/state?project=" + project + "&since=0")).body.result; i++) await new Promise((d) => setTimeout(d, 5)); return sent.map((m) => m.map((x) => (typeof x.content === "string" ? x.content : JSON.stringify(x.content))).join("\n")).at(-1); };
  try {
    const where = (t) => { assert.match(t, /PRICE-WORDS/); const m = /- prices\.csv \(5 bytes\): (\S+)/.exec(t); assert.ok(m, "told where it is"); assert.equal(readFileSync(m[1], "utf8"), "tea,4"); };
    where(await say("/price-list")); steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "t1", type: "function", function: { name: "skill", arguments: JSON.stringify({ skill: "price-list" }) } }] }, usage: { in: 1, out: 1 } }]; where(await say("What does tea cost?"));
    // (And a helper that starts with it.)
    mkdirSync(join(top, "home/.coder/agents"), { recursive: true }); writeFileSync(join(top, "home/.coder/agents/buyer.md"), "---\nname: buyer\ndescription: Buys\nskills: price-list\n---\nYou buy.\n");
    steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "t2", type: "function", function: { name: "agent", arguments: JSON.stringify({ description: "Buy tea", prompt: "Buy tea", subagent_type: "buyer", run_in_background: false }) } }] }, usage: { in: 1, out: 1 } }]; await say("Let the buyer do it"); where(sent.map((m) => m.map((x) => String(x.content)).join("\n")).find((t) => /preloaded-skill/.test(t)));
  } finally { await r.close(); spawnSync("chmod", ["-R", "u+w", top]); rmSync(top, { recursive: true, force: true }); } // (the skill's files are read only)
});

test("a plugin's own server has its two folders in its environment, as its hooks do; one of the person's own, and one on the web, has not", () => {
  const vars = { CLAUDE_PLUGIN_ROOT: "/p", CLAUDE_PLUGIN_DATA: "/d" }, env = (c, v) => expandConfig(c, {}, v).config.env;
  assert.deepEqual(env({ command: "node", args: ["s.js"], env: { ROOM: "${CLAUDE_PLUGIN_DATA}/rooms" } }, vars), { ...vars, ROOM: "/d/rooms" }); assert.deepEqual(env({ command: "node", env: { CLAUDE_PLUGIN_DATA: "/own" } }, vars).CLAUDE_PLUGIN_DATA, "/own");
  assert.equal(env({ command: "node" }), undefined); assert.equal(env({ url: "https://mcp.acme.dev/mcp" }, vars), undefined);
});

test("a skill that a file brought, from the file's own folder or by its paths, is still there with the next message, and in the / list; not after /clear", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = mkdtempSync(join(tmpdir(), "stays-")), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, project = "local-stay1", home = dir("home"), folder = dir("home/shop"); let sent = [], steps = [], messages = [];
  const put = (f, t) => { dir("home/shop/" + dirname(f)); writeFileSync(join(folder, f), t); }; put("pkg/a.txt", "x"); put("pkg/.coder/skills/ship/SKILL.md", "---\nname: ship\ndescription: Ships it\n---\nSHIP-WORDS\n"); put(".coder/skills/tidy/SKILL.md", '---\nname: tidy\ndescription: Tidies text\npaths: "**/*.txt"\n---\nTIDY-WORDS\n');
  const r = await makeLocalRunner({ folder, home, chat: project, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"), env: { PATH: process.env.PATH, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async (q) => { sent.push(JSON.stringify(q.messages)); return steps.shift() || { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; } });
  const say = async (text, more = {}) => { sent = []; assert.equal((await r.call("POST", "/turn", { project, text, messages, mode: "acceptEdits", rules: { allow: [] }, ...more })).status, 200); let st = null; for (let i = 0; i < 1500 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; if (!st.result) await new Promise((d) => setTimeout(d, 5)); } messages = st.result.messages; return sent.join(); };
  const names = async () => (await r.call("GET", "/state?skills=1")).body.skills.map((s) => s.name).filter((n) => /ship|tidy/.test(n)).sort().join();
  try {
    assert.doesNotMatch(await say("/ship"), /SHIP-WORDS|Ships it|Tidies text/); assert.equal(await names(), "tidy"); messages = [];
    steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "t1", type: "function", function: { name: "read", arguments: JSON.stringify({ path: "pkg/a.txt" }) } }] }, usage: { in: 1, out: 1 } }]; assert.match(await say("look"), /Ships it/);
    assert.equal(await names(), "ship,tidy"); const next = await say("/ship"); assert.match(next, /SHIP-WORDS/); assert.match(next, /Tidies text/);
    messages = []; assert.doesNotMatch(await say("/ship", { cleared: true }), /SHIP-WORDS|Ships it|Tidies text/); assert.equal(await names(), "tidy");
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});

test("several open chats, each a program of its own, unpack one plugin at the same moment: none is told it could not, and none finds files missing", async () => {
  const top = mkdtempSync(join(tmpdir(), "same-")), at = join(top, "one.mjs"), N = 6, zip = join(top, "z");
  writeFileSync(zip, zipOf(Object.fromEntries(Array.from({ length: 200 }, (_, i) => ["skills/ship/ref/f" + i, "x" + i]))));
  writeFileSync(at, `import { readFileSync, readdirSync } from "node:fs"; import { PLUGIN_HOME as H, ensurePluginFiles } from ${JSON.stringify(new URL("../container/coder-pluginfiles.mjs", import.meta.url).href)};
    const zip = readFileSync(${JSON.stringify(zip)}); process.on("message", async ({ home, when }) => { while (Date.now() < when); const root = "/cache/m/kit/1", failed = await ensurePluginFiles([{ id: "kit@m", key: "k", base: "", root: H + root, data: H + "/data/kit", stamp: 5 }], async () => zip, { home, map: (p) => home + p.slice(H.length) }); let gone = 0; for (let i = 0; i < 150; i++) { try { if (readdirSync(home + root + "/skills/ship/ref").length !== 200) gone++; } catch { gone++; } } process.send({ failed, gone }); }); process.send("ready");`);
  const chats = Array.from({ length: N }, () => fork(at)), said = (c) => new Promise((ok) => c.once("message", ok));
  try { await Promise.all(chats.map(said)); for (let n = 0; n < 40; n++) { const when = Date.now() + 25, got = await Promise.all(chats.map((c) => { const r = said(c); c.send({ home: join(top, String(n)), when }); return r; })); assert.deepEqual(got, Array.from({ length: N }, () => ({ failed: [], gone: 0 }))); } } finally { for (const c of chats) c.kill(); rmSync(top, { recursive: true, force: true }); }
});

test("/reload-skills says what came and went since the chat's last message; a skill a file brought is not counted as gone", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = mkdtempSync(join(tmpdir(), "again-")), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, project = "local-again1", home = dir("home"), folder = dir("home/shop"); let steps = [], messages = [];
  const put = (n) => { dir("home/shop/" + dirname(n) + "/.coder/skills/" + n.split("/").pop()); writeFileSync(join(folder, dirname(n), ".coder/skills", n.split("/").pop(), "SKILL.md"), "---\ndescription: d\n---\nWords\n"); }; put("./old"); put("pkg/ship"); writeFileSync(join(folder, "pkg/a.txt"), "x");
  const r = await makeLocalRunner({ folder, home, chat: project, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"), env: { PATH: process.env.PATH, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async () => steps.shift() || { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } } });
  const say = async (text) => { assert.equal((await r.call("POST", "/turn", { project, text, messages, mode: "acceptEdits", rules: { allow: [] } })).status, 200); let st = null; for (let i = 0; i < 1500 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; if (!st.result) await new Promise((d) => setTimeout(d, 5)); } messages = st.result.messages; return (st.events.find((e) => e.type === "note" && /^Reloaded skills/.test(e.text)) || {}).text; };
  try {
    steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "t1", type: "function", function: { name: "read", arguments: JSON.stringify({ path: "pkg/a.txt" }) } }] }, usage: { in: 1, out: 1 } }]; await say("look");
    put("./fresh"); rmSync(join(folder, ".coder/skills/old"), { recursive: true }); assert.match(await say("/reload-skills"), /^Reloaded skills: \d+ available, 1 added, 1 removed\. Added: fresh\. Removed: old\./);
    assert.match(await say("/reload-skills"), /, 0 added, 0 removed\./);
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});

test("a Working folder's skills and helpers are in the / list and in /agents, as they are in the chat; not once it is taken off", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = realpathSync(mkdtempSync(join(tmpdir(), "work-"))), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, folder = dir("home/shop"), home = dir("home"), shared = dir("home/shared"), project = "local-work1"; let sent = [];
  dir("home/shared/.coder/skills/ship"); writeFileSync(join(shared, ".coder/skills/ship/SKILL.md"), "---\nname: ship\ndescription: Ships it\n---\nSHIP-WORDS\n"); dir("home/shared/.coder/agents"); writeFileSync(join(shared, ".coder/agents/mover.md"), "---\nname: mover\ndescription: Moves\n---\nMove.\n");
  const r = await makeLocalRunner({ folder, home, chat: project, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"), env: { PATH: process.env.PATH, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async (q) => { sent.push(JSON.stringify(q.messages)); return { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; } });
  const say = async (text, dirs) => { sent = []; assert.equal((await r.call("POST", "/turn", { project, text, messages: [], mode: "acceptEdits", rules: { allow: [], dirs } })).status, 200); for (let i = 0; i < 1500 && !(await r.call("GET", "/state?project=" + project + "&since=0")).body.result; i++) await new Promise((ok) => setTimeout(ok, 5)); return sent.join("\n"); };
  const has = async () => [(await r.call("GET", "/state?skills=1")).body.skills.some((s) => s.name === "ship"), /"mover"/.test(JSON.stringify((await r.call("GET", "/state?helpers=1")).body))].join();
  try {
    assert.match(await say("/ship", [shared]), /SHIP-WORDS/); assert.equal(await has(), "true,true");
    assert.doesNotMatch(await say("/ship", []), /SHIP-WORDS/); assert.equal(await has(), "false,false");
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});

test("a program in a plugin's bin folder is found by Coder's commands, after the person's own: the startup file's PATH doesn't take it away", async () => {
  process.env.CODER_LOCAL_TEST = "1"; const { makeLocalRunner } = await import("../container/coder-local.mjs"), top = realpathSync(mkdtempSync(join(tmpdir(), "bins-"))), dir = (n) => { const d = join(top, n); mkdirSync(d, { recursive: true }); return d; }, project = "local-bins1", home = dir("home"), folder = dir("home/shop"), root = dir("home/.coder/plugins/cache/m/tools one/1.0.0"); let sent = [], steps = [], messages = [];
  writeFileSync(join(home, ".bashrc"), 'export PATH="$PATH:' + dir("home/mine") + '"\n'); writeFileSync(join(home, "mine", "both"), "#!/bin/sh\necho OWN-BOTH\n", { mode: 0o755 });
  dir("home/.coder/plugins/cache/m/tools one/1.0.0/bin"); for (const n of ["hello-plugin", "both"]) writeFileSync(join(root, "bin", n), "#!/bin/sh\necho PLUGIN-" + n + "\n", { mode: 0o755 });
  dir("home/.coder/plugins/cache/m/tools one/1.0.0/.claude-plugin"); writeFileSync(join(root, ".claude-plugin", "plugin.json"), '{"name":"tools"}'); writeFileSync(join(home, ".coder", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "tools@m": [{ scope: "user", installPath: root, version: "1.0.0" }] } })); writeFileSync(join(home, ".coder", "settings.json"), '{"enabledPlugins":{"tools@m":true}}');
  const r = await makeLocalRunner({ folder, home, chat: project, memRoot: dir("m"), gitRoot: dir("g"), bgRoot: dir("b"), env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, send: async (q) => { sent.push(JSON.stringify(q.messages)); return steps.shift() || { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; } });
  try {
    steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "b1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "hello-plugin; both" }) } }] }, usage: { in: 1, out: 1 } }];
    assert.equal((await r.call("POST", "/turn", { project, text: "go", messages, mode: "acceptEdits", rules: { allow: ["Bash"] } })).status, 200); let st = null; for (let i = 0; i < 3000 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; if (!st.result) await new Promise((d) => setTimeout(d, 5)); }
    assert.match(sent.at(-1), /PLUGIN-hello-plugin/); assert.match(sent.at(-1), /OWN-BOTH/); assert.doesNotMatch(sent.at(-1), /PLUGIN-both/);
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});
