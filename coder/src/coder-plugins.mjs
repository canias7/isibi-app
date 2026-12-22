/**
 * PLUGINS, SAVED SKILLS AND SHARED ONBOARDING GUIDES, THE WORKER'S SIDE (the owner, 2026-11-23: "every Claude Code tool, none
 * skipped"; Claude Code's tools reference: ListPlugins, SearchPlugins, SuggestPluginInstall, ListSkills, SearchSkills,
 * SuggestSkills, propose_skills, ShareOnboardingGuide, ShowOnboardingRolePicker; container/coder-plugins.mjs has the tools).
 *
 * A PLUGIN, as in Claude Code (plugins.md: "a self-contained directory of components that extends Claude Code"): a name, a
 * description and any of skills, commands, agents, hooks and connectors, installed or removed as one unit. Claude Code keeps
 * the plugins enabled for a claude.ai account; Coder keeps them per owner here:
 *   - coder/<uid>/plugins.json: [{ ...plugin, at }] the installed plugins (a copy, so a plugin later dropped from the catalog
 *     still works for whoever installed it);
 *   - coder/<uid>/skills.json: [{ name, description, body, at }] the owner's saved skills (Claude Code's skills on a claude.ai
 *     account), at most SAVED_SKILLS_MAX;
 *   - coder-shared/guide-<hex>.json: { uid, id, guide: { name, text, project, at } } an ONBOARDING.md shared by share_onboarding_guide,
 *     opened through the same read-only link as a shared chat (/?share=<id>).
 * What an installed plugin does: its skills and commands are skills in every Coder chat of the owner (as Claude Code namespaces
 * them, "plugin-name:skill"); its connectors are added to the owner's Connectors (signed in there, with Connect); its agents
 * and hooks are kept and shown with it.
 *
 * THE MACHINE'S QUESTIONS come through Coder's environment API (coder-envapi.mjs: pluginsApi), with the job's pass; THE
 * PAGE'S through /api/coder/plugins and /api/coder/owner-skills (handlePluginRoutes).
 */
import { readConnectors, readConnectorSettings, changeConnectors, cleanUrl, sameServer, CATALOG as CONNECTOR_CATALOG, CONNECTORS_MAX, removeConnector } from "./coder-mcp.mjs";
import { fetchMarketplace, downloadPlugin, MARKETPLACES_MAX, TRUST_WARNING, autoUpdateDefault, sourceText, tierOf, pluginRootOf, pluginDataOf } from "./coder-marketplace.mjs";
import { isPrivateChat } from "../container/coder-private.mjs";
import { fitConnectors } from "./coder-connector-fit.mjs";
import { seal, unseal } from "./coder-github.mjs";
import { selfMarketplaceFetch } from "./gofarther-marketplace.mjs";
import { hideKeys } from "../container/coder-hidekeys.mjs";
import { skillNameTaken, splitSkill } from "../container/coder-skill-names.mjs";
import { updateJson, getJson as readStored, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { satisfies } from "../container/plugin-rules.mjs";

export const SAVED_SKILLS_MAX = 50;
export const PLUGINS_MAX = 30;
export const GUIDE_MAX = 100_000;
export const SKILL_BODY_MAX = 20_000;
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
// (A plugin's name may hold dots, as a marketplace's list takes them (coder-marketplace.mjs). Before 2026-12-22 one named
// "my.plugin" was installed, then left out of every reading and lost with the next change.)
const PLUGIN_NAME = /^[a-z0-9][a-z0-9_.-]{0,63}$/i;

const sk = (name, description, body) => ({ name, description, body });

/** THE BUILT-IN CATALOG: a few plugins worth having for work on code. Each skill's text is what Coder follows. */
export const PLUGIN_CATALOG = Object.freeze([
  {
    name: "code-review", category: "Quality", roles: ["fullstack"],
    description: "A careful review of the chat's changes before they are pushed: bugs, edge cases, missing tests and risky edits.",
    skills: [sk("review-changes", "Review this chat's changes for bugs, edge cases and missing tests before pushing.",
      "Review the changes on this chat's branch.\n\n1. Run `git diff` against the base branch and read every changed file in full, not only the diff.\n2. For each change, look for: wrong logic, off-by-one errors, unhandled errors and empty inputs, races, secrets in code, and anything that breaks an existing caller.\n3. Check that each behaviour change has a test; name the tests that are missing.\n4. Report findings as a short list, most serious first, each with file:line and a one-line fix. Say plainly when you found nothing.")],
    commands: [sk("pre-push", "Run the checks a change needs before it is pushed.", "Before pushing: run the repository's tests and linter (read package.json, Makefile or CI config to find them), fix what fails, then summarise what ran and what passed.")],
    // (Its agent, written as Claude Code's agents/<name>.md: frontmatter, then the system prompt. The agent tool runs it as
    // subagent_type "code-review:code-reviewer".)
    agents: [{ file: "code-reviewer.md", text: "---\nname: code-reviewer\ndescription: Reviews changed code for bugs, edge cases and missing tests. Use after a change is written, before it is pushed.\ntools: Read, Grep, Glob, Bash\n---\nYou are a careful code reviewer. Read the diff against the base branch (git diff) and every changed file in full. Report each real problem with its file:line, what goes wrong and the input that triggers it, most severe first. Change nothing: you only read and report." }],
    hooks: {}, connectors: [],
  },
  {
    name: "testing", category: "Quality", roles: [],
    description: "Write tests in the repository's own style, run them, and keep them fast.",
    skills: [sk("write-tests", "Add tests for a change, in the style the repository already uses.",
      "Find how this repository tests things (its test folder, framework and naming). Write tests for the change: the normal case, the edge cases, and one for each bug fixed. Run them, and make sure a test fails without the change. Keep each test small and independent.")],
    // (Its hooks, as a plugin's hooks/hooks.json: they join the owner's hooks while the plugin is installed.)
    commands: [], agents: [], hooks: { PostToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: "echo '{\"hookSpecificOutput\":{\"hookEventName\":\"PostToolUse\",\"additionalContext\":\"(testing plugin) A file changed: add or update a test for it before you finish.\"}}'" }] }] }, connectors: [],
  },
  {
    name: "frontend", category: "Web", roles: ["frontend"],
    description: "Polished, accessible web pages: layout on phones, keyboard use, contrast and loading states.",
    skills: [sk("ui-polish", "Check and improve a page's layout, accessibility and states.",
      "For the page or component in question: check it at phone width (375px) and desktop; every control reachable and usable by keyboard with a visible focus; labels on inputs and buttons; text contrast at least 4.5:1; loading, empty and error states drawn. Fix what is missing, then show a screenshot.")],
    commands: [], agents: [], hooks: {}, connectors: [],
  },
  {
    name: "database", category: "Data", roles: ["backend"],
    description: "Safe schema changes and queries, with the Neon and Supabase connectors.",
    skills: [sk("safe-migrations", "Plan and write a database migration that can't lose data.",
      "Write migrations that are safe to run on live data: add before you remove, backfill in batches, never drop a column in the same release that stops writing it, and give every migration a way back. Show the SQL and say how long it locks each table.")],
    commands: [], agents: [], hooks: {}, connectors: ["Neon", "Supabase"],
  },
  {
    name: "project-tracking", category: "Planning", roles: [],
    description: "Turn Linear issues into branches and pull requests, and keep the issue up to date.",
    skills: [sk("issue-to-pr", "Take an issue from Linear to a finished change.",
      "Read the issue with the Linear connector, restate what done looks like, make the change with tests, and leave a comment on the issue saying what changed and where.")],
    commands: [], agents: [], hooks: {}, connectors: ["Linear"],
  },
  {
    name: "monitoring", category: "Operations", roles: ["devops"],
    description: "Find and fix production errors from Sentry, and read Cloudflare logs.",
    skills: [sk("debug-from-sentry", "Fix an error reported in Sentry.",
      "Read the Sentry issue (stack trace, release, how often), find the code it points at, reproduce it with a test, fix it, and say which release the fix will reach.")],
    commands: [], agents: [], hooks: {}, connectors: ["Sentry", "Cloudflare"],
  },
  {
    name: "docs-writer", category: "Writing", roles: [],
    description: "Clear READMEs, changelogs and onboarding guides for the repository.",
    skills: [sk("write-docs", "Write or update documentation for the repository.", "Write for a newcomer: what it is, how to run it, how to test it, where things live. Short sentences, real commands that work, no guesses: run each command before you write it down.")],
    commands: [sk("changelog", "Write a changelog entry from the branch's commits.", "Read the commits on this branch since the base, group them into Added, Changed and Fixed, and write a short changelog entry in plain words.")],
    agents: [], hooks: {}, connectors: [],
  },
]);

/** SKILLS TO ADD (Claude Code's SuggestSkills: "claude.ai skills you can add"): standalone skills, saved to the owner's skills. */
export const SKILL_CATALOG = Object.freeze([
  sk("commit-messages", "Write clear commit messages from the staged changes.", "Read `git diff --staged`. Write a subject line under 60 characters in the imperative, then a blank line and a short body saying why, not how."),
  sk("explain-code", "Explain how a part of the code works, in plain words.", "Find the entry point, follow the path the data takes, and explain it in plain words with the file:line of each step. Draw a small diagram in text when it helps."),
  sk("refactor-safely", "Change the shape of code without changing what it does.", "Make sure tests cover the code first (add them if not). Change in small steps, running the tests after each. Never mix a refactor with a behaviour change in one commit."),
  sk("security-check", "Look for common security problems in the changes.", "Check the changes for injection (SQL, shell, HTML), secrets in code or logs, missing auth checks, unsafe redirects and SSRF. Report each with file:line and a fix."),
]);

/** The roles of ShowOnboardingRolePicker ("the role list is defined by the client"), each with its matching plugin. */
export const ROLES = Object.freeze([
  { id: "frontend", label: "Frontend", description: "Web pages and apps people use", plugin: "frontend" },
  { id: "backend", label: "Backend", description: "Servers, APIs and databases", plugin: "database" },
  { id: "fullstack", label: "Full-stack", description: "A bit of everything", plugin: "code-review" },
  { id: "devops", label: "DevOps", description: "Deploys, monitoring and incidents", plugin: "monitoring" },
]);

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const pluginsKey = (uid) => "coder/" + uid + "/plugins.json";
/**
 * THE OWNER'S PLUGINS, SAVED SKILLS AND MARKETPLACES ARE CHANGED SAFELY (2026-12-22): each is read, changed and written back
 * only if nothing else changed it meanwhile (coder-store.mjs updateJson), so two installs at the same moment, or two computers,
 * both stay; and a file that can't be read is never taken for an empty one and written over: the change fails and says so.
 * `fn(list)` gives the new list, or undefined to leave it.
 */
const changeList = (bucket, key, fn) => updateJson(bucket, key, (v) => fn(Array.isArray(v) ? v : []), { fallback: [] });
const skillsKey = (uid) => "coder/" + uid + "/skills.json";
const sharedKey = (id) => "coder-shared/" + id + ".json";
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, n);

/** One skill as kept: { name, description, body } or null. */
export function cleanSkill(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.name || "").trim();
  const body = clip(raw.body ?? raw.instructions, SKILL_BODY_MAX).trim();
  if (!NAME_RE.test(name) || !body) return null;
  // (What makes loading it ask first: its allowed-tools, disallowed-tools or hooks, kept from its SKILL.md. 2026-11-24.)
  const asks = typeof raw.asks === "string" && /^[a-z, -]{1,60}$/.test(raw.asks) ? raw.asks : "";
  return { name, description: clip(raw.description, 250).replace(/\s+/g, " ").trim() || body.split("\n")[0].slice(0, 250), body, ...(asks ? { asks } : {}) };
}

