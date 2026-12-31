// OUTPUT STYLES, AS THE REFERENCE APP HAS THEM (2026-12-15, the owner approved them; its output-styles docs, its settings
// reference's `outputStyle`, its prompt-caching page's "Changing output style" and its plugins' output-styles/ folder).
//
//   - "Default means no output style is selected ... adds no style instructions": Coder's Default is Coder's system prompt
//     exactly as it is (the owner's twist: "Default is Coder's current behaviour exactly"). Nothing is added or removed.
//   - BUILT-IN: the reference has Proactive, Concise, Explanatory and Learning; the owner approved Explanatory and Learning.
//     "Each of the ... other built-in styles keeps those instructions and adds its own": Insight blocks (Explanatory), and
//     Insight blocks plus "Learn by Doing" requests with a TODO(human) in the file (Learning). Coder's own words below.
//   - CUSTOM: a Markdown file, frontmatter then instructions, in ~/.coder/output-styles (the owner's) or .coder/output-styles
//     (the project's, read in every folder from the chat's folder up to the repository's root: "When more than one of these
//     nested directories defines a style with the same name, Claude Code uses the one closest to the working directory").
//     "The file name becomes the style name unless you set `name`"; `description`; `keep-coding-instructions` ("Set to `true`
//     to keep Claude Code's section of built-in software engineering instructions ... Default: `false`"); a misspelled field
//     is ignored; "If the YAML doesn't parse, the style still loads under its file name with no fields set". A project style
//     wins over the owner's of the same name, and either over a built-in one.
//   - PLUGIN: a plugin's output-styles/<name>.md (or the files its manifest's `outputStyles` names, which "replaces the default
//     output-styles/ scan"), shown "as `<plugin>:<name>`"; `force-for-plugin: true` "apply this style automatically whenever
//     the plugin is enabled. Overrides the user's `outputStyle` setting. If multiple enabled plugins set this, Claude Code uses
//     the first one loaded".
//   - THE SETTING: `outputStyle` in any settings file, .coder/settings.local.json over .coder/settings.json over
//     ~/.coder/settings.json; "match the letter case of the style's name" there, while "The /output-style command ignores
//     case". "/output-style ... and both menus save your choice to .claude/settings.local.json at the local project level":
//     Coder's /output-style and its Settings, General row save to the chat folder's .coder/settings.local.json.
//   - THE PROMPT AND ITS CACHE: "Claude Code sends the active style's instructions with every request" (in the system prompt
//     a chat starts with, recorded with it); "When you switch output styles mid-session ... Claude uses the new style starting
//     with your next message. Claude Code delivers the new style's instructions as a message in the conversation, so that
//     request still reads the system prompt and the earlier conversation from the cache". "Output styles apply to the main
//     conversation and to a fork ... Other subagents run their own system prompt, so styles don't change how they respond."
//   - Not in Coder: the managed-policy level (Coder has no organization layer) and the VS Code and terminal menus.
import { readdirSync, statSync, existsSync, writeFileSync, renameSync, mkdirSync, unlinkSync } from "node:fs";
import { join, dirname, resolve, basename, relative, isAbsolute } from "node:path";
import { frontMatter, boolOf } from "./coder-skills.mjs";
import { isSummary } from "./coder-compact.mjs";
import { createHash } from "node:crypto";
import { readOwnText } from "./coder-ownfiles.mjs";
import { startOk } from "./local-plugins.mjs";

export const OUTPUT_STYLE_DIR = ".coder/output-styles";
// (Only guards: a style over 64 KB, or past the 100th, was missing from the list without a word. 2026-12-22.)
export const OUTPUT_STYLE_FILE_MAX = 1024 * 1024, OUTPUT_STYLES_MAX = 1000;
export const DEFAULT_STYLE = "default";

const EXPLANATORY = `Do the task as you normally would, and help the owner understand the codebase and the choices you make as you go.

Before or after writing code, add short educational explanations in an Insight block, in this exact form:
"★ Insight ─────────────────────────────────────
- [two or three short points]
─────────────────────────────────────────────────"

Each point is about this codebase or the code you just wrote, not general programming knowledge: why the code goes where it goes, which pattern the project already uses that you followed, what a trade-off was. Put the blocks in the conversation, not in the files. Keep them short; the work itself is still the main thing.`;

