// THE WORKFLOW TOOL'S GAPS AGAINST CLAUDE CODE'S DOCS (2026-11-29, code.claude.com/docs/en/workflows): the 4,096-item cap on
// one parallel() or pipeline() call; import() refused before the run; plugin workflows run as <plugin>:<name>; workflows
// turned off by disableWorkflows or CODER_DISABLE_WORKFLOWS (the tool not offered); workflowSizeGuideline as advice in the
// tool's description. The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const S = await import("../container/server.mjs");

const META = "export const meta = { name: 'w', description: 'd' }\n";

test("parallel() and pipeline() take at most 4,096 items; a longer list is rejected with an error, 4,096 is fine", async () => {
  assert.equal(G.WORKFLOW_ITEMS_MAX, 4096);
  const ok = await G.workflowStep({ script: META + "const r = await pipeline(Array.from({ length: 4096 }, (_, i) => i), (x) => x * 2); return r.length;", done: [] });
  assert.equal(ok.status, "done"); assert.equal(ok.result, 4096);
  const p = await G.workflowStep({ script: META + "return await pipeline(Array.from({ length: 4097 }), (x) => x);", done: [] });
  assert.equal(p.status, "error"); assert.match(p.error, /pipeline\(\) received 4097 items, more than the limit of 4,096/);
  const q = await G.workflowStep({ script: META + "return await parallel(Array.from({ length: 5000 }, () => () => 1));", done: [] });
  assert.equal(q.status, "error"); assert.match(q.error, /parallel\(\) received 5000 items/);
});

test("a script that contains import() fails its check before the run starts", () => {
  const r = G.syntaxCheck(META + "const m = await import('node:fs'); return 1;");
  assert.match(r.error, /contains import\(\)/);
  assert.equal(r.meta.name, "w");
  assert.equal(G.syntaxCheck(META + "const important = 1; return important;").error, undefined);
});

test("a plugin's workflow is found by its meta.name in the plugin's workflows/ folder and runs as <plugin>:<name>", () => {
  const files = { "/opt/coder-plugins/cache/m/acme-tools/1/workflows/a.js": "export const meta = { name: 'release-audit', description: 'x' }\nreturn 1;" };
  const fs = { read: (f) => files[f], list: (d) => Object.keys(files).filter((f) => f.startsWith(d + "/")).map((f) => f.slice(d.length + 1)) };
  const roots = S.pluginWorkflowRoots([{ id: "acme-tools@m", enabled: true, root: "/opt/coder-plugins/cache/m/acme-tools/1" }, { id: "off@m", enabled: false, root: "/opt/coder-plugins/cache/m/off/1" }]);
  assert.deepEqual(roots, [{ plugin: "acme-tools", root: "/opt/coder-plugins/cache/m/acme-tools/1" }]);
  const got = G.pluginWorkflow(roots, "/acme-tools:release-audit", fs);
  assert.equal(got.scriptPath, "/opt/coder-plugins/cache/m/acme-tools/1/workflows/a.js");
  assert.match(G.pluginWorkflow(roots, "acme-tools:nope", fs).error, /has no workflow nope/);
  assert.match(G.pluginWorkflow(roots, "off:x", fs).error, /no plugin off/);
  assert.equal(G.pluginWorkflow(roots, "plain", fs), null);
});

test("the workflow tool runs a plugin's workflow by name, and refuses when workflows are off", async () => {
  const replies = [];
  const files = { "/opt/coder-plugins/cache/m/acme/1/workflows/r.js": "export const meta = { name: 'rel', description: 'x' }\nreturn 1;" };
  const k = { reply: (t) => replies.push(t), emit: () => {}, runs: new Map(), isSub: false, readText: async () => ({ error: "missing" }), writeText: async () => ({}), step: G.workflowStep, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub: async () => ({ status: "done", messages: [], usage: [] }), pluginWorkflows: [{ plugin: "acme", root: "/opt/coder-plugins/cache/m/acme/1" }], pluginFs: { read: (f) => files[f], list: () => ["r.js"] } };
  await G.agentToolCall({ id: "w1", name: "workflow", args: { name: "acme:rel" } }, k);
  assert.match(replies[0], /\/opt\/coder-plugins\/cache\/m\/acme\/1\/workflows\/r\.js|rel/);
  assert.doesNotMatch(replies[0], /^error/);
  await G.agentToolCall({ id: "w2", name: "workflow", args: { name: "acme:rel" } }, { ...k, workflowsOff: true });
  assert.match(replies.at(-1), /workflows are turned off/);
});

test("disableWorkflows in the repository's settings, or CODER_DISABLE_WORKFLOWS / CLAUDE_CODE_DISABLE_WORKFLOWS, turn workflows off", () => {
  assert.equal(S.workflowsOffFor({ CODER_DISABLE_WORKFLOWS: "1" }, {}), true);
  assert.equal(S.workflowsOffFor({ CLAUDE_CODE_DISABLE_WORKFLOWS: "true" }, {}), true);
  assert.equal(S.workflowsOffFor({}, { workflowsOff: true }), true);
  assert.equal(S.workflowsOffFor({}, {}), false);
  assert.equal(S.OWNER_CC_NAMES.CLAUDE_CODE_DISABLE_WORKFLOWS, "CODER_DISABLE_WORKFLOWS");
});

test("with workflows off the workflow tool is not offered; on, its description carries the size guideline", async () => {
  const seen = [];
  let desc = null;
  const send = async (req) => { seen.push((req.tools || []).map((t) => t.function && t.function.name)); const w = (req.tools || []).find((t) => t.function && t.function.name === "workflow"); if (w) desc = w; return { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; };
  const deps = { send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => "/data/coder/projects/wf-1129", root: "/data/coder/projects/wf-1129", home: "/home/dev", chatId: "wf-1129", where: (p) => p, toolSearch: "false" };
  const opts = { text: "hi", mode: "auto", rules: { allow: [], ask: [], deny: [] } };
  await A.runCoder(deps, { ...opts, workflowsOff: true });
  assert.ok(seen.length && !seen[0].includes("workflow"));
  await A.runCoder(deps, { ...opts, workflowSize: "small" });
  assert.ok(seen.at(-1).includes("workflow"));
  assert.match(desc.function.description, /Size guideline \(small\): aim for fewer than 5 agents/);
  assert.match(G.workflowToolFor("").function.description, /\(medium\): aim for fewer than 10/);
  assert.match(G.workflowToolFor("unrestricted").function.description, /size the workflow to the task/);
});
