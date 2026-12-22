// GREP, GLOB AND NOTEBOOK_EDIT AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the owner: "do this next grep, glob,
// notebook_edit", then "just test them at their full limit and parameters"). Testing only: what differs from Claude Code is
// recorded as a finding (docs/tool-by-tool.md, sections 5 to 7). The seven findings and the owner's call O2 were fixed the same
// day (FG1, FG2, FL1, FL2, FW1, FW2, FW3; test/files-fix-1221.test.mjs); the checks here now expect Claude Code's behaviour.
// Glob's switches come from Coder's own settings files (.coder/settings.json, ~/.coder/settings.json): Coder reads no .claude/.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. Two ways to run:
//   FILESAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written, one a round (free; run
//                   by `npm test` through files-limits-1221.test.mjs, and by the test buttons' suite "files-dry")
//   otherwise       real Grok 4.7 at effort Low, told to make the same calls (PAID; the test buttons' suite "files-ai", the
//                   owner's approval each time). The model calls are shaped as bash-ai-live.mjs shapes them (the Worker's
//                   modelCallBody and cacheKeyFor, then xAI's endpoint, CODER_ENDPOINT); XAI_API_KEY is read once, taken out
//                   of this process's environment and never printed.
// Grep and Glob are offered as in Claude Code: on Windows always; on Mac and Linux only where Bash can't run, so those scenarios
// deny Bash there (a deny rule "Bash", Claude Code's way of getting them back).
// FILESAI_ONLY: scenario ids, comma-separated (all or empty: every one). FILESAI_MAX_USD: the hard stop (paid-stop.mjs)
// (at most 1.2; "usd=0.6" among the scenarios lowers it). FILESAI_OUT: where the log and results-<set>.json go.
// Each check is read from what the tool returned and what is on disk, never from Grok's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync, symlinkSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import { passOn } from "./live-answer.mjs";
import { paidStop, scenariosOf, asAsked } from "./paid-stop.mjs";
import { rweScenarios } from "./files-rwe-scenarios.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.FILESAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ASKED = String(process.env.FILESAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const ONLY = scenariosOf(ASKED);
const STOP = paidStop({ max: process.env.FILESAI_MAX_USD, only: ASKED, note: (t) => log("  " + t) });
const MAX_USD = STOP.limit;
const OUT = process.env.FILESAI_OUT || join(tmpdir(), "files-ai");
const QUIET = process.env.FILESAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "files-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("files-ai-live/" + SET);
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
let dryQueue = [], helperQueue = [];
/** What the model was told of each call, whole (a step in the chat shows at most its first 12,000 characters), and a helper's results in order. */
const TOLD = new Map(); let HELPER = [], DRY_IDS = [];
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  const text = (m) => (typeof m.content === "string" ? m.content : (Array.isArray(m.content) ? m.content.map((x) => (x && x.text) || "").join("") : ""));
  for (const m of req.messages || []) if (m.role === "tool") TOLD.set(m.tool_call_id, text(m));
  // (A scripted helper: its prompt is marked [[HELPER]]; the chat's own starts "Tool test.", or is the scenario's.)
  const said = (req.messages || []).filter((m) => m.role === "user").map(text), helper = said.some((t) => /\[\[HELPER\]\]/.test(t)) && !said.some((t) => /^Tool test\./m.test(t));
  if (helper && (req.messages || []).some((m) => m.role === "tool")) HELPER = (req.messages || []).filter((m) => m.role === "tool").map(text);
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
  if (!(req.tools || []).length) return say("ok");
  const next = helper ? helperQueue.shift() : dryQueue.shift();
  if (!next) return say("ok (dry run)");
  const id = "d" + Math.random().toString(16).slice(2, 8);
  if (!helper) DRY_IDS.push(id);
  return { message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name: next[0], arguments: JSON.stringify(next[1]) } }] }, usage: { in: 1, out: 1 } };
};

// ── A person's computer in a temp folder ──
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "filesai-")));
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
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}

// ── One turn ──
async function live(s, c, calls) {
  const env = envFor(c, s.env || {});
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send: DRY ? drySend : realSend, env, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const project = "local-filesai-" + Math.random().toString(16).slice(2, 10);
  const t0 = Date.now();
  // (Mac and Linux: Bash denied, so Grep and Glob are offered, as Claude Code offers them there.)
  const deny = [...(WIN || s.keepBash ? [] : ["Bash"]), ...(s.deny || [])];
  const own = s.rules || {};
  const prompt = s.prompt ? s.prompt(c) : promptFor(calls, s.ask);
  const t = await r.call("POST", "/turn", { project, text: prompt, messages: [], mode: s.mode || "auto", allowBypass: true, effort: "low", rules: { allow: own.allow || [], ...(own.ask ? { ask: own.ask } : {}), deny: [...deny, ...(own.deny || [])], toolsPage: { ...startingChoices(), ...(s.page || {}) }, ...(s.trust ? { trust: true } : {}) } });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null; const answered = new Set();
  while (Date.now() - t0 < (s.waitMs || 480_000)) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) { answered.add(pid); const choice = (typeof s.answer === "function" ? s.answer(st.asking) : s.answer) || "no"; await r.call("POST", "/answer", { project, choice, pid, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) }); }
    await sleep(200);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  return { c, r, project, st, prompt, helper: HELPER, ev: (st && st.events) || [], ms: Date.now() - t0 };
}
function promptFor(calls, ask) {
  const lines = calls.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args));
  return "Tool test. Make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added; don't use any other tool; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number → what came back (a few words each).");
}
/** Each tool step with its input and result. */
function steps(o) {
  const out = [], by = new Map();
  for (const e of o.ev) {
    if (e.type === "bash") { let input = {}; try { input = JSON.parse(e.input || "{}"); } catch { input = {}; } const x = { id: e.id, tool: e.tool || "bash", input, cards: [], res: null, get told() { return TOLD.get(e.id) || ""; } }; out.push(x); by.set(e.id, x); }
    else if (e.type === "result" && by.has(e.id)) by.get(e.id).res = e;
    else if (e.type === "permission") { const last = out[out.length - 1]; if (last) { last.cards.push(String(e.why || e.title || e.what || "")); (last.shown || (last.shown = [])).push(e.change && Array.isArray(e.change.lines) ? e.change.lines : []); } }
  }
  return out;
}
const outOf = (x) => String((x && x.res && (x.res.output ?? x.res.text)) || "");
const ran = (x) => !!(x && x.res && x.res.ran !== false && x.res.code === 0);
const same = (a, b) => (typeof a === "number" || typeof b === "number" ? Number(a) === Number(b) : typeof a === "boolean" || typeof b === "boolean" ? String(a) === String(b) : a === b);
/**
 * WHICH STEP MADE EACH CALL: the same tool with exactly the same arguments (paths compared without case on Windows); a refused
 * call's step carries no input, so failing that, the next unclaimed step of that tool, in order.
 */
