// LSP, UNDO, STOP_JOB AND MEMORY AT THEIR FULL PARAMETERS AND LIMITS (2026-12-22; tool group 10 of the test program, "Files and
// code (other)"). What differs from Claude Code (LSP, TaskStop, /rewind's checkpoints, auto memory) is recorded as a finding FC… in
// docs/tool-by-tool.md, section 17; nothing was fixed in this pass.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its agent
// loop, each scenario in a fresh temp folder with its own home. Two ways to run:
//   CODEAI_DRY=1   no AI call: a scripted model makes each call exactly as written (free; `npm test` through
//                  code-limits-1222.test.mjs, and the test buttons' suite "code-dry")
//   otherwise      real Grok 4.7 at effort Low, told in words to make the same calls (PAID; suite "code-ai", the owner's approval
//                  each time), only the scenarios marked `live`, in CODEAI_ONLY's order. Model calls are shaped as the Worker shapes them; XAI_API_KEY is
//                  read once, taken out of this process's environment and never printed.
// THE HARD STOP: past CODEAI_MAX_USD (default 1.2) no further model call goes out (the one that would is refused), the turn under way
// is stopped and no scenario starts. RESERVE is kept back for calls already in flight.
// CODEAI_ONLY: scenario ids. CODEAI_OUT: where the log and results-<set>.json go. CODEAI_SERVERS: a folder whose real
// typescript-language-server and pyright-langserver are put on the PATH for the scenario "realls" (skipped without it).
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, readdirSync, existsSync, realpathSync, rmSync, symlinkSync, linkSync, chmodSync, statSync, copyFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { passOn } from "./live-answer.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";

const { makeMemory, memoryDir, projectBase } = createRequire(import.meta.url)("../desktop/memory.js");
const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.CODEAI_DRY === "1";
const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const SET = (WIN ? "windows" : MAC ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.CODEAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
// (A smaller budget for one press: "max=0.6" among the scenarios. It only lowers CODEAI_MAX_USD.)
const LOWER = ONLY.filter((x) => /^max=\d/.test(x)).map((x) => Number(x.slice(4)));
for (let i = ONLY.length - 1; i >= 0; i--) if (/^max=/.test(ONLY[i])) ONLY.splice(i, 1);
const MAX_USD = Math.min(Number(process.env.CODEAI_MAX_USD || 1.2), ...LOWER), RESERVE = 0.08;
const OUT = process.env.CODEAI_OUT || join(tmpdir(), "code-ai");
const QUIET = process.env.CODEAI_QUIET === "1";
const SERVERS = process.env.CODEAI_SERVERS || "";
const HERE = dirname(fileURLToPath(import.meta.url));
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "code-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── What the model was sent: every call and its answer, the tools offered, the notes ──
const parse = (s) => { try { return JSON.parse(s); } catch { return { _raw: String(s) }; } };
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x && (x.text || x.content)) || "").join("\n") : "");
const CALLS = new Map(); // id → { id, name, args, out, conv, seq }
let SEQ = 0, NOTES = [], OFFERED = [], CONTEXTS = [];
const SUB_MARK = "You are an agent for Coder";
function record(req) {
  const msgs = req.messages || [], sys = msgs.filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n") + String(req.system || "");
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(msgs))) return "checker";
  if (!(req.tools || []).length) return "side";
  const conv = sys.includes(SUB_MARK) || msgs.some((m) => m.role === "user" && /^\[\[HELPER\]\]/.test(textOf(m.content))) ? "helper" : "main";
  let deferred = "";
  for (const m of msgs) {
    if (m.role === "assistant") for (const c of m.tool_calls || []) { if (!CALLS.has(c.id)) CALLS.set(c.id, { id: c.id, name: c.function.name, args: parse(c.function.arguments), out: null, conv, seq: ++SEQ }); }
    else if (m.role === "tool") { const x = CALLS.get(m.tool_call_id); if (x && x.out === null) x.out = textOf(m.content); }
    else if (m.role === "user") { const t = textOf(m.content); if (/deferred tools/i.test(t)) deferred += t; if (conv === "main" && !NOTES.includes(t)) NOTES.push(t); }
  }
  const names = (req.tools || []).map((t) => (t.function ? t.function.name : t.name));
  if (conv === "main") { OFFERED = [...names, ...["lsp", "stop_job", "undo_last_job", "memory"].filter((n) => new RegExp("(^|[^a-z_])" + n + "([^a-z_]|$)").test(deferred))]; CONTEXTS.push(sys + "\n" + msgs.filter((m) => m.role === "user").map((m) => textOf(m.content)).join("\n")); }
  return conv;
}

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
let BUDGET = false;
const usd = () => usage.ticks / 1e10;
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("code-ai-live/" + SET);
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
  if (BUDGET || usd() >= MAX_USD - RESERVE) { BUDGET = true; return new Response(JSON.stringify({ error: { message: "the test's budget is spent" } }), { status: 402, headers: { "content-type": "application/json" } }); }
  const bodyText = String(opts.body);
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
    const u = usageOf(text);
    if (u) { usage.input += Number(u.input_tokens) || 0; usage.output += Number(u.output_tokens) || 0; usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0; usage.ticks += Number(u.cost_in_usd_ticks) || 0; }
    if (usd() >= MAX_USD - RESERVE) BUDGET = true;
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder (its cost is not in the total)" : ""));
  });
}
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: workerLike });
// The scripted model: a message carries its script as @@S1@@; the step played is the number of the model's own messages since it.
// A step is [name, args], { par: [[name, args], …] } (one round), { say }, { wait: ms } or a function of the outputs so far.
const SCRIPTS = new Map();
let scriptNo = 0, callNo = 0;
const mark = (steps) => { const k = "S" + (++scriptNo); SCRIPTS.set(k, steps); return "@@" + k + "@@"; };
const drySend = async (req) => {
  const conv = record(req), msgs = req.messages || [];
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (conv === "checker") return say('{"decision":"allow"}');
  if (conv === "side") return say("ok");
  let at = -1, key = "";
  msgs.forEach((m, i) => { if (m.role !== "user") return; const k = /@@(S\d+)@@/.exec(textOf(m.content)); if (k) { at = i; key = k[1]; } });
  const steps = SCRIPTS.get(key) || [];
  let step = steps[at < 0 ? 0 : msgs.slice(at + 1).filter((m) => m.role === "assistant").length];
  if (typeof step === "function") step = await step();
  if (step && step.wait) { await sleep(step.wait); step = null; }
  if (!step) { const tools = (req.tools || []).map((t) => (t.function ? t.function.name : t.name)); step = tools.includes("subagent_handback") && conv === "helper" ? ["subagent_handback", { message: "HELPER DONE" }] : { say: "ok (dry run)" }; }
  if (step.say !== undefined) return say(step.say);
  const list = step.par || [step];
  return { message: { role: "assistant", content: "", tool_calls: list.map(([name, args]) => ({ id: "d" + (++callNo), type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } })) }, usage: { in: 1, out: 1 } };
};
const send = DRY ? drySend : async (req) => { record(req); return realSend(req); };

