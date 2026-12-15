// LIVE FIXES 1203b (2026-12-03 live test): a finished workflow's Save buttons on its chat line; /subtask's fork sent each tool
// once; a fork's chat line says "Fork"; finished nested helpers hang under their parent in /tasks; the bundled /run, /verify
// and /run-skill-generator in the / menu before the machine is up. The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const R = await import("../src/coder-routes.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const RUN_SKILLS = readFileSync(new URL("../container/coder-run-skills.mjs", import.meta.url), "utf8");
const cut = (from, to) => { const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, from); return PAGE.slice(a, b); };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hlTime = (ms) => Math.round(ms / 1000) + "s";

test("LF1 a finished workflow's line in the chat has both Save buttons; a running one has none", () => {
  const src = cut("  function hlLineHTML(", "  function helperLineHTML(") + cut("  function wfLineHTML(", "  // (The panel's transcript") +
    cut("  const wfSaveButtons = ", "  async function wfControl(");
  const wfLineHTML = new Function("esc", "hlTime", "S", "WF_STATUS", src + "\nreturn wfLineHTML;")(esc, hlTime, {}, {});
  const done = wfLineHTML({ runId: "wf-1", name: "audit", status: "done", agents: [{ ms: 2000 }] });
  assert.match(done, /data-wf-save="wf-1" data-wf-where="project"/);
  assert.match(done, /data-wf-save="wf-1" data-wf-where="personal"[^>]*>Save as personal command</);
  const failed = wfLineHTML({ runId: "wf-2", status: "failed", agents: [] });
  assert.match(failed, /data-wf-save="wf-2"/);
  const running = wfLineHTML({ runId: "wf-3", status: "running", agents: [{ at: 1 }] });
  assert.doesNotMatch(running, /data-wf-save/);
});

const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
const isFork = (req) => (req.messages || []).some((m) => m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE));

test("LF2 /subtask's fork sends no tool name twice (Grok: 400 Duplicate function definition provided: read)", async () => {
  const seen = [];
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return say(isFork(req) ? "FORK DONE" : "The fork is running."); },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: () => {}, sleep: async () => {}, here: () => "/work/shop", root: "/work/shop", home: "/home/dev", chatId: "shop-1203b",
    where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p), ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
  }, { text: "/subtask draft unit tests for the parser", mode: "auto" });
  const forks = seen.filter(isFork), main = seen.filter((r) => !isFork(r));
  assert.equal(forks.length, 1);
  const names = forks[0].tools.map((t) => t.function.name);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], "no name twice");
  assert.ok(names.includes("read"));
  // (The fork's tools are the parent's, less subagent_handback, as a normal fork's.)
  const parent = main[0].tools.map((t) => t.function.name).filter((n) => n !== "subagent_handback");
  assert.deepEqual(names, parent.filter((n) => n !== "exit_plan_mode"), "the parent's tools but exit_plan_mode (a fork cannot leave Plan, 2026-12-07)");
});

test("LF2b startFork keeps each tool once, whatever the snapshot holds", async () => {
  const t = (name) => ({ type: "function", function: { name, description: name, parameters: { type: "object", properties: {} } } });
  const agents = new Map();
  const k = { ownerFork: true, agents, env: {}, budget: { take: () => true, run: (f) => f(), left: () => 9, caps: { total: 9, atOnce: 9 } }, chat: { model: "m" },
    forkOf: () => ({ system: "sys", tools: [t("read"), t("edit"), t("read"), t("subagent_handback")], messages: [] }),
    emit: () => {}, reply: () => {}, startSub: async () => ({ status: "done", messages: [], text: "x" }), stopped: () => false };
  await G.agentToolCall({ id: "subtask-1", name: "agent", args: { description: "d", prompt: "p", subagent_type: "fork", run_in_background: true } }, k);
  const e = [...agents.values()][0];
  assert.ok(e, "the fork started");
  assert.deepEqual(e.fork.tools.map((x) => x.function.name), ["read", "edit"]);
});

test("LF3 a fork's line in the chat says Fork (the panel already did); a helper's says Helper", () => {
  const src = cut("  function hlLineHTML(", "  function helperLineHTML(") + cut("  function helperLineHTML(", "  function wfLineHTML(");
  // (A finished helper's steps line, 2026-12-11 mockup 39, reads the chat's events: none here.)
  const f = new Function("esc", "hlTime", "helperState", "helperRow", "S", "bashSearch", "noColor", "vOpen", src + "\nreturn helperLineHTML;")(esc, hlTime, () => "done", () => null, { events: [], open: {} }, () => null, (x) => x, () => false); // (vOpen: the Verbose view, 2026-12-15)
  assert.match(f({ id: "subtask-1", agentType: "fork", description: "draft tests", toolUses: 2, ms: 1000 }), /<span class="cd-hl-k">Fork<\/span>/);
  assert.match(f({ id: "c1", agentType: "general-purpose", description: "look", toolUses: 1 }), /<span class="cd-hl-k">Helper<\/span>/);
});

