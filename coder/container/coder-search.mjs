/**
 * CLAUDE CODE'S GREP AND GLOB (the owner, 2026-11-14: "start fixing and filling in gaps on those tools"; "if we are doing it
 * with docs in reference is not extras, is extras when we make it up out of nowhere"). Both run on ripgrep in Claude Code,
 * with one search runner (2.1.323's mJ), so they live here together:
 *   - what Grok is told of them: Claude Code's short ("lean") descriptions, the ones a model that isn't one of Claude's older
 *     ones gets (its CLAUDE_CODE_SIMPLE_SYSTEM_PROMPT: "newer models use the shorter one"), and their inputs, word for word;
 *   - their input checks, run before any hook (coder-inputs.mjs): Claude Code's fixes with their notes, its schema's refusals
 *     and its validation, in its words;
 *   - the search itself, on Coder's machine (coder-tools.mjs runs it, as the unprivileged user, inside the project);
 *   - its text for Grok, and its result object for the PostToolUse hooks (Claude Code's GrepOutput and GlobOutput).
 * Where Claude Code's docs say nothing, its 2.1.323 program says what to do. Coder's own safety item stays (the owner's
 * choice): no path outside the project. The .git folder as Claude Code's own Grep and Glob treat it (batch 6, M-a-33, tried on
 * Claude Code's real tools): Grep leaves the version-control folders out of a search of the folders around them but searches
 * a path inside .git it is given; Glob lists what is in .git like any hidden folder.
 */
import { spawn } from "node:child_process";
import { readFileSync, realpathSync, lstatSync, readlinkSync, existsSync, constants as FS } from "node:fs";
import { stat, lstat, realpath, open, readlink, access } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, join, dirname, basename, sep } from "node:path";
import { fileRuleHit, anchorOf, plainPath } from "./coder-filerules.mjs";
import { plainWinPath, gitBashPath } from "./coder-winpath.mjs";
import { zodIssues, fromJsonSchema, failedText } from "./coder-zod.mjs";

// ── WHAT GROK IS TOLD ────────────────────────────────────────────────────────
/** Grep's description: Claude Code's short one, its "via Bash" Coder's `bash` tool. */
export const GREP_DESCRIPTION = 'Content search built on ripgrep. Prefer this over `grep`/`rg` via bash \u2014 results integrate with the permission UI and file links.\n\n- Full regex syntax (e.g. "log.*Error", "function\\s+\\w+"). Ripgrep, not grep \u2014 escape literal braces (`interface\\{\\}`).\n- Filter with `glob` (e.g. "**/*.tsx") or `type` (e.g. "js", "py", "rust").\n- `output_mode`: "content" (matching lines), "files_with_matches" (paths only, default), or "count".\n- `multiline: true` for patterns that span lines.';
/** Glob's description: Claude Code's short one. */
export const GLOB_DESCRIPTION = 'Fast file pattern matching. Supports glob patterns like "**/*.js" or "src/**/*.ts". Returns matching file paths sorted by modification time, oldest first.';
/** Grep's inputs, in Claude Code's order, each with its own description (2.1.323's schema). */
export const GREP_PROPERTIES = Object.freeze({
  pattern: { type: "string", description: "The regular expression pattern to search for in file contents" },
  path: { type: "string", description: "File or directory to search in (rg PATH). Defaults to current working directory." },
  glob: { type: "string", description: 'Glob pattern to filter files (e.g. "*.js", "*.{ts,tsx}") - maps to rg --glob' },
  output_mode: { type: "string", enum: ["content", "files_with_matches", "count"], description: 'Output mode: "content" shows matching lines (supports -A/-B/-C context, -n line numbers, head_limit), "files_with_matches" shows file paths (supports head_limit), "count" shows match counts (supports head_limit). Defaults to "files_with_matches".' },
  "-B": { type: "number", description: 'Number of lines to show before each match (rg -B). Requires output_mode: "content", ignored otherwise.' },
  "-A": { type: "number", description: 'Number of lines to show after each match (rg -A). Requires output_mode: "content", ignored otherwise.' },
  "-C": { type: "number", description: "Alias for context." },
  context: { type: "number", description: 'Number of lines to show before and after each match (rg -C). Requires output_mode: "content", ignored otherwise.' },
  "-n": { type: "boolean", description: 'Show line numbers in output (rg -n). Requires output_mode: "content", ignored otherwise. Defaults to true.' },
  "-i": { type: "boolean", description: "Case insensitive search (rg -i)" },
  "-o": { type: "boolean", description: 'Print only the matched (non-empty) parts of each matching line, one match per output line (rg -o / --only-matching). Requires output_mode: "content", ignored otherwise. Defaults to false.' },
  type: { type: "string", description: "File type to search (rg --type). Common types: js, py, rust, go, java, etc." },
  head_limit: { type: "number", description: 'Limit output to first N lines/entries, equivalent to "| head -N". Works across all output modes: content (limits output lines), files_with_matches (limits file paths), count (limits count entries). Defaults to 250 when unspecified. Pass 0 for unlimited (use sparingly \u2014 large result sets waste context).' },
  offset: { type: "number", description: 'Skip first N lines/entries before applying head_limit, equivalent to "| tail -n +N | head -N". Works across all output modes. Defaults to 0.' },
  multiline: { type: "boolean", description: "Enable multiline mode where . matches newlines and patterns can span lines (rg -U --multiline-dotall). Default: false." },
});
/** Glob's inputs (2.1.323's schema). Unlike Grep, no `file_path` for `path`. */
export const GLOB_PROPERTIES = Object.freeze({
  pattern: { type: "string", description: "The glob pattern to match files against" },
  path: { type: "string", description: 'The directory to search in. If not specified, the current working directory will be used. IMPORTANT: Omit this field to use the default directory. DO NOT enter "undefined" or "null" - simply omit it for the default behavior. Must be a valid directory path if provided.' },
});
/** A tool's definition for Grok: Claude Code's schema is strict ("An unexpected parameter `x` was provided"). */
export const searchToolDef = (name) => ({ type: "function", function: { name, description: name === "grep" ? GREP_DESCRIPTION : GLOB_DESCRIPTION, parameters: { type: "object", properties: name === "grep" ? GREP_PROPERTIES : GLOB_PROPERTIES, required: ["pattern"], additionalProperties: false } } });

// ── THE INPUT CHECKS (before any hook) ───────────────────────────────────────
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** "true" and "false" as booleans, as Claude Code's schema takes them (its TA, for -n, -i, -o and multiline). */
const asBoolean = (v) => (v === "true" ? true : v === "false" ? false : v);
/** A number written as text, as a number (Claude Code's schema: "-B", "-A", "-C", context, head_limit, offset). */
const asNumber = (v) => {
  if (typeof v !== "string") return v;
  const n = v.trim();
  if (/^[-+]?\d+(\.\d+)?$/.test(n)) { const x = Number(n); if (Number.isFinite(x)) return x; }
  return v;
};
const GREP_NUMBERS = new Set(["-B", "-A", "-C", "context", "head_limit", "offset"]);
const GREP_BOOLEANS = new Set(["-n", "-i", "-o", "multiline"]);
/**
 * WHAT CLAUDE CODE'S SCHEMA SAYS OF AN INPUT, or "" (coder-zod.mjs: its strict schema's zod issues, in its w0's words, 2.1.325):
 * the missing parameters, then the unexpected ones, then those of the wrong type, then any other ("is invalid: …"), headed
 * "<Tool> failed due to the following issue(s):"; when only values are wrong (an output_mode it does not have), zod's own
 * list of issues, as JSON (the owner, 2026-11-14: "Fix base on Claude Code docs, please").
 */
function schemaProblem(tool, input, props) {
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: props, required: ["pattern"], additionalProperties: false }), input);
  return issues.length ? failedText(tool, issues) : "";
}
/** A null byte in one of these, refused in Claude Code's words ("Grep pattern cannot contain null bytes (\0). …"). */
// (The text \u0000 standing for one counts too, 2026-11-27, but not in Grep's pattern, where it is a regex's own escape.)
const nulProblem = (tool, pairs) => { const hit = pairs.find(([k, s]) => typeof s === "string" && (s.includes("\u0000") || (!(tool === "Grep" && k === "pattern") && /\\u0000/i.test(s)))); return hit ? tool + " " + hit[0] + " cannot contain null bytes (\\0). Remove the null byte and try again." : ""; };
/**
 * GREP'S FIXES (Claude Code 2.1.292: "Grep accepts `file_path` for `path`"; 2.1.295: "a search sent with grep's `-l`, `-c`
 * or `-r` flag now runs instead of failing the call"; its coerceInput, word for word): the input fixed, and what Coder is
 * told, or null when nothing needed fixing.
 */
