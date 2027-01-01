// MCP SERVERS INSIDE THE WORKER (2026-12-31), for services that have none everybody can use (own-connectors.mjs). To the connector code each is a server
// like any other, so permissions, ask cards, limits, teams, schedules and pages need nothing of their own; only its requests are answered here, not sent
// (coder-mcp.mjs httpSession). A Worker asking its own address would go out and in again, and that address would have to be open to everybody.
//
// WHOSE SIGN-IN: a request brings the sign-in of the one account it is for, in its Authorization header as to any server, and the tools work with that
// and nothing else. Nothing is kept between requests, and no route leads here from outside.
//
// A server: { title, version, instructions, tools, check(token, net), open(token, net) }. `check`: whether the sign-in works, asked before the tools are
// listed. `open`: what its tools run with. A tool: { name, title, description, input, read?, del?, run(open, args) } → words, or { text, content }.
// A tool's trouble is a Say, in plain words; a sign-in that was turned away a SignedOut, answered 401, so it is renewed once as for any connector.
import { ownOf } from "./own-connectors.mjs";
import { MICROSOFT } from "./ms365.mjs";
import { Say, SignedOut } from "./own-words.mjs";

// (By the last word of the connector's address.)
const SERVERS = new Map(Object.entries(MICROSOFT));
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

/** The server at this address as something to ask, or null when the address isn't one of ours: (init, { fetchFn }) → Response. */
export function ownServer(url) { const k = ownOf(url), s = k && SERVERS.get(k.url.split("/").pop()); return s ? (init, net) => answer(s, init || {}, net || {}) : null; }

const json = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...headers } });
const signIn = (status = 401) => json({ error: "sign in" }, status, { "www-authenticate": "Bearer error=\"invalid_token\"" });

export async function answer(server, { method = "GET", headers = {}, body = "", signal = null } = {}, { fetchFn = fetch } = {}) {
  if (method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  let m = null; try { m = JSON.parse(String(body)); } catch { m = null; }
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "not a request" } }, 400);
  if (m.id === undefined) return new Response(null, { status: 202 });
  const token = (/^Bearer\s+(\S+)$/i.exec(new Headers(headers).get("authorization") || "") || [])[1] || "";
  const ok = (result) => json({ jsonrpc: "2.0", id: m.id, result }), no = (code, message) => json({ jsonrpc: "2.0", id: m.id, error: { code, message } });
  if (!token) return signIn();
  const p = m.params && typeof m.params === "object" ? m.params : {}, net = { fetchFn, signal };
  if (m.method === "initialize") return ok({ protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: server.title, version: server.version }, instructions: server.instructions });
  if (m.method === "ping") return ok({});
  try {
    if (m.method === "tools/list") { await server.check(token, net); return ok({ tools: server.tools.map(toolOut) }); }
    if (m.method !== "tools/call") return no(-32601, "Method not found");
    const t = server.tools.find((x) => x.name === p.name);
    if (!t) return no(-32602, "Unknown tool: " + String(p.name || "").slice(0, 100));
    const args = p.arguments && typeof p.arguments === "object" && !Array.isArray(p.arguments) ? given(t.input, p.arguments) : {}, wrong = wrongIn(t.input, args);
    if (wrong) throw new Say("Not done: " + wrong + ".");
    const r = await t.run(server.open(token, net), args), out = typeof r === "string" ? { text: r } : r;
    return ok({ content: [{ type: "text", text: out.text }, ...(out.content || [])] });
  } catch (e) {
    // (A tool's own no with a 401 isn't always the sign-in's end: Microsoft says 401 too where a kind of account has no such thing, a personal one most
    // often. So the sign-in is asked about by itself; still good, it is that tool's trouble only, and nobody is asked to sign in again. 2027-01-01.)
    let why = e; if (e instanceof SignedOut && m.method === "tools/call") why = await server.check(token, net).then(() => new Say(server.title + " turned this down, although the sign-in works. This account may have nothing of that kind there, or it isn’t offered for this kind of account."), (x) => x);
    if (why instanceof SignedOut) return signIn();
    if (!(why instanceof Say) && !(signal && signal.aborted)) console.log("own server: " + server.title + ", " + String(p.name || m.method).slice(0, 60) + ": " + String((why && why.name) || "error"));
    const text = why instanceof Say ? why.message : "Something went wrong on Go Farther’s side, so it may not be done. Look before trying again.";
    return m.method === "tools/call" ? ok({ content: [{ type: "text", text }], isError: true }) : no(-32000, text);
  }
}
const toolOut = (t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: { type: "object", additionalProperties: false, ...t.input }, annotations: { title: t.title, readOnlyHint: !!t.read, ...(t.read ? {} : { destructiveHint: !!t.del }), openWorldHint: true } });

const kindOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v);
const fits = (want, v) => { const k = kindOf(v); return [].concat(want).some((w) => w === k || (w === "number" && k === "integer")); };
/** What a tool was given, without what is null there: many AIs write null for what they leave out, and to a tool that is the same as left out. (Cells aren't asked about: null is one that stays.) */
const given = (schema, v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => { const s = Object.hasOwn(schema.properties || {}, k) ? schema.properties[k] : {}, is = (y) => y && typeof y === "object" && !Array.isArray(y); return [k, s.type === "object" && s.properties && is(x) ? given(s, x) : Array.isArray(x) && s.items && s.items.properties ? x.map((y) => (is(y) ? given(s.items, y) : y)) : x]; }));
/** What is wrong with what a tool was given, by its own description of it, in words; "" when nothing is. A name it doesn't know is said, never left out. */
export function wrongIn(schema, v, at = "") {
  const here = (k) => (at ? at + "." : "") + k, props = schema.properties || {};
  for (const k of schema.required || []) if (v[k] === undefined || v[k] === null || v[k] === "") return "\"" + here(k) + "\" is missing";
  for (const [k, x] of Object.entries(v)) {
    const s = Object.hasOwn(props, k) ? props[k] : null;
    if (!s) return "there is no \"" + here(k) + "\" here, only " + Object.keys(props).map((n) => "\"" + n + "\"").join(", ");
    if (x === null || x === undefined) continue;
    if (s.type && !fits(s.type, x)) return "\"" + here(k) + "\" has to be " + [].concat(s.type).map((w) => ({ string: "text", integer: "a whole number", number: "a number", boolean: "true or false", array: "a list", object: "an object", null: "null" }[w])).join(" or ");
    if (s.enum && !s.enum.includes(x)) return "\"" + here(k) + "\" has to be one of " + s.enum.map((n) => "\"" + n + "\"").join(", ");
    if (typeof x === "string" && s.maxLength && x.length > s.maxLength) return "\"" + here(k) + "\" is too long: at most " + s.maxLength.toLocaleString("en-US") + " characters";
    if (typeof x === "number" && ((s.minimum !== undefined && x < s.minimum) || (s.maximum !== undefined && x > s.maximum))) return "\"" + here(k) + "\" has to be from " + s.minimum + " to " + s.maximum;
    if (Array.isArray(x)) {
      if (s.maxItems && x.length > s.maxItems) return "\"" + here(k) + "\" has too many: at most " + s.maxItems;
      if (s.minItems && x.length < s.minItems) return "\"" + here(k) + "\" is empty";
      for (const [i, y] of s.items ? x.entries() : []) { const n = here(k) + "[" + i + "]"; if (s.items.type && !fits(s.items.type, y)) return "\"" + n + "\" is not right: it has to be " + [].concat(s.items.type).join(" or "); if (s.items.enum && !s.items.enum.includes(y)) return "\"" + n + "\" has to be one of " + s.items.enum.map((w) => "\"" + w + "\"").join(", "); if (s.items.type === "object") { const w = wrongIn(s.items, y, n); if (w) return w; } }
    } else if (s.type === "object" && s.properties) { const w = wrongIn(s, x, here(k)); if (w) return w; }
  }
  return "";
}
