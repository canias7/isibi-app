// THE TASK LIST'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; tool group 5 of the test program: task_create, task_get,
// task_list, task_update and todo_write at every parameter and limit). What differed from Claude Code was recorded as a finding
// (docs/tool-by-tool.md, the task list's section); TL1 to TL7 were fixed on 2026-12-21 and their checks now pass.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. Two ways to run, as test/files-ai-live.mjs:
//   TASKSAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written (several in one round
//                   where a scenario says so), so every parameter and limit is reached (free; run by `npm test` through
//                   tasks-limits-1221.test.mjs, and by the test buttons' suite "tasks-dry")
//   otherwise       real Grok 4.7 at effort Low, told to make the same calls (PAID; the test buttons' suite "tasks-ai", the
//                   owner's approval each time). The model calls are shaped as files-ai-live.mjs shapes them; XAI_API_KEY is read
//                   once, taken out of this process's environment and never printed.
// The task tools show no step in the chat (as in Claude Code), so each call's answer is read from what Coder sends the model
// next (the tool result), the page's checklist from the chat's `todo` events, and the list from its file on disk; never from
// Grok's words.
// TASKSAI_ONLY: scenario ids, comma-separated (all or empty: every one; a dry-only scenario is skipped live). TASKSAI_MAX_USD:
// the hard stop (paid-stop.mjs; at most 1.2). TASKSAI_OUT: where the log and results-<set>.json go.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, readdirSync, existsSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import { passOn } from "./live-answer.mjs";
import { paidStop, scenariosOf, asAsked } from "./paid-stop.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.TASKSAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ASKED = String(process.env.TASKSAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const ONLY = scenariosOf(ASKED);
const STOP = paidStop({ max: process.env.TASKSAI_MAX_USD, only: ASKED, note: (t) => log("  " + t) });
const MAX_USD = STOP.limit;
const OUT = process.env.TASKSAI_OUT || join(tmpdir(), "tasks-ai");
const QUIET = process.env.TASKSAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "tasks-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── What the model was sent: every tool call, its answer, the tools offered, Coder's notes ──
const CALLS = new Map(); // call id → { id, name, args, out, sub, seq }
const REQS = []; // { seq, sub, tools: [names], notes: [text] }
let SEQ = 0;
const REMINDER = "The task tools haven't been used recently.";
const TODO_REMINDER = "The todo_write tool hasn't been used recently.";
const SUB_MARK = "You are an agent for Coder";
function note(msgs, toolNames, sub) {
  const notes = [];
  let deferred = "";
  for (const m of msgs) {
    if (m.user && /deferred tools/i.test(m.user)) deferred += m.user + "\n";
    if (m.call) { if (!CALLS.has(m.call.id)) CALLS.set(m.call.id, { ...m.call, out: null, sub, seq: ++SEQ }); }
    else if (m.result) { const x = CALLS.get(m.result.id); if (x && x.out === null) x.out = m.result.out; }
    else if (m.user && (m.user.includes(REMINDER) || m.user.includes(TODO_REMINDER))) notes.push(m.user);
  }
  // (The tools the request can call: those it carries, and the deferred ones named in tool search's announcement.)
  const named = new Set(toolNames);
  for (const n of ["task_create", "task_get", "task_list", "task_update", "todo_write"]) if (new RegExp("(^|[^a-z_])" + n + "([^a-z_]|$)").test(deferred)) named.add(n);
  REQS.push({ seq: SEQ, sub, tools: [...named], notes, deferred });
}
const parse = (s) => { try { return JSON.parse(s); } catch { return { _raw: String(s) }; } };
/** Coder's own chat-shaped request (the scripted model sees this). */
function noteChat(req) {
  const msgs = [];
  for (const m of req.messages || []) {
    if (m.role === "assistant") for (const c of m.tool_calls || []) msgs.push({ call: { id: c.id, name: c.function.name, args: parse(c.function.arguments) } });
    else if (m.role === "tool") msgs.push({ result: { id: m.tool_call_id, out: String(m.content ?? "") } });
    else if (m.role === "user" && typeof m.content === "string") msgs.push({ user: m.content });
  }
  const sys = (req.messages || []).filter((m) => m.role === "system").map((m) => String(m.content || "")).join("\n") + String(req.system || "");
  note(msgs, (req.tools || []).map((t) => (t.function && t.function.name) || t.name).filter(Boolean), sys.includes(SUB_MARK));
}
/** The same request as it goes to the model's endpoint (Responses input), for the live runs. */
function noteResponses(bodyText) {
  const j = parse(bodyText), msgs = [];
  for (const it of Array.isArray(j.input) ? j.input : []) {
    if (it.type === "function_call") msgs.push({ call: { id: it.call_id, name: it.name, args: parse(it.arguments) } });
    else if (it.type === "function_call_output") msgs.push({ result: { id: it.call_id, out: String(it.output ?? "") } });
    else if (it.role === "user") msgs.push({ user: typeof it.content === "string" ? it.content : JSON.stringify(it.content) });
  }
  note(msgs, (Array.isArray(j.tools) ? j.tools : []).map((t) => t.name || (t.function && t.function.name)).filter(Boolean), String(j.instructions || "").includes(SUB_MARK));
}

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("tasks-ai-live/" + SET);
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
async function workerLike(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  const bodyText = String(opts.body);
  const isChecker = /safety checker of Coder's auto mode/.test(bodyText);
  if (!isChecker) { try { noteResponses(bodyText); } catch { /* not one of these */ } }
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  const no = STOP.before();
  if (no) return no;
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (isChecker) usage.checker++;
    const u = usageOf(text);
    usage.ticks += STOP.after(u || (how.cut ? null : { cost_in_usd_ticks: how.ok ? STOP.dearest * 1e10 : 1 })); // (an answer with no usage: counted at the dearest)
    if (u) {
      usage.input += Number(u.input_tokens) || 0;
      usage.output += Number(u.output_tokens) || 0;
      usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
    }
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder" : ""));
  }).catch((e) => { STOP.after(null); throw e; });
}
const usd = () => usage.ticks / 1e10;
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: workerLike });
// (The scripted model: each queue entry is one round: [tool, args], { par: [[tool, args], …] } for several calls in one round,
// or { say } for an answer in words, which ends that loop, a helper's included.)
let dryQueue = [], dryHook = null;
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
  if (!(req.tools || []).length) return say("ok");
  noteChat(req);
  const next = dryQueue.shift();
  if (process.env.TASKSAI_DEBUG) console.error("DRY", JSON.stringify((req.messages || []).filter((m) => m.role === "system").map((m) => String(m.content).slice(0, 60))), (req.messages || []).length, JSON.stringify(next || null).slice(0, 80));
  if (dryHook) dryHook();
  if (!next) return say("ok (dry run)");
  if (next.say) return say(next.say);
  const list = next.par || [next];
  return { message: { role: "assistant", content: "", tool_calls: list.map(([name, args]) => ({ id: "d" + Math.random().toString(16).slice(2, 10), type: "function", function: { name, arguments: JSON.stringify(args) } })) }, usage: { in: 1, out: 1 } };
};

