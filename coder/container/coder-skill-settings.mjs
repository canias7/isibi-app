// SKILL SETTINGS, CLAUDE CODE'S WAY (2026-12-03; Claude Code's skills docs, read in full that day):
//   skillOverrides        "Each key is a skill name and each value is one of four states": on, name-only, user-invocable-only,
//                         off. "A skill that is absent from skillOverrides is treated as "on"". "Plugin skills are not affected".
//                         In project and local settings "Claude Code matches entries against skill names only".
//   disableBundledSkills  "To turn bundled skills off"; its variable CLAUDE_CODE_DISABLE_BUNDLED_SKILLS, Coder's
//                         CODER_DISABLE_BUNDLED_SKILLS: "bundled skills and workflows are removed entirely".
//   skillListingBudgetFraction  the listing's budget "(for example, 0.02 = 2%)" of the context window; or the
//                         SLASH_COMMAND_TOOL_CHAR_BUDGET variable, Coder's CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET, "a fixed
//                         character count".
//   /skill-doctor         "what each of your skills costs and how often it gets used"; "The report covers the skills in your
//                         session other than bundled skills and enterprise skills. It flags skills in the listing that have
//                         never been invoked and says where to turn them off", highest context cost first.
//   Run your checks before each commit: "When a session starts with a skill named verify or simplify in place", from the
//                         project or personal location (not bundled, plugin or account skills), that Claude can invoke, "the
//                         commit instructions tell Claude to run it right before each commit, except for changes to docs or tests".
//   ultrathink            "To request deeper reasoning when a skill runs, include ultrathink anywhere in the skill content";
//                         ultrathink runs its turn at xhigh effort (Claude Code's changelog).
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";

export const OVERRIDE_STATES = Object.freeze(["on", "name-only", "user-invocable-only", "off"]);
// (Any alphabet's letters, and a space inside a name, as a skill's folder may have: PS22, 2026-12-22. Names are kept composed,
// NFC, so é typed on one computer matches é in a folder's name made on another.)
const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_ ./:-]{0,200}$/u;
const nfc = (n) => String(n).normalize("NFC");

/** A settings file's skillOverrides merged over the earlier file's (the later file's entry for a name wins). */
export function skillOverridesFrom(json, prev = null) {
  const out = { ...(prev && typeof prev === "object" ? prev : {}) };
  const o = json && json.skillOverrides;
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o).slice(0, 1000)) if (NAME_OK.test(k) && OVERRIDE_STATES.includes(v)) out[nfc(k)] = v;
  return out;
}
/**
 * THE PERSON'S OWN SKILL SETTINGS UNDER THE PROJECT'S (PS6, 2026-12-22; the reference's settings-reference, skillOverrides,
 * disableBundledSkills, disableSkillShellExecution and skillListingBudgetFraction: "Any file"): `repoSet`, what the project's
 * files gave (server.mjs repoSettings), with ~/.coder/settings.json's (`user`) under it: one skill's override and the budget
 * are the project's when it sets them; a switch that turns something off holds in either file. The same object, changed.
 */
export function withUserSkillSettings(repoSet, user) {
  const j = user && typeof user === "object" && !Array.isArray(user) ? user : null;
  if (!repoSet || !j) return repoSet;
  if (j.disableSkillShellExecution === true) repoSet.skillShellOff = true;
  if (j.disableBundledSkills === true) repoSet.bundledOff = true;
  repoSet.skillOverrides = { ...skillOverridesFrom(j), ...(repoSet.skillOverrides || {}) };
  repoSet.listFraction = repoSet.listFraction ?? budgetFractionFrom(j);
  return repoSet;
}
/** skillListingBudgetFraction: a number above 0 and at most 1, else null. */
export function budgetFractionFrom(json, prev = null) {
  const n = json ? json.skillListingBudgetFraction : undefined;
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 1 ? n : prev;
}
/** skillListingMaxDescChars ("Default: `1536`", "a positive integer"): each skill's description cap in the listing, else prev. */
export const DESC_CHARS_DEFAULT = 1536;
export function descCharsFrom(json, prev = null) {
  const n = json ? json.skillListingMaxDescChars : undefined;
  return Number.isInteger(n) && n > 0 ? Math.min(n, 100_000) : prev;
}
/** CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET: a whole number of characters, else 0. */
export function charBudgetOf(v) {
  const n = Number(String(v ?? "").trim());
  return Number.isInteger(n) && n > 0 ? Math.min(n, 10_000_000) : 0;
}
/** The reference's env docs: the budget "scales dynamically at 1% of the context window, with a fallback of 8,000 characters". */
export const LISTING_FALLBACK_CHARS = 8000;
/** The listing's budget in characters: the fixed count, else the fraction (or 1%) of a window of `tokens`, at 4 per token. */
export function listingBudgetFor(tokens, { fraction = null, chars = 0 } = {}) {
  if (chars > 0) return chars;
  const t = Number(tokens);
  return t > 0 ? Math.floor(t * 4 * (fraction > 0 ? fraction : 0.01)) : LISTING_FALLBACK_CHARS;
}

