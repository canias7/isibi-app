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
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, isAbsolute, basename } from "node:path";
import { pluginMonitorsOf } from "./coder-pluginmonitors.mjs";
import { marketplaceLoadError, satisfies } from "./local-plugin-install.mjs";
import { manifestWithEntry, serverNameOk, startText } from "./plugin-rules.mjs";
import { lspServerNames } from "./coder-lsp-plugins.mjs";
import { frontMatter, nameOk, skillFrom, SKILLS_MAX } from "./coder-skills.mjs";
import { drivePathSlashed } from "./coder-winpath.mjs";

const readJson = (f) => { try { const st = statSync(f); if (!st.isFile() || st.size > 5_000_000) return null; const j = JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")); return j && typeof j === "object" ? j : null; } catch { return null; } };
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
    if (mk && known[mk] && marketplaceLoadError(mk, obj(known[mk]).source)) continue;
    const entries = Array.isArray(v) ? v : [v];
    const pick = entries.find((e) => e && typeof e === "object" && typeof e.installPath === "string" && (!e.scope || e.scope === "user" || ((e.scope === "project" || e.scope === "local") && e.projectPath && resolve(String(e.projectPath)) === resolve(folder))));
    if (pick && isAbsolute(pick.installPath)) out.push({ id, root: pick.installPath, ...(typeof pick.version === "string" ? { version: pick.version } : {}), ...(pick.lspServers !== undefined ? { lsp: pick.lspServers } : {}), ...(pick.entry ? { entry: pick.entry } : {}) });
  }
  return out;
}

const withVars = (text, root, data, opts = null) => withUserConfig(String(text || "").split("${CLAUDE_PLUGIN_ROOT}").join(drivePathSlashed(root)).split("${CLAUDE_PLUGIN_DATA}").join(drivePathSlashed(data)), opts);
/**
 * A PLUGIN'S userConfig VALUES FOR ITS SKILLS AND AGENTS (the reference's manifest docs: "${user_config.KEY}: substituted in ...
 * skill and agent content. In skill and agent content, only non-sensitive values are substituted, and a sensitive value there
 * becomes a placeholder"; its changelog: "not using the option's declared default"): the value saved under pluginConfigs in
 * ~/.coder/settings.json (Coder's own folder alone, 2026-12-31), else the option's `default`. → { KEY: text }. 2026-12-09.
 */
export function pluginOptionValues(home, id, manifest, { raw = false, given = null } = {}) {
  const decl = manifest && manifest.userConfig && typeof manifest.userConfig === "object" && !Array.isArray(manifest.userConfig) ? manifest.userConfig : {};
  const saved = {};
  const o = obj(obj(obj(readJson(join(String(home || ""), ".coder", "settings.json"))).pluginConfigs)[id]).options;
  if (o && typeof o === "object") Object.assign(saved, o);
  // (`given`: an account plugin's values, saved on the account and sent with its files. 2026-12-22.)
  if (given && typeof given === "object") Object.assign(saved, given);
  const out = {};
  for (const [k, d] of Object.entries(decl).slice(0, 100)) {
    if (!/^[A-Za-z_]\w*$/.test(k) || !d || typeof d !== "object") continue;
    // (`raw`: an MCP server's configuration, where the reference substitutes every value, sensitive ones too. 2026-12-15.)
    if (d.sensitive === true && !raw) { out[k] = "[sensitive option " + k + "]"; continue; }
    const v = Object.prototype.hasOwnProperty.call(saved, k) ? saved[k] : d.default;
    if (v === undefined || v === null) continue;
    out[k] = Array.isArray(v) ? v.map(String).join(",") : String(v);
  }
  return out;
}
/**
 * A PLUGIN'S MCP SERVERS WITH ITS userConfig VALUES (the reference's manifest docs: "${user_config.KEY}" is substituted in MCP
 * server configs; an optional option left blank must not stop the server, so an unset one is ""), in command, args, env, url,
 * headers and cwd. A headersHelper is left as written: one that names a user_config value is refused where the servers are
 * read (local-mcp.mjs readServers), as the reference refuses it. 2026-12-15.
 */
export function withServerOptions(servers, values) {
  const sub = (v) => (typeof v === "string" ? v.replace(/\$\{user_config\.([A-Za-z_]\w*)\}/g, (all, k) => (Object.prototype.hasOwnProperty.call(values, k) ? values[k] : "")) : v);
  const out = {};
  for (const [name, c] of Object.entries(servers || {})) {
    if (!c || typeof c !== "object" || Array.isArray(c)) { out[name] = c; continue; }
    const x = { ...c };
    for (const k of ["command", "url", "cwd"]) if (typeof x[k] === "string") x[k] = sub(x[k]);
    if (Array.isArray(x.args)) x.args = x.args.map(sub);
    for (const k of ["env", "headers"]) if (x[k] && typeof x[k] === "object" && !Array.isArray(x[k])) x[k] = Object.fromEntries(Object.entries(x[k]).map(([a, b]) => [a, sub(b)]));
    out[name] = x;
  }
  return out;
}
export const withUserConfig = (text, opts) => (opts ? String(text).replace(/\$\{user_config\.([A-Za-z_]\w*)\}/g, (all, k) => (Object.prototype.hasOwnProperty.call(opts, k) ? opts[k] : all)) : String(text));

