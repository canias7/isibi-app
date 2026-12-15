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

// (WHEN IT FAILS, 2026-12-15, coder-mcperr.mjs: the server's own words, credentials hidden, Claude Code's first and last 5,000
// characters; a command connector's error output kept; a tool name over Grok's 64 characters left out, never cut.)
import { errText, redact, secretsOf, bodyWords, httpError, stderrTail, TOOL_NAME_MAX, longNameWhy } from "./coder-mcperr.mjs";

export const INLINE_MCP_MAX = 5, INLINE_TOOLS_MAX = 100, INLINE_TIMEOUT_MS = 30_000;
const VERSION = "2025-06-18";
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

/** A JSON-RPC answer from a streamable HTTP response (JSON, or an event stream: the message with this id). */
// (A server's own notices in the stream, list_changed among them, go to `onNote`. 2026-12-09.)
async function answerOf(res, id, onNote = null) {
  const type = String(res.headers.get("content-type") || "");
  const text = await res.text();
  if (type.includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
      if (!data) continue;
      let m; try { m = JSON.parse(data); } catch { continue; }
      if (m && m.method && m.id === undefined) { if (onNote) onNote(m); continue; }
      if (m && m.id === id) return m;
    }
    return null;
  }
  try { return JSON.parse(text); } catch { return null; }
}

