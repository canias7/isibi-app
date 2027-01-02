// CODER'S AI CALL (2026-11-05). One request to xAI's Responses endpoint, so
// Grok can search the web itself (owner: "no free search", and after one test
// call: "yes" to Grok's own search). Coder keeps its conversation in the
// OpenAI chat shape (messages, tool_calls, tool answers); this file turns it
// into the Responses shape and back, so nothing else changes.
// On Coder's machines it runs with no key at all (owner, 2026-11-07, step 1:
// "the Grok key out of the machine"): each call goes to Coder's Worker with the
// job's pass (`via`), and the Worker adds the key. A machine made in a test, or
// a key in the environment, still calls xAI itself.
export const CODER_ENDPOINT = "https://api.x.ai/v1/responses";
export const CODER_DEFAULT_MODEL = "grok-4.7";
export const CODER_CALL_MS = 10 * 60 * 1000; // (Claude Code's default request time limit, 10 minutes. 2026-11-19.)

// THE MODEL PICKER (owner, 2026-11-05: "put the model picker, put grok 4.7
// attached to its effort levels"). Each model with the effort levels it takes;
// the screen shows this list and the Worker refuses anything not on it.
export const CODER_MODELS = [
  // xAI's docs (docs.x.ai/docs/guides/reasoning, checked 2026-11-06): grok-4.7 takes
  // reasoning.effort low / medium / high (xAI's default) / xhigh; reasoning cannot be turned off.
  // CODER'S DEFAULT IS LOW (owner, 2026-11-10: "can you do the effort level on low and make sure it's actually on low"):
  // xAI's "Uses some reasoning tokens, but still fast", for "latency-sensitive agentic use and simple tool calling".
  // ITS CONTEXT WINDOW (xAI's model list: maxPromptLength 500,000 tokens), for Claude Code's auto-compact (coder-compact.mjs
  // compactLimits; the owner, 2026-11-14: "yes copy claude code").
  { id: "grok-4.7", name: "Grok 4.7", efforts: ["low", "medium", "high", "xhigh"], effort: "low", contextWindow: 500_000 },
];
/**
 * THE COMMIT CREDIT LINE NAMES THE MODEL (the reference's settings: its commit trailer names the model that made the change;
 * the owner, 2026-12-07): `Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>`, the list's name for the model that ran
 * the turn (a helper's own model on a helper's commits); Coder's name alone when no model is known.
 */
export const CO_AUTHOR_MAIL = "coder@gofarther.dev";
export function coAuthorLine(model) {
  const id = String(model || "").trim(), m = CODER_MODELS.find((x) => x.id === id);
  const name = (m ? m.name : /^[a-z0-9][a-z0-9._-]{1,60}$/i.test(id) ? id : "").replace(/[()<>\n]/g, "");
  return "Co-Authored-By: Coder" + (name ? " (" + name + ")" : "") + " <" + CO_AUTHOR_MAIL + ">";
}
/** The default line, whatever model it names (so a helper's prompt can carry its own model's name in its place). */
export const CO_AUTHOR_DEFAULT_RE = /^Co-Authored-By: Coder(?: \([^()<>\n]*\))? <coder@gofarther\.dev>$/m;
/** A model's context window, in tokens: the list's, or the first model's for one not on it. */
export const modelWindow = (model) => (CODER_MODELS.find((x) => x.id === model) || CODER_MODELS[0]).contextWindow;
/** A model and effort from the list: `{ model, effort }`, the defaults for anything else. */
export function pickModel(model, effort) {
  const m = CODER_MODELS.find((x) => x.id === model) || CODER_MODELS[0];
  return { model: m.id, effort: m.efforts.includes(effort) ? effort : m.effort };
}

/** The model to use: CODER_MODEL when it looks like a model id, else the default. */
export function coderModel(env) {
  const m = env && typeof env.CODER_MODEL === "string" ? env.CODER_MODEL.trim() : "";
  // `default` is the deploy's own word for "not set" (an empty secret fails a deploy).
  return m !== "default" && /^[a-z0-9][a-z0-9._-]{1,60}$/i.test(m) ? m : CODER_DEFAULT_MODEL;
}

