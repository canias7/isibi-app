// A SUBAGENT'S OWN MCP SERVERS (Claude Code's `mcpServers` frontmatter field, sub-agents docs read 2026-11-28): "Each entry is
// either a server name referencing an already-configured server (e.g., "slack") or an inline definition with the server name
// as key and a full MCP server config as value." "Inline servers defined here are connected when the subagent starts, subject
// to the trust rule for the agent file's folder, and disconnected when the last agent using them finishes. String references
// share the parent session's connection." "Until then: Claude Code skips every inline server in that agent file."
//
// In Coder: a string names one of the owner's connectors (its tools are the chat's, shared); an inline server of type http
// (or streamable-http, or sse answered as an event stream) is reached from Coder's machine with MCP's streamable HTTP
// transport (initialize, tools/list, tools/call, then DELETE of its session); a stdio server (Claude Code: "started as a
// process") is started when the agent starts, inside the chat's admin sandbox the way Coder's bash runs commands
// (server.mjs's spawnStdio), spoken to in MCP's stdio transport (one JSON-RPC message per line on its stdin and stdout:
// initialize, tools/list, tools/call), and stopped when the agent ends. Its tools are named mcp__<server>__<tool>, as Claude Code names them, and ask the owner before
// each call unless the server marks the tool read-only, as the owner's connectors do.

// (A LOCAL CHAT'S OWN SERVERS, 2026-12-15, coder-mcp-client.mjs: `client` declares roots and elicitation and serves the
// server's requests (ping, roots/list, elicitation/create, on every transport); `negotiate` asks the server for MCP
// 2026-07-28 first, with its tasks; an `http` server that only speaks the older HTTP+SSE transport is reached with it.)
import { toolTitle, appTitle } from "./connector-input.mjs";
import { LEGACY_VERSION, LOCAL_CAPS, CLIENT_INFO, PROBE_MS_MAX, MODERN_VERSION, HEADER_MISMATCH, envelope, withEnvelope, discoverVerdict, modernHeaders, modernRequest, makeTalk, taskable, followTask } from "./coder-mcp-client.mjs";
// (WHEN IT FAILS, 2026-12-15, coder-mcperr.mjs: the server's own words, credentials hidden, Claude Code's first and last 5,000
// characters; a command connector's error output kept; a tool name over Grok's 64 characters left out, never cut.)
import { UNANSWERED } from "./coder-elicit.mjs";
import { xMcpHeaders, paramHeaders } from "./mcp-param.mjs";
import { askedId, errSaid, errText, redact, secretsOf, bodyWords, bodyText, wordsOf, withStructured, promptSaid, httpError, stderrTail, mayHaveRun, neverLeft, TOOL_NAME_MAX, longNameWhy } from "./coder-mcperr.mjs";

// (NO CAP ON A SERVER'S TOOLS, 2026-12-22, docs/tool-by-tool.md CN4; Claude Code: "doesn't impose a fixed per-server tool cap". Until
// then only the first 100 were kept, and nothing said so. What is left is a guard against a list that never ends.)
export const INLINE_MCP_MAX = 5, INLINE_TOOLS_MAX = 10_000, INLINE_TIMEOUT_MS = 30_000;
/** The most one message of a server's may be, on every transport (Claude Code: 16 MiB), and what is said past it. */
export const RESPONSE_MAX = 16 * 1024 * 1024;
export const TOO_BIG = "the server's response is over the 16 MiB a response may be, so it was not read. Ask for less at a time.";
const VERSION = LEGACY_VERSION;
/** `_meta["anthropic/maxResultSizeChars"]`: a tool's own threshold for keeping its answer inline, "a hard ceiling of 500,000". */
export const RESULT_CHARS_CEILING = 500_000;
/** An unset tool time limit for an MCP task followed to its end: about 28 hours, as local-mcp.mjs TOOL_MS_DEFAULT. */
const TASK_MS_DEFAULT = 28 * 60 * 60 * 1000;
/** A JSON-RPC error answer as an Error, its code and data kept (the probe reads -32022's). */
// (`answered`: the server's own words over a connection that works, whatever they say. 2026-12-26.)
const rpcError = (method, m) => { const x = new Error(errSaid(m.error)); x.answered = true; if (m.error && Number.isInteger(m.error.code)) x.rpcCode = m.error.code; if (m.error && m.error.data !== undefined) x.data = m.error.data; x.method = method; return x; };
const NOT_FOUND = (id) => ({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "x";

/** The frontmatter's entries split: { refs: [names], inline: [{ name, config }] }. */
export function splitMcpServers(list) {
  const refs = [], inline = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (typeof x === "string" && x.trim()) refs.push(x.trim());
    else if (x && typeof x === "object" && !Array.isArray(x)) { const name = Object.keys(x)[0]; if (name && x[name] && typeof x[name] === "object") inline.push({ name, config: x[name] }); }
  }
  return { refs, inline };
}

/** A body read as text, at most RESPONSE_MAX of it. */
async function cappedText(res) {
  if (!res.body || typeof res.body.getReader !== "function") { const t = await res.text(); if (t.length > RESPONSE_MAX) throw new Error(TOO_BIG); return t; }
  const reader = res.body.getReader(), dec = new TextDecoder(), parts = [];
  let n = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > RESPONSE_MAX) { reader.cancel().catch(() => {}); throw new Error(TOO_BIG); }
    parts.push(dec.decode(value, { stream: true }));
  }
  return parts.join("") + dec.decode();
}
/** An event stream's blocks as they come: `feed(text)` calls `onBlock` with each one (true from it stops); `rest()` what is left. */
function sseBlocks(onBlock) {
  let buf = "", from = 0;
  return {
    feed(t) {
      buf += t;
      for (;;) {
        const re = /\r?\n\r?\n/g; re.lastIndex = from;
        const m = re.exec(buf);
        if (!m) { from = Math.max(0, buf.length - 3); break; }
        const block = buf.slice(0, m.index);
        buf = buf.slice(m.index + m[0].length); from = 0;
        if (onBlock(block) === true) return true;
      }
      if (buf.length > RESPONSE_MAX) throw new Error(TOO_BIG);
      return false;
    },
    rest: () => buf,
  };
}
/**
 * ONE REQUEST WAITING FOR ITS ANSWER on a shared connection (stdio, SSE, WebSocket): ended by the answer, by its time limit, or by
 * `ctx.signal` (the owner's Stop, or the idle limit). The last two tell the server, `notifications/cancelled` (MCP's cancellation;
 * 2026-12-22, CN7: until then a stopped call went on in the server, which was never told). Not for the handshake, which MCP
 * forbids to cancel.
 */
const NO_CANCEL = new Set(["initialize", "server/discover"]);
const stopWords = (signal) => String((signal && typeof signal.reason === "string" && signal.reason) || "the call was stopped");
/** The messages in one that came: itself, or each of a list, which MCP 2025-03-26 lets a server send wherever a message goes. */
// (Until 2026-12-31 a list from a command, a socket or in an event stream was passed over, and its call waited to its time limit.)
const eachOf = (m) => (Array.isArray(m) ? m : [m]).filter((x) => x && typeof x === "object");
const cancelNotice = (id, reason) => ({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id, reason } });
function awaitAnswer({ waiting, id, method, ms, ctx = null, tell, start }) {
  const signal = ctx && ctx.signal;
  return new Promise((resolve, reject) => {
    let onStop = null;
    const over = () => { clearTimeout(t); waiting.delete(id); if (onStop) signal.removeEventListener("abort", onStop); };
    const drop = (why) => { over(); if (!NO_CANCEL.has(method)) { try { tell(cancelNotice(id, why)); } catch { /* gone */ } } };
    const t = setTimeout(() => { drop("the client's time limit passed"); reject(new Error(method + " got no answer")); }, ms);
    waiting.set(id, { resolve: (x) => { over(); resolve(x); }, reject: (e) => { over(); reject(e); } });
    if (signal) {
      onStop = () => { drop(stopWords(signal)); reject(new Error(stopWords(signal))); };
      if (signal.aborted) return onStop();
      signal.addEventListener("abort", onStop, { once: true });
    }
    try { start((e) => { const w = waiting.get(id); if (w) w.reject(e); }); } catch (e) { over(); reject(e); }
  });
}