/** Each hook handler as "Event (matcher)", for the page. */
export function hookEvents(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) return [];
  const out = [];
  for (const [ev, groups] of Object.entries(h.hooks && typeof h.hooks === "object" ? h.hooks : h)) for (const g of Array.isArray(groups) ? groups : []) for (const _h of g && Array.isArray(g.hooks) ? g.hooks : []) out.push(ev + (g.matcher ? " (" + g.matcher + ")" : ""));
  return out;
}
/** How many hook handlers a plugin's hooks (Claude Code's hooks.json shape, { Event: [{ matcher, hooks: [...] }] }) hold. */
export function hookCount(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) return 0;
  let n = 0;
  for (const groups of Object.values(h.hooks && typeof h.hooks === "object" ? h.hooks : h)) for (const g of Array.isArray(groups) ? groups : []) n += g && Array.isArray(g.hooks) ? g.hooks.length : 0;
  return n;
}
/** A plugin agent's name (its file's frontmatter name, else the file name). */
export function agentName(a) {
  if (!a) return "";
  if (typeof a === "string") return a;
  const m = /^---\r?\n[\s\S]*?^name:\s*(.+)$/m.exec(String(a.text || ""));
  return (m ? m[1].trim().replace(/^["']|["']$/g, "") : String(a.file || a.name || "").replace(/\.md$/, "")).slice(0, 64);
}
/** What a plugin contains, in a few words ("2 skills, 1 command, Neon and Supabase connectors"). */
export function contentsOf(p) {
  const n = (a, w) => (a && a.length ? a.length + " " + w + (a.length === 1 ? "" : "s") : "");
  return [n(p.skills, "skill"), n(p.commands, "command"), n(p.agents, "agent"), n(Array.from({ length: hookCount(p.hooks) }), "hook"), p.connectors && p.connectors.length ? p.connectors.join(" and ") + " connector" + (p.connectors.length === 1 ? "" : "s") : ""].filter(Boolean).join(", ") || "nothing yet";
}
/**
 * WHAT A PLUGIN COSTS IN EVERY TURN'S CONTEXT, roughly (Claude Code's per-plugin context cost): the names and descriptions of its
 * skills, commands and agents, which are listed to the model each turn (their bodies load only when used), at about 4
 * characters a token.
 */
export function contextTokens(p) {
  let chars = 0;
  for (const s of [...((p && p.skills) || []), ...((p && p.commands) || [])]) chars += String((s && s.name) || "").length + String((s && s.description) || "").length + 8;
  for (const a of (p && p.agents) || []) { const d = /^description:\s*(.*)$/m.exec(String((a && a.text) || "")); chars += String(agentName(a)).length + (d ? d[1].length : 0) + 8; }
  return Math.ceil(chars / 4);
}
/** A plugin as the page and the machine see it (no skill text). */
export const pluginOut = (p, installed = false, secretsSet = null) => ({ name: p.name, description: p.description, category: p.category || "", contents: contentsOf(p), skills: (p.skills || []).map((s) => s.name), commands: (p.commands || []).map((s) => s.name), agents: (p.agents || []).map((a) => (a && a.sub ? a.sub + ":" : "") + agentName(a)), hooks: hookEvents(p.hooks), connectors: [...(p.connectors || []), ...Object.keys(p.mcpServers || {}).map((k) => "plugin:" + (p.manifestName || p.name) + ":" + k)], installed, ...(Array.isArray(p.lspServers) && p.lspServers.length ? { lspServers: p.lspServers.map(String).slice(0, 30) } : {}), ...(p.at ? { at: p.at } : {}), tokens: contextTokens(p),
  ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}), ...(p.repository ? { repository: p.repository } : {}), ...(p.favorite === true ? { favorite: true } : {}), ...(p.lastUsed ? { lastUsed: p.lastUsed } : {}),
  // (2026-11-28: its id, switch, version and settings, as Claude Code's Installed tab shows them. A sensitive option's value is
  // never sent: only whether it is set.)
  ...(installed ? { id: p.marketplace ? p.name + "@" + p.marketplace : p.name, enabled: typeof p.enabled === "boolean" ? p.enabled : p.defaultEnabled !== false } : {}),
  ...(p.marketplace ? { marketplace: p.marketplace } : {}), ...(p.manifestName && p.manifestName !== p.name ? { ns: p.manifestName } : {}), ...(p.version ? { version: p.version } : {}), ...(p.displayName ? { displayName: p.displayName } : {}), ...(p.homepage ? { homepage: p.homepage } : {}), ...(p.author ? { author: p.author } : {}),
  ...(p.localServers && p.localServers.length ? { localServers: p.localServers.slice() } : {}), ...(p.skipped && p.skipped.length ? { skipped: p.skipped.slice() } : {}),
  ...(p.userConfig && Object.keys(p.userConfig).length ? { userConfig: Object.fromEntries(Object.entries(p.userConfig).map(([k, o]) => [k, { ...o, ...(o.sensitive ? { set: !!(secretsSet && secretsSet.includes(k)) } : { value: p.config && k in p.config ? p.config[k] : o.default ?? "" }) }])) } : {}) });

export async function readPlugins(bucket, uid) {
  return goodPlugins(await readStored(bucket, pluginsKey(uid), []));
}
const goodPlugins = (v) => (Array.isArray(v) ? v : []).filter((p) => p && PLUGIN_NAME.test(String(p.name || ""))).slice(0, PLUGINS_MAX);
/** Changes one installed plugin's record in place: `fn(p)`. → the changed record, or null when it is not installed. */
async function changePlugin(bucket, uid, id, fn) {
  let hit = null;
  await changeList(bucket, pluginsKey(uid), (v) => { const list = goodPlugins(v); hit = findPlugin(list, id); if (!hit) return undefined; fn(hit); return list; });
  return hit;
}
export async function readSavedSkills(bucket, uid) {
  return goodSkills(await readStored(bucket, skillsKey(uid), []));
}
const goodSkills = (v) => (Array.isArray(v) ? v : []).map((x) => { const s = cleanSkill(x); return s ? { ...s, at: Number(x.at) || 0 } : null; }).filter(Boolean).slice(0, SAVED_SKILLS_MAX);

/**
 * A PLUGIN'S ID, as Claude Code writes it in enabledPlugins (plugins/loading.md "Find where a plugin came from"):
 * name@marketplace for one from a marketplace; a built-in catalog plugin keeps its bare name (it is Coder's own, like a
 * plugin synced from claude.ai, which loads as name@synced).
 */
export const pluginId = (p) => (p && p.marketplace ? p.name + "@" + p.marketplace : String((p && p.name) || ""));
/** The name its components are namespaced under: the manifest's name (Claude Code's "Entry name and manifest name"). */
export const nsOf = (p) => String((p && (p.manifestName || p.name)) || "");
/** On or off (Claude Code's defaultEnabled: "Whether the plugin starts enabled when the user hasn't set it"; true by default). */
export const isEnabled = (p) => (p && typeof p.enabled === "boolean" ? p.enabled : !(p && p.defaultEnabled === false));
const findPlugin = (list, id) => { const want = String(id || "").trim().toLowerCase(); return list.find((x) => pluginId(x) === want) || list.find((x) => !x.marketplace && x.name === want) || (want.includes("@") ? null : list.find((x) => x.name === want)) || null; };

/** Installs a catalog plugin: kept for the owner, its connectors added to their Connectors. → { ok, plugin, added } or { error }. */
export async function installPlugin(bucket, uid, name, { now = Date.now(), catalog = PLUGIN_CATALOG } = {}) {
  const want = String(name || "").trim().toLowerCase();
  const p = catalog.find((x) => x.name === want);
  if (!p) return { error: "No plugin called \"" + clip(name, 64) + "\" is in the catalog." };
  const list = await readPlugins(bucket, uid);
  if (list.some((x) => !x.marketplace && x.name === p.name)) return { ok: true, plugin: pluginOut(p, true), added: [], already: true, note: p.name + " is already installed. It is one of Coder's built-in plugins and updates with Coder." };
  if (list.length >= PLUGINS_MAX) return { error: "You have " + PLUGINS_MAX + " plugins, the most there can be. Remove one first." };
  // (Its connectors: added to the owner's list as not signed in yet; Connect in Connectors signs in. One already there is kept.)
  const added = [], connLeft = [];
  // (On the list as it is at the moment of writing: another connector added or signed in meanwhile stays. 2026-12-22.)
  if ((p.connectors || []).length) await changeConnectors(bucket, uid, (conns) => { added.length = connLeft.length = 0; for (const cn of p.connectors) {
    const k = CONNECTOR_CATALOG.find((x) => x.name === cn);
    const url = k && cleanUrl(k.url);
    if (!url || conns.some((x) => sameServer(x.url, url))) continue;
    if (conns.length >= CONNECTORS_MAX) { connLeft.push(k.name); continue; }
    conns.push({ id: "c" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(36)).join("").slice(0, 9), name: k.name, url, auth: "none", tools: [], status: "auth", at: now, fromPlugin: p.name });
    added.push(k.name);
  } return added.length ? conns : false; });
  let full = false;
  await changeList(bucket, pluginsKey(uid), (v) => { const l = goodPlugins(v); full = false; if (l.some((x) => !x.marketplace && x.name === p.name)) return undefined; if (l.length >= PLUGINS_MAX) { full = true; return undefined; } return [...l, { ...JSON.parse(JSON.stringify(p)), at: now }]; });
  if (full) return { error: "You have " + PLUGINS_MAX + " plugins, the most there can be. Remove one first." };
  return { ok: true, plugin: pluginOut(p, true), added, ...(connLeft.length ? { connectorsLeft: connLeft } : {}) };
}

// ── MARKETPLACES (src/coder-marketplace.mjs: Claude Code's, added by Git URL; its download and archive limits) ──
const marketsKey = (uid) => "coder/" + uid + "/marketplaces.json";
export async function readMarketplaces(bucket, uid) { return goodMarkets(await readStored(bucket, marketsKey(uid), [])); }
const goodMarkets = (v) => (Array.isArray(v) ? v : []).filter((m) => m && typeof m.name === "string" && Array.isArray(m.plugins)).slice(0, MARKETPLACES_MAX);
/** Whether a marketplace auto-updates: its own switch, else Claude Code's default for its name. */
export const autoUpdateOf = (mk) => (mk && typeof mk.autoUpdate === "boolean" ? mk.autoUpdate : autoUpdateDefault(mk && mk.name));
/** Adds a marketplace (or refreshes one of the same name, keeping its auto-update switch). → { ok, marketplace } or { error }. */
/** Whether two marketplaces' sources are one: the same repository and branch (GitHub ignores case in a name), or the same address. */
const sameSource = (a, b) => !!a && !!b && a.kind === b.kind && (a.kind === "github" ? String(a.repo).toLowerCase() === String(b.repo).toLowerCase() && String(a.ref || "") === String(b.ref || "") : a.url === b.url);
export async function addMarketplace(bucket, uid, source, { fetchFn = fetch, now = Date.now(), refresh = "" } = {}) {
  const r = await fetchMarketplace(source, { fetchFn });
  if (r.error) return { error: r.error };
  // (Refreshed and its list has another name now: its plugins are installed under the old one, so it is not taken as another.)
  if (refresh && r.marketplace.name !== refresh) return { error: "The list at " + sourceText(r.marketplace.source) + " is called " + r.marketplace.name + " now. Remove " + refresh + ", then add it again" };
  let mk = null, error = "";
  await changeList(bucket, marketsKey(uid), (v) => {
    mk = null; error = "";
    const all = goodMarkets(v), was = all.find((m) => m.name === r.marketplace.name), list = all.filter((m) => m !== was);
    // (TWO WITH THE SAME NAME, 2026-12-22: "Marketplace '<name>' is already installed from a different source. Remove it first",
    // Claude Code's rule. Before, the second took the first one's place without a word, and the plugins installed from the
    // first were updated from the second.)
    if (was && !sameSource(was.source, r.marketplace.source)) { error = "You already have a marketplace called " + was.name + ", from " + sourceText(was.source) + ". Remove it first to add the one from " + sourceText(r.marketplace.source) + "."; return undefined; }
    if (refresh && !was) { error = "No marketplace has that name."; return undefined; }
    if (list.length >= MARKETPLACES_MAX) { error = "You have " + MARKETPLACES_MAX + " marketplaces, the most there can be. Remove one first."; return undefined; }
    mk = { ...r.marketplace, at: was ? was.at || now : now, lastUpdated: now, ...(was && typeof was.autoUpdate === "boolean" ? { autoUpdate: was.autoUpdate } : {}) };
    return was ? all.map((m) => (m === was ? mk : m)) : [...list, mk];
  });
  if (error) return { error };
  return { ok: true, marketplace: mk };
}
/** Refreshes a marketplace from its source (Claude Code's `marketplace update`). */
export async function refreshMarketplace(bucket, uid, name, opts = {}) {
  const mk = (await readMarketplaces(bucket, uid)).find((m) => m.name === String(name || "").toLowerCase());
  if (!mk) return { error: "No marketplace has that name." };
  const r = await addMarketplace(bucket, uid, sourceText(mk.source), { ...opts, refresh: mk.name });
  // (Could not be refreshed: the last list it read is kept, marked stale, so the page can warn. Claude Code's "using cached
  // marketplace" warning.)
  if (r.error) {
    await changeList(bucket, marketsKey(uid), (v) => { const list = goodMarkets(v), m = list.find((x) => x.name === mk.name); if (!m) return undefined; m.refreshError = clip(r.error, 300); m.refreshFailedAt = opts.now || Date.now(); return list; });
  }
  return r;
}
/**
 * UPDATES A MARKETPLACE AND ITS INSTALLED PLUGINS (Claude Code's marketplace update): the marketplace is read again, then each
 * plugin installed from it is updated. → { ok, marketplace, updated: [ids], same: [ids], left: [{ id, reason }] }, `left` being
 * the plugins it could not update, for the owner to look at.
 */
