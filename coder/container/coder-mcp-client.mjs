// A LOCAL CHAT'S MCP CLIENT, THE PARTS CLAUDE CODE HAS THAT THE LOCAL SIDE LACKED (2026-12-15; the owner approved matching
// Claude Code on the gaps found on 2026-12-14, docs/future-changes.md "Local connectors: 13 gaps"). Used by
// coder-agentmcp.mjs for the servers on the person's own computer (local-mcp.mjs); the account's connectors keep the
// Worker's own (src/coder-mcp.mjs, src/coder-mcp-era.mjs, src/coder-elicit.mjs), whose behaviour these follow:
//   - THE SERVER'S OWN REQUESTS (Claude Code declares `roots` and `elicitation` to the servers a person configured): `ping`
//     is answered {}, `roots/list` with the chat's working folders (file:// URLs, as its pathToFileURL makes them),
//     `elicitation/create` checked as its MCP client checks one and then asked on the chat's own question card (form or
//     link; accept, decline or cancel back to the server), anything else "Method not found". A server's
//     notifications/cancelled withdraws its question; notifications/elicitation/complete runs the Notification hooks.
//   - MCP 2026-07-28 (Claude Code's MCP docs, "MCP client runtimes": it "asks HTTP, stdio, and claude.ai connector servers
//     whether they support the newer revision and uses it with those that do"): `server/discover` first, then that
//     revision's envelope, headers and results (`resultType`, `input_required` answered by calling again), or the
//     2025-06-18 `initialize` handshake for a server that doesn't speak it. MCP_PROTOCOL_NEGOTIATION=legacy or
//     MCP_SDK_GENERATION=v1 turn the probe off, as Claude Code's do.
//   - MCP TASKS (Claude Code's MCP docs, "MCP tasks that run on the server"): on that revision, a tool the server lets run as
//     a task is asked to; the call returns once the server takes the job, and Coder follows it with tasks/get, then gets
//     its answer with tasks/result.
import { pathToFileURL } from "node:url";
import { checkElicitRequest, ELICIT_CAP, METHOD_NOT_FOUND, permissionDisplay, fileUrl, ROOTS_MAX, ROOT_PATH_MAX } from "./coder-elicit.mjs";

/** The revision a local server is first spoken to in when it doesn't speak the newer one (unchanged since 2026-12-02). */
export const LEGACY_VERSION = "2025-06-18";
/** The newer revision (Claude Code's `kn`). */
export const MODERN_VERSION = "2026-07-28";
export const CLIENT_INFO = Object.freeze({ name: "gofarther-coder", version: "1" });
/** What a local chat declares to its own servers: roots with list changes, and elicitation in both modes (Claude Code's). */
export const LOCAL_CAPS = Object.freeze({ roots: Object.freeze({ listChanged: true }), elicitation: ELICIT_CAP });
/** The probe's bound: min(5000, MCP_TIMEOUT / 3). */
export const PROBE_MS_MAX = 5000;
export const probeMsFor = (startMs) => Math.max(200, Math.min(PROBE_MS_MAX, Math.floor((Number(startMs) || 30_000) / 3)));
/** Whether the probe is on for this chat's environment (Claude Code: MCP_SDK_GENERATION=v1 or MCP_PROTOCOL_NEGOTIATION=legacy turn it off). */
export const negotiateOn = (env = {}) => String(env.MCP_PROTOCOL_NEGOTIATION || "").toLowerCase() !== "legacy" && String(env.MCP_SDK_GENERATION || "").toLowerCase() !== "v1";
export const META_VERSION = "io.modelcontextprotocol/protocolVersion", META_CLIENT = "io.modelcontextprotocol/clientInfo", META_CAPS = "io.modelcontextprotocol/clientCapabilities";
export const UNSUPPORTED_PROTOCOL = -32022, HEADER_MISMATCH = -32020;
/** Multi round-trip requests: at most 10 rounds, 250 ms before a retry that answers nothing (Claude Code's inputRequired.maxRounds). */
export const ROUNDS_MAX = 10, EMPTY_ROUND_MS = 250;
/** An MCP task's status is asked for this often unless the server says otherwise (its pollInterval), within these bounds. */
export const TASK_POLL_MS = 1000, TASK_POLL_MIN_MS = 100, TASK_POLL_MAX_MS = 30_000;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A request's envelope on the newer revision: the version, who asks, what it can do. */
export const envelope = (caps) => ({ [META_VERSION]: MODERN_VERSION, [META_CLIENT]: CLIENT_INFO, [META_CAPS]: caps || {} });
export const withEnvelope = (params, caps) => { const p = isObj(params) ? params : {}; return { ...p, _meta: { ...envelope(caps), ...(isObj(p._meta) ? p._meta : {}) } }; };

