// CODER'S SKILLS, THE SERVER AND THE AGENT (2026-12-27; src/coder-skills-page.mjs, coder-plugins.mjs ownerSkills, container/coder-plugins.mjs
// withOwnerSkills): the 21 everybody has, the switch in chats on the computer and in the cloud, old names, a person's own, files. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shaky, zip } from "./fixtures/mate-skill-kit.mjs";
import { world } from "./team-fakes.mjs";
import { builtinSkillsText } from "../make-builtin-skills.mjs";
import * as P from "../src/coder-plugins.mjs";
import { FROM_PLUGIN, coderSkillFile, handleCoderSkills, ours } from "../src/coder-skills-page.mjs";
import { withOwnerSkills } from "../container/coder-plugins.mjs";
import { applyPluginSwitches } from "../container/coder-pluginfiles.mjs";
import { syncedSkills } from "../container/local-plugins.mjs";
import { accountSkills } from "../container/local-mcp.mjs";
import { cleanMateSkills, localSkillFetcher, makeSkillFiles } from "../container/mate-skills.mjs";
import { withWorkflowSkills } from "../container/coder-workflow-skills.mjs";
import { slashSkill, skillNamed, skillsListing } from "../container/coder-skills.mjs";

const BUILTIN = ["batch", "simplify", "run", "verify", "run-skill-generator", "fewer-permission-prompts", "update-config", "debug", "dataviz", "workflow-authoring"];
const GIVEN = ["commit-messages", "explain-code", "refactor-safely", "security-check", "review-changes", "testing", "frontend", "database", "project-tracking", "monitoring", "docs-writer"];
const OLD = { "code-review:review-changes": "review-changes", "testing:write-tests": "testing", "frontend:ui-polish": "frontend", "database:safe-migrations": "database", "project-tracking:issue-to-pr": "project-tracking", "monitoring:debug-from-sentry": "monitoring", "docs-writer:write-docs": "docs-writer", "code-review:pre-push": "pre-push", "docs-writer:changelog": "changelog" };
const get = async (b, k) => { const o = await b.get(k); return o ? JSON.parse(await o.text()) : null; }, put = (b, k, v) => b.put(k, JSON.stringify(v));
function person(b, id = "u1", more = {}) {
  const user = { id, email: id + "@x.y", ...more };
  const raw = (m, path, body) => { const url = new URL("https://gofarther.dev/api/coder/coder-skills" + path); return handleCoderSkills(new Request(url, { method: m, ...(body === undefined ? {} : { duplex: "half", body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body) }) }), b, user, url.pathname.replace("/api/coder/", "").split("/").filter(Boolean)); };
  const call = async (...a) => { const r = await raw(...a); return { status: r.status, ...(await r.json()) }; };
  return { raw, call, list: async () => (await call("GET", "")).skills, one: async (x) => (await call("GET", "/" + x)).skill, on: (x, on) => call("POST", "/" + x + "/on", { on }), make: (o = {}) => call("POST", "", { name: "my-way", when: "sometimes", text: "Do it.", ...o }), up: (n, x = "hello") => call("POST", "/upload?name=" + encodeURIComponent(n), x), read: (n, x) => call("POST", "/read?name=" + encodeURIComponent(n), x),
    page: async (m, path, body) => { const r = await P.handlePluginRoutes(new Request("https://x/api/coder/" + path, { method: m, ...(body ? { body: JSON.stringify(body) } : {}) }), b, id, path.split("/"), { env: {} }); return { status: r.status, ...(await r.json()) }; } };
}
/** What a chat's agent has: the account's list as the Worker sends it, then the built-in ones after it, as server.mjs puts them. */
const agentHas = async (b, uid = "u1", repo = []) => withWorkflowSkills(withOwnerSkills(repo, await P.ownerSkills(b, uid)), {});
/** Whether /name runs, by itself and by "/". */
const usable = (list, name) => { const s = skillNamed(list, name); return !!s && s.override !== "off" && !s.switchedOff && !!s.body; };