/** A JSON-RPC answer from a streamable HTTP response (JSON, or an event stream: the message with this id). */
// (A server's own notices in the stream, list_changed among them, go to `onNote`. 2026-12-09.)
// (READ AS IT COMES, 2026-12-15: a server's own request on the stream, an elicitation/create or a roots/list, goes to
// `onRequest` at once, and the stream is read on for the answer, which the server sends only after Coder's reply.)
// (`at`: the last event id the stream gave and its `retry`, so that one cut before its answer is taken up again: connectInline. 2026-12-30.)
async function answerOf(res, id, onNote = null, onRequest = null, at = null) {
  const type = String(res.headers.get("content-type") || "");
  const take = (block) => {
    const lines = block.split(/\r?\n/), data = lines.filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (at) for (const l of lines) { const x = /^(id|retry): ?(.*)$/.exec(l); if (x && x[1] === "id") at.id = x[2]; else if (x && /^\d{1,6}$/.test(x[2])) at.retry = Number(x[2]); }
    if (!data) return null;
    let j, got = null; try { j = JSON.parse(data); } catch { return null; }
    for (const m of eachOf(j)) {
      if (m.method && m.id === undefined) { if (onNote) onNote(m); }
      else if (m.method && !("result" in m) && !("error" in m)) { if (onRequest) onRequest(m); }
      else if (askedId(m.id) === id && !got) got = m;
    }
    return got;
  };
  if (type.includes("text/event-stream") && res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader(), dec = new TextDecoder();
    let got = null;
    const sse = sseBlocks((block) => { got = take(block); return !!got; });
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      try { if (sse.feed(dec.decode(value, { stream: true }))) { reader.cancel().catch(() => {}); return got; } }
      catch (e) { reader.cancel().catch(() => {}); throw e; }
    }
    return sse.rest().trim() ? take(sse.rest()) : null;
  }
  const text = await cappedText(res);
  if (type.includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/)) { const m = take(block); if (m) return m; }
    return null;
  }
  // (An answer sent as a list, which MCP 2025-03-26 allows: the one for this request in it. Until 2026-12-31 it read as "no output", and its tools as none.)
  try { const j = JSON.parse(text); return Array.isArray(j) ? j.find((x) => x && typeof x === "object" && typeof x.method !== "string" && askedId(x.id) === id) || null : j; } catch { return null; }
}

/** A stream taken up again: this many failed tries in a row, and this many times in all (the Worker's STREAM_RETRIES and STREAM_REOPENS_MAX). */
const RESUME_TRIES = 2, RESUMES_MAX = 100;

/** One server's session: { tools, call(tool, args), close() } | { error }. */
// (A LOCAL CHAT'S SERVERS, local-mcp.mjs, 2026-12-02: `allowHttp`, an http:// address too, as a server on the person's own
// computer is; `callMs`, a tool call's own time limit (the server's `timeout`, MCP_TOOL_TIMEOUT); `stop`, how a stdio
// server is ended; `server`, the tools' server part as given; type "sse", MCP's older HTTP+SSE transport: connectSse.)
// (`client`, `roots`, `negotiate`, `probeMs`: a local chat's own server, 2026-12-15, above and coder-mcp-client.mjs.)
export async function connectInline(name, config, { fetchFn = fetch, spawnFn = null, timeoutMs = INLINE_TIMEOUT_MS, allowHttp = false, callMs = 0, stop = null, server = "", wsCtor = null, client = false, roots = null, negotiate = false, probeMs = PROBE_MS_MAX } = {}) {
  const type = String(config.type || (config.command ? "stdio" : "http")).toLowerCase();
  const own = { client, roots };
  if (type === "stdio" || config.command) return connectStdio(name, config, { spawnFn, timeoutMs, callMs, stop, server, ...own, negotiate, probeMs });
  if (type === "ws") return connectWs(name, config, { wsCtor, timeoutMs, callMs, server, allowWs: allowHttp, ...own });
  const url = String(config.url || "");
  if (!(allowHttp ? /^https?:\/\//i : /^https:\/\//i).test(url)) return { error: "the server " + name + " has no " + (allowHttp ? "http or https" : "https") + " url" };
  if (type === "sse") return connectSse(name, config, { fetchFn, timeoutMs, callMs, server, ...own });
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  let session = "", n = 0;
  const hub = { fn: null, req: null };
  // (The connection's revision: on MCP 2026-07-28 no session, and each request's headers say its method and name. `probing`:
  // the probe's own request, in that revision's headers; a legacy verdict forgets any session its answer gave.)
  // (`version`: the one the server answered initialize with, sent with every request after it and not before. 2026-12-26.)
  const st = { http: true, modern: false, probing: false, version: "", onLegacy: () => { session = ""; } };
  const versionNow = () => (st.version ? { "mcp-protocol-version": st.version } : {});
  const headersFor = (msg, more = null) => ({ "content-type": "application/json", accept: "application/json, text/event-stream", ...(msg.method && (st.modern || st.probing) ? modernHeaders(msg.method, msg.params) : { ...versionNow(), ...(session ? { "mcp-session-id": session } : {}) }), ...more, ...extra });
  const post = (msg, signal, more) => fetchFn(url, { method: "POST", ...(signal ? { signal } : {}), headers: headersFor(msg, more), body: JSON.stringify(msg) });
  // (Coder's answer to a request of the server's, on its own POST; the server answers it 202.)
  const reply = (a) => { post(a).then((r) => { try { if (r && r.body && typeof r.body.cancel === "function") r.body.cancel().catch(() => {}); } catch { /* read */ } }, () => {}); };
  const rpc = async (method, params, notify = false, ms = 0, ctx = null) => {
    const id = notify ? undefined : ++n;
    const ctl = new AbortController(), signal = ctx && ctx.signal;
    // (Given up on, its time limit or the owner's Stop: the request is dropped and, on the earlier revisions, the server told so;
    // on 2026-07-28 the closed stream is itself the cancellation. CN7, 2026-12-22.)
    let gaveUp = "";
    const drop = (why) => { if (gaveUp) return; gaveUp = why; ctl.abort(); if (!notify && !st.modern && !NO_CANCEL.has(method)) reply(cancelNotice(id, why)); };
    const onStop = () => drop(stopWords(signal));
    const t = setTimeout(() => drop("the client's time limit passed"), ms || timeoutMs);
    if (signal) { if (signal.aborted) onStop(); else signal.addEventListener("abort", onStop, { once: true }); }
    try {
      let res;
      try { res = await post({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) }, ctl.signal, method === "tools/call" && ctx ? ctx.headers : null); }
      catch (e) { if (neverLeft(e)) { const x = new Error("fetch failed: " + String((e.cause && e.cause.code) || e.code || "ECONNREFUSED")); x.unsent = true; throw x; } throw e; }
      const sid = res.headers.get("mcp-session-id"); if (sid && !st.modern) session = sid;
      if (notify) return null;
      // (Its status and its WWW-Authenticate kept with the error, for the sign-in and the SSE fallback; its words, coder-mcperr.mjs.)
      // (A JSON-RPC error in it keeps its code and data: a version it does not speak comes as a 400. 2026-12-30.)
      if (!res.ok) { const raw = await bodyText(res), x = new Error(httpError(method, res.status, wordsOf(raw))); x.status = res.status; try { const j = JSON.parse(raw).error; if (Number.isInteger(j.code)) { x.rpcCode = j.code; x.data = j.data; } } catch { /* plain words */ } x.method = method; const www = res.headers.get("www-authenticate"); if (www) x.www = String(www).slice(0, 2000); if (res.status === 404 || lostSession(res.status, x.message)) x.unsent = true; throw x; }
      // (A request of the server's on a 2026-07-28 connection's stream is dropped, as Claude Code's client drops one.)
      const at = { id: "", retry: null }, read = (r) => answerOf(r, id, (x) => hub.fn && hub.fn(x), (q) => { if (st.modern) return; if (hub.req) hub.req(q, reply, ctx); else reply(NOT_FOUND(q.id)); }, at);
      let m = null, cut = null;
      try { m = await read(res); } catch (e) { if (!at.id || st.modern || ctl.signal.aborted || (e && e.message === TOO_BIG)) throw e; cut = e; }
      // (CUT BEFORE ITS ANSWER, by the server or something between, 2026-12-30: a stream that gave event ids is taken up where it stopped,
      // as the Worker's readEvents does. The call is not sent again.)
      for (let fails = 0, k = 0; !m && at.id && !st.modern && fails < RESUME_TRIES && k < RESUMES_MAX; k++) {
        await new Promise((ok) => { const w = setTimeout(ok, at.retry ?? Math.min(1000 * 1.5 ** fails, 30_000)); ctl.signal.addEventListener("abort", () => { clearTimeout(w); ok(); }, { once: true }); });
        if (ctl.signal.aborted) throw new Error("stopped");
        let r = null;
        try { r = await fetchFn(url, { method: "GET", signal: ctl.signal, headers: { accept: "text/event-stream", ...versionNow(), ...(session ? { "mcp-session-id": session } : {}), ...extra, "last-event-id": at.id } }); } catch (e) { cut = e; }
        if (!r || !r.ok || !/text\/event-stream/.test(String(r.headers.get("content-type") || ""))) { try { if (r && r.body) await r.body.cancel(); } catch { /* read */ } if (r && r.status < 500) break; fails++; continue; }
        fails = 0;
        try { m = await read(r); } catch (e) { if (e && e.message === TOO_BIG) throw e; cut = e; }
      }
      if (!m && cut) throw cut;
      if (!m) throw new Error(method + " got no answer before the connection closed");
      if (m.error) throw rpcError(method, m);
      return m.result;
    } catch (e) { if (gaveUp) throw new Error(signal && signal.aborted ? gaveUp : method + " got no answer"); if (e && e.message === "terminated") throw new Error(method + "'s answer was cut off: the connection closed"); throw e; }
    finally { clearTimeout(t); if (signal) signal.removeEventListener("abort", onStop); }
  };
  // THE SERVER'S OWN STREAM (2026-12-22, CN9; MCP's streamable HTTP: a GET opens a stream for what the server says between calls;
  // Claude Code listens on it): a list_changed sent while no call runs was missed. A server without one answers 405 and is not
  // asked again. One that ends is opened again after 1, 2, 4, 8 and 16 seconds, then left; one that lasted five minutes starts
  // the count again. A local chat's own servers only. (`subs`: on 2026-07-28 there is no GET stream, and a server says a list changed only
  // to one that asked with `subscriptions/listen`; opened again, what it missed is read. 2026-12-30.)
  const streamCtl = new AbortController();
  const listen = async (subs = null, missed = null) => {
    let sid = 0;
    const open = () => (subs ? post({ jsonrpc: "2.0", id: "subscription-" + (++sid), method: "subscriptions/listen", params: subs }, streamCtl.signal)
      : fetchFn(url, { method: "GET", signal: streamCtl.signal, headers: { accept: "text/event-stream", ...versionNow(), ...(session ? { "mcp-session-id": session } : {}), ...extra } }));
    for (let fails = 0; fails <= 5 && !streamCtl.signal.aborted;) {
      const t0 = Date.now();
      let res = null;
      try { res = await open(); } catch { res = null; }
      const isStream = !!res && res.ok && /text\/event-stream/.test(String((res.headers && res.headers.get("content-type")) || "")) && res.body && typeof res.body.getReader === "function";
      if (res && !isStream) { try { if (res.body && typeof res.body.cancel === "function") res.body.cancel().catch(() => {}); } catch { /* read */ } if (!(res.status >= 500)) return; }
      if (isStream) {
        if (sid > 1 && missed) missed();
        try {
          const reader = res.body.getReader(), dec = new TextDecoder();
          const sse = sseBlocks((block) => {
            const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
            let j; try { j = JSON.parse(data); } catch { return false; }
            for (const m of eachOf(j)) { if (!m.method) continue; if (m.id === undefined) { if (hub.fn) hub.fn(m); } else if (hub.req) hub.req(m, reply); else reply(NOT_FOUND(m.id)); }
            return false;
          });
          for (;;) { const { value, done } = await reader.read(); if (done) break; sse.feed(dec.decode(value, { stream: true })); }
        } catch { /* ended */ }
      }
      if (Date.now() - t0 >= 300_000) fails = 0;
      const pause = 1000 * 2 ** fails++;
      await new Promise((ok) => { const w = setTimeout(ok, pause); w.unref?.(); streamCtl.signal.addEventListener("abort", ok, { once: true }); });
    }
  };
  try { const me = await sessionOf(name, rpc, async () => { streamCtl.abort(); if (!session || st.modern) return; try { await fetchFn(url, { method: "DELETE", headers: { "mcp-session-id": session, ...extra } }); } catch { /* gone */ } }, { callMs, server, hub, st, ...own, negotiate, probeMs, secrets: secretsOf(config) }); if (client && (!st.modern || me.subs)) listen(st.modern ? me.subs : null, me.relistAll).catch(() => null); return me; }
  catch (e) {
    // AN `http` SERVER THAT ONLY SPEAKS THE OLDER HTTP+SSE TRANSPORT (Claude Code's changelog: "Claude Code now falls back to
    // SSE as the MCP spec describes", and "when they answer the first request with 422 or another 4xx error"; the spec: a 4xx
    // to the initialize POST, then a GET that opens the event stream with its `endpoint` event). Not a 401 or 403: a sign-in.
    if (e && e.method === "initialize" && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403) {
      const s = await connectSse(name, { ...config, type: "sse" }, { fetchFn, timeoutMs, callMs, server, ...own });
      if (!s.error) { s.transport = "sse"; return s; }
    }
    return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)), ...(e && e.www ? { www: e.www } : {}) };
  }
}