/**
 * PLUGIN.JSON'S OWN COMPONENT PATHS (Claude Code's plugin manifest: "commands", "agents", "skills", "hooks", "mcpServers" may
 * name extra files or folders, "./"-relative, a string or a list, 2026-12-03; skills add to skills/, hooks and mcpServers
 * merge with their default files, and commands and agents replace their folders, componentPaths below, 2026-12-15). Only paths
 * inside the plugin's folder are read.
 */
export function manifestPaths(root, v) {
  const out = [];
  for (const x of (Array.isArray(v) ? v : [v]).filter((y) => typeof y === "string").slice(0, SKILLS_MAX)) {
    const f = resolve(root, x);
    if (f === root || f.startsWith(resolve(root) + "/") || f.startsWith(resolve(root) + "\\")) out.push(f);
  }
  return out;
}
const isDir = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };
const insideOf = (root, f) => { const r = resolve(root); return f === r || f.startsWith(r + "/") || f.startsWith(r + "\\"); };
/**
 * A MANIFEST KEY THAT REPLACES ITS DEFAULT FOLDER (manifest-reference.md "Containment and existence", 2026-12-15): its paths
 * inside the plugin's folder that exist; the others are not read and give the reference's Errors-tab line,
 * `<component> path escapes plugin directory: <path>` or `<component> path not found: <path>`.
 */
function componentPaths(root, v, key, issues) {
  const out = [];
  for (const x of (Array.isArray(v) ? v : [v]).filter((y) => typeof y === "string").slice(0, SKILLS_MAX)) {
    const f = resolve(root, x);
    if (!insideOf(root, f)) { issues.push(key + " path escapes plugin directory: " + x); continue; }
    if (!existsSync(f)) { issues.push(key + " path not found: " + f); continue; }
    out.push(f);
  }
  return out;
}
/** A folder's .md files and its subfolders' (components.md: "A subdirectory adds a segment"): [{ file, segs }], at most `max`. */
function walkMd(dir, max = 100, segs = []) {
  const out = [];
  for (const n of list(dir)) {
    if (out.length >= max) break;
    const f = join(dir, n);
    if (n.endsWith(".md")) { try { if (statSync(f).isFile()) out.push({ file: f, segs }); } catch { /* gone */ } }
    else if (segs.length < 4 && NAME_RE.test(n) && isDir(f)) out.push(...walkMd(f, max - out.length, [...segs, n]));
  }
  return out;
}
/** A manifest's or a marketplace entry's dependencies, as ids with their ranges: [{ id, range, optional }]. */
export function dependenciesOf(manifest, ownMk) {
  const out = [];
  for (const [l, optional] of [[manifest && manifest.dependencies, false], [manifest && manifest.optionalDependencies, true]]) {
    for (const d of Array.isArray(l) ? l : []) {
      const dn = typeof d === "string" ? d : obj(d).name;
      if (typeof dn !== "string" || !dn) continue;
      const [n, mk0] = dn.split("@"), mk = mk0 || (typeof obj(d).marketplace === "string" ? obj(d).marketplace : "") || ownMk;
      out.push({ id: (mk ? n + "@" + mk : n).toLowerCase(), range: typeof d === "object" && typeof obj(d).version === "string" ? obj(d).version : "", optional });
    }
  }
  return out;
}

