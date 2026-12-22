/**
 * CLAUDE CODE'S PLUGIN, SKILL AND ONBOARDING TOOLS, IN CODER'S CHATS (the owner, 2026-11-23: "every Claude Code tool, none
 * skipped"; Claude Code's tools reference and its plugins, skills and cloud docs):
 *   list_plugins            ListPlugins             the owner's installed plugins (held back)
 *   search_plugins          SearchPlugins           the plugin catalog and the installed plugins
 *   suggest_plugin_install  SuggestPluginInstall    a card of suggested plugins with Install and Not now; Coder carries on
 *                                                   ("You don't have to respond, and Claude carries on with the task either way")
 *   list_skills             ListSkills              the repository's skills, the owner's saved ones and their plugins' (held back)
 *   search_skills           SearchSkills            the same, and the skills that can be added, searched (held back)
 *   suggest_skills          SuggestSkills           a card of skills to add (Add, Not now)
 *   propose_skills          propose_skills          a card of skills Coder wrote, changes to the owner's own and ones to delete, for them to save (held back)
 *   share_onboarding_guide  ShareOnboardingGuide    ONBOARDING.md as a share link, after the owner's Yes (held back)
 *   show_onboarding_role_picker ShowOnboardingRolePicker  the role chips; waits for the pick, and installs its plugin
 * The owner's plugins, saved skills and shared guides are kept by Coder's Worker (src/coder-plugins.mjs), asked through the
 * environment API (deps.envApi), as pr_read is. The cards are drawn by public/coder.js; Install, Add and Save there go to the
 * Worker's own routes.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { CC_TOOL } from "./coder-hooks.mjs";

import { PLUGIN_TOOL_NAMES, PLUGIN_DEFERRED, PLUGIN_CC_NAMES, PLUGIN_HINTS } from "./coder-plugin-names.mjs";
import { pluginPathOk } from "./coder-pluginpath.mjs";
import { localPluginListNow } from "./local-plugins.mjs";
import { hideKeys } from "./coder-hidekeys.mjs";
import { isPrivateChat, PRIVATE_NOT_KEPT } from "./coder-private.mjs";
import { SKILL_NAME, skillNameTaken, splitSkill } from "./coder-skill-names.mjs";
import { frontMatter, nameOk, skillAsks, skillFrom, SKILLS_MAX, SKILL_TEXT_MAX, SYNCED_NS } from "./coder-skills.mjs";
const frontMatterOf = (t) => frontMatter(String(t || "")).meta;
export { PLUGIN_TOOL_NAMES, PLUGIN_DEFERRED, PLUGIN_CC_NAMES, PLUGIN_HINTS };
Object.assign(CC_TOOL, PLUGIN_CC_NAMES);
/**
 * The roles the picker shows ("the role list is defined by the client"); the Worker's ROLES map each to its plugin. `connectors`:
 * what that plugin adds to Connectors, said on the card before it is picked (2026-12-22, FO15); a test keeps it the catalog's.
 */
export const ROLE_OPTIONS = Object.freeze([
  { id: "frontend", label: "Frontend", description: "Web pages and apps people use", plugin: "frontend", connectors: [] },
  { id: "backend", label: "Backend", description: "Servers, APIs and databases", plugin: "database", connectors: ["Neon", "Supabase"] },
  { id: "fullstack", label: "Full-stack", description: "A bit of everything", plugin: "code-review", connectors: [] },
  { id: "devops", label: "DevOps", description: "Deploys, monitoring and incidents", plugin: "monitoring", connectors: ["Sentry", "Cloudflare"] },
]);
/** The role someone typed, when it is one of the picker's own ("frontend", "Full stack", "dev-ops"): case, spaces and marks don't count (FO15). */
const roleKey = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export const roleTyped = (s) => (roleKey(s) ? ROLE_OPTIONS.find((r) => roleKey(r.label) === roleKey(s) || r.id === roleKey(s)) || null : null);
export const GUIDE_FILES = Object.freeze(["ONBOARDING.md", "docs/ONBOARDING.md", ".coder/ONBOARDING.md"]);
export const GUIDE_MAX = 100_000;
const NAME_RE = SKILL_NAME;