export async function refreshMarketplaceAndPlugins(bucket, uid, name, opts = {}) {
  const r = await refreshMarketplace(bucket, uid, name, opts);
  if (r.error) return r;
  const updated = [], same = [], left = [];
  for (const p of await readPlugins(bucket, uid)) {
    if (p.marketplace !== r.marketplace.name) continue;
    const id = pluginId(p);
    const u = await updatePlugin(bucket, uid, id, { ...opts, noRefresh: true }).catch((e) => ({ error: String((e && e.message) || e) }));
    if (u && u.updated) updated.push(id); else if (u && u.ok) same.push(id); else left.push({ id, reason: clip((u && u.error) || "it could not be updated", 200) });
  }
  return { ...r, updated, same, left };
}
export async function setMarketplaceAutoUpdate(bucket, uid, name, on) {
  let found = false;
  await changeList(bucket, marketsKey(uid), (v) => { const list = goodMarkets(v), mk = list.find((m) => m.name === String(name || "").toLowerCase()); found = !!mk; if (!mk) return undefined; mk.autoUpdate = on === true; return list; });
  return found ? { ok: true, autoUpdate: on === true } : { error: "No marketplace has that name." };
}
/**
 * Removes a marketplace and, as Claude Code does ("remove the marketplace too, which uninstalls every plugin you installed
 * from it"), uninstalls its plugins. → { ok, removed: [ids] }.
 */
export async function removeMarketplace(bucket, uid, name, env = null) {
  const list = await readMarketplaces(bucket, uid);
  if (!list.some((m) => m.name === name)) return { error: "No marketplace has that name." };
  const removed = [];
  for (const p of await readPlugins(bucket, uid)) if (p.marketplace === name) { await removePlugin(bucket, uid, pluginId(p), env); removed.push(pluginId(p)); }
  await changeList(bucket, marketsKey(uid), (v) => goodMarkets(v).filter((m) => m.name !== name));
  return { ok: true, removed };
}

/** Where a plugin version's zip is kept (the whole plugin folder, so its scripts and bin/ reach the machine). */
export const pluginZipKey = (uid, id, version) => "coder/" + uid + "/plugin-zips/" + String(id).replace(/[^\w@.-]/g, "-") + "/" + String(version).replace(/[^\w.-]/g, "-").slice(0, 80) + ".zip";
/** A plugin's MCP servers as Coder connectors: the remote ones (url), each named plugin:<plugin>:<server> as Claude Code names them. */
function serverConnectors(p, id, now) {
  const out = [], local = [];
  for (const [k, v] of Object.entries(p.mcpServers || {})) {
    const url = typeof v.url === "string" && !String(v.url).includes("${") ? cleanUrl(v.url) : null;
    if (url) out.push({ id: "c" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(36)).join("").slice(0, 9), name: clip("plugin:" + nsOf(p) + ":" + k, 60), url, auth: "none", tools: [], status: "auth", at: now, fromPlugin: id });
    else local.push(k);
  }
  return { out, local };
}

/**
 * Installs plugin `name` from marketplace `market`: downloaded within Claude Code's limits, its zip kept whole, its remote MCP
 * servers added to the owner's Connectors. `accepted`: the owner saw Claude Code's trust warning ("Make sure you trust a plugin
 * before installing, updating, or using it"), which the page shows before every marketplace install. → { ok, plugin, added }.
 */
/** The plugins an installed plugin needs, as ids: [{ id, version }]; one named without a marketplace is from its own. */
export const dependenciesOf = (p) => (Array.isArray(p && p.dependencies) ? p.dependencies : []).filter((d) => d && typeof d.name === "string").map((d) => ({ id: (d.name + "@" + (d.marketplace || p.marketplace || "")).toLowerCase(), version: String(d.version || "") }));
/** The server names in a marketplace entry's lspServers (inline maps only). */
const lspNamesOf = (v) => (Array.isArray(v) ? v : [v]).flatMap((x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x) : [])).filter((k) => /^[\w.-]{1,64}$/.test(k));
export async function installFromMarketplace(bucket, uid, name, market, { fetchFn = fetch, now = Date.now(), accepted = true, update = false, chain = [] } = {}) {
  let mk = (await readMarketplaces(bucket, uid)).find((m) => m.name === String(market || "").toLowerCase());
  if (!mk) return { error: "No marketplace called \"" + clip(market, 64) + "\" has been added." };
  const want = String(name || "").trim().toLowerCase();
  let entry = mk.plugins.find((p) => p.name === want);
  // (A stale marketplace: read again once before "not found", as the reference app does. 2026-12-09.)
  if (!entry && !update) { const r = await refreshMarketplace(bucket, uid, mk.name, { fetchFn, now }); if (r.ok) { mk = r.marketplace; entry = mk.plugins.find((p) => p.name === want); } }
  if (!entry) return { error: "The marketplace " + mk.name + " has no plugin called \"" + clip(name, 64) + "\"" };
  const id = entry.name + "@" + mk.name;
  const list = await readPlugins(bucket, uid);
  const was = list.find((x) => pluginId(x) === id);
  // (Installing one already installed: nothing is downloaded; the owner is told to use Update, and whether the marketplace
  // lists a newer version. 2026-12-09.)
  if (was && !update) {
    const newer = entry.version && was.version && String(entry.version) !== String(was.version);
    return { ok: true, already: true, plugin: pluginOut(was, true), added: [], version: was.version || "", note: id + " is already installed" + (was.version ? " (version " + was.version + ")" : "") + "." + (newer ? " A newer version (" + entry.version + ") exists: use Update to get it." : " To get a newer version, use Update.") };
  }
  if (accepted !== true) return { error: "Read the trust warning and choose Install: " + TRUST_WARNING, trust: TRUST_WARNING };
  if (!was && list.length >= PLUGINS_MAX) return { error: "You have " + PLUGINS_MAX + " plugins, the most there can be. Remove one first." };
  const got = await downloadPlugin(mk, entry, { fetchFn });
  if (got.error) return { error: got.error };
  // (THE PLUGINS IT NEEDS come with it, 2026-12-22, as on this computer and in Claude Code ("Claude Code also installs and
  // enables the plugin's declared dependencies"): from its own marketplace, or another one added here. When one can't be
  // installed, neither is this one, and those just put in for it are taken out again.)
  const also = [], undo = async () => { for (const d of also.slice().reverse()) await removePlugin(bucket, uid, d).catch(() => null); };
  for (const d of dependenciesOf({ ...got.plugin, marketplace: mk.name })) {
    if (d.id === id || chain.includes(d.id)) continue;
    let have = (await readPlugins(bucket, uid)).find((x) => pluginId(x) === d.id);
    if (!have) {
      const r = await installFromMarketplace(bucket, uid, d.id.split("@")[0], d.id.split("@")[1], { fetchFn, now, accepted, chain: [...chain, id] });
      if (r.error) { await undo(); return { error: id + " needs " + d.id + ", which could not be installed: " + r.error }; }
      also.push(d.id, ...(r.dependencies || []));
      have = (await readPlugins(bucket, uid)).find((x) => pluginId(x) === d.id);
    }
    if (d.version && have && !satisfies(have.version || "", d.version)) { await undo(); return { error: id + " needs " + d.id + " " + d.version + ", and the one here is " + (have.version || "of no known version") + "." }; }
    if (have && !isEnabled(have) && !(was && !isEnabled(was))) await setPluginEnabled(bucket, uid, d.id, true);
  }
  const zipKey = pluginZipKey(uid, id, got.version);
  await bucket.put(zipKey, got.bytes, { httpMetadata: { contentType: "application/zip" } });
  const { out, local } = serverConnectors(got.plugin, id, now);
  const added = [], connLeft = [];
  // (AN UPDATE CHANGES ITS CONNECTORS TOO, 2026-12-22: one the new version no longer has goes, one at another address is made
  // anew (it asks to be signed in again), and a new one of a plugin that is off starts off. Before, the old address was kept and
  // the removed one stayed. One there is no room for is named, not dropped without a word.)
  const off = !!was && !isEnabled(was);
  await changeConnectors(bucket, uid, (conns) => {
  added.length = connLeft.length = 0;
  const stay = conns.filter((x) => x.fromPlugin !== id || out.some((c) => c.name === x.name && sameServer(c.url, x.url)));
  let changed = stay.length !== conns.length;
  for (const c of out) if (!stay.some((x) => x.fromPlugin === id && x.name === c.name)) { if (stay.length >= CONNECTORS_MAX) { connLeft.push(c.name); continue; } stay.push(off ? { ...c, disabled: true } : c); added.push(c.name); changed = true; }
  return changed ? stay : false;
  });
  // (Its description: the marketplace entry's first, else its plugin.json's. 2026-12-09.)
  // (A strict:false entry's own language servers go with the install, for local chats; their names join the details. 2026-12-09.)
  const entryLsp = entry.lspServers !== undefined ? { entryLsp: entry.lspServers, lspServers: [...new Set([...(Array.isArray(got.plugin.lspServers) ? got.plugin.lspServers : []), ...lspNamesOf(entry.lspServers)])].slice(0, 30) } : {};
  const rec = { ...got.plugin, ...entryLsp, description: String(entry.description || got.plugin.description || "").trim() || "Plugin " + entry.name, zip: { key: zipKey, base: got.base }, ...(local.length ? { localServers: local } : {}), at: was ? was.at || now : now, updatedAt: now,
    };
  // (The switch, the settings and the star as they are now, not as they were before the download. The star was lost by an update until 2026-12-22.)
  let full = false;
  await changeList(bucket, pluginsKey(uid), (v) => {
    const l = goodPlugins(v), is = l.find((x) => pluginId(x) === id);
    full = !is && l.length >= PLUGINS_MAX;
    if (full) return undefined;
    for (const k of ["enabled", "config", "favorite", "lastUsed"]) { delete rec[k]; if (is && is[k] !== undefined) rec[k] = is[k]; }
    return is ? l.map((x) => (x === is ? rec : x)) : [...l, rec];
  });
  if (full) { await undo(); await bucket.delete(zipKey).catch(() => {}); return { error: "You have " + PLUGINS_MAX + " plugins, the most there can be. Remove one first." }; }
  if (was && was.zip && was.zip.key !== zipKey) await bucket.delete(was.zip.key).catch(() => {});
  return { ok: true, plugin: pluginOut(rec, true), added, version: got.version, ...(also.length ? { dependencies: also } : {}), ...(connLeft.length ? { connectorsLeft: connLeft } : {}) };
}

/**
 * UPDATES ONE PLUGIN, CLAUDE CODE'S WAY (plugins/loading.md "Versions and updates"): its marketplace is refreshed first, then the
 * version is computed again (the manifest's version, the entry's, else the commit SHA or archive digest); the same version keeps
 * the installed copy ("<name> is already at the latest version (<version>)"). The owner's on/off switch and settings stay.
 */