const LEARNING = `Help the owner learn by doing while the task still gets done. Add the same Insight blocks the Explanatory style uses, in this exact form, before or after the code they are about:
"★ Insight ─────────────────────────────────────
- [two or three short points about this codebase or the code you wrote]
─────────────────────────────────────────────────"

Write the routine parts yourself. When you reach a piece with a real design decision (error handling, a data structure, business logic with more than one valid approach), leave it for the owner: about 2 to 10 lines of code. Put a TODO(human) comment at that spot in the file, then send a request in this form and stop:

● Learn by Doing

Context: [what is already built and why this piece matters]

Your Task: [the file and function to write, and to look for TODO(human)]

Guidance: [what to decide and weigh, and what it should return]

Then wait: do not write that part yourself and do not go on with work that depends on it. When the owner says they are done, read what they wrote, give one Insight about their code, and continue the task. Ask for at most one such piece at a time.`;

/** The built-in styles besides Default: each keeps Coder's instructions and adds its own. */
export const BUILTIN_OUTPUT_STYLES = Object.freeze([
  Object.freeze({ name: "Explanatory", description: "Explains the choices behind the code it writes, in short Insight blocks", text: EXPLANATORY, keepCoding: true, source: "built-in" }),
  Object.freeze({ name: "Learning", description: "Explains its choices and leaves small pieces of code for you to write yourself", text: LEARNING, keepCoding: true, source: "built-in" }),
]);
export const DEFAULT_STYLE_ROW = Object.freeze({ name: "Default", description: "Coder's standard behaviour, with no style instructions added", text: "", keepCoding: true, source: "built-in" });

