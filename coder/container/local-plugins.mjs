// A LOCAL CHAT'S PLUGINS (2026-12-02; Claude Code's desktop docs: "Plugins are reusable packages that add skills, agents, hooks,
// MCP servers, and LSP configurations"; "You can scope plugins to your user account, a specific project, or local-only"; its
// commands docs: skills "from any installed plugins" in the / menu). A local chat runs on the person's computer, so the plugins
// they installed there load in it, from their own plugin folders:
//   - WHICH ARE INSTALLED: ~/.claude/plugins/installed_plugins.json, where Claude Code records each install ("<name>@<marketplace>"
//     with its scope, its installPath and, for a project or local install, its projectPath). A project or local install loads
//     only in its own project.
//   - WHICH ARE ON: enabledPlugins in the user's ~/.claude/settings.json, then the project's .claude/settings.json, then its
//     .claude/settings.local.json, "for each plugin id, the value from the highest-precedence source that mentions the id".
//   - WHAT EACH ADDS, from its folder (the folder ${CLAUDE_PLUGIN_ROOT} names; ${CLAUDE_PLUGIN_DATA} is
//     ~/.claude/plugins/data/<id>/): skills (skills/<name>/SKILL.md) and commands (commands/*.md) as <plugin>:<name>; agents
//     (agents/*.md); hooks (hooks/hooks.json, or the manifest's inline `hooks`); MCP servers (.mcp.json at its root, or the
//     manifest's inline `mcpServers`), started by local-mcp.mjs; its bin/ folder on the commands' PATH.
// The same shapes the cloud's plugins take (src/coder-plugins.mjs ownerSkills, ownerPluginParts), so the agent loads them the same way.
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, isAbsolute, basename } from "node:path";
import { pluginMonitorsOf } from "./coder-pluginmonitors.mjs";
import { marketplaceNameError } from "./local-plugin-install.mjs";

const readJson = (f) => { try { const st = statSync(f); if (!st.isFile() || st.size > 5_000_000) return null; const j = JSON.parse(readFileSync(f, "utf8")); return j && typeof j === "object" ? j : null; } catch { return null; } };
const readText = (f, max = 1_000_000) => { try { const st = statSync(f); return st.isFile() && st.size <= max ? readFileSync(f, "utf8") : null; } catch { return null; } };
const list = (d) => { try { return readdirSync(d).sort(); } catch { return []; } };
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const ID_RE = /^[a-z0-9][a-z0-9_.-]{0,63}(@[a-z0-9][a-z0-9_.-]{0,63})?$/i;
const NAME_RE = /^[A-Za-z0-9][\w.-]{0,63}$/;
export const PLUGINS_MAX = 30;

/** ${CLAUDE_PLUGIN_DATA}: ~/.claude/plugins/data/<id>/ (each character outside letters, digits, _ and - as "-"). */
export const pluginDataDir = (home, id) => join(home, ".coder", "plugins", "data", String(id).replace(/[^A-Za-z0-9_-]/g, "-"));

/** The enabledPlugins of the user's, the project's and its local settings, merged in that order: { id: boolean }. */
export function enabledPluginsFor(home, folder) {
  const out = {};
  for (const f of [home && join(home, ".coder", "settings.json"), folder && join(folder, ".coder", "settings.json"), folder && join(folder, ".coder", "settings.local.json")].filter(Boolean)) {
    const e = obj((readJson(f) || {}).enabledPlugins);
    for (const [k, v] of Object.entries(e)) if (typeof v === "boolean" && ID_RE.test(k)) out[k.toLowerCase()] = v;
  }
  return out;
}

