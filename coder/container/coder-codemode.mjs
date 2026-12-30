// CODE MODE AND ITS REPL TOOL (owner-approved, 2026-12-09; the reference app's "Run tool calls from code with Code Mode",
// code-mode.md, and its tools reference's REPL row: "Runs the JavaScript that Claude writes in Code Mode. Available only when
// Code Mode is on", permission required: No).
//
// Off by default. On with CODER_EXPERIMENTAL_CODE_MODE=1 (the reference's CLAUDE_CODE_EXPERIMENTAL_CODE_MODE is read too) in
// the chat's own environment or the person's own settings, never a project's files (the reference "ignores this variable in a
// project's settings files"), or with the Settings page's switch; a 0 in any of those keeps it off ("With a `0` in one place,
// Code Mode stays off even if you set `1` in another"). Local chats only.
//
// When on, Grok gets the `repl` tool. The JavaScript it writes runs in a worker thread of its own, in a fresh context with no
// require, no import() and no eval; each tool call the code makes (`$`...``, read, write, edit, grep, glob, webFetch,
// webSearch, tool(name, args)) comes back to Coder's loop as an ordinary call of that tool, with its own id starting
// "repl_", and goes through exactly the checks a direct call goes through: deny and ask rules, the Tools page's Ask, Always
// allow and Never, hooks, its card, the sandbox. The chat shows those calls (their diffs and output), not the code; the code
// is a collapsed "Code" row. The run stops after ten minutes (the reference's limit for code Claude waits on).

import { Worker } from "node:worker_threads";
import vm from "node:vm";

export const REPL_TOOL_NAME = "repl";
/** The reference's limit for code it waits on: "the code stops after ten minutes". */
export const REPL_LIMIT_MS = 10 * 60_000;
/** How much of the code's output Grok is given back. */
export const REPL_OUT_MAX = 30_000;
/** The prefix of the ids of the calls code makes (the reference's tool_use_id values "start with `repl_`"). */
export const REPL_ID_PREFIX = "repl_";

const on = (v) => /^(1|true|yes|on)$/i.test(String(v ?? "").trim());
const off = (v) => /^(0|false|no|off)$/i.test(String(v ?? "").trim());

/**
 * Whether Code Mode is on for this chat: `vars` are the owner's own variables (the chat's environment and the person's own
 * settings, never a project's), `prefs` the Settings page's. A 0 anywhere wins; then a 1; then the Settings switch.
 */
export function codeModeOn(vars, prefs) {
  const v = vars && typeof vars === "object" ? vars : {};
  const names = ["CODER_EXPERIMENTAL_CODE_MODE", "CLAUDE_CODE_EXPERIMENTAL_CODE_MODE"];
  if (names.some((n) => off(v[n]))) return false;
  if (names.some((n) => on(v[n]))) return true;
  return !!(prefs && prefs.codeMode === true);
}

/** The line near the top of a chat, as the reference's: "Code Mode (experimental) is on · …". */
export const CODE_MODE_ON_LINE = "Code Mode (experimental) is on · this chat can be continued only with Code Mode on";

export const REPL_DESCRIPTION = [
  "Runs JavaScript that makes several tool calls in one step (Code Mode). Write an async script body: top-level await works, and the value of the last expression is the result you get back (keep it small: return only what you need to read).",
  "In the code you can call:",
  "- $`command` runs a shell command (as bash). Interpolated values are quoted for you (an array becomes several quoted words). `await $`...`` gives { stdout, exitCode } and throws when the exit code is not 0; .text() gives the output as a string, .lines() its lines, .json() it parsed; .nothrow() never throws (check exitCode).",
  "- read(path, { offset, limit }) gives a file's text as read shows it (with line numbers).",
  "- write(path, content) writes a whole file; edit(path, old_string, new_string, { replace_all }) changes part of one.",
  "- glob(pattern, { path }) gives an array of the matching paths ([] when none), e.g. for (const f of await glob('src/**/*.ts')).",
  "- grep(pattern, { path, glob, output_mode, '-i', ... }) gives an array: with output_mode 'files_with_matches' (the default) the matching files' paths; with 'content' the matching lines as grep shows them (strings); with 'count' { path, count } objects. [] when nothing matches.",
  "- webFetch(url, prompt) and webSearch(query) use the web tools.",
  "- tool(name, args) calls any of your other tools by its name with its arguments, and gives its answer as text.",
  "- console.log(...) adds to the output; sleep(ms) waits.",
  "Run independent calls at the same time with Promise.all. Each call is checked exactly as if you had made it yourself: a call the owner refuses, a rule denies, or a connector's tool that fails throws an Error with the reason (catch it to go on). There is no require, import() or eval, and nothing carries over between repl calls: each run starts fresh. The run stops after 10 minutes.",
].join("\n");

