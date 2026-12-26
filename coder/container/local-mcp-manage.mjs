// ADDING AND REMOVING A LOCAL CHAT'S MCP SERVERS FROM THE PAGE (2026-12-09; Claude Code's MCP docs, mcp.md: `claude mcp add`,
// `claude mcp remove`, the scopes "local", "project" and "user", and /mcp). Until now a server on this computer could only be
// added by editing a file by hand; the Connectors page, /mcp and `/mcp add` now write the same files local-mcp.mjs reads:
//   - local   (just me, this project): ~/.coder.json, under "projects" → the folder → "mcpServers"
//   - project (shared with the project): .mcp.json at the folder's root, the file teammates get with the code
//   - user    (all my projects): ~/.coder.json's own "mcpServers"
// Every other key in those files is kept as it was. A server's "keys" are its env (a command on this computer) or its headers
// (a web server); they are written into the file as typed, as `claude mcp add -e` and `--header` do.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { RESERVED_NAMES } from "./local-mcp.mjs";

export const SCOPES = Object.freeze(["local", "project", "user"]);
/** Where each scope is saved, as the page says it (Coder's own .coder paths; .mcp.json is the shared file in the folder). */
export const SAVED_IN = Object.freeze({ local: "This project, just you (~/.coder.json)", project: "This project, shared (.mcp.json in the folder)", user: "All your projects (~/.coder.json)", plugin: "A plugin", account: "Your account" });
export const NAME_RE = /^[A-Za-z0-9_-]{1,48}$/;
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,60}$/;
const HEADER_RE = /^[A-Za-z0-9-]{1,60}$/;

