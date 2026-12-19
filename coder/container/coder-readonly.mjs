/**
 * READ ONLY (the owner, 2026-12-19; Claude Code 2.1.248's --restricted): the third answer to "Trust this folder?". A chat in a
 * folder kept as read only can read, search and explain the code, but cannot run commands, change files, go online, use the
 * browser or the computer, or call connectors.
 *
 * Claude Code's --restricted (its CLI reference): "removes WebFetch and built-in tools that run commands or code", "Confines
 * built-in file tools to the working directories", "loads only managed settings and --settings" (so a folder's own hooks,
 * plugins and MCP servers are not loaded) and "refuses bypassPermissions". It keeps Edit and Write; the owner's read only is
 * stricter and keeps none: only the tools below. What a folder of its own would run (its hooks, its connectors, plugin
 * programs, skills with commands in them) does not run at all.
 *
 * The desktop app decides it from its folder list (desktop/folders.js, desktop/local.js) and tells the runner in `init`; one
 * runner is one chat, so the setting is the runner's own, set once by coder-local.mjs. Kept free of Node modules.
 */

/** The only tools a read-only chat is offered (read, search, list; the chat's own task list and questions to the person). */
// (Plan mode's two tools stay too: they only change the chat's mode and run no code, so --restricted's rule doesn't take them.)
export const READ_ONLY_TOOLS = Object.freeze(["read", "grep", "glob", "ask_user", "enter_plan_mode", "exit_plan_mode", "task_create", "task_get", "task_list", "task_update", "todo_write"]);
const KEEP = new Set(READ_ONLY_TOOLS);

let ON = false;
export function setReadOnlyChat(v) { ON = v === true; return ON; }
export const readOnlyChat = () => ON;

/** Whether `name` is a tool a read-only chat may use. */
export const readOnlyKeeps = (name) => KEEP.has(String(name || ""));

/** What Coder is told when it calls any other tool anyway (refused in code, before any check, card or hook). */
export const readOnlyRefusal = (name) => "Error: " + String(name || "this tool") + " is not available: this folder is open read only, so you can read and search its files but not run commands, change files, go online, use the browser or call connectors. Answer from what you can read, and tell the user that trusting the folder (the Read only label at the top of the chat) turns everything on.";

/** The system prompt's part while the chat is read only. */
export const READ_ONLY_NOTE = "READ ONLY: the user opened this folder read only. You can read files, search them (grep, glob) and explain the code. You cannot run commands, edit or write files, fetch web pages or search the web, use the browser or the computer, start helpers, or call connectors: those tools are not available here, and asking for them fails. Do not offer to make changes; when the user asks for one, explain what you would change and say that trusting the folder (the Read only label at the top of the chat) turns the other tools on.";

/** The chat's tools, kept to READ_ONLY_TOOLS; grep and glob are added back from `search` when the list had left them out. */
export function readOnlyTools(tools, search = []) {
  const keep = (Array.isArray(tools) ? tools : []).filter((t) => t && t.function && KEEP.has(t.function.name));
  for (const s of Array.isArray(search) ? search : []) if (s && s.function && !keep.some((t) => t.function.name === s.function.name)) keep.push(s);
  return keep;
}
