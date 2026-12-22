// CODER'S LSP TOOL, AS CLAUDE CODE'S COMPUTER (PLUGIN) VERSION (the owner, 2026-11-14: "start fixing and filling in gaps on
// those tools"; LSP stays and becomes Claude Code's plugin version, for Coder's two servers). Claude Code's own texts, inputs,
// results and errors (its 2.1.323 program, where its docs say nothing), with the servers its official typescript-lsp and
// pyright-lsp plugins start:
//   .ts .tsx .js .jsx .mts .cts .mjs .cjs  typescript-language-server --stdio
//   .py .pyi                               pyright-langserver --stdio
// A server runs for the whole chat, as Claude Code keeps one per language for its session: Coder's tool script runs once
// per call, so a small keeper (coder-lspd.mjs) holds the servers on the chat's machine. Coder's service starts it the first
// time a call needs a server, as the AI's own user inside the same sandbox and room as its commands, the way it starts a
// background command, and keeps it at each turn's end as it keeps those (server.mjs, LSP_KEEPERS): it ends when the chat's
// machine stops. The tool script talks to it over a socket in a folder only that user can open. What the servers report
// waits in the keeper, and Coder's loop takes it once per step, after whatever tool ran, and with the owner's next message
// (Claude Code's diagnostics attachment, 2026-11-14). Where no keeper runs, each lookup starts its server, asks, and stops it.
import { spawn, execFile } from "node:child_process";
import { shArg } from "./coder-own.mjs";
import { programToStart } from "./coder-winprog.mjs";
import { open, stat, lstat, mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { readFileSync, realpathSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { extname, relative, resolve, basename, join, isAbsolute } from "node:path";
import { kbSize } from "./coder-checks.mjs";
import { issuesText } from "./coder-zodtext.mjs";
import { pluginLspFor } from "./coder-lsp-plugins.mjs";

// ── WHAT GROK IS TOLD ───────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Claude Code 2.1.323's own description of its LSP tool, word for word (the owner, 2026-11-14), with its blank lines (2.1.325's
 * raw program: a blank line before "Supported operations:", "All operations require:", "The workspaceSymbol operation also
 * takes:" and "Note:"; a strings dump that drops blank lines had lost them).
 */
export const LSP_DESCRIPTION = `Interact with Language Server Protocol (LSP) servers to get code intelligence features.

Supported operations:
- goToDefinition: Find where a symbol is defined
- findReferences: Find all references to a symbol
- hover: Get hover information (documentation, type info) for a symbol
- documentSymbol: Get all symbols (functions, classes, variables) in a document
- workspaceSymbol: Search for symbols matching a query across the entire workspace
- goToImplementation: Find implementations of an interface or abstract method
- prepareCallHierarchy: Get call hierarchy item at a position (functions/methods)
- incomingCalls: Find all functions/methods that call the function at a position
- outgoingCalls: Find all functions/methods called by the function at a position

All operations require:
- filePath: The file to operate on
- line: The line number (1-based, as shown in editors)
- character: The character offset (1-based, as shown in editors)

The workspaceSymbol operation also takes:
- query: The symbol name or partial name to search for. Always provide it — most language servers return no results for an empty query.

Note: LSP servers must be configured for the file type. If no server is available, an error will be returned.`;
export const LSP_OPERATIONS = Object.freeze(["goToDefinition", "findReferences", "hover", "documentSymbol", "workspaceSymbol", "goToImplementation", "prepareCallHierarchy", "incomingCalls", "outgoingCalls"]);
/**
 * Its inputs and their descriptions, word for word; required as Claude Code's are, and nothing else taken (its input is a
 * strict object). (Claude Code's `line` and `character` are positive integers, `exclusiveMinimum: 0` in its schema: that
 * bound is checked by checkInput here, in Claude Code's words, and left out of what Grok's API compiles.)
 */
export const LSP_PROPERTIES = Object.freeze({
  operation: { type: "string", enum: [...LSP_OPERATIONS], description: "The LSP operation to perform" },
  filePath: { type: "string", description: "The absolute or relative path to the file" },
  line: { type: "integer", description: "The line number (1-based, as shown in editors)" },
  character: { type: "integer", description: "The character offset (1-based, as shown in editors)" },
  query: { type: "string", description: "The symbol name or partial name to search for (workspaceSymbol only). Most language servers return no results for an empty query, so always provide it when using workspaceSymbol." },
});
export const LSP_REQUIRED = Object.freeze(["operation", "filePath", "line", "character"]);

// ── THE SERVERS ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Claude Code's official typescript-lsp and pyright-lsp plugins' servers, as their marketplace entries give them. */
export const LSP_SERVERS = Object.freeze({
  typescript: { command: "typescript-language-server", args: ["--stdio"], extensionToLanguage: { ".ts": "typescript", ".tsx": "typescriptreact", ".js": "javascript", ".jsx": "javascriptreact", ".mts": "typescript", ".cts": "typescript", ".mjs": "javascript", ".cjs": "javascript" } },
  pyright: { command: "pyright-langserver", args: ["--stdio"], extensionToLanguage: { ".py": "python", ".pyi": "python" } },
});
/** The server for a file, by its extension (lower case, as Claude Code matches them): `{ name, command, args, extensionToLanguage }`, or null. */
export function serverFor(path, servers = LSP_SERVERS) {
  const ext = extname(String(path || "")).toLowerCase();
  for (const [name, c] of Object.entries(servers)) if (Object.keys(c.extensionToLanguage).some((e) => e.toLowerCase() === ext)) return { name, ...c };
  return null;
}
const posInt = (v) => Number.isInteger(v) && v > 0;
/** A file's language ID from a server's map: its own extension's entry, else one that differs only in case (".C"), else plaintext. */
export function languageOf(config, path) {
  const e = extname(String(path || "")), m = (config && config.extensionToLanguage) || {};
  if (Object.prototype.hasOwnProperty.call(m, e)) return m[e];
  const k = Object.keys(m).find((x) => x.toLowerCase() === e.toLowerCase());
  return k ? m[k] : "plaintext";
}
/**
 * THE SERVERS FOR A PROJECT'S CHAT (owner-approved, 2026-12-09): the language servers of the plugins on in a local chat
 * (coder-lsp-plugins.mjs; the reference app's code intelligence plugins), first, in their install order, then Coder's own two,
 * which keep TypeScript, JavaScript and Python working with no plugin. A file's server is the first that takes its extension
 * (the reference: "when two enabled servers claim the same extension, the first registered handles those files"), and one
 * that can't start gives way to the next (its changelog: "a plugin LSP server that fails to initialize preventing a valid LSP
 * server from another plugin handling the same file extension" was fixed). Read again at most every 2 seconds.
 */
const SERVERS_CACHE = new Map();
export function serversFor(root, { home = personHome(), local = process.env.CODER_LOCAL === "1", fresh = false } = {}) {
  if (!local || !root) return LSP_SERVERS;
  const key = String(home) + "\0" + resolve(String(root)), was = SERVERS_CACHE.get(key);
  if (!fresh && was && Date.now() - was.at < 2000) return was.servers;
  let plug = { servers: {} };
  try { plug = pluginLspFor(resolve(String(root)), { home, local }); } catch { /* Coder's own only */ }
  const servers = Object.keys(plug.servers).length ? { ...plug.servers, ...LSP_SERVERS } : LSP_SERVERS;
  if (SERVERS_CACHE.size > 50) SERVERS_CACHE.clear();
  SERVERS_CACHE.set(key, { at: Date.now(), servers });
  return servers;
}

/**
 * THE PERSON'S HOME FOLDER, where the plugins and the keeper's socket are. On Windows Coder's service names it (CODER_LSP_HOME): HOME is
 * Git Bash's own there, and a computer without Git Bash has none.
 */
function personHome(env = process.env) { return env.CODER_LSP_HOME || env.HOME || (process.platform === "win32" ? env.USERPROFILE : undefined); }

// Claude Code's numbers (its 2.1.323 program and plugins reference): results up to 100,000 characters (maxResultSizeChars);
// a file over 10 MB is not opened; a request waits 60 seconds ("requestTimeout … Defaults to 60000"); a ContentModified
// answer is asked again three times, 0.5, 1 and 2 seconds apart; a server that crashes is started again at the next request,
// at most three times in a row ("maxRestarts", 3); at most 50 files open at once ("LRU with 50-doc cap"); diagnostics: at
// most 10 for a file and 30 in all, their text cut at 4,000 characters. A server that says nothing while it starts is given up
// after the request timeout (since its 2.1.333), or after "startupTimeout" when that is set; nothing waits for a report after a
// write or an edit.
export const LSP_RESULT_MAX = 100_000, LSP_FILE_MAX = 10_000_000, LSP_REQUEST_MS = 60_000, LSP_MAX_RESTARTS = 3, LSP_OPEN_MAX = 50;
export const DIAG_PER_FILE = 10, DIAG_TOTAL = 30, DIAG_NOTE_CHARS = 4000, DIAG_DELIVERED_MAX = 500;
const CONTENT_MODIFIED = -32801, RETRIES = 3, RETRY_MS = 500;
// Claude Code's protocol limits: "accepts message headers up to 64 KiB and a message body up to 32 MiB".
const HEADER_MAX = 64 * 1024, BODY_MAX = 32 * 1024 * 1024;
/**
 * CODER'S OWN LIMIT, WHERE CLAUDE CODE HAS ONE ELSEWHERE: when no keeper runs, each lookup starts a server of its own and
 * stops it once answered (Claude Code has no such way: its servers stop only when its session ends, within its own exit's
 * limits), and the keeper stops its servers when it ends: each such stop waits at most 5 seconds.
 */
export const LSP_STOP_MS = 5000;

// ── THE INPUT, CHECKED AS CLAUDE CODE CHECKS IT ─────────────────────────────────────────────────────────────────────────
const KNOWN_INPUTS = ["operation", "filePath", "line", "character", "query"];
/** A value's type in zod's words ("received string", "received array", "received NaN"). */
const zodType = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" && Number.isNaN(v) ? "NaN" : typeof v === "number" && !Number.isFinite(v) ? "Infinity" : typeof v);
const SAFE_NOTE = "Integers must be within the safe integer range.";
/**
 * WHAT ZOD FINDS WRONG WITH AN LSP CALL'S INPUT, issue by issue, as Claude Code 2.1.325's schema finds it (a strict object:
 * `operation` one of its nine, `filePath` a string, `line` and `character` positive integers, `query` an optional string):
 * each issue as zod 4 makes it, its fields in zod's order, in the order of the schema's fields, unknown names last.
 */
export function zodIssues(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return [{ expected: "object", code: "invalid_type", path: [], message: "Invalid input: expected object, received " + zodType(args) }];
  const a = args, out = [];
  const wrong = (k, want, v) => ({ expected: want, code: "invalid_type", ...(typeof v === "number" && !Number.isFinite(v) && want === "number" ? { received: zodType(v) } : {}), path: [k], message: "Invalid input: expected " + want + ", received " + (v === undefined ? "undefined" : zodType(v)) });
  if (!(typeof a.operation === "string" && LSP_OPERATIONS.includes(a.operation))) out.push({ code: "invalid_value", values: [...LSP_OPERATIONS], path: ["operation"], message: "Invalid option: expected one of " + LSP_OPERATIONS.map((o) => JSON.stringify(o)).join("|") });
  if (typeof a.filePath !== "string") out.push(wrong("filePath", "string", a.filePath));
  for (const k of ["line", "character"]) {
    const v = a[k];
    if (typeof v !== "number" || !Number.isFinite(v)) { out.push(wrong(k, "number", v)); continue; }
    // (A fraction stops there: zod's int check ends the field's checks.)
    if (!Number.isInteger(v)) { out.push({ expected: "int", format: "safeint", code: "invalid_type", path: [k], message: "Invalid input: expected int, received number" }); continue; }
    if (v > Number.MAX_SAFE_INTEGER) out.push({ code: "too_big", maximum: Number.MAX_SAFE_INTEGER, note: SAFE_NOTE, origin: "int", inclusive: true, path: [k], message: "Too big: expected int to be <=" + Number.MAX_SAFE_INTEGER });
    if (v < Number.MIN_SAFE_INTEGER) out.push({ code: "too_small", minimum: Number.MIN_SAFE_INTEGER, note: SAFE_NOTE, origin: "int", inclusive: true, path: [k], message: "Too small: expected int to be >=" + Number.MIN_SAFE_INTEGER });
    if (v <= 0) out.push({ origin: "number", code: "too_small", minimum: 0, inclusive: false, path: [k], message: "Too small: expected number to be >0" });
  }
  if (a.query !== undefined && typeof a.query !== "string") out.push(wrong("query", "string", a.query));
  const extra = Object.keys(a).filter((k) => !KNOWN_INPUTS.includes(k));
  if (extra.length) out.push({ code: "unrecognized_keys", keys: extra, path: [], message: "Unrecognized key" + (extra.length > 1 ? "s" : "") + ": " + extra.map((k) => JSON.stringify(k)).join(", ") });
  return out;
}
/**
 * CLAUDE CODE'S WORDS FOR THOSE ISSUES (its formatter, 2.1.325, coder-zodtext.mjs's issuesText): missing parameters, then
 * unexpected ones, then wrong types, then the rest ("The parameter `operation` is invalid: …", at most 20); and when nothing is
 * missing, unexpected or of the wrong type, only values wrong (line 0, an unknown operation), zod's own raw list of the issues,
 * as Claude Code gives it.
 */
export const zodText = (issues, tool = "LSP") => issuesText(tool, issues);
/**
 * THE LSP TOOL'S INPUT, AS CLAUDE CODE TAKES IT (coder-inputs.mjs; the owner, 2026-11-14: "start fixing and filling in gaps on
 * those tools"): refused before any hook in Claude Code's words ("InputValidationError: LSP failed due to the following
 * issue:\nThe required parameter `line` is missing"; with only values wrong, "InputValidationError: [ … ]").
 */
export function checkInput(args) {
  const issues = zodIssues(args);
  if (!issues.length) return { args };
  return { error: "error: InputValidationError: " + zodText(issues) };
}
/**
 * THE FILE'S OWN CHECKS, AS CLAUDE CODE'S LSP TOOL MAKES THEM BEFORE ANY HOOK OR PERMISSION (its validateInput, 2.1.325: "File
 * does not exist: …", "Cannot access file: …. <why>", "Path is not a file: …"): `abs` the file as the call names it, from the
 * folder Grok's commands are in. The refusal's text, or "" when the file is one. (Run by Coder's tool script, as the AI's user
 * where it sees the chat's files: coder-tools.mjs lsp_file.)
 */
export async function fileProblem(filePath, abs) {
  let st;
  try { st = await stat(abs); } catch (e) {
    if (e && e.code === "ENOENT") return "File does not exist: " + filePath;
    return "Cannot access file: " + filePath + ". " + messageOf(e);
  }
  return st.isFile() ? "" : "Path is not a file: " + filePath;
}

// ── WHAT A CALL ASKS THE SERVER (Claude Code's own requests) ────────────────────────────────────────────────────────────
/** The request for an operation: line and character counted from 1 by Grok, from 0 by the server. */
export function requestFor({ operation, line, character, query }, file) {
  const uri = uriOf(file), position = { line: line - 1, character: character - 1 };
  switch (operation) {
    case "goToDefinition": return { method: "textDocument/definition", params: { textDocument: { uri }, position } };
    case "findReferences": return { method: "textDocument/references", params: { textDocument: { uri }, position, context: { includeDeclaration: true } } };
    case "hover": return { method: "textDocument/hover", params: { textDocument: { uri }, position } };
    case "documentSymbol": return { method: "textDocument/documentSymbol", params: { textDocument: { uri } } };
    case "workspaceSymbol": return { method: "workspace/symbol", params: { query: query ?? "" } };
    case "goToImplementation": return { method: "textDocument/implementation", params: { textDocument: { uri }, position } };
    default: return { method: "textDocument/prepareCallHierarchy", params: { textDocument: { uri }, position } };
  }
}

// ── WHAT A CALL ANSWERS (Claude Code's formatters, word for word) ───────────────────────────────────────────────────────
const KINDS = { 1: "File", 2: "Module", 3: "Namespace", 4: "Package", 5: "Class", 6: "Method", 7: "Property", 8: "Field", 9: "Constructor", 10: "Enum", 11: "Interface", 12: "Function", 13: "Variable", 14: "Constant", 15: "String", 16: "Number", 17: "Boolean", 18: "Array", 19: "Object", 20: "Key", 21: "Null", 22: "EnumMember", 23: "Struct", 24: "Event", 25: "Operator", 26: "TypeParameter" };
const kindName = (k) => KINDS[k] || "Unknown";
const plural = (n, w) => (n === 1 ? w : w + "s");
/** A file's name in an answer: from `root` when that is shorter and not two folders up, else in full (Claude Code's). */
export function formatUri(uri, root) {
  if (!uri) return "<unknown location>";
  let p = String(uri).startsWith("file://") ? String(uri).slice(7) : String(uri);
  // (Decoded first: a server on Windows may write the drive as `/d%3A/`. FC8, 2026-12-22.)
  try { p = decodeURIComponent(p); } catch { /* left as it is */ }
  if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
  if (root) { const r = relative(root, p).replaceAll("\\", "/"); if (r.length < p.length && !r.startsWith("../../")) return r; }
  return p.replaceAll("\\", "/");
}
const isLink = (e) => !!e && typeof e === "object" && "targetUri" in e;
const fromLink = (e) => (isLink(e) ? { uri: e.targetUri, range: e.targetSelectionRange || e.targetRange } : e);
const loc = (e, root) => formatUri(e.uri, root) + ":" + (e.range.start.line + 1) + ":" + (e.range.start.character + 1);
function byFile(list, root) {
  const m = new Map();
  for (const s of list) { const k = formatUri("uri" in s ? s.uri : s.location.uri, root); if (m.has(k)) m.get(k).push(s); else m.set(k, [s]); }
  return m;
}
const NO_DEFINITION = "No definition found. This may occur if the cursor is not on a symbol, or if the definition is in an external library not indexed by the LSP server.";
function fmtDefinitions(r, root) {
  if (!r) return NO_DEFINITION;
  if (Array.isArray(r)) {
    const y = r.map(fromLink).filter((w) => w && w.uri);
    if (!y.length) return NO_DEFINITION;
    if (y.length === 1) return "Defined in " + loc(y[0], root);
    return "Found " + y.length + " definitions:\n" + y.map((w) => "  " + loc(w, root)).join("\n");
  }
  return "Defined in " + loc(fromLink(r), root);
}
const NO_REFERENCES = "No references found. This may occur if the symbol has no usages, or if the LSP server has not fully indexed the workspace.";
function fmtReferences(r, root) {
  if (!r || !r.length) return NO_REFERENCES;
  const s = r.filter((k) => k && k.uri);
  if (!s.length) return NO_REFERENCES;
  if (s.length === 1) return "Found 1 reference:\n  " + loc(s[0], root);
  const files = byFile(s, root), out = ["Found " + s.length + " references across " + files.size + " files:"];
  for (const [k, w] of files) { out.push("\n" + k + ":"); for (const v of w) out.push("  Line " + (v.range.start.line + 1) + ":" + (v.range.start.character + 1)); }
  return out.join("\n");
}
// (Hover's parts joined by a blank line, and a blank line after "Hover info at L:C:", as Claude Code 2.1.325's raw program has
// them: its Hl joins with "\n\n" and its ts writes `Hover info at ${line}:${character}:\n\n${text}`. 2026-11-14, round 3.)
function hoverText(c) {
  if (Array.isArray(c)) return c.map((r) => (typeof r === "string" ? r : r.value)).join("\n\n");
  if (typeof c === "string") return c;
  return c.value;
}
function fmtHover(r) {
  if (!r) return "No hover information available. This may occur if the cursor is not on a symbol, or if the LSP server has not fully indexed the file.";
  const t = hoverText(r.contents);
  return r.range ? "Hover info at " + (r.range.start.line + 1) + ":" + (r.range.start.character + 1) + ":\n\n" + t : t;
}
/**
 * THE LINE A SYMBOL IS SAID TO BE ON: its name's (`selectionRange`), not where an annotation or a comment above it starts (`range`,
 * the whole symbol), as Claude Code since 2.1.334 (FC1, 2026-12-22). A server that gives no `selectionRange`: its `range`.
 */
const nameLine = (e) => ((e.selectionRange && e.selectionRange.start) || e.range.start).line + 1;
function symbolLines(e, depth = 0) {
  let line = "  ".repeat(depth) + e.name + " (" + kindName(e.kind) + ")";
  if (e.detail) line += " " + e.detail;
  line += " - Line " + nameLine(e);
  const out = [line];
  if (e.children && e.children.length) for (const c of e.children) out.push(...symbolLines(c, depth + 1));
  return out;
}
function fmtDocumentSymbols(r, root) {
  if (!r || !r.length) return "No symbols found in document. This may occur if the file is empty, not supported by the LSP server, or if the server has not fully indexed the file.";
  if (r[0] && "location" in r[0]) return fmtWorkspaceSymbols(r, root);
  const out = ["Document symbols:"];
  for (const y of r) out.push(...symbolLines(y));
  return out.join("\n");
}
const NO_WORKSPACE_SYMBOLS = "No symbols found in workspace. This may occur if the workspace is empty, or if the LSP server has not finished indexing the project.";
function fmtWorkspaceSymbols(r, root) {
  if (!r || !r.length) return NO_WORKSPACE_SYMBOLS;
  const s = r.filter((k) => k && k.location && k.location.uri);
  if (!s.length) return NO_WORKSPACE_SYMBOLS;
  const out = ["Found " + s.length + " " + plural(s.length, "symbol") + " in workspace:"];
  for (const [k, w] of byFile(s, root)) {
    out.push("\n" + k + ":");
    for (const v of w) out.push("  " + v.name + " (" + kindName(v.kind) + ") - Line " + (v.location.range.start.line + 1) + (v.containerName ? " in " + v.containerName : ""));
  }
  return out.join("\n");
}
function callItem(e, root) {
  if (!e.uri) return e.name + " (" + kindName(e.kind) + ") - <unknown location>";
  return e.name + " (" + kindName(e.kind) + ") - " + formatUri(e.uri, root) + ":" + nameLine(e) + (e.detail ? " [" + e.detail + "]" : "");
}
export const NO_CALL_ITEM = "No call hierarchy item found at this position";
function fmtCallItems(r, root) {
  if (!r || !r.length) return NO_CALL_ITEM;
  if (r.length === 1) return "Call hierarchy item: " + callItem(r[0], root);
  return ["Found " + r.length + " call hierarchy items:", ...r.map((s) => "  " + callItem(s, root))].join("\n");
}
function fmtCalls(r, root, way) {
  const end = way === "incoming" ? "from" : "to";
  if (!r || !r.length) return way === "incoming" ? "No incoming calls found (nothing calls this function)" : "No outgoing calls found (this function calls nothing)";
  const out = ["Found " + r.length + " " + way + " " + plural(r.length, "call") + ":"], files = new Map();
  for (const h of r) { if (!h[end]) continue; const k = formatUri(h[end].uri, root); if (files.has(k)) files.get(k).push(h); else files.set(k, [h]); }
  for (const [k, list] of files) {
    out.push("\n" + k + ":");
    for (const c of list) {
      let row = "  " + c[end].name + " (" + kindName(c[end].kind) + ") - Line " + nameLine(c[end]);
      if (c.fromRanges && c.fromRanges.length) row += " [" + (way === "incoming" ? "calls at" : "called from") + ": " + c.fromRanges.map((m) => (m.start.line + 1) + ":" + (m.start.character + 1)).join(", ") + "]";
      out.push(row);
    }
  }
  return out.join("\n");
}
const distinctUris = (list) => new Set(list.map((r) => r.uri)).size;
const countSymbols = (list) => list.reduce((n, s) => n + (s.children && s.children.length ? countSymbols(s.children) : 0), list.length);
/** An operation's answer and its counts, as Claude Code's tool gives them (`formatted`, `resultCount`, `fileCount`). */
export function formatResult(operation, r, root) {
  switch (operation) {
    case "goToDefinition": case "goToImplementation": {
      const k = (Array.isArray(r) ? r : r ? [r] : []).map(fromLink).filter((w) => w && w.uri);
      return { formatted: fmtDefinitions(r, root), resultCount: k.length, fileCount: distinctUris(k) };
    }
    case "findReferences": { const y = (r || []).filter((k) => k && k.uri); return { formatted: fmtReferences(r, root), resultCount: y.length, fileCount: distinctUris(y) }; }
    case "hover": return { formatted: fmtHover(r), resultCount: r ? 1 : 0, fileCount: r ? 1 : 0 };
    case "documentSymbol": { const s = r || []; return { formatted: fmtDocumentSymbols(r, root), resultCount: s.length > 0 && s[0] && "range" in s[0] ? countSymbols(s) : s.length, fileCount: s.length > 0 ? 1 : 0 }; }
    case "workspaceSymbol": { const y = (r || []).filter((w) => w && w.location && w.location.uri); return { formatted: fmtWorkspaceSymbols(r, root), resultCount: y.length, fileCount: distinctUris(y.map((w) => w.location)) }; }
    case "prepareCallHierarchy": { const s = r || []; return { formatted: fmtCallItems(r, root), resultCount: s.length, fileCount: s.length ? new Set(s.map((h) => h.uri).filter(Boolean)).size : 0 }; }
    case "incomingCalls": { const s = r || []; return { formatted: fmtCalls(r, root, "incoming"), resultCount: s.length, fileCount: s.length ? new Set(s.map((h) => h.from?.uri).filter(Boolean)).size : 0 }; }
    case "outgoingCalls": { const s = r || []; return { formatted: fmtCalls(r, root, "outgoing"), resultCount: s.length, fileCount: s.length ? new Set(s.map((h) => h.to?.uri).filter(Boolean)).size : 0 }; }
    default: return { formatted: String(r), resultCount: 0, fileCount: 0 };
  }
}

// ── RESULTS FROM IGNORED FILES, LEFT OUT (Claude Code 2.1.47: "Fixed LSP findReferences and other location-based operations
// returning results from gitignored files (e.g., node_modules/, venv/)"): asked of git, 50 paths at a time, 5 seconds each.
const uriPath = (u) => { let r = String(u).replace(/^file:\/\//, ""); try { r = decodeURIComponent(r); } catch { /* as it is */ } return /^\/[A-Za-z]:/.test(r) ? r.slice(1) : r; };
// (FC2, 2026-12-22: the paths go in and come back ended by a null byte, `--stdin -z`. Without it git quotes a name that isn't ASCII,
// "skip-\303\251.fk", which matched no path, so its results stayed in.)
function gitCheckIgnore(paths, cwd) {
  return new Promise((done) => {
    let out = "", p;
    try { p = spawn("git", ["check-ignore", "--stdin", "-z"], { cwd, stdio: ["pipe", "pipe", "ignore"], windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }); } catch { return done({ code: -1, stdout: "" }); }
    p.stdout.setEncoding("utf8");
    p.stdin.on("error", () => { /* git ended first: its answer says */ });
    p.stdin.end(paths.join("\0") + "\0");
    const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch { /* gone */ } }, 5000);
    p.stdout.on("data", (b) => { if (out.length < 4 << 20) out += b; });
    p.on("error", () => { clearTimeout(t); done({ code: -1, stdout: "" }); });
    p.on("close", (code) => { clearTimeout(t); done({ code, stdout: out }); });
  });
}
/** The repository's top folder as git says it, or "" (none, or no git). */
function gitTop(cwd) {
  return new Promise((done) => { execFile("git", ["rev-parse", "--show-toplevel"], { cwd, windowsHide: true, timeout: 5000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }, (e, out) => done(e ? "" : String(out).replace(/\r?\n$/, ""))); });
}
const inFolder = (p, top) => { const f = (x) => { const y = String(x).replace(/\\/g, "/").replace(/\/+$/, ""); return process.platform === "linux" ? y : y.toLowerCase(); }; return f(p) === f(top) || f(p).startsWith(f(top) + "/"); };
const realOr = (p) => { try { return realpathSync.native(p); } catch { return ""; } };
/**
 * WHICH OF THESE GIT IGNORES (2026-12-22): git gives up on the whole list at the first path that isn't in the repository ("fatal: … is
 * outside repository", code 128), so one result in a system library kept every ignored one in. Those outside are left out of the
 * question first; if git still gives up (a path in a submodule), each half is asked on its own until only what it can't answer is left (`more`: 200 questions more at most).
 */
async function ignoredAmong(paths, cwd, check, more) {
  if (!paths.length) return [];
  const v = await check(paths, cwd);
  if (v.code === 0 && v.stdout) return v.stdout.split("\0").filter(Boolean);
  if (v.code !== 128 || paths.length < 2 || (more.left -= 2) < 0) return [];
  const half = paths.length >> 1;
  return [...await ignoredAmong(paths.slice(0, half), cwd, check, more), ...await ignoredAmong(paths.slice(half), cwd, check, more)];
}
export async function withoutIgnored(locations, cwd, check = gitCheckIgnore, topOf = gitTop) {
  if (!locations.length) return locations;
  const paths = new Map();
  for (const k of locations) if (k.uri && !paths.has(k.uri)) paths.set(k.uri, uriPath(k.uri));
  let all = [...new Set(paths.values())];
  if (!all.length) return locations;
  const top = await topOf(cwd), real = realOr(top) || top, more = { left: 200 };
  if (!top) return locations;
  // (One that can't be looked at, a file gone since, stays in the question.)
  all = all.filter((p) => { if (inFolder(p, top)) return true; const r = realOr(p); return !r || inFolder(r, real); });
  const ignored = new Set();
  for (let i = 0; i < all.length; i += 50) for (const x of await ignoredAmong(all.slice(i, i + 50), cwd, check, more)) ignored.add(x);
  if (!ignored.size) return locations;
  return locations.filter((k) => { const p = paths.get(k.uri); return !p || !ignored.has(p); });
}
async function filterResult(operation, x, cwd, check) {
  if (!Array.isArray(x) || !["findReferences", "goToDefinition", "goToImplementation", "workspaceSymbol"].includes(operation)) return x;
  if (operation === "workspaceSymbol") {
    const kept = new Set((await withoutIgnored(x.filter((w) => w?.location?.uri).map((w) => w.location), cwd, check)).map((w) => w.uri));
    return x.filter((w) => !w?.location?.uri || kept.has(w.location.uri));
  }
  const kept = new Set((await withoutIgnored(x.map(fromLink), cwd, check)).map((w) => w.uri));
  return x.filter((j) => { const w = fromLink(j); return !w.uri || kept.has(w.uri); });
}

// ── DIAGNOSTICS: KEPT, AND SENT ONCE (Claude Code's registry) ───────────────────────────────────────────────────────────
const SEVERITY = { 1: "Error", 2: "Warning", 3: "Info", 4: "Hint" };
const severityRank = (s) => ({ Error: 1, Warning: 2, Info: 3, Hint: 4 })[s] || 4;
/**
 * A WINDOWS PATH WITH ITS DRIVE'S LETTER AS A CAPITAL, and a file's URI in the one spelling Coder uses (FC6, 2026-12-22): many servers
 * send back `file:///d%3A/x` for the `file:///D:/x` they were given, and the report must be known as that same file's.
 */
const driveUp = (p) => (/^[a-z]:[\\/]/.test(p) ? p[0].toUpperCase() + p.slice(1) : p);
export function sameUri(uri, win = process.platform === "win32") {
  if (!win || !/^file:\/\/\//i.test(String(uri))) return uri;
  try { return pathToFileURL(driveUp(fileURLToPath(uri, { windows: true })), { windows: true }).href; } catch { return uri; }
}
/** A server's report as Claude Code keeps it: the file's path, and each problem with its severity's name. */
export function reportFiles(p) {
  let uri = p.uri;
  try { uri = String(p.uri).startsWith("file://") ? driveUp(fileURLToPath(p.uri)) : p.uri; } catch { /* the uri as it came */ }
  const diagnostics = (Array.isArray(p.diagnostics) ? p.diagnostics : []).filter((s) => s && typeof s === "object" && s.range && s.range.start).map((s) => ({
    message: String(s.message ?? ""), severity: SEVERITY[s.severity] || "Error",
    range: { start: { line: s.range.start.line, character: s.range.start.character }, end: { line: (s.range.end || s.range.start).line, character: (s.range.end || s.range.start).character } },
    source: s.source, code: s.code !== undefined && s.code !== null ? String(s.code) : undefined,
  }));
  return [{ uri, diagnostics }];
}
const diagKey = (d) => JSON.stringify({ message: d.message, severity: d.severity, range: d.range, source: d.source || null, code: d.code || null });
/**
 * WHAT THE SERVERS REPORTED, SENT ONCE (Claude Code 2.1.323's diagnostics registry): reports wait until they are taken; a
 * take leaves out what was already sent for that file since its last edit, puts errors first, and sends at most 10 for a
 * file and 30 in all. An edit forgets what was sent for that file, and the reports waiting for it.
 */
export class DiagnosticsRegistry {
  constructor() { this.pending = new Map(); this.delivered = new Map(); }
  register({ serverName, files }) { this.pending.set(randomUUID(), { serverName, files, sent: false }); }
  sentFor(uri) { if (!this.delivered.has(uri)) return undefined; const v = this.delivered.get(uri); this.delivered.delete(uri); this.delivered.set(uri, v); return v; }
  dedupe(list) {
    const byUri = new Map();
    for (const f of list) {
      let h = byUri.get(f.uri);
      if (!h) { h = { file: { uri: f.uri, diagnostics: [] }, seen: new Set(), before: this.sentFor(f.uri) || new Set() }; byUri.set(f.uri, h); }
      for (const d of f.diagnostics) { const k = diagKey(d); if (h.seen.has(k) || h.before.has(k)) continue; h.seen.add(k); h.file.diagnostics.push(d); }
    }
    return [...byUri.values()].map((h) => h.file).filter((f) => f.diagnostics.length);
  }
  takePending() {
    const all = [], servers = new Set(), taken = [];
    for (const x of this.pending.values()) if (!x.sent) { all.push(...x.files); servers.add(x.serverName); taken.push(x); }
    if (!all.length) return [];
    let files = this.dedupe(all);
    for (const x of taken) x.sent = true;
    for (const [k, x] of this.pending) if (x.sent) this.pending.delete(k);
    let n = 0;
    for (const f of files) {
      f.diagnostics.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
      if (f.diagnostics.length > DIAG_PER_FILE) f.diagnostics = f.diagnostics.slice(0, DIAG_PER_FILE);
      const room = DIAG_TOTAL - n;
      if (f.diagnostics.length > room) f.diagnostics = f.diagnostics.slice(0, Math.max(0, room));
      n += f.diagnostics.length;
    }
    files = files.filter((f) => f.diagnostics.length);
    for (const f of files) {
      if (!this.delivered.has(f.uri)) { this.delivered.set(f.uri, new Set()); while (this.delivered.size > DIAG_DELIVERED_MAX) this.delivered.delete(this.delivered.keys().next().value); }
      const sent = this.delivered.get(f.uri);
      for (const d of f.diagnostics) sent.add(diagKey(d));
    }
    if (!files.length) return [];
    return [{ serverName: [...servers].join(", "), files }];
  }
  clearDeliveredForFile(uri) { this.delivered.delete(uri); }
  clearPendingForFile(uri) {
    for (const [k, x] of this.pending) {
      const keep = x.files.filter((f) => f.uri !== uri);
      if (keep.length === x.files.length) continue;
      if (!keep.length) this.pending.delete(k); else x.files = keep;
    }
  }
}
const ICONS = { Error: "✘", Warning: "⚠", Info: "ℹ", Hint: "★" };
/**
 * THE NOTE GROK GETS, CLAUDE CODE'S WORD FOR WORD: "<new-diagnostics>The following new diagnostic issues were detected:", a
 * blank line, then each file by the last part of its path, a problem a line ("  ✘ [Line 3:7] … [code] (source)"), files a
 * blank line apart, cut at 4,000 characters with "…[truncated]".
 */
export function diagnosticsNote(files) {
  let body = files.map((f) => (String(f.uri).split(process.platform === "win32" ? /[\\/]/ : "/").pop() || f.uri) + ":\n" + f.diagnostics.map((k) => "  " + (typeof k.severity === "string" && Object.hasOwn(ICONS, k.severity) ? ICONS[k.severity] : "●") + " [Line " + (k.range.start.line + 1) + ":" + (k.range.start.character + 1) + "] " + k.message + (k.code ? " [" + k.code + "]" : "") + (k.source ? " (" + k.source + ")" : "")).join("\n")).join("\n\n");
  if (body.length > DIAG_NOTE_CHARS) body = body.slice(0, DIAG_NOTE_CHARS - 12) + "…[truncated]";
  return "<new-diagnostics>The following new diagnostic issues were detected:\n\n" + body + "</new-diagnostics>";
}
/**
 * THE SAME REPORT FOR THE CHAT (Claude Code's row: "Found N new diagnostic issues in M files (ctrl+o to expand)", every
 * problem of every file the note holds counted; its expanded view, each file by its path and each problem with its mark):
 * `{ files: [{ path, problems: [{ severity, line, column, message, code, source }] }] }`, the paths named from `base`.
 */
export function diagnosticsShown(files, base) {
  const named = (p) => { if (!base || !isAbsolute(p)) return p; const r = relative(base, p).replaceAll("\\", "/"); return r.length < p.length && !r.startsWith("../../") ? r : p; };
  return {
    files: files.map((f) => ({
      path: named(String(f.uri)),
      problems: f.diagnostics.map((d) => ({ severity: String(d.severity || "Error").toLowerCase(), line: d.range.start.line + 1, column: d.range.start.character + 1, message: String(d.message), code: d.code || "", source: d.source || "" })),
    })),
  };
}
/**
 * CLAUDE CODE 2.1.323'S WARNING WHEN A LANGUAGE SERVER CAN'T START ("Added a warning when a plugin's language server can't
 * start, naming the server and what to check"), in its words, for the owner, once for each server: a program not found, a
 * program that can't be run, or else the reason (Claude Code: "The Errors tab in /plugin may have the reason", the tab that
 * shows it). Coder's servers come with its machine, not from a plugin, so its "If you don't need it, disable the plugin that
 * provides it." is left out.
 */
export function startFailureNotice(name, command, e, plugin = "") {
  const tail = plugin ? " If you don't need it, disable the plugin that provides it." : "";
  return startFailureText(name, command, e) + tail;
}
function startFailureText(name, command, e) {
  const head = 'Language server "' + visible(name) + "\" couldn't start", spaced = /\s/.test(String(command));
  const prog = spaced ? "its program" : 'its program "' + visible(basename(String(command))) + '"';
  const code = e && e.code;
  if (code === "ENOENT") return head + ": " + prog + " wasn't found. " + (spaced ? 'Check that it\'s installed at the path the plugin gives, and that any arguments are in "args", not in "command".' : basename(String(command)) === String(command) ? "Check that it's installed and on your PATH." : "Check that it's installed at the path the plugin gives.");
  if (code === "EACCES" || code === "EPERM") return head + ": " + prog + " can't be run. Check that the file is executable and that you have permission to run it.";
  return head + ": " + visible(messageOf(e)).slice(0, 300);
}
/** A name as a warning shows it: no control characters. */
const visible = (s) => String(s).replace(/[\u0000-\u001f\u007f]/g, " ");
/**
 * A WARNING THE KEEPER PASSED ON (`{ name, code, reason }`), as the owner is shown it: made here from one of Coder's own
 * servers and its program (a name the keeper gives that is none of them shows nothing), or "".
 */
export function noticeText(n) {
  const name = n && typeof n.name === "string" ? n.name : "";
  // (A plugin's server, 2026-12-09: named by the keeper with its plugin and program, and the reference's last sentence.)
  if (/^plugin:[A-Za-z0-9][\w.-]{0,63}:[A-Za-z0-9][\w.-]{0,63}$/.test(name) && typeof n.command === "string" && n.command.trim()) return startFailureNotice(name, n.command.slice(0, 300), { code: typeof n.code === "string" ? n.code : undefined, message: String(n.reason ?? "") }, name.split(":")[1]);
  if (!Object.prototype.hasOwnProperty.call(LSP_SERVERS, name)) return "";
  return startFailureNotice(name, LSP_SERVERS[name].command, { code: typeof n.code === "string" ? n.code : undefined, message: String(n.reason ?? "") });
}

// ── ONE LANGUAGE SERVER (Claude Code's client and server instance) ──────────────────────────────────────────────────────
const withTimeout = (p, ms, why) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t));
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const HEADER_LINE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+)[ \t]*:[ \t]*([^\r\n]*)$/;
/** A message's header block, as Claude Code checks it: its length, or the protocol violation. */
function headerLength(text) {
  let len;
  for (const l of text.split("\r\n")) {
    const m = HEADER_LINE.exec(l), name = m && m[1].toLowerCase();
    if (!m || (name !== "content-length" && name !== "content-type")) return new Error("LSP server sent non-protocol output in the header block — its stdout is desynchronized from the base protocol (logs/banners on stdout instead of stderr?)");
    if (name === "content-length") len = m[2].trim();
  }
  if (len === undefined) return new Error("LSP server sent a header block without a Content-Length — its stdout is desynchronized from the base protocol (non-protocol output on stdout?)");
  if (!/^\d+$/.test(len)) return new Error("LSP server sent a Content-Length that is not a number — its stdout is desynchronized from the base protocol");
  const n = Number(len);
  if (n > BODY_MAX) return new Error("LSP server declared a message larger than the size limit — refusing to buffer it");
  return n;
}
/** Node's word for a program that is not there, as Claude Code's runtime says it ("Executable not found in $PATH: …"), its code kept. */
const spawnError = (e, command) => (e && e.code === "ENOENT" ? Object.assign(new Error('Executable not found in $PATH: "' + command + '"'), { code: "ENOENT" }) : e instanceof Error ? e : new Error(String(e)));
/**
 * HOW MANY TIMES THE KERNEL'S OOM KILLER FIRED IN A MEMORY CGROUP (cgroup v2's memory.events, v1's memory.oom_control:
 * "oom_kill N"), as Claude Code reads its tool cgroup's; undefined when it can't be read.
 */