/** One plugin's parts from its folder. (`dataDir` and `options`: an account plugin's own data folder and saved values.) */
const CMDS_WHY = "only its first 100 commands are used", AGENTS_WHY = "only the first 30 agents are used";
// (`starts`: of an account's plugin, what its page shows that starts by itself, src/plugin-github.mjs startsOf. Nothing else of it is started
// here: a connector its page left out, for its name or the size of its file, ran all the same. One put in before 2026-12-31 has no such list.)
export const startOk = (starts) => (kind, name, config) => !Array.isArray(starts) || starts.includes(createHash("sha256").update(startText(kind, name, config)).digest("hex").slice(0, 32));
export function readPlugin(home, id, root, { dataDir = "", options = null, entry = null, starts = null } = {}) {
  const own0 = readJson(join(root, ".coder-plugin", "plugin.json")) || readJson(join(root, ".claude-plugin", "plugin.json"));
  // (Its marketplace entry's own parts, kept with the install: plugin-rules.mjs manifestWithEntry. 2026-12-26.)
  const merged = manifestWithEntry(own0 || {}, !!own0, entry, String(id).split("@")[0]);
  if (merged.error) throw new Error(merged.error);
  const manifest = merged.manifest, extra = merged.extra;
  const ns = typeof manifest.name === "string" && NAME_RE.test(manifest.name) ? manifest.name : id.split("@")[0];
  const data = dataDir || pluginDataDir(home, id);
  const opts = pluginOptionValues(home, id, manifest, { given: options });
  const p = { id, plugin: ns, root, data, description: typeof manifest.description === "string" ? manifest.description.replace(/\s+/g, " ").slice(0, 300) : "", skills: [], agents: [], hooks: null, servers: {}, skillIssues: [], ...(manifest.lspServers !== undefined ? { lspDeclared: manifest.lspServers } : {}) };
  // (A "skills" path of "." is the plugin's own folder, holding one SKILL.md: the reference's changelog. 2026-12-09.)
  const skillPaths = [manifest.skills, extra.skills].flat().filter((x) => x !== undefined && x !== null);
  const skillDirs = [...new Set([...(merged.onlySkills ? [] : [join(root, "skills")]), ...manifestPaths(root, skillPaths), ...(skillPaths.some((x) => typeof x === "string" && /^\.\/?$/.test(x.trim())) ? [root] : [])])];
  // (One skill at the plugin's own root: "with no skills/ directory and no skills manifest key, a SKILL.md at the plugin root loads as one
  // skill". Such a plugin had none. 2026-12-31.)
  if (!skillPaths.length && !isDir(join(root, "skills"))) skillDirs.push(root);
  // (Read as any skill's file is, PS9, 2026-12-22: a description over several lines, or its text's first line when it has none; a
  // folder with a space in its name; a name that already starts with the plugin's, "acme:fancy", not doubled.)
  const skillOne = (dir, n) => {
    const file = join(dir, "SKILL.md"), body = readText(file);
    if (body === null || !nameOk(n) || n.includes(":")) return;
    const own = frontMatter(body).meta.name, given = typeof own === "string" || typeof own === "number" ? String(own).trim() : "";
    const short = given.toLowerCase().startsWith(ns.toLowerCase() + ":") ? given.slice(ns.length + 1) : given;
    const name = ns + ":" + (nameOk(short) && !short.includes(":") ? short : n);
    const wrong = [], f = skillFrom(body, name, dir, { plugin: true, issues: wrong, file }) || {};
    for (const x of wrong) if (x.kind === "broken" && p.skillIssues.length < 20) p.skillIssues.push(x);
    // (Two skill folders with one name: the first is kept, the same one each time, and both folders are named, the reference's
    // "/plugin warning that names the folders". 2026-12-09.)
    const was = p.skills.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (was) { if (p.skillIssues.length < 20) p.skillIssues.push({ kind: "duplicate", name, files: [was.dir, dir] }); return; }
    p.skills.push({ name, description: f.description || "", body: withVars(body, root, data, opts), source: "plugin " + ns, plugin: id, root, data, dir });
  };
  for (const d of skillDirs) {
    // (The plugin's own root goes by the plugin's name, not by its version's folder. A SKILL.md left in skills/ itself hid every skill beside it. 2026-12-31.)
    if (existsSync(join(d, "SKILL.md")) && !(d === join(root, "skills") && list(d).some((n) => existsSync(join(d, n, "SKILL.md"))))) { skillOne(d, d === root ? ns : basename(d)); continue; }
    // (A folder of hundreds of skills loads whole, as a project's does: SKILLS_MAX. It stopped at 100. 2026-12-22.)
    for (const n of list(d).slice(0, SKILLS_MAX)) skillOne(join(d, n), n);
  }
  // (COMMANDS AND AGENTS, components.md and manifest-reference.md "How each key combines with its default location",
  // 2026-12-15: "When you set commands, the default commands/ directory isn't scanned", and the same for agents, with the
  // warning `Default <folder>/ folder is ignored because the manifest sets "<key>"` unless a manifest path is inside that
  // folder; "commands/db/migrate.md is /my-plugin:db:migrate"; `commands` may also be an object map of `source` files and
  // inline `content`; agents in subfolders of agents/ load as my-plugin:review:security, a file the manifest lists without its
  // subfolders, and "agents entries must be .md files. Directories aren't accepted".)
  const issues = [...merged.issues];
  p.issues = issues;
  p.deps = dependenciesOf(manifest, String(id).split("@")[1] || "");
  const addCommand = (name, body, desc) => {
    const full = ns + ":" + name;
    if (body === null || p.skills.some((s) => s.name.toLowerCase() === full.toLowerCase()) || p.skills.length >= SKILLS_MAX) return;
    p.skills.push({ name: full, description: desc || (skillFrom(body, full, root, { plugin: true, command: true }) || {}).description || "", body: withVars(body, root, data, opts), source: "plugin " + ns, plugin: id, root, data, dir: root });
  };
  const ignoredDefault = (key, folder, paths) => { const d = join(root, folder); if (isDir(d) && !paths.some((f) => insideOf(d, f))) issues.push("Default " + folder + "/ folder is ignored because the manifest sets \"" + key + "\""); };
  const cmdName = (segs, f) => [...segs, basename(f, ".md")].join(":");
  let ncmd = 0;
  const cmdFile = (f, segs) => { const n = cmdName(segs, f); if (!n.split(":").every((x) => NAME_RE.test(x))) return; if (ncmd === 100 && !issues.includes(CMDS_WHY)) issues.push(CMDS_WHY); if (ncmd < 100) { ncmd++; addCommand(n, readText(f), ""); } };
  const readCommands = (mc, added) => {
  if (mc === undefined || mc === null) for (const x of walkMd(join(root, "commands"), 101)) cmdFile(x.file, x.segs);
  else if (typeof mc === "object" && !Array.isArray(mc)) {
    const srcs = [];
    for (const [k, v0] of Object.entries(mc).slice(0, 100)) {
      const v = obj(v0);
      if (!NAME_RE.test(k)) continue;
      if ((typeof v.source === "string") === (typeof v.content === "string")) { issues.push("commands." + k + " must set exactly one of source or content"); continue; }
      if (typeof v.content === "string") { addCommand(k, v.content, typeof v.description === "string" ? v.description : ""); continue; }
      const [f] = componentPaths(root, v.source, "commands", issues);
      if (!f) continue;
      srcs.push(f);
      addCommand(k, readText(f), typeof v.description === "string" ? v.description : "");
    }
    if (!added) ignoredDefault("commands", "commands", srcs);
  } else {
    const paths = componentPaths(root, mc, "commands", issues);
    for (const f of paths) { if (isDir(f)) for (const x of walkMd(f, 101)) cmdFile(x.file, x.segs); else if (f.endsWith(".md")) cmdFile(f, []); }
    if (!added) ignoredDefault("commands", "commands", paths);
  }
  };
  readCommands(manifest.commands, false);
  if (extra.commands !== undefined) readCommands(extra.commands, true);
  const addAgent = (f, segs) => {
    const text = readText(f, 200_000);
    const sub = segs.join(":");
    if (text === null || p.agents.some((a) => a.file === basename(f) && (a.sub || "") === sub)) return;
    if (p.agents.length >= 30) { if (!issues.includes(AGENTS_WHY)) issues.push(AGENTS_WHY); return; }
    const whole = withVars(text, root, data, opts);
    if (whole.length > 20_000) issues.push("agent " + basename(f) + " is " + whole.length.toLocaleString("en-US") + " characters: only its first 20,000 are used");
    p.agents.push({ plugin: ns, id, enabled: true, file: basename(f).slice(0, 120), ...(sub ? { sub } : {}), text: whole.slice(0, 20_000) });
  };
  const readAgents = (ma, added) => {
  if (ma === undefined || ma === null) for (const x of walkMd(join(root, "agents"), 31)) addAgent(x.file, x.segs);
  else {
    const paths = componentPaths(root, ma, "agents", issues);
    for (const f of paths) {
      if (isDir(f)) issues.push("agents path is a directory: " + f + ". Directories aren't accepted: list each agent's .md file");
      else if (!f.endsWith(".md")) issues.push("agents path is not a .md file: " + f);
      else addAgent(f, []);
    }
    if (!added) ignoredDefault("agents", "agents", paths);
  }
  };
  readAgents(manifest.agents, false);
  if (extra.agents !== undefined) readAgents(extra.agents, true);
  // (Hooks: hooks/hooks.json, then the manifest's: inline, or a path or paths to more hooks files; merged per event.)
  const hookSets = [[readJson(join(root, "hooks", "hooks.json")), false, join(root, "hooks", "hooks.json")]];
  for (const x of (Array.isArray(manifest.hooks) ? manifest.hooks : [manifest.hooks]).slice(0, 20)) {
    if (x && typeof x === "object" && !Array.isArray(x)) hookSets.push([x, true, ""]);
    else if (typeof x === "string") for (const f of manifestPaths(root, x)) hookSets.push([readJson(f), false, f]);
  }
  // (A hooks FILE wraps its events in a top-level "hooks" key, and "a file that contains only the event map, without that
  // wrapper, fails to load"; an inline object is the event map itself (manifest-reference.md "hooks"). A mod's hooks.json,
  // `{ "modules": [...] }` beside any settings hooks under `hooks`, so gives only those: Coder runs no mods (owner,
  // 2026-12-15), and its `modules` is never read as a hook event. 2026-12-15.)
  for (const [h, inline, file] of hookSets) {
    if (!h || typeof h !== "object" || Array.isArray(h)) continue;
    const ev = inline && !(h.hooks && typeof h.hooks === "object") ? h : h.hooks && typeof h.hooks === "object" && !Array.isArray(h.hooks) ? h.hooks : null;
    if (!ev) { if (!Array.isArray(h.modules)) issues.push("Couldn't load hooks from " + file + ": it has no top-level \"hooks\" key"); continue; }
    p.hooks = p.hooks || {};
    for (const [k, v] of Object.entries(ev)) if (Array.isArray(v)) p.hooks[k] = [...(p.hooks[k] || []), ...v];
  }
  for (const [k, v] of Object.entries(merged.hooks || {})) if (Array.isArray(v)) p.hooks = { ...(p.hooks || {}), [k]: v };
  // (MCP servers: .mcp.json, then the manifest's: inline, or a path or paths to more .mcp.json-shaped files.)
  // (The file with or without the "mcpServers" wrapper, as the manifest's files and the account's plugins are read. 2026-12-26.)
  const root0 = obj(readJson(join(root, ".mcp.json")));
  const servers = {}, addServers = (m) => { for (const [k, v] of Object.entries(obj(obj(m).mcpServers || m))) if (serverNameOk(k) && v && typeof v === "object" && !Array.isArray(v)) servers[k] = v; };
  addServers(root0);
  // (A list may hold some of each, "an array mixing them": one written out in it was left out. 2026-12-31.)
  for (const x of Array.isArray(manifest.mcpServers) ? manifest.mcpServers : [manifest.mcpServers]) if (typeof x === "string") { for (const f of manifestPaths(root, x)) addServers(readJson(f)); } else addServers(x);
  const shown = startOk(starts);
  for (const [k, v] of Object.entries(servers)) if ((typeof v.url !== "string" || v.url.includes("${")) && !shown("connector", k, v)) { delete servers[k]; issues.push("its connector " + k + " is not started: it is not on the plugin's page"); }
  p.servers = withServerOptions(servers, pluginOptionValues(home, id, manifest, { raw: true, given: options }));
  // (The web ones whose address holds a value filled in here: the account can't keep such a connector, so an account plugin's are
  // started on this computer. 2026-12-22.)
  p.filledUrls = Object.keys(servers).filter((k) => typeof obj(servers[k]).url === "string" && servers[k].url.includes("${"));
  // (Monitors: experimental.monitors, else a top-level monitors, else monitors/monitors.json. coder-pluginmonitors.mjs, 2026-12-09.)
  const mon = pluginMonitorsOf(root, manifest, readJson, ns);
  p.monitors = mon.monitors.filter((m) => shown("monitor", m.name, [m.command, m.when]) || (mon.errors.push("monitor \"" + m.name + "\" is not started: it is not on the plugin's page"), false));
  p.monitorErrors = mon.errors;
  return p;
}