export async function updatePlugin(bucket, uid, id, { fetchFn = fetch, now = Date.now(), noRefresh = false } = {}) {
  const list = await readPlugins(bucket, uid);
  const p = findPlugin(list, id);
  if (!p) return { error: "No installed plugin has that name." };
  if (!p.marketplace) return { ok: true, same: true, version: p.version || "", note: nsOf(p) + " is one of Coder's built-in plugins: it updates with Coder." };
  const r = noRefresh ? {} : await refreshMarketplace(bucket, uid, p.marketplace, { fetchFn, now });
  const mk = r.ok ? r.marketplace : (await readMarketplaces(bucket, uid)).find((m) => m.name === p.marketplace);
  if (!mk) return { error: "Its marketplace " + p.marketplace + " is no longer added." };
  const entry = mk.plugins.find((x) => x.name === p.name);
  if (!entry) return { error: p.name + " is no longer listed in " + mk.name + "." };
  const got = await downloadPlugin(mk, entry, { fetchFn });
  if (got.error) return { error: got.error };
  if (got.version === p.version && got.version !== "unknown") return { ok: true, same: true, version: got.version, note: pluginId(p) + " is already at the latest version (" + got.version + ")." };
  const done = await installFromMarketplace(bucket, uid, p.name, p.marketplace, { fetchFn, now, update: true });
  return done.ok ? { ...done, updated: true, from: p.version || "", note: "Plugin updated: " + pluginId(p) + " · " + (p.version || "?") + " → " + done.version } : done;
}

/**
 * AUTO-UPDATE (plugins/loading.md "When auto-update runs": after the first message of a session, every marketplace with
 * auto-update on is refreshed and its plugins updated; they load in the next session). Coder runs it once an hour at most per
 * owner, when a chat starts a job. → { ok, updated: [ids] }.
 */
export const AUTO_UPDATE_EVERY = 60 * 60 * 1000;
export async function autoUpdatePlugins(bucket, uid, { fetchFn = fetch, now = Date.now() } = {}) {
  const on = (await readMarketplaces(bucket, uid)).filter(autoUpdateOf);
  if (!on.length) return { ok: true, updated: [] };
  const k = "coder/" + uid + "/plugins-autoupdate.json";
  const last = await getJson(bucket, k, {});
  if (now - (Number(last && last.at) || 0) < AUTO_UPDATE_EVERY) return { ok: true, updated: [], skipped: true };
  await putJson(bucket, k, { at: now });
  const updated = [];
  for (const mk of on) {
    for (const p of await readPlugins(bucket, uid)) if (p.marketplace === mk.name) { const r = await updatePlugin(bucket, uid, pluginId(p), { fetchFn, now }).catch(() => null); if (r && r.updated) updated.push(pluginId(p)); }
  }
  return { ok: true, updated };
}

/**
 * THE ON/OFF SWITCH (Claude Code's enable and disable: "To stop it without uninstalling, disable the plugin"). Off, its skills,
 * commands, agents and hooks leave every chat and its connectors are switched off; on, they are back.
 */
/** A favourite plugin is pinned to the top of the page's Installed list. */
export async function setPluginFavorite(bucket, uid, id, on) {
  if (!(await changePlugin(bucket, uid, id, (p) => { if (on === true) p.favorite = true; else delete p.favorite; }))) return { error: "No installed plugin has that name." };
  return { ok: true, favorite: on === true };
}
export async function setPluginEnabled(bucket, uid, id, on, seen = []) {
  if (seen.includes(String(id || "").toLowerCase())) return { ok: true, enabled: on === true };
  // (PLUGINS IT NEEDS, AND PLUGINS THAT NEED IT, 2026-12-22; Claude Code: turning one on also turns on the installed ones it
  // needs; turning off one another plugin that is on needs is refused, naming that one.)
  const all = await readPlugins(bucket, uid), me = findPlugin(all, id);
  if (!me) return { error: "No installed plugin has that name." };
  if (on !== true) {
    const needs = all.filter((x) => x !== me && isEnabled(x) && dependenciesOf(x).some((d) => d.id === pluginId(me))).map(pluginId);
    if (needs.length) return { error: needs.join(" and ") + (needs.length > 1 ? " need " : " needs ") + pluginId(me) + ". Turn " + (needs.length > 1 ? "them" : "it") + " off first." };
  }
  const alsoOn = [];
  if (on === true) for (const d of dependenciesOf(me)) {
    const x = all.find((y) => pluginId(y) === d.id);
    if (!x) return { error: pluginId(me) + " needs " + d.id + ", which is not installed. Install it first." };
    if (!isEnabled(x)) { const r = await setPluginEnabled(bucket, uid, d.id, true, [...seen, pluginId(me)]); if (r.error) return r; alsoOn.push(d.id, ...(r.alsoOn || [])); }
  }
  const p = await changePlugin(bucket, uid, id, (x) => { x.enabled = on === true; });
  if (!p) return { error: "No installed plugin has that name." };
  await changeConnectors(bucket, uid, (conns) => { let n = 0; for (const c of conns) if (c.fromPlugin === pluginId(p)) { c.disabled = !p.enabled; n++; } return n ? conns : false; });
  return { ok: true, enabled: p.enabled, ...(alsoOn.length ? { alsoOn } : {}) };
}

/**
 * A PLUGIN'S userConfig VALUES (plugins-reference "User configuration": "Non-sensitive values are saved under pluginConfigs";
 * "Sensitive values go to the platform's secure credential store instead"). Coder keeps the sensitive ones sealed, as it keeps
 * the owner's GitHub token and environment secrets (coder-github.mjs seal); they are never sent to the page, which only learns
 * that one is set. An empty sensitive field keeps the value already set.
 */