/** The installs that apply in this folder: [{ id, root }] (a project or local install only in its own project). */
export function installedFor(home, folder) {
  const j = readJson(join(home, ".coder", "plugins", "installed_plugins.json")) || {};
  const out = [];
  // (A marketplace whose name now fails the reserved-name checks stops loading, with its plugins: checked on every load.)
  const known = obj(readJson(join(home, ".coder", "plugins", "known_marketplaces.json")));
  for (const [id, v] of Object.entries(obj(j.plugins))) {
    if (!ID_RE.test(id)) continue;
    const mk = id.split("@")[1];
    if (mk && known[mk] && marketplaceNameError(mk, obj(known[mk]).source)) continue;
    const entries = Array.isArray(v) ? v : [v];
    const pick = entries.find((e) => e && typeof e === "object" && typeof e.installPath === "string" && (!e.scope || e.scope === "user" || ((e.scope === "project" || e.scope === "local") && e.projectPath && resolve(String(e.projectPath)) === resolve(folder))));
    if (pick && isAbsolute(pick.installPath)) out.push({ id, root: pick.installPath });
  }
  return out;
}

/** A Markdown file's frontmatter `name` and `description`, read simply. */
function front(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ""));
  const f = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const x = /^([A-Za-z_-]+):\s*(.*)$/.exec(line); if (x) f[x[1]] = x[2].replace(/^["']|["']$/g, "").trim(); }
  return f;
}
const withVars = (text, root, data) => String(text || "").split("${CLAUDE_PLUGIN_ROOT}").join(root).split("${CLAUDE_PLUGIN_DATA}").join(data);

/**
 * PLUGIN.JSON'S OWN COMPONENT PATHS (Claude Code's plugin manifest: "commands", "agents", "skills", "hooks", "mcpServers" may
 * name extra files or folders, "./"-relative, a string or a list; they add to the default folders, 2026-12-03). Only paths
 * inside the plugin's folder are read.
 */
export function manifestPaths(root, v) {
  const out = [];
  for (const x of (Array.isArray(v) ? v : [v]).filter((y) => typeof y === "string").slice(0, 20)) {
    const f = resolve(root, x);
    if (f === root || f.startsWith(resolve(root) + "/") || f.startsWith(resolve(root) + "\\")) out.push(f);
  }
  return out;
}
const isDir = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };

