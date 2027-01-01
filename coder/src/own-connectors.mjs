// CONNECTORS OF OUR OWN (2026-12-31). Most of the directory (coder-catalog.mjs) is other companies' MCP servers that let Go Farther sign in by itself.
// Some services have none that everybody can use, or take only an app that was registered with them by hand. For those Go Farther has its own: an app of
// its own at the service, whose id and secret are two of the Worker's settings (`keys`), and where the service has no MCP server, one inside this Worker
// (own-servers.mjs; its `url` is then only its name, no address that is ever asked).
//
// WHILE EITHER SETTING IS MISSING THE CONNECTOR IS NOWHERE: not in Discover, not in suggestions, not in a team's list, and it can't be added by its
// address. Whoever asks for the directory asks `catalogFor(env)`, which is the plain one until then. Somebody who has it already keeps it.
//
// An entry has what one of the directory has (group, company, name, url, about, logo), and:
//   suite       the name several of them stand under in a list: one company's apps, each a connector of its own (2027-01-01)
//   find        more words a search finds it by
//   keys(env)   the two settings, each read by its name (test/plan-paths.test.mjs lists every setting the Worker reads)
//   also        names it goes by, for a task's words that name it
//   signIn      the service's sign-in, known, so nothing is looked up: { authorize, token, scopes, issuer?, prompts?, me?, approve? }
//     issuer    what the sign-in may name itself as; {tenant} stands for a company's id
//     me        where the service says who signed in: { url, id, names: [the fields a name is in, best first] }
//     approve   { nick, link(id, back), all }: the page a company's admin approves Go Farther at, for everyone there. `nick`: what it is called in our own link;
//               `all`: what is approved with it, where that is more than the one
//     approval  what the service says when that is needed first: { yes, maybe } (maybe: the person, or their company, said no)
// The next ones (Google, HubSpot, Asana, Zoom) are an entry here, their two settings, and where needed a server beside Microsoft's.
import { CATALOG } from "./coder-catalog.mjs";

// MICROSOFT 365: SIX CONNECTORS (2027-01-01; one until then, which nobody had). One app at Microsoft, one pair of settings and one return address, and each
// connector signs in for itself and asks for its own permissions only, so one can be connected without the others, each with another account, and one
// disconnected while the others stay. Microsoft adds what is asked now to what the person gave the app before ("incremental consent"), and may give a sign-in
// more than it asked for: a connector still has only its own tools (ms365.mjs).
// (Every permission is the person's own to give: none needs an admin by itself. "Files.ReadWrite" beside "….All" in Excel: Microsoft's pages name only
// that one for its workbook calls. "Files.Read" in Outlook: only to take a file of their own OneDrive along with a mail.)
const GRAPH = "https://graph.microsoft.com/v1.0", LOGIN = "https://login.microsoftonline.com/", SUITE = "Microsoft 365";
const microsoft = (slug, name, logo, about, scopes, more = {}) => ({
  group: "Docs", company: SUITE, suite: SUITE, name, url: "https://gofarther.dev/connectors/" + slug, logo, about, find: "Office 365", ...more,
  keys: (env) => ({ id: env.MICROSOFT_CLIENT_ID, secret: env.MICROSOFT_CLIENT_SECRET }),
  signIn: {
    // (`common`: work, school and personal accounts alike. Each kind's sign-in names itself by its own company's id.)
    authorize: LOGIN + "common/oauth2/v2.0/authorize", token: LOGIN + "common/oauth2/v2.0/token", issuer: LOGIN + "{tenant}/v2.0", prompts: ["select_account"],
    scopes: ["offline_access", "User.Read", ...scopes],
    me: { url: GRAPH + "/me?$select=id,displayName,mail,userPrincipalName", id: "id", names: ["mail", "userPrincipalName", "displayName"] },
    // (`/.default`: all that the app's own page at Microsoft lists, so an admin approves it once for everybody and for all six.)
    approve: { nick: "microsoft-365", all: "Outlook, Outlook Calendar, Excel, OneDrive, OneNote and Microsoft To Do", link: (id, back) => LOGIN + "organizations/v2.0/adminconsent?client_id=" + encodeURIComponent(id) + "&scope=https://graph.microsoft.com/.default&redirect_uri=" + encodeURIComponent(back) },
    // (Microsoft's own numbers. 65004 is somebody's no: also what comes back from the page that says a company has to approve first.)
    approval: { yes: /AADSTS(?:65001|9009[0345])\b/, maybe: /AADSTS65004\b|\bconsent_required\b/ },
  },
});