test("LF4 a finished nested helper hangs under its parent in /tasks' earlier rows, with (+N)", () => {
  const src = cut("  function bgTree(rows) {", "  // (The path back to main,") + cut("  function earlierTreeRows() {", "  // (The path back to main,");
  const events = [
    { type: "agent", id: "c1", agentId: "agent-1", description: "review", prompt: "review the parser", status: "done" },
    { type: "agent", id: "agent-1-c2", parent: "c1", agentId: "agent-1", description: "verify finding 1", status: "done" },
    { type: "agent", id: "agent-1-agent-1-c3", parent: "agent-1-c2", description: "deeper", status: "done" },
    { type: "agent", id: "c9", agentId: "agent-2", description: "other", prompt: "other", status: "done" },
  ];
  const helperLines = (evs) => { const o = {}; for (const e of evs) if (e.type === "agent") o[e.id] = { ...(o[e.id] || {}), ...e }; return o; };
  const earlier = [{ id: "earlier-1", agentId: "agent-1", desc: "review", prompt: "review the parser", status: "done" }, { id: "earlier-2", desc: "other", prompt: "other", status: "done" }];
  const S = { events };
  const rows = new Function("S", "helperLines", "helperState", "bgEarlierList", src + "\nreturn earlierTreeRows;")(S, helperLines, (h) => h.status, () => earlier)();
  assert.deepEqual(rows.map((r) => [r.id, r._depth, r._more]), [["earlier-2", 0, 0], ["earlier-1", 0, 2], ["ev:agent-1-c2", 1, 1], ["ev:agent-1-agent-1-c3", 2, 0]]);
  // (The panel draws them with it, and opening one shows its path, siblings and children from them.)
  // (Since 2026-12-15 under Finished of Helpers (or Forks) in the Background window: bgwin-1215.)
  assert.match(PAGE, /const earlier = earlierTreeRows\(\)\.map\(\(p\) => \{ if \(!p\._depth\) top = p\.agentType === 'fork' \? 'forks' : 'helpers'; return \{ p, k: top \}; \}\);/);
  assert.match(PAGE, /old\.map\(bgEarlierCardHTML\)/);
  assert.match(PAGE, /const rows = bgTree\(bgLive\(\)\.map\(bgEvIdOf\)\.concat\(chatHelperRows\(\)\)\)\.concat\(earlierTreeRows\(\)\);/);
  assert.match(cut("  function bgEarlierCardHTML(p) {", "  // THE \"BACKGROUND\" WINDOW"), /\(\+' \+ p\._more \+ '\)/);
});

test("LF4b the machine keeps a finished helper's agent id with its earlier row, and the page is given it", () => {
  const list = G.earlierOf(new Map([["agent-1", { id: "agent-1", status: "completed", description: "review", prompt: "p", depth: 1 }]]), [], 5);
  assert.equal(list[0].id, "earlier-1");
  assert.equal(list[0].agentId, "agent-1");
  assert.equal(G.earlierView(list)[0].agentId, "agent-1");
  assert.equal(R.earlierListOf(G.earlierView(list))[0].agentId, "agent-1");
  // (Kept again after a later job, it stays.)
  assert.equal(G.earlierOf(new Map([["earlier-1", { ...list[0], status: "done" }]]), list, 9)[0].agentId, "agent-1");
});

test("LF5 the bundled /run, /verify and /run-skill-generator are in the page's fallback skills, as the machine describes them", () => {
  const src = cut("  const BUILTIN_SKILLS = [", "  function skillsSlash()");
  const list = new Function(src + "\nreturn BUILTIN_SKILLS;")();
  for (const n of ["run", "verify", "run-skill-generator"]) {
    const s = list.find((x) => x.name === n);
    assert.ok(s, n);
    const m = RUN_SKILLS.match(new RegExp("name: " + n + "\\ndescription: (.+)"));
    assert.equal(s.description, m[1]);
  }
  assert.ok(list.some((x) => x.name === "batch") && list.some((x) => x.name === "workflow-authoring"));
});
