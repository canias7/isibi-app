// THE XML OF AN OFFICE FILE, TAKEN APART AND PUT TOGETHER AGAIN (2027-01-01), for the changes of a workbook that are more than a cell (ms365-book.mjs).
// What nobody touches comes out character for character as it went in: every tag keeps its own text, and only a changed one is written anew. Names are
// looked at without what stands before the colon, because programs choose that themselves. Nothing in it is run, and no entity but the five plain ones exists.
import { Say } from "./own-words.mjs";
import { attr, unesc } from "./ms365-office.mjs";

const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*)(\/?)>/g;
const bad = () => new Say("That file could not be opened. It may be damaged, or not be what its name says.");
const local = (n) => n.slice(n.indexOf(":") + 1);
// eslint-disable-next-line no-control-regex
export const escXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = (s) => escXml(s).replace(/"/g, "&quot;").replace(/\n/g, "&#10;").replace(/\t/g, "&#9;");

/** An XML text as a tree: { kids: [text or node, …] }; a node: { name, is (without its prefix), head (its attributes, as written), kids, end, self }. */
export function parse(xml) {
  const root = { name: "", is: "", head: "", kids: [], end: "", self: false }, open = [root]; let at = 0; TAG.lastIndex = 0;
  for (let m; (m = TAG.exec(xml));) {
    const top = open[open.length - 1]; if (m.index > at) { const t = xml.slice(at, m.index); if (t.includes("<")) throw bad(); top.kids.push(t); } at = TAG.lastIndex;
    if (m[2] === undefined) { top.kids.push(m[0]); continue; }
    if (m[1]) { if (top.name !== m[2] || open.length === 1) throw bad(); top.end = m[0]; open.pop(); continue; }
    const n = { name: m[2], is: local(m[2]), head: m[3], kids: [], end: "", self: !!m[4] }; top.kids.push(n); if (!n.self) { open.push(n); if (open.length > 200) throw bad(); }
  }
  if (at < xml.length) { const t = xml.slice(at); if (t.includes("<")) throw bad(); root.kids.push(t); } if (open.length !== 1) throw bad();
  return root;
}
/** A tree as text again. */
export function write(n) {
  if (typeof n === "string") return n; const inside = n.kids.map(write).join(""); if (!n.name) return inside;
  return n.self && !n.kids.length ? "<" + n.name + n.head + "/>" : "<" + n.name + n.head.replace(/\s+$/, n.self ? "" : "$&") + ">" + inside + (n.end || "</" + n.name + ">");
}
/** A new node: el("row", { r: 3 }, ["text", node]). What is null or undefined is left out. */
export const el = (name, attrs = {}, kids = []) => ({ name, is: local(name), head: Object.entries(attrs).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => " " + k + "=\"" + escAttr(v) + "\"").join(""), kids, end: "", self: !kids.length });
export const nodes = (n) => n.kids.filter((k) => typeof k !== "string");
export const kid = (n, is) => (n ? n.kids.find((k) => typeof k !== "string" && k.is === is) : undefined);
export const kidsOf = (n, is) => (n ? n.kids.filter((k) => typeof k !== "string" && k.is === is) : []);
/** Every node inside one, however deep, with that name. */
export function deep(n, is, out = []) { for (const k of n.kids) if (typeof k !== "string") { if (k.is === is) out.push(k); deep(k, is, out); } return out; }
export const get = (n, name) => attr(n.head, name);
export const has = (n, name) => new RegExp("(?:^|\\s)" + name.replace(/[:.]/g, "\\$&") + "\\s*=").test(n.head);
/** An attribute given another value, in its place; null takes it away. */
export function set(n, name, value) {
  const re = new RegExp("(^|\\s)" + name.replace(/[:.]/g, "\\$&") + "\\s*=\\s*(?:\"[^\"]*\"|'[^']*')");
  if (value === null || value === undefined) n.head = n.head.replace(re, ""); else if (re.test(n.head)) n.head = n.head.replace(re, (m, a) => a + name + "=\"" + escAttr(value) + "\""); else n.head = n.head.replace(/\s*$/, "") + " " + name + "=\"" + escAttr(value) + "\"";
  return n;
}
/** What a node says, its text. */
export const textOf = (n) => (n ? n.kids.map((k) => (typeof k === "string" ? (/^<!\[CDATA\[/.test(k) ? k.slice(9, -3) : k.startsWith("<") ? "" : unesc(k)) : textOf(k))).join("") : "");
export const setText = (n, s) => { n.kids = s === "" ? [] : [escXml(s)]; n.self = s === ""; return n; };
export const drop = (n, k) => { const i = n.kids.indexOf(k); if (i >= 0) n.kids.splice(i, 1); return i >= 0; };
/** A new child, where the order of the format wants it: before the first one that comes later in `order`. */
export function place(n, k, order) {
  const at = order.indexOf(k.is), i = n.kids.findIndex((x) => typeof x !== "string" && order.indexOf(x.is) > at); if (i < 0) n.kids.push(k); else n.kids.splice(i, 0, k); n.self = false; return k;
}
/** A node's own copy. */
export const copy = (n) => (typeof n === "string" ? n : { ...n, kids: n.kids.map(copy) });