export function oomKills(dir, read = readFileSync) {
  if (typeof dir !== "string" || !dir) return undefined;
  for (const f of ["memory.events", "memory.oom_control"]) {
    try { const m = /^oom_kill (\d+)$/m.exec(String(read(join(dir, f), "utf8"))); if (m) return Number(m[1]); } catch { /* the other one */ }
  }
  return undefined;
}
/**
 * WHY A SERVER ENDED, IN CLAUDE CODE 2.1.325'S WORDS: "exit code 3" or "killed by signal SIGKILL", and when it was killed (or
 * exited 137) under the chat's memory cap, " — killed at the tool memory limit (…)" when the cgroup's OOM count went up since
 * it started, " — likely killed at the tool memory limit (…)" when that can't be read (Claude Code names its
 * CLAUDE_CODE_TOOL_MEMORY_LIMIT; Coder's is CODER_TOOL_MEMORY_LIMIT). `{ why, oom }`.
 */
export function crashWhy(code, signal, { memCg = "", oomBefore, read } = {}) {
  const base = code === null ? "killed by signal " + signal : "exit code " + code;
  const oom = (signal === "SIGKILL" || code === 137) && memCg ? (() => { const now = oomKills(memCg, read); return oomBefore === undefined || now === undefined ? undefined : now > oomBefore; })() : false;
  return { why: base + (oom === true ? " — killed at the tool memory limit (CODER_TOOL_MEMORY_LIMIT)" : oom === undefined ? " — likely killed at the tool memory limit (CODER_TOOL_MEMORY_LIMIT)" : ""), oom: oom === true };
}