export const REPL_TOOL = Object.freeze({
  type: "function",
  function: {
    name: REPL_TOOL_NAME,
    description: REPL_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {
        code: { type: "string", description: "The JavaScript to run." },
        description: { type: "string", description: "A few words on what the code does." },
      },
      required: ["code"],
      additionalProperties: false,
    },
  },
});

/** What Grok is told when Code Mode is on (added to its instructions). */
export const CODE_MODE_SYSTEM = "CODE MODE IS ON. Prefer the repl tool for tasks that take many related tool calls: a change that repeats across many files, a search whose results need filtering before you read them, several independent commands that can run at the same time. In one piece of code you can run commands in parallel, use one result in the next call and return only the part of the output you need to read. The owner sees each tool call the code makes (its diff, its output), not the code itself. For a single simple step, call the tool directly.";

/** The tools' names the code's helpers stand for. */
const HELPERS = { read: "read", write: "write", edit: "edit", grep: "grep", glob: "glob", webFetch: "web_fetch", webSearch: "web_search" };

/** A refused call's answer (it did not run): a rule's or the Tools page's denial, the owner's No, an input error. */
export function refusedAnswer(content) {
  const s = String(content ?? "");
  return /^(error|Error)\b/.test(s) || /denied by your permission settings|has been denied|was denied|Permission for this action was denied|requires confirmation/i.test(s.slice(0, 600)) || /^Permission to use .* has been denied/.test(s) || /^The user doesn't want to proceed/.test(s) || /^not run\b/i.test(s) || /has been denied\.?$/.test(s) || /^\[Request interrupted/.test(s) || /^Tool call skipped/.test(s);
}