test("the texts the page shows are the built-in skills' own", () => assert.equal(readFileSync(new URL("../src/coder-builtin-skills.json", import.meta.url), "utf8"), builtinSkillsText(), "run node make-builtin-skills.mjs from coder/"));

test("21 for everybody, on, by Go Farther; nothing is stored, no connector and no automatic command comes with them", async () => {
  const { b } = shaky(), p = person(b), l = await p.list();
  assert.deepEqual(l.map((s) => s.name).sort(), [...BUILTIN, ...GIVEN].sort()); assert.equal(l.length, 21);
  for (const s of l) { assert.deepEqual([s.id, s.by, s.on, s.mine, s.ours], ["gf-" + s.name, "Go Farther", true, false, true]); const o = await p.one(s.id); assert.ok(o.text.length > 40 && o.when.length > 10 && o.when.length < 90, s.name); assert.deepEqual([o.settings, o.files], [[], []]); }
  const parts = await P.ownerPluginParts(b, "u1", {}); assert.deepEqual([parts.hooks, parts.agents.map((a) => [a.id, a.enabled])], [[], [["code-review", true]]], "the review helper comes; the reminder after each edit doesn't");
  assert.deepEqual((await (await P.handlePluginRoutes(new Request("https://x/plugins"), b, "u1", ["plugins"], { env: {} })).json()).installed, []);
  assert.deepEqual([...b.map ? b.map.keys() : []].filter((k) => /connectors|plugins\.json|skills/.test(k)), []);
});

test("usable by / and by itself in both kinds of chat, by the old names too", async () => {
  const { b } = shaky(), l = await agentHas(b);
  for (const n of GIVEN) assert.ok(usable(l, n), n);
  for (const [was, is] of Object.entries(OLD)) { const s = skillNamed(l, was); assert.ok(s, was); assert.equal(s.name, is); assert.equal(slashSkill("/" + was + " now", l).skill.name, is); }
  const told = JSON.stringify(skillsListing(l)); for (const n of GIVEN) assert.ok(told.includes(n), n + " is told to the agent");
  // A chat on the computer: the same list, asked for by the app.
  const app = accountSkills({ url: "https://x/api/coder/model", headers: {} }, async () => new Response(JSON.stringify({ ok: true, skills: await P.ownerSkills(b, "u1") }))), here = withOwnerSkills([], syncedSkills(await app.get(), null, new Set()));
  for (const n of GIVEN) assert.ok(usable(here, n), n);
});

test("switched off: offered and run nowhere, whichever kind it is, and by no name; on again it is back", async () => {
  const { b } = shaky(), p = person(b);
  for (const n of ["simplify", "verify", "commit-messages", "review-changes", "docs-writer"]) assert.deepEqual(await p.on("gf-" + n, false), { status: 200, ok: true, on: false });
  assert.deepEqual((await p.list()).filter((s) => !s.on).map((s) => s.name).sort(), ["commit-messages", "docs-writer", "review-changes", "simplify", "verify"]); assert.equal((await p.one("gf-simplify")).on, false);
  const l = await agentHas(b), told = JSON.stringify(skillsListing(l));
  for (const n of ["simplify", "commit-messages", "review-changes", "docs-writer", "pre-push", "changelog", "code-review:review-changes", "docs-writer:write-docs"]) assert.equal(usable(l, n), false, n);
  for (const n of ["simplify", "commit-messages", "review-changes", "docs-writer"]) assert.ok(!told.includes('"' + n) && !told.includes("- " + n), n);
  assert.ok(usable(l, "testing"));
  // The machine's way in, and an app from before, which leaves out what has no text.
  const wire = await P.ownerSkills(b, "u1"); assert.deepEqual(wire.find((s) => s.name === "simplify"), { name: "simplify", off: true, ours: true }); assert.ok(wire.filter((s) => s.off).every((s) => !("body" in s)));
  const app = accountSkills({ url: "https://x/api/coder/model", headers: {} }, async () => new Response(JSON.stringify({ ok: true, skills: wire }))); assert.equal(usable(withWorkflowSkills(withOwnerSkills([], await app.get()), {}), "simplify"), false);
  assert.equal((await P.ownerPluginParts(b, "u1", {})).agents[0].enabled, false, "its helper is off with it");
  const page = await p.page("GET", "owner-skills"); assert.ok(page.off.includes("simplify")); assert.ok(!page.ours.some((s) => s.name === "review-changes")); assert.ok(page.ours.some((s) => s.name === "testing"));
  assert.ok(!(await P.pluginsApi({}, b, "u1", {}, { action: "skills_owner" })).skills.some((s) => s.off));
  await p.on("gf-simplify", true); await p.on("gf-review-changes", true); const again = await agentHas(b); assert.ok(usable(again, "simplify") && usable(again, "review-changes") && usable(again, "code-review:pre-push"));
  // Two at once, both kept.
  await Promise.all(["run", "debug", "testing", "frontend"].map((n) => p.on("gf-" + n, false))); assert.deepEqual((await p.list()).filter((s) => !s.on).length, 7);
  assert.equal((await person(b, "u2").list()).every((s) => s.on), true, "nobody else's");
});