/** One plugin's parts from its folder. */
export function readPlugin(home, id, root) {
  const manifest = readJson(join(root, ".coder-plugin", "plugin.json")) || readJson(join(root, ".claude-plugin", "plugin.json")) || {};
  const ns = typeof manifest.name === "string" && NAME_RE.test(manifest.name) ? manifest.name : id.split("@")[0];
  const data = pluginDataDir(home, id);
  const p = { id, plugin: ns, root, data, description: typeof manifest.description === "string" ? manifest.description.replace(/\s+/g, " ").slice(0, 300) : "", skills: [], agents: [], hooks: null, servers: {}, skillIssues: [] };
  // (A "skills" path of "." is the plugin's own folder, holding one SKILL.md: the reference's changelog. 2026-12-09.)
  const skillDirs = [join(root, "skills"), ...manifestPaths(root, manifest.skills), ...((Array.isArray(manifest.skills) ? manifest.skills : [manifest.skills]).some((x) => typeof x === "string" && /^\.\/?$/.test(x.trim())) ? [root] : [])];
  const skillOne = (dir, n) => {
    const body = readText(join(dir, "SKILL.md"));
    if (body === null || !NAME_RE.test(n)) return;
    const f = front(body);
    const name = ns + ":" + (NAME_RE.test(f.name || "") ? f.name : n);
    // (Two skill folders with one name: the first is kept, the same one each time, and both folders are named, the reference's
    // "/plugin warning that names the folders". 2026-12-09.)
    const was = p.skills.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (was) { if (p.skillIssues.length < 20) p.skillIssues.push({ kind: "duplicate", name, files: [was.dir, dir] }); return; }
    p.skills.push({ name, description: f.description || "", body: withVars(body, root, data), source: "plugin " + ns, plugin: id, root, data, dir });
  };
  for (const d of skillDirs) {
    if (existsSync(join(d, "SKILL.md"))) { skillOne(d, basename(d)); continue; }
    for (const n of list(d).slice(0, 100)) skillOne(join(d, n), n);
  }
  const mdFiles = (defDir, extra) => [...list(defDir).filter((x) => x.endsWith(".md")).map((x) => join(defDir, x)), ...manifestPaths(root, extra).flatMap((f) => isDir(f) ? list(f).filter((x) => x.endsWith(".md")).map((x) => join(f, x)) : f.endsWith(".md") ? [f] : [])];
  for (const f of mdFiles(join(root, "commands"), manifest.commands).slice(0, 100)) {
    const body = readText(f);
    const name = basename(f, ".md");
    if (body === null || !NAME_RE.test(name) || p.skills.some((s) => s.name.toLowerCase() === (ns + ":" + name).toLowerCase())) continue;
    p.skills.push({ name: ns + ":" + name, description: front(body).description || "", body: withVars(body, root, data), source: "plugin " + ns, plugin: id, root, data, dir: root });
  }
  for (const f of mdFiles(join(root, "agents"), manifest.agents).slice(0, 30)) {
    const text = readText(f, 200_000);
    if (text !== null && !p.agents.some((a) => a.file === basename(f))) p.agents.push({ plugin: ns, id, enabled: true, file: basename(f).slice(0, 120), text: withVars(text, root, data).slice(0, 20_000) });
  }
  // (Hooks: hooks/hooks.json, then the manifest's: inline, or a path or paths to more hooks files; merged per event.)
  const hookSets = [readJson(join(root, "hooks", "hooks.json"))];
  if (manifest.hooks && typeof manifest.hooks === "object" && !Array.isArray(manifest.hooks)) hookSets.push(manifest.hooks);
  else for (const f of manifestPaths(root, manifest.hooks)) hookSets.push(readJson(f));
  for (const h of hookSets.filter((x) => x && typeof x === "object")) {
    const ev = h.hooks && typeof h.hooks === "object" ? h.hooks : h;
    p.hooks = p.hooks || {};
    for (const [k, v] of Object.entries(ev)) if (Array.isArray(v)) p.hooks[k] = [...(p.hooks[k] || []), ...v];
  }
  // (MCP servers: .mcp.json, then the manifest's: inline, or a path or paths to more .mcp.json-shaped files.)
  const servers = { ...obj((readJson(join(root, ".mcp.json")) || {}).mcpServers) };
  if (manifest.mcpServers && typeof manifest.mcpServers === "object" && !Array.isArray(manifest.mcpServers)) Object.assign(servers, manifest.mcpServers);
  else for (const f of manifestPaths(root, manifest.mcpServers)) { const j = readJson(f) || {}; Object.assign(servers, obj(j.mcpServers || j)); }
  p.servers = servers;
  // (Monitors: experimental.monitors, else a top-level monitors, else monitors/monitors.json. coder-pluginmonitors.mjs, 2026-12-09.)
  const mon = pluginMonitorsOf(root, manifest, readJson, ns);
  p.monitors = mon.monitors;
  p.monitorErrors = mon.errors;
  return p;
}

/**
 * THE PLUGINS ON IN THIS FOLDER'S CHAT, read again before each message: { plugins, ownerSkills, pluginHooks, pluginAgents,
 * pluginFiles, roots } (`roots`: their folders and their data folders, which the agent accepts as plugin folders).
 */
