// FEEDBACK AND ONBOARDING AT THEIR FULL PARAMETERS AND LIMITS: send_feedback, share_onboarding_guide and show_onboarding_role_picker
// (2026-12-22; the owner: test each tool group "at its full limits and parameters"). What differs from Claude Code, or is plainly
// wrong, is recorded as a finding (docs/tool-by-tool.md, section 19, IDs FO…), not fixed here.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner) and its agent loop, each scenario in a fresh temp folder with
// its own home. Its calls to Coder's server, and the page's own calls (Send, Discard, the settings switch, opening a shared guide), go
// to Coder's Worker's REAL handlers (src/coder-envapi.mjs handleLocalEnv, src/coder-routes.mjs handleCoder) run in this process on an
// in-memory stand-in for the bucket: NOTHING REACHES THE REAL FEEDBACK STORE, and no real account's plugins or guides are touched.
// Any other address a scenario asks for is refused. Two ways to run:
//   FEEDBACKAI_DRY=1  no AI call: a scripted model makes each call exactly as written (free; `npm test` through
//                     feedback-limits-1222.test.mjs, and the test buttons' suite "feedback-dry")
//   otherwise         real Grok 4.7 at effort Low, told to make the same calls (PAID; the suite "feedback-ai", the owner's approval each
//                     time). XAI_API_KEY is read once, taken out of this process's environment and never printed. The scenarios with
//                     no model in them (`direct`) are left to the scripted run.
// FEEDBACKAI_ONLY: scenario ids, comma-separated. FEEDBACKAI_MAX_USD (default and most 1.2): THE HARD STOP, looked at before every
// model call, so it also ends a scenario midway. FEEDBACKAI_OUT: where the log and results-<set>.json go.
// Each check is read from the tool's answer, the cards shown and the Worker's storage, never from Grok's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, symlinkSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { passOn } from "./live-answer.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { pluginTool, ROLE_OPTIONS, GUIDE_MAX } from "../container/coder-plugins.mjs";
import { inputCheckFor } from "../container/coder-inputs.mjs";
import { envCaller } from "../container/coder-servercall.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import * as L from "../src/coder-local.mjs";
import * as ROUTES from "../src/coder-routes.mjs";
import * as E from "../src/coder-envapi.mjs";
import * as PL from "../src/coder-plugins.mjs";
import { readConnectors } from "../src/coder-mcp.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.FEEDBACKAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.FEEDBACKAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
// (A smaller budget for one press: "max=0.4" among the scenarios. It only lowers the limit.)
const LOWER = ONLY.filter((x) => /^max=\d/.test(x)).map((x) => Number(x.slice(4)));
for (let i = ONLY.length - 1; i >= 0; i--) if (/^max=/.test(ONLY[i])) ONLY.splice(i, 1);
const MAX_USD = Math.min(1.2, Number(process.env.FEEDBACKAI_MAX_USD) > 0 ? Number(process.env.FEEDBACKAI_MAX_USD) : 1.2, ...LOWER);
const OUT = process.env.FEEDBACKAI_OUT || join(tmpdir(), "feedback-ai");
const QUIET = process.env.FEEDBACKAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "feedback-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
// (The dearest call so far: the hard stop leaves room for one more like it.)
let dearest = 0.02, budgetHit = false;
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("feedback-ai-live/" + SET);
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
async function toXai(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  const bodyText = String(opts.body);
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
    const u = usageOf(text);
    if (u) {
      usage.input += Number(u.input_tokens) || 0;
      usage.output += Number(u.output_tokens) || 0;
      usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
      const t = Number(u.cost_in_usd_ticks) || 0;
      usage.ticks += t; dearest = Math.max(dearest, t / 1e10);
    }
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder (its cost is not in the total)" : ""));
  });
}
const usd = () => usage.ticks / 1e10;
const paidSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: toXai });
// (What the model was sent: every call it made and the tool's answer to each, by call id; and the tools each conversation was offered.
// A helper's conversation is the one whose task starts with [[helper]].)
let seen = { calls: new Map(), replies: new Map(), tools: {} };
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : "");
const convOf = (req) => ((req.messages || []).some((m) => m.role === "user" && /^\s*\[\[helper\]\]/.test(textOf(m.content))) ? "helper" : "main");
const isChecker = (req) => /safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []).slice(0, 8000));
function watch(req) {
  if (isChecker(req) || !(req.tools || []).length) return;
  const conv = convOf(req);
  seen.tools[conv] = [...new Set([...(seen.tools[conv] || []), ...req.tools.map((t) => t && t.function && t.function.name).filter(Boolean)])];
  for (const m of req.messages || []) {
    if (m && m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) { let a = {}; try { a = JSON.parse(tc.function.arguments || "{}"); } catch { a = {}; } if (!seen.calls.has(tc.id)) seen.calls.set(tc.id, { id: tc.id, name: tc.function.name, args: a, conv }); }
    if (m && m.role === "tool") seen.replies.set(m.tool_call_id, textOf(m.content));
  }
}
let queues = { main: [], helper: [] };
const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
const toolCall = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "d" + Math.random().toString(16).slice(2, 10), type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const drySend = async (req) => {
  watch(req);
  if (isChecker(req)) return say('{"decision":"allow"}');
  if (!(req.tools || []).length) return say("ok");
  const conv = convOf(req), next = queues[conv].shift();
  if (next) return toolCall(next[0], next[1]);
  if (conv === "helper" && !seen.handed && req.tools.some((t) => t.function && t.function.name === "subagent_handback")) { seen.handed = true; return toolCall("subagent_handback", { message: "helper done" }); }
  return say("ok (dry run)");
};
// (THE HARD STOP: before each paid call, room for one as dear as the dearest so far, or the call is not made and the turn ends.)
const liveSend = async (req, ...rest) => { watch(req); if (budgetHit || usd() + dearest > MAX_USD) { budgetHit = true; return say("Stopped: this run's budget is used up."); } return paidSend(req, ...rest); };