/** A request's JSON with no half letter in it. HALF AN EMOJI IS NO TEXT: an app that shortens its texts can leave one, and so can a cut of our own
 *  through a long answer or a long description. JSON writes it as a bare \udXXX, which a strict reader refuses, the whole request with it, and it stays in the
 *  chat, so every later message there can be refused too. It becomes the mark for a letter that can't be read. (2027-01-01.) */
export const wholeLetters = (json) => (json.includes("\\ud") ? json.replace(/(?<!\\)((?:\\\\)*)\\ud[89a-f][\da-f]{2}/g, "$1\ufffd") : json);
/** Coder's chat-shaped messages as Responses input: `{ instructions, input }`. */
export function toResponsesInput(messages) {
  const sys = [], input = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || typeof m !== "object") continue;
    if (m.role === "system") { sys.push(String(m.content || "")); continue; }
    if (m.role === "tool") { input.push({ type: "function_call_output", call_id: String(m.tool_call_id || ""), output: String(m.content ?? "") }); continue; }
    if (m.role === "assistant") {
      if (m.content) input.push({ role: "assistant", content: String(m.content) });
      for (const c of Array.isArray(m.tool_calls) ? m.tool_calls : []) {
        const f = (c && c.function) || {};
        input.push({ type: "function_call", call_id: String(c.id || ""), name: String(f.name || ""), arguments: typeof f.arguments === "string" ? f.arguments : JSON.stringify(f.arguments || {}) });
      }
      continue;
    }
    if (m.role === "user") {
      const imgs = Array.isArray(m.images) ? m.images : [];
      input.push(imgs.length ? { role: "user", content: [{ type: "input_text", text: String(m.content ?? "") }, ...imgs.map((u) => ({ type: "input_image", image_url: u, detail: "auto" }))] } : { role: "user", content: String(m.content ?? "") });
    }
  }
  return { instructions: sys.join("\n\n"), input };
}
/**
 * Coder's function tools in the Responses shape, and xAI's own web search only for a request that asks for it (`webSearch`:
 * true, or its domain filters, { allowed_domains } or { excluded_domains }). Since web search became Coder's own tool, like
 * Claude Code's WebSearch (the owner, 2026-11-14: "start fixing and filling in gaps on those tools"; coder-websearch.mjs),
 * only that tool's own request asks: every other call, Coder's and Gloopy's included, searches only through the tool.
 */
/** A tool list with one definition per function name, the first kept (toResponsesTools; the chat's and a fork's tools). */
export function uniqToolsByName(tools) {
  const seen = new Set();
  return (Array.isArray(tools) ? tools : []).filter((x) => { const n = x && x.function ? String(x.function.name || "") : ""; if (!n) return true; if (seen.has(n)) return false; seen.add(n); return true; });
}
export function toResponsesTools(tools, { webSearch = false } = {}) {
  // (ONE DEFINITION PER NAME, the first kept, live test 2026-12-17: a fork of the chat inherits the chat's tools, connector tools
  // among them, and its loop added the connectors' tools again; Grok refused the whole request, "Duplicate function definition
  // provided: mcp__context7__resolve-library-id". Every request to Grok goes through here.)
  const out = uniqToolsByName((Array.isArray(tools) ? tools : []).filter((x) => x && x.type === "function" && x.function)).map((x) => ({ type: "function", name: x.function.name, description: x.function.description, parameters: x.function.parameters }));
  if (!webSearch) return out;
  // (xAI's filters: "allowed_domains cannot be set together with excluded_domains in the same request".)
  const w = typeof webSearch === "object" ? webSearch : {};
  const list = (k) => (Array.isArray(w[k]) ? w[k].filter((x) => typeof x === "string" && x) : []);
  const filters = list("allowed_domains").length ? { allowed_domains: list("allowed_domains") } : list("excluded_domains").length ? { excluded_domains: list("excluded_domains") } : null;
  return [{ type: "web_search", ...(filters ? { filters } : {}) }, ...out];
}
/** A Responses answer as `{ message, searches }`: the chat-shaped message, and the web searches Grok made. */
export function fromResponsesOutput(j) {
  let text = "";
  const tool_calls = [], searches = [];
  for (const item of Array.isArray(j && j.output) ? j.output : []) {
    if (!item) continue;
    // Two messages (say, one before a web search and one after) are two paragraphs (live test, 2026-11-06: "tips.- Keep…").
    if (item.type === "message") { const part = (Array.isArray(item.content) ? item.content : []).map((c) => (c && typeof c.text === "string" ? c.text : "")).join(""); text += text && part ? "\n\n" + part : part; }
    else if (item.type === "function_call") tool_calls.push({ id: String(item.call_id || item.id || ""), type: "function", function: { name: String(item.name || ""), arguments: typeof item.arguments === "string" ? item.arguments : JSON.stringify(item.arguments || {}) } });
    else if (item.type === "web_search_call") {
      const a = item.action || {};
      searches.push({ query: String(a.query || ""), sources: (Array.isArray(a.sources) ? a.sources : []).map((s) => String((s && s.url) || "")).filter(Boolean).slice(0, 10) });
    }
  }
  if (!text && !tool_calls.length && !searches.length) return { message: null, searches };
  return { message: { role: "assistant", content: text, ...(tool_calls.length ? { tool_calls } : {}) }, searches };
}