function grepFixes(input) {
  const n = { ...input }, said = [];
  const fp = n.file_path;
  if (typeof fp === "string" && fp !== "") {
    const fresh = !has(n, "path");
    if (fresh || n.path === fp) { delete n.file_path; n.path = fp; said.push("Grep's parameter for where to search is named `path`. " + (fresh ? "`file_path` was read as `path`." : "`file_path` repeated `path` and was ignored.")); }
  }
  for (const [flag, mode] of [["-l", "files_with_matches"], ["-c", "count"]]) {
    if (asBoolean(n[flag]) !== true) continue;
    const fresh = !has(n, "output_mode");
    if (fresh || n.output_mode === mode) { delete n[flag]; n.output_mode = mode; said.push(fresh ? "`" + flag + "` is not a Grep parameter and was read as `output_mode: \"" + mode + "\"`." : "`" + flag + "` repeated `output_mode` and was ignored."); }
  }
  if (asBoolean(n["-r"]) === true) { delete n["-r"]; said.push("`-r` was ignored: Grep always searches a directory recursively."); }
  return said.length ? { input: n, note: "Note: " + said.join(" ") } : null;
}
/** Grep's input as its schema reads it: numbers and booleans written as text taken as such. */
const grepParsed = (input) => { const out = {}; for (const [k, v] of Object.entries(input)) out[k] = GREP_NUMBERS.has(k) ? asNumber(v) : GREP_BOOLEANS.has(k) ? asBoolean(v) : v; return out; };
/**
 * GREP'S INPUT, AS CLAUDE CODE TAKES IT (coder-inputs.mjs; the owner, 2026-11-14): its fixes (used only when the fixed input
 * passes its schema), then its schema ("InputValidationError: Grep failed due to the following issue: …"), then its own
 * checks: no null byte in pattern, path, glob or type, and head_limit and offset whole numbers of 0 or more. A refusal starts
 * with "error: ", Coder's mark of a failed call.
 */
export function checkGrepInput(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return { error: "error: InputValidationError: Grep failed due to the following issue:\nThe required parameter `pattern` is missing" };
  const fixed = grepFixes(args);
  const useFix = fixed && !schemaProblem("Grep", grepParsed(fixed.input), GREP_PROPERTIES);
  const a = grepParsed(useFix ? fixed.input : args);
  const bad = schemaProblem("Grep", a, GREP_PROPERTIES);
  if (bad) return { error: "error: InputValidationError: " + bad };
  const nul = nulProblem("Grep", [["pattern", a.pattern], ["path", a.path], ["glob", a.glob], ["type", a.type]]);
  if (nul) return { error: "error: " + nul };
  for (const [k, x] of [["head_limit", a.head_limit], ["offset", a.offset]]) {
    if (x !== undefined && (!Number.isInteger(x) || x < 0)) return { error: "error: " + k + " must be a whole number of 0 or more, got " + x + "." + (k === "head_limit" ? " Pass 0 for unlimited." : "") };
  }
  return useFix ? { args: a, note: fixed.note } : { args: a };
}
/** GLOB'S INPUT, AS CLAUDE CODE TAKES IT: its strict schema, then no null byte in pattern or path. */
export function checkGlobInput(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return { error: "error: InputValidationError: Glob failed due to the following issue:\nThe required parameter `pattern` is missing" };
  const bad = schemaProblem("Glob", args, GLOB_PROPERTIES);
  if (bad) return { error: "error: InputValidationError: " + bad };
  const nul = nulProblem("Glob", [["pattern", args.pattern], ["path", args.path]]);
  if (nul) return { error: "error: " + nul };
  return { args: { ...args } };
}

// ── THE SETTINGS ─────────────────────────────────────────────────────────────
/**
 * WHETHER THIS MACHINE IS WSL, as Claude Code tells: /proc/version mentions Microsoft or WSL, or WSL_DISTRO_NAME is set.
 * `procVersion` and `vars` can be given (for tests); otherwise read from this machine.
 */
export function isWsl({ procVersion, vars } = {}) {
  const v = vars && typeof vars === "object" ? vars : process.env;
  if (String(v.WSL_DISTRO_NAME ?? "").trim()) return true;
  let pv = procVersion;
  if (pv === undefined) { if (process.platform !== "linux") return false; try { pv = readFileSync("/proc/version", "utf8"); } catch { pv = ""; } }
  return /microsoft|wsl/i.test(String(pv || ""));
}
/** Claude Code's default search time limit: 60 seconds on WSL, 20 elsewhere. */
export function defaultSearchTimeoutMs(opts) { return isWsl(opts) ? 60_000 : 20_000; }
/** This machine's default search time limit (worked out once when Coder starts). */
export const SEARCH_TIMEOUT_MS = defaultSearchTimeoutMs();
/** The longest a timer takes (Claude Code caps CLAUDE_CODE_GLOB_TIMEOUT_SECONDS there). */
const TIMER_MAX_MS = 2_147_483_647;
const on = (v) => /^(1|true|yes|on)$/i.test(String(v ?? "").trim());
/**
 * THE ENVIRONMENT'S SEARCH SETTINGS (Claude Code's env vars under Coder's names; server.mjs maps a repository's
 * CLAUDE_CODE_GLOB_* onto them): CODER_GLOB_TIMEOUT_SECONDS ("Timeout in seconds for Glob and Grep tool searches. Defaults to
 * 20 seconds"), CODER_GLOB_HIDDEN ("Set to false to exclude dotfiles from results when Claude invokes the Glob tool. Included
 * by default. Does not affect … Grep") and CODER_GLOB_NO_IGNORE ("Set to false to make the Glob tool respect .gitignore
 * patterns. By default, Glob returns all matching files including gitignored ones"). Read as Claude Code reads them: a
 * timeout only when it is a number above 0; the other two on unless set to something that isn't a yes.
 */
export function searchSettingsFrom(vars = {}, { procVersion } = {}) {
  const v = vars && typeof vars === "object" ? vars : {};
  const t = Number(String(v.CODER_GLOB_TIMEOUT_SECONDS ?? "").trim() || 0);
  const dflt = procVersion === undefined && !String(v.WSL_DISTRO_NAME ?? "").trim() ? SEARCH_TIMEOUT_MS : defaultSearchTimeoutMs({ procVersion: procVersion ?? "", vars: v });
  return { timeoutMs: t > 0 ? Math.min(t * 1000, TIMER_MAX_MS) : dflt, hidden: on(v.CODER_GLOB_HIDDEN || "true"), noIgnore: on(v.CODER_GLOB_NO_IGNORE || "true") };
}
const timeoutOf = (ctx) => { const t = Number(ctx && ctx.timeoutMs); return t > 0 ? Math.min(t, TIMER_MAX_MS) : SEARCH_TIMEOUT_MS; };