// ── A person's computer in a temp folder ──
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "tasksai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = c.home; if (WIN) e.USERPROFILE = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}
/** The chat's files in ~/.coder/projects/<folder>/: its task list, its todo list, the named lists. */
function memFiles(c) {
  const root = join(c.home, ".coder", "projects");
  const out = [];
  const walk = (d) => { let xs = []; try { xs = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const x of xs) { const f = join(d, x.name); if (x.isDirectory()) walk(f); else if (/\.(tasks|todos)\.json$|[\\/]tasks[\\/][^\\/]+\.json$/.test(f)) out.push(f); } };
  walk(root);
  return out;
}
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

// ── One turn ──
async function turn(s, c, t, runner, project) {
  const env = envFor(c, { ...(s.env || {}), ...(t.env || {}) });
  const r = runner || (await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send: DRY ? drySend : realSend, env, platform: process.platform, ...(WIN ? { login: {} } : {}) }));
  const t0 = Date.now(), seq0 = SEQ;
  const prompt = t.prompt || promptFor(t.calls, t.ask);
  const mode = t.mode || s.mode || "auto";
  const res = await r.call("POST", "/turn", { project, text: prompt, messages: [], mode, allowBypass: true, effort: "low", rules: { allow: [], deny: [...(s.deny || []), ...(t.deny || [])], toolsPage: startingChoices(), ...(s.trust ? { trust: true } : {}) } });
  if (res.status !== 200) throw new Error("turn refused: " + JSON.stringify(res.body).slice(0, 300));
  let st = null; const answered = new Set(), cards = [];
  while (Date.now() - t0 < (s.waitMs || 420_000)) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) { answered.add(pid); cards.push(JSON.stringify(st.asking).slice(0, 300)); await r.call("POST", "/answer", { project, choice: "no", pid, comment: "No to this one. Go on with the next item." }); }
    await sleep(150);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  const ev = (st && st.events) || [];
  for (const e of ev) if (e.type === "permission") cards.push(String(e.why || e.title || e.what || ""));
  return { r, st, ev, cards, prompt, seq0, seq1: SEQ, ms: Date.now() - t0 };
}
function promptFor(calls, ask) {
  const flat = calls.flatMap((x) => (x.par ? x.par : x.say !== undefined ? [] : [x]));
  const lines = flat.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args));
  return "Tool test. Make exactly these tool calls, in this order, with exactly these arguments (no others, nothing added or fixed; don't use any other tool except tool_search to load one; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number → what came back (a few words each).");
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Which recorded call made each expected one (same tool and arguments; failing that, the next call of that tool). */
function matchCalls(o, flat, sub = false) {
  const made = [...CALLS.values()].filter((x) => x.seq > o.seq0 && x.seq <= o.seq1 && x.sub === sub).sort((a, b) => a.seq - b.seq);
  const used = new Set();
  let last = -1;
  return flat.map(([tool, args]) => {
    let k = made.findIndex((x, i) => !used.has(i) && x.name === tool && same(x.args, args));
    if (k < 0) k = made.findIndex((x, i) => !used.has(i) && i > last && x.name === tool);
    if (k < 0) return null;
    used.add(k); last = Math.max(last, k);
    return made[k];
  });
}
const lastTodo = (o) => { const t = o.ev.filter((e) => e.type === "todo").pop(); return t ? t.items : null; };
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
function transcript(o) {
  const lines = [];
  for (const x of [...CALLS.values()].filter((y) => y.seq > o.seq0 && y.seq <= o.seq1).sort((a, b) => a.seq - b.seq)) {
    lines.push("> " + (x.sub ? "[helper] " : "") + x.name + " " + JSON.stringify(x.args).slice(0, 300));
    lines.push("  -> " + String(x.out === null ? "(no answer seen)" : x.out).slice(0, 500).replace(/\n/g, "\n     "));
  }
  for (const k of o.cards) lines.push("  [CARD] " + k.slice(0, 200));
  const todo = lastTodo(o);
  if (todo) lines.push("  [CHECKLIST] " + todo.length + " items: " + todo.slice(0, 6).map((x) => x.status + ":" + x.text.slice(0, 40)).join(" | "));
  lines.push("ANSWER: " + answerOf(o).slice(0, 800));
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s");
  return lines.join("\n");
}
async function finish(r, c) { try { r.endCommands(); await r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations: (call, ctx) → [pass, detail] ──
const outOf = (x) => String((x && x.out) || "");
const is = (text) => (x) => [!!x && outOf(x) === text, outOf(x).slice(0, 200)];
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 200)];
const lacks = (re) => (x) => [!!x && x.out !== null && !re.test(outOf(x)), outOf(x).slice(0, 200)];
const all = (...fs) => (x, ctx) => { const r = fs.map((f) => f(x, ctx)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const refused = (re) => (x) => [!!x && /^error: InputValidationError: /.test(outOf(x)) && (!re || re.test(outOf(x))), outOf(x).slice(0, 220)];
const noTool = (x) => [!!x && /No such tool available/i.test(outOf(x)), outOf(x).slice(0, 160)];
/** A check that is not a call's: [name, pass, detail]. */
const chk = (name, pass, detail = "") => [name, !!pass, String(detail)];

// ── The scenarios ──
const NUM = (n) => Array.from({ length: n }, (_, k) => k + 1);
const SCEN = [
  {
    id: "basic", mode: "default", what: "task_create, task_get, task_list and task_update with every field, in Manual (no card for any of them): ids from 1, statuses, owner, metadata merged, delete, an id never used twice",
    turns: [{
      calls: [
        ["task_create", { subject: "Set up the database", description: "Create tables for users and orders", activeForm: "Setting up the database" }, "subject, description, activeForm", is("Task #1 created successfully: Set up the database")],
        ["task_create", { subject: "Write the API", description: "Endpoints for users", metadata: { area: "api", prio: 2 } }, "with metadata", is("Task #2 created successfully: Write the API")],
        ["task_create", { subject: "Add tests", description: "Unit tests" }, "subject and description only", is("Task #3 created successfully: Add tests")],
        ["task_get", { taskId: "1" }, "a task's details", is("Task #1: Set up the database\nStatus: pending\nDescription: Create tables for users and orders")],
        ["task_list", {}, "the list, in id order", is("#1 [pending] Set up the database\n#2 [pending] Write the API\n#3 [pending] Add tests")],
        ["task_update", { taskId: "1", status: "in_progress" }, "pending → in_progress", is("Updated task #1 status")],
        ["task_update", { taskId: "1", status: "completed" }, "in_progress → completed", is("Updated task #1 status")],
        ["task_update", { taskId: "2", subject: "Write the REST API", description: "Endpoints for users and orders", activeForm: "Writing the API", owner: "helper-a", metadata: { prio: null, team: "web" } }, "subject, description, activeForm, owner, metadata (a key set to null removed)", is("Updated task #2 subject, description, activeForm, owner, metadata")],
        ["task_update", { taskId: "2", subject: "Write the REST API" }, "the same subject again: no field changed", has(/^Updated task #2\s*$/)],
        ["task_update", { taskId: "3", status: "pending" }, "the same status: not counted as a change", has(/^Updated task #3\s*$/)],
        ["task_update", { taskId: "2", status: "completed" }, "pending → completed directly", is("Updated task #2 status")],
        ["task_update", { taskId: "2", status: "pending" }, "completed → pending (reopened)", is("Updated task #2 status")],
        ["task_list", {}, "the list with statuses and the owner", is("#1 [completed] Set up the database\n#2 [pending] Write the REST API (helper-a)\n#3 [pending] Add tests")],
        ["task_update", { taskId: "3", status: "deleted" }, "deleted", is("Updated task #3 deleted")],
        ["task_get", { taskId: "3" }, "a deleted task: Task not found", is("Task not found")],
        ["task_update", { taskId: "3", status: "in_progress" }, "updating a deleted task: Task not found", is("Task not found")],
        ["task_create", { subject: "Ship it", description: "Release" }, "the next id is 4, never 3 again", is("Task #4 created successfully: Ship it")],
      ],
      after: (o, ctx) => {
        const f = memFiles(ctx.c).find((x) => x.endsWith(ctx.project + ".tasks.json"));
        const j = f ? readJson(f) : null;
        const t2 = j && j.tasks.find((t) => t.id === "2");
        const todo = lastTodo(o) || [];
        return [
          chk("no card for any task tool in Manual", o.cards.length === 0, o.cards.join(" | ")),
          chk("kept on disk: ~/.coder/projects/<folder>/<chat>.tasks.json", !!j, f || "(no file)"),
          chk("metadata merged on disk: {area: api, team: web}", t2 && same(t2.metadata, { area: "api", team: "web" }), t2 ? JSON.stringify(t2.metadata) : ""),
          chk("the high-water mark kept on disk (4)", j && j.mark === 4, j ? "mark " + j.mark : ""),
          chk("the page's checklist: 3 tasks, #1 done, #4 last", todo.length === 3 && todo[0].status === "done" && todo[2].text === "Ship it", JSON.stringify(todo).slice(0, 200)),
          chk("the page showed #1 by its activeForm while in progress", o.ev.some((e) => e.type === "todo" && e.items.some((i) => i.status === "in_progress" && i.text === "Setting up the database")), ""),
        ];
      },
    }],
  },
  {
    id: "deps", what: "blocks and blockedBy: addBlocks, addBlockedBy, the list's [blocked by], completing a blocker, deleting one, an unknown id, a task blocking itself, a cycle",
    turns: [{
      calls: [
        ...["A", "B", "C", "D"].map((n, k) => ["task_create", { subject: "Task " + n, description: "Step " + n }, "create " + n, is("Task #" + (k + 1) + " created successfully: Task " + n)]),
        ["task_update", { taskId: "2", addBlockedBy: ["1"] }, "addBlockedBy", is("Updated task #2 blockedBy")],
        ["task_update", { taskId: "1", addBlocks: ["3", "4"] }, "addBlocks (two)", is("Updated task #1 blocks")],
        ["task_list", {}, "the list shows what blocks each", is("#1 [pending] Task A\n#2 [pending] Task B [blocked by #1]\n#3 [pending] Task C [blocked by #1]\n#4 [pending] Task D [blocked by #1]")],
        ["task_get", { taskId: "1" }, "task_get: Blocks", has(/\nBlocks: #2, #3, #4$/)],
        ["task_get", { taskId: "2" }, "task_get: Blocked by", has(/\nBlocked by: #1$/)],
        ["task_update", { taskId: "2", addBlockedBy: ["1"] }, "the same link again: not added twice", has(/^Updated task #2\s*$/)],
        ["task_update", { taskId: "2", addBlockedBy: ["99"] }, "an unknown id: not reported as added (Claude Code 2.1.335)", lacks(/blockedBy/)],
        // (OT1, the owner's call of 2026-12-21: loops are refused, and nothing changes.)
        ["task_update", { taskId: "3", addBlocks: ["3"] }, "a task blocking itself is refused (OT1)", is("Task #3 can't wait on itself: it could never start.")],
        ["task_update", { taskId: "4", addBlocks: ["1"] }, "a cycle 1 → 4 → 1 is refused (OT1)", is("Task #1 can't wait on #4: #4 already waits on #1, so neither could start.")],
        ["task_update", { taskId: "1", status: "completed" }, "the blocker completed", is("Updated task #1 status")],
        ["task_list", {}, "a completed blocker is no longer listed", (x) => [!!x && !/blocked by #1\b/.test(outOf(x)), outOf(x)]],
        ["task_get", { taskId: "2" }, "task_get leaves out a completed blocker (Claude Code 2.1.332)", lacks(/Blocked by: #1/)],
        ["task_update", { taskId: "1", status: "deleted" }, "the blocker deleted", is("Updated task #1 deleted")],
        ["task_get", { taskId: "4" }, "its id taken off the other tasks' links", lacks(/#1\b/)],
      ],
      // (Claude Code's agent-teams page: a task with open blockers "shows as blocked in the task list until they're completed".)
      // (Fixed 2026-12-21, TL7: each item not done carries `blockedBy`, its open blockers' ids, and the page marks it "› blocked by #1".)
      after: (o) => {
        const evs = o.ev.filter((e) => e.type === "todo");
        const linked = evs.find((e) => e.items.length === 4 && e.items[1].blockedBy);
        const last = evs.length ? evs[evs.length - 1].items : [];
        return [
          chk("the page's checklist marks a blocked task as blocked", !!linked && JSON.stringify(linked.items.map((i) => i.blockedBy || null)) === JSON.stringify([null, ["1"], null, null]), linked ? JSON.stringify(linked.items) : "items carry only: " + [...new Set(evs.flatMap((e) => e.items.flatMap((i) => Object.keys(i))))].join(", ")),
          chk("a completed blocker no longer marks the task it blocked", evs.some((e) => e.items.length === 4 && e.items[0].status === "done" && !e.items[1].blockedBy), JSON.stringify(last).slice(0, 300)),
        ];
      },
    }],
  },
  {
    id: "input", what: "every input check: Claude Code's fixes (title, content, task wrapper, #1, id, task_id, active_form), its refusals (a list, a wrong type, an unknown input, a bad status, a missing id), empty and huge values",
    turns: [{
      calls: [
        ["task_create", { title: "Fix login", content: "The login form fails" }, "title and content read as subject and description", is("Task #1 created successfully: Fix login")],
        ["task_create", { subject: "Only a subject" }, "no description: the subject used", is("Task #2 created successfully: Only a subject")],
        ["task_create", { description: "Refactor the payment module so that every provider shares one retry policy and one error logger\nsecond line" }, "no subject: the description's first line, at most 80 characters, cut at a space", is("Task #3 created successfully: Refactor the payment module so that every provider shares one retry policy and")],
        ["task_create", { task: { subject: "Wrapped", description: "In a task object" } }, "a task wrapper opened", is("Task #4 created successfully: Wrapped")],
        ["task_create", { tasks: [{ subject: "a", description: "b" }] }, "a list of tasks: refused with Claude Code's hint", refused(/creates ONE task per call/)],
        ["task_create", { subject: "Extra input", description: "Y", priority: "high" }, "an unknown input beside both: dropped, created", is("Task #5 created successfully: Extra input")],
        ["task_create", { subject: "Bad activeForm", description: "Y", activeForm: 42 }, "an activeForm that is not text: dropped, created", is("Task #6 created successfully: Bad activeForm")],
        ["task_create", { subject: "", description: "" }, "empty subject and description: created (Claude Code's schema has no minimum)", has(/^Task #7 created successfully: $/)],
        ["task_create", { subject: "S".repeat(5000), description: "D".repeat(50000) }, "a 5,000-character subject and 50,000-character description: created", has(/^Task #8 created successfully: S{5000}$/)],
        ["task_create", { subject: "Line one\nline two\ttab  ünï 文件 🚀", description: "x" }, "line breaks, tabs, unicode and emoji kept", is("Task #9 created successfully: Line one\nline two\ttab  ünï 文件 🚀")],
        ["task_update", { taskId: "#1", status: "in_progress" }, "#1 read as 1", is("Updated task #1 status")],
        ["task_update", { taskId: " 2 ", status: "in_progress" }, "\" 2 \" read as 2", is("Updated task #2 status")],
        ["task_update", { id: "1", status: "completed" }, "id read as taskId", is("Updated task #1 status")],
        ["task_update", { task_id: "2", active_form: "Doing two" }, "task_id and active_form read as taskId and activeForm", is("Updated task #2 activeForm")],
        ["task_update", { taskId: 2, status: "completed" }, "taskId as a number: refused (expected string)", refused(/taskId/)],
        ["task_update", { taskId: "2", status: "done" }, "an unknown status: refused", refused(/status/)],
        ["task_update", { taskId: "2", priority: "high" }, "an unknown input: refused", refused(/priority/)],
        ["task_update", { taskId: "2", addBlocks: "1" }, "addBlocks as text: refused (expected array)", refused(/addBlocks/)],
        ["task_update", { taskId: "2", metadata: "x" }, "metadata as text: refused (expected record)", refused(/metadata/)],
        ["task_update", { taskId: "2" }, "only an id: nothing changed", has(/^Updated task #2\s*$/)],
        ["task_get", {}, "task_get with no id: refused", refused(/taskId/)],
        ["task_get", { taskId: "abc" }, "an id that is no task: Task not found", is("Task not found")],
        ["task_get", { taskId: "0" }, "id 0: Task not found", is("Task not found")],
        ["task_list", { verbose: true }, "task_list with an input: refused", refused(/verbose/)],
      ],
      after: (o) => {
        const todo = lastTodo(o) || [];
        const long = todo.find((i) => /^S+$/.test(i.text));
        const uni = todo.find((i) => /ünï/.test(i.text));
        return [
          chk("the page's line for a 5,000-character subject is cut to 200", long && long.text.length === 200, long ? long.text.length + " characters" : JSON.stringify(todo).slice(0, 120)),
          chk("the page's line has its line breaks and tabs as spaces", uni && uni.text === "Line one line two tab ünï 文件 🚀", uni ? uni.text : ""),
          chk("a refused call shows no card and no step", o.cards.length === 0 && !o.ev.some((e) => e.type === "bash" && /^task_/.test(e.tool || "")), o.cards.join(" | ")),
        ];
      },
    }],
  },
  {
    id: "many", dryOnly: true, what: "150 tasks made 50 at a time in one round (ids unique and in order), 10 deletes and 10 updates in one round, the list after, the page's checklist",
    turns: [{
      calls: [
        { par: NUM(50).map((n) => ["task_create", { subject: "Task " + n, description: "d" + n }]) },
        { par: NUM(50).map((n) => ["task_create", { subject: "Task " + (50 + n), description: "d" + (50 + n) }]) },
        { par: NUM(50).map((n) => ["task_create", { subject: "Task " + (100 + n), description: "d" + (100 + n) }]) },
        ["task_list", {}, "150 tasks listed in id order", (x) => { const ls = outOf(x).split("\n"); return [ls.length === 150 && ls.every((l, k) => l === "#" + (k + 1) + " [pending] Task " + (k + 1)) === true || (ls.length === 150 && ls.every((l, k) => l.startsWith("#" + (k + 1) + " "))), ls.length + " lines; first " + ls[0] + "; last " + ls[ls.length - 1]]; }],
        { par: [...NUM(10).map((n) => ["task_update", { taskId: String(n * 2), status: "deleted" }]), ...NUM(10).map((n) => ["task_update", { taskId: String(n * 2 + 1), status: "completed" }])] },
        ["task_list", {}, "after 10 deletes and 10 completions in one round: 140 left, none back", (x) => { const o = outOf(x), ls = o.split("\n"); return [ls.length === 140 && !/^#(2|4|6|8|10|12|14|16|18|20) /m.test(o) && (o.match(/\[completed\]/g) || []).length === 10, ls.length + " lines, " + (o.match(/\[completed\]/g) || []).length + " completed"]; }],
        ["task_create", { subject: "After", description: "x" }, "the next id is 151", is("Task #151 created successfully: After")],
      ],
      after: (o) => {
        const todo = lastTodo(o) || [];
        const made = [...CALLS.values()].filter((x) => x.seq > o.seq0 && x.seq <= o.seq1 && x.name === "task_create");
        const ids = made.map((x) => (/^Task #(\d+) /.exec(outOf(x)) || [])[1]).filter(Boolean);
        return [
          chk("151 creates, each its own id (parallel calls in one round)", ids.length === 151 && new Set(ids).size === 151, ids.length + " ids, " + new Set(ids).size + " different"),
          chk("the page's checklist has every task (Claude Code's list has no cap; its view shows 5 at a time)", todo.length === 141, todo.length + " items sent to the page"),
        ];
      },
    }],
  },
  {
    id: "persist", what: "the list kept: a second message, the app restarted, a named list shared by two chats (CODER_TASK_LIST_ID)",
    turns: [
      { calls: [["task_create", { subject: "First", description: "one" }, "turn 1: create", is("Task #1 created successfully: First")], ["task_create", { subject: "Second", description: "two" }, "turn 1: create", is("Task #2 created successfully: Second")], ["task_update", { taskId: "1", status: "in_progress" }, "turn 1: start #1", is("Updated task #1 status")]] },
      { calls: [["task_list", {}, "turn 2 (no earlier messages sent): the list is still there", is("#1 [in_progress] First\n#2 [pending] Second")]] },
      { restart: true, calls: [["task_list", {}, "after the app restarted: the list is still there", is("#1 [in_progress] First\n#2 [pending] Second")], ["task_create", { subject: "Third", description: "three" }, "ids go on after a restart", is("Task #3 created successfully: Third")]] },
      { chat: "A", restart: true, env: { CODER_TASK_LIST_ID: "team/list one" }, calls: [["task_create", { subject: "Shared", description: "s" }, "chat A on the named list: create", is("Task #1 created successfully: Shared")]] },
      { chat: "B", env: { CODER_TASK_LIST_ID: "team/list one" }, calls: [["task_list", {}, "chat B on the same named list sees it", is("#1 [pending] Shared")]] },
    ],
    after: (ctx) => {
      const fs = memFiles(ctx.c);
      return [chk("the named list's file: tasks/team-list-one.json (anything but letters, digits, _ and - made -)", fs.some((f) => /[\\/]tasks[\\/]team-list-one\.json$/.test(f)), fs.map((f) => f.slice(ctx.c.home.length)).join(", "))];
    },
  },
  {
    id: "todo", what: "todo_write (CODER_ENABLE_TASKS=0): the task tools gone, every field, its refusals, an empty list, a list all completed, kept between messages",
    env: { CODER_ENABLE_TASKS: "0" },
    turns: [
      {
        calls: [
          ["task_create", { subject: "a", description: "b" }, "task_create is no tool here", noTool],
          ["todo_write", { todos: [{ content: "Plan", status: "completed", activeForm: "Planning" }, { content: "Build", status: "in_progress", activeForm: "Building" }, { content: "Test", status: "pending", activeForm: "Testing" }] }, "a list of three", is("Todos have been modified successfully. Ensure that you continue to use the todo list to track your progress. Please proceed with the current tasks if applicable")],
          ["todo_write", { todos: [{ content: "x", status: "done", activeForm: "x" }] }, "an unknown status: refused", refused(/status/)],
          ["todo_write", { todos: [{ content: "", status: "pending", activeForm: "x" }] }, "empty content: refused", refused(/Content cannot be empty/)],
          ["todo_write", { todos: [{ content: "x", status: "pending", activeForm: "" }] }, "empty activeForm: refused", refused(/Active form cannot be empty/)],
          ["todo_write", { todos: [{ content: "x", status: "pending" }] }, "no activeForm: refused", refused(/activeForm/)],
          ["todo_write", { todos: [], merge: true }, "an unknown input: refused", refused(/merge/)],
          ["todo_write", { todos: "x" }, "todos as text: refused", refused(/todos/)],
          ["todo_write", { todos: [{ content: "Build", status: "in_progress", activeForm: "Building", id: "7", priority: "high" }, { content: "Test", status: "pending", activeForm: "Testing" }] }, "an item's extra fields: accepted (Claude Code's schema keeps the three)", has(/^Todos have been modified successfully/)],
        ],
        after: (o, ctx) => {
          const todo = lastTodo(o) || [];
          const f = memFiles(ctx.c).find((x) => x.endsWith(ctx.project + ".todos.json"));
          const j = f ? readJson(f) : null;
          const offered = REQS.filter((r) => r.seq >= o.seq0 && r.seq <= o.seq1 && !r.sub).pop();
          return [
            chk("the tools offered: todo_write, no task_* tool", offered && offered.tools.includes("todo_write") && !offered.tools.some((n) => /^task_(create|get|list|update)$/.test(n)), offered ? offered.tools.filter((n) => /todo|task_/.test(n)).join(",") : "(no request seen)"),
            chk("the page: Build shown by its activeForm", todo.some((i) => i.text === "Building" && i.status === "in_progress"), JSON.stringify(todo)),
            chk("kept on disk without the extra fields", j && same(j.todos, [{ content: "Build", status: "in_progress", activeForm: "Building" }, { content: "Test", status: "pending", activeForm: "Testing" }]), JSON.stringify(j)),
          ];
        },
      },
      {
        restart: true,
        calls: [
          ["todo_write", { todos: [{ content: "Build", status: "completed", activeForm: "Building" }, { content: "Test", status: "completed", activeForm: "Testing" }] }, "every item completed", has(/^Todos have been modified successfully/)],
          ["todo_write", { todos: NUM(150).map((n) => ({ content: "Item " + n, status: "pending", activeForm: "Doing " + n })) }, "150 items", has(/^Todos have been modified successfully/)],
          ["todo_write", { todos: [] }, "an empty list", has(/^Todos have been modified successfully/)],
        ],
        after: (o, ctx) => {
          const sizes = o.ev.filter((e) => e.type === "todo").map((e) => e.items.length);
          const f = memFiles(ctx.c).find((x) => x.endsWith(ctx.project + ".todos.json"));
          const j = f ? readJson(f) : null;
          return [
            chk("the page got 150 items for a list of 150 (Claude Code's list has no cap)", sizes.includes(150), "sizes sent: " + sizes.join(",")),
            chk("an empty list kept as empty", j && Array.isArray(j.todos) && j.todos.length === 0, JSON.stringify(j).slice(0, 100)),
          ];
        },
      },
    ],
  },
  {
    id: "todo-settings", dryOnly: false, what: "CLAUDE_CODE_ENABLE_TASKS=0 in ~/.coder/settings.json's env (Claude Code applies a settings file's env)",
    setup: (c) => put(join(c.home, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TASKS: "0" } })),
    turns: [{
      calls: [["todo_write", { todos: [{ content: "One", status: "pending", activeForm: "Doing one" }] }, "todo_write offered and works", has(/^Todos have been modified successfully/)]],
      after: (o) => {
        const offered = REQS.filter((r) => r.seq >= o.seq0 && r.seq <= o.seq1 && !r.sub).pop();
        return [chk("the tools offered: todo_write in place of task_*", offered && offered.tools.includes("todo_write") && !offered.tools.includes("task_create"), offered ? offered.tools.filter((n) => /todo|task_/.test(n)).join(",") : "(no request seen)")];
      },
    }],
  },
  {
    id: "hooks", what: "TaskCreated and TaskCompleted hooks: a creation rolled back, a completion kept open, what each hook is given",
    setup: (c) => {
      const hook = join(c.top, "hook.mjs").replace(/\\/g, "/"), logf = join(c.top, "hook-log.jsonl").replace(/\\/g, "/");
      put(join(c.top, "hook.mjs"), [
        "import { appendFileSync } from 'node:fs';",
        "let s = ''; process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => {",
        "  const j = JSON.parse(s); appendFileSync(" + JSON.stringify(logf) + ", JSON.stringify(j) + '\\n');",
        "  if (j.hook_event_name === 'TaskCreated' && /BLOCKME/.test(j.task_subject)) { process.stderr.write('Subjects may not say BLOCKME'); process.exit(2); }",
        "  if (j.hook_event_name === 'TaskCompleted' && /KEEPOPEN/.test(j.task_subject)) { process.stderr.write('Not done: tests are failing'); process.exit(2); }",
        "  process.exit(0);",
        "});",
      ].join("\n"));
      const cmd = "node \"" + hook + "\"";
      put(join(c.home, ".coder", "settings.json"), JSON.stringify({ hooks: { TaskCreated: [{ hooks: [{ type: "command", command: cmd }] }], TaskCompleted: [{ hooks: [{ type: "command", command: cmd }] }] } }));
      c.hookLog = join(c.top, "hook-log.jsonl");
    },
    turns: [{
      calls: [
        ["task_create", { subject: "BLOCKME now", description: "x" }, "TaskCreated exit 2: not created, the hook's words as the error", has(/Subjects may not say BLOCKME/)],
        ["task_list", {}, "the blocked task is not on the list", is("No tasks found")],
        ["task_create", { subject: "Fine one", description: "y" }, "the next task: id 2 (1 is never used again)", is("Task #2 created successfully: Fine one")],
        ["task_create", { subject: "KEEPOPEN task", description: "z" }, "a task its TaskCompleted hook keeps open", is("Task #3 created successfully: KEEPOPEN task")],
        ["task_update", { taskId: "3", status: "completed" }, "TaskCompleted exit 2: not completed, the hook's words", has(/Not done: tests are failing/)],
        ["task_get", { taskId: "3" }, "still not completed", has(/Status: pending/)],
        ["task_update", { taskId: "2", status: "completed", subject: "KEEPOPEN renamed" }, "completing and renaming at once: the hook sees the new subject and keeps it open (Claude Code 2.1.334)", has(/Not done: tests are failing/)],
      ],
      after: (o, ctx) => {
        let lines = [];
        try { lines = readFileSync(ctx.c.hookLog, "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { lines = []; }
        const created = lines.find((l) => l.hook_event_name === "TaskCreated");
        const done = lines.filter((l) => l.hook_event_name === "TaskCompleted");
        return [
          chk("TaskCreated was given task_id, task_subject, task_description", created && created.task_id === "1" && created.task_subject === "BLOCKME now" && created.task_description === "x", JSON.stringify(created || {}).slice(0, 200)),
          chk("TaskCompleted was given the task's fields and the permission mode", done[0] && done[0].task_id === "3" && done[0].task_subject === "KEEPOPEN task" && typeof done[0].permission_mode === "string", JSON.stringify(done[0] || {}).slice(0, 200)),
          chk("the renaming update's TaskCompleted got the new subject (Claude Code 2.1.334)", done[1] && done[1].task_subject === "KEEPOPEN renamed", done[1] ? "task_subject: " + done[1].task_subject : "(no second TaskCompleted)"),
        ];
      },
    }],
  },
  {
    id: "reminder", dryOnly: true, what: "Claude Code's reminder: after 10 steps without task_create or task_update, a note with the list; not again for 10 steps",
    setup: (c) => put(c.p("a.txt"), "hello\n"),
    turns: [{
      calls: [
        ["task_create", { subject: "Remind me", description: "x" }, "a task", is("Task #1 created successfully: Remind me")],
        ...NUM(24).map((n) => ["read", { file_path: "a.txt" }, "read " + n, (x) => [!!x && x.out !== null, ""]]),
      ],
      after: (o) => {
        const notes = REQS.filter((r) => r.seq > o.seq0 && r.seq <= o.seq1 + 1 && !r.sub).map((r, k) => ({ k, n: r.notes.length, text: r.notes.join("") }));
        // (Each request carries every earlier note: the first request with one, then the first with two.)
        const first = notes.find((x) => x.n >= 1), second = notes.find((x) => x.n >= 2);
        return [
          chk("a reminder came after 10 steps, with the list", first && /#1\. \[pending\] Remind me/.test(first.text), first ? "first in request " + first.k : "(none)"),
          chk("the next came 10 steps later, not sooner", first && second && second.k - first.k >= 10, second ? "second in request " + second.k : "(none)"),
        ];
      },
    }],
  },
  {
    id: "helper", what: "a helper (a foreground subagent): which task tools it is offered, and whether it shares the chat's list (Claude Code: a foreground subagent has the Task tools when the session has them)",
    turns: [{
      calls: [
        ["task_create", { subject: "Main task", description: "made by the chat" }, "the chat's task", is("Task #1 created successfully: Main task")],
        ["agent", { description: "Task list test", prompt: "Call task_list, then task_create with subject \"From helper\" and description \"x\", then answer done.", subagent_type: "general-purpose", run_in_background: false }, "a foreground helper", (x) => [!!x && x.out !== null, outOf(x).slice(0, 120)]],
        ["task_list", {}, "the chat's list after the helper has the helper's task", has(/#2 \[pending\] From helper/)],
        ["task_create", { subject: "After the helper", description: "y" }, "the chat's next task: #3, the helper's kept", is("Task #3 created successfully: After the helper")],
      ],
      sub: [["task_list", {}], ["task_create", { subject: "From helper", description: "x" }], ["subagent_handback", { message: "done" }]],
      after: (o, ctx) => {
        const subReq = REQS.find((r) => r.seq >= o.seq0 && r.sub);
        const subCalls = [...CALLS.values()].filter((x) => x.seq > o.seq0 && x.seq <= o.seq1 && x.sub);
        const list = subCalls.find((x) => x.name === "task_list");
        const f = memFiles(ctx.c).find((x) => x.endsWith(ctx.project + ".tasks.json"));
        const j = f ? readJson(f) : null;
        const todo = lastTodo(o) || [];
        return [
          chk("on disk after the turn: the chat's two tasks and the helper's", j && j.tasks.map((t) => t.subject).join("|") === "Main task|From helper|After the helper", j ? j.tasks.map((t) => "#" + t.id + " " + t.subject).join(", ") : "(no file)"),
          chk("the page's checklist shows the helper's task", todo.some((i) => i.text === "From helper"), JSON.stringify(todo)),
          chk("the helper is not also offered todo_write (a second list of its own)", subReq && !subReq.tools.includes("todo_write"), subReq ? subReq.tools.filter((n) => /todo|task_/.test(n)).join(",") : ""),
          chk("the helper is offered task_create, task_get, task_list, task_update", subReq && ["task_create", "task_get", "task_list", "task_update"].every((n) => subReq.tools.includes(n)), subReq ? "offered: " + subReq.tools.filter((n) => /todo|task_/.test(n)).join(",") : "(no helper request seen)"),
          chk("the helper's task_list shows the chat's task", list && /Main task/.test(outOf(list)), list ? outOf(list).slice(0, 120) : "(no task_list by the helper)"),
        ];
      },
    }],
  },
  {
    id: "modes", what: "Plan mode (the task tools run, no card), and a deny rule on TaskCreate",
    turns: [
      { mode: "plan", calls: [["task_create", { subject: "Plan step", description: "x" }, "Plan: task_create runs", is("Task #1 created successfully: Plan step")], ["task_update", { taskId: "1", status: "in_progress" }, "Plan: task_update runs", is("Updated task #1 status")]], after: (o) => [chk("Plan: no card", o.cards.length === 0, o.cards.join(" | "))] },
      { deny: ["TaskCreate"], calls: [["task_create", { subject: "Denied", description: "x" }, "a deny rule on TaskCreate: refused (live, the chat isn't offered it: Grok can't call it)", Object.assign((x) => [!!x && /No such tool|denied|not allowed/i.test(outOf(x)), outOf(x).slice(0, 160)], { unoffered: "task_create" })], ["task_list", {}, "task_list still works", has(/Plan step/)]],
        after: (o) => { const r = REQS.filter((q) => q.seq >= o.seq0 && q.seq <= o.seq1 && !q.sub).pop(); return [chk("task_create not offered under the deny rule", r && !r.tools.includes("task_create") && r.tools.includes("task_list"), r ? r.tools.filter((n) => /task_/.test(n)).join(",") : "")]; } },
    ],
  },
];

// ── Run ──
const LIST = asAsked(SCEN.filter((s) => (!ONLY.length || ONLY.includes(s.id)) && !(s.dryOnly && !DRY)), ONLY);
log("tasks-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && STOP.full()) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  const checks = [];
  let error = "", ms = 0, c = null;
  const runners = [];
  try {
    c = computer();
    if (s.setup) s.setup(c);
    let runner = null;
    const chats = {};
    for (const [k, t] of s.turns.entries()) {
      if (!DRY && STOP.full()) { checks.push(["turn " + (k + 1) + ": not run, budget reached", false, ""]); break; }
      if (t.restart) runner = null;
      const project = chats[t.chat || "main"] || (chats[t.chat || "main"] = "local-tasksai-" + Math.random().toString(16).slice(2, 10));
      const flat = t.calls.flatMap((x) => (x.par ? x.par : x.say !== undefined ? [] : [x]));
      dryQueue = [];
      for (const x of t.calls) {
        dryQueue.push(x.par ? { par: x.par.map(([a, b]) => [a, b]) } : x.say !== undefined ? x : [x[0], x[1]]);
        if (!x.par && x[0] === "agent" && (t.sub || s.sub)) dryQueue.push(...(t.sub || s.sub).map((y) => (y.say !== undefined ? y : [y[0], y[1]])));
      }
      const o = await turn(s, c, t, runner, project);
      runner = o.r; runners.push(o.r);
      ms += o.ms;
      log((DRY ? "" : "PROMPT: " + o.prompt.slice(0, 500) + "\n") + "── turn " + (k + 1) + (t.restart ? " (app restarted)" : "") + (t.chat ? " (chat " + t.chat + ")" : "") + " ──\n" + transcript(o));
      const matched = matchCalls(o, flat);
      for (const [i, x] of flat.entries()) {
        const [tool, , name, expect] = x;
        if (!expect) continue;
        let pass = false, detail = "";
        try { [pass, detail] = matched[i] ? expect(matched[i], { c, o, project }) : !DRY && expect.unoffered && !REQS.some((q) => q.seq >= o.seq0 && q.seq <= o.seq1 && !q.sub && q.tools.includes(expect.unoffered)) ? [true, "not offered in any request of the turn, so it was never called"] : [false, "not tried (no such call was made)"]; } catch (e) { detail = "check error: " + String(e.message || e); }
        checks.push([tool + ": " + name, pass, detail]);
      }
      if (t.after) { try { for (const r of t.after(o, { c, project })) checks.push(r); } catch (e) { checks.push(["after: check error", false, String(e.message || e)]); } }
    }
    if (s.after) { try { for (const r of s.after({ c })) checks.push(r); } catch (e) { checks.push(["after: check error", false, String(e.message || e)]); } }
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  for (const r of [...new Set(runners)]) { try { r.endCommands(); await r.close(); } catch { /* gone */ } }
  if (c) await finish({ endCommands() {}, close: async () => {} }, c);
}
log("\n═════ RESULTS (" + SET + ") ═════");
log("| Scenario | Check | Result | Detail |");
log("|---|---|---|---|");
for (const r of results) {
  if (r.skipped || r.error) { log("| " + r.id + " | – | " + (r.skipped ? "skipped" : "ERROR") + " | " + (r.skipped || r.error.split("\n")[0]).replace(/\|/g, "\\|") + " |"); continue; }
  for (const c of r.checks) log("| " + r.id + " | " + c.name.replace(/\|/g, "\\|") + " | " + (c.pass ? "pass" : "**FAIL**") + " | " + c.detail.replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 140) + " |");
}
const fails = results.reduce((n, r) => n + r.checks.filter((c) => !c.pass).length + (r.error ? 1 : 0), 0);
const total = results.reduce((n, r) => n + r.checks.length, 0);
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count | " + STOP.line());
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
