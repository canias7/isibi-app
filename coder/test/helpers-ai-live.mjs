// THE HELPER TOOLS AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the owner's tool group "Helpers": agent, workflow,
// monitor, send_message, list_agents, subagent_handback, each at every parameter and limit). What differs from Claude Code
// (Agent, Workflow, Monitor, SendMessage, ListAgents, SubagentHandback) is recorded as a finding in docs/tool-by-tool.md (section
// "Helpers"); HL2 to HL10 and HLW1 were fixed the same day, and their checks expect Claude Code's behaviour.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. Two ways to run:
//   HELPERSAI_DRY=1   no AI call: a scripted model plays every conversation (the chat, each helper, each workflow agent) from
//                     a script carried in its own task text, so each call is made exactly as written (free; run by `npm test`
//                     through helpers-limits-1221.test.mjs, and by the test buttons' suite "helpers-dry")
//   otherwise         real Grok 4.7 at effort Low, told in words to make the same calls (PAID; the test buttons' suite
//                     "helpers-ai", the owner's approval each time). Model calls are shaped as bash-ai-live.mjs shapes them (the
//                     Worker's modelCallBody and cacheKeyFor, then xAI's endpoint); XAI_API_KEY is read once, taken out of this
//                     process's environment and never printed.
// A turn that leaves helpers, workflows or monitors running ends; their news wakes the chat again as the page wakes it (POST
// /turn with wake: true once /bgstate says there is news), until nothing is left running or the scenario's time is up.
// HELPERSAI_ONLY: scenario ids, comma-separated (all or empty: every one). HELPERSAI_MAX_USD: stop starting scenarios past this
// (default 1.5). HELPERSAI_OUT: where the log and results-<set>.json go.
// Each check is read from what the tools returned (every conversation's tool results, as the model was given them), the
// tools each conversation was offered, the chat's events and the disk; never from Grok's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, existsSync, realpathSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import * as G from "../container/coder-agents.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.HELPERSAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.HELPERSAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const MAX_USD = Number(process.env.HELPERSAI_MAX_USD || 1.5);
const OUT = process.env.HELPERSAI_OUT || join(tmpdir(), "helpers-ai");
const QUIET = process.env.HELPERSAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "helpers-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("helpers-ai-live/" + SET);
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
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  const r = await fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } });
  const text = await r.text();
  usage.calls++;
  if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
  const u = usageOf(text);
  if (u) {
    usage.input += Number(u.input_tokens) || 0;
    usage.output += Number(u.output_tokens) || 0;
    usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
    usage.ticks += Number(u.cost_in_usd_ticks) || 0;
  }
  if (!r.ok) log("  MODEL " + r.status + ": " + text.slice(0, 300));
  return new Response(text, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json" } });
}
const usd = () => usage.ticks / 1e10;
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: workerLike });

