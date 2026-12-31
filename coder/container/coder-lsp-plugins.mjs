// LANGUAGE SERVERS FROM A LOCAL CHAT'S PLUGINS (owner-approved, 2026-12-09). The reference app's code intelligence plugins
// (its plugins/code-intelligence.md, plugins/components.md "LSP servers", plugins/manifest-reference.md `lspServers`): a plugin
// "tells Claude Code which command starts the language server and which file extensions it handles"; the person installs the
// program. What is read, for each plugin installed and turned on in this folder's chat (local-plugins.mjs installedFor,
// enabledPluginsFor):
//   - `.lsp.json` at the plugin's root first ("The file maps each server name directly to its configuration, with no wrapper
//     object around the map"), then the manifest's `lspServers` ("a `.json` file path, an inline map of server name to config,
//     or an array of either"), then, for a plugin whose marketplace entry declares them (the official *-lsp plugins are
//     `"strict": false` and carry their servers in the entry), the entry's, saved with the install. "A server name declared
//     later replaces an earlier one."
//   - Each config is strict: `command` and `extensionToLanguage` (at least one extension, each starting with ".") required, the
//     other known fields allowed, any other key an error. A file with an invalid entry is skipped whole ("Invalid LSP server
//     config for ".lsp.json"" … "Claude Code skips the file").
//   - A server file path that is absolute or has a ".." part is not read ("lsp-servers path not read: … is absolute or has a
//     ".." part").
//   - ${CLAUDE_PLUGIN_ROOT}, ${CLAUDE_PLUGIN_DATA}, ${CLAUDE_PROJECT_DIR} and ${user_config.KEY} in `command`, `args`, `env`,
//     `workspaceFolder` (and in `initializationOptions` and `settings`, the reference's changelog: "receiving literal
//     ${user_config.*} and ${CLAUDE_PLUGIN_ROOT} placeholders ... instead of substituted values or manifest defaults"); the
//     server's process gets CLAUDE_PLUGIN_ROOT, CLAUDE_PLUGIN_DATA and CLAUDE_PROJECT_DIR.
// Only in a local chat: "In cloud sessions, Claude Code doesn't start plugin language servers".
import { readFileSync, statSync } from "node:fs";
import { join, resolve, isAbsolute, sep } from "node:path";
import { isFullPath } from "./coder-winpath.mjs";
import { installedFor, enabledPluginsFor, pluginDataDir, pluginOptionValues, startOk, syncedLspIndex } from "./local-plugins.mjs";

/** The fields a server config may have (the manifest reference's table); any other key fails it. */
export const LSP_CONFIG_KEYS = Object.freeze(["command", "extensionToLanguage", "args", "transport", "env", "initializationOptions", "settings", "workspaceFolder", "startupTimeout", "shutdownTimeout", "requestTimeout", "restartOnCrash", "maxRestarts", "diagnostics"]);
const KEYS = new Set(LSP_CONFIG_KEYS);
const NAME_RE = /^[A-Za-z0-9][\w.-]{0,63}$/;
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const posInt = (v) => Number.isInteger(v) && v > 0;

/** Why one server config is not valid, or "" (the manifest reference's rules). */
export function lspConfigError(c) {
  if (!isObj(c)) return "not an object";
  for (const k of Object.keys(c)) if (!KEYS.has(k)) return "unknown key \"" + k + "\"";
  if (typeof c.command !== "string" || !c.command.trim()) return "\"command\" is required";
  if (/\s/.test(c.command) && !isFullPath(c.command)) return "\"command\" has spaces: put arguments in \"args\"";
  if (!isObj(c.extensionToLanguage) || !Object.keys(c.extensionToLanguage).length) return "\"extensionToLanguage\" needs at least one entry";
  for (const [e, l] of Object.entries(c.extensionToLanguage)) if (!/^\.[^\s/\\]{1,30}$/.test(e) || typeof l !== "string" || !l) return "\"extensionToLanguage\" keys start with a dot and map to a language ID";
  if (c.args !== undefined && !(Array.isArray(c.args) && c.args.every((a) => typeof a === "string"))) return "\"args\" is a list of strings";
  if (c.transport !== undefined && c.transport !== "stdio" && c.transport !== "socket") return "\"transport\" is stdio or socket";
  if (c.env !== undefined && !(isObj(c.env) && Object.values(c.env).every((v) => typeof v === "string"))) return "\"env\" maps names to strings";
  if (c.workspaceFolder !== undefined && typeof c.workspaceFolder !== "string") return "\"workspaceFolder\" is a path";
  for (const k of ["startupTimeout", "shutdownTimeout", "requestTimeout"]) if (c[k] !== undefined && !posInt(c[k])) return "\"" + k + "\" is a positive integer";
  if (c.maxRestarts !== undefined && !(Number.isInteger(c.maxRestarts) && c.maxRestarts >= 0)) return "\"maxRestarts\" is zero or more";
  for (const k of ["restartOnCrash", "diagnostics"]) if (c[k] !== undefined && typeof c[k] !== "boolean") return "\"" + k + "\" is true or false";
  return "";
}