// (`strict`: an unknown parameter is refused, coder-inputs.mjs NO_ARGS.)
const fn = (name, description, properties, required, strict = false) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required, ...(strict ? { additionalProperties: false } : {}) } } });
const PLUGIN_WORDS = "A plugin bundles skills, commands, agents, hooks and connectors, installed or removed as one unit; it stays installed for all the owner's chats.";
export const PLUGIN_TOOLS = Object.freeze([
  // (Claude Code's own descriptions, word for word where they fit: "claude.ai" is Coder's catalog, "the user" the owner.)
  fn("search_plugins", "Search the owner's Coder plugin catalog by keyword. Call this when a plugin (skills, commands, agents, hooks or connectors bundled as one unit) from the catalog might help complete the task.\n\nExamples:\n- \"use the deploy plugin\" → keywords [\"deploy\"]\n- \"is there something for linting?\" → keywords [\"lint\", \"format\", \"code quality\"]\n\nReturns a ranked list with name, description, what it contains, and whether the plugin is already installed. When results fit, call suggest_plugin_install to render the install card. If nothing relevant, proceed without mentioning that you searched.", { keywords: { type: "array", minItems: 1, maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 }, description: "Keyword phrases describing the owner's intent." } }, ["keywords"]),
  fn("suggest_plugin_install", "Show the owner a card of suggested plugins from the catalog, each with Install, and Not now. " + PLUGIN_WORDS + " You may suggest plugins without being asked when one fits the task. The owner does not have to answer: carry on with the task either way. Find names with search_plugins first.", { plugins: { type: "array", minItems: 1, maxItems: 3, items: { type: "string" }, description: "The catalog names of 1 to 3 plugins" }, reason: { type: "string", description: "One sentence: why these help with the owner's task" } }, ["plugins"]),
  fn("suggest_skills", "Show the owner a card of skills they can add (Add, Not now). A skill is saved instructions you load with the skill tool when a task matches. Use it when one of the skills that can be added (search_skills lists them) fits the task. The owner does not have to answer: carry on either way.", { skills: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" }, description: "Names of 1 to 4 skills that can be added" }, reason: { type: "string", description: "One sentence: why" } }, ["skills"]),
  fn("show_onboarding_role_picker", "Show a row of role chips so the owner can pick their role (or type one) and get a matching plugin installed. Use it when onboarding the owner to Coder, or when they ask to set Coder up for their kind of work. Takes no arguments; waits until the owner picks or closes it. Returns { role } or { dismissed: true }.", {}, [], true),
  fn("list_plugins", "List the owner's plugins, each marked (on) or (off): the ones on their Coder account (in every chat of theirs) and, in a chat on their computer, the ones installed on that computer too, with whether the account's load there (as name@synced). Call this when the owner asks what plugins they have, or to confirm what was installed after a suggest_plugin_install card. Pass keywords to filter to a topic; omit to list all. To suggest a plugin they do NOT have yet, use search_plugins, then suggest_plugin_install.", { keywords: { type: "array", maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 }, description: "Optional filter; omit to list everything." } }, []),
  fn("list_skills", "List the owner's enabled skills: the repository's (.coder/skills and .coder/commands), the owner's saved skills, and the skills of their installed plugins (named plugin:skill), each loadable with the skill tool. Call this when the owner asks what skills they have. Pass keywords to filter to a topic; omit to list all. To recommend skills they do NOT have yet, use suggest_skills; search_skills finds them. Pass read with the name of one of the owner's saved skills to get its whole text as it is kept, before changing it with propose_skills.", { keywords: { type: "array", maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 }, description: "Optional filter; omit to list everything." }, read: { type: "string", description: "The name of one saved skill: gives its whole text, not the list" } }, []),
  fn("search_skills", "Search the owner's skills by keyword. Call this when a skill (a reference document or instruction set the owner has saved or enabled, or one they can add) might help complete the task.\n\nExamples:\n- \"follow the team's PR guidelines\" → keywords [\"pr\", \"review\", \"guidelines\"]\n- \"export this as a slide deck\" → keywords [\"pptx\", \"slides\", \"presentation\"]\n\nReturns a ranked list with name, description, and whether the skill is enabled. When results fit, call suggest_skills to render the add card. If nothing relevant, proceed without mentioning that you searched.", { keywords: { type: "array", minItems: 1, maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 }, description: "Keyword phrases describing the owner's intent." } }, ["keywords"]),
  fn("propose_skills", "Show the owner a card to save a skill you wrote, change one of their saved skills, or delete one. This is how the owner's own skills, which work in all their chats, are made and changed: call it when they ask (\"save this as a skill\", \"make a skill that writes my weekly report\", \"change my weekly-report skill so it adds a chart\", \"delete that skill\"), and when you notice instructions worth keeping for later chats. The card shows the name, when it is used and the whole instructions; the owner can edit them there. Nothing is saved, changed or deleted until they press the button, so never say it is done.\n\n- New: a short name (letters, digits, - and _), a one-line description of when to use it, and its full instructions, written so that they stand alone in a later chat.\n- Change: the same name, with the whole new instructions, not only the changed part. Get the text as it is with list_skills and read first. To rename one, give the new name and put the old one in replaces.\n- Delete: its name in delete.\n\nDon't write a skill file instead, unless the owner wants the skill for this project alone: then write .coder/skills/<name>/SKILL.md in the project. A skill that is such a file is changed or deleted as a file.", { skills: { type: "array", maxItems: 4, items: { type: "object", properties: { name: { type: "string" }, description: { type: "string", description: "When Coder should use it, at most 250 characters" }, instructions: { type: "string", description: "The whole instructions, at most 20,000 characters" }, replaces: { type: "string", description: "Only to rename a saved skill: the name it has now" } }, required: ["name", "description", "instructions"] }, description: "1 to 4 skills to save or change" }, delete: { type: "array", maxItems: 4, items: { type: "string" }, description: "Names of 1 to 4 saved skills to delete" } }, []),
  fn("share_onboarding_guide", "Upload the repository's ONBOARDING.md (at its root, docs/ or .coder/) and return a share link teammates can open on gofarther.dev. Call it after the guide is written and saved. The owner is asked first. Sharing the same project's guide again updates it at the same link. Keys in the guide are hidden in the shared copy. Takes no arguments. The owner takes a guide down with Stop sharing, on its card in the chat or on the guide's page; you can't.", {}, [], true),
]);

/**
 * Claude Code's `keywords` (SearchPlugins and SearchSkills: 1 to 8 phrases, required; ListPlugins and ListSkills: up to 8,
 * optional), each 1 to 64 characters → { keywords } or { error }. A plain `query` string is still taken as one phrase.
 */
