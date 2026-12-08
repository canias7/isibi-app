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
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve, isAbsolute, basename } from "node:path";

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
  for (const [id, v] of Object.entries(obj(j.plugins))) {
    if (!ID_RE.test(id)) continue;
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
  const p = { id, plugin: ns, root, data, skills: [], agents: [], hooks: null, servers: {} };
  const skillDirs = [join(root, "skills"), ...manifestPaths(root, manifest.skills)];
  const skillOne = (dir, n) => {
    const body = readText(join(dir, "SKILL.md"));
    if (body === null || !NAME_RE.test(n)) return;
    const f = front(body);
    const name = ns + ":" + (NAME_RE.test(f.name || "") ? f.name : n);
    if (p.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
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
  return p;
}

/**
 * THE PLUGINS ON IN THIS FOLDER'S CHAT, read again before each message: { plugins, ownerSkills, pluginHooks, pluginAgents,
 * pluginFiles, roots } (`roots`: their folders and their data folders, which the agent accepts as plugin folders).
 */
export function localPlugins(home, folder) {
  const on = enabledPluginsFor(home, folder);
  const plugins = [];
  for (const x of installedFor(home, folder)) {
    if (on[x.id.toLowerCase()] !== true) continue;
    try { if (!statSync(x.root).isDirectory()) continue; } catch { continue; }
    plugins.push(readPlugin(home, x.id, x.root));
    if (plugins.length >= PLUGINS_MAX) break;
  }
  // (${CLAUDE_PLUGIN_DATA} is "created on first reference": made here for a plugin with hooks or servers, which may use it.)
  for (const p of plugins) if ((p.hooks || Object.keys(p.servers).length) && !existsSync(p.data)) { try { mkdirSync(p.data, { recursive: true, mode: 0o700 }); } catch { /* not this time */ } }
  return {
    plugins,
    ownerSkills: plugins.flatMap((p) => p.skills),
    pluginHooks: plugins.filter((p) => p.hooks).map((p) => ({ plugin: p.plugin, id: p.id, enabled: true, root: p.root, data: p.data, options: {}, hooks: p.hooks })),
    pluginAgents: plugins.flatMap((p) => p.agents).slice(0, 30),
    pluginFiles: plugins.map((p) => ({ id: p.id, enabled: true, root: p.root, data: p.data })),
    roots: [join(home, ".coder", "plugins"), ...plugins.map((p) => p.root)],
  };
}