// ── THE RUNNER (Claude Code's mJ and Y$) ─────────────────────────────────────
/** ripgrep's output kept at most (Claude Code: "the 20MB output cap"). */
export const RG_OUTPUT_MAX = 20_000_000;
/** How long after its SIGTERM a search at its time limit gets its SIGKILL, and how long its end is then waited for. */
const KILL_GRACE_MS = 5000;
/** A failed search, its text Claude Code's (shown whole: coder-tools.mjs prints a long one). */
export class SearchError extends Error { constructor(m) { super(m); this.long = true; } }
const SHELL_SEARCH = "Do not run a recursive search in the shell instead (for example grep -r, find or rg)";
/** "The search failed, so this is not a "no matches" result" (Claude Code's errors page, and its program's last sentence). */
export const SEARCH_FAILED = 'The search failed, so this is not a "no matches" result: matches may exist. What happened to the search program (ripgrep) is not known, and no results were read. Run the search once more. If it fails again, tell the user that searches are failing. ' + SHELL_SEARCH + ": it can reach what this tool is set to leave out.";
/** What partial results start with (Claude Code 2.1.317: "Fixed Claude treating partial Grep and Glob results as complete when a search hit its time limit"). */
export const SEARCH_STOPPED = "The search stopped before it finished, most likely at its time limit, so these results are incomplete: more matches may exist. Search a more specific path or pattern.";
const secondsWords = (ms) => { const e = ms / 1000; return "Ripgrep search timed out after " + e + " " + (e === 1 ? "second" : "seconds"); };
/** A search that found nothing before its time limit (Claude Code 2.1.23: "ripgrep search timeouts silently returning empty results" fixed). */
export const timedOutText = (ms) => secondsWords(ms) + ". The search may have matched files but did not complete in time. Try searching a more specific path or pattern.";
/** ripgrep refusing what it was given (Claude Code's tools reference: "returns an error that includes ripgrep's diagnostic"). */
const USAGE_ERROR = /^rg: (?:regex parse error|error parsing glob|unrecognized file type|error parsing flag|compiled regex exceeds size limit|the literal "\\n" is not allowed in a regex)/m;
const usageText = (stderr) => "Search failed \u2014 ripgrep rejected the pattern, glob, or file type without searching:\n" + String(stderr).trim().slice(0, 2000);
/** The search path ripgrep could not read (Claude Code 2.1.292: "Claude now retries once or tells you"). */
function unreadableText(errno) {
  const denied = errno === 13 || errno === 1;
  const what = denied ? "permission denied" : errno === 5 ? "input/output error" : "an operating system error";
  const then = denied ? "Tell the user that the path could not be read. " + SHELL_SEARCH + "." : "Run the search once more. If it fails again, tell the user that the search is failing. " + SHELL_SEARCH + ": it can also reach other files, which this tool is set to leave out.";
  return "Search failed: ripgrep could not read the path it was given (" + what + ", os error " + errno + "), so nothing was searched. This is not a \"no matches\" result. " + then;
}
/** The machine out of a resource ripgrep needs to start (Claude Code 2.1.277), with Claude Code's reason and advice. */
const SPAWN_SHORT = { EAGAIN: ["a limit on processes or threads was reached", "this machine has reached a limit on processes; closing other programs can help"], ENOMEM: ["there is not enough memory", "this machine is short of memory; closing other programs can help"], EMFILE: ["this Coder process has too many files open", "Coder needs a restart"], ENFILE: ["the system has too many files open", "this machine has too many files open; closing other programs can help"] };
const spawnShortText = (code) => { const [why, advice] = SPAWN_SHORT[code] || ["the system ran out of a resource", "this machine is short of a resource needed to start programs"]; return "ripgrep could not start, so nothing was searched and matches may still exist: the operating system could not start it because " + why + " (" + code + "). Retry in a moment. If it keeps failing, tell the user that " + advice + "."; };
/** ripgrep's output lines as Claude Code reads them (its rawLines): the last line break ends a line, it is not one more. */
const rawLines = (s) => (s === "" ? [] : s.replace(/\n$/, "").split("\n"));
/** A cut-off last line left out (Claude Code's Bce): one with a null byte keeps what is before its last one. */
function wholeLines(lines, text) {
  const last = lines[lines.length - 1];
  if (last === undefined || text.endsWith("\n")) return lines;
  const k = last.lastIndexOf("\u0000");
  return k === -1 ? lines.slice(0, -1) : [...lines.slice(0, -1), last.slice(0, k + 1)];
}
/**
 * WHICH RIPGREP RUNS (2026-12-06; the reference app's "rg included with Claude Code", and its USE_BUILTIN_RIPGREP: "Set to `0`
 * to use system-installed `rg` instead of `rg` included with Claude Code"). The desktop app ships its own ripgrep and tells
 * the runner where it is (CODER_RIPGREP_PATH); that one runs first, the one on PATH second. USE_BUILTIN_RIPGREP=0 (or false,
 * no, off) uses the one on PATH. An app from before has no copy: PATH, as it always was.
 */
const RG_STATE = { bundled: "", useBuiltin: true };
const offWord = (v) => /^(0|false|no|off)$/i.test(String(v ?? "").trim());
export function setRipgrep({ bundled = "", useBuiltin } = {}) {
  RG_STATE.bundled = typeof bundled === "string" && isAbsolute(bundled) ? bundled : "";
  RG_STATE.useBuiltin = useBuiltin === undefined ? true : useBuiltin !== false && !offWord(useBuiltin);
}
/** `{ cmd, source }`: the bundled ripgrep ("bundled") when it is there and allowed, else "rg" from PATH ("system"). */
export function ripgrepCommand({ bundled = RG_STATE.bundled, useBuiltin = RG_STATE.useBuiltin, exists = existsSync } = {}) {
  if (useBuiltin && bundled) { try { if (exists(bundled)) return { cmd: bundled, source: "bundled" }; } catch { /* not there */ } }
  return { cmd: "rg", source: "system" };
}
/**
 * THE RUNNER'S CHOICE, CARRIED TO THE TOOL'S OWN PROCESS (2026-12-06, the live test): Grep and Glob run in a fresh
 * `node coder-tools.mjs` per call, where setRipgrep was never called, so the app's ripgrep and USE_BUILTIN_RIPGREP were
 * ignored. The runner puts its choice in the search settings (`rg`, server.mjs) and grepTool/globTool apply it first.
 */
export function ripgrepChoice() { return { bundled: RG_STATE.bundled, useBuiltin: RG_STATE.useBuiltin }; }
function applyRipgrep(env) { if (env && env.rg && typeof env.rg === "object") setRipgrep(env.rg); }
const INSTALL = "nstall it (brew install ripgrep / apt install ripgrep / winget install BurntSushi.ripgrep.MSVC)";
/** ripgrep missing: what the person can do about it, true to which ripgrep was tried and why. */
export function rgMissingText(source = "system", { bundled = RG_STATE.bundled, useBuiltin = RG_STATE.useBuiltin } = {}) {
  if (source === "bundled") return "The ripgrep that came with the app (" + bundled + ") could not be started, so nothing was searched. Reinstall the desktop app, or set USE_BUILTIN_RIPGREP=0 to use a ripgrep installed on this computer.";
  if (bundled && !useBuiltin) return "ripgrep not found on PATH, and USE_BUILTIN_RIPGREP=0 turned off the ripgrep that came with the app, so nothing was searched. I" + INSTALL + ", or remove USE_BUILTIN_RIPGREP=0 to use the app's own.";
  if (bundled) return "ripgrep not found on PATH, and the ripgrep that came with the app is missing (" + bundled + "), so nothing was searched. Reinstall the desktop app, or i" + INSTALL + ".";
  return "ripgrep not found on PATH, and this app has no ripgrep of its own, so nothing was searched. I" + INSTALL + ", or update the desktop app, which includes it.";
}
/**
 * One run of ripgrep: its exit, what it printed (each kept to RG_OUTPUT_MAX), and whether its time limit or the cap stopped it.
 * (`inheritFd`: an open file given to it as its file 3, the file searched, as Claude Code 2.1.325 gives it: searchRoot.)
 */
function rgOnce(args, target, { cwd, timeoutMs, single, inheritFd }) {
  return new Promise((done) => {
    const argv = ["--no-config", ...(single ? ["-j", "1"] : []), ...args, target];
    let child;
    try { child = spawn(ripgrepCommand().cmd, argv, { cwd, stdio: ["ignore", "pipe", "pipe", ...(inheritFd !== undefined ? [inheritFd] : [])] }); } catch (e) { done({ spawnError: e, stdout: "", stderr: "" }); return; }
    const out = [], err = [];
    let outBytes = 0, errBytes = 0, capped = false, atLimit = false, finished = false, t2 = null, t3 = null;
    const finish = (r) => {
      if (finished) return;
      finished = true;
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
      done({ ...r, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), capped, atLimit });
    };
    child.stdout.on("data", (b) => {
      if (capped) return;
      const room = RG_OUTPUT_MAX - outBytes;
      if (b.length <= room) { out.push(b); outBytes += b.length; return; }
      out.push(b.subarray(0, room)); outBytes += room; capped = true;
      try { child.kill("SIGKILL"); } catch { /* gone */ }
    });
    child.stderr.on("data", (b) => { const room = RG_OUTPUT_MAX - errBytes; if (room <= 0) return; err.push(b.length <= room ? b : b.subarray(0, room)); errBytes += Math.min(b.length, room); });
    // (At its time limit: SIGTERM, then SIGKILL 5 seconds later, then its end waited for 5 seconds more: Claude Code 2.1.316,
    // "Fixed Grep and Glob never returning when the search process is killed at the timeout but does not exit".)
    const t1 = setTimeout(() => {
      atLimit = true;
      try { child.kill("SIGTERM"); } catch { /* gone */ }
      t2 = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* gone */ } t3 = setTimeout(() => finish({ code: null, signal: "SIGTERM" }), KILL_GRACE_MS); }, KILL_GRACE_MS);
    }, timeoutMs);
    child.on("error", (e) => finish({ spawnError: e }));
    child.on("close", (code, signal) => finish({ code, signal: signal || (atLimit ? "SIGTERM" : null) }));
  });
}
/**
 * A SEARCH, AS CLAUDE CODE'S RUNNER READS IT (2.1.323's mJ, with rejectOnInputError): `{ lines, timedOut }`, or a
 * SearchError in Claude Code's words. Exit 1 is no match; exit 2 with results keeps them (one unreadable file among many);
 * a search its time limit stopped keeps what it had read, marked; one that read nothing says so. ripgrep's own config file is
 * never read (`--no-config`, as Claude Code's built-in ripgrep; 2.0.30: "Removed support for custom ripgrep configuration").
 */
