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
import { readdirSync, readFileSync, statSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { frontmatterOf, frontmatterHooks } from "./coder-yaml.mjs";
import { globAny } from "./coder-globs.mjs";
import { drivePathSlashed, isFullPath, relInside } from "./coder-winpath.mjs";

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
/** The reference's limits on a skill's argument names: "only the first 64 names, each up to 64 characters". */
export const ARG_NAMES_MAX = 64;
export const ARG_NAME_CHARS = 64;
/** A frontmatter key in kebab-case, snake_case or camelCase (the reference's changelog: these "keys now accept" all three). */
export function metaKey(meta, kebab) {
  const m = meta && typeof meta === "object" ? meta : {};
  const snake = kebab.replace(/-/g, "_"), camel = kebab.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  for (const k of [kebab, snake, camel]) if (Object.prototype.hasOwnProperty.call(m, k)) return m[k];
  return undefined;
}
/** A note of something wrong with a skill file, for the owner (Skills page, /status, the chat's first message). */
const issue = (issues, x) => { if (Array.isArray(issues) && issues.length < 200) issues.push(x); };
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** A SKILL.md's front matter and body: { meta, body }. Claude Code: YAML that doesn't parse leaves "no fields set". */
export function frontMatter(text) {
  const s = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(s);
  if (!m) return { meta: {}, body: s };
  const got = frontmatterOf(s);
  const meta = got || {};
  return { meta, body: s.slice(m[0].length), ...(got ? {} : { badYaml: true }) };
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
export function skillFrom(text, fallbackName, dir, { command = false, plugin = false, issues = null, file = "" } = {}) {
  const { meta, body, badYaml } = frontMatter(text);
  const where = file || (dir ? String(dir) + (command ? "" : "/SKILL.md") : String(fallbackName || ""));
  if (badYaml) issue(issues, { kind: "broken", file: where, why: "its frontmatter is not valid YAML, so none of its fields are set" });
  const own = command ? "" : str(meta.name);
  // (Claude Code: outside a plugin, "a frontmatter `name`" of anthropic-skills or inside its namespace "doesn't load".)
  if (!plugin && reservedName(own)) return null;
  // (A frontmatter name with a character the reference refuses: the folder's name is used, and the owner is told. 2026-12-09.)
  if (own && !nameOk(own)) issue(issues, { kind: "name", file: where, name: own, why: nameRefusal(own) || "it is not a name Coder can use" });
  const name = own && nameOk(own) ? own : fallbackName;
  if (!nameOk(String(name || "").replace(/:/g, "")) && !/^[A-Za-z0-9][\w./:-]{0,200}$/.test(String(name || ""))) return null;
  // (No description: Claude Code "uses the first non-empty line of the markdown content".)
  const first = body.split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).find(Boolean) || "";
  const description0 = (str(meta.description) || first).replace(/\s+/g, " ").trim();
  const whenToUse0 = str(meta.when_to_use).replace(/\s+/g, " ");
  // (The reference: "added a startup warning when descriptions are truncated" at 1,536 characters. 2026-12-09.)
  const full = description0.length + (whenToUse0 ? whenToUse0.length + 1 : 0);
  if (full > SKILL_DESC_MAX) issue(issues, { kind: "cut", file: where, name, chars: full });
  const description = description0.slice(0, SKILL_DESC_MAX), whenToUse = whenToUse0.slice(0, SKILL_DESC_MAX);
  const hint = Array.isArray(meta["argument-hint"]) ? "[" + meta["argument-hint"].join(" ") + "]" : str(meta["argument-hint"]);
  const effort = str(meta.effort).toLowerCase();
  const sk = {
    name, description, ...(whenToUse ? { whenToUse } : {}), ...(hint ? { argHint: hint.slice(0, 200) } : {}),
    argNames: listOf(meta.arguments).filter((n) => /^[A-Za-z_]\w*$/.test(n) && n.length <= ARG_NAME_CHARS).slice(0, ARG_NAMES_MAX),
    allowed: listOf(meta["allowed-tools"]).slice(0, 1000), disallowed: listOf(meta["disallowed-tools"]).slice(0, 1000),
    modelName: str(meta.model), effort: EFFORTS.includes(effort) ? effort : "",
    fork: str(meta.context).toLowerCase() === "fork", agent: str(meta.agent), background: boolOf(meta.background, true),
    paths: command ? [] : listOf(meta.paths, { spaces: false }).slice(0, 100), shell: str(meta.shell).toLowerCase() === "powershell" ? "powershell" : "bash",
    body: body.slice(0, SKILL_TEXT_MAX), dir, model: !boolOf(meta["disable-model-invocation"], false), user: boolOf(meta["user-invocable"], true),
  };
  // (Claude Code: when `name` sets another command, "The directory name also invokes the skill".)
  if (!command && !plugin && fallbackName && String(fallbackName).toLowerCase() !== String(name).toLowerCase() && nameOk(String(fallbackName))) sk.aliases = [String(fallbackName)];
  // (display-name, default-enabled, fallback and metadata, in kebab-case, snake_case or camelCase: the reference's changelog.)
  const dn = str(metaKey(meta, "display-name"));
  if (dn && !nameRefusal(dn)) sk.displayName = dn.slice(0, 100);
  const de = metaKey(meta, "default-enabled");
  if (de !== undefined && boolOf(de, true) === false) sk.defaultEnabled = false;
  const fb = str(metaKey(meta, "fallback"));
  if (fb) sk.fallback = fb.slice(0, 200);
  const md = meta.metadata;
  if (md && typeof md === "object" && !Array.isArray(md)) sk.metadata = Object.fromEntries(Object.entries(md).slice(0, 50).map(([k, v]) => [k.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/_/g, "-").toLowerCase(), v]));
  const hooks = skillHooksField(text);
  if (hooks) sk.hooks = hooks;
  const asks = skillAsks(meta);
  if (asks) sk.asks = asks;
  return sk;
}