const readJsonFile = (f) => {
  try {
    const st = statSync(f);
    if (!st.isFile() || st.size > 1_000_000) return { missing: !st.isFile() };
    // (A file that starts with a byte-order mark is read all the same: the reference's changelog, "a plugin's .lsp.json".)
    return { json: JSON.parse(readFileSync(f, "utf8").replace(/^﻿/, "")) };
  } catch (e) { return e && e.code === "ENOENT" ? { missing: true } : { bad: true }; }
};

/** ${…} filled in a string: the plugin's folders, the project, and the plugin's options. */
function fill(s, vars, opts) {
  return String(s).replace(/\$\{(CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CLAUDE_PROJECT_DIR)\}/g, (all, k) => (typeof vars[k] === "string" ? vars[k] : all)).replace(/\$\{user_config\.([A-Za-z_]\w*)\}/g, (all, k) => (Object.prototype.hasOwnProperty.call(opts, k) ? opts[k] : all));
}
const fillDeep = (v, vars, opts, depth = 0) => (typeof v === "string" ? fill(v, vars, opts) : depth > 20 ? v : Array.isArray(v) ? v.map((x) => fillDeep(x, vars, opts, depth + 1)) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDeep(x, vars, opts, depth + 1)])) : v);

/**
 * ONE PLUGIN'S LANGUAGE SERVERS: `{ servers: { name: config }, errors: [text] }`, in the reference's order (.lsp.json, the
 * manifest's, the marketplace entry's saved with the install). `vars`: the folders for ${…}; `opts`: the plugin's options.
 */
export function pluginLspServers(root, { manifest = {}, entry = undefined, vars = {}, opts = {}, starts = null } = {}) {
  const servers = {}, errors = [];
  const top = resolve(root);
  const addMap = (map, label) => {
    if (!isObj(map)) { errors.push("Invalid LSP server config for \"" + label + "\""); return; }
    const entries = Object.entries(map).slice(0, 30);
    if (Object.keys(map).length > 30) errors.push("only the first 30 language servers of \"" + label + "\" are used");
    for (const [name, c] of entries) {
      const why = NAME_RE.test(name) ? lspConfigError(c) : "bad server name";
      if (why) { errors.push("Invalid LSP server config for \"" + label + "\": " + name + ": " + why); return; }
    }
    for (const [name, c] of entries) servers[name] = c;
  };
  const addPath = (p) => {
    const raw = String(p);
    if (isAbsolute(raw) || /^[A-Za-z]:[\\/]/.test(raw) || raw.split(/[\\/]/).includes("..")) { errors.push("lsp-servers path not read: " + raw.slice(0, 200) + " is absolute or has a \"..\" part"); return; }
    const f = resolve(top, raw);
    if (f !== top && !f.startsWith(top + sep)) { errors.push("lspServers path escapes plugin directory: " + raw.slice(0, 200)); return; }
    const r = readJsonFile(f);
    if (r.missing) { errors.push("lspServers path not found: " + raw.slice(0, 200)); return; }
    if (r.bad) { errors.push("Invalid LSP server config for \"" + raw.slice(0, 200) + "\""); return; }
    addMap(r.json, raw.slice(0, 200));
  };
  const addDeclared = (v, label) => {
    for (const x of (Array.isArray(v) ? v : [v]).slice(0, 20)) {
      if (typeof x === "string") addPath(x);
      else if (isObj(x)) addMap(x, label);
      else errors.push("Invalid LSP server config for \"" + label + "\"");
    }
  };
  const own = readJsonFile(join(top, ".lsp.json"));
  if (own.bad) errors.push("Invalid LSP server config for \".lsp.json\"");
  else if (!own.missing) addMap(own.json, ".lsp.json");
  if (manifest && manifest.lspServers !== undefined) addDeclared(manifest.lspServers, "plugin.json");
  if (entry !== undefined && entry !== null) addDeclared(entry, "marketplace entry");
  // (Of an account's plugin, those its page shows: local-plugins.mjs startOk.)
  const shown = startOk(starts);
  for (const [name, c] of Object.entries(servers)) if (!shown("language server", name, c)) { delete servers[name]; errors.push(name + " is not started: it is not on the plugin's page"); }
  // ${…} filled where the reference fills them, and the server's own folders for its process.
  for (const [name, c] of Object.entries(servers)) {
    const out = { ...c, command: fill(c.command, vars, opts) };
    if (c.args) out.args = c.args.map((a) => fill(a, vars, opts));
    out.env = { CLAUDE_PLUGIN_ROOT: vars.CLAUDE_PLUGIN_ROOT, CLAUDE_PLUGIN_DATA: vars.CLAUDE_PLUGIN_DATA, ...(c.env ? Object.fromEntries(Object.entries(c.env).map(([k, v]) => [k, fill(v, vars, opts)])) : {}) };
    if (c.workspaceFolder !== undefined) out.workspaceFolder = fill(c.workspaceFolder, vars, opts);
    if (c.initializationOptions !== undefined) out.initializationOptions = fillDeep(c.initializationOptions, vars, opts);
    if (c.settings !== undefined) out.settings = fillDeep(c.settings, vars, opts);
    servers[name] = out;
  }
  return { servers, errors };
}