export function localPlugins(home, folder) {
  const on = enabledPluginsFor(home, folder);
  const plugins = [], failed = [];
  // (A plugin turned on that could not be loaded, its folder missing or unreadable: `failed`, so the skill tool says the plugin
  // could not be loaded rather than calling its skill unknown, the reference's changelog. 2026-12-09.)
  const fail = (x, why) => { if (failed.length < 20) failed.push({ plugin: String(x.id).split("@")[0], id: x.id, why }); };
  for (const x of installedFor(home, folder)) {
    if (on[x.id.toLowerCase()] !== true) continue;
    try { if (!statSync(x.root).isDirectory()) { fail(x, "its folder is not a folder"); continue; } } catch { fail(x, "its folder is missing"); continue; }
    try { plugins.push(readPlugin(home, x.id, x.root)); } catch (e) { fail(x, "it could not be read: " + String((e && e.message) || e).slice(0, 120)); continue; }
    if (plugins.length >= PLUGINS_MAX) break;
  }
  // (${CLAUDE_PLUGIN_DATA} is "created on first reference": made here for a plugin with hooks or servers, which may use it.)
  for (const p of plugins) if ((p.hooks || Object.keys(p.servers).length) && !existsSync(p.data)) { try { mkdirSync(p.data, { recursive: true, mode: 0o700 }); } catch { /* not this time */ } }
  return {
    plugins,
    failed,
    skillIssues: plugins.flatMap((p) => p.skillIssues || []).slice(0, 50),
    ownerSkills: plugins.flatMap((p) => p.skills),
    pluginHooks: plugins.filter((p) => p.hooks).map((p) => ({ plugin: p.plugin, id: p.id, enabled: true, root: p.root, data: p.data, options: {}, hooks: p.hooks })),
    pluginAgents: plugins.flatMap((p) => p.agents).slice(0, 30),
    pluginMonitors: plugins.filter((p) => (p.monitors && p.monitors.length) || (p.monitorErrors && p.monitorErrors.length)).map((p) => ({ plugin: p.plugin, id: p.id, root: p.root, data: p.data, monitors: p.monitors, errors: p.monitorErrors })),
    pluginFiles: plugins.map((p) => ({ id: p.id, enabled: true, root: p.root, data: p.data })),
    roots: [join(home, ".coder", "plugins"), ...plugins.map((p) => p.root)],
  };
}

// ── THE ACCOUNT'S PLUGINS IN A LOCAL CHAT (2026-12-09) ──────────────────────────────────────────────────────────────────
// Claude Code loads the plugins enabled on the signed-in account whole, as `name@synced`: "plugins synced from claude.ai now
// show as name@synced, work with claude plugin enable/disable <name>@synced, and never override a same-named plugin you
// installed" (changelog 8222); "opt out with ... syncClaudeAiPlugins: false" (6675); "To turn off one synced plugin rather
// than all of them, set "<name>@synced": false in enabledPlugins" (settings-reference, syncClaudeAiPlugins). Before this, a
// local chat got only the account plugins' skills (and their remote connectors, through the account's Connectors); their
// hooks, agents and local-command connectors were not loaded. Now they load with the same rules as this computer's plugins,
// their files unpacked under ~/.coder/plugins/synced/. THE SWITCHES ARE THIS COMPUTER'S, in ~/.coder/settings.json:
// `syncAccountPlugins: false` (all of them) and enabledPlugins "<name>@synced": false (one).
export const SYNCED = "synced";
const CLOUD_HOME = "/opt/coder-plugins";
/** Where the account plugins' files are unpacked on this computer (what the cloud machine kept under /opt/coder-plugins). */
export const syncedHome = (home) => join(home, ".coder", "plugins", SYNCED);
/** An account plugin's short name: its id ("name@marketplace") before the "@". */
export const syncedName = (id) => String(id || "").split("@")[0].toLowerCase();

/** This computer's switches for the account's plugins: { all, off: [names] }, from ~/.coder/settings.json only. */
export function pluginSyncFor(home) {
  const j = (home && readJson(join(home, ".coder", "settings.json"))) || {};
  const off = [];
  for (const [k, v] of Object.entries(obj(j.enabledPlugins))) if (v === false && /^[a-z0-9][a-z0-9_.-]{0,63}@synced$/i.test(k)) off.push(k.slice(0, -7).toLowerCase());
  // (`skills`: this computer's switch for the account's saved skills, `syncAccountSkills: false`. 2026-12-09.)
  return { all: j.syncAccountPlugins !== false, skills: j.syncAccountSkills !== false, off: [...new Set(off)].sort() };
}
/** Whether the account plugin `name` loads on this computer. */
export const syncedOn = (name, sync) => !!sync && sync.all !== false && !(Array.isArray(sync.off) && sync.off.includes(String(name || "").toLowerCase()));