/** A skill's frontmatter hooks (Claude Code's "Hooks in skills and agents"; coder-fmhooks.mjs), or null. */
function skillHooksField(text) { try { return frontmatterHooks(text); } catch { return null; } }

const list = (d) => { try { return readdirSync(d).sort(); } catch { return []; } };
// (UTF-16 as well, as Windows' own editors and PowerShell save a file, and no text at all is said, as with CODER.md and output styles,
// coder-ownfiles.mjs: such a skill was in the list with odd characters for its description and its instructions. 2026-12-31.)
const wordsOf = (b) => { const le = b[0] === 0xff && b[1] === 0xfe, be = b[0] === 0xfe && b[1] === 0xff, t = le ? b.subarray(2).toString("utf16le") : be ? Buffer.from(b.subarray(2, b.length - (b.length % 2))).swap16().toString("utf16le") : b.toString("utf8"); return t.slice(0, 8000).includes("\0") ? null : t; };
const textOf = (f) => { try { const st = statSync(f); return st.isFile() && st.size <= SKILL_FILE_MAX ? wordsOf(readFileSync(f)) : null; } catch { return null; } };
const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
const isDir = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };

const realOf = (f) => { try { return realpathSync(f); } catch { return f; } };
const tooBig = (f) => { try { const st = statSync(f); return st.isFile() && st.size > SKILL_FILE_MAX; } catch { return false; } };
/** The skills in one `.claude` folder's skills/ (and commands/, unless `commands` is false). */
function skillsIn(claudeDir, { commands = true, skills = true, issues = null, targets = null } = {}) {
  const out = [];
  const sk = join(claudeDir, "skills");
  // (Symlinked folders: the reference "reads SKILL.md from the target and loads the skill once even if several locations point
  // at the same target". `targets`: the real folders loaded so far. 2026-12-09.)
  const seenT = targets instanceof Set ? targets : new Set();
  for (const d of skills ? list(sk) : []) {
    if (/^synced$/i.test(d) || reservedName(d)) continue;
    const f = join(sk, d, "SKILL.md");
    if (!isDir(join(sk, d))) continue;
    if (!nameOk(d)) { if (textOf(f) !== null) issue(issues, { kind: "name", file: f, name: d, why: nameRefusal(d) || "it is not a name Coder can use" }); continue; }
    if (tooBig(f)) { issue(issues, { kind: "broken", file: f, why: "it is over " + SKILL_FILE_MAX / 1024 + " KB" }); continue; }
    const t = textOf(f);
    if (t === null) { if (isFile(f)) issue(issues, { kind: "broken", file: f, why: "it can't be read as text" }); continue; }
    const real = realOf(join(sk, d));
    if (seenT.has(real)) continue;
    seenT.add(real);
    const s = skillFrom(t, d, join(sk, d), { issues, file: f });
    if (s) { s.file = f; out.push(s); }
  }
  if (!commands) return out;
  // (Claude Code: "File in a subdirectory of .claude/commands/: Subdirectory path relative to commands/ with each / replaced by
  // :, then the file name without extension".)
  const walk = (dir, prefix, depth) => {
    for (const f of list(dir)) {
      const full = join(dir, f);
      if (isDir(full)) { if (depth < 5 && !f.startsWith(".")) walk(full, prefix + f + ":", depth + 1); continue; }
      if (!/\.md$/i.test(f)) continue;
      const base = f.replace(/\.md$/i, "");
      if (tooBig(full)) { issue(issues, { kind: "broken", file: full, why: "it is over " + SKILL_FILE_MAX / 1024 + " KB" }); continue; }
      const t = textOf(full);
      if (t === null) { if (isFile(full)) issue(issues, { kind: "broken", file: full, why: "it can't be read as text" }); continue; }
      const bad = [base, ...prefix.split(":").filter(Boolean)].find((p) => !nameOk(p) || p.includes(":"));
      if (bad !== undefined) { issue(issues, { kind: "name", file: full, name: bad, why: nameRefusal(bad) || "it is not a name Coder can use" }); continue; }
      // (Claude Code: "a file or subfolder in .claude/commands/" named anthropic-skills doesn't load.)
      if (reservedName(prefix + base)) continue;
      const s = skillFrom(t, prefix + base, dir, { command: true, issues, file: full });
      if (s) { s.command = true; s.file = full; out.push(s); }
    }
  };
  walk(join(claudeDir, "commands"), "", 0);
  return out;
}