// ── A person's computer in a temp folder ──
const slash = (p) => String(p).replaceAll("\\", "/");
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
function computer() {
  const top = realpathSync.native(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "codeai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^CLAUDE|^NODE_TEST/i.test(k)) e[k] = v;
  e.HOME = c.home; if (WIN) e.USERPROFILE = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}
/** The fake language server's plugin, installed and on: one server per habit, each for its own file extension. */
function lspPlugin(c, more = {}) {
  const root = join(c.home, ".coder", "plugins", "cache", "acme", "fake-lsp", "1.0.0");
  mkdirSync(root, { recursive: true });
  copyFileSync(join(HERE, "fixtures", "code-ai", "fake-server.mjs"), join(root, "fake-server.mjs"));
  const S = (ext, mode, x = {}) => ({ command: process.execPath, args: ["${CLAUDE_PLUGIN_ROOT}/fake-server.mjs"], extensionToLanguage: { [ext]: "fake" }, env: { FAKE_MODE: mode, FAKE_LOG: join(c.top, "ls-" + (mode || "ok") + ".log"), FAKE_FLAG: join(c.top, "once.flag"), ...(x.env || {}) }, ...Object.fromEntries(Object.entries(x).filter(([k]) => k !== "env")) });
  const servers = { ok: S(".fk", ""), crash: S(".crash", "crash"), once: S(".once", "once"), hang: S(".hang", "hang", { requestTimeout: 1500 }), silent: S(".silent", "silent", { requestTimeout: 2000 }), silentcap: S(".silentcap", "silent", { startupTimeout: 1200 }), bye: S(".bye", "bye", { requestTimeout: 2000 }), die: S(".die", "die"), noisy: S(".noisy", "noisy"), modified: S(".mod", "modified"), error: S(".err", "error"), big: S(".big", "big"), slow: S(".slow", "slow"), gone: { command: "no-such-language-server", extensionToLanguage: { ".gone": "gone" } }, twoa: { command: "no-such-language-server", extensionToLanguage: { ".two": "two" } }, twob: S(".two", ""), upper: { ...S(".R", ""), extensionToLanguage: { ".R": "rlang" } }, quiet: { ...S(".quiet", ""), diagnostics: false }, ...more };
  put(join(root, ".lsp.json"), JSON.stringify(servers));
  const id = "fake-lsp@acme";
  put(join(c.home, ".coder", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { [id]: [{ scope: "user", installPath: root, version: "1.0.0" }] } }));
  const sf = join(c.home, ".coder", "settings.json");
  put(sf, JSON.stringify({ ...(existsSync(sf) ? JSON.parse(readFileSync(sf, "utf8")) : {}), enabledPlugins: { [id]: true } }));
  return root;
}
const lsLog = (c, mode = "ok") => read(join(c.top, "ls-" + mode + ".log")) || "";

