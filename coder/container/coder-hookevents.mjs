import { IDENTITY_CHECK } from "./coder-worktree.mjs";
import { driveMsys, winNetworkOrDevice, winShown } from "./coder-winpath.mjs";
// CLAUDE CODE'S HOOK EVENTS OF 2026-11-27 IN CODER (the round "make Coder's hooks match Claude Code's"): WorktreeCreate,
// WorktreeRemove, PreModelSwitch, PostModelSwitch, InstructionsLoaded, ConfigChange, DirectoryAdded and UserPromptExpansion,
// and the fields Stop and SubagentStop hooks get about work still in flight. From Claude Code's hooks reference
// (code.claude.com/docs/en/hooks). The parts with no machine in them, so tests can run them; Coder's loop
// (coder-agent.mjs) runs the hooks. No node: modules.

/** ANSI escape codes, which Claude Code strips before it reads a WorktreeCreate command hook's last line. */
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;

/**
 * THE PATH A WORKTREECREATE HOOK GAVE (Claude Code: "Command hooks: print the path as the last non-empty line of stdout …
 * HTTP hooks: return { hookSpecificOutput: { hookEventName: "WorktreeCreate", worktreePath } }"; "If the hook fails or
 * produces no path, worktree creation fails with an error"; "Claude Code resolves a relative path against the directory the
 * hook ran in, collapsing any . or .. segments"; "refuses an absolute path that contains . or .. segments"). `runs`: each
 * hook's raw run, in order (a command hook's { code, stdout, stderr, timedOut }, an HTTP hook's { http }, an mcp_tool hook's
 * { mcp, stdout }); the last hook's path is used. → { path } or { error }.
 * On Windows (GH27, 2026-12-22) a hook prints D:\\x, D:/x or Git Bash's /d/x, and the folder it ran in is D:\\…: each is read as
 * Git Bash spells it, /d/x, which the scripts take; a network path is refused.
 */
export function worktreeHookPath(runs, cwd = "/") {
  let path = "", error = "";
  for (const run of Array.isArray(runs) ? runs : []) {
    if (!run) continue;
    let got = "";
    if (run.timedOut) { error = "the WorktreeCreate hook timed out"; continue; }
    if (run.http) {
      const st = Number(run.http.status) || 0;
      if (run.http.error || !(st >= 200 && st < 300)) { error = "the WorktreeCreate hook's request failed" + (run.http.error ? ": " + String(run.http.error).slice(0, 200) : " with status " + st); continue; }
      let j = null;
      try { j = JSON.parse(String(run.http.body || "")); } catch { j = null; }
      const sp = j && j.hookSpecificOutput;
      got = sp && typeof sp === "object" && typeof sp.worktreePath === "string" ? sp.worktreePath : "";
    } else if (run.mcp) {
      if (run.mcp.ok !== true) { error = "the WorktreeCreate hook's tool failed" + (run.stderr ? ": " + String(run.stderr).slice(0, 200) : ""); continue; }
      got = lastLine(run.stdout);
    } else {
      if (run.code !== 0) { error = "the WorktreeCreate hook failed (exit " + run.code + ")" + (String(run.stderr || "").trim() ? ": " + String(run.stderr).trim().split("\n")[0].slice(0, 200) : ""); continue; }
      got = lastLine(run.stdout);
    }
    if (!got) { error = "the WorktreeCreate hook gave no path"; continue; }
    const p = resolvePath(got, cwd);
    if (p.error) { error = p.error; continue; }
    path = p.path; error = "";
  }
  if (path && !error) return { path };
  return { error: error || "the WorktreeCreate hook gave no path" };
}
const lastLine = (t) => String(t || "").replace(ANSI, "").split("\n").map((l) => l.trim()).filter(Boolean).at(-1) || "";
function resolvePath(p, cwd) {
  if (driveMsys(cwd)) {
    if (winNetworkOrDevice(p)) return { error: "the WorktreeCreate hook's path " + p.slice(0, 200) + " is a network path; have the hook make the worktree on this computer" };
    if (driveMsys(p) || p.startsWith("/")) {
      if (p.split(/[\\/]/).some((s) => s === "." || s === "..")) return { error: "the WorktreeCreate hook's path " + p.slice(0, 200) + " has a . or .. segment" };
      p = driveMsys(p) || p;
    } else p = p.replace(/\\/g, "/");
    cwd = driveMsys(cwd);
  }
  const segs = String(p).split("/");
  if (p.startsWith("/")) {
    if (segs.some((s) => s === "." || s === "..")) return { error: "the WorktreeCreate hook's path " + p.slice(0, 200) + " has a . or .. segment" };
    return { path: "/" + segs.filter(Boolean).join("/") };
  }
  const out = String(cwd || "/").split("/").filter(Boolean);
  for (const s of segs) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); }
  return { path: "/" + out.join("/") };
}