/** Glob's text as an array of paths (no notes, [] for "No files found"). */
export function globList(text) {
  return String(text ?? "").split("\n").map((x) => x.replace(/\r$/, "")).filter((x) => x && x !== "No files found" && !/^\(Showing /.test(x) && !/^The search (stopped|took)|^Search stopped/i.test(x));
}

/** Grep's text as an array, by output_mode: paths, lines (content), or { path, count } (count). */
export function grepList(text, mode) {
  const m = mode === "content" || mode === "count" ? mode : "files_with_matches";
  let lines = String(text ?? "").split("\n").map((x) => x.replace(/\r$/, ""));
  lines = lines.filter((x) => x !== "" && !/^(No matches found|No files found|No entries at this offset)/.test(x) && !/^\[Showing results with pagination/.test(x) && !/^The search (stopped|took)|^Search stopped/i.test(x));
  if (m === "files_with_matches") return lines.filter((x) => !/^Found \d+ files?\b/.test(x));
  if (m === "count") return lines.filter((x) => !/^Found \d+ total occurrences?/.test(x)).map((x) => { const k = x.lastIndexOf(":"); return k > 0 && /^\d+$/.test(x.slice(k + 1)) ? { path: x.slice(0, k), count: Number(x.slice(k + 1)) } : null; }).filter(Boolean);
  return lines;
}

/** A shell word, single-quoted. */
export function shellQuote(v) {
  const s = String(v ?? "");
  if (/^[A-Za-z0-9_\-./=:@%+,]+$/.test(s)) return s;
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

/** The command a $`...` template stands for: interpolated values quoted, an array as several words, { raw } as is. */
export function shellCommand(strings, values) {
  let out = "";
  for (let k = 0; k < strings.length; k++) {
    out += strings[k];
    if (k < values.length) {
      const v = values[k];
      out += Array.isArray(v) ? v.map(shellQuote).join(" ") : v && typeof v === "object" && typeof v.raw === "string" ? v.raw : shellQuote(v);
    }
  }
  return out;
}

/**
 * The script as an async function's body whose last expression is returned (the reference: "The last line returns the
 * file's path and the test output to Claude"). `compiles` says whether a source compiles. Tries each top-level line or `;`
 * boundary from the end; with none that works, the body as given (its result is then undefined).
 */
export function withReturn(code, compiles) {
  const src = String(code ?? "").replace(/\s+$/, "");
  const cuts = topLevelCuts(src);
  for (let k = cuts.length - 1; k >= 0; k--) {
    const head = src.slice(0, cuts[k]), tail = src.slice(cuts[k]).trim().replace(/;+\s*$/, "");
    if (!tail || /^(const|let|var|if|for|while|do|switch|try|function|async\s+function|class|return|throw|import|export|break|continue|\{|\})\b/.test(tail) || /^[{}]/.test(tail)) continue;
    const body = head + "\nreturn (\n" + tail + "\n);";
    if (compiles(body)) return body;
    // (A later line that continues an expression started earlier: try the next cut back.)
  }
  return src;
}

/** Offsets where a top-level statement could start: after a `;` or a line break outside brackets, strings and comments. */
export function topLevelCuts(src) {
  const cuts = [0];
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], nx = src[i + 1];
    if (ch === "/" && nx === "/") { while (i < src.length && src[i] !== "\n") i++; if (depth === 0) cuts.push(i + 1); continue; }
    if (ch === "/" && nx === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 1; continue; }
    if (ch === "'" || ch === '"') { i = skipString(src, i, ch); continue; }
    if (ch === "`") { i = skipTemplate(src, i); continue; }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") { depth = Math.max(0, depth - 1); if (depth === 0 && ch === "}") cuts.push(i + 1); }
    else if ((ch === ";" || ch === "\n") && depth === 0) cuts.push(i + 1);
  }
  return [...new Set(cuts)].filter((n) => n < src.length).sort((a, b) => a - b);
}
function skipString(src, i, q) { for (let j = i + 1; j < src.length; j++) { if (src[j] === "\\") { j++; continue; } if (src[j] === q || src[j] === "\n") return j; } return src.length; }
function skipTemplate(src, i) {
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === "\\") { j++; continue; }
    if (src[j] === "`") return j;
    if (src[j] === "$" && src[j + 1] === "{") { let d = 1; j += 2; for (; j < src.length && d > 0; j++) { if (src[j] === "{") d++; else if (src[j] === "}") d--; else if (src[j] === "`") j = skipTemplate(src, j); else if (src[j] === "'" || src[j] === '"') j = skipString(src, j, src[j]); } j--; }
  }
  return src.length;
}