test("ours can only be switched off", async () => {
  const p = person(shaky().b);
  assert.equal((await p.call("PUT", "/gf-testing", { name: "testing", when: "", text: "Mine", rev: "" })).status, 409); assert.equal((await p.call("DELETE", "/gf-testing")).status, 409);
  assert.equal((await p.on("gf-nothing", false)).status, 404); assert.equal((await p.call("POST", "/gf-testing/on", { on: "no" })).status, 400); assert.equal((await p.call("GET", "/gf-__proto__")).status, 404); assert.equal((await p.call("GET", "/%E0%A4%A")).status, 404);
});

test("one of the seven installed before as a plugin: its switch, its connectors and its reminder stay; shown once", async () => {
  const { b } = shaky(), p = person(b), old = (n, more = {}) => ({ ...P.PLUGIN_CATALOG.find((x) => x.name === n), at: 1, ...more });
  await put(b, "coder/u1/plugins.json", [old("testing"), old("monitoring", { enabled: false })]); const was = await get(b, "coder/u1/plugins.json");
  const l = await p.list(); assert.equal(l.length, 21); assert.equal(l.find((s) => s.name === "testing").on, true); assert.equal(l.find((s) => s.name === "monitoring").on, false);
  assert.deepEqual((await p.page("GET", "plugins")).installed, []); assert.deepEqual(await get(b, "coder/u1/plugins.json"), was, "reading changes nothing");
  assert.deepEqual((await P.ownerPluginParts(b, "u1", {})).hooks.length, 1, "the reminder stays for who had it"); assert.equal((await agentHas(b)).filter((s) => s.name === "testing").length, 1);
  await p.on("gf-testing", false); assert.equal((await get(b, "coder/u1/plugins.json")).find((x) => x.name === "testing").enabled, false); assert.ok((await P.ownerPluginParts(b, "u1", {})).hooks.every((h) => h.enabled === false));
  await p.on("gf-monitoring", true); assert.equal((await p.list()).find((s) => s.name === "monitoring").on, true);
  // A page from before, which has only the plugin's names.
  assert.equal((await p.page("POST", "plugins/testing/enabled", { enabled: true })).enabled, true); assert.equal((await p.list()).find((s) => s.name === "testing").on, true);
});