export async function runRipgrep(args, target, { cwd, timeoutMs = SEARCH_TIMEOUT_MS, inheritFd } = {}) {
  let r = await rgOnce(args, target, { cwd, timeoutMs, single: false, inheritFd });
  // (Short of threads: once more, single-threaded, as Claude Code does: "rg EAGAIN error detected, retrying with single-threaded mode (-j 1)".)
  if (!r.spawnError && !r.capped && r.code !== 0 && r.code !== 1 && /os error 11|Resource temporarily unavailable/.test(r.stderr)) r = await rgOnce(args, target, { cwd, timeoutMs, single: true, inheritFd });
  if (r.spawnError) {
    const code = r.spawnError.code;
    if (code === "ENOENT") throw new SearchError(rgMissingText(ripgrepCommand().source));
    if (code && has(SPAWN_SHORT, code)) throw new SearchError(spawnShortText(code));
    throw new SearchError(String(r.spawnError.message || r.spawnError));
  }
  const { stdout, stderr } = r;
  const failed = r.capped || !(r.code === 0 || r.code === 1);
  if (!failed) return { lines: rawLines(stdout), timedOut: false };
  // (Stopped by the output cap is no kill for this: Claude Code's runner sees "stdout maxBuffer length exceeded" there.)
  const killed = !r.capped && (r.signal === "SIGTERM" || r.signal === "SIGKILL");
  const odd = !r.capped && (r.code === null || r.code === undefined) && (!r.signal || ["SIGHUP", "SIGINT", "SIGPIPE"].includes(r.signal));
  let lines = stdout.trim().length ? rawLines(stdout) : [];
  if (lines.length && (killed || r.capped || odd)) lines = wholeLines(lines, stdout);
  if (r.code === 2 && !lines.length && USAGE_ERROR.test(stderr)) throw new SearchError(usageText(stderr));
  if (r.code === 2 && lines.every((l) => l.endsWith('"type":"summary"}')) && stderr.startsWith("rg: " + target + ": ") && !stderr.trimEnd().includes("\n")) {
    const errno = Number((/\(os error (\d+)\)\s*$/.exec(stderr) || [])[1]);
    if (!Number.isNaN(errno) && errno !== 2 && errno !== 20) throw new SearchError(unreadableText(errno));
  }
  if (r.code !== 2 && !killed && !r.capped && !odd && !/os error 11|Resource temporarily unavailable/.test(stderr) && !lines.length) throw new SearchError(SEARCH_FAILED);
  if (r.capped && !lines.length) throw new SearchError("Ripgrep output passed the " + RG_OUTPUT_MAX / 1e6 + "MB limit before a single complete line was read, so there are no usable results: at least one matching line is extremely long. Try a more specific pattern or path, or exclude very large files.");
  if (killed && !lines.length) throw new SearchError(timedOutText(timeoutMs));
  // (Results cut short by a SIGTERM or SIGKILL are marked whoever sent it, the time limit or the system (out of memory), as
  // Claude Code marks them: "The search stopped before it finished…".)
  return { lines, timedOut: killed };
}

// ── PATHS ────────────────────────────────────────────────────────────────────
/** A path as Claude Code takes one (its `_t`): trimmed, `~` and `~/` from the home folder, a short one from where the commands are. */
export function fullPath(p, base) {
  // (A device-prefixed drive path, \\?\C:\x, as the plain drive path: coder-winpath.mjs, 2026-12-19.)
  const n = gitBashPath(plainWinPath(String(p).trim()));
  if (!n) return base;
  const home = process.env.HOME || homedir();
  if (n === "~") return resolve(home);
  if (n.startsWith("~/")) return resolve(home, n.slice(2));
  return isAbsolute(n) ? resolve(n) : resolve(base, n);
}
/** A result's path as Claude Code shows it (its Kit): from where the commands are, with no "./"; a full path when outside. */
export const shownPath = (p, base) => { const r = relative(base, p); return r.startsWith("..") ? p : r; };
const within = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);

// ── WHERE THE SEARCH RUNS (Claude Code 2.1.325's gPo, as on Linux; round 3, 2026-11-14) ─────────────────────────────────
/**
 * A PATH'S SPELLINGS (Claude Code's il, what its permission check records of a path): the path as asked for, the path each
 * link at its end leads to, and where it lands, its links followed (a path not there: its deepest folder that is, followed,
 * and the rest). `unresolved` when that can't be worked out (a loop of links, a link that can't be read); `found` when it
 * lands on something there. A folder on the way that can't be entered stops it there, as the path asked for (Claude Code's
 * "permission" walk does the same, and the search's own open then says why).
 */
export function pathSpellings(p, { lstat: ls = lstatSync, readlink: rl = readlinkSync, realpath: rp = realpathSync } = {}) {
  const asked = resolve(String(p));
  const out = new Set([asked]);
  let cur = asked;
  for (let hops = 0; ; hops++) {
    let st;
    try { st = ls(cur); } catch { break; }
    if (!st.isSymbolicLink()) break;
    if (hops >= 40) return { spellings: [...out], unresolved: true, found: false };
    let to;
    try { to = String(rl(cur)); } catch { return { spellings: [...out], unresolved: true, found: false }; }
    cur = resolve(dirname(cur), to);
    out.add(cur);
  }
  let landing = "", found = false;
  try { landing = rp(asked); found = true; } catch (e) {
    const code = e && e.code;
    if (code === "ELOOP") return { spellings: [...out], unresolved: true, found: false };
    if (code !== "ENOENT" && code !== "ENOTDIR") return { spellings: [...out], unresolved: false, found: false };
    const rest = [];
    for (let up = asked; ;) {
      const d = dirname(up);
      if (d === up) { landing = asked; break; }
      rest.unshift(basename(up));
      up = d;
      try { landing = join(rp(up), ...rest); break; } catch { /* higher up */ }
    }
  }
  out.delete(landing); out.add(landing);
  return { spellings: [...out], unresolved: false, found };
}
/** "Refusing to search …: its symlink resolution changed after permission was checked. …" (Claude Code's words, 2.1.325). */
export const symlinkChangedText = (p) => "Refusing to search " + p + ": its symlink resolution changed after permission was checked. If a link in the working directory is being rewritten concurrently, stop that and retry.";
/** A search path that can't be opened (EACCES, EPERM, ELOOP), in Claude Code's words. */
export const unopenableText = (p, code) => "Refusing to search " + p + ": it could not be opened (" + code + ") — it is unreadable, or is being replaced concurrently.";
/** A folder its user may read but not enter, in Claude Code's words. */
export const notTraversableText = (p) => "Cannot search " + p + ": the directory is not traversable (no execute permission).";
/** The proc path ripgrep reads a searched file through (Claude Code's HYe): the open file is its file 3. */
const FD3 = "/proc/self/fd/3";
/**
 * THE SPELLINGS CODER'S PERMISSION CHECK SAW (Claude Code stashes them at its check, its writePermissionStash): Coder's loop's,
 * worked out where it checked the owner's rules (`given`: `{ path, list }`), when they are of this same path; else those of
 * the tools' own check, `inside`, just made (Claude Code's: none stashed, the path's spellings now).
 */
export function checkedSpellings(given, path, now) {
  if (given && typeof given === "object" && given.path === path && Array.isArray(given.list) && given.list.length && given.list.every((x) => typeof x === "string" && x)) return given.list;
  return now.spellings;
}
/**
 * WHAT CODER'S LOOP SAW OF A SEARCH'S PATH WHERE IT CHECKED THE OWNER'S RULES (Claude Code's stash at its permission check):
 * `{ path, list }`, or null when its own view could not follow it there (a path not there, or one only the commands' sandbox
 * has): then the search's own check stands in (checkedSpellings).
 */
export function checkedAt(full) {
  if (typeof full !== "string" || !full.startsWith("/") || full.includes("\0")) return null;
  const s = pathSpellings(full);
  return s.unresolved || !s.found ? null : { path: resolve(full), list: s.spellings };
}
/**
 * THE SEARCH'S FOLDER OR FILE, OPENED AS CLAUDE CODE 2.1.325 OPENS IT before ripgrep runs (its gPo, on Linux): its spellings
 * must be the ones its permission check saw ("Refusing to search …: its symlink resolution changed after permission was
 * checked …"), and so must where the open one really is; one that can't be opened, or a folder that can't be entered, is
 * refused in its words, not searched (Coder had said "No files found" for a folder it could not enter). A folder is searched
 * from inside itself, held open (ripgrep's folder is /proc/self/fd/N, the search "."), so a pattern with a "/" counts from the
 * search's folder, as in Claude Code (Coder's searched from the chat's folder and found nothing for "src/*.ts" in a subfolder);
 * a file is given to ripgrep open, as its file 3. Null when it is not there (an empty result, as Claude Code's).
 */