// ── One scenario's hands ──
const CHECKS = [];
const outOf = (x) => String((x && x.out) || "");
const is = (text) => (x) => [!!x && outOf(x) === text, outOf(x).slice(0, 260)];
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 260)];
const lacks = (re) => (x) => [!!x && x.out !== null && !re.test(outOf(x)), outOf(x).slice(0, 260)];
const every = (...fs) => (x) => { const r = fs.map((f) => f(x)); return [r.every((y) => y[0]), (r.find((y) => !y[0]) || r[0])[1]]; };
const refused = (re) => (x) => [!!x && /InputValidationError/.test(outOf(x)) && (!re || re.test(outOf(x))), outOf(x).slice(0, 260)];
/** Are two calls' inputs the same? (Coder's own name for a file's path is `path`; a description Grok adds changes nothing.) */
const sameArgs = (a, b) => { const f = (x) => { const y = { ...x }; if (y.file_path !== undefined) { y.path = y.file_path; delete y.file_path; } delete y.description; return JSON.stringify(Object.entries(y).sort(([p], [q]) => (p < q ? -1 : 1))); }; return f(a || {}) === f(b || {}); };
/** A step: the call, the check's name, what must come back, and how the live prompt says an argument known only then. */
const st = (tool, args, name, want, words) => ({ tool, args, name, want, words });
async function hands(s, c) {
  const env = envFor(c, typeof s.env === "function" ? s.env(c) : s.env || {});
  const newRunner = (more = {}) => RUN.makeLocalRunner({ folder: c.proj, home: c.home, send, env: { ...env, ...more }, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const t = { c, runner: await newRunner(), project: "local-codeai-" + Math.random().toString(16).slice(2, 10), messages: [], cards: [], ev: [], page: {}, prefs: {}, rules: {}, mode: s.mode || "auto", runners: [] };
  t.runners.push(t.runner);
  t.newRunner = async (more) => { t.runner = await newRunner(more); t.runners.push(t.runner); return t.runner; };
  t.api = async (method, path, body) => (await t.runner.call(method, path.includes("?") || method === "POST" ? path : path + "?project=" + t.project, method === "POST" ? { project: t.project, ...body } : undefined));
  // (Once the budget stopped the scenario midway, what is looked at next says nothing: left out, and the scenario marked `cut`.)
  t.check = (name, pass, detail = "") => { if (BUDGET) return; CHECKS.push([name, !!pass, String(detail ?? "")]); };
  t.background = async () => ((await t.api("GET", "/bgstate")).body || {}).background || [];
  /** One message from the person: the steps made in order; each step's check read from its answer. */
  t.turn = async (steps, o = {}) => {
    const flat = steps.flatMap((x) => (x.par ? x.par : x.tool ? [x] : []));
    const seq0 = SEQ, notes0 = NOTES.length, mine = [];
    const outs = () => [...CALLS.values()].filter((x) => x.seq > seq0 && x.conv === "main").sort((a, b) => a.seq - b.seq);
    const argsOf = (x) => { const a = typeof x.args === "function" ? x.args(outs()) : x.args; mine.push(a); return [x.tool, a]; };
    const script = steps.map((x) => (x.par ? () => ({ par: x.par.map(argsOf) }) : x.tool ? () => argsOf(x) : x));
    const lines = flat.map((x, k) => "(" + (k + 1) + ") " + x.tool + " " + (typeof x.args === "function" ? x.words : JSON.stringify(x.args)));
    const text = (o.say ? o.say + " " : "") + (DRY ? "Tool test " + mark(script) : o.prompt || "Tool test. Make exactly these tool calls, in this order, with exactly these arguments (no others; use tool_search only to load one; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen say in one line that you are done.");
    const t0 = Date.now(), limit = o.waitMs || (DRY ? 90_000 : 240_000);
    const body = { text, messages: o.fresh ? [] : t.messages, mode: o.mode || t.mode, allowBypass: true, effort: "low", prefs: { ...t.prefs, ...(o.prefs || {}) }, rules: { allow: [], deny: [], ...t.rules, ...(o.rules || {}), toolsPage: { ...startingChoices(), ...t.page, ...(o.page || {}) }, ...(s.trust ? { trust: true } : {}) } };
    const res = await t.api("POST", "/turn", o.wake ? { ...body, wake: true, text: "" } : body);
    if (res.status !== 200) throw new Error("turn refused: " + JSON.stringify(res.body).slice(0, 300));
    let state = null, stopped = false; const answered = new Set(), cards = [];
    while (Date.now() - t0 < limit) {
      state = (await t.api("GET", "/state?project=" + t.project + "&since=0")).body;
      if (state && state.result) break;
      const ask = state && state.asking, pid = ask ? (typeof ask === "string" ? ask : ask.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); const e = (state.events || []).filter((x) => x.type === "permission").pop() || {}; cards.push(JSON.stringify({ ...(typeof ask === "object" ? ask : {}), ...e }).slice(0, 900)); await t.api("POST", "/answer", { choice: o.answer || "no", pid }); }
      if (o.stopAfter && !stopped && Date.now() - t0 > o.stopAfter) { stopped = true; t.stoppedAt = Date.now(); await t.api("POST", "/stop", {}); }
      if (BUDGET && !stopped) { stopped = true; await t.api("POST", "/stop", {}); }
      await sleep(100);
    }
    const timedOut = !(state && state.result);
    if (timedOut) { await t.api("POST", "/stop", {}).catch(() => null); for (let i = 0; i < 100; i++) { state = (await t.api("GET", "/state?project=" + t.project + "&since=0")).body; if (state && state.result) break; await sleep(100); } }
    if (state && state.result && Array.isArray(state.result.messages)) t.messages = state.result.messages;
    const ev = (state && state.events) || [];
    t.ev.push(...ev); t.cards.push(...cards);
    // (The last calls of a turn that ended there, a card answered No: the model is never sent them back, the saved conversation has them.)
    for (const m of t.messages) if (m.role === "assistant") for (const k of m.tool_calls || []) if (!CALLS.has(k.id)) CALLS.set(k.id, { id: k.id, name: k.function.name, args: parse(k.function.arguments), out: null, conv: "main", seq: ++SEQ });
    const made = outs();
    // (An answer the model was never sent, the last call of a stopped turn: read from the saved conversation.)
    for (const x of made) if (x.out === null) { const m = t.messages.find((y) => y.role === "tool" && y.tool_call_id === x.id); const e = ev.find((y) => y.type === "result" && y.id === x.id); if (m) x.out = textOf(m.content); else if (e) x.out = String(e.output ?? ""); }
    const used = new Set();
    const calls = flat.map((x, k) => {
      if (DRY) return made[k] || null;
      let i = made.findIndex((y, j) => !used.has(j) && y.name === x.tool && typeof x.args !== "function" && sameArgs(y.args, x.args));
      if (i < 0) i = made.findIndex((y, j) => !used.has(j) && y.name === x.tool);
      if (i < 0) return null; used.add(i); return made[i];
    });
    for (const x of made) { log("  > " + x.name + " " + JSON.stringify(x.args).slice(0, 260)); log("    -> " + String(x.out ?? "(no answer)").slice(0, 700).replace(/\n/g, "\n       ")); }
    const said = t.messages.filter((m) => m.role === "assistant" && textOf(m.content).trim()).map((m) => textOf(m.content)).pop() || "";
    if (!DRY) log("  ANSWER: " + said.slice(0, 500));
    for (const k of cards) log("  [CARD] " + k.slice(0, 260));
    flat.forEach((x, k) => {
      if (!x.want || (BUDGET && !calls[k])) return;
      // (Live, a call Grok changed is not the call asked for: its check is left out, and the log shows what it sent.)
      if (!DRY && (!calls[k] || (typeof x.args !== "function" && !sameArgs(calls[k].args, x.args)))) { log("  (left out, Grok did not make this call as written: " + x.name + ")"); return; }
      let r; try { r = x.want(calls[k]); } catch (e) { r = [false, "check error: " + e.message]; }
      t.check(x.name, r[0], r[1]);
    });
    return { calls, made, said, ev, cards, notes: NOTES.slice(notes0), ms: Date.now() - t0, timedOut, state, status: state && state.result && state.result.status, helper: [...CALLS.values()].filter((x) => x.seq > seq0 && x.conv === "helper") };
  };
  t.rewind = async (id, o = { code: true }) => (await t.api("POST", "/rewind", { id, ...o })).body;
  t.points = async () => ((await t.api("GET", "/checkpoints")).body || {}).checkpoints || [];
  t.stepOf = (r, x) => { const id = x && x.id; return { bash: r.ev.find((e) => e.type === "bash" && e.id === id), result: r.ev.find((e) => e.type === "result" && e.id === id) }; };
  t.end = async () => { for (const r of t.runners) { try { r.endCommands(); await r.close(); } catch { /* gone */ } } };
  return t;
}
const idIn = (x) => (/\bID: ([\w-]+)/.exec(outOf(x)) || /(?:taskId|agentId|task)[":\s]+([\w-]+)/.exec(outOf(x)) || [])[1] || "";
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const gone = async (pid, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (!alive(pid)) return true; await sleep(100); } return false; };
const NODE = '"' + slash(process.execPath) + '"';

const SCEN = (await import("./fixtures/code-ai/scenarios.mjs")).scenarios({ spawn, st, is, has, lacks, every, refused, outOf, idIn, alive, gone, sleep, put, read, git, slash, lspPlugin, lsLog, computer, WIN, MAC, DRY, SERVERS, NODE, mark, makeMemory, memoryDir, projectBase, log, calls: () => [...CALLS.values()], offered: () => OFFERED, notes: () => NOTES, contexts: () => CONTEXTS, fs: { existsSync, symlinkSync, linkSync, chmodSync, statSync, readdirSync, unlinkSync, rmSync, mkdirSync, realpathSync, writeFileSync, readFileSync }, path: { join, delimiter, dirname, basename } });

// ── Run ──
const LIST = SCEN.filter((s) => (!ONLY.length || ONLY.includes(s.id)) && (DRY ? !s.liveOnly : s.live)).sort((a, b) => (DRY || !ONLY.length ? 0 : ONLY.indexOf(a.id) - ONLY.indexOf(b.id)));
log("code-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | scenarios " + LIST.map((s) => s.id).join(",") + (DRY ? "" : " | budget $" + MAX_USD));
const results = [];
for (const s of LIST) {
  if (!DRY && (BUDGET || usd() >= MAX_USD - RESERVE)) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  if (s.skip && s.skip()) { results.push({ id: s.id, what: s.what, skipped: s.skip(), checks: [] }); log("\n═════ " + s.id + ": skipped, " + s.skip()); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage }, t0 = Date.now();
  CHECKS.length = 0; NOTES = []; OFFERED = []; CONTEXTS = [];
  let t = null, error = "";
  const c = computer();
  try { if (s.setup) await s.setup(c); t = await hands(s, c); await s.run(t, c); } catch (e) { error = String((e && e.stack) || e).slice(0, 900); log("ERROR " + error); }
  if (t) await t.end();
  await sleep(150);
  try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ }
  const spent = { calls: usage.calls - before.calls, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of CHECKS) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + detail.replace(/\s+/g, " ").slice(0, 260) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ...(BUDGET ? { cut: true } : {}), ms: Date.now() - t0, spent, checks: CHECKS.map(([name, pass, detail]) => ({ name, pass, detail: detail.slice(0, 500) })) });
}
const fails = results.reduce((n, r) => n + r.checks.filter((x) => !x.pass).length + (r.error ? 1 : 0), 0), total = results.reduce((n, r) => n + r.checks.length, 0);
log("\n═════ RESULTS (" + SET + ") ═════");
for (const r of results) { if (r.skipped) log("SKIPPED " + r.id + ": " + r.skipped); if (r.cut) log("CUT SHORT BY THE BUDGET " + r.id); if (r.error) log("ERROR " + r.id + ": " + r.error.split("\n")[0]); for (const x of r.checks) if (!x.pass) log("FAIL " + r.id + " | " + x.name + " | " + x.detail.replace(/\s+/g, " ").slice(0, 220)); }
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(4) + " by xAI's own count" + (BUDGET ? " | STOPPED AT THE BUDGET" : ""));
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