/**
 * WHETHER A WORKTREEREMOVE HOOK'S REMOVAL FAILED (Claude Code: "Hook exits non-zero: the removal fails if the directory at
 * worktree_path still exists afterward … A hook that deleted the directory before exiting non-zero counts as removed").
 * `runs`: the hooks' raw runs; `gone`: whether the directory is gone now. → "" or why it failed.
 */
export function worktreeRemoveFailed(runs, gone) {
  if (gone) return "";
  const bad = (Array.isArray(runs) ? runs : []).find((r) => r && (r.timedOut || (r.http ? !(Number(r.http.status) >= 200 && Number(r.http.status) < 300) || r.http.error : r.mcp ? r.mcp.ok !== true : r.code !== 0)));
  if (!bad) return "";
  return bad.timedOut ? "timed out" : bad.http ? "its request failed" : bad.mcp ? "its tool failed" : "exited " + bad.code + (String(bad.stderr || "").trim() ? ": " + String(bad.stderr).trim().split("\n")[0].slice(0, 200) : "");
}

/** A hook-made worktree's path as the person's own hooks are given it: D:\\x on Windows, whose programs don't read /d/x. */
export const hookWorktreePath = (p, cwd) => winShown(p, [String(cwd || "")]);

/** The shell lines that keep a hook-made worktree's record in the chat's home (one "path|origin" a line). */
export const HOOK_WT_FILE = "$HOME/.coder/hook-worktrees";
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/** Enter a hook-made worktree: remember it with the folder the chat came from, then cd there. Prints "@@CODER-WT OK <path>||<main>|0||<origin>|<repository>". */
export function enterHookWorktreeScript(path) {
  // (Claude Code's identity check before it adopts the worktree, IDENTITY_CHECK in coder-worktree.mjs, 2026-12-01: the protected
  // checkout is the repository the chat is in, else the folder it came from.)
  // (Changelog, 2026-12-01 parity: "Changed EnterWorktree to refuse a WorktreeCreate hook path that goes through a symlink inside
  // the project; have the hook print the real path": each folder on the hook's path, as it printed it, that is a link and sits
  // inside the project.)
  return ["__o=$(pwd -P); __p=" + shq(path), "cd -- \"$__p\" 2>/dev/null || { echo \"@@CODER-WT ERR the WorktreeCreate hook's path $__p is not a directory Coder can enter\"; exit 3; }",
    "__given=$__p; __p=$(pwd -P); cd -- \"$__o\"; __pc=$(git rev-parse --show-toplevel 2>/dev/null || pwd -P); __pc=$(cd -- \"$__pc\" && pwd -P); __mc=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)",
    "__acc=''; __rest=${__given#/}; while [ -n \"$__rest\" ]; do __seg=${__rest%%/*}; case \"$__rest\" in */*) __rest=${__rest#*/};; *) __rest='';; esac; [ -z \"$__seg\" ] && continue; __acc=\"$__acc/$__seg\"; if [ -L \"$__acc\" ]; then __ap=$(cd -- \"$(dirname -- \"$__acc\")\" 2>/dev/null && pwd -P)/$__seg; case \"$__ap/\" in \"$__pc/\"*) echo \"@@CODER-WT ERR the WorktreeCreate hook's path $__given goes through the symbolic link $__acc inside the project; have the hook print the real path\"; exit 3;; esac; fi; done",
    IDENTITY_CHECK, "cd -- \"$__p\"","mkdir -p \"$HOME/.coder\" && printf '%s|%s\\n' \"$(pwd -P)\" \"$__o\" >> \"" + HOOK_WT_FILE + "\"", // (The 3rd, 6th and 7th fields as enter_worktree's own scripts give them: the checkout the chat came from, the folder the commands
    // were in, and the repository's main checkout: the chat is isolated from both, GH24, 2026-12-22.)
    "case \"$__mc\" in */.git) __mr=$(dirname \"$__mc\");; *) __mr='';; esac", "echo \"@@CODER-WT OK $(pwd -P)||$__pc|0||$__o|$__mr\""].join("\n");
}
/** Where the chat's shell is, against the hook-made worktrees: "@@CODER-WT HOOKWT <path>|<origin>" or "@@CODER-WT NOHOOKWT". */
export function hookWorktreeHereScript() {
  return ["__h=$(pwd -P); __hit=''", "if [ -f \"" + HOOK_WT_FILE + "\" ]; then while IFS='|' read -r __p __o; do case \"$__h/\" in \"$__p/\"*) __hit=\"$__p|$__o\";; esac; done < \"" + HOOK_WT_FILE + "\"; fi", "if [ -n \"$__hit\" ]; then echo \"@@CODER-WT HOOKWT $__hit\"; else echo \"@@CODER-WT NOHOOKWT\"; fi"].join("\n");
}
/** Leave a hook-made worktree: back to its origin, its record dropped; "gone" says whether its folder is gone. */
export function leaveHookWorktreeScript({ path, origin }) {
  return ["cd -- " + shq(origin) + " 2>/dev/null || cd -- \"$HOME\"", "if [ -f \"" + HOOK_WT_FILE + "\" ]; then grep -v -F -x -- " + shq(path + "|" + origin) + " \"" + HOOK_WT_FILE + "\" > \"" + HOOK_WT_FILE + ".n\" || true; mv -f \"" + HOOK_WT_FILE + ".n\" \"" + HOOK_WT_FILE + "\"; fi", "if [ -e " + shq(path) + " ]; then __g=0; else __g=1; fi", "echo \"@@CODER-WT LEFT $(pwd -P)|$__g\""].join("\n");
}
/** Whether a folder is still there: "@@CODER-WT GONE 1" or "… GONE 0". */
export const goneScript = (path) => "if [ -e " + shq(path) + " ]; then echo '@@CODER-WT GONE 0'; else echo '@@CODER-WT GONE 1'; fi";
/** Claude Code's fallback with no WorktreeRemove hook: "removes the path your WorktreeCreate hook returned as git worktree remove --force would"; a worktree git doesn't know stays. */
export const gitRemoveScript = (path) => "git -C " + shq(path) + " rev-parse --git-common-dir >/dev/null 2>&1 && __m=$(git -C " + shq(path) + " rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && git --git-dir=\"$__m\" worktree remove --force " + shq(path) + " >/dev/null 2>&1; " + goneScript(path);