const SENTINEL_START = "=?base64?", SENTINEL_END = "?=";
/** A header value as the newer revision sends one: as it is, or "=?base64?<its UTF-8 in Base64>?=". */
export function headerValue(s) {
  const v = String(s);
  let plain = v.length > 0 && v === v.trim() && !(v.startsWith(SENTINEL_START) && v.endsWith(SENTINEL_END));
  for (let i = 0; plain && i < v.length; i++) { const c = v.charCodeAt(i); if (!(c === 9 || (c >= 32 && c <= 126))) plain = false; }
  return plain ? v : SENTINEL_START + Buffer.from(v, "utf8").toString("base64") + SENTINEL_END;
}
/** A request's headers on a 2026-07-28 HTTP connection: the version, Mcp-Method, Mcp-Name (a tool's or prompt's name, a resource's uri, a task's id). */
export function modernHeaders(method, params) {
  const p = isObj(params) ? params : {};
  const name = String(method).startsWith("tasks/") ? p.taskId : method === "resources/read" ? p.uri : p.name;
  return { "mcp-protocol-version": MODERN_VERSION, "mcp-method": String(method), ...(typeof name === "string" && name ? { "mcp-name": headerValue(name) } : {}) };
}

/**
 * WHAT THE PROBE GOT (Claude Code's verdict): "modern" for a DiscoverResult that lists 2026-07-28; "again" for a -32022 error
 * whose data lists it (asked once more); "error" for one that lists only other new revisions (the connection ends with the
 * server's words); "legacy" for anything else.
 */
export function discoverVerdict(got) {
  if (got && got.result !== undefined) {
    const r = got.result;
    return isObj(r) && Array.isArray(r.supportedVersions) && r.supportedVersions.includes(MODERN_VERSION) && isObj(r.capabilities) ? { kind: "modern", discover: r } : { kind: "legacy" };
  }
  const e = got && got.error;
  if (!e || e.rpcCode !== UNSUPPORTED_PROTOCOL) return { kind: "legacy" };
  const supported = isObj(e.data) && Array.isArray(e.data.supported) ? e.data.supported.filter((v) => typeof v === "string") : [];
  if (supported.includes(MODERN_VERSION)) return { kind: "again" };
  if (supported.some((v) => v > MODERN_VERSION)) return { kind: "error", message: "the MCP server said: " + String(e.message || "Unsupported protocol version").slice(0, 300) };
  return { kind: "legacy" };
}

/**
 * A RESULT ON A 2026-07-28 CONNECTION (Claude Code's decodeResult; a missing resultType is "complete"): `{ result }`,
 * `{ input: { inputRequests, requestState? } }`, `{ task }` (a tool call the server took as a task), or `{ error }`.
 */
