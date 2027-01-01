/**
 * WHICH CONNECTORS REALLY FIT A SEARCH (2026-12-22, PS17 in docs/tool-by-tool.md, section 16). The "Suggested connectors" card
 * showed after every tool search that found nothing, whatever it was about. Now it shows by itself only when the search, or the
 * person's own message, names a service in the directory (coder-catalog.mjs) or plainly needs one ("my email", "my calendar"),
 * and that connector isn't connected yet. No model call: the names, keywords and few word patterns below decide.
 *
 * - A NAME that is no ordinary word (Supabase, Jira, "Better Stack") counts wherever a search has it.
 * - A NAME THAT IS AN ORDINARY WORD (Linear, Notion, Sentry: SOFT) counts beside one of its own words ("linear issues"),
 *   with "connector" or "account", as the whole search, or written with its capital.
 * - A NAME THAT IS A VERB OR A COMPUTER WORD (Make, Close, Port: HARD) counts only with "connector", "account" and the like.
 * - THE PERSON'S MESSAGE is held to more: it is often about code that merely uses a service ("fix the Stripe webhook"), so the
 *   service must be somewhere to look or put things ("in Linear", "my Notion", "the Jira ticket").
 * - APPS THE DIRECTORY REACHES THROUGH ZAPIER ("thousands of apps through your Zapier account": Gmail, Google Calendar, Slack).
 * A new connector whose name is an ordinary word goes into SOFT or HARD; its other names go into ALIASES.
 */
import { CATALOG } from "./coder-catalog.mjs";
import { sameServer } from "./coder-mcp.mjs";

/** The most the card lists by itself. */
export const FIT_MAX = 3;
const words = (s) => s.split(" ");

// Other names a connector is known by (and the short form of one whose directory name is longer). Microsoft's all together: the three most used of its six (2027-01-01).
const OFFICE = ["microsoft 365", "office 365", "m365"];
const ALIASES = {
  "Jira and Confluence": ["jira", "confluence", "atlassian"], "ClickHouse Cloud": ["clickhouse"], "CockroachDB Cloud": ["cockroachdb"], "Typesense Cloud": ["typesense"], "Prisma Postgres": [],
  "Grafana Cloud": ["grafana"], "HeyGen HyperFrames": ["heygen"], "Lucid": ["lucidchart", "lucidspark"],
  "Cloudinary Assets": ["cloudinary"], "S&P Kensho": ["kensho"], "Fireflies.ai": ["fireflies"], "Otter.ai": ["otter notes", "otter transcripts"],
  "monday.com": ["monday board", "monday boards"], "Parallel Search": ["parallel ai"], "Cal.com": ["calcom"], "Hugging Face": ["huggingface"],
  "Meta Ads (Pipeboard)": ["meta ads", "facebook ads", "instagram ads"], "Google Ads (Pipeboard)": ["google ads", "adwords"], "Snapchat Ads (Pipeboard)": ["snapchat ads"], "TikTok Ads (Pipeboard)": ["tiktok ads"], "Adspirer": ["linkedin ads"],
  "Outlook": ["outlook email", "outlook emails", "outlook inbox", "outlook contacts", "microsoft outlook", "hotmail", ...OFFICE], "Outlook Calendar": ["microsoft calendar"], "Excel": ["microsoft excel", ...OFFICE], "OneDrive": ["one drive", "microsoft word", "microsoft powerpoint", ...OFFICE], "Microsoft To Do": ["microsoft todo", "ms to do"],
};
// Names that are ordinary words, with the words that make them the service.
const SOFT = {
  Linear: "issue ticket backlog cycle project workspace team", Notion: "page database workspace doc note wiki table board", Sentry: "error issue release alert event crash failing", Stripe: "payment customer invoice subscription payout charge refund product dashboard balance",
  Neon: "branch database postgres project", Railway: "deployment service project variable log", Convex: "deployment function table", Honeycomb: "trace event dataset", Shortcut: "story epic iteration", Sanity: "document dataset schema studio",
  Framer: "site", Miro: "board diagram", Mercury: "transaction bank balance", Ramp: "card bill reimbursement expense", Plaid: "transaction", Paddle: "subscription transaction", Wise: "transfer balance recipient", Clerk: "user organization",
  Apollo: "contact lead prospect", Granola: "note meeting transcript", Fathom: "recording meeting note transcript", Amplitude: "chart event experiment", Expo: "build", Postman: "collection workspace", Greenhouse: "candidate job interview",
  Devin: "session", Attio: "record contact", "Common Room": "contact signal", "Monte Carlo": "alert lineage", "Better Stack": "log monitor incident uptime",
  Outlook: "email mail inbox contact message folder", Excel: "online workbook",
  Consensus: "paper", Webflow: "site cms collection", Vanta: "control test vendor", Exa: "search", Tally: "form submission", Folk: "", Hex: "notebook", Buildkite: "build pipeline",
};
// Verbs and computer words: never by the name alone.
const HARD = new Set(["Make", "Close", "Craft", "Resend", "Replicate", "Glide", "Jam", "Wave", "Port", "Socket", "Steel", "Mem", "Elastic", "Clay", "folk", "Outreach", "Dialer", "Bubble", "Chromatic", "Synapse", "Zine", "Guru", "Lucid", "Axiom", "You.com", "Parallel Search", "Financial Datasets", "Hive Intelligence"]);
// Apps with no connector of their own in the directory, which Zapier reaches.
const ZAPIER_APPS = { Gmail: ["gmail", "google mail"], "Google Calendar": ["google calendar", "gcal"], "Google Sheets": ["google sheets", "google sheet"], "Google Drive": ["google drive"], "Google Docs": ["google docs", "google doc"], "Google Contacts": ["google contacts"], Outlook: ["outlook email", "outlook emails", "outlook inbox", "outlook calendar", "microsoft outlook"], Slack: ["slack"], "Microsoft Teams": ["microsoft teams", "ms teams"], Discord: ["discord"], HubSpot: ["hubspot"], Salesforce: ["salesforce"], Dropbox: ["dropbox"], OneDrive: ["onedrive"], Asana: ["asana"], QuickBooks: ["quickbooks"] };
const EMAIL = { app: "Gmail", like: /gmail|e-?mail|outlook(?! calendar)|fastmail/i }, CAL = { app: "Google Calendar", like: /calendar|outlook/i };