/** A server's process ended; one that cmd.exe runs (coder-winprog.mjs) with its tree, as ending cmd.exe alone leaves it running. */
function endServer(p, conn, signal) {
  if (conn.tree && p.pid) { try { spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => { /* none */ }); return; } catch { /* as below */ } }
  try { p.kill(signal); } catch { /* gone */ }
}
/**
 * A LANGUAGE SERVER'S PROCESS AND ITS CONVERSATION (Claude Code 2.1.325's): stdio only, logs from its stderr dropped; a stdout
 * that breaks the protocol, or a message over the limits, disconnects it, counted as a crash; requests it sends us are
 * answered (configuration, capability registrations ignored, anything else "Unhandled method").
 */
class LspClient {
  constructor(name, onCrash) { this.name = name; this.onCrash = onCrash; this.conn = null; this.notes = new Map(); this.requests = new Map(); }
  get initialized() { const c = this.conn; return !!(c && c.proc && c.initialized && !c.failed); }
  /**
   * Its process started: each start has a connection of its own, so a stop that ends late never touches a later one.
   * `memCg`: the chat's memory cgroup when language servers are under its cap (a kill there is said: crashWhy).
   */
  async start(command, args, { env, cwd, memCg = "" }) {
    const conn = { proc: null, waiting: new Map(), id: 0, initialized: false, failed: null, stopping: false };
    this.conn = conn;
    const oomBefore = memCg ? oomKills(memCg) : undefined;
    let p;
    // (On Windows a program npm installed is a `.cmd`: started by the file it runs, coder-winprog.mjs. FC8, 2026-12-22.)
    const go = programToStart(command, args, env);
    conn.tree = go.tree === true;
    try { p = spawn(go.file, go.args, { stdio: ["pipe", "pipe", "ignore"], env: { ...env, ...go.env }, cwd, windowsHide: true, ...(go.verbatim ? { windowsVerbatimArguments: true } : {}) }); } catch (e) { conn.failed = spawnError(e, command); throw conn.failed; }
    conn.proc = p;
    try { await new Promise((ok, no) => { p.once("spawn", ok); p.once("error", (e) => no(spawnError(e, command))); }); } catch (e) { conn.failed = e; conn.proc = null; throw e; }
    p.on("error", (e) => { if (!conn.stopping && !conn.failed) conn.failed = spawnError(e, command); });
    p.on("exit", (code, signal) => {
      if (conn.stopping || conn.proc !== p) return;
      // (A clean exit, code 0, is no crash in Claude Code: its connection is closed, the server is left as it is, and a
      // request to it is refused, "server is running", until the chat's end.)
      // (But one that ends so before it finished starting can never answer: its start fails at once, FC4.)
      if (code === null ? signal === null : code === 0) {
        if (!conn.started) { conn.failed = new Error("LSP server " + this.name + " ended (exit code 0) before it finished starting"); conn.proc = null; this.reject(conn, conn.failed); }
        conn.initialized = false;
        return;
      }
      const w = crashWhy(code, signal, { memCg, oomBefore });
      const e = Object.assign(new Error("LSP server " + this.name + " crashed with " + w.why), { oomKilledInToolCgroup: w.oom });
      conn.failed = e; conn.initialized = false; conn.proc = null;
      this.reject(conn, e);
      if (this.conn === conn) this.onCrash(e);
    });
    p.stdin.on("error", () => { /* its end is the exit's to tell */ });
    // (Its output closed: the connection is, as Claude Code's onClose has it.)
    p.stdout.on("close", () => { if (!conn.stopping && conn.proc === p) conn.initialized = false; });
    this.reader(conn, p);
  }
  reader(conn, p) {
    let head = Buffer.alloc(0), want = -1, body = [], got = 0;
    const violation = (e) => {
      if (conn.proc !== p) return;
      conn.failed = e; conn.initialized = false; conn.proc = null;
      endServer(p, conn, "SIGKILL");
      this.reject(conn, e);
      if (this.conn === conn) this.onCrash(e);
    };
    p.stdout.on("data", (chunk) => {
      let b = chunk;
      while (b && b.length && conn.proc === p) {
        if (want < 0) {
          const all = head.length ? Buffer.concat([head, b]) : b, at = all.indexOf("\r\n\r\n");
          if (at < 0) { head = all; if (head.length > HEADER_MAX) return violation(new Error("LSP server exceeded the header size limit without a message header — it is likely printing logs or other non-protocol output to stdout instead of stderr")); return; }
          const n = headerLength(all.subarray(0, at).toString("latin1"));
          if (n instanceof Error) return violation(n);
          head = Buffer.alloc(0); want = n; body = []; got = 0; b = all.subarray(at + 4);
          if (want === 0) { this.deliver(conn, Buffer.alloc(0)); want = -1; }
          continue;
        }
        const need = want - got;
        if (b.length < need) { body.push(b); got += b.length; return; }
        body.push(b.subarray(0, need));
        const msg = Buffer.concat(body, want);
        b = b.subarray(need); want = -1; body = []; got = 0;
        this.deliver(conn, msg);
      }
    });
  }
  deliver(conn, buf) {
    let m;
    try { m = JSON.parse(buf.toString("utf8")); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.method === undefined && m.id !== undefined) {
      const w = conn.waiting.get(m.id);
      if (!w) return;
      conn.waiting.delete(m.id);
      if (m.error) { const e = new Error(String(m.error.message || "request failed")); e.code = m.error.code; w.no(e); } else w.ok(m.result);
      return;
    }
    if (typeof m.method !== "string") return;
    if (m.id !== undefined) {
      const h = this.requests.get(m.method);
      Promise.resolve().then(() => (h ? h(m.params) : Promise.reject(Object.assign(new Error("Unhandled method " + m.method), { code: -32601 }))))
        .then((result) => this.send(conn, { jsonrpc: "2.0", id: m.id, result: result === undefined ? null : result }), (e) => this.send(conn, { jsonrpc: "2.0", id: m.id, error: { code: Number.isInteger(e && e.code) ? e.code : -32603, message: String((e && e.message) || e) } }));
      return;
    }
    if (this.conn !== conn) return;
    const h = this.notes.get(m.method);
    if (h) { try { h(m.params); } catch { /* a handler's own trouble */ } }
  }
  send(conn, o) { if (!conn.proc) return; const s = JSON.stringify(o); try { conn.proc.stdin.write("Content-Length: " + Buffer.byteLength(s) + "\r\n\r\n" + s); } catch { /* closed */ } }
  reject(conn, e) { for (const [, w] of conn.waiting) w.no(e); conn.waiting.clear(); }
  ask(conn, method, params) {
    if (!conn || !conn.proc) throw (conn && conn.failed) || new Error("LSP client not started");
    if (conn.failed) throw conn.failed;
    return new Promise((ok, no) => { const id = ++conn.id; conn.waiting.set(id, { ok, no }); this.send(conn, { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }); });
  }
  request(method, params) {
    const conn = this.conn;
    if (conn && conn.proc && !conn.failed && !conn.initialized && method !== "initialize") throw new Error("LSP server not initialized");
    return this.ask(conn, method, params);
  }
  notify(method, params) {
    const conn = this.conn;
    if (!conn || !conn.proc) throw (conn && conn.failed) || new Error("LSP client not started");
    if (conn.failed) throw conn.failed;
    this.send(conn, { jsonrpc: "2.0", method, ...(params === undefined ? {} : { params }) });
  }
  async initialize(params) { const conn = this.conn; const r = await this.ask(conn, "initialize", params); this.send(conn, { jsonrpc: "2.0", method: "initialized", params: {} }); conn.initialized = conn.started = true; return r; }
  onNotification(method, f) { this.notes.set(method, f); }
  onRequest(method, f) { this.requests.set(method, f); }
  /**
   * shutdown (with no params, Claude Code 2.1.31), then exit even when shutdown fails (2.1.269), then its process ended if it
   * has not ended yet, as Claude Code's stop ends it. `ms`: the most it waits for shutdown and exit (Claude Code's
   * shutdownTimeout; none when not given).
   */
  async stop(ms) {
    const conn = this.conn;
    if (!conn) return;
    conn.stopping = true;
    const p = conn.proc;
    if (p && p.exitCode === null && p.signalCode === null) {
      const bye = (async () => { try { await this.ask(conn, "shutdown"); } catch { /* exit all the same */ } this.send(conn, { jsonrpc: "2.0", method: "exit" }); })();
      try { if (ms) await withTimeout(bye, ms, "LSP server '" + this.name + "' timed out after " + ms + "ms during shutdown"); else await bye; } catch { /* ended below */ }
      if (p.exitCode === null && p.signalCode === null) endServer(p, conn);
    }
    conn.proc = null; conn.initialized = false;
    this.reject(conn, new Error("LSP server " + this.name + " stopped"));
  }
}