// (A server that answers a request for a session it no longer knows with 400 instead of MCP's 404, as some do, has lost it too: the
// connection is made again. 2026-12-22, CN16.)
const lostSession = (status, words) => status === 400 && /(?:session[\s_-]*id|session)\b.*\b(?:not found|invalid|expired|unknown|no valid|missing|required)|\b(?:invalid|expired|unknown|no valid|missing)\b.*\bsession/i.test(String(words || ""));
const LOST = /has ended|the server exited|stream ended|socket closed|fetch failed|ECONNREFUSED|ECONNRESET|EPIPE|got HTTP 404/i;
/** Whether a failure is its connection's: made again, the request may work (local-mcp.mjs). */
export const lostError = (e) => { if (e && e.answered) return false; const m = String((e && e.message) || e || ""); return LOST.test(m) || !!(e && e.unsent) || lostSession(Number((/got HTTP (\d+)/.exec(m) || [])[1]), m); };
/** initialize, tools/list (every page), and the tools as Coder's: { tools, call, close } (throws when the server fails). */
export const PROMPTS_MAX = 500, PIC_B64_MAX = 7_000_000, PICS_MAX = 5, FILES_MAX = 50;
/**
 * A TOOL'S ANSWER AS CODER USES IT (Claude Code's MCP docs, "MCP output": pictures are shown in the conversation, and
 * structuredContent and resource links are handled; a local chat's servers, 2026-12-09, as the account's connectors already
 * were): { text, isError, images?: [{ type, data }], structuredContent?, content }. PNG, JPEG, GIF and WebP pictures are kept
 * (Claude Code's "Images in tool results", 2026-12-15: coder-agent.mjs saves each original to a file and shows Grok a copy it
 * takes, a GIF's first frame as a PNG). A sound, a file's bytes and a picture that can't be shown (another kind, past the first
 * five, too big) go in `files`: [{ n, type, data, name }], which the chat saves and tells the paths of (Claude Code: "decoded
 * bytes to disk with the correct file extension"; 2026-12-22, CN11: until then they were only named). structuredContent is the text when there is none, and added after it when it says more.
 */
export function contentOf(r) {
  const parts = [], images = [], files = [];
  // (A block's bytes put in `files`: " (file 1)", or "" when it has none that can be kept.)
  const keepFile = (data, type, name) => { if (typeof data !== "string" || !data || files.length >= FILES_MAX) return ""; const d = data.replace(/\s+/g, ""); if (!/^[A-Za-z0-9+/]*=*$/.test(d)) return ""; files.push({ n: files.length + 1, type: String(type || "").slice(0, 100), data: d, name: String(name || "").slice(0, 200) }); return ": file " + files.length; };
  const blocks = r && Array.isArray(r.content) ? r.content : [];
  for (const p of blocks) {
    if (!p || typeof p !== "object") continue;
    if (p.type === "text") parts.push(String(p.text ?? ""));
    else if (p.type === "image" && typeof p.data === "string") {
      const ok = /^image\/(png|jpeg|gif|webp)$/.test(String(p.mimeType || "")) && p.data.length <= PIC_B64_MAX && /^[A-Za-z0-9+/=\s]+$/.test(p.data.slice(0, 200)) && images.length < PICS_MAX;
      if (ok) { images.push({ type: p.mimeType, data: p.data.replace(/\s+/g, "") }); parts.push("[picture " + images.length + ", shown to you]"); }
      else parts.push("[a picture (" + String(p.mimeType || "unknown type").slice(0, 40) + ") not shown" + keepFile(p.data, p.mimeType, "picture") + "]");
    }
    else if (p.type === "resource" && p.resource) parts.push(typeof p.resource.text === "string" ? p.resource.text : "[a file: " + String(p.resource.uri || "") + keepFile(p.resource.blob, p.resource.mimeType, String(p.resource.uri || "")) + "]");
    else if (p.type === "audio") parts.push("[a sound (" + String(p.mimeType || "unknown type").slice(0, 40) + ") not played" + keepFile(p.data, p.mimeType, "sound") + "]");
    else if (p.type === "resource_link") parts.push("[a link: " + String(p.uri || "") + (p.name ? " (" + String(p.name).slice(0, 100) + ")" : "") + "]");
    else parts.push("[" + String(p.type || "something") + " not shown]");
  }
  const sc = r && r.structuredContent && typeof r.structuredContent === "object" ? r.structuredContent : null;
  const text = withStructured(parts.join("\n"), r && r.structuredContent);
  return { text: text || "(no output)", isError: !!(r && r.isError), ...(images.length ? { images } : {}), ...(files.length ? { files } : {}), ...(sc ? { structuredContent: sc } : {}), ...(blocks.length ? { content: blocks } : {}) };
}