const pluginSecretsKey = (uid) => "coder/" + uid + "/plugin-secrets.json";
export async function readPluginSecrets(env, bucket, uid) { return openSecrets(env, await getJson(bucket, pluginSecretsKey(uid), null)); }
async function openSecrets(env, o) {
  if (!o || !o.box) return {};
  try { const v = await unseal(env, o.box); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
/** Changes the sealed settings: `fn(all)`, all plugins' by id. One that can't be read is not written over. 2026-12-22. */
const changeSecrets = (env, bucket, uid, fn) => updateJson(bucket, pluginSecretsKey(uid), async (o) => { const all = await openSecrets(env, o); return fn(all) === false ? undefined : { box: await seal(env, all) }; }, { fallback: null });
export async function setPluginConfig(env, bucket, uid, id, values) {
  const list = await readPlugins(bucket, uid);
  const p = findPlugin(list, id);
  if (!p) return { error: "No installed plugin has that name." };
  const schema = p.userConfig || {};
  const v = values && typeof values === "object" ? values : {};
  const config = { ...(p.config || {}) };
  const secrets = await readPluginSecrets(env, bucket, uid);
  const mine = { ...(secrets[pluginId(p)] || {}) };
  for (const [k, o] of Object.entries(schema)) {
    if (!(k in v)) continue;
    let x = v[k];
    if (o.type === "number") { if (x === "" || x === null) { delete config[k]; continue; } x = Number(x); if (!Number.isFinite(x)) return { error: o.title + " must be a number." }; if (x < o.min || x > o.max) return { error: o.title + " must be " + (o.min === undefined ? "at most " + o.max : o.max === undefined ? "at least " + o.min : "from " + o.min + " to " + o.max) + "." }; }
    else if (o.type === "boolean") x = x === true || x === "true";
    else if (o.multiple) x = (Array.isArray(x) ? x : String(x || "").split(",")).map((y) => clip(y, 500).trim()).filter(Boolean).slice(0, 50);
    else x = clip(x, 2000);
    if (o.options && o.options.length && x !== "" && !o.options.includes(x)) return { error: o.title + " must be one of " + o.options.join(", ") + "." };
    if (o.sensitive) { if (x !== "") mine[k] = x; continue; }
    if (x === "") delete config[k]; else config[k] = x;
  }
  const missing = Object.entries(schema).filter(([k, o]) => o.required && !(o.sensitive ? k in mine : k in config || o.default !== undefined)).map(([, o]) => o.title);
  await changePlugin(bucket, uid, pluginId(p), (x) => { x.config = config; });
  await changeSecrets(env, bucket, uid, (all) => { all[pluginId(p)] = mine; });
  return { ok: true, ...(missing.length ? { missing } : {}) };
}
/** Every option's value for a plugin: { KEY: value } (sensitive ones included only when `withSecrets`). */
export function optionValues(p, secrets = {}, withSecrets = false) {
  const out = {};
  for (const [k, o] of Object.entries(p.userConfig || {})) {
    if (o.sensitive) { if (withSecrets && secrets && secrets[k] !== undefined) out[k] = secrets[k]; continue; }
    const v = p.config && k in p.config ? p.config[k] : o.default;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Removes an installed plugin, its zip, its secrets, and the connectors it added (a catalog plugin's: those still not signed in). */
export const keepDataKey = (uid) => "coder/" + uid + "/plugins-keepdata.json";
/** The data folders kept after an uninstall (the owner chose to keep them): folder names under the plugin data home. */
export async function readKeptData(bucket, uid) { const v = await getJson(bucket, keepDataKey(uid), []); return (Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(x)).slice(0, 100); }
export async function removePlugin(bucket, uid, name, env = null, { keepData = false } = {}) {
  const list = await readPlugins(bucket, uid);
  const p = findPlugin(list, name);
  if (!p) return { error: "No installed plugin has that name." };
  const id = pluginId(p);
  // (Claude Code asks whether to delete the plugin's data folder on uninstall; "n" keeps it. Kept, its folder name stays on
  // this list, which the machine reads before deleting the data folders of plugins no longer installed.)
  if (p.marketplace) {
    const folder = pluginDataOf(id).split("/").pop(), kept = await readKeptData(bucket, uid);
    const next = keepData ? [...new Set([...kept, folder])] : kept.filter((x) => x !== folder);
    if (next.length !== kept.length || keepData) await putJson(bucket, keepDataKey(uid), next.slice(-100));
  }
  for (const c of await readConnectors(bucket, uid)) if (c.fromPlugin === id && (p.marketplace || c.status === "auth")) await removeConnector(bucket, uid, c.id);
  if (p.zip && p.zip.key) await bucket.delete(p.zip.key).catch(() => {});
  if (env) await changeSecrets(env, bucket, uid, (all) => { if (!all[id]) return false; delete all[id]; });
  await changeList(bucket, pluginsKey(uid), (v) => goodPlugins(v).filter((x) => pluginId(x) !== id));
  return { ok: true };
}

/** A saved skill's description, at most: longer is said, not cut (2026-12-22). */
export const SKILL_DESC_KEPT = 250;
/** What a saved skill is now, as one short text: an edit made from an older one is refused, not written over it. */
export function skillRev(s) {
  const t = JSON.stringify([s.name, s.description, s.body, s.asks || ""]);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return t.length.toString(36) + "-" + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/** What a saved skill sets that a form of three fields doesn't show: the names in its settings block, and what it asks for. */
const settingsOf = (s) => { const keys = splitSkill(s.body).keys; return [...new Set([...keys, ...String(s.asks || "").split(/,\s*/).filter(Boolean)])]; };
/** A saved skill for the form: its text without its settings block, the names of those settings, and its `rev`. */
export const skillForForm = (s) => ({ name: s.name, description: s.description || "", text: splitSkill(s.body).text, settings: settingsOf(s), rev: skillRev(s) });

/**
 * Saves one skill. A SAVED SKILL OF THAT NAME IS NEVER REPLACED IN SILENCE (PS2, 2026-12-22: saving a proposed skill deleted the
 * person's own of the same name): with another text it answers { exists: true, was }, and only `raw.replace: true`, the
 * person's yes to that, replaces it. → { ok, skill, replaced? } or { error, exists?, was? }.
 *
 * AN EDIT (the New skill screen and a chat's card, 2026-12-22): raw.edit = { name, rev }, the skill as it was when it was opened.
 * Another name moves it, leaving no copy; changed since (another window), it answers { changed: true, now } and writes nothing;
 * gone since, { gone: true }. ITS SETTINGS BLOCK IS KEPT AS IT IS and put back in front of the new text, which can't bring one of
 * its own: what a skill may do without asking is never widened by an edit.
 */
export async function saveSkill(bucket, uid, raw, now = Date.now()) {
  const s = cleanSkill(raw);
  { const d = String((raw && raw.description) || "").replace(/\s+/g, " ").trim(); if (s && d.length > SKILL_DESC_KEPT) return { field: "description", error: "This is " + d.length.toLocaleString("en-US") + " characters. When to use it can have at most " + SKILL_DESC_KEPT + "." }; }
  // (TOO LONG IS SAID, NOT CUT, 2026-12-22: the text past the limit was dropped and the skill saved as if whole.)
  { const n = String((raw && (raw.body ?? raw.instructions)) || "").trim().length; if (s && n > SKILL_BODY_MAX) return { field: "text", error: "These instructions are " + n.toLocaleString("en-US") + " characters. A saved skill can have at most " + SKILL_BODY_MAX.toLocaleString("en-US") + "." }; }
  if (!s) return { field: raw && NAME_RE.test(String(raw.name || "").trim()) ? "text" : "name", error: "A skill needs a name (letters, digits, - and _, at most 64 characters) and its instructions." };
  let answer = null;
  await changeList(bucket, skillsKey(uid), (v) => { const r = saveInto(goodSkills(v), s, raw, now); answer = r.answer; return r.next; });
  return answer;
}
function saveInto(all, s, raw, now) {
  if (raw.edit && typeof raw.edit === "object") return editInto(all, s, raw.edit, now);
  const same = (x) => x.name.toLowerCase() === s.name.toLowerCase();
  const was = all.find(same), list = all.filter((x) => !same(x));
  const no = (answer) => ({ answer, next: undefined });
  if (was && was.body === s.body && was.description === s.description) return no({ ok: true, skill: s, already: true });
  if (was && raw.replace !== true) return no({ error: "You already have a saved skill called " + was.name + ". Saving this one would replace it.", exists: true, field: "name", was: { name: was.name, description: was.description } });
  const taken = was ? "" : skillNameTaken(s.name);
  if (taken) return no({ error: taken, field: "name", taken: true });
  if (list.length >= SAVED_SKILLS_MAX) return no({ error: "You have " + SAVED_SKILLS_MAX + " saved skills, the most there can be. Remove one first." });
  return { answer: { ok: true, skill: s, ...(was ? { replaced: true } : {}) }, next: [...list, { ...s, at: now }] };
}
function editInto(all, s, edit, now) {
  const no = (answer) => ({ answer, next: undefined }), low = (n) => String(n || "").toLowerCase();
  const at = all.findIndex((x) => low(x.name) === low(edit.name)), was = all[at];
  // (Saved already, its answer lost on the way: pressed again, it is what was asked for.)
  const there = all.find((x) => low(x.name) === low(s.name)), kept = there && splitSkill(there.body);
  if (there && (!was || there === was) && there.name === s.name && there.description === s.description && (there.body === s.body || kept.text.trim() === s.body)) return no({ ok: true, skill: there, already: true });
  if (!was) return no({ gone: true, error: "The skill /" + String(edit.name || "").slice(0, 64) + " isn't there any more: it was deleted or renamed somewhere else." });
  if (edit.rev !== skillRev(was)) return no({ changed: true, error: "/" + was.name + " was changed somewhere else since you opened it.", now: skillForForm(was) });
  if (low(s.name) !== low(was.name)) {
    const other = all.find((x) => low(x.name) === low(s.name));
    if (other) return no({ exists: true, field: "name", error: "You already have a skill called " + other.name + ". Pick another name.", was: { name: other.name, description: other.description } });
    const taken = skillNameTaken(s.name);
    if (taken) return no({ error: taken, field: "name", taken: true });
  }
  const { head } = splitSkill(was.body);
  if (head && splitSkill(s.body).head) return no({ field: "text", error: "This skill has settings of its own, which stay as they are. Take the part between the --- lines out of the text." });
  const body = head + s.body;
  if (body.length > SKILL_BODY_MAX) return no({ field: "text", error: "With its settings this skill is " + body.length.toLocaleString("en-US") + " characters. A saved skill can have at most " + SKILL_BODY_MAX.toLocaleString("en-US") + "." });
  const next = { name: s.name, description: s.description, body, ...(was.asks ? { asks: was.asks } : {}), at: now };
  return { answer: { ok: true, skill: next, replaced: true, ...(low(s.name) !== low(was.name) ? { renamed: was.name } : {}) }, next: all.map((x, k) => (k === at ? next : x)) };
}
export async function removeSkill(bucket, uid, name) {
  let gone = false;
  await changeList(bucket, skillsKey(uid), (v) => { const list = goodSkills(v), next = list.filter((x) => x.name.toLowerCase() !== String(name || "").toLowerCase()); gone = next.length !== list.length; return gone ? next : undefined; });
  return gone ? { ok: true } : { error: "No saved skill has that name." };
}

/**
 * WHICH COPY LOADS WHEN NAMES CLASH (plugins/loading.md "Name conflicts": an installed marketplace plugin before a plugin synced
 * from claude.ai, which Coder's built-in catalog stands for; between two marketplace plugins of one manifest name, both load but
 * only the first holds the name's hooks). → the plugins in load order, each with `hooksLeftOut` when another holds its hooks.
 */
export function loadOrder(list) {
  const ordered = [...list.filter((p) => p.marketplace), ...list.filter((p) => !p.marketplace)];
  const held = new Map(), out = [];
  for (const p of ordered) {
    const ns = nsOf(p).toLowerCase();
    if (!p.marketplace && list.some((q) => q.marketplace && isEnabled(q) && nsOf(q).toLowerCase() === ns)) { out.push({ ...p, notLoaded: "the name \"" + nsOf(p) + "\" is already taken by " + pluginId(list.find((q) => q.marketplace && isEnabled(q) && nsOf(q).toLowerCase() === ns)) + ", which takes precedence" }); continue; }
    if (isEnabled(p) && held.has(ns)) out.push({ ...p, hooksLeftOut: held.get(ns) }); else { if (isEnabled(p) && hookCount(p.hooks)) held.set(ns, pluginId(p)); out.push(p); }
  }
  return out;
}
/**
 * A PLUGIN'S TEXT WITH ITS VARIABLES (plugins-reference "Environment variables" and "User configuration"): ${CLAUDE_PLUGIN_ROOT}
 * and ${CLAUDE_PLUGIN_DATA} in skill, agent and command content, and ${user_config.KEY} with the non-sensitive values only ("a
 * sensitive value there becomes a placeholder").
 */
export function withPluginVars(p, text) {
  if (!p || !p.marketplace) return String(text || "");
  const root = pluginRootOf(p.marketplace, p.name, p.version || "unknown"), data = pluginDataOf(pluginId(p));
  const opts = optionValues(p);
  return String(text || "").split("${CLAUDE_PLUGIN_ROOT}").join(root).split("${CLAUDE_PLUGIN_DATA}").join(data)
    .replace(/\$\{user_config\.([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k) => (p.userConfig && p.userConfig[k] && p.userConfig[k].sensitive ? "[sensitive value: " + k + "]" : k in opts ? (Array.isArray(opts[k]) ? opts[k].join(",") : String(opts[k])) : m));
}

/**
 * Every skill the owner has outside the repository: saved ones, then their enabled plugins' skills and commands
 * ("plugin:skill", the manifest's name first). `{ off: true }`: the skills of the plugins switched off instead (a repository's
 * enabledPlugins can turn one back on for its chats).
 */
export async function ownerSkills(bucket, uid, { off = false } = {}) {
  const out = off ? [] : (await readSavedSkills(bucket, uid)).map((s) => ({ name: s.name, description: s.description, body: s.body, ...(s.asks ? { asks: s.asks } : {}), source: "saved" }));
  for (const p of loadOrder(await readPlugins(bucket, uid))) {
    if (p.notLoaded || isEnabled(p) === off) continue;
    for (const s of [...(p.skills || []), ...(p.commands || [])]) {
      const c = cleanSkill({ ...s, body: withPluginVars(p, s.body) });
      if (!c) continue;
      const name = nsOf(p) + ":" + c.name;
      if (out.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
      out.push({ name, description: c.description, body: c.body, ...(c.asks ? { asks: c.asks } : {}), source: "plugin " + nsOf(p), plugin: pluginId(p), ...(p.marketplace ? { root: pluginRootOf(p.marketplace, p.name, p.version || "unknown"), data: pluginDataOf(pluginId(p)) } : {}), ...(p.marketplace && s.dir ? { dir: pluginRootOf(p.marketplace, p.name, p.version || "unknown") + "/" + s.dir } : {}) });
    }
  }
  return out.slice(0, SAVED_SKILLS_MAX * 2);
}

/**
 * WHAT INSTALLED PLUGINS ADD TO A TURN (Claude Code: "Plugin hooks run from the moment the plugin loads"; a plugin's agents
 * are subagents the Agent tool can use): { hooks: [{ plugin, id, enabled, root, data, options, hooks }], agents: [{ plugin, id,
 * enabled, file, sub, text }], files: [{ id, key, base, root, data }] }. Every installed plugin is listed with its switch, so a
 * repository's enabledPlugins can turn one on or off for its chats (the machine decides: container/coder-pluginfiles.mjs). Its
 * `files` are the zips the machine unpacks, so ${CLAUDE_PLUGIN_ROOT} holds the whole plugin. `env`: to read the sensitive
 * options, which reach the plugin's hooks only (CLAUDE_PLUGIN_OPTION_<KEY>, and ${user_config.KEY} in exec-form args).
 */
export async function ownerPluginParts(bucket, uid, env = null) {
  // (`account`: which account this is, as a short digest, so a computer two accounts use never deletes the other's data folders.)
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("plugins:" + uid)));
  const out = { account: Array.from(digest.slice(0, 6), (b) => b.toString(16).padStart(2, "0")).join(""), hooks: [], agents: [], files: [], keepData: await readKeptData(bucket, uid).catch(() => []) };
  const secrets = env ? await readPluginSecrets(env, bucket, uid) : {};
  for (const p of loadOrder(await readPlugins(bucket, uid))) {
    if (p.notLoaded) continue;
    const id = pluginId(p), on = isEnabled(p);
    const where = p.marketplace ? { root: pluginRootOf(p.marketplace, p.name, p.version || "unknown"), data: pluginDataOf(id) } : {};
    if (p.marketplace && p.zip && p.zip.key) out.files.push({ id, enabled: on, key: p.zip.key, base: String(p.zip.base || ""), ...where, ns: nsOf(p), stamp: Number(p.updatedAt || p.at) || 0, ...(p.userConfig && Object.keys(p.userConfig).length ? { options: optionValues(p, secrets[id], true) } : {}), ...(p.entryLsp !== undefined ? { lsp: p.entryLsp } : {}) });
    if (hookCount(p.hooks) && !p.hooksLeftOut) out.hooks.push({ plugin: nsOf(p), id, enabled: on, ...where, ...(p.marketplace ? { options: optionValues(p, secrets[id], true) } : {}), hooks: p.hooks.hooks && typeof p.hooks.hooks === "object" ? p.hooks.hooks : p.hooks });
    for (const a of Array.isArray(p.agents) ? p.agents : []) if (a && typeof a.text === "string") out.agents.push({ plugin: nsOf(p), id, enabled: on, file: clip(a.file, 120), ...(a.sub ? { sub: clip(a.sub, 120) } : {}), text: clip(withPluginVars(p, a.text), 20_000) });
  }
  out.agents = out.agents.slice(0, 30);
  return out;
}

/**
 * CLAUDE CODE'S SendFeedback QUEUE (tools-reference: "The queue holds 10 drafts across all your sessions, and when Claude
 * queues an eleventh, Claude Code deletes the oldest"; "A draft you leave in the queue expires after 30 days"): the owner's
 * drafts at coder/<uid>/feedback-drafts.json, [{ id, title, area, details, chat, at }]. Nothing is sent anywhere.
 */
export const FEEDBACK_QUEUE_MAX = 10;
export const FEEDBACK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const feedbackKey = (uid) => "coder/" + uid + "/feedback-drafts.json";
export async function readFeedback(bucket, uid, now = Date.now()) {
  const v = await getJson(bucket, feedbackKey(uid), []);
  return (Array.isArray(v) ? v : []).filter((d) => d && typeof d.id === "string" && now - (Number(d.at) || 0) < feedbackTtl(d)).slice(-FEEDBACK_QUEUE_MAX);
}
/** A draft's time to live: 30 days, or its chat's cleanupPeriodDays when that is shorter (Claude Code's; `keepDays`). */
export function feedbackTtl(d) {
  const k = Number(d && d.keepDays);
  return Number.isInteger(k) && k >= 1 && k < 30 ? k * 24 * 60 * 60 * 1000 : FEEDBACK_TTL_MS;
}
const feedbackSettingsKey = (uid) => "coder/" + uid + "/feedback-settings.json";
export async function feedbackOff(bucket, uid) { const v = await getJson(bucket, feedbackSettingsKey(uid), {}); return !!(v && v.off === true); }
/** Queues one draft: → { ok, id, queued, inChat, dropped }. */
export async function queueFeedback(bucket, uid, draft, chat = "", now = Date.now()) {
  if (await feedbackOff(bucket, uid)) return { error: "error: the owner turned drafted feedback off; nothing was drafted. Don't draft feedback in this chat.", off: true };
  const title = clip(draft && draft.title, 200).trim(), details = clip(draft && draft.details, 8000).trim(), area = clip(draft && draft.area, 80).trim();
  if (!title || !details) return { error: "error: give a title and the details" };
  const list = await readFeedback(bucket, uid, now);
  const id = "fb" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, "0")).join("");
  const where = clip(chat, 200);
  const keepDays = Number(draft && draft.keepDays);
  list.push({ id, title, details, ...(area ? { area } : {}), chat: where, at: now, ...(Number.isInteger(keepDays) && keepDays >= 1 && keepDays < 30 ? { keepDays } : {}) });
  const dropped = Math.max(0, list.length - FEEDBACK_QUEUE_MAX);
  const kept = list.slice(dropped);
  await putJson(bucket, feedbackKey(uid), kept);
  return { ok: true, id, queued: kept.length, inChat: kept.filter((d) => d.chat === where).length, dropped };
}
/**
 * A DRAFT CARD'S STATE, SAVED WITH ITS CHAT (the retest of 2026-11-24: after a reload a dismissed card showed Review, Send and
 * Dismiss again, as its state lived only in the open page). coder/<uid>/<chat>/feedback-cards.json, { <draft id>: { review,
 * dismissed, sent, receipt, at } }, read back with the chat (GET /projects/<chat>, `fbCards`), as other cards' answers are.
 */
export const feedbackCardsKey = (uid, pid) => "coder/" + uid + "/" + pid + "/feedback-cards.json";
export async function readCardStates(bucket, uid, pid) {
  const v = await getJson(bucket, feedbackCardsKey(uid, pid), {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
export async function saveCardState(bucket, uid, pid, draftId, want, now = Date.now()) {
  if (!/^fb[0-9a-f]{10}$/.test(String(draftId || ""))) return { error: "No draft has that id." };
  const all = await readCardStates(bucket, uid, pid);
  const was = all[draftId] && typeof all[draftId] === "object" ? all[draftId] : {};
  const st = { ...was, ...(want.review !== undefined ? { review: want.review === true } : {}), ...(want.dismissed ? { dismissed: true } : {}), ...(want.discarded ? { discarded: true } : {}), ...(want.sent ? { sent: true, receipt: clip(want.receipt, 80) } : {}), at: now };
  const keys = Object.keys(all).filter((k) => k !== draftId).sort((a, b) => (Number(all[a] && all[a].at) || 0) - (Number(all[b] && all[b].at) || 0)).slice(-49);
  const next = {}; for (const k of keys) next[k] = all[k]; next[draftId] = st;
  await putJson(bucket, feedbackCardsKey(uid, pid), next);
  return { ok: true, state: st };
}
/**
 * WHAT THE PERSON ANSWERED ON A CHAT'S SUGGESTION CARDS (PS15, 2026-12-22: after the chat was opened again, a saved skill showed
 * Save and a card closed with Not now was back): coder/<uid>/<chat>/suggest-cards.json, { <card id>: { closed, added: [names],
 * saved: [which of the proposed skills], at } }, read back with the chat as `suggestCards`; the last 100 cards.
 */
export const suggestCardsKey = (uid, pid) => "coder/" + uid + "/" + pid + "/suggest-cards.json";
export async function readSuggestCards(bucket, uid, pid) {
  const v = await getJson(bucket, suggestCardsKey(uid, pid), {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
export async function saveSuggestCard(bucket, uid, pid, card, want, now = Date.now()) {
  const id = String(card || "");
  if (!/^[\w.:-]{1,120}$/.test(id) || id === "__proto__") return { error: "No card has that id." };
  const all = await readSuggestCards(bucket, uid, pid), was = Object.hasOwn(all, id) && all[id] && typeof all[id] === "object" ? all[id] : {};
  const names = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x.length <= 200), nums = (v) => (Array.isArray(v) ? v : []).filter((x) => Number.isInteger(x) && x >= 0 && x < 20);
  // (The name a proposed skill was saved under, when the person changed it, and the skills they deleted from the card. 2026-12-22.)
  const as = Object.entries({ ...(was.savedAs || {}), ...(want && want.savedAs && typeof want.savedAs === "object" ? want.savedAs : {}) }).filter(([k, n]) => /^\d{1,2}$/.test(k) && NAME_RE.test(String(n))).slice(0, 20), gone = [...new Set([...names(was.removed), ...names(want && want.removed).filter((n) => NAME_RE.test(n))])].slice(0, 20);
  const st = { ...(was.closed || (want && want.closed === true) ? { closed: true } : {}), added: [...new Set([...names(was.added), ...names(want && want.added)])].slice(0, 20), saved: [...new Set([...nums(was.saved), ...nums(want && want.saved)])], ...(as.length ? { savedAs: Object.fromEntries(as) } : {}), ...(gone.length ? { removed: gone } : {}), at: now };
  const kept = Object.entries(all).filter(([k]) => k !== id).sort((a, b) => (Number(a[1] && a[1].at) || 0) - (Number(b[1] && b[1].at) || 0)).slice(-99);
  await putJson(bucket, suggestCardsKey(uid, pid), Object.fromEntries([...kept, [id, st]]));
  return { ok: true, state: st };
}
export async function removeFeedback(bucket, uid, id) {
  const list = await readFeedback(bucket, uid);
  const next = list.filter((d) => d.id !== id);
  if (next.length === list.length) return { error: "No draft has that id." };
  await putJson(bucket, feedbackKey(uid), next);
  return { ok: true };
}

/**
 * SENDING A DRAFT (Claude Code: "Sending submits it like /feedback, deletes the local draft and shows '✓ Sent' (card) or a
 * receipt ID (queue). It carries your title, area and details, environment info (version, OS, model) ... and the conversation
 * only when Send transcript was yes"; "the working folder kept in the draft isn't sent"). Coder's feedback goes to Coder's own
 * inbox, coder-feedback/<receipt>.json, which Coder's makers read (Coder has no Anthropic feedback service).
 * opts: { transcript: boolean, events: the chat's events (read only when transcript is yes), model, version, ua }.
 */
/**
 * THE VERSION A REPORT NAMES (2026-12-22, FO17: it was a fixed date): the app that sent it, from its own user agent
 * ("GoFartherDesktop/0.1.86", desktop/main.js; "GoFartherApp/…", the phone's), else "web"; and the code this Worker was deployed
 * with, the version in public/agent/manifest.json (the deploy button writes it: the commit), when there is one.
 */
export async function reportVersion(env, ua = "") {
  const m = /\b(GoFartherDesktop|GoFartherApp)\/([0-9A-Za-z.+-]{1,40})/.exec(String(ua || ""));
  const app = m ? (m[1] === "GoFartherApp" ? "phone " : "desktop ") + m[2] : "web";
  let code = "";
  try {
    const r = env && env.ASSETS ? await env.ASSETS.fetch(new Request("https://assets.local/agent/manifest.json")) : null;
    const v = r && r.ok ? (await r.json()).version : "";
    if (typeof v === "string" && /^[A-Za-z0-9.-]{1,64}$/.test(v)) code = v;
  } catch { /* the app's own version is still named */ }
  return app + (code ? ", code " + code : "");
}
// FEEDBACK HISTORY (the owner, 2026-12-09): the conversation goes with a report only when the owner adds it on the Review
// screen or the report form, and then from this chat only (the default), or from this project's chats of the last 24 hours or
// 7 days. Taken from the chats' shown events (events.json), which keep what came before a compaction (compaction shortens
// only what the model is sent), so the report carries the whole conversation.
export const FEEDBACK_SCOPES = Object.freeze(["chat", "day", "week"]);
export const FEEDBACK_SCOPE_MS = Object.freeze({ day: 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000 });
/** The largest report kept with its conversation; a bigger one is sent without it, not refused. */
export const FEEDBACK_MAX_BYTES = 900_000;
const SAID = new Set(["user", "done", "text", "answer"]);
// (KEYS ARE HIDDEN IN EVERYTHING A REPORT CARRIES, 2026-12-22, FO9: before a text is cut to its length, as half a key left by the
// cut would no longer look like one.)
const PRE_CUT = 20_000;
const cleanText = (s, n) => clip(hideKeys(clip(s, PRE_CUT)).text, n);
const saidIn = (events) => (Array.isArray(events) ? events : []).filter((e) => e && SAID.has(e.type) && typeof e.text === "string" && e.text.trim());
export function transcriptOf(events, chat = "") {
  return saidIn(events).map((e) => ({ ...(chat ? { chat } : {}), type: e.type, text: cleanText(e.text, 4000) }));
}
/** One report, sent: { title, area, details } and, when asked, the conversation. opts: { transcript, events, chats: [{ id, events }], scope, model, ua, version, maxBytes }. */
export async function submitReport(bucket, uid, d, opts = {}, now = Date.now()) {
  const title = cleanText(d && d.title, 200).trim(), details = cleanText(d && d.details, 8000).trim(), area = cleanText(d && d.area, 80).trim();
  if (!title || !details) return { error: "Give a title and the details.", status: 400 };
  const receipt = "fbr_" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  const max = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : FEEDBACK_MAX_BYTES;
  let transcript = null, dropped = false, empty = false;
  if (opts.transcript === true) {
    const chats = Array.isArray(opts.chats) && opts.chats.length ? opts.chats : [{ id: "", events: opts.events }];
    // (Far too big even before its keys are looked for: not looked through.)
    if (chats.reduce((n, c) => n + saidIn(c.events).reduce((k, e) => k + Math.min(e.text.length, 4000), 0), 0) > max * 2) dropped = true;
    else transcript = chats.flatMap((c) => transcriptOf(c.events, c.id));
    // (ASKED FOR, AND THERE IS NONE, 2026-12-22, FO14: a private chat, or one with nothing saved. The report goes without it and says so.)
    if (transcript && !transcript.length) { transcript = null; empty = true; }
  }
  // (The chat the draft came from, its "working folder", is never sent.)
  const rec = { receipt, uid, title, ...(area ? { area } : {}), details, env: { version: clip(opts.version, 120) || (await reportVersion(null, opts.ua)), os: cleanText(opts.ua, 200), model: cleanText(opts.model, 80) }, ...(transcript ? { transcript, scope: FEEDBACK_SCOPES.includes(opts.scope) ? opts.scope : "chat" } : {}), at: now };
  if (transcript && new TextEncoder().encode(JSON.stringify(rec)).length > max) { delete rec.transcript; delete rec.scope; dropped = true; transcript = null; }
  if (dropped) rec.transcriptDropped = true;
  await putJson(bucket, "coder-feedback/" + receipt + ".json", rec);
  return { ok: true, receipt, sent: true, transcript: !!transcript, ...(dropped ? { transcriptDropped: true } : {}), ...(empty ? { transcriptEmpty: true } : {}) };
}
export async function sendFeedback(bucket, uid, id, opts = {}, now = Date.now()) {
  const list = await readFeedback(bucket, uid, now);
  const d = list.find((x) => x.id === id);
  if (!d) return { error: "No draft has that id.", status: 404 };
  // (Review lets the owner change the title, area and details before sending.)
  const e = opts.edit && typeof opts.edit === "object" ? opts.edit : {};
  const pick = (k) => (typeof e[k] === "string" ? e[k] : d[k]);
  const r = await submitReport(bucket, uid, { title: pick("title"), area: pick("area"), details: pick("details") }, opts, now);
  if (!r.ok) return r;
  await putJson(bucket, feedbackKey(uid), list.filter((x) => x.id !== id));
  return r;
}
/** The chats whose conversation goes with a report: this chat, or this project's chats active in the last 24 hours or 7 days. */
export async function chatsForScope(bucket, uid, pid, scope, now = Date.now()) {
  const metaOf = (id) => getJson(bucket, "coder/" + uid + "/" + id + "/meta.json", null);
  const evOf = (id) => getJson(bucket, "coder/" + uid + "/" + id + "/events.json", []);
  if (!FEEDBACK_SCOPE_MS[scope]) return [{ id: pid, events: await evOf(pid) }];
  const me = (await metaOf(pid)) || {};
  const proj = (m) => String((m && (m.repo || m.folder || m.cwd || m.name)) || "");
  const mine = proj(me);
  const prefix = "coder/" + uid + "/", ids = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const o of page.objects || []) { const m = /^([^/]+)\/meta\.json$/.exec(o.key.slice(prefix.length)); if (m) ids.push(m[1]); }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  if (!ids.includes(pid)) ids.push(pid);
  const out = [];
  for (const id of ids.slice(0, 200)) {
    const m = id === pid ? me : await metaOf(id);
    if (!m || m.kind === "gloopy") continue;
    if (id !== pid && (!mine || proj(m) !== mine || now - (Number(m.at) || 0) > FEEDBACK_SCOPE_MS[scope])) continue;
    out.push({ id, at: Number(m.at) || 0, events: await evOf(id) });
  }
  return out.sort((x, y) => x.at - y.at).slice(-20).map(({ id, events }) => ({ id, events }));
}

/** Claude Code's keyword phrases (1 to 8, each 1 to 64 characters) as one query; a plain query string still works. */
export function keywordsQuery(body) {
  const k = body && body.keywords;
  if (Array.isArray(k)) return k.filter((x) => typeof x === "string").map((x) => x.slice(0, 64)).slice(0, 8).join(" ");
  return String((body && body.query) || "");
}

/** Word search: each entry with the words of the query it holds, best first. */
export function searchRows(rows, query, text) {
  const words = String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  if (!words.length) return rows.slice();
  return rows.map((r) => [words.reduce((n, w) => n + (String(r.name).toLowerCase().includes(w) ? 3 : 0) + (text(r).toLowerCase().includes(w) ? 1 : 0), 0), r]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, r]) => r);
}
const pluginText = (p) => [p.description, p.category, contentsOf(p), ...(p.skills || []).map((s) => s.name + " " + s.description), ...(p.connectors || [])].join(" ");

/**
 * THE SHARED GUIDE (Claude Code's ShareOnboardingGuide: a guide can be updated and deleted). One link for each project
 * (2026-12-22, FO18: each share made a new link, and the old one kept the old text): coder/<uid>/guides.json names each project's
 * guide, { <project>: <guide id> }, so sharing again writes the new text at the same link. Its keys are hidden here too (FO19).
 * → { ok, id, url, project, updated? } or { error }.
 */
const guidesKey = (uid) => "coder/" + uid + "/guides.json";
const GUIDE_ID = /^guide-[0-9a-f]{16}$/;
/** Which project a chat's guide is for: { key, name }: its repository, or its folder on that computer (only the folder's name is shown). */
export function guideProject(meta, chat = "") {
  const m = meta && typeof meta === "object" ? meta : {};
  if (m.repo) return { key: "repo:" + String(m.repo).toLowerCase(), name: clip(m.repo, 200) };
  const folder = String(m.folder || "").replace(/[\\/]+$/, "");
  if (folder) return { key: "folder:" + String(m.computerId || "") + ":" + folder, name: clip(folder.split(/[\\/]/).pop(), 200) };
  return { key: "chat:" + String(m.id || chat || ""), name: "" };
}
export async function shareGuide(env, bucket, uid, body, meta = null, now = Date.now()) {
  const text = clip(body && body.text, GUIDE_MAX + 1);
  if (!text.trim()) return { error: "error: ONBOARDING.md is empty" };
  if (text.length > GUIDE_MAX) return { error: "error: ONBOARDING.md is over " + GUIDE_MAX + " characters" };
  const name = clip(body && body.name, 120).trim() || "ONBOARDING.md";
  const project = guideProject(meta);
  const fresh = "guide-" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  // (Storage that failed says so: nothing is shared, and the guide shared before stays as it was.)
  let kept; try { kept = await updateJson(bucket, guidesKey(uid), (v) => { const all = v && typeof v === "object" && !Array.isArray(v) ? v : {}; return Object.hasOwn(all, project.key) && GUIDE_ID.test(all[project.key]) ? undefined : { ...all, [project.key]: fresh }; }, { fallback: {} }); } catch { return { error: "error: " + STORE_TROUBLE }; }
  const id = kept.value[project.key];
  await putJson(bucket, sharedKey(id), { uid, id, guide: { name, text: hideKeys(text).text, repo: clip(meta && meta.repo, 200), project: hideKeys(project.name).text, key: project.key, at: now } });
  return { ok: true, id, project: project.name, ...(id !== fresh ? { updated: true } : {}), url: String((env && env.CODER_PUBLIC_URL) || "https://gofarther.dev").replace(/\/+$/, "") + "/?share=" + id };
}
/** TAKEN DOWN by the person who shared it: the link opens nothing, and the project's next share gets a new one. → { ok } or { error }. */
export async function removeGuide(bucket, uid, id) {
  const rec = GUIDE_ID.test(String(id || "")) ? await getJson(bucket, sharedKey(id), null) : null;
  if (!rec || !rec.guide || rec.uid !== uid) return { error: GUIDE_GONE };
  // (The project's link is forgotten first: were only the guide deleted, its next share would open the old link again.)
  try {
    await updateJson(bucket, guidesKey(uid), (v) => { const all = v && typeof v === "object" && !Array.isArray(v) ? v : {}; const left = Object.fromEntries(Object.entries(all).filter(([, x]) => x !== id)); return Object.keys(left).length === Object.keys(all).length ? undefined : left; }, { fallback: {} });
    await bucket.delete(sharedKey(id));
  } catch { return { error: STORE_TROUBLE, status: 503 }; }
  return { ok: true, id };
}
export const GUIDE_GONE = "This onboarding guide isn't shared: it was taken down, or it no longer exists.";
export const isGuideId = (id) => /^guide-/.test(String(id || ""));
/** A shared guide as the shared-chat view reads it (one answer holding the guide), or null when `id` is not a guide's. */
export async function sharedGuide(bucket, id, viewer) {
  if (!GUIDE_ID.test(String(id || ""))) return null;
  const rec = await getJson(bucket, sharedKey(id), null);
  if (!rec || !rec.guide || rec.id !== id) return null;
  const gh = await getJson(bucket, "coder/" + rec.uid + "/github.json", null);
  const owner = gh && typeof gh.login === "string" && gh.login ? gh.login : "A Coder user";
  // (Keys hidden as it is read as well: a guide shared before 2026-12-22 was kept as written.)
  return { ok: true, shared: { id, title: rec.guide.name || "ONBOARDING.md", repo: rec.guide.repo || "", project: rec.guide.project || "", branch: "", base: "", at: Number(rec.guide.at) || 0, owner, mine: rec.uid === viewer, guide: true }, events: [{ type: "done", text: hideKeys(rec.guide.text).text }] };
}

/**
 * THE MACHINE'S QUESTIONS (coder-envapi.mjs, after its pass is checked): body.action of plugins_list, plugins_search,
 * plugins_install, skills_owner, skills_catalog, connectors_fit, guide_share. null for any other action.
 */
export async function pluginsApi(env, bucket, uid, meta, body) {
  const a = String((body && body.action) || "");
  if (a === "plugins_list") {
    const mine = await readPlugins(bucket, uid);
    const q = keywordsQuery(body);
    return { ok: true, plugins: (q.trim() ? searchRows(mine, q, pluginText) : mine).map((p) => pluginOut(p, true)) };
  }
  if (a === "plugins_search") {
    const mine = await readPlugins(bucket, uid), names = new Set(mine.map((p) => p.name));
    const all = [...mine, ...PLUGIN_CATALOG.filter((p) => !names.has(p.name))];
    // (The owner's marketplaces' plugins too, named plugin@marketplace, as Claude Code names them.)
    const fromMarkets = [];
    for (const mk of await readMarketplaces(bucket, uid)) for (const p of mk.plugins) if (!mine.some((x) => x.name === p.name && x.marketplace === mk.name)) fromMarkets.push({ name: p.name + "@" + mk.name, description: p.description || (mine.find((x) => x.name === p.name && x.marketplace === mk.name) || {}).description || "Plugin " + p.name, category: p.category || "", contents: "from the " + mk.name + " marketplace", skills: [], commands: [], agents: [], hooks: [], connectors: [], installed: false });
    const q = keywordsQuery(body);
    // (Named ones: every one of them, wherever it stands in a long list. PS19, 2026-12-22.)
    if (Array.isArray(body.names)) { const want = new Set(body.names.slice(0, 20).map((n) => String(n).toLowerCase())); return { ok: true, plugins: [...all.map((p) => pluginOut(p, names.has(p.name))), ...fromMarkets].filter((p) => want.has(p.name)) }; }
    const hits = [...searchRows(all, q, pluginText).map((p) => pluginOut(p, names.has(p.name))), ...searchRows(fromMarkets, q, (p) => p.description + " " + p.category + " " + p.contents)];
    return { ok: true, plugins: hits.slice(0, q.trim() ? 10 : 200) };
  }
  // (A marketplace plugin is installed on the Plugins page, after Claude Code's trust warning: plugins/security.md.)
  if (a === "plugins_install") { const m = /^([^@]+)@(.+)$/.exec(String(body.name || "")); return m ? installFromMarketplace(bucket, uid, m[1], m[2], { accepted: body.accepted === true }) : installPlugin(bucket, uid, body.name); }
  if (a === "skills_owner") return { ok: true, skills: await ownerSkills(bucket, uid) };
  if (a === "skills_catalog") {
    const have = new Set((await readSavedSkills(bucket, uid)).map((s) => s.name.toLowerCase()));
    return { ok: true, skills: SKILL_CATALOG.map((s) => ({ name: s.name, description: s.description, saved: have.has(s.name) })) };
  }
  // (The Suggested connectors card after a tool search: the ones in the directory that fit it and aren't connected. PS17, 2026-12-22.)
  if (a === "connectors_fit") {
    if ((await readConnectorSettings(bucket, uid)).allOff) return { ok: true, fit: [] };
    let owned; try { owned = await readConnectors(bucket, uid); } catch { return { ok: true, fit: [] }; }
    const list = (x) => (Array.isArray(x) ? x.filter((n) => typeof n === "string" && n).slice(0, 100) : []);
    return { ok: true, fit: fitConnectors({ query: body.query, request: body.request, owned, have: list(body.have), known: list(body.known) }) };
  }
  if (a === "feedback_queue") return queueFeedback(bucket, uid, body, String((meta && meta.branch) || ""));
  if (a === "guide_share") return shareGuide(env, bucket, uid, body, meta);
  return null;
}

/**
 * THE PAGE'S ROUTES (signed in): GET /plugins → { installed, catalog }; POST /plugins { name } installs; DELETE
 * /plugins/<name> removes. GET /owner-skills → { saved, plugin, catalog }; POST /owner-skills { name, description, body } or
 * { name } (a catalog skill) saves, and with edit: { name, rev } changes one (saveSkill); DELETE /owner-skills/<name> removes. null when the path is not one of these.
 */
export async function handlePluginRoutes(request, bucket, uid, parts, opts = {}) {
  try { return await pluginRoutes(request, bucket, uid, parts, opts); }
  catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
}
async function pluginRoutes(request, bucket, uid, parts, { fetchFn = fetch, env = null } = {}) {
  if (parts[0] !== "plugins" && parts[0] !== "owner-skills" && parts[0] !== "feedback" && parts[0] !== "suggest-cards") return null;
  if (!bucket) return json({ error: "storage is not available" }, 503);
  // (This Worker's own marketplace is served from here, never fetched from its own hostname. 2026-12-09.)
  try { fetchFn = selfMarketplaceFetch(new URL(request.url).origin, fetchFn); } catch { /* no URL: as given */ }
  const m = request.method;
  // (Claude Code's /feedback queue: GET lists the drafts, newest first; DELETE /feedback/<id> discards one.)
  if (parts[0] === "feedback") {
    const from = async () => { const ua = request.headers.get("user-agent") || ""; return { ua, version: await reportVersion(env, ua) }; };
    if (parts.length === 1 && m === "GET") return json({ ok: true, drafts: (await readFeedback(bucket, uid)).reverse(), off: await feedbackOff(bucket, uid) });
    // (Turning Claude-drafted feedback off, or back on: Claude Code asks after a dismissal.)
    if (parts.length === 2 && parts[1] === "settings" && m === "POST") { let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; } await putJson(bucket, feedbackSettingsKey(uid), { off: b.off === true }); return json({ ok: true, off: b.off === true }); }
    // (A report the owner writes: POST /feedback/write { title, area, details, transcript, scope, project, model }; /feedback <text>, /bug.)
    if (parts.length === 2 && parts[1] === "write" && m === "POST") {
      let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
      const pid = typeof b.project === "string" && /^[a-z0-9][a-z0-9-]{2,40}$/.test(b.project) ? b.project : "";
      const scope = FEEDBACK_SCOPES.includes(b.scope) ? b.scope : "chat";
      const chats = b.transcript === true && pid ? await chatsForScope(bucket, uid, pid, scope) : null;
      const r = await submitReport(bucket, uid, b, { transcript: b.transcript === true, chats, scope, model: b.model, ...(await from()) });
      return json(r, r.ok ? 200 : r.status || 400);
    }
    if (parts.length === 2 && m === "DELETE") { const r = await removeFeedback(bucket, uid, decodeURIComponent(parts[1])); return json(r, r.ok ? 200 : 404); }
    // (Send: POST /feedback/<id>/send { transcript, project, model }: the chat's events are read here only when transcript is yes.)
    if (parts.length === 3 && parts[2] === "send" && m === "POST") {
      let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
      const pid = typeof b.project === "string" && /^[a-z0-9][a-z0-9-]{2,40}$/.test(b.project) ? b.project : "";
      const scope = FEEDBACK_SCOPES.includes(b.scope) ? b.scope : "chat";
      const chats = b.transcript === true && pid ? await chatsForScope(bucket, uid, pid, scope) : null;
      const r = await sendFeedback(bucket, uid, decodeURIComponent(parts[1]), { transcript: b.transcript === true, chats, scope, edit: b.edit, model: b.model, ...(await from()) });
      if (r.ok && pid) await saveCardState(bucket, uid, pid, decodeURIComponent(parts[1]), { sent: true, receipt: r.receipt });
      return json(r, r.ok ? 200 : r.status || 404);
    }
    // (The card's state, saved with the chat: POST /feedback/<id>/state { project, dismissed?, review? }; read back with the chat.)
    if (parts.length === 3 && parts[2] === "state" && m === "POST") {
      let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
      const pid = typeof b.project === "string" && /^[a-z0-9][a-z0-9-]{2,40}$/.test(b.project) ? b.project : "";
      if (!pid) return json({ error: "give the chat" }, 400);
      const want = {};
      if (b.dismissed === true) want.dismissed = true;
      if (b.discarded === true) want.discarded = true;
      if (typeof b.review === "boolean") want.review = b.review;
      const r = await saveCardState(bucket, uid, pid, decodeURIComponent(parts[1]), want);
      return json(r, r.ok ? 200 : 400);
    }
    return json({ error: "method" }, 405);
  }
  const body = async () => { try { return (await request.json()) || {}; } catch { return {}; } };
  // (A suggestion card answered: POST /suggest-cards { project, card, closed?, added?, saved? }.)
  if (parts[0] === "suggest-cards") {
    if (parts.length !== 1 || m !== "POST") return json({ error: "method" }, 405);
    const b = (await body()) || {}, pid = typeof b.project === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(b.project) ? b.project : "";
    if (!pid) return json({ error: "give the chat" }, 400);
    // (Nothing of a private chat is kept: coder-private.mjs. The page doesn't send it either.)
    if (isPrivateChat(pid)) return json({ ok: true, state: null });
    const r = await saveSuggestCard(bucket, uid, pid, b.card, b);
    return json(r, r.ok ? 200 : 400);
  }
  if (parts[0] === "plugins") {
    if (parts.length === 1 && m === "GET") {
      const mine = await readPlugins(bucket, uid), names = new Set(mine.filter((p) => !p.marketplace).map((p) => p.name));
      const secrets = env ? await readPluginSecrets(env, bucket, uid) : {};
      const order = loadOrder(mine);
      const markets = (await readMarketplaces(bucket, uid)).map((mk) => ({ name: mk.name, owner: mk.owner, source: mk.source, tier: tierOf(mk.name), autoUpdate: autoUpdateOf(mk), ...(mk.lastUpdated ? { lastUpdated: mk.lastUpdated } : {}), ...(mk.refreshError ? { refreshError: mk.refreshError, refreshFailedAt: mk.refreshFailedAt || 0 } : {}), ...(mk.leftOut && mk.leftOut.count ? { leftOut: mk.leftOut } : {}), plugins: mk.plugins.map((p) => ({ name: p.name, description: p.description || (mine.find((x) => x.name === p.name && x.marketplace === mk.name) || {}).description || "", category: p.category, ...(p.version ? { version: p.version } : {}), ...(p.homepage ? { homepage: p.homepage } : {}), ...(p.repository ? { repository: p.repository } : {}), ...(p.displayName ? { displayName: p.displayName } : {}), ...(p.lastUpdated ? { lastUpdated: p.lastUpdated } : {}), ...(p.declared ? { declared: p.declared } : {}), inMarket: typeof p.source === "string", ...(p.source && p.source.source === "github" && p.source.repo ? { repo: p.source.repo } : typeof p.source === "string" && mk.source && mk.source.kind === "github" ? { repo: mk.source.repo } : {}), installed: mine.some((x) => x.name === p.name && x.marketplace === mk.name) })) }));
      return json({ ok: true, trustWarning: TRUST_WARNING, installed: order.map((p) => ({ ...pluginOut(p, true, Object.keys(secrets[pluginId(p)] || {})), ...(p.notLoaded ? { notLoaded: p.notLoaded } : {}), ...(p.hooksLeftOut ? { hooksLeftOut: p.hooksLeftOut } : {}) })), catalog: PLUGIN_CATALOG.map((p) => pluginOut(p, names.has(p.name))), marketplaces: markets });
    }
    // (Marketplaces: POST /plugins/marketplaces { source } adds one by its Git URL; POST …/<name>/refresh reads it again; POST
    // …/<name>/auto { on } is its auto-update switch; DELETE /plugins/marketplaces/<name> removes it and its plugins.)
    if (parts[1] === "marketplaces") {
      if (parts.length === 2 && m === "POST") { const r = await addMarketplace(bucket, uid, (await body()).source, { fetchFn }); return json(r, r.ok ? 200 : 400); }
      if (parts.length === 4 && parts[3] === "refresh" && m === "POST") { const r = await refreshMarketplaceAndPlugins(bucket, uid, decodeURIComponent(parts[2]), { fetchFn }); return json(r, r.ok ? 200 : 400); }
      if (parts.length === 4 && parts[3] === "auto" && m === "POST") { const r = await setMarketplaceAutoUpdate(bucket, uid, decodeURIComponent(parts[2]), (await body()).on === true); return json(r, r.ok ? 200 : 404); }
      if (parts.length === 3 && m === "DELETE") { const r = await removeMarketplace(bucket, uid, decodeURIComponent(parts[2]), env); return json(r, r.ok ? 200 : 404); }
      return json({ error: "method" }, 405);
    }
    if (parts.length === 1 && m === "POST") { const b = await body(); { const at = /^([^@]+)@(.+)$/.exec(String(b.name || "")); if (at && !b.marketplace) { b.name = at[1]; b.marketplace = at[2]; } } const r = b.marketplace ? await installFromMarketplace(bucket, uid, b.name, b.marketplace, { fetchFn, accepted: b.accepted === true }) : await installPlugin(bucket, uid, b.name); return json(r, r.ok ? 200 : 400); }
    // (One installed plugin, by its id (name@marketplace, or a catalog plugin's name): update, its on/off switch, its settings.)
    if (parts.length === 3 && m === "POST") {
      const id = decodeURIComponent(parts[1]);
      if (parts[2] === "update") { const r = await updatePlugin(bucket, uid, id, { fetchFn }); return json(r, r.ok ? 200 : 400); }
      if (parts[2] === "favorite") { const r = await setPluginFavorite(bucket, uid, id, (await body()).on === true); return json(r, r.ok ? 200 : 404); }
      if (parts[2] === "enabled") { const r = await setPluginEnabled(bucket, uid, id, (await body()).enabled === true); return json(r, r.ok ? 200 : 404); }
      if (parts[2] === "config") { if (!env) return json({ error: "settings are not available" }, 503); const r = await setPluginConfig(env, bucket, uid, id, (await body()).values); return json(r, r.ok ? 200 : 400); }
    }
    if (parts.length === 2 && m === "DELETE") { const keepData = new URL(request.url).searchParams.get("data") === "keep"; const r = await removePlugin(bucket, uid, decodeURIComponent(parts[1]), env, { keepData }); return json(r.ok ? { ...r, keptData: keepData } : r, r.ok ? 200 : 404); }
    return json({ error: "method" }, 405);
  }
  if (parts.length === 1 && m === "GET") {
    const saved = await readSavedSkills(bucket, uid), have = new Set(saved.map((s) => s.name.toLowerCase()));
    const plugin = (await ownerSkills(bucket, uid)).filter((s) => s.source !== "saved").map(({ body: _b, ...s }) => s);
    // (A plugin that failed to load: its skills named, with why, so the Skills page says so. 2026-12-09.)
    const failed = (loadOrder(await readPlugins(bucket, uid))).filter((p) => p.notLoaded).map((p) => ({ plugin: pluginId(p), reason: String(p.notLoaded), skills: [...(p.skills || []), ...(p.commands || [])].map((s) => nsOf(p) + ":" + s.name) }));
    return json({ ok: true, saved: saved.map(({ body: _b, ...s }) => s), plugin, ...(failed.length ? { failed } : {}), catalog: SKILL_CATALOG.map((s) => ({ name: s.name, description: s.description, saved: have.has(s.name) })) });
  }
  if (parts.length === 1 && m === "POST") {
    const b = await body();
    const fromCatalog = !b.body && !b.instructions ? SKILL_CATALOG.find((s) => s.name === String(b.name || "")) : null;
    const r = await saveSkill(bucket, uid, fromCatalog || b);
    return json(r, r.ok ? 200 : r.exists || r.changed || r.gone ? 409 : 400);
  }
  // (One skill's text, read-only, for the Skills page's detail view: a saved one, else a catalog one. 2026-12-05.)
  if (parts.length === 2 && m === "GET") {
    const want = decodeURIComponent(parts[1]).toLowerCase();
    const own = (await readSavedSkills(bucket, uid)).find((s) => s.name.toLowerCase() === want);
    const cat = own ? null : SKILL_CATALOG.find((s) => s.name.toLowerCase() === want);
    const hit = own || cat;
    return hit ? json({ ok: true, skill: { name: hit.name, description: hit.description || "", body: String(hit.body || ""), source: own ? "saved" : "catalog", ...(own ? skillForForm(own) : {}) } }) : json({ error: "no such skill" }, 404);
  }
  if (parts.length === 2 && m === "DELETE") { const r = await removeSkill(bucket, uid, decodeURIComponent(parts[1])); return json(r, r.ok ? 200 : 404); }
  return json({ error: "method" }, 405);
}