/**
 * Saves a switch in ~/.coder/settings.json, keeping the rest of the file: `{ all }` sets syncAccountPlugins (on removes the
 * key, on being the default); `{ name, on }` sets enabledPlugins["<name>@synced"] (on removes it). → the switches now.
 */
export function setPluginSync(home, change) {
  const f = join(home, ".coder", "settings.json");
  let j = {};
  if (existsSync(f)) { j = readJson(f); if (!j || Array.isArray(j)) throw new Error("~/.coder/settings.json could not be read as settings: fix it first, so nothing in it is lost."); }
  const c = obj(change);
  if (typeof c.all === "boolean") { if (c.all) delete j.syncAccountPlugins; else j.syncAccountPlugins = false; }
  if (typeof c.skills === "boolean") { if (c.skills) delete j.syncAccountSkills; else j.syncAccountSkills = false; }
  if (typeof c.name === "string" && typeof c.on === "boolean") {
    const n = c.name.trim().toLowerCase().replace(/@synced$/, "");
    if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(n)) throw new Error("That is not a plugin name.");
    const e = { ...obj(j.enabledPlugins) };
    for (const k of Object.keys(e)) if (k.toLowerCase() === n + "@synced") delete e[k];
    if (!c.on) e[n + "@synced"] = false;
    if (Object.keys(e).length) j.enabledPlugins = e; else delete j.enabledPlugins;
  }
  mkdirSync(join(home, ".coder"), { recursive: true });
  writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
  return pluginSyncFor(home);
}

/** Cloud paths (/opt/coder-plugins/…) as this computer's (~/.coder/plugins/synced/…), anywhere in a JSON value. */
export function toSyncedPaths(x, home) {
  const to = syncedHome(home).split("\\").join("/");
  return JSON.parse(JSON.stringify(x === undefined ? null : x).split(CLOUD_HOME + "/").join(to + "/"));
}

/**
 * THE ACCOUNT'S PLUGIN PARTS FOR THIS CHAT: the Worker's `{ hooks, agents, files }` (src/coder-plugins.mjs ownerPluginParts)
 * → { pluginHooks, pluginAgents, pluginFiles, plugins (local-mcp's: their local-command servers, once unpacked), unpack (the
 * files to unpack), names }. Only those on for the account and on for this computer, never one whose name a plugin of this
 * computer has. Each id becomes "<name>@synced". `readUnpacked(root)` → the servers in the unpacked folder (readPlugin's).
 */