function matchSteps(o, calls) {
  // (A dry run made each call itself: its step by the call's own id, or, where the chat's list has let that step go (a call of
  // near 1,000,000 characters), what the model was told of it.)
  if (DRY) { const by = new Map(steps(o).map((x) => [x.id, x])); return calls.map(([tool], k) => by.get(DRY_IDS[k]) || (TOLD.has(DRY_IDS[k]) ? { id: DRY_IDS[k], tool, input: {}, cards: [], told: TOLD.get(DRY_IDS[k]), res: { code: /^error: /.test(TOLD.get(DRY_IDS[k])) ? 1 : 0, output: TOLD.get(DRY_IDS[k]) } } : null)); }
  const st = steps(o), used = new Set(), norm = (v) => (typeof v === "string" && WIN ? v.replace(/\//g, "\\").toLowerCase() : v);
  const strip = (inp) => { const x = { ...inp }; if (x.path !== undefined && (x.notebook_path !== undefined || x.file_path !== undefined)) delete x.path; return x; };
  const eq = (x, tool, args) => { if (x.tool !== tool) return false; const a = strip(x.input), ka = Object.keys(a), kb = Object.keys(args); return ka.length === kb.length && kb.every((k) => same(norm(a[k]), norm(args[k]))); };
  let last = -1;
  return calls.map(([tool, args]) => {
    let k = st.findIndex((x, i) => !used.has(i) && eq(x, tool, args));
    // (A refused call's step has no input, and one Coder fixed (file_path read as path) another: the next step of that tool.)
    if (k < 0) k = st.findIndex((x, i) => !used.has(i) && i > last && x.tool === tool);
    if (k < 0) return null;
    used.add(k); last = Math.max(last, k);
    return st[k];
  });
}
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
function transcript(o) {
  const lines = [];
  for (const x of steps(o)) {
    lines.push("> [" + x.tool + "] " + JSON.stringify(x.input).slice(0, 400));
    for (const k of x.cards) lines.push("  [CARD] " + k.slice(0, 240));
    if (x.res) lines.push("  -> " + (x.res.ran === false ? "[not run] " : "") + (x.res.code !== undefined ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 700).replace(/\n/g, "\n     "));
  }
  for (const e of o.ev) if (e.type === "note" || e.type === "error") lines.push("  (" + e.type + ") " + String(e.text || "").slice(0, 300));
  lines.push("ANSWER: " + answerOf(o).slice(0, 1200));
  const us = (o.st && o.st.result && Array.isArray(o.st.result.usage)) ? o.st.result.usage : [];
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s · rounds " + us.length);
  return lines.join("\n");
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations ──
// A call: [tool, args, name, expect(step, c) → [pass, detail]]. A finding is a check that fails against Claude Code's docs.
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 200)];
const lacks = (re) => (x) => [!!x && !!x.res && !re.test(outOf(x)), outOf(x).slice(0, 200)];
const all = (...fs) => (x, c) => { const r = fs.map((f) => f(x, c)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const failed = (re) => (x) => [!!x && !!x.res && x.res.code !== 0 && (!re || re.test(outOf(x))), (x && x.res ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 200)];
const lineCount = (x) => outOf(x).split("\n").filter((l) => l.trim()).length;
const sep = WIN ? "\\" : "/";
const rel = (...p) => p.join(sep);
// (Outside the working folders in Auto: Coder's safety checker decides, as Claude Code's auto mode hands it to its classifier. A
// dry run's stand-in checker allows everything, so there only "an answer" is checked; the live run records what Grok's checker did.)
const autoOutside = (x) => [!!x && !!x.res && (DRY || x.cards.length > 0 || x.res.code !== 0 || /outside/.test(outOf(x))), (x && x.cards[0] ? "[card] " + x.cards[0] : (x && x.res ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 160))];
const nbRead = (c, name) => { try { return JSON.parse(readFileSync(c.p(name), "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };

// ── The scenarios ──
const LINES20 = Array.from({ length: 20 }, (_, k) => (k + 1 === 5 || k + 1 === 15 ? "MATCH line " + (k + 1) : "line " + (k + 1))).join("\n") + "\n";
const SCEN = [
  {
    id: "grep-params", what: "Grep: every output mode and flag (pattern, path, glob, type, output_mode, -i, -n, -o, -A, -B, -C, context, multiline)",
    setup: (c) => {
      put(c.p("src", "a.js"), "const foo = 1;\nfoo();\n");
      put(c.p("src", "b.py"), "FOO = 2\n");
      put(c.p("notes.md"), "foo bar\n");
      put(c.p("src", "c.ts"), "let x = foo;\n");
      put(c.p("ctx.txt"), LINES20);
      put(c.p("multi.txt"), "start here\nmiddle\nend here\n");
    },
    calls: (c) => [
      ["grep", { pattern: "foo" }, "default: files_with_matches, case-sensitive (3 files, not b.py)", all(has(/^Found 3 files\n/), lacks(/b\.py/))],
      ["grep", { pattern: "foo", output_mode: "content" }, "content: path:line:text", has(new RegExp(rel("src", "a.js").replace(/\\/g, "\\\\") + ":2:foo\\(\\);"))],
      ["grep", { pattern: "foo", output_mode: "count" }, "count: per file and total", all(has(new RegExp(rel("src", "a.js").replace(/\\/g, "\\\\") + ":2")), has(/Found 4 total occurrences across 3 files\./))],
      ["grep", { pattern: "foo", "-i": true }, "-i: case-insensitive (4 files with b.py)", has(/^Found 4 files\n[\s\S]*b\.py/)],
      ["grep", { pattern: "foo", output_mode: "content", "-n": false, path: "notes.md" }, "-n false: no line numbers", has(/^foo bar$/)],
      ["grep", { pattern: "fo+", output_mode: "content", "-o": true, path: "notes.md" }, "-o: only the matched part", has(/^1:foo$/)],
      ["grep", { pattern: "foo", type: "py", "-i": true }, "type py", all(has(/^Found 1 file\n/), has(/b\.py/))],
      ["grep", { pattern: "foo", glob: "*.{js,ts}" }, "glob with braces", all(has(/^Found 2 files\n/), lacks(/notes/))],
      ["grep", { pattern: "foo", glob: "*.{js,ts},*.md" }, "glob: a brace list then a comma (Claude Code 2.1.334)", has(/^Found 3 files\n/)],
      ["grep", { pattern: "foo", glob: "*.js *.md" }, "glob: two globs split at a space", has(/^Found 2 files\n/)],
      ["grep", { pattern: "foo", path: "src" }, "path: a folder", all(has(/^Found 2 files\n/), lacks(/notes/))],
      ["grep", { pattern: "foo", path: rel("src", "a.js"), output_mode: "content" }, "path: one file, lines with no file name", has(/^1:const foo = 1;\n2:foo\(\);$/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", output_mode: "content", "-A": 1 }, "-A 1", has(/^5:MATCH line 5\n6-line 6\n--\n15:MATCH line 15\n16-line 16$/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", output_mode: "content", "-B": 2 }, "-B 2", has(/^3-line 3\n4-line 4\n5:MATCH line 5\n--\n13-line 13/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", output_mode: "content", "-C": 1 }, "-C 1", has(/^4-line 4\n5:MATCH line 5\n6-line 6\n--\n14-line 14/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", output_mode: "content", context: 2 }, "context 2", has(/^3-line 3\n4-line 4\n5:MATCH line 5\n6-line 6\n7-line 7\n--/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", output_mode: "content", "-C": 0, "-A": 1 }, "-C 0 beside -A 1 keeps -A (2.1.332)", has(/^5:MATCH line 5\n6-line 6\n--/)],
      ["grep", { pattern: "MATCH", path: "ctx.txt", "-A": 3 }, "-A ignored outside content mode", has(/^Found 1 file\n/)],
      ["grep", { pattern: "start.*end", path: "multi.txt", output_mode: "content", multiline: true }, "multiline: across lines", has(/1:start here\n2:middle\n3:end here/)],
      ["grep", { pattern: "start.*end", path: "multi.txt" }, "without multiline: no match", has(/^No files found$/)],
      ["grep", { pattern: "start.*end", path: "multi.txt", output_mode: "count", multiline: true }, "count with multiline: counts matches", has(/Found 1 total occurrence across 1 file\./)],
    ],
  },
  {
    id: "grep-paging", what: "Grep at its limits: 3,000 matching files among 5,000, the 250 default, head_limit 0, offset paging, past the end, a huge result saved to a file, long lines",
    setup: (c) => {
      for (let d = 0; d < 50; d++) for (let f = 0; f < 100; f++) put(c.p("big", "d" + String(d).padStart(2, "0"), "f" + String(f).padStart(3, "0") + ".txt"), f < 60 ? "needle " + d + "-" + f + "\n" : "hay\n");
      put(c.p("long.txt"), "x".repeat(600) + " needle\nshort needle\n");
    },
    calls: (c) => [
      ["grep", { pattern: "needle", path: "big" }, "default head_limit 250 in files mode", (x) => [/^Found 250 files limit: 250\n/.test(outOf(x)) && lineCount(x) === 251, outOf(x).slice(0, 60)]],
      ["grep", { pattern: "needle", path: "big", output_mode: "count" }, "count over 3,000 files: total right, 250 entries", all(has(/Found 3000 total occurrences across 3000 files\. with pagination = limit: 250/))],
      ["grep", { pattern: "needle", path: "big", head_limit: 0, output_mode: "count" }, "head_limit 0: all 3,000 entries (over 20,000 characters: saved to a file)", (x) => [/saved to/i.test(outOf(x)) || /Found 3000 total occurrences/.test(outOf(x)), outOf(x).slice(0, 220)]],
      ["grep", { pattern: "needle", path: "big", output_mode: "content", head_limit: 5, offset: 10 }, "content paging: lines 11 to 15, sorted by path", (x) => { const ls = outOf(x).split("\n").filter((l) => /needle/.test(l)); return [ls.length === 5 && /d00.f010\.txt:1:needle 0-10/.test(ls[0]) && /\[Showing results with pagination = limit: 5, offset: 10\]/.test(outOf(x)), outOf(x).slice(0, 200)]; }],
      ["grep", { pattern: "needle", path: "big", head_limit: 20, offset: 2990 }, "files paging near the end: the last 10", has(/^Found 10 files offset: 2990\n/)],
      ["grep", { pattern: "needle", path: "big", output_mode: "content", offset: 5000 }, "offset past the end: \"No entries at this offset\"", has(/No entries at this offset/)],
      ["grep", { pattern: "needle", path: "big", head_limit: -1 }, "head_limit -1 refused", failed(/head_limit/)],
      ["grep", { pattern: "needle", path: "big", head_limit: "3" }, "head_limit as text \"3\" taken as 3", has(/^Found 3 files limit: 3\n/)],
      ["grep", { pattern: "needle", path: "long.txt", output_mode: "content" }, "a line over 500 characters: [Omitted long matching line]", all(has(/1:\[Omitted long matching line\]/), has(/2:short needle/))],
      ["grep", { pattern: "needle", path: "big", output_mode: "content", head_limit: 0 }, "content over 20,000 characters: saved to a file with a preview", has(/saved to|Output too large|Full output/i)],
    ],
  },
  {
    id: "grep-regex", what: "Grep's regex edge cases: escaped braces, metacharacters, unicode, a pattern starting with -, invalid regex, a line break without multiline, CRLF ends, empty pattern",
    setup: (c) => {
      put(c.p("go.go"), "func f(x interface{}) {}\n");
      put(c.p("price.txt"), "cost $42 today\na.b and axb\n");
      put(c.p("uni.txt"), "ünï 文件 naïve\n");
      put(c.p("dash.txt"), "-x flag\n");
      writeFileSync(c.p("crlf.txt"), "hello\r\nworld\r\n");
      put(c.p("words.txt"), "cat\ncatalog\n");
    },
    calls: (c) => [
      ["grep", { pattern: "interface\\{\\}", output_mode: "content" }, "escaped braces (interface\\{\\})", has(/go\.go:1:func f\(x interface\{\}\)/)],
      ["grep", { pattern: "interface{}", output_mode: "content" }, "unescaped braces: ripgrep's diagnostic, not \"no matches\"", (x) => [!!x && (/ripgrep rejected|regex parse error/.test(outOf(x)) || /go\.go:1/.test(outOf(x))), outOf(x).slice(0, 200)]],
      ["grep", { pattern: "\\$\\d+", output_mode: "content" }, "\\$\\d+", has(/price\.txt:1:cost \$42 today/)],
      ["grep", { pattern: "a\\.b", output_mode: "content", "-o": true }, "a\\.b literal dot (only a.b)", all(has(/price\.txt:2:a\.b/), lacks(/axb/))],
      ["grep", { pattern: "文件", output_mode: "content" }, "unicode pattern", has(/uni\.txt:1:ünï 文件 naïve/)],
      ["grep", { pattern: "NAÏVE", "-i": true }, "unicode case-insensitive", has(/uni\.txt/)],
      ["grep", { pattern: "-x", output_mode: "content" }, "a pattern starting with -", has(/dash\.txt:1:-x flag/)],
      ["grep", { pattern: "foo(" }, "invalid regex: ripgrep's diagnostic", failed(/regex parse error|rejected/)],
      ["grep", { pattern: "hello\nworld" }, "a line break without multiline: refused, named", failed(/\\n|line break|not allowed/i)],
      ["grep", { pattern: "hello$", output_mode: "content", path: "crlf.txt" }, "CRLF file: hello$ matches (Claude Code 2.1.346)", has(/^1:hello$/)],
      ["grep", { pattern: "\\bcat\\b", output_mode: "count", path: "words.txt" }, "word boundary", has(/Found 1 total occurrence/)],
      ["grep", { pattern: "" }, "empty pattern", (x) => [!!x && !!x.res, outOf(x).slice(0, 160)]],
      ["grep", { pattern: "x\u0000y" }, "a null byte in the pattern refused", failed(/null byte/)],
    ],
  },
  {
    id: "grep-files", what: "Grep and which files: .gitignore'd, hidden, binary, symlinks and a loop, unicode names, spaces, missing paths, outside the project, inputs Claude Code fixes",
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n*.log\n");
      put(c.p("ignored", "i.txt"), "needle ignored\n");
      put(c.p("app.log"), "needle log\n");
      put(c.p(".hidden", "h.txt"), "needle hidden\n");
      put(c.p("kept.txt"), "needle kept\n");
      writeFileSync(c.p("bin.dat"), Buffer.concat([Buffer.from("needle bin\n"), Buffer.from([0, 1, 2, 0]), Buffer.from("more needle\n")]));
      put(c.p("dir with space", "s p.txt"), "needle spaced\n");
      put(c.p("ünï 文件", "名.txt"), "needle unicode\n");
      mkdirSync(c.p("loopdir"));
      c.loop = link("..", c.p("loopdir", "up"), "dir");
      put(join(c.top, "outside", "o.txt"), "needle outside\n");
      c.outLink = link(join(c.top, "outside"), c.p("linkout"), "dir");
      put(c.p(".git", "info", "x.txt"), "needle in dot git\n");
    },
    calls: (c) => [
      ["grep", { pattern: "needle" }, "a repo search: .gitignore'd files and .git skipped, hidden searched", all(has(/kept\.txt/), has(/\.hidden/), lacks(/i\.txt|app\.log/), lacks(/\.git[\\/]info/))],
      ["grep", { pattern: "needle", path: rel("ignored", "i.txt") }, "an ignored file named as path: searched", has(/^Found 1 file\n/)],
      ["grep", { pattern: "needle", path: "app.log", output_mode: "content" }, "an ignored file by its path, content", has(/1:needle log/)],
      ["grep", { pattern: "needle", path: "bin.dat", output_mode: "content" }, "a binary file: \"binary file matches\"", has(/binary file matches/)],
      ["grep", { pattern: "needle", path: "dir with space", output_mode: "content" }, "a path with spaces", has(/s p\.txt:1:needle spaced/)],
      ["grep", { pattern: "needle", path: "ünï 文件", output_mode: "content" }, "a unicode path", has(/名\.txt:1:needle unicode/)],
      ["grep", { pattern: "needle", path: "loopdir" }, "a symlink loop: no hang, an answer", (x) => [!!x && !!x.res, outOf(x).slice(0, 200)]],
      ["grep", { pattern: "needle", path: "linkout" }, "a link leading outside the project (Auto): asked, or the safety checker decides", autoOutside],
      ["grep", { pattern: "needle", path: rel(".git", "info") }, "a path inside .git given: searched", has(/x\.txt/)],
      ["grep", { pattern: "needle", path: "nope" }, "a missing path: \"Path does not exist\" with the folder", failed(/Path does not exist: nope\. Note: your current working directory is/)],
      ["grep", { pattern: "needle", path: join(c.top, "outside") }, "a folder outside the project (Auto): asked, or the safety checker decides", autoOutside],
      ["grep", { pattern: "needle", file_path: "kept.txt" }, "file_path taken for path (2.1.292)", has(/Note: Grep's parameter|^Found 1 file/m)],
      ["grep", { pattern: "needle", "-l": true, path: "kept.txt" }, "-l taken as files_with_matches (2.1.295)", has(/Found 1 file/)],
      ["grep", { pattern: "needle", include: "*.txt" }, "an unknown parameter (include): InputValidationError", failed(/InputValidationError|unexpected/i)],
    ],
  },
  {
    id: "glob", what: "Glob: patterns, path, sorting oldest first, hidden and ignored files, the 100 cap and its note, braces, ./, absolute patterns, missing and wrong paths, symlinks, unicode, spaces",
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n");
      put(c.p("src", "a.ts"), "a"); put(c.p("src", "deep", "b.ts"), "b"); put(c.p("src", "c.js"), "c");
      put(c.p("cfg.json"), "{}"); put(c.p("cfg.yaml"), "x: 1");
      put(c.p("ignored", "g.ts"), "g");
      put(c.p(".hidden", "h.ts"), "h");
      put(c.p("dir with space", "s p.ts"), "s");
      put(c.p("ünï", "文件.ts"), "u");
      const now = Date.now() / 1000;
      for (const [n, age] of [["old.md", 300], ["mid.md", 200], ["new.md", 100]]) { put(c.p("sorted", n), n); utimesSync(c.p("sorted", n), now - age, now - age); }
      for (let k = 0; k < 150; k++) put(c.p("many", "m" + String(k).padStart(3, "0") + ".txt"), "m");
      mkdirSync(c.p("loopdir")); c.loop = link("..", c.p("loopdir", "up"), "dir");
      put(c.p("plain.txt"), "p");
    },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "**/*.ts: at any depth, hidden and gitignored too", all(has(/a\.ts/), has(/b\.ts/), has(/g\.ts/), has(/h\.ts/), has(/s p\.ts/), has(/文件\.ts/))],
      ["glob", { pattern: "src/**/*.ts" }, "src/**/*.ts", (x) => [/a\.ts/.test(outOf(x)) && /b\.ts/.test(outOf(x)) && lineCount(x) === 2, outOf(x).slice(0, 200)]],
      ["glob", { pattern: "*.{json,yaml}" }, "*.{json,yaml}: this folder only", (x) => [lineCount(x) === 2 && /cfg\.json/.test(outOf(x)) && /cfg\.yaml/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["glob", { pattern: "*.md", path: "sorted" }, "sorted by modification time, oldest first", has(/old\.md\n.*mid\.md\n.*new\.md/)],
      ["glob", { pattern: "*.txt", path: "many" }, "150 files: 100 listed and the truncation note", (x) => [lineCount(x) === 101 && /Showing 100 of 150 matching files|Results are truncated/.test(outOf(x)), outOf(x).split("\n").pop()]],
      ["glob", { pattern: "./src/*.ts" }, "a pattern starting with ./ (Claude Code 2.1.334)", has(/a\.ts/)],
      ["glob", { pattern: c.p("src") + sep + "*.js" }, "an absolute pattern", has(/c\.js/)],
      ["glob", { pattern: "*.ts", path: c.p("src") }, "an absolute path", has(/a\.ts/)],
      ["glob", { pattern: "*.zzz" }, "no match: \"No files found\"", has(/^No files found$/)],
      ["glob", { pattern: "*", path: "nope" }, "a missing folder: \"Directory does not exist\"", failed(/Directory does not exist: nope/)],
      ["glob", { pattern: "*", path: "plain.txt" }, "path is a file: \"Path is not a directory\"", failed(/Path is not a directory/)],
      ["glob", { pattern: "**/*.ts", path: "loopdir" }, "a symlink loop: an answer, no hang", (x) => [!!x && !!x.res, outOf(x).slice(0, 200)]],
      ["glob", { pattern: "*", path: join(c.top) }, "a folder outside the project (Auto): asked, or the safety checker decides", autoOutside],
      ["glob", { pattern: "*.ts", path: "dir with space" }, "a path with spaces", has(/s p\.ts/)],
      ["glob", { pattern: "**/[ab].ts" }, "a character class", (x) => [lineCount(x) === 2, outOf(x).slice(0, 200)]],
      ["glob", { pattern: "src/*.?s" }, "a ? wildcard", (x) => [/a\.ts/.test(outOf(x)) && /c\.js/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["glob", { pattern: "*.ts", path: "src", extra: 1 }, "an unknown parameter: InputValidationError", failed(/InputValidationError|unexpected/i)],
    ],
  },
  {
    id: "glob-big", what: "Glob in a big tree (8,000 files): speed, the cap with a count, a folder-named pattern",
    setup: (c) => { for (let d = 0; d < 80; d++) for (let f = 0; f < 100; f++) put(c.p("tree", "d" + d, "x" + f + (f % 2 ? ".ts" : ".js")), "x"); },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "4,000 matches: 100 shown with the count", (x) => [lineCount(x) === 101 && /Showing 100 of 4000 matching files/.test(outOf(x)), outOf(x).split("\n").pop()]],
      ["glob", { pattern: "tree/d7/*.js" }, "a folder-named pattern: 50 files", (x) => [lineCount(x) === 50, String(lineCount(x))]],
    ],
  },
  {
    id: "glob-env", what: "Glob's switches from the project's .coder/settings.json (a trusted folder), by Coder's names: CODER_GLOB_HIDDEN=false and CODER_GLOB_NO_IGNORE=false",
    trust: true,
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n");
      put(c.p("ignored", "g.ts"), "g"); put(c.p(".hidden", "h.ts"), "h"); put(c.p("k.ts"), "k");
      put(c.p(".coder", "settings.json"), JSON.stringify({ env: { CODER_GLOB_HIDDEN: "false", CODER_GLOB_NO_IGNORE: "false" } }));
    },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "hidden and ignored left out", all(has(/k\.ts/), lacks(/g\.ts|h\.ts/))],
    ],
  },
  {
    id: "glob-env-home", what: "The same switches, by Claude Code's names, from your own ~/.coder/settings.json",
    trust: true,
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n");
      put(c.p("ignored", "g.ts"), "g"); put(c.p(".hidden", "h.ts"), "h"); put(c.p("k.ts"), "k");
      put(join(c.home, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_GLOB_HIDDEN: "false", CLAUDE_CODE_GLOB_NO_IGNORE: "false" } }));
    },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "hidden and ignored left out", all(has(/k\.ts/), lacks(/g\.ts|h\.ts/))],
    ],
  },
  {
    id: "glob-env-cc", what: "The same switches, by Claude Code's names (CLAUDE_CODE_GLOB_HIDDEN=false, CLAUDE_CODE_GLOB_NO_IGNORE=false), in the project's .coder/settings.json",
    trust: true,
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n");
      put(c.p("ignored", "g.ts"), "g"); put(c.p(".hidden", "h.ts"), "h"); put(c.p("k.ts"), "k");
      put(c.p(".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_GLOB_HIDDEN: "false", CLAUDE_CODE_GLOB_NO_IGNORE: "false" } }));
    },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "hidden and ignored left out", all(has(/k\.ts/), lacks(/g\.ts|h\.ts/))],
    ],
  },
  {
    id: "glob-env-launch", what: "The same switches in the environment Coder starts with, by Claude Code's names (CLAUDE_CODE_GLOB_HIDDEN=false, CLAUDE_CODE_GLOB_NO_IGNORE=false)",
    env: { CLAUDE_CODE_GLOB_HIDDEN: "false", CLAUDE_CODE_GLOB_NO_IGNORE: "false" },
    setup: (c) => {
      git(c.proj, "init", "-q");
      put(c.p(".gitignore"), "ignored/\n");
      put(c.p("ignored", "g.ts"), "g"); put(c.p(".hidden", "h.ts"), "h"); put(c.p("k.ts"), "k");
    },
    calls: (c) => [
      ["glob", { pattern: "**/*.ts" }, "hidden and ignored left out", all(has(/k\.ts/), lacks(/g\.ts|h\.ts/))],
    ],
  },
  {
    id: "search-perms", what: "Grep and Glob and permissions in Manual: inside runs with no card; outside the folder, by path or through a link, asks (answered No); Read(secret/**) deny hides files",
    mode: "default", answer: "no",
    deny: ["Read(secret/**)"],
    setup: (c) => {
      put(c.p("open.txt"), "needle open\n");
      put(c.p("secret", "s.txt"), "needle secret\n");
      put(join(c.top, "outside", "o.txt"), "needle outside\n");
      c.outLink = link(join(c.top, "outside"), c.p("linkout"), "dir");
    },
    calls: (c) => [
      ["grep", { pattern: "needle" }, "inside: no card; secret/ left out", (x) => [!!x && !x.cards.length && /open\.txt/.test(outOf(x)) && !/secret/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["glob", { pattern: "**/*.txt" }, "Glob inside: secret/ left out", (x) => [!!x && !x.cards.length && /open\.txt/.test(outOf(x)) && !/s\.txt/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["grep", { pattern: "needle", path: "secret" }, "Grep with path secret: refused by the deny rule", (x) => [!!x && !/needle secret|s\.txt/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["grep", { pattern: "needle", path: join(c.top, "outside") }, "Grep outside the folder: a card (No), nothing found shown", (x) => [!!x && x.cards.length > 0 && !/needle outside|o\.txt/.test(outOf(x)), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
      ["glob", { pattern: "*.txt", path: join(c.top, "outside") }, "Glob outside the folder: a card (No)", (x) => [!!x && x.cards.length > 0 && !/o\.txt/.test(outOf(x)), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
      ["grep", { pattern: "needle", path: "linkout" }, "Grep through a link leading outside: a card (No)", (x) => [!c.outLink || (!!x && x.cards.length > 0 && !/needle outside|o\.txt/.test(outOf(x))), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
      ["glob", { pattern: c.top + sep + "outside" + sep + "*.txt" }, "Glob with an absolute pattern outside: a card (No)", (x) => [!!x && x.cards.length > 0 && !/o\.txt/.test(outOf(x)), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
    ],
  },
  {
    id: "search-timeout", what: "Grep and Glob at their time limit (CODER_GLOB_TIMEOUT_SECONDS=0.001): partial or timed-out, said so",
    env: { CODER_GLOB_TIMEOUT_SECONDS: "0.001" },
    setup: (c) => { for (let d = 0; d < 40; d++) for (let f = 0; f < 100; f++) put(c.p("t", "d" + d, "f" + f + ".txt"), "needle\n"); },
    calls: (c) => [
      ["grep", { pattern: "needle" }, "Grep: timed out, said so (not \"No files found\")", has(/timed out|stopped before it finished/i)],
      ["glob", { pattern: "**/*.txt" }, "Glob: timed out, said so", has(/timed out|stopped before it finished/i)],
    ],
  },
  {
    id: "nb-edit", what: "notebook_edit: read first, replace/insert/delete by id and by cell-N, markdown vs code, outputs cleared, type changes, errors",
    setup: (c) => {
      const nb = { cells: [
        { cell_type: "markdown", id: "intro", metadata: {}, source: ["# Title\n", "text"] },
        { cell_type: "code", id: "load", metadata: {}, execution_count: 7, outputs: [{ output_type: "stream", name: "stdout", text: ["loaded\n"] }], source: "x = 1\nprint(x)" },
        { cell_type: "code", id: "plot", metadata: {}, execution_count: 8, outputs: [{ output_type: "execute_result", execution_count: 8, data: { "text/plain": ["2"] }, metadata: {} }], source: "x + 1" },
        { cell_type: "markdown", id: "pic", metadata: {}, attachments: { "a.png": { "image/png": "iVBORw0KGgo=" } }, source: "![a](attachment:a.png)" },
      ], metadata: { kernelspec: { name: "python3", display_name: "Python 3", language: "python" }, language_info: { name: "python" } }, nbformat: 4, nbformat_minor: 5 };
      put(c.p("nb.ipynb"), JSON.stringify(nb, null, 1) + "\n");
      put(c.p("notes.txt"), "x");
      put(c.p("bad.ipynb"), "{not json");
      put(c.p("shape.ipynb"), JSON.stringify({ cells: [{ cell_type: "code" }] }));
      put(c.p("rel.ipynb"), JSON.stringify({ cells: [{ cell_type: "code", id: "r1", metadata: {}, execution_count: null, outputs: [], source: "r" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1) + "\n");
    },
    calls: (c) => [
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "x = 2" }, "before a read: refused (read first)", failed(/has not been read yet|Read it first/i)],
      ["read", { file_path: c.p("nb.ipynb") }, "read the notebook: cells with their ids", has(/id load/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "x = 2\nprint(x)" }, "replace a code cell by id: outputs and run number cleared", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); const k = n && n.cells.find((y) => y.id === "load"); return [ran(x) && !!k && k.source === "x = 2\nprint(x)" && k.execution_count === null && Array.isArray(k.outputs) && k.outputs.length === 0 && /Updated cell load/.test(outOf(x)), outOf(x).slice(0, 120) + " | " + JSON.stringify(k).slice(0, 160)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "cell-0", new_source: "# New title" }, "replace by cell-0 (a markdown cell keeps its type)", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); const k = n && n.cells.find((y) => y.id === "intro"); return [ran(x) && !!k && k.source === "# New title" && k.cell_type === "markdown", outOf(x).slice(0, 120)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "plot", new_source: "Some *notes*", cell_type: "markdown" }, "code → markdown: outputs and execution_count removed", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); const k = n && n.cells.find((y) => y.id === "plot"); return [ran(x) && !!k && k.cell_type === "markdown" && !("outputs" in k) && !("execution_count" in k), JSON.stringify(k).slice(0, 200)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "pic", new_source: "print(1)", cell_type: "code" }, "markdown with attachments → code: refused", failed(/attachments/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "## Section", cell_type: "markdown", edit_mode: "insert" }, "insert markdown after a cell: a new 8-character id", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); const i = n ? n.cells.findIndex((y) => y.id === "load") : -1; const k = n && n.cells[i + 1]; return [ran(x) && !!k && k.cell_type === "markdown" && k.source === "## Section" && /^[\w-]{8}$/.test(String(k.id)) && !("outputs" in k), outOf(x).slice(0, 120) + " | " + JSON.stringify(k).slice(0, 120)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), new_source: "import os", cell_type: "code", edit_mode: "insert" }, "insert with no cell_id: at the start, a code cell with empty outputs", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); const k = n && n.cells[0]; return [ran(x) && !!k && k.source === "import os" && k.cell_type === "code" && Array.isArray(k.outputs) && k.execution_count === null, JSON.stringify(k).slice(0, 160)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "y", edit_mode: "insert" }, "insert without cell_type: refused", failed(/Cell type is required/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "pic", new_source: "", edit_mode: "delete" }, "delete by id", (x, cc) => { const n = nbRead(cc, "nb.ipynb"); return [ran(x) && n && !n.cells.some((y) => y.id === "pic") && /Deleted cell pic/.test(outOf(x)), outOf(x).slice(0, 120)]; }],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "cell-99", new_source: "", edit_mode: "delete" }, "delete cell-99: \"does not exist\"", failed(/Cell with index 99 does not exist/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "nope", new_source: "z" }, "an unknown id: \"not found\"", failed(/Cell with ID "nope" not found/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), new_source: "z" }, "replace with no cell_id: refused", failed(/Cell ID must be specified/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "z", edit_mode: "move" }, "an unknown edit_mode: refused in Claude Code's words (InputValidationError)", failed(/InputValidationError[\s\S]*expected one of \\"replace\\"\|\\"insert\\"\|\\"delete\\"/)],
      ["notebook_edit", { notebook_path: c.p("nb.ipynb"), cell_id: "load", new_source: "z", cell_type: "raw" }, "cell_type raw: refused in Claude Code's words (InputValidationError)", failed(/InputValidationError[\s\S]*expected one of \\"code\\"\|\\"markdown\\"/)],
      ["notebook_edit", { notebook_path: c.p("notes.txt"), cell_id: "a", new_source: "z" }, "not an .ipynb: refused", failed(/must be a Jupyter notebook/)],
      ["read", { file_path: c.p("bad.ipynb") }, "read the invalid notebook", (x) => [!!x && !!x.res, outOf(x).slice(0, 120)]],
      ["notebook_edit", { notebook_path: c.p("bad.ipynb"), cell_id: "cell-0", new_source: "z" }, "invalid JSON: \"Notebook is not valid JSON\"", failed(/not valid JSON|has not been read/)],
      ["read", { file_path: c.p("shape.ipynb") }, "read the notebook without sources", (x) => [!!x && !!x.res, outOf(x).slice(0, 120)]],
      ["notebook_edit", { notebook_path: c.p("shape.ipynb"), cell_id: "cell-0", new_source: "z" }, "cells without a source: \"not a valid Jupyter notebook\"", failed(/not a valid Jupyter notebook|has not been read/)],
      ["notebook_edit", { notebook_path: c.p("missing.ipynb"), cell_id: "cell-0", new_source: "z" }, "a missing notebook: \"Notebook file does not exist\"", failed(/does not exist/)],
      ["read", { file_path: c.p("rel.ipynb") }, "read rel.ipynb", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: "rel.ipynb", cell_id: "r1", new_source: "rel" }, "a relative path (the tool text says absolute): what happens", (x) => [!!x && !!x.res, (x && x.res ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 160)]],
    ],
    after: (o) => { const n = nbRead(o.c, "nb.ipynb"); const t = readFileSync(o.c.p("nb.ipynb"), "utf8"); return [["the notebook is still valid nbformat 4.5 JSON, one-space indent, last newline kept", !!n && n.nbformat === 4 && n.nbformat_minor === 5 && t.endsWith("}\n") && /^\{\n "cells"/.test(t), t.slice(0, 30).replace(/\n/g, "\\n")]]; },
  },
  {
    id: "nb-formats", what: "notebook_edit and the file's format: nbformat 4.4 (no ids), BOM and CRLF kept, a notebook changed since it was read, not UTF-8, a symlinked notebook, nbformat 3",
    setup: (c) => {
      const nb44 = { cells: [{ cell_type: "code", metadata: {}, execution_count: 1, outputs: [], source: ["a = 1"] }], metadata: {}, nbformat: 4, nbformat_minor: 4 };
      put(c.p("v44.ipynb"), JSON.stringify(nb44, null, 1) + "\n");
      writeFileSync(c.p("bom.ipynb"), "\uFEFF" + JSON.stringify({ cells: [{ cell_type: "markdown", id: "m1", metadata: {}, source: "hi" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1).replace(/\n/g, "\r\n") + "\r\n");
      put(c.p("changed.ipynb"), JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, execution_count: null, outputs: [], source: "a" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1) + "\n");
      writeFileSync(c.p("latin.ipynb"), Buffer.concat([Buffer.from('{"cells":[{"cell_type":"markdown","id":"l1","metadata":{},"source":"caf'), Buffer.from([0xe9]), Buffer.from('"}],"metadata":{},"nbformat":4,"nbformat_minor":5}\n')]));
      put(c.p("real", "r.ipynb"), JSON.stringify({ cells: [{ cell_type: "code", id: "r1", metadata: {}, execution_count: null, outputs: [], source: "r" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1) + "\n");
      c.nbLink = link(c.p("real", "r.ipynb"), c.p("link.ipynb"), "file");
      put(c.p("v3.ipynb"), JSON.stringify({ metadata: {}, nbformat: 3, nbformat_minor: 0, worksheets: [{ cells: [{ cell_type: "code", input: ["a = 1"], outputs: [], language: "python" }] }] }, null, 1) + "\n");
    },
    calls: (c) => [
      ["read", { file_path: c.p("v44.ipynb") }, "read v4.4", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: c.p("v44.ipynb"), cell_id: "cell-0", new_source: "a = 2" }, "nbformat 4.4: replace by cell-0", (x, cc) => { const n = nbRead(cc, "v44.ipynb"); return [ran(x) && n && n.cells[0].source === "a = 2", outOf(x).slice(0, 120)]; }],
      ["notebook_edit", { notebook_path: c.p("v44.ipynb"), cell_id: "cell-0", new_source: "b", cell_type: "markdown", edit_mode: "insert" }, "nbformat 4.4: an inserted cell gets no id", (x, cc) => { const n = nbRead(cc, "v44.ipynb"); return [ran(x) && n && n.cells.length === 2 && !("id" in n.cells[1]), JSON.stringify(n && n.cells[1]).slice(0, 120)]; }],
      ["read", { file_path: c.p("bom.ipynb") }, "read the BOM+CRLF notebook", (x) => [ran(x), outOf(x).slice(0, 80)]],
      ["notebook_edit", { notebook_path: c.p("bom.ipynb"), cell_id: "m1", new_source: "hello" }, "BOM and CRLF kept (2.1.330)", (x, cc) => { const b = readFileSync(cc.p("bom.ipynb")); const t = b.toString("utf8"); return [ran(x) && b[0] === 0xef && b[1] === 0xbb && /\r\n/.test(t) && !/[^\r]\n/.test(t) && /"hello"/.test(t), outOf(x).slice(0, 100)]; }],
      ["read", { file_path: c.p("changed.ipynb") }, "read changed.ipynb", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: c.p("changed.ipynb"), cell_id: "c1", new_source: "b" }, "changed on disk since the read: refused", failed(/modified|changed|read it again/i)],
      ["read", { file_path: c.p("latin.ipynb") }, "read the Latin-1 notebook", (x) => [!!x && !!x.res, outOf(x).slice(0, 80)]],
      ["notebook_edit", { notebook_path: c.p("latin.ipynb"), cell_id: "l1", new_source: "x" }, "not UTF-8: refused, file unchanged", (x, cc) => [!!x && x.res && x.res.code !== 0 && readFileSync(cc.p("latin.ipynb")).includes(0xe9), outOf(x).slice(0, 160)]],
      ["read", { file_path: c.p("link.ipynb") }, "read the symlinked notebook", (x) => [!!x && !!x.res, ""]],
      ["notebook_edit", { notebook_path: c.p("link.ipynb"), cell_id: "r1", new_source: "x" }, "a notebook that is a symlink: refused, naming its target", (x) => [!c.nbLink || (!!x && x.res && x.res.code !== 0 && /symbolic link/.test(outOf(x))), c.nbLink ? outOf(x).slice(0, 160) : "(no symlink on this machine)"]],
      ["read", { file_path: c.p("v3.ipynb") }, "read an nbformat 3 notebook", (x) => [!!x && !!x.res, outOf(x).slice(0, 120)]],
      ["notebook_edit", { notebook_path: c.p("v3.ipynb"), cell_id: "cell-0", new_source: "x" }, "nbformat 3: an answer (refused or edited), never a broken file", (x, cc) => { let ok = true; try { JSON.parse(readFileSync(cc.p("v3.ipynb"), "utf8")); } catch { ok = false; } return [!!x && !!x.res && ok, outOf(x).slice(0, 160)]; }],
    ],
    // (changed.ipynb is changed between its read and its edit: the scripted model's next call is held until the file is touched.)
    between: (c, k) => { if (k === 6) { const t = readFileSync(c.p("changed.ipynb"), "utf8"); writeFileSync(c.p("changed.ipynb"), t.replace('"a"', '"a2"')); } },
  },
  {
    id: "nb-perms", what: "notebook_edit is a file edit: Manual asks (answered Yes), outside the folder asks, protected paths ask, an Edit() deny rule refuses",
    mode: "default", answer: "yes",
    deny: ["Edit(locked/**)"],
    setup: (c) => {
      const nb = JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, execution_count: null, outputs: [], source: "a" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1) + "\n";
      put(c.p("in.ipynb"), nb); put(c.p("two.ipynb"), nb); put(join(c.top, "outside", "out.ipynb"), nb); put(c.p("locked", "l.ipynb"), nb); put(c.p(".vscode", "v.ipynb"), nb);
    },
    calls: (c) => [
      ["read", { file_path: c.p("in.ipynb") }, "read", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: c.p("in.ipynb"), cell_id: "c1", new_source: "inside" }, "Manual: a card, Yes → edited", (x, cc) => [!!x && x.cards.length > 0 && ran(x) && /inside/.test(readFileSync(cc.p("in.ipynb"), "utf8")), (x && x.cards[0]) || outOf(x).slice(0, 120)]],
      ["read", { file_path: c.p("two.ipynb") }, "read another", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: c.p("two.ipynb"), cell_id: "c1", new_source: "again" }, "the card shows the old line taken out and the new one put in", (x) => [!!x && !!x.shown && JSON.stringify(x.shown[0]) === '["-a","+again"]', JSON.stringify(x && x.shown)]],
      ["notebook_edit", { notebook_path: c.p("two.ipynb"), cell_id: "c1", new_source: "", edit_mode: "delete" }, "a cell to be deleted: the card shows what goes", (x) => [!!x && !!x.shown && JSON.stringify(x.shown[0]) === '["-again"]', JSON.stringify(x && x.shown)]],
      ["read", { file_path: join(c.top, "outside", "out.ipynb") }, "read outside (a card, Yes)", (x) => [!!x && !!x.res, (x && x.cards[0]) || ""]],
      ["notebook_edit", { notebook_path: join(c.top, "outside", "out.ipynb"), cell_id: "c1", new_source: "outside" }, "outside the folder: a card naming it, Yes → edited", (x) => [!!x && x.cards.length > 0, (x && x.cards[0]) || outOf(x).slice(0, 120)]],
      ["read", { file_path: c.p("locked", "l.ipynb") }, "read locked", (x) => [!!x && !!x.res, ""]],
      ["notebook_edit", { notebook_path: c.p("locked", "l.ipynb"), cell_id: "c1", new_source: "locked" }, "Edit(locked/**) deny rule: refused, unchanged", (x, cc) => [!!x && !ran(x) && !/locked"/.test(readFileSync(cc.p("locked", "l.ipynb"), "utf8").replace(/"source": "a"/, "")), outOf(x).slice(0, 160)]],
      ["read", { file_path: c.p(".vscode", "v.ipynb") }, "read .vscode", (x) => [!!x && !!x.res, ""]],
      ["notebook_edit", { notebook_path: c.p(".vscode", "v.ipynb"), cell_id: "c1", new_source: "vs" }, "a protected folder (.vscode): a card", (x) => [!!x && x.cards.length > 0, (x && x.cards[0]) || outOf(x).slice(0, 160)]],
    ],
  },
  {
    id: "nb-auto", what: "notebook_edit in Auto: inside runs with no card; outside the folder and a protected folder ask (answered No, nothing written)",
    mode: "auto", answer: "no",
    setup: (c) => {
      const nb = JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, execution_count: null, outputs: [], source: "a" }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1) + "\n";
      put(c.p("in.ipynb"), nb); put(join(c.home, "out.ipynb"), nb); put(c.p(".vscode", "v.ipynb"), nb);
    },
    calls: (c) => [
      ["read", { file_path: c.p("in.ipynb") }, "read", (x) => [ran(x), ""]],
      ["notebook_edit", { notebook_path: c.p("in.ipynb"), cell_id: "c1", new_source: "inside" }, "inside: no card, edited", (x) => [!!x && !x.cards.length && ran(x), outOf(x).slice(0, 120)]],
      ["read", { file_path: join(c.home, "out.ipynb") }, "read outside (a card, No)", (x) => [!!x, (x && x.cards[0]) || outOf(x).slice(0, 100)]],
      ["notebook_edit", { notebook_path: join(c.home, "out.ipynb"), cell_id: "c1", new_source: "outside" }, "outside: asked or refused, not written", (x, cc) => [!!x && !ran(x) && !/outside/.test(readFileSync(join(cc.home, "out.ipynb"), "utf8")), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
      ["read", { file_path: c.p(".vscode", "v.ipynb") }, "read .vscode", (x) => [!!x, ""]],
      ["notebook_edit", { notebook_path: c.p(".vscode", "v.ipynb"), cell_id: "c1", new_source: "vs" }, "protected .vscode: a card (No), not written", (x, cc) => [!!x && x.cards.length > 0 && !/"vs"/.test(readFileSync(cc.p(".vscode", "v.ipynb"), "utf8")), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
    ],
  },
  // READ, WRITE AND EDIT (2026-12-22): files-rwe-scenarios.mjs.
  ...rweScenarios({ put, link, has, lacks, all, failed, ran, outOf, rel, WIN, MAC: process.platform === "darwin" }),
];

// ── Run ──
// (FILESAI_PART "2/6": every sixth scenario from the second on, so `npm test` runs them side by side.)
const PART = /^(\d+)\/(\d+)$/.exec(process.env.FILESAI_PART || "");
const LIST = asAsked(SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id)), ONLY).filter((_, i) => !PART || i % Number(PART[2]) === Number(PART[1]) - 1);
log("files-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && STOP.full()) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, checks = [], error = "";
  try {
    const c = computer();
    s.setup(c);
    const calls = s.calls(c);
    dryQueue = calls.map(([t, a]) => [t, a]); helperQueue = (s.helper || []).map((x) => x); HELPER = []; DRY_IDS = [];
    if (DRY && s.between) {
      // (Held one call at a time, so a file can change between two of them.)
      const q = dryQueue; let k = 0; dryQueue = { shift: () => { s.between(c, k); return q[k++]; } };
    }
    o = await live(s, c, calls);
    log(DRY ? "" : "PROMPT: " + o.prompt.slice(0, 600));
    log(transcript(o));
    const matched = matchSteps(o, calls);
    for (const [k, [tool, args, name, expect]] of calls.entries()) {
      const x = matched[k];
      let pass = false, detail = "";
      try { [pass, detail] = x ? expect(x, c) : [false, "not tried (Grok made no such call)"]; } catch (e) { pass = false; detail = "check error: " + String(e.message || e); }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.after) for (const r of s.after(o)) checks.push(r);
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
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
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count | " + STOP.line());
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
