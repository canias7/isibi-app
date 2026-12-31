// A MARKETPLACE'S NAME AND A DEPENDENCY'S VERSION RANGE (2026-12-22, out of local-plugin-install.mjs): the same rules for the
// plugins of this computer and for the account's, which the Worker installs (src/coder-marketplace.mjs, src/coder-plugins.mjs).
// No file system and no Node here, so the Worker can use it.
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
export const MARKET_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** Reserved marketplace names (marketplace-reference.md "Reserved names"): official, community and directory names. */
export const RESERVED_NAMES = Object.freeze(["claude-code-marketplace", "claude-code-plugins", "claude-plugins-official", "anthropic-marketplace", "anthropic-plugins", "agent-skills", "anthropic-agent-skills", "life-sciences", "knowledge-work-plugins", "claude-for-legal", "claude-for-financial-services", "financial-services-plugins", "first-party-plugins", "claude-tag-plugins", "claude-community", "claude-plugins-community", "healthcare", "anthropic-plugin-directory", "claude-plugin-directory"]);
/** Names used for plugins that don't come from a marketplace. */
export const INTERNAL_NAMES = Object.freeze({ inline: "--plugin-dir session plugins", builtin: "built-in plugins", "skills-dir": "plugins loaded from .coder/skills/", synced: "plugins synced from your account", "claude-plugin-test": "plugin tests" });
const spelling = (n) => String(n).toLowerCase().replace(/\.+$/, "").replace(/[^a-z0-9_]/g, "-");
/** A source an official name may come from: github or git under github.com/anthropics/. */
export const officialSource = (src) => {
  const s = obj(src);
  if (s.source === "github") return /^anthropics\//i.test(String(s.repo || ""));
  if (s.source === "git") return /^(https:\/\/github\.com\/|git@github\.com:)anthropics\//i.test(String(s.url || ""));
  return false;
};
/**
 * Whether a marketplace may have this name from this source: null, or the reason it can't (the reference wording). Run when
 * one is added and again on every load, so a marketplace that now fails stops loading with its plugins.
 */
export function marketplaceNameError(name, src = null) {
  const n = String(name || "");
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/.test(n)) return "Marketplace name cannot contain control or bidirectional-formatting characters";
  if (/[^\x20-\x7e]/.test(n)) return "Marketplace name impersonates an official Anthropic/Claude marketplace";
  if (!MARKET_NAME_RE.test(n) || n.includes("..")) return "Marketplace name \"" + n.slice(0, 80) + "\" is not valid: letters, digits, ., _ and -, starting with a letter or digit, and no ..";
  const low = n.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(INTERNAL_NAMES, low)) return "Marketplace name \"" + low + "\" is reserved for " + INTERNAL_NAMES[low];
  if (low.startsWith("claudeai-")) return "Cannot add marketplace \"" + n + "\": names starting with \"claudeai-\" are reserved for marketplaces hosted on claude.ai";
  if (RESERVED_NAMES.includes(low)) return officialSource(src) ? null : "Marketplace is registered from an untrusted source: the name " + low + " is reserved for official marketplaces, which come only from github.com/anthropics/";
  const sp = spelling(low);
  const twin = RESERVED_NAMES.find((r) => spelling(r) === sp);
  if (twin) return "\"" + n + "\" is another spelling of \"" + twin + "\", a reserved marketplace name";
  // (Look-alikes: "official-claude-plugins", "claude-plugins-v2", "anthropic-official"...)
  const words = sp.split(/[-_]+/);
  const brand = words.some((w) => w === "claude" || w === "anthropic" || w === "anthropics");
  const stems = RESERVED_NAMES.map((r) => spelling(r)).flatMap((r) => [r, r.replace(/-[^-]+$/, "")]).filter((r) => /claude|anthropic/.test(r));
  if (brand && (words.includes("official") || stems.some((r) => sp.startsWith(r + "-") || sp.endsWith("-" + r)))) return "Marketplace name impersonates an official Anthropic/Claude marketplace";
  return null;
}