export async function searchRoot(e, { base, checked }) {
  const ok = new Set(checked);
  const recheck = () => { const now = pathSpellings(e); if (now.unresolved || now.spellings.some((q) => !ok.has(q))) throw new SearchError(symlinkChangedText(e)); };
  recheck();
  let fh;
  try { fh = await open(e, FS.O_RDONLY | FS.O_NONBLOCK); } catch (x) {
    const code = x && x.code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    if (code === "EACCES" || code === "EPERM" || code === "ELOOP") throw new SearchError(unopenableText(e, code));
    throw x;
  }
  try {
    const st = await fh.stat();
    const fdPath = "/proc/self/fd/" + fh.fd;
    let real = null;
    try { real = await readlink(fdPath); } catch { real = null; }
    const viaProc = real !== null;
    let canonical = real;
    if (!viaProc) { try { canonical = realpathSync(e); } catch { throw new SearchError(symlinkChangedText(e)); } }
    if (!ok.has(canonical)) throw new SearchError(symlinkChangedText(e));
    const close = () => fh.close().catch(() => {});
    if (st.isDirectory()) {
      try { await access(viaProc ? fdPath : canonical, FS.X_OK); } catch { throw new SearchError(notTraversableText(e)); }
      return { lexical: e, canonical, spawnCwd: viaProc ? fdPath : canonical, target: ".", relativeOutput: true, isDirectory: true, close };
    }
    return { lexical: e, canonical, spawnCwd: base, target: viaProc ? FD3 : canonical, ...(viaProc ? { inheritFd: fh.fd } : {}), relativeOutput: false, isDirectory: false, close };
  } catch (x) { await fh.close().catch(() => {}); throw x; }
}
/**
 * A PATH RIPGREP PRINTED, AS THE ONE ASKED FOR (Claude Code's wNr): "./x" from inside the folder as the folder's path and x;
 * the file it was given (/proc/self/fd/3, or its real path) as the path asked for. A line of content ("path\0N:text") and a
 * count ("path:N") keep the rest.
 */
export function askedPath(line, root, slash = sep) {
  const r = root.lexical.endsWith(slash) ? root.lexical : root.lexical + slash;
  // (Windows' ripgrep writes ".\src\a.js": left as it was, a search in a sub folder named its files as if from the folder worked in,
  // and Read's deny rules did not know them.)
  if (root.relativeOutput) return line.startsWith("./") || line.startsWith("." + slash) ? r + line.slice(2) : line;
  for (const s of [root.target, root.canonical]) {
    const h = s.endsWith(sep) ? s : s + sep;
    if (line.startsWith(h)) return r + line.slice(h.length);
    if (line === s) return root.lexical;
    if (line.startsWith(s + ":") || line.startsWith(s + "\u0000")) return root.lexical + line.slice(s.length);
  }
  return line;
}
/**
 * Read deny rules as ripgrep's globs, from where it runs, in both its spellings (Claude Code's DHr and DW): a folder searched
 * from inside, its path as asked for and its real one; a file's search folder, as it is and followed.
 */
/**
 * THE READ DENY GLOBS WORKED OUT AGAIN RIGHT BEFORE RIPGREP STARTS (audit M-a-26, 2026-11-20; Claude Code's errors page:
 * "Refusing to search <path>: a path one of its Read deny rules is written through changed while the search was being
 * prepared"): a link the rules are written through, swapped between the two, refuses the search. (Every result is still
 * checked against the rules by its real place, as before; this only closes the split second before the search starts.)
 * `searchTest.between`: for tests, run between the two.
 */
export const searchTest = { between: null };
export const denyChangedText = (p) => "Refusing to search " + p + ": a path one of its Read deny rules is written through changed while the search was being prepared. Retry.";
function denyGlobsAgain(deny, root, p, first) {
  if (typeof searchTest.between === "function") searchTest.between();
  const again = rootDenyGlobs(deny, root);
  if (again.length !== first.length || again.some((g, i) => g !== first[i])) throw new SearchError(denyChangedText(p));
}
const rootDenyGlobs = (deny, root) => {
  const real = (d) => { try { return realpathSync(d); } catch { return d; } };
  const from = root.relativeOutput || root.spawnCwd === root.canonical ? [root.canonical, root.lexical] : [root.spawnCwd, real(root.spawnCwd)];
  return [...new Set(from.flatMap((d) => denyGlobs(deny, d)))];
};
/**
 * "Did you mean …?" (Claude Code's $Ee, for a missing path): when the path is beside the folder the commands are in, and the
 * same path from inside that folder exists.
 */
async function didYouMean(full, base) {
  let c = full;
  try { c = join(await realpath(dirname(full)), basename(full)); } catch { /* as given */ }
  const up = dirname(base), pre = up === sep ? sep : up + sep;
  if (!c.startsWith(pre) || c.startsWith(base + sep) || c === base) return "";
  const guess = join(base, relative(up, c));
  try { await stat(guess); return guess; } catch { return ""; }
}
const NOTE_CWD = "Note: your current working directory is";

// ── READ DENY RULES (Claude Code: "a best-effort attempt to apply Read(path) deny rules to all built-in tools that read files like Grep and Glob")
/**
 * THE OWNER'S READ DENY RULES, given to ripgrep as `--iglob !…` (Claude Code's yIr: a rule anchored at a folder as a pattern
 * from where ripgrep runs, `!/…`; one that matches at any depth as `!**\/…`; a folder's `…/**` also as the folder itself; a
 * rule with `[` left to the check below). Best effort, as Claude Code's: each result is still checked against the rules.
 */
