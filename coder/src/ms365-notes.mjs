// ONENOTE (2026-12-31): notebooks and sections, pages found by their title, read, made and added to. Needs Notes.ReadWrite. Microsoft has no search in
// what pages say, so there is none here; and nothing in a page is changed or deleted, only added at its end.
import { Say, cutText, called } from "./own-words.mjs";
import { part } from "./ms365-graph.mjs";
import { sameTitle, titled } from "./ms365-mail.mjs";
import { unesc, attr } from "./ms365-office.mjs";
import { zoneOf, said, msOf } from "./ms365-time.mjs";

const NO_TITLE = "(no title)", GROUPS = 60, NOT_ALL = "There are more section groups than can be looked through here, so some sections are missing.", esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Every section: [{ id, path, book }], as "Notebook/Group/Section", with its notebook's id. `more`: there are others that were not read (each group costs two questions). */
async function sections(g) {
  const books = (await g.list("/me/onenote/notebooks", { $select: "id,displayName", $top: 100, $expand: "sections($select=id,displayName),sectionGroups($select=id,displayName)" }, 200)).items, out = []; let asked = 0, more = false;
  const inner = async (group, before, deep, book) => { if (asked++ >= GROUPS || deep > 6) { more = true; return; } const s = (await g.list("/me/onenote/sectionGroups/" + part(group.id) + "/sections", { $select: "id,displayName", $top: 100 }, 200)).items; out.push(...s.map((x) => ({ id: x.id, path: before + "/" + x.displayName, book }))); for (const k of (await g.list("/me/onenote/sectionGroups/" + part(group.id) + "/sectionGroups", { $select: "id,displayName", $top: 100 }, 100)).items) await inner(k, before + "/" + k.displayName, deep + 1, book); };
  for (const b of books) { out.push(...(b.sections || []).map((s) => ({ id: s.id, path: b.displayName + "/" + s.displayName, book: b.id }))); for (const k of b.sectionGroups || []) await inner(k, b.displayName + "/" + k.displayName, 1, b.id); } return { books, all: out, more };
}
async function sectionOf(g, name) {
  const { all, more } = await sections(g), n = String(name).replace(/^\s*\/+|\/+\s*$/g, ""), hit = called(all, (s) => s.path, n), low = "/" + n.trim().toLowerCase(), some = hit.length ? hit : all.filter((s) => s.path.trim().toLowerCase().endsWith(low));
  if (some.length !== 1) throw new Say("Not done: there " + (some.length ? "are several sections" : "is no section") + " called “" + String(name).slice(0, 100) + "” in OneNote. There are: " + (some.length ? some : all).slice(0, 80).map((s) => "“" + s.path + "”").join(", ") + "." + (more ? " " + NOT_ALL : "")); return some[0];
}
async function books(g) { const { books: b, all, more } = await sections(g); return !b.length ? "There are no notebooks in OneNote." : b.length + (b.length === 1 ? " notebook" : " notebooks") + ", with their sections:\n" + b.map((x) => { const own = all.filter((s) => s.book === x.id); return own.map((s) => "- " + s.path).join("\n") || "- " + x.displayName + " (no sections)"; }).join("\n") + (more ? "\n" + NOT_ALL : ""); }
async function pages(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), low = String(a.query || "").trim().toLowerCase(), max = a.count || 25, q = { $select: "id,title,lastModifiedDateTime", $top: 100, $orderby: "lastModifiedDateTime desc", $expand: "parentSection($select=id,displayName)" }, keep = low ? (p) => String(p.title || "").toLowerCase().includes(low) : null;
  let r; const at = (id) => "/me/onenote/sections/" + part(id) + "/pages";
  if (a.section) r = await g.list(at((await sectionOf(g, a.section)).id), q, max, { keep, seen: 2000 });
  // (With very many sections Graph gives no list across them, its error 20266: then it is asked for section by section.)
  else r = await g.list("/me/onenote/pages", q, max, { keep, seen: 2000 }).catch(async (e) => { if (e.code !== "20266") throw e; const items = [], { all, more } = await sections(g); for (const s of all.slice(0, 60)) items.push(...(await g.list(at(s.id), q, max, { keep, seen: 300 })).items); items.sort((x, y) => msOf(y.lastModifiedDateTime) - msOf(x.lastModifiedDateTime)); return { items: items.slice(0, max), more: items.length > max || all.length > 60 || more }; });
  if (!r.items.length) return "No pages found" + (low ? " with “" + a.query + "” in their title. OneNote can’t be searched by what pages say: list the pages and read those that may fit." : ".");
  return r.items.length + (r.items.length === 1 ? " page" : " pages") + ", last changed first. Times are in " + tz + ".\n\n" + r.items.map((p, i) => (i + 1) + ". “" + titled(p.title, NO_TITLE) + "”" + (p.parentSection ? ", in " + p.parentSection.displayName : "") + ", changed " + said(msOf(p.lastModifiedDateTime), tz) + "\n   id: " + p.id).join("\n") + (r.more ? "\n\nThere are more. Say a section, or words of the title." : "");
}
/** A page's HTML as words: headings, lists, tables and check boxes stay readable. */
export function wordsOf(html) {
  const body = (/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html) || ["", String(html)])[1].replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
  return unesc(body.replace(/\s+/g, " ").replace(/<(?:p|li|h[1-6]|div|tr|td)\b[^>]*>/gi, (t) => { const tag = /^<(\w+)/.exec(t)[1].toLowerCase(), todo = attr(t, "data-tag"), box = /\bto-do:completed/.test(todo) ? "[x] " : /\bto-do\b/.test(todo) ? "[ ] " : ""; return tag === "td" ? "\u0001" : "\n" + (tag === "li" ? "- " : /^h/.test(tag) ? "#".repeat(Number(tag[1])) + " " : "") + box; })
    .replace(/<br\s*\/?>/gi, "\n").replace(/<img\b[^>]*>/gi, (t) => { const alt = attr(t, "alt"); return "[a picture" + (alt ? ": " + alt.slice(0, 500) : "") + "]"; }).replace(/<object\b[^>]*>/gi, (t) => "[a file: " + (attr(t, "data-attachment") || "?") + "]").replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (t, x) => { const to = attr(/^<a\b[^>]*>/i.exec(t)[0], "href"); return /^https?:/.test(to) && !x.includes(to) ? x + " (" + to + ")" : x; })
    .replace(/<\/(?:p|h[1-6]|div|table|ul|ol)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/\n\u0001/g, "\n| ").replace(/ *\u0001/g, " | ").replace(/[ \u00a0]+\n/g, "\n").replace(/\n[ \u00a0]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** What is known of the page with this id, its title checked. */
async function pageAt(g, a) { const p = await g.get("/me/onenote/pages/" + part(a.id), { $select: "id,title,lastModifiedDateTime" }); if (!sameTitle(a.title, p.title, NO_TITLE)) throw new Say("Not done: the page with that id is “" + titled(p.title, NO_TITLE) + "”, not “" + String(a.title).slice(0, 100) + "”."); return p; }
async function read(g, a) { const p = await pageAt(g, a), html = await g.get("/me/onenote/pages/" + part(a.id) + "/content", null, { as: "text", headers: { accept: "text/html" } }); return "“" + titled(p.title, NO_TITLE) + "”\n\n" + cutText(wordsOf(html), a.from_character || 0, "\"id\" and \"title\""); }
/** Plain text as the HTML OneNote takes: "# " a heading, "- " a list, "[ ] " a box to tick, and everything else a paragraph. */
export function pageHtml(text) {
  const out = []; let list = false; const end = () => { if (list) out.push("</ul>"); list = false; };
  for (const l of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    const h = /^(#{1,3})\s+(.+)$/.exec(l), box = /^\s*(?:[-*]\s+)?\[( |x|X)\]\s+(.*)$/.exec(l), li = /^\s*[-*•]\s+(.+)$/.exec(l); if (!li || box) end();
    if (h) out.push("<h" + h[1].length + ">" + esc(h[2]) + "</h" + h[1].length + ">"); else if (box) out.push("<p data-tag=\"to-do" + (box[1] === " " ? "" : ":completed") + "\">" + esc(box[2]) + "</p>"); else if (li) { if (!list) out.push("<ul>"); list = true; out.push("<li>" + esc(li[1]) + "</li>"); } else out.push(l.trim() ? "<p>" + esc(l).replace(/ {2}/g, " &#160;") + "</p>" : "<br />");
  }
  end(); return out.join("");
}
async function make(g, a) {
  const s = await sectionOf(g, a.section), p = await g.post("/me/onenote/sections/" + part(s.id) + "/pages", "<!DOCTYPE html><html><head><title>" + esc(a.title) + "</title></head><body>" + pageHtml(a.text || "") + "</body></html>", { headers: { "content-type": "text/html" } });
  return "The page “" + a.title + "” is in " + s.path + ".\nId: " + ((p && p.id) || "");
}
async function append(g, a) {
  const p = await pageAt(g, a);
  await g.patch("/me/onenote/pages/" + part(a.id) + "/content", [{ target: "body", action: "append", content: pageHtml(a.text) }], { as: "none" }); return "Added at the end of “" + titled(p.title, NO_TITLE) + "”.";
}

// ── THE TOOLS ──
const str = (description, more = {}) => ({ type: "string", description, ...more }), TEXT = str("What it says, as plain text. A line that begins with \"# \" is a heading, \"- \" a list, \"[ ] \" a box to tick.", { maxLength: 200_000 });
export const NOTES = [
  { name: "list_notebooks", title: "List OneNote notebooks", read: true, run: books, description: "The notebooks of OneNote and their sections.", input: { properties: {} } },
  { name: "list_pages", title: "List OneNote pages", read: true, run: pages, description: "The pages of OneNote, last changed first, with each one's title and id, which the other page tools take. They are found by their title, not by what they say.", input: { properties: { query: str("Words of the title."), section: str("Only this section, like Work/Meetings."), count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." }, time_zone: str("The person's time zone, like Europe/Lisbon.") } } },
  { name: "read_page", title: "Read a OneNote page", read: true, run: read, description: "What a page of OneNote says, as text.", input: { properties: { id: str("The page's id, from list_pages."), title: str("Its title, as it was given. It is checked."), from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long page: go on from here." } }, required: ["id", "title"] } },
  { name: "create_page", title: "Make a OneNote page", run: make, description: "Makes a new page in a section of OneNote.", input: { properties: { section: str("The section, like Work/Meetings."), title: str("Its title.", { maxLength: 255 }), text: TEXT }, required: ["section", "title"] } },
  { name: "add_to_page", title: "Add to a OneNote page", run: append, description: "Adds text at the end of a page of OneNote. What is there stays.", input: { properties: { id: str("The page's id, from list_pages."), title: str("Its title, as it was given. It is checked."), text: TEXT }, required: ["id", "title", "text"] } },
];