/**
 * ONE LANGUAGE SERVER AS CLAUDE CODE RUNS IT (its 2.1.325 server instance): started on first use; one that says nothing while
 * it starts is given up after its request timeout, or its startupTimeout when it has one, and one that ends then, with exit code 0
 * too, fails the calls waiting for it at once (Claude Code 2.1.333; FC4, 2026-12-22); Claude Code's initialize (its capabilities: UTF-16 positions,
 * call hierarchy, document symbols in a tree), with Coder's own name for the client; CLAUDE_PROJECT_DIR, the chat's project,
 * in its environment ("Claude Code also sets this variable in the environment of … plugin LSP servers"); each request waits
 * LSP_REQUEST_MS and is asked again on ContentModified; after a crash it is started again at the next request, unless it
 * crashed more than LSP_MAX_RESTARTS times in a row. A start that fails leaves Claude Code's warning for the owner
 * (`startFailureNotice`).
 */
export class LspServer {
  constructor(name, config, { root, requestMs = LSP_REQUEST_MS, startupMs, maxRestarts = LSP_MAX_RESTARTS, env = process.env, memCg = "" } = {}) {
    // (A plugin's server's own timeouts, restarts and workspace folder: the manifest reference's fields. 2026-12-09.)
    if (posInt(config.requestTimeout)) requestMs = config.requestTimeout;
    if (posInt(config.startupTimeout)) startupMs = config.startupTimeout;
    if (Number.isInteger(config.maxRestarts) && config.maxRestarts >= 0) maxRestarts = config.maxRestarts;
    if (config.restartOnCrash === false) maxRestarts = 0;
    this.project = root;
    if (typeof config.workspaceFolder === "string" && config.workspaceFolder) root = resolve(root, config.workspaceFolder);
    this.name = name; this.config = config; this.root = root; this.requestMs = requestMs; this.startupMs = startupMs; this.maxRestarts = maxRestarts; this.env = env; this.memCg = memCg;
    this.state = "stopped"; this.lastError = null; this.crashes = 0; this.gaveUp = false; this.starting = null; this.startFailureNotice = undefined;
    this.client = new LspClient(name, (e) => { this.state = "error"; this.lastError = e; this.crashes++; });
  }
  async start() {
    // (One already starting is waited for, and its outcome shared: Claude Code 2.1.330, "calls made while it starts wait for it". FC3.)
    if (this.starting) return this.starting;
    if (this.state === "running") return;
    this.starting = this.startNow().finally(() => { this.starting = null; });
    return this.starting;
  }
  async startNow() {
    if (this.state === "error" && this.crashes > this.maxRestarts) {
      if (!this.gaveUp) { this.gaveUp = true; this.lastError = new Error("LSP server '" + this.name + "' exceeded max crash recovery attempts (" + this.maxRestarts + ")" + (this.lastError ? "; last crash: " + this.lastError.message : "")); }
      throw this.lastError;
    }
    try {
      this.state = "starting";
      await this.client.start(this.config.command, this.config.args || [], { env: { ...this.env, CLAUDE_PROJECT_DIR: this.project, ...(this.config.env || {}) }, cwd: this.root, memCg: this.memCg });
      this.client.onRequest("workspace/configuration", (p) => (Array.isArray(p && p.items) ? p.items : []).map((i) => pick(this.config.settings, i && i.section)));
      this.client.onRequest("client/registerCapability", () => null);
      this.client.onRequest("client/unregisterCapability", () => null);
      const rootUri = pathToFileURL(this.root).href;
      const init = this.client.initialize({
        processId: process.pid,
        clientInfo: { name: "Coder" },
        initializationOptions: this.config.initializationOptions ?? {},
        workspaceFolders: [{ uri: rootUri, name: basename(this.root) }],
        rootPath: this.root, rootUri,
        capabilities: {
          workspace: { configuration: this.config.settings != null, workspaceFolders: false, didChangeWatchedFiles: { dynamicRegistration: false } },
          textDocument: {
            synchronization: { dynamicRegistration: false, willSave: false, willSaveWaitUntil: false, didSave: true },
            publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] }, versionSupport: false, codeDescriptionSupport: true, dataSupport: false },
            hover: { dynamicRegistration: false, contentFormat: ["markdown", "plaintext"] },
            definition: { dynamicRegistration: false, linkSupport: true },
            references: { dynamicRegistration: false },
            documentSymbol: { dynamicRegistration: false, hierarchicalDocumentSymbolSupport: true },
            callHierarchy: { dynamicRegistration: false },
          },
          general: { positionEncodings: ["utf-16"] },
        },
      });
      init.catch(() => {});
      const limit = this.startupMs || this.requestMs;
      await withTimeout(init, limit, "LSP server '" + this.name + "' timed out after " + limit + "ms during initialization");
      if (this.state !== "starting") throw this.lastError || new Error("LSP server crashed during startup");
      this.state = "running"; this.crashes = 0; this.gaveUp = false; this.startFailureNotice = undefined;
      if (this.config.settings != null) { try { this.client.notify("workspace/didChangeConfiguration", { settings: this.config.settings }); } catch { /* told at its next start */ } }
    } catch (e) {
      // (Ended within LSP_STOP_MS when no limit of its own says otherwise: one that never answered would never answer `shutdown`.)
      this.client.stop(this.config.shutdownTimeout ?? this.startupMs ?? LSP_STOP_MS).catch(() => {});
      this.state = "error"; this.lastError = e;
      this.startFailureNotice = startFailureNotice(this.name, this.config.command, e);
      throw e;
    }
  }
  healthy() { return this.state === "running" && this.client.initialized; }
  async request(method, params) {
    if (!this.healthy()) throw new Error("Cannot send request to LSP server '" + this.name + "': server is " + this.state + (this.lastError ? ", last error: " + this.lastError.message : ""));
    const why = "no response after " + this.requestMs + "ms";
    let last;
    for (let at = 0; at <= RETRIES; at++) {
      try { return await withTimeout(this.client.request(method, params), this.requestMs, why); } catch (e) {
        last = e;
        if (e && e.code === CONTENT_MODIFIED && at < RETRIES) { await sleep(RETRY_MS * 2 ** at); continue; }
        break;
      }
    }
    throw Object.assign(new Error("LSP request '" + method + "' failed for server '" + this.name + "': " + ((last && last.message) || "unknown error")), { code: last && last.code });
  }
  notify(method, params) {
    if (!this.healthy()) throw new Error("Cannot send notification to LSP server '" + this.name + "': server is " + this.state);
    this.client.notify(method, params);
  }
  onNotification(method, f) { this.client.onNotification(method, f); }
  async stop(ms) {
    if (this.state === "stopped" || this.state === "stopping") return;
    this.state = "stopping";
    try { await this.client.stop(ms); } finally { if (this.state === "stopping") this.state = "stopped"; }
  }
}
/** A file's URI, as every request and note to a server names it. */
const uriOf = (path) => sameUri(pathToFileURL(resolve(path)).href);
/** A part of a server's settings by its dotted section (Claude Code's), or null. */
function pick(settings, section) {
  if (settings == null) return null;
  if (section === undefined || section === "") return settings;
  let r = settings;
  for (const s of String(section).split(".")) { if (r === null || typeof r !== "object" || !Object.prototype.hasOwnProperty.call(r, s)) return null; r = r[s]; }
  return r ?? null;
}