const SERVICE = new Set(words("connector connectors mcp integration integrations account workspace"));
const FILLER = new Set([...SERVICE, ...words("tool tools app my the our a an to for in on of use open search find list get read please api connect with from and or")]);
const CUE = new Set(words("in on from to into via through check open connect my our search read"));
const JOIN = new Set(words("and or then for so please that which with about today tomorrow now by because but if"));
// What a service's name is followed by when the message is about code, not about the service's own things.
const CODEISH = new Set(words("webhook webhooks api apis sdk library package client key keys code component components handler style styles css config configuration schema button icon logo theme plugin driver adapter function functions endpoint endpoints script template templates import clone module class wrapper types provider checkout element elements hook hooks route routes env token tokens secret query queries error errors login auth"));
const FIELD = new Set(words("address addresses field fields template templates validation validator regex form column service server module function class input component queue is was as signature header footer layout link button to widget page view grid library picker app code css table format notification notifications test tests"));
const THINGS = new Set(words("issue issues ticket tickets board boards project projects workspace account page pages doc docs database databases invoice invoices campaign campaigns contact contacts message messages channel channels inbox dashboard dashboards incident incidents record records base bases list lists card cards post posts subscriber subscribers order orders survey surveys file files folder folders sheet sheets event events design designs booking bookings conversation conversations deployment deployments log logs site sites domain domains customer customers deal deals report reports lead leads task tasks note notes meeting meetings"));
// "Write a function that posts to Slack" is code to write, not a thing to do in Slack.
const BUILD = /\b(?:write|build|create|make|implement|add|code|fix|refactor|style|debug|design|update|change|test)\s+(?:\S+\s+){0,3}?(?:function|script|component|class|endpoint|webhook|handler|module|hook|route|api|sdk|apps?|site|website|bot|button|form|modal|page|library|client|wrapper|cli|server|widget|feature|template|integration|login|section|field|column|parser|code)\b/i;