/** The skills of the project at `root`: .claude/skills/<name>/SKILL.md, then .claude/commands (a skill's name wins). */
export function readSkills(root, { main = "", issues = null } = {}) {
  const out = [], seen = new Set();
  // (UNTRACKED SKILLS AND COMMANDS IN A WORKTREE, worktrees.md "What worktrees share with the main checkout": "when the
  // worktree checkout has no .claude/skills directory at its root ... Claude Code loads the main checkout's project skills in
  // the worktree session. In a worktree with its own .claude/skills directory, only that copy loads. The same read-through
  // covers .claude/agents and .claude/commands." `main`: the main checkout, when `root` is a worktree. 2026-12-02.)
  const r = String(root || "/");
  const m = String(main || "") || mainCheckoutOf(r);
  const from = (sub) => (m && m !== r && !isDir(join(r, ".coder", sub)) ? m : r);
  const found = from("skills") === from("commands") ? skillsIn(join(from("skills"), ".coder"), { issues }) : [...skillsIn(join(from("skills"), ".coder"), { commands: false, issues }), ...skillsIn(join(from("commands"), ".coder"), { skills: false, issues })];
  const firstOf = new Map();
  for (const s of found) {
    // (Two files with the same name: the first wins, as before, and the owner is told both files, the reference's "warning
    // that names the folders". 2026-12-09.)
    if (seen.has(s.name.toLowerCase())) { issue(issues, { kind: "duplicate", name: s.name, files: [firstOf.get(s.name.toLowerCase()) || "", s.file || s.dir || ""] }); continue; }
    if (out.length >= SKILLS_MAX) continue;
    seen.add(s.name.toLowerCase()); firstOf.set(s.name.toLowerCase(), s.file || s.dir || ""); out.push(s);
  }
  return out;
}