/**
 * CLAUDE CODE'S RETRIES FOR A MODEL CALL (the owner, 2026-11-11: "use the same claude code wording", after a live test where
 * xAI answered "Internal error during token generation" twice in a row and Coder, which tried once more, gave up; read from
 * Claude Code 2.1.322's own program): 10 more tries by default (its CLAUDE_CODE_MAX_RETRIES, at most 15; here
 * CODER_MAX_RETRIES), for 408, 409, 429, any 5xx and a connection that failed; each after the server's retry-after, else
 * 500 ms doubling each time up to 32 seconds, with up to a quarter more at random. While it waits, the chat says so in
 * plain words (retryLine, 2026-12-25; until then with the error itself).
 */
export const CUT_OFF_ERROR = "The answer got too long and was cut off. Send \u201ccontinue\u201d for the rest.";
export const MAX_RETRIES = 10, MAX_RETRIES_CLAMP = 15, RETRY_BASE_MS = 500, RETRY_MAX_MS = 32_000;
export const retryable = (status) => status === 408 || status === 409 || status === 429 || status >= 500;
export function maxRetriesOf(env) {
  const v = env && env.CODER_MAX_RETRIES;
  const n = v === undefined || v === null || String(v).trim() === "" ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_RETRIES_CLAMP) : MAX_RETRIES;
}
export function retryWaitMs(attempt, retryAfter = null, rand = Math.random) {
  const ra = retryAfter === null || retryAfter === undefined || String(retryAfter).trim() === "" ? NaN : Number(retryAfter);
  if (Number.isFinite(ra) && ra >= 0) return Math.min(Math.round(ra * 1000), 10 * 60_000);
  const base = Math.min(RETRY_BASE_MS * Math.pow(2, Math.max(1, attempt) - 1), RETRY_MAX_MS);
  return Math.round(base + rand() * 0.25 * base);
}
// THE CHAT'S LINE FOR A FAILED CALL, in Claude Code's words by the kind of failure (errors.md).
export function apiErrorText(e, clean = (x) => x) {
  const msg = clean(String((e && e.message) || e || "")).replace(/\s+/g, " ");
  const status = e && Number.isInteger(e.status) ? e.status : (/^AI call failed: (\d{3})/.exec(msg) || [])[1] ? Number(/^AI call failed: (\d{3})/.exec(msg)[1]) : 0;
  const text = msg.replace(/^AI call failed: \d{3} ?/, "").slice(0, 200);
  if (e && (e.name === "TimeoutError")) return "Request timed out";
  if (e && (e.noResponse || e.streamIdle)) return msg;
  if (status === 529 || (status >= 500 && /overloaded/i.test(text))) return "API Error: Repeated 529 Overloaded errors. The API is at capacity \u2014 this is usually temporary. Try again in a moment.";
  // (The plan's limit, src/plan-meter.mjs stopWords: plain words already, 2026-12-25.)
  if (status === 402 && text) { const m = /"message":"((?:[^"\\]|\\.)*)"/.exec(text); if (m) try { return JSON.parse('"' + m[1] + '"'); } catch { /* as it came */ } return text; }
  if (status >= 500) return "API Error: " + status + (text ? " " + text : "") + ". This is a server-side issue, usually temporary \u2014 try again in a moment.";
  // (The day's calls used up, coder-local.mjs: said as it is, not as a busy moment.)
  const day = status === 429 && /You have used today's local AI calls\. Try again tomorrow\./.exec(text);
  if (day) return day[0];
  if (status === 429) return "API Error: Request rejected (429) \u00b7 this may be a temporary capacity issue.";
  if (status >= 400) return "API Error: " + status + (text ? " " + text : "");
  return "The AI could not be reached: " + msg.slice(0, 220);
}
/** WHAT THE CHAT SAYS OF IT, Coder's and Mate's (2026-12-25): no codes and no counts, and what to do next. The words above stay
 *  for the turn's record (its `why`) and a helper's report. The day's calls or the plan used up, and a refused request, say why. */