test("a page or an app from before asks for one: it is switched on, with no connector and no copy", async () => {
  const { b } = shaky(), p = person(b); await p.on("gf-project-tracking", false); await p.on("gf-explain-code", false);
  const r = await p.page("POST", "plugins", { name: "project-tracking" }); assert.deepEqual([r.ok, r.already, r.added], [true, true, []]); assert.equal((await P.pluginsApi({}, b, "u1", {}, { action: "plugins_install", name: "monitoring" })).ok, true);
  assert.equal((await p.page("POST", "owner-skills", { name: "explain-code" })).ok, true); assert.equal((await p.list()).every((s) => s.on), true);
  for (const k of ["plugins.json", "skills.json", "connectors.json"]) assert.equal(await get(b, "coder/u1/" + k), null, k);
  assert.ok((await P.pluginsApi({}, b, "u1", {}, { action: "plugins_search", keywords: ["test"] })).plugins.every((x) => !Object.hasOwn(FROM_PLUGIN, x.name)));
});

test("a person's own of the same name is the one that is used and shown, a built-in's name too", async () => {
  const { b } = shaky(), p = person(b);
  for (const name of ["testing", "Simplify"]) assert.equal((await p.make({ name, text: "My own way." })).status, 200, name);
  const l = await p.list(); assert.equal(l.length, 21); assert.deepEqual(l.filter((s) => s.mine).map((s) => s.id).sort(), ["own-simplify", "own-testing"]);
  const a = await agentHas(b); for (const n of ["testing", "simplify"]) { const s = skillNamed(a, n); assert.equal(s.body, "My own way."); assert.equal(a.filter((x) => x.name.toLowerCase() === n).length, 1); }
  // Off, it does not uncover ours; deleted, ours is back.
  await p.on("own-testing", false); assert.equal(usable(await agentHas(b), "testing"), false); await p.call("DELETE", "/own-testing"); assert.equal((await p.list()).find((s) => s.name === "testing").ours, true); assert.ok(usable(await agentHas(b), "testing"));
  assert.equal((await p.make({ name: "clear" })).status, 409); assert.equal((await p.make({ name: "page-design" })).status, 409);
});

test("a skill of the project's own with that name stays the project's", async () => {
  const { b } = shaky(), p = person(b), repo = [{ name: "testing", description: "d", body: "The project's.", dir: "/w/.coder/skills/testing", source: "project" }];
  assert.equal(skillNamed(await agentHas(b, "u1", repo), "testing").body, "The project's."); await p.on("gf-testing", false); assert.equal(skillNamed(await agentHas(b, "u1", repo), "testing").body, "The project's.");
});

test("switches a computer or a repository had for the plugin go on counting", async () => {
  const wire = await P.ownerSkills(shaky().b, "u1"), has = (l, n) => l.some((s) => s.name === n);
  const l = syncedSkills(wire, { skills: false, off: ["testing"] }, new Set()); assert.ok(has(l, "commit-messages") && has(l, "database"));
  assert.ok(!has(l, "testing")); const r = applyPluginSwitches({ ownerSkills: wire }, { testing: false }).ownerSkills; assert.ok(!has(r, "testing") && has(r, "database"));
});

