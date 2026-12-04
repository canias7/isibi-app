// ULTRACODE REMOVED (owner, 2026-12-04: "forget about ultracode cuz Grok doesn't have it"). Coder's model has no such effort,
// so the word is nowhere a person or the AI can meet it: not on the page, not in the / menu, not in the Worker's routes, not
// in Coder's instructions or its docs. A chat stored with the old flag, or a turn that still carries it, runs as any other.
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const HERE = new URL("..", import.meta.url).pathname;
const OLD = "ultra" + "code";
const WORD = new RegExp(OLD, "i");
const walk = (dir) => readdirSync(dir).flatMap((n) => { if (n === "node_modules") return []; const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const textOf = (p) => (/\.(png|jpe?g|gif|ico|woff2?|ttf|webp|mp3|wav|icns)$/i.test(p) ? "" : readFileSync(p, "utf8"));

test("NU1 the word is nowhere under coder/public, src or container, nor in the README or the docs text", () => {
  const files = [...walk(join(HERE, "public")), ...walk(join(HERE, "src")), ...walk(join(HERE, "container")), join(HERE, "README.md"), join(HERE, "worker.js")];
  const hits = files.filter((p) => WORD.test(textOf(p))).map((p) => p.slice(HERE.length));
  assert.deepEqual(hits, []);
});

test("NU2 the page: /effort with the old word is an ordinary unknown effort, in a cloud chat and a local one", () => {
  const page = readFileSync(join(HERE, "public/coder.js"), "utf8");
  const cloud = eval(/const LOCAL_CLOUD_CMDS = (\/.*\/i);/.exec(page)[1]);
  const own = eval(/const LOCAL_PAGE_CMDS = (\/.*\/i);/.exec(page)[1]);
  const cmd = "/effort " + OLD;
  assert.equal(cloud.test(cmd), false, "no 'isn't available in a local chat yet' for it");
  assert.equal(own.test(cmd), true, "it goes to /effort, which names the real levels");
  for (const c of ["/effort", "/effort low", "/effort high"]) assert.equal(own.test(c), true, c);
  assert.match(page, /'Unknown effort: ' \+ m\[2\]\.trim\(\) \+ '\. Choose one of: '/);
});

test("NU3 the agent's side: no keyword, no notes, and the old size is no pass on the Large workflow warning", () => {
  for (const k of Object.keys(G)) assert.doesNotMatch(k, WORD, k);
  assert.equal(G.isLargeWorkflow(26, 0, OLD), true, "an unknown size is the default 25");
  assert.equal(G.isLargeWorkflow(25, 0, OLD), false);
  assert.equal(G.isLargeWorkflow(26, 0, ""), true);
  assert.equal(G.WORKFLOW_TOOL.function.name, "workflow", "the workflow tool is still there");
});

test("NU4 a turn carrying the old flag runs at its normal effort: the same requests as one without it", async () => {
  const ROOT = "/data/coder/projects/no-ultra-1204";
  const run = async (more) => {
    const reqs = [];
    const send = async (req) => { reqs.push(req); return { message: { role: "assistant", content: "Hi." }, usage: { in: 3, out: 2 } }; };
    const deps = { send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "no-ultra-1204", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false" };
    const r = await A.runCoder(deps, { text: "say hi", mode: "auto", rules: { allow: [], ask: [], deny: [] }, model: "grok-4.7", effort: "medium", ...more });
    return { r, reqs };
  };
  const plain = await run({}), old = await run({ [OLD]: true });
  assert.ok(old.reqs.length >= 1);
  assert.equal(old.reqs.length, plain.reqs.length);
  for (const q of old.reqs) assert.doesNotMatch(JSON.stringify(q), WORD);
  const shape = (q) => { const { messages, tools, ...rest } = q; return JSON.stringify({ rest, tools: (tools || []).map((t) => t.function && t.function.name), roles: (messages || []).map((m) => m.role) }); };
  assert.deepEqual(old.reqs.map(shape), plain.reqs.map(shape));
  assert.match(shape(old.reqs[0]), /medium/);
});

test("NU5 the Worker: no route takes the flag, and a stored chat's old flag is not sent with its jobs", () => {
  const routes = readFileSync(join(HERE, "src/coder-routes.mjs"), "utf8");
  const server = readFileSync(join(HERE, "container/server.mjs"), "utf8");
  assert.doesNotMatch(routes, WORD);
  assert.doesNotMatch(server, WORD);
  assert.match(routes, /action === "goal" && request\.method === "POST"/, "the neighbouring route is untouched");
});