export function denyGlobs(deny, rgCwd) {
  if (!deny || !Array.isArray(deny.rules)) return [];
  const out = [], seen = new Set();
  const add = (g) => { if (!seen.has(g)) { seen.add(g); out.push(g); } if (g.endsWith("/**") && g.length > 4) { const d = g.slice(0, -3); if (d !== "!**" && !seen.has(d)) { seen.add(d); out.push(d); } } };
  // (Braces written as classes, as Claude Code's zce does, so ripgrep reads them literally.)
  const braces = (s) => { let o = "", inClass = false; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === "\\" && i + 1 < s.length) { o += ch + s[++i]; continue; } if (inClass) { if (ch === "]") inClass = false; o += ch; continue; } if (ch === "[") { inClass = true; o += ch; } else if (ch === "{" || ch === "}") o += "[" + ch + "]"; else o += ch; } return o; };
  for (const t of deny.rules) {
    const m = /^Read\(([\s\S]*)\)$/.exec(String(t || "").trim());
    if (!m) continue;
    const spec = m[1].trim();
    // (`Read(**)` is a path rule, as Claude Code's: its glob is `!**/**`, which keeps every file out of the search, as Claude
    // Code's own glob for it does. Round 4, 2026-11-14.)
    if (!spec || spec === "*" || spec.startsWith("!") || spec.includes("[")) continue;
    const a = anchorOf(spec, "deny", { root: deny.root || "/", home: deny.home || "" });
    if (!a) continue;
    if (a.pattern.startsWith("/")) {
      const abs = plainPath(join(a.root, a.pattern));
      if (abs === plainPath(rgCwd)) { add("!**"); continue; }
      if (!within(abs, plainPath(rgCwd))) continue;
      add("!/" + braces(abs.slice(plainPath(rgCwd).length + 1)));
    } else add("!**/" + braces(a.pattern.replace(/^(\*\*\/)+/, "")));
  }
  return out;
}
/** Whether a Read deny rule covers a full path (coder-filerules.mjs, Claude Code's rules, its symlinks followed). */
function denyCheck(deny) {
  if (!deny || !Array.isArray(deny.rules) || !deny.rules.some((r) => /^Read\(/.test(String(r || "").trim()))) return null;
  const seen = new Map();
  const real = (p) => { try { return realpathSync(p); } catch { return ""; } };
  return (p) => {
    // (Path rules only: a rule on the whole Read tool is Read's own, as Claude Code's search reads them. 2026-11-14.)
    // (A relative rule applies in the chat's other working folders too, `deny.roots`: Claude Code 2.1.325; and from the folder
    // Coder's commands are in first, `deny.cwd`: round 4.)
    if (!seen.has(p)) seen.set(p, !!fileRuleHit(deny.rules, "Read", p, "deny", { root: deny.root || "/", ...(typeof deny.cwd === "string" && deny.cwd ? { cwd: deny.cwd } : {}), home: deny.home || "", roots: Array.isArray(deny.roots) ? deny.roots : [], sources: deny.sources || null, real, pathOnly: true }));
    return seen.get(p);
  };
}

// ── GREP (Claude Code's uMr) ─────────────────────────────────────────────────
/** The folders of other version-control tools Claude Code never searches (2.1.86: "Added .jj and .sl to VCS directory exclusion lists so Grep … don't descend into Jujutsu or Sapling metadata"). */
export const VCS_DIRS = [".git", ".svn", ".hg", ".bzr", ".jj", ".sl"];
/** How many lines, paths or counts Grep gives when head_limit isn't set. */
export const GREP_HEAD_LIMIT = 250;
/** A Grep result's text kept in the chat, inline (Claude Code: Grep's maxResultSizeChars); past it, saved to a file. */
export const GREP_INLINE_MAX = 20_000;
/** Glob's (its 100,000, under Claude Code's 50,000 for every tool's result). */
export const GLOB_INLINE_MAX = 50_000;
/** A page of results (Claude Code's Rrt): `head_limit` 0 is all of them; unset, 250. */
function page(items, limit, offset = 0) {
  if (limit === 0) return { items: items.slice(offset), appliedLimit: undefined };
  const n = limit ?? GREP_HEAD_LIMIT;
  return { items: items.slice(offset, offset + n), appliedLimit: items.length - offset > n ? n : undefined };
}
/** "limit: 250, offset: 10" (Claude Code's Art). */
const pageWords = (limit, offset) => [limit !== undefined ? "limit: " + limit : "", offset ? "offset: " + offset : ""].filter(Boolean).join(", ");
/** A file's lines with their newlines counted to a byte (Claude Code's _Mr, for -o). */
const linesBefore = (buf, n) => { let c = 0; for (let i = Math.min(n, buf.length) - 1; i >= 0; i--) if (buf[i] === 10) c++; return c; };
const noCr = (t) => (t.endsWith("\r") ? t.slice(0, -1) : t);
/**
 * CONTENT MODE'S LINES FROM RIPGREP'S JSON (Claude Code's mMr): `path\0N:text` for a match, `path\0N-text` for context, `--`
 * between groups apart, a line over 500 characters as "[Omitted long matching line]", and a binary file's matches as one
 * line, "binary file matches (found "\0" byte around offset N)".
 */
function contentLines(json, { contextBreaks, onlyMatching }) {
  const text = (x) => (x === undefined || x === null ? "" : x.text !== undefined ? x.text : Buffer.from(x.bytes ?? "", "base64").toString("utf8"));
  const long = (t, kind) => (t.length > 500 ? (kind === "match" ? "[Omitted long matching line]" : "[Omitted long context line]") : t);
  const out = [];
  let held = [], lastPath = null, lastLine = -1;
  for (const l of json) {
    if (!l.startsWith("{")) continue;
    let x;
    try { x = JSON.parse(l); } catch { continue; }
    if (x === null || typeof x !== "object") continue;
    const d = x.data ?? {};
    if (x.type === "begin") { held = []; continue; }
    if (x.type === "end") {
      const bin = typeof d.binary_offset === "number";
      for (const h of held) if (!bin || !h.slice(h.indexOf("\u0000") + 1).includes("\u0000")) out.push(h);
      if (bin && held.length) out.push(text(d.path) + "\u0000binary file matches (found \"\\0\" byte around offset " + d.binary_offset + ")");
      held = [];
      continue;
    }
    if (x.type !== "match" && x.type !== "context") continue;
    const p = text(d.path), n = d.line_number ?? 0, body = text(d.lines).replace(/\r?\n$/, "");
    if (contextBreaks && lastPath !== null && (p !== lastPath || n > lastLine + 1)) held.push("--");
    if (x.type === "match" && onlyMatching) {
      let end = n;
      for (const s of d.submatches ?? []) {
        const at = n + linesBefore(Buffer.from(body), s.start ?? 0);
        text(s.match).split("\n").forEach((m, k) => { held.push(p + "\u0000" + (at + k) + ":" + long(noCr(m), "match")); end = at + k; });
      }
      lastPath = p; lastLine = end;
      continue;
    }
    const kind = x.type === "match" ? "match" : "context", mark = kind === "match" ? ":" : "-";
    const parts = body.split("\n").map(noCr);
    parts.forEach((t, k) => held.push(p + "\u0000" + (n + k) + mark + long(t, kind)));
    lastPath = p; lastLine = n + parts.length - 1;
  }
  for (const h of held) out.push(h);
  return out;
}
/** The other modes' entries from ripgrep's `--null` output (Claude Code's Cko): paths, or `path:N` with no count of 0. (A count's
 * line ends in "\r\n" since --crlf, FG2.) */
function nullEntries(lines, mode) {
  const s = lines.join("\n");
  if (!s.includes("\u0000")) return lines;
  if (mode === "count") { const out = [], re = /([^\0]*)\0:?(\d+)\r?(?:\n|$)/gy; for (let m = re.exec(s); m !== null; m = re.exec(s)) if (m[2] !== "0") out.push(m[1] + ":" + m[2]); return out; }
  const parts = s.split("\u0000");
  parts.pop();
  return parts.filter((x) => x !== "");
}
/** Grep's text for Grok (Claude Code's mapToolResultToToolResultBlockParam), from its result object. */
export function grepText(d) {
  const pre = d.timedOut ? SEARCH_STOPPED + "\n\n" : "";
  const p = pageWords(d.appliedLimit, d.appliedOffset);
  if (d.mode === "content") {
    const body = d.content || (d.appliedOffset && (d.totalLines ?? 0) > 0 ? "No entries at this offset" : "No matches found");
    return pre + (p ? body + "\n\n[Showing results with pagination = " + p + "]" : body);
  }
  if (d.mode === "count") {
    const t = d.numMatches ?? 0, f = d.numFiles ?? 0;
    const body = d.content || (t > 0 ? "No entries at this offset" : "No matches found");
    return pre + body + "\n\nFound " + t + " total " + (t === 1 ? "occurrence" : "occurrences") + " across " + f + " " + (f === 1 ? "file" : "files") + "." + (p ? " with pagination = " + p : "");
  }
  if (!d.numFiles) return pre + (d.appliedOffset && (d.totalFiles ?? 0) > 0 ? "No entries at this offset. [Showing results with pagination = " + p + "]" : "No files found");
  return pre + "Found " + d.numFiles + " " + (d.numFiles === 1 ? "file" : "files") + (p ? " " + p : "") + "\n" + d.filenames.join("\n");
}
/**
 * A PATH IN .git SHOWN AS ASKED (batch 6, M-a-33): a chat's .git is a small file naming its git folder elsewhere (coder-tools.mjs
 * follows it, as the read tool does), so what ripgrep prints under that folder is shown under the .git path that was asked.
 */
const asAsked = (asked, real) => (p) => (asked && real && asked !== real ? (p === real ? asked : p.startsWith(real + sep) ? asked + p.slice(real.length) : p) : p);
/** In the chat's git folder, nothing named for credentials, as the read tool keeps it (coder-tools.mjs inside). */
const gitFolderGlobs = (asked, real) => (asked !== real && /(^|\/)\.git(\/|$)/.test(asked) ? ["--iglob", "!*credential*"] : []);
/**
 * GREP, ON CODER'S MACHINE: `{ text, facts }`. `env`: `{ base, inside, deny, timeoutMs }` (`base` where the commands are;
 * `inside(path, opts)` coder-tools.mjs's check that keeps a path inside the project; `deny` the owner's Read deny rules).
 */
/**
 * GREP'S `glob` AS RIPGREP'S GLOBS (Claude Code 2.1.334: "Fixed Grep's glob parameter ignoring patterns like
 * `*.{ts,tsx},*.js`"): split at white space, then at each comma outside braces; a comma inside braces stays with its list.
 */
export function grepGlobs(text) {
  const out = [];
  for (const w of String(text ?? "").split(/\s+/)) {
    let cur = "", depth = 0;
    for (let i = 0; i < w.length; i++) {
      const ch = w[i];
      if (ch === "\\" && i + 1 < w.length) { cur += ch + w[++i]; continue; }
      if (ch === "{") depth++;
      else if (ch === "}" && depth > 0) depth--;
      if (ch === "," && depth === 0) { if (cur) out.push(cur); cur = ""; continue; }
      cur += ch;
    }
    if (cur) out.push(cur);
  }
  return out;
}
export async function grepTool(args, env) {
  applyRipgrep(env);
  // (Its input check again: a call that comes another way, an agent hook's, is held to it too.)
  const ok = checkGrepInput(args);
  if (ok.error) throw new SearchError(ok.error.replace(/^error: /, ""));
  const a = ok.args;
  const base = env.base;
  const mode = a.output_mode ?? "files_with_matches";
  const target0 = typeof a.path === "string" && a.path ? fullPath(a.path, base) : base;
  // (Coder's own rule, kept: inside the project. A path in .git is searched, as Claude Code's Grep does: M-a-33.)
  const { abs: target } = await env.inside(target0, { output: true });
  const shownAsAsked = asAsked(target0, target);
  // (The path's spellings now, and those Coder's permission check saw: checkedSpellings.)
  const now = pathSpellings(target);
  const checked = checkedSpellings(env.spellings, target, now);
  // A PATH THAT ISN'T THERE (Claude Code's aMr): "Path does not exist: … Note: your current working directory is …". (Asked
  // only while its links are as checked, as Claude Code's fNr; otherwise its open below refuses it.)
  if (typeof a.path === "string" && a.path && now.spellings.every((q) => checked.includes(q))) {
    try { await stat(target); } catch (e) {
      if (!e || (e.code !== "ENOENT" && e.code !== "ENOTDIR")) throw e;
      const guess = await didYouMean(target, base);
      throw new SearchError("Path does not exist: " + a.path + ". " + NOTE_CWD + " " + base + "." + (guess ? " Did you mean " + guess + "?" : ""));
    }
  }
  // OPENED AS CLAUDE CODE OPENS IT (searchRoot): its links as checked, readable, a folder enterable, searched from inside.
  const root = await searchRoot(target, { base, checked });
  // (Gone since: Claude Code's dMr, an empty result.)
  if (!root) return mode === "content" ? done({ mode: "content", numFiles: 0, filenames: [], content: "", numLines: 0, totalLines: 0 }) : mode === "count" ? done({ mode: "count", numFiles: 0, filenames: [], content: "", numMatches: 0 }) : done({ mode: "files_with_matches", filenames: [], numFiles: 0, totalFiles: 0 });
  const isDir = root.isDirectory;
  // RIPGREP'S ARGUMENTS, IN CLAUDE CODE'S ORDER: hidden files searched, the version-control folders left out, lines cut at
  // 500 columns, then the call's own.
  const rg = ["--hidden"];
  for (const d of VCS_DIRS) rg.push("--glob", "!" + d);
  rg.push("--max-columns", "500");
  // (A line ending in CRLF matches at its end, `hello$` in a file made on Windows: Claude Code 2.1.346. ripgrep's --crlf reads
  // "\r\n" as the line's end. FG2, 2026-12-21.)
  rg.push("--crlf");
  if (a.multiline === true) rg.push("-U", "--multiline-dotall");
  if (a["-i"] === true) rg.push("-i");
  if (mode === "files_with_matches") rg.push("-l"); else if (mode === "count") rg.push("-c", "-H");
  rg.push(mode === "content" ? "--json" : "--null");
  if (mode === "content") rg.push("-n");
  if (a["-o"] === true && mode === "content") rg.push("-o");
  if (mode === "content") {
    // A zero -C/context does not drop -A/-B (Claude Code changelog): -C only when above 0.
    const c = a.context !== undefined ? a.context : a["-C"];
    if (c !== undefined && Number(c) > 0) rg.push("-C", String(c));
    else { if (a["-B"] !== undefined) rg.push("-B", String(a["-B"])); if (a["-A"] !== undefined) rg.push("-A", String(a["-A"])); }
  }
  if (a.pattern.startsWith("-")) rg.push("-e", a.pattern); else rg.push(a.pattern);
  if (a.type) rg.push("--type", a.type);
  // `glob`, split at spaces, and at commas outside braces (Claude Code: "*.{ts,tsx}" is one glob, "*.ts,*.tsx" two, and
  // 2.1.334's "*.{ts,tsx},*.js" two: grepGlobs. Before, a word with braces was kept whole, so its comma reached ripgrep inside
  // one glob and nothing matched: FG1, 2026-12-21).
  if (a.glob) for (const g of grepGlobs(a.glob)) rg.push("--glob", g);
  const globs0 = rootDenyGlobs(env.deny, root);
  for (const g of globs0) rg.push("--iglob", g);
  rg.push(...gitFolderGlobs(target0, target));
  let run;
  try { denyGlobsAgain(env.deny, root, target, globs0); run = await runRipgrep(rg, root.target, { cwd: root.spawnCwd, inheritFd: root.inheritFd, timeoutMs: timeoutOf(env) }); } finally { await root.close(); }
  // (Each path as the one asked for: Claude Code's wNr.)
  let lines = (mode === "content" ? contentLines(run.lines, { contextBreaks: [a.context, a["-C"], a["-B"], a["-A"]].some((x) => typeof x === "number" && x > 0), onlyMatching: a["-o"] === true }) : nullEntries(run.lines, mode)).map((l) => shownAsAsked(askedPath(l, root)));
  // READ DENY RULES, BEFORE THE PAGE IS CUT: a line, path or count of a file they cover is left out.
  const denied = denyCheck(env.deny);
  const pathOf = (l) => (mode === "content" ? (l === "--" ? null : l.slice(0, Math.max(0, l.indexOf("\u0000")))) : mode === "count" ? l.slice(0, Math.max(0, l.lastIndexOf(":"))) : l);
  const before = lines.length;
  lines = lines.filter((l) => { const p = pathOf(l); return p === null || !(denied && denied(p)); });
  if (lines.length !== before) lines = lines.filter((l, k, all) => l !== "--" || (k > 0 && k < all.length - 1 && all[k - 1] !== "--"));
  // SORTED BY FILE PATH (Claude Code 2.1.327: "content and count results are now sorted by file path"), so paging with
  // offset and head_limit carries on where the last page stopped. A file's own lines keep their order; a "--" goes with
  // the lines after it.
  if (mode === "count") lines = lines.map((l, k) => [pathOf(l), k, l]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1])).map((x) => x[2]);
  if (mode === "content") lines = byPath(lines, pathOf);
  const limit = a.head_limit, offset = a.offset ?? 0;
  const timed = run.timedOut ? { timedOut: true } : {};
  if (mode === "content") {
    const { items, appliedLimit } = page(lines, limit, offset);
    const n = a["-n"] !== false;
    const shown = items.map((l) => {
      const z = l.indexOf("\u0000");
      if (z < 0) return n ? l : l.replace(/^\d+[:-]/, "");
      const rest = l.slice(z + 1), m = /^(\d+)([:-])/.exec(rest), mark = m ? m[2] : ":";
      const body = n || m === null ? rest : rest.slice(m[0].length);
      return isDir ? shownPath(l.slice(0, z), base) + mark + body : body;
    });
    return done({ mode: "content", numFiles: 0, filenames: [], content: shown.join("\n"), numLines: shown.length, totalLines: lines.length, ...(appliedLimit !== undefined ? { appliedLimit } : {}), ...(offset > 0 ? { appliedOffset: offset } : {}), ...timed });
  }
  if (mode === "count") {
    const { items, appliedLimit } = page(lines, limit, offset);
    const shown = items.map((l) => { const k = l.lastIndexOf(":"); return k > 0 ? shownPath(l.slice(0, k), base) + l.slice(k) : l; });
    let matches = 0, files = 0;
    for (const l of lines) { const k = l.lastIndexOf(":"); if (k > 0) { const x = parseInt(l.slice(k + 1), 10); if (!Number.isNaN(x)) { matches += x; files += 1; } } }
    return done({ mode: "count", numFiles: files, filenames: [], content: shown.join("\n"), numMatches: matches, ...(appliedLimit !== undefined ? { appliedLimit } : {}), ...(offset > 0 ? { appliedOffset: offset } : {}), ...timed });
  }
  // FILES MODE: newest first (Claude Code: each file's modification time, then its name).
  const times = await Promise.allSettled(lines.map((p) => stat(p)));
  const sorted = lines.map((p, k) => [p, times[k].status === "fulfilled" ? times[k].value.mtimeMs ?? 0 : 0]).sort((x, y) => (y[1] - x[1]) || x[0].localeCompare(y[0])).map((x) => x[0]);
  const { items, appliedLimit } = page(sorted, limit, offset);
  const names = items.map((p) => shownPath(p, base));
  return done({ mode: "files_with_matches", filenames: names, numFiles: names.length, totalFiles: sorted.length, ...(appliedLimit !== undefined ? { appliedLimit } : {}), ...(offset > 0 ? { appliedOffset: offset } : {}), ...timed });
  function done(facts) { return { text: grepText(facts), facts }; }
}