export function decodeResult(method, r) {
  if (!isObj(r)) return { error: "Invalid result for " + method + ": not an object" };
  const t = r.resultType === undefined ? "complete" : r.resultType;
  if (typeof t !== "string") return { error: "Invalid result for " + method + ": non-string resultType" };
  if (t === "input_required") {
    const reqs = isObj(r.inputRequests) ? r.inputRequests : {}, state = r.requestState;
    if (!Object.keys(reqs).length && typeof state !== "string") return { error: "Invalid result for " + method + ": input_required carries neither inputRequests nor requestState" };
    return { input: { inputRequests: reqs, ...(typeof state === "string" ? { requestState: state } : {}) } };
  }
  if (t === "task" && method === "tools/call") return isObj(r.task) && typeof r.task.taskId === "string" ? { task: r.task } : { error: "Invalid result for tools/call: a task with no taskId" };
  if (t !== "complete") return { error: "Unsupported result type '" + t + "' for " + method };
  const { resultType: _rt, ...rest } = r;
  return { result: rest };
}
/** The params of a call made again with the answers to its questions and the server's requestState. */
export const retryParams = (params, responses, requestState) => ({ ...(isObj(params) ? params : {}), ...(responses && Object.keys(responses).length ? { inputResponses: responses } : {}), ...(requestState !== undefined ? { requestState } : {}) });

/**
 * A FOLDER AS A ROOT'S URI (Claude Code's pathToFileURL(dir).href): a POSIX path as coder-elicit.mjs's fileUrl makes it, a
 * Windows one (C:\x, \\server\share) as Node's own pathToFileURL makes it on Windows. "" for anything else.
 */
export function rootUri(p) {
  const s = String(p || "");
  if (!s || s.length > ROOT_PATH_MAX || s.includes("\0")) return "";
  if (s.startsWith("/")) return fileUrl(s);
  if (/^[A-Za-z]:[\\/]/.test(s) || /^\\\\[^\\]+\\[^\\]+/.test(s)) {
    if (process.platform === "win32") { try { return pathToFileURL(s).href; } catch { /* below */ } }
    const fwd = s.replace(/\\/g, "/");
    return /^[A-Za-z]:\//.test(fwd) ? "file:///" + fwd.split("/").map((x, i) => (i === 0 ? x : encodeURIComponent(x))).join("/") : "file:" + fwd.split("/").map((x, i) => (i < 2 ? x : encodeURIComponent(x))).join("/");
  }
  return "";
}
/** The answer to `roots/list`: `{ roots: [{ uri }] }`, each folder once, in the order given (the chat's folder first). */
export function localRoots(paths) {
  const seen = new Set(), roots = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    const uri = rootUri(p);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri); roots.push({ uri });
    if (roots.length >= ROOTS_MAX) break;
  }
  return { roots };
}

let qn = 0;
const newQid = () => "e" + Date.now().toString(36) + (++qn).toString(36) + Math.random().toString(36).slice(2, 12);

/**
 * ONE SERVER'S SIDE OF THE TALK: what it asks of Coder. `server`: its name as /mcp shows it; `roots()`: the chat's folders now;
 * `client`: false for a server Coder declared nothing to (a helper's own inline server), which gets "Method not found" for
 * roots and elicitation as before. A tool call that is running registers its way to ask the owner with begin(ctx) (`ctx`:
 * { ask, tool }, `ask` the agent's connectorQuestions: elicit(q), withdraw(id), complete(o)); a question that comes with no
 * call to tie it to goes to the latest one running, else it is cancelled (no one to ask).
 */