export function plainErrorText(e, clean = (x) => x) {
  if (e && (e.noResponse || e.streamIdle)) return "The AI stopped answering. Your message is still in the chat: send \u201ctry again\u201d.";
  const t = apiErrorText(e, clean), status = (e && Number.isInteger(e.status) && e.status) || Number((/^API Error: (\d{3})/.exec(t) || [])[1]) || 0;
  if (/^You have used today's/.test(t) || status === 402) return t;
  if (/Repeated 529|\(429\)/.test(t)) return "The AI is busy right now. Try again in a minute.";
  if (t === "Request timed out") return "The AI took too long to answer. Try again in a moment.";
  if (status >= 500 || !/^API Error/.test(t)) return "The AI could not be reached. Try again in a few minutes.";
  // (Its own words, taken out of the JSON they came in; with none to read, the line ends there.)
  const said = t.replace(/^API Error: \d* ?/, ""), m = /"(?:message|error)"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(said);
  const why = m ? m[1].replace(/\\n/g, " ").replace(/\\(.)/g, "$1") : /[{}<>]/.test(said) ? "" : said;
  return "The AI didn't take this message" + (why ? ": " + why : ". Try saying it another way.");
}
/** How often a call asks whether its turn has come (src/plan-meter.mjs `waitAnswer`: many answers at once, for what is left of the plan): about a quarter of an hour. */
export const PLAN_WAITS = 60;
/** The line for that, said once. */
const turnLine = (waits) => (waits === 1 ? "Many things are running at once. This goes on when one of them is done." : "");
/** Its line while the call is tried again: one the second time, one when it goes on longer; "" for the others. */
export const mateRetryLine = ({ attempt, waits }) => (waits ? turnLine(waits) : attempt === 2 ? "The AI isn't answering. Trying again\u2026" : attempt === 6 ? "Still no answer. Trying for a few more minutes\u2026" : "");
/** Coder's: at every try, with how long it waits. */
export const retryLine = ({ attempt, maxRetries, waitMs, error, waits }) => waits ? turnLine(waits) :
  (/^AI call failed: (?:429|529)/.test(String(error || "")) ? "The AI is busy right now." : "The AI isn't answering.") +
  " Trying again in " + Math.max(1, Math.ceil((Number(waitMs) || 0) / 1000)) + "s (" + attempt + " of " + maxRetries + ")";

/**
 * A streamed Responses answer (server-sent events) read to its end: the final response object, as `r.json()` gives without
 * streaming (from response.completed, or response.incomplete for an answer cut at the output limit). `onDelta(text)` is told
 * the answer's words so far at each piece, two messages two paragraphs as fromResponsesOutput joins them. A stream that ends
 * before its final event throws (the loop's retry for an answer cut off while it came); response.failed or an error event
 * throws with its message.
 */
// THE STREAM IDLE WATCHDOG (docs, workflows: "a streaming idle watchdog ended the response first and
// CLAUDE_STREAM_IDLE_TIMEOUT_MS sets that watchdog's timeout"; env-vars: "When you set this variable explicitly, the minimum
// is 300000 (5 minutes) ... the byte-level watchdog caps the value at 30 minutes"; changelog: "(default 90s)"). Coder's name:
// CODER_STREAM_IDLE_TIMEOUT_MS. Used on the workflow agents' requests. 2026-12-03.
export const STREAM_IDLE_MS = 90_000, STREAM_IDLE_MIN_MS = 300_000, STREAM_IDLE_MAX_MS = 1_800_000;
export const STREAM_IDLE_ERROR = "API Error: Stream idle timeout - no chunks received";
export function streamIdleMsOf(env) {
  const raw = env && env.CODER_STREAM_IDLE_TIMEOUT_MS;
  const n = Number(raw);
  if (raw === undefined || raw === null || String(raw).trim() === "" || !Number.isFinite(n) || n <= 0) return STREAM_IDLE_MS;
  return Math.min(Math.max(Math.round(n), STREAM_IDLE_MIN_MS), STREAM_IDLE_MAX_MS);
}

// A CHAT'S OWN REQUEST THAT GOES QUIET (2026-12-22). Until now it waited up to ten minutes for an answer that never came, then
// tried again, up to ten times, with nothing said in the chat: the one thing found that fits a live turn that never ended.
// Claude Code's timers (network-config, "Streaming idle watchdogs"; errors, "No response from API"):
//   - the first-byte deadline: no response headers within 180 seconds, and one more for every 32 KB sent, ends the first try;
//     the second waits a second less than the request's own limit; then the turn ends, saying how long each waited
//     (CODER_STREAM_FIRST_BYTE_TIMEOUT_MS, 10 seconds to 30 minutes).
//   - the idle watchdog: 300 seconds with nothing arriving ends the answer (CODER_STREAM_IDLE_TIMEOUT_MS). Tried again once, as a
//     connection that failed: an answer that only thinks for that long would else be paid for eleven times.
export const FIRST_BYTE_MS = 180_000, CHAT_IDLE_MS = 300_000;
export function firstByteMsOf(env, bytes = 0) {
  const n = Number(env && env.CODER_STREAM_FIRST_BYTE_TIMEOUT_MS);
  const base = Number.isFinite(n) && n >= 1 ? Math.min(Math.max(Math.round(n), 10_000), STREAM_IDLE_MAX_MS) : FIRST_BYTE_MS;
  return Math.min(base + Math.floor(bytes / 32_768) * 1000, CODER_CALL_MS - 1000);
}
const chatIdleMsOf = (env) => (env && Number(env.CODER_STREAM_IDLE_TIMEOUT_MS) > 0 ? streamIdleMsOf(env) : CHAT_IDLE_MS);
const waited = (ms) => (ms >= 60_000 ? Math.round(ms / 60_000) + "m" : Math.round(ms / 1000) + "s");
export const noResponseText = (first, second) => "API Error: No response from API (waited " + waited(first) + (second ? ", then " + waited(second) + " on the retry" : "") + "). Your message is still in the chat: send \"try again\". If it repeats, check your connection.";

export async function readStream(r, onDelta, idleMs = 0) {
  const tell = (x) => { try { onDelta(x); } catch { /* the answer goes on */ } };
  tell("");
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "", text = "", lastIndex = null, final = null;
  const take = (block) => {
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
    if (!data || data === "[DONE]") return;
    let e; try { e = JSON.parse(data); } catch { return; }
    if (!e || typeof e !== "object") return;
    if (e.type === "response.output_text.delta" && typeof e.delta === "string" && e.delta) {
      if (lastIndex !== null && e.output_index !== lastIndex && text) text += "\n\n";
      lastIndex = e.output_index;
      text += e.delta; tell(text);
    } else if ((e.type === "response.completed" || e.type === "response.incomplete") && e.response) final = e.response;
    else if (e.type === "response.failed" || e.type === "error") {
      const er = (e.response && e.response.error) || e.error || e;
      throw Object.assign(new Error("AI call failed: " + String((er && er.message) || "the answer failed").slice(0, 200)), { status: 500 });
    }
  };
  // (The watchdog: no chunk for idleMs, and the response is given up: STREAM_IDLE_ERROR, `streamIdle`.)
  const next = () => {
    if (!(idleMs > 0)) return reader.read();
    let t = null;
    const idle = new Promise((_, no) => { t = setTimeout(() => { no(Object.assign(new Error(STREAM_IDLE_ERROR), { streamIdle: true })); Promise.resolve(reader.cancel()).catch(() => {}); }, idleMs); });
    // (Refused first, then cancelled: the other way round the cancel ended the read as an answer cut off, and the workflow
    // agents' watchdog, which had this too, was taken for a dropped connection and retried ten times. 2026-12-22.)
    return Promise.race([reader.read(), idle]).finally(() => clearTimeout(t));
  };
  // (An answer that says it failed is let go of, as a silent one is: its connection had stayed open while the retries ran. 2026-12-22.)
  try {
    for (;;) {
      const { value, done } = await next();
      if (value) buf += dec.decode(value, { stream: true });
      buf = buf.replace(/\r\n/g, "\n");
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) { const block = buf.slice(0, k); buf = buf.slice(k + 2); take(block); }
      if (done) break;
    }
    if (buf.trim()) take(buf);
  } catch (e) { Promise.resolve().then(() => reader.cancel()).catch(() => {}); throw e; }
  if (!final) throw new TypeError("the stream ended before the answer did");
  return final;
}

