// THE REPOSITORY'S SKILLS, CLAUDE CODE'S WAY (the audit, 2026-11-20; Claude Code's skills docs and its cloud docs: "Your repo's
// `.claude/skills/`, `.claude/agents/`, `.claude/commands/` | Yes | Part of the clone"): a skill is a folder under
// .claude/skills with a SKILL.md (front matter, then its instructions); a file under .claude/commands is one too (its name the
// file's, a subfolder's path joined with ":"). Coder is told each skill's name and description, loads one's whole text with its
// skill tool (Claude Code's Skill) when the task matches, and the owner runs one by typing /name.
//
// SKILLS AND SUBAGENTS ROUND (2026-11-28; Claude Code's skills docs, read in full that day): the front matter is read as YAML
// (coder-yaml.mjs), so multi-line values and lists work; every field of the docs' table is read (when_to_use, argument-hint,
// arguments, allowed-tools, disallowed-tools, model, effort, context, agent, background, hooks, paths, shell); the listing caps
// description + when_to_use at 1,536 characters and shows < and > as &lt; and &gt;; the substitutions $ARGUMENTS, $ARGUMENTS[N],
// $N, $name, ${CLAUDE_SKILL_DIR}, ${CLAUDE_SESSION_ID}, ${CLAUDE_EFFORT} and ${CLAUDE_PROJECT_DIR}, with \$ escapes; dynamic
// context (!`cmd` and ```! blocks, run by coder-agent.mjs under the permission checks); nested .claude/skills folders, loaded
// when Coder first touches a file there, named dir:skill when their name clashes.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { frontmatterOf, frontmatterHooks } from "./coder-yaml.mjs";
import { globAny } from "./coder-globs.mjs";

// (SKILL TOOL GAPS, 2026-11-29, Claude Code's skills docs: "The listing always contains every skill name"; the docs cap
// neither how many skills load nor how long a SKILL.md is ("Keep SKILL.md under 500 lines" is advice). Coder's own safety caps,
// so one repository can't fill the machine's memory or one request: 1,000 skills, and a file of 256 KB, read whole, never cut.)
export const SKILLS_MAX = 1000;
export const SKILL_FILE_MAX = 256 * 1024;
export const SKILL_TEXT_MAX = SKILL_FILE_MAX;
/** Claude Code: the listing's "budget scales at 1% of the model's context window" (in characters, at 4 per token). */
export const LISTING_SHARE = 0.01;
/** Claude Code's reserved namespace for skills synced from claude.ai (Coder's saved skills). */
export const SYNCED_NS = "anthropic-skills";
const reservedName = (n) => { const t = String(n || "").trim().toLowerCase(); return t === SYNCED_NS || t.startsWith(SYNCED_NS + ":"); };
/** Claude Code: "the combined description and when_to_use text is truncated at 1,536 characters in the skill listing". */
export const SKILL_DESC_MAX = 1536;
/** Claude Code's substitution of a !`cmd` when skill shell execution is off. */
export const SHELL_OFF_TEXT = "[shell command execution disabled by policy]";
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** A SKILL.md's front matter and body: { meta, body }. Claude Code: YAML that doesn't parse leaves "no fields set". */
export function frontMatter(text) {
  const s = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(s);
  if (!m) return { meta: {}, body: s };
  const meta = frontmatterOf(s) || {};
  return { meta, body: s.slice(m[0].length) };
}

/** Claude Code: "Boolean fields accept yes, no, on, off, 1, and 0 in any letter case, in addition to true and false". */
export function boolOf(v, dflt) {
  if (v === true || v === false) return v;
  if (v === 1 || v === 0) return v === 1;
  const t = String(v ?? "").trim().toLowerCase();
  if (["true", "yes", "on", "1"].includes(t)) return true;
  if (["false", "no", "off", "0"].includes(t)) return false;
  return dflt;
}

/** A list field: a YAML list, or a string split on commas and spaces outside parentheses (Bash(git add *) stays whole). */
export function listOf(v, { spaces = true } = {}) {
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (v === null || v === undefined || typeof v === "object") return [];
  const s = String(v), out = [];
  let cur = "", depth = 0;
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || (spaces && /\s/.test(ch)))) { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const str = (v) => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());

/**
 * One skill from its file's text: { name, description, whenToUse, argHint, argNames, allowed, disallowed, modelName, effort,
 * fork, agent, background, paths, shell, body, dir, model, user, hooks?, asks? } or null. `command`: a .claude/commands file,
 * which takes every field "except name and paths".
 */
