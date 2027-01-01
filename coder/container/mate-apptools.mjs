// A MATE'S CONNECTED APPS' TOOLS: THEIR NAMES FIRST, EACH OPENED IN THE CHAT (2027-01-01). Every request begins with the list of tools, and the
// AI's saved (cheap) copy of a chat holds only as long as what comes before it is the same, byte for byte. So that list never changes here:
//   - connector_search holds the names, and what it opens (a tool's own text) is its ANSWER, in the chat, where it stays;
//   - connector_use, one fixed tool, uses any of them: { name, input }.
// A call through connector_use is turned into the app tool's own call as soon as the AI's answer is in (ownCalls), before anything looks at it:
// cards, Always allow, Never, limits, accounts, files, hooks, steps and the chat's record know only the tool itself. It is turned back only in
// what the AI reads of its history (asSent), so the history agrees with the list. Whether a tool is open is read from the chat itself: its text
// is there, or it isn't (after a summary, or when the app changed it), and then it is opened again.
// A Mate's helpers use the same. Coder's own chats have tool_search (coder-toolsearch.mjs).
import { inputErrorText, typeIssue, valueIssue } from "./coder-zodtext.mjs";

export const SEARCH_TOOL = "connector_search", USE_TOOL = "connector_use";
/** A tool's description at most: on the list of tools, and opened in the chat. */
export const CONNECTOR_DESC_UPFRONT = 4_096, CONNECTOR_DESC_FOUND = 16_384;
/**
 * UP TO THIS MUCH TEXT, IN CHARACTERS, ALL OF A MATE'S APP TOOLS ARE SENT IN FULL AS BEFORE: 16,000, about 4,000 tokens, some 23 tools.
 * From the prices (src/plan-config.mjs PRICES, dollars a million tokens: input 2, cached input 0.5, output 6):
 *   in full, every step carries T tokens of tools instead of N tokens of names:   (T - N) x 0.5 a step, and x 2 once when the saved copy is gone
 *   opened in the chat, a job has one step more: everything once more as cached input, its own call (about 40 tokens out), and the text of
 *   what it opens (about 3 tools, U = 525), new once and cached at each step after it.
 * A Mate's instructions and own tools are about 11,000 tokens. With a chat of 10,000, N about 400 and a job of 5 steps, the step more costs
 *   (11,000 + 10,000 + 400) x 0.5 + 40 x 6 + 525 x 2 + 525 x 0.5 x 4 = 13,040,
 * which full text costs at T - N = 13,040 / (5 x 0.5) = 5,200 when the saved copy was there, and at 13,040 / (5 x 0.5 + 1.5) = 3,300 when the
 * job began without one. 4,000 lies between. (A job that opens nothing new, as most of a long chat's, is cheaper from the first token.)
 */
export const CONNECTOR_UPFRONT_CHARS = 16_000;
/** What one answer opens for words at most: tools, and characters. Names given exactly are all opened, up to what one answer holds. */
const FOUND_MAX = 5, FOUND_CHARS = 24_000, ANSWER_CHARS = 90_000;
const NAMES_CHARS = 12_000, LINES_CHARS = 12_000, NEAR_MAX = 10;

const str = (v) => (typeof v === "string" ? v : "");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
/** A tool's own text: one line, the same each time, so it can be found again in the chat. */
export const toolText = (t) => JSON.stringify({ name: t.name, description: str(t.description).slice(0, CONNECTOR_DESC_FOUND), parameters: t.parameters });
/** Whether a Mate gets the names only. (Those their app wants loaded at the start are always sent, and not counted.) */
export function deferConnectors(tools) {
  const held = tools.filter((t) => !t.alwaysLoad);
  return held.length > 0 && JSON.stringify(held.map((t) => [t.name, str(t.description).slice(0, CONNECTOR_DESC_UPFRONT), t.parameters])).length > CONNECTOR_UPFRONT_CHARS;
}
/** Whether a tool's text is in the chat. */
export function isOpen(t, convo) {
  const line = toolText(t);
  return convo.some((m) => m && m.role === "tool" && typeof m.content === "string" && m.content.includes(line));
}