/** Content lines grouped by file and the groups sorted by path (each file's lines in their order; no leading or doubled "--"). */
export function byPath(lines, pathOf) {
  const groups = new Map(); let pending = 0;
  for (const l of lines) {
    const p = pathOf(l);
    if (p === null) { pending++; continue; }
    if (!groups.has(p)) groups.set(p, []);
    const g = groups.get(p);
    if (pending) g.push("--");
    g.push(l); pending = 0;
  }
  const out = [];
  for (const p of [...groups.keys()].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))) for (const l of groups.get(p)) if (l !== "--" || (out.length && out[out.length - 1] !== "--")) out.push(l);
  return out;
}

// ── GLOB (Claude Code's NH, zyn and CPr) ─────────────────────────────────────
/** How many files Glob lists (Claude Code: "Results are sorted by modification time and capped at 100 files"). */
export const GLOB_LIMIT = 100;
/** The note under a capped list (Claude Code's HPr). */
export function globCapNote(d) {
  const n = d.filenames.length;
  if (d.totalMatches === undefined) return "(Results are truncated. Consider using a more specific path or pattern.)";
  if (d.countIsComplete) return "(Showing " + n + " of " + d.totalMatches + " matching files; " + (d.totalMatches - n) + " more are not listed. Narrow the pattern or path to see the rest.)";
  return "(Showing the first " + n + " files; there are more than " + d.totalMatches + " matches. Narrow the pattern or path to see the rest.)";
}
/** Glob's text for Grok. */
export function globText(d) {
  const pre = d.timedOut ? SEARCH_STOPPED + "\n\n" : "";
  if (!d.filenames.length) return pre + "No files found";
  return pre + [...d.filenames, ...(d.truncated ? [globCapNote(d)] : [])].join("\n");
}
/**
 * A full pattern split at its first wildcard (Claude Code's EPr): the folder before it, and the pattern from there.
 * `win` (a Windows machine or chat): "\\" is a folder separator too, a drive's root (`D:\\`) is a folder, and the pattern
 * from there is given with "/" (Claude Code 2.1.352: "on Windows absolute and backslash paths work"). Before, only "/" was
 * looked for, so `D:\\a\\proj\\src\\*.js` named no folder and found nothing: FW1, 2026-12-21.
 */