// ── Coder's Worker, its real handlers, on storage of its own ──
function memBucket() {
  const m = new Map();
  const obj = (v) => ({ text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => { const u = typeof v === "string" ? new TextEncoder().encode(v) : v; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }, body: v, size: typeof v === "string" ? Buffer.byteLength(v) : v.byteLength });
  return {
    m,
    async get(k) { return m.has(k) ? obj(m.get(k)) : null; },
    async head(k) { return m.has(k) ? { size: obj(m.get(k)).size } : null; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : String(v)); },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "", cursor } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, size: obj(m.get(key)).size })), truncated: false }; },
  };
}
const UID = "user-feedback1222abc", ME = { id: UID, email: "ana@example.com" };
const OTHER = "user-other1222abcdef", THEM = { id: OTHER, email: "bea@example.com" };
const OUTSIDER = { id: "user-outside1222abc", email: "cat@example.com" };
const INSTALL = "0123456789abcdef0123456789abcdef";
const PEOPLE = { "signed-in-token": ME, "bea-token": THEM, "cat-token": OUTSIDER };
// (A made-up key in the shape Coder hides: never a real one.)
const FAKE_KEY = "ghp_" + "Z9".repeat(18);
async function worker(chat, folder) {
  const bucket = memBucket();
  const env = { CODER_ON: "on", CODER_USERS: "ana@example.com,bea@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const authUser = async (r) => PEOPLE[String(r.headers.get("authorization") || "").replace(/^Bearer /, "")] || null;
  const deps = { authUser, coderAllowed: ROUTES.coderAllowed };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer signed-in-token", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's computer" }) }), env, deps);
  const credential = (await reg.json()).credential;
  if (!credential) throw new Error("the desktop app could not be registered");
  const w = { env, deps, bucket, credential, hits: [], outside: [], chat, down: false };
  w.addChat = async (id, more = {}) => bucket.put("coder/" + UID + "/" + id + "/meta.json", JSON.stringify({ ...L.localChatMeta(id, { folder, computer: "Ana's computer", computerId: INSTALL }), ...more }));
  if (!/^priv-/.test(chat)) await w.addChat(chat);
  await bucket.put("coder/" + UID + "/profile.json", JSON.stringify({ email: ME.email }));
  w.fetchFn = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.hostname === "gofarther.dev" && u.pathname === E.ENV_PATH) {
      if (w.down) throw new Error("connect ECONNREFUSED");
      w.hits.push(u.pathname);
      return E.handleLocalEnv(new Request(u.href, { method: init.method || "POST", headers: init.headers, body: init.body }), env, deps);
    }
    // (The account's connectors, asked for at every turn: none here, so any call is answered "not here".)
    if (u.hostname === "gofarther.dev" && u.pathname === "/api/coder/mcp") return new Response("{}", { status: 404 });
    w.outside.push(u.host + u.pathname);
    return new Response("no such address in this test", { status: 404 });
  };
  /** What the page asks (its own routes, sign-in checked): → { status, ...the answer }. */
  w.page = async (method, path, body, token = "signed-in-token") => {
    const r = await ROUTES.handleCoder(new Request("https://gofarther.dev/api/coder" + path, { method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json", "user-agent": "TestBrowser/1.0" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: () => {} }, { authUser, container: () => null, dropMachine: async () => {}, cloudPaused: true });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
    return { ...j, status: r.status };
  };
  w.sent = async () => Promise.all([...bucket.m.keys()].filter((k) => k.startsWith("coder-feedback/")).map(async (k) => JSON.parse(await (await bucket.get(k)).text())));
  w.guides = () => [...bucket.m.keys()].filter((k) => k.startsWith("coder-shared/guide-"));
  w.drafts = () => PL.readFeedback(bucket, UID);
  /** The runner's own way to the Worker, as a chat (its credential and record checked). */
  w.api = (id = chat) => envCaller({ url: "https://gofarther.dev/api/coder/model", headers: { authorization: "Bearer signed-in-token", [L.DESKTOP_HEADER]: credential, "x-coder-local-chat": id } }, w.fetchFn);
  w.queue = (d, id) => w.api(id)({ action: "feedback_queue", ...d });
  return w;
}

// ── A person's computer in a temp folder ──
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "feedbackai-")));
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
// A question card (the role picker): s.onQuestion(card, n) → { picks }, { skip }, { chat }, { stop }, with { bad: [bodies] } tried first.
async function live(s, c, w, calls) {
  const model = { url: "https://gofarther.dev/api/coder/model", token: "signed-in-token", proof: "p", desktop: w.credential, chat: w.chat };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, chat: w.chat, model, send: DRY ? drySend : liveSend, fetchFn: w.fetchFn, env: envFor(c, s.env || {}), platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const t0 = Date.now(), badTried = [];
  const prompt = promptFor(calls, s.sub);
  // (As the page sends a turn: with what the Worker's own local-setup says, the feedback switch among it.)
  const setup = await w.page("GET", "/projects/" + w.chat + "/local-setup");
  const t = await r.call("POST", "/turn", { project: w.chat, text: prompt, messages: [], mode: s.mode || "auto", allowBypass: true, effort: "low", ...(setup.feedbackOff ? { feedbackOff: true } : {}), rules: { allow: s.allow || [], deny: s.deny || [], ...(s.askRules ? { ask: s.askRules } : {}), toolsPage: { ...startingChoices(), ...(s.toolsPage || {}) }, ...(s.trust ? { trust: true } : {}) }, ...(s.turn || {}) });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null, qn = 0; const answered = new Set();
  while (Date.now() - t0 < (s.waitMs || (DRY ? 120_000 : 420_000))) {
    st = (await r.call("GET", "/state?project=" + w.chat + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) {
      answered.add(pid);
      const card = ((st.events || []).filter((e) => e.pid === pid).pop()) || {};
      if (card.type === "question") {
        const a = (s.onQuestion && s.onQuestion(card, qn)) || { skip: true };
        qn++;
        for (const b of a.bad || []) { const x = await r.call("POST", "/answer", { project: w.chat, pid, ...b }); badTried.push(x.status); }
        if (a.stop) await r.call("POST", "/stop", { project: w.chat });
        else if (a.chat) await r.call("POST", "/queue", { project: w.chat, qid: "q" + Math.random().toString(36).slice(2, 10), text: a.chat });
        else if (a.skip) await r.call("POST", "/answer", { project: w.chat, pid, choice: "skip" });
        else await r.call("POST", "/answer", { project: w.chat, pid, choice: "answers", answers: a.picks });
      } else {
        const choice = typeof s.answer === "function" ? s.answer(card) : s.answer || "yes";
        await r.call("POST", "/answer", { project: w.chat, choice, pid, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) });
      }
    }
    await sleep(100);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project: w.chat }).catch(() => null);
  return { c, w, r, st, prompt, badTried, ev: (st && st.events) || [], ms: Date.now() - t0 };
}
function promptFor(calls, sub) {
  const show = (list) => list.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args, (key, v) => (key === "prompt" && sub ? v + " " + promptFor(sub) : v))).join("\n");
  return "Tool test. Make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added or fixed; the feedback is a test and goes nowhere; load a tool with tool_search first when it is not loaded; don't use any other tool; don't retry or fix one that fails or is refused, go on with the next; when a card asks, wait for it):\n" + show(calls) + "\nThen give a short table: call number → what came back (a few words each).";
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Which call the model made for each one asked for: the same tool, the same arguments; failing that, the next of that tool. */
function matchCalls(calls, conv = "main") {
  const made = [...seen.calls.values()].filter((x) => x.conv === conv).map((x) => ({ ...x, reply: seen.replies.get(x.id) })), used = new Set();
  let last = -1;
  return calls.map(([tool, args]) => {
    let k = made.findIndex((x, i) => !used.has(i) && x.name === tool && same(x.args, args));
    if (k < 0) k = made.findIndex((x, i) => !used.has(i) && i > last && x.name === tool);
    if (k < 0) return null;
    used.add(k); last = Math.max(last, k);
    return made[k];
  });
}
function transcript(o) {
  const lines = [];
  for (const x of seen.calls.values()) { lines.push("> " + (x.conv === "helper" ? "(helper) " : "") + "[" + x.name + "] " + JSON.stringify(x.args).slice(0, 300)); lines.push("  -> " + String(seen.replies.get(x.id) ?? "(no answer)").slice(0, 500).replace(/\n/g, "\n     ")); }
  for (const e of o.ev) if (!["user", "bash", "result", "done", "text", "thinking"].includes(e.type)) lines.push("  (" + e.type + ") " + JSON.stringify(e).slice(0, 300));
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s");
  return lines.join("\n");
}
function clean(c) { try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(100); clean(o.c); }

// ── Expectations ── a call: [tool, args, name, expect(made, o) → [pass, detail]].
const R = (x) => String((x && x.reply) || "");
const cut = (s, n = 220) => String(typeof s === "string" ? s : JSON.stringify(s)).slice(0, n);
const has = (re) => (x) => [!!x && re.test(R(x)), cut(R(x))];
const all = (...fs) => (x, o) => { const r = fs.map((f) => f(x, o)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean).join(" · ").slice(0, 300)]; };
const refused = (re) => (x) => [!!x && /error|denied|permission|refused|no such tool/i.test(R(x).slice(0, 200)) && !/^Draft (saved|queued)/.test(R(x)) && (!re || re.test(R(x))), cut(R(x))];
const cards = (o) => o.ev.filter((e) => e.type === "feedback");
const counts = (o) => o.ev.filter((e) => e.type === "feedback_count");
const perms = (o) => o.ev.filter((e) => e.type === "permission");
const roles = (o) => o.ev.filter((e) => e.type === "question" && e.kind === "role_picker");
const cardFor = (title) => (x, o) => { const e = cards(o).find((y) => y.title === title); return [!!e && !!e.draftId, e ? cut(e) : "no draft card"]; };
const SAVED = /Draft saved for the owner's review as a card in the chat\. Nothing has been sent/;
const fb = (n, more = {}) => ({ title: "Report " + n, details: "What happened in case " + n + ".", ...more });
const ROLE = (k) => ({ picks: [{ options: [k], other: "" }] });
const plugins = async (w) => (await PL.readPlugins(w.bucket, UID)).map((p) => p.name).sort();

