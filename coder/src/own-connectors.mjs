// CONNECTORS OF OUR OWN (2026-12-31). Most of the directory (coder-catalog.mjs) is other companies' MCP servers that let Go Farther sign in by itself.
// Some services have none that everybody can use, or take only an app that was registered with them by hand. For those Go Farther has its own: an app of
// its own at the service, whose id and secret are two of the Worker's settings (`keys`), and where the service has no MCP server, one inside this Worker
// (own-servers.mjs; its `url` is then only its name, no address that is ever asked).
//
// WHILE EITHER SETTING IS MISSING THE CONNECTOR IS NOWHERE: not in Discover, not in suggestions, not in a team's list, and it can't be added by its
// address. Whoever asks for the directory asks `catalogFor(env)`, which is the plain one until then. Somebody who has it already keeps it.
//
// An entry has what one of the directory has (group, company, name, url, about, logo), and:
//   keys(env)   the two settings, each read by its name (test/plan-paths.test.mjs lists every setting the Worker reads)
//   also        names it goes by: for suggestions, and for a task's words that name it
//   signIn      the service's sign-in, known, so nothing is looked up: { authorize, token, scopes, issuer?, prompts?, me?, approve? }
//     issuer    what the sign-in may name itself as; {tenant} stands for a company's id
//     me        where the service says who signed in: { url, id, names: [the fields a name is in, best first] }
//     approve(id, back)   the link a company's admin approves Go Farther with, for everyone there
//     approval  what the service says when that is needed first: { yes, maybe } (maybe: the person, or their company, said no)
// The next ones (Google, HubSpot, Asana, Zoom) are an entry here, their two settings, and where needed a server beside Microsoft's.
import { CATALOG } from "./coder-catalog.mjs";

const GRAPH = "https://graph.microsoft.com/v1.0";
export const MICROSOFT_URL = "https://gofarther.dev/connectors/microsoft-365";

export const OWN = Object.freeze([
  {
    group: "Docs", company: "Microsoft 365", name: "Microsoft 365", url: MICROSOFT_URL, logo: "microsoft.svg",
    about: "Outlook mail, calendar and contacts, OneDrive, Excel, Word, PowerPoint, OneNote and To Do.",
    also: ["Outlook", "OneDrive", "OneNote", "Microsoft To Do", "Microsoft Excel", "Microsoft Word", "Office 365"],
    keys: (env) => ({ id: env.MICROSOFT_CLIENT_ID, secret: env.MICROSOFT_CLIENT_SECRET }),
    signIn: {
      // (`common`: work, school and personal accounts alike. Each kind's sign-in names itself by its own company's id.)
      authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
      issuer: "https://login.microsoftonline.com/{tenant}/v2.0", prompts: ["select_account"],
      // (Every one is the person's own to give: none needs an admin by itself. What each tool needs: ms365*.mjs. Teams, SharePoint and Planner would add theirs here.)
      scopes: ["offline_access", "User.Read", "Mail.ReadWrite", "Mail.Send", "Calendars.ReadWrite", "Contacts.ReadWrite", "Files.ReadWrite", "Notes.ReadWrite", "Tasks.ReadWrite"],
      me: { url: GRAPH + "/me?$select=id,displayName,mail,userPrincipalName", id: "id", names: ["mail", "userPrincipalName", "displayName"] },
      // (`/.default`: all that the app's own page at Microsoft lists, so an admin approves the same things once for everybody.)
      approve: (id, back) => "https://login.microsoftonline.com/organizations/v2.0/adminconsent?client_id=" + encodeURIComponent(id) + "&scope=https://graph.microsoft.com/.default&redirect_uri=" + encodeURIComponent(back),
      // (Microsoft's own numbers. 65004 is somebody's no: also what comes back from the page that says a company has to approve first.)
      approval: { yes: /AADSTS(?:65001|9009[0345])\b/, maybe: /AADSTS65004\b|\bconsent_required\b/ },
    },
  },
]);

const same = (a, b) => { try { const n = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, "") + x.search; }; return n(a) === n(b); } catch { return false; } };
/** Our own entry at this address, or null. */
export const ownOf = (url) => (url ? OWN.find((k) => k.url === url || same(k.url, url)) || null : null);
/** Its app's id and secret at the service, or null while one is missing. */
export function ownKeys(env, k) { const x = k && env ? k.keys(env) : null, id = x ? String(x.id || "").trim() : "", secret = x ? String(x.secret || "").trim() : ""; return id && secret ? { id, secret } : null; }

/** What the page, a suggestion or a team's list is given of one: what an entry of the directory has. */
const shown = ({ keys, signIn, also, ...k }) => k;
const MADE = new Map();
/** The directory as it is with these settings: the plain one, and each of ours whose two settings are there, at the end of its group. */
export function catalogFor(env) {
  const on = OWN.filter((k) => ownKeys(env, k));
  if (!on.length) return CATALOG;
  const key = on.map((k) => k.name).join("\n");
  if (!MADE.has(key)) {
    const out = [...CATALOG];
    for (const k of on) { const at = out.findLastIndex((x) => x.group === k.group); out.splice(at < 0 ? out.length : at + 1, 0, shown(k)); }
    MADE.set(key, Object.freeze(out));
  }
  return MADE.get(key);
}

// A COMPANY THAT WANTS TO APPROVE AN APP FIRST (2026-12-31): the person is told so in one sentence, with a link to send to their administrator, who opens
// it, signs in at the service and approves, once for everybody there. The link is ours and short (/api/coder/connectors/approve/<connector>); it only goes
// on to the service's own page. What came of a sign-in says it as `approve-<connector>` (it has to) or `maybe-<connector>` (somebody said no: it may).
const nick = (k) => k.url.split("/").pop();
const byNick = (n) => OWN.find((k) => nick(k) === n) || null;
/** The service's page where an admin approves it, "" when there is none. `n`: the connector as our link has it; `back`: our return address. */
export function approveLink(env, n, back) { const k = byNick(String(n || "")), key = ownKeys(env, k); return key && k.signIn.approve ? k.signIn.approve(key.id, back) : ""; }
/** What a sign-in's refusal means for that: "approve-…", "maybe-…", or "". `name`: whose sign-in it was; `said`: the service's words and codes. */
export function approvalIn(name, ...said) {
  const k = OWN.find((x) => x.name === name), a = k && k.signIn.approval, t = said.map((x) => String(x || "")).join(" ");
  return !a ? "" : a.yes.test(t) ? "approve-" + nick(k) : a.maybe.test(t) ? "maybe-" + nick(k) : "";
}
/** The same in words, for a page of ours in the browser (the app's own page has them too: public/mate-connectors.js wrongOne). `site`: where our link is. */
export function approvalWords(why, site) {
  const m = /^(approve|maybe)-([a-z0-9-]+)$/.exec(String(why || "")), link = m ? String(site || "").replace(/\/+$/, "") + "/api/coder/connectors/approve/" + m[2] : "";
  return !m ? "" : m[1] === "approve" ? "Your company has to approve Go Farther first. Send this link to its administrator: " + link : "The sign-in was not finished. If your company has to approve Go Farther first, send this link to its administrator: " + link;
}