/**
 * THE INSTRUCTION FILES THE CHAT LOADED, FOR INSTRUCTIONSLOADED HOOKS (Claude Code: "Fires when a CLAUDE.md or
 * .claude/rules/*.md file is loaded into context … at session start for eagerly loaded files and again later when files are
 * lazily loaded"; "doesn't fire when Claude reads AGENTS.md directly"; memory_type User, Project, Local or Managed): the
 * context's "i:<file>" pieces that are instruction files (Coder's CODER.md, CLAUDE.md, CLAUDE.local.md and the rules folders),
 * each `{ file_path, memory_type, load_reason }`. `root`: the repository's folder, for the full path.
 */
export function instructionFiles(pieces, root, reason = "session_start", home = "") {
  const out = [];
  for (const p of Array.isArray(pieces) ? pieces : []) {
    const name = String((p && p.key) || "").startsWith("i:") ? String(p.key).slice(2) : "";
    // (The person's own, ~/.coder/CODER.md and ~/.coder/rules/, whose pieces are named otherwise: memory_type User.)
    const own = home && !isInstructionFile(name) ? /^THE OWNER'S PERSONAL [^\n]*\(in ~\/(\.coder\/(?:CODER\.md|rules\/[^\n]+?\.md)) on this computer/.exec(String((p && p.text) || "").trim()) : null;
    if (own) { const h = String(home).replace(/[\\/]+$/, ""), sep = h.includes("\\") ? "\\" : "/"; out.push({ file_path: h + sep + own[1].split("/").join(sep), memory_type: "User", load_reason: reason }); continue; }
    if (!isInstructionFile(name)) continue;
    out.push({ file_path: fullPath(name, root), memory_type: memoryType(name), load_reason: reason });
  }
  return out;
}
export function isInstructionFile(name) {
  const n = String(name || "");
  if (!/[./]/.test(n) || /(^|\/)AGENTS\.md$/i.test(n)) return false;
  return /(^|\/)(CODER|CODER\.local)\.md$/i.test(n) || /(^|\/)\.coder\/rules\/.+\.md$/i.test(n) || /(^|\/)\.coder\/CODER\.md$/i.test(n);
}
const memoryType = (name) => (/CODER\.local\.md$/i.test(name) ? "Local" : "Project");
const fullPath = (name, root) => (String(name).startsWith("/") ? String(name) : String(root || "").replace(/\/+$/, "") + "/" + String(name).replace(/^\.?\/+/, ""));
/**
 * THE INSTRUCTION FILES A TOOL'S ANSWER BROUGHT (server.mjs laterNotes: "THE REPO'S INSTRUCTIONS FOR THIS FILE" and a "— <name>:"
 * line for each): `{ file_path, memory_type, load_reason, trigger_file_path }`, load_reason "path_glob_match" for a rule with
 * paths (in a rules folder), "nested_traversal" for a subfolder's CLAUDE.md or CODER.md.
 */