export function syncedParts(parts, { home, sync, localNames = [], readUnpacked = null, readMonitors = null } = {}) {
  const P = obj(parts), taken = new Set((Array.isArray(localNames) ? localNames : []).map((n) => String(n).toLowerCase()));
  const ok = (x) => x && typeof x.id === "string" && x.enabled !== false && syncedOn(syncedName(x.id), sync) && !taken.has(syncedName(x.id)) && !taken.has(String(x.plugin || "").toLowerCase());
  const re = (x) => ({ ...toSyncedPaths(x, home), id: syncedName(x.id) + "@" + SYNCED, synced: true });
  const pluginHooks = (Array.isArray(P.hooks) ? P.hooks : []).filter(ok).map(re);
  const pluginAgents = (Array.isArray(P.agents) ? P.agents : []).filter(ok).map(re).slice(0, 30);
  // (Unpacked: every plugin the account has on, so turning one off here never deletes its data folder.)
  const unpack = (Array.isArray(P.files) ? P.files : []).filter((f) => f && typeof f.id === "string" && f.enabled !== false).map((f) => ({ ...f, id: syncedName(f.id) + "@" + SYNCED }));
  const pluginFiles = (Array.isArray(P.files) ? P.files : []).filter(ok).map((f) => { const r = re(f); delete r.key; delete r.base; return { ...r, enabled: true }; });
  const plugins = [];
  // (Their monitors, from the unpacked folder: `readMonitors(root)` → readPlugin's { monitors, errors }. 2026-12-09.)
  const pluginMonitors = [];
  if (typeof readMonitors === "function") for (const f of pluginFiles) {
    let got = null;
    try { got = readMonitors(f.root); } catch { got = null; }
    const ns = (pluginHooks.find((h) => h.id === f.id) || pluginAgents.find((a) => a.id === f.id) || {}).plugin || syncedName(f.id);
    if (got && ((Array.isArray(got.monitors) && got.monitors.length) || (Array.isArray(got.errors) && got.errors.length))) pluginMonitors.push({ plugin: ns, id: f.id, root: f.root, data: f.data, monitors: got.monitors || [], errors: got.errors || [] });
  }
  if (typeof readUnpacked === "function") for (const f of pluginFiles) {
    const servers = {};
    // (Remote servers already come as the account's connectors: only the ones that run a command here.)
    for (const [k, v] of Object.entries(obj(readUnpacked(f.root)))) if (v && typeof v === "object" && typeof v.url !== "string") servers[k] = v;
    const ns = (pluginHooks.find((h) => h.id === f.id) || pluginAgents.find((a) => a.id === f.id) || {}).plugin || syncedName(f.id);
    if (Object.keys(servers).length) plugins.push({ id: f.id, plugin: ns, root: f.root, data: f.data, servers });
  }
  return { pluginHooks, pluginAgents, pluginFiles, pluginMonitors, plugins, unpack, names: [...new Set([...pluginHooks, ...pluginAgents, ...pluginFiles].map((x) => syncedName(x.id)))] };
}

/** This computer's installed plugins, on and off, for list_plugins: [{ id, name, description, on, contents }]. */
export function localPluginRows(home, folder) {
  const on = enabledPluginsFor(home, folder), out = [];
  const n = (k, w) => (k ? k + " " + w + (k === 1 ? "" : "s") : "");
  for (const x of installedFor(home, folder).slice(0, 60)) {
    let p = null;
    try { p = statSync(x.root).isDirectory() ? readPlugin(home, x.id, x.root) : null; } catch { p = null; }
    const hooks = p && p.hooks ? Object.values(p.hooks).reduce((a, g) => a + (Array.isArray(g) ? g.reduce((b, y) => b + (y && Array.isArray(y.hooks) ? y.hooks.length : 0), 0) : 0), 0) : 0;
    const contents = p ? [n(p.skills.length, "skill"), n(p.agents.length, "agent"), n(hooks, "hook"), n(Object.keys(p.servers).length, "connector")].filter(Boolean).join(", ") || "nothing yet" : "its folder is missing";
    out.push({ id: x.id, name: p ? p.plugin : x.id.split("@")[0], description: p ? p.description : "", on: on[x.id.toLowerCase()] === true, contents });
  }
  return out;
}
/**
 * The account plugins' parts from the Worker (/api/coder/mcp { plugins: true }, the desktop app's credential), as
 * accountSkills fetches their skills: `get()` → { hooks, agents, files }, or the last answer when the Worker can't be reached.
 */