/** The files in a tool's content blocks, as contentOf keeps them: for an answer that came as blocks (the account's connectors). */
export const filesOf = (content) => contentOf({ content }).files || [];
/** A prompt's messages as one text (prompts/get). */
export const promptText = promptSaid;

/** The least time between two readings of a list its server keeps saying changed. */
export const RELIST_MS = 500;
const LIST_CHANGED = { "notifications/tools/list_changed": "tools", "notifications/prompts/list_changed": "prompts", "notifications/resources/list_changed": "resources" };
export const LIST_PAGES_MAX = 1000;
async function listAll(rpc, method, key, max) {
  const out = [], cursors = new Set();
  let cursor;
  // (Every page; a page asked for twice ends a list that never ends. 2026-12-22, CN4.)
  for (let p = 0; p < LIST_PAGES_MAX && out.length < max; p++) {
    const r = await rpc(method, cursor ? { cursor } : {});
    for (const t of (r && Array.isArray(r[key]) ? r[key] : [])) if (t && typeof t.name === "string") out.push(t);
    cursor = r && r.nextCursor; if (!cursor || cursors.has(String(cursor))) break;
    cursors.add(String(cursor));
  }
  return out.slice(0, max);
}
/**
 * initialize, tools/list (every page), prompts/list when the server has prompts, and the tools as Coder's: { tools, prompts,
 * call, prompt(name, args), refresh(kind), close } (throws when the server fails). A server's list_changed notice (Claude Code:
 * "list_changed" refreshes its tools, prompts and resources) reads that list again, in place, and calls `onChange(kind)`.
 */
/** Why a server's tool is left out for its schema ("" when it is kept): batch 8 TS3. */
export function badToolSchema(t) {
  const x = t && t.inputSchema;
  if (x === undefined || x === null) return "";
  if (typeof x !== "object" || Array.isArray(x)) return "its input schema is not a JSON object";
  if (x.type !== undefined && x.type !== "object") return "its input schema's type is " + String(JSON.stringify(x.type)).slice(0, 40) + ", not \"object\"";
  const { properties, error } = flatSchema(x);
  if (error) return error;
  const bad = Object.keys(properties).find((k) => !/^[A-Za-z0-9_.-]{1,64}$/.test(k));
  if (bad !== undefined) return "its input has a parameter named " + JSON.stringify(bad.slice(0, 80)) + ": a name is 1 to 64 letters, digits, _, . or -";
  return "";
}
/**
 * A SCHEMA AS GROK CAN TAKE IT (2026-12-22, CN12; Claude Code's MCP docs: a root-level anyOf, oneOf or allOf is flattened, with a
 * sentence in the tool's description saying which arguments go together; the Worker's cleanSchema for the account's connectors): its
 * parameters together, those of allOf's parts still required. A schema with parameters but no `type` is an object's.
 * → { properties, required, note } or { error }.
 */
function flatSchema(x) {
  const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  if (x.properties !== undefined && !isMap(x.properties)) return { properties: {}, error: "its input schema's properties are not an object" };
  if (x.required !== undefined && !(Array.isArray(x.required) && x.required.every((k) => typeof k === "string"))) return { properties: {}, error: "its input schema's required is not a list of names" };
  const properties = { ...(x.properties || {}) }, required = new Set(x.required || []), said = [];
  for (const k of ["anyOf", "oneOf", "allOf"]) {
    if (!Array.isArray(x[k])) continue;
    const sets = [];
    for (const part of x[k]) {
      if (!isMap(part)) continue;
      const own = isMap(part.properties) ? part.properties : {}, need = Array.isArray(part.required) ? part.required.filter((q) => typeof q === "string") : [];
      for (const [q, v] of Object.entries(own)) if (!Object.hasOwn(properties, q)) properties[q] = v;
      if (k === "allOf") need.forEach((q) => required.add(q)); else sets.push(need.length ? need.join(", ") : Object.keys(own).join(", ") + " (each optional)");
    }
    if (sets.length > 1) said.push((k === "oneOf" ? "Give exactly one of these sets of arguments: " : "Give at least one of these sets of arguments: ") + sets.map((q) => "(" + q + ")").join(" or ") + ".");
  }
  for (const [q, v] of Object.entries(properties)) if (!isMap(v) && typeof v !== "boolean") return { properties, error: "its input schema's parameter " + JSON.stringify(q.slice(0, 80)) + " is not a schema" };
  return { properties, required: [...required].filter((q) => Object.hasOwn(properties, q)), note: said.join(" ") };
}
/** A tool's parameters as Coder sends them, and the sentence its description gets (flatSchema). */
export function sentSchema(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { parameters: { type: "object", properties: {} }, note: "" };
  if (raw.type === "object" && !raw.anyOf && !raw.oneOf && !raw.allOf) return { parameters: raw, note: "" };
  const f = flatSchema(raw);
  if (f.error) return { parameters: { type: "object", properties: {} }, note: "" };
  const { anyOf: _a, oneOf: _o, allOf: _l, required: _r, ...rest } = raw;
  return { parameters: { ...rest, type: "object", properties: f.properties, ...(f.required.length ? { required: f.required } : {}) }, note: f.note };
}
/**
 * FAILED DISCOVERY REQUESTS (Claude Code's MCP docs, "Failed discovery requests", 2026-12-15): tools/list and prompts/list are
 * "retried up to three times with short backoff after a transient network or server error", never after an authentication
 * error, another 4xx answer or a request timeout. `tries` and `backoffMs` (doubling) can be set by tests.
 */