/** One server's session: { tools, call(tool, args), close() } | { error }. */
// (A LOCAL CHAT'S SERVERS, local-mcp.mjs, 2026-12-02: `allowHttp`, an http:// address too, as a server on the person's own
// computer is; `callMs`, a tool call's own time limit (the server's `timeout`, MCP_TOOL_TIMEOUT); `stop`, how a stdio
// server is ended; `server`, the tools' server part as given; type "sse", MCP's older HTTP+SSE transport: connectSse.)
export async function connectInline(name, config, { fetchFn = fetch, spawnFn = null, timeoutMs = INLINE_TIMEOUT_MS, allowHttp = false, callMs = 0, stop = null, server = "", wsCtor = null } = {}) {
  const type = String(config.type || (config.command ? "stdio" : "http")).toLowerCase();
  if (type === "stdio" || config.command) return connectStdio(name, config, { spawnFn, timeoutMs, callMs, stop, server });
  if (type === "ws") return connectWs(name, config, { wsCtor, timeoutMs, callMs, server, allowWs: allowHttp });
  const url = String(config.url || "");
  if (!(allowHttp ? /^https?:\/\//i : /^https:\/\//i).test(url)) return { error: "the server " + name + " has no " + (allowHttp ? "http or https" : "https") + " url" };
  if (type === "sse") return connectSse(name, config, { fetchFn, timeoutMs, callMs, server });
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  let session = "", n = 0;
  const hub = { fn: null };
  const rpc = async (method, params, notify = false, ms = 0) => {
    const id = notify ? undefined : ++n;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms || timeoutMs);
    try {
      let res;
      try { res = await fetchFn(url, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": VERSION, ...(session ? { "mcp-session-id": session } : {}), ...extra }, body: JSON.stringify({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) }) }); }
      catch (e) { const why = String((e && e.message) || e) + " " + String((e && e.cause && (e.cause.code || e.cause.message)) || ""); if (/ECONNREFUSED/.test(why)) { const x = new Error("fetch failed: ECONNREFUSED"); x.unsent = true; throw x; } throw e; }
      const sid = res.headers.get("mcp-session-id"); if (sid) session = sid;
      if (notify) return null;
      if (!res.ok) { const x = new Error(httpError(method, res.status, await bodyWords(res))); if (res.status === 404) x.unsent = true; throw x; }
      const m = await answerOf(res, id, (x) => hub.fn && hub.fn(x));
      if (!m) throw new Error(method + " got no answer");
      if (m.error) throw new Error(String(m.error.message || "error"));
      return m.result;
    } finally { clearTimeout(t); }
  };
  try { return await sessionOf(name, rpc, async () => { if (!session) return; try { await fetchFn(url, { method: "DELETE", headers: { "mcp-session-id": session, ...extra } }); } catch { /* gone */ } }, { callMs, server, hub, secrets: secretsOf(config) }); }
  catch (e) { return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
}

const LOST = /has ended|stream ended|socket closed|fetch failed|ECONNREFUSED|ECONNRESET|got HTTP 404/i;
/** initialize, tools/list (every page), and the tools as Coder's: { tools, call, close } (throws when the server fails). */
export const PROMPTS_MAX = 50, PIC_B64_MAX = 7_000_000, PICS_MAX = 5;
/**
 * A TOOL'S ANSWER AS CODER USES IT (Claude Code's MCP docs, "MCP output": pictures are shown in the conversation, and
 * structuredContent and resource links are handled; a local chat's servers, 2026-12-09, as the account's connectors already
 * were): { text, isError, images?: [{ type, data }], structuredContent?, content }. PNG, JPEG, GIF and WebP pictures are kept
 * (Claude Code's "Images in tool results", 2026-12-15: coder-agent.mjs saves each original to a file and shows Grok a copy it
 * takes, a GIF's first frame as a PNG); other kinds are named. structuredContent is the text when there is none, and added after it when it says more.
 */
export function contentOf(r) {
  const parts = [], images = [];
  const blocks = r && Array.isArray(r.content) ? r.content : [];
  for (const p of blocks) {
    if (!p || typeof p !== "object") continue;
    if (p.type === "text") parts.push(String(p.text ?? ""));
    else if (p.type === "image" && typeof p.data === "string") {
      const ok = /^image\/(png|jpeg|gif|webp)$/.test(String(p.mimeType || "")) && p.data.length <= PIC_B64_MAX && /^[A-Za-z0-9+/=\s]+$/.test(p.data.slice(0, 200)) && images.length < PICS_MAX;
      if (ok) { images.push({ type: p.mimeType, data: p.data.replace(/\s+/g, "") }); parts.push("[picture " + images.length + ", shown to you]"); }
      else parts.push("[a picture (" + String(p.mimeType || "unknown type").slice(0, 40) + ") not shown]");
    }
    else if (p.type === "resource" && p.resource) parts.push(typeof p.resource.text === "string" ? p.resource.text : "[a file: " + String(p.resource.uri || "") + "]");
    else if (p.type === "resource_link") parts.push("[a link: " + String(p.uri || "") + (p.name ? " (" + String(p.name).slice(0, 100) + ")" : "") + "]");
    else parts.push("[" + String(p.type || "something") + " not shown]");
  }
  const sc = r && r.structuredContent && typeof r.structuredContent === "object" ? r.structuredContent : null;
  let text = parts.join("\n");
  if (sc) {
    let j = ""; try { j = JSON.stringify(sc); } catch { j = ""; }
    if (!text) text = j;
    else if (j && !text.includes(j) && (() => { try { return JSON.stringify(JSON.parse(text)) !== j; } catch { return true; } })()) text += "\n\nStructured content:\n" + j;
  }
  return { text: text || "(no output)", isError: !!(r && r.isError), ...(images.length ? { images } : {}), ...(sc ? { structuredContent: sc } : {}), ...(blocks.length ? { content: blocks } : {}) };
}

/** A prompt's messages as one text (prompts/get). */
export const promptText = (r) => (r && Array.isArray(r.messages) ? r.messages : []).map((m) => m && m.content && m.content.type === "text" ? String(m.content.text || "") : m && m.content && m.content.type === "resource" && m.content.resource ? String(m.content.resource.text || "") : "").filter(Boolean).join("\n\n");

const LIST_CHANGED = { "notifications/tools/list_changed": "tools", "notifications/prompts/list_changed": "prompts", "notifications/resources/list_changed": "resources" };
async function listAll(rpc, method, key, max) {
  const out = [];
  let cursor;
  for (let p = 0; p < 10 && out.length < max; p++) {
    const r = await rpc(method, cursor ? { cursor } : {});
    for (const t of (r && Array.isArray(r[key]) ? r[key] : [])) if (t && typeof t.name === "string") out.push(t);
    cursor = r && r.nextCursor; if (!cursor) break;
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
  return "";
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
async function sessionOf(name, rpc, close, { callMs = 0, server: given = "", hub = null, secrets = [] } = {}) {
  const init = await rpc("initialize", { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: "gofarther-coder", version: "1" } });
  await rpc("notifications/initialized", null, true).catch(() => null);
  const caps = (init && init.capabilities && typeof init.capabilities === "object") ? init.capabilities : {};
  const server = given || slug(name);
  const defOf = (t) => ({
    name: fullToolName(server, t.name), tool: t.name, server, label: name + ": " + t.name,
    description: String(t.description || t.name), readOnly: !!(t.annotations && t.annotations.readOnlyHint === true),
    idempotent: !!(t.annotations && t.annotations.idempotentHint === true),
    ...(t._meta && typeof t._meta === "object" && t._meta["anthropic/alwaysLoad"] === true ? { alwaysLoad: true } : {}),
    parameters: t.inputSchema && typeof t.inputSchema === "object" && t.inputSchema.type === "object" ? t.inputSchema : { type: "object", properties: {} },
  });
  // A TOOL WHOSE SCHEMA THE MODEL'S API WOULD REFUSE IS LEFT OUT, AND SAID WHY (batch 8 TS3, 2026-12-09; the reference app's
  // changelog: such a tool is left out and the model and /mcp are told why): an inputSchema that is there but is not a JSON
  // object schema (an array, a string, or a "type" other than "object"). A tool with no schema at all keeps the empty one.
  const skipped = [];
  // (And a tool whose full name is over Grok's 64 characters, 2026-12-15: left out and said why, never cut, coder-mcperr.mjs.)
  const keep = (list) => list.filter((t) => { const full = fullToolName(server, t.name); const why = badToolSchema(t) || (full.length > TOOL_NAME_MAX ? longNameWhy(full) : ""); if (why) { if (skipped.length < 50) skipped.push({ tool: String(t.name).slice(0, 100), why }); return false; } return true; });
  const promptOf = (x) => ({ name: String(x.name).slice(0, 100), description: String(x.description || "").slice(0, 500), arguments: (Array.isArray(x.arguments) ? x.arguments : []).filter((a) => a && typeof a.name === "string").slice(0, 10).map((a) => ({ name: a.name.slice(0, 64), required: a.required === true })) });
  // A SERVER THAT CONNECTS BUT WHOSE tools/list FAILS (batch 8 M2, 2026-12-09; the reference app's "connected · tools fetch
  // failed"): it stays connected, with no tools, and `toolsFailed` says why.
  let toolsFailed = "", tools = [];
  try { tools = keep(await discover(() => listAll(rpc, "tools/list", "tools", INLINE_TOOLS_MAX))); } catch (e) { toolsFailed = errText((e && e.message) || e, secrets) || "tools/list failed"; }
  const defs = tools.map(defOf).filter((d) => /^mcp__[a-z0-9_-]{1,59}$/i.test(d.name));
  const prompts = caps.prompts ? (await discover(() => listAll(rpc, "prompts/list", "prompts", PROMPTS_MAX)).catch(() => [])).map(promptOf) : [];
  const me = {
    tools: defs,
    prompts,
    onChange: null,
    changed: 0,
    call: async (toolName, args) => {
      const d = defs.find((x) => x.name === toolName);
      if (!d) return { text: "error: no such tool", isError: true };
      try {
        const r = await rpc("tools/call", { name: d.tool, arguments: args || {} }, false, callMs);
        return contentOf(r);
      } catch (e) {
        const why = String((e && e.message) || e);
        // (`unsent`: the call never reached the server, so sending it again cannot run it twice. 2026-12-09.)
        return { text: "error: " + errText(why, secrets), isError: true, ...(LOST.test(why) ? { lost: true } : {}), ...(e && e.unsent ? { unsent: true } : {}) };
      }
    },
    prompt: async (pname, args) => promptText(await rpc("prompts/get", { name: pname, arguments: args || {} })),
    /** The list again ("tools" or "prompts"), the same arrays changed in place. */
    refresh: async (kind) => {
      if (kind === "tools") { skipped.length = 0; const t = keep(await discover(() => listAll(rpc, "tools/list", "tools", INLINE_TOOLS_MAX))).map(defOf).filter((d) => /^mcp__[a-z0-9_-]{1,59}$/i.test(d.name)); defs.splice(0, defs.length, ...t); me.count = t.length; }
      else if (kind === "prompts") { const p = (await listAll(rpc, "prompts/list", "prompts", PROMPTS_MAX)).map(promptOf); prompts.splice(0, prompts.length, ...p); }
      else return;
      me.changed++;
      if (typeof me.onChange === "function") { try { me.onChange(kind); } catch { /* the owner's */ } }
    },
    close,
    instructions: init && typeof init.instructions === "string" ? init.instructions : "",
    count: tools.length,
    toolsFailed,
    skipped,
  };
  if (hub) hub.fn = (m) => { const kind = LIST_CHANGED[m && m.method]; if (kind && kind !== "resources") me.refresh(kind).catch(() => null); else if (kind === "resources") { me.changed++; if (typeof me.onChange === "function") { try { me.onChange(kind); } catch { /* the owner's */ } } } };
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
export async function connectStdio(name, config, { spawnFn = null, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, stop = null, server = "" } = {}) {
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
  const hub = { fn: null };
  let n = 0, buf = "", ended = false;
  const fail = (why) => { ended = true; for (const [, w] of waiting) w.reject(new Error(why)); waiting.clear(); };
  const send = (m) => { if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; } p.stdin.write(JSON.stringify(m) + "\n"); };
  p.stdout.setEncoding && p.stdout.setEncoding("utf8");
  p.stdout.on("data", (d) => {
    buf += String(d);
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (!m || typeof m !== "object") continue;
      if (m.method && m.id !== undefined) { try { send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }); } catch { /* ended */ } continue; }
      if (m.method) { if (hub.fn) hub.fn(m); continue; }
      const w = m.id !== undefined ? waiting.get(m.id) : null;
      if (w) { waiting.delete(m.id); w.resolve(m); }
    }
    if (buf.length > 4_000_000) buf = "";
  });
  // (Its exit code said: 127 or 9009 is a shell's or cmd.exe's "no such program", local-tools.mjs notFound. 2026-12-14.)
  p.on && p.on("exit", (code) => fail("the server exited" + (Number.isInteger(code) ? " with code " + code : "")));
  p.on && p.on("error", (e) => fail(String((e && e.message) || e)));
  p.stdin.on && p.stdin.on("error", () => {});
  const rpc = async (method, params, notify = false, ms = 0) => {
    if (notify) { send({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }); return null; }
    const id = ++n;
    const m = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { waiting.delete(id); reject(new Error(method + " got no answer")); }, ms || timeoutMs);
      waiting.set(id, { resolve: (x) => { clearTimeout(t); resolve(x); }, reject: (e) => { clearTimeout(t); reject(e); } });
      try { send({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }); } catch (e) { clearTimeout(t); waiting.delete(id); reject(e); }
    });
    if (m.error) throw new Error(String(m.error.message || "error"));
    return m.result;
  };
  const close = async () => {
    if (ended && p.exitCode !== null) return;
    if (typeof stop === "function") { try { await stop(p); } catch { /* gone */ } fail("closed"); return; }
    try { p.stdin.end(); } catch { /* closed */ }
    const kill = (sig) => { try { if (p.pid) process.kill(-p.pid, sig); } catch { try { p.kill(sig); } catch { /* gone */ } } };
    kill("SIGTERM");
    setTimeout(() => { if (p.exitCode === null && p.signalCode === null) kill("SIGKILL"); }, 2000).unref?.();
    fail("closed");
  };
  try { const me = await sessionOf(name, rpc, close, { callMs, server, hub, secrets }); me.stderrText = () => tail.text(); return me; }
  catch (e) {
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
export async function connectSse(name, config, { fetchFn = fetch, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, server = "" } = {}) {
  const url = String(config.url || "");
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  const ctl = new AbortController();
  const waiting = new Map();
  const hub = { fn: null };
  let n = 0, post = "", gotEndpoint = null, ended = false;
  const endpoint = new Promise((ok, no) => { gotEndpoint = { ok, no }; });
  endpoint.catch(() => {});
  const fail = (why) => { ended = true; gotEndpoint.no(new Error(why)); for (const [, w] of waiting) w.reject(new Error(why)); waiting.clear(); };
  const t0 = setTimeout(() => fail("no endpoint event"), timeoutMs);
  try {
    const res = await fetchFn(url, { method: "GET", signal: ctl.signal, headers: { accept: "text/event-stream", ...extra } });
    if (!res.ok || !res.body) { clearTimeout(t0); return { error: "the server " + name + " could not be reached: " + errText(httpError("GET", res.status, res.ok ? "" : await bodyWords(res)), secretsOf(config)) }; }
    (async () => {
      const dec = new TextDecoder(); let buf = "";
      try {
        for await (const chunk of res.body) {
          buf += typeof chunk === "string" ? chunk : dec.decode(chunk, { stream: true });
          let m0;
          while ((m0 = /\r?\n\r?\n/.exec(buf))) {
            const block = buf.slice(0, m0.index); buf = buf.slice(m0.index + m0[0].length);
            const lines = block.split(/\r?\n/);
            const ev = (lines.find((l) => l.startsWith("event:")) || "event: message").slice(6).trim();
            const data = lines.filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
            if (ev === "endpoint") { try { post = new URL(data, url).href; gotEndpoint.ok(post); } catch { fail("a bad endpoint"); } continue; }
            let m; try { m = JSON.parse(data); } catch { continue; }
            if (m && m.method && m.id === undefined) { if (hub.fn) hub.fn(m); continue; }
            const w = m && m.id !== undefined ? waiting.get(m.id) : null;
            if (w) { waiting.delete(m.id); w.resolve(m); }
          }
        }
        fail("the server's stream ended");
      } catch { fail("the server's stream ended"); }
    })();
    await endpoint;
    clearTimeout(t0);
  } catch (e) { clearTimeout(t0); ctl.abort(); return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
  const rpc = async (method, params, notify = false, ms = 0) => {
    if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; }
    const id = notify ? undefined : ++n;
    const body = JSON.stringify({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) });
    if (notify) { await fetchFn(post, { method: "POST", headers: { "content-type": "application/json", ...extra }, body }).catch(() => null); return null; }
    const m = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { waiting.delete(id); reject(new Error(method + " got no answer")); }, ms || timeoutMs);
      waiting.set(id, { resolve: (x) => { clearTimeout(t); resolve(x); }, reject: (e) => { clearTimeout(t); reject(e); } });
      fetchFn(post, { method: "POST", headers: { "content-type": "application/json", ...extra }, body }).then(async (r) => { if (!r.ok) { waiting.delete(id); clearTimeout(t); reject(new Error(httpError(method, r.status, await bodyWords(r)))); } }, (e) => { waiting.delete(id); clearTimeout(t); reject(e); });
    });
    if (m.error) throw new Error(String(m.error.message || "error"));
    return m.result;
  };
  const close = async () => { ended = true; ctl.abort(); };
  try { return await sessionOf(name, rpc, close, { callMs, server, hub, secrets: secretsOf(config) }); }
  catch (e) { await close(); return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
}