export function accountPluginParts(via, fetchFn = fetch, { timeoutMs = 5000 } = {}) {
  if (!via || !via.url) return null;
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/mcp");
  let last = { hooks: [], agents: [], files: [] };
  return {
    async get() {
      try {
        const r = await fetchFn(url, { method: "POST", headers: { ...via.headers, "content-type": "application/json" }, body: JSON.stringify({ plugins: true }), signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) return last;
        const j = await r.json().catch(() => null);
        if (!j || !Array.isArray(j.hooks) || !Array.isArray(j.agents) || !Array.isArray(j.files)) return last;
        last = { hooks: j.hooks.slice(0, 30), agents: j.agents.slice(0, 30), files: j.files.slice(0, 30) };
        return last;
      } catch { return last; }
    },
  };
}

/** The account's skills with those of the plugins this computer turned off left out (a skill's `plugin` is its id). */
// (And those of a plugin whose name one of this computer's plugins has: "never override a same-named plugin you installed".)
export const syncedSkills = (skills, sync, localNames = []) => {
  // (With the saved-skills switch off, only skills that belong to an account plugin are kept.)
  const own = (s) => !(sync && sync.skills === false) || (s && typeof s.plugin === "string");
  const taken = new Set((Array.isArray(localNames) ? localNames : []).map((n) => String(n).toLowerCase()));
  return (Array.isArray(skills) ? skills : []).filter(own).filter((s) => !s || typeof s.plugin !== "string" || (syncedOn(syncedName(s.plugin), sync) && !taken.has(syncedName(s.plugin))));
};

// (What list_plugins reads in a local chat, named by the runner: { local: rows, sync }. A cloud chat has none.)
let LOCAL_LIST = null;
export function setLocalPluginList(fn) { LOCAL_LIST = typeof fn === "function" ? fn : null; }
export function localPluginListNow() { try { return LOCAL_LIST ? LOCAL_LIST() : null; } catch { return null; } }

// ── WHEN A CHAT USES A PLUGIN (2026-12-09, for the Plugins page's "Not used recently") ─────────────────────────────────────
// The runner names a noter (coder-local.mjs: it maps a plugin's name to its installed ids and writes lastUsed, local-plugin-
// install.mjs notePluginUsed); the agent loop hands it each answer's tool calls. A call uses a plugin when it is a skill or
// command "<plugin>:<name>", a helper of type "<plugin>:<agent>", or a connector tool "mcp__plugin_<plugin>_<server>__<tool>".
let USE_NOTER = null;
export function setPluginUseNoter(fn) { USE_NOTER = typeof fn === "function" ? fn : null; }
/** The plugin names (lower case) and connector tool names one tool call points at. */
export function pluginRefsOfCall(c) {
  const out = { names: [], tools: [] };
  if (!c || typeof c !== "object") return out;
  const a = c.args && typeof c.args === "object" ? c.args : {};
  const pre = (x) => { const m = /^\/?([a-z0-9][a-z0-9_.-]{0,63}):[\w.-]+/i.exec(String(x || "").trim()); if (m) out.names.push(m[1].toLowerCase()); };
  if (c.name === "skill") pre(a.skill);
  if (c.name === "agent") pre(a.subagent_type);
  if (/^mcp__plugin_/.test(String(c.name || ""))) out.tools.push(String(c.name));
  return out;
}
/** Hands an answer's tool calls to the runner's noter. Never throws. */
export function notePluginCalls(calls) {
  if (!USE_NOTER || !Array.isArray(calls) || !calls.length) return;
  try { const refs = calls.map(pluginRefsOfCall).filter((r) => r.names.length || r.tools.length); if (refs.length) USE_NOTER(refs); } catch { /* not this time */ }
}
/**
 * The installed ids a batch of refs points at, from the loaded plugins ({ id, plugin }): a name matches a plugin's own name or
 * its id's name; a connector tool matches "mcp__plugin_<name>_". → ["<name>@<mk>", ...].
 */
export function pluginIdsUsed(refs, loaded) {
  const out = new Set(), key = (n) => String(n || "").replace(/[^A-Za-z0-9_-]/g, "_").toLowerCase();
  for (const p of loaded || []) {
    const names = [String(p.plugin || "").toLowerCase(), String(p.id || "").split("@")[0].toLowerCase()].filter(Boolean);
    for (const r of refs || []) if (r.names.some((n) => names.includes(n)) || r.tools.some((t) => names.some((n) => t.toLowerCase().startsWith("mcp__plugin_" + key(n) + "_")))) out.add(String(p.id));
  }
  return [...out];
}