const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
function readObj(f) {
  try { if (!existsSync(f) || !statSync(f).isFile()) return {}; const j = JSON.parse(readFileSync(f, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}
function writeObj(f, j, mode = 0o600) {
  mkdirSync(dirname(f), { recursive: true });
  const tmp = f + ".coder-tmp-" + process.pid;
  writeFileSync(tmp, JSON.stringify(j, null, 2) + "\n", { mode });
  renameSync(tmp, f);
}

/** The file a scope is saved in. */
export function fileFor(scope, { home = "", folder = "" } = {}) {
  if (scope === "project") return folder ? join(folder, ".mcp.json") : "";
  if (scope === "local" || scope === "user") return home ? join(home, ".coder.json") : "";
  return "";
}

/**
 * One server as the page sends it → `{ config }` or `{ error }`. `kind`: "web" (a url; `transport` "sse" for an SSE server,
 * else streamable HTTP) or "computer" (a command and its args, run on this computer). `keys`: { NAME: value } for a command's
 * env, { Header-Name: value } for a web server's headers.
 */
// (`clientId` and `callbackPort`, 2026-12-15; Claude Code's `--client-id` and `--callback-port`, "These flags only apply to
// HTTP and SSE transports"): saved in the config's `oauth` object, as `claude mcp add-json` takes them. The client secret is
// never in the config: local-mcp.mjs keeps it in ~/.coder/mcp-auth.json.)
export const PORT_WHY = "The sign-in port is a number from 1 to 65535.";
// (`scopes`, 2026-12-15: Claude Code's oauth.scopes, "a single space-separated string" (RFC 6749 §3.3), requested in place of
// the discovered ones. Claude Code's `mcp add` has no flag for it, so neither has `/mcp add`; the pop-up has a field.)
export const SCOPES_WHY = "Scopes are words separated by spaces, with no quotes or backslashes.";
export function cleanScopes(raw) {
  const w = String(raw ?? "").trim().split(/\s+/).filter(Boolean);
  if (w.some((x) => !/^[\x21\x23-\x5b\x5d-\x7e]{1,200}$/.test(x)) || w.length > 50) return null;
  return w.join(" ");
}
export function oauthOf({ clientId, callbackPort, scopes } = {}) {
  const cid = String(clientId ?? "").trim();
  if (cid && !/^[\x21-\x7e]{1,300}$/.test(cid)) return { error: "A Client ID is one word, with no spaces." };
  const raw = String(callbackPort ?? "").trim();
  const port = raw ? Number(raw) : 0;
  if (raw && !(/^\d+$/.test(raw) && port >= 1 && port <= 65535)) return { error: PORT_WHY };
  const sc = cleanScopes(scopes);
  if (sc === null) return { error: SCOPES_WHY };
  return { oauth: { ...(cid ? { clientId: cid } : {}), ...(port ? { callbackPort: port } : {}), ...(sc ? { scopes: sc } : {}) } };
}
export function checkServer({ name, kind, url, command, args, keys, transport, clientId, callbackPort, scopes } = {}) {
  const n = String(name || "").trim();
  if (!NAME_RE.test(n)) return { error: "A name uses letters, digits, - and _ only (up to 48)." };
  if (n === "__proto__" || RESERVED_NAMES.some((r) => r.toLowerCase() === n.toLowerCase())) return { error: "\"" + n + "\" is a reserved name: pick another." };
  const k = obj(keys);
  if (kind === "web") {
    const u = String(url || "").trim();
    let ok = false; try { ok = /^https?:$/.test(new URL(u).protocol); } catch { ok = false; }
    if (!ok) return { error: "The web address must start with https:// (or http:// for one on this computer)." };
    const headers = {};
    for (const [h, v] of Object.entries(k)) { if (!HEADER_RE.test(h)) return { error: "\"" + h + "\" is not a header name." }; headers[h] = String(v); }
    const oa = oauthOf({ clientId, callbackPort, scopes });
    if (oa.error) return oa;
    return { config: { type: transport === "sse" ? "sse" : "http", url: u, ...(Object.keys(headers).length ? { headers } : {}), ...(Object.keys(oa.oauth).length ? { oauth: oa.oauth } : {}) } };
  }
  if (kind === "computer") {
    const c = String(command || "").trim();
    if (!c) return { error: "Type the command that starts the server." };
    if (String(clientId ?? "").trim() || String(callbackPort ?? "").trim() || String(scopes ?? "").trim()) return { error: "Your own OAuth client and the sign-in port are for a web address only." };
    const a = Array.isArray(args) ? args.map(String) : [];
    const env = {};
    for (const [e, v] of Object.entries(k)) { if (!KEY_RE.test(e)) return { error: "\"" + e + "\" is not a variable name." }; env[e] = String(v); }
    return { config: { type: "stdio", command: c, args: a, ...(Object.keys(env).length ? { env } : {}) } };
  }
  return { error: "Pick Web or This computer." };
}

/** Saves a server in a scope's file. `replace`: a server of that name there is replaced, else it is an error. → { ok, file } | { ok: false, why } */
export function addServer({ home = "", folder = "", scope = "local", name, config, replace = false } = {}) {
  if (!SCOPES.includes(scope)) return { ok: false, why: "Save it for this project (just you), this project (shared) or all your projects." };
  const file = fileFor(scope, { home, folder });
  if (!file) return { ok: false, why: "There is no folder to save it in." };
  const j = readObj(file);
  if (!j) return { ok: false, why: file + " could not be read as JSON: fix it first." };
  const holder = scope === "local" ? (j.projects = obj(j.projects), j.projects[folder] = obj(j.projects[folder])) : j;
  holder.mcpServers = obj(holder.mcpServers);
  if (Object.hasOwn(holder.mcpServers, name) && !replace) return { ok: false, why: "A connector named " + name + " is already saved there. Remove it first, or pick another name." };
  holder.mcpServers[name] = config;
  try { writeObj(file, j, scope === "project" ? 0o644 : 0o600); } catch (e) { return { ok: false, why: "It could not be saved: " + String((e && e.message) || e) }; }
  return { ok: true, file };
}

/** Removes a server from a scope's file. → { ok, file } | { ok: false, why } */
export function removeServer({ home = "", folder = "", scope, name } = {}) {
  if (!SCOPES.includes(scope)) return { ok: false, why: "Only connectors saved in your MCP settings or the folder's .mcp.json can be removed here." };
  const file = fileFor(scope, { home, folder });
  const j = file ? readObj(file) : null;
  if (!j) return { ok: false, why: "Its file could not be read." };
  const holder = scope === "local" ? obj(obj(j.projects)[folder]) : j;
  if (!holder.mcpServers || !Object.prototype.hasOwnProperty.call(holder.mcpServers, name)) return { ok: false, why: "No connector named " + name + " is saved there." };
  delete holder.mcpServers[name];
  try { writeObj(file, j, scope === "project" ? 0o644 : 0o600); } catch (e) { return { ok: false, why: "It could not be saved: " + String((e && e.message) || e) }; }
  return { ok: true, file };
}

/** Splits a typed line into words: spaces separate, "double" and 'single' quotes keep spaces, \ escapes outside single quotes. */
// (On Windows \ is a path's own: it stays, and escapes only a double quote. 2026-12-26.)
export function words(line, platform = process.platform) {
  const win = platform === "win32";
  const out = []; let cur = "", q = "", any = false;
  const s = String(line || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (win && ch === "\\" && !(s[i + 1] === "\"" && q !== "'" && !(q && (i + 2 >= s.length || /\s/.test(s[i + 2]))))) { cur += ch; any = true; continue; }
    if (q) { if (ch === q) q = ""; else if (ch === "\\" && q === "\"" && i + 1 < s.length) cur += s[++i]; else cur += ch; continue; }
    if (ch === "\"" || ch === "'") { q = ch; any = true; continue; }
    if (ch === "\\" && i + 1 < s.length) { cur += s[++i]; any = true; continue; }
    if (/\s/.test(ch)) { if (cur || any) out.push(cur); cur = ""; any = false; continue; }
    cur += ch; any = true;
  }
  if (cur || any) out.push(cur);
  return out;
}

/**
 * `/mcp add` as `claude mcp add` takes it: `[--scope local|project|user] [--transport http|sse|stdio] [-e KEY=value]...
 * [-H "Name: value"]... [--client-id ID] [--client-secret] [--callback-port PORT] <name> <url | command [args...]>` (a "--"
 * before the command keeps its own flags its own). A first word that is a web address is a web server, anything else a command
 * on this computer. `--client-secret` takes no value, as Claude Code's (which asks for it with masked input): the page asks
 * for it in a box, or MCP_CLIENT_SECRET is read (Claude Code's "CI / env var" way).
 * → { name, scope, kind, url?, command?, args?, keys, transport, clientId?, clientSecret?: true, callbackPort? } | { error }
 */
// (Options after a web address count too, as Claude Code's own examples have them; after a command they are the command's. 2026-12-26.)
export function parseMcpAdd(line, { platform = process.platform } = {}) {
  const w = words(line, platform);
  const usage = "Use /mcp add <name> <web address or command>, e.g. /mcp add docs https://example.com/mcp or /mcp add files npx -y some-server.";
  let scope = "local", transport = "", clientId = "", clientSecret = false, callbackPort = "";
  const env = {}, headers = {};
  const rest = [];
  let i = 0;
  for (; i < w.length; i++) {
    const a = w[i];
    if (rest.length === 2) { if (!a.startsWith("-") || a === "--") return { error: "\"" + a.slice(0, 80) + "\" after the web address is not an option. " + usage }; }
    else if (rest.length === 1 && !a.startsWith("-")) { if (/^https?:\/\//i.test(a) && transport !== "stdio") { rest.push(a); continue; } break; }
    if (a === "--") { i++; break; }
    const val = () => (i + 1 < w.length ? w[++i] : null);
    const eq = /^(--[a-z-]+)=(.*)$/.exec(a);
    const flag = eq ? eq[1] : a;
    const v = eq ? eq[2] : null;
    if (flag === "--scope" || flag === "-s") { scope = String(v ?? val() ?? ""); continue; }
    if (flag === "--transport" || flag === "-t") { transport = String(v ?? val() ?? "").toLowerCase(); continue; }
    if (flag === "--env" || flag === "-e") { const kv = String(v ?? val() ?? ""); const m = /^([^=]+)=(.*)$/.exec(kv); if (!m) return { error: "-e takes KEY=value." }; env[m[1]] = m[2]; continue; }
    if (flag === "--client-id") { clientId = String(v ?? val() ?? ""); if (!clientId) return { error: "--client-id takes the Client ID." }; continue; }
    if (flag === "--client-secret") { if (v !== null) return { error: "--client-secret takes no value: type it in the box that opens, not in the chat." }; clientSecret = true; continue; }
    if (flag === "--callback-port") { callbackPort = String(v ?? val() ?? ""); if (!/^\d+$/.test(callbackPort)) return { error: PORT_WHY }; continue; }
    if (flag === "--header" || flag === "-H") { const kv = String(v ?? val() ?? ""); const m = /^([^:]+):\s*(.*)$/.exec(kv); if (!m) return { error: "-H takes \"Name: value\"." }; headers[m[1].trim()] = m[2]; continue; }
    if (a.startsWith("-") && rest.length !== 1) return { error: "Unknown option " + a + ". " + usage };
    rest.push(a);
  }
  const tail = [...rest, ...w.slice(i)];
  if (tail.length < 2) return { error: usage };
  if (!SCOPES.includes(scope)) return { error: "--scope is local, project or user." };
  const [name, first, ...more] = tail;
  const isUrl = /^https?:\/\//i.test(first) && transport !== "stdio";
  const own = { ...(clientId ? { clientId } : {}), ...(clientSecret ? { clientSecret: true } : {}), ...(callbackPort ? { callbackPort } : {}) };
  if (isUrl) return { name, scope, kind: "web", url: first, keys: headers, transport: transport === "sse" ? "sse" : "http", ...own };
  if (transport === "http" || transport === "sse") return { error: "--transport " + transport + " needs a web address." };
  if (Object.keys(own).length) return { error: "--client-id, --client-secret and --callback-port are for a web address only." };
  return { name, scope, kind: "computer", command: first, args: more, keys: env, transport: "stdio" };
}

/**
 * IMPORT FROM ANOTHER APP'S SETTINGS (owner, 2026-12-09; the reference app's `mcp add-from-claude-desktop`, mcp.md "Import
 * MCP servers from Claude Desktop"): the other desktop app's config file, read from its standard place on a Mac
 * (~/Library/Application Support/Claude/claude_desktop_config.json) or Windows (%APPDATA%\Claude\...). Not on Linux, as the
 * reference's own import works only on macOS and WSL. → the file's path, or "" where there is none to look for.
 */
export function otherAppConfigPath({ home = "", platform = process.platform, env = {} } = {}) {
  if (!home) return "";
  if (platform === "darwin") return join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (platform === "win32") return join((env && env.APPDATA) || join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  return "";
}

/** The servers in that file, each { name, kind, shown, ok, why? }: a name with characters other than letters, digits, - and _ can't be imported. */
export function importableServers(opts = {}) {
  const file = otherAppConfigPath(opts);
  if (!file) return { ok: false, why: "Importing from another app's settings works on a Mac or Windows computer only.", servers: [] };
  if (!existsSync(file)) return { ok: true, file, servers: [] };
  const j = readObj(file);
  if (!j) return { ok: false, why: "The other app's settings file could not be read as JSON.", file, servers: [] };
  const servers = Object.entries(obj(j.mcpServers)).filter(([, c]) => c && typeof c === "object" && !Array.isArray(c)).map(([name, c]) => {
    const web = typeof c.url === "string" && !c.command;
    const shown = (web ? String(c.url) : [String(c.command || ""), ...(Array.isArray(c.args) ? c.args.map(String) : [])].join(" ")).slice(0, 300);
    const bad = !NAME_RE.test(name) ? "Its name has characters other than letters, numbers, - and _, so it can't be imported." : RESERVED_NAMES.includes(name) ? "That name is reserved." : (!web && !c.command) ? "It has no command or web address." : "";
    return { name, kind: web ? "web" : "computer", shown, ok: !bad, ...(bad ? { why: bad } : {}), config: c };
  });
  return { ok: true, file, servers };
}

/**
 * Saves the picked servers in a scope's file: a name already saved there gets a numerical suffix (server_1), as the
 * reference does; a name that can't be imported is reported and the rest still go in. → { ok, added, skipped: [{ name, why }] }
 */
export function importServers({ home = "", folder = "", scope = "local", names = [], platform = process.platform, env = {} } = {}) {
  const list = importableServers({ home, platform, env });
  if (!list.ok) return { ok: false, why: list.why, added: [], skipped: [] };
  const file = fileFor(scope, { home, folder });
  const j = file ? readObj(file) : null;
  const holder = j ? (scope === "local" ? obj(obj(j.projects)[folder]) : j) : {};
  const taken = new Set(Object.keys(obj(holder.mcpServers)));
  const added = [], skipped = [];
  for (const n of (Array.isArray(names) ? names : []).map(String)) {
    const s = list.servers.find((x) => x.name === n);
    if (!s) { skipped.push({ name: n, why: "Not in the other app's settings." }); continue; }
    if (!s.ok) { skipped.push({ name: n, why: s.why }); continue; }
    let name = n, i = 1;
    while (taken.has(name)) name = n + "_" + i++;
    const w = addServer({ home, folder, scope, name, config: s.config });
    if (!w.ok) { skipped.push({ name: n, why: w.why }); continue; }
    taken.add(name); added.push(name);
  }
  return { ok: true, added, skipped };
}