// ── THE TWO TOOLS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const fold = (s) => str(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase();
const letters = (s) => fold(s).replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const slugOf = (t) => t.name.split("__")[1] || t.name;
const appOf = (t) => str(t.connector) || (str(t.label).includes(": ") ? t.label.split(": ")[0] : slugOf(t));
/** A tool as the list of names has it: with what people call it, only where its name doesn't say that already. */
const named = (t) => (letters(t.label) && letters(t.label) !== letters(t.name.replace(/^mcp__/, "")) ? t.name + " (" + t.label + ")" : t.name);
export function searchTool(tools) {
  // (In the order of their names, so the list is the same whichever app was looked at last.)
  const all = tools.filter((t) => !t.alwaysLoad).sort(byName), names = []; let long = 0;
  for (const t of all) { const l = named(t); if ((long += l.length + 1) > NAMES_CHARS) break; names.push(l); }
  const more = all.length - names.length;
  // (The apps none of whose tools fit here are named all the same: a Mate didn't know they were connected, and said so. 2026-12-31.)
  const had = new Set(all.slice(0, names.length).map(slugOf)), left = new Map(all.slice(names.length).filter((t) => !had.has(slugOf(t))).map((t) => [slugOf(t), appOf(t)]));
  return { type: "function", function: { name: SEARCH_TOOL,
    description: "Open the tools of the owner's connected apps (MCP). You have only their names, below: open the ones you need, then use them with " + USE_TOOL + ". What you open stays open while its text is in this chat.\nquery: exact names, words for what you need, or an app's name to see all of its tools; several at once, separated by commas.\n" + names.join("\n") + (more ? "\n(and " + more + " more: look for them by words or by app)" : "") + (left.size ? "\nConnected too, with all their tools among those: " + [...left.values()].join(", ") : ""),
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } } };
}
export const CONNECTOR_USE_TOOL = Object.freeze({ type: "function", function: { name: USE_TOOL,
  description: "Use a tool of the owner's connected apps, opened with " + SEARCH_TOOL + ".",
  parameters: { type: "object", properties: { name: { type: "string", description: "The tool's exact name (mcp__…)." }, input: { type: "object", description: "What the tool takes, as its own text says. {} for nothing." } }, required: ["name", "input"] } } });

