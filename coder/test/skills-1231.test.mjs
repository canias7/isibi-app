// SKILLS AND PLUGINS, CHECKED AGAIN (2026-12-31): what a chat is sent of the person's skills, and what is said about them.
// No network, no AI call: the Worker's own code over a made-up bucket.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../src/coder-plugins.mjs";
import { accountSkills } from "../container/local-mcp.mjs";
import { withOwnerSkills } from "../container/coder-plugins.mjs";
import { SKILLS_MAX } from "../container/coder-skills.mjs";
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
