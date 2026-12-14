/**
 * A SAVED ENVIRONMENT'S NETWORK ACCESS (the owner, 2026-12-14): Full, Limited or None, chosen in the environment's form on the
 * New chat screen (desktop/envs.js keeps it; desktop/local.js sends it to the runner in `init`). Full is the chat as before.
 *
 *   Limited  The listed sites go through; any other site ASKS (the owner, 2026-12-14: "the two layers stack; the stricter
 *            wins, and outside the list means ask, not block"). Commands: the local sandbox (coder-local-sandbox.mjs) is on
 *            for the chat with exactly those sites as its allowed list, so another site gets its "Allow this site?" card
 *            (refused when no one can answer, or when the person's own settings say strictAllowlist); no retry outside it and
 *            no excluded commands. web_fetch: the Permissions page's WebFetch row first (Never refuses, Ask asks for every
 *            site); on Always allow (or in Auto) a listed site runs, another asks, with "always for this site" saving a
 *            WebFetch(domain:…) allow rule. web_search always asks first: it runs at the model's provider and can draw on any
 *            site, so it cannot be held to a list.
 *   None     No site at all and no question: commands have no network, web_fetch and web_search are refused.
 *
 * Where the sandbox cannot run (Windows), commands are NOT fenced: only the web tools are limited, and the chat is told so once
 * (server.mjs). Where it should run but fails to start (Mac, Linux), commands are not started at all (failIfUnavailable).
 * Connectors (MCP), hooks and the person's own ! commands are not affected. Kept free of Node modules.
 */

/** One site: a host name ("api.example.com", "localhost") or a wildcard for its subdomains ("*.example.com"). */
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
export const SITE_RE = new RegExp("^(?:\\*\\.(?=" + LABEL + "\\.))?" + LABEL + "(?:\\." + LABEL + ")*$");
export const SITES_MAX = 200;
export const NET_MODES = Object.freeze(["full", "limited", "none"]);

/** Why one line of the sites box is not a site ("" when it is one). The same words as desktop/envs.js and the page. */
export function siteProblem(line) {
  const s = String(line || "").trim().toLowerCase();
  if (!s) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) return "“" + s.slice(0, 80) + "”: leave out " + s.split("//")[0] + "//. Write only the site, like example.com.";
  if (/[/?#]/.test(s)) return "“" + s.slice(0, 80) + "”: leave out the path. Write only the site, like example.com.";
  if (s.length > 253 || !SITE_RE.test(s)) return "“" + s.slice(0, 80) + "” is not a site. Write a site like example.com, or *.example.com for its subdomains.";
  return "";
}

/** The environment's network setting as the runner keeps it: null for Full (or anything unreadable), else { mode, sites, name }. */
export function cleanEnvNet(n) {
  if (!n || typeof n !== "object") return null;
  const mode = String(n.mode || "").toLowerCase();
  if (mode !== "limited" && mode !== "none") return null;
  const sites = mode === "none" ? [] : [...new Set((Array.isArray(n.sites) ? n.sites : []).map((x) => String(x || "").trim().toLowerCase()).filter((x) => x && !siteProblem(x)))].slice(0, SITES_MAX);
  return { mode, sites, name: String(n.name || "").replace(/\s+/g, " ").trim().slice(0, 80) };
}

// (One runner is one chat: the setting is the runner's own, set once by coder-local.mjs.)
let NET = null;
export function setEnvNet(n) { NET = cleanEnvNet(n); return NET; }
export const envNet = () => NET;

/** Whether a host is one of the sites: the sandbox's own matching ("*.example.com" covers its subdomains, not example.com). */
export function siteListed(host, sites) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return false;
  return (Array.isArray(sites) ? sites : []).some((d) => { const n = String(d || "").toLowerCase(); return n.startsWith("*.") ? h.endsWith(n.slice(1)) : h === n; });
}

const envWords = (n) => (n && n.name ? "This chat's environment, " + n.name + "," : "This chat's environment");
const modeWord = (n) => (n.mode === "none" ? "None" : "Limited");