export function splitPattern(p, { win = process.platform === "win32" } = {}) {
  const m = /[*?[{]/.exec(p);
  if (!m) {
    if (!win) return { baseDir: dirname(p), relativePattern: basename(p) };
    const k = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
    return k === -1 ? { baseDir: ".", relativePattern: p } : { baseDir: winDirOf(p.slice(0, k)), relativePattern: p.slice(k + 1) };
  }
  const s = p.slice(0, m.index), k = win ? Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\")) : s.lastIndexOf("/");
  if (k === -1) return { baseDir: "", relativePattern: win ? p.replace(/\\/g, "/") : p };
  const rest = p.slice(k + 1);
  if (!win) return { baseDir: k === 0 ? "/" : s.slice(0, k), relativePattern: rest };
  return { baseDir: winDirOf(s.slice(0, k)), relativePattern: rest.replace(/\\/g, "/") };
}
/** A Windows folder as split off a pattern: a drive alone (`D:`) is its root, `D:\\`; an empty one (`\\x`) the root "\\". */
const winDirOf = (d) => (/^[A-Za-z]:$/.test(d) ? d + "\\" : d === "" ? "\\" : d);
/** Whether a Glob pattern is a full one, naming its own folder: from "/", or on Windows from a drive (`D:\\…`, `D:/…`). */
export const fullGlobPattern = (p, win = process.platform === "win32") => typeof p === "string" && (p.startsWith("/") || (win && /^[A-Za-z]:[\\/]/.test(p)));
/**
 * A PATTERN THAT STARTS WITH THE FOLDERS THE SEARCH IS ALREADY IN (Claude Code's RPr): `container/x.mjs` searched from
 * `…/container` is `/x.mjs` there. Its plain leading folders (no wildcard) that repeat the end of the folder are dropped.
 */
export function droppedRepeat(pattern, dir) {
  const segs = pattern.split("/");
  let s = 0;
  while (s < segs.length - 1 && segs[s] !== "" && !/[*?[\]{}!]/.test(segs[s])) s++;
  const tail = dir.split(/[\\/]+/).filter(Boolean);
  for (let y = s; y > 0; y--) {
    const head = segs.slice(0, y), end = tail.slice(-y);
    if (end.length === y && head.every((x, i) => x === end[i])) return "/" + segs.slice(y).join("/");
  }
  return pattern;
}
/** Whether the folders a rewrite drops really are there, inside the search folder (Claude Code's PPr): then it isn't made. */
async function droppedExist(dir, pattern, rewritten) {
  const segs = pattern.split("/"), kept = rewritten.replace(/^\//, "").split("/").length;
  const gone = segs.slice(0, Math.max(1, segs.length - kept));
  let p = dir;
  for (const g of gone) {
    p = join(p, g);
    try { const st = await lstat(p); if (!st.isDirectory() || st.isSymbolicLink()) return false; } catch { return false; }
  }
  return gone.length > 0;
}
/**
 * GLOB, ON CODER'S MACHINE: `{ text, facts }`. `env` as Grep's, with `hidden` and `noIgnore` (CODER_GLOB_HIDDEN and
 * CODER_GLOB_NO_IGNORE, both on unless the environment turns them off).
 */
export async function globTool(args, env) {
  applyRipgrep(env);
  const t0 = Date.now();
  const ok = checkGlobInput(args);
  if (ok.error) throw new SearchError(ok.error.replace(/^error: /, ""));
  const a = ok.args;
  const base = env.base;
  let pattern = String(a.pattern);
  // A FULL PATTERN names its own folder (Claude Code's vrt): the folder before its first wildcard is searched, `path` aside.
  let dir0, own = false;
  if (isAbsolute(pattern)) { const s = splitPattern(pattern); if (s.baseDir) { dir0 = fullPath(s.baseDir, base); pattern = s.relativePattern; own = true; } }
  // A PATTERN STARTING WITH "./" (".\\" on Windows) counts from the search's folder (Claude Code 2.1.334: "Fixed Glob patterns
  // starting with ./ returning no results"): ripgrep's globs never match a leading "./", so it is taken off. FL1, 2026-12-21.
  if (!own) { const t = pattern.replace(process.platform === "win32" ? /^(?:\.[\\/]+)+/ : /^(?:\.\/+)+/, ""); if (t) pattern = t; }
  if (!own) dir0 = typeof a.path === "string" && a.path ? fullPath(a.path, base) : base;
  // (Coder's own rule, kept: inside the project. A folder in .git is listed, as Claude Code's Glob does: M-a-33.)
  const { abs: dir } = await env.inside(dir0);
  const shownAsAsked = asAsked(dir0, dir);
  // `path` ITSELF CHECKED when it is the folder searched (Claude Code's UPr): "Directory does not exist: …", "Path is not a
  // directory: …".
  if (typeof a.path === "string" && a.path && dir0 === fullPath(a.path, base)) {
    let st;
    try { st = await stat(dir); } catch (e) {
      if (!e || (e.code !== "ENOENT" && e.code !== "ENOTDIR")) throw e;
      const guess = await didYouMean(dir, base);
      throw new SearchError("Directory does not exist: " + a.path + ". " + NOTE_CWD + " " + base + "." + (guess ? " Did you mean " + guess + "?" : ""));
    }
    if (!st.isDirectory()) throw new SearchError("Path is not a directory: " + a.path);
  }
  let rewritten = false;
  if (!own) { const r = droppedRepeat(pattern, dir); if (r !== pattern && !(await droppedExist(dir, pattern, r))) { pattern = r; rewritten = true; } }
  // OPENED AS CLAUDE CODE OPENS IT (searchRoot; Grep's way): its links as Coder's permission check saw them, readable, a folder
  // enterable, and searched from inside, so a pattern with a "/" counts from it.
  const root = await searchRoot(dir, { base, checked: checkedSpellings(env.spellings, dir, pathSpellings(dir)) });
  if (!root) return globDone({ files: [], truncated: false, totalMatches: 0, countIsComplete: true, timedOut: false });
  // (A rewritten pattern starts at the search folder, which ripgrep's globs count from where it runs: Claude Code's zyn; a
  // folder is searched from inside itself, so only a file's search needs it.)
  if (rewritten && pattern.startsWith("/") && !(root.relativeOutput || root.spawnCwd === root.canonical)) {
    const r = relative(root.spawnCwd, root.target).split(sep).join("/");
    pattern = r === "" || r === ".." || r.startsWith("../") || isAbsolute(r) ? pattern.slice(1) : "/" + r + pattern;
  }
  // RIPGREP'S ARGUMENTS (Claude Code's CPr): the files, oldest first (ripgrep's --sort=modified, as Claude Code's Glob; ties in
  // ripgrep's own order, as there; 2026-12-17), gitignored and hidden ones too unless the environment
  // says otherwise; Read deny rules left out; .git listed like any hidden folder, as Claude Code's Glob does (M-a-33).
  const rg = ["--files", "--null", "--glob", pattern, "--sort=modified", ...(env.noIgnore !== false ? ["--no-ignore"] : []), ...(env.hidden !== false ? ["--hidden"] : [])];
  const globs0 = rootDenyGlobs(env.deny, root);
  for (const g of globs0) rg.push("--iglob", g);
  rg.push(...gitFolderGlobs(dir0, dir));
  let run;
  try { denyGlobsAgain(env.deny, root, dir, globs0); run = await runRipgrep(rg, root.target, { cwd: root.spawnCwd, inheritFd: root.inheritFd, timeoutMs: timeoutOf(env) }); } finally { await root.close(); }
  // (Each path as the one asked for, Claude Code's Jia.)
  const found = nullEntries(run.lines, "files_with_matches").map((p) => shownAsAsked(askedPath(p, root)));
  // THE CAP, PAST READ DENY RULES (Claude Code's CPr: with deny rules, files are judged in order until 100 are kept, so the
  // count past them is only a floor).
  const denied = denyCheck(env.deny);
  const limit = GLOB_LIMIT;
  let files, truncated, totalMatches, complete = true;
  if (!denied) { files = found.slice(0, limit); truncated = found.length > limit; totalMatches = found.length; }
  else {
    files = []; let kept = 0, k = 0;
    for (; k < found.length && files.length < limit; k++) { const p = found[k]; if (denied(p)) continue; kept++; files.push(p); }
    totalMatches = kept; complete = k >= found.length; truncated = !complete;
  }
  return globDone({ files, truncated, totalMatches, countIsComplete: complete && !run.timedOut, timedOut: run.timedOut });
  function globDone(r) {
    const filenames = r.files.map((p) => shownPath(p, base));
    const facts = { filenames, durationMs: Date.now() - t0, numFiles: filenames.length, truncated: r.truncated, totalMatches: r.totalMatches, countIsComplete: r.countIsComplete, ...(r.timedOut ? { timedOut: true } : {}) };
    return { text: globText(facts), facts };
  }
}