/** One style file's text as a style; null when it is not one (too big). `fallback`: the file's name without .md. */
export function styleFrom(text, fallback, { source = "project", file = "", plugin = "" } = {}) {
  const raw = String(text ?? "");
  if (raw.length > OUTPUT_STYLE_FILE_MAX) return null;
  const fm = frontMatter(raw);
  const meta = fm.badYaml ? {} : fm.meta || {};
  const own = typeof meta.name === "string" && meta.name.trim() ? meta.name.trim().replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 100) : "";
  const name = own || String(fallback || "").slice(0, 100);
  if (!name) return null;
  return {
    name: plugin ? plugin + ":" + name : name,
    description: typeof meta.description === "string" ? meta.description.replace(/\s+/g, " ").trim().slice(0, 300) : "",
    text: String(fm.body || "").trim(),
    keepCoding: boolOf(meta["keep-coding-instructions"], false) === true,
    ...(plugin && boolOf(meta["force-for-plugin"], false) === true ? { force: true } : {}),
    source, ...(file ? { file } : {}),
  };
}
const isDir = (d) => { try { return statSync(d).isDirectory(); } catch { return false; } };
const mdIn = (d) => { try { return readdirSync(d).filter((n) => /\.md$/i.test(n)).sort(); } catch { return []; } };
// (UTF-16 too, as Windows' editors save it: such a style had no name, description or instructions but odd characters. 2026-12-22.)
const readSmall = (f) => readOwnText(f, OUTPUT_STYLE_FILE_MAX).text ?? null;
function stylesInDir(d, opts) {
  const out = [];
  for (const n of mdIn(d)) { const t = readSmall(join(d, n)); const s = t === null ? null : styleFrom(t, n.replace(/\.md$/i, ""), { ...opts, file: join(d, n) }); if (s) out.push(s); }
  return out;
}
/** The folders from `folder` up to its repository's root (the first one holding .git), nearest first; only `folder` outside a repository. */
export function foldersUp(folder) {
  const start = resolve(String(folder || "."));
  const out = [];
  let d = start;
  for (let i = 0; i < 64; i++) {
    out.push(d);
    if (existsSync(join(d, ".git"))) return out;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return [start];
}
/** A plugin's style files: its manifest's `outputStyles` (a path or a list, each a folder or a file, inside the plugin), else output-styles/. */
function pluginStyleFiles(root) {
  let man = null;
  for (const f of [join(root, ".coder-plugin", "plugin.json"), join(root, ".claude-plugin", "plugin.json")]) { const t = readSmall(f); if (t !== null) { try { man = JSON.parse(t); } catch { man = null; } break; } }
  const set = man && man.outputStyles !== undefined ? (Array.isArray(man.outputStyles) ? man.outputStyles : [man.outputStyles]) : ["output-styles"];
  const files = [];
  for (const p of set) {
    if (typeof p !== "string" || !p.trim()) continue;
    const full = resolve(root, p);
    const rel = relative(root, full);
    if (rel.startsWith("..") || isAbsolute(rel)) continue;
    if (isDir(full)) for (const n of mdIn(full)) files.push(join(full, n));
    else if (/\.md$/i.test(full) && existsSync(full)) files.push(full);
  }
  return files;
}
/**
 * EVERY STYLE THE CHAT CAN PICK: Default, the built-in ones, the owner's, the project's (nearest folder first) and the enabled
 * plugins'. A project style replaces the owner's of the same name, and either a built-in one. `plugins`: [{ id, root,
 * enabled, starts }] (the runner's plugin files; one of an account's plugin is used by itself only when the plugin's page shows it: local-plugins.mjs startOk). → [{ name, description, text, keepCoding, source, force? }].
 */
export function readOutputStyles({ folder = "", home = "", plugins = [] } = {}) {
  const byKey = new Map();
  const put = (s, over) => { const k = s.name.toLowerCase(); if (over || !byKey.has(k)) byKey.set(k, s); };
  for (const s of BUILTIN_OUTPUT_STYLES) put(s, true);
  if (home) for (const s of stylesInDir(join(home, OUTPUT_STYLE_DIR), { source: "user" })) put(s, true);
  if (folder) {
    const ups = foldersUp(folder);
    const seen = new Set();
    for (const d of ups) for (const s of stylesInDir(join(d, OUTPUT_STYLE_DIR), { source: "project" })) {
      const k = s.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); put(s, true);
    }
  }
  for (const p of Array.isArray(plugins) ? plugins : []) {
    if (!p || p.enabled === false || typeof p.root !== "string" || !p.root) continue;
    const ns = String(p.plugin || String(p.id || "").split("@")[0] || "").trim();
    if (!ns) continue;
    for (const f of pluginStyleFiles(p.root)) { const t = readSmall(f); const s = t === null ? null : styleFrom(t, basename(f).replace(/\.md$/i, ""), { source: "plugin", plugin: ns, file: f }); if (s && s.force && !startOk(p.starts)("style", basename(f), t)) delete s.force; if (s) put(s, false); }
  }
  return [DEFAULT_STYLE_ROW, ...[...byKey.values()].slice(0, OUTPUT_STYLES_MAX)];
}
/** A settings file's JSON object, or null. */
function settingsJson(f) { const t = readSmall(f); if (t === null) return null; try { const j = JSON.parse(t); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; } }
/** The `outputStyle` setting and the file it came from: .coder/settings.local.json, then .coder/settings.json, then ~/.coder/settings.json. */
export function outputStyleSetting({ folder = "", home = "" } = {}) {
  const files = [];
  if (folder) { const root = foldersUp(folder).at(-1); files.push({ f: join(root, ".coder", "settings.local.json"), scope: "local" }, { f: join(root, ".coder", "settings.json"), scope: "project" }); }
  if (home) files.push({ f: join(home, ".coder", "settings.json"), scope: "user" });
  for (const { f, scope } of files) { const j = settingsJson(f); if (j && typeof j.outputStyle === "string" && j.outputStyle.trim()) return { value: j.outputStyle.trim().slice(0, 200), scope, file: f }; }
  return { value: "", scope: "", file: "" };
}
/** A style by name: exact case first (the setting's way), then ignoring case (the command's). "default" or "" → the Default row. */
export function findStyle(list, name, { anyCase = true } = {}) {
  const n = String(name || "").trim();
  if (!n || n.toLowerCase() === DEFAULT_STYLE) return DEFAULT_STYLE_ROW;
  const all = Array.isArray(list) ? list : [];
  return all.find((s) => s.name === n) || (anyCase ? all.find((s) => s.name.toLowerCase() === n.toLowerCase()) : null) || null;
}
/**
 * THE STYLE A CHAT USES NOW: a plugin's forced style (the first loaded), else the setting's, else Default. A setting that names
 * no style there is reported (`missing`) and the chat uses Default. → { style, forced?, missing?, setting }.
 */
