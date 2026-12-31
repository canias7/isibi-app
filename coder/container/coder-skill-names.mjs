/**
 * NAMES A PERSON'S OWN SKILL CAN'T TAKE (2026-12-22, the New skill screen): Coder's commands and their other names, and the
 * skills its pages are made with. /<name> runs those, so a saved skill of that name could never be typed. The page's own lists are SLASH, SLASH_MORE
 * and BUILTIN_SKILLS in public/coder.js and the built-in skills' texts are in this folder: test/skill-new-1222.test.mjs keeps
 * this list equal to them. No Node module here: Coder's Worker loads it too.
 */
export const COMMAND_NAMES = Object.freeze([
  "add-dir", "agents", "allowed-tools", "autocompact", "bashes", "btw", "bug", "checkpoint", "checkup", "clear",
  "code-review", "compact", "config", "context", "copy", "cost", "crons", "design", "design-sync", "diff", "doctor",
  "effort", "export", "feedback", "fork", "goal", "help", "hooks", "init", "list-agents", "loop", "mcp", "memory", "model",
  "motion", "new", "output-style", "pause", "peers", "permissions", "plan", "plugin", "proactive", "rc", "reload-skills",
  "remote-control", "rename", "reset", "resume", "review", "rewind", "routines", "sandbox", "scheduled", "schedules",
  "security-review", "security-scan", "settings", "share", "signins", "signout", "skill-doctor", "skills", "slides",
  "stats", "status", "subtask", "tasks", "team-onboarding", "todos", "undo", "usage", "voice", "whiteboard", "workflows",
]);
/** Names that are not on those lists but run something too: /plugins, the built-in workflow, the saved skills' own prefix. */
export const MORE_NAMES = Object.freeze(["plugins", "deep-research", "anthropic-skills"]);
export const BUILTIN_SKILL_NAMES = Object.freeze(["batch", "simplify", "run", "verify", "run-skill-generator", "fewer-permission-prompts", "update-config", "debug", "dataviz", "workflow-authoring", "page-design", "page-diagramming", "page-capabilities"]);
/** Those that are parts of Coder's pages, not skills on the Skills page: a person's own can't take their names. One of any other built-in skill's name is used in its place (2026-12-27). */
const PAGE_SKILLS = ["page-design", "page-diagramming", "page-capabilities"];
/** Why a skill of the person's own can't have this name ("" when it can). */
export function skillNameTaken(name) {
  const n = String(name || "").trim().toLowerCase();
  if (PAGE_SKILLS.includes(n)) return "/" + n + " is one of Coder's built-in skills. Pick another name.";
  if (COMMAND_NAMES.includes(n) || MORE_NAMES.includes(n)) return "/" + n + " is one of Coder's own commands. Pick another name.";
  return "";
}
/**
 * WHY A SKILL OR COMMAND NAME IS REFUSED, or "" (the reference's skills docs, "Characters a skill name can't hold": "A
 * zero-width space or a control character", "A private-use or unassigned character", "A character that changes the direction
 * of the text around it", "A blank other than one plain space between words", "`<` or `>`"). 2026-12-09.
 */
export function nameRefusal(n) {
  const s = String(n ?? "");
  if (!s) return "it is empty";
  if (/[<>]/.test(s)) return "it holds < or >";
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s)) return "it holds a zero-width, control or direction-changing character";
  if (/[\p{Co}\p{Cn}]/u.test(s)) return "it holds a private-use or unassigned character";
  if (/[^\S ]/u.test(s) || /[\p{Zs}]/u.test(s.replace(/ /g, "")) || /  /.test(s) || /^ | $/.test(s)) return "it holds a blank other than one plain space between words";
  return "";
}
/** Whether a name is one Coder takes for a skill or command: nothing nameRefusal refuses, no / or \\, at most 200 characters. */
export const nameOk = (n) => typeof n === "string" && !nameRefusal(n) && n.length <= 200 && !/[/\\]/.test(n) && !/^[.:]/.test(n);
/** One of the person's own: letters, digits, - and _, at most 64 characters. */
export const SKILL_NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
/**
 * A SKILL'S TEXT IN TWO PARTS: { head, text, keys }. `head` is the settings block at its top (--- … ---, with allowed-tools, hooks and
 * the like; "" when it has none), as coder-skills.mjs frontMatter finds it; `keys` the names of what it sets.
 */
export function splitSkill(body) {
  const s = String(body || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(s);
  if (!m) return { head: "", text: s, keys: [] };
  return { head: m[0].endsWith("\n") ? m[0] : m[0] + "\n", text: s.slice(m[0].length).replace(/^\s*\n/, ""), keys: [...new Set([...m[0].matchAll(/^([A-Za-z][\w-]*)[ \t]*:/gm)].map((x) => x[1]))] };
}