/**
 * THE SKILLS WITH THE SETTINGS APPLIED: bundled ones (`builtin`) dropped when `bundledOff`; each other non-plugin skill with
 * an override: name-only (`nameOnly`, listed without its description), user-invocable-only (hidden from Coder, still in the /
 * menu), off (hidden from both; `override: "off"`, so the owner's /name says why it did not run).
 */
export function applySkillSettings(skills, { overrides = null, bundledOff = false } = {}) {
  const ov = overrides && typeof overrides === "object" ? overrides : {};
  const out = [];
  for (const s of Array.isArray(skills) ? skills : []) {
    if (!s || typeof s.name !== "string") continue;
    if (bundledOff && s.builtin) continue;
    // (default-enabled: false in its frontmatter: off until a skillOverrides entry turns it on. 2026-12-09.)
    const st = s.plugin ? (s.defaultEnabled === false ? "off" : undefined) : Object.hasOwn(ov, nfc(s.name)) ? ov[nfc(s.name)] : s.defaultEnabled === false ? "off" : undefined;
    if (!st || st === "on") { out.push(s); continue; }
    if (st === "name-only") out.push({ ...s, nameOnly: true });
    else if (st === "user-invocable-only") out.push({ ...s, model: false });
    else out.push({ ...s, model: false, user: false, override: "off", ...(s.defaultEnabled === false && !(!s.plugin && Object.hasOwn(ov, nfc(s.name))) ? { defaultOff: true } : {}) });
  }
  return out;
}
/** What the owner's /name of a skill set "off" answers. */
// (`partOf`: the skill on the page whose switch it goes by, for one that has no row of its own, as /pre-push. 2026-12-31.)
export const overrideOffText = (name, byDefault = false, page = false, partOf = "") => page ? "/" + name + " is switched off" + (partOf ? " with /" + partOf : "") + ", so it did not run. Turn " + (partOf ? "/" + partOf : "it") + " on under Plugins, Skills to use it." : byDefault ? "/" + name + " is off by default (default-enabled: false in its frontmatter), so it did not run. Set \"" + name + "\": \"on\" in skillOverrides in .coder/settings.local.json to use it." : "/" + name + " is turned off by skillOverrides (\"" + name + "\": \"off\") in the settings, so it did not run. Set it to \"on\" in .coder/settings.local.json to use it.";

/** The skills named verify or simplify whose check runs before each commit: project or personal ones Coder may invoke. */
export function preCommitSkills(skills) {
  return (Array.isArray(skills) ? skills : []).filter((s) => s && (s.name === "verify" || s.name === "simplify") && s.model && !s.builtin && !s.plugin && !s.mcp && !s.owner && !s.nested).map((s) => s.name).filter((n, i, a) => a.indexOf(n) === i);
}
/** The commit instructions' line for them. */
export function preCommitNote(names) {
  if (!Array.isArray(names) || !names.length) return "";
  const which = names.map((n) => "/" + n).join(" and ");
  return "\nBefore each commit: this project has the skill" + (names.length > 1 ? "s " : " ") + which + ". Run " + (names.length > 1 ? "them" : "it") + " with the skill tool right before each commit (before you finish a turn that changed files, since that commits them, and before push_branch or pull_request), except when the change is only to docs or tests.";
}

/** ultrathink anywhere in a skill's content (not as part of another word). */
export const hasUltrathink = (sk) => !!sk && /(^|[^\w-])ultrathink(?![\w-])/i.test(String(sk.body || ""));
/**
 * ULTRATHINK IN A MESSAGE YOU TYPED (2026-12-15; the model-config docs: "Include ultrathink anywhere in your prompt to request
 * deeper reasoning on that turn without changing your session effort setting. Claude Code recognizes the keyword and adds an
 * in-context instruction"; it raises that turn to xhigh in "A local session in the desktop app's Code tab"; "Retype it
 * outside anything such as quotes, brackets, a path, or a command, in a prompt that doesn't start with /"). → where it counts,
 * [[start, end]]: a whole word, not inside quotes or brackets, not part of a path or a command, in a message that doesn't
 * start with / (or !, a command of your own). The page's copy (public/coder.js ultrathinkSpans) is the same code.
 */