/**
 * THE PLUGINS ON IN THIS FOLDER'S CHAT, read again before each message: { plugins, ownerSkills, pluginHooks, pluginAgents,
 * pluginFiles, roots } (`roots`: their folders and their data folders, which the agent accepts as plugin folders).
 */
/** The plugins whose agents are past the 30 a chat takes in all (one plugin's own over that is said where it is read). */
const agentsLeft = (plugins) => { let n = 0; return plugins.flatMap((p) => { const had = n; n += p.agents.length; return n > 30 && had > 0 && p.agents.length ? [{ plugin: p.plugin, id: p.id, text: had >= 30 ? "its agents are not used: a chat takes 30 plugin agents in all" : "only its first " + (30 - had) + " agents are used: a chat takes 30 plugin agents in all" }] : []; }); };
export function localPlugins(home, folder) {
  const on = enabledPluginsFor(home, folder);
  const plugins = [], failed = [];
  // (A plugin turned on that could not be loaded, its folder missing or unreadable: `failed`, so the skill tool says the plugin
  // could not be loaded rather than calling its skill unknown, the reference's changelog. 2026-12-09.)
  const fail = (x, why) => { if (failed.length < 20) failed.push({ plugin: String(x.id).split("@")[0], id: x.id, why }); };
  const inst = installedFor(home, folder);
  for (const x of inst) {
    if (on[x.id.toLowerCase()] !== true) continue;
    // (One past the most is said, not left out without a word. 2026-12-26.)
    if (plugins.length >= PLUGINS_MAX) { fail(x, "a chat loads at most " + PLUGINS_MAX + " plugins: turn one off to use this one"); continue; }
    try { if (!statSync(x.root).isDirectory()) { fail(x, "its folder is not a folder"); continue; } } catch { fail(x, "its folder is missing"); continue; }
    try { plugins.push(readPlugin(home, x.id, x.root, { entry: x.entry })); } catch (e) { fail(x, "it could not be read: " + String((e && e.message) || e).slice(0, 120)); continue; }
  }
  // (DEPENDENCIES, CHECKED AT EVERY LOAD, dependencies.md and troubleshooting.md "Dependency errors", 2026-12-15: a plugin
  // whose dependency is not installed, is off, or is outside the declared range stays off, with `Dependency "<dep>" is not
  // installed`, `Dependency "<dep>" is disabled — enable it or remove the dependency` or `Requires "<dep>" <range>, installed
  // <version>`. A dependency that itself stays off counts as off. Optional dependencies don't hold a plugin back.)
  const version = new Map(inst.map((x) => [x.id.toLowerCase(), x.version || ""]));
  for (let again = true; again;) {
    again = false;
    const loaded = new Set(plugins.map((p) => p.id.toLowerCase()));
    for (const p of [...plugins]) {
      let why = "";
      for (const d of (p.deps || []).filter((x) => !x.optional)) {
        if (!version.has(d.id)) why = "Dependency \"" + d.id + "\" is not installed";
        else if (!loaded.has(d.id)) why = "Dependency \"" + d.id + "\" is disabled — enable it or remove the dependency";
        else if (d.range && !satisfies(version.get(d.id), d.range)) why = "Requires \"" + d.id + "\" " + d.range + ", installed " + (version.get(d.id) || "unknown");
        if (why) break;
      }
      if (why) { plugins.splice(plugins.indexOf(p), 1); fail(p, why); again = true; }
    }
  }
  // (${CLAUDE_PLUGIN_DATA} is "created on first reference": made here for a plugin with hooks or servers, which may use it.)
  for (const p of plugins) if ((p.hooks || Object.keys(p.servers).length) && !existsSync(p.data)) { try { mkdirSync(p.data, { recursive: true, mode: 0o700 }); } catch { /* not this time */ } }
  return {
    plugins,
    failed,
    pluginIssues: [...agentsLeft(plugins), ...plugins.flatMap((p) => (p.issues || []).map((text) => ({ plugin: p.plugin, id: p.id, text })))].slice(0, 50),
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

/**
 * The names of the plugins the person added to their account. One of these with a name one of Go Farther's skills had as a plugin
 * ("code-review") has that name's switch on this computer to itself: turned off here, it took ours away too. 2026-12-31.
 */
export const accountPluginNames = (parts) => new Set((parts && Array.isArray(parts.files) ? parts.files : []).filter((f) => f && typeof f.id === "string" && f.id.includes("@")).map((f) => syncedName(f.id)));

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
  const P = obj(parts), taken = new Set((Array.isArray(localNames) ? localNames : []).map((n) => String(n).toLowerCase())), theirs = accountPluginNames(P);
  const ok = (x) => x && typeof x.id === "string" && x.enabled !== false && syncedOn(syncedName(x.id), sync && !x.id.includes("@") && theirs.has(syncedName(x.id)) ? { all: sync.all } : sync) && !taken.has(syncedName(x.id)) && !taken.has(String(x.plugin || "").toLowerCase());
  const re = (x) => ({ ...toSyncedPaths(x, home), id: syncedName(x.id) + "@" + SYNCED, synced: true });
  const pluginHooks = (Array.isArray(P.hooks) ? P.hooks : []).filter(ok).map(re);
  const pluginAgents = (Array.isArray(P.agents) ? P.agents : []).filter(ok).map(re).slice(0, 30);
  // (Unpacked: every plugin the account has on, so turning one off here never deletes its data folder.)
  const unpack = (Array.isArray(P.files) ? P.files : []).filter((f) => f && typeof f.id === "string" && f.enabled !== false).map((f) => ({ ...f, id: syncedName(f.id) + "@" + SYNCED }));
  const pluginFiles = (Array.isArray(P.files) ? P.files : []).filter(ok).map((f) => { const r = re(f); delete r.key; delete r.base; delete r.options; delete r.stamp; return { ...r, enabled: true }; });
  // (EVERY PLUGIN OF THE ACCOUNT KEEPS ITS DATA FOLDER, on or off: only an uninstall deletes it. Until 2026-12-22 turning one
  // off on the account deleted it.)
  const dataFolders = (Array.isArray(P.files) ? P.files : []).filter((f) => f && typeof f.data === "string").map((f) => f.data.split("/").pop());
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
    // (Remote servers already come as the account's connectors: only the ones that run a command here, and those whose address
    // is filled in here, unpackedServers below.)
    for (const [k, v] of Object.entries(obj(readUnpacked(f.root)))) if (v && typeof v === "object" && (typeof v.url !== "string" || v.filledHere === true)) { const { filledHere: _f, ...own } = v; servers[k] = own; }
    const ns = (pluginHooks.find((h) => h.id === f.id) || pluginAgents.find((a) => a.id === f.id) || {}).plugin || syncedName(f.id);
    if (Object.keys(servers).length) plugins.push({ id: f.id, plugin: ns, root: f.root, data: f.data, servers });
  }
  return { pluginHooks, pluginAgents, pluginFiles, pluginMonitors, plugins, unpack, dataFolders, names: [...new Set([...pluginHooks, ...pluginAgents, ...pluginFiles].map((x) => syncedName(x.id)))] };
}