/**
 * THE SERVERS OF ONE PROJECT (Claude Code 2.1.323's server manager): one per language, by extension (the first registered
 * wins); files opened in it as Claude Code opens them (didOpen, didChange with the whole text, didSave), at most
 * LSP_OPEN_MAX at once (the oldest closed); every report a server publishes kept in `registry` unless it is empty or for an
 * older version of the file.
 */
export class LspManager {
  constructor(root, { servers = LSP_SERVERS, registry = new DiagnosticsRegistry(), requestMs, startupMs, maxRestarts, env, memCg = "" } = {}) {
    this.root = root; this.registry = registry;
    this.configs = servers; this.active = new Map();
    this.servers = new Map(); this.byExt = new Map(); this.open = new Map(); this.versions = new Map(); this.noticed = new Set();
    for (const [name, config] of Object.entries(servers)) {
      const s = new LspServer(name, config, { root, requestMs, startupMs, maxRestarts, env, memCg });
      this.servers.set(name, s);
      for (const e of Object.keys(config.extensionToLanguage)) { const k = e.toLowerCase(); if (!this.byExt.has(k)) this.byExt.set(k, []); this.byExt.get(k).push(name); }
      s.onNotification("textDocument/publishDiagnostics", (p) => this.published_(name, p));
    }
  }
  published_(name, p) {
    if (!p || typeof p !== "object" || !("uri" in p) || !("diagnostics" in p)) return;
    if (p.version !== undefined) { const v = this.versions.get(sameUri(p.uri)); if (v !== undefined && p.version < v) return; }
    const files = reportFiles(p);
    if (!files[0].diagnostics.length) return;
    if (this.servers.get(name)?.config?.diagnostics === false) return;
    this.registry.register({ serverName: name, files });
  }
  /**
   * THE WARNINGS FOR SERVERS THAT COULD NOT START, each server's once (Claude Code shows each server's once a session, while
   * it is in error): `{ name, code, reason }` each, for noticeText.
   */
  takeNotices() {
    const out = [];
    for (const [name, s] of this.servers) if (s.state === "error" && s.lastError && s.startFailureNotice !== undefined && !this.noticed.has(name)) { this.noticed.add(name); out.push({ name, code: typeof s.lastError.code === "string" ? s.lastError.code : "", reason: messageOf(s.lastError), ...(s.config.plugin ? { command: String(s.config.command), plugin: String(s.config.plugin) } : {}) }); }
    return out;
  }
  // (The server that took the extension last, else the first registered for it.)
  serverForFile(path) { const k = extname(path).toLowerCase(), a = this.active.get(k); if (a) return this.servers.get(a); const names = this.byExt.get(k); return names && names.length ? this.servers.get(names[0]) : undefined; }
  /**
   * A FILE'S SERVER, STARTED IF IT IS STOPPED OR FAILED (Claude Code's ensureServerStarted): one already starting is waited for
   * (its 2.1.330; until 2026-12-22 a call meanwhile was refused, "server is starting", FC3). A new process has none of the old
   * one's files open.
   */
  async ensureStarted(path) {
    const k = extname(path).toLowerCase(), names = this.byExt.get(k) || [];
    if (!names.length) return undefined;
    // (One that can't start gives way to the next server for the extension; with none started, the first one's error.)
    let first;
    for (const n of names) {
      const s = this.servers.get(n);
      try {
        if (s.starting) await s.starting;
        else if (s.state === "stopped" || s.state === "error") { for (const [u, m] of this.open) if (m === s.name) this.open.delete(u); await s.start(); }
        this.active.set(k, n);
        return s;
      } catch (e) { if (first === undefined) first = e; if (names.length === 1) throw e; }
    }
    this.active.delete(k);
    throw first;
  }
  touch(uri, name) { this.open.delete(uri); this.open.set(uri, name); }
  evict() {
    for (const [uri, name] of this.open) {
      if (this.open.size <= LSP_OPEN_MAX) return;
      this.open.delete(uri);
      const s = this.servers.get(name);
      if (s && s.state === "running") { try { s.notify("textDocument/didClose", { textDocument: { uri } }); } catch { /* closed with it */ } }
    }
  }
  nextVersion(uri) { const v = (this.versions.get(uri) || 0) + 1; this.versions.set(uri, v); return v; }
  async sendRequest(path, method, params) {
    const s = await this.ensureStarted(path);
    if (!s) return undefined;
    const uri = uriOf(path);
    if (this.open.get(uri) === s.name) this.touch(uri, s.name);
    return s.request(method, params);
  }
  // (A file's text to its server, as Claude Code sends it, and its errors in its words: "Failed to sync file open <path>: …".)
  // (`changed`: a written file's new text, sent even when a call that waited beside this one opened the file meanwhile.)
  async openFile(path, text, changed = false) {
    const s = await this.ensureStarted(path);
    if (!s) return;
    const uri = uriOf(path);
    if (this.open.get(uri) === s.name) { if (changed) return this.changeFile(path, text); this.touch(uri, s.name); return; }
    try { s.notify("textDocument/didOpen", { textDocument: { uri, languageId: languageOf(s.config, path), version: this.nextVersion(uri), text } }); } catch (e) { throw new Error("Failed to sync file open " + path + ": " + messageOf(e)); }
    this.touch(uri, s.name);
    this.evict();
  }
  async changeFile(path, text) {
    const s = this.serverForFile(path);
    const uri = uriOf(path);
    if (!s || s.state !== "running" || this.open.get(uri) !== s.name) return this.openFile(path, text, true);
    this.touch(uri, s.name);
    try { s.notify("textDocument/didChange", { textDocument: { uri, version: this.nextVersion(uri) }, contentChanges: [{ text }] }); } catch (e) { throw new Error("Failed to sync file change " + path + ": " + messageOf(e)); }
  }
  async saveFile(path) {
    const s = this.serverForFile(path);
    const uri = uriOf(path);
    if (!s || s.state !== "running" || this.open.get(uri) !== s.name) return;
    try { s.notify("textDocument/didSave", { textDocument: { uri } }); } catch (e) { throw new Error("Failed to sync file save " + path + ": " + messageOf(e)); }
  }
  isFileOpen(path) { const n = this.open.get(uriOf(path)); return n !== undefined && this.servers.get(n)?.state === "running"; }
  async shutdown(ms) { await Promise.allSettled([...this.servers.values()].filter((s) => s.state === "running" || s.state === "error" || s.state === "starting").map((s) => s.stop(ms))); this.open.clear(); }
}