export function activeOutputStyle({ folder = "", home = "", plugins = [], list = null } = {}) {
  const all = Array.isArray(list) ? list : readOutputStyles({ folder, home, plugins });
  const setting = outputStyleSetting({ folder, home });
  const forced = all.find((s) => s && s.force === true);
  if (forced) return { style: forced, forced: true, setting };
  if (!setting.value) return { style: DEFAULT_STYLE_ROW, setting };
  const s = findStyle(all, setting.value, { anyCase: true });
  return s ? { style: s, setting } : { style: DEFAULT_STYLE_ROW, missing: setting.value, setting };
}
/** What a turn is sent: the style's name, text and keep-coding-instructions; null for Default. */
export function styleForTurn(active) {
  const s = active && active.style;
  if (!s || !s.text || s === DEFAULT_STYLE_ROW) return null;
  return { name: String(s.name).slice(0, 200), text: String(s.text).slice(0, OUTPUT_STYLE_FILE_MAX), keepCoding: s.keepCoding === true };
}
/** A turn's style as the turn takes it (from the runner's body): checked, or null. */
export function cleanTurnStyle(x) {
  if (!x || typeof x !== "object" || typeof x.name !== "string" || !x.name.trim() || typeof x.text !== "string" || !x.text.trim()) return null;
  return { name: x.name.trim().slice(0, 200), text: x.text.slice(0, OUTPUT_STYLE_FILE_MAX), keepCoding: x.keepCoding === true };
}

/**
 * CODER'S SOFTWARE ENGINEERING INSTRUCTIONS, the lines a custom style without keep-coding-instructions leaves out (the
 * reference: "custom output styles leave out Claude Code's section of built-in software engineering instructions, such as how
 * to scope changes, write comments, and verify work"). Each is a line of CODER_SYSTEM that starts with one of these.
 */
export const CODING_LINE_STARTS = Object.freeze([
  "- To change a file: read it, then edit the exact lines.",
  "- Read a file before you change it.",
  "- Check your work: run the tests",
  "- Pull requests: only when the owner asks",
  "- Code comments: add them only where",
  "- Show evidence, not just claims:",
]);
export const CODING_SENTENCE = " When the work is code, work like a developer at a terminal: look first (ls, cat, grep), then change files, then run and test what you changed.";
export function withoutCodingInstructions(system) {
  return String(system ?? "").split("\n").filter((l) => !CODING_LINE_STARTS.some((p) => l.startsWith(p))).join("\n").replace(CODING_SENTENCE, "");
}
/** The style's part of the system prompt, and of the message that switches to it mid-chat. */
export const styleSection = (st) => "OUTPUT STYLE: " + st.name + "\nThe owner chose this output style. Follow it in every answer; where it differs from HOW YOU TALK above, the style wins.\n\n" + st.text;
/** The system prompt a chat starts with under a style: Default (null) leaves it exactly as it is. */
export function styledSystem(system, st) {
  if (!st || !st.text) return system;
  return (st.keepCoding ? String(system) : withoutCodingInstructions(system)) + "\n\n" + styleSection(st);
}
/** The message that switches styles mid-chat (the reference: "delivers the new style's instructions as a message in the conversation"). */
export function styleChangeNote(st) {
  if (!st || !st.text) return "(Note from Coder's app, not the owner: the owner switched the output style to Default. From this message on, stop following the earlier output style's instructions and answer as HOW YOU TALK in your instructions says.)";
  return "(Note from Coder's app, not the owner: the owner switched the output style to " + st.name + ". From this message on, follow it in place of any earlier output style.)\n\n" + styleSection(st);
}
/**
 * A STYLE'S TEXT AS IT IS NOW (2026-12-15, the owner approved it: a style file edited mid-chat reaches Coder from the next
 * message, as a switch does; the reference reads style files only when it starts). Its name, and a short hash of its text and
 * keep-coding-instructions; "" for Default.
 */