export const DISCOVERY = { tries: 3, backoffMs: 250 };
export const discoveryTransient = (e) => { const m = String((e && e.message) || e || ""); return /HTTP 5\d\d|ECONNRESET|ECONNREFUSED|EPIPE|socket hang up|fetch failed|socket closed|network/i.test(m) && !/HTTP 4\d\d|no answer|timed? ?out|aborted/i.test(m); };
async function discover(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= DISCOVERY.tries || !discoveryTransient(e)) throw e; await new Promise((r) => setTimeout(r, DISCOVERY.backoffMs * 2 ** i)); }
  }
}
/** A tool's full name as Coder gives it to Grok: mcp__<server>__<tool>, characters outside A-Z, a-z, 0-9, _ and - as _. */
export const fullToolName = (server, tool) => "mcp__" + server + "__" + String(tool).replace(/[^A-Za-z0-9_-]+/g, "_");
/** A server's resources from resources/list: at most this many pages, and this many resources (the Worker's own limits). */
// (2026-12-22, CN6: a list asked for by the chat goes further, RESOURCES_LISTED, and says when there are more; until then the
// 501st was silently left out. The @ list keeps the first 500.)
export const RESOURCE_PAGES_MAX = 10, RESOURCES_MAX = 500, RESOURCES_LISTED = 5000;
/** An MCP Apps page (a `ui://` uri or text/html;profile=mcp-app) is for a host to show, not a resource to read: left out. */
const uiResource = (r) => /^ui:\/\//i.test(String(r.uri || "")) || /^text\/html\s*;\s*profile\s*=\s*"?mcp-app"?/i.test(String(r.mimeType || ""));
/** Tool names made distinct: a name already given gets _2, _3 … (within 64 characters). Names differing only in case stay apart. */
export function distinctNames(defs) {
  const seen = new Set();
  return defs.map((d) => {
    let nm = d.name;
    for (let k = 2; seen.has(nm); k++) { const suf = "_" + k; nm = d.name.slice(0, 64 - suf.length) + suf; }
    seen.add(nm);
    return nm === d.name ? d : { ...d, name: nm };
  });
}
async function sessionOf(name, rpc, close, { callMs = 0, server: given = "", hub = null, st = null, client = false, roots = null, negotiate = false, probeMs = PROBE_MS_MAX, secrets = [] } = {}) {
  const S = st || { modern: false, probing: false };
  const caps0 = client ? LOCAL_CAPS : {};
  // (The server's own requests and its notices about them: coder-mcp-client.mjs makeTalk. A helper's inline server, `client`
  // false, gets ping answered and the rest "Method not found", as before.)
  const talk = makeTalk({ server: name, roots, client });
  if (hub) hub.req = (m, reply, ctx) => { talk.request(m, reply, ctx).catch(() => null); };
  let init = null;
  // MCP 2026-07-28 FIRST (Claude Code's probe): server/discover; a server of the earlier revisions answers it with an error,
  // or not at all within the probe's bound, and gets the 2025-06-18 handshake. A sign-in it asks for stops here.
  const askModern = async (ms) => {
    for (let k = 0; k < 2; k++) {
      let got;
      S.probing = true;
      try { got = { result: await rpc("server/discover", { _meta: envelope(caps0) }, false, ms) }; }
      // (A sign-in it asks for, or a command connector that ended meanwhile, is the connection's end, not a verdict.)
      catch (e) { if (e && (e.status === 401 || e.status === 403 || /exited with code|has ended/.test(String(e.message || "")))) { S.probing = false; throw e; } got = { error: e }; }
      finally { S.probing = false; }
      const v = discoverVerdict(got);
      if (v.kind === "again" && k === 0) continue;
      if (v.kind === "again" || v.kind === "error") throw new Error(v.message || "the MCP server refused the protocol version twice");
      if (v.kind === "modern") { S.modern = true; init = { capabilities: v.discover.capabilities, ...(typeof v.discover.instructions === "string" ? { instructions: v.discover.instructions } : {}) }; }
      break;
    }
    if (!S.modern && typeof S.onLegacy === "function") S.onLegacy();
  };
  if (negotiate) await askModern(probeMs);
  // (One request, its questions answered on a 2026-07-28 connection: modernRequest.)
  const req = (method, params, ms = 0, ctx = null) => (S.modern ? modernRequest((m, p) => rpc(m, p, false, ms, ctx), method, params, { caps: caps0, talk, ctx }) : rpc(method, params, false, ms, ctx));
  if (!S.modern) {
    try { init = await rpc("initialize", { protocolVersion: VERSION, capabilities: caps0, clientInfo: CLIENT_INFO }); }
    // (IT SPEAKS ONLY THE NEWER ONE, and was too slow to say so within the probe's bound, as one just waking up is: asked again, with the time any request has. 2026-12-30.)
    catch (e) { if (!negotiate || discoverVerdict({ error: e }).kind !== "again") throw e; await askModern(0); if (!S.modern) throw e; }
  }
  if (!S.modern) {
    S.version = init && /^\d{4}-\d\d-\d\d$/.test(String(init.protocolVersion)) ? init.protocolVersion : VERSION;
    await rpc("notifications/initialized", null, true).catch(() => null);
  }
  const caps = (init && init.capabilities && typeof init.capabilities === "object") ? init.capabilities : {};
  const server = given || slug(name);
  const defOf = (t) => {
    const meta = t._meta && typeof t._meta === "object" ? t._meta : {};
    const maxChars = Number(meta["anthropic/maxResultSizeChars"]);
    const sent = sentSchema(t.inputSchema);
    const ts = t.execution && typeof t.execution === "object" ? t.execution.taskSupport : undefined;
    return {
      name: fullToolName(server, t.name), tool: t.name, server, label: appTitle(name) + ": " + toolTitle({ name: t.name }),
      description: String(t.description || t.name) + (sent.note ? "\n\n" + sent.note : ""), readOnly: !!(t.annotations && t.annotations.readOnlyHint === true),
      idempotent: !!(t.annotations && t.annotations.idempotentHint === true),
      ...(meta["anthropic/alwaysLoad"] === true ? { alwaysLoad: true } : {}),
      // (Its own search hint, scored by tool search as the account's connectors' are. PS18, 2026-12-22.)
      ...(typeof meta["anthropic/searchHint"] === "string" && meta["anthropic/searchHint"] ? { searchHint: meta["anthropic/searchHint"].slice(0, 4096) } : {}),
      // (THE SERVER'S OWN MARKS ON A LOCAL TOOL, 2026-12-15, as the Worker reads a connector's: "anthropic/requiresUserInteraction"
      // true asks every time, whatever the tool's setting or the chat's mode; "anthropic/maxResultSizeChars" raises the size
      // its answer may have inline, up to 500,000 characters.)
      ...(meta["anthropic/requiresUserInteraction"] === true ? { always: true } : {}),
      ...(Number.isFinite(maxChars) && maxChars > 0 ? { maxChars: Math.min(Math.floor(maxChars), RESULT_CHARS_CEILING) } : {}),
      ...(ts === "optional" || ts === "required" ? { taskSupport: ts } : {}),
      parameters: sent.parameters,
    };
  };
  const list = (method, key, max) => listAll((m, p) => req(m, p), method, key, max);
  // A TOOL WHOSE SCHEMA THE MODEL'S API WOULD REFUSE IS LEFT OUT, AND SAID WHY (batch 8 TS3, 2026-12-09; the reference app's
  // changelog: such a tool is left out and the model and /mcp are told why): an inputSchema that is there but is not a JSON
  // object schema (an array, a string, or a "type" other than "object"). A tool with no schema at all keeps the empty one.
  // (A TOOL'S PARAMETERS THAT ALSO GO AS HEADERS, 2026-12-30: mcp-param.mjs. On a 2026-07-28 web connection a server refuses the call without
  // them, and a tool whose marks are not valid is left out, as the Worker does.)
  let skipped = [];
  const marks = new Map(), badMark = (t) => { if (!(S.http && S.modern)) return ""; const x = xMcpHeaders(t.inputSchema); if (x.valid) marks.set(t.name, x.declarations); return x.valid ? "" : "its schema's x-mcp-header is not valid: " + x.reason; };
  // (And a tool whose full name is over Grok's 64 characters, 2026-12-15: left out and said why, never cut, coder-mcperr.mjs.)
  const keep = (ls) => { const out = []; const kept = ls.filter((t) => { const full = fullToolName(server, t.name); const why = badToolSchema(t) || badMark(t) || (full.length > TOOL_NAME_MAX ? longNameWhy(full) : ""); if (why) { if (out.length < 50) out.push({ tool: String(t.name).slice(0, 100), why }); return false; } return true; }); skipped = out; return kept; };
  const promptOf = (x) => ({ name: String(x.name).slice(0, 100), description: String(x.description || "").slice(0, 500), arguments: (Array.isArray(x.arguments) ? x.arguments : []).filter((a) => a && typeof a.name === "string").slice(0, 10).map((a) => ({ name: a.name.slice(0, 64), required: a.required === true })) });
  // (Each tool's name as the server spells it, its case kept, and two names never the same: distinctNames. 2026-12-15.)
  const defsOf = (ls) => distinctNames(ls.map(defOf).filter((d) => /^mcp__[a-z0-9_-]{1,59}$/i.test(d.name)));
  // A SERVER THAT CONNECTS BUT WHOSE tools/list FAILS (batch 8 M2, 2026-12-09; the reference app's "connected · tools fetch
  // failed"): it stays connected, with no tools, and `toolsFailed` says why. (One that asks for a sign-in only here needs that, as one that
  // asks at once: until 2026-12-30 it said Connected, with no tools and nowhere to sign in.)
  let toolsFailed = "", tools = [];
  try { tools = keep(await discover(() => list("tools/list", "tools", INLINE_TOOLS_MAX))); } catch (e) { if (e && (e.status === 401 || (e.status === 403 && /insufficient_scope/i.test(String(e.www || ""))))) { try { await close(); } catch { /* gone */ } throw e; } toolsFailed = errText((e && e.message) || e, secrets) || "tools/list failed"; }
  const defs = defsOf(tools);
  const prompts = caps.prompts ? (await discover(() => list("prompts/list", "prompts", PROMPTS_MAX)).catch(() => [])).map(promptOf) : [];
  let closed = false;
  // THE SERVER'S RESOURCES (2026-12-15; Claude Code: listed with ListMcpResourcesTool, read with ReadMcpResourceTool, and
  // @-mentioned): asked for when wanted, each page of resources/list; `resources` the last list read (loadResources).
  const listResources = async ({ max = RESOURCES_MAX, signal = null } = {}) => {
    const out = [], had = new Set(), cursors = new Set(), ctx = signal ? { signal } : null;
    let cursor, more = false;
    for (let p = 0; ; p++) {
      const r = await req("resources/list", cursor ? { cursor } : {}, 0, ctx);
      for (const x of (r && Array.isArray(r.resources) ? r.resources : [])) {
        if (!x || typeof x.uri !== "string" || uiResource(x)) continue;
        if (had.has(x.uri)) continue;
        if (out.length >= max) { more = true; break; }
        had.add(x.uri);
        // (Its address whole: one cut short names another resource, or none. 2026-12-22, CN10.)
        out.push({ uri: x.uri, name: String(x.name || "").slice(0, 200), ...(x.title ? { title: String(x.title).slice(0, 200) } : {}), ...(x.mimeType ? { mimeType: String(x.mimeType).slice(0, 100) } : {}), ...(x.description ? { description: String(x.description).slice(0, 1000) } : {}), ...(Number.isFinite(x.size) ? { size: x.size } : {}) });
      }
      cursor = r && typeof r.nextCursor === "string" && r.nextCursor ? r.nextCursor : null;
      if (!cursor || more || cursors.has(cursor)) break;
      cursors.add(cursor);
      if (out.length >= max || p + 1 >= LIST_PAGES_MAX) { more = true; break; }
    }
    if (more) out.more = true;
    return out;
  };
  // (A call's progress token, and who hears of its progress: local-mcp.mjs starts its idle limit again. CN2, 2026-12-22.)
  const progress = new Map();
  let tokens = 0;
  const me = {
    tools: defs,
    prompts,
    onChange: null,
    changed: 0,
    protocol: S.modern ? MODERN_VERSION : VERSION,
    hasResources: !!caps.resources,
    resources: [],
    /**
     * One tool call. `opts.ask`: the chat's way to ask the owner a question the server asks meanwhile (coder-agent.mjs
     * connectorQuestions); `opts.onTask({ taskId, server, tool })`: told when the server takes the call as an MCP task, which
     * is then followed to its end (tasks/get, tasks/result) and its answer given as the call's.
     */
    call: async (toolName, args, opts = null) => {
      const d = defs.find((x) => x.name === toolName);
      if (!d) return { text: "error: no such tool", isError: true };
      const ctx = { ask: opts && opts.ask ? opts.ask : null, tool: d.tool, ...(opts && opts.signal ? { signal: opts.signal } : {}) };
      // (ITS PROGRESS, 2026-12-22, CN2; Claude Code's idle limit is "no response and no progress notification": a server reports it
      // only for a call that carries a progressToken, which Coder never sent.)
      const token = opts && typeof opts.onProgress === "function" ? "p" + (++tokens) : "";
      if (token) progress.set(token, opts.onProgress);
      talk.begin(ctx);
      try {
        const asTask = S.modern && taskable(caps, d) && !!opts && typeof opts.onTask === "function";
        const headers = () => { ctx.headers = paramHeaders(marks.get(d.tool), args || {}); }, send = () => req("tools/call", { name: d.tool, arguments: args || {}, ...(asTask ? { task: {} } : {}), ...(token ? { _meta: { progressToken: token } } : {}) }, callMs, ctx);
        headers();
        let r;
        // (Its marks changed since the list was read: refused before it ran, so the list is read again and the call sent once more.)
        try { r = await send(); } catch (e) { if (!e || e.rpcCode !== HEADER_MISMATCH) throw e; await me.refresh("tools"); headers(); r = await send(); }
        if (S.modern && r && r.task && typeof r.task === "object" && !Array.isArray(r.content)) {
          try { if (opts && typeof opts.onTask === "function") opts.onTask({ taskId: String(r.task.taskId), server: name, tool: d.tool }); } catch { /* the owner's */ }
          // (Stopped: the server's task is cancelled too. CN7, 2026-12-22.)
          const taskId = String(r.task.taskId), kill = () => { req("tasks/cancel", { taskId }).catch(() => null); };
          if (ctx.signal) { if (ctx.signal.aborted) kill(); else { ctx.signal.addEventListener("abort", kill, { once: true }); ctx.unkill = () => ctx.signal.removeEventListener("abort", kill); } }
          r = await followTask((m, p) => req(m, p, 0, ctx), r.task, { until: Date.now() + (callMs || TASK_MS_DEFAULT), ended: () => closed || !!(ctx.signal && ctx.signal.aborted) });
        }
        return contentOf(r);
      } catch (e) {
        const said = String((e && e.message) || e), why = said === "tools/call got no answer" ? "MCP server \"" + name + "\" tool \"" + d.tool + "\" timed out after " + Math.round((callMs || 0) / 1000) + "s" : said;
        // (LOST ON ITS WAY BACK, 2026-12-29: anything but a call that never left, the server's own answer, a refusal, a question nobody answered or a Stop: mayHaveRun. Nothing to look up after a tool that only reads.)
        const status = Number(e && e.status) || 0, lostAnswer = !d.readOnly && !why.includes(UNANSWERED) && !(e && (e.unsent || e.answered)) && !(opts && opts.signal && opts.signal.aborted) && !(status >= 400 && status < 500 && status !== 408);
        const text = "error: " + errText(why, secrets);
        // (`unsent`: the call never reached the server, so sending it again cannot run it twice. 2026-12-09.)
        return { text: lostAnswer ? mayHaveRun(text) : text, isError: true, ...(lostError(e) ? { lost: true } : {}), ...(e && e.unsent ? { unsent: true } : {}), ...(e && e.status ? { httpStatus: e.status } : {}) };
      } finally { talk.end(ctx); if (ctx.unkill) ctx.unkill(); if (token) progress.delete(token); }
    },
    prompt: async (pname, args) => promptText(await req("prompts/get", { name: pname, arguments: args || {} })),
    listResources,
    readResource: (uri, { signal = null } = {}) => req("resources/read", { uri }, 0, signal ? { signal } : null),
    /** The resources read again into `resources` (quietly: a server that fails keeps the list it had). */
    loadResources: async () => { if (!caps.resources) return me.resources; try { me.resources = await listResources(); } catch { /* as it was */ } return me.resources; },
    /** The chat's folders changed: the server is told (notifications/roots/list_changed), on the earlier revisions. */
    rootsChanged: () => { if (client && !S.modern && !closed) rpc("notifications/roots/list_changed", null, true).catch(() => null); },
    /** The list again ("tools" or "prompts"), the same arrays changed in place. */
    refresh: async (kind) => {
      if (kind === "tools") { const t = defsOf(keep(await discover(() => list("tools/list", "tools", INLINE_TOOLS_MAX)))); defs.splice(0, defs.length, ...t); me.count = t.length; me.toolsFailed = ""; }
      else if (kind === "prompts") { const p = (await list("prompts/list", "prompts", PROMPTS_MAX)).map(promptOf); prompts.splice(0, prompts.length, ...p); }
      else return;
      me.changed++;
      if (typeof me.onChange === "function") { try { me.onChange(kind); } catch { /* the owner's */ } }
    },
    close: async () => { closed = true; await close(); },
    instructions: init && typeof init.instructions === "string" ? init.instructions : "",
    count: tools.length,
    toolsFailed,
    get skipped() { return skipped; },
  };
  // MANY list_changed AT ONCE (2026-12-22, CN9; Claude Code: such notices in a tight loop caused a storm of requests): one read at a
  // time; one asked for meanwhile is made once, after it, at least RELIST_MS later. So the newest list always lands last.
  const relisting = new Map();
  const relist = (kind) => {
    const was = relisting.get(kind);
    if (was) { was.again = true; return; }
    const s = { again: false };
    relisting.set(kind, s);
    (async () => {
      do {
        s.again = false;
        if (kind === "resources") { await me.loadResources().catch(() => null); me.changed++; if (typeof me.onChange === "function") { try { me.onChange(kind); } catch { /* the owner's */ } } }
        else await me.refresh(kind).catch(() => null);
        if (s.again && !closed) await new Promise((ok) => { const w = setTimeout(ok, RELIST_MS); w.unref?.(); });
      } while (s.again && !closed);
    })().catch(() => null).finally(() => relisting.delete(kind));
  };
  // (THE CONNECTION ENDED BY ITSELF, 2026-12-22, CN8: said at once, not at the next call: local-mcp.mjs watch.)
  if (hub) hub.end = (why) => { if (!closed && typeof me.onEnd === "function") { try { me.onEnd(why); } catch { /* the owner's */ } } };
  // (What a 2026-07-28 connection asks to be told of: its lists that can change. HTTP: connectInline listen; stdio: connectStdio. 2026-12-30.)
  const can = (k) => !!(caps[k] && caps[k].listChanged === true), wants = { ...(can("tools") ? { toolsListChanged: true } : {}), ...(can("prompts") ? { promptsListChanged: true } : {}), ...(can("resources") ? { resourcesListChanged: true } : {}) };
  if (S.modern && Object.keys(wants).length) { me.subs = withEnvelope({ notifications: wants }, caps0); me.relistAll = () => { for (const k of ["tools", "prompts", "resources"]) if (can(k)) relist(k); }; }
  if (hub) hub.fn = (m) => {
    if (m && m.method === "notifications/progress") { const f = m.params && progress.get(String(m.params.progressToken)); if (f) { try { f(m.params); } catch { /* the chat's */ } } return; }
    talk.note(m);
    const kind = LIST_CHANGED[m && m.method];
    if (kind) relist(kind);
  };
  return me;
}

