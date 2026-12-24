// EVERY PARAMETER OF EVERY TOOL, GIVEN WRONG, THROUGH THE REAL LOCAL RUNNER (TI1 to TI3, 2026-12-22; docs/tool-by-tool.md, "Every
// parameter of every tool"). test/params-live.mjs makes the calls from the tools' own definitions, so a new tool or parameter is
// tried without a line written for it. On the code before, 700 of its 2,500 checks failed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { strictCheck, STRICT_TOOLS, checkStopJobInput, checkNotebookInput } from "../container/coder-inputs.mjs";
import { artifactInputProblem } from "../container/coder-resources.mjs";
import { checkBrowserInput } from "../container/coder-chrome.mjs";
import { AGENT_TOOL } from "../container/coder-agents.mjs";

test("TI1 every tool, every parameter: a wrong value, a missing one and an unknown one are refused by name, with no card and nothing run", { timeout: 340_000 }, async () => {
  const out = mkdtempSync(join(tmpdir(), "params-test-"));
  const child = spawn(process.execPath, [fileURLToPath(new URL("./params-live.mjs", import.meta.url))], { env: { ...process.env, NODE_TEST_CONTEXT: "", PARAMS_OUT: out, PARAMS_QUIET: "1", PARAMS_ONLY: "" }, stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; child.stderr.on("data", (d) => { err += d; });
  const code = await new Promise((r) => child.on("close", r));
  const f = readdirSync(out).find((x) => /^results-.*\.json$/.test(x));
  assert.ok(code === 0 && f, "it ran to its end: " + err.slice(-1500));
  const { results } = JSON.parse(readFileSync(join(out, f), "utf8"));
  rmSync(out, { recursive: true, force: true });
  assert.ok(results.length > 2000, results.length + " checks");
  assert.deepEqual(results.filter((r) => !r.pass).map((r) => r.tool + " | " + r.name + " | " + r.detail).slice(0, 40), []);
});

test("TI1 the check made from a definition: Claude Code's words, a number or yes/no as text taken, null for an optional one left out", () => {
  const check = strictCheck("Agent", AGENT_TOOL.function.parameters), good = { description: "a", prompt: "b" };
  assert.deepEqual(check(good), { args: good });
  assert.deepEqual(check({ ...good, run_in_background: "false", name: null }), { args: { ...good, run_in_background: false } });
  assert.match(check({ ...good, run_in_background: "no" }).error, /^error: InputValidationError: Agent failed due to the following issue:\nThe parameter `run_in_background` type is expected as `boolean` but provided as `string`/);
  assert.match(check({ ...good, prompt: ["b"] }).error, /`prompt`/);
  assert.match(check({ description: "a" }).error, /The required parameter `prompt` is missing/);
  assert.match(check({ ...good, extra: 1 }).error, /An unexpected parameter `extra` was provided/);
  assert.match(check({ ...good, prompt: null }).error, /`prompt`/, "null for a required one is not left out");
  assert.match(check({ ...good, effort: "huge" }).error, /effort/);
  for (const n of ["bash", "monitor", "agent", "send_message", "workflow", "cron_create", "page_data"]) assert.ok(STRICT_TOOLS.has(n), n);
});

test("TI1 a command's allowed_domains, which only some chats' definitions have, keeps its own answer and is no unknown parameter", async () => {
  const A2 = await import("../container/coder-agent.mjs");
  const ask = async (hostLists, allowed_domains) => {
    const seen = [], ran = []; let n = 0;
    await A2.runCoder({ hostLists, send: async (q) => { seen.push(q); return { message: n++ === 0 ? { role: "assistant", content: "", tool_calls: [{ id: "b1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "echo hi", description: "Say hi", allowed_domains }) } }] } : { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; }, exec: async (x) => { ran.push(x.command); return { code: 0, output: "hi\n" }; }, emit: () => {}, here: () => "/work/p", root: "/work/p" }, { text: "go", mode: "auto" });
    return [ran.some((c) => /echo hi/.test(c)), JSON.stringify(seen[1].messages)];
  };
  for (const h of ["on", "fixed", "none", "off", null]) assert.doesNotMatch((await ask(h, ["registry.npmjs.org"]))[1], /unexpected parameter/, String(h));
  const [ran, told] = await ask("on", "registry.npmjs.org");
  assert.equal(ran, false); assert.match(told, /allowed_domains/);
});

test("TI2 what was passed over is refused: stop_job's other names, notebook_edit's cell_id, artifact's title, force, prompt, type_url", () => {
  assert.match(checkStopJobInput({ task_id: "a1", shell_id: 7 }).error, /shell_id/);
  assert.match(checkStopJobInput({ task_id: "a1", job: ["x"] }).error, /job/);
  assert.equal(checkStopJobInput({ shell_id: "a1" }).error, undefined);
  assert.match(checkNotebookInput({ notebook_path: "n.ipynb", new_source: "x", cell_id: 3 }).error, /NotebookEdit[\s\S]*cell_id/);
  assert.match(checkNotebookInput({ notebook_path: "n.ipynb", new_source: "x", cells: 3 }).error, /unexpected parameter `cells`/);
  assert.equal(checkNotebookInput({ path: "n.ipynb", new_source: "x", cell_id: null }).error, undefined, "Coder's own name for the path, and null as none");
  const pub = { action: "publish", file_path: "a.html" };
  assert.equal(artifactInputProblem(pub), "");
  assert.match(artifactInputProblem({ ...pub, title: 7 }), /title must be a string/);
  assert.match(artifactInputProblem({ ...pub, force: "maybe" }), /force must be true or false/);
  assert.equal(artifactInputProblem({ ...pub, edits: [] }), "", "an empty list of edits is no edits");
  assert.match(artifactInputProblem({ ...pub, type_url: 7 }), /type_url must be a string/);
  assert.match(artifactInputProblem({ action: "read", url: "p1a2b3c4d5e", prompt: ["x"] }), /prompt must be a string/);
});

test("TI3 the browser's tools: find with nothing to find, a file for no field, a value that is a list", () => {
  assert.match(checkBrowserInput("find", {}).error, /give query/);
  assert.match(checkBrowserInput("find", { query: "  " }).error, /give query/);
  assert.match(checkBrowserInput("file_upload", { paths: ["a.txt"] }).error, /give ref/);
  assert.match(checkBrowserInput("form_input", { ref: "e1", value: ["x"] }).error, /value is a text, a number, or true or false/);
  assert.match(checkBrowserInput("gif_creator", { action: "export", download: true, options: { quality: "best" } }).error, /options\.quality/);
  assert.equal(checkBrowserInput("find", { query: "a" }).error, undefined);
});

test("TI4 remote_trigger (paused: not a local chat's): each action, trigger_id given, missing, unknown and in the body, include_completed on, off and of the wrong type, with enabled and recurring", async () => {
  const { cronState, cronTool, CRON_TOOLS } = await import("../container/coder-schedule.mjs");
  const A2 = await import("../container/coder-agent.mjs");
  assert.ok(A2.LOCAL_OFF_TOOLS.includes("remote_trigger"));
  assert.ok(!A2.LOCAL_CRON_TOOLS.includes("remote_trigger"));
  const T0 = Date.UTC(2026, 11, 22, 10, 0, 0), id = "trig_aaaaaaaaaaaa", old = "trig_bbbbbbbbbbbb";
  const fresh = () => cronState({ repo: "o/r", zone: "UTC", base: "https://gofarther.dev", triggers: [
    { id, name: "Daily", cron: "0 9 * * *", prompt: "p", repo: "o/r", at: T0, enabled: true, runs: [{ at: T0, result: "started", chat: "chat1" }] },
    { id: old, name: "Once", once: T0 - 1000, ended: "run_once_fired", prompt: "p", repo: "o/r", at: T0, enabled: false, runs: [] },
  ], logs: { chat1: ["one line"] } });
  const go = (args, st = fresh()) => { const said = String(cronTool(st, "remote_trigger", args, T0)); return JSON.parse(said.slice(said.indexOf("{"))); };
  const ids = (args) => JSON.parse(go({ action: "list", ...args }).json).data.map((t) => t.id);
  // include_completed: only true shows the one that already ran.
  assert.deepEqual(ids({}), [id]);
  assert.deepEqual(ids({ include_completed: false }), [id]);
  assert.deepEqual(ids({ include_completed: true }), [id, old]);
  assert.deepEqual(ids({ include_completed: "true" }), [id], "text is not true");
  assert.deepEqual(ids({ include_completed: true, enabled: false }), [old]);
  assert.deepEqual(ids({ include_completed: true, enabled: true }), [id]);
  assert.deepEqual(ids({ include_completed: true, recurring: false }), [old]);
  assert.deepEqual(ids({ include_completed: true, recurring: true }), [id]);
  // Every action of the definition is known, and each that needs trigger_id says so without one and for one that isn't there.
  const actions = CRON_TOOLS.find((t) => t.function.name === "remote_trigger").function.parameters.properties.action.enum;
  const body = { create: { name: "New", cron_expression: "0 8 * * *", prompt: "p" }, update: { enabled: false }, create_webhook_trigger: { source: "api" } };
  for (const action of actions) {
    const b = body[action] ? { body: body[action] } : {};
    const good = go({ action, trigger_id: id, ...(action === "get_run_log" ? { session_id: "chat1" } : {}), ...b });
    assert.equal(good.status, 200, action + ": " + good.summary);
    if (["list", "create", "get_run_log"].includes(action)) continue;
    for (const trigger_id of [undefined, "", "trig_zzzzzzzzzzzz", 7]) {
      const r = go({ action, trigger_id, ...b });
      assert.equal(r.status, 404, action + " " + trigger_id);
      assert.match(r.summary, /^Error: trigger_id: no cloud scheduled task/);
    }
  }
  assert.equal(go({ action: "create_webhook_trigger", body: { trigger_id: id, source: "api" } }).status, 200, "from the body");
  assert.equal(go({ action: "pause", trigger_id: id }).status, 400);
});

test("TI5 undo_last_job (not a local chat's: /undo there): confirmed true, false, left out and of the wrong type, when the last job changed files and when it didn't", async () => {
  const A2 = await import("../container/coder-agent.mjs");
  assert.ok(A2.LOCAL_OFF_TOOLS.includes("undo_last_job"));
  const run = async (args, changed) => {
    const seen = []; let n = 0;
    const r = await A2.runCoder({ send: async (q) => { seen.push(q); return { message: n++ === 0 ? { role: "assistant", content: "", tool_calls: [{ id: "u1", type: "function", function: { name: "undo_last_job", arguments: JSON.stringify(args) } }] } : { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; }, exec: async () => ({ code: 0, output: "" }), emit: () => {} }, { text: "Undo.", lastJob: { title: "Add one.txt", changed } });
    return [r.undoRequest === true, JSON.stringify((seen[1] || {}).messages || "")];
  };
  assert.equal((await run({ confirmed: true }, false))[0], true);
  for (const args of [{}, { confirmed: false }, { confirmed: "true" }, { confirmed: 1 }]) {
    const [undone, said] = await run(args, false);
    assert.equal(undone, false, JSON.stringify(args));
    assert.match(said, /Ask first with ask_user/);
  }
  for (const args of [{}, { confirmed: true }, { confirmed: false }]) assert.equal((await run(args, true))[0], true, JSON.stringify(args));
});

// (Chats on a computer have no GitHub tools since 2026-12-24, so their parameters are tried in a cloud chat's loop.)
test("TI6 the GitHub tools, in a cloud chat: every parameter given wrong is refused, and nothing is asked of GitHub", async () => {
  const A2 = await import("../container/coder-agent.mjs"), { wrongCalls } = await import("./tool-facets.mjs"), X = await import("./params-expected.mjs");
  let tried = 0; const bad = [];
  for (const name of ["auto_fix", "pr_comments", "pr_read", "pr_update", "push_branch", "review"]) {
    const def = A2.CODER_TOOLS.find((t) => t.function.name === name).function;
    for (const w of wrongCalls([def.parameters], X.GOOD[name], X.GOOD_FOR[name])) {
      if (w.optionalNull) continue;
      let n = 0, asked = 0, out = "";
      const r = await A2.runCoder({ send: async (q) => { if (n++) { out = String((q.messages.filter((m) => m.role === "tool").pop() || {}).content); return { message: { role: "assistant", content: "Done." } }; } return { message: { role: "assistant", content: "", tool_calls: [{ id: "g1", type: "function", function: { name, arguments: JSON.stringify(w.args) } }] } }; }, exec: async () => ({ code: 0, output: "" }), pr: async () => { asked++; return { ok: true }; } }, { text: "go" });
      const takes = (X.TAKES[name] || []).find((t) => t.at.test(w.what)); tried++;
      if (takes && /same thing/.test(takes.why)) continue;
      if (!/^(error|InputValidationError)/i.test(out) || asked || r.prRequest) bad.push(name + " | " + w.what + " | " + out.slice(0, 120));
    }
  }
  assert.ok(tried > 25, tried + " calls"); assert.deepEqual(bad, []);
});
