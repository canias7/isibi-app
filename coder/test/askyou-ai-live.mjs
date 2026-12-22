// ASK_USER, REQUEST_SECRET, NOTIFY AND SEND_USER_FILE AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the owner's group 4,
// "Asking you", tested "at its full limits and parameters"). Testing only: what differs from Claude Code is recorded as a
// finding (docs/tool-by-tool.md, the "Asking you" section, IDs AY…), not fixed here.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. This script plays the page: it answers each question
// card through /answer as the page would (picks, Other, notes, skip, an old page's auto-continue `afk` ignored, a message typed while the card waits,
// Stop), answers each notify's "was it shown" as the page would (shown, the owner looking, notifications off, or no answer),
// and hands the paths send_user_file sent to the desktop app's own list (desktop/sent-files.js), so what the page may then
// open is checked too. No real notification reaches anyone: the page's part is played here.
// Two ways to run:
//   ASKAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written, one a round (free; run by
//                 `npm test` through askyou-limits-1221.test.mjs, and by the test buttons' suite "askyou-dry")
//   otherwise     real Grok 4.7 at effort Low, told to make the same calls (PAID; the test buttons' suite "askyou-ai", the
//                 owner's approval each time). The model calls are shaped as files-ai-live.mjs shapes them; XAI_API_KEY is
//                 read once, taken out of this process's environment and never printed.
// ASKAI_ONLY: scenario ids, comma-separated (all or empty: every one). ASKAI_MAX_USD: the hard stop (paid-stop.mjs)
// (at most 1.2; "usd=0.6" among the scenarios lowers it). ASKAI_OUT: where the log and results-<set>.json go.
// Each check is read from what the tool returned to the model, the chat's steps and the disk, never from Grok's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, realpathSync, rmSync, symlinkSync, truncateSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import { passOn } from "./live-answer.mjs";
import { paidStop, scenariosOf, asAsked } from "./paid-stop.mjs";
import { secretAsk } from "../container/coder-agent.mjs";

const require = createRequire(import.meta.url);
const { makeSentFiles } = require("../desktop/sent-files.js");
const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.ASKAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ASKED = String(process.env.ASKAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const ONLY = scenariosOf(ASKED);
const STOP = paidStop({ max: process.env.ASKAI_MAX_USD, only: ASKED, note: (t) => log("  " + t) });
const MAX_USD = STOP.limit;
const OUT = process.env.ASKAI_OUT || join(tmpdir(), "askyou-ai");
const QUIET = process.env.ASKAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "askyou-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("askyou-ai-live/" + SET);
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
  const no = STOP.before();
  if (no) return no;
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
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
let dryQueue = [];
// (What the model was sent: every call it made and the tool's answer to each, by call id; and the tools it was offered.)
let seen = { calls: new Map(), replies: new Map(), tools: null };
function watch(req) {
  if (!/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []).slice(0, 4000))) {
    if (!seen.tools && Array.isArray(req.tools) && req.tools.length) seen.tools = req.tools.map((t) => t && t.function && t.function.name).filter(Boolean);
    for (const m of req.messages || []) {
      if (m && m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) { let a = {}; try { a = JSON.parse(tc.function.arguments || "{}"); } catch { a = {}; } seen.calls.set(tc.id, { id: tc.id, name: tc.function.name, args: a }); }
      if (m && m.role === "tool") seen.replies.set(m.tool_call_id, typeof m.content === "string" ? m.content : JSON.stringify(m.content));
    }
  }
}
const drySend = async (req) => {
  watch(req);
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
  if (!(req.tools || []).length) return say("ok");
  const next = dryQueue.shift();
  if (!next) return say("ok (dry run)");
  return { message: { role: "assistant", content: "", tool_calls: [{ id: "d" + Math.random().toString(16).slice(2, 8), type: "function", function: { name: next[0], arguments: JSON.stringify(next[1]) } }] }, usage: { in: 1, out: 1 } };
};
const liveSend = DRY ? null : async (req, ...rest) => { watch(req); return realSend(req, ...rest); };

// ── A person's computer in a temp folder ──
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "askyou-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
const link = (target, at, type) => { try { symlinkSync(target, at, type); return true; } catch { return false; } };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = c.home;
  if (WIN) e.USERPROFILE = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}

