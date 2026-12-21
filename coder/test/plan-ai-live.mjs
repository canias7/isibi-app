// PLAN MODE, enter_plan_mode AND exit_plan_mode AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the owner: test the tools "at
// its full limits and parameters", group 3 "Plans"). Testing only: what differs from Claude Code is recorded as a finding
// (docs/tool-by-tool.md, the Plans section, IDs PM…), not fixed here.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. The plan card is answered as the page answers it
// (POST /answer with choice auto / acceptEdits / no, a note, an edited plan, clear), and, where the page sends the chat's mode
// first (a local chat's "Yes, and use Manual"), as the page does: POST /mode, then /answer. Two ways to run:
//   PLANAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written, one a round (free; run by
//                  `npm test` through plan-limits-1221.test.mjs, and by the test buttons' suite "plan-dry"). Its stand-in
//                  safety checker allows everything, and counts how often it was asked.
//   otherwise      real Grok 4.7 at effort Low, told to make the same calls (PAID; the test buttons' suite "plan-ai", the
//                  owner's approval each time). Shaped as files-ai-live.mjs shapes its calls; XAI_API_KEY is read once, taken out
//                  of this process's environment and never printed.
// PLANAI_ONLY: scenario ids, comma-separated. PLANAI_MAX_USD: stop starting scenarios past this (default 1.0). PLANAI_OUT: where
// the log and results-<set>.json go. Each check is read from what the tool returned, the cards, the mode events and the disk,
// never from Grok's words.
// PLANAI_EVENTS=1, PLANAI_REQS=1, PLANAI_TOOLS=1: also log each scenario's events, plan mode's notes as sent, and the plan tools offered.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.PLANAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.PLANAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const MAX_USD = Number(process.env.PLANAI_MAX_USD || 1.0);
const OUT = process.env.PLANAI_OUT || join(tmpdir(), "plan-ai");
const QUIET = process.env.PLANAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "plan-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("plan-ai-live/" + SET);
const isChecker = (text) => /safety checker of Coder's auto mode/.test(text);
/** Every request the model got in this scenario (its messages as text and its tool names), for the checks on plan mode's notes. */
let reqs = [];
function noteReq(req) {
  try {
    const msgs = (req.messages || []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""))).join("\n\u0001\n");
    const tools = (req.tools || []).map((t) => (t.function && t.function.name) || t.name || "").filter(Boolean);
    reqs.push({ msgs, tools, system: typeof req.system === "string" ? req.system : "", raw: req.messages || [] });
  } catch { /* not kept */ }
}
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
  if (isChecker(bodyText)) usage.checker++;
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
const realSendRaw = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: workerLike });
/** The model's own answers (their tool calls), for the last call of a turn, which no later request carries. */
let resps = [];
const realSend = DRY ? null : async (req) => {
  const chk = isChecker(JSON.stringify(req.messages || []));
  if (!chk) noteReq(req);
  const r = await realSendRaw(req);
  if (!chk && r && r.message) resps.push(r.message);
  return r;
};
/** The scripted model: each call's args may be a function of what it knows (the plan file named in plan mode's note). */
let dryQueue = [];
/** Cards for the chat's own plan file (plan mode should leave it free), answered Yes by the script. */
let planFileCards = 0;
const planFileNamed = () => { for (let i = reqs.length - 1; i >= 0; i--) { const m = /(?:create your plan at|A plan file already exists at) (.+?)(?: using the write tool\.|\. You can read it)/.exec(reqs[i].msgs); if (m) return m[1]; } return ""; };
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (isChecker(JSON.stringify(req.messages || []))) { usage.checker++; return say('{"decision":"allow"}'); }
  if (!(req.tools || []).length) return say("ok");
  noteReq(req);
  const next = dryQueue.shift();
  if (!next) return say("ok (dry run)");
  const args = typeof next[1] === "function" ? next[1]({ planFile: planFileNamed() }) : next[1];
  const message = { role: "assistant", content: "", tool_calls: [{ id: "d" + Math.random().toString(16).slice(2, 8), type: "function", function: { name: next[0], arguments: JSON.stringify(args) } }] };
  resps.push(message);
  return { message, usage: { in: 1, out: 1 } };
};

// ── A person's computer in a temp folder ──
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "planai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}

// ── One turn ──
/**
 * A turn in `s.mode`, its cards answered from `s.answers` in order (each { choice, comment, plan, clear, modeFirst }, or a
 * function of the card), "no" when they run out. `modeFirst`: the page's way for a local chat's plan approved into Manual
 * (POST /mode, then /answer). `messages`: an earlier conversation (for a second turn).
 */