/**
 * MCP OVER A WEBSOCKET (Claude Code's MCP docs, type "ws": "url", "headers", "headersHelper", "timeout"; "Authentication is
 * header-only"; 2026-12-03): one JSON-RPC message per WebSocket text message. `wsCtor`: the WebSocket class (Node's own,
 * which takes { headers }). Its end (close) closes the socket.
 */
export async function connectWs(name, config, { wsCtor = null, timeoutMs = INLINE_TIMEOUT_MS, callMs = 0, server = "", allowWs = false } = {}) {
  const url = String(config.url || "");
  if (!(allowWs ? /^wss?:\/\//i : /^wss:\/\//i).test(url)) return { error: "the server " + name + " has no " + (allowWs ? "ws or wss" : "wss") + " url" };
  const WS = wsCtor || globalThis.WebSocket;
  if (typeof WS !== "function") return { error: "the server " + name + " could not be reached: this computer has no WebSocket" };
  const extra = config.headers && typeof config.headers === "object" ? Object.fromEntries(Object.entries(config.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,60}$/.test(k) && typeof v === "string")) : {};
  const waiting = new Map();
  const hub = { fn: null };
  let n = 0, ended = false, sock;
  const fail = (why) => { ended = true; for (const [, w] of waiting) w.reject(new Error(why)); waiting.clear(); };
  try {
    sock = new WS(url, { headers: extra });
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error("no answer in time")), timeoutMs);
      sock.addEventListener("open", () => { clearTimeout(t); ok(); });
      sock.addEventListener("error", (e) => { clearTimeout(t); no(new Error(String((e && e.message) || "the socket failed"))); });
    });
  } catch (e) { try { sock && sock.close(); } catch { /* gone */ } return { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
  sock.addEventListener("message", (ev) => {
    let m; try { m = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8")); } catch { return; }
    if (m && m.method && m.id !== undefined && !("result" in m) && !("error" in m)) { try { sock.send(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } })); } catch { /* closed */ } return; }
    if (m && m.method && m.id === undefined) { if (hub.fn) hub.fn(m); return; }
    const w = m && m.id !== undefined ? waiting.get(m.id) : null;
    if (w) { waiting.delete(m.id); w.resolve(m); }
  });
  sock.addEventListener("close", () => fail("the socket closed"));
  const rpc = async (method, params, notify = false, ms = 0) => {
    if (ended) { const x = new Error("the server has ended"); x.unsent = true; throw x; }
    const id = notify ? undefined : ++n;
    const body = JSON.stringify({ jsonrpc: "2.0", method, ...(params ? { params } : {}), ...(notify ? {} : { id }) });
    if (notify) { sock.send(body); return null; }
    const m = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { waiting.delete(id); reject(new Error(method + " got no answer")); }, ms || timeoutMs);
      waiting.set(id, { resolve: (x) => { clearTimeout(t); resolve(x); }, reject: (e) => { clearTimeout(t); reject(e); } });
      try { sock.send(body); } catch (e) { waiting.delete(id); clearTimeout(t); reject(e); }
    });
    if (m.error) throw new Error(String(m.error.message || "error"));
    return m.result;
  };
  const close = async () => { ended = true; try { sock.close(); } catch { /* gone */ } };
  try { return await sessionOf(name, rpc, close, { callMs, server, hub, secrets: secretsOf(config) }); }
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
export async function connectAgentServers(list, { trusted = false, fetchFn = fetch, spawnFn = null, connected = [], connectFn = null } = {}) {
  const { refs, inline } = splitMcpServers(list);
  const notes = [], sessions = [];
  const known = new Set((Array.isArray(connected) ? connected : []).map((s) => String(s).toLowerCase()));
  for (const r of refs) if (!known.has(r.toLowerCase()) && !known.has(slug(r))) notes.push("The agent's mcpServers names " + r + ", which is not one of your connected connectors.");
  if (inline.length && !trusted) notes.push("The inline MCP servers in this agent's file were skipped: turn on \"Trust this repository's settings\" first.");
  else for (const { name, config } of inline.slice(0, INLINE_MCP_MAX)) {
    let s;
    try { s = typeof connectFn === "function" ? await connectFn(name, config) : await connectInline(name, config, { fetchFn, spawnFn }); } catch (e) { s = { error: "the server " + name + " could not be reached: " + errText((e && e.message) || e, secretsOf(config)) }; }
    if (s && s.error && s.printed) s = { ...s, error: s.error + "\n\nWhat it printed:\n" + s.printed };
    if (s.error) notes.push(s.error); else sessions.push(s);
  }
  const tools = sessions.flatMap((s) => s.tools);
  const owner = new Map(); for (const s of sessions) for (const t of s.tools) owner.set(t.name, s);
  return {
    tools, notes,
    call: tools.length ? (name, args) => owner.get(name).call(name, args) : null,
    has: (name) => owner.has(name),
    close: async () => { for (const s of sessions) await s.close(); },
  };
}