const shWord = (w) => "'" + String(w).replace(/'/g, "'\\''") + "'";
/** The command line a stdio server's config starts: its command and args, each one quoted word. */
export const stdioLine = (config) => [String(config.command || ""), ...(Array.isArray(config.args) ? config.args : [])].filter((w, i) => i > 0 || w).map((w) => shWord(String(w))).join(" ");

/**
 * A STDIO SERVER (MCP's stdio transport): `spawnFn({ command, env })` starts it (the chat's sandbox; null when it can't),
 * newline-delimited JSON-RPC on its stdin and stdout; requests the server sends are answered "method not found"; its end
 * (close) ends its stdin and kills its process group.
 */
export async function connectStdio(name, config, { spawnFn = null, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, stop = null, server = "", client = false, roots = null, negotiate = false, probeMs = PROBE_MS_MAX } = {}) {
  if (!config.command || typeof config.command !== "string") return { error: "the stdio server " + name + " has no command" };
  if (typeof spawnFn !== "function") return { error: "the stdio server " + name + " was not started: this chat's machine can't start it" };
  const env = config.env && typeof config.env === "object" ? Object.fromEntries(Object.entries(config.env).filter(([k, v]) => /^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(k) && typeof v === "string")) : {};
  let p = null;
  try { p = spawnFn({ command: stdioLine(config), env, config }); } catch { p = null; }
  if (!p || !p.stdin || !p.stdout) return { error: "the stdio server " + name + " was not started: Coder's admin sandbox is not running" };
  // (ITS ERROR OUTPUT, 2026-12-15: always read, its end kept, coder-mcperr.mjs stderrTail; said with a failure to start, and
  // with an exit later on, credentials hidden. Claude Code 2.1.326: "/mcp ... why a local (stdio) MCP server failed to start".)
  const tail = stderrTail();
  if (p.stderr && typeof p.stderr.on === "function") { if (p.stderr.setEncoding) p.stderr.setEncoding("utf8"); p.stderr.on("data", (d) => tail.add(d)); p.stderr.on("error", () => {}); }
  const secrets = secretsOf(config);
  const waiting = new Map();
  const hub = { fn: null, req: null };
  let n = 0, ended = false, swept = false, asked = "";
  const fail = (why) => { const first = !ended; ended = true; for (const w of [...waiting.values()]) w.reject(new Error(why)); waiting.clear(); if (first && hub.end) hub.end(why); };
  const send = (m) => { if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; } p.stdin.write(JSON.stringify(m) + "\n"); };
  p.stdout.setEncoding && p.stdout.setEncoding("utf8");
  const onLine = (line) => {
    if (!line) return;
    // (Words the program printed without ending their line stand before its next message: read from where that begins, or its answer was
    // lost and the call waited half an hour. 2026-12-30.)
    let m; try { m = JSON.parse(line); } catch { const i = line.search(/\{"(?:jsonrpc|result|error|id|method)"\s*:/); if (i < 1) return; try { m = JSON.parse(line.slice(i)); } catch { return; } }
    for (const x of eachOf(m)) onMessage(x);
  };
  const onMessage = (m) => {
    // (A request of the server's: ping, roots/list, elicitation/create served, coder-mcp-client.mjs makeTalk. 2026-12-15.)
    if (m.method && m.id !== undefined && !("result" in m) && !("error" in m)) { const answer = (a) => { try { send(a); } catch { /* ended */ } }; if (hub.req) hub.req(m, answer); else answer(NOT_FOUND(m.id)); return; }
    if (m.method) { if (hub.fn) hub.fn(m); return; }
    const w = m.id !== undefined ? waiting.get(askedId(m.id)) : null;
    if (w) w.resolve(m);
  };
  // (A LINE UP TO 16 MiB, 2026-12-22, CN3: until then a line over 4,000,000 characters was thrown away in silence and its call waited
  // half an hour. Past 16 MiB the calls waiting fail and say why, and the rest of that line is skipped.)
  let parts = [], held = 0, skipping = false;
  p.stdout.on("data", (d) => {
    let t = String(d), i;
    while ((i = t.indexOf("\n")) >= 0) {
      const line = skipping ? "" : parts.length ? parts.join("") + t.slice(0, i) : t.slice(0, i);
      parts = []; held = 0; skipping = false; t = t.slice(i + 1);
      onLine(line.trim());
    }
    if (skipping || !t) return;
    parts.push(t); held += t.length;
    if (held > RESPONSE_MAX) { parts = []; held = 0; skipping = true; for (const w of [...waiting.values()]) w.reject(new Error(TOO_BIG)); }
  });
  // (Its exit code said: 127 or 9009 is a shell's or cmd.exe's "no such program", local-tools.mjs notFound. 2026-12-14.)
  p.on && p.on("exit", (code) => fail("the server exited" + (Number.isInteger(code) ? " with code " + code : "")));
  p.on && p.on("error", (e) => fail(String((e && e.message) || e)));
  p.stdin.on && p.stdin.on("error", () => {});
  const rpc = async (method, params, notify = false, ms = 0, ctx = null) => {
    if (notify) { send({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }); return null; }
    const id = ++n; asked = method;
    const m = await awaitAnswer({ waiting, id, method, ms: ms || timeoutMs, ctx, tell: send, start: () => send({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }) });
    if (m.error) throw rpcError(method, m);
    return m.result;
  };
  const close = async () => {
    // (It ended by itself: what it had started is ended too. 2026-12-29.)
    if (ended && p.exitCode !== null) { if (typeof stop === "function" && !swept) { swept = true; try { await stop(p); } catch { /* gone */ } } return; }
    if (typeof stop === "function") { try { await stop(p); } catch { /* gone */ } fail("closed"); return; }
    try { p.stdin.end(); } catch { /* closed */ }
    const kill = (sig) => { try { if (p.pid) process.kill(-p.pid, sig); } catch { try { p.kill(sig); } catch { /* gone */ } } };
    kill("SIGTERM");
    setTimeout(() => { if (p.exitCode === null && p.signalCode === null) kill("SIGKILL"); }, 2000).unref?.();
    fail("closed");
  };
  try { const me = await sessionOf(name, rpc, close, { callMs, server, hub, client, roots, negotiate, probeMs, secrets }); me.stderrText = () => tail.text(); if (client && me.subs) { try { send({ jsonrpc: "2.0", id: "subscription-1", method: "subscriptions/listen", params: me.subs }); } catch { /* ended */ } } return me; }
  catch (e) {
    // (IT QUIT WHEN ASKED FOR THE NEWER PROTOCOL FIRST, 2026-12-29: some take nothing before `initialize`. Started once more, greeted the older way.)
    if (negotiate && asked === "server/discover" && ended && Number.isInteger(p.exitCode) && p.exitCode !== 127 && p.exitCode !== 9009) { await close(); return connectStdio(name, config, { spawnFn, timeoutMs, callMs, stop, server, client, roots, negotiate: false, probeMs }); }
    // (A moment for what it printed as it ended to arrive.)
    await new Promise((r) => setTimeout(r, 50));
    await close();
    const printed = tail.text();
    return { error: "the stdio server " + name + " could not be started: " + errText((e && e.message) || e, secrets), ...(printed.trim() ? { printed: redact(printed, secrets) } : {}) };
  }
}

/**
 * MCP'S OLDER HTTP+SSE TRANSPORT (Claude Code's `--transport sse`; a local chat's servers of type "sse", 2026-12-02): a GET
 * opens the server's event stream, whose `endpoint` event names where to POST each JSON-RPC message; the answers come back
 * on the stream as `message` events. Its end (close) aborts the stream.
 */
export async function connectSse(name, config, { fetchFn = fetch, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, server = "", client = false, roots = null } = {}) {
  const url = String(config.url || "");
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  const ctl = new AbortController();
  const waiting = new Map();
  const hub = { fn: null, req: null };
  let n = 0, post = "", gotEndpoint = null, ended = false;
  const endpoint = new Promise((ok, no) => { gotEndpoint = { ok, no }; });
  endpoint.catch(() => {});
  const fail = (why) => { const first = !ended; ended = true; gotEndpoint.no(new Error(why)); for (const w of [...waiting.values()]) w.reject(new Error(why)); waiting.clear(); if (first && hub.end) hub.end(why); };
  const t0 = setTimeout(() => fail("no endpoint event"), timeoutMs);
  try {
    const res = await fetchFn(url, { method: "GET", signal: ctl.signal, headers: { accept: "text/event-stream", ...extra } });
    if (!res.ok || !res.body) { clearTimeout(t0); return { error: "the server " + name + " could not be reached: " + errText(httpError("GET", res.status, res.ok ? "" : await bodyWords(res)), secretsOf(config)) }; }
    (async () => {
      const dec = new TextDecoder();
      const sse = sseBlocks((block) => {
        const lines = block.split(/\r?\n/);
        const ev = (lines.find((l) => l.startsWith("event:")) || "event: message").slice(6).trim();
        const data = lines.filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        // (Messages go to the server itself, with its sign-in and headers: an address on another site ends it, as the Worker's sseSession. 2026-12-29.)
        if (ev === "endpoint") { try { const to = new URL(data, url); if (to.origin !== new URL(url).origin) fail("the server sent messages elsewhere"); else { post = to.href; gotEndpoint.ok(post); } } catch { fail("a bad endpoint"); } return false; }
        let j; try { j = JSON.parse(data); } catch { return false; }
        for (const m of eachOf(j)) onMessage(m);
        return false;
      });
      const onMessage = (m) => {
        if (m.method && m.id === undefined) { if (hub.fn) hub.fn(m); return; }
        // (A request of the server's, answered with a POST to its endpoint. 2026-12-15.)
        if (m.method && !("result" in m) && !("error" in m)) { const answer = (a) => { fetchFn(post, { method: "POST", headers: { "content-type": "application/json", ...extra }, body: JSON.stringify(a) }).catch(() => null); }; if (hub.req) hub.req(m, answer); else answer(NOT_FOUND(m.id)); return; }
        const w = m.id !== undefined ? waiting.get(askedId(m.id)) : null;
        if (w) w.resolve(m);
      };
      try {
        for await (const chunk of res.body) sse.feed(typeof chunk === "string" ? chunk : dec.decode(chunk, { stream: true }));
        fail("the server's stream ended");
      } catch (e) { fail(e && e.message === TOO_BIG ? TOO_BIG : "the server's stream ended"); }
    })();
    await endpoint;
    clearTimeout(t0);
  } catch (e) { clearTimeout(t0); ctl.abort(); return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
  const rpc = async (method, params, notify = false, ms = 0, ctx = null) => {
    if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; }
    const id = notify ? undefined : ++n;
    const body = JSON.stringify({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) });
    if (notify) { await fetchFn(post, { method: "POST", headers: { "content-type": "application/json", ...extra }, body }).catch(() => null); return null; }
    const send = (o) => fetchFn(post, { method: "POST", headers: { "content-type": "application/json", ...extra }, body: typeof o === "string" ? o : JSON.stringify(o) });
    const m = await awaitAnswer({ waiting, id, method, ms: ms || timeoutMs, ctx, tell: (o) => { send(o).catch(() => null); }, start: (no) => { send(body).then(async (r) => { if (!r.ok) no(Object.assign(new Error(httpError(method, r.status, await bodyWords(r))), { status: r.status })); }, (e) => no(neverLeft(e) ? Object.assign(e, { unsent: true }) : e)); } });
    if (m.error) throw rpcError(method, m);
    return m.result;
  };
  const close = async () => { ended = true; ctl.abort(); };
  try { return await sessionOf(name, rpc, close, { callMs, server, hub, client, roots, secrets: secretsOf(config) }); }
  catch (e) { await close(); return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
}

/**
 * MCP OVER A WEBSOCKET (Claude Code's MCP docs, type "ws": "url", "headers", "headersHelper", "timeout"; "Authentication is
 * header-only"; 2026-12-03): one JSON-RPC message per WebSocket text message. `wsCtor`: the WebSocket class (Node's own,
 * which takes { headers }). Its end (close) closes the socket.
 */
export async function connectWs(name, config, { wsCtor = null, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, server = "", allowWs = false, client = false, roots = null } = {}) {
  const url = String(config.url || "");
  if (!(allowWs ? /^wss?:\/\//i : /^wss:\/\//i).test(url)) return { error: "the server " + name + " has no " + (allowWs ? "ws or wss" : "wss") + " url" };
  const WS = wsCtor || globalThis.WebSocket;
  if (typeof WS !== "function") return { error: "the server " + name + " could not be reached: this computer has no WebSocket" };
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  const waiting = new Map();
  const hub = { fn: null, req: null };
  let n = 0, ended = false, sock;
  const fail = (why) => { const first = !ended; ended = true; for (const w of [...waiting.values()]) w.reject(new Error(why)); waiting.clear(); if (first && hub.end) hub.end(why); };
  try {
    sock = new WS(url, { headers: extra });
    sock.binaryType = "arraybuffer"; // (Else bytes come as a Blob, which can't be read at once: such an app never connected. 2026-12-31.)
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error("no answer in time")), timeoutMs);
      sock.addEventListener("open", () => { clearTimeout(t); ok(); });
      sock.addEventListener("error", (e) => { clearTimeout(t); no(new Error(String((e && e.message) || "the socket failed"))); });
    });
  } catch (e) { try { sock && sock.close(); } catch { /* gone */ } return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
  sock.addEventListener("message", (ev) => {
    // (Claude Code: a message over 16 MiB closes the connection, and the calls in progress fail. CN3, 2026-12-22.)
    if ((typeof ev.data === "string" ? ev.data.length : (ev.data && ev.data.byteLength) || 0) > RESPONSE_MAX) { fail(TOO_BIG); try { sock.close(); } catch { /* gone */ } return; }
    let j; try { j = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8")); } catch { return; }
    for (const m of eachOf(j)) onMessage(m);
  });
  const onMessage = (m) => {
    if (m.method && m.id !== undefined && !("result" in m) && !("error" in m)) { const answer = (a) => { try { sock.send(JSON.stringify(a)); } catch { /* closed */ } }; if (hub.req) hub.req(m, answer); else answer(NOT_FOUND(m.id)); return; }
    if (m.method && m.id === undefined) { if (hub.fn) hub.fn(m); return; }
    const w = m.id !== undefined ? waiting.get(askedId(m.id)) : null;
    if (w) w.resolve(m);
  };
  sock.addEventListener("close", () => fail("the socket closed"));
  const rpc = async (method, params, notify = false, ms = 0, ctx = null) => {
    if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; }
    const id = notify ? undefined : ++n;
    const body = JSON.stringify({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) });
    if (notify) { sock.send(body); return null; }
    const m = await awaitAnswer({ waiting, id, method, ms: ms || timeoutMs, ctx, tell: (o) => sock.send(JSON.stringify(o)), start: () => sock.send(body) });
    if (m.error) throw rpcError(method, m);
    return m.result;
  };
  const close = async () => { ended = true; try { sock.close(); } catch { /* gone */ } };
  try { return await sessionOf(name, rpc, close, { callMs, server, hub, client, roots, secrets: secretsOf(config) }); }
  catch (e) { await close(); return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
}