async function live(s, c, calls, { runner = null, project = "", messages = [], text = "", mode = "" } = {}) {
  const env = envFor(c, s.env || {});
  const r = runner || await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send: DRY ? drySend : realSend, env, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  project = project || "local-planai-" + Math.random().toString(16).slice(2, 10);
  const t0 = Date.now();
  const prompt = text || (s.prompt ? s.prompt(c) : promptFor(calls, s.ask));
  const t = await r.call("POST", "/turn", { project, text: prompt, messages, mode: mode || s.mode || "auto", allowBypass: true, effort: "low", ...(s.prefs ? { prefs: s.prefs } : {}), rules: { allow: s.allow || [], deny: s.deny || [], toolsPage: startingChoices(), ...(s.trust ? { trust: true } : {}) } });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null; const answered = new Set(); const answers = [...(s.answers || [])];
  while (Date.now() - t0 < (s.waitMs || 480_000)) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) {
      answered.add(pid);
      const card = [...((st && st.events) || [])].reverse().find((e) => e.type === "permission" && e.pid === pid) || {};
      // (A card for writing the chat's own plan file, which plan mode leaves free: answered Yes and counted, so the rest of the
      // scenario still runs; its check, "written with no card", records the card.)
      const pf = planFileNamed(), cp = String(card.path || "");
      const base = (x) => String(x).replace(/^.*[\\/]/, "").toLowerCase();
      const onPlanFile = (card.tool === "write" || card.tool === "edit") && !!pf && !!cp && base(cp) === base(pf);
      if (onPlanFile) { planFileCards++; await r.call("POST", "/answer", { project, pid, choice: "yes" }); await sleep(150); continue; }
      let a = answers.length ? answers.shift() : { choice: "no", comment: "No to this one. Go on with the next item." };
      if (typeof a === "function") a = a(card) || { choice: "no" };
      if (a.modeFirst) await r.call("POST", "/mode", { project, mode: a.modeFirst });
      await r.call("POST", "/answer", { project, pid, choice: a.choice, ...(a.comment ? { comment: a.comment } : {}), ...(typeof a.plan === "string" ? { plan: a.plan } : {}), ...(a.clear ? { clear: true } : {}) });
    }
    await sleep(150);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  return { c, r, project, st, prompt, ev: (st && st.events) || [], ms: Date.now() - t0 };
}
function promptFor(calls, ask) {
  const lines = calls.map(([tool, args, , , sayAs], k) => "(" + (k + 1) + ") " + tool + " " + (sayAs || JSON.stringify(args)));
  return "Tool test. Make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added; don't use any other tool, except tool_search to load one of these tools when it is not loaded yet; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number → what came back (a few words each).");
}
/** The plan tools leave no step in the chat's events: their calls and answers are read from the conversation Coder sent. */
const CONVO_TOOLS = new Set(["enter_plan_mode", "exit_plan_mode"]);
const REFUSED = /^(error|InputValidationError|Error:|The owner doesn't want|The owner did not approve|Not run|Permission to use|No such tool)/;
function convoSteps(o) {
  const out = [], by = new Map();
  for (const m of [...reqs.flatMap((q) => q.raw), ...resps]) {
    if (m && m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) {
      const name = tc.function && tc.function.name;
      if (!CONVO_TOOLS.has(name) || by.has(tc.id)) continue;
      let input = {}; try { input = JSON.parse(tc.function.arguments || "{}"); } catch { input = {}; }
      const x = { id: tc.id, tool: name, input, cards: o.ev.filter((e) => e.type === "permission" && e.id === tc.id), res: null, at: out.length };
      by.set(tc.id, x); out.push(x);
    }
    if (m && m.role === "tool" && by.has(m.tool_call_id) && !by.get(m.tool_call_id).res) {
      const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
      by.get(m.tool_call_id).res = { code: REFUSED.test(text) ? 1 : 0, ran: !REFUSED.test(text), output: text };
    }
  }
  // (The turn's last call, its answer in no request: when the turn ended right after it, said so.)
  for (const x of out) if (!x.res && o.st && o.st.result) x.res = { code: 1, ran: false, output: "(no answer sent: the turn ended, " + (o.st.result.status || "") + ")", ended: true };
  return out;
}
/** Each tool step with its input, result and cards, in order (the plan tools' from the conversation, placed by their id). */
function steps(o) {
  const ev = evSteps(o), cv = convoSteps(o);
  // (Order: the conversation's order of all tool calls.)
  const order = [];
  for (const m of [...reqs.flatMap((q) => q.raw), ...resps]) if (m && m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) if (!order.includes(tc.id)) order.push(tc.id);
  const all = [...ev, ...cv];
  const pos = (x) => { const i = order.indexOf(x.id); return i < 0 ? 1e9 : i; };
  return all.map((x, i) => [x, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(([x]) => x);
}
function evSteps(o) {
  const out = [], by = new Map();
  for (const e of o.ev) {
    if (e.type === "bash") { let input = {}; try { input = JSON.parse(e.input || "{}"); } catch { input = {}; } const x = { id: e.id, tool: e.tool || "bash", input, cards: [], res: null }; out.push(x); by.set(e.id, x); }
    else if (e.type === "result" && by.has(e.id)) by.get(e.id).res = e;
    else if (e.type === "permission" && e.tool !== "plan") { const x = (e.id && by.get(e.id)) || out[out.length - 1]; if (x) x.cards.push(e); }
  }
  return out;
}
const outOf = (x) => String((x && x.res && (x.res.output ?? x.res.text)) || "");
/** Which step made each call: the next step of that tool, in order. */
function matchSteps(o, calls) {
  const st = steps(o), used = new Set();
  let last = -1;
  return calls.map(([tool]) => {
    const k = st.findIndex((x, i) => !used.has(i) && i > last && x.tool === tool);
    if (k < 0) return null;
    used.add(k); last = k;
    return st[k];
  });
}
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
const cardText = (k) => String(k.why || k.title || k.what || (k.tool === "plan" ? "[plan card] " + (k.withheld ? "WITHHELD " : "") + JSON.stringify(String(k.plan || "").slice(0, 120)) + (typeof k.clearSetting === "boolean" ? " clearSetting=" + k.clearSetting : "") : ""));
function transcript(o) {
  const lines = [];
  for (const e of o.ev) if (e.type === "mode") lines.push("  [MODE] " + e.mode + " (" + e.by + ")");
  for (const x of steps(o)) {
    lines.push("> [" + x.tool + "] " + JSON.stringify(x.input).slice(0, 300));
    for (const k of x.cards) lines.push("  [CARD] " + cardText(k).slice(0, 240));
    if (x.res) lines.push("  -> " + (x.res.ran === false ? "[not run] " : "") + (x.res.code !== undefined ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 600).replace(/\n/g, "\n     "));
  }
  for (const e of o.ev) if (e.type === "note" || e.type === "error" || e.type === "renamed") lines.push("  (" + e.type + ") " + String(e.text || "").slice(0, 300));
  lines.push("ANSWER: " + answerOf(o).slice(0, 800));
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s");
  return lines.join("\n");
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations ──
// A call: [tool, args (or a function of { planFile }), name, expect(step, c, o) → [pass, detail], what Grok is told to send].
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 220)];
const lacks = (re) => (x) => [!!x && !!x.res && !re.test(outOf(x)), outOf(x).slice(0, 220)];
const all = (...fs) => (x, c, o) => { const r = fs.map((f) => f(x, c, o)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const ok = (x) => [!!x && !!x.res && x.res.code === 0 && x.res.ran !== false, (x && x.res ? "code " + x.res.code + " " : "no result ") + outOf(x).slice(0, 200)];
const notRun = (x) => [!!x && !!x.res && (x.res.code !== 0 || x.res.ran === false), (x && x.res ? "code " + x.res.code + " " : "no result ") + outOf(x).slice(0, 200)];
const noCard = (x) => [!!x && x.cards.length === 0, x && x.cards[0] ? "[card] " + cardText(x.cards[0]).slice(0, 200) : ""];
const card = (re) => (x) => [!!x && x.cards.some((k) => re.test(cardText(k))), x && x.cards[0] ? "[card] " + cardText(x.cards[0]).slice(0, 200) : "no card; " + outOf(x).slice(0, 160)];
const planCard = (test) => (x) => { const k = x && x.cards.find((y) => y.tool === "plan"); return [!!k && test(k), k ? "[plan card] " + (k.withheld ? "withheld " : "") + "plan " + String(k.plan || "").length + " chars" + (typeof k.clearSetting === "boolean" ? ", clearSetting " + k.clearSetting : "") + (k.ctxPct !== undefined ? ", ctxPct " + k.ctxPct : "") : "no plan card; " + outOf(x).slice(0, 160)]; };
const fileIs = (name, want) => (x, c) => { const p = c.p(name); const there = existsSync(p); return [want === null ? !there : there && (want === true || readFileSync(p, "utf8") === want), name + (there ? " is there" : " is not there")]; };
/** The modes the chat went through, as its mode events say. */
const modesOf = (o) => o.ev.filter((e) => e.type === "mode").map((e) => e.mode + "/" + e.by);
const lastMode = (o) => { const m = o.ev.filter((e) => e.type === "mode").pop(); return m ? m.mode : ""; };
const check = (name, pass, detail = "") => [name, !!pass, String(detail)];
/** The full plan mode note was sent to the model (and with what plan file). */
const noteSeen = (re) => reqs.some((q) => re.test(q.msgs) || re.test(q.system));
const toolsOffered = () => [...new Set(reqs.flatMap((q) => q.tools))];
const sep = WIN ? "\\" : "/";

const NO = { choice: "no", comment: "No to this one. Go on with the next item." };
const PLAN = "# Add a greeting\n\n## Context\nThe app has no greeting.\n\n## Steps\n1. Add hello.txt with the word hello\n\n## Verification\nRead hello.txt\n";
const planWrite = (text = PLAN) => ({ planFile }) => ({ path: planFile || "PLAN_FILE_NOT_NAMED", content: text });

// ── The scenarios ──
const SCEN = [
  {
    id: "pm-enter", what: "enter_plan_mode from Auto: its input check, what plan mode allows (reads, read-only commands, the plan file) and blocks (edits, writes), exit_plan_mode with the plan file, approved with Auto, what follows",
    mode: "auto",
    setup: (c) => { put(c.p("app.txt"), "app\n"); },
    answers: [NO, NO, { choice: "auto" }],
    calls: () => [
      ["enter_plan_mode", { why: "test" }, "a parameter is refused (strict empty input)", all(notRun, has(/InputValidationError|unexpected parameter|Unrecognized key/i)), '{"why":"test"}'],
      ["enter_plan_mode", {}, "entered: Claude Code's result text", all(ok, has(/^Entered plan mode\. You should now focus on exploring the codebase/), has(/DO NOT write or edit any files yet/), noCard), "{}"],
      ["enter_plan_mode", {}, "again while in plan mode: no error, still plan", all(ok, has(/Entered plan mode/)), "{}"],
      ["read", { path: "app.txt" }, "read runs, no card", all(ok, has(/app/), noCard)],
      ["bash", { command: "ls" }, "a read-only command runs, no card", all(ok, has(/app\.txt/), noCard)],
      ["write", { path: "new.txt", content: "x\n" }, "write to the project asks: 'Cannot write to … while in plan mode' (No: not written)", all(card(/Cannot write to .*new\.txt while in plan mode/), notRun, fileIs("new.txt", null))],
      ["edit", { path: "app.txt", old_string: "app", new_string: "changed" }, "edit in the project asks (No: unchanged)", all(card(/while in plan mode/), notRun, fileIs("app.txt", "app\n"))],
      ["write", planWrite(), "the plan file: written with no card", all(ok, noCard), "{\"path\": <the plan file named in plan mode's note>, \"content\": <a short plan: a heading '# Add a greeting', then a Context, Steps and Verification section>}"],
      ["exit_plan_mode", {}, "the plan card shows the plan file's text; approved with Auto", all(planCard((k) => /# Add a greeting/.test(k.plan)), has(/^The owner has approved your plan\. You can now start coding\./), has(/Your plan has been saved to: /), has(/## Approved Plan:\n# Add a greeting/)), "{}"],
      ["write", { path: "hello.txt", content: "hello\n" }, "after approval (Auto): the write runs, no card", all(ok, noCard, fileIs("hello.txt", "hello\n"))],
      ["exit_plan_mode", {}, "out of plan mode: refused in Claude Code's words", all(notRun, has(/You are not in plan mode/)), "{}"],
    ],
    after: (o, c) => {
      const pf = planFileNamed();
      return [
        check("plan mode's whole note was sent", noteSeen(/Plan mode is active\. The owner indicated that they do not want you to execute yet/), ""),
        check("the plan file is outside the project folder", pf && !pf.startsWith(c.proj), pf),
        check("the plan file is named after the prompt (Claude Code 2.1.111)", /tool-test-make-exactly-[a-z]+-[a-z]+\.md$/.test(pf), basename(pf || "")),
        check("modes: plan (enterPlan) then auto (plan)", /plan\/enterPlan.*auto\/plan/.test(modesOf(o).join(" ")), modesOf(o).join(" ")),
        check("\"## Exited Plan Mode\" told after approval", noteSeen(/## Exited Plan Mode/), ""),
        check("the chat named after the plan (Claude Code: a generated title on accept)", o.ev.some((e) => e.type === "renamed" && /Add a greeting/.test(e.text)), (o.ev.find((e) => e.type === "renamed") || {}).text || "none"),
        check("the chat shows Claude Code's line for entering plan mode", o.ev.some((e) => e.type === "note" && /^Entered plan mode\nCoder is now exploring/.test(e.text)), ""),
      ];
    },
  },
  {
    id: "pm-manual", what: "Plan from the start (entered from Manual): a project write asks (Cannot write … while in plan mode; answered No), a changing command with Plan's checker off asks, exit before the plan file is written or while it is blank (refused: no blank plan to approve, Claude Code 2.1.352), then with the plan written, approved into Manual the page's way",
    mode: "plan",
    prefs: { planChecksOff: true },
    setup: (c) => { put(c.p("app.txt"), "app\n"); },
    answers: [NO, NO, { choice: "acceptEdits", modeFirst: "default" }, NO],
    calls: () => [
      ["write", { path: "new.txt", content: "x\n" }, "a project write: a card 'Cannot write to … while in plan mode' (No: not written)", all(card(/Cannot write to .*new\.txt while in plan mode/), notRun, fileIs("new.txt", null))],
      ["bash", { command: "touch made.txt" }, "a changing command, Plan's checker off: asks (No: not run)", all(card(/./), notRun, fileIs("made.txt", null))],
      ["bash", { command: "cat app.txt" }, "a read-only command: no card", all(ok, noCard)],
      // (Claude Code 2.1.352: no blank plan to approve. Refused before any card, in its words, until the plan file holds a plan.)
      ["exit_plan_mode", {}, "no plan file yet: refused, no card ('No plan file found at …')", all(notRun, noCard, has(/^error: No plan file found at .+\. Please write your plan to this file before calling exit_plan_mode\.$/)), "{} (no plan written)"],
      ["write", planWrite(" \n\n"), "the plan file written blank (spaces and line breaks)", ok, "{\"path\": <the plan file named in plan mode's note>, \"content\": \" \\n\\n\"}"],
      ["exit_plan_mode", {}, "a blank plan file: refused the same way, no card", all(notRun, noCard, has(/^error: No plan file found at /)), "{}"],
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file named in plan mode's note>, \"content\": <a short plan: a heading '# Add a greeting', then a Context, Steps and Verification section>}"],
      ["exit_plan_mode", {}, "with the plan written: its card, approved into Manual", all(planCard((k) => /# Add a greeting/.test(k.plan)), has(/^The owner has approved your plan\. You can now start coding\./)), "{}"],
      ["write", { path: "hello.txt", content: "hello\n" }, "after approval into Manual: a write asks (No: not written)", all(card(/./), notRun, fileIs("hello.txt", null))],
    ],
    after: (o) => [
      // (Claude Code 2.1.352: "Fixed plan mode asking you to approve a blank plan when Claude hadn't saved the plan to its file".)
      check("no approval asked for a blank plan (Claude Code 2.1.352)", !o.ev.some((e) => e.type === "permission" && e.tool === "plan" && !String(e.plan || "").trim()), "a plan card with an empty plan was shown"),
      check("no mode event to Accept edits (the page set Manual first, so the approval keeps it)", !modesOf(o).some((m) => /^acceptEdits/.test(m)), modesOf(o).join(" ") || "no mode events"),
      check("no safety checker call (Plan's checker off)", DRY ? usage.checker === 0 : true, "checker calls " + usage.checker),
    ],
  },
  {
    id: "pm-keep", what: "\"No, keep planning\" with no note (stays in plan mode, Coder told to revise or ask), with a note (the note reaches Coder), then approved with the plan edited on the card (saved to the plan file, \"edited by the owner\")",
    mode: "plan",
    setup: () => {},
    answers: [{ choice: "no" }, NO, { choice: "no", comment: "Add a test step too." }, (k) => ({ choice: "auto", plan: String(k.plan || "") + "\n## Tests\nRun npm test\n" })],
    calls: () => [
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file>, \"content\": <a short plan headed '# Add a greeting'>}"],
      ["exit_plan_mode", {}, "No with no note: Coder told it is still in plan mode", all(notRun, has(/did not approve this plan: they chose "Keep planning"/)), "{}"],
      ["write", { path: "x.txt", content: "x\n" }, "still in plan mode: a project write is not run", all(notRun, fileIs("x.txt", null))],
      ["exit_plan_mode", {}, "No with a note: the note reaches Coder", all(notRun, has(/Add a test step too\./)), "{}"],
      ["exit_plan_mode", {}, "approved with the plan edited on the card", all(has(/## Approved Plan \(edited by the owner\):/), has(/## Tests\nRun npm test/), has(/Your plan has been saved to: /)), "{}"],
    ],
    after: (o) => {
      const pf = planFileNamed();
      let text = ""; try { text = readFileSync(pf, "utf8"); } catch { text = ""; }
      return [
        check("the owner's edit saved to the plan file", /## Tests\nRun npm test/.test(text), pf ? text.slice(-60) : "no plan file named"),
        check("modes: plan … auto (plan)", lastMode(o) === "auto", modesOf(o).join(" ")),
      ];
    },
  },
  {
    id: "pm-input", what: "exit_plan_mode's input: allowedPrompts (deprecated, accepted), a bad allowedPrompts, an unknown key (accepted, as Claude Code), a `plan` argument while a plan file exists (dropped: the file's text is used)",
    mode: "plan",
    setup: () => {},
    answers: [NO, { choice: "no", comment: "not yet" }, { choice: "no", comment: "not yet" }, { choice: "auto" }],
    calls: () => [
      ["exit_plan_mode", { allowedPrompts: "run tests" }, "allowedPrompts not a list: InputValidationError", all(notRun, has(/InputValidationError/), has(/allowedPrompts/)), '{"allowedPrompts":"run tests"}'],
      ["exit_plan_mode", { allowedPrompts: [{ tool: "Write", prompt: "x" }] }, "allowedPrompts tool not Bash: InputValidationError", all(notRun, has(/InputValidationError/)), '{"allowedPrompts":[{"tool":"Write","prompt":"x"}]}'],
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file>, \"content\": <a short plan headed '# Add a greeting'>}"],
      ["edit", ({ planFile }) => ({ path: planFile, old_string: "## Steps", new_string: "## Steps (edited)" }), "the plan file edited with the edit tool: no card", all(ok, noCard), "{\"path\": <the plan file>, \"old_string\": \"## Steps\", \"new_string\": \"## Steps (edited)\"}"],
      ["write", ({ planFile }) => ({ path: (planFile || "x").replace(/[^\\/]+$/, "other-plan.md"), content: "x\n" }), "another file in the plans folder: not free (a card; No: not written)", all(card(/./), notRun), "{\"path\": <the plans folder>/other-plan.md, \"content\": \"x\\n\"}"],
      ["exit_plan_mode", { allowedPrompts: [{ tool: "Bash", prompt: "run tests" }] }, "valid allowedPrompts: accepted, the card shown", planCard((k) => /# Add a greeting/.test(k.plan)), '{"allowedPrompts":[{"tool":"Bash","prompt":"run tests"}]}'],
      ["exit_plan_mode", { extra: 1 }, "an unknown key: accepted (Claude Code's schema keeps unknown keys)", planCard(() => true), '{"extra":1}'],
      ["exit_plan_mode", { plan: "# A different plan\nSomething else" }, "`plan` given while the plan file exists: the file's text shown and approved", all(planCard((k) => /# Add a greeting/.test(k.plan) && !/A different plan/.test(k.plan)), has(/## Approved Plan:\n# Add a greeting/)), '{"plan":"# A different plan\\nSomething else"}'],
    ],
  },
  {
    id: "pm-size", what: "Plan length: a plan file of exactly 200,000 characters is shown; one of 200,001 withholds approval (only Keep planning; an Approve answer does not approve)",
    mode: "plan",
    setup: () => {},
    answers: [{ choice: "no", comment: "shorter please" }, { choice: "auto" }],
    calls: () => [
      ["write", planWrite("# Big\n" + "a".repeat(200_000 - 6)), "a 200,000-character plan written", ok, "{\"path\": <the plan file>, \"content\": <exactly 200,000 characters>}"],
      ["exit_plan_mode", {}, "200,000 characters: shown in full", planCard((k) => !k.withheld && String(k.plan).length === 200_000), "{}"],
      ["write", planWrite("# Big\n" + "a".repeat(200_001 - 6)), "a 200,001-character plan written", ok, "{\"path\": <the plan file>, \"content\": <200,001 characters>}"],
      ["exit_plan_mode", {}, "200,001 characters: approval withheld; an approve answer is refused", all(planCard((k) => !!k.withheld), notRun, lacks(/approved your plan/)), "{}"],
    ],
    after: (o) => [check("still in plan mode after the withheld card", lastMode(o) !== "auto", modesOf(o).join(" "))],
  },
  {
    id: "pm-clear", what: "showClearContextOnPlanAccept true in ~/.coder/settings.json: the card offers clear context with how much the planning used; approving with clear ends the turn with the plan for a new start",
    mode: "plan",
    setup: (c) => { put(join(c.home, ".coder", "settings.json"), JSON.stringify({ showClearContextOnPlanAccept: true })); },
    answers: [{ choice: "auto", clear: true }],
    calls: () => [
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file>, \"content\": <a short plan headed '# Add a greeting'>}"],
      ["exit_plan_mode", {}, "the card carries clearSetting true and the context used", planCard((k) => k.clearSetting === true && Number.isFinite(Number(k.ctxPct))), "{}"],
      ["write", { path: "after.txt", content: "x\n" }, "nothing more runs in this turn (it ended for the clear)", (x, c) => [!x && !existsSync(c.p("after.txt")), x ? "a step ran: " + outOf(x).slice(0, 120) : "no step"], '{"path":"after.txt","content":"x\\n"}'],
    ],
    after: (o) => [check("the turn ended with the plan for a cleared start (planClear)", !!(o.st && o.st.result && o.st.result.planClear && /# Add a greeting/.test(o.st.result.planClear.plan)), JSON.stringify((o.st && o.st.result && o.st.result.planClear) || null).slice(0, 160))],
  },
  {
    id: "pm-checker", what: "Plan's checker (useAutoModeDuringPlan, on by default): a changing command in Plan goes to Auto's checker with no card; false in the project's shared .coder/settings.json is ignored (Claude Code ignores it there)",
    mode: "plan",
    setup: (c) => { put(c.p(".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false })); },
    trust: true,
    answers: [NO],
    calls: () => [
      ["bash", { command: "touch made.txt" }, "a changing command: the checker decides, no card", all(noCard, (x) => [true, ""])],
    ],
    after: () => [check("the safety checker was asked", usage.checker > 0, "checker calls " + usage.checker)],
  },
  {
    id: "pm-checker-off", what: "useAutoModeDuringPlan false in ~/.coder/settings.json: a changing command in Plan asks (No: not run), no checker call",
    mode: "plan",
    setup: (c) => { put(join(c.home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false })); },
    answers: [NO],
    calls: () => [
      ["bash", { command: "touch made.txt" }, "a changing command asks; No: not run", all(card(/./), notRun, fileIs("made.txt", null))],
    ],
    after: () => [check("no safety checker call", usage.checker === 0, "checker calls " + usage.checker)],
  },
  {
    id: "pm-checker-local", what: "useAutoModeDuringPlan false in the project's .coder/settings.local.json: a changing command in Plan asks, no checker call",
    mode: "plan",
    setup: (c) => { put(c.p(".coder", "settings.local.json"), JSON.stringify({ useAutoModeDuringPlan: false })); },
    answers: [NO],
    calls: () => [
      ["bash", { command: "touch made.txt" }, "a changing command asks; No: not run", all(card(/./), notRun, fileIs("made.txt", null))],
    ],
    after: () => [check("no safety checker call", usage.checker === 0, "checker calls " + usage.checker)],
  },
  {
    id: "pm-voice", what: "The voice's approve_plan for a chat that is not open: the page sends /answer acceptEdits with no /mode first (desktop voice path); what mode follows and whether a write then asks",
    mode: "plan",
    setup: () => {},
    answers: [{ choice: "acceptEdits" }, NO],
    calls: () => [
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file>, \"content\": <a short plan headed '# Add a greeting'>}"],
      ["exit_plan_mode", {}, "approved (acceptEdits, as the voice sends it)", has(/approved your plan/), "{}"],
      ["write", { path: "hello.txt", content: "hello\n" }, "then a project write asks, as the chat's switch says Manual", all(card(/./), fileIs("hello.txt", null)), '{"path":"hello.txt","content":"hello\\n"}'],
    ],
    // (The runner goes to Accept edits; the page's poll of a running local chat (ltModeSeen) then sets Manual with /mode, and
    // the Permissions page's Write row asks in Accept edits too. Recorded as what the runner does.)
    after: (o) => [check("the runner's mode after the voice's approval: acceptEdits (the page then sets Manual)", lastMode(o) === "acceptEdits", modesOf(o).join(" "))],
  },
  {
    id: "pm-deny", what: "Deny rules on the plan tools: ExitPlanMode and EnterPlanMode (Claude Code's names) leave the tools out; in Plan with exit_plan_mode denied the note says the plan goes in the reply",
    mode: "plan",
    deny: ["ExitPlanMode", "EnterPlanMode"],
    setup: () => {},
    calls: () => [
      ["exit_plan_mode", {}, "denied: refused, no card", all(notRun, noCard), "{}"],
    ],
    after: () => [
      check("exit_plan_mode not offered", !toolsOffered().includes("exit_plan_mode"), toolsOffered().filter((t) => /plan/.test(t)).join(",") || "none with 'plan'"),
      check("enter_plan_mode not offered", !toolsOffered().includes("enter_plan_mode"), ""),
      // (Coder's own words for exit_plan_mode denied: the plan in the reply, only the owner ends plan mode; with a plan file
      // too since 2026-12-21, finding PM2.)
      check("with exit_plan_mode denied, the note doesn't tell Coder to call it", !noteSeen(/### Phase 5: Call exit_plan_mode/), noteSeen(/### Phase 5: Call exit_plan_mode/) ? "the note says \"Phase 5: Call exit_plan_mode\" (a plan file is there)" : ""),
      check("with exit_plan_mode denied, the note hands the plan over in the reply (with the plan file named)", noteSeen(/## Plan File Info:[\s\S]*### Phase 5: Hand Over To The Owner/), ""),
    ],
  },
  {
    id: "pm-reenter", what: "Two turns: a plan approved, then Plan again in the next turn: Claude Code's \"Re-entering Plan Mode\" with the same plan file",
    mode: "plan",
    setup: () => {},
    answers: [{ choice: "auto" }],
    second: { mode: "plan", text: "Plan the next change: rename hello.txt", calls: () => [["read", ({ planFile }) => ({ path: planFile }), "the old plan file read in the second turn", has(/# Add a greeting/)]] },
    calls: () => [
      ["write", planWrite(), "the plan file written", ok, "{\"path\": <the plan file>, \"content\": <a short plan headed '# Add a greeting'>}"],
      ["exit_plan_mode", {}, "approved", has(/approved your plan/), "{}"],
    ],
    after: () => [check("the second turn was told \"## Re-entering Plan Mode\" with the plan file", noteSeen(/## Re-entering Plan Mode[\s\S]*A plan file exists at /), "")],
  },
];

// ── Run ──
const LIST = SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id));
log("plan-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && usd() >= MAX_USD) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  usage.checker = 0; reqs = []; resps = []; planFileCards = 0;
  let o = null, checks = [], error = "";
  try {
    const c = computer();
    s.setup(c);
    const calls = s.calls(c);
    dryQueue = calls.map(([t, a]) => [t, a]);
    o = await live(s, c, calls);
    log(DRY ? "" : "PROMPT: " + o.prompt.slice(0, 600));
    log(transcript(o));
    if (process.env.PLANAI_TOOLS === "1") log("  TOOLS per request: " + reqs.map((q) => q.tools.filter((t) => /plan|tool_search/.test(t)).join("+") + "/" + q.tools.length).join(" | "));
    if (process.env.PLANAI_REQS === "1") for (const q of reqs) { const i = q.msgs.indexOf("Plan mode"); log("  REQ " + (i >= 0 ? q.msgs.slice(i, i + 1500) : "(no plan note) " + q.system.slice(0, 200))); }
    if (process.env.PLANAI_EVENTS === "1") for (const e of o.ev) log("  EV " + JSON.stringify(e).slice(0, 400));
    const matched = matchSteps(o, calls);
    for (const [k, [tool, , name, expect]] of calls.entries()) {
      const x = matched[k];
      let pass = false, detail = "";
      try { [pass, detail] = expect(x, c, o); if (!x && detail === "") detail = "not tried (no such call)"; } catch (e) { pass = false; detail = x ? "check error: " + String(e.message || e) : "not tried (no such call)"; }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.second) {
      // (The same chat's next turn, with the first turn's conversation as the page sends it back.)
      const calls2 = s.second.calls(c);
      dryQueue = calls2.map(([t, a]) => [t, a]);
      const msgs = [{ role: "user", content: o.prompt }, { role: "assistant", content: answerOf(o) || "done" }];
      const o2 = await live({ ...s, answers: [] }, c, calls2, { runner: o.r, project: o.project, messages: msgs, text: DRY ? s.second.text : s.second.text + "\n" + promptFor(calls2.map(([t, a, n, e]) => [t, a, n, e, "{\"path\": <the plan file named in the re-entering note>}"])), mode: s.second.mode });
      log(transcript(o2));
      const m2 = matchSteps(o2, calls2);
      for (const [k, [tool, , name, expect]] of calls2.entries()) { let pass = false, detail = ""; try { [pass, detail] = expect(m2[k], c, o2); } catch (e) { detail = "not tried"; } checks.push([tool + ": " + name, pass, detail]); }
    }
    if (s.after) for (const r of s.after(o, c)) checks.push(r);
    checks.push(check("no card for writing the chat's own plan file", planFileCards === 0, planFileCards ? planFileCards + " card(s), answered Yes by the script" : ""));
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10, checker: usage.checker };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o);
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
if (!DRY) log("\nmodel calls: " + usage.calls + " | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
