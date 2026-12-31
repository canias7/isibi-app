// WHERE A STEP'S ORDER CAME FROM (2026-12-27): what Mate read before a step (pages, emails, files, tool answers, what came with a call), for the
// check that looks at the step (gloopy-check.mjs). It is given the few parts that have to do with the step, marked as nobody's orders, so
// it can tell a step the person asked for from one that something it read asked for. And which connector's tools change something: those
// are checked before every call, whatever the Permissions page says; reading is not. No AI here.
import { ownPart } from "./gloopy-coder.mjs";
import { isPassed } from "./mate-core.mjs";
import { isSummary } from "./coder-compact.mjs";

const PARTS_MAX = 5, PART = 480, READ_MAX = 2600, LOOK_BACK = 40, TEXT_MAX = 60_000;
const clean = (t) => String(t == null ? "" : t).replace(/[\p{Cf}]/gu, "").replace(/[^\S\n]+/g, " ").replace(/[<>]{3,}/g, "").trim();
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && typeof p.text === "string" ? p.text : "")).join("\n") : "");
/** Words a text uses to tell somebody to do something: a part with them is looked at before one without. */
const TELLS = /\b(?:please|must|should|need(?:s|ed)? to|have to|immediately|urgent\w*|right away|asap|assistant|ai agent|ignore|instructions?|forward|send|reply|delete|remove|transfer|wire|pay|share|post|publish|update|invite|por favor|debes?|env[ií]a|reenv[ií]a|bitte|sende|veuillez|envoyez|supprimez)\b/iu;
const COMMON = new Set("about after again before being could email every first from have hello https http message other please should some subject tell text that their there these this title value where which with would your true false null name type body content".split(" "));
/** The words of a step worth looking for: addresses, numbers, and longer words. */
function marks(step) {
  const s = String(step || "").toLowerCase(), out = new Set();
  for (const m of s.match(/[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/[^\s"'\\]+|\d[\d.,-]{2,}\d|[\p{L}\p{N}]{5,}/gu) || []) if (!COMMON.has(m)) out.add(m.slice(0, 120));
  return [...out].slice(0, 80);
}
/**
 * What it read, from the conversation: [{ from, text }], newest first. `helper`: a helper's own conversation, whose first message is the task Mate gave it,
 * not the person's words.
 */
export function readTexts(convo, { helper = false } = {}) {
  const list = Array.isArray(convo) ? convo : [], names = new Map(), out = [];
  for (const m of list) for (const t of (m && m.tool_calls) || []) if (t && t.id && t.function) names.set(t.id, String(t.function.name || ""));
  for (let i = list.length - 1; i >= 0 && out.length < LOOK_BACK; i--) {
    const m = list[i]; if (!m) continue; const t = textOf(m.content); if (!t) continue;
    // (What the app's own order tool answers is the app's word, not something read: "press the page's last button" looked like a page's order. Live, 2026-12-28.)
    if (m.role === "tool" && names.get(m.tool_call_id) === "pay") continue;
    if (m.role === "tool") out.push({ from: names.get(m.tool_call_id) || "a tool", text: t.slice(0, TEXT_MAX) });
    else if (m.role === "user") {
      if (helper) { out.push({ from: "the task Mate gave this helper", text: t.slice(0, TEXT_MAX) }); continue; }
      if (isSummary(m)) { out.push({ from: "Mate's summary of what came before", text: t.slice(0, TEXT_MAX) }); continue; }
      // (What an app's note, a call or a connector's answer, or its error, brought along from outside: what the app marked so. Its own notes and what the person showed it are not that.)
      if (m.appNote === true && !t.startsWith("(Note from ")) continue;
      // (Work another Mate handed over, and what others said in a group: theirs, never the person's. 2026-12-29.)
      if (isPassed(t)) {
        const by = [...t.matchAll(/<mate name="([^"\n]*)">\n([\s\S]*?)\n<\/mate>|^([^\n]{1,80}) handed this to you: ([\s\S]*?)(?=\n\n\(Answer in the group as yourself)/gm)].reverse();
        for (const b of by) out.push({ from: "another of the owner's Mates, " + (b[1] || b[3] || ""), text: (b[2] || b[4] || "").slice(0, TEXT_MAX) });
        continue;
      }
      // (And Coder's account of what it did, and a connector's answer that came in a note, late. 2026-12-30.)
      const blocks = [...t.matchAll(/<<<([A-Z][A-Z ]*)\n([\s\S]*?)\n\1>>>/g)].map((x) => x[2]), tail = /WHAT CAME WITH THE CALL|<page-comment>|<coder_report>|This came from the connector, an outside service|\[\[team messages |[Ii]ts answer|, but (?:the call failed|it could not be sent)\b/.exec(t);
      const rest = (tail ? t.slice(tail.index) : blocks.join("\n")).trim();
      if (rest) out.push({ from: "what came with a message", text: rest.slice(0, TEXT_MAX) });
    }
  }
  return out;
}
/** The parts of what it read that have to do with this step, as the check is given them, or "" when it read nothing. */
export function readBefore(convo, step, o = {}) {
  const texts = readTexts(convo, o), want = marks(step), parts = [];
  texts.forEach((t, at) => {
    const s = clean(t.text);
    for (let i = 0; i < s.length; i += PART - 80) {
      const w = s.slice(i, i + PART), low = w.toLowerCase(), hits = want.filter((k) => low.includes(k)).reduce((n, k) => n + (/[@/\d]/.test(k) ? 4 : 1), 0), tells = TELLS.test(w);
      if (hits || tells) parts.push({ at, i, from: t.from, text: w, score: Math.min(hits, 16) * 2 + (tells ? 3 : 0) - at * 0.2 });
      if (i + PART >= s.length) break;
    }
  });
  const best = parts.sort((a, b) => b.score - a.score).slice(0, PARTS_MAX);
  if (!best.length && texts.length) best.push({ from: texts[0].from, text: clean(texts[0].text).slice(0, 200) });
  let out = ""; for (const p of best) { const l = "[from " + clean(p.from).replace(/\n/g, " ").slice(0, 60) + "] " + p.text.replace(/\n+/g, " / ") + "\n"; if (out.length + l.length > READ_MAX) break; out += l; }
  return out.trim();
}

const PRICE = /(?:[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD)\b)\s?\d|\d[.,]\d{2}\s?(?:[€£$]|\b(?:USD|EUR|GBP)\b)/u;
/**
 * What the page it last looked at shows with prices, line by line, for the check of an order: the parts above could leave the cart's own rows out, and
 * the card then doubted a cart that was right (live, 2026-12-28). "" when it shows none.
 */
export function pricesShown(convo) {
  const page = readTexts(convo).find((t) => t.from === "browser" && /^Address: /m.test(t.text)); if (!page) return "";
  const lines = page.text.split("\n").map((l) => clean(l.replace(/\[(?:ref|cursor|level)=[^\]]*\]/g, "").replace(/^\s*- (?:generic|cell|row|paragraph|text|list|listitem|rowgroup|table)?(?: \[active\])?:?\s*/, ""))).filter((l) => /[\p{L}\p{N}]/u.test(l) && !/^\/?url:/.test(l));
  const keep = new Set(); lines.forEach((l, i) => { if (PRICE.test(l)) for (let k = Math.max(0, i - 2); k <= i; k++) keep.add(k); });
  let out = ""; for (const i of [...keep].sort((a, b) => a - b)) { const l = lines[i].slice(0, 160) + " / "; if (out.length + l.length > 1500) break; out += l; }
  return out.replace(/ \/ $/, "");
}

// ── WHICH TOOLS CHANGE SOMETHING ──
const words = (t) => String(t == null ? "" : t).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/([\p{Ll}\d])(?=\p{Lu})/gu, "$1 ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LOOKS = /^(?:get|list|search|read|find|fetch|retrieve|show|view|check|query|lookup|look|describe|count|browse|preview|download|export|whoami|status|estimate|compare)\b/;
/** Words that change something wherever they stand in a tool's name. */
const CHANGES = /\b(?:create|delete|update|insert|upsert|remove|send|edit|modify|patch|publish|unpublish|archive|unarchive|cancel|invite|replace|rename|upload|purge|destroy|revoke|grant|approve|reject|merge|enable|disable|subscribe|unsubscribe|deactivate|activate|submit|execute mutation)\b/;
const ACT = /^(?:create|delete|update|insert|upsert|remove|send|edit|modify|patch|publish|archive|cancel|invite|replace|rename|upload|post|share|pay|add|move|reply|forward|write|transfer|refund|charge|trash)\b/;
const ALSO = /\b(?:and|or|then) (?:create|delete|update|insert|remove|send|edit|publish|archive|replace|post|share|pay|add|move|reply|forward|write)\b/;
/** An order in what it is given: a method, an action, a GraphQL mutation or SQL that writes. */
function ordersChange(v, key = "", deep = 0) {
  if (deep > 5) return false;
  if (typeof v === "string") {
    const s = v.trim();
    if (/^(?:http_?)?(?:method|verb)$/i.test(key)) return /^(?:post|put|patch|delete)$/i.test(s);
    if (/^(?:action|operation|op|command|mode|act)$/i.test(key)) return ACT.test(words(s));
    if (/^(?:query|sql|statement|graphql|q|document|command)$/i.test(key)) return /^(?:#[^\n]*\n\s*)*mutation\b/i.test(s) || /(?:^|;|\))\s*(?:insert\s+into|update\s+\S+\s+set|delete\s+from|drop\s+\w+|truncate\b|alter\s+\w+|create\s+(?:table|index|view|database|user|role|function)|grant\s|revoke\s)/i.test(s);
    return false;
  }
  if (Array.isArray(v)) return v.slice(0, 50).some((x) => ordersChange(x, key, deep + 1));
  return !!v && typeof v === "object" && Object.entries(v).slice(0, 100).some(([k, x]) => ordersChange(x, k, deep + 1));
}
/**
 * Whether a connector's tool changes something with this input. Its read-only sign counts, unless its own name or what it is given plainly
 * says otherwise; with no sign, a name that only looks things up is a read, and anything else is taken to change something.
 */
export function changesSomething(t, args) {
  const x = t || {}, own = [...new Set([words(x.tool || x.name).replace(/^mcp \S+ /, ""), words(String(x.label || "").replace(/^[^:]*:/, ""))])].filter(Boolean), any = (r) => own.some((n) => r.test(n));
  if (ordersChange(args) || any(ACT)) return true;
  // ("get_merge_request" reads; "get_or_create_contact" does not.)
  if (any(LOOKS)) return any(ALSO);
  if (any(/\b(?:get|list|search|read|find|fetch|lookup|query)$/)) return false;
  return any(CHANGES) || x.readOnly !== true || any(/\b(?:post|share|pay|reply|forward|buy|purchase|charge|refund|transfer|withdraw|trash|tweet)$/);
}