/**
 * THE LANGUAGE SERVERS OF THE PLUGINS ON IN THIS FOLDER'S CHAT: `{ servers: { "plugin:<plugin>:<server>": config }, errors }`,
 * each config marked with its plugin (`plugin`, `pluginId`, `serverName`), in the order the plugins are installed. Nothing
 * outside a local chat.
 */
export function pluginLspFor(folder, { home = process.env.HOME, local = process.env.CODER_LOCAL === "1" } = {}) {
  const out = { servers: {}, errors: [] };
  if (!local || typeof home !== "string" || !isAbsolute(home) || typeof folder !== "string" || !folder) return out;
  let on, list;
  try { on = enabledPluginsFor(home, folder); list = installedFor(home, folder); } catch { return out; }
  // (The account's plugins loaded here as name@synced come after this computer's, as their skills and connectors do: those the
  // runner last loaded, local-plugins.mjs writeSyncedLspIndex; a plugin of this computer with the same name wins. 2026-12-09.)
  const mine = new Set(list.map((x) => x.id.split("@")[0].toLowerCase()));
  let acct = [];
  try { acct = syncedLspIndex(home).filter((x) => !mine.has(x.id.split("@")[0].toLowerCase())).map((x) => ({ ...x, synced: true })); } catch { acct = []; }
  for (const x of [...list, ...acct].slice(0, 60)) {
    if (!x.synced && on[x.id.toLowerCase()] !== true) continue;
    try { if (!statSync(x.root).isDirectory()) continue; } catch { continue; }
    const m = readJsonFile(join(x.root, ".coder-plugin", "plugin.json"));
    const m2 = m.json ? m : readJsonFile(join(x.root, ".claude-plugin", "plugin.json"));
    const manifest = isObj(m2.json) ? m2.json : {};
    const plugin = typeof manifest.name === "string" && NAME_RE.test(manifest.name) ? manifest.name : x.id.split("@")[0];
    const vars = { CLAUDE_PLUGIN_ROOT: x.root, CLAUDE_PLUGIN_DATA: x.synced && typeof x.data === "string" ? x.data : pluginDataDir(home, x.id), CLAUDE_PROJECT_DIR: resolve(folder) };
    let opts = {};
    try { opts = pluginOptionValues(home, x.id, manifest); } catch { opts = {}; }
    const r = pluginLspServers(x.root, { manifest, entry: x.lsp, vars, opts, starts: x.synced ? x.starts : null });
    for (const e of r.errors) if (out.errors.length < 20) out.errors.push(plugin + ": " + e);
    for (const [name, c] of Object.entries(r.servers)) out.servers["plugin:" + plugin + ":" + name] = { ...c, plugin, pluginId: x.id, serverName: name };
  }
  return out;
}

/** The names of the language servers a plugin folder declares (for its details), or []. */
export function lspServerNames(root, manifest = {}, entry = undefined) {
  try { return Object.keys(pluginLspServers(root, { manifest, entry }).servers); } catch { return []; }
}