/**
 * ONE LOOKUP, AS CLAUDE CODE'S TOOL DOES IT: the file opened in its server first (one over 10 MB is not), the request, and
 * for incomingCalls and outgoingCalls the call hierarchy item at the position first. Answers `{ result }`, `{ tooLarge }`,
 * `{ noServer }` or `{ noItem }`; a failure is thrown.
 */
export async function lookupIn(mgr, { file, operation, line, character, query }) {
  const { method, params } = requestFor({ operation, line, character, query }, file);
  if (!mgr.isFileOpen(file)) {
    // (A byte-order mark is no character of line 1, as an editor counts it: left out here as after a write. FC17, 2026-12-22.)
    const fh = await open(file, "r");
    let text;
    try { const st = await fh.stat(); if (st.size > LSP_FILE_MAX) return { tooLarge: Math.ceil(st.size / 1e6) }; text = (await fh.readFile({ encoding: "utf8" })).replace(/^\ufeff/, ""); } finally { await fh.close(); }
    await mgr.openFile(file, text);
  }
  let x = await mgr.sendRequest(file, method, params);
  if (x === undefined) return { noServer: true };
  if (operation === "incomingCalls" || operation === "outgoingCalls") {
    if (!x || !x.length) return { noItem: true };
    x = await mgr.sendRequest(file, operation === "incomingCalls" ? "callHierarchy/incomingCalls" : "callHierarchy/outgoingCalls", { item: x[0] });
  }
  return { result: x === undefined ? null : x };
}
const messageOf = (e) => String((e && e.message) || e);