/** The main checkout of a worktree under .claude/worktrees/ (or .coder/worktrees/), else "". */
export function mainCheckoutOf(top) {
  const t = String(top || "");
  // (A Windows checkout too, C:\proj\.coder\worktrees\x. PSW1, 2026-12-22.)
  const m = /^((?:\/|[A-Za-z]:[\\/]|\\\\).*?)[\\/]\.coder[\\/]worktrees[\\/][^\\/]/.exec(t);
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
/**
 * THE FOLDERS WHOSE SKILLS A CHAT AT `root` HAS (PS8, 2026-12-22; the reference's skills docs: project skills load "from
 * `.claude/skills/` in the directory where you start it and in every parent directory up to the repository root"; in a
 * worktree "only up to the worktree root"): `root` first, then each folder above it up to the one that holds .git. Outside a
 * repository, `root` alone.
 */
export function skillRootsOf(root) {
  const own = String(root || "/"), out = [];
  for (let d = own, n = 0; n < 100; n++) {
    out.push(d);
    let git = false;
    try { statSync(join(d, ".git")); git = true; } catch { /* not the top */ }
    if (git) return out;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return [own];
}
/**
 * A CHAT'S PROJECT SKILLS (PS8): its folder's, those of the folders above it (the nearest wins a shared name), then those of
 * the folders added to the chat (`added`, in the order they were added). The reference, "Run a same-named skill from an added
 * directory": an added folder's skill whose name is taken runs as "<folder's name>:<skill>", the parent folder's name in front
 * when two added folders share one; "When the added directory and your project both define a command with the same name,
 * Claude Code runs your project's command". `taken`: names used already (the person's own skills'), so a clash is named so too.
 */
export function readChatSkills(root, { added = [], taken = [], issues = null } = {}) {
  const roots = skillRootsOf(root), out = [];
  const names = new Set(), have = (s) => [s.name, ...(Array.isArray(s.aliases) ? s.aliases : [])].map((x) => String(x).toLowerCase());
  for (const [k, r] of roots.entries()) for (const s of readSkills(r, { issues })) {
    if (k && names.has(s.name.toLowerCase())) continue;
    for (const n of have(s)) names.add(n);
    out.push(s);
  }
  for (const t of Array.isArray(taken) ? taken : []) names.add(String(t).toLowerCase());
  const bases = [];
  for (const d of (Array.isArray(added) ? added : []).filter((x) => typeof x === "string" && x && !roots.includes(x)).slice(0, 50)) {
    const b = basename(d), prefix = bases.includes(b.toLowerCase()) ? basename(dirname(d)) + "/" + b : b;
    bases.push(b.toLowerCase());
    for (const s of skillsIn(join(d, ".coder"), { issues })) {
      const clash = names.has(s.name.toLowerCase());
      if (clash && (s.command || names.has((prefix + ":" + s.name).toLowerCase()))) continue;
      const sk = clash ? { ...s, name: prefix + ":" + s.name, description: (s.description + " (from the added folder " + prefix + ")").slice(0, SKILL_DESC_MAX), aliases: [] } : s;
      for (const n of have(sk)) names.add(n);
      out.push(sk);
    }
  }
  return out.slice(0, SKILLS_MAX);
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
  // (The reference's changelog: "nested skill discovery could load skills from gitignored directories like node_modules":
  // folders the project's .gitignore files ignore are not walked. 2026-12-09.)
  const ignores = [];
  const walk = (rel, depth) => {
    if (seen++ > maxDirs || depth > maxDepth) return;
    const here = rel ? join(base, rel) : base;
    const gi = textOf(join(here, ".gitignore"));
    if (gi !== null) ignores.push({ at: rel, pats: gitignorePatterns(gi) });
    for (const f of list(here)) {
      if (SKIP_DIRS.has(f) || f === ".coder" || (f.startsWith(".") && f !== ".github")) continue;
      const r = rel ? rel + "/" + f : f;
      if (!isDir(join(base, r))) continue;
      if (gitIgnored(ignores, r)) continue;
      if (isDir(join(base, r, ".coder", "skills"))) out.push(r);
      walk(r, depth + 1);
    }
  };
  walk("", 0);
  return out.slice(0, 50);
}
/** A .gitignore's folder patterns: { neg, anchored, pat } for each line that isn't blank or a comment. */
export function gitignorePatterns(text) {
  const out = [];
  for (const raw of String(text || "").split(/\r?\n/).slice(0, 2000)) {
    let l = raw.replace(/\s+$/, "");
    if (!l || l.startsWith("#")) continue;
    const neg = l.startsWith("!");
    if (neg) l = l.slice(1);
    l = l.replace(/\/+$/, "");
    if (!l) continue;
    const anchored = l.startsWith("/") || l.replace(/^\//, "").includes("/");
    out.push({ neg, anchored, pat: l.replace(/^\//, "") });
  }
  return out;
}
const giRegex = (pat) => new RegExp("^" + String(pat).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, ".*") + "$");
/** Whether the folder `rel` (from the project's top) is ignored by the .gitignore files read on the way to it. */
export function gitIgnored(sets, rel) {
  let ignored = false;
  for (const { at, pats } of Array.isArray(sets) ? sets : []) {
    if (at && !(rel === at || rel.startsWith(at + "/"))) continue;
    const sub = at ? rel.slice(at.length + 1) : rel;
    if (!sub) continue;
    const parts = sub.split("/");
    for (const p of pats) {
      let hit = false;
      const re = giRegex(p.pat);
      if (p.anchored) { for (let i = 1; i <= parts.length && !hit; i++) hit = re.test(parts.slice(0, i).join("/")); }
      else hit = parts.some((x) => re.test(x));
      if (hit) ignored = !p.neg;
    }
  }
  return ignored;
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
      // (There already, from a folder inside the project that was added to the chat.)
      if ((Array.isArray(have) ? have : []).some((x) => x && x.file && x.file === s.file)) continue;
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
  // (A SKILL WHOSE FOLDER HAS ANOTHER NAME shows both, "name (folder)": either one loads it. PS20, 2026-12-22.)
  const label = (s) => { const also = (Array.isArray(s.aliases) ? s.aliases : []).filter((a) => !String(a).includes(":")); return "- " + s.name + (also.length ? " (" + also.join(", ") + ")" : ""); };
  const lines = mine.map((s) => (s.nameOnly ? label(s) : label(s) + ": " + text(s)));
  let size = lines.reduce((n, l) => n + l.length + 1, 0);
  if (size > budget) {
    const order = mine.map((_, i) => i).sort((a, b) => (Number(mine[a].uses) || 0) - (Number(mine[b].uses) || 0) || b - a);
    for (const i of order) { if (size <= budget) break; const bare = label(mine[i]); size -= lines[i].length - bare.length; lines[i] = bare; }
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
 * (PS10, 2026-12-22, the reference's changelog: "Fixed prices such as `$20` in skills and commands being overwritten by
 * arguments; `$N` is now one digit, so use `$ARGUMENTS[10]` for later ones"; "a `$N` written after one or two capitals, such as
 * `ID$1`, to stay as written".)
 */
function substitute(text, args, argv, names, state) {
  return String(text).replace(/(\\*)\$(ARGUMENTS\[(\d+)\]|ARGUMENTS|(\d+)|([A-Za-z_]\w*))/g, (all, bs, tok, idxA, idxN, nm, at, whole) => {
    let val;
    if (idxN !== undefined && (idxN.length > 1 || (!bs && /(?:^|[^A-Za-z0-9_])[A-Z]{1,2}$/.test(whole.slice(Math.max(0, at - 3), at))))) return all;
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
export const listingBudget = (tokens) => (Number(tokens) > 0 ? Math.floor(Number(tokens) * 4 * LISTING_SHARE) : 8000);

/**
 * ${CLAUDE_SKILL_DIR}, ${CLAUDE_SESSION_ID}, ${CLAUDE_EFFORT} and ${CLAUDE_PROJECT_DIR} (not touched by a backslash); in a plugin
 * skill also ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PLUGIN_DATA} (Claude Code: "Substituted only in plugin skills": `pluginRoot` and
 * `pluginData` are given only for one). Coder's own ${CODER_TRANSCRIPT_PATH}, the chat's transcript file, only in a built-in
 * skill (`transcriptPath` is given only for one: /debug, live fix 1215).
 */
export function claudeVars(text, vars = {}) {
  const v = { CLAUDE_SKILL_DIR: vars.skillDir, CLAUDE_SESSION_ID: vars.sessionId, CLAUDE_EFFORT: vars.effort, CLAUDE_PROJECT_DIR: vars.projectDir, CLAUDE_PLUGIN_ROOT: vars.pluginRoot, CLAUDE_PLUGIN_DATA: vars.pluginData, CODER_TRANSCRIPT_PATH: vars.transcriptPath };
  return String(text).replace(/\$\{(CLAUDE_SKILL_DIR|CLAUDE_SESSION_ID|CLAUDE_EFFORT|CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CODER_TRANSCRIPT_PATH)\}/g, (all, k) => (v[k] === undefined || v[k] === null ? all : drivePathSlashed(String(v[k]))));
}

/**
 * A SKILL'S BODY IN PIECES: plain text, and its dynamic-context commands (Claude Code: "The inline form is only recognized when
 * ! appears at the start of a line or immediately after whitespace"; "For multi-line commands, use a fenced code block opened
 * with ```!"). Found in the original file once, so a value inserted later can't add a command.
 */
export function bodyPieces(body) {
  const out = [];
  const s = String(body || "");
  const fence = /^```![ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\r?$/gm;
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
  while ((m = fence.exec(s))) { inline(s.slice(at, m.index)); out.push({ cmd: m[1].replace(/\r\n/g, "\n"), raw: m[0], block: true }); at = m.index + m[0].length; }
  inline(s.slice(at));
  return out.filter((p) => p.cmd !== undefined || p.text);
}
/**
 * WHERE A ! COMMAND HOLDS A RAW CONTROL CHARACTER (the reference's changelog: skills "refuse a `!` shell command that contains
 * raw control characters other than tab and newline, with a message that shows where they are"): "" when it has none.
 */
export function controlCharsIn(cmd) {
  const c = String(cmd || "");
  const at = [];
  for (let i = 0; i < c.length && at.length < 5; i++) {
    const k = c.charCodeAt(i);
    if ((k < 32 && k !== 9 && k !== 10) || k === 127) {
      const line = c.slice(0, i).split("\n").length, col = i - c.lastIndexOf("\n", i - 1);
      at.push("U+" + k.toString(16).toUpperCase().padStart(4, "0") + " at line " + line + ", column " + col);
    }
  }
  return at.join("; ");
}
/** Whether a skill's body has dynamic-context commands. */
export const hasShell = (skill) => bodyPieces(skill && skill.body).some((p) => p.cmd !== undefined);

// (A saved or plugin skill with no folder on the machine, whose dir is "(saved: no folder)", is named with none: a helper had
// read "(saved: no folder)/…" as if it were a folder, and its step line said "a read failed". Live retest, 2026-11-28.)
export const NO_FOLDER_SKILL = "This skill has no folder of its own: its whole text is below, with no files beside it to read.";
// (On Windows the folder is C:\…: until PSW1, 2026-12-22, every skill there was told it had none.)
const head = (skill) => (isFullPath(skill.dir) ? "Base directory for this skill: " + skill.dir : NO_FOLDER_SKILL) + "\n\n";
/** A recipe's text with what was given for it put where it asks for it ($ARGUMENTS, $ARGUMENTS[0], $1, a named one); what no place took is added at the end after `tail`. */
export function withArguments(body, args = "", names = [], tail = "\n\nARGUMENTS: ") {
  const a = String(args || "").trim(), state = { got: false }, text = substitute(body, a, splitArgs(a), Array.isArray(names) ? names : [], state);
  return text + (a && !state.got ? tail + a : "");
}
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
    const cc = controlCharsIn(p.cmd);
    if (cc) return { error: "Shell command refused for pattern \"" + p.raw.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (x) => "\\u" + x.charCodeAt(0).toString(16).padStart(4, "0")) + "\": it holds a raw control character other than tab and newline (" + cc + "). Remove it from the skill's file." };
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
/**
 * WHAT THE SKILL TOOL ANSWERS WHEN THE NAMED SKILL DOESN'T LOAD (2026-12-09, the reference's changelog): for a skill of a plugin
 * that failed to load, "Claude tells you the plugin could not be loaded instead of calling the skill uninstalled"; for a skill
 * with disable-model-invocation, "Claude is now told to ask you to run the skill instead of replicating its workflow"; else
 * "Unknown skill", with the full name when the name was a plugin skill's bare one or carried a wrong anthropic-skills: prefix.
 * `failed`: [{ plugin, id?, why?, skills? }].
 */
export function skillMissText(name, skills, { found = null, failed = [] } = {}) {
  const nm = String(name || "").trim().replace(/^\//, "").slice(0, 80);
  const low = nm.toLowerCase();
  const list = Array.isArray(skills) ? skills : [];
  if (found && found.override !== "off" && found.model === false && found.user !== false) {
    return "The skill " + found.name + " can only be run by the owner (it sets disable-model-invocation). Do not do its steps yourself or copy its workflow: ask the owner to run /" + found.name + " if they want it.";
  }
  for (const f of Array.isArray(failed) ? failed : []) {
    if (!f || typeof f.plugin !== "string" || !f.plugin) continue;
    const pl = f.plugin.toLowerCase();
    const mine = low.startsWith(pl + ":") || (Array.isArray(f.skills) && f.skills.some((x) => String(x).toLowerCase() === low || String(x).toLowerCase().endsWith(":" + low)));
    if (mine) return "The skill " + nm + " belongs to the plugin " + f.plugin + ", which could not be loaded" + (f.why ? " (" + String(f.why).slice(0, 200) + ")" : "") + ". It is not uninstalled: tell the owner the plugin could not be loaded, so they can fix it.";
  }
  const usable = (s) => s && typeof s.name === "string" && s.override !== "off" && s.model !== false;
  let near = "";
  const plug = pluginSkillByBare(list.filter(usable), nm);
  if (plug) near = plug.name;
  else if (/^anthropic-skills:/i.test(nm)) { const s = skillNamed(list.filter(usable), nm.replace(/^anthropic-skills:/i, "")); if (s) near = s.name; }
  else if (low.includes(":")) { const s = skillNamed(list.filter(usable), "anthropic-skills:" + nm.replace(/^.*:/, "")) || skillNamed(list.filter(usable), nm.replace(/^.*:/, "")); if (s) near = s.name; }
  return "Unknown skill: " + nm + (near && near.toLowerCase() !== low ? ". Did you mean " + near + "?" : "");
}
/** Claude Code: "Claude Code expands the first skill plus up to five more stacked after it." */
export const STACK_MORE_MAX = 5;
const SLASH_RE = /^\/([\p{L}\p{N}][\p{L}\p{N}\p{M}_./-]{0,200}(?::[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]{0,63})*)(?:\s+([\s\S]*))?$/u;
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
  const re = /(^|\s)\/([\p{L}\p{N}][\p{L}\p{N}\p{M}_./-]{0,200}(?::[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]{0,63})*)(?=\s|$)/gu;
  const t = String(text || "");
  let x;
  // (A plugin's skill typed by its bare name, when only one plugin has a skill of that name. 2026-12-09.)
  while ((x = re.exec(t))) { const sk = skillNamed(skills, x[2]) || pluginSkillByBare(skills, x[2]); if (sk) out.add(sk.name.toLowerCase()); }
  return out;
}
/** The one plugin skill whose short name (after "plugin:") is `bare`, or null when none or several are. */
export function pluginSkillByBare(skills, bare) {
  const n = String(bare || "").toLowerCase();
  if (!n || n.includes(":")) return null;
  const hits = (Array.isArray(skills) ? skills : []).filter((s) => s && typeof s.name === "string" && (s.plugin || /^plugin\b/.test(String(s.source || ""))) && s.name.toLowerCase().endsWith(":" + n));
  return hits.length === 1 ? hits[0] : null;
}
/**
 * THE /NAMES IN THE OWNER'S MESSAGE THAT ARE SKILLS, typed after other words (the reference's changelog: "Claude is now told they
 * are skills, including `disable-model-invocation` ones"): a note for Coder, or "". Not for one the message starts with.
 */
export function mentionedSkillsNote(text, skills) {
  const t = String(text || "").trim();
  const lead = SLASH_RE.exec(t);
  const names = [...skillsMentioned(t, skills)].filter((n) => !(lead && (skillNamed(skills, lead[1]) || {}).name?.toLowerCase() === n));
  const list = (Array.isArray(skills) ? skills : []).filter((s) => s && names.includes(String(s.name).toLowerCase()) && s.override !== "off");
  if (!list.length) return "";
  return "(Note from Coder's app, not the owner: in this message, " + list.map((s) => "/" + s.name).join(", ") + (list.length > 1 ? " are skills" : " is a skill") + ". Load " + (list.length > 1 ? "them" : "it") + " with the skill tool when the message asks for " + (list.length > 1 ? "them" : "it") + "; the owner naming " + (list.length > 1 ? "them" : "it") + " here is their permission" + (list.some((s) => !s.model) ? ", even for a skill only the owner may run" : "") + ".)";
}

/** Claude Code: a re-invoked skill whose rendered content is the same as the copy in context gets "a short note". */
export const alreadyLoaded = (name) => "The skill " + name + " is already loaded: its instructions, exactly as they would load now, are earlier in this conversation. Follow them from there.";
/** A forked skill called again by the helper that is running it (2026-12-22, PS31). */
export const alreadyRunning = (name) => "You are the subagent running the skill " + name + " now, and its instructions are the task you were given. Loading it again does nothing: carry the task out yourself.";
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
// (The reference's changelog: interactive tools "listed in a skill's allowed-tools" were "silently auto-allowed ... running with
// empty answers": a question tool always really asks, so allowed-tools never names one. 2026-12-09.)
export const QUESTION_TOOLS = Object.freeze(["ask_user", "askuserquestion", "ask_user_question"]);
export function skillGrant(skill, vars = {}) {
  return (Array.isArray(skill && skill.allowed) ? skill.allowed : []).filter((r) => !QUESTION_TOOLS.includes(String(r).replace(/\(.*\)$/, "").trim().toLowerCase())).map((r) => claudeVars(r, { skillDir: skill.dir, ...vars }));
}
/** A skill's disallowed-tools as whole tools (an entry with a specifier still removes the whole tool). */
export function skillDenied(skill) {
  return [...new Set((Array.isArray(skill && skill.disallowed) ? skill.disallowed : []).map((r) => String(r).replace(/\(.*\)$/, "").trim()).filter(Boolean))];
}

/**
 * Claude Code's Skill(name) rules: the rule of `kind` that names this skill (bare Skill is the whole tool's), or "". `skill`: the
 * skill, or its name. A SKILL WITH TWO NAMES (its frontmatter's, its folder's; a saved one's full name) runs under either, so a
 * deny or ask rule on either one holds whichever it is called by (PS4, 2026-12-22: before, a deny on the folder's name did
 * nothing). An allow rule counts for the listed name only: the other could be another skill's own.
 */
export function skillRule(rules, kind, skill, parse) {
  const own = skill && typeof skill === "object" ? String(skill.name) : String(skill);
  const all = [own, ...(kind !== "allow" && skill && typeof skill === "object" && Array.isArray(skill.aliases) ? skill.aliases.map(String) : [])];
  // (Claude Code: a deny rule naming an unqualified name also blocks "A nested skill listed as apps/web:deploy".)
  const names = [...new Set([...all, ...(kind === "deny" ? all.filter((n) => n.includes(":")).map((n) => n.replace(/^.*:/, "")) : [])])];
  for (const r of Array.isArray(rules && rules[kind]) ? rules[kind] : []) {
    const x = parse(r);
    if (!x || x.tool !== "Skill" || x.spec === null) continue;
    const spec = x.spec.replace(/:\*$/, "*").replace(/^skill:/, "");
    for (const n of names) if (spec === n || (spec.endsWith("*") && n.startsWith(spec.slice(0, -1).trimEnd()))) return r;
  }
  return "";
}

/**
 * WHAT IS WRONG WITH THE SKILL FILES OF THE PROJECT AT `root` (and the person's own at `home`): names refused, two files with
 * one name, descriptions cut at 1,536 characters, files that did not load. For the Skills page, /status and the chat's first
 * message (the reference's startup notices and its /status "list ... of broken agent, skill, command ... files"). 2026-12-09.
 */
export function skillIssues(root, { home = "", main = "" } = {}) {
  const issues = [];
  try { for (const r of skillRootsOf(root)) readSkills(r, { ...(r === root ? { main } : {}), issues }); } catch { /* none */ }
  if (home && String(home) !== String(root)) { try { readSkills(home, { issues }); } catch { /* none */ } }
  return issues;
}
/** One issue in words. */
export function skillIssueText(x) {
  if (!x || typeof x !== "object") return "";
  if (x.kind === "name") return "Skill name refused: \"" + String(x.name).replace(/[\p{Cc}\p{Cf}]/gu, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "\" (" + x.why + ") in " + x.file;
  if (x.kind === "duplicate") return "Two skills are named " + x.name + ": " + x.files.filter(Boolean).join(" and ") + ". The first one is used.";
  if (x.kind === "cut") return "The description of " + x.name + " is " + x.chars + " characters, so the skill listing cuts it at " + SKILL_DESC_MAX + " (" + x.file + ").";
  if (x.kind === "broken") return "Skill file did not load as written: " + x.file + " (" + x.why + ")";
  return "";
}
/** The skill tool's definition, as Grok is given it. */
export const SKILL_TOOL = Object.freeze({
  type: "function",
  function: {
    name: "skill",
    description: "Load a skill's full instructions into the conversation. The skills this repository has are listed in a note from Coder's app. When the owner's task matches a skill's description, call this with its name before doing the task, then follow what it says. When the owner types /<skill-name>, the skill is already loaded for you. A skill whose frontmatter sets context: fork runs in a subagent instead, and its result comes back to you.\n\nTo make, change or delete a skill of the owner's own (\"save this as a skill\", \"change my weekly-report skill\"), use propose_skills, loaded with tool_search: they review it on a card and save it, for all their chats. Write a file in .coder/skills only when they want the skill for this project alone, or when the one to change is such a file.",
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
  const rel = (d) => { const t = String(d || ""), a = relInside(String(root || ""), t), b = a ? "" : relInside(String(home || ""), t); return a ? a : b ? "~/" + b : t; };
  return (Array.isArray(list) ? list : []).filter((x) => x && x.user).map((x, i) => {
    const src = String(x.source || "");
    const kind = x.builtin ? "builtin" : src === "saved" || src === "team" ? src : src === "personal" ? "personal" : src.startsWith("plugin") || x.plugin ? "plugin" : src.startsWith("connector") ? "connector" : "folder";
    // (A plugin's skill keeps its whole file as its body: its frontmatter is left out here, as a folder's is. 2026-12-06.)
    // (The start of its text for the first 130 only: this step is kept with every message, and a chat may have a thousand skills. 2026-12-31.)
    const body = i >= 130 ? "" : kind === "folder" || kind === "personal" || kind === "plugin" ? (kind === "plugin" ? withoutFrontMatter(x.body) : String(x.body || "")) : ""; // (Coder's own skills: their text stays on the machine.)
    // (An account plugin's skill has no folder on this computer: "(plugin x: no folder)", so no file is named.)
    const file = x.builtin || kind === "saved" || kind === "connector" || String(x.dir || "").startsWith("(") ? "" : rel(x.dir) ? rel(x.dir).replace(/\/$/, "") + (x.command ? "/" + String(x.name).split(":").pop() + ".md" : /\.md$/i.test(String(x.dir)) ? "" : "/SKILL.md") : "";
    return { name: x.name, ...(x.displayName ? { display: clean(x.displayName).slice(0, 100) } : {}), description: clean(x.description).slice(0, 200), ...(x.argHint ? { hint: clean(x.argHint).slice(0, 100) } : {}), source: kind, ...(kind === "plugin" && src ? { plugin: src.replace(/^plugin\s*/, "").slice(0, 60) } : {}), ...(x.model === false ? { manual: true } : {}), ...(file ? { file: clean(file).slice(0, 300) } : {}), ...(body ? { text: clean(body.slice(0, 1500)), ...(body.length > 1500 ? { cut: true } : {}) } : {}) };
  });
}

/**
 * THE SKILL FILES' STAMPS (each SKILL.md under .coder/skills and each .md under .coder/commands: its time and size), so a change
 * while Coder works is seen: the reference's live change detection, and its ConfigChange source "skills" ("A skill file in
 * .claude/skills/ changes"). `root`: a folder, or every folder the chat's skills come from: the reference watches
 * "~/.claude/skills/, the project .claude/skills/, or a .claude/skills/ inside an --add-dir directory" (PS27, 2026-12-22).
 * → { sig, stamps: Map(path → stamp) }. 2026-12-09.
 */
export function skillFilesSig(root) {
  const stamps = new Map();
  for (const r of [...new Set(Array.isArray(root) ? root : [root])]) stampSkills(join(String(r || "/"), ".coder"), stamps);
  return { sig: [...stamps].map(([k, v]) => k + "=" + v).join("|"), stamps };
}
function stampSkills(base, stamps) {
  const stamp = (f) => { try { const st = statSync(f); if (st.isFile()) stamps.set(f, st.mtimeMs + ":" + st.size); } catch { /* gone */ } };
  for (const d of list(join(base, "skills")).slice(0, SKILLS_MAX)) stamp(join(base, "skills", d, "SKILL.md"));
  const walk = (dir, depth) => { for (const f of list(dir).slice(0, SKILLS_MAX)) { const full = join(dir, f); if (/\.md$/i.test(f)) stamp(full); else if (depth < 5 && !f.startsWith(".") && isDir(full)) walk(full, depth + 1); } };
  walk(join(base, "commands"), 0);
}
/** The first skill file that was added, changed or removed between two skillFilesSig looks, or "". */
export function changedSkillFile(before, after) {
  const a = (before && before.stamps) || new Map(), b = (after && after.stamps) || new Map();
  for (const [k, v] of b) if (a.get(k) !== v) return k;
  for (const k of a.keys()) if (!b.has(k)) return k;
  return "";
}

/** How deep a skill's @ imports go (as an instruction file's: "a maximum depth of four hops"). */
export const SKILL_IMPORT_HOPS = 4;
const IMPORT_MAX = 64 * 1024;
/**
 * A SKILL'S @path IMPORTS (the reference's features overview: skills "Can include files: Yes, with `@path` imports", as
 * CLAUDE.md does): each `@path` on a line, outside code spans and fenced blocks, that names a file in the skill's own folder
 * or the project (relative to the skill's folder, or absolute inside one of them), has that file's text put in after the line;
 * up to four hops, each file once, 64 KB each. A skill with no folder on this computer imports nothing. 2026-12-09.
 */
export function withSkillImports(text, skill, { root = "" } = {}) {
  const dir = skill && isFullPath(skill.dir) ? skill.dir.replace(/(.)[\\/]+$/, "$1") : "";
  if (!dir || !String(text).includes("@")) return String(text);
  const tops = [dir, String(root || "")].filter((x) => isFullPath(x)).map((x) => { try { return realpathSync(x); } catch { return x; } });
  const inside = (f) => tops.some((t) => relInside(t, f) !== null);
  const seen = new Set();
  const expand = (t, from, hops) => {
    if (hops >= SKILL_IMPORT_HOPS || !t.includes("@")) return t;
    const out = [];
    let fence = "";
    for (const line of t.split("\n")) {
      out.push(line);
      const f = /^\s*(```+|~~~+)/.exec(line);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; continue; }
      if (fence) continue;
      const bare = line.replace(/(`+)[\s\S]*?\1/g, " ");
      for (const m of bare.matchAll(/(?:^|\s)@((?:\.{1,2}\/|\/)?[A-Za-z0-9_.\-](?:\\ |[^\s`])*)/g)) {
        const tok = m[1].replace(/\\ /g, " ").replace(/[),;:!?\]]+$/, "").replace(/\.$/, "");
        if (!tok || tok.includes("\0")) continue;
        const abs = isAbsolute(tok) ? tok : join(from, tok);
        let real;
        try { real = realpathSync(abs); } catch { continue; }
        if (!inside(real) || seen.has(real)) continue;
        let st;
        try { st = statSync(real); } catch { continue; }
        if (!st.isFile() || st.size > IMPORT_MAX) continue;
        seen.add(real);
        let body;
        try { body = readFileSync(real, "utf8"); } catch { continue; }
        out.push(expand(body.replace(/\r\n?/g, "\n").replace(/\n+$/, ""), dirname(real), hops + 1));
      }
    }
    return out.join("\n");
  };
  return expand(String(text), dir, 0);
}