export function skillFrom(text, fallbackName, dir, { command = false, plugin = false } = {}) {
  const { meta, body } = frontMatter(text);
  const own = command ? "" : str(meta.name);
  // (Claude Code: outside a plugin, "a frontmatter `name`" of anthropic-skills or inside its namespace "doesn't load".)
  if (!plugin && reservedName(own)) return null;
  const name = NAME_RE.test(own) ? own : fallbackName;
  if (!/^[A-Za-z0-9][\w./:-]{0,200}$/.test(String(name || ""))) return null;
  // (No description: Claude Code "uses the first non-empty line of the markdown content".)
  const first = body.split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).find(Boolean) || "";
  const description = (str(meta.description) || first).replace(/\s+/g, " ").trim().slice(0, SKILL_DESC_MAX);
  const whenToUse = str(meta.when_to_use).replace(/\s+/g, " ").slice(0, SKILL_DESC_MAX);
  const hint = Array.isArray(meta["argument-hint"]) ? "[" + meta["argument-hint"].join(" ") + "]" : str(meta["argument-hint"]);
  const effort = str(meta.effort).toLowerCase();
  const sk = {
    name, description, ...(whenToUse ? { whenToUse } : {}), ...(hint ? { argHint: hint.slice(0, 200) } : {}),
    argNames: listOf(meta.arguments).filter((n) => /^[A-Za-z_]\w*$/.test(n)).slice(0, 20),
    allowed: listOf(meta["allowed-tools"]).slice(0, 50), disallowed: listOf(meta["disallowed-tools"]).slice(0, 50),
    modelName: str(meta.model), effort: EFFORTS.includes(effort) ? effort : "",
    fork: str(meta.context).toLowerCase() === "fork", agent: str(meta.agent), background: boolOf(meta.background, true),
    paths: command ? [] : listOf(meta.paths, { spaces: false }).slice(0, 100), shell: str(meta.shell).toLowerCase() === "powershell" ? "powershell" : "bash",
    body: body.slice(0, SKILL_TEXT_MAX), dir, model: !boolOf(meta["disable-model-invocation"], false), user: boolOf(meta["user-invocable"], true),
  };
  // (Claude Code: when `name` sets another command, "The directory name also invokes the skill".)
  if (!command && !plugin && fallbackName && String(fallbackName).toLowerCase() !== String(name).toLowerCase() && NAME_RE.test(String(fallbackName))) sk.aliases = [String(fallbackName)];
  const hooks = skillHooksField(text);
  if (hooks) sk.hooks = hooks;
  const asks = skillAsks(meta);
  if (asks) sk.asks = asks;
  return sk;
}

/** A skill's frontmatter hooks (Claude Code's "Hooks in skills and agents"; coder-fmhooks.mjs), or null. */
function skillHooksField(text) { try { return frontmatterHooks(text); } catch { return null; } }

const list = (d) => { try { return readdirSync(d).sort(); } catch { return []; } };
const textOf = (f) => { try { const st = statSync(f); return st.isFile() && st.size <= SKILL_FILE_MAX ? readFileSync(f, "utf8") : null; } catch { return null; } };
const isDir = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };

/** The skills in one `.claude` folder's skills/ (and commands/, unless `commands` is false). */
function skillsIn(claudeDir, { commands = true, skills = true } = {}) {
  const out = [];
  const sk = join(claudeDir, "skills");
  for (const d of skills ? list(sk) : []) { if (/^synced$/i.test(d) || reservedName(d)) continue; const t = textOf(join(sk, d, "SKILL.md")); if (t !== null) { const s = skillFrom(t, d, join(sk, d)); if (s) out.push(s); } }
  if (!commands) return out;
  // (Claude Code: "File in a subdirectory of .claude/commands/: Subdirectory path relative to commands/ with each / replaced by
  // :, then the file name without extension".)
  const walk = (dir, prefix, depth) => {
    for (const f of list(dir)) {
      const full = join(dir, f);
      if (isDir(full)) { if (depth < 5 && !f.startsWith(".")) walk(full, prefix + f + ":", depth + 1); continue; }
      if (!/\.md$/i.test(f)) continue;
      const t = textOf(full);
      const base = f.replace(/\.md$/i, "");
      if (t === null || !NAME_RE.test(base) || prefix.split(":").some((p) => p && !NAME_RE.test(p))) continue;
      // (Claude Code: "a file or subfolder in .claude/commands/" named anthropic-skills doesn't load.)
      if (reservedName(prefix + base)) continue;
      const s = skillFrom(t, prefix + base, dir, { command: true });
      if (s) { s.command = true; out.push(s); }
    }
  };
  walk(join(claudeDir, "commands"), "", 0);
  return out;
}