// ── THE KEEPER: THE SERVERS KEPT RUNNING FOR THE CHAT ───────────────────────────────────────────────────────────────────
/**
 * NO IDLE STOP (Claude Code keeps a session's language servers until the session ends; the keeper ends with the chat's
 * machine). CODER_LSP_IDLE_MS is for the tests only: the keeper then stops after that long with nothing asked of it.
 */
const idleMs = () => { const v = Number(process.env.CODER_LSP_IDLE_MS); return Number.isFinite(v) && v > 0 ? v : 0; };
/**
 * ON WINDOWS (FC5 and FC6, 2026-12-22: no keeper ever ran there) a socket is a named pipe, which has no folder, and a folder's mode
 * says nothing: the pipe's name holds a secret kept in that folder, in the person's own profile, which Windows closes to its other
 * users, so none of them can answer in its place.
 */
async function pipeSecret(dir) {
  const f = join(dir, "pipe-key");
  try { await writeFile(f, randomBytes(24).toString("hex"), { flag: "wx", mode: 0o600 }); } catch (e) { if (!e || e.code !== "EEXIST") return ""; }
  // (Two starting at once: the one that lost reads what the other is still writing.)
  for (let i = 0; i < 20; i++) { const s = (await readFile(f, "utf8").catch(() => "")).trim(); if (/^[0-9a-f]{48}$/.test(s)) return s; await sleep(25); }
  return "";
}
/**
 * The keeper's socket for a project: in `$HOME/.coder-lsp`, a folder only this user may open (made so, and checked: a
 * plain folder of this user's, nothing for group or others), named for the project. Null where there is no such folder.
 * On Windows: a named pipe (pipeSecret).
 */
export async function socketFor(root, home = personHome(), platform = process.platform) {
  if (typeof home !== "string" || !isAbsolute(home)) return null;
  const dir = join(home, ".coder-lsp");
  try { await mkdir(dir, { mode: 0o700 }); } catch (e) { if (!e || e.code !== "EEXIST") return null; }
  let st;
  try { st = await lstat(dir); } catch { return null; }
  if (platform === "win32") {
    const key = st.isDirectory() ? await pipeSecret(dir) : "";
    return key ? "\\\\.\\pipe\\coder-lsp-" + createHash("sha256").update(key + "\0" + resolve(root).toLowerCase()).digest("hex").slice(0, 32) : null;
  }
  if (!st.isDirectory() || (typeof process.getuid === "function" && st.uid !== process.getuid()) || (st.mode & 0o077) !== 0) return null;
  const sock = join(dir, createHash("sha256").update(resolve(root)).digest("hex").slice(0, 16) + ".sock");
  return Buffer.byteLength(sock) <= 100 ? sock : null;
}
/** One request to the keeper and its answer (a line of JSON each way), or the connection's error. `ms`: 0 for no limit. */
export function askKeeper(sock, req, ms) {
  return new Promise((ok, no) => {
    let buf = "", done = false;
    const c = createConnection(sock);
    const end = (f, v) => { if (done) return; done = true; if (t) clearTimeout(t); try { c.destroy(); } catch { /* closed */ } f(v); };
    const t = ms > 0 ? setTimeout(() => end(no, Object.assign(new Error("no response after " + ms + "ms"), { code: "ETIMEDOUT" })), ms) : null;
    c.setEncoding("utf8");
    c.on("connect", () => c.write(JSON.stringify(req) + "\n"));
    c.on("data", (d) => {
      buf += d;
      if (buf.length > 256 << 20) return end(no, new Error("the answer is too big"));
      const k = buf.indexOf("\n");
      if (k >= 0) { try { end(ok, JSON.parse(buf.slice(0, k))); } catch (e) { end(no, e); } }
    });
    c.on("error", (e) => end(no, e));
    c.on("close", () => end(no, Object.assign(new Error("the keeper closed the connection"), { code: "ECONNRESET" })));
  });
}
/**
 * THE KEEPER'S PROGRAM, as Coder's service starts it (server.mjs): `node --no-warnings coder-lspd.mjs <project>`, its input and
 * output nowhere (it prints nothing, and Coder's service holds nothing of it open). (Under node's test runner only, the keeper
 * a test's turn starts stops after 3 seconds with nothing to do, so it never outlives the test.)
 */
// (Started with the program that runs Coder itself, never a bare `node` the person may not have: coder-own.mjs, 2026-12-04.)
export const KEEPER_SCRIPT = fileURLToPath(new URL("./coder-lspd.mjs", import.meta.url));
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
export const keeperCommand = (root) => (process.env.NODE_TEST_CONTEXT ? "CODER_LSP_IDLE_MS=3000 " : "") + "ELECTRON_RUN_AS_NODE=1 exec " + shArg(process.execPath) + " --no-warnings " + shq(KEEPER_SCRIPT) + " " + shq(resolve(root)) + " </dev/null >/dev/null 2>&1";
/** The same with no shell, for Windows (Git Bash may not be there, and the `bash` on its PATH may be another system's): execIn's `direct`. */
export const keeperDirect = (root) => ({ file: process.execPath, args: ["--no-warnings", KEEPER_SCRIPT, resolve(root)], env: { ELECTRON_RUN_AS_NODE: "1", ...(process.env.NODE_TEST_CONTEXT ? { CODER_LSP_IDLE_MS: "3000" } : {}) } });
/** Waits until a keeper just started answers, `ms` at most (Node takes its time to start on a busy computer): whether it does. `alive`: it still runs. */
export async function keeperReady(root, { home = personHome(), ms = 5000, alive = () => true } = {}) {
  const sock = await socketFor(root, home), end = Date.now() + ms;
  while (sock && Date.now() < end) {
    try { await askKeeper(sock, { op: "ping" }, 1000); return true; } catch { if (!alive()) return false; }
    await sleep(50);
  }
  return false;
}
/**
 * DOES A CALL NEED THE CHAT'S KEEPER (Coder's service starts it first, as Claude Code starts a server the first time a file it
 * handles is looked up, written or edited): a lookup, or a write or an edit, of a file one of the servers takes.
 */
export function needsKeeper(name, args, servers = LSP_SERVERS) {
  const p = name === "lsp" ? args && args.filePath : name === "write" || name === "edit" ? args && args.path : null;
  // (Trimmed, as the tool takes its path: round 6, coder-tools.mjs toolPath.)
  return typeof p === "string" && !!serverFor(p.trim(), servers);
}
/**
 * THE KEEPER'S ANSWER, when one runs for the project, or null when none answers (no private folder, none started, or it is
 * closing). A call never starts one: Coder's service does (server.mjs).
 */
export async function keeperCall(root, req, ms = 0) {
  const sock = await socketFor(root);
  if (!sock) return null;
  try { const r = await askKeeper(sock, req, ms); return r && r.closing === true ? null : r; } catch (e) { if (e && ["ENOENT", "ECONNREFUSED"].includes(e.code)) return null; throw e; }
}
/** The keeper of a project, stopped (its servers shut down first): for the tests. */
export async function stopKeeper(root) { const sock = await socketFor(root); if (!sock) return false; try { await askKeeper(sock, { op: "stop" }, 10_000); return true; } catch { return false; } }

/**
 * A REQUEST TO THE KEEPER: "lookup" (one call of the tool), "sync" (a file just written or edited: what was sent for it is
 * forgotten, and its new text sent to its server, as Claude Code sends it, without waiting), "take" (what the servers reported
 * since, and the warnings for servers that could not start: Coder's loop takes them once per step), "ping", "stop".
 */
export async function keeperAnswer(mgr, req) {
  const op = req && req.op;
  if (op === "ping") return { ok: true, pid: process.pid, root: mgr.root };
  if (op === "take") return { ok: true, pending: mgr.registry.takePending(), notices: mgr.takeNotices() };
  if (op === "stop") return { ok: true };
  if (op === "lookup") {
    let r;
    try { r = await lookupIn(mgr, req); } catch (e) { r = { error: messageOf(e) }; }
    return { ok: true, ...r };
  }
  if (op === "sync") {
    const file = driveUp(resolve(String(req.file || ""))), text = String(req.text ?? "");
    if (!serverFor(file, mgr.configs)) return { ok: true };
    mgr.registry.clearDeliveredForFile(file);
    mgr.registry.clearPendingForFile(file);
    mgr.changeFile(file, text).then(() => mgr.saveFile(file)).catch(() => {});
    return { ok: true };
  }
  return { ok: false, error: "unknown request" };
}

/**
 * THE KEEPER ITSELF (coder-lspd.mjs runs it): one project's servers, on its socket, until it is stopped or its machine stops.
 * `memCg`: the chat's memory cgroup when language servers are under its cap (Coder's service says so: CODER_LSP_MEMCG).
 */
export async function serveKeeper(root, sock, { idle = idleMs(), exit = (c) => process.exit(c), memCg = String(process.env.CODER_LSP_MEMCG || "") } = {}) {
  const cg = memCg.startsWith("/sys/fs/cgroup/") ? memCg : "";
  // (The plugins' servers read again before each request: a plugin turned on or off, or installed, changes them from the next
  // call. The servers of the old set are stopped; what they reported and not yet taken is kept. 2026-12-09.)
  let configs = serversFor(root), sig = JSON.stringify(configs);
  let mgr = new LspManager(root, { servers: configs, memCg: cg });
  const current = () => {
    const now = serversFor(root), n = JSON.stringify(now);
    if (n === sig) return mgr;
    const old = mgr;
    sig = n; configs = now;
    mgr = new LspManager(root, { servers: now, registry: old.registry, memCg: cg });
    old.shutdown(LSP_STOP_MS).catch(() => {});
    return mgr;
  };
  let busy = 0, timer = null, closing = false;
  const server = createServer((c) => {
    let buf = "";
    c.setEncoding("utf8");
    c.on("error", () => {});
    c.on("data", async (d) => {
      buf += d;
      const k = buf.indexOf("\n");
      if (k < 0) { if (buf.length > 64 << 20) c.destroy(); return; }
      const line = buf.slice(0, k);
      buf = "";
      c.removeAllListeners("data");
      if (closing) { try { c.end(JSON.stringify({ ok: false, closing: true }) + "\n"); } catch { /* the caller left */ } return; }
      busy++; if (timer) { clearTimeout(timer); timer = null; }
      let ans;
      try { const req = JSON.parse(line); ans = await keeperAnswer(req && req.op !== "stop" && req.op !== "ping" ? current() : mgr, req); if (req && req.op === "stop") setImmediate(() => close(0)); } catch (e) { ans = { ok: false, error: messageOf(e) }; }
      busy--; arm();
      try { c.end(JSON.stringify(ans) + "\n"); } catch { /* the caller left */ }
    });
  });
  // CLOSING: its socket goes first (a call from then on finds no keeper), the answers under way are given, then its servers
  // are shut down (shutdown, then exit, LSP_STOP_MS at most) and it ends.
  const close = async (code) => {
    if (closing) return; closing = true;
    if (timer) { clearTimeout(timer); timer = null; }
    try { server.close(); } catch { /* closed */ }
    await unlink(sock).catch(() => {});
    for (let i = 0; busy > 0 && i < 400; i++) await sleep(25);
    await mgr.shutdown(LSP_STOP_MS).catch(() => {});
    await sleep(50);
    exit(code);
  };
  const arm = () => { if (timer) clearTimeout(timer); timer = null; if (!idle || busy || closing) return; timer = setTimeout(() => close(0), idle); };
  const listen = () => new Promise((ok, no) => { server.once("error", no); server.listen(sock, () => { server.removeListener("error", no); ok(); }); });
  try { await listen(); } catch (e) {
    if (!e || e.code !== "EADDRINUSE") throw e;
    // Another keeper may already serve this project: if it answers, this one is not needed; if not, its socket is stale.
    try { await askKeeper(sock, { op: "ping" }, 1000); return exit(0); } catch { /* stale */ }
    await unlink(sock).catch(() => {});
    await listen();
  }
  arm();
  return { server, get mgr() { return mgr; }, close };
}