/** What Coder's Worker answers a job's pass once the chat has gone on to its next message (coder-model-gate.mjs, coder-mcp.mjs). */
export const MOVED_ON = /that chat has moved on/;
/**
 * A `send` for `runCoder`: `{ model, messages, tools, tool_choice, onRetry } → { message, searches, usage }`.
 * Throws on a missing key, a failed call (after Claude Code's retries, above) or an answer with no message (the loop says so).
 * A request with `emptyOk` (the page reader's and a web search's own, which say an empty answer in Claude Code's words: "The
 * small, fast model that reads the content gave no answer. Trying again may work.", a search's result with no links) gets
 * one instead, a message with no text, its use counted.
 * `onRetry({ attempt, maxRetries, waitMs, error })`: told before each wait.
 * `signal`: the job's own (the owner's Stop while Grok answers, round 6): the request is cut when it aborts, and no retry or
 * new request follows.
 * `via` `{ url, headers }`: through Coder's Worker with the job's pass (no key here).
 */
export function coderSend(env, { firstByteMs = null, chatIdleMs = null, fetchFn = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)), via = null, rand = Math.random } = {}) {
  const key = env && typeof env.XAI_API_KEY === "string" ? env.XAI_API_KEY : "";
  const maxRetries = maxRetriesOf(env);
  return async (req) => {
    if (!via && !key) throw Object.assign(new Error("no AI key in Coder's container"), { status: 0 });
    let withEffort = !!req.effort;
    // THE ANSWER AS IT IS WRITTEN (the owner, 2026-11-29: "make it arrive little by little", like Claude Code): a request with
    // `onDelta` asks xAI to stream (stream: true, at the body's end, so its start, and Grok's prompt cache, stay the same), and
    // is told the answer's words so far as each piece comes. The answer returned is the same as without it.
    // (A request with `idleMs`, a workflow agent's: streamed too, watched by the stream idle watchdog. 2026-12-03.)
    const idleMs = Number(req.idleMs) > 0 ? Number(req.idleMs) : 0;
    const streamed = typeof req.onDelta === "function" || idleMs > 0;
    const onDelta = typeof req.onDelta === "function" ? req.onDelta : () => {};
    const { instructions, input } = toResponsesInput(req.messages);
    // (A web search's own request, coder-websearch.mjs: xAI's search with its filters, its turns limited, max_turns, one
    // tool call a turn, parallel_tool_calls, and its sources asked for, include. 2026-11-14.)
    const make = () => wholeLetters(JSON.stringify({ model: req.model || coderModel(env), instructions, input, ...(() => { const t = toResponsesTools(req.tools, { webSearch: req.webSearch || false }); return t.length ? { tools: t, tool_choice: req.tool_choice || "auto" } : {}; })(), ...(Number.isInteger(req.maxTurns) && req.maxTurns > 0 ? { max_turns: req.maxTurns } : {}), ...(req.parallelToolCalls === false ? { parallel_tool_calls: false } : {}), ...(Array.isArray(req.include) && req.include.length ? { include: req.include.filter((x) => typeof x === "string") } : {}), store: false, ...(withEffort ? { reasoning: { effort: req.effort } } : {}), ...(streamed ? { stream: true } : {}) }));
    let body = make();
    let attempt = 0, waits = 0, effortAsked = false, unanswered = 0, silent = 0, firstWait = 0;
    const quietMs = idleMs || (streamed ? chatIdleMs || chatIdleMsOf(env) : 0);
    // (Stopped by the job, `req.signal`: the owner's Stop while Grok answers, round 6. No retry after it, and no request.)
    const stopIfAborted = () => { if (req.signal && req.signal.aborted) throw Object.assign(new Error("the request was stopped"), { name: "AbortError" }); };
    const again = async (ms, error) => {
      stopIfAborted();
      attempt++;
      if (typeof req.onRetry === "function") { try { req.onRetry({ attempt, maxRetries, waitMs: ms, error }); } catch { /* the call goes on */ } }
      await wait(ms);
    };
    for (;;) {
      stopIfAborted();
      let r;
      // (The first-byte deadline, on a streamed request: see FIRST_BYTE_MS.)
      const deadline = !streamed ? 0 : unanswered ? CODER_CALL_MS - 1000 : firstByteMs || firstByteMsOf(env, body.length);
      const early = deadline ? new AbortController() : null;
      const alarm = early ? setTimeout(() => early.abort(), deadline) : null;
      // (`via.headers` can be newer at each try: server.mjs livePass.)
      const passed = via ? via.headers : null;
      try {
        r = await fetchFn(via ? via.url : CODER_ENDPOINT, {
          method: "POST", body,
          headers: via ? { ...passed, "content-type": "application/json" } : { authorization: "Bearer " + key, "content-type": "application/json" },
          signal: AbortSignal.any([AbortSignal.timeout(CODER_CALL_MS), ...(req.signal ? [req.signal] : []), ...(early ? [early.signal] : [])]),
        });
        clearTimeout(alarm);
      } catch (e) {
        clearTimeout(alarm);
        // A connection that failed, or a call that ran past its own time limit before any answer came, is tried again (Claude
        // Code retries its request timeouts); the owner's Stop is not.
        stopIfAborted();
        if (early && early.signal.aborted) {
          if (!unanswered++) { firstWait = deadline; if (attempt < maxRetries) { await again(retryWaitMs(attempt + 1, null, rand), "No response from API"); continue; } }
          throw Object.assign(new Error(noResponseText(firstWait, unanswered > 1 ? deadline : 0)), { noResponse: true });
        }
        const timedOut = e && (e.name === "TimeoutError" || e.name === "AbortError");
        if (attempt < maxRetries) { await again(retryWaitMs(attempt + 1, null, rand), timedOut ? "Request timed out" : "Connection error: " + String((e && e.message) || e).slice(0, 200)); continue; }
        throw e;
      }
      // THE SERVICE'S OWN MARKS (Claude Code): x-should-retry false is never retried; a retry-after over 60 seconds ends the
      // retries and shows the error at once; x-should-retry true makes any failed status retryable.
      const hget = (k) => (r.headers && typeof r.headers.get === "function" ? r.headers.get(k) : null);
      const should = String(hget("x-should-retry") || "").trim().toLowerCase();
      const ra = hget("retry-after"), raN = ra === null || String(ra).trim() === "" ? NaN : Number(ra);
      const canRetry = should === "false" ? false : should === "true" ? !r.ok : retryable(r.status);
      if (canRetry && !(Number.isFinite(raN) && raN > 60) && (attempt < maxRetries || (r.status === 429 && waits < PLAN_WAITS))) {
        const t = await r.text().catch(() => "");
        // (Its turn hasn't come: none of the tries is used up, which are for an AI that doesn't answer.)
        if (r.status === 429 && waits < PLAN_WAITS && /"code":\s*"plan_wait"/.test(t)) { stopIfAborted(); const ms = retryWaitMs(1, ra, rand); waits++; if (typeof req.onRetry === "function") { try { req.onRetry({ waits, waitMs: ms }); } catch { /* the call goes on */ } } await wait(ms); continue; }
        if (attempt >= maxRetries) throw Object.assign(new Error("AI call failed: " + r.status + (t ? " " + t.replace(/\s+/g, " ").slice(0, 160) : "")), { status: r.status });
        await again(retryWaitMs(attempt + 1, ra, rand), "AI call failed: " + r.status + (t ? " " + t.replace(/\s+/g, " ").slice(0, 160) : ""));
        continue;
      }
      // THE EFFORT SAFETY NET: a model that refuses the effort setting is asked
      // again without it (once), rather than failing every message.
      if (r.status === 400 && withEffort && !effortAsked) {
        const t = await r.text().catch(() => "");
        if (/reasoning|effort/i.test(t)) { withEffort = false; effortAsked = true; body = make(); continue; }
        throw Object.assign(new Error("AI call failed: 400 " + t.replace(/\s+/g, " ").slice(0, 160)), { status: 400 });
      }
      // (A HELPER THAT WORKS ON WHILE THE CHAT GOES ON, 2027-01-02: the chat's next message ended the pass it was asking with. Asked again with the new one.)
      if (r.status === 403 && via && typeof via.newer === "function") { const t = await r.text().catch(() => ""); if (MOVED_ON.test(t) && (await via.newer(passed, req.signal))) continue; throw Object.assign(new Error("AI call failed: 403" + (t ? " " + t.replace(/\s+/g, " ").slice(0, 160) : "")), { status: 403 }); }
      if (!r.ok) { const t = await r.text().catch(() => ""); throw Object.assign(new Error("AI call failed: " + r.status + (t ? " " + t.replace(/\s+/g, " ").slice(0, 160) : "")), { status: r.status }); }
      // AN ANSWER CUT OFF WHILE IT CAME (the owner's group 5 test, 2026-11-17: "The AI could not be reached: terminated"): the
      // connection dropped after Grok had begun to answer. Tried again like a connection that failed (Claude Code retries its
      // connection errors); the owner's Stop or the call's own time limit still end it.
      let j;
      try { j = streamed && /event-stream/i.test(String((r.headers && typeof r.headers.get === "function" && r.headers.get("content-type")) || "")) ? await readStream(r, onDelta, quietMs) : await r.json(); }
      catch (e) {
        stopIfAborted();
        // (The stream went silent: not tried again here; the workflow restarts the agent's attempt.)
        if (e && e.streamIdle && !idleMs && !silent++ && attempt < maxRetries) { await again(retryWaitMs(attempt + 1, null, rand), "The answer stopped arriving"); continue; }
        if (e && e.streamIdle) throw e;
        const stopped = e && (e.name === "TimeoutError" || e.name === "AbortError");
        if (stopped && attempt < maxRetries) { await again(retryWaitMs(attempt + 1, null, rand), "Request timed out"); continue; }
        if (!stopped && attempt < maxRetries) { await again(retryWaitMs(attempt + 1, null, rand), "Connection error: the answer was cut off (" + String((e && e.message) || e).slice(0, 120) + ")"); continue; }
        throw e;
      }
      const { message: answered, searches } = fromResponsesOutput(j);
      if (!answered && req.emptyOk !== true) throw new Error("the AI answered with no message");
      const message = answered || { role: "assistant", content: "" };
      const u = j.usage || {};
      const web = (u.server_side_tool_usage_details && u.server_side_tool_usage_details.web_search_calls) || searches.length;
      // WHAT THE CALL REALLY USED (owner, 2026-11-10: "make sure it's actually on low", and the prompt cache): the input
      // tokens xAI's cache served (usage.input_tokens_details.cached_tokens, a quarter of the input price), the reasoning
      // tokens (usage.output_tokens_details.reasoning_tokens), the effort sent ("" when the safety net above had to leave it
      // out) and the effort xAI's answer says it used (its `reasoning.effort`, when it says).
      const num = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.round(Number(x)) : 0);
      const said = j.reasoning && typeof j.reasoning.effort === "string" ? j.reasoning.effort.slice(0, 20) : "";
      // (xAI's own items too, in order, for a web search's result: its words before and after each search, coder-websearch.mjs.)
      // AN ANSWER CUT OFF AT THE OUTPUT LIMIT (Claude Code: "Claude's reply reached the largest number of output tokens the
      // request allowed and was cut off there"): marked, so the loop keeps its words, runs none of its calls and ends the turn.
      const cutOff = j.status === "incomplete" && !!j.incomplete_details && j.incomplete_details.reason === "max_output_tokens";
      return { ...(cutOff ? { cutOff: true } : {}), message, searches, output: Array.isArray(j.output) ? j.output : [], usage: { in: u.input_tokens || 0, out: u.output_tokens || 0, searches: web || 0, cost_ticks: u.cost_in_usd_ticks || 0, cached: num(u.input_tokens_details && u.input_tokens_details.cached_tokens), reasoning: num(u.output_tokens_details && u.output_tokens_details.reasoning_tokens), effort: withEffort ? String(req.effort) : "", ...(said ? { effortSaid: said } : {}) } };
    }
  };
}
