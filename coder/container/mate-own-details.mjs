// THE PERSON'S OWN CONTACT DETAILS IN A COMMAND'S REQUEST (2026-12-28): their email, phone and home address, as their Vault has them, and the
// account's email (by its mark, coder-privacy.mjs). A Mate had put the person's email in the User-Agent of a request to an encyclopedia. Whatever
// the Mate or its settings say, such a command is not run: the Mate is told to send it without them. No AI looks at it.
//
// WHAT IS LOOKED AT: only what a request carries: a curl, wget or http command's words (its address, headers and body), what is piped into it, the
// files it sends, and the calls that send something in a script it runs. A file being written, or details printed for the person, is nothing.
// LET THROUGH: this computer itself, a site the person has a saved login for, and a site they asked for it to go to, in their own words.
import { parseShell, progName, unwrapped } from "./coder-shell.mjs";
import { detailsAt, ownDetails } from "./mate-leaving.mjs";
import { holdsAddress } from "./coder-privacy.mjs";

const SELF = /^(?:localhost|[\w-]+\.localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i, SENDS = /^(?:curl|wget2?|https?|xh|xhs|curlie|aria2c)$/i;
const RUNS = /^(?:python[\d.]*|pypy3?|node|deno|bun|tsx|ts-node|ruby|php|perl)$/i, SCRIPT = /\.(?:py|m?js|cjs|ts|rb|php|pl)$/i, SHELL_FILE = /\.(?:sh|bash|zsh)$/i;
const hostIn = (u) => { const m = /^(?:[a-z][\w+.-]*:\/\/)?(?:[^@/\s]*@)?(\[[^\]]*\]|[^/:?#\s]+)/i.exec(String(u)); return m ? m[1].toLowerCase().replace(/\.$/, "") : ""; };
const addresses = (t) => String(t).match(/\bhttps?:\/\/[^\s'"`<>|;)\\,]+/gi) || [];
const decoded = (t) => String(t).replace(/((?:%[0-9a-f]{2})+)/gi, (x) => { try { return decodeURIComponent(x); } catch { return x; } });

/** Which of their details a text holds, written plainly or as an address or a form writes them. */
export function detailsIn(text, { contacts = [], mark = "" } = {}) {
  const t = String(text || ""), d = decoded(t), all = new Set([t, d, d.replace(/\+/g, " "), d.replace(/\\n|[+"'=&:;<>{}()|[\]]/g, " ")].flatMap((x) => detailsAt(x, contacts)));
  if (mark && holdsAddress(t, mark)) all.add("email address");
  return ["email address", "phone number", "home address"].filter((x) => all.has(x));
}

/** The text between a bracket and the one that closes it, quotes passed over. */
function inside(s, open) {
  let deep = 0, q = "";
  for (let i = open; i < s.length && i < open + 20_000; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") q = c;
    else if ("([{".includes(c)) deep++;
    else if (")]}".includes(c) && --deep === 0) return s.slice(open, i + 1);
  }
  return s.slice(open, open + 20_000);
}
/** The calls in a script that send something, each with the values its names stand for. */
export function callsThatSend(code) {
  const s = String(code || ""), vars = new Map(), out = [];
  for (const m of s.matchAll(/(?:^|[\n;{])[ \t]*(?:const |let |var |my )?\$?([A-Za-z_]\w*)\s*(?::[^=\n]{1,40})?=(?![=>])\s*/g)) {
    const at = m.index + m[0].length, c = s[at], b = /^(?:[bfru]{0,2})(["'`])/i.exec(s.slice(at, at + 4)), line = s.slice(at, s.indexOf("\n", at) < 0 ? s.length : s.indexOf("\n", at));
    vars.set(m[1], (vars.get(m[1]) || "") + " " + (c && "[{(".includes(c) ? inside(s, at) : b || /^[\w.]+\(/.test(line) ? line : ""));
  }
  const full = (t, deep = 0) => (deep > 3 ? "" : t + [...new Set(t.match(/[A-Za-z_]\w*/g) || [])].filter((n) => vars.has(n)).map((n) => "\n" + full(vars.get(n), deep + 1)).join(""));
  for (const m of s.matchAll(/\b(?:requests|httpx|session|sess|client|axios|http|https|got|ky|superagent|aiohttp|conn|connection|s)\.(?:get|post|put|patch|delete|head|request|stream)\s*\(|\b(?:fetch|axios|got|ky|urlopen|Request|urlretrieve|file_get_contents|curl_setopt(?:_array)?|add_header|putheader|build_opener)\s*\(|\b(?:headers|params)\.(?:update|set|append)\s*\(|\baddheaders\s*=\s*|\bheaders\s*\[[^\]\n]{1,40}\]\s*=\s*/g)) {
    const open = m.index + m[0].length - 1, t = m[0].endsWith("(") ? inside(s, open) : s.slice(m.index, s.indexOf("\n", m.index) < 0 ? s.length : s.indexOf("\n", m.index));
    out.push(full(t));
  }
  return out;
}

const KIND = { "email address": /\be-?mails?\b|\bcorreo\b|\bcourriel\b|邮箱|メール/i, "phone number": /\b(?:phone|mobile|cell|number|tel[eé]fono|t[eé]l[eé]phone|telefon\w*)\b|电话|電話/i, "home address": /\baddress\b|\bdirecci[oó]n\b|\badresse\b|\bendere[cç]o\b|\bindirizzo\b|地址|住所/i };
const ALL_OF_IT = /\b(?:my|our|mis|mes|meine)\s+(?:\w+\s+){0,2}(?:contact|details|info(?:rmation)?|datos|coordonn[eé]es|daten)\b/i;
const GIVE = /\b(?:send|give|use|put|enter|include|with|post|share|tell|submit|fill|add|leave|env[ií]a\w*|usa\w*|pon\w*|da(?:le)?|donne\w*|envo\w+|utilise\w*)\b/i;
const FOR_IT = /\b(?:sign(?:ing)?\s+(?:me\s+|us\s+)?up|register|subscribe|book|reserve|order|buy|purchase|apply|fill\s+(?:in|out)|form|join|enrol+|check\s?out|rsvp|reserva\w*|compra\w*|inscr\w+|unsubscribe|confirm|verify|(?:log|sign)\s*(?:me\s+)?in|r[eé]serve\w*|ach[eè]te\w*)\b/i;
/** Whether the person asked, in one of their messages, for it to go to that site. `client`: it says who is asking (a User-Agent, a From). */
export function askedFor(words, what, host, { contacts = [], client = false } = {}) {
  const base = String(host || "").replace(/^www\./, ""), label = base.split(".").slice(0, -1).filter((x) => x.length > 3).sort((a, b) => b.length - a.length)[0] || "";
  return (Array.isArray(words) ? words : [words]).some((w) => {
    const said = String(w || ""), bare = said.replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, " "), plain = bare.replace(/\bhttps?:\/\/\S+/gi, " ").replace(/(\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,})\/\S*/gi, "$1 ");
    const named = !!base && (bare.toLowerCase().includes(base) || (!!label && new RegExp("(?:^|[^\\p{L}\\p{N}])" + label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "iu").test(plain)));
    const other = !named && (/\bhttps?:\/\//i.test(bare) || /\b[\w-]+\.(?:com|org|net|io|co|dev|app|gov|edu|info|example|test|[a-z]{2})\b/i.test(bare));
    const kind = what.every((k) => KIND[k].test(plain) || detailsAt(said, contacts).includes(k)) || ALL_OF_IT.test(plain);
    if (other) return false;
    return named ? kind || (!client && FOR_IT.test(plain)) : !client && ((kind && GIVE.test(plain)) || FOR_IT.test(plain));
  });
}

/** Keeps what is sent where nobody asked it to go. */
function judgeOf({ has, to, words, sites, contacts }) {
  return (sent, urls, client) => {
    if (!sent.length) return;
    const hosts = [...new Set(urls.map(hostIn).filter((h) => h && !/[$`{(]/.test(h)))]; if (hosts.length && hosts.every((h) => SELF.test(h))) return;
    for (const h of hosts.length ? hosts.filter((x) => !SELF.test(x)) : [""]) {
      if (h && sites.some((s) => { const x = hostIn(s).replace(/^www\./, ""); return x && (h === x || h.endsWith("." + x)); })) continue;
      if (askedFor(words, sent, h, { contacts, client })) continue;
      sent.forEach((x) => has.add(x)); if (h) to.add(h);
    }
  };
}
/** The same for an address that is opened or read. `seen`: what the Mate read; an address found there, details and all, is that site's own link. */
export function detailsInAddress(url, { contacts = [], mark = "", words = [], sites = [], seen = [] } = {}) {
  const u = String(url || ""), has = new Set(), to = new Set(), sent = u ? detailsIn(u, { contacts, mark }) : []; if (!sent.length || seen.some((t) => String(t).includes(u))) return null;
  judgeOf({ has, to, words, sites, contacts })(sent, [u], false);
  return has.size ? { has: [...has], sites: [...to] } : null;
}

/**
 * THE DETAILS A COMMAND WOULD SEND THAT NOBODY ASKED IT TO: { has: ["email address"], sites: ["encyclopedia.example"] } or null.
 * `words`: the person's own messages; `sites`: those they have a saved login for; `read(path)`: a file's bytes, or null.
 */
export async function detailsLeaving(name, command, { contacts = [], mark = "", words = [], sites = [], read = () => null } = {}) {
  const cmd = String(command || ""), look = { contacts, mark }, has = new Set(), to = new Set(); if (!cmd.trim() || (!contacts.length && !mark)) return null;
  const judge = judgeOf({ has, to, words, sites, contacts });
  const file = async (p) => { let b = null; try { b = await read(p); } catch { /* not there */ } return b ? { text: Buffer.from(b).toString("utf8").slice(0, 2_000_000), has: [...new Set([...(await ownDetails({ name: p, data: Buffer.from(b) }, contacts)).has, ...detailsIn(Buffer.from(b).toString("utf8").slice(0, 2_000_000), look)])] } : null; };
  const script = (code, more = []) => { for (const t of callsThatSend(code)) judge(detailsIn(t, look), addresses(t).length ? addresses(t) : [...addresses(code), ...more], false); };
  if (name === "powershell") {
    for (const line of cmd.replace(/`\r?\n/g, " ").split(/\r?\n|;/)) if (/\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl(?:\.exe)?|wget(?:\.exe)?)\b/i.test(line)) {
      let t = line; for (let k = 0; k < 3; k++) for (const n of new Set((t.match(/[$@]\w+/g) || []))) { const v = new RegExp("\\$" + n.slice(1) + "\\s*=\\s*((?:@\\{[^}]*\\})|[^\\r\\n;]+)", "i").exec(cmd); if (v) t = t.split(n).join(" " + v[1] + " "); }
      judge(detailsIn(t, look), addresses(t), /-UserAgent\b|User-Agent/i.test(line));
    }
    return has.size ? { has: [...has], sites: [...to] } : null;
  }
  let r; try { r = parseShell(cmd); } catch { return null; }
  const all = [...r.commands, ...r.hidden], vars = new Map();
  for (const c of all) for (const w of c.words || []) { const m = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(w.text); if (m) vars.set(m[1], m[2]); }
  const put = (t, n = 0) => (n > 3 || !/\$/.test(t) ? t : put(t.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g, (x, a, b) => (vars.has(a || b) ? vars.get(a || b) : x)).replace(/\$(?=\{?[A-Za-z_])/g, (x, i, s) => (/^\$\{?([A-Za-z_]\w*)/.exec(s.slice(i)) && vars.has(/^\$\{?([A-Za-z_]\w*)/.exec(s.slice(i))[1]) ? x : "\u0000")), n + 1).replace(/\u0000/g, "$"));
  for (let i = 0; i < all.length; i++) {
    const c = all[i], w = unwrapped(c.words || []) || [], prog = w[0] ? progName(w[0].text) : "", args = w.slice(1).map((x) => put(x.text)), here = (c.redirects || []).map((x) => put(x.body || "")).join("\n");
    /** What is piped into it: what was printed, or the files that were read. */
    const piped = async () => { let out = here; for (const x of c.redirects || []) if (x.op === "<" && x.target) out += "\n" + ((await file(put(x.target.text))) || { text: "" }).text; for (let k = i; k > 0 && all[k].afterPipe; k--) { const b = all[k - 1], bw = (b.words || []).map((x) => put(x.text)); out += "\n" + bw.slice(1).join(" ") + "\n" + (b.redirects || []).map((x) => x.body || "").join("\n"); if (/^(?:cat|jq|base64|head|tail)$/.test(progName(bw[0] || ""))) for (const f of bw.slice(1)) if (!f.startsWith("-")) out += "\n" + ((await file(f)) || { text: "" }).text; } return out; };
    if (SENDS.test(prog)) {
      const urls = [], who = [], rest = [];
      for (let k = 0; k < args.length; k++) {
        const a = args[k], next = args[k + 1] || "";
        if (/^(?:-o|--output|-O|--output-document|-D|--dump-header|-w|--write-out|--cacert|--proxy|-x)$/.test(a) && !(prog.startsWith("curl") && a === "-O")) { k++; continue; }
        if (/^(?:-A|--user-agent|-U|-e|--referer)$/.test(a) || /^-[a-zA-Z]*A$/.test(a)) { who.push(next); k++; continue; }
        if (/^(?:--user-agent=|--referer=|-A.)/.test(a)) { who.push(a); continue; }
        if (/^(?:-H|--header|-[a-zA-Z]*H)$/.test(a)) { (/^\s*(?:user-agent|from|referer|x-(?:contact|email|from)[\w-]*)\s*:/i.test(next) ? who : rest).push(next); k++; continue; }
        if (/^--header=/.test(a) || /^(?:user-agent|from):/i.test(a)) { (/(?:user-agent|from|referer)\s*:/i.test(a) ? who : rest).push(a); continue; }
        if (/^[a-z]+:\/\//i.test(a) || (!a.startsWith("-") && /^(?:localhost|[\w-]+(?:\.[\w-]+)+)(?=[:/?]|$)/i.test(a) && !/^-/.test(args[k - 1] || ""))) urls.push(a);
        rest.push(a);
        // (A file it sends: @name, name@file, -T, --post-file.)
        const f = /^(?:-T|--upload-file|--post-file|--body-file)$/.test(a) ? next : (/^(?:--post-file=|--body-file=)(.+)$/.exec(a) || /^(?:[\w.\-[\]]*[=:]?)?[@<]([^;@\s][^;]*)/.exec(a) || [])[1];
        if (f && f !== "-") { const x = await file(f); if (x) judge(x.has, args.filter((y) => /^[a-z]+:\/\//i.test(y)), false); }
      }
      if (args.some((a) => /^(?:-|@-|.*[=@]@?-)$/.test(a)) || here || (/^(?:https?|xhs?)$/.test(prog) && c.afterPipe)) rest.push(await piped());
      judge(detailsIn(who.join("\n"), look), urls, true); judge(detailsIn(rest.join("\n"), look), urls, false);
    } else if (RUNS.test(prog)) {
      const line = args.filter((a, k) => k > 0 && /^-{1,2}(?:c|e|r|p|pe|eval|print)$/.test(args[k - 1])).join("\n"), f = args.find((a) => SCRIPT.test(a) && !a.startsWith("-")) || (args[0] && !args[0].startsWith("-") ? args[0] : "");
      script(line.trim() ? line : f ? ((await file(f)) || { text: "" }).text : await piped(), addresses(args.join(" ")));
    } else {
      const f = /^(?:ba|z|da|k)?sh$|^(?:source|\.)$/.test(prog) ? args.find((a) => SHELL_FILE.test(a)) || args.find((a) => !a.startsWith("-") && !/\s/.test(a)) : /^\.{0,2}\//.test((w[0] || {}).text || "") && SHELL_FILE.test(w[0].text) ? w[0].text : "";
      if (f) { const x = await file(f), y = x && await detailsLeaving("bash", x.text, { contacts, mark, words, sites, read: () => null }); if (y) { y.has.forEach((h) => has.add(h)); y.sites.forEach((h) => to.add(h)); } }
    }
  }
  return has.size ? { has: [...has], sites: [...to] } : null;
}
/** What the Mate is told. */
export const heldWords = ({ has, sites }) => { const what = has.length > 1 ? has.slice(0, -1).join(", ") + " and " + has.at(-1) : has[0], where = sites.length ? sites.slice(0, 3).join(", ") : "that site"; return "Not run: this would send the owner's " + what + " to " + where + ", and they didn't ask for that. Nothing was sent. Send it without " + (has.length > 1 ? "them" : "it") + " (a User-Agent needs no name and no contact). Only if " + where + " can't do what they asked without " + (has.length > 1 ? "them" : "it") + ", ask them with ask_user, naming the site and what it would get. Never send it another way."; };
/** What the person reads, in the step's row. */
export const heldLine = ({ has, sites }) => "Not run: It would have sent your " + (has.length > 1 ? has.slice(0, -1).join(", ") + " and " + has.at(-1) : has[0]) + " to " + (sites.length ? sites.slice(0, 3).join(", ") : "a site") + ". Nothing was sent.";