// ── The scenarios ──
// With a model: id, what, mode, deny/askRules/toolsPage, setup(c, w), calls, sub (a helper's calls), after(o). `direct`: no model, a
// function (c, w) → checks, run only in the scripted way.
const one = (title) => [["send_feedback", { title, area: "test", details: "What happened: " + title + "." }]];
const quietDraft = (title) => (x, o) => [SAVED.test(R(x)) && cards(o).some((e) => e.title === title) && perms(o).length === 0, "permission cards " + perms(o).length + " · " + cut(R(x), 120)];
const noDraft = async (o) => ["nothing drafted, no card", (await o.w.drafts()).length === 0 && cards(o).length === 0, (await o.w.drafts()).length + " drafts, " + cards(o).length + " cards"];
const fbBlocked = (id, what, more) => ({ id, what, ...more, calls: () => [...(more.deny ? [["tool_search", { query: "select:send_feedback" }, what + ": the tool is not offered", (x) => [/No matching/.test(R(x)), cut(R(x), 120)]]] : []), ["send_feedback", one("Blocked " + id)[0][1], what + ": refused", refused()]], after: async (o) => [await noDraft(o)] });
const roleBlocked = (id, what, more) => ({ id, what, ...more, calls: () => [["show_onboarding_role_picker", {}, what + ": refused, no picker", (x, o) => [refused()(x)[0] && roles(o).length === 0, roles(o).length + " pickers · " + cut(R(x))]]], after: () => (more.trust ? [] : [[what + ": the tool is not offered", !(seen.tools.main || []).includes("show_onboarding_role_picker"), ""]]) });
const hookFile = (c, matcher) => put(c.p(".coder", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher, hooks: [{ type: "command", command: "echo HOOK-SAYS-NO >&2; exit 2" }] }] } }));
const HELPER = "[[helper]] Tool test for a helper.";
const SCEN = [
  {
    id: "fb-params", what: "send_feedback: each parameter missing, blank, of the wrong type, unknown and too long; one with all three",
    calls: () => [
      ["send_feedback", { details: "No title given." }, "no title: refused", refused(/title/)],
      ["send_feedback", { title: "   ", details: "Blank title." }, "a blank title: refused", refused(/title/)],
      ["send_feedback", { title: "No details" }, "no details: refused", refused(/details/)],
      ["send_feedback", { title: "Blank details", details: " \n " }, "blank details: refused", refused(/details/)],
      ["send_feedback", { title: 42, details: "A number as the title." }, "title a number: refused", refused(/title/)],
      ["send_feedback", { title: "Object details", details: { a: 1 } }, "details an object: refused", refused(/details/)],
      ["send_feedback", { title: "All three", area: "grep", details: "It took 61 s.\nExpected: under 5 s." }, "title, area and details: a draft card with all three, nothing sent", all(has(SAVED), cardFor("All three"))],
      ["send_feedback", { title: "Unknown key", details: "It has a priority.", priority: "high" }, "an unknown parameter (its schema: additionalProperties false): refused", refused(/priority|unknown|unexpected/i)],
      ["send_feedback", { title: "T".repeat(260), area: "a".repeat(90), details: "d".repeat(8100) }, "title over 200, area over 80, details over 8,000: Coder is told they were cut", has(/cut|shorten|at most|too long|limit/i)],
    ],
    after: async (o) => {
      const d = await o.w.drafts(), long = d.find((x) => /^TTT/.test(x.title));
      return [
        ["queue: too long is kept cut to 200, 80 and 8,000", !DRY || !!long && long.title.length === 200 && long.area.length === 80 && long.details.length === 8000, long ? [long.title.length, long.area.length, long.details.length].join(", ") : DRY ? "none" : "left to the scripted run"],
        ["queue: a refused call queues nothing", d.every((x) => !/Blank|Object/.test(x.title)), d.map((x) => x.title.slice(0, 20)).join(", ")],
        ["nothing is sent by the tool itself", (await o.w.sent()).length === 0, ""],
      ];
    },
  },
  {
    id: "fb-secret", what: "send_feedback: a key in the title and details; a made-up one", dryOnly: true,
    calls: () => [["send_feedback", { title: "Key " + FAKE_KEY, area: "keys", details: "I ran it with " + FAKE_KEY + " and it failed." }, "a key-shaped value: hidden on the card and in the queue", (x, o) => { const e = cards(o)[0]; return [!!e && !JSON.stringify(e).includes(FAKE_KEY) && /hidden/.test(e.title + e.details), cut(e || "no card")]; }]],
    after: async (o) => [["queue: the key is not stored", !JSON.stringify(await o.w.drafts()).includes(FAKE_KEY), ""]],
  },
  {
    id: "fb-cap", what: "send_feedback: four in one chat: three cards, then a count",
    calls: () => [1, 2, 3].map((n) => ["send_feedback", fb(n), "draft " + n + ": a card", all(has(SAVED), cardFor("Report " + n))]).concat([["send_feedback", fb(4), "draft 4: queued, shown only as a count", (x, o) => [/already showed 3 draft cards/.test(R(x)) && counts(o).length === 1 && counts(o)[0].queued === 4 && cards(o).length === 3, cut(R(x)) + " · count " + JSON.stringify(counts(o))]]]),
  },
  {
    id: "fb-otherchats", what: "send_feedback in a chat of its own, with three drafts already waiting from other chats",
    setup: async (c, w) => { for (const n of [1, 2, 3]) { await w.addChat("local-other" + n); await w.queue(fb("other " + n), "local-other" + n); } },
    calls: () => [["send_feedback", fb("mine"), "this chat's first draft: a card (the limit is three cards a chat)", all(has(SAVED), cardFor("Report mine"))]],
  },
  {
    id: "fb-queue", what: "send_feedback with ten drafts queued: the eleventh drops the oldest", dryOnly: true,
    setup: async (c, w) => { for (let n = 1; n <= 10; n++) await w.queue(fb("old " + n)); },
    calls: () => [["send_feedback", fb("eleven"), "the 11th: queued", has(/queued|saved/i)]],
    after: async (o) => { const d = await o.w.drafts(); return [["queue: ten, the oldest gone, the new one last", d.length === 10 && d[0].title === "Report old 2" && d[9].title === "Report eleven", d.map((x) => x.title).join(", ")]]; },
  },
  { id: "fb-manual", what: "send_feedback in Manual", mode: "default", calls: () => [[...one("In Manual")[0], "Manual: a draft card, no permission card", quietDraft("In Manual")]] },
  { id: "fb-plan", what: "send_feedback in Plan", mode: "plan", calls: () => [[...one("In Plan")[0], "Plan: a draft card, no permission card", quietDraft("In Plan")]] },
  fbBlocked("fb-deny-cc", "a deny rule SendFeedback", { deny: ["SendFeedback"] }),
  fbBlocked("fb-deny-own", "a deny rule send_feedback", { deny: ["send_feedback"] }),
  fbBlocked("fb-page-never-auto", "the Permissions page's Never, Auto list", { toolsPage: { "auto:sendfeedback": "deny" } }),
  fbBlocked("fb-page-never-manual", "the Permissions page's Never, Manual list", { mode: "default", toolsPage: { sendfeedback: "deny" }, dryOnly: true }),
  fbBlocked("fb-hook", "a PreToolUse hook on SendFeedback that blocks", { trust: true, dryOnly: true, setup: (c) => hookFile(c, "SendFeedback") }),
  ...[["fb-ask-cc", "an ask rule SendFeedback", { askRules: ["SendFeedback"] }], ["fb-ask-own", "an ask rule send_feedback", { askRules: ["send_feedback"] }], ["fb-page-ask", "the Permissions page's Ask", { toolsPage: { sendfeedback: "ask" } }]].map(([id, what, more]) => ({
    id, what, mode: "default", dryOnly: true, ...more, calls: () => [[...one("Asked " + id)[0], what + ": one permission card; Yes drafts it", (x, o) => [perms(o).length === 1 && SAVED.test(R(x)), perms(o).length + " cards: " + perms(o).map((e) => e.what).join(" / ") + " · " + cut(R(x), 120)]]],
  })),
  { id: "fb-ask-no", what: "an ask rule SendFeedback, answered No", mode: "default", dryOnly: true, answer: "no", askRules: ["SendFeedback"], calls: () => [], raw: [one("Asked, No")[0]], after: async (o) => [await noDraft(o)] },
  {
    id: "fb-off", what: "the switch AI-drafted feedback off: the tool is gone from the next message",
    setup: async (c, w) => { await w.page("POST", "/feedback/settings", { off: true }); },
    calls: () => [["tool_search", { query: "select:send_feedback" }, "tool_search does not find it", (x) => [!!x && !/"?send_feedback"?.*(description|loaded)/i.test(R(x)) && !(seen.tools.main || []).includes("send_feedback"), cut(R(x))]], ["send_feedback", fb("off"), "called anyway: refused", refused()]],
    after: async (o) => [await noDraft(o)],
  },
  {
    id: "fb-off-late", what: "the switch turned off while a turn runs", dryOnly: true, staleOff: true,
    calls: () => [["send_feedback", fb("late"), "refused by the server's own check", has(/turned drafted feedback off; nothing was drafted/)]], after: async (o) => [await noDraft(o)],
  },
  {
    id: "fb-down", what: "send_feedback when Coder's server can't be reached", dryOnly: true, setup: (c, w) => { w.lateDown = true; },
    calls: () => [["send_feedback", fb("down"), "Coder is told the draft was not queued", (x) => [!!x && !SAVED.test(R(x)), cut(R(x))]]],
    after: async (o) => [["the card can be sent or written again (it has a draft to act on)", !!(cards(o)[0] && cards(o)[0].draftId), cut(cards(o)[0] || "no card")]],
  },
  {
    id: "fb-private", what: "send_feedback in a private chat (nothing of it is kept on Coder's servers)", priv: true, dryOnly: true,
    calls: () => [["send_feedback", fb("private"), "answered", (x) => [!!x && R(x).length > 0, cut(R(x))]]],
    after: async (o) => [["nothing of the private chat is stored on the server", (await o.w.drafts()).length === 0, (await o.w.drafts()).length + " drafts stored"]],
  },
  {
    id: "fb-helper", what: "send_feedback from a helper the chat waits for", sub: [["send_feedback", fb("helper")]],
    calls: () => [["agent", { description: "feedback helper", prompt: HELPER, subagent_type: "general-purpose", run_in_background: false }, "the helper ran", (x) => [!!x && R(x).length > 0, cut(R(x), 120)]]],
    after: async (o) => {
      const d = await o.w.drafts(), x = matchCalls([["send_feedback", fb("helper")]], "helper")[0];
      return [["the helper's draft is queued", d.length === 1, d.length + " · " + cut(R(x))], ["its card shows in the chat, as the helper is told", cards(o).length === 1, cards(o).length + " cards; the helper was told: " + cut(R(x), 120)]];
    },
  },
  {
    id: "fb-helper-bg", what: "send_feedback from a background helper", dryOnly: true, sub: [["send_feedback", fb("bg helper")]],
    calls: () => [["agent", { description: "feedback helper", prompt: HELPER, subagent_type: "general-purpose", run_in_background: true }, "started", (x) => [!!x, cut(R(x), 120)]]],
    waitAfter: 3000,
    after: async (o) => [["a background helper has no send_feedback (nothing queued)", (await o.w.drafts()).length === 0 && !(seen.tools.helper || []).includes("send_feedback"), (await o.w.drafts()).length + " drafts"]],
  },
  // ── share_onboarding_guide, as a chat reaches it ──
  {
    id: "share-chat", what: "share_onboarding_guide in a local chat (every chat is one), ONBOARDING.md there",
    setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n\nRun npm test.\n"); },
    calls: () => [["tool_search", { query: "select:share_onboarding_guide" }, "tool_search finds and loads it", (x) => [(seen.tools.main || []).includes("share_onboarding_guide"), cut(R(x))]], ["share_onboarding_guide", {}, "asks on one card, then gives a link", (x, o) => [/\?share=guide-/.test(R(x)) && perms(o).length === 1 && /ONBOARDING\.md/.test(perms(o)[0].what), perms(o).length + " cards · " + cut(R(x))]]],
    after: async (o) => {
      const s = await o.w.page("GET", "/projects/" + o.w.chat + "/local-setup?slash=" + encodeURIComponent("/team-onboarding"));
      const told = /call share_onboarding_guide/.test(String(s.turn && s.turn.text));
      const id = (/share=(guide-[0-9a-f]{16})/.exec(JSON.stringify(o.ev.filter((e) => e.type === "guide_shared"))) || [])[1] || "", open = await o.w.page("GET", "/shared/" + id, null, "bea-token"), stop = await o.w.page("DELETE", "/shared/" + id), gone = await o.w.page("GET", "/shared/" + id, null, "bea-token");
      return [["its card has the link; the page names the project; Stop sharing takes it down", open.status === 200 && open.shared.project === "proj" && stop.status === 200 && gone.status === 404, id + ": " + open.status + " " + JSON.stringify(open.shared) + ", stop " + stop.status + ", then " + gone.status], ["/team-onboarding asks only for tools the chat has", !told || (seen.tools.main || []).includes("share_onboarding_guide"), "its text " + (told ? "tells Coder to call share_onboarding_guide" : "names no missing tool")]];
    },
  },
  {
    id: "share-skip", what: "share_onboarding_guide in a scheduled run set to skip what it would ask", dryOnly: true, turn: { skipAsks: true }, setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); },
    calls: () => [["share_onboarding_guide", {}, "nobody to ask: no card, not shared", (x, o) => [!!x && perms(o).length === 0 && !/share=guide-/.test(R(x)) && o.w.guides().length === 0, cut(R(x))]]],
  },
  {
    id: "share-args", what: "share_onboarding_guide with an unknown parameter, and in a chat whose rules keep the guide from being read", dryOnly: true, deny: ["Read(./docs/**)"], setup: (c) => { put(c.p("docs", "ONBOARDING.md"), "# Welcome\n"); },
    calls: () => [["share_onboarding_guide", { file: "README.md" }, "an unknown parameter (it takes none): refused, no card", (x, o) => [/InputValidationError: share_onboarding_guide failed.*An unexpected parameter `file` was provided/s.test(R(x)) && perms(o).length === 0, cut(R(x))]], ["share_onboarding_guide", {}, "a guide a Read deny rule covers: refused, no card", (x, o) => [/permission rules keep docs\/ONBOARDING\.md/.test(R(x)) && perms(o).length === 0 && o.w.guides().length === 0, cut(R(x))]]],
  },
  ...[["share-never-manual", "the Permissions page's Never, Manual list", { mode: "default", toolsPage: { shareguide: "deny" } }], ["share-never-auto", "the Permissions page's Never, Auto list", { toolsPage: { "auto:shareguide": "deny" } }], ["share-deny", "a deny rule ShareOnboardingGuide", { deny: ["ShareOnboardingGuide"] }]].map(([id, what, more]) => ({
    id, what: "share_onboarding_guide: " + what, dryOnly: true, ...more, setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); }, calls: () => [["share_onboarding_guide", {}, what + ": refused, no card", (x, o) => [refused()(x)[0] && perms(o).length === 0 && o.w.guides().length === 0, cut(R(x))]]],
  })),
  {
    id: "share-manual", what: "share_onboarding_guide in Manual, its row on Ask", dryOnly: true, mode: "default", setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); },
    calls: () => [["share_onboarding_guide", {}, "one card, not two", (x, o) => [perms(o).length === 1 && /share=guide-/.test(R(x)), perms(o).length + " cards"]]],
  },
  {
    id: "share-no", what: "share_onboarding_guide answered No", dryOnly: true, answer: "no", setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); }, calls: () => [], raw: [["share_onboarding_guide", {}]],
    after: async (o) => [["one card, nothing shared", perms(o).length === 1 && o.w.guides().length === 0, perms(o).length + " cards"]],
  },
  {
    id: "share-private", what: "share_onboarding_guide in a private chat (nothing of it is kept on Coder's servers)", priv: true, dryOnly: true, setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); },
    calls: () => [["share_onboarding_guide", {}, "refused, no card, nothing stored", (x, o) => [/private chat/.test(R(x)) && perms(o).length === 0 && o.w.guides().length === 0, cut(R(x))]]],
  },
  {
    id: "share-helper", what: "share_onboarding_guide from a helper the chat waits for", dryOnly: true, setup: (c) => { put(c.p("ONBOARDING.md"), "# Welcome\n"); }, sub: [["share_onboarding_guide", {}]],
    calls: () => [["agent", { description: "guide helper", prompt: HELPER, subagent_type: "general-purpose", run_in_background: false }, "the helper ran", (x) => [!!x, cut(R(x), 120)]]],
    after: async (o) => [["the owner is asked, and the link's card shows in the chat", perms(o).length === 1 && o.ev.filter((e) => e.type === "guide_shared").length === 1, perms(o).length + " cards · " + cut(o.ev.filter((e) => e.type === "guide_shared"))]],
  },
  // ── show_onboarding_role_picker ──
  {
    id: "role-chips", what: "the role picker: every chip, bad answers, an unknown parameter",
    onQuestion: (card, n) => (n === 0 ? { bad: [{ choice: "answers", answers: [{ options: [4] }] }, { choice: "answers", answers: [{ options: [-1] }] }, { choice: "answers", answers: [{ other: "o".repeat(32769) }] }], ...ROLE(0) } : ROLE(n % 4)),
    calls: () => ["Frontend", "Backend", "Full-stack", "DevOps"].map((label, k) => ["show_onboarding_role_picker", {}, "chip " + label + ": returns the role; its plugin installed", (x) => [R(x).startsWith(JSON.stringify({ role: label, installed: ROLE_OPTIONS[k].plugin })), cut(R(x))]])
      .concat([["show_onboarding_role_picker", { role: "Backend" }, "an unknown parameter (it takes none): refused", refused(/unexpected|unknown|role/)]]),
    after: async (o) => {
      const con = (await readConnectors(o.w.bucket, UID)).map((x) => x.name).sort().join(", ");
      return [
        ["the picker: one question, four chips with a description each", roles(o).length >= 4 && roles(o)[0].questions[0].options.length === 4 && roles(o)[0].questions[0].options.every((q) => q.label && q.description), cut(roles(o)[0] || "none")],
        ["bad answers refused (chip 5, chip -1, 32,769 characters)", o.badTried.length === 3 && o.badTried.every((s) => s === 400), o.badTried.join(", ")],
        ["the picker names each role's plugin, and the connectors it adds", same(roles(o)[0] && roles(o)[0].questions[0].options.map((q) => [q.plugin, (q.connectors || []).join(",")]), [["frontend", ""], ["database", "Neon,Supabase"], ["code-review", ""], ["monitoring", "Sentry,Cloudflare"]]), cut(roles(o)[0] || "none")],
        ["account: the four plugins", same(await plugins(o.w), ["code-review", "database", "frontend", "monitoring"]), (await plugins(o.w)).join(", ")],
        ["account: their connectors were added", /Cloudflare.*Neon.*Sentry.*Supabase/.test(con), con],
        ["no permission card", perms(o).length === 0, perms(o).length + " cards"],
      ];
    },
  },
  {
    id: "role-words", what: "the role picker: a typed role, one that is a chip's own name, too long, nothing picked, Skip, a message typed instead",
    onQuestion: (card, n) => [{ picks: [{ options: [], other: "Data scientist" }] }, { picks: [{ options: [], other: "frontend" }] }, { picks: [{ options: [], other: "r".repeat(150) }] }, { picks: [{ options: [], other: "" }] }, { skip: true }, { chat: "Not now, fix the bug first." }][n],
    calls: () => [
      ["show_onboarding_role_picker", {}, "typed Data scientist: { role }, no plugin", (x) => [R(x).startsWith('{"role":"Data scientist"}') && !/installed"/.test(R(x)), cut(R(x))]],
      ["show_onboarding_role_picker", {}, "typed frontend (a chip's own name): its plugin installed", has(/^\{"role":"Frontend","installed":"frontend"\}/)],
      ["show_onboarding_role_picker", {}, "typed 150 characters: taken, cut to 100", (x) => [R(x).startsWith('{"role":"' + "r".repeat(100) + '"}'), cut(R(x))]],
      ["show_onboarding_role_picker", {}, "answered with nothing picked: {}", (x) => [R(x) === "{}", cut(R(x))]],
      ["show_onboarding_role_picker", {}, "Skip: { dismissed: true }", (x) => [R(x) === '{"dismissed":true}', cut(R(x))]],
      ["show_onboarding_role_picker", {}, "a message typed instead: dismissed, with the words", (x) => [/"dismissed":true/.test(R(x)) && /fix the bug first/.test(R(x)), cut(R(x))]],
    ],
    after: async (o) => [["nothing is installed by Skip, a message or a role with no plugin", (await plugins(o.w)).filter((n) => n !== "frontend").length === 0, (await plugins(o.w)).join(", ") || "none"]],
  },
  {
    id: "role-again", what: "the role picker: a role whose plugin is already installed", dryOnly: true, setup: async (c, w) => { await PL.installPlugin(w.bucket, UID, "frontend"); },
    onQuestion: () => ROLE(0), calls: () => [["show_onboarding_role_picker", {}, "the role comes back, no error", (x) => [/^\{"role":"Frontend"/.test(R(x)) && !/error/i.test(R(x)), cut(R(x))]]], after: async (o) => [["installed once", (await plugins(o.w)).length === 1, ""]],
  },
  {
    id: "role-down", what: "the role picker when Coder's server can't be reached", dryOnly: true, setup: (c, w) => { w.lateDown = true; }, onQuestion: () => ROLE(1),
    calls: () => [["show_onboarding_role_picker", {}, "the role comes back, saying the plugin was not installed", (x) => [/^\{"role":"Backend"\}\n/.test(R(x)) && /could not be reached/.test(R(x)), cut(R(x))]]],
  },
  { id: "role-stop", what: "Stop while the picker waits", dryOnly: true, onQuestion: () => ({ stop: true }), calls: () => [], raw: [["show_onboarding_role_picker", {}]], after: async (o) => [["the turn ends stopped, nothing installed", /stop/i.test(String(o.st && o.st.result && o.st.result.status)) && (await plugins(o.w)).length === 0, "status " + (o.st && o.st.result && o.st.result.status)]] },
  { id: "role-manual", what: "the role picker in Manual", mode: "default", dryOnly: true, onQuestion: () => ROLE(0), calls: () => [["show_onboarding_role_picker", {}, "Manual: the picker, no permission card before it", (x, o) => [/"role":"Frontend"/.test(R(x)) && perms(o).length === 0, perms(o).length + " cards · " + cut(R(x), 120)]]] },
  { id: "role-plan", what: "the role picker in Plan", mode: "plan", onQuestion: () => ROLE(0), calls: () => [["show_onboarding_role_picker", {}, "Plan: the picker shows and the role comes back", has(/"role":"Frontend"/)]], after: async (o) => [["Plan: nothing is installed while planning", (await plugins(o.w)).length === 0, (await plugins(o.w)).join(", ") + " installed"]] },
  roleBlocked("role-deny-cc", "a deny rule ShowOnboardingRolePicker", { deny: ["ShowOnboardingRolePicker"] }),
  roleBlocked("role-deny-own", "a deny rule show_onboarding_role_picker", { deny: ["show_onboarding_role_picker"], dryOnly: true }),
  roleBlocked("role-page-never-auto", "the Permissions page's Never, Auto list", { toolsPage: { "auto:rolepicker": "deny" } }),
  roleBlocked("role-page-never-manual", "the Permissions page's Never, Manual list", { mode: "default", toolsPage: { rolepicker: "deny" }, dryOnly: true }),
  roleBlocked("role-hook", "a PreToolUse hook on ShowOnboardingRolePicker that blocks", { trust: true, dryOnly: true, setup: (c) => hookFile(c, "ShowOnboardingRolePicker") }),
  ...[["role-ask-cc", "an ask rule ShowOnboardingRolePicker", { askRules: ["ShowOnboardingRolePicker"] }], ["role-page-ask", "the Permissions page's Ask", { toolsPage: { rolepicker: "ask" } }]].map(([id, what, more]) => ({
    id, what, mode: "default", dryOnly: true, ...more, onQuestion: () => ROLE(0), calls: () => [["show_onboarding_role_picker", {}, what + ": one permission card, then the picker", (x, o) => [perms(o).length === 1 && roles(o).length === 1 && /"role":"Frontend"/.test(R(x)), perms(o).length + " cards: " + perms(o).map((e) => e.what).join(" / ") + ", " + roles(o).length + " pickers"]]],
  })),
  {
    id: "role-scheduled", what: "the role picker in a scheduled run set to skip what it would ask", dryOnly: true, turn: { skipAsks: true }, onQuestion: () => ROLE(0),
    calls: () => [["ask_user", { questions: [{ question: "Which?", header: "Q", options: [{ label: "A", description: "a" }, { label: "B", description: "b" }] }] }, "(for comparison) a question is skipped, no card", (x, o) => [!!x && o.ev.filter((e) => e.type === "question" && !e.kind).length === 0, cut(R(x))]], ["show_onboarding_role_picker", {}, "the picker is skipped too: nobody is there", (x, o) => [roles(o).length === 0, roles(o).length + " pickers · " + cut(R(x))]]],
  },
  {
    id: "role-deny-instead", what: "the role picker when the computer's settings refuse instead of asking", dryOnly: true, onQuestion: () => ROLE(0), setup: (c) => put(join(c.home, ".coder", "settings.json"), JSON.stringify({ permissions: { denyInsteadOfPrompting: true } })),
    calls: () => [["show_onboarding_role_picker", {}, "no picker shows, not offered", (x, o) => [roles(o).length === 0 && !(seen.tools.main || []).includes("show_onboarding_role_picker"), roles(o).length + " pickers · " + cut(R(x))]]],
  },
  {
    id: "role-helper", what: "the role picker from a helper the chat waits for (its question could not show)", dryOnly: true, sub: [["show_onboarding_role_picker", {}]], onQuestion: () => ROLE(0),
    calls: () => [["agent", { description: "role helper", prompt: HELPER, subagent_type: "general-purpose", run_in_background: false }, "the helper ran", (x) => [!!x, cut(R(x), 120)]]],
    after: async (o) => { const x = matchCalls([["show_onboarding_role_picker", {}]], "helper")[0]; return [["a helper isn't offered the picker; called anyway, it is refused and none shows", roles(o).length === 0 && !(seen.tools.helper || []).includes("show_onboarding_role_picker") && /no such tool/i.test(R(x)), roles(o).length + " pickers · " + cut(R(x))]]; },
  },

  // ── NO MODEL: what a send carries, the drafts' own rules, and a shared guide's whole life ──
  {
    id: "send-content", what: "exactly what a send carries: without the conversation, with it, edited, a report of the person's own",
    direct: async (c, w) => {
      const EV = [{ type: "user", text: "My key is " + FAKE_KEY + ", use it" }, { type: "bash", id: "b1", tool: "read", command: "secret.txt" }, { type: "result", id: "b1", code: 0, output: "FILE-CONTENT-LINE" }, { type: "thinking", text: "THOUGHT-WORDS" }, { type: "done", text: "Done, see app.js" }, { type: "user", text: "u".repeat(5000) }];
      const sv = await w.page("POST", "/projects/" + w.chat + "/local-save", { events: EV, title: "Chat" });
      const last = async () => (await w.sent()).sort((a, b) => a.at - b.at || 0).pop();
      const q1 = await w.queue({ title: "T1", area: "a", details: "D1" });
      const s1 = await w.page("POST", "/feedback/" + q1.id + "/send", { project: w.chat, transcript: false, model: "grok-4.7" });
      const r1 = await last();
      const q2 = await w.queue({ title: "T2", details: "D2" });
      const s2 = await w.page("POST", "/feedback/" + q2.id + "/send", { project: w.chat, transcript: true, model: "grok-4.7" });
      const r2 = (await w.sent()).find((x) => x.title === "T2") || {};
      const words = JSON.stringify(r2.transcript || []);
      const q3 = await w.queue({ title: "T3", area: "x", details: "D3" });
      await w.page("POST", "/feedback/" + q3.id + "/send", { edit: { title: "T3 new", area: "", details: "D3 with " + FAKE_KEY } });
      const r3 = (await w.sent()).find((x) => x.title === "T3 new") || {};
      const q4 = await w.queue({ title: "T4", details: "D4" });
      const s4 = await w.page("POST", "/feedback/" + q4.id + "/send", { edit: { title: " " } });
      const wr = await w.page("POST", "/feedback/write", { title: "Mine", details: "My words" });
      const bad = await w.page("POST", "/feedback/write", { title: "", details: "x" });
      await w.page("POST", "/feedback/write", { title: "Keyed " + FAKE_KEY, area: FAKE_KEY, details: "x " + FAKE_KEY }); const wk = (await w.sent()).find((x) => /^Keyed/.test(x.title)) || {};
      await w.page("POST", "/feedback/write", { title: "Cut", details: "d".repeat(7985) + " " + FAKE_KEY }); const wcut = (await w.sent()).find((x) => x.title === "Cut") || {};
      return [
        ["the chat's steps were saved", sv.status === 200, "status " + sv.status],
        ["Send with no conversation: title, area, details, app version, system, model, account id and time; nothing else", same(Object.keys(r1).sort(), ["area", "at", "details", "env", "receipt", "title", "uid"]) && same(Object.keys(r1.env).sort(), ["model", "os", "version"]), Object.keys(r1).join(", ") + " · env " + JSON.stringify(r1.env)],
        ["Send: a receipt, and the draft leaves the queue", s1.ok === true && /^fbr_[0-9a-f]{16}$/.test(s1.receipt) && !(await w.drafts()).some((d) => d.id === q1.id), s1.receipt],
        ["the version it names is the app's own, not a fixed old date", !!r1.env && r1.env.version !== "2026.11.23", r1.env && r1.env.version],
        ["with the conversation: the person's messages and Coder's answers only; no command output, file content or thinking", s2.transcript === true && r2.transcript.length === 3 && !/FILE-CONTENT-LINE|THOUGHT-WORDS|secret\.txt/.test(words), (r2.transcript || []).map((t) => t.type).join(", ")],
        ["with the conversation: each message at most 4,000 characters", r2.transcript.every((t) => t.text.length <= 4000), ""],
        ["with the conversation: a key in a message is hidden", !words.includes(FAKE_KEY), words.includes(FAKE_KEY) ? "the made-up key went as typed" : "hidden"],
        ["Review's edits are what is sent; a cleared area is left out", r3.title === "T3 new" && r3.area === undefined, cut(Object.keys(r3))],
        ["a key in a report's title, area or details is hidden, and one cut in half by the length limit", !JSON.stringify([wk, wcut]).includes("ghp_Z9"), cut([wk.title, wk.area, String(wcut.details).slice(-40)])],
        ["a key typed into the details is hidden", !JSON.stringify(r3).includes(FAKE_KEY), JSON.stringify(r3).includes(FAKE_KEY) ? "sent as typed" : "hidden"],
        ["an edit that clears the title: refused, the draft kept", s4.status === 400 && (await w.drafts()).some((d) => d.id === q4.id), s4.status + " " + s4.error],
        ["a report of the person's own: sent; with no title: refused", wr.ok === true && bad.status === 400, wr.status + ", " + bad.status],
        ["the folder and the chat's name are not in any report", !JSON.stringify(await w.sent()).includes(c.proj), ""],
      ];
    },
  },
  {
    id: "send-scope", what: "which conversations go: this chat, 24 hours, 7 days; another person's chat; a chat with nothing saved; too big; a private chat",
    direct: async (c, w) => {
      const H = 3600_000, now = Date.now();
      const chat = async (id, more, text) => { await w.addChat(id, more); await w.bucket.put("coder/" + UID + "/" + id + "/events.json", JSON.stringify([{ type: "user", text }])); };
      await chat(w.chat, { at: now }, "HERE"); await chat("local-day", { at: now - 5 * H }, "FIVE-HOURS"); await chat("local-week", { at: now - 72 * H }, "THREE-DAYS"); await chat("local-old", { at: now - 200 * H }, "OLD"); await chat("local-else", { at: now, folder: "/another/folder" }, "ELSEWHERE");
      await chat("local-othercomputer", { at: now, computerId: "f".repeat(32), computer: "Work PC" }, "OTHER-COMPUTER");
      await w.bucket.put("coder/" + OTHER + "/local-bea/meta.json", JSON.stringify({ id: "local-bea", where: "local", folder: c.proj, at: now })); await w.bucket.put("coder/" + OTHER + "/local-bea/events.json", JSON.stringify([{ type: "user", text: "BEAS-WORDS" }]));
      const go = async (body) => { const t = "S" + Math.random(); const r = await w.page("POST", "/feedback/write", { title: t, details: "d", transcript: true, ...body }); const rec = (await w.sent()).find((x) => x.title === t) || {}; return { r, rec, words: (rec.transcript || []).map((x) => x.text).sort().join(",") }; };
      const a = await go({ project: w.chat, scope: "chat" }), b = await go({ project: w.chat, scope: "day" }), d = await go({ project: w.chat, scope: "week" }), e = await go({ project: w.chat, scope: "year" });
      const bea = await go({ project: "local-bea" });
      await w.addChat("local-empty"); const none = await go({ project: "local-empty" });
      const priv = await go({ project: "priv-abcdefghij012345" });
      await w.bucket.put("coder/" + UID + "/local-big/events.json", JSON.stringify(Array.from({ length: 400 }, (_, k) => ({ type: "user", text: k + "x".repeat(3990) })))); await w.addChat("local-big"); const big = await go({ project: "local-big" });
      return [
        ["This chat only: this chat", a.words === "HERE", a.words],
        ["24 hours: this project's chats of the last day", /FIVE-HOURS/.test(b.words) && !/THREE-DAYS|OLD|ELSEWHERE/.test(b.words), b.words],
        ["7 days: of the last week", /THREE-DAYS/.test(d.words) && !/OLD|ELSEWHERE/.test(d.words), d.words],
        ["an unknown scope: this chat only", e.words === "HERE" && e.rec.scope === "chat", e.words],
        ["another account's chat: none of its words", !/BEAS/.test(bea.words), bea.words || "nothing"],
        ["this project means this folder on this computer (not the same path on another one)", !/OTHER-COMPUTER/.test(b.words), b.words],
        ["a chat with nothing saved on the server: the person is told no conversation went", none.r.transcript !== true, "transcript: " + none.r.transcript + ", " + (none.rec.transcript || []).length + " messages"],
        ["a private chat (never on the server): the person is told no conversation went", priv.r.transcript !== true, "transcript: " + priv.r.transcript + ", " + (priv.rec.transcript || []).length + " messages"],
        ["over 900,000 bytes: sent without the conversation, and it says so", big.r.ok === true && big.r.transcriptDropped === true && !big.rec.transcript, JSON.stringify(big.r)],
      ];
    },
  },
  {
    id: "drafts", what: "the drafts' queue and card states: list, discard, expiry, a gone draft, two sends at once, two drafts at once, a reload, sign-in",
    direct: async (c, w) => {
      const a = await w.queue(fb("a")), b = await w.queue({ ...fb("b"), keepDays: 2 });
      const list = await w.page("GET", "/feedback");
      const at = async (id, ms) => { const k = "coder/" + UID + "/feedback-drafts.json", v = JSON.parse(await (await w.bucket.get(k)).text()); for (const d of v) if (d.id === id) d.at = Date.now() - ms; await w.bucket.put(k, JSON.stringify(v)); };
      const D = 86400_000;
      await at(a.id, 29.9 * D); const near = (await w.drafts()).length; await at(a.id, 30.1 * D); const past = (await w.drafts()).length; await at(b.id, 2.1 * D); const short = (await w.drafts()).length;
      const gone = await w.page("POST", "/feedback/" + a.id + "/send", { project: w.chat });
      const d1 = await w.queue(fb("d")); const del = await w.page("DELETE", "/feedback/" + d1.id), del2 = await w.page("DELETE", "/feedback/" + d1.id);
      const e = await w.queue(fb("twice")); const two = await Promise.all([1, 2].map(() => w.page("POST", "/feedback/" + e.id + "/send", { project: w.chat })));
      const twice = (await w.sent()).filter((x) => x.title === "Report twice").length;
      const before = (await w.drafts()).length; // (As the real storage: a read takes a moment, so two calls made together read the same list.)
      const get = w.bucket.get; w.bucket.get = async (k) => { const v = await get(k); if (/feedback-drafts/.test(k)) await sleep(30); return v; };
      const pair = await Promise.all([w.queue(fb("p1")), w.queue(fb("p2"))]); w.bucket.get = get; const after = (await w.drafts()).length;
      const f = await w.queue(fb("card")); await w.page("POST", "/feedback/" + f.id + "/state", { project: w.chat, dismissed: true });
      const g = await w.queue(fb("sent card")); await w.page("POST", "/feedback/" + g.id + "/send", { project: w.chat });
      const again = await w.page("GET", "/projects/" + w.chat);
      const no = [await w.page("GET", "/feedback", null, ""), await w.page("GET", "/feedback", null, "cat-token")], bea = await w.page("POST", "/feedback/" + f.id + "/send", {}, "bea-token");
      const off = await w.page("POST", "/feedback/settings", { off: true }), offQ = await w.queue(fb("off")), offL = await w.page("GET", "/feedback"); await w.page("POST", "/feedback/settings", { off: false }); const onQ = await w.queue(fb("on"));
      return [
        ["the list: newest first, with the switch", list.drafts.length === 2 && list.drafts[0].title === "Report b" && list.off === false, list.drafts.map((x) => x.title).join(", ")],
        ["a draft lives 30 days", near === 2 && past === 1, near + " then " + past],
        ["or the chat's shorter cleanup period (2 days)", short === 0, short + " left"],
        ["Send on a draft that is gone: refused", gone.status === 404, gone.status + " " + gone.error],
        ["Discard: gone; again: says so", del.status === 200 && del2.status === 404, del.status + ", " + del2.status],
        ["two sends of one draft at the same moment: one report", twice === 1, twice + " reports (" + two.map((x) => x.status).join(", ") + ")"],
        ["two drafts made at the same moment: both queued", after - before === 2, "both answered ok: " + pair.every((x) => x.ok) + "; " + (after - before) + " kept"],
        ["a card's Dismissed and Sent are read back when the chat is opened again", !!(again.fbCards && again.fbCards[f.id] && again.fbCards[f.id].dismissed && again.fbCards[g.id] && again.fbCards[g.id].sent), "fbCards in the chat's answer: " + JSON.stringify(again.fbCards)],
        ["signed out, or an account Coder is not open to: refused", no[0].status === 401 && no[1].status === 403, no.map((x) => x.status).join(", ")],
        ["another person can't send my draft", bea.status === 404, String(bea.status)],
        ["the switch: off refuses a draft and shows in the list; on takes them again", off.off === true && !!offQ.error && offL.off === true && onQ.ok === true, cut(offQ.error)],
      ];
    },
  },
  {
    id: "share-guide", what: "share_onboarding_guide's own code with the real Worker (a chat's own call: share-chat): the card, where the file is looked for, size, links, who opens it, update, removal",
    direct: async (c, w) => {
      const run = async (args = {}, choice = "yes") => { const o = { cards: [], events: [], reply: "" }; const v = inputCheckFor("share_onboarding_guide")(args); if (v.error) return { ...o, reply: v.error, id: "" }; o.end = await pluginTool("share_onboarding_guide", { args, id: "g1", root: c.proj, deps: { envApi: w.api() }, emit: (e) => o.events.push(e), reply: (t) => { o.reply = String(t); }, scrub: (s) => String(s).split(FAKE_KEY).join("[hidden]"), canAsk: () => choice !== "nobody", askOwner: async (k) => { o.cards.push(k); return { choice }; }, answerOutcome: (a) => (a.choice === "yes" ? "yes" : a.choice === "stop" ? "stop" : "no") }); o.id = (/share=(guide-[0-9a-f]+)/.exec(o.reply) || [])[1] || ""; return o; };
      const f = c.p("ONBOARDING.md"), rm = (p) => rmSync(p, { force: true }), out = [];
      const add = (name, pass, detail) => out.push([name, pass, detail === undefined ? "" : cut(detail)]);
      const none = await run(); add("no ONBOARDING.md: refused, naming the three places", /no ONBOARDING\.md.*docs\/ONBOARDING\.md.*\.coder\/ONBOARDING\.md/.test(none.reply) && !none.cards.length, none.reply);
      put(c.p(".coder", "ONBOARDING.md"), "in .coder\n"); const a1 = await run(); put(c.p("docs", "ONBOARDING.md"), "in docs\n"); const a2 = await run(); put(f, "# Hi <script>x</script>\n"); const a3 = await run();
      add("looked for at the root, then docs/, then .coder/", /Shared \.coder\/ONBOARDING\.md/.test(a1.reply) && /shared docs\/ONBOARDING\.md/i.test(a2.reply) && /shared ONBOARDING\.md/i.test(a3.reply), [a1, a2, a3].map((x) => x.reply.split("\n")[0]).join(" / "));
      add("the person is asked first; the card names the file, its size and who can open the link", a3.cards.length === 1 && /anyone signed in to Coder can open/.test(a3.cards[0].what) && /24 characters/.test(a3.cards[0].why), a3.cards[0]);
      const n0 = w.guides().length, no = await run({}, "no"), stop = await run({}, "stop"), nobody = await run({}, "nobody"); add("No, Stop, or no one to ask: nothing uploaded", w.guides().length === n0 && /not shared/.test(no.reply) && stop.end === "stop" && /was not given/.test(nobody.reply), no.reply + " / " + nobody.reply);
      const open = (id, who) => w.page("GET", "/shared/" + id, null, who), mine = await open(a3.id), bea = await open(a3.id, "bea-token"), cat = await open(a3.id, "cat-token"), out0 = await open(a3.id, "");
      add("anyone signed in to Coder opens it, read only, marked mine for its owner only", mine.status === 200 && mine.shared.mine === true && bea.status === 200 && bea.shared.mine === false && /<script>x/.test(bea.events[0].text), bea.shared);
      add("signed out, or an account Coder is not open to: refused", out0.status === 401 && cat.status === 403, out0.status + ", " + cat.status);
      add("an id nobody has, or a made-up shape: not found", (await open("guide-0123456789abcdef")).status === 404 && (await open("guide-zz")).status === 404, "");
      add("the shared page says which project the guide is for", !!bea.shared.repo || /proj/.test(JSON.stringify(bea.shared)), "title " + bea.shared.title + ", repo \"" + bea.shared.repo + "\"");
      put(f, "# Second text\n"); const b = await run();
      const now2 = (await open(a3.id)).events[0].text; add("sharing again updates the guide at the same link, and says so", b.id === a3.id && now2 === "# Second text\n" && /^Updated the shared ONBOARDING\.md/.test(b.reply) && b.events.some((e) => e.type === "guide_shared" && e.updated === true), b.reply.split("\n")[0] + " · it shows: " + now2);
      const else1 = w.guides().length; await w.addChat("local-elsewhere", { folder: join(c.top, "other-project") }); const e2 = await w.api("local-elsewhere")({ action: "guide_share", name: "ONBOARDING.md", text: "Another project" }); add("another project's guide has a link of its own", !!e2.id && e2.id !== a3.id && w.guides().length === else1 + 1 && (await open(e2.id)).shared.project === "other-project", JSON.stringify(e2));
      const notMine = await w.page("DELETE", "/shared/" + a3.id, null, "bea-token"); add("another person can't take it down", notMine.status === 404 && (await open(a3.id)).status === 200, String(notMine.status));
      const dels = [await w.page("DELETE", "/shared/" + a3.id), await w.page("POST", "/projects/" + a3.id + "/share", { visibility: "private" })]; add("the owner can take a shared guide down", !(await w.bucket.get("coder-shared/" + a3.id + ".json")), "DELETE " + dels[0].status + "; opening it: " + (await open(a3.id)).status);
      const again = await run(); add("shared again after that: a new link, the old one stays dead", !!again.id && again.id !== a3.id && (await open(a3.id)).status === 404 && /^Shared /.test(again.reply), again.reply.split("\n")[0]);
      put(f, ""); const e0 = await run(); put(f, " \n\t\n"); const e1 = await run(); add("empty, or only spaces: refused", /is empty/.test(e0.reply) && /is empty/.test(e1.reply), e0.reply);
      put(f, "x".repeat(GUIDE_MAX)); const m0 = await run(), m0len = m0.id ? (await open(m0.id)).events[0].text.length : 0; put(f, "x".repeat(GUIDE_MAX + 1)); const m1 = await run(); put(f, "x".repeat(GUIDE_MAX * 4 + 1)); const m2 = await run(); put(f, "é".repeat(GUIDE_MAX)); const m3 = await run();
      add("exactly 100,000 characters: shared whole; 100,001 and 400,001: refused, naming the limit", !!m0.id && m0len === GUIDE_MAX && /too big.*100000/.test(m1.reply) && /too big.*100000/.test(m2.reply) && !!m3.id, m1.reply);
      add("the Worker checks the size and emptiness itself", /over 100000/.test((await w.api()({ action: "guide_share", name: "x", text: "y".repeat(GUIDE_MAX + 1) })).error) && /empty/.test((await w.api()({ action: "guide_share", text: "" })).error), "");
      put(f, "Use the key " + FAKE_KEY + "\n"); const k = await run(), ks = await open(k.id, "bea-token"); add("a key in the guide is hidden, and the card warns", !!k.id && !JSON.stringify([...w.bucket.m.values()].map(String)).includes(FAKE_KEY) && /\[hidden\]/.test(ks.events[0].text) && /a key in it: hidden/.test(k.cards[0].why), k.cards[0].why);
      const raw = await w.api()({ action: "guide_share", name: "ONBOARDING.md", text: "Key " + FAKE_KEY }); add("the Worker hides a key itself", !!raw.id && !(await open(raw.id, "bea-token")).events[0].text.includes(FAKE_KEY), "");
      rm(f); put(join(c.home, "private.txt"), "PRIVATE-FILE-WORDS\n"); let linked = true; try { symlinkSync(join(c.home, "private.txt"), f, "file"); } catch { linked = false; }
      const l = linked ? await run() : null; add("ONBOARDING.md that is a link to a file outside the project: refused, or the card says so", !linked || !l.id || l.cards[0].why.includes("private.txt"), linked ? (l.id ? "the outside file's text was uploaded; the card named only ONBOARDING.md" : l.reply) : "links can't be made on this machine"); rm(f);
      put(c.p("guides", "start.md"), "INSIDE-WORDS\n"); let inside = true; try { symlinkSync(c.p("guides", "start.md"), f, "file"); } catch { inside = false; } const li = inside ? await run() : null; add("a link to a file inside the project: shared, and the card names that file", !inside || !!li.id && /link to guides\/start\.md/.test(li.cards[0].why), inside ? li.cards[0] : "links can't be made on this machine"); rm(f);
      put(f, "ok\n"); const u = await run({ file: "README.md" }); add("an unknown parameter: refused", !u.id, u.reply.split("\n")[0]);
      w.down = true; const down = await run(); w.down = false; add("Coder's server can't be reached: says so, no link", /could not be reached/.test(down.reply) && !down.id, down.reply);
      return out;
    },
  },
];

// ── Run ──
const LIST = SCEN.filter((s) => (!ONLY.length || ONLY.includes(s.id)) && (DRY || (!s.direct && !s.dryOnly)));
log("feedback-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + (DRY ? "" : " | hard stop $" + MAX_USD));
const results = [];
for (const s of LIST) {
  if (budgetHit) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, c = null, checks = [], error = "";
  try {
    c = computer();
    const w = await worker(s.priv ? "priv-" + (Math.random().toString(36).slice(2) + "0".repeat(16)).slice(0, 16) : "local-fb" + Math.random().toString(36).slice(2, 10), c.proj);
    if (s.direct) checks = await s.direct(c, w);
    else {
      if (s.setup) await s.setup(c, w);
      // (Live: a call whose arguments run past 1,500 characters is left to the scripted run, as in pages-ai-live.mjs.)
      const calls = s.calls().filter(([, a]) => DRY || JSON.stringify(a).length <= 1500);
      seen = { calls: new Map(), replies: new Map(), tools: {} };
      queues = { main: [...calls, ...(s.raw || [])].map(([t, a]) => [t, a]), helper: (s.sub || []).slice() };
      if (w.lateDown) w.down = true;
      if (s.staleOff) { const page = w.page; w.page = async (m, p, ...r) => { const x = await page(m, p, ...r); if (/local-setup$/.test(p)) await page("POST", "/feedback/settings", { off: true }); return x; }; }
      o = await live(s, c, w, calls);
      if (s.waitAfter) await sleep(s.waitAfter);
      log(transcript(o));
      const made = matchCalls(calls);
      for (const [k, [tool, , name, expect]] of calls.entries()) {
        let pass = false, detail = "";
        try { [pass, detail] = made[k] ? expect(made[k], o) : [false, "not tried (no such call was made)"]; } catch (e) { detail = "check error: " + String(e.message || e); }
        checks.push([tool + ": " + name, pass, detail]);
      }
      if (s.after) for (const r of await s.after(o)) checks.push(r);
      checks.push(["nothing was sent to the feedback store, and no other address was asked", (await w.sent()).length === 0 && w.outside.length === 0, w.outside.join(", ")]);
    }
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 260) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3) + (budgetHit ? "  STOPPED AT THE BUDGET" : ""));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, ...(budgetHit ? { stoppedMidway: true } : {}), checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o); else if (c) clean(c);
}
const fails = results.reduce((n, r) => n + r.checks.filter((c) => !c.pass).length + (r.error ? 1 : 0), 0);
const total = results.reduce((n, r) => n + r.checks.length, 0);
log("\n═════ FAILED (" + SET + ") ═════");
for (const r of results) { if (r.skipped || r.error) log(r.id + ": " + (r.skipped ? "skipped, " + r.skipped : "ERROR " + r.error.split("\n")[0])); for (const c of r.checks) if (!c.pass) log(r.id + " | " + c.name + " | " + c.detail.replace(/\s+/g, " ").slice(0, 200)); }
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(4) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