/** Why a web tool's call is refused outright by the environment (None only), or "". No rule, hook or card overrides it. */
export function webRefusal(tool, args, n = NET) {
  if (!n || n.mode !== "none") return "";
  if (tool === "web_search") return envWords(n) + " sets Network access to None, so web search is turned off in this chat. Don't search another way; tell the user it needs a change to the environment's Network access.";
  if (tool === "web_fetch") return envWords(n) + " sets Network access to None, so web pages can't be fetched in this chat. Don't fetch it another way; tell the user it needs a change to the environment's Network access.";
  return "";
}
const hostOf = (u) => { try { return new URL(String(u || "")).hostname.toLowerCase(); } catch { return ""; } };
/** Whether the person's own allow rules name this site: WebFetch(domain:host) or WebFetch(domain:*.parent). */
function domainAllowed(host, rules) {
  const list = rules && Array.isArray(rules.allow) ? rules.allow : [];
  return list.some((r) => {
    const m = /^WebFetch\(domain:([^)]+)\)$/.exec(String(r || "").trim());
    if (!m) return false;
    const d = m[1].trim().toLowerCase();
    return d.startsWith("*.") ? host.endsWith(d.slice(1)) : host === d;
  });
}
/**
 * A Limited environment's question for a page fetch: { why, host, suggest } when the site is not on its list and no allow rule
 * of the person's names the site; null otherwise (Full, None, a listed site, or a site the person allowed with "always").
 * The caller asks only where the WebFetch row would not ask anyway, and never over a Never.
 */
export function fetchAsk(args, rules = null, n = NET) {
  if (!n || n.mode !== "limited") return null;
  const host = hostOf(args && args.url);
  if (!host || siteListed(host, n.sites) || domainAllowed(host, rules)) return null;
  return { host, why: envWords(n) + " sets Network access to Limited, and " + host + " is not one of its sites. Coder wants to fetch content from " + host, suggest: host.includes("*") ? null : ["WebFetch(domain:" + host + ")"] };
}
/** A Limited environment's question before a web search ("" for Full and None). */
export const searchAsk = (n = NET) => (n && n.mode === "limited" ? envWords(n) + " sets Network access to Limited, and a web search can reach any site, so Coder asks first." : "");

/** The environment's network part of a local chat's system prompt (Coder's own chats only). */
export function envNetNote(n = NET, { fenced = true } = {}) {
  if (!n) return "";
  const what = n.mode === "none" ? "no network: commands can't reach any site, and web_fetch and web_search are refused" : "a limited network: commands and web_fetch reach these sites without asking: " + (n.sites.length ? n.sites.join(", ") : "(none)") + ". Any other site, and every web_search, asks the user first, and is refused when no one can answer, so prefer the listed sites";
  return "Network access. This chat's saved environment gives it " + what + "." + (fenced ? "" : " On this computer commands are not fenced (the sandbox doesn't run here); only the web tools are limited. Keep to the allowed sites anyway.") + " The user changes this by editing the environment; don't try to get around it.";
}

/** The sandbox settings for a chat from a Limited or None environment: `cfg` (the engine's full config) with the network locked. */
export function withEnvNet(cfg, n = NET, platform = "") {
  if (!n || !cfg || typeof cfg !== "object") return cfg;
  return {
    ...cfg,
    enabled: true,
    allowedDomains: n.mode === "limited" ? [...n.sites] : [],
    // (Limited: another site asks, unless the person's own settings refuse without asking. None: nothing to ask about.)
    strictAllowlist: n.mode === "none" ? true : cfg.strictAllowlist === true,
    allowUnsandboxed: false,
    excludedCommands: [],
    // (Where the sandbox should run but fails to start, commands are not started rather than run with full network.)
    failIfUnavailable: platform === "win32" ? cfg.failIfUnavailable === true : true,
    envNet: { mode: n.mode, sites: [...n.sites], name: n.name },
  };
}

/** What /sandbox says when the person tries to loosen it in such a chat. */
export const sandboxLockedSaid = (n = NET) => (n ? envWords(n) + " sets Network access to " + modeWord(n) + ", so the sandbox stays on in this chat and its sites come from the environment. To change that, edit the environment and start a new chat." : "");

/** The one note on a computer where commands can't be fenced (Windows). */
export const notFencedNote = (n = NET) => (n ? envWords(n) + " sets Network access to " + modeWord(n) + ", but commands can't be fenced on this computer: only Coder's web tools are limited here; commands are not." : "");