// ── LOOKING FOR TOOLS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (Writing with no spaces between words, Chinese, Japanese, Thai…: looked for by pairs of letters.)
const UNSPACED = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}ー]+$/u;
const split = (s) => fold(s).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
const SMALL = new Set("a an the of from in on for to and or with my your its is are what which can".split(" "));
const ASKS_ALL = new Set([...SMALL, ..."all any every everything whole full list show see tool tools app apps connector connectors".split(" ")]);
function wordsOf(q) {
  const out = new Set(), all = split(q), told = all.filter((w) => !SMALL.has(w));
  for (const w of told.length ? told : all) {
    const c = [...w];
    if (UNSPACED.test(w) && c.length > 2) for (let i = 0; i < c.length - 1; i++) out.add(c[i] + c[i + 1]);
    else if (c.length > 1 || /\d|[^\x00-\x7f]/.test(w)) out.add(w);
  }
  return [...out];
}
/** A word, and the same one without its plural. */
const forms = (w) => (/^[a-z]{4,}$/.test(w) ? [w, ...(w.endsWith("ies") ? [w.slice(0, -3) + "y"] : w.endsWith("s") && !w.endsWith("ss") ? [w.slice(0, -1)] : [])] : [w]);
/** The tools with any of the words, best first: a word in the name counts most (also "mail" for "email", and "todo" for "To Do"), and one that few tools have counts more. → [[score, tool]] */
function ranked(tools, q) {
  const words = wordsOf(q).map(forms); if (!words.length) return [];
  const rows = tools.map((t) => { const name = fold(t.name + " " + t.label), tight = letters(t.label), exact = new Set(split(name)), text = fold(str(t.description) + " " + str(t.searchHint)); return words.map((f) => (f.some((w) => exact.has(w)) ? 4 : f.some((w) => name.includes(w) || (w.length > 3 && tight.includes(w))) ? 3 : [...exact].some((x) => x.length > 3 && f[0].includes(x)) ? 2 : f.some((w) => text.includes(w)) ? 1 : 0)); });
  const rare = words.map((_, k) => Math.log(1 + tools.length / Math.max(1, rows.filter((r) => r[k]).length)));
  return tools.map((t, i) => [rows[i].reduce((n, s, k) => n + s * rare[k], 0), t]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]);
}
/** The apps a search names, and whether that is all it asks for. → { apps: [[name, tools]], tools, only, rest } or null */
function appsNamed(tools, q) {
  const said = split(q), apps = new Map(), by = [];
  for (const t of tools) for (const n of [appOf(t), slugOf(t)]) { const k = split(n).join(" "); if (k) apps.set(k, (apps.get(k) || new Set()).add(t)); }
  // (The longest name first: "Google Calendar" is not "Google".)
  for (const [k, its] of [...apps].sort((a, b) => b[0].length - a[0].length)) {
    const w = k.split(" "), at = said.findIndex((_, i) => w.every((x, j) => said[i + j] === x)); if (at < 0) continue;
    said.fill(null, at, at + w.length); by.push([appOf([...its][0]), [...its].sort(byName)]);
  }
  const rest = said.filter(Boolean);
  return by.length ? { apps: by, tools: [...new Set(by.flatMap((x) => x[1]))], only: rest.every((w) => ASKS_ALL.has(w)), rest: rest.join(" ") } : null;
}
/** What a search asks for: tools to open (`open`; `exact`: named), apps to list (`apps`), others that match (`also`) and names nobody has (`none`). */
function look(tools, query) {
  const q = Array.isArray(query) ? query.filter((x) => typeof x === "string").join(",") : str(query), find = new Map(tools.map((t) => [t.name.toLowerCase(), t]));
  const exact = new Set(), best = new Set(), also = new Set(), apps = new Map(), none = [];
  for (const raw of q.split(/[,;\n]+/)) {
    const part = raw.trim().replace(/^select:\s*/i, "").replace(/^["'`]+|["'`]+$/g, "").trim(); if (!part) continue;
    const one = find.get(part.toLowerCase()); if (one) { exact.add(one); continue; }
    if (/^mcp__\S+$/i.test(part)) { none.push(part); continue; }
    const app = appsNamed(tools, part);
    if (app && app.only) { for (const [n, its] of app.apps) apps.set(n, its); continue; }
    let got = app ? ranked(app.tools, app.rest) : []; if (!got.length) got = ranked(tools, part);
    let n = 0, size = 0;
    for (const [score, t] of got) { const l = toolText(t).length; if (n < FOUND_MAX && score >= got[0][0] / 2 && (!n || size + l <= FOUND_CHARS)) { best.add(t); n++; size += l; } else also.add(t); }
  }
  return { open: [...exact, ...[...best].filter((t) => !exact.has(t))], also: [...also].filter((t) => !exact.has(t) && !best.has(t)), apps, none };
}
/** The tools a search opens. */
export const findConnectorTools = (tools, query) => look(tools, query).open;
/** Names like the one that isn't there. */
const near = (tools, name) => ranked(tools, name.replace(/^mcp__/i, "")).slice(0, 5).map(([, t]) => t.name);
const listed = (names, max = NEAR_MAX) => names.slice(0, max).join(", ") + (names.length > max ? " and " + (names.length - max) + " more" : "");
const none = (tools, name) => { const l = near(tools, name); return "no connected app has a tool named " + name.slice(0, 80) + (l.length ? ". Names like it: " + l.join(", ") : ""); };
// (A tool the owner's list has, but not for the Mate now: it is told why, as a call made while that changed is (src/coder-mcp.mjs stoppedNow). Told only that no app has
// such a tool, with others like it, a Mate took another way to what the owner had set to Never. 2027-01-01.)
const ASIDE = "Don't do it another way; tell them so.", AWAY = { denied: "the owner has this tool on Never on the Permissions page. " + ASIDE, disabled: "the owner has this plugin turned off now. " + ASIDE, switched_off: "this plugin is turned off in this chat now. " + ASIDE, unclassified: "this tool is turned off in this chat now. " + ASIDE, needs_auth: "this plugin isn't signed in any more. Tell the owner to sign it in again (Plugins, the connector, Sign in) and to ask again." };
/** Why a tool isn't there (`gone`: the Worker's reasons, by the tool's name), in words, or "". */
export const awayWhy = (gone, name) => { const k = gone && typeof gone === "object" && Object.hasOwn(gone, name) ? gone[name] : ""; return typeof k === "string" && Object.hasOwn(AWAY, k) ? AWAY[k] : ""; };
/** A tool in one line, for the list of an app's. */
const brief = (t, max) => { const d = str(t.description).replace(/^From the .{1,80}? connector \(MCP\)\.\s*/, "").replace(/\s+/g, " ").trim(), c = [...d]; return named(t) + (max && d ? ": " + (c.length > max ? c.slice(0, max).join("").trimEnd() + "…" : d) : ""); };
/** An app's tools, one line each: shorter lines when there are very many, never fewer tools. */
const lines = (tools) => { for (const max of [140, 80, 40]) { const l = tools.map((t) => brief(t, max)).join("\n"); if (l.length <= LINES_CHARS) return l; } return tools.map((t) => brief(t, 0)).join("\n"); };
/**
 * A SEARCH'S ANSWER: the text of what it opens, an app's tools by name, and, in words, everything it does not give. `convo`: what is open already. `gone`: awayWhy's.
 * → { text, found } (`found`: the tools it gave, for its step).
 */
export function searchAnswer(tools, query, convo, gone = null) {
  const r = look(tools, query), out = [], sent = [], open = [], now = [], wait = []; let size = 0;
  for (const t of r.open) {
    if (t.alwaysLoad) { sent.push(t.name); continue; }
    if (isOpen(t, convo)) { open.push(t.name); continue; }
    const l = toolText(t); if (now.length && size + l.length > ANSWER_CHARS) { wait.push(t.name); continue; }
    now.push(l); size += l.length + 1;
  }
  if (now.length) out.push("Open now. Use them with " + USE_TOOL + ":\n" + now.join("\n"));
  if (open.length) out.push("Open already, their text is above in this chat: " + open.join(", "));
  if (sent.length) out.push("On your list of tools already, call them by name: " + sent.join(", "));
  if (wait.length) out.push("NOT opened, this answer is full: search again for " + wait.join(", "));
  if (r.also.length) out.push("They match too and are not opened: " + listed(r.also.map((t) => t.name)));
  for (const [app, its] of r.apps) out.push(app + " has " + (its.length === 1 ? "1 tool" : its.length + " tools") + ". Open the ones you need by name:\n" + lines(its));
  for (const n of r.none) { const why = awayWhy(gone, n); out.push(why ? "Not opened: " + n + ": " + why : "Not found: " + none(tools, n) + "."); }
  return { text: out.join("\n\n") || "No tool matches that. Their names are in this tool's description: give exact names, an app's name, or other words (most apps describe their tools in English).", found: [...new Set([...r.open, ...[...r.apps.values()].flat()])] };
}

// ── THE FIXED TOOL'S CALL, AND THE TOOL'S OWN ─────────────────────────────────────────────────────────────────────────────────────────────
const KINDS = { string: (v) => typeof v === "string", number: (v) => typeof v === "number", integer: (v) => typeof v === "number", boolean: (v) => typeof v === "boolean", array: Array.isArray, object: isObj, null: (v) => v === null };
/** What is wrong with an input, by the top of the tool's own text: what it must have, kinds and listed values. (The account has an answer of its own.) */
function misfit(t, input) {
  const p = t.parameters || {}, props = isObj(p.properties) ? p.properties : {}, must = (Array.isArray(p.required) ? p.required : []).filter((k) => !(t.accounts && k === (t.accountArg || "account"))), issues = [];
  const kinds = (s) => (isObj(s) ? [s.type].flat().filter((k) => Object.hasOwn(KINDS, k)) : []);
  for (const k of must) if (input[k] === undefined) issues.push(typeIssue(kinds(props[k])[0] || "value", undefined, [k]));
  for (const [k, v] of Object.entries(input)) {
    const s = Object.hasOwn(props, k) ? props[k] : null, want = kinds(s);
    if (!s || v === undefined || (v === null && !must.includes(k)) || (t.accounts && k === (t.accountArg || "account"))) continue;
    if (want.length && !want.some((w) => KINDS[w](v))) issues.push(typeIssue(want[0], v, [k]));
    else if (Array.isArray(s.enum) && s.enum.length && !s.enum.includes(v)) issues.push(valueIssue(s.enum, [k]));
  }
  return issues;
}
const parsed = (a) => { if (typeof a !== "string") return isObj(a) ? a : {}; try { return JSON.parse(a || "{}"); } catch { return undefined; } };
/**
 * THE AI'S ANSWER WITH EACH connector_use AS THE APP TOOL'S OWN CALL, before anything else looks at it. One that can't be made is left as
 * connector_use, and what the AI is told of it is in `no` (by the call's id, as readCalls gives it): nothing is asked, shown or run for it.
 * `tools`: the app tools there are (never one on Never). `own(name)`: whether it is a tool of its own. `held`: names only, so a tool called
 * straight by its name is looked at too. `gone`: awayWhy's. → { msg, no }
 */
export function ownCalls(msg, { tools, convo, own, held, gone = null }) {
  const no = new Map(); if (!msg || !Array.isArray(msg.tool_calls) || !tools.length) return { msg, no };
  const find = new Map(tools.map((t) => [t.name, t]));
  const calls = msg.tool_calls.map((c, i) => {
    const f = (c && c.function) || {}, fixed = f.name === USE_TOOL, id = str(c && c.id) || "call_" + i, straight = held && !fixed ? find.get(f.name) : null;
    if (!fixed && (!straight || straight.alwaysLoad)) return c;
    const a = parsed(f.arguments); if (!isObj(a)) return c; // (not JSON, or no object: said as of any tool)
    const refuse = (why, t) => { no.set(id, "error: " + why + (t && !isOpen(t, convo) ? "\nThe tool's own text, open from now on:\n" + toolText(t) : "")); return fixed ? c : { ...c, function: { ...f, name: USE_TOOL, arguments: JSON.stringify({ name: f.name, input: a }) } }; };
    const name = fixed ? str(a.name).trim() : f.name;
    if (!name) return refuse("give name, the exact name of the app tool (" + SEARCH_TOOL + " has them), and input, what it takes");
    const t = straight || find.get(name), away = t ? "" : awayWhy(gone, name); if (away) { no.set(id, "not done: " + away); return c; }
    if (!t) return refuse(own(name) ? name + " is a tool of your own: call it by its name, not through " + USE_TOOL : none(tools, name) + ". Find the right one with " + SEARCH_TOOL);
    let input = a;
    if (fixed) {
      input = a.input; if (typeof input === "string") input = input.trim() ? parsed(input) : {};
      const beside = Object.keys(a).filter((k) => k !== "name" && k !== "input");
      if (input === undefined || input === null) { if (a.input || beside.length) return refuse("input must be an object with what " + name + " takes" + (beside.length ? ", with " + listed(beside) + " inside it" : ""), t); input = {}; }
      if (!isObj(input)) return refuse("input must be an object with what " + name + " takes", t);
    }
    const bad = misfit(t, input); if (bad.length) return refuse(inputErrorText(name, bad).replace(/^error: /, ""), t);
    return fixed ? { ...c, function: { ...f, name, arguments: JSON.stringify(input) } } : c;
  });
  return { msg: { ...msg, tool_calls: calls }, no };
}
/**
 * THE HISTORY AS THE AI READS IT: an app tool's own call is a connector_use again, unless that tool is on the list (`onList`). The chat's record
 * keeps the tool's own name, so a chat from before this, and a new one in an app that isn't updated yet, both go on as they are.
 */
export function asSent(messages, onList) {
  const mine = (c) => { const n = c && c.function && c.function.name; return typeof n === "string" && n.startsWith("mcp__") && !onList.has(n); };
  return messages.map((m) => (m && m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.some(mine) ? { ...m, tool_calls: m.tool_calls.map((c) => {
    if (!mine(c)) return c;
    const raw = typeof c.function.arguments === "string" ? c.function.arguments.trim() || "{}" : JSON.stringify(c.function.arguments || {});
    return { ...c, function: { ...c.function, name: USE_TOOL, arguments: '{"name":' + JSON.stringify(c.function.name) + ',"input":' + (isObj(parsed(raw)) ? raw : JSON.stringify(raw)) + "}" } };
  }) } : m));
}