export function checkKeywords(args, required) {
  const a = args && typeof args === "object" ? args : {};
  let k = a.keywords;
  if (k === undefined && typeof a.query === "string" && a.query.trim()) k = [a.query.trim().slice(0, 64)];
  if (k === undefined || (Array.isArray(k) && !k.length && !required)) return required ? { error: "error: keywords is required: 1 to 8 keyword phrases" } : { keywords: [] };
  if (!Array.isArray(k) || !k.every((x) => typeof x === "string")) return { error: "error: keywords must be an array of strings" };
  if (k.length < (required ? 1 : 0) || k.length > 8) return { error: "error: keywords takes " + (required ? "1" : "0") + " to 8 phrases" };
  if (k.some((x) => x.length < 1 || x.length > 64)) return { error: "error: each keyword phrase is 1 to 64 characters" };
  return { keywords: k.slice() };
}
// (2026-12-09: any language's letters and digits, 1-character words kept; keywords given that leave no word match nothing.)
export const kwHit = (keywords) => {
  const words = keywords.join(" ").normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!keywords.length) return () => true;
  return (s) => words.length > 0 && words.some((w) => (s.name + " " + s.description).normalize("NFKC").toLowerCase().includes(w));
};
/**
 * A skill name as Claude Code compares names (its changelog: spacing and invisible characters ignored, NFKC): for withOwnerSkills'
 * clash check. 2026-12-09.
 */
export const skillNameKey = (n) => String(n).normalize("NFKC").replace(/[\s\p{Cf}\u034f\u115f\u1160\u3164\uffa0]+/gu, "").toLowerCase();

/**
 * The guide file in the repository at `root`: { path, text, real?, to? } or { error }. A LINK IS JUDGED BY WHERE IT LANDS, as the read
 * tool judges one (coder-tools.mjs; 2026-12-22, FO19): one that leaves the project is refused, not uploaded; one inside it is read, and
 * `to` says which file it is. `denied(path)`: whether the owner's rules keep that file from being read.
 */
export function readGuide(root, denied = null) {
  for (const rel of GUIDE_FILES) {
    const f = join(String(root || "/"), rel);
    try {
      const st = statSync(f);
      if (!st.isFile()) continue;
      const top = realpathSync(String(root || "/")), real = realpathSync(f), to = relative(top, real);
      if (!to || to === ".." || to.startsWith(".." + sep) || isAbsolute(to)) return { error: "error: " + rel + " leads outside the project (it is a link to a file somewhere else), so it was not shared. Write the guide in the project itself." };
      if (typeof denied === "function" && (denied(f) || denied(real))) return { error: "error: your permission rules keep " + rel + " from being read, so it was not shared." };
      const linked = to.split(sep).join("/") !== rel;
      if (st.size > GUIDE_MAX * 4) return { error: "error: " + rel + " is too big to share (over " + GUIDE_MAX + " characters)" };
      const text = readFileSync(real, "utf8");
      if (text.length > GUIDE_MAX) return { error: "error: " + rel + " is too big to share (over " + GUIDE_MAX + " characters)" };
      if (!text.trim()) return { error: "error: " + rel + " is empty" };
      return { path: rel, text, ...(linked ? { to: to.split(sep).join("/") } : {}) };
    } catch { /* next */ }
  }
  return { error: "error: there is no ONBOARDING.md in the repository (looked at " + GUIDE_FILES.join(", ") + "). Write it first, then call share_onboarding_guide." };
}

/**
 * The repository's skills (coder-skills.mjs readSkills), then the owner's saved skills and their plugins' skills, which the
 * Worker sends with the turn (`ownerSkills`), as skills the skill tool can load. A repository skill's name wins.
 */