/** An unpacked account plugin's servers that start here: those that run a command, and web ones whose address is filled in here. */
export const unpackedServers = (p) => Object.fromEntries(Object.entries(obj(p && p.servers)).filter(([, v]) => v && typeof v === "object").map(([k, v]) => [k, typeof v.url === "string" && Array.isArray(p.filledUrls) && p.filledUrls.includes(k) ? { ...v, filledHere: true } : v]));
/**
 * THE ACCOUNT PLUGINS' SKILLS, FROM THEIR UNPACKED FOLDERS (2026-12-22). The Worker sends a skill's text only: cut at 20,000
 * characters, without its header (disable-model-invocation, allowed-tools, arguments, context: fork ...) and with paths of
 * Coder's old cloud machines, so a skill's own files and scripts could not be found. A plugin unpacked here gives all its skills
 * as this computer's plugins do; one that isn't (a built-in one, or its files not fetched yet) keeps the Worker's.
 * `read`: [{ id (the account's id), parts (readPlugin's) }].
 */
export function withUnpackedSkills(skills, read, home) {
  const by = new Map(read.map((r) => [String(r.id).toLowerCase(), r]));
  const out = [], done = new Set();
  const add = (r) => { if (done.has(r)) return; done.add(r); for (const s of r.parts.skills) out.push({ ...s, plugin: r.id }); };
  for (const s of Array.isArray(skills) ? skills : []) {
    const r = s && typeof s.plugin === "string" ? by.get(s.plugin.toLowerCase()) : null;
    if (r) { add(r); continue; }
    if (home && s && typeof s.plugin === "string" && String(s.body || "").includes(CLOUD_HOME + "/")) out.push({ ...s, body: toSyncedPaths(s.body, home) }); else out.push(s);
  }
  for (const r of read) add(r);
  return out;
}
/**
 * THE SAME IN A CLOUD CHAT (2026-12-31), whose plugins are unpacked in /opt/coder-plugins (coder-pluginfiles.mjs, `files`): there too the
 * Worker's text came without its header, so a skill only the person may start could be started by Coder, and named arguments stayed
 * empty words. The tools a skill's header allows itself still ask here, as before (`noGrant`: coder-plugins.mjs withOwnerSkills).
 */