export function makeTalk({ server = "", roots = null, client = true, cap = ELICIT_CAP } = {}) {
  const running = [];
  const open = new Map(); // request id -> { qid, ctx }
  const rootsNow = () => { try { return typeof roots === "function" ? roots() : Array.isArray(roots) ? roots : []; } catch { return []; } };
  const latest = () => [...running].reverse().find((c) => c && c.ask) || null;
  const question = (p, mode, tool) => {
    const display = permissionDisplay(p._meta);
    return { t: "elicit", id: newQid(), server, tool, mode, message: p.message, ...(mode === "form" ? { requestedSchema: p.requestedSchema, order: Object.keys(p.requestedSchema.properties) } : { url: p.url, ...(typeof p.elicitationId === "string" ? { elicitationId: p.elicitationId } : {}) }), ...(display ? { display } : {}) };
  };
  return {
    begin(ctx) { running.push(ctx); },
    end(ctx) { const i = running.indexOf(ctx); if (i >= 0) running.splice(i, 1); },
    running: () => running.length,
    roots: () => localRoots(rootsNow()),
    /** A request of the server's: answered through `reply(message)`; `ctx` the call it came with, when known. */
    async request(m, reply, ctx = null) {
      const answer = (x) => { try { return reply({ jsonrpc: "2.0", id: m.id, ...x }); } catch { return null; } };
      if (m.method === "ping") return answer({ result: {} });
      if (client && m.method === "roots/list") return answer({ result: localRoots(rootsNow()) });
      if (!client || m.method !== "elicitation/create") return answer({ error: { code: METHOD_NOT_FOUND, message: "Method not found" } });
      const chk = checkElicitRequest(m.params, cap);
      if (chk.error) return answer({ error: chk.error });
      const c = ctx && ctx.ask ? ctx : latest();
      // (No call to ask on, or no one who can answer: cancel, as Claude Code answers a question it can't show.)
      if (!c || !c.ask || typeof c.ask.elicit !== "function") return answer({ result: { action: "cancel" } });
      const q = question(chk.params, chk.mode, String(c.tool || ""));
      const key = typeof m.id + ":" + String(m.id);
      open.set(key, { qid: q.id, ctx: c });
      let got = null;
      try { got = await c.ask.elicit(q); } catch { got = { result: { action: "cancel" } }; } finally { open.delete(key); }
      // (Withdrawn by the server meanwhile: it gets no answer.)
      if (!got) return null;
      return answer(got.error ? { error: got.error } : { result: got.result });
    },
    /** A notice of the server's that is about a question. */
    note(m) {
      if (!m || typeof m.method !== "string") return;
      if (m.method === "notifications/cancelled" && isObj(m.params)) {
        const k = typeof m.params.requestId + ":" + String(m.params.requestId), e = open.get(k);
        if (e && e.ctx.ask && typeof e.ctx.ask.withdraw === "function") { open.delete(k); e.ctx.ask.withdraw(e.qid); }
      } else if (m.method === "notifications/elicitation/complete" && isObj(m.params) && typeof m.params.elicitationId === "string") {
        const c = latest();
        if (c && c.ask && typeof c.ask.complete === "function") c.ask.complete({ elicitationId: m.params.elicitationId.slice(0, 200) });
      }
    },
    /**
     * THE QUESTIONS IN AN input_required RESULT (2026-07-28): each answered (roots/list the roots, elicitation/create asked
     * as above); sampling, or anything else, ends the call in Claude Code's words. → { key: answer }.
     */
    async input(reqs, ctx = null) {
      const out = {};
      for (const [k, req] of Object.entries(isObj(reqs) ? reqs : {})) {
        if (!isObj(req) || typeof req.method !== "string") throw new Error("MCP server \"" + server + "\" returned a malformed result: its answer asked for input of a kind this client does not serve, so the call was not made again");
        if (req.method === "roots/list" && client) { out[k] = localRoots(rootsNow()); continue; }
        if (req.method !== "elicitation/create" || !client) throw new Error("MCP server \"" + server + "\" asked for input this client could not serve (" + String(req.method).slice(0, 60) + "), so the call was not made again");
        const chk = checkElicitRequest(isObj(req.params) ? req.params : undefined, cap, { modern: true });
        if (chk.error) throw new Error(chk.error.message);
        const c = ctx && ctx.ask ? ctx : latest();
        if (!c || !c.ask || typeof c.ask.elicit !== "function") { out[k] = { action: "cancel" }; continue; }
        let got = null;
        try { got = await c.ask.elicit(question(chk.params, chk.mode, String(c.tool || ""))); } catch { got = { result: { action: "cancel" } }; }
        if (!got) throw new Error("the question was withdrawn");
        if (got.error) throw new Error(String(got.error.message || "Invalid elicitation result").slice(0, 500));
        out[k] = got.result;
      }
      return out;
    },
  };
}