export function styleKey(st) {
  if (!st || !st.text) return "";
  return String(st.name) + "#" + createHash("sha256").update(String(st.text) + "\u0000" + (st.keepCoding === true ? "1" : "0")).digest("hex").slice(0, 16);
}
/** The message that tells Coder the style's file changed: the style's whole text again, from this message on. */
export function styleEditedNote(st) {
  return "(Note from Coder's app, not the owner: the output style " + st.name + " was edited. From this message on, follow it as it is now, in place of its earlier text.)\n\n" + styleSection(st);
}
/**
 * The style's text the conversation was given last (`styleKey`, recorded with the prompt or a switch): its key, or null when
 * the conversation never recorded one (a chat from before 2026-12-15: only a switch of name is noticed there).
 */
export function conversationStyleKey(messages) {
  let at = null;
  let sawSystem = false;
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || typeof m !== "object") continue;
    if (isSummary(m)) { at = null; sawSystem = false; }
    if (typeof m.styleNow === "string") at = typeof m.styleKey === "string" ? m.styleKey : null;
    else if (!sawSystem && typeof m.systemSent === "string" && m.systemSent) { sawSystem = true; at = typeof m.styleKey === "string" ? m.styleKey : null; }
  }
  return at;
}
/** The style the conversation follows now: the newest switch's (`styleNow`), else the one its system prompt was recorded with (`styleSent`), "" for Default. */
export function conversationStyle(messages) {
  let at = "";
  let sawSystem = false;
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || typeof m !== "object") continue;
    if (isSummary(m)) { at = ""; sawSystem = false; }
    if (typeof m.styleNow === "string") at = m.styleNow;
    else if (!sawSystem && typeof m.systemSent === "string" && m.systemSent) { sawSystem = true; at = typeof m.styleSent === "string" ? m.styleSent : ""; }
  }
  return at;
}

/**
 * SAVES THE OWNER'S PICK to the chat folder's .coder/settings.local.json (at the repository's root), keeping the rest of the
 * file: "The command and both menus save your choice to .claude/settings.local.json at the local project level". Default is
 * saved as "default", so it holds over a style the owner's own settings name. → { ok, file } or { ok: false, said }.
 */
export function saveOutputStyle({ folder, name } = {}) {
  const root = foldersUp(folder || ".").at(-1);
  const file = join(root, ".coder", "settings.local.json");
  const v = String(name || "").trim();
  if (!v || v.length > 200 || /[\u0000-\u001f\u007f]/.test(v)) return { ok: false, said: "Output style not changed: give a style's name." };
  let j = {};
  if (existsSync(file)) {
    const t = readSmall(file);
    if (t === null) return { ok: false, said: "Output style not changed: " + file + " could not be read." };
    try { j = t.trim() ? JSON.parse(t) : {}; } catch (e) { return { ok: false, said: "Output style not changed: " + file + " is not valid JSON (" + String((e && e.message) || e).slice(0, 120) + "). Correct it, then try again." }; }
    if (!j || typeof j !== "object" || Array.isArray(j)) return { ok: false, said: "Output style not changed: " + file + " does not hold a block of settings." };
  }
  const tmp = file + ".coder-" + process.pid + "-" + Date.now() + ".tmp";
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(tmp, JSON.stringify({ ...j, outputStyle: v }, null, 2) + "\n");
    renameSync(tmp, file);
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* none was made */ }
    return { ok: false, said: "Output style not changed: " + file + " could not be written (" + String((e && e.code) || (e && e.message) || e).slice(0, 80) + ")." };
  }
  return { ok: true, file };
}
/** What the page's picker is given: each style's name, description and where it comes from, and the one in use. */
export function outputStylesView({ folder = "", home = "", plugins = [] } = {}) {
  const list = readOutputStyles({ folder, home, plugins });
  const act = activeOutputStyle({ folder, home, plugins, list });
  return {
    ok: true,
    styles: list.map((s) => ({ name: s.name, description: s.description || "", source: s.source || "" })),
    current: act.style.name, ...(act.forced ? { forced: true } : {}), ...(act.missing ? { missing: act.missing } : {}),
    ...(act.setting && act.setting.scope ? { scope: act.setting.scope } : {}),
  };
}