export function cloudPluginSkills(skills, files, { map = (p) => p } = {}) {
  const read = [];
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || f.enabled === false || typeof f.id !== "string" || typeof f.root !== "string") continue;
    const root = map(f.root); if (!existsSync(join(root, ".coder-unpacked"))) continue;
    try { read.push({ id: f.id, parts: readPlugin(CLOUD_HOME, f.id, root, { dataDir: map(String(f.data || "")), options: f.options || null, entry: f.entry || null }) }); } catch { /* the Worker's copy */ }
  }
  for (const r of read) for (const s of r.parts.skills) s.noGrant = true;
  return withUnpackedSkills(skills, read, "");
}
/**
 * WHOSE EACH DATA FOLDER IS (2026-12-22): ~/.coder/plugins/synced/data-owners.json, { folder: account }. A computer two accounts
 * use keeps the data folders of the one not signed in. Notes `mine` as this account's → the folders of other accounts.
 */
export function othersDataFolders(home, account, mine) {
  const f = join(syncedHome(home), "data-owners.json"), was = obj(readJson(f)), now = { ...was };
  if (account) for (const n of mine) now[n] = account;
  if (JSON.stringify(now) !== JSON.stringify(was)) { try { mkdirSync(syncedHome(home), { recursive: true }); writeFileSync(f, JSON.stringify(now) + "\n"); } catch { /* next time */ } }
  return Object.keys(now).filter((n) => now[n] !== account);
}