// ── THE TOOL ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A RESULT OVER 100,000 CHARACTERS (Claude Code's maxResultSizeChars for LSP): saved whole in Coder's scratch folder, and
 * Grok told where, with its start, in Claude Code's words ("<persisted-output>\nOutput too large (…). Full output saved to:
 * …\n\nPreview (first 2KB):\n…\n...\n</persisted-output>").
 */
export async function persisted(text, dir) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, "lsp-" + randomUUID().replace(/-/g, "").slice(0, 9) + ".txt");
  await writeFile(file, text, { flag: "wx", mode: 0o644 });
  const lastBreak = text.slice(0, 2000).lastIndexOf("\n");
  return "<persisted-output>\nOutput too large (" + kbSize(text.length) + "). Full output saved to: " + file + "\n\nPreview (first 2KB):\n" + text.slice(0, lastBreak > 1000 ? lastBreak : 2000) + "\n...\n</persisted-output>";
}

/**
 * ON THE OWNER'S COMPUTER, A FILE WHOSE LANGUAGE SERVER IS NOT INSTALLED (live test 1204, item 2): the answer starts with Claude
 * Code's words for a file no server takes ("No LSP server available for file type: .js", what its tool says when no code
 * intelligence plugin is installed for the language), then says plainly which program is missing and how to install it
 * (the commands its typescript-lsp and pyright-lsp plugins' pages give). The cloud's machines came with both servers, so
 * there a missing program stays an error ("Error performing hover: Executable not found in $PATH: …").
 */
const NOT_FOUND = /Executable not found in \$PATH: "/;
export const LSP_INSTALL = Object.freeze({ typescript: "npm install -g typescript-language-server typescript", pyright: "npm install -g pyright (or: pip install pyright)" });
/**
 * HOW TO INSTALL A PLUGIN SERVER'S PROGRAM, for the programs of the code intelligence plugins in Go Farther's marketplace whose
 * pages give one command (the reference's code-intelligence table and the plugins' READMEs); any other program: its plugin's page.
 */
export const LSP_PROGRAM_INSTALL = Object.freeze({
  "typescript-language-server": LSP_INSTALL.typescript, "pyright-langserver": LSP_INSTALL.pyright,
  gopls: "go install golang.org/x/tools/gopls@latest", "rust-analyzer": "rustup component add rust-analyzer",
  intelephense: "npm install -g intelephense", "ruby-lsp": "gem install ruby-lsp", "csharp-ls": "dotnet tool install --global csharp-ls",
});
/** `program`: the one named in the error (a plugin's server that could not start), when it is known. */
export function notInstalledText(path, servers = LSP_SERVERS, program = "") {
  const s = serverFor(path, servers), ext = extname(String(path || ""));
  if (!s) return "No LSP server available for file type: " + ext;
  const cands = Object.entries(servers).filter(([, c]) => Object.keys(c.extensionToLanguage).some((e) => e.toLowerCase() === ext.toLowerCase())).map(([name, c]) => ({ name, ...c }));
  const x = cands.find((c) => c.command === program) || s;
  const cmd = basename(String(x.command));
  if (x.plugin) {
    const how = LSP_PROGRAM_INSTALL[cmd];
    return "No LSP server available for file type: " + ext + ". The plugin \"" + x.plugin + "\" gives a language server for it, but its program \"" + x.command + "\" was not found on the PATH of this computer. Install it" + (how ? " (" + how + ")" : " (its plugin's page says how)") + ", then try again; until then use grep and read.";
  }
  return "No LSP server available for file type: " + ext + ". No language server for it is installed on this computer: its program \"" + x.command + "\" was not found on the PATH. To turn code intelligence on for these files, install it (" + LSP_INSTALL[x.name] + "), then try again; until then use grep and read.";
}
/**
 * THE LSP TOOL (coder-tools.mjs runs it, as the AI's user in the project): `{ text, facts }`: the answer for Grok, and Claude
 * Code's result object for the hooks ({ operation, result, filePath, resultCount, fileCount }). Its input and its file were
 * checked before the call's hooks (checkInput, fileProblem); `inside` keeps the file inside the project (Coder's own rule,
 * kept: no file outside it, none in .git); `root` is the project's folder (the servers' workspace), `base` the folder Grok's
 * commands are in (paths in answers are named from there), `scratch` where a long answer is kept, `callMs` how long it waits
 * for the keeper (0: as long as its run may last). A check that refuses throws (Grok gets "error: …"); every other answer is a
 * result, as in Claude Code ("Error performing hover: …").
 */
export async function runLsp(args, { root, base = root, inside = async (p) => ({ abs: resolve(base, p) }), scratch = "/tmp/coder-scratch", callMs = 0, check, local = process.env.CODER_LOCAL === "1" } = {}) {
  const v = checkInput(args);
  if (v.error) throw new Error(v.error.replace(/^error: /, ""));
  const a = v.args;
  // (An empty path is the folder the commands are in, as Claude Code resolves it: not a file.)
  const { abs } = a.filePath === "" ? { abs: base } : await inside(a.filePath);
  const answer = (result, counts = {}) => ({ text: result, facts: { operation: a.operation, result, filePath: a.filePath, ...counts } });
  const req = { op: "lookup", file: abs, operation: a.operation, line: a.line, character: a.character, ...(a.query !== undefined ? { query: a.query } : {}) };
  let got;
  const servers = serversFor(root);
  if (!serverFor(abs, servers)) {
    // (No server takes it: Claude Code opens it all the same, so a file over 10 MB is said so first.)
    try { const fh = await open(abs, "r"); try { const st = await fh.stat(); got = st.size > LSP_FILE_MAX ? { tooLarge: Math.ceil(st.size / 1e6) } : { noServer: true }; } finally { await fh.close(); } } catch (e) { got = { error: messageOf(e) }; }
  } else {
    try { got = await keeperCall(root, req, callMs); } catch (e) { got = { ok: true, error: messageOf(e) }; }
    if (!got) {
      // NO KEEPER HERE: the server for this one call, started, asked and stopped.
      const mgr = new LspManager(root, { servers });
      try { got = { ok: true, ...(await lookupIn(mgr, req).catch((e) => ({ error: messageOf(e) }))) }; } finally { await mgr.shutdown(LSP_STOP_MS).catch(() => {}); }
    }
  }
  if (local && got.error !== undefined && NOT_FOUND.test(String(got.error))) return answer(notInstalledText(abs, servers, (/Executable not found in \$PATH: "([^"]*)"/.exec(String(got.error)) || [])[1] || ""));
  if (got.error !== undefined) return answer("Error performing " + a.operation + ": " + got.error);
  if (got.tooLarge) return answer("File too large for LSP analysis (" + got.tooLarge + "MB exceeds 10MB limit)");
  if (got.noServer) return answer("No LSP server available for file type: " + extname(abs));
  if (got.noItem) return answer(NO_CALL_ITEM, { resultCount: 0, fileCount: 0 });
  try {
    // (Git asked from the folder the commands are in, as Claude Code's tool asks from its current folder: its `ue()`, 2.1.325.
    // From the project's folder, a lookup made in another of the chat's repositories had git refuse every path. Round 3.)
    const x = await filterResult(a.operation, got.result, base, check);
    const { formatted, resultCount, fileCount } = formatResult(a.operation, x, base);
    return { text: formatted.length > LSP_RESULT_MAX ? await persisted(formatted, scratch) : formatted, facts: { operation: a.operation, result: formatted, filePath: a.filePath, resultCount, fileCount } };
  } catch (e) { return answer("Error performing " + a.operation + ": " + messageOf(e)); }
}

/**
 * AFTER A WRITE OR AN EDIT (Claude Code: "each time Claude edits or writes a file the server handles, Claude gets the errors
 * and warnings the server reports"): what was sent for the file is forgotten, and its new text goes to its server (started
 * for it the first time) through the chat's keeper, as Claude Code's Write and Edit send it: without waiting for its report,
 * which Coder's loop takes at its next step (takeNews). True when the keeper took it.
 */
export async function syncAfterWrite({ abs, text }, { root } = {}) {
  if (!serverFor(abs, serversFor(root)) || typeof text !== "string" || text.length > LSP_FILE_MAX) return false;
  // (The keeper answers at once; at most 10 seconds for one that does not, so a write never waits on it.)
  try { const got = await keeperCall(root, { op: "sync", file: abs, text }, 10_000); return !!(got && got.ok); } catch { return false; }
}

/**
 * WHAT WAITS IN THE KEEPER FOR CODER'S NEXT STEP (Claude Code 2.1.325 gathers its LSP diagnostics attachment at every step,
 * after whatever tool ran, and with the next prompt; it never waits for a report): the servers' reports not yet taken, as
 * Claude Code's note for Grok (`note`) and its row for the chat (`shown`, paths named from `base`), and the warnings for
 * servers that could not start (`notices`, for the owner: `{ name, code, reason }`). Null when no keeper answers.
 */
export async function takeNews(root, { base = root, ms = 10_000 } = {}) {
  let got;
  try { got = await keeperCall(root, { op: "take" }, ms); } catch { return null; }
  if (!got || !got.ok) return null;
  const files = (Array.isArray(got.pending) ? got.pending : []).flatMap((p) => (p && Array.isArray(p.files) ? p.files : []));
  const notices = (Array.isArray(got.notices) ? got.notices : []).filter((n) => n && typeof n === "object").slice(0, 10).map((n) => ({ name: String(n.name ?? ""), code: String(n.code ?? ""), reason: String(n.reason ?? "").slice(0, 2000), ...(typeof n.plugin === "string" && typeof n.command === "string" ? { plugin: n.plugin.slice(0, 100), command: n.command.slice(0, 300) } : {}) }));
  return { note: files.length ? diagnosticsNote(files) : "", shown: files.length ? diagnosticsShown(files, base) : null, notices };
}