/** Why a script can't run at all, or "". */
export function scriptProblem(code) {
  if (typeof code !== "string" || !code.trim()) return "error: give the code to run";
  if (code.length > 200_000) return "error: the code is too long (at most 200,000 characters)";
  if (/\bimport\s*\(/.test(code) || /^\s*import\s[\s\S]*?from\s/m.test(code)) return "error: the code contains import, and code can't load modules: use $`...` to run a program instead";
  return "";
}

// THE WORKER: the code in a fresh context with no require, import() or eval (strings can't become code), its helpers posting
// each tool call to Coder's loop and waiting for its answer.
const WORKER_SRC = String.raw`
const { parentPort, workerData } = require("node:worker_threads");
const vm = require("node:vm");
let n = 0;
const waiting = new Map();
const used = new Set();
const out = [], err = [];
parentPort.on("message", (m) => { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } });
const call = (name, args) => new Promise((resolve) => { const id = "c" + (++n); waiting.set(id, resolve); used.add(name); parentPort.postMessage({ call: { id, name, args } }); });
const fmt = (a) => a.map((x) => (typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(" ");
const answerOf = async (name, args) => {
  const r = await call(name, args);
  if (r.refused) { const e = new Error(String(r.content || "refused")); e.refused = true; throw e; }
  return String(r.content ?? "");
};
const quote = (v) => { const s = String(v ?? ""); return /^[A-Za-z0-9_\-./=:@%+,]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'"; };
const shellCommand = (strings, values) => { let o = ""; for (let k = 0; k < strings.length; k++) { o += strings[k]; if (k < values.length) { const v = values[k]; o += Array.isArray(v) ? v.map(quote).join(" ") : v && typeof v === "object" && typeof v.raw === "string" ? v.raw : quote(v); } } return o; };
const globList = __GLOBLIST__;
const grepList = __GREPLIST__;
class ShellError extends Error {}
const shell = (command, opts) => {
  let ran = null;
  const run = () => (ran ||= call("bash", { command }).then((r) => {
    if (r.refused) { const e = new ShellError(String(r.content || "refused")); e.refused = true; throw e; }
    const res = { stdout: String(r.content ?? ""), stderr: "", exitCode: Number.isInteger(r.code) ? r.code : 0 };
    return res;
  }));
  const done = () => run().then((res) => { if (!opts.nothrow && res.exitCode !== 0) { const e = new ShellError("command failed with exit code " + res.exitCode + ": " + command + "\n" + res.stdout.slice(-2000)); e.exitCode = res.exitCode; e.stdout = res.stdout; throw e; } return res; });
  const p = {
    then: (a, b) => done().then(a, b),
    catch: (b) => done().catch(b),
    finally: (f) => done().finally(f),
    text: () => done().then((r) => r.stdout),
    lines: () => done().then((r) => r.stdout.split("\n").filter((x) => x !== "")),
    json: () => done().then((r) => JSON.parse(r.stdout)),
    nothrow: () => shell(command, { ...opts, nothrow: true }),
    quiet: () => p,
    toJSON: () => "[command: " + command + "]",
  };
  return p;
};
const sandbox = Object.create(null);
Object.assign(sandbox, {
  $: (strings, ...values) => shell(Array.isArray(strings) ? shellCommand(strings, values) : String(strings), {}),
  read: (path, o = {}) => answerOf("read", { path, ...(o || {}) }),
  write: (path, content) => answerOf("write", { path, content: String(content ?? "") }),
  edit: (path, old_string, new_string, o = {}) => answerOf("edit", { path, old_string, new_string, ...(o || {}) }),
  grep: (pattern, o = {}) => answerOf("grep", { pattern, ...(o || {}) }).then((t) => grepList(t, (o && o.output_mode) || "files_with_matches")),
  glob: (pattern, o = {}) => answerOf("glob", { pattern, ...(o || {}) }).then(globList),
  webFetch: (url, prompt = "") => answerOf("web_fetch", { url, prompt }),
  webSearch: (query, o = {}) => answerOf("web_search", { query, ...(o || {}) }),
  tool: (name, args = {}) => answerOf(String(name), args && typeof args === "object" ? args : {}),
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, Math.min(Number(ms) || 0, 600000)))),
  console: { log: (...a) => out.push(fmt(a)), info: (...a) => out.push(fmt(a)), warn: (...a) => err.push(fmt(a)), error: (...a) => err.push(fmt(a)) },
  setTimeout, clearTimeout, URL, TextEncoder, TextDecoder,
});
const ctx = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
const settle = async (v, depth = 0) => {
  if (v && typeof v.then === "function") v = await v;
  if (depth > 1 || !v || typeof v !== "object") return v;
  if (Array.isArray(v)) return Promise.all(v.map((x) => settle(x, depth + 1)));
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = await settle(x, depth + 1);
  return o;
};
(async () => {
  let result, error = "";
  try {
    const fn = new vm.Script("(async () => {\n" + workerData.body + "\n})", { filename: "code.js" }).runInContext(ctx);
    result = await settle(await fn());
  } catch (e) {
    error = e && e.stack && !e.refused && !(e instanceof ShellError) ? String(e.stack).split("\n").slice(0, 4).join("\n") : String((e && e.message) || e);
  }
  let text;
  try { text = result === undefined ? "" : typeof result === "string" ? result : JSON.stringify(result, null, 2); } catch { text = String(result); }
  parentPort.postMessage({ done: { result: text ?? "", stdout: out.join("\n"), stderr: err.join("\n"), error, toolsUsed: [...used] } });
})();
`;

/** Whether `body`, as an async function's body, compiles. */
export function compiles(body) {
  try { new vm.Script("(async () => {\n" + body + "\n})"); return true; } catch { return false; }
}

/**
 * ONE RUN OF CODE. `next()` waits for the code's next tool calls (a batch: the calls it made at the same time) or its end;
 * `answer(id, content, code)` gives a call its answer; `stop(why)` ends it. `limitMs`: its time limit.
 */
export function startRepl(code, { limitMs = REPL_LIMIT_MS, now = Date.now, batchMs = 15 } = {}) {
  const body = withReturn(code, compiles);
  const queue = [];
  let done = null, wake = null, worker = null;
  const started = now();
  const settle = (d) => { if (done) return; done = d; if (wake) { const w = wake; wake = null; w(); } try { worker && worker.terminate(); } catch { /* gone */ } };
  try {
    worker = new Worker(WORKER_SRC.replace("__GLOBLIST__", () => globList.toString()).replace("__GREPLIST__", () => grepList.toString()), { eval: true, workerData: { body }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
  } catch (e) {
    done = { result: "", stdout: "", stderr: "", error: "the code could not start: " + String((e && e.message) || e), toolsUsed: [] };
  }
  const timer = done ? null : setTimeout(() => settle({ result: "", stdout: "", stderr: "", error: "the code was stopped after " + (limitMs >= 60000 ? Math.round(limitMs / 60000) + " minutes" : Math.round(limitMs / 1000) + " seconds") + " (its time limit)", timedOut: true, toolsUsed: [] }), limitMs);
  if (timer && typeof timer.unref === "function") timer.unref();
  if (worker) {
    worker.on("message", (m) => {
      if (m && m.call) { queue.push(m.call); if (wake) { const w = wake; wake = null; setTimeout(w, batchMs); } }
      else if (m && m.done) { clearTimeout(timer); settle(m.done); }
    });
    worker.on("error", (e) => { clearTimeout(timer); settle({ result: "", stdout: "", stderr: "", error: String((e && e.message) || e), toolsUsed: [] }); });
    worker.on("exit", () => { clearTimeout(timer); settle({ result: "", stdout: "", stderr: "", error: "the code stopped", toolsUsed: [] }); });
  }
  return {
    body,
    started,
    async next() {
      if (!queue.length && !done) await new Promise((r) => { wake = r; });
      if (queue.length) return { calls: queue.splice(0) };
      return { done };
    },
    answer(id, content, code, refused) { if (worker && !done) worker.postMessage({ id, content: String(content ?? ""), code: Number.isInteger(code) ? code : undefined, refused: !!refused }); },
    stop(why = "the code was stopped") { clearTimeout(timer); settle({ result: "", stdout: "", stderr: "", error: why, stopped: true, toolsUsed: [] }); },
    get over() { return !!done; },
  };
}

/** The code's answer, as Grok reads it: its result, its console output and its error, cut to REPL_OUT_MAX. */
export function replAnswer(d) {
  const x = d || {};
  const parts = [];
  if (x.error) parts.push("error: " + x.error);
  if (x.result !== undefined && x.result !== "") parts.push("result:\n" + x.result);
  if (x.stdout) parts.push("stdout:\n" + x.stdout);
  if (x.stderr) parts.push("stderr:\n" + x.stderr);
  if (Array.isArray(x.toolsUsed) && x.toolsUsed.length) parts.push("toolsUsed: " + x.toolsUsed.join(", "));
  let s = parts.length ? parts.join("\n\n") : "(the code finished with no result)";
  if (s.length > REPL_OUT_MAX) s = s.slice(0, REPL_OUT_MAX / 2) + "\n\n… (" + (s.length - REPL_OUT_MAX) + " characters cut from the middle: return less, or filter in the code) …\n\n" + s.slice(-REPL_OUT_MAX / 2);
  return s;
}

/** The tool a code's call names, as Coder's loop takes it: a helper's tool, or `name` itself; never repl (no nesting). */
export function innerCall(call, replId, k) {
  const name = String((call && call.name) || "");
  const tool = HELPERS[name] || name;
  return { id: REPL_ID_PREFIX + String(replId).replace(/[^\w-]/g, "").slice(-12) + "_" + String((call && call.id) || k).replace(/[^\w-]/g, ""), name: tool, args: call && call.args && typeof call.args === "object" && !Array.isArray(call.args) ? call.args : {}, repl: replId, replKey: call && call.id };
}