export const OWN = Object.freeze([
  microsoft("outlook", "Outlook", "outlook.svg", "Your mail, its rules and your contacts.", ["Mail.ReadWrite", "Mail.Send", "MailboxSettings.ReadWrite", "Contacts.ReadWrite", "Files.Read"], { find: "Office 365 Hotmail email", also: ["Hotmail"] }),
  microsoft("outlook-calendar", "Outlook Calendar", "outlook.svg", "Your events, invites and free time.", ["Calendars.ReadWrite", "Calendars.ReadWrite.Shared"], { find: "Office 365 Hotmail events meetings" }),
  microsoft("excel", "Excel", "excel.svg", "Make, read and change workbooks.", ["Files.ReadWrite", "Files.ReadWrite.All"], { find: "Office 365 spreadsheets sheets" }),
  microsoft("onedrive", "OneDrive", "onedrive.svg", "Your files, with Word and PowerPoint.", ["Files.ReadWrite.All"], { find: "Office 365 documents pdf", also: ["Microsoft Word", "Microsoft PowerPoint"] }),
  microsoft("onenote", "OneNote", "onenote.svg", "Find, read and write notes.", ["Notes.ReadWrite"]),
  microsoft("microsoft-to-do", "Microsoft To Do", "microsoft-to-do.svg", "See, add and finish tasks.", ["Tasks.ReadWrite"], { find: "Office 365 todo lists", also: ["Microsoft Todo"] }),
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
const nick = (k) => k.signIn.approve.nick;
const byNick = (n) => OWN.find((k) => k.signIn.approve && nick(k) === n) || null;
/** The service's page where an admin approves it, "" when there is none. `n`: the connector as our link has it; `back`: our return address. */
export function approveLink(env, n, back) { const k = byNick(String(n || "")), key = ownKeys(env, k); return key ? k.signIn.approve.link(key.id, back) : ""; }
/** What a sign-in's refusal means for that: "approve-…", "maybe-…", or "". `name`: whose sign-in it was; `said`: the service's words and codes. */
export function approvalIn(name, ...said) {
  const k = OWN.find((x) => x.name === name), a = k && k.signIn.approve && k.signIn.approval, t = said.map((x) => String(x || "")).join(" ");
  return !a ? "" : a.yes.test(t) ? "approve-" + nick(k) : a.maybe.test(t) ? "maybe-" + nick(k) : "";
}
/** The same in words, for a page of ours in the browser (the app's own page has them too: public/mate-connectors.js wrongOne). `site`: where our link is. */
export function approvalWords(why, site) {
  const m = /^(approve|maybe)-([a-z0-9-]+)$/.exec(String(why || "")), k = m && byNick(m[2]), all = k ? k.signIn.approve.all || "" : "", link = m ? String(site || "").replace(/\/+$/, "") + "/api/coder/connectors/approve/" + m[2] : "";
  return !m ? "" : m[1] === "approve" ? "Your company has to approve Go Farther first. " + (all ? "One approval covers " + all + ". " : "") + "Send this link to its administrator: " + link : "The sign-in was not finished. If your company has to approve Go Farther first, send this link to its administrator" + (all ? " (one approval covers " + all + ")" : "") + ": " + link;
}