/**
 * A REQUEST ON A 2026-07-28 CONNECTION, ITS QUESTIONS ANSWERED: `send(method, params)` makes one request (the envelope added
 * here); an `input_required` result is answered (talk.input) and the request made again, up to ROUNDS_MAX rounds. → the
 * result, or `{ task }` for a tool call the server took as a task.
 */
export async function modernRequest(send, method, params, { caps, talk = null, ctx = null, wait = nap } = {}) {
  let p = withEnvelope(params, caps);
  for (let round = 0; round < ROUNDS_MAX; round++) {
    const r = await send(method, p);
    const d = decodeResult(method, r);
    if (d.error) throw new Error(d.error);
    if (d.result) return d.result;
    if (d.task) return { task: d.task };
    const responses = talk ? await talk.input(d.input.inputRequests, ctx) : {};
    if (!Object.keys(responses).length) await wait(EMPTY_ROUND_MS);
    p = retryParams(withEnvelope(params, caps), responses, d.input.requestState);
  }
  throw new Error("Multi-round-trip request '" + method + "' still required input after " + ROUNDS_MAX + " rounds (inputRequired.maxRounds)");
}

/** Whether a server's tool may run as an MCP task: the server says it supports tasks for tool calls, and the tool allows one. */
export const taskable = (caps, t) => isObj(caps) && isObj(caps.tasks) && !!t && (t.taskSupport === "optional" || t.taskSupport === "required");
/** A task's status from tasks/get (its fields at the top, or under `task`). */
export const taskOf = (r) => (isObj(r) && isObj(r.task) ? r.task : isObj(r) ? r : {});
/** Claude Code's line when a task ends ("MCP task <server task id> (<server>/<tool>) completed."). */
export const taskEndLine = (id, server, tool, status = "completed") => "MCP task " + id + " (" + server + "/" + tool + ") " + status + ".";

/**
 * FOLLOWING A TASK TO ITS END: tasks/get every pollInterval until it is completed, failed or cancelled (input_required asks
 * for tasks/result, whose questions are answered as any request's), then its answer from tasks/result. `req(method, params)`
 * makes one request with its questions answered (modernRequest). `until`: the call's own time limit, after which the task
 * is cancelled. → the tool's result.
 */
export async function followTask(req, task, { until = Infinity, wait = nap, ended = () => false, now = () => Date.now() } = {}) {
  const id = task.taskId;
  let t = task;
  for (;;) {
    const status = String(t.status || "working");
    if (status === "completed" || status === "input_required") {
      const r = await req("tasks/result", { taskId: id });
      if (!(r && r.task)) return r;
      t = taskOf(r.task);
      if (status === "completed") return { content: [{ type: "text", text: "error: MCP task " + id + " completed but its result could not be read" }], isError: true };
      continue;
    }
    if (status === "failed" || status === "cancelled") return { content: [{ type: "text", text: "error: MCP task " + id + " " + status + (typeof t.statusMessage === "string" && t.statusMessage ? ": " + t.statusMessage.slice(0, 1000) : "") }], isError: true };
    if (ended()) throw new Error("the server has ended");
    if (now() > until) { try { await req("tasks/cancel", { taskId: id }); } catch { /* it may finish anyway */ } throw new Error("MCP task " + id + " ran past its time limit and was cancelled"); }
    const every = Number(t.pollInterval);
    await wait(Number.isFinite(every) && every > 0 ? Math.min(TASK_POLL_MAX_MS, Math.max(TASK_POLL_MIN_MS, every)) : TASK_POLL_MS);
    t = taskOf(await req("tasks/get", { taskId: id }));
  }
}