test("a person's own: made, opened, edited with its settings kept, renamed, switched, deleted; two windows; pressed twice", async () => {
  const { b, s } = shaky(), p = person(b); await put(b, "coder/u1/me.json", { name: "Ana" });
  const body = "---\nallowed-tools: Read, Bash(git log:*)\n---\nLook at the log.";
  const m = await p.make({ name: "weekly-report", when: "On Fridays", text: body }); assert.equal(m.status, 200); assert.deepEqual([m.skill.id, m.skill.by, m.skill.mine, m.skill.on], ["own-weekly-report", "Ana", true, true]);
  assert.equal((await p.make({ name: "weekly-report", when: "On Fridays", text: body })).status, 200, "pressed twice: one skill"); assert.equal((await p.make({ name: "weekly-report", text: "Other" })).status, 409); assert.equal((await get(b, "coder/u1/skills.json")).length, 1);
  const o = await p.one("own-weekly-report"); assert.equal(o.text, "Look at the log."); assert.deepEqual(o.settings, ["allowed-tools"]);
  await p.on(o.id, false); const o2 = await p.one(o.id); assert.equal(o2.on, false); assert.equal((await agentHas(b)).find((x) => x.name === "weekly-report").switchedOff, true);
  const e = await p.call("PUT", "/" + o.id, { name: "friday-report", when: "", text: "Look twice.", rev: o2.rev }); assert.equal(e.status, 200, JSON.stringify(e)); assert.equal(e.skill.id, "own-friday-report"); assert.equal(e.skill.on, false, "an edit switches nothing");
  assert.match((await get(b, "coder/u1/skills.json"))[0].body, /^---\nallowed-tools: Read, Bash\(git log:\*\)\n---\nLook twice\.$/);
  assert.equal((await p.call("PUT", "/own-friday-report", { name: "friday-report", when: "", text: "Again", rev: o.rev })).status, 409, "changed in another window"); assert.equal((await p.call("PUT", "/own-gone", { name: "gone", when: "", text: "x", rev: "" })).status, 404);
  assert.equal((await p.call("PUT", "/own-friday-report", { name: "review-changes", when: "", text: "Mine.", rev: e.skill.rev })).skill.id, "own-review-changes", "one of ours' names");
  assert.equal((await p.call("DELETE", "/own-review-changes")).status, 200); assert.equal((await p.call("DELETE", "/own-review-changes")).status, 404);
  for (const [bad, field] of [[{ name: " " }, "name"], [{ text: " " }, "text"], [{ text: "x".repeat(20_001) }, "text"], [{ when: "w".repeat(251) }, "description"], [{ name: "n".repeat(65) }, undefined], [{ name: "two words" }, undefined]]) { const r = await p.make(bad); assert.ok(r.status >= 400 && r.error, JSON.stringify(bad).slice(0, 40)); if (field) assert.equal(r.field, field); assert.doesNotMatch(r.error, /Mate/); }
  for (let i = 0; i < 50; i++) assert.equal((await p.make({ name: "s" + i })).status, 200); const over = await p.make({ name: "s50" }); assert.match(over.error, /50 skills of your own/);
  assert.equal((await P.ownerSkills(b, "u1")).filter((x) => x.ours && !x.off).length, 13, "fifty of one's own leave room for ours");
  s.fail = (w) => w === "put"; assert.equal((await p.on("gf-testing", false)).status, 503); s.fail = (w) => w === "get"; assert.equal((await p.call("GET", "")).status, 503);
});

