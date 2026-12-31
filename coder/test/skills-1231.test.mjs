// SKILLS AND PLUGINS, CHECKED AGAIN (2026-12-31): what a chat is sent of the person's skills, and what is said about them.
// No network, no AI call: the Worker's own code over a made-up bucket.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleCoderSkills } from "../src/coder-skills-page.mjs";
import * as P from "../src/coder-plugins.mjs";
import { accountSkills } from "../container/local-mcp.mjs";
import { withOwnerSkills, pluginTool } from "../container/coder-plugins.mjs";
import * as L from "../container/local-plugins.mjs";
import { withMoreSkills } from "../container/coder-more-skills.mjs";
import { overrideOffText } from "../container/coder-skill-settings.mjs";
import { SKILLS_MAX } from "../container/coder-skills.mjs";
import { RUN_SKILLS } from "../container/coder-run-skills.mjs";
import { shaky } from "./fixtures/mate-skill-kit.mjs";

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
