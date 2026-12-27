// A LIVE PAGE (2026-12-25): a page Mate made may hold values read again from a connected app, and buttons that run one of the person's
// routines or one action in a connected app. What each one does is declared here, kept by the Worker beside the page and shown to the
// person before a button does anything; the page's own code only ever names one of them by its id.
import { visible } from "./mate-core.mjs";
export const VALUES_MAX = 20, BUTTONS_MAX = 10, INPUT_MAX = 4000;
const ID = /^[a-z][\w-]{0,39}$/i, words = (t, max) => visible(t, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** The page tool's `live`: what to put in the page's HTML goes with it. */
export const LIVE_PARAM = Object.freeze({ type: "object", description: "publish: what stays alive in the page. In the HTML give an element data-live=\"<value id>\" (its text is replaced each time the value is read; write the value of now inside) and a <button data-run=\"<button id>\">. Such a page shows no pictures from the internet. An update keeps what it had unless you give this again; {} takes it all away. (Tabs and filters need no `live`: <button data-tab=\"a\"> with <section data-panel=\"a\">, and <input data-filter=\"#id\"> for the rows or items inside that element.)", properties: {
  values: { type: "array", maxItems: VALUES_MAX, items: { type: "object", properties: { id: { type: "string" }, name: { type: "string", description: "what it is, a few words" }, tool: { type: "string", description: "a connected app's tool that only reads, by the full name you call it (mcp__...)" }, input: { type: "object" }, pick: { type: "string", description: "where the value is in the tool's JSON answer, as in items.0.total; items.length counts" } }, required: ["id", "name", "tool"] } },
  buttons: { type: "array", maxItems: BUTTONS_MAX, items: { type: "object", properties: { id: { type: "string" }, name: { type: "string", description: "what it does, a few words" }, routine: { type: "string", description: "the id of one of the owner's schedules, run once when pressed" }, tool: { type: "string", description: "or one connected app's tool (mcp__...)" }, input: { type: "object" } }, required: ["id", "name"] } },
} });
/** `live` checked: { live: null | { values, buttons } } or { error }. `toolOf(name)` → { plugin, tool, reads } for a connected app's tool, else null. */
export function cleanLive(raw, toolOf) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "live is an object with values and buttons" };
  const seen = new Set(), out = { values: [], buttons: [] };
  for (const kind of ["values", "buttons"]) {
    const l = raw[kind] === undefined || raw[kind] === null ? [] : raw[kind], max = kind === "values" ? VALUES_MAX : BUTTONS_MAX;
    if (!Array.isArray(l) || l.length > max) return { error: "live." + kind + " is a list of at most " + max };
    for (const x of l) {
      const id = String((x && x.id) || ""), name = words(x && x.name, 60), at = "live." + kind + " " + (id || "?");
      if (!ID.test(id) || seen.has(id)) return { error: at + ": give each its own id (letters, digits, - and _)" };
      seen.add(id); if (!name) return { error: at + ": give name" };
      if (kind === "buttons" && x.routine) { if (!/^[\w-]{1,40}$/.test(String(x.routine))) return { error: at + ": routine is a schedule's id" }; out.buttons.push({ id, name, routine: String(x.routine) }); continue; }
      const t = toolOf(String(x.tool || "")); if (!t) return { error: at + ": tool is not one of the owner's connected apps' tools" + (kind === "buttons" ? ", and there is no routine" : "") };
      if (kind === "values" && !t.reads) return { error: at + ": " + x.tool + " can change things; a value only reads. Make it a button instead" };
      const input = x.input && typeof x.input === "object" && !Array.isArray(x.input) ? x.input : {}; if (JSON.stringify(input).length > INPUT_MAX) return { error: at + ": its input is too long" };
      if (t.accounts && !t.accounts.some((a) => a.id === input[t.accountArg])) return { error: at + ": that app has more than one account: say which one in its input, " + t.accountArg + ": " + t.accounts.map((a) => a.id + " (" + a.name + ")").join(" or ") };
      out[kind].push({ id, name, plugin: t.plugin, tool: t.tool, input, ...(kind === "values" && x.pick ? { pick: words(x.pick, 200) } : {}) });
    }
  }
  return { live: out.values.length || out.buttons.length ? out : null };
}
/** What a tool answered as the words a page shows: the part `pick` names, else its text. "" when there is none. */
export function valueOf(text, pick) {
  let v = String(text == null ? "" : text); try { v = JSON.parse(v); } catch { /* words */ }
  if (pick) for (const k of pick.split(".")) v = Array.isArray(v) && k === "length" ? v.length : v && typeof v === "object" && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined;
  return v === undefined || v === null ? "" : words(typeof v === "object" ? (pick ? "" : JSON.stringify(v)) : v, 200);
}