test("files: kept with a skill, put on the computer when it is loaded, gone with it", async () => {
  const { b } = shaky(), p = person(b), keys = async (x) => (await b.list({ prefix: "coder/u1/" + x })).objects.map((o) => o.key);
  const a = (await p.up("steps.txt", "one two")).file, c = (await p.up("tool.py", "print(1)")).file; assert.equal((await keys("skill-staged/")).length, 2);
  const m = await p.make({ files: [a.id, c.id] }); assert.equal(m.skill.files, 2); assert.equal((await keys("skill-staged/")).length, 0); assert.deepEqual((await p.one("own-my-way")).files.map((f) => f.name), ["steps.txt", "tool.py"]);
  assert.equal(await (await p.raw("GET", "/own-my-way/files/" + a.id)).text(), "one two"); assert.equal((await person(b, "u2").raw("GET", "/own-my-way/files/" + a.id)).status, 404);
  // The chat's tool that saves a skill, and the switch, leave them alone.
  await p.on("own-my-way", false); await p.on("own-my-way", true); assert.equal((await get(b, "coder/u1/skills.json"))[0].files.length, 2);
  const [s] = (await agentHas(b)).filter((x) => x.name === "my-way"); assert.equal(s.fileSkill.id, "own-my-way");
  const home = mkdtempSync(join(tmpdir(), "csk-"));
  try {
    const store = makeSkillFiles({ root: join(home, "skill-files") }), fetchOne = localSkillFetcher({ url: "https://x/api/coder/model", headers: {} }, async (u, o) => { assert.equal(u, "https://x/api/coder/mcp"); return coderSkillFile(b, "u1", JSON.parse(o.body).coderSkillFile); });
    const got = await store.load(cleanMateSkills([s.fileSkill])[0], fetchOne); assert.deepEqual([got.failed, got.files.map((f) => f.name)], [[], ["steps.txt", "tool.py"]]); assert.equal(readFileSync(got.files[0].path, "utf8"), "one two");
    store.clean([]); assert.equal(existsSync(got.dir), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
  const r = (await p.one("own-my-way")).rev, e = await p.call("PUT", "/own-my-way", { name: "my-way", when: "sometimes", text: "Do it.", rev: r, files: [c.id] }); assert.equal(e.skill.files, 1); assert.deepEqual(await keys("skill-files/"), ["coder/u1/skill-files/" + c.id]);
  await p.on("own-my-way", false); assert.equal((await coderSkillFile(b, "u1", { skill: "own-my-way", file: c.id })).status, 404, "off: not given out");
  await p.call("DELETE", "/own-my-way"); assert.deepEqual(await keys("skill-files/"), []); assert.equal((await p.make({ files: ["nothing"] })).status, 400); assert.equal((await p.make({ files: "x" })).status, 400);
});

test("a skill from a file keeps its settings, and its files come with it", async () => {
  const p = person(shaky().b), md = "---\nname: log-report\ndescription: On Fridays\nallowed-tools:\n  - Read\nmodel: inherit\n---\n\nLook at notes.txt.\n";
  const one = await p.read("SKILL.md", md); assert.deepEqual([one.name, one.when, one.text], ["log-report", "On Fridays", "---\nallowed-tools:\n  - Read\nmodel: inherit\n---\nLook at notes.txt."]);
  const z = await p.read("log.zip", zip([{ name: "log/SKILL.md", body: md }, { name: "log/notes.txt", body: "n" }])); assert.equal(z.files.length, 1); assert.match(z.text, /^---\nallowed-tools/);
  const m = await p.make({ name: z.name, when: z.when, text: z.text, files: z.files.map((f) => f.id) }); assert.equal(m.status, 200); assert.deepEqual((await p.one(m.skill.id)).settings.length > 0, true);
  for (const n of ["notes.txt", "log.zip"]) assert.equal((await p.read(n, "just words")).notSkill, true);
});

test("a team's skill: seen by everybody in it, switched off only for oneself, changed by nobody here; one's own and ours beside it", async () => {
  const w = world(); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, mia); const o = { team: t.id }, url = "/team/" + t.id, C = "/coder-skills"; await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
    await ana.post(url + "/skill", { name: "house-style", description: "How we write", body: "Write short." }); await ana.post(url + "/skill", { name: "testing", description: "Ours", body: "The team's tests." });
    const l = (await mia.get(C, o)).d.skills, s = l.find((x) => x.name === "house-style"); assert.equal(l.length, 22, "the team's testing is shown once"); assert.deepEqual([s.id, s.by, s.mine, s.team, s.on], ["team-house-style", "Sunny Shop", false, true, true]); assert.equal(l.find((x) => x.name === "testing").team, true);
    assert.equal((await mia.get(C + "/" + s.id, o)).d.skill.text, "Write short."); assert.equal((await mia.get(C)).d.skills.length, 21, "at home: ours alone"); assert.equal((await mia.get(C + "/" + s.id)).status, 404);
    for (const [m, b] of [["PUT", { name: "x", text: "y", rev: "" }], ["DELETE"]]) { const r = await mia.call(m, C + "/" + s.id, b, o); assert.equal(r.status, 409); assert.match(r.d.error, /admin looks after/); }
    assert.equal((await mia.post(C + "/" + s.id + "/on", { on: false }, o)).d.on, false); assert.equal((await mia.get(C, o)).d.skills.find((x) => x.id === s.id).on, false); assert.equal((await ana.get(C, o)).d.skills.find((x) => x.id === s.id).on, true, "only for oneself");
  } finally { w.end(); }
});