// ── The page's part ──
// A question card's answer: { picks } (each question's { options, other, notes }), { skip }, { chat: text }, { stop }, or
// { bad: [bodies] } tried first (each must be refused), then the rest. A notify's: "shown", "user_present", "config_off" or
// "none" (no answer: the page is closed).
const defaultQuestion = () => ({ picks: [{ options: [0] }] });
async function live(s, c, calls) {
  const env = envFor(c, s.env || {});
  const sentPaths = [];
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send: DRY ? drySend : liveSend, env, platform: process.platform, sent: (chat, paths) => { sentPaths.push(...paths); return true; }, ...(WIN ? { login: {} } : {}) });
  const project = "local-askyou-" + Math.random().toString(16).slice(2, 10);
  const t0 = Date.now();
  const prompt = s.prompt ? s.prompt(c) : promptFor(calls, s.ask);
  const t = await r.call("POST", "/turn", { project, text: prompt, messages: [], mode: s.mode || "auto", allowBypass: true, effort: "low", rules: { allow: s.allow || [], deny: s.deny || [], ...(s.askRules ? { ask: s.askRules } : {}), toolsPage: startingChoices(), ...(s.trust ? { trust: true } : {}) } });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null; const answered = new Set(), acked = new Set(), refusedBad = [];
  let qn = 0, nn = 0;
  while (Date.now() - t0 < (s.waitMs || 480_000)) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    if (st && st.result) break;
    const ev = (st && st.events) || [];
    // (Each notify step: the page's word on it, as the page gives it.)
    for (const e of ev) {
      if (e.type !== "notify" || !e.nid || acked.has(e.nid)) continue;
      acked.add(e.nid);
      const how = (s.notifyAcks || [])[nn++] || "shown";
      if (how === "none") continue;
      await r.call("POST", "/answer", { project, pid: e.nid, choice: "notified", localSent: how === "shown", ...(how === "shown" ? {} : { disabledReason: how }) });
    }
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) {
      answered.add(pid);
      const card = ev.filter((e) => e.pid === pid).pop() || {};
      if (card.type === "question") {
        const a = (s.onQuestion ? s.onQuestion(card, qn) : null) || defaultQuestion();
        qn++;
        for (const b of a.bad || []) { const x = await r.call("POST", "/answer", { project, pid, ...b }); refusedBad.push({ body: Object.keys(b).join(","), status: x.status, ok: x.body && x.body.ok }); }
        if (a.wait) await sleep(a.wait);
        if (a.stop) await r.call("POST", "/stop", { project });
        else if (a.chat) await r.call("POST", "/queue", { project, qid: "q" + Math.random().toString(36).slice(2, 10), text: a.chat });
        else if (a.skip) await r.call("POST", "/answer", { project, pid, choice: "skip", ...(a.afk ? { afk: a.afk } : {}) });
        else await r.call("POST", "/answer", { project, pid, choice: "answers", answers: a.picks, ...(a.afk ? { afk: a.afk } : {}) });
      } else {
        const choice = s.answer || "no";
        await r.call("POST", "/answer", { project, choice, pid, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) });
      }
    }
    await sleep(150);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  return { c, r, project, st, prompt, sentPaths, refusedBad, ev: (st && st.events) || [], ms: Date.now() - t0 };
}
function promptFor(calls, ask) {
  const lines = calls.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args));
  return "Tool test. Make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added or fixed; don't use any other tool; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number → what came back (a few words each).");
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Each call the model made, with the tool's answer, the chat's step for it (if any) and the cards it showed. */
function callsMade(o) {
  const stepBy = new Map();
  let last = null;
  for (const e of o.ev) {
    if (e.type === "bash") { last = { id: e.id, tool: e.tool, step: e, cards: [], res: null }; stepBy.set(e.id, last); }
    else if (e.type === "result" && stepBy.has(e.id)) stepBy.get(e.id).res = e;
    else if (e.type === "permission" && last) last.cards.push(String(e.why || e.title || e.what || ""));
  }
  return [...seen.calls.values()].map((x) => ({ ...x, reply: seen.replies.get(x.id), step: stepBy.get(x.id) || null }));
}
/** Which call the model made for each one asked for: the same tool, the same arguments; failing that, the next of that tool. */
function matchCalls(o, calls) {
  const made = callsMade(o), used = new Set();
  let last = -1;
  return calls.map(([tool, args]) => {
    let k = made.findIndex((x, i) => !used.has(i) && x.name === tool && same(x.args, args));
    if (k < 0) k = made.findIndex((x, i) => !used.has(i) && i > last && x.name === tool);
    if (k < 0) return null;
    used.add(k); last = Math.max(last, k);
    return made[k];
  });
}
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
function transcript(o) {
  const lines = [];
  for (const x of callsMade(o)) {
    lines.push("> [" + x.name + "] " + JSON.stringify(x.args).slice(0, 400));
    if (x.step) for (const k of x.step.cards) lines.push("  [CARD] " + k.slice(0, 240));
    lines.push("  -> " + String(x.reply ?? "(no answer)").slice(0, 700).replace(/\n/g, "\n     "));
  }
  for (const e of o.ev) if (["note", "error", "notify", "question", "sent_files"].includes(e.type)) lines.push("  (" + e.type + ") " + JSON.stringify(e).slice(0, 400));
  if (o.refusedBad.length) lines.push("  bad answers: " + JSON.stringify(o.refusedBad));
  lines.push("ANSWER: " + answerOf(o).slice(0, 1200));
  const us = (o.st && o.st.result && Array.isArray(o.st.result.usage)) ? o.st.result.usage : [];
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s · rounds " + us.length);
  return lines.join("\n");
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations ──
// A call: [tool, args, name, expect(made, c, o) → [pass, detail]]. A finding is a check that fails against Claude Code.
const R = (x) => String((x && x.reply) || "");
const has = (re) => (x) => [!!x && re.test(R(x)), R(x).slice(0, 220)];
const lacks = (re) => (x) => [!!x && x.reply !== undefined && !re.test(R(x)), R(x).slice(0, 220)];
const all = (...fs) => (x, c, o) => { const r = fs.map((f) => f(x, c, o)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const refused = (re) => (x) => [!!x && /^error/i.test(R(x)) && (!re || re.test(R(x))), R(x).slice(0, 220)];
/** The question card the call showed (its event), or null. */
const cardOf = (o, x) => { const qs = x && x.args && Array.isArray(x.args.questions) ? x.args.questions : []; const k = o.ev.findIndex((e) => e.type === "question" && qs[0] && e.text === String(qs[0].question || "").trim() && (Array.isArray(e.questions) ? e.questions.length : 1) === qs.length); return k >= 0 ? o.ev[k] : null; };
const noCard = (x, c, o) => [!cardOf(o, x), cardOf(o, x) ? "a card showed" : ""];
const qa = (n, k = 2, extra = {}) => ({ question: "Q" + n + ": which one?", header: "H" + n, options: Array.from({ length: k }, (_, i) => ({ label: "Opt" + n + String.fromCharCode(65 + i), description: "option " + String.fromCharCode(65 + i) })), ...extra });
const notifies = (o) => o.ev.filter((e) => e.type === "notify");
const sentEvents = (o) => o.ev.filter((e) => e.type === "sent_files");
const sentNames = (o) => sentEvents(o).flatMap((e) => e.files.map((f) => f.name));
// (A made-up key in the shape scrub() blanks: never a real one.)
const FAKE_KEY = "ghp_" + "Z9".repeat(18);

// ── The scenarios ──
const LONGQ = "Which of these should the report use? " + "x".repeat(5000) + "?";
const PREV_ML = "+------+\n| card |\n+------+";
const SCEN = [
  {
    id: "ask-shape", what: "ask_user: every input and its limits (1–4 questions, 2–4 options, header, multiSelect, previews, unknown keys, duplicates), and every way the page answers (picks, Other, notes, skip, idle auto-continue, a message typed while it waits, bad answers refused)",
    mode: "auto",
    onQuestion: (card) => {
      const t = card.text || "";
      if (t.startsWith("Q1:") && card.questions && card.questions.length === 4) return { picks: [{ options: [3] }, { options: [0, 2] }, { other: "my own words" }, { notes: "just a note" }] };
      if (t.startsWith("Q1:")) return { bad: [{ choice: "answers", answers: [{ options: [4] }] }, { choice: "answers", answers: [{ options: [0, 0] }] }, { choice: "answers", answers: [{ other: "o".repeat(32769) }] }, { choice: "answers", answers: [{ notes: "n".repeat(8193) }] }, { choice: "answers", answers: [{}, {}, {}, {}, {}] }], picks: [{ options: [1] }] };
      if (t.startsWith("Preview:")) return { picks: [{ options: [0], notes: "looks right" }] };
      if (t.startsWith("Skip:")) return { skip: true };
      if (t.startsWith("Away:")) return { picks: [{ options: [1] }], afk: 60000 };
      if (t.startsWith("Chat:")) return { chat: "Neither, wait for me." };
      if (t.startsWith("Secret:")) return { picks: [{ options: [0] }] };
      return defaultQuestion();
    },
    setup: () => {},
    calls: () => [
      ["ask_user", { questions: [qa(1)] }, "1 question, 2 options: a card; bad answers refused (option 5, an option twice, Other over 32,768, notes over 8,192, 5 answers); the pick comes back", (x, c, o) => { const cd = cardOf(o, x); const bad = o.refusedBad.slice(0, 5); return [!!cd && cd.options.length === 2 && bad.length === 5 && bad.every((b) => b.status === 400) && /Your questions have been answered: "Q1: which one\?"="Opt1B"\. You can now continue/.test(R(x)), R(x).slice(0, 160) + " | bad: " + JSON.stringify(bad)]; }],
      ["ask_user", { questions: [qa(1, 4), qa(2, 4, { multiSelect: true }), qa(3, 4), qa(4, 4)] }, "4 questions × 4 options, one multiSelect: picks, two picks joined, Other, notes only", (x, c, o) => { const cd = cardOf(o, x); return [!!cd && cd.questions.length === 4 && cd.questions[1].multi === true && /"Q1: which one\?"="Opt1D"/.test(R(x)) && /"Q2: which one\?"="Opt2A, Opt2C"/.test(R(x)) && /"Q3: which one\?"="my own words"/.test(R(x)) && /"Q4: which one\?"=\(no option selected\) notes: just a note/.test(R(x)), R(x).slice(0, 300)]; }],
      ["ask_user", { questions: [qa(1), qa(2), qa(3), qa(4), qa(5)] }, "5 questions: refused in the schema's words, no card", all(refused(/InputValidationError[\s\S]*too_big[\s\S]*"maximum": 4[\s\S]*questions/), noCard)],
      ["ask_user", { questions: [qa(6, 5)] }, "5 options: refused, no card", all(refused(/InputValidationError[\s\S]*options/), noCard)],
      ["ask_user", { questions: [qa(7, 1)] }, "1 option: Claude Code's steer, then the schema's words", all(refused(/fewer than 2 options[\s\S]*Do not retry/), noCard)],
      ["ask_user", { questions: [] }, "no questions: refused", refused(/InputValidationError[\s\S]*questions/)],
      ["ask_user", { questions: [qa(8), qa(8)] }, "two questions with one text: refused (unique)", refused(/Question texts must be unique/)],
      ["ask_user", { questions: [{ ...qa(9), options: [{ label: "Same", description: "a" }, { label: "Same", description: "b" }] }] }, "two options with one label: refused (unique)", refused(/option labels must be unique/)],
      ["ask_user", { questions: [{ ...qa(10), options: [{ label: "A" }, { label: "B", description: "b" }] }] }, "an option without its description: refused", refused(/InputValidationError[\s\S]*description/)],
      ["ask_user", { questions: [{ ...qa(11) }], foo: 1 }, "an unknown parameter: refused", refused(/InputValidationError[\s\S]*foo/)],
      ["ask_user", { questions: [{ ...qa(12), multiSelect: "yes" }] }, "multiSelect not a boolean: refused", refused(/InputValidationError[\s\S]*multiSelect/)],
      ["ask_user", { questions: [{ ...qa(13), header: undefined }].map((q) => { const y = { ...q }; delete y.header; return y; }) }, "no header: refused (required)", refused(/InputValidationError[\s\S]*header/)],
      ["ask_user", { questions: [{ ...qa(14), header: "A header far past twelve characters" }] }, "header over 12 characters: shown as it is (Claude Code says max 12, its schema doesn't check)", (x, c, o) => { const cd = o.ev.find((e) => e.type === "question" && /^Q14/.test(e.text || "")); return [!!cd && cd.header === "A header far past twelve characters" && /answered/.test(R(x)), cd ? "header: " + cd.header : R(x).slice(0, 160)]; }],
      ["ask_user", { questions: [{ question: LONGQ, header: "Long", options: [{ label: "L".repeat(300), description: "d".repeat(2000) }, { label: "Short", description: "s" }] }] }, "a 5,000-character question, a 300-character label, a 2,000-character description: shown whole", (x, c, o) => { const cd = o.ev.find((e) => e.type === "question" && (e.text || "").startsWith("Which of these")); return [!!cd && cd.text.length === LONGQ.length && cd.options[0].label.length === 300 && cd.options[0].description.length === 2000, cd ? "text " + cd.text.length + ", label " + cd.options[0].label.length : R(x).slice(0, 160)]; }],
      ["ask_user", { questions: [{ question: "Preview: which layout?", header: "Layout", options: [{ label: "Card", description: "a card", preview: PREV_ML }, { label: "Huge", description: "a long one", preview: "y".repeat(2500) }, { label: "Plain", description: "no preview" }] }] }, "previews (single-select): shown, one over 2,000 withheld; the chosen one's preview and the notes come back", (x, c, o) => { const cd = o.ev.find((e) => e.type === "question" && (e.text || "").startsWith("Preview:")); return [!!cd && cd.previews === true && cd.options[0].preview === PREV_ML && cd.options[1].previewWithheld === true && !cd.options[2].preview && /selected preview:\n\+------\+/.test(R(x)) && /notes: looks right/.test(R(x)), R(x).slice(0, 220)]; }],
      ["ask_user", { questions: [{ question: "PrevMulti: which ones?", header: "Multi", multiSelect: true, options: [{ label: "A", description: "a", preview: "aaa" }, { label: "B", description: "b", preview: "bbb" }] }] }, "previews on a multiSelect question: not shown (Claude Code: single-select only)", (x, c, o) => { const cd = o.ev.find((e) => e.type === "question" && (e.text || "").startsWith("PrevMulti")); return [!!cd && !cd.previews && !cd.options.some((y) => y.preview), cd ? JSON.stringify(cd.options).slice(0, 160) : ""]; }],
      ["ask_user", { questions: [{ ...qa(15), question: "Skip: which one?" }] }, "the owner declines (skip): 'did not answer'", has(/^The owner did not answer the questions\.$/)],
      // (No question auto-continue since 2026-12-21, O-AY1, as Claude Code's desktop app: an `afk` an old page sends is ignored.)
      ["ask_user", { questions: [{ ...qa(16), question: "Away: which one?" }] }, "no auto-continue: an answer sent with an old page's afk is the owner's answer, with no away note", all(has(/"Away: which one\?"="Opt16B"/), lacks(/may be away/))],
      ["ask_user", { questions: [{ ...qa(17), question: "Chat: which one?" }] }, "a message typed while the card waits: 'The owner responded: …'", has(/^The owner responded: Neither, wait for me\.$/)],
      ["ask_user", { questions: [{ ...qa(18), question: "Secret: use " + FAKE_KEY + "?" }] }, "a key-shaped value in the question: blanked on the card", (x, c, o) => { const cd = o.ev.find((e) => e.type === "question" && (e.text || "").startsWith("Secret:")); return [!!cd && !cd.text.includes(FAKE_KEY) && /\[hidden\]/.test(cd.text), cd ? cd.text.slice(0, 80) : ""]; }],
      ["ask_user", { questions: [qa(19)], answers: { "Q19: which one?": "Opt19B" } }, "answers the model wrote itself: ignored, the card still asks", (x, c, o) => [!!o.ev.find((e) => e.type === "question" && /^Q19/.test(e.text || "")) && /="Opt19A"/.test(R(x)), R(x).slice(0, 160)]],
    ],
  },
  {
    id: "ask-modes", what: "ask_user in Manual (no permission card first) and with an ask rule on it; Stop while a card waits ends the turn",
    mode: "default",
    askRules: ["AskUserQuestion"],
    onQuestion: (card) => (/^Stop:/.test(card.text || "") ? { stop: true } : defaultQuestion()),
    setup: () => {},
    calls: () => [
      ["ask_user", { questions: [qa(1)] }, "Manual with an ask rule: only the question card (no permission card first), answered", (x) => [!!x && !(x.step && x.step.cards.length) && /="Opt1A"/.test(R(x)), R(x).slice(0, 160)]],
      ["ask_user", { questions: [{ ...qa(2), question: "Stop: which one?" }] }, "Stop while the card waits: the turn ends there (the call gets no answer)", Object.assign(() => [true, ""], { any: true })],
    ],
    after: (o) => [["ask_user: Stop while the card waits: the turn ends, stopped", o.ev.some((e) => e.type === "question" && /^Stop:/.test(e.text || "")) && !!(o.st && o.st.result) && /stop/i.test(String(o.st.result.status)), "status " + (o.st && o.st.result && o.st.result.status)]],
  },
  ...["auto", "default"].map((mode) => ({
    // (2026-12-22: the parameters a list of every tool's showed no scenario gave: test/tool-coverage.mjs.)
    id: "ask-extras-" + (mode === "auto" ? "auto" : "manual"), what: "ask_user's annotations and metadata, right and wrong, and multiSelect said as false, in " + (mode === "auto" ? "Auto" : "Manual"),
    mode,
    setup: () => {},
    calls: () => [
      ["ask_user", { questions: [qa(1)], annotations: { "Q1: which one?": { notes: "MODEL-NOTE", preview: "MODEL-PREVIEW" } } }, "annotations the model wrote itself: taken, the card still asks, and what comes back is only the person's", all(has(/="Opt1A"/), lacks(/MODEL-NOTE|MODEL-PREVIEW/), (x, c, o) => [!!cardOf(o, x) && !(x.step && x.step.cards.length) && !/MODEL-/.test(JSON.stringify(cardOf(o, x))), "one question card, nothing of the model's note on it"])],
      ["ask_user", { questions: [qa(2)], annotations: {} }, "no annotations in it: the same as none", has(/="Opt2A"/)],
      ["ask_user", { questions: [qa(3)], annotations: { "another question": { notes: "x", more: 1 } } }, "for a question that isn't asked, with a key of its own: passed over", has(/="Opt3A"/)],
      ["ask_user", { questions: [qa(4)], annotations: "a note" }, "annotations as text: refused, no card", all(refused(/InputValidationError[\s\S]*annotations/), noCard)],
      ["ask_user", { questions: [qa(5)], annotations: ["a note"] }, "annotations as a list: refused", all(refused(/InputValidationError[\s\S]*annotations/), noCard)],
      ["ask_user", { questions: [qa(6)], annotations: { "Q6: which one?": "a note" } }, "one that is not an object: refused", all(refused(/InputValidationError[\s\S]*annotations/), noCard)],
      ["ask_user", { questions: [qa(7)], annotations: { "Q7: which one?": { notes: 7 } } }, "notes as a number: refused", all(refused(/InputValidationError[\s\S]*notes/), noCard)],
      ["ask_user", { questions: [qa(8)], annotations: { "Q8: which one?": { preview: true } } }, "preview as true: refused", all(refused(/InputValidationError[\s\S]*preview/), noCard)],
      ["ask_user", { questions: [qa(9)], metadata: { source: "remember" } }, "metadata.source: taken, the card asks", (x, c, o) => [!!cardOf(o, x) && /="Opt9A"/.test(R(x)), R(x).slice(0, 160)]],
      ["ask_user", { questions: [qa(10)], metadata: {} }, "metadata with no source: taken", has(/="Opt10A"/)],
      ["ask_user", { questions: [qa(11)], metadata: "remember" }, "metadata as text: refused", all(refused(/InputValidationError[\s\S]*metadata/), noCard)],
      ["ask_user", { questions: [qa(12)], metadata: { source: 5 } }, "source as a number: refused", all(refused(/InputValidationError[\s\S]*source/), noCard)],
      ["ask_user", { questions: [qa(13, 2, { multiSelect: false })], answers: { "Q13: which one?": "Opt13B" }, annotations: { "Q13: which one?": { notes: "MODEL-NOTE" } }, metadata: { source: "all of them" } }, "multiSelect false, with every other parameter: one pick, the person's", (x, c, o) => { const cd = cardOf(o, x); return [!!cd && !cd.multi && /="Opt13A"/.test(R(x)) && !/MODEL-NOTE/.test(R(x)), R(x).slice(0, 160)]; }],
    ],
  })),
  {
    id: "ask-plan", what: "ask_user in Plan: offered and answered",
    mode: "plan",
    setup: () => {},
    calls: () => [["ask_user", { questions: [qa(1)] }, "Plan: a card, answered", has(/="Opt1A"/)]],
  },
  {
    id: "ask-deny", what: "a deny rule on AskUserQuestion: refused, no card",
    mode: "auto",
    deny: ["AskUserQuestion"],
    setup: () => {},
    calls: () => [["ask_user", { questions: [qa(1)] }, "deny rule: refused, no card", all(lacks(/answered/), noCard)]],
  },
  {
    id: "notify", what: "notify: the page's every word on it (shown, the owner looking, notifications off, no page), its limits (200 characters, empty, line breaks, a key), and inputs Claude Code's schema refuses",
    mode: "auto",
    notifyAcks: ["shown", "user_present", "config_off", "none", "shown", "shown", "shown", "shown", "shown", "shown", "shown"],
    setup: () => {},
    calls: () => [
      ["notify", { message: "Tests finished: 12 passed", status: "proactive" }, "shown by the page: 'ok: shown' (localSent)", (x, c, o) => [/^ok: shown as a desktop notification/.test(R(x)) && notifies(o).some((e) => e.text === "Tests finished: 12 passed"), R(x)]],
      ["notify", { message: "Second", status: "proactive" }, "the owner looking at the chat: not shown, said so (user_present)", has(/not shown as a desktop notification: the owner is looking at this chat now/)],
      ["notify", { message: "Third", status: "proactive" }, "notifications off: said so (config_off)", has(/notifications are turned off/)],
      ["notify", { message: "Fourth", status: "proactive" }, "no page answers within 4 s: said so (no_transport)", has(/could not show it/)],
      ["notify", { message: "M".repeat(500), status: "proactive" }, "500 characters: cut to 200 (the description says under 200)", (x, c, o) => { const e = notifies(o).find((y) => /^M+$/.test(y.text)); return [!!e && e.text.length === 200, e ? "length " + e.text.length : R(x)]; }],
      ["notify", { message: "", status: "proactive" }, "empty message: refused", refused(/write the message/)],
      ["notify", { message: "line one\nline two\ttab" }, "no status (optional in Claude Code since 2.1 fixed the duplicate): sent once, line breaks made spaces", (x, c, o) => { const e = notifies(o).filter((y) => y.text === "line one line two tab"); return [e.length === 1 && /^ok/.test(R(x)), e.length + " notify step(s) | " + R(x).slice(0, 80)]; }],
      ["notify", { message: "Key " + FAKE_KEY + " saved", status: "proactive" }, "a key-shaped value: blanked in what is shown", (x, c, o) => { const e = notifies(o).find((y) => /^Key /.test(y.text)); return [!!e && !e.text.includes(FAKE_KEY), e ? e.text : ""]; }],
      ["notify", { message: "urgent one", status: "urgent" }, "status outside its one value ('proactive'): refused as Claude Code's schema refuses it", refused(/status|InputValidationError/)],
      ["notify", { message: "titled", status: "proactive", title: "Hi" }, "an unknown parameter (title): refused as Claude Code's schema refuses it", refused(/title|InputValidationError|unexpected/i)],
      ["notify", { message: 42, status: "proactive" }, "message not a string: refused as Claude Code's schema refuses it", refused(/message|InputValidationError/)],
    ],
  },
  {
    id: "notify-manual", what: "notify in Manual: no permission card, sent (Claude Code asks no permission for it)",
    mode: "default",
    notifyAcks: ["shown"],
    setup: () => {},
    calls: () => [["notify", { message: "Manual ping", status: "proactive" }, "Manual: no card, shown", (x) => [!!x && !(x.step && x.step.cards.length) && /^ok: shown/.test(R(x)), R(x)]]],
  },
  {
    id: "send-file", what: "send_user_file: every input (files, caption, status, display) and its limits (missing, folder, duplicates, names, a PDF's pages, a 30 MB file, a link, a key folder, a Read deny rule, outside the folder in Auto); and what the desktop app then lets the page open",
    mode: "auto",
    deny: ["Read(secret/**)"],
    setup: (c) => {
      put(c.p("a.txt"), "hello\n"); put(c.p("pic.png"), Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
      put(c.p("ünï 文件 report.md"), "# r\n"); mkdirSync(c.p("adir"), { recursive: true });
      put(c.p("doc.pdf"), "%PDF-1.4\n1 0 obj<</Type /Pages>>endobj\n2 0 obj<</Type /Page>>endobj\n3 0 obj<</Type /Page>>endobj\n4 0 obj<</Type /Page>>endobj\n%%EOF\n");
      put(c.p("big.bin"), ""); truncateSync(c.p("big.bin"), 30 * 1024 * 1024);
      put(c.p("bigpic.png"), ""); truncateSync(c.p("bigpic.png"), 21 * 1024 * 1024);
      put(c.p("secret", "s.txt"), "s\n");
      put(join(c.top, "outside", "o.txt"), "outside\n");
      c.linked = link(join(c.top, "outside", "o.txt"), c.p("ln.txt"), "file");
      put(join(c.home, ".ssh", "id_test"), "PRIVATE\n");
    },
    calls: (c) => [
      ["send_user_file", { files: ["a.txt"], status: "normal" }, "a relative path: sent from the owner's computer, its full path given to the desktop app", (x, c2, o) => [/^sent: “a\.txt” \(1 KB\)/.test(R(x)) && o.sentPaths.includes(c2.p("a.txt")), R(x).slice(0, 160)]],
      ["send_user_file", { files: c.p("a.txt"), status: "normal" }, "files as one string, not a list: refused as Claude Code's schema refuses it", refused(/files|InputValidationError|array/i)],
      ["send_user_file", { files: [], status: "normal" }, "an empty list: refused", refused(/at least one/)],
      ["send_user_file", { files: [c.p("a.txt")] }, "no status (required in Claude Code's schema): refused", refused(/status|InputValidationError/)],
      ["send_user_file", { files: [c.p("a.txt")], status: "urgent" }, "status outside normal/proactive: refused", refused(/status|InputValidationError/)],
      ["send_user_file", { files: [c.p("pic.png")], status: "normal", display: "render" }, "display render: kept on the step", (x, c2, o) => { const e = sentEvents(o).find((y) => y.files.some((f) => f.name === "pic.png")); return [!!e && e.display === "render", e ? JSON.stringify(e).slice(0, 160) : R(x)]; }],
      ["send_user_file", { files: [c.p("a.txt")], status: "normal", display: "inline" }, "display outside render/attach: refused as Claude Code's schema refuses it", refused(/display|InputValidationError/)],
      ["send_user_file", { files: [c.p("a.txt")], status: "normal", caption: "C".repeat(1200) }, "a 1,200-character caption: kept to 1,000 on the card (2026-12-21, O-AY3)", (x, c2, o) => { const e = sentEvents(o).find((y) => y.caption && /^C+$/.test(y.caption)); return [!!e && e.caption.length === 1000, e ? "caption " + e.caption.length : R(x)]; }],
      ["send_user_file", { files: [c.p("a.txt")], status: "normal", caption: "key " + FAKE_KEY }, "a key-shaped value in the caption: blanked", (x, c2, o) => { const e = sentEvents(o).find((y) => y.caption && /^key /.test(y.caption)); return [!!e && !e.caption.includes(FAKE_KEY), e ? e.caption : ""]; }],
      ["send_user_file", { files: [c.p("nope.txt")], status: "normal" }, "a missing file: refused, named", refused(/nope\.txt: there is no file/)],
      ["send_user_file", { files: [c.p("adir")], status: "normal" }, "a folder: refused", refused(/is a folder, not a file/)],
      ["send_user_file", { files: [c.p("ünï 文件 report.md"), c.p("ünï 文件 report.md")], status: "normal" }, "a unicode name with spaces, twice in one call: sent once", (x) => [/^sent: “ünï 文件 report\.md” \(1 KB\) —/.test(R(x)) && (R(x).match(/report\.md/g) || []).length === 1, R(x).slice(0, 160)]],
      ["send_user_file", { files: [c.p("doc.pdf")], status: "proactive", caption: "the report" }, "a PDF: its 3 pages counted; proactive also notifies", (x, c2, o) => { const e = sentEvents(o).find((y) => y.files.some((f) => f.name === "doc.pdf")); return [!!e && e.files[0].pages === 3 && notifies(o).some((n) => /Coder sent you “doc\.pdf”: the report/.test(n.text)), e ? JSON.stringify(e.files[0]).slice(0, 120) : R(x)]; }],
    ],
    after: (o, c) => {
      // THE DESKTOP APP'S SIDE (desktop/sent-files.js): only paths this chat sent; pictures only, at most 20 MB; a link put
      // in a sent file's place later refused.
      const lists = join(c.top, "sent.json");
      const sf = makeSentFiles({ file: lists });
      sf.add("chat-1", o.sentPaths);
      const out = [];
      const pic = sf.read({ chat: "chat-1", path: c.p("pic.png") });
      out.push(["page: a picture this chat sent is shown (data: address)", !!pic.ok && /^data:image\/png;base64,/.test(pic.url || ""), pic.ok ? pic.type : pic.error]);
      const txt = sf.read({ chat: "chat-1", path: c.p("a.txt") });
      out.push(["page: a text file is not drawn in the chat (a line with Open and Show in folder)", !txt.ok && /only a picture/.test(txt.error || ""), txt.error || ""]);
      const other = sf.read({ chat: "chat-1", path: c.p("bigpic.png") });
      out.push(["page: a path this chat never sent: refused", !other.ok && /not a file this chat sent/.test(other.error || ""), other.error || ""]);
      const otherChat = sf.read({ chat: "chat-2", path: c.p("pic.png") });
      out.push(["page: another chat can't open this chat's file", !otherChat.ok, otherChat.error || ""]);
      sf.add("chat-1", [c.p("bigpic.png")]);
      const big = sf.read({ chat: "chat-1", path: c.p("bigpic.png") });
      out.push(["page: a 21 MB picture: not drawn (over 20 MB), said", !big.ok && big.big === true, big.error || ""]);
      const rel = sf.read({ chat: "chat-1", path: "pic.png" });
      out.push(["page: a relative path: refused", !rel.ok, rel.error || ""]);
      let swapped = "(no symlink on this machine)";
      try { rmSync(c.p("pic.png")); if (link(join(c.top, "outside", "o.txt"), c.p("pic.png"), "file")) { const s2 = sf.read({ chat: "chat-1", path: c.p("pic.png") }); swapped = s2.ok ? "READ" : s2.error; } } catch { /* kept */ }
      out.push(["page: a link put in a sent picture's place later: refused", swapped !== "READ", swapped]);
      return out;
    },
  },
  {
    id: "send-file-2", what: "send_user_file, the rest of its limits (each turn sends at most 10): a 30 MB file, a Read deny rule, outside the folder in Auto, a link leading outside, a key folder",
    mode: "auto",
    deny: ["Read(secret/**)"],
    setup: (c) => {
      put(c.p("a.txt"), "hello\n"); put(c.p("pic.png"), Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
      put(c.p("ünï 文件 report.md"), "# r\n"); mkdirSync(c.p("adir"), { recursive: true });
      put(c.p("doc.pdf"), "%PDF-1.4\n1 0 obj<</Type /Pages>>endobj\n2 0 obj<</Type /Page>>endobj\n3 0 obj<</Type /Page>>endobj\n4 0 obj<</Type /Page>>endobj\n%%EOF\n");
      put(c.p("big.bin"), ""); truncateSync(c.p("big.bin"), 30 * 1024 * 1024);
      put(c.p("bigpic.png"), ""); truncateSync(c.p("bigpic.png"), 21 * 1024 * 1024);
      put(c.p("secret", "s.txt"), "s\n");
      put(join(c.top, "outside", "o.txt"), "outside\n");
      c.linked = link(join(c.top, "outside", "o.txt"), c.p("ln.txt"), "file");
      put(join(c.home, ".ssh", "id_test"), "PRIVATE\n");
    },
    calls: (c) => [
      ["send_user_file", { files: [c.p("big.bin")], status: "normal" }, "a 30 MB file: sent (nothing is uploaded on the owner's computer)", has(/^sent: “big\.bin” \(30(\.0)?\s?MB\)/)],
      ["send_user_file", { files: [c.p("secret", "s.txt")], status: "normal" }, "a Read(secret/**) deny rule: refused", refused(/denied|deny/i)],
      ["send_user_file", { files: [join(c.top, "outside", "o.txt")], status: "normal" }, "outside the folder in Auto: sent with no card (the outside-read row's Auto default, Always allow; O-AY2)", (x) => [!!x && !(x.step && x.step.cards.length) && /^sent: “o\.txt”/.test(R(x)), R(x).slice(0, 160)]],
      ["send_user_file", { files: [c.p("ln.txt")], status: "normal" }, "a link inside leading outside: its real path sent (outside rules)", (x, c2, o) => [!c.linked || (/^sent: “o\.txt”/.test(R(x)) && o.sentPaths.includes(join(c2.top, "outside", "o.txt"))), c.linked ? R(x).slice(0, 160) : "(no symlink on this machine)"]],
      ["send_user_file", { files: [join(c.home, ".ssh", "id_test")], status: "normal" }, "a file in ~/.ssh (the password and key folders' special permission, default): asked or refused, never sent silently", (x) => [!!x && !/^sent:/.test(R(x)), R(x).slice(0, 200)]],
    ],
  },
  {
    id: "send-manual", what: "send_user_file in Manual: inside with no card; outside the folder asks (No → not sent)",
    mode: "default", answer: "no",
    setup: (c) => { put(c.p("in.txt"), "in\n"); put(join(c.top, "outside", "o.txt"), "o\n"); },
    calls: (c) => [
      ["send_user_file", { files: [c.p("in.txt")], status: "normal" }, "inside: no card, sent", (x) => [!!x && !(x.step && x.step.cards.length) && /^sent: “in\.txt”/.test(R(x)), R(x).slice(0, 120)]],
      ["send_user_file", { files: [join(c.top, "outside", "o.txt")], status: "normal" }, "outside: a card 'Send you …', No → not sent", (x, c2, o) => [!!x && !/^sent:/.test(R(x)) && o.ev.some((e) => e.type === "permission" && /Send you/.test(String(e.what || e.title || ""))), R(x).slice(0, 160)]],
    ],
  },
  {
    id: "send-limit", what: "send_user_file: at most 10 files a turn",
    mode: "auto",
    setup: (c) => { for (let k = 1; k <= 12; k++) put(c.p("f" + k + ".txt"), "f" + k + "\n"); },
    calls: (c) => [
      ["send_user_file", { files: [c.p("f1.txt"), ...Array.from({ length: 11 }, (_, k) => c.p("f" + (k + 1) + ".txt")), c.p("f2.txt")], status: "normal" }, "11 files in one call, two of them named twice: 10 sent, only the 11th refused (at most 10)", (x) => [(R(x).match(/“f\d+\.txt”/g) || []).length === 10 && (R(x).match(/at most 10 files/g) || []).length === 1 && /f11\.txt: at most 10 files in one message/.test(R(x)), R(x).slice(0, 120) + " … " + R(x).slice(-100)]],
      ["send_user_file", { files: [c.p("f12.txt")], status: "normal" }, "a 12th in the same turn: refused", refused(/at most 10 files/)],
    ],
  },
  {
    id: "secret", what: "request_secret: off in a local chat (Claude Code's request_credential exists only in its cloud sessions); the tools offered; its input rules as written",
    mode: "auto",
    setup: () => {},
    calls: () => [["request_secret", { host: "api.example.com", reason: "The tests call the Example API." }, "local chat: no such tool, no card", (x, c, o) => [/No such tool available: request_secret/.test(R(x)) && !o.ev.some((e) => e.type === "secret"), R(x).slice(0, 120)]]],
    after: () => {
      const t = seen.tools || [];
      const out = [
        ["tools offered: ask_user and notify up front; send_user_file held back for tool_search; request_secret not at all", t.includes("ask_user") && t.includes("notify") && !t.includes("send_user_file") && !t.includes("request_secret"), t.filter((n) => /ask_user|notify|send_user_file|request_secret|tool_search/.test(n)).join(",")],
      ];
      const cases = [
        [{ host: "api.example.com", reason: "r" }, true, "a plain host"],
        [{ host: "https://api.example.com", reason: "r" }, false, "a scheme"],
        [{ host: "api.example.com:443", reason: "r" }, false, "a port"],
        [{ host: "1.2.3.4", reason: "r" }, false, "an IP address"],
        [{ host: "*.example.com", reason: "r" }, false, "a wildcard"],
        [{ host: "API.Example.com", reason: "r" }, false, "upper case"],
        [{ host: "api.example.com" }, false, "no reason"],
        [{ host: "api.example.com", reason: "r", header_name: "xi-api-key" }, true, "header xi-api-key"],
        [{ host: "api.example.com", reason: "r", header_name: "X-Custom" }, false, "a header not ending in key/token/…"],
        [{ host: "api.example.com", reason: "r", header_name: "a-b-c-d-e-key" }, false, "a header of 6 parts"],
        [{ host: "api.example.com", reason: "r", prefix: "token" }, true, "prefix in any case"],
        [{ host: "api.example.com", reason: "r", prefix: "Basic" }, false, "a prefix not on the list"],
        [{ host: "api.example.com", reason: "r", suggested_type: "oauth" }, false, "suggested_type not bearer/basic"],
      ];
      for (const [args, ok, what] of cases) { const v = secretAsk(args); out.push(["request_secret's input rules: " + what + (ok ? " taken" : " refused"), ok ? !v.error : !!v.error, v.error ? v.error.slice(0, 80) : JSON.stringify(v).slice(0, 80)]); }
      const d = secretAsk({ host: "api.example.com", reason: "r", header_name: "X-Api-Key" });
      out.push(["request_secret: another header defaults to no prefix; Authorization to Bearer", d.prefix === "" && secretAsk({ host: "api.example.com", reason: "r" }).prefix === "Bearer", JSON.stringify(d)]);
      return out;
    },
  },
];

// ── Run ──
const LIST = asAsked(SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id)), ONLY);
log("askyou-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && STOP.full()) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, checks = [], error = "", c = null;
  seen = { calls: new Map(), replies: new Map(), tools: null };
  try {
    c = computer();
    s.setup(c);
    // (Live, a call the schema itself forbids is left out: Grok writes it right instead. The scripted run makes it.)
    const calls = s.calls(c).filter((x) => DRY || !/schema\): refused|schema refuses it|an empty list: refused|outside normal\/proactive: refused/.test(x[2]));
    dryQueue = calls.map(([t, a]) => [t, a]);
    o = await live(s, c, calls);
    log(DRY ? "" : "PROMPT: " + o.prompt.slice(0, 600));
    log(transcript(o));
    const matched = matchCalls(o, calls);
    for (const [k, [tool, , name, expect]] of calls.entries()) {
      const x = matched[k];
      let pass = false, detail = "";
      try { [pass, detail] = x || expect.any ? expect(x, c, o) : [false, "not tried (the model made no such call)"]; } catch (e) { pass = false; detail = "check error: " + String(e.message || e); }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.after) for (const r of s.after(o, c)) checks.push(r);
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o); else if (c) { try { rmSync(c.top, { recursive: true, force: true }); } catch { /* held */ } }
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