export const LAZY_HEAD = "THE REPO'S INSTRUCTIONS FOR THIS FILE";
export function lazyInstructionFiles(content, root, trigger = "") {
  const t = String(content || "");
  const at = t.indexOf(LAZY_HEAD);
  if (at < 0) return [];
  const out = [];
  for (const m of t.slice(at).matchAll(/^— (.+):$/gm)) {
    const name = m[1].trim();
    if (!isInstructionFile(name)) continue;
    const rule = /(^|\/)\.coder\/rules\//i.test(name);
    out.push({ file_path: fullPath(name, root), memory_type: memoryType(name), load_reason: rule ? "path_glob_match" : "nested_traversal", ...(trigger ? { trigger_file_path: String(trigger) } : {}) });
  }
  return out;
}

/**
 * PREMODELSWITCH AND POSTMODELSWITCH INPUT (Claude Code: from_model, to_model, requested_model, source "command" for
 * /model <name>, "picker" for a model picker; PostModelSwitch adds "auto" and "resume"). The cost fields (context_tokens,
 * prompt_cache_warm, cache_ttl, estimated_cache_write_usd, pricing) price Claude's prompt cache and are left out: Grok's
 * cache has no such price. `sw`: the Worker's { from, to, source, requested }. → the event's fields, or null.
 */
export const MODEL_SWITCH_SOURCES = Object.freeze(["command", "picker", "sdk", "auto", "resume"]);
export function modelSwitchFields(sw) {
  if (!sw || typeof sw !== "object") return null;
  const from = String(sw.from || "").slice(0, 100), to = String(sw.to || "").slice(0, 100);
  if (!from || !to || from === to) return null;
  return { from_model: from, to_model: to, requested_model: typeof sw.requested === "string" && sw.requested ? sw.requested.slice(0, 100) : to, source: MODEL_SWITCH_SOURCES.includes(sw.source) ? sw.source : "picker" };
}
/** What the chat says when a PreModelSwitch hook refused the switch (Claude Code "keeps the current model and reports that a PreModelSwitch hook blocked the switch, with your message as the reason"). */
export const modelBlockedText = (from, to, reason) => "PreModelSwitch hook blocked the switch to " + to + (reason ? ": " + String(reason).slice(0, 500) : ".") + " This message runs on " + from + ".";

/**
 * STOP'S AND SUBAGENTSTOP'S background_tasks (Claude Code: "Each entry in background_tasks describes one in-flight task": id,
 * type (shell, subagent, monitor, workflow…), status, description and command capped at 1000 characters, agent_type for a
 * subagent, name for a workflow). `jobs`: the chat's background commands; `bg`: its background agents and workflows.
 */
const cap1k = (t) => { const s = String(t || ""); return s.length > 1000 ? s.slice(0, 1000) + "… [+" + (s.length - 1000) + " chars]" : s; };
export function backgroundTasks(jobs, bg) {
  const out = [];
  for (const [id, j] of jobs instanceof Map ? jobs.entries() : []) {
    if (!j || j.done) continue;
    out.push({ id: String(id), type: j.monitor ? "monitor" : "shell", status: "running", description: cap1k(j.desc), ...(j.command ? { command: cap1k(j.command) } : {}) });
  }
  for (const [id, b] of bg instanceof Map ? bg.entries() : []) {
    if (!b || b.done) continue;
    const e = b.entry || {};
    if (b.kind === "workflow") out.push({ id: String(id), type: "workflow", status: "running", description: cap1k(e.description), name: String((e.record && e.record.name) || String(e.description || "").replace(/^workflow\s*“?|”$/g, "")) });
    else out.push({ id: String(id), type: "subagent", status: "running", description: cap1k(e.description), agent_type: String(e.type || "") });
  }
  return out;
}

