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
export const pluginDataDir = (home, id) => join(home, ".claude", "plugins", "data", String(id).replace(/[^A-Za-z0-9_-]/g, "-"));

/** The enabledPlugins of the user's, the project's and its local settings, merged in that order: { id: boolean }. */
export function enabledPluginsFor(home, folder) {
  const out = {};
  for (const f of [home && join(home, ".claude", "settings.json"), folder && join(folder, ".claude", "settings.json"), folder && join(folder, ".claude", "settings.local.json")].filter(Boolean)) {
    const e = obj((readJson(f) || {}).enabledPlugins);
    for (const [k, v] of Object.entries(e)) if (typeof v === "boolean" && ID_RE.test(k)) out[k.toLowerCase()] = v;
  }
  return out;
}

/** The installs that apply in this folder: [{ id, root }] (a project or local install only in its own project). */
export function installedFor(home, folder) {
  const j = readJson(join(home, ".claude", "plugins", "installed_plugins.json")) || {};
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

/** One plugin's parts from its folder. */
export function readPlugin(home, id, root) {
  const manifest = readJson(join(root, ".claude-plugin", "plugin.json")) || {};
  const ns = typeof manifest.name === "string" && NAME_RE.test(manifest.name) ? manifest.name : id.split("@")[0];
  const data = pluginDataDir(home, id);
  const p = { id, plugin: ns, root, data, skills: [], agents: [], hooks: null, servers: {} };
  for (const n of list(join(root, "skills")).slice(0, 100)) {
    const body = readText(join(root, "skills", n, "SKILL.md"));
    if (body === null || !NAME_RE.test(n)) continue;
    const f = front(body);
    p.skills.push({ name: ns + ":" + (NAME_RE.test(f.name || "") ? f.name : n), description: f.description || "", body: withVars(body, root, data), source: "plugin " + ns, plugin: id, root, data, dir: join(root, "skills", n) });
  }
  for (const n of list(join(root, "commands")).filter((x) => x.endsWith(".md")).slice(0, 100)) {
    const body = readText(join(root, "commands", n));
    const name = basename(n, ".md");
    if (body === null || !NAME_RE.test(name) || p.skills.some((s) => s.name.toLowerCase() === (ns + ":" + name).toLowerCase())) continue;
    p.skills.push({ name: ns + ":" + name, description: front(body).description || "", body: withVars(body, root, data), source: "plugin " + ns, plugin: id, root, data, dir: root });
  }
  for (const n of list(join(root, "agents")).filter((x) => x.endsWith(".md")).slice(0, 30)) {
    const text = readText(join(root, "agents", n), 200_000);
    if (text !== null) p.agents.push({ plugin: ns, id, enabled: true, file: n.slice(0, 120), text: withVars(text, root, data).slice(0, 20_000) });
  }
  const hooksFile = readJson(join(root, "hooks", "hooks.json"));
  const hooks = manifest.hooks && typeof manifest.hooks === "object" ? manifest.hooks : hooksFile;
  if (hooks && typeof hooks === "object") p.hooks = hooks.hooks && typeof hooks.hooks === "object" ? hooks.hooks : hooks;
  const mcp = manifest.mcpServers && typeof manifest.mcpServers === "object" ? manifest.mcpServers : (readJson(join(root, ".mcp.json")) || {}).mcpServers;
  p.servers = obj(mcp);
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
    roots: [join(home, ".claude", "plugins"), ...plugins.map((p) => p.root)],
  };
}