export function withOwnerSkills(repo, owner) {
  const out = Array.isArray(repo) ? repo.slice() : [];
  const seen = new Set(out.flatMap((s) => [skillNameKey(s.name), ...(Array.isArray(s.aliases) ? s.aliases.map(skillNameKey) : [])]));
  for (const s of Array.isArray(owner) ? owner.slice(0, SKILLS_MAX) : []) {
    if (!s || typeof s.name !== "string" || typeof s.body !== "string" || s.name.length > 200 || !(s.plugin ? s.name.split(":").every(nameOk) : /^[a-z0-9][\w:-]{0,128}$/i.test(s.name))) continue;
    // (A SAVED SKILL is Coder's claude.ai synced skill: Claude Code's "You can invoke a synced skill by its short name, /<name>,
    // or by its full name, /anthropic-skills:<name>. When another command uses the short name, /<name> runs the other
    // command, and the synced skill runs only as /anthropic-skills:<name>". 2026-11-29.)
    const saved = String(s.source || "saved") === "saved" && !s.plugin;
    const full = SYNCED_NS + ":" + s.name;
    const clash = seen.has(skillNameKey(s.name));
    if (clash && (!saved || seen.has(skillNameKey(full)))) continue;
    const name = clash ? full : s.name;
    seen.add(skillNameKey(name));
    if (saved && !clash) seen.add(skillNameKey(full));
    // (A saved or plugin skill that sets hooks asks before it loads, as a repository's does: its `asks`, or its own frontmatter
    // when its text kept it. The spreadsheet's row 326, 2026-11-24. Since 2026-11-28, as Claude Code's: allowed-tools and
    // disallowed-tools don't ask, and the rest of its frontmatter (arguments, allowed-tools, context: fork …) is read too.)
    const asks = skillAsks(frontMatterOf(s.body)) || (typeof s.asks === "string" && /\bhooks\b/.test(s.asks) ? "hooks" : "");
    // (A marketplace plugin's skill has its folder on the machine, with the files beside its SKILL.md: coder-pluginfiles.mjs.)
    // (Or, in a local chat, its folder in the person's own plugin folders: coder-pluginpath.mjs, 2026-12-02.)
    const dir = typeof s.dir === "string" && ((/^\/opt\/coder-plugins\/cache\/[^\0]{1,400}$/.test(s.dir) && !s.dir.includes("/../")) || (!s.dir.startsWith("/opt/") && pluginPathOk(s.dir))) ? s.dir : "(" + String(s.source || "saved").slice(0, 80) + ": no folder)";
    let fields = null;
    try { fields = skillFrom(s.body, s.name, dir, { plugin: true }); } catch { fields = null; }
    // (Its text starts after its frontmatter, as a repository skill's does: `fields.body`. PS28, 2026-12-22.)
    // (Since 2026-11-29, as a repository's skill: disable-model-invocation and user-invocable are honored, and its frontmatter
    // hooks register when it is invoked (still asking first, as above).)
    const { asks: _a, name: _n, description: _d, dir: _dir, aliases: _al, ...rest } = fields || { model: true, user: true };
    // (A plugin's skill: its ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PLUGIN_DATA}, Claude Code's ~/.claude/plugins/data/<id>/ as
    // Coder's /opt/coder-plugins/data/<id>/ (coder-pluginfiles.mjs). From the Worker, else from the skill's folder.)
    const okP = (p) => typeof p === "string" && p.length <= 420 && pluginPathOk(p);
    const rootM = /^(\/opt\/coder-plugins\/cache\/[^/]+\/[^/]+\/[^/]+)/.exec(dir);
    const pluginRoot = s.plugin ? (okP(s.root) ? s.root : rootM ? rootM[1] : "") : "";
    const pluginData = s.plugin ? (okP(s.data) ? s.data : "/opt/coder-plugins/data/" + String(s.plugin).replace(/[^A-Za-z0-9_-]/g, "-")) : "";
    out.push({ ...rest, name, description: String(s.description || (fields && fields.description) || "").replace(/\s+/g, " ").slice(0, 1536), body: (fields ? fields.body : s.body).slice(0, SKILL_TEXT_MAX), dir, source: String(s.source || "saved").slice(0, 80), ...(saved ? { owner: true } : {}), ...(saved && !clash ? { aliases: [full] } : {}), ...(s.plugin ? { plugin: String(s.plugin).slice(0, 130), ...(pluginRoot ? { pluginRoot } : {}), pluginData } : {}), ...(asks ? { asks } : {}) });
  }
  return out.slice(0, SKILLS_MAX);
}

// (Every plugin, marked (on) or (off): the owner's choice, 2026-12-09, a deliberate difference from Claude Code, whose
// ListPlugins lists only the enabled ones. No "(installed)": every row is installed.)
const catalogLine = (p) => "- " + p.name + (p.installed ? " (installed)" : "") + ": " + p.description + " Contains: " + p.contents + ".";
const line = (p, off = "") => "- " + p.name + (p.enabled === false ? " (off)" : off ? " (off " + off + ")" : " (on)") + ": " + p.description + " Contains: " + p.contents + ".";
const skillLine = (s, cap = 1536) => "- " + s.name + " [" + (s.source || "repository") + "]" + (s.nameOnly ? "" : ": " + String(s.description || "").slice(0, cap));