export function ultrathinkSpans(text) {
  const t = String(text || ""), out = [];
  if (/^\s*[/!]/.test(t)) return out;
  const re = /ultrathink/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const a = m.index, b = a + m[0].length, before = t[a - 1] || "", after = t[b] || "";
    if (/[\w\-./\\@:~$=]/.test(before) || /[\w\-/\\@=]/.test(after) || ((after === "." || after === ":") && /\w/.test(t[b + 1] || ""))) continue;
    const s = t.slice(0, a), n = (c) => s.split(c).length - 1;
    if (n('"') % 2 || n("`") % 2 || n("“") > n("”") || n("‘") > n("’") || /(^|[^\w])'[^'\n]*$/.test(s)) continue;
    if (n("(") > n(")") || n("[") > n("]") || n("{") > n("}") || n("<") > n(">")) continue;
    out.push([a, b]);
  }
  return out;
}
export const promptUltrathink = (text) => ultrathinkSpans(text).length > 0;
/** The in-context instruction that goes with such a message. */
export const ULTRATHINK_NOTE = "(Note from Coder's app, not the owner: the owner wrote ultrathink in this message. Think deeply and carefully before answering: weigh the alternatives, check your reasoning and verify your work. This turn runs at the highest effort.)";
const ORDER = ["low", "medium", "high", "xhigh", "max"];
/** The effort a skill's turn asks for: its own effort, raised to xhigh by ultrathink (never lowered). */
export function skillEffort(sk) {
  const own = sk && ORDER.includes(sk.effort) ? sk.effort : "";
  if (!hasUltrathink(sk)) return own;
  return ORDER.indexOf(own) > ORDER.indexOf("xhigh") ? own : "xhigh";
}

/** /skill-doctor, as typed. */
export const isSkillDoctor = (text) => /^\/skill-doctor\s*$/i.test(String(text || "").trim());

/** HOW OFTEN EACH SKILL WAS USED, kept in a file on Coder's machine: { name: { uses, last } }. */
export function usageStore(file, now = () => Date.now()) {
  const read = () => { try { const j = JSON.parse(readFileSync(file, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch { return {}; } };
  return {
    get: read,
    bump: (name) => {
      if (!NAME_OK.test(String(name || ""))) return;
      const j = read();
      const e = j[name] && typeof j[name] === "object" ? j[name] : {};
      j[name] = { uses: (Number(e.uses) || 0) + 1, last: now() };
      const keys = Object.keys(j);
      if (keys.length > 2000) for (const k of keys.sort((a, b) => (j[a].last || 0) - (j[b].last || 0)).slice(0, keys.length - 2000)) delete j[k];
      try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(j)); renameSync(tmp, file); } catch { /* not kept */ }
    },
  };
}

/** A listed skill's context cost: its line in the listing, in tokens (4 characters each). */
export function listingCost(s) {
  if (!s || !s.model) return 0;
  const line = "- " + s.name + (s.nameOnly ? "" : ": " + (String(s.description || "") + (s.whenToUse ? " " + s.whenToUse : "")).slice(0, 1536));
  return Math.ceil((line.length + 1) / 4);
}
/**
 * /skill-doctor's report: the session's skills but bundled ones, highest context cost first, each with its cost, its uses and
 * when it was last used; those in the listing never invoked are flagged with where to turn them off.
 */
export function skillDoctorReport(skills, usage = {}, now = Date.now()) {
  const u = usage && typeof usage === "object" ? usage : {};
  const mine = (Array.isArray(skills) ? skills : []).filter((s) => s && typeof s.name === "string" && !s.builtin && !s.mcp);
  if (!mine.length) return "Skill usage: no skills in this session other than bundled ones.";
  const rows = mine.map((s) => ({ s, cost: listingCost(s), uses: Number((u[s.name] || {}).uses) || 0, last: Number((u[s.name] || {}).last) || 0 })).sort((a, b) => b.cost - a.cost || a.s.name.localeCompare(b.s.name));
  const ago = (t) => { if (!t) return "never"; const d = Math.floor((now - t) / 86_400_000); return d <= 0 ? "today" : d === 1 ? "1 day ago" : d + " days ago"; };
  const total = rows.reduce((n, r) => n + r.cost, 0);
  const lines = ["Skill usage (listing cost per turn, about " + total.toLocaleString("en-US") + " tokens in all):"];
  for (const r of rows) {
    const where = r.s.override === "off" ? "off" : !r.s.model ? (r.s.user ? "not listed (owner only)" : "hidden") : r.s.nameOnly ? "name only" : "listed";
    lines.push("- " + r.s.name + ": ~" + r.cost.toLocaleString("en-US") + " tokens, " + where + ", used " + r.uses + (r.uses === 1 ? " time" : " times") + ", last " + ago(r.last) + (r.s.plugin ? " (plugin " + r.s.plugin + ")" : ""));
  }
  const unused = rows.filter((r) => r.s.model && r.uses === 0);
  if (unused.length) {
    lines.push("", "Never invoked, highest cost first:");
    for (const r of unused) lines.push("- " + r.s.name + " (~" + r.cost.toLocaleString("en-US") + " tokens): " + (r.s.plugin ? "a plugin's skill; turn off the plugin " + r.s.plugin + " in the plugins settings" : "set \"" + r.s.name + "\": \"off\" (or \"name-only\") under skillOverrides in .coder/settings.local.json"));
  }
  return lines.join("\n");
}