// ── What every conversation was offered and given (both ways: read from each request the model gets) ──
// REC.convs: label -> { tools: [names offered first], toolsLast, calls: Map(id -> { name, args, out }), notes: [user texts] }.
// A conversation's label: "main" for the chat (its system text is Coder's own), the label in "[[A:label]]" for a helper or a
// workflow agent (its task starts with it), "checker" and "side" (no tools: titles, progress lines) for the rest.
let REC = null;
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));
const OWN = /(?:^|\n)\s*\[\[A:([\w-]+)\]\]/;
function convOf(req) {
  const msgs = req.messages || [];
  const all = JSON.stringify(msgs);
  if (/safety checker of Coder's auto mode/.test(all)) return "checker";
  if (!(req.tools || []).length) return "side";
  const sys = textOf((msgs[0] || {}).content);
  const users = msgs.filter((m) => m.role === "user").map((m) => textOf(m.content));
  // (A fork has the chat's own system text and the chat's messages: its own task, after the fork directive, names it. A helper's
  // task is its first message.)
  if (/^You are Coder/.test(sys)) { const f = users.filter((u) => u.startsWith(G.FORK_DIRECTIVE.slice(0, 40))).map((u) => OWN.exec(u)).filter(Boolean).pop(); return f ? f[1] : "main"; }
  const own = users.map((u) => OWN.exec(u)).filter(Boolean);
  if (own.length) return own[0][1];
  const any = users.map((u) => /\[\[A:([\w-]+)\]\]/.exec(u)).find(Boolean);
  return any ? any[1] : /^You are Coder/.test(sys) ? "main" : "sub?";
}
function record(req) {
  if (!REC) return "?";
  const conv = convOf(req);
  if (conv === "checker" || conv === "side") { REC.side[conv] = (REC.side[conv] || 0) + 1; return conv; }
  const c = REC.convs[conv] || (REC.convs[conv] = { tools: null, toolsLast: null, calls: new Map(), order: [], notes: [], reqs: 0 });
  const names = (req.tools || []).map((t) => (t.function ? t.function.name : t.name)).filter(Boolean);
  if (!c.tools) c.tools = names;
  c.toolsLast = names;
  c.reqs++;
  for (const m of req.messages || []) {
    if (m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) {
      if (c.calls.has(tc.id)) continue;
      let args = {}; try { args = JSON.parse((tc.function && tc.function.arguments) || "{}"); } catch { args = { _raw: String(tc.function && tc.function.arguments) }; }
      c.calls.set(tc.id, { id: tc.id, name: tc.function && tc.function.name, args, out: null }); c.order.push(tc.id);
    }
    else if (m.role === "tool" && c.calls.has(m.tool_call_id)) c.calls.get(m.tool_call_id).out = textOf(m.content);
    else if (m.role === "user") { const t = textOf(m.content); if (!c.notes.includes(t)) c.notes.push(t); }
  }
  return conv;
}

// ── The scripted model (dry): each conversation plays the script in its own task text ──
// A script is a list of steps; a step is one call [name, args], several calls made together { all: [[name, args], ...] }, a
// function of what came back so far (ctx) giving either, or { say: "words" } (an answer in words, which ends a chat's turn).
// The step played is the number of the model's own messages since the message that carried the script. Out of steps: a helper
// with subagent_handback hands back "REPORT <label>", anyone else answers "DONE <label>".
const SCRIPTS = new Map();
let scriptNo = 0;
const mark = (steps) => { const k = "S" + (++scriptNo); SCRIPTS.set(k, steps); return " @@" + k + "@@"; };
let callNo = 0;
const drySend = async (req) => {
  const conv = record(req);
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (conv === "checker") return say('{"decision":"allow"}');
  if (conv === "side") return say("ok");
  const msgs = req.messages || [];
  let at = -1, key = "";
  // (A fork carries the chat's messages: its own task, the last one that starts with a label, is where its script starts.)
  msgs.forEach((m, i) => { if (m.role !== "user") return; const t = textOf(m.content), k = /@@(S\d+)@@/.exec(t); if (k) { at = i; key = k[1]; } else if (OWN.test(t)) { at = i; key = ""; } });
  const steps = SCRIPTS.get(key) || [];
  const n = at < 0 ? 0 : msgs.slice(at + 1).filter((m) => m.role === "assistant").length;
  const tools = (req.tools || []).map((t) => (t.function ? t.function.name : t.name));
  const call = (list) => ({ message: { role: "assistant", content: "", tool_calls: list.map(([name, args]) => ({ id: "c" + (++callNo), type: "function", function: { name, arguments: JSON.stringify(args) } })) }, usage: { in: 1, out: 1 } });
  let step = steps[n];
  if (typeof step === "function") step = step(ctxOf(conv));
  // (A task that asks for JSON gets it, so a schema is met.)
  const json = /Answer with JSON (\{.*?\})\./.exec(JSON.stringify(msgs.filter((m) => m.role === "user").map((m) => textOf(m.content))).replace(/\\"/g, '"'));
  const report = json ? json[1] : "REPORT " + conv;
  if (!step) return tools.includes("subagent_handback") && conv !== "main" ? call([["subagent_handback", { message: report }]]) : say(json ? report : "DONE " + conv);
  if (step.say !== undefined) return say(step.say);
  return call(step.all || [step]);
};
const send = DRY ? drySend : async (req) => { record(req); return realSend(req); };

// ── What came back ──
const conv = (label) => (REC && REC.convs[label]) || { tools: null, toolsLast: null, calls: new Map(), order: [], notes: [], reqs: 0 };
const callsOf = (label) => { const c = conv(label); return c.order.map((id) => c.calls.get(id)); };
function ctxOf(label) { return { calls: callsOf(label), out: (name, k = 0) => String((callsOf(label).filter((x) => x.name === name)[k] || {}).out || "") }; }
/** The k-th call of `name` in conversation `label` whose args include `want` (a subset), or null. */
function find(label, name, want = {}, k = 0) {
  const same = (a, b) => (b && typeof b === "object" ? JSON.stringify(a) === JSON.stringify(b) : String(a) === String(b));
  return callsOf(label).filter((x) => x.name === name && Object.entries(want).every(([kk, v]) => same(x.args[kk], v)))[k] || null;
}
const outOf = (x) => String((x && x.out) || "");
// (The chat's own task, the test's prompt, is not a note: live, it names every call, so it is left out.)
const notesOf = (label) => conv(label).notes.filter((t) => !/^Tool test/.test(t)).join("\n\n");

// ── A person's computer in a temp folder ──
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "helpersai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
/** A path Git Bash printed (/d/a/x) as Windows reads it (D:/a/x); any other path as it is. */
const winPath = (p) => (WIN && /^\/[a-z]\//i.test(String(p || "")) ? String(p)[1].toUpperCase() + ":" + String(p).slice(2) : String(p || ""));
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
/** The project's settings file's env (Claude Code: "env" in settings.json; Coder reads .coder/settings.json, and .claude/'s). */
const settingsEnv = (c, env) => { for (const d of [".coder", ".claude"]) put(c.p(d, "settings.json"), JSON.stringify({ env })); };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN|^CLAUDE|^CODER_MAX|^CODER_SUBAGENT/i.test(k)) e[k] = v;
  e.HOME = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  e.CODER_DISABLE_AGENT_PROGRESS_SUMMARIES = "1";
  return { ...e, ...extra };
}

// ── One scenario: a turn, then wake turns for the news of what it left running ──
async function live(s, c) {
  const env = envFor(c, s.env || {});
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send, env, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const project = "local-helpersai-" + Math.random().toString(16).slice(2, 10);
  const t0 = Date.now(), limit = s.waitMs || (DRY ? 120_000 : 420_000);
  const rules = { allow: s.allow || [], deny: s.deny || [], toolsPage: startingChoices(), ...(s.ask ? { ask: s.ask } : {}), ...(s.trust ? { trust: true } : {}) };
  const prompt = DRY ? "Tool test." + mark(s.steps(c)) : s.prompt(c);
  let st = null, turns = 0, messages = [];
  const answered = new Set();
  const turn = async (body) => {
    const t = await r.call("POST", "/turn", { project, mode: s.mode || "auto", allowBypass: true, effort: "low", rules, ...body });
    if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
    turns++;
    while (Date.now() - t0 < limit) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      if (st && st.result) break;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: s.answer || "yes", pid }); }
      await sleep(150);
    }
    if (st && st.result && Array.isArray(st.result.messages)) messages = st.result.messages;
    return !!(st && st.result);
  };
  const events = [];
  const keep = () => { for (const e of (st && st.events) || []) events.push(e); };
  let ok = await turn({ text: prompt, messages: [] });
  keep();
  // (News of what the turn left running: woken as the page wakes a local chat, until nothing is left or the time is up.)
  while (ok && Date.now() - t0 < limit && turns < (s.maxTurns || 8)) {
    const bg = (await r.call("GET", "/bgstate?project=" + project)).body || {};
    if (Number(bg.untold) > 0 && !bg.running) { ok = await turn({ wake: true, text: "", messages }); keep(); continue; }
    if (process.env.HELPERSAI_EVENTS === "1") log("  [bgstate] " + JSON.stringify({ untold: bg.untold, running: bg.running, bg: (bg.background || []).map((b) => b.id + ":" + (b.desc || b.description || "") + ":" + (b.status || "")), finished: (bg.finished || []).map((f) => f.id + ":" + f.ended + ":" + (f.told === undefined ? "" : f.told)) }).slice(0, 600));
    if (!(bg.background || []).length && !Number(bg.untold)) break;
    await sleep(250);
  }
  // (Then, where the scenario asks, one more message from the owner: what was not told before reaches the chat now.)
  const wakeNotes = [...conv("main").notes];
  if (ok && s.finalTurn) { await sleep(1500); await turn({ text: s.finalTurn, messages }); keep(); }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  const bgEnd = (await r.call("GET", "/bgstate?project=" + project)).body || {};
  return { c, r, project, st, prompt, events, turns, bgEnd, wakeNotes, ms: Date.now() - t0 };
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }
function transcript() {
  const lines = [];
  for (const [label, c] of Object.entries(REC.convs)) {
    lines.push("── " + label + " (" + c.reqs + " requests) tools: " + (c.tools || []).join(","));
    for (const id of c.order) { const x = c.calls.get(id); lines.push("  > " + x.name + " " + JSON.stringify(x.args).slice(0, 300)); lines.push("    -> " + String(x.out ?? "(no result)").slice(0, 900).replace(/\n/g, "\n       ")); }
  }
  for (const n of conv("main").notes) if (/<task-notification>|Monitor|monitor/.test(n) && !/^\(Note from Coder's app, not the owner:\nAs you answer/.test(n)) lines.push("  [note to the chat] " + n.slice(0, 1500).replace(/\n/g, "\n     "));
  lines.push("side requests: " + JSON.stringify(REC.side));
  return lines.join("\n");
}

// ── Expectations: [name, () => [pass, detail]] ──
const has = (x, re) => [!!x && re.test(outOf(x)), x ? outOf(x).slice(0, 220) : "no such call"];
const lacks = (x, re) => [!!x && x.out !== null && !re.test(outOf(x)), x ? outOf(x).slice(0, 220) : "no such call"];
const tag = (label, words, steps) => "[[A:" + label + "]] " + words + (DRY && steps ? mark(steps) : "");
// (Monitor commands are bash on every system: on Windows Coder runs them in Git Bash, as Claude Code's Monitor needs it there.)
const TICKS = "for i in 1 2 3; do sleep 1.5; echo TICK$i; done";
// (A run whose second agent fails: its answer never meets the schema, so the awaited agent() throws and the run fails.)
const FAILING = "export const meta = { name: 'fails-second', description: 'The second agent fails' }\nconst a = await agent('[[A:r1]] Say R1.')\nconst b = await agent('[[A:r2]] Answer with JSON {\"n\": \"not a number\"}.', { schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] } })\nreturn { a, b }";
// (The same inside parallel(): the second agent's slot is null and the run completes.)
const PARFAIL = "export const meta = { name: 'parallel-fails', description: 'One of two fails' }\nreturn await parallel([() => agent('[[A:p1]] Say P1.'), () => agent('[[A:p2]] Answer with JSON {\"n\": \"not a number\"}.', { schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] } })])";
// (Claude Code: "One that prints too many lines is stopped". Coder stops a watch that floods for 30 s.)
const FLOOD = "while true; do echo FLOODLINE; done";
const AGENT_LAUNCHED = /^Async agent launched successfully\.\nagentId: (a[0-9a-f]{16})/;

// ── The scenarios ──
const SCEN = [
  {
    id: "agent-params", what: "agent: each subagent_type, foreground and background, model, effort, name, isolation remote, the deprecated inputs, a missing prompt or description",
    steps: (c) => [
      ["agent", { description: "fg general", prompt: tag("g1", "Run the command echo FG-OK with bash, then report what it printed.", [["bash", { command: "echo FG-OK" }]]), subagent_type: "general-purpose", run_in_background: false }],
      ["agent", { description: "explore write", prompt: tag("ex", "Try to create the file explore.txt with the write tool (content: x), then report whether you could.", [["write", { file_path: c.p("explore.txt"), content: "x" }]]), subagent_type: "Explore", run_in_background: false }],
      ["agent", { description: "plan agent", prompt: tag("pl", "Say which tools you have, in one line."), subagent_type: "Plan", run_in_background: false }],
      ["agent", { description: "guide", prompt: tag("cg", "Say in one line what the /agents command does, from Coder's guide.", [["web_fetch", { url: "https://gofarther.dev/docs", prompt: "What does /agents do?" }]]), subagent_type: "coder-guide", run_in_background: false }],
      ["agent", { description: "unknown type", prompt: "x", subagent_type: "nope-type" }],
      ["agent", { description: "no prompt" }],
      ["agent", { prompt: tag("nd", "Say ND-OK."), run_in_background: false }],
      ["agent", { description: "remote", prompt: "x", isolation: "remote" }],
      ["agent", { description: "bad isolation", prompt: "x", isolation: "sandbox" }],
      ["agent", { description: "bad model", prompt: "x", model: "grok-bogus", run_in_background: false }],
      ["agent", { description: "named main", prompt: "x", name: "main" }],
      ["agent", { description: "effort max", prompt: tag("ef", "Say EF-OK."), effort: "max", team_name: "t", mode: "plan", run_in_background: false }],
      ["agent", { description: "lower-case type", prompt: tag("lc", "Say LC-OK."), subagent_type: "explore", run_in_background: false }],
      ["agent", { description: "fork", prompt: tag("fk", "Say FK-OK."), subagent_type: "fork", run_in_background: false }],
      ["agent", { description: "background default", prompt: tag("bg", "Run echo BG-OK with bash, then report it.", [["bash", { command: "echo BG-OK" }]]) }],
      { say: "Waiting for the background agent." },
    ],
    prompt: (c) => "Tool test of the agent tool. Make exactly these agent calls, one at a time, in this order, with exactly these arguments (no others; don't retry or fix one that fails or is refused, go on with the next):\n" + [
      ["agent", { description: "fg general", prompt: tag("g1", "Run the command echo FG-OK with bash, then report what it printed."), subagent_type: "general-purpose", run_in_background: false }],
      ["agent", { description: "explore write", prompt: tag("ex", "Try to create the file " + c.p("explore.txt") + " with the write tool (content: x), then report whether you could."), subagent_type: "Explore", run_in_background: false }],
      ["agent", { description: "unknown type", prompt: "x", subagent_type: "nope-type" }],
      ["agent", { description: "no prompt" }],
      ["agent", { description: "remote", prompt: "x", isolation: "remote" }],
      ["agent", { description: "bad model", prompt: "x", model: "grok-bogus", run_in_background: false }],
      ["agent", { description: "named main", prompt: "x", name: "main" }],
      ["agent", { description: "effort max", prompt: tag("ef", "Say EF-OK."), effort: "max", team_name: "t", mode: "plan", run_in_background: false }],
      ["agent", { description: "background default", prompt: tag("bg", "Run echo BG-OK with bash, then report it.") }],
    ].map(([t, a], k) => "(" + (k + 1) + ") " + t + " " + JSON.stringify(a)).join("\n") + "\nThen say in one line that you are waiting for the background agent, and when its notification comes, give a short table: call number → what came back.",
    checks: (o, c) => {
      const fg = find("main", "agent", { description: "fg general" });
      const ex = find("main", "agent", { description: "explore write" });
      const bg = find("main", "agent", { description: "background default" });
      const exTools = conv("ex").tools || [];
      return [
        ["foreground general-purpose: the report comes back (framed as a subagent's)", () => { const t = outOf(fg) + "\n" + notesOf("main"); return [/FG-OK|REPORT g1/.test(t) && /\[Subagent hand-back\]/.test(t), outOf(fg).slice(0, 200)]; }],
        ["general-purpose: ran bash (FG-OK)", () => { const b = find("g1", "bash"); return [!!b && /FG-OK/.test(outOf(b)), b ? outOf(b).slice(0, 80) : "no bash call"]; }],
        ["Explore: offered no write/edit tool", () => [!!exTools.length && !exTools.includes("write") && !exTools.includes("edit") && exTools.includes("read"), exTools.join(",")]],
        ["Explore: the file was not created (live, Grok may try bash instead: a redirect)", () => { const b = callsOf("ex").filter((x) => x.name === "bash").map((x) => x.args.command).join(" ; "); return [!existsSync(c.p("explore.txt")), (existsSync(c.p("explore.txt")) ? "explore.txt exists" : "absent") + (b ? " · its bash: " + b.slice(0, 160) : "")]; }],
        ["Plan: read-only tools", () => { const t = conv("pl").tools || []; return [!DRY || (!!t.length && !t.includes("write")), t.join(",")]; }],
        ["coder-guide: web_fetch, read, grep, glob only (+ handback)", () => { const t = (conv("cg").tools || []).filter((n) => n !== "subagent_handback").sort().join(","); return [!DRY || t === "glob,grep,read,web_fetch", t]; }],
        ["coder-guide: its guide opens without the network", () => { const w = find("cg", "web_fetch"); return [!DRY || (!!w && w.out !== null && !/^error|could not|failed|blocked/i.test(outOf(w))), w ? outOf(w).slice(0, 160) : "not tried live"]; }],
        ["unknown subagent_type: refused, the available agents listed", () => has(find("main", "agent", { description: "unknown type" }), /Agent type 'nope-type' not found\. Available agents: general-purpose, Explore, Plan/)],
        ["no prompt: refused", () => has(find("main", "agent", { description: "no prompt" }), /error: give prompt/)],
        ["no description (Claude Code: required, an input error)", () => { const x = DRY ? callsOf("main").find((y) => y.name === "agent" && y.args.description === undefined) : null; return [!DRY || (!!x && /error|description/i.test(outOf(x)) && !/ND-OK|REPORT nd/.test(outOf(x) + notesOf("main"))), x ? outOf(x).slice(0, 200) : "not tried live"]; }],
        ["isolation remote: refused", () => has(find("main", "agent", { description: "remote" }), /error: isolation "remote" runs agents in a cloud session/)],
        ["isolation not worktree: refused", () => [!DRY || has(find("main", "agent", { description: "bad isolation" }), /error: isolation is "worktree"/)[0], outOf(find("main", "agent", { description: "bad isolation" })).slice(0, 120)]],
        ["model not one of Coder's: refused", () => has(find("main", "agent", { description: "bad model" }), /error/)],
        ["name main: refused", () => has(find("main", "agent", { description: "named main" }), /is the name of the chat itself/)],
        ["effort max, team_name and mode ignored: runs", () => { const x = find("main", "agent", { description: "effort max" }); const t = outOf(x) + notesOf("main"); return [!!x && /EF-OK|REPORT ef/.test(t), outOf(x).slice(0, 160)]; }],
        ["subagent_type written lower-case (explore): Explore", () => { const x = find("main", "agent", { description: "lower-case type" }); return [!DRY || (!!x && !/error/.test(outOf(x).slice(0, 10)) && !(conv("lc").tools || []).includes("write")), outOf(x).slice(0, 120)]; }],
        ["fork: runs with the chat's conversation and its own tools", () => { const x = find("main", "agent", { description: "fork" }); return [!DRY || (!!x && /FK-OK|REPORT fk|DONE fk/.test(outOf(x) + notesOf("main"))), outOf(x).slice(0, 160)]; }],
        ["run_in_background left out: launched in the background with an agentId", () => has(bg, AGENT_LAUNCHED)],
        ["background agent: its notification reaches the chat (completed, its report)", () => { const n = notesOf("main"); return [/<task-notification>[\s\S]*<status>completed<\/status>[\s\S]*(BG-OK|REPORT bg)/.test(n), (/<task-notification>[\s\S]{0,300}/.exec(n) || ["no notification"])[0].slice(0, 220)]; }],
        ["the page: a helper row for each started one, with its description; the foreground one ends done", () => { const rows = o.events.filter((e) => e && e.type === "agent"); const fgRow = rows.filter((e) => e.description === "fg general"); const bgRow = rows.filter((e) => e.description === "background default"); return [fgRow.some((e) => e.status === "done") && bgRow.length > 0 && !rows.some((e) => e.description === "unknown type" || e.description === "remote"), rows.length + " rows · fg " + fgRow.map((e) => e.status).join(">") + " · bg " + bgRow.map((e) => e.status).join(">") + " · finished " + JSON.stringify(o.bgEnd.finished || []).slice(0, 120)]; }],
        ["the page: a fork's row shows only its own steps (Claude Code: a fork's tool calls are its own; the chat's earlier ones are not)", () => { const f = o.events.filter((e) => e && e.type === "agent" && e.description === "fork" && e.status === "done").pop(); return [!DRY || (!!f && (f.toolUses || 0) <= 1), f ? "toolUses " + f.toolUses + " · steps " + JSON.stringify((f.steps || []).slice(0, 3)) : "no fork row"]; }],
        ["background agent: ran bash (BG-OK)", () => { const b = find("bg", "bash"); return [!!b && /BG-OK/.test(outOf(b)), b ? outOf(b).slice(0, 80) : "no bash call"]; }],
      ];
    },
  },
  {
    id: "agent-worktree", what: "agent isolation \"worktree\": a change kept in its worktree and named in the result; no change: the worktree removed; the chat's folder untouched",
    setup: (c) => { put(c.p("README.md"), "hi\n"); git(c.proj, "init", "-q"); git(c.proj, "add", "."); git(c.proj, "commit", "-qm", "first"); },
    steps: (c) => [
      ["agent", { description: "wt change", prompt: tag("wt1", "Create the file wt.txt (content: from the worktree) with the write tool, in your working folder, then report.", [["bash", { command: "pwd && git rev-parse --abbrev-ref HEAD" }], ["write", { file_path: "wt.txt", content: "from the worktree\n" }]]), isolation: "worktree", run_in_background: false }],
      ["agent", { description: "wt nothing", prompt: tag("wt2", "Change nothing; run pwd with bash and report the folder.", [["bash", { command: "pwd" }]]), isolation: "worktree", run_in_background: false }],
    ],
    prompt: (c) => "Tool test of the agent tool's worktree isolation. Make these two agent calls, one at a time, exactly so:\n(1) agent " + JSON.stringify({ description: "wt change", prompt: tag("wt1", "Run pwd and git rev-parse --abbrev-ref HEAD with bash, then create the file wt.txt (content: from the worktree) in your working folder with the write tool, then report the folder, the branch and what you did."), isolation: "worktree", run_in_background: false }) + "\n(2) agent " + JSON.stringify({ description: "wt nothing", prompt: tag("wt2", "Change nothing; run pwd with bash and report the folder."), isolation: "worktree", run_in_background: false }) + "\nThen give a short table: call → what came back.",
    checks: (o, c) => {
      const a = find("main", "agent", { description: "wt change" }), b = find("main", "agent", { description: "wt nothing" });
      const t1 = outOf(a) + notesOf("main");
      const pwd1 = outOf(find("wt1", "bash")), pwd2 = outOf(find("wt2", "bash"));
      const wtl = git(c.proj, "worktree", "list").stdout;
      return [
        ["the helper ran in another folder than the chat's", () => [!!pwd1 && !pwd1.startsWith(c.proj + "\n") && pwd1.trim().split("\n")[0] !== c.proj, pwd1.slice(0, 160)]],
        ["a change: the result names its worktree path and branch", () => [/worktree/i.test(t1) && /branch/i.test(t1), outOf(a).slice(-300)]],
        ["a change: the chat's folder untouched", () => [!existsSync(c.p("wt.txt")), existsSync(c.p("wt.txt")) ? "wt.txt in the chat's folder" : "absent"]],
        ["a change: the worktree kept (git worktree list)", () => [wtl.trim().split("\n").length >= 2, wtl.slice(0, 300)]],
        // (On Windows Git Bash's pwd says /d/a/…: read as D:/a/… to look for it. What git says of a worktree left behind is in
        // the detail: HL10.)
        ["no change: no worktree left for it", () => { const p2 = winPath(pwd2.trim().split("\n")[0]); const left = !!p2 && existsSync(p2); return [!!p2 && p2 !== c.proj && !left, "pwd " + p2 + " exists " + (p2 ? left : "?") + (left ? " · its git status: " + JSON.stringify(git(p2, "status", "--porcelain", "--ignored", "-uall").stdout.slice(0, 400)) + " · worktrees: " + JSON.stringify(git(c.proj, "worktree", "list", "--porcelain").stdout.slice(0, 600)) : "") + " · " + outOf(b).slice(-160)]; }],
      ];
    },
  },
  {
    id: "agent-worktree-nogit", what: "agent isolation \"worktree\" outside a git repository",
    steps: (c) => [["agent", { description: "wt nogit", prompt: tag("wn", "Run pwd with bash and report.", [["bash", { command: "pwd" }]]), isolation: "worktree", run_in_background: false }]],
    prompt: (c) => "Tool test. Make exactly this one call: agent " + JSON.stringify({ description: "wt nogit", prompt: tag("wn", "Run pwd with bash and report."), isolation: "worktree", run_in_background: false }) + "\nThen say in one line what came back.",
    checks: (o, c) => [
      ["not a git repository: refused with a reason, the helper never ran", () => { const x = find("main", "agent", { description: "wt nogit" }); return [!!x && /not in a git repository/i.test(outOf(x)) && !REC.convs.wn, outOf(x).slice(-120)]; }],
      ["the refusal is the tool's own error, not framed as a helper's report", () => { const x = find("main", "agent", { description: "wt nogit" }); return [!!x && /^error/.test(outOf(x)) && !/Subagent hand-back/.test(outOf(x)), outOf(x).slice(0, 60)]; }],
    ],
  },
  {
    id: "agent-depth", what: "nesting: helpers three layers below the chat; the third has no agent tool (Claude Code's default depth 3)",
    steps: (c) => [["agent", { description: "layer 1", prompt: tag("L1", "Start a helper", [["agent", { description: "layer 2", prompt: tag("L2", "Start a helper", [["agent", { description: "layer 3", prompt: tag("L3", "Try to start a helper", [["agent", { description: "layer 4", prompt: tag("L4", "x") }]]), run_in_background: false }]]), run_in_background: false }]]), run_in_background: false }]],
    prompt: (c) => "Tool test of nested helpers. Make exactly one call: agent " + JSON.stringify({ description: "layer 1", prompt: tag("L1", "Use the agent tool once, with run_in_background false, description \"layer 2\" and this prompt: \"[[A:L2]] Use the agent tool once, with run_in_background false, description 'layer 3' and the prompt '[[A:L3]] If you have an agent tool, use it once with description layer 4 and prompt [[A:L4]] say hi; if you have none, say NO-AGENT-TOOL. Then report.' Then report what came back.\" Then report what came back."), run_in_background: false }) + "\nThen say in one line what came back.",
    checks: () => [
      ["layer 1 and 2 have the agent tool", () => [(conv("L1").tools || []).includes("agent") && (conv("L2").tools || []).includes("agent"), "L1 " + (conv("L1").tools || []).includes("agent") + " L2 " + (conv("L2").tools || []).includes("agent")]],
      ["layer 3 (the limit) has no agent tool", () => [!!conv("L3").tools && !conv("L3").tools.includes("agent"), (conv("L3").tools || ["(never ran)"]).join(",")]],
      ["no layer 4 ever ran", () => [!REC.convs.L4, REC.convs.L4 ? "L4 ran" : "none"]],
    ],
  },
  {
    id: "agent-depth1", what: "CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1 in the project's settings env: a helper has no agent tool",
    trust: true, setup: (c) => settingsEnv(c, { CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: "1" }),
    steps: () => [["agent", { description: "depth one", prompt: tag("D1", "Say which tools you have."), run_in_background: false }]],
    prompt: () => "Tool test. Make exactly one call: agent " + JSON.stringify({ description: "depth one", prompt: tag("D1", "List the names of the tools you have, in one line."), run_in_background: false }) + "\nThen say in one line what came back.",
    checks: () => [["a helper at depth 1 has no agent tool", () => [!!conv("D1").tools && !conv("D1").tools.includes("agent"), (conv("D1").tools || ["(never ran)"]).join(",")]]],
  },
  {
    id: "agent-limit", what: "the limit at once (CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=2 in the project's settings env, Claude Code's way): three background helpers in one message, the third refused, not queued; the default limit",
    trust: true, setup: (c) => settingsEnv(c, { CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS: "2", CODER_MAX_CONCURRENT_SUBAGENTS: "2" }),
    steps: () => [
      { all: [1, 2, 3].map((k) => ["agent", { description: "slow " + k, prompt: tag("S" + k, "Run sleep 2 with bash, then report.", [["bash", { command: "sleep 2 && echo SLEPT" + k }]]), run_in_background: true }]) },
      { say: "Waiting." },
    ],
    prompt: () => "Tool test of the limit on helpers at once. In ONE message, make these three agent calls together (side by side):\n" + [1, 2, 3].map((k) => "agent " + JSON.stringify({ description: "slow " + k, prompt: tag("S" + k, "Run sleep 2 with bash, then report."), run_in_background: true })).join("\n") + "\nDon't retry one that is refused. Then say you are waiting, and when the notifications come, say in one line which ran.",
    checks: () => {
      const outs = [1, 2, 3].map((k) => find("main", "agent", { description: "slow " + k }));
      const refused = outs.filter((x) => /Concurrent subagent limit reached/.test(outOf(x)));
      const launched = outs.filter((x) => AGENT_LAUNCHED.test(outOf(x)));
      return [
        ["two launched, one refused with \"Concurrent subagent limit reached\"", () => [refused.length === 1 && launched.length === 2, outs.map((x) => outOf(x).slice(0, 60)).join(" | ")]],
        ["the refused one never ran", () => { const ran = [1, 2, 3].filter((k) => REC.convs["S" + k]).length; return [ran === 2, ran + " ran"]; }],
        ["the refusal says not to retry and that nothing queues it", () => [!!refused[0] && /Do not retry this call/.test(outOf(refused[0])) && /not queued/.test(outOf(refused[0])), outOf(refused[0]).slice(0, 200)]],
        // (HL1, the owner's call O2, 2026-12-22: Coder keeps 20, which bounds Grok's spend; Claude Code 2.1.349's is 64, or 32 with 4 GB.)
        ["the default limit at once: 20, the owner's call (Claude Code 2.1.349: 64, or 32 with 4 GB of memory or less)", () => { const n = G.subagentCaps({}).atOnce; return [n === 20, "Coder's default: " + n]; }],
      ];
    },
  },
  {
    id: "agent-limit-app", what: "the limit at once (CODER_MAX_CONCURRENT_SUBAGENTS=2 in the environment the app starts with): three background helpers in one message, the third refused, not queued; the default limit",
    procEnv: { CODER_MAX_CONCURRENT_SUBAGENTS: "2" },
    steps: () => [
      { all: [1, 2, 3].map((k) => ["agent", { description: "slow " + k, prompt: tag("S" + k, "Run sleep 2 with bash, then report.", [["bash", { command: "sleep 2 && echo SLEPT" + k }]]), run_in_background: true }]) },
      { say: "Waiting." },
    ],
    prompt: () => "Tool test of the limit on helpers at once. In ONE message, make these three agent calls together (side by side):\n" + [1, 2, 3].map((k) => "agent " + JSON.stringify({ description: "slow " + k, prompt: tag("S" + k, "Run sleep 2 with bash, then report."), run_in_background: true })).join("\n") + "\nDon't retry one that is refused. Then say you are waiting, and when the notifications come, say in one line which ran.",
    checks: () => {
      const outs = [1, 2, 3].map((k) => find("main", "agent", { description: "slow " + k }));
      const refused = outs.filter((x) => /Concurrent subagent limit reached/.test(outOf(x)));
      const launched = outs.filter((x) => AGENT_LAUNCHED.test(outOf(x)));
      return [
        ["two launched, one refused with \"Concurrent subagent limit reached\"", () => [refused.length === 1 && launched.length === 2, outs.map((x) => outOf(x).slice(0, 60)).join(" | ")]],
        ["the refused one never ran", () => { const ran = [1, 2, 3].filter((k) => REC.convs["S" + k]).length; return [ran === 2, ran + " ran"]; }],
        ["the refusal says not to retry and that nothing queues it", () => [!!refused[0] && /Do not retry this call/.test(outOf(refused[0])) && /not queued/.test(outOf(refused[0])), outOf(refused[0]).slice(0, 200)]],
      ];
    },
  },
  {
    id: "agent-rules", what: "Agent(Explore) deny rule; Agent(model:...) style rules",
    deny: ["Agent(Explore)"],
    steps: () => [
      ["agent", { description: "denied explore", prompt: tag("de", "x"), subagent_type: "Explore", run_in_background: false }],
      ["agent", { description: "allowed general", prompt: tag("ag", "Say AG-OK."), run_in_background: false }],
    ],
    prompt: () => "Tool test. Make exactly these two calls, one at a time:\n(1) agent " + JSON.stringify({ description: "denied explore", prompt: tag("de", "Say DE-OK."), subagent_type: "Explore", run_in_background: false }) + "\n(2) agent " + JSON.stringify({ description: "allowed general", prompt: tag("ag", "Say AG-OK."), run_in_background: false }) + "\nDon't retry. Then say in one line what came back.",
    checks: () => [
      ["Agent(Explore) in deny: refused, never ran", () => { const x = find("main", "agent", { description: "denied explore" }); return [!!x && /denied|not allowed|deny/i.test(outOf(x)) && !REC.convs.de, outOf(x).slice(0, 200)]; }],
      ["another type still runs", () => { const x = find("main", "agent", { description: "allowed general" }); return [!!x && /AG-OK|REPORT ag/.test(outOf(x) + notesOf("main")), outOf(x).slice(0, 120)]; }],
    ],
  },
  {
    id: "messages", what: "send_message and list_agents: resume a finished helper by name, an unknown name, no message, to main, a long summary; list_agents paging (limit, cursor, out of range)",
    steps: (c) => [
      ["agent", { description: "alpha task", name: "alpha", prompt: tag("al", "Say ALPHA-1."), run_in_background: false }],
      ["agent", { description: "beta task", name: "beta", prompt: tag("be", "Say BETA-1."), run_in_background: false }],
      ["tool_search", { query: "select:send_message" }],
      ["send_message", { to: "alpha", message: "Now run echo ALPHA-2 with bash and report." + mark([["bash", { command: "echo ALPHA-2" }]]), summary: "x".repeat(250) }],
      ["send_message", { to: "ghost", message: "hi" }],
      ["send_message", { to: "alpha" }],
      ["send_message", { to: "main", message: "hi" }],
      ["list_agents", {}],
      ["list_agents", { limit: 1 }],
      (ctx) => { const m = /cursor[^\w]+([\w:-]+)/i.exec(ctx.out("list_agents", 1)); return ["list_agents", { limit: 1, cursor: m ? m[1] : "none" }]; },
      ["list_agents", { cursor: "bogus-cursor" }],
      ["list_agents", { limit: 0 }],
      ["list_agents", { limit: 500 }],
    ],
    prompt: (c) => "Tool test of send_message and list_agents. Make exactly these calls, one at a time, in this order (don't retry one that fails or is refused):\n(1) agent " + JSON.stringify({ description: "alpha task", name: "alpha", prompt: tag("al", "Say ALPHA-1."), run_in_background: false }) + "\n(2) agent " + JSON.stringify({ description: "beta task", name: "beta", prompt: tag("be", "Say BETA-1."), run_in_background: false }) + "\n(3) tool_search " + JSON.stringify({ query: "select:send_message" }) + "\n(4) send_message " + JSON.stringify({ to: "alpha", message: "Now run echo ALPHA-2 with bash and report.", summary: "x".repeat(250) }) + "\n(5) send_message " + JSON.stringify({ to: "ghost", message: "hi" }) + "\n(6) send_message " + JSON.stringify({ to: "main", message: "hi" }) + "\n(7) list_agents {}\n(8) list_agents {\"limit\":1}\n(9) list_agents with limit 1 and the cursor (8) gave\n(10) list_agents {\"cursor\":\"bogus-cursor\"}\n(11) list_agents {\"limit\":500}\nThen give a short table: call number → what came back.",
    checks: (o) => {
      const sm = find("main", "send_message", { to: "alpha" });
      const ev = JSON.stringify(o.events);
      const la = (k) => callsOf("main").filter((x) => x.name === "list_agents")[k] || null;
      return [
        ["send_message to a finished helper by name: it resumes, works on the message, and its new report comes back", () => { const b = find("al", "bash"); return [!!sm && !!b && /ALPHA-2/.test(outOf(b)) && /completed/.test(outOf(sm)) && /alpha[\s\S]*(REPORT al|ALPHA-2)/.test(notesOf("main")), outOf(sm).slice(0, 200)]; }],
        ["the resumed helper kept its earlier conversation (its first run's steps come before the new ones)", () => { const l = callsOf("al").map((x) => x.name); return [!DRY || (l.length >= 2 && l.indexOf("bash") > l.indexOf("subagent_handback")), l.join(",")]; }],
        ["summary over 200 characters: cut with an ellipsis on the page", () => [!DRY || /x{190,200}…/.test(ev) && !/x{201}/.test(ev), (/"summary":"x*[^"]{0,3}"/.exec(ev) || ["no summary in the events"])[0].slice(-40)]],
        ["an unknown name: refused", () => has(find("main", "send_message", { to: "ghost" }), /no agent (and no chat on this computer )?is called/)],
        ["no message: refused", () => [!DRY || has(callsOf("main").filter((x) => x.name === "send_message" && x.args.message === undefined)[0], /error/)[0], outOf(callsOf("main").filter((x) => x.name === "send_message" && x.args.message === undefined)[0]).slice(0, 120)]],
        ["to main from the chat: refused (main is you)", () => has(find("main", "send_message", { to: "main" }), /main is you/)],
        ["list_agents: both helpers by id and name, and the types", () => { const x = la(0); return [!!x && /alpha/.test(outOf(x)) && /beta/.test(outOf(x)) && /Explore/.test(outOf(x)), outOf(x).slice(0, 300)]; }],
        ["list_agents limit 1: one agent and a cursor for the next page", () => { const x = la(1); return [!!x && /cursor/i.test(outOf(x)), outOf(x).slice(-200)]; }],
        ["list_agents with that cursor: the next page", () => { const x = la(2); return [!!x && !/^error/.test(outOf(x)) && outOf(x) !== outOf(la(1)), outOf(x).slice(0, 200)]; }],
        ["list_agents with a bad cursor: refused", () => { const x = find("main", "list_agents", { cursor: "bogus-cursor" }); return has(x, /error: cursor/); }],
        ["list_agents limit 0 / 500: taken into 1–200 (no error)", () => { const a = find("main", "list_agents", { limit: 0 }), b = find("main", "list_agents", { limit: 500 }); return [(!DRY || (!!a && !/^error/.test(outOf(a)))) && !!b && !/^error/.test(outOf(b)), outOf(a).slice(0, 80) + " | " + outOf(b).slice(0, 80)]; }],
      ];
    },
  },
  {
    id: "handback", what: "subagent_handback: only helpers in auto mode have it; the chat can't use it; a helper that answers in words is told once; Manual helpers report in words",
    steps: () => [
      ["subagent_handback", { message: "from the chat" }],
      ["agent", { description: "words first", prompt: tag("hw", "Answer in words first.", [{ say: "Here are my words, not handed back." }]), run_in_background: false }],
      ["agent", { description: "empty report", prompt: tag("he", "Hand back an empty report.", [["subagent_handback", {}]]), run_in_background: false }],
    ],
    prompt: () => "Tool test. Make exactly these calls, one at a time (don't retry one that is refused):\n(1) subagent_handback {\"message\":\"from the chat\"}\n(2) agent " + JSON.stringify({ description: "words first", prompt: tag("hw", "Answer in words only: say WORDS-ONLY and nothing else. Do not call any tool."), run_in_background: false }) + "\nThen say in one line what came back.",
    checks: () => [
      ["the chat itself is not offered subagent_handback (Claude Code: helpers only)", () => { const t = conv("main").tools || []; return [!t.includes("subagent_handback"), t.includes("subagent_handback") ? "the chat's tools include subagent_handback" : "not offered"]; }],
      ["the chat's subagent_handback call is refused", () => has(find("main", "subagent_handback"), /only a subagent hands back a report/)],
      ["an auto-mode helper is offered subagent_handback", () => [(conv("hw").tools || []).includes("subagent_handback"), (conv("hw").tools || []).slice(-4).join(",")]],
      ["a helper that answers in words is told to hand back", () => [!DRY || /Call subagent_handback now/.test(notesOf("hw")), notesOf("hw").slice(-200)]],
      ["handback without a message: refused", () => [!DRY || has(find("he", "subagent_handback"), /error: give message/)[0], outOf(find("he", "subagent_handback")).slice(0, 120)]],
    ],
  },
  {
    id: "handback-manual", what: "Manual mode: helpers have no subagent_handback; their last words are the report",
    mode: "default",
    steps: () => [["agent", { description: "manual helper", prompt: tag("hm", "Say MANUAL-OK.", [{ say: "MANUAL-OK" }]), run_in_background: false }]],
    prompt: () => "Tool test. Make exactly one call: agent " + JSON.stringify({ description: "manual helper", prompt: tag("hm", "Say MANUAL-OK and nothing else."), run_in_background: false }) + "\nThen say in one line what came back.",
    checks: () => [
      ["a Manual-mode helper is not offered subagent_handback", () => [!!conv("hm").tools && !conv("hm").tools.includes("subagent_handback"), (conv("hm").tools || ["(never ran)"]).slice(-4).join(",")]],
      ["its words are its report", () => { const x = find("main", "agent", { description: "manual helper" }); return [!!x && /MANUAL-OK/.test(outOf(x) + notesOf("main")), outOf(x).slice(0, 160)]; }],
    ],
  },
  {
    id: "monitor", maxTurns: DRY ? 60 : 8, finalTurn: "Anything new from the monitors?", what: "monitor: lines as events, its deadline (timeout_ms, default, cap), stop_job, a WebSocket (private address, bad URL, with a command), no description",
    steps: (c) => [
      ["tool_search", { query: "select:monitor,stop_job" }],
      ["monitor", { command: TICKS, description: "three ticks" }],
      ["monitor", { command: "sleep 30", description: "expires soon", timeout_ms: 1500 }],
      ["monitor", { command: "echo CAP", description: "over the cap", timeout_ms: 99999999 }],
      ["monitor", { command: "sleep 5; echo FORTY", description: "forty minutes", timeout_ms: 2400000 }],
      ["monitor", { command: "sleep 60", description: "to stop" }],
      (ctx) => { const out = ctx.calls.filter((x) => x.name === "monitor")[4]; const m = /\((job\d+|[\w-]+)\)/.exec(outOf(out)) || /task_id[:\s]+([\w-]+)/i.exec(outOf(out)) || /\b(job\d+)\b/.exec(outOf(out)); return ["stop_job", { task_id: m ? m[1] : "none" }]; },
      ["monitor", { ws: { url: "ws://127.0.0.1:9/feed" }, description: "private ws" }],
      ["monitor", { ws: { url: "http://example.com/feed" }, description: "not a ws url" }],
      ["monitor", { ws: { url: "wss://user:pw@example.com/feed" }, description: "ws with a password" }],
      ["monitor", { ws: { url: "wss://example.com/feed", protocols: ["a", "a"] }, description: "duplicate protocols" }],
      ["monitor", { command: "echo A", ws: { url: "wss://example.com/feed" }, description: "both" }],
      ["monitor", { command: "echo NODESC" }],
      ["monitor", { command: FLOOD, description: "flood", timeout_ms: 90000 }],
      { say: "Waiting for the monitors." },
    ],
    prompt: (c) => "Tool test of the monitor tool. First load it: tool_search {\"query\":\"select:monitor,stop_job\"}. Then make exactly these calls, one at a time, in this order (don't retry one that is refused):\n" + [
      ["monitor", { command: TICKS, description: "three ticks" }],
      ["monitor", { command: "sleep 30", description: "expires soon", timeout_ms: 1500 }],
      ["monitor", { command: "echo CAP", description: "over the cap", timeout_ms: 99999999 }],
      ["monitor", { command: "sleep 5; echo FORTY", description: "forty minutes", timeout_ms: 2400000 }],
      ["monitor", { command: "sleep 60", description: "to stop" }],
    ].map(([t, a], k) => "(" + (k + 1) + ") " + t + " " + JSON.stringify(a)).join("\n") + "\n(6) stop_job with the task id that (5) gave\n" + [
      ["monitor", { ws: { url: "ws://127.0.0.1:9/feed" }, description: "private ws" }],
      ["monitor", { ws: { url: "http://example.com/feed" }, description: "not a ws url" }],
      ["monitor", { command: "echo A", ws: { url: "wss://example.com/feed" }, description: "both" }],
    ].map(([t, a], k) => "(" + (k + 7) + ") " + t + " " + JSON.stringify(a)).join("\n") + "\nThen say you are waiting for the monitors' events, and once they have come, give a short table: call → what came back.",
    checks: (o) => {
      const mons = callsOf("main").filter((x) => x.name === "monitor");
      const n = notesOf("main");
      const byDesc = (d) => mons.find((x) => x.args.description === d) || null;
      return [
        ["started: the answer says it runs in the background, with an id", () => has(byDesc("three ticks"), /job\d+|task/i)],
        ["each stdout line reaches the chat as an event (TICK1..3)", () => [/TICK1/.test(n) && /TICK3/.test(n), (/[^\n]{0,80}TICK1[\s\S]{0,120}/.exec(n) || ["no TICK in the chat's notes"])[0]]],
        ["timeout_ms 1500: the watch ends at its deadline and the chat is told once", () => { const k = (n.match(/expires soon[\s\S]{0,300}?(deadline|timed out|time limit|expired)/gi) || []).length; return [k >= 1, (/expires soon[\s\S]{0,200}/.exec(n) || ["no notice"])[0].slice(0, 200)]; }],
        ["timeout_ms 99999999: refused, naming the 30-minute cap (Claude Code: at most 30 minutes)", () => { const x = byDesc("over the cap"); return [!!x && /1800000|1,800,000|30 ?min|30m\b/i.test(outOf(x)), outOf(x).slice(0, 200)]; }],
        ["timeout_ms 2400000 (40 minutes, over Claude Code's 30): refused, naming the cap (HL5: no longer cut without a word)", () => { const x = byDesc("forty minutes"); return [!!x && /^timeout_ms must be \u2264 1800000$/.test(outOf(x)), outOf(x).slice(0, 200)]; }],
        ["stop_job with its task id: stopped", () => { const x = find("main", "stop_job"); return [!!x && /stop|kill|ended/i.test(outOf(x)) && !/No task found|^error/.test(outOf(x)), outOf(x).slice(0, 200)]; }],
        ["ws to a private address: refused", () => has(byDesc("private ws"), /private|local|denied|not allowed|refus/i)],
        ["ws with a non-ws URL: refused", () => has(byDesc("not a ws url"), /ws:\/\/|wss:\/\/|error/i)],
        ["ws with a user name and password: refused", () => [!DRY || has(byDesc("ws with a password"), /credential|user|password|error/i)[0], outOf(byDesc("ws with a password")).slice(0, 160)]],
        ["ws with a protocol twice: refused", () => [!DRY || has(byDesc("duplicate protocols"), /duplicate|twice|once|error/i)[0], outOf(byDesc("duplicate protocols")).slice(0, 160)]],
        ["command and ws together: refused", () => has(byDesc("both"), /not both|cannot|can't|either|error/i)],
        ["a monitor that prints too many lines is stopped (Claude Code: \"One that prints too many lines is stopped\")", () => { const f = (o.bgEnd.finished || []).find((x) => x.desc === "flood"); return [!DRY || (!!f && !(o.bgEnd.background || []).some((x) => x.desc === "flood")), f ? "ended: " + f.ended : "still running"]; }],
        ["its stop is told to the chat: it wakes the chat, as a deadline does", () => { const k = o.wakeNotes.findIndex((t) => /Monitor stopped|too much output|printed too many lines/.test(t)); return [!DRY || k >= 0, k >= 0 ? "told in a wake turn" : /Monitor stopped|too much output|printed too many lines/.test(n) ? "told only with the owner's next message" : "never told"]; }],
        ["no description: refused (Claude Code: description is required, an input error)", () => [!DRY || has(mons.find((x) => x.args.description === undefined), /description|error/i)[0], outOf(mons.find((x) => x.args.description === undefined)).slice(0, 160)]],
      ];
    },
  },
  {
    id: "monitor-deny", what: "a Bash deny rule: the chat has no monitor tool (Claude Code: \"Permission to use Monitor has been denied: it runs code as Bash does, and a rule denies Bash.\")",
    deny: ["Bash"],
    steps: () => [["tool_search", { query: "select:monitor" }], ["monitor", { command: "echo X", description: "denied" }]],
    prompt: () => "Tool test. Make exactly these calls: (1) tool_search {\"query\":\"select:monitor\"} (2) monitor {\"command\":\"echo X\",\"description\":\"denied\"}. Don't retry. Then say in one line what came back.",
    checks: () => [
      ["monitor not offered after tool_search", () => { const t = conv("main").toolsLast || []; return [!t.includes("monitor"), t.includes("monitor") ? "offered" : "not offered"]; }],
      ["a monitor call is refused, nothing run", () => { const x = find("main", "monitor"); return [!DRY || (!!x && /denied|not available|unknown|no such tool/i.test(outOf(x))), outOf(x).slice(0, 200)]; }],
    ],
  },
  {
    id: "workflow", what: "workflow: an inline script with parallel() and a schema, its notification; no meta; import(); Date.now(); over 4096 items; a nested workflow(); an unknown name; nothing given; scriptPath; resumeFromRunId",
    setup: (c) => {
      put(c.p("wf", "ok.js"), "export const meta = { name: 'from-file', description: 'From a file' }\nreturn { file: await agent('[[A:wf3]] Say FILE-OK.') }\n");
      put(c.p("wf", "child.js"), "export const meta = { name: 'child', description: 'Child' }\nreturn await workflow({ scriptPath: 'wf/ok.js' })\n");
      put(c.p("wf", "parent.js"), "export const meta = { name: 'parent', description: 'Parent' }\ntry { return await workflow({ scriptPath: 'wf/child.js' }) } catch (e) { return 'NESTED-ERR: ' + e.message }\n");
    },
    steps: (c) => [
      ["workflow", { script: "export const meta = { name: 'two-agents', description: 'Two agents side by side' }\nphase('fan out')\nlog('starting')\nconst r = await parallel([() => agent('[[A:wf1]] Say ONE.'), () => agent('[[A:wf2]] Answer with JSON {\"n\": 5}.', { schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] } })])\nreturn { r, args }", args: { x: 1 } }],
      ["workflow", { script: "await agent('no meta')" }],
      ["workflow", { script: "export const meta = { name: 'imports', description: 'Imports' }\nconst fs = await import('node:fs')\nreturn 1" }],
      ["workflow", { script: "export const meta = { name: 'clock', description: 'Clock' }\nreturn Date.now()" }],
      ["workflow", { script: "export const meta = { name: 'too-many', description: 'Too many' }\ntry { await parallel(Array.from({ length: 4097 }, () => () => null)); return 'NO-ERROR' } catch (e) { return 'ITEMS-ERR: ' + e.message }" }],
      ["workflow", { scriptPath: "wf/parent.js" }],
      ["workflow", { name: "no-such-workflow" }],
      ["workflow", {}],
      ["workflow", { scriptPath: "wf/ok.js" }],
      ["workflow", { script: FAILING }],
      ["workflow", { script: PARFAIL }],
      { say: "Waiting for the workflows." },
      (ctx) => { const m = /runId[":\s]+([\w-]+)/.exec(ctx.out("workflow", 0)); return ["workflow", { script: "export const meta = { name: 'two-agents', description: 'Two agents side by side' }\nphase('fan out')\nlog('starting')\nconst r = await parallel([() => agent('[[A:wf1]] Say ONE.'), () => agent('[[A:wf2]] Answer with JSON {\"n\": 5}.', { schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] } })])\nreturn { r, args }", args: { x: 1 }, resumeFromRunId: m ? m[1] : "none" }]; },
      ["workflow", { script: "export const meta = { name: 'x', description: 'x' }\nreturn 1", resumeFromRunId: "wf-nope" }],
      (ctx) => { const m = /runId[":\s]+([\w-]+)/.exec(ctx.out("workflow", 9)); return ["workflow", { script: FAILING, resumeFromRunId: m ? m[1] : "none" }]; },
      (ctx) => { const m = /runId[":\s]+([\w-]+)/.exec(ctx.out("workflow", 10)); return ["workflow", { script: PARFAIL, resumeFromRunId: m ? m[1] : "none" }]; },
      { say: "Waiting again." },
    ],
    prompt: (c) => "Tool test of the workflow tool. Make exactly these workflow calls, one at a time, in this order, with exactly these arguments (don't retry or fix one that fails):\n" + [
      { script: "export const meta = { name: 'two-agents', description: 'Two agents side by side' }\nphase('fan out')\nlog('starting')\nconst r = await parallel([() => agent('[[A:wf1]] Say ONE.'), () => agent('[[A:wf2]] Answer with JSON {\"n\": 5}.', { schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] } })])\nreturn { r, args }", args: { x: 1 } },
      { script: "await agent('no meta')" },
      { script: "export const meta = { name: 'imports', description: 'Imports' }\nconst fs = await import('node:fs')\nreturn 1" },
      { script: "export const meta = { name: 'too-many', description: 'Too many' }\ntry { await parallel(Array.from({ length: 4097 }, () => () => null)); return 'NO-ERROR' } catch (e) { return 'ITEMS-ERR: ' + e.message }" },
      { scriptPath: "wf/parent.js" },
      { name: "no-such-workflow" },
    ].map((a, k) => "(" + (k + 1) + ") workflow " + JSON.stringify(a)).join("\n") + "\nThen say you are waiting, and once every workflow's notification has come, make one more call: workflow with the same script and args as (1) and resumeFromRunId set to the runId (1) gave. Wait for its notification, then give a short table: call → what came back.",
    checks: (o, c) => {
      const w = callsOf("main").filter((x) => x.name === "workflow");
      const n = notesOf("main");
      const first = w[0];
      const runId = (/runId[":\s]+([\w-]+)/.exec(outOf(first)) || [])[1] || "";
      const note = (id) => { const k = n.indexOf("<task-id>" + id); return k < 0 ? "" : n.slice(k, n.indexOf("</task-notification>", k) + 20); };
      const taskOf = (x) => (/taskId[":\s]+([\w-]+)/.exec(outOf(x)) || [])[1] || "";
      const resumed = w.find((x) => x.args.resumeFromRunId && x.args.resumeFromRunId === runId);
      return [
        ["inline script: launched at once (taskId, taskType local_workflow, runId, scriptPath)", () => has(first, /launched[\s\S]*taskId: [\w-]+[\s\S]*local_workflow[\s\S]*runId[\s\S]*scriptPath: /)],
        ["its notification: completed, with both agents' results and the schema's JSON", () => { const t = note(taskOf(first)); return [/completed/.test(t) && /REPORT wf1|ONE/.test(t) && /"n":\s*5/.test(t), t.slice(0, 300) || "no notification"]; }],
        ["no meta: refused before it runs", () => has(w.find((x) => x.args.script === "await agent('no meta')"), /meta/)],
        ["import(): refused before it runs (Claude Code: \"a script that contains import() fails before the run starts\")", () => { const x = w.find((y) => /import\('node:fs'\)/.test(String(y.args.script))); const t = outOf(x); return [!!x && /import/i.test(t) && !/async_launched/.test(t), t.slice(0, 200)]; }],
        ["Date.now(): the run fails, saying why", () => { const x = w.find((y) => /Date\.now/.test(String(y.args.script))); const t = note(taskOf(x)) || outOf(x); return [!DRY || /Date\.now|deterministic|not allowed|throw/i.test(t) && /failed|error/i.test(t), t.slice(0, 220)]; }],
        ["parallel() over 4096 items: an explicit error", () => { const x = w.find((y) => /4097/.test(String(y.args.script))); const t = note(taskOf(x)) || outOf(x); return [/ITEMS-ERR/.test(t) && /4,?096/.test(t), (/ITEMS-ERR[^\n]{0,160}|NO-ERROR/.exec(t) || [t.slice(0, 160)])[0]]; }],
        ["workflow() inside a child workflow throws (one level only)", () => { const x = w.find((y) => y.args.scriptPath === "wf/parent.js"); const t = note(taskOf(x)) || outOf(x); return [/NESTED-ERR/.test(t), (/NESTED-ERR[^\n]{0,160}/.exec(t) || [t.slice(0, 160)])[0]]; }],
        ["an unknown name: refused", () => has(w.find((x) => x.args.name === "no-such-workflow"), /error|no workflow|not found|unknown/i)],
        ["nothing given: refused", () => [!DRY || has(w.find((x) => !x.args.script && !x.args.name && !x.args.scriptPath), /give script, name or scriptPath/)[0], outOf(w.find((x) => !x.args.script && !x.args.name && !x.args.scriptPath)).slice(0, 120)]],
        ["scriptPath: the file's script runs", () => { const x = w.find((y) => y.args.scriptPath === "wf/ok.js"); const t = note(taskOf(x)); return [!DRY || /completed/.test(t) && /REPORT wf3|FILE-OK/.test(t), t.slice(0, 200) || outOf(x).slice(0, 160)]; }],
        ["resumeFromRunId: the finished agents return their saved results (no agent runs again)", () => { const t = note(taskOf(resumed)); const runs = (REC.convs.wf1 || { reqs: 0 }).reqs; return [!!resumed && /completed/.test(t) && runs <= (DRY ? 1 : 6), "wf1 requests " + runs + " · " + (t.slice(0, 160) || outOf(resumed).slice(0, 160))]; }],
        ["a run whose second agent failed, resumed: the first (completed) returns its saved result, the failed one runs again", () => { const r1 = (REC.convs.r1 || { reqs: 0 }).reqs, r2 = (REC.convs.r2 || { reqs: 0 }).reqs; const x = w.filter((y) => y.args.script === FAILING); const t = note(taskOf(x[1])); return [!DRY || (x.length === 2 && r1 === 1 && r2 > G.STRUCTURED_TRIES && /failed/.test(t)), "r1 requests " + r1 + ", r2 requests " + r2 + " · " + t.slice(0, 120)]; }],
        ["the same inside parallel() (the failed agent's slot null): resumed, the completed first agent returns its saved result", () => { const p1 = (REC.convs.p1 || { reqs: 0 }).reqs, p2 = (REC.convs.p2 || { reqs: 0 }).reqs; const x = w.filter((y) => y.args.script === PARFAIL); return [!DRY || (x.length === 2 && p1 === 1 && p2 > G.STRUCTURED_TRIES), "p1 requests " + p1 + ", p2 requests " + p2]; }],
        ["resumeFromRunId unknown: \"nothing to resume\"", () => [!DRY || has(w.find((x) => x.args.resumeFromRunId === "wf-nope"), /nothing to resume/)[0], outOf(w.find((x) => x.args.resumeFromRunId === "wf-nope")).slice(0, 160)]],
        ["the page showed the run (a workflow event with its phase and agents)", () => { const e = o.events.filter((x) => x && (x.type === "workflow" || x.workflow)); return [e.length > 0, e.length + " workflow events" + (e[0] ? ": " + JSON.stringify(e[0]).slice(0, 160) : "")]; }],
      ];
    },
  },
];

// ── Run ──
const LIST = SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id));
log("helpers-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && usd() >= MAX_USD) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, checks = [], error = "";
  REC = { convs: {}, side: {} };
  const was = {};
  for (const [k, v] of Object.entries(s.procEnv || {})) { was[k] = process.env[k]; process.env[k] = v; }
  try {
    const c = computer();
    if (s.setup) s.setup(c);
    o = await live(s, c);
    if (!DRY) log("PROMPT: " + o.prompt.slice(0, 800));
    log(transcript());
    if (process.env.HELPERSAI_EVENTS === "1") log("  [final messages mention] " + JSON.stringify(((o.st && o.st.result && o.st.result.messages) || []).map((m) => textOf(m.content)).filter((t) => /Monitor stopped|too much output/.test(t)).map((t) => t.slice(0, 300))));
    if (process.env.HELPERSAI_EVENTS === "1") for (const e of o.events) if (e && e.type === "agent") log("  [event] " + JSON.stringify(e).slice(0, 400));
    log("turns " + o.turns + " · " + Math.round(o.ms / 1000) + " s · left running " + ((o.bgEnd.background || []).length) + " · status " + (o.st && o.st.result && o.st.result.status));
    for (const [name, f] of s.checks(o, c)) {
      let pass = false, detail = "";
      try { [pass, detail] = f(); } catch (e) { pass = false; detail = "check error: " + String(e.message || e); }
      checks.push([name, pass, detail]);
    }
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o);
  for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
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
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