/** UserPromptExpansion's input for an owner's command that became a prompt (Claude Code's expansion_type "slash_command"). */
export const BUILTIN_PROMPT_COMMANDS = Object.freeze(["init", "review", "code-review", "security-review", "security-scan", "team-onboarding", "loop", "doctor"]);
export function expansionOf(typed, skill = null) {
  const m = /^\/([A-Za-z0-9][\w-]{0,63}(?::[A-Za-z0-9][\w-]{0,63})?)(?:\s+([\s\S]*))?$/.exec(String(typed || "").trim());
  if (!m) return null;
  const name = m[1];
  const builtin = BUILTIN_PROMPT_COMMANDS.includes(name.toLowerCase());
  if (!builtin && !skill) return null;
  return { expansion_type: "slash_command", command_name: skill ? String(skill.name) : name.toLowerCase(), command_args: String(m[2] || "").trim(), command_source: builtin && !skill ? "builtin" : skill && skill.plugin ? "plugin" : skill && skill.owner ? "userSettings" : "projectSettings", prompt: String(typed).trim() };
}

// CLAUDE CODE'S INTERRUPT AND MESSAGEDISPLAY HOOK EVENTS IN CODER (2026-12-19; code.claude.com/docs/en/hooks, "Interrupt" and
// "MessageDisplay"). Coder's loop (coder-agent.mjs) runs the hooks; these are the parts with no machine in them.

/** Interrupt's `source` values, its matcher's ("To filter, set matcher to a source value"). */
export const INTERRUPT_SOURCES = ["user", "session", "system"];
/** Interrupt's `reason` values. */
export const INTERRUPT_REASONS = ["stop", "permission_denied", "rewind", "other"];
/**
 * AN INTERRUPT HOOK'S OWN FIELDS (Claude Code: "Interrupt hooks receive source, reason, and optional via"): `source` user (a
 * person stops the turn, or the request doesn't say who sent it), session (another chat stops it: stop_chat) or system (a
 * hook, a permission check or Coder's app stops it); `reason` stop (the Stop button, Esc, the voice's or the phone's stop),
 * permission_denied (a No, or the checker's denial, ends the turn), rewind or other; `via` terminal (the chat's own window)
 * or client (a request from an app: the phone, the voice, another chat), left out when not known. Anything else is read as
 * Claude Code's default for a request that says nothing: a person's stop.
 */
export function interruptFields(info) {
  const o = info && typeof info === "object" ? info : {};
  const source = INTERRUPT_SOURCES.includes(o.source) ? o.source : "user";
  const reason = INTERRUPT_REASONS.includes(o.reason) ? o.reason : "stop";
  return { source, reason, ...(o.via === "terminal" || o.via === "client" ? { via: o.via } : {}) };
}
/**
 * WHO STOPPED A TURN, as the page or another chat said it when it asked Coder's machine to stop (/stop's `by`, `reason` and
 * `via`; /peerstop is another chat's). Only the words Interrupt knows are kept; nothing said reads as a person's Stop.
 */
export function stopInfoOf(body, { peer = false } = {}) {
  if (peer) return { source: "session", reason: "stop", via: "client" };
  const b = body && typeof body === "object" ? body : {};
  return interruptFields({ source: b.by, reason: b.reason, via: b.via });
}
/**
 * WHAT A MESSAGEDISPLAY HOOK SHOWS IN PLACE OF THE TEXT (Claude Code: "displayContent: Text displayed in place of the delta.
 * Omit it to display the original"; "If the hook fails or times out, Claude Code displays the original text"): of the runs
 * `[{ hook, result }]` (hookResult's), the last one that answered with a string displayContent, in the hooks' order; null
 * when none did. An empty string hides the text ("transform or hide assistant message text").
 */
export function displayContentOf(runs) {
  let out = null;
  for (const r of Array.isArray(runs) ? runs : []) {
    const res = r && r.result;
    if (!res || res.kind !== "ok" || !res.json) continue;
    const sp = res.json.hookSpecificOutput;
    if (sp && typeof sp === "object" && typeof sp.displayContent === "string") out = sp.displayContent;
  }
  return out;
}