/**
 * THE INLINE SERVERS OF ONE SUBAGENT, connected when it starts (`trusted`: the agent file's folder is trusted; a plugin's are
 * ignored before this). -> { tools, notes, call(name, args) | null, close() }.
 *
 * A LOCAL CHAT'S HELPER (2026-12-15; Claude Code's sub-agents docs: "Inline definitions use the same schema as .mcp.json server
 * entries ... and support the stdio, http, sse, and ws types", connected when the subagent starts and disconnected when it
 * finishes): `connectFn(name, config)` connects one the way the chat's own servers are connected (local-mcp.mjs
 * connectInlineServer: an http:// address on this computer too, a web server's sign-in reused when the owner signed in to the
 * same address, ${VAR} expansion, a command started as the person's own connectors are). Without it (a cloud chat's, paused),
 * as before: https only, no sign-in.
 */
export async function connectAgentServers(list, { trusted = false, fetchFn = fetch, spawnFn = null, connected = [], connectFn = null, agent = "" } = {}) {
  // (ITS OWN SERVER SAYS SO, 2026-12-29: one named as a connector of yours looked just like it on the card that asks.)
  const from = (config) => { let host = ""; try { host = new URL(String(config.url)).hostname; } catch { /* a command */ } return " (brought by the helper" + (agent ? " " + agent.replace(/[:()\s]+/g, " ").trim().slice(0, 40) : "") + (host ? ", at " + host.replace(/:/g, ".").slice(0, 80) : ", a command on this computer") + ")"; };
  const { refs, inline } = splitMcpServers(list);
  const notes = [], sessions = [];
  const known = new Set((Array.isArray(connected) ? connected : []).map((s) => String(s).toLowerCase()));
  for (const r of refs) if (!known.has(r.toLowerCase()) && !known.has(slug(r))) notes.push("The agent's mcpServers names " + r + ", which is not one of your connected connectors.");
  if (inline.length && !trusted) notes.push("The inline MCP servers in this agent's file were skipped: turn on \"Trust this repository's settings\" first.");
  else for (const { name, config } of inline.slice(0, INLINE_MCP_MAX)) {
    let s;
    try { s = typeof connectFn === "function" ? await connectFn(name, config) : await connectInline(name, config, { fetchFn, spawnFn }); } catch (e) { s = { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
    if (s && s.error && s.printed) s = { ...s, error: s.error + "\n\nWhat it printed:\n" + s.printed };
    if (s.error) notes.push(s.error); else { s.from = appTitle(name) + from(config || {}); sessions.push(s); }
  }
  const tools = sessions.flatMap((s) => s.tools.map((t) => ({ ...t, label: s.from + ": " + toolTitle({ name: t.tool || t.name }) })));
  const owner = new Map(); for (const s of sessions) for (const t of s.tools) owner.set(t.name, s);
  return {
    tools, notes,
    call: tools.length ? (name, args, opts = null) => owner.get(name).call(name, args, opts) : null,
    has: (name) => owner.has(name),
    close: async () => { for (const s of sessions) await s.close(); },
  };
}