/**
 * THE ACCOUNT PLUGINS' LANGUAGE SERVERS ON THIS COMPUTER (2026-12-09): the synced plugins that load here (syncedParts'
 * pluginFiles), each with its marketplace entry's servers (`lsp`, a strict:false entry's), written to
 * ~/.coder/plugins/synced/lsp-plugins.json each time they are read, so the language-server keeper, which has no sign-in, finds
 * them (coder-lsp-plugins.mjs pluginLspFor). -> the list written.
 */
export const SYNCED_LSP_FILE = "lsp-plugins.json";
export function writeSyncedLspIndex(home, pluginFiles) {
  const list = (Array.isArray(pluginFiles) ? pluginFiles : []).filter((f) => f && typeof f.id === "string" && typeof f.root === "string" && isAbsolute(f.root)).slice(0, 30).map((f) => ({ id: f.id, root: f.root, ...(typeof f.data === "string" ? { data: f.data } : {}), ...(f.lsp !== undefined ? { lsp: f.lsp } : {}), ...(Array.isArray(f.starts) ? { starts: f.starts } : {}) }));
  try { mkdirSync(syncedHome(home), { recursive: true }); writeFileSync(join(syncedHome(home), SYNCED_LSP_FILE), JSON.stringify({ plugins: list }) + "\n"); } catch { /* best effort */ }
  return list;
}
/** The list writeSyncedLspIndex last wrote, or []. */
export function syncedLspIndex(home) {
  const j = readJson(join(syncedHome(home), SYNCED_LSP_FILE));
  return j && Array.isArray(j.plugins) ? j.plugins.filter((f) => f && typeof f.id === "string" && /@synced$/.test(f.id) && typeof f.root === "string" && isAbsolute(f.root)).slice(0, 30) : [];
}

