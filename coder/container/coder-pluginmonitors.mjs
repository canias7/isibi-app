// A PLUGIN'S MONITORS (2026-12-09; the owner approved copying Claude Code's plugin monitors). Claude Code's plugin docs
// (plugins/components.md "Monitors", plugins/manifest-reference.md "monitors", errors.md "plugin-command-references-user-config"):
//   - "A monitor is a shell command that runs in the background for the whole session. What it prints reaches Claude as
//     notifications." Saved in monitors/monitors.json, or the manifest's `experimental.monitors` ("A .json file holding the
//     monitors array, or the array itself"), which "is read instead of monitors/monitors.json". "A top-level `monitors` key
//     still loads."
//   - "Each entry is a strict object": name (required, "Identifier unique within the plugin"), command (required), description
//     (required, "Short summary shown in the task panel and notification summaries"), when (optional: "always", the default,
//     "starts at session start"; "on-skill-invoke:<skill>", "starts the first time that skill runs").
//   - "The command runs in a shell, in the session's current working directory. It runs with your full user permissions and
//     outside the sandbox."
//   - "plugin monitors don't start in non-interactive mode with the -p flag" (Coder's: a job from GitHub, and Gloopy's).
//   - "`command` gets the path variables and ${ENV_VAR} from the environment, but never ${user_config.*}. A monitor that
//     references one doesn't start, and monitor processes don't receive CLAUDE_PLUGIN_OPTION_<KEY> either."
//   - "if you disable a plugin mid-session, Claude Code doesn't stop monitors that are already running. They stop when the
//     session ends."
// The machine starts them (server.mjs startPluginMonitors) as monitors with no deadline; their lines reach Coder as a
// monitor's events do (monitorNews).
import { join, resolve } from "node:path";

const FIELDS = new Set(["name", "command", "description", "when"]);
export const MONITORS_MAX = 20;
const WHEN_SKILL = /^on-skill-invoke:(.{1,200})$/;

/** Claude Code's error for a monitor whose command names ${user_config.*} (errors.md), with the plugin's name. */
export const userConfigRefused = (name, plugin) => "Monitor \"" + name + "\" from plugin " + plugin + " references ${user_config.*} in its command. The substituted value would be passed to a shell. Monitor commands cannot safely reference ${user_config.*}; have the monitor script read the value from a config file or prompt instead.";

const inside = (root, x) => {
  if (typeof x !== "string" || !x) return "";
  const r = resolve(root), f = resolve(root, x);
  return f.startsWith(r + "/") || f.startsWith(r + "\\") ? f : "";
};

/**
 * A plugin's monitors from its folder: `experimental.monitors` (a path inside the plugin, or the array), else a top-level
 * `monitors`, else monitors/monitors.json. → { monitors: [{ name, command, description, when }], errors: [text] }.
 * `readJson(file)` → the parsed file or null.
 */
export function pluginMonitorsOf(root, manifest, readJson, plugin = "") {
  const m = manifest && typeof manifest === "object" ? manifest : {};
  const exp = m.experimental && typeof m.experimental === "object" && !Array.isArray(m.experimental) ? m.experimental : {};
  const key = exp.monitors !== undefined ? exp.monitors : m.monitors;
  const errors = [];
  let list = null;
  if (Array.isArray(key)) list = key;
  else if (typeof key === "string") {
    const f = inside(root, key);
    if (!f) errors.push("monitors path escapes plugin directory: " + key);
    else { const j = readJson(f); if (Array.isArray(j)) list = j; else errors.push("monitors path not found: " + key); }
  } else if (key === undefined) { const j = readJson(join(root, "monitors", "monitors.json")); if (Array.isArray(j)) list = j; }
  const out = [];
  // (Past a limit is said; a command cut at its limit ran without its end. 2026-12-26.)
  if (Array.isArray(list) && list.length > MONITORS_MAX) errors.push("only its first " + MONITORS_MAX + " monitors are used");
  for (const e of Array.isArray(list) ? list.slice(0, MONITORS_MAX) : []) {
    if (!e || typeof e !== "object" || Array.isArray(e)) { errors.push("a monitor entry is not an object"); continue; }
    const extra = Object.keys(e).filter((k) => !FIELDS.has(k));
    const nm = typeof e.name === "string" ? e.name.trim() : "";
    if (extra.length) { errors.push("monitor \"" + (nm || "?") + "\" has unknown field" + (extra.length === 1 ? "" : "s") + ": " + extra.join(", ")); continue; }
    if (!nm || typeof e.command !== "string" || !e.command.trim() || typeof e.description !== "string" || !e.description.trim()) { errors.push("monitor \"" + (nm || "?") + "\" needs a name, a command and a description"); continue; }
    const when = e.when === undefined ? "always" : e.when;
    if (when !== "always" && !(typeof when === "string" && WHEN_SKILL.test(when))) { errors.push("monitor \"" + nm + "\" has an unknown when: " + String(when).slice(0, 80)); continue; }
    if (out.some((x) => x.name === nm)) { errors.push("monitor \"" + nm + "\" is declared twice"); continue; }
    if (e.command.length > 10_000) { errors.push("monitor \"" + nm.slice(0, 100) + "\" is not used: its command is over 10,000 characters"); continue; }
    if (/\$\{user_config\./.test(e.command)) { errors.push(userConfigRefused(nm, plugin || "?")); continue; }
    out.push({ name: nm.slice(0, 100), command: e.command, description: e.description.replace(/\s+/g, " ").trim().slice(0, 200), when });
  }
  return { monitors: out, errors };
}

/** Whether a monitor's `when` names this skill (its bare name, or the plugin's "<plugin>:<skill>"). */
export function whenSkill(when, skillName, plugin) {
  const m = WHEN_SKILL.exec(String(when || ""));
  if (!m) return false;
  const want = m[1].trim().replace(/^\//, "").toLowerCase(), got = String(skillName || "").replace(/^\//, "").toLowerCase();
  return !!got && (got === want || (!!plugin && got === (String(plugin) + ":" + want).toLowerCase()));
}

/** Its command with the path variables put in (${CLAUDE_PLUGIN_ROOT}, ${CLAUDE_PLUGIN_DATA}); ${ENV_VAR} is left to the shell. */
export const monitorCommand = (m, p) => String(m.command).split("${CLAUDE_PLUGIN_ROOT}").join(String(p.root || "")).split("${CLAUDE_PLUGIN_DATA}").join(String(p.data || ""));

/** The key a started monitor is known by in a chat (once per chat, as once per session). */
export const monitorKey = (p, m) => String(p.id || p.plugin || "") + "\u0000" + m.name;

/**
 * Which of the chat's plugin monitors start now: `trigger` "always" (the chat's start, each message for a plugin turned on
 * since), or { skill } (a skill just ran). `started`: the keys already started in this chat. → [{ plugin, monitor, key }].
 */
export function monitorsToStart(plugins, trigger, started) {
  const out = [];
  for (const p of Array.isArray(plugins) ? plugins : []) {
    if (!p || p.enabled === false || !Array.isArray(p.monitors)) continue;
    for (const m of p.monitors) {
      const key = monitorKey(p, m);
      if (started && started.has(key)) continue;
      const go = trigger === "always" ? m.when === "always" : trigger && typeof trigger === "object" && whenSkill(m.when, trigger.skill, p.plugin);
      if (go) out.push({ plugin: p, monitor: m, key });
    }
  }
  return out;
}

/** Whether this chat's run may start plugin monitors: never in a non-interactive run (a job from GitHub) or Gloopy's. */
export const pluginMonitorsAllowed = ({ github = false, gloopy = false } = {}) => !github && !gloopy;