// ── VERSION RANGES ──
export const parseV = (v) => { const m = /^v?(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([\w.-]+))?/.exec(String(v || "").trim()); if (!m) return null; const n = (x) => (x === undefined || /[xX*]/.test(x) ? null : +x); return { M: +m[1], m: n(m[2]), p: n(m[3]), pre: m[4] || "" }; };
const cmp = (a, b) => (a.M - b.M) || ((a.m || 0) - (b.m || 0)) || ((a.p || 0) - (b.p || 0)) || (a.pre && !b.pre ? -1 : !a.pre && b.pre ? 1 : a.pre < b.pre ? -1 : a.pre > b.pre ? 1 : 0);
/** Whether `version` is in the semver `range` (^ ~ >= > <= < = x, spaces for AND, || for OR). A pre-release only when the range opts in. */
export function satisfies(version, range) {
  const v = parseV(version);
  if (!v) return false;
  const r = String(range || "").trim();
  if (!r || r === "*") return !v.pre;
  return r.split("||").some((alt) => {
    const parts = alt.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return !v.pre;
    let preOk = false;
    const ok = parts.every((part) => {
      const m = /^(\^|~|>=|<=|>|<|=)?(.*)$/.exec(part), op = m[1] || "", w = parseV(m[2]);
      if (!w) return false;
      if (w.pre && w.M === v.M && (w.m || 0) === (v.m || 0) && (w.p || 0) === (v.p || 0)) preOk = true;
      const lo = { M: w.M, m: w.m || 0, p: w.p || 0, pre: w.pre };
      if (op === ">=") return cmp(v, lo) >= 0;
      if (op === ">") return cmp(v, lo) > 0;
      if (op === "<=") return cmp(v, lo) <= 0;
      if (op === "<") return cmp(v, lo) < 0;
      if (op === "^") { if (cmp(v, lo) < 0) return false; return w.M > 0 ? v.M === w.M : (w.m || 0) > 0 ? v.M === 0 && v.m === w.m : v.M === 0 && v.m === 0 && v.p === (w.p || 0); }
      if (op === "~") { if (cmp(v, lo) < 0) return false; return v.M === w.M && (w.m === null || v.m === w.m); }
      return v.M === w.M && (w.m === null || v.m === w.m) && (w.p === null || v.p === w.p) && (!w.pre || v.pre === w.pre);
    });
    return ok && (!v.pre || preOk);
  });
}
export const validRange = (r) => typeof r === "string" && r.trim().split(/\|\||\s+/).filter(Boolean).every((p) => /^(\^|~|>=|<=|>|<|=)?v?\d+(\.(\d+|[xX*]))?(\.(\d+|[xX*]))?(-[\w.-]+)?$/.test(p) || p === "*");

// ── WHAT A PLUGIN STARTS BY ITSELF (2026-12-31) ─────────────────────────────────────────────────────────────────────────
// Its connectors that run a command, its programs that keep running and its language servers. The person's computer starts only those the
// plugin's page shows: each is known by its whole configuration (startText, kept as a digest), whichever file it was found in.
export const startText = (kind, name, config) => JSON.stringify([kind, String(name), config]);
/** A connector's name in a plugin: anything that can be shown, at most 64 characters. */
// eslint-disable-next-line no-control-regex
export const serverNameOk = (n) => typeof n === "string" && n.length > 0 && n.length <= 64 && n !== "__proto__" && !/[\u0000-\u001f\u007f]/.test(n);

// ── WHAT A MARKETPLACE ENTRY ADDS TO ITS PLUGIN (2026-12-26) ─────────────────────────────────────────────────────────────
// The manifest reference, "Marketplace entries and the manifest": with no plugin.json the entry is the manifest; beside a
// plugin.json its commands, agents, skills, output styles and themes are added and its hooks take the place of the manifest's
// for the same event; with "strict": false the two together are a conflict. An entry whose source is the marketplace's own
// root and that lists skills loads only those.
const PARTS = ["commands", "agents", "skills", "hooks", "outputStyles", "themes"];
const WHOLE = ["mcpServers", "userConfig", "channels", "monitors", "experimental", "dependencies", "optionalDependencies"];
/** The most characters of JSON an entry's own parts may have. */
export const ENTRY_PARTS_MAX = 100_000;
/** What an entry says of its plugin's parts, to keep with the install: {} when nothing, or { error }. */
export function entryPartsOf(entry) {
  const e = obj(entry), out = {};
  for (const k of [...PARTS, ...WHOLE]) if (e[k] !== undefined && e[k] !== null) out[k] = e[k];
  if (!Object.keys(out).length) return {};
  if (e.strict === false) out.strict = false;
  if (typeof e.source === "string" && !e.source.replace(/^\.\/?/, "").replace(/\/+$/, "")) out.atRoot = true;
  const t = JSON.stringify(out);
  return t.length > ENTRY_PARTS_MAX ? { error: "its marketplace entry's own parts are over " + ENTRY_PARTS_MAX.toLocaleString("en-US") + " characters" } : JSON.parse(t);
}
/**
 * The manifest to read a plugin by: { manifest, extra: { commands, agents, skills }, hooks, onlySkills, issues } or { error }.
 * `has`: whether the plugin has its own plugin.json.
 */
export function manifestWithEntry(manifest, has, parts, name = "") {
  const p = obj(parts), issues = [], extra = {};
  if (has && p.strict === false && PARTS.some((k) => p[k] !== undefined)) return { error: "Plugin " + name + " has conflicting manifests: both plugin.json and marketplace entry specify components" };
  const inline = p.hooks && typeof p.hooks === "object" && !Array.isArray(p.hooks);
  if (p.hooks !== undefined && !inline) issues.push("hooks given as a file or a list are not yet supported in a marketplace entry: write them as an object");
  const onlySkills = p.atRoot === true && p.skills !== undefined;
  if (!has) { const m = { ...manifest }; for (const k of [...PARTS, ...WHOLE]) if (p[k] !== undefined && (k !== "hooks" || inline)) m[k] = p[k]; return { manifest: m, extra, hooks: null, onlySkills, issues }; }
  for (const k of ["commands", "agents", "skills"]) if (p[k] !== undefined) extra[k] = p[k];
  const need = {};
  for (const k of ["dependencies", "optionalDependencies"]) if (Array.isArray(p[k])) need[k] = [...(Array.isArray(manifest[k]) ? manifest[k] : []), ...p[k]];
  return { manifest: { ...manifest, ...need }, extra, hooks: inline ? (obj(p.hooks.hooks) === p.hooks.hooks ? p.hooks.hooks : p.hooks) : null, onlySkills, issues };
}