/** This computer's installed plugins, on and off, for list_plugins: [{ id, name, description, on, contents }]. */
export function localPluginRows(home, folder) {
  const on = enabledPluginsFor(home, folder), out = [];
  const n = (k, w) => (k ? k + " " + w + (k === 1 ? "" : "s") : "");
  for (const x of installedFor(home, folder).slice(0, 60)) {
    let p = null;
    try { p = statSync(x.root).isDirectory() ? readPlugin(home, x.id, x.root, { entry: x.entry }) : null; } catch { p = null; }
    const hooks = p && p.hooks ? Object.values(p.hooks).reduce((a, g) => a + (Array.isArray(g) ? g.reduce((b, y) => b + (y && Array.isArray(y.hooks) ? y.hooks.length : 0), 0) : 0), 0) : 0;
    const contents = p ? [n(p.skills.length, "skill"), n(p.agents.length, "agent"), n(hooks, "hook"), n(Object.keys(p.servers).length, "connector"), n(lspServerNames(x.root, { lspServers: p.lspDeclared }, x.lsp).length, "LSP server")].filter(Boolean).join(", ") || "nothing yet" : "its folder is missing";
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
        // (`real`: the Worker answered, so an empty list is one with no plugins, not one that could not be read. `keepData`, the
        // data folders kept after an uninstall, was dropped here until 2026-12-22, so "Keep data" kept nothing.)
        last = { real: true, account: typeof j.account === "string" ? j.account.slice(0, 40) : "", keepData: Array.isArray(j.keepData) ? j.keepData.slice(0, 100) : [], hooks: j.hooks.slice(0, 30), agents: j.agents.slice(0, 30), files: j.files.slice(0, 30) };
        return last;
      } catch { return last; }
    },
  };
}

/** The account's skills with those of the plugins this computer turned off left out (a skill's `plugin` is its id). */
// (And those of a plugin whose name one of this computer's plugins has: "never override a same-named plugin you installed".)
// (`theirs`: accountPluginNames.)
export const syncedSkills = (skills, sync, localNames = [], theirs = new Set()) => {
  // (With the saved-skills switch off, only skills that belong to an account plugin are kept.)
  // (Ours stay: they are not the person's saved ones. One that was a plugin follows the switch this computer had for it. 2026-12-27.)
  const own = (s) => (s && s.ours === true ? s.off === true || typeof s.was !== "string" || theirs.has(syncedName(s.was)) || !(sync && Array.isArray(sync.off) && sync.off.includes(syncedName(s.was))) : !(sync && sync.skills === false) || (s && typeof s.plugin === "string"));
  const taken = new Set((Array.isArray(localNames) ? localNames : []).map((n) => String(n).toLowerCase()));
  return (Array.isArray(skills) ? skills : []).filter(own).filter((s) => !s || typeof s.plugin !== "string" || (syncedOn(syncedName(s.plugin), sync) && !taken.has(syncedName(s.plugin))));
};

// (What list_plugins reads in a local chat, named by the runner: { local: rows, sync }. A cloud chat has none.)
let LOCAL_LIST = null;
export function setLocalPluginList(fn) { LOCAL_LIST = typeof fn === "function" ? fn : null; }
export function localPluginListNow() { try { return LOCAL_LIST ? LOCAL_LIST() : null; } catch { return null; } }