/** The skills of the project at `root`: .claude/skills/<name>/SKILL.md, then .claude/commands (a skill's name wins). */
export function readSkills(root, { main = "" } = {}) {
  const out = [], seen = new Set();
  // (UNTRACKED SKILLS AND COMMANDS IN A WORKTREE, worktrees.md "What worktrees share with the main checkout": "when the
  // worktree checkout has no .claude/skills directory at its root ... Claude Code loads the main checkout's project skills in
  // the worktree session. In a worktree with its own .claude/skills directory, only that copy loads. The same read-through
  // covers .claude/agents and .claude/commands." `main`: the main checkout, when `root` is a worktree. 2026-12-02.)
  const r = String(root || "/");
  const m = String(main || "") || mainCheckoutOf(r);
  const from = (sub) => (m && m !== r && !isDir(join(r, ".coder", sub)) ? m : r);
  const found = from("skills") === from("commands") ? skillsIn(join(from("skills"), ".coder")) : [...skillsIn(join(from("skills"), ".coder"), { commands: false }), ...skillsIn(join(from("commands"), ".coder"), { skills: false })];
  for (const s of found) {
    if (seen.has(s.name.toLowerCase()) || out.length >= SKILLS_MAX) continue;
    seen.add(s.name.toLowerCase()); out.push(s);
  }
  return out;
}

/** The main checkout of a worktree under .claude/worktrees/ (or .coder/worktrees/), else "". */
export function mainCheckoutOf(top) {
  const t = String(top || "");
  const m = /^(\/.*?)\/\.coder\/worktrees\/[^/]/.exec(t);
  return m ? m[1] : "";
}
/** The folders a worktree reads through to the main checkout when it has none of its own (Coder's .coder ones too). */
export const READ_THROUGH_DIRS = Object.freeze([".coder/skills", ".coder/agents", ".coder/commands"]);
/** Where `sub` (one of READ_THROUGH_DIRS) is read from for the checkout at `top`: its own, else its main checkout's. */
export function readThroughRoot(top, sub, isDirFn = isDir) {
  const t = String(top || ""), m = mainCheckoutOf(t);
  if (!m || !READ_THROUGH_DIRS.includes(sub)) return t;
  return isDirFn(join(t, sub)) ? t : m;
}
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "vendor", "target", "__pycache__", ".venv", "venv"]);
/**
 * THE FOLDERS BELOW `root` THAT HOLD A .claude/skills (Claude Code's nested skills: "Skills in a .claude/skills/ directory below
 * where you started don't load at startup. They load the first time Claude reads or edits a file in that subdirectory"). A
 * bounded walk: 8 levels, 4,000 folders; never into node_modules, .git, or .claude itself (its worktrees). → relative paths.
 */
export function nestedSkillRoots(root, { maxDirs = 4000, maxDepth = 8 } = {}) {
  const base = String(root || "");
  if (!base) return [];
  const out = [];
  let seen = 0;
  const walk = (rel, depth) => {
    if (seen++ > maxDirs || depth > maxDepth) return;
    for (const f of list(rel ? join(base, rel) : base)) {
      if (SKIP_DIRS.has(f) || f === ".coder" || (f.startsWith(".") && f !== ".github")) continue;
      const r = rel ? rel + "/" + f : f;
      if (!isDir(join(base, r))) continue;
      if (isDir(join(base, r, ".coder", "skills"))) out.push(r);
      walk(r, depth + 1);
    }
  };
  walk("", 0);
  return out.slice(0, 50);
}

/**
 * THE NESTED SKILLS A TOUCHED FILE BRINGS (`rel`: the file's path in the project): each folder of `roots` that holds the file
 * and isn't `loaded` yet. Claude Code: "When a nested skill's directory name matches another skill's name, both stay
 * available": the nested one is `<subdir>:<name>`, "Its description names the directory it applies to". → { skills, roots }.
 */