const fold = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const single = (w) => w.replace(/ies$/, "y").replace(/(ss|sh|ch|x)es$/, "$1").replace(/([^s])s$/, "$1");
/** The words of a text with their own letters; `end`: a stop follows (a dot inside a name, as in Cal.com, is none). */
function wordsOf(text) {
  const out = [], re = /[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/g;
  for (let m, last = 0; (m = re.exec(text)); last = re.lastIndex) {
    if (out.length && /[,;:!?]\s|[()"“”\n]|\.\s|\s[-–—]\s/.test(text.slice(last, m.index))) out[out.length - 1].end = true;
    out.push({ w: m[0].toLowerCase(), raw: m[0], end: false });
  }
  if (out.length) out[out.length - 1].end = true;
  return out;
}
const nameWords = (n) => wordsOf(n).map((x) => x.w);
/** Where a name stands in the words: each place's first and last word. A name of several words written as one counts too. */
function places(list, name) {
  const n = nameWords(name), one = n.join(""), out = [];
  if (!n.length) return out;
  for (let i = 0; i < list.length; i++) {
    if (n.length > 1 && one.length >= 5 && list[i].w === one) { out.push([i, i]); continue; }
    if (n.every((w, k) => list[i + k] && list[i + k].w === w && (k === n.length - 1 || !list[i + k].end))) out.push([i, i + n.length - 1]);
  }
  return out;
}
/** A name written with its capital, in a text that isn't all capitals (then a capital says nothing). */
const capital = (list, i) => /^[A-Z]/.test(list[i].raw) && list.some((x) => /[a-z]/.test(x.raw));
const beside = (list, a, b, set) => { const p = list[a - 1], n = list[b + 1]; return (!!p && !p.end && set(p.w)) || (!!n && !list[b].end && set(n.w)); };

/** Each connector's ways of being named: { k, names, kind, own }, for a directory (own-connectors.mjs catalogFor: the plain one, or with ours in it). */
const WAYS = new WeakMap();
function waysOf(catalog) {
  if (WAYS.has(catalog)) return WAYS.get(catalog);
  const list = catalog.map(one);
  const w = { list, said: new Set(list.filter((e) => e.kind !== "hard").flatMap((e) => nameWords(e.names[0]))), zapier: catalog.find((k) => k.name === "Zapier") || null, more: new Set(list.flatMap((e) => [...e.names.map((n) => n.toLowerCase()), ...e.more])) };
  WAYS.set(catalog, w); return w;
}
const one = (k) => ({ k, kind: HARD.has(k.name) ? "hard" : Object.hasOwn(SOFT, k.name) ? "soft" : "plain", own: new Set(words(SOFT[k.name] || "").filter(Boolean)), names: [k.name.replace(/\s*\(.*\)$/, "")], more: ALIASES[k.name] || [] });

/** Whether a search names it. */
function inQuery(list, name, kind, own, said = new Set()) {
  const rest = (a, b) => list.filter((_, i) => i < a || i > b).map((x) => x.w);
  return places(list, name).some(([a, b]) => {
    if (kind === "plain") return true;
    if (beside(list, a, b, (w) => SERVICE.has(w))) return true;
    const others = rest(a, b);
    if (kind === "hard") return !others.length && capital(list, a);
    if (others.every((w) => FILLER.has(w) || said.has(w)) || beside(list, a, b, (w) => own.has(single(w)))) return true;
    if (a > 0 && capital(list, a)) return true;
    return own.size > 0 && !!list[a - 1] && CUE.has(list[a - 1].w) && list.slice(Math.max(0, a - 5), a - 1).some((x) => own.has(single(x.w)));
  });
}
/** Whether the person's message has the service as a place to look or put things. */
function inRequest(list, name, kind, own) {
  return places(list, name).some(([a, b]) => {
    const next = list[b].end ? null : list[b + 1], prev = list[a - 1] && !list[a - 1].end ? list[a - 1] : null;
    if (beside(list, a, b, (w) => SERVICE.has(w)) && !(kind === "hard" && !capital(list, a))) return true;
    if (kind === "hard") return false;
    if (next && own.has(single(next.w))) return true;
    if (next && CODEISH.has(next.w)) return false;
    let p = prev; if (p && ["the", "a", "an", "my", "our"].includes(p.w) && list[a - 2] && !list[a - 2].end && !["my", "our"].includes(p.w)) p = list[a - 2];
    const cue = !!p && CUE.has(p.w);
    if (kind === "plain") return cue || (!!next && THINGS.has(next.w));
    if (!cue) return false;
    if (capital(list, a)) return true;
    if (["my", "our", "connect"].includes(p.w)) return !next || JOIN.has(next.w);
    return list.slice(Math.max(0, a - 6), a - 1).some((x) => own.has(single(x.w)) || (own.has("issue") && /^[a-z]{2,6}-\d+$/.test(x.w)));
  });
}

const MAIL_ONLY = new Set(words("read search check list send find get draft compose reply forward my unread recent latest new email emails e-mail e-mails mail inbox mailbox message messages tool tools owner user"));
const CAL_ONLY = new Set(words("my calendar calendars event events meeting meetings appointment appointments schedule today tomorrow create list add check availability read get find view tool tools owner user"));
/** "my email", "my calendar": what a search or a message needs without naming a service. */
function needsQuery(list) {
  const w = list.map((x) => x.w), out = [];
  if ((w.length === 1 && w[0] === "outlook") || (w.every((x) => MAIL_ONLY.has(x)) && w.some((x) => /^(?:e-?mails?|inbox|mailbox)$/.test(x)))) out.push(EMAIL);
  if (w.every((x) => CAL_ONLY.has(x)) && w.some((x) => /^calendars?$/.test(x))) out.push(CAL);
  return out;
}
function needsRequest(text) {
  const out = [], after = (m) => { const n = /^\s+([A-Za-z-]+)/.exec(text.slice(m.index + m[0].length)); return n ? n[1].toLowerCase() : ""; };
  const any = (re, no = FIELD) => { for (const m of text.matchAll(re)) if (!no.has(after(m))) return true; return false; };
  if (any(/\b(?:my|our)\s+(?:\w+\s+)?(?:inbox|mailbox|e-?mails)\b/gi) ||
    any(/\b(?:check|read|search|scan|sort|clean|triage|answer|organi[sz]e|summari[sz]e|open|through|in|from|at)\s+(?:up\s+)?my\s+(?:\w+\s+)?e-?mail\b/gi) ||
    [...text.matchAll(/\b(?:find|search|read|check|answer|forward|reply\s+to)\s+(?:\w+\s+){0,2}?e-?mails?\s+(?:from|about)\s+(?:the\s+|a\s+)?(\w+)/gi)].some((m) => !FIELD.has(m[1].toLowerCase()) && !/^(?:database|db|csv|json|file|api|users?|array|list|log|logs)$/i.test(m[1])) ||
    /\b(?:[Ss]end|[Ww]rite|[Dd]raft)\s+(?:\w+\s+){0,3}?e-?mails?\s+to\s+(?:ADDRESS|my\s+(?!users?\b|customers?\b|app\b)\w+|[A-Z][a-z]+)/.test(text)) out.push(EMAIL);
  if (any(/\b(?:my|our)\s+(?:\w+\s+)?calendar\b/gi, FIELD) && !/\b(?:style|debug|refactor|render|fix)\b[^.!?]*\bcalendar\b/i.test(text) ||
    /\b(?:schedule|book|set\s+up)\s+an?\s+(?:\w+\s+){0,2}?(?:meeting|call|appointment)\s+with\b/i.test(text) || /\b(?:meetings?|appointments?)\b[^.!?]{0,20}\bdo\s+i\s+have\b/i.test(text) || any(/\b(?:what|when|which|list|show|check)\b[^.!?]{0,20}\bmy\s+(?:next\s+|upcoming\s+)?(?:meetings?|appointments?)\b/gi)) out.push(CAL);
  return out;
}
/** The person's message without what isn't their words about services: code, links, file paths; addresses as one word. */
const plainWords = (t) => String(t || "").replace(/```[\s\S]*?(?:```|$)/g, " . ").replace(/`[^`\n]*`/g, " code ").replace(/\bhttps?:\/\/\S+/gi, " link ").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "ADDRESS")
  .replace(/(?:^|(?<=\s))(?:[~.]{0,2}[\\/]\S+|[A-Za-z]:\\\S+|\S+[\\/]\S+[\\/]\S*|\S+\.(?:[cm]?[jt]sx?|css|scss|html?|py|json|md|ya?ml|toml|go|rs|rb|java|php|sql|sh|txt|csv|env)\b\S*)/gi, " file ");

const connected = (c) => !!c && !c.disabled && (c.status || "ok") === "ok";
/**
 * The connectors that fit, best first, at most FIT_MAX: [{ name, url, id?, logo?, for? }]. `query`: the search. `request`: the
 * person's message ("" when the search found something of its own, so only the search itself counts). `owned`: their connectors
 * (as readConnectors gives them): one connected already is left out, on or off in the chat; one waiting for a sign-in or out of
 * reach comes with its `id`. `have`: names of what the chat has connected; `known`: of what waits for a sign-in or failed there
 * (the chat is told of those already). `catalog`: the directory as it is here (catalogFor). `for`: the app reached through Zapier.
 */
export function fitConnectors({ query = "", request = "", owned = [], have = [], known = [], catalog = CATALOG } = {}) {
  const ways = waysOf(catalog), ZAPIER = ways.zapier;
  const q = wordsOf(String(query || "").slice(0, 500).replace(/_+/g, " ").replace(/^\s*select:.*$/i, "")).slice(0, 40);
  const said = plainWords(String(request || "").slice(0, 6000));
  // (Sentence by sentence: one that asks for code to be written says nothing about where to look.)
  const parts = said.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.trim() && !BUILD.test(s)).slice(0, 80), said2 = parts.map(wordsOf);
  const hits = new Map();
  const put = (k, score, app = "") => { const o = hits.get(k) || { k, score: 0, apps: [] }; o.score = Math.max(o.score, score); if (app && !o.apps.includes(app)) o.apps.push(app); hits.set(k, o); };
  const first = (names) => { let at = 99; for (const n of names) for (const [a] of places(q, n)) at = Math.min(at, a); return at / 100; };
  for (const e of ways.list) {
    if (e.names.some((n) => inQuery(q, n, e.kind, e.own, ways.said)) || e.more.some((n) => inQuery(q, n, "plain", e.own))) put(e.k, 100 - first([...e.names, ...e.more]));
    else if (said2.some((l) => e.names.some((n) => inRequest(l, n, e.kind, e.own)) || e.more.some((n) => inRequest(l, n, "plain", e.own)))) put(e.k, 50);
  }
  const mine = owned.filter((c) => c && c.url), taken = [...have, ...mine.filter(connected).map((c) => c.name)].map((n) => String(n || "")).filter(Boolean);
  const custom = [];
  const app = (name, like, score) => {
    // (Connected in another way, a Gmail connector of their own: nothing to suggest. One waiting for its sign-in goes first.)
    if (taken.some((n) => like.test(n))) return;
    const own = mine.find((c) => like.test(c.name || ""));
    if (own) { if (!custom.some((x) => x.c === own)) custom.push({ c: own, score }); } else if (ZAPIER && !known.some((n) => like.test(String(n)))) put(ZAPIER, score, name);
  };
  for (const [name, called] of Object.entries(ZAPIER_APPS)) {
    if (called.some((n) => ways.more.has(n))) continue; // (the directory has its own for it: no way round)
    const like = new RegExp(name.replace(/ /g, "[\\s_-]*"), "i");
    if (called.some((n) => inQuery(q, n, "plain", new Set()))) app(name, like, 80);
    else if (said2.some((l) => called.some((n) => inRequest(l, n, "plain", new Set())))) app(name, like, 40);
  }
  // ("My Outlook calendar", with one of that name in the directory: that one, and no way round to another calendar. 2027-01-01.)
  const named = (n) => [...hits.values()].some((h) => h.k.suite && n.like.test(h.k.name));
  if (q.length && !(q.length === 1 && hits.size)) for (const n of needsQuery(q)) if (!named(n)) app(n.app, n.like, 70); // ("outlook" alone, with one of that name in the directory: that one)
  for (const n of new Set(parts.flatMap(needsRequest))) if (!named(n)) app(n.app, n.like, 30);
  const out = [];
  for (const { k, score, apps } of hits.values()) {
    // (Two accounts of one app: the one that works counts, not the first in the list. 2026-12-30.)
    const same = mine.filter((x) => sameServer(x.url, k.url)), c = same.find(connected) || same[0] || mine.find((x) => fold(x.name) === fold(k.name));
    const names = [k.name, k.company, ...(ALIASES[k.name] || [])].map(fold);
    if (c ? connected(c) || c.disabled : [...have, ...known].some((n) => names.includes(fold(n)))) continue;
    out.push({ score, name: k.name, url: k.url, ...(c ? { id: c.id } : {}), ...(k.logo ? { logo: k.logo } : {}), ...(apps.length ? { for: apps } : {}) });
  }
  for (const { c, score } of custom) if (!connected(c) && !c.disabled) out.push({ score: score + 5, name: String(c.name || "").slice(0, 80), url: c.url, id: c.id });
  return out.sort((a, b) => b.score - a.score).slice(0, FIT_MAX).map(({ score, ...x }) => x);
}
