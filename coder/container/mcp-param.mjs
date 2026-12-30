// A TOOL CALL'S OWN HEADERS (MCP 2026-07-28 over HTTP): a value as a header says it, and the parameters a tool marks `x-mcp-header`, which
// a call sends as Mcp-Param-<name> beside its body; a server refuses the call without them. One module for the account's connectors
// (src/coder-mcp-era.mjs) and this computer's (coder-agentmcp.mjs).

const SENTINEL_START = "=?base64?", SENTINEL_END = "?=";
/** Whether a header value must go in Base64 (its fu): empty, the sentinel's own shape, spaces at an end, or not tab or 0x20-0x7E. */
function needsBase64(s) {
  if (s.length === 0) return true;
  if (s.startsWith(SENTINEL_START) && s.endsWith(SENTINEL_END)) return true;
  if (s !== s.trim()) return true;
  for (let i = 0; i < s.length; i++) { const c = s.codePointAt(i); if (c === 9 || (c >= 32 && c <= 126)) continue; return true; }
  return false;
}
const base64Utf8 = (s) => { let r = ""; for (const b of new TextEncoder().encode(s)) r += String.fromCodePoint(b); return btoa(r); };
/** A header value as the newer revision sends one (its Ma): as it is, or "=?base64?<its UTF-8 in Base64>?=". */
export const headerValue = (s) => (needsBase64(String(s)) ? SENTINEL_START + base64Utf8(String(s)) + SENTINEL_END : String(s));

const TOKEN_CHARS = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HEADER_TYPES = new Set(["string", "integer", "boolean", "number"]);
const BELOW = ["items", "prefixItems", "contains", "additionalProperties", "unevaluatedProperties", "unevaluatedItems", "propertyNames", "patternProperties", "dependentSchemas", "oneOf", "anyOf", "allOf", "not", "if", "then", "else", "$defs", "definitions"];
const MAPS = new Set(["patternProperties", "dependentSchemas", "$defs", "definitions"]);
const pathText = (p) => (p.length === 0 ? "<root>" : p.join("."));
/**
 * A TOOL'S `x-mcp-header` PROPERTIES (its An): `{ valid: true, declarations: [{ path, headerName, type }] }`, or
 * `{ valid: false, reason }` in its words (an annotation not reached by `properties` alone, not a token, not on a primitive,
 * or the same name twice). On a 2026-07-28 connection a tool with an invalid one is left out of the list.
 */
export function xMcpHeaders(schema) {
  const decls = [], names = new Map();
  const walk = (n, path, reachable) => {
    if (n === null || typeof n !== "object") return undefined;
    if ("x-mcp-header" in n) {
      if (!reachable || path.length === 0) return pathText(path) + ": x-mcp-header is only permitted on properties statically reachable via a chain of 'properties' keys (not under items, additionalProperties, oneOf/anyOf/allOf/not, if/then/else, or $ref)";
      const name = n["x-mcp-header"];
      if (typeof name !== "string" || name.length === 0) return pathText(path) + ": x-mcp-header MUST be a non-empty string";
      if (!TOKEN_CHARS.test(name)) return pathText(path) + ": x-mcp-header '" + name + "' is not a valid RFC 9110 token (no spaces, control characters or HTTP delimiters)";
      const type = typeof n.type === "string" ? n.type : undefined;
      if (type === undefined || !HEADER_TYPES.has(type)) return pathText(path) + ": x-mcp-header is only permitted on primitive-typed properties (string, integer, boolean); got " + (type ?? "<none>");
      const low = name.toLowerCase(), was = names.get(low);
      if (was !== undefined) return "x-mcp-header '" + name + "' is not case-insensitively unique (also declared as '" + was + "')";
      names.set(low, name);
      decls.push({ path, headerName: name, type });
    }
    if (n.properties !== null && typeof n.properties === "object") for (const [k, v] of Object.entries(n.properties)) { const e = walk(v, [...path, k], reachable); if (e !== undefined) return e; }
    for (const kw of BELOW) {
      const v = n[kw];
      if (v === undefined) continue;
      const list = Array.isArray(v) ? v : v !== null && typeof v === "object" && MAPS.has(kw) ? Object.values(v) : [v];
      for (const x of list) { const e = walk(x, [...path, "<" + kw + ">"], false); if (e !== undefined) return e; }
    }
    return undefined;
  };
  const why = walk(schema, [], true);
  return why === undefined ? { valid: true, declarations: decls } : { valid: false, reason: why };
}
/** A value as a header's text (its pu): a string, true or false, a finite number (a safe one when whole); else none. */
function paramText(v) {
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") { if (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))) return undefined; return String(v); }
  return undefined;
}
/** A tool call's Mcp-Param-<name> headers from its arguments (its rc): one for each declaration whose value is there. */
export function paramHeaders(decls, args) {
  const out = {};
  for (const d of Array.isArray(decls) ? decls : []) {
    if (!d || !Array.isArray(d.path) || typeof d.headerName !== "string") continue;
    let v = args;
    for (const k of d.path) { if (v === null || typeof v !== "object") { v = undefined; break; } v = v[k]; }
    if (v === undefined || v === null) continue;
    const t = paramText(v);
    if (t !== undefined) out["Mcp-Param-" + d.headerName] = headerValue(t);
  }
  return out;
}