export function nestedSkillsFor(root, rel, roots, loaded, have) {
  const file = String(rel || "").replace(/^\.\//, "");
  const names = new Set((Array.isArray(have) ? have : []).map((s) => s && String(s.name).toLowerCase()));
  const skills = [], now = [];
  for (const r of Array.isArray(roots) ? roots : []) {
    if (loaded && loaded.has(r) || !(file === r || file.startsWith(r + "/"))) continue;
    now.push(r);
    if (loaded) loaded.add(r);
    for (const s of skillsIn(join(String(root), r, ".coder"), { commands: false })) {
      const clash = names.has(s.name.toLowerCase());
      const sk = clash ? { ...s, name: r + ":" + s.name, description: (s.description + " (for the files in " + r + "/)").slice(0, SKILL_DESC_MAX) } : s;
      if (names.has(sk.name.toLowerCase())) continue;
      names.add(sk.name.toLowerCase());
      skills.push({ ...sk, nested: r });
    }
  }
  return { skills, roots: now };
}

/** Whether a skill with `paths` is active for a touched file (Claude Code: "Glob patterns for the files that activate this skill"). */
export function pathsMatch(skill, rel) {
  if (!skill || !Array.isArray(skill.paths) || !skill.paths.length) return false;
  let p = String(rel || "").replace(/^\.\//, "");
  // (A nested skill's patterns are relative to its own folder.)
  if (skill.nested) { if (!p.startsWith(skill.nested + "/")) return false; p = p.slice(skill.nested.length + 1); }
  try { return globAny(skill.paths, p); } catch { return false; }
}

const esc = (t) => String(t).replace(/</g, "&lt;").replace(/>/g, "&gt;");
/**
 * What Coder is told of the skills it may load: Claude Code's listing, each skill's name and description (with when_to_use,
 * capped at 1,536 characters). A skill with `paths` is listed once a file it covers was touched (`active`).
 */
export function skillsListing(skills, { budget = Infinity, descChars = SKILL_DESC_MAX } = {}) {
  const mine = (Array.isArray(skills) ? skills : []).filter((s) => s && s.model && (!(Array.isArray(s.paths) && s.paths.length) || s.active));
  if (!mine.length) return "";
  // (skillListingMaxDescChars, 2026-12-09: the cap, 1,536 unless set.)
  const cap = Number.isInteger(descChars) && descChars > 0 ? descChars : SKILL_DESC_MAX;
  const text = (s) => esc((s.description + (s.whenToUse ? " " + s.whenToUse : "")).slice(0, cap));
  const qualified = mine.some((s) => s.nested && s.name.includes(":"));
  // (Claude Code: "The listing always contains every skill name, but if you have many skills, Claude Code drops some
  // descriptions to fit the listing's character budget", "starting with the skills you invoke least": `uses`, and on a tie
  // the later-listed first.)
  // (skillOverrides "name-only": "Name only", no description. 2026-12-03.)
  const lines = mine.map((s) => (s.nameOnly ? "- " + s.name : "- " + s.name + ": " + text(s)));
  let size = lines.reduce((n, l) => n + l.length + 1, 0);
  if (size > budget) {
    const order = mine.map((_, i) => i).sort((a, b) => (Number(mine[a].uses) || 0) - (Number(mine[b].uses) || 0) || b - a);
    for (const i of order) { if (size <= budget) break; const bare = "- " + mine[i].name; size -= lines[i].length - bare.length; lines[i] = bare; }
  }
  return "The following skills are available for use with the skill tool:\n\n" + lines.join("\n")
    + (qualified ? "\n\nWhen skills share a name, invoke the one whose directory holds the files you're working on (dir:name)." : "");
}

/** Claude Code: "Indexed arguments use shell-style quoting, so wrap multi-word values in quotes to pass them as a single argument". */
export function splitArgs(a) {
  const out = [];
  let cur = "", q = "", any = false;
  for (let i = 0; i < a.length; i++) {
    const ch = a[i];
    if (q) { if (ch === q) q = ""; else if (ch === "\\" && q === '"' && i + 1 < a.length) cur += a[++i]; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; any = true; continue; }
    if (ch === "\\" && i + 1 < a.length) { cur += a[++i]; any = true; continue; }
    if (/\s/.test(ch)) { if (cur || any) out.push(cur); cur = ""; any = false; continue; }
    cur += ch;
  }
  if (cur || any) out.push(cur);
  return out;
}

/**
 * CLAUDE CODE'S SUBSTITUTIONS IN ONE PIECE OF A SKILL'S TEXT. `state.got` turns true when a placeholder received the arguments
 * (an indexed one with no argument stays as it is and doesn't count; a named one always does). A single backslash before an
 * argument token escapes it; "\\$1" keeps both backslashes and still expands. Values are inserted as literal text.
 */
function substitute(text, args, argv, names, state) {
  return String(text).replace(/(\\*)\$(ARGUMENTS\[(\d+)\]|ARGUMENTS|(\d+)|([A-Za-z_]\w*))/g, (all, bs, tok, idxA, idxN, nm) => {
    let val;
    if (tok === "ARGUMENTS") val = args;
    else if (idxA !== undefined || idxN !== undefined) { const n = Number(idxA ?? idxN); val = n < argv.length ? argv[n] : undefined; if (val === undefined) return bs.length === 1 ? "$" + tok : all; }
    else if (nm && names.includes(nm)) { const n = names.indexOf(nm); val = n < argv.length ? argv[n] : ""; }
    else return all;
    if (bs.length === 1) return "$" + tok;
    state.got = true;
    return bs + val;
  });
}
/** The listing's budget in characters for a context window of `tokens` (Claude Code's 1%, at 4 characters per token). */
export const listingBudget = (tokens) => (Number(tokens) > 0 ? Math.floor(Number(tokens) * 4 * LISTING_SHARE) : Infinity);

/**
 * ${CLAUDE_SKILL_DIR}, ${CLAUDE_SESSION_ID}, ${CLAUDE_EFFORT} and ${CLAUDE_PROJECT_DIR} (not touched by a backslash); in a plugin
 * skill also ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PLUGIN_DATA} (Claude Code: "Substituted only in plugin skills": `pluginRoot` and
 * `pluginData` are given only for one).
 */
export function claudeVars(text, vars = {}) {
  const v = { CLAUDE_SKILL_DIR: vars.skillDir, CLAUDE_SESSION_ID: vars.sessionId, CLAUDE_EFFORT: vars.effort, CLAUDE_PROJECT_DIR: vars.projectDir, CLAUDE_PLUGIN_ROOT: vars.pluginRoot, CLAUDE_PLUGIN_DATA: vars.pluginData };
  return String(text).replace(/\$\{(CLAUDE_SKILL_DIR|CLAUDE_SESSION_ID|CLAUDE_EFFORT|CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA)\}/g, (all, k) => (v[k] === undefined || v[k] === null ? all : String(v[k])));
}

/**
 * A SKILL'S BODY IN PIECES: plain text, and its dynamic-context commands (Claude Code: "The inline form is only recognized when
 * ! appears at the start of a line or immediately after whitespace"; "For multi-line commands, use a fenced code block opened
 * with ```!"). Found in the original file once, so a value inserted later can't add a command.
 */
export function bodyPieces(body) {
  const out = [];
  const s = String(body || "");
  const fence = /^```![ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;
  let at = 0, m;
  const inline = (t) => {
    const re = /(^|[ \t\n])!`([^`\n]+)`/g;
    let k = 0, x;
    while ((x = re.exec(t))) {
      const start = x.index + x[1].length;
      out.push({ text: t.slice(k, start) });
      out.push({ cmd: x[2], raw: "!`" + x[2] + "`" });
      k = start + x[0].length - x[1].length;
    }
    out.push({ text: t.slice(k) });
  };
  while ((m = fence.exec(s))) { inline(s.slice(at, m.index)); out.push({ cmd: m[1], raw: m[0], block: true }); at = m.index + m[0].length; }
  inline(s.slice(at));
  return out.filter((p) => p.cmd !== undefined || p.text);
}
/** Whether a skill's body has dynamic-context commands. */
export const hasShell = (skill) => bodyPieces(skill && skill.body).some((p) => p.cmd !== undefined);

// (A saved or plugin skill with no folder on the machine, whose dir is "(saved: no folder)", is named with none: a helper had
// read "(saved: no folder)/…" as if it were a folder, and its step line said "a read failed". Live retest, 2026-11-28.)
export const NO_FOLDER_SKILL = "This skill has no folder of its own: its whole text is below, with no files beside it to read.";
const head = (skill) => (typeof skill.dir === "string" && skill.dir.startsWith("/") ? "Base directory for this skill: " + skill.dir : NO_FOLDER_SKILL) + "\n\n";
function prepared(skill, args, vars) {
  const a = String(args || "").trim();
  const argv = splitArgs(a);
  const names = Array.isArray(skill.argNames) ? skill.argNames : [];
  const state = { got: false };
  const v = { skillDir: skill.dir, ...vars };
  const pieces = bodyPieces(skill.body).map((p) => (p.cmd !== undefined ? { ...p, cmd: claudeVars(substitute(p.cmd, a, argv, names, state), v) } : { text: claudeVars(substitute(p.text, a, argv, names, state), v) }));
  return { pieces, tail: a && !state.got ? "\n\nARGUMENTS: " + a : "" };
}

/** A skill's whole text as it is loaded, with its arguments and variables (its !`cmd` commands left as they are). */
export function skillLoaded(skill, args = "", vars = {}) {
  const { pieces, tail } = prepared(skill, args, vars);
  return head(skill) + (pieces.map((p) => (p.cmd !== undefined ? p.raw : p.text)).join("") + tail).trim();
}

/**
 * A SKILL'S TEXT WITH ITS DYNAMIC CONTEXT RUN (Claude Code's "Inject dynamic context"): each command through `run(cmd)` →
 * { output } | { error } (the caller checks its permission and runs it as Claude's Bash does), or SHELL_OFF_TEXT when `off`
 * (disableSkillShellExecution). A failed command aborts the whole invocation. → { text } | { error }.
 */
export async function renderSkill(skill, args = "", { vars = {}, run = null, off = false } = {}) {
  const { pieces, tail } = prepared(skill, args, vars);
  let out = "";
  for (const p of pieces) {
    if (p.cmd === undefined) { out += p.text; continue; }
    if (off || typeof run !== "function") { out += off ? SHELL_OFF_TEXT : p.raw; continue; }
    let r;
    try { r = await run(p.cmd, p); } catch (e) { r = { error: "Shell command failed for pattern \"" + p.raw + "\": " + String((e && e.message) || e) }; }
    if (!r || r.error !== undefined) return { error: String((r && r.error) || "Shell command failed for pattern \"" + p.raw + "\"") };
    out += String(r.output ?? "").replace(/\n+$/, "");
  }
  return { text: head(skill) + (out + tail).trim() };
}

/** Claude Code's carveout: exit code 1 from search and comparison commands is a normal result. */
export function exitOk(cmd, code) {
  if (code === 0) return true;
  if (code !== 1) return false;
  const first = String(cmd || "").trim().split(/\s*(?:\|\||&&|;|\|)\s*/).pop().trim();
  return /^(?:grep|egrep|fgrep|rg|ag|diff|cmp|comm|test|\[|find|git\s+(?:diff|grep))\b/.test(first);
}

/** The skill called `name`: by its own name first, then by another it answers to (its folder's, a saved one's full name). */
export function skillNamed(skills, name, ok = () => true) {
  const n = String(name || "").toLowerCase();
  const list = (Array.isArray(skills) ? skills : []).filter((s) => s && typeof s.name === "string" && ok(s));
  return list.find((s) => s.name.toLowerCase() === n) || list.find((s) => Array.isArray(s.aliases) && s.aliases.some((a) => String(a).toLowerCase() === n)) || null;
}
/** Claude Code: "Claude Code expands the first skill plus up to five more stacked after it." */
export const STACK_MORE_MAX = 5;
const SLASH_RE = /^\/([A-Za-z0-9][\w./-]{0,200}(?::[A-Za-z0-9][\w-]{0,63})*)(?:\s+([\s\S]*))?$/;
/**
 * The owner's "/name args" when name is a skill they may run: { skill, args, more } or null. Stacked skills (Claude Code:
 * "typing /write-tests /fix-issue 123 loads both skills and passes the trailing text 123 as $ARGUMENTS to each of them"):
 * `more`, up to five, ending at the first token that isn't an inline user-invocable skill (a forked one ends it, and stays
 * in the arguments).
 */
export function slashSkill(text, skills, only = null) {
  const m = SLASH_RE.exec(String(text || "").trim());
  if (!m) return null;
  // (A skill set "off" in skillOverrides is found too, so its /name answers why it did not run.)
  const mayRun = typeof only === "function" ? only : (s) => !!s.user || s.override === "off";
  const skill = skillNamed(skills, m[1], mayRun);
  if (!skill) return null;
  let rest = String(m[2] || "").trim();
  const more = [];
  while (!skill.fork && more.length < STACK_MORE_MAX) {
    const n = SLASH_RE.exec(rest);
    const next = n ? skillNamed(skills, n[1], mayRun) : null;
    if (!next || next.fork || next === skill || more.includes(next)) break;
    more.push(next);
    rest = String(n[2] || "").trim();
  }
  return { skill, args: rest, more };
}
/**
 * A SCHEDULED FIRE'S /skill (2026-12-07; the reference app's scheduled-tasks docs: "You can also pass a skill as the prompt,
 * for example `/loop 20m /review-pr 1234`, to re-run that skill each iteration. A scheduled fire only runs skills that Claude
 * is allowed to invoke on its own. The following reach Claude as plain text instead of executing": built-in commands, skills
 * marked `disable-model-invocation: true`, skills withheld by `skillOverrides` or a `Skill` deny rule, MCP prompts). The
 * prompt under the run's header line (coder-schedule.mjs cronRunText), read as a /name only for a skill Coder may load
 * itself; else null. (A deny rule is checked where it runs, as for a typed one.)
 */
export const SCHEDULED_HEAD_RE = /^\((?:Scheduled task [^\s,]+, [^\n]*\.\)|Self-paced \/loop wake-up: [^\n]*\))\n\n/;
export function scheduledSlash(text, skills) {
  const t = String(text || "");
  if (!SCHEDULED_HEAD_RE.test(t)) return null;
  return slashSkill(t.replace(SCHEDULED_HEAD_RE, ""), skills, (s) => s.model === true && s.override !== "off" && !s.mcp);
}
/**
 * The skills the owner's message names as a separate word, "/name" with no punctuation attached (Claude Code: after plain
 * text, "The name counts as your permission for that message"): their names, lowercased.
 */
export function skillsMentioned(text, skills) {
  const out = new Set();
  const re = /(^|\s)\/([A-Za-z0-9][\w./-]{0,200}(?::[A-Za-z0-9][\w-]{0,63})*)(?=\s|$)/g;
  const t = String(text || "");
  let x;
  while ((x = re.exec(t))) { const sk = skillNamed(skills, x[2]); if (sk) out.add(sk.name.toLowerCase()); }
  return out;
}

/** Claude Code: a re-invoked skill whose rendered content is the same as the copy in context gets "a short note". */
export const alreadyLoaded = (name) => "The skill " + name + " is already loaded: its instructions, exactly as they would load now, are earlier in this conversation. Follow them from there.";
/** Whether `convo` already holds this skill's text exactly as just rendered (from the skill tool, a /name, or re-attached). */
export function skillInContext(convo, name, text) {
  const n = String(name), t = String(text);
  return (Array.isArray(convo) ? convo : []).some((m) => m && typeof m.content === "string" && (m.content === "Launching skill: " + n + "\n\n" + t || m.content === "<command-name>/" + n + "</command-name>\n" + t || (m.skillLoad === n && m.skillText === t)));
}

/**
 * WHAT MAKES USING A SKILL ASK: its frontmatter hooks (Claude Code's tools reference, Skill: a skill that sets hooks "can bring
 * a permission prompt"). Not allowed-tools (Claude Code: it pre-approves tools for the turn, "even in a -p run in a folder
 * you've never trusted") and not disallowed-tools (it only narrows). 2026-11-28.
 */
export function skillAsks(meta) {
  const m = meta && typeof meta === "object" ? meta : {};
  // (Tools audit 2026-11-29, two checks of the docs: the tools reference's Skill row "Can prompt for skills that set
  // `allowed-tools`, `disallowed-tools`, or `hooks`"; skills.md: "A skill can grant itself broad tool access, so review the
  // allowed-tools". allowed-tools still pre-approves its tools once loaded.)
  const has = (k) => Object.prototype.hasOwnProperty.call(m, k);
  return ["hooks", "allowed-tools", "disallowed-tools"].filter(has).join(", ");
}

/** A skill's allowed-tools as permission rules for its turn, ${CLAUDE_SKILL_DIR} and ${CLAUDE_PROJECT_DIR} filled in. */
export function skillGrant(skill, vars = {}) {
  return (Array.isArray(skill && skill.allowed) ? skill.allowed : []).map((r) => claudeVars(r, { skillDir: skill.dir, ...vars }));
}
/** A skill's disallowed-tools as whole tools (an entry with a specifier still removes the whole tool). */
export function skillDenied(skill) {
  return [...new Set((Array.isArray(skill && skill.disallowed) ? skill.disallowed : []).map((r) => String(r).replace(/\(.*\)$/, "").trim()).filter(Boolean))];
}

/** Claude Code's Skill(name) rules: the rule of `kind` that names this skill (bare Skill is the whole tool's), or "". */
export function skillRule(rules, kind, name, parse) {
  // (Claude Code: a deny rule naming an unqualified name also blocks "A nested skill listed as apps/web:deploy".)
  const bare = kind === "deny" && String(name).includes(":") ? String(name).replace(/^.*:/, "") : "";
  for (const r of Array.isArray(rules && rules[kind]) ? rules[kind] : []) {
    const x = parse(r);
    if (!x || x.tool !== "Skill" || x.spec === null) continue;
    const spec = x.spec.replace(/:\*$/, "*").replace(/^skill:/, "");
    for (const n of bare ? [name, bare] : [name]) if (spec === n || (spec.endsWith("*") && n.startsWith(spec.slice(0, -1).trimEnd()))) return r;
  }
  return "";
}

/** The skill tool's definition, as Grok is given it. */
export const SKILL_TOOL = Object.freeze({
  type: "function",
  function: {
    name: "skill",
    description: "Load a skill's full instructions into the conversation. The skills this repository has are listed in a note from Coder's app. When the owner's task matches a skill's description, call this with its name before doing the task, then follow what it says. When the owner types /<skill-name>, the skill is already loaded for you. A skill whose frontmatter sets context: fork runs in a subagent instead, and its result comes back to you.",
    parameters: { type: "object", properties: { skill: { type: "string", description: "The skill's name, as listed" }, args: { type: "string", description: "Optional arguments for the skill" } }, required: ["skill"] },
  },
});

/** THE SKILLS PAGE'S LIST (2026-12-05, the Skills page redone like Connectors): each skill the owner can run, with where it
 * comes from (builtin, saved, plugin, connector or the folder's own), its file relative to the folder, its argument hint and the
 * start of its text (read-only on the page; cut at 1,500 characters so the chat's record stays small). */
// (PERSONAL SKILLS, 2026-12-06: the person's own ~/.claude/skills and ~/.claude/commands, marked source "personal" by
// server.mjs's withHomeSkills, are "personal" here with their file from ~ (`home`), not the folder's; "saved" stays the
// skills saved in the Coder account through the Skills page's Add.)
/** A skill file's text without its leading --- frontmatter --- block (and the blank lines after it). */
export const withoutFrontMatter = (t) => String(t || "").replace(/^﻿?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").replace(/^(?:[ \t]*\r?\n)+/, "");
export function skillEventList(list, root, clean = (t) => String(t || ""), { home = "" } = {}) {
  const base = String(root || "").replace(/\/+$/, "");
  const hm = String(home || "").replace(/\/+$/, "");
  const rel = (d) => { const t = String(d || ""); return base && t.startsWith(base + "/") ? t.slice(base.length + 1) : hm && t.startsWith(hm + "/") ? "~/" + t.slice(hm.length + 1) : t; };
  return (Array.isArray(list) ? list : []).filter((x) => x && x.user).map((x) => {
    const src = String(x.source || "");
    const kind = x.builtin ? "builtin" : src === "saved" ? "saved" : src === "personal" ? "personal" : src.startsWith("plugin") || x.plugin ? "plugin" : src.startsWith("connector") ? "connector" : "folder";
    // (A plugin's skill keeps its whole file as its body: its frontmatter is left out here, as a folder's is. 2026-12-06.)
    const body = kind === "folder" || kind === "personal" || kind === "plugin" ? (kind === "plugin" ? withoutFrontMatter(x.body) : String(x.body || "")) : ""; // (Coder's own skills: their text stays on the machine.)
    // (An account plugin's skill has no folder on this computer: "(plugin x: no folder)", so no file is named.)
    const file = x.builtin || kind === "saved" || kind === "connector" || String(x.dir || "").startsWith("(") ? "" : rel(x.dir) ? rel(x.dir).replace(/\/$/, "") + (x.command ? "/" + String(x.name).split(":").pop() + ".md" : /\.md$/i.test(String(x.dir)) ? "" : "/SKILL.md") : "";
    return { name: x.name, description: clean(x.description).slice(0, 200), ...(x.argHint ? { hint: clean(x.argHint).slice(0, 100) } : {}), source: kind, ...(kind === "plugin" && src ? { plugin: src.replace(/^plugin\s*/, "").slice(0, 60) } : {}), ...(file ? { file: clean(file).slice(0, 300) } : {}), ...(body ? { text: clean(body.slice(0, 1500)), ...(body.length > 1500 ? { cut: true } : {}) } : {}) };
  });
}