/** The first `max` names, each once (in any case), and the ones past them. */
const firstNames = (names, max) => { const all = names.filter((n, k) => n && names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === k); return { want: all.slice(0, max), over: all.slice(max) }; };
const overText = (over, max) => (over.length ? " At most " + max + " at a time, so left out: " + over.map((n) => n.slice(0, 80)).join(", ") + "." : "");
/** A skill's text as the account keeps it, so what the card shows is what is saved: no control characters, no blank ends. */
const keptText = (t) => String(t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim();
/** A proposed skill's instructions and description, at most (what the account keeps: src/coder-plugins.mjs SKILL_BODY_MAX). */
export const PROPOSED_MAX = 20_000, PROPOSED_DESC_MAX = 250;

/**
 * ONE CALL OF THESE TOOLS. ctx: { args, id, deps, emit, reply, scrub, askQuestions(event), askOwner(card), answerOutcome(a),
 * canAsk(), skills (the chat's skill list), root }. Returns "stop" or "no" when the owner's answer ends the turn, else "".
 */
export async function pluginTool(name, ctx) {
  const { args = {}, id, deps, emit, reply } = ctx;
  const scrub = ctx.scrub || ((s) => s);
  const api = async (body) => {
    if (!deps || typeof deps.envApi !== "function") return { error: "error: Coder's server could not be reached" };
    try { return (await deps.envApi(body)) || { error: "error: Coder's server did not answer" }; } catch { return { error: "error: Coder's server could not be reached" }; }
  };
  const step = (verb, command) => emit({ type: "bash", id, tool: name, verb, command: scrub(String(command)).slice(0, 120) });
  const done = (text, ok = true) => { emit({ type: "result", id, code: ok ? 0 : 1, output: String(text).slice(0, 2000) }); reply(text); return ""; };
  // (With its marks from the skill settings, 2026-12-09: model false, override "off", nameOnly.)
  const repoSkills = () => (Array.isArray(ctx.skills) ? ctx.skills : []).map((s) => ({ name: s.name, description: s.description, source: s.source || (s.builtin ? "bundled" : "repository"), ...(s.model === false ? { model: false } : {}), ...(s.override ? { override: s.override } : {}), ...(s.nameOnly ? { nameOnly: true } : {}) }));
  // THE OWNER'S SAVED SKILLS ({ name, description, body }), as they came with the turn; as Coder's server
  // has them now when `need` says so (one is read, changed or deleted), so a new skill costs no extra call.
  const lowName = (n) => String(n || "").replace(/^\//, "").replace(/^anthropic-skills:/i, "").toLowerCase();
  const ownSaved = async (need) => {
    const came = (Array.isArray(ctx.skills) ? ctx.skills : []).filter((s) => s && s.owner).map((s) => ({ name: String(s.name).replace(/^anthropic-skills:/i, ""), description: String(s.description || ""), body: String(s.body || "") }));
    if (typeof need === "function" && !need(came)) return came;
    const r = await api({ action: "skills_owner" });
    const now = (Array.isArray(r.skills) ? r.skills : []).filter((s) => s && s.source === "saved").map((s) => ({ name: String(s.name), description: String(s.description || ""), body: String(s.body || "") }));
    return [...now, ...came.filter((s) => !now.some((x) => lowName(x.name) === lowName(s.name)))];
  };
  /** Why a name is not one of the owner's saved skills: a folder's, a plugin's or a built-in one is said as what it is. */
  const notOwn = (n) => {
    const s = (Array.isArray(ctx.skills) ? ctx.skills : []).find((x) => x && !x.owner && lowName(x.name) === lowName(n)), at = String((s && s.dir) || "");
    if (!s) return "error: the owner has no saved skill called " + String(n).slice(0, 80) + ". list_skills lists their skills.";
    if (s.builtin) return "error: " + s.name + " is one of Coder's built-in skills: it can't be changed or deleted. A new skill of another name can do it the owner's way.";
    if (s.plugin || /^(plugin|connector)/.test(String(s.source || ""))) return "error: " + s.name + " comes from a plugin or a connector: it can't be changed or deleted here.";
    return "error: " + s.name + " is a file" + (at && !at.startsWith("(") ? " in " + at : " in .coder/skills") + ", not a saved skill: change or delete that file instead.";
  };
  const descCap = Number.isInteger(ctx.descChars) && ctx.descChars > 0 ? ctx.descChars : 1536;

  if (name === "list_plugins") {
    const kw = checkKeywords(args, false);
    if (kw.error) return done(kw.error, false);
    step("List", "installed plugins" + (kw.keywords.length ? " about " + kw.keywords.join(", ") : ""));
    const r = await api({ action: "plugins_list", keywords: kw.keywords });
    const here = localPluginListNow();
    if (!Array.isArray(r.plugins) && !here) return done(r.error || "error: Coder's server did not answer", false);
    const acct = Array.isArray(r.plugins) ? r.plugins : [];
    // (A chat on the owner's computer, 2026-12-09: the account's plugins load there as name@synced unless that computer turned
    // them off or has its own plugin of that name; and that computer's own plugins, on and off.)
    const sync = here && here.sync, all = here && Array.isArray(here.local) ? here.local : [];
    const mine = all.filter(kwHit(kw.keywords));
    const mineOn = new Set(all.filter((p) => p.on).map((p) => String(p.name).toLowerCase()));
    const offHere = (p) => { const n = String(p.name).toLowerCase(); return !sync ? "" : sync.all === false ? "on this computer: account plugins are off here" : (sync.off || []).includes(n) ? "on this computer" : mineOn.has(n) ? "on this computer: its own plugin " + p.name + " is used" : ""; };
    const parts = [];
    if (acct.length) parts.push((here ? "On the owner's Coder account (here as name@synced):\n" : "The owner's plugins:\n") + acct.map((p) => line(here ? { ...p, name: p.name + "@synced" } : p, here ? offHere(p) : "")).join("\n"));
    else if (Array.isArray(r.plugins)) parts.push("The owner has no plugins on their Coder account" + (kw.keywords.length ? " that match." : "."));
    else parts.push("The account's plugins could not be listed: " + String(r.error || "Coder's server did not answer").replace(/^error:\s*/, ""));
    if (here) parts.push(mine.length ? "Installed on this computer:\n" + mine.map((p) => line({ name: p.id, description: p.description, contents: p.contents, enabled: p.on })).join("\n") : "None installed on this computer" + (kw.keywords.length ? " match." : "."));
    if (!acct.length && !mine.length) parts.push("search_plugins finds plugins in the catalog.");
    return done(parts.join("\n\n"));
  }
  if (name === "search_plugins") {
    const kw = checkKeywords(args, true);
    if (kw.error) return done(kw.error, false);
    const q = kw.keywords.join(", ");
    step("Search", "plugins for " + JSON.stringify(q));
    const r = await api({ action: "plugins_search", keywords: kw.keywords });
    if (!Array.isArray(r.plugins)) return done(r.error || "error: Coder's server did not answer", false);
    return done(r.plugins.length ? "Plugins matching " + JSON.stringify(q) + ":\n" + r.plugins.map(catalogLine).join("\n") + "\n\nOffer one that fits with suggest_plugin_install." : "No plugin matches " + JSON.stringify(q) + ".");
  }
  if (name === "suggest_plugin_install") {
    // (Each named once; the ones past the third are said, never dropped in silence. PS13, 2026-12-22.)
    const { want, over } = firstNames((Array.isArray(args.plugins) ? args.plugins : [args.plugins]).map((x) => String(x || "").trim().toLowerCase()), 3);
    if (!want.length) return done("error: name 1 to 3 plugins from search_plugins", false);
    // (Asked for by name: the whole list stops at 200, and one past it could be found but not suggested. PS19, 2026-12-22.)
    const r = await api({ action: "plugins_search", query: "", names: want });
    if (!Array.isArray(r.plugins)) return done(r.error || "error: Coder's server did not answer", false);
    const found = want.map((n) => r.plugins.find((p) => p.name === n)).filter(Boolean);
    const missing = want.filter((n) => !found.some((p) => p.name === n));
    if (!found.length) return done("error: no plugin in the catalog is called " + missing.join(", ") + ". Find names with search_plugins.", false);
    emit({ type: "plugins_suggest", id, reason: scrub(String(args.reason || "")).slice(0, 300), plugins: found.map((p) => ({ name: p.name, description: p.description, contents: p.contents, installed: !!p.installed })) });
    return done("ok: the owner now sees a card suggesting " + found.map((p) => p.name).join(", ") + " (Add, Not now; a marketplace plugin shows its trust warning first)." + (missing.length ? " Not in the catalog, left out: " + missing.join(", ") + "." : "") + overText(over, 3) + " Carry on with the task; an installed plugin's skills are ready from the owner's next message.");
  }
  if (name === "list_skills") {
    // (ONE SAVED SKILL AS IT IS KEPT, 2026-12-22: loading it with the skill tool fills in its $ARGUMENTS and runs its commands, so a
    // change made from that would have lost them.)
    if (typeof args.read === "string" && args.read.trim()) {
      const n = args.read.trim().replace(/^\//, "");
      step("Read", "the skill " + n);
      const own = await ownSaved(), s = own.find((x) => lowName(x.name) === lowName(n));
      if (!s) return done(notOwn(n), false);
      const { text, keys } = splitSkill(s.body);
      return done("The owner's saved skill " + s.name + ".\nWhen it is used: " + scrub(s.description) + (keys.length ? "\nIt also has settings (" + keys.join(", ") + "), which stay as they are when it is changed: leave them out of the instructions." : "") + "\nIts instructions, whole:\n\n" + scrub(text));
    }
    const kw = checkKeywords(args, false);
    if (kw.error) return done(kw.error, false);
    step("List", "skills" + (kw.keywords.length ? " about " + kw.keywords.join(", ") : ""));
    // (As Claude Code's listing: skills not for the model (disable-model-invocation, skillOverrides user-invocable-only or
    // off) are left out; name-only ones show only their name. 2026-12-09.)
    const all = repoSkills().filter((s) => s.model !== false && s.override !== "off").filter(kwHit(kw.keywords));
    if (!all.length && kw.keywords.length) return done("No enabled skill matches " + JSON.stringify(kw.keywords.join(", ")) + ". Omit keywords to list all.");
    return done(all.length ? "Skills you can load with the skill tool:\n" + all.map((s) => skillLine(s, descCap)).join("\n") : "There are no skills yet: none in the repository (.coder/skills), none saved by the owner, and none from plugins. search_skills finds skills the owner can add.");
  }
  if (name === "search_skills") {
    const kw = checkKeywords(args, true);
    if (kw.error) return done(kw.error, false);
    const q = kw.keywords.join(", ");
    step("Search", "skills for " + JSON.stringify(q));
    const hit = kwHit(kw.keywords);
    // (Only what Coder can load, as list_skills: not a user-only one, nor one turned off. PS16, 2026-12-22.)
    const mine = repoSkills().filter((s) => s.model !== false && s.override !== "off").filter(hit);
    const r = await api({ action: "skills_catalog" });
    const add = Array.isArray(r.skills) ? r.skills.filter((s) => !s.saved && hit(s)) : [];
    return done((mine.length ? "Skills you can load now:\n" + mine.map((s) => skillLine(s)).join("\n") : "No skill you can load matches " + JSON.stringify(q) + ".") + (add.length ? "\n\nSkills the owner can add (offer with suggest_skills):\n" + add.map((s) => "- " + s.name + ": " + s.description).join("\n") : "")
      // (PS24, 2026-12-22: before, an unreachable server looked like "there is nothing to add".)
      + (Array.isArray(r.skills) ? "" : "\n\nThe skills the owner can add could not be checked: " + String(r.error || "Coder's server did not answer").replace(/^error:\s*/, "") + "."));
  }
  if (name === "suggest_skills") {
    const { want, over } = firstNames((Array.isArray(args.skills) ? args.skills : [args.skills]).map((x) => String(x || "").trim()), 4);
    if (!want.length) return done("error: name 1 to 4 skills from search_skills", false);
    const r = await api({ action: "skills_catalog" });
    if (!Array.isArray(r.skills)) return done(r.error || "error: Coder's server did not answer", false);
    const found = want.map((n) => r.skills.find((s) => s.name === n)).filter(Boolean);
    const missing = want.filter((n) => !found.some((s) => s.name === n));
    if (!found.length) return done("error: none of those can be added. search_skills lists the skills the owner can add.", false);
    emit({ type: "skills_suggest", id, reason: scrub(String(args.reason || "")).slice(0, 300), skills: found.map((s) => ({ name: s.name, description: s.description, saved: !!s.saved })) });
    return done("ok: the owner now sees a card suggesting the skill" + (found.length > 1 ? "s " : " ") + found.map((s) => s.name).join(", ") + " (Add, Not now)." + (missing.length ? " Not among the skills that can be added, left out: " + missing.join(", ") + "." : "") + overText(over, 4) + " Carry on with the task.");
  }
  if (name === "propose_skills") {
    // (Said, never dropped or cut in silence: a fifth skill, a name given twice, instructions past the limit, a long
    // description. PS13 and PS14, 2026-12-22.)
    const all = (Array.isArray(args.skills) ? args.skills : []).map((s) => ({ name: String((s && s.name) || "").trim(), description: String((s && s.description) || "").replace(/\s+/g, " ").trim(), body: keptText((s && (s.instructions ?? s.body)) || ""), replaces: String((s && s.replaces) || "").trim().replace(/^\//, "") }));
    const gone = { want: [...new Map((Array.isArray(args.delete) ? args.delete : []).map((n) => String(n || "").trim().replace(/^\//, "")).filter(Boolean).map((n) => [lowName(n), n])).values()] };
    // (More than it takes: not some of them deleted and the rest only said.)
    if (Array.isArray(args.delete) && args.delete.length > 4) return done("error: `delete` takes 1 to 4 names; this has " + args.delete.length + ". Nothing was shown.", false);
    if (!all.length && !gone.want.length) return done("error: give 1 to 4 skills to save or change, or the names to delete", false);
    const list = all.slice(0, 4), over = all.slice(4).map((s) => s.name.slice(0, 64) || "(no name)");
    const bad = list.filter((s) => !NAME_RE.test(s.name) || !s.body.trim() || !s.description);
    if (bad.length) return done("error: each skill needs a name (letters, digits, - and _, at most 64 characters), a description and its instructions" + (bad.length ? " (not right: " + bad.map((s) => JSON.stringify(s.name.slice(0, 64))).join(", ") + ")" : ""), false);
    const twice = list.find((s, k) => list.findIndex((x) => x.name.toLowerCase() === s.name.toLowerCase()) !== k);
    if (twice) return done("error: two of these skills have the same name, " + twice.name + ". Give each its own name, or make them one skill.", false);
    const long = list.filter((s) => s.body.length > PROPOSED_MAX);
    if (long.length) return done("error: a skill's instructions can be " + PROPOSED_MAX.toLocaleString("en-US") + " characters at most (" + long.map((s) => s.name + ": " + s.body.length.toLocaleString("en-US")).join(", ") + "). Nothing was shown: shorten them, or split the skill in two.", false);
    const cut = list.filter((s) => s.description.length > PROPOSED_DESC_MAX).map((s) => s.name);
    const own = await ownSaved((came) => gone.want.length > 0 || list.some((s) => s.replaces || came.some((x) => lowName(x.name) === lowName(s.name)))), mine = (n) => own.find((x) => lowName(x.name) === lowName(n));
    for (const s of list) {
      // (The old name given with the same name is a plain change.)
      if (s.replaces && lowName(s.replaces) === lowName(s.name)) s.replaces = "";
      if (s.replaces && !mine(s.replaces)) return done(notOwn(s.replaces), false);
      if (s.replaces && mine(s.name)) return done("error: the owner already has a saved skill called " + mine(s.name).name + ", so " + s.replaces + " can't take that name.", false);
      if (!mine(s.name) && skillNameTaken(s.name)) return done("error: " + skillNameTaken(s.name), false);
      // (Its settings block is kept by the server and can't come with a change: src/coder-plugins.mjs saveSkill.)
      const was = mine(s.replaces || s.name);
      if (was && splitSkill(was.body).head && splitSkill(s.body).head) return done("error: " + was.name + " has settings of its own (" + splitSkill(was.body).keys.join(", ") + "), which stay as they are. Give only the instructions, without the part between --- lines.", false);
    }
    const missing = gone.want.find((n) => !mine(n));
    if (missing) return done(notOwn(missing), false);
    const both = gone.want.find((n) => list.some((s) => lowName(s.name) === lowName(n) || lowName(s.replaces) === lowName(n)));
    if (both) return done("error: " + both + " is both changed and deleted. Do one of them.", false);
    const taken = list.filter((s) => mine(s.name)).map((s) => s.name), made = list.filter((s) => !s.replaces && !mine(s.name)).map((s) => s.name), renamed = list.filter((s) => s.replaces);
    emit({ type: "skills_propose", id, skills: list.map((s) => ({ name: s.name, description: scrub(s.description).slice(0, PROPOSED_DESC_MAX), body: scrub(s.body), ...(s.replaces ? { replaces: mine(s.replaces).name } : {}) })), ...(gone.want.length ? { remove: gone.want.map((n) => ({ name: mine(n).name, description: scrub(mine(n).description).slice(0, PROPOSED_DESC_MAX) })) } : {}) });
    const says = [made.length || !(taken.length || renamed.length || gone.want.length) ? "proposing " + made.join(", ") : "", taken.length ? "to change " + taken.join(", ") : "", renamed.length ? "to rename " + renamed.map((s) => s.replaces + " to " + s.name).join(", ") : "", gone.want.length ? "to delete " + gone.want.join(", ") : ""].filter(Boolean).join(", and ");
    return done("ok: the owner now sees a card " + says + ". Nothing is saved, changed or deleted until they press the button on it; a saved skill works from their next message." + overText(over, 4) + (cut.length ? " A description is " + PROPOSED_DESC_MAX + " characters at most, so it was cut for: " + cut.join(", ") + "." : "") + (taken.length ? " They already have a saved skill called " + taken.join(", ") + ": the card says yours replaces it, and shows what changes." : "") + " Carry on.");
  }
  if (name === "share_onboarding_guide") {
    // (A private chat keeps nothing on Coder's server, and a shared guide is kept there: no card, coder-private.mjs. The server says no too.)
    if (isPrivateChat(ctx.deps && ctx.deps.chatId)) { step("Share", "ONBOARDING.md"); return done("error: a guide can't be shared from a private chat. " + PRIVATE_NOT_KEPT, false); }
    const g = readGuide(ctx.root, ctx.readDenied);
    step("Share", g.path || "ONBOARDING.md");
    if (g.error) return done(g.error, false);
    // (THE KEYS IN IT ARE HIDDEN BEFORE THE CARD AND BEFORE IT LEAVES, 2026-12-22, FO19: every known shape, and the values of the
    // chat's own secret variables, `scrub`.)
    const hid = hideKeys(g.text), text = String(scrub(hid.text)), keys = hid.count || (text !== hid.text ? 1 : 0);
    // (Claude Code's ShareOnboardingGuide needs permission: the owner's Yes on a card first.)
    const card = { tool: "share_onboarding_guide", id, what: "Share " + g.path + " as a link anyone signed in to Coder can open", why: "Coder wants to upload " + g.path + " (" + g.text.length + " characters) and make a share link." + (g.to ? " It is a link to " + g.to + " in this project, so that file's text is what goes." : "") + (keys ? " It looks like there " + (hid.count > 1 ? "are " + hid.count + " keys" : "is a key") + " in it: hidden in the shared copy." : "") + " The page names the project. If this project's guide was shared before, its link shows the new text.", told: "Permission to use ShareOnboardingGuide was not given." };
    const a = typeof ctx.askOwner === "function" && (typeof ctx.canAsk !== "function" || ctx.canAsk()) ? await ctx.askOwner(card) : null;
    if (!a) return done(card.told, false);
    const o = ctx.answerOutcome(a);
    if (o === "stop") return "stop";
    if (o === "said") return done("The owner said no to sharing: " + String(a.comment || ""), false);
    if (o === "no" || o === "time") { emit({ type: "result", id, code: -1, ran: false, output: "Not shared: you said no." }); reply("The owner said no: the guide was not shared."); return "no"; }
    const r = await api({ action: "guide_share", name: g.path.split("/").pop(), text });
    if (!r.url) return done(r.error || "error: the guide could not be shared", false);
    emit({ type: "guide_shared", id, url: r.url, name: g.path, ...(r.project ? { project: scrub(String(r.project)).slice(0, 200) } : {}), ...(r.updated === true ? { updated: true } : {}), ...(keys ? { keysHidden: true } : {}) });
    return done((r.updated === true ? "Updated the shared " : "Shared ") + g.path + ": " + r.url + (r.updated === true ? "\nIt is the same link as before, now with this text." : "") + "\nGive the owner this link; teammates open it on gofarther.dev." + (keys ? " Anything shaped like a key was hidden in the shared copy: tell the owner, and take the key out of " + g.path + "." : ""));
  }
  if (name === "show_onboarding_role_picker") {
    // (A RUN SET TO ASK NOTHING, 2026-12-22, FO11: a scheduled run that skips what it would ask, or permissions.denyInsteadOfPrompting.
    // The tool isn't offered there, coder-agent.mjs PROMPT_TOOLS, and no picker shows.)
    if (ctx.noPrompts === true || (typeof ctx.canAsk === "function" && !ctx.canAsk())) return done(JSON.stringify({ dismissed: true }) + "\n(No one can answer here.)");
    const a = await ctx.askQuestions({ kind: "role_picker", questions: [{ question: "What kind of work do you do?", header: "Your role", options: ROLE_OPTIONS.map((r) => ({ label: r.label, description: r.description, plugin: r.plugin, ...(r.connectors.length ? { connectors: [...r.connectors] } : {}) })), multiSelect: false }] });
    if (a.choice === "stop") return "stop";
    const p = a.choice === "answers" && Array.isArray(a.picks) && a.picks[0] ? a.picks[0] : null;
    const picked = p ? (Array.isArray(p.options) && p.options.length ? ROLE_OPTIONS[p.options[0]] : roleTyped(p.other)) : null;
    const typed = p && !picked && typeof p.other === "string" ? p.other.trim().slice(0, 100) : "";
    // (Claude Code: "an empty object when approved without a pick".)
    if (!picked && !typed && a.choice === "answers") return done(JSON.stringify({}));
    if (!picked && !typed) return done(JSON.stringify(a.choice === "chat" ? { dismissed: true, said: String(a.text || "").slice(0, 2000) } : { dismissed: true }));
    if (!picked) return done(JSON.stringify({ role: typed }) + "\nNo plugin matches that role by name; search_plugins can find one.");
    const ins = await api({ action: "plugins_install", name: picked.plugin });
    if (ins.ok) emit({ type: "note", text: "Installed the " + picked.plugin + " plugin for your role (" + picked.label + ")." });
    return done(JSON.stringify({ role: picked.label, ...(ins.ok ? { installed: picked.plugin } : {}) }) + (ins.ok ? "\nThe " + picked.plugin + " plugin is installed: " + ins.plugin.contents + "." + (ins.added && ins.added.length ? " Its connectors (" + ins.added.join(", ") + ") are in the owner's Connectors, to sign in with Connect." : "") : "\n" + (ins.error || "The matching plugin could not be installed.")));
  }
  return done("Error: No such tool available: " + name, false);
}
