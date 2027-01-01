// WHAT IS IN A WORKBOOK'S CELLS, CHANGED IN THE FILE (2027-01-01): words found and replaced, cells emptied, rows sorted and filtered, tables made, notes written.
// (Plain writing is ms365-xlsx.mjs.) A cell's look and the looks inside a text (one bold word) stay. Sorting moves whole cells with their formulas, and is
// refused where a formula looks at another row than its own, because nobody could say what it should mean afterwards.
import { Say } from "./own-words.mjs";
import { attr, unesc, unx, colName, rangeOf, rangeName, numberSaid, isoSaid, sharedTexts, ROWS_MAX, COLS_MAX } from "./ms365-office.mjs";
import { cant, textXml, dayNumber } from "./ms365-xlsx.mjs";
import { parse, write, el, kid, kidsOf, nodes, get, has, set, place, drop, textOf, setText } from "./ms365-xml.mjs";
import { edit, pick, cellsIn, cellAt, cellAttr, setCellAttr, formulaOf, full, mergedOf, tablesOf, pivotsOf, noPivot, inUse, settle, cellsText, meets, within, openSheet, sheetsNow, bookTree, BOOK_ORDER, MAIN, ODD } from "./ms365-book.mjs";
import { offset, pieces, sheetText } from "./ms365-formula.mjs";
import { SHAPE, noteAt } from "./ms365-book-shift.mjs";

const q = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A text that is a number and nothing else: 00456 and a card's sixteen digits aren't, they would come back as others. */
export const PLAIN = /^-?(?:(?:0|[1-9]\d{0,14})(?:\.\d+)?|\.\d+)$/;
const NUM = /^-?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?$/i;
const T = /(<t(?:\s[^>]*)?>)([^<]*)(<\/t>)/g, unq = unesc, inT = (t) => unx(unesc(t.replace(/\r\n?/g, "\n"))), said = (x) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(T)].map((m) => inT(m[2])).join("");
/** How a cell is read: { t: "text" | "number" | "yes" | "error" | "", v, shown, inner (the XML of its text), open (a formula not worked out yet) }. */
export async function reader(e) {
  const r = (await e.rels(e.book.main)).find((x) => x.type === "sharedStrings"), list = sharedTexts(r ? await e.text(r.to) : ""), kinds = await e.book.styles();
  return (x) => {
    const t = cellAttr(x, "t"), raw = (/<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(x.body) || [])[1]; if (t === "s" || t === "inlineStr") { const inner = t === "s" ? list.at(Number(raw)) : (/<is>([\s\S]*?)<\/is>/.exec(x.body) || [])[1] || "", v = said(inner); return { t: v === "" ? "" : "text", v, shown: v, inner }; }
    if (raw === undefined || raw === "") return { t: "", v: "", shown: "", inner: "", open: /<f\b/.test(x.body) }; if (t === "str") return { t: "text", v: unesc(raw), shown: unesc(raw), inner: "" }; if (t === "d") { const n = dayNumber(isoSaid(raw), e.book.day0); return n === null ? { t: "text", v: raw, shown: raw, inner: "" } : { t: "number", v: n, day: "date", shown: isoSaid(raw), inner: "" }; } if (t === "b") return { t: "yes", v: raw === "1", shown: raw === "1" ? "TRUE" : "FALSE", inner: "" }; if (t === "e") return { t: "error", v: raw, shown: raw, inner: "" };
    const n = Number(raw), day = kinds[Number(cellAttr(x, "s")) || 0] || ""; return { t: "number", v: n, day, shown: numberSaid(n, day, e.book.day0), inner: "" };
  };
}
/** What a sheet shows: [{ r, c, v }], for how wide a column has to be. */
export async function shown(e, sheet) { const s = await openSheet(e, sheet, { locked: true }), read = await reader(e), out = []; for (const r of s.list()) { for (const x of cellsIn(r, false)) { const v = read(x).shown; if (v !== "") out.push({ r: r.n, c: x.c, v }); } settle(r); } return out; }
/** Formulas kept once for several cells are written into each, before one of them changes. */
export function apart(s) {
  const groups = new Map(); for (const r of s.list()) { if (r.raw !== null && !r.raw.includes("t=\"shared\"")) continue; for (const x of cellsIn(r, false)) { const f = formulaOf(x); if (!f || !/\bt="shared"/.test(f.head)) continue; const si = attr(f.head, "si"); if (f.text) groups.set(si, { r: r.n, c: x.c, t: unq(f.text) }); const g = groups.get(si), t = g && offset(g.t, r.n - g.r, x.c - g.c); if (!t) throw cant(ODD); r.raw = null; x.body = x.body.replace(f.raw, () => "<f" + f.head.replace(/\s(?:t|si|ref)="[^"]*"/g, "").replace(/\s+$/, "") + ">" + q(t) + "</f>"); } settle(r); }
}
/** Where one formula fills several cells: [{ range, loose }]. `loose`: it takes as many as it needs by itself (UNIQUE, FILTER …), and goes with its first cell. */
export function filled(s) { const out = []; for (const m of s.data.matchAll(/<c\b([^>]*)><f\b([^>]*\bt="(?:array|dataTable)"[^>]*)>/g)) { const r = rangeOf(attr(m[2], "ref")); if (r && (r.c1 !== r.c2 || r.r1 !== r.r2)) out.push({ range: r, loose: Number(attr(m[1], "cm")) > 0 && /\bt="array"/.test(m[2]) }); } return out; }
export const first = (r) => ({ ...r, c2: r.c1, r2: r.r1 });
/** What such a formula gave in its other cells goes with it. */
export function unfill(s, r) { for (const row of s.list()) { if (row.n < r.r1 || row.n > r.r2) continue; for (const x of cellsIn(row)) if (x.c >= r.c1 && x.c <= r.c2 && !(x.c === r.c1 && row.n === r.r1)) { for (const k of ["t", "cm", "vm"]) setCellAttr(x, k, null); x.body = ""; } row.cells = row.cells.filter((x) => x.head.trim() || x.body); } }

/** Cells emptied. `what`: "contents", "looks" or "both". */
export async function clearCells(bytes, { sheet: which = "", range: r, what }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which); let n = 0; if (what !== "looks") { const t = (await tablesOf(e, sheet)).find((x) => (x.top && meets({ ...x.range, r2: x.range.r1 }, r)) || (x.sum && meets({ ...x.range, r1: x.range.r2 }, r))); if (t) throw cant("the title or totals row of the table “" + t.name + "” is in them"); await noPivot(e, sheet, r); for (const a of filled(s)) if (meets(a.range, r) && !within(a.range, r)) { if (!a.loose || !within(first(a.range), r)) throw cant("one formula fills " + rangeName(a.range) + ", which would be cut in two"); unfill(s, a.range); } apart(s); }
  for (const m of mergedOf(s)) if (what !== "looks" && meets(m.range, r) && !within(m.range, r) && !within({ ...m.range, c2: m.range.c1, r2: m.range.r1 }, r)) throw new Say("Not done: the cells " + rangeName(m.range) + " are merged. Take all of them.");
  for (const row of s.list()) { if (row.n < r.r1 || row.n > r.r2) continue; for (const x of cellsIn(row)) { if (x.c < r.c1 || x.c > r.c2) continue; if (what !== "looks") { if (full(x)) n++; for (const k of ["t", "cm", "vm"]) setCellAttr(x, k, null); x.body = ""; } if (what !== "contents" && cellAttr(x, "s")) { setCellAttr(x, "s", null); if (what === "looks") n++; } } row.cells = row.cells.filter((x) => x.head.trim() || x.body); }
  s.put(); e.chain = e.values = what !== "looks"; return { bytes: await e.save(), sheet: sheet.name, n };
}

// ── FOUND AND REPLACED ──
/** How a text is looked for: hit(text) → whether, swap(text) → with it replaced. */
export function seeker({ find, to = "", exact = false, whole: all = false }) { const re = new RegExp((all ? "^\\s*" : "") + String(find).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (all ? "\\s*$" : ""), exact ? "gu" : "giu"); return { all, hit: (t) => { re.lastIndex = 0; return re.test(t); }, swap: (t) => { re.lastIndex = 0; return t.replace(re, () => to); }, same: (n) => String(n) === String(find).trim() || (NUM.test(String(find).trim()) && Number(find) === n) }; }
/** Words in the cells' texts, and numbers that are it as a whole. Formulas stay. → { bytes, done: [[sheet, [cells]]], formulas, titles } */
export async function replaceWords(bytes, { sheet: which = "", find, to, exact, whole: all }) {
  const e = await edit(bytes), { w } = await bookTree(e), l = await sheetsNow(e, w), on = which ? [(await pick(e, which)).sheet] : l.filter((x) => !x.chart), look = seeker({ find, to, exact, whole: all }), read = await reader(e), done = [], left = []; let formulas = 0, titles = 0;
  for (const x of on) {
    const s = await openSheet(e, x, { locked: true }), cells = []; if (!which && kid(s.ws, "sheetProtection") && /^(?:1|true)$/.test(get(kid(s.ws, "sheetProtection"), "sheet"))) { left.push(x.name); continue; } const heads = (await tablesOf(e, x)).filter((t) => t.top).map((t) => ({ ...t.range, r2: t.range.r1 })), made = [...filled(s).map((a) => a.range), ...(await pivotsOf(e, x)).map((p) => p.range)];
    for (const r of s.list()) { for (const c of cellsIn(r, false)) {
      if (!c.body) continue; const f = formulaOf(c); if (f) { if (look.hit(unq(f.text))) formulas++; continue; } const v = read(c); if (v.t === "number" ? v.day || !look.same(v.v) : v.t !== "text" || !look.hit(v.v)) continue; if (made.some((g) => r.n >= g.r1 && r.n <= g.r2 && c.c >= g.c1 && c.c <= g.c2)) { formulas++; continue; }
      if (heads.some((h) => r.n === h.r1 && c.c >= h.c1 && c.c <= h.c2)) { titles++; continue; } const now = v.t === "number" ? to : look.swap(v.v), style = cellAttr(c, "s"); let body, t = null;
      if (now === "") body = ""; else if ((v.t === "number" || look.all) && PLAIN.test(now)) body = "<v>" + Number(now) + "</v>"; else { t = "inlineStr"; const inner = /<r[\s>]/.test(v.inner) ? runs(v.inner, look, now) : ""; body = "<is>" + (inner || "<t xml:space=\"preserve\">" + textXml(now) + "</t>") + "</is>"; if (now.length > 32_767) throw new Say("Not done: " + colName(c.c) + r.n + " of “" + x.name + "” would be longer than a cell takes."); }
      r.raw = null; c.body = body; setCellAttr(c, "t", t); if (style) setCellAttr(c, "s", style); cells.push(colName(c.c) + r.n);
    } settle(r); }
    if (cells.length) { s.put(); done.push([x.name, cells]); }
  }
  if (!done.length) return { done, formulas, titles, left }; e.values = true; return { bytes: await e.save(), done, formulas, titles, left };
}
/** A text with looks of its own inside: replaced in its pieces when none goes over two of them, else "" (then it is written plain). */
function runs(inner, look, want) { const x = inner.replace(/<rPh\b[\s\S]*?<\/rPh>|<phoneticPr\b[^>]*\/>/g, "").replace(T, (m, a, t, b) => "<t xml:space=\"preserve\">" + textXml(look.swap(inT(t))) + b); return !look.all && said(x) === want ? x : ""; }

// ── SORTED ──
const RANK = { number: 0, text: 1, yes: 2, error: 3 }, words = new Intl.Collator("en", { sensitivity: "accent" });
export const ordered = (a, b) => (a.t !== b.t ? RANK[a.t] - RANK[b.t] : a.t === "text" ? words.compare(a.v, b.v) : a.t === "error" ? 0 : a.v < b.v ? -1 : a.v > b.v ? 1 : 0);
/** Rows of a range put in order. `by`: [{ c (the column's number), down }]. `titles`: the first row stays. */
export async function sortRows(bytes, { sheet: which = "", range, by, titles }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which), tables = await tablesOf(e, sheet), end = s.list().findLast((x) => cellsIn(x, false).some(full)), r = { ...range, r1: range.r1 + (titles ? 1 : 0), r2: Math.min(range.r2, end ? end.n : 0) }, stale = /<calcPr\b[^>]*fullCalcOnLoad="(?:1|true)"/.test(e.book.book); if (r.r1 > r.r2) throw new Say("Not done: there are no rows to sort.");
  for (const t of tables) { const x = t.range; if (t.top && meets({ ...x, r2: x.r1 }, r)) throw new Say("Not done: the title row of the table “" + t.name + "” would be sorted too. Say that the first row has the titles."); if (t.sum && meets({ ...x, r1: x.r2 }, r)) throw new Say("Not done: the totals row of the table “" + t.name + "” would be sorted too. Leave it out of the range."); if (meets(x, r) && !(x.c1 >= r.c1 && x.c2 <= r.c2)) throw new Say("Not done: the range has only some columns of the table “" + t.name + "” (" + rangeName(x) + "), and its rows would be torn apart. Take all of them."); } await noPivot(e, sheet, r); const many = filled(s).find((a) => meets(a.range, r)); if (many) throw cant("one formula fills " + rangeName(many.range));
  const m = mergedOf(s).find((x) => meets(x.range, r)); if (m) throw cant("cells there are merged (" + rangeName(m.range) + ")"); apart(s);
  for (const x of await e.rels(sheet.path)) if (/^(?:comments|threadedComment)$/.test(x.type) && /\bref="([A-Z]+\d+)"/.test(await e.text(x.to))) for (const [, a] of (await e.text(x.to)).matchAll(/<(?:\w+:)?(?:comment|threadedComment)\b[^>]*?\sref="([A-Z]+\d+)"/g)) if (meets(rangeOf(a), r)) throw cant("the cell " + a + " has a note, which wouldn’t follow");
  for (const h of kidsOf(kid(s.ws, "hyperlinks"), "hyperlink")) { const a = rangeOf(get(h, "ref")); if (a && meets(a, r)) throw cant("the cell " + get(h, "ref") + " has a link, which wouldn’t follow"); }
  const read = await reader(e), rows = [], same = (a) => !a || a.toLowerCase() === sheet.name.toLowerCase();
  for (let n = r.r1; n <= r.r2; n++) {
    const row = s.row(n), cells = row ? cellsIn(row, false).filter((x) => x.c >= r.c1 && x.c <= r.c2) : []; if (row && /\shidden="(?:1|true)"/.test(row.head)) throw new Say("Not done: some of those rows are hidden (row " + n + "), by a filter or by hand. Take the filter off first, with excel_filter.");
    for (const x of cells) { const f = formulaOf(x); if (!f) continue; if (/\bt="(?:array|dataTable)"/.test(f.head)) throw cant("one formula fills several cells there"); for (const p of pieces(unq(f.text))) if (p.ref && !p.ref.book && p.ref.kind !== "cols") { const a = [[p.ref.a[1], p.ref.abs[1]], [p.ref.b[1], p.ref.abs[3]]]; if (a.some(([v, fixed]) => (fixed ? same(p.ref.sheet) && meets({ c1: p.ref.a[0], c2: p.ref.b[0], r1: p.ref.a[1], r2: p.ref.b[1] }, r) : v !== n || !same(p.ref.sheet)))) throw cant("the formula in " + colName(x.c) + n + " looks at other rows than its own"); } }
    rows.push({ n, keys: by.map(({ c }) => { const x = cells.find((y) => y.c === c); if (x && formulaOf(x) && (stale || !/<v\b/.test(x.body))) throw new Say("Not done: the column " + colName(c) + " has formulas whose results aren’t known here yet. Open the workbook in Excel once, then sort."); const k = x ? read(x) : { t: "" }; return { t: k.t, v: k.v }; }) }); if (row) settle(row);
  }
  const order = [...rows].sort((a, b) => { for (const [i, k] of by.entries()) { const x = a.keys[i], y = b.keys[i]; if (!x.t || !y.t) { if (!!x.t !== !!y.t) return x.t ? -1 : 1; continue; } const d = ordered(x, y); if (d) return k.down ? -d : d; } return 0; });
  for (const [i, o] of order.entries()) {
    const n = r.r1 + i; o.keys = null; if (o.n === n) continue; const from = s.row(o.n), row = s.row(n), mine = from ? cellsIn(from, false).filter((x) => x.c >= r.c1 && x.c <= r.c2) : [], rest = row ? cellsIn(row, false).filter((x) => x.c < r.c1 || x.c > r.c2) : [], now = mine.map((x) => { const f = formulaOf(x); return { ...x, body: f ? x.body.replace(f.raw, () => "<f" + f.head + ">" + q(offset(unq(f.text), n - o.n, 0)) + "</f>") : x.body }; }); o.to = cellsText([...rest, ...now].sort((a, b) => a.c - b.c), n); for (const x of [from, row]) if (x) settle(x);
  }
  let moved = 0; for (const [i, o] of order.entries()) if (o.to !== undefined) { const row = s.row(r.r1 + i, true); row.raw = null; row.cells = null; row.body = o.to; o.to = ""; moved++; } s.put(); e.chain = e.values = true; return { bytes: await e.save(), sheet: sheet.name, rows: rows.length, moved };
}

// ── FILTERED ──
/** What a column's filter lets through. `f`: { is, contains, over, under, empty }. → { ok(cell), node } */
function sieve(f, day0) {
  const day = (v) => (typeof v === "string" ? dayNumber(v, day0) : null), num = (v) => (typeof v === "number" ? v : NUM.test(String(v)) ? Number(v) : day(v)), kids = []; let ok;
  const box = (l, and) => el("customFilters", and ? { and: 1 } : {}, l.map(([operator, val]) => el("customFilter", { operator: operator === "equal" ? null : operator, val })));
  if (f.is) {
    const days = f.is.filter((v) => day(v) !== null), rest = f.is.filter((v) => day(v) === null); if (!f.is.length) throw new Say("Not done: \"is\" has nothing in it.");
    ok = (x) => (x.t === "number" ? (x.day ? days.some((v) => Math.floor(x.v) === Math.floor(day(v))) : rest.some((v) => num(v) === x.v)) : !!x.t && rest.some((v) => String(v).trim().toLowerCase() === String(x.shown).trim().toLowerCase()));
    // (A few numbers are compared as numbers: in a list Excel compares what is shown, and "5" isn't "5.00 €".)
    if (!days.length && rest.length <= 2 && rest.every((v) => num(v) !== null)) kids.push(box(rest.map((v) => ["equal", num(v)]))); else kids.push(el("filters", {}, [...rest.map((v) => el("filter", { val: v })), ...days.map((v) => { const [y, m, d] = v.slice(0, 10).split("-").map(Number); return el("dateGroupItem", { year: y, month: m, day: d, dateTimeGrouping: "day" }); })]));
  } else if (f.contains) { const t = f.contains.toLowerCase(); ok = (x) => x.t === "text" && x.v.toLowerCase().includes(t); kids.push(box([["equal", "*" + f.contains.replace(/[*?~]/g, "~$&") + "*"]])); }
  else if (f.empty === true) { ok = (x) => !x.t; kids.push(el("filters", { blank: 1 })); } else if (f.empty === false) { ok = (x) => !!x.t; kids.push(box([["notEqual", " "]])); }
  else {
    const a = f.over === undefined ? null : num(f.over), b = f.under === undefined ? null : num(f.under); if ((f.over !== undefined && a === null) || (f.under !== undefined && b === null)) throw new Say("Not done: \"over\" and \"under\" are a number, or a day like 2026-12-28."); if (a === null && b === null) throw new Say("Not done: say what the rows that stay have in that column: \"is\", \"contains\", \"over\", \"under\" or \"empty\".");
    ok = (x) => x.t === "number" && (a === null || x.v > a) && (b === null || x.v < b); kids.push(box([...(a !== null ? [["greaterThan", a]] : []), ...(b !== null ? [["lessThan", b]] : [])], a !== null && b !== null));
  }
  return { ok, kids };
}
/** Rows hidden that don't fit. `where`: [{ c, is … }]; `off`: every row is shown again. The range is the table's, or the one given. */
export async function filterRows(bytes, { sheet: which = "", range = null, where = [], off = false }) {
  const e = await edit(bytes), { w, put, s, sheet } = await pick(e, which), tables = await tablesOf(e, sheet), own = kid(s.ws, "autoFilter"), ownR = own && rangeOf(get(own, "ref")); let t = null, r = range;
  if (range) { t = tables.find((x) => meets(x.range, range)) || null; if (t && !within(range, t.range)) throw new Say("Not done: the range holds only a part of the table “" + t.name + "”, or more than it."); if (t) r = t.range; } else if (where.length || off) { const c = where[0] && where[0].c, l = tables.filter((x) => !c || (c >= x.range.c1 && c <= x.range.c2)); if (ownR && (off || (c >= ownR.c1 && c <= ownR.c2))) r = ownR; else if (l.length === 1 || (off && l.length)) { t = off ? l.find((x) => kidsOf(kid(x.node, "autoFilter"), "filterColumn").length) || l[0] : l[0]; r = t.range; } }
  const read = await reader(e); let hid = 0, n = 0;
  if (off) {
    if (!r || (!t && !ownR)) throw new Say("There is no filter on the sheet “" + sheet.name + "”."); const box = t ? kid(t.node, "autoFilter") : own; if (!t) r = ownR;
    for (const row of s.list()) if (row.n > r.r1 && row.n <= r.r2 && /\shidden="(?:1|true)"/.test(row.head)) { show(row); n++; } if (t) { if (!box) throw new Say("There is no filter on the table “" + t.name + "”."); box.kids = []; box.self = true; t.put(); } else { drop(s.ws, own); filterName(w, all(e, w), sheet, null); put(); }
  } else {
    if (!r) { r = inUse(s, { c1: 1, r1: 1, c2: COLS_MAX, r2: ROWS_MAX }, true); if (!r) throw new Say("The sheet “" + sheet.name + "” is empty."); }
    if (!t && ownR && !(ownR.c1 === r.c1 && ownR.c2 === r.c2 && ownR.r1 === r.r1)) throw new Say("Not done: there is a filter on " + rangeName(ownR) + " of that sheet already, and a sheet has one. Take it off first."); if (!t && tables.some((x) => meets(x.range, r))) throw new Say("Not done: that range holds a table and more. Give the table’s own range.");
    if (!t) { const end = s.list().findLast((x) => x.n <= r.r2 && cellsIn(x, false).some(full)); r = { ...r, r2: Math.max(r.r1, Math.min(r.r2, end ? end.n : 0)) }; } // (A1:C1048576 means what is there, not a million empty rows.)
    if (t && !t.top) throw cant("the table “" + t.name + "” has no title row"); if (r.r2 <= r.r1) throw new Say("Not done: a filter needs a title row and rows below it."); const sieves = where.map((f) => { if (f.c < r.c1 || f.c > r.c2) throw new Say("Not done: the column " + colName(f.c) + " isn’t in " + rangeName(r) + "."); return { c: f.c, ...sieve(f, e.book.day0) }; }), last = r.r2 - (t && t.sum ? 1 : 0), before = kidsOf(t ? kid(t.node, "autoFilter") : own, "filterColumn").length > 0;
    for (let k = r.r1 + 1; k <= last; k++) { const row = s.row(k), cells = row ? cellsIn(row, false) : [], fit = sieves.every((f) => { const x = cells.find((y) => y.c === f.c); return f.ok(x ? read(x) : { t: "", shown: "" }); }), was = !!row && /\shidden="(?:1|true)"/.test(row.head); if (fit) { if (was && before) show(row); n++; } else { hid++; if (!was) { const x = s.row(k, true); x.raw = null; cellsIn(x); x.head = x.head.replace(/\shidden="[^"]*"/, "") + " hidden=\"1\""; settle(x); } } if (row) settle(row); }
    let box = t ? kid(t.node, "autoFilter") : own; if (!box) { box = el("autoFilter", { ref: rangeName({ ...r, r2: last }) }); if (t) t.node.kids.unshift(box); else s.place(box); } set(box, "ref", rangeName({ ...r, r2: last })); box.kids = sieves.sort((a, b) => a.c - b.c).map((f) => el("filterColumn", { colId: f.c - r.c1 }, f.kids)); box.self = !box.kids.length; if (t) { t.node.self = false; t.put(); } else { filterName(w, all(e, w), sheet, r); put(); }
  }
  s.put(); return { bytes: await e.save(), sheet: sheet.name, range: rangeName(r), shown: n, hidden: hid, table: t ? t.name : "" };
}
const show = (row) => { row.raw = null; cellsIn(row); row.head = row.head.replace(/\shidden="[^"]*"/, ""); }, all = (e, w) => kidsOf(kid(w, "sheets"), "sheet");
/** Excel keeps a sheet's filter as a hidden name too. */
function filterName(w, sheets, sheet, r) { let d = kid(w, "definedNames"); const i = String(sheets.indexOf(sheet.node)), old = kidsOf(d, "definedName").find((n) => get(n, "name") === "_xlnm._FilterDatabase" && get(n, "localSheetId") === i); if (!r) { if (old) drop(d, old); if (d && !kidsOf(d, "definedName").length) drop(w, d); return; } const t = sheetText(sheet.name) + "!$" + colName(r.c1) + "$" + r.r1 + ":$" + colName(r.c2) + "$" + r.r2; if (old) { setText(old, t); return; } if (!d) d = place(w, el("definedNames"), BOOK_ORDER); d.kids.push(setText(el("definedName", { name: "_xlnm._FilterDatabase", localSheetId: i, hidden: 1 }), t)); d.self = false; }

// ── A TABLE ──
export const tableName = (s) => { const n = String(s || "").trim(); if (n && (!/^[\p{L}_][\p{L}\p{N}_.]{0,254}$/u.test(n) || /^(?:[a-z]{1,3}\d+|r\d*c?\d*|c)$/i.test(n))) throw new Say("Not done: a table’s name is one word of letters, digits and _, like Sales_2026."); return n; };
export async function makeTable(bytes, { sheet: which = "", range: r, name = "" }) {
  const e = await edit(bytes), { w, s, sheet } = await pick(e, which), read = await reader(e); if (r.r2 <= r.r1) throw new Say("Not done: a table needs a title row and at least one row below it."); const m = mergedOf(s).find((x) => meets(x.range, r)); if (m) throw new Say("Not done: cells there are merged (" + rangeName(m.range) + "). Split them first."); const own = kid(s.ws, "autoFilter"); if (own && meets(rangeOf(get(own, "ref")) || r, r)) throw new Say("Not done: those rows have a filter. Take it off first.");
  const used = new Set(kidsOf(kid(w, "definedNames"), "definedName").map((n) => get(n, "name").toLowerCase())); let id = 0; for (const x of await sheetsNow(e, w)) if (!x.chart) for (const t of await tablesOf(e, x)) { if (x.node === sheet.node && meets(t.range, r)) throw new Say("Not done: the table “" + t.name + "” is there already (" + rangeName(t.range) + ")."); used.add(t.name.toLowerCase()); id = Math.max(id, Number(get(t.node, "id")) || 0); }
  let to = tableName(name); if (to && used.has(to.toLowerCase())) throw new Say("Not done: the name “" + to + "” is taken in that workbook."); if (!to) { let n = 1; while (used.has("table" + n)) n++; to = "Table" + n; }
  await noPivot(e, sheet, r); const many = filled(s).find((a) => meets(a.range, r)); if (many) throw new Say("Not done: one formula fills " + rangeName(many.range) + ", and a table can’t have such a one.");
  apart(s); const row = s.row(r.r1, true), titles = [], have = new Set(); let made = 0;
  for (let c = r.c1; c <= r.c2; c++) { const x = cellAt(row, c), v = read(x); cellsIn(row); if (formulaOf(x)) throw new Say("Not done: the title in " + colName(c) + r.r1 + " is a formula. Write it as words first."); let t = v.shown.replace(/\r\n?/g, "\n"); const was = t; if (t.length > 255) throw new Say("Not done: the title in " + colName(c) + r.r1 + " is longer than the 255 characters a table’s title may have."); if (!t) { let n = c - r.c1 + 1; while (have.has("column" + n)) n++; t = "Column" + n; } const base = t; for (let n = 2; have.has(t.toLowerCase()); n++) t = base + n; have.add(t.toLowerCase()); titles.push(t); if (t !== v.shown || v.t !== "text") { if (t !== was || v.t !== "text") made++; setCellAttr(x, "t", "inlineStr"); x.body = "<is><t xml:space=\"preserve\">" + textXml(t) + "</t></is>"; } }
  // eslint-disable-next-line no-control-regex
  const inName = (t) => t.replace(/_x(?=[0-9a-f]{4}_)/gi, "_x005F_x").replace(/[\u0000-\u001f\ufffe\uffff]/g, (x) => "_x" + x.charCodeAt(0).toString(16).padStart(4, "0") + "_"), path = e.free("xl/tables/table"), ref = rangeName(r); await e.add(path, "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n" + write(el("table", { xmlns: MAIN, id: id + 1, name: to, displayName: to, ref, totalsRowShown: 0 }, [el("autoFilter", { ref }), el("tableColumns", { count: titles.length }, titles.map((t, i) => el("tableColumn", { id: i + 1, name: inName(t) }))), el("tableStyleInfo", { name: "TableStyleMedium2", showFirstColumn: 0, showLastColumn: 0, showRowStripes: 1, showColumnStripes: 0 })])), "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml");
  const rel = await e.link(sheet.path, "table", path); let box = kid(s.ws, "tableParts"); if (!box) box = s.place(el("tableParts")); box.kids.push(el("tablePart", { "xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships", "r:id": rel })); box.self = false; set(box, "count", kidsOf(box, "tablePart").length); s.put(); return { bytes: await e.save(), sheet: sheet.name, name: to, titles: made };
}

// ── NOTES ──
const VML = "<xml xmlns:v=\"urn:schemas-microsoft-com:vml\" xmlns:o=\"urn:schemas-microsoft-com:office:office\" xmlns:x=\"urn:schemas-microsoft-com:office:excel\"><o:shapelayout v:ext=\"edit\"><o:idmap v:ext=\"edit\" data=\"1\"/></o:shapelayout><v:shapetype id=\"_x0000_t202\" coordsize=\"21600,21600\" o:spt=\"202\" path=\"m,l,21600r21600,l21600,xe\"><v:stroke joinstyle=\"miter\"/><v:path gradientshapeok=\"t\" o:connecttype=\"rect\"/></v:shapetype></xml>";
// (Near the end of the sheet its box stands to the left and above, as Excel puts it.)
const shape = (id, c, r, lines, x = Math.min(c, COLS_MAX - 4), y = Math.min(Math.max(0, r - 2), ROWS_MAX - 1 - lines)) => "<v:shape xmlns:v=\"urn:schemas-microsoft-com:vml\" xmlns:o=\"urn:schemas-microsoft-com:office:office\" xmlns:x=\"urn:schemas-microsoft-com:office:excel\" id=\"_x0000_s" + id + "\" type=\"#_x0000_t202\" style=\"position:absolute;visibility:hidden\" fillcolor=\"#ffffe1\" o:insetmode=\"auto\"><v:fill color2=\"#ffffe1\"/><v:shadow on=\"t\" color=\"black\" obscured=\"t\"/><v:path o:connecttype=\"none\"/><v:textbox style=\"mso-direction-alt:auto\"><div style=\"text-align:left\"></div></v:textbox><x:ClientData ObjectType=\"Note\"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>" + [x, 15, y, 10, x + 2, 31, y + lines, 9].join(", ") + "</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>" + (r - 1) + "</x:Row><x:Column>" + (c - 1) + "</x:Column></x:ClientData></v:shape>";
/** A note on a cell: written, in the place of one that is there; `text` null: it goes. → { had: what it said } */
export async function note(bytes, { sheet: which = "", cell, text }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which), a = rangeOf(cell), ref = rangeName(a), rels = await e.rels(sheet.path), c0 = rels.find((x) => x.type === "comments"), th = rels.find((x) => x.type === "threadedComment"), legacy = kid(s.ws, "legacyDrawing"), id0 = legacy && (/:id\s*=\s*"([^"]*)"/.exec(legacy.head) || [])[1], v0 = rels.find((x) => x.type === "vmlDrawing" && x.id === id0);
  if (th && nodes(kid(parse(await e.text(th.to)), "ThreadedComments") || el("x")).some((x) => get(x, "ref") === ref)) throw cant("on " + ref + " there is a conversation (comments with answers), not a note"); const t = c0 ? parse(await e.text(c0.to)) : parse("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<comments xmlns=\"" + MAIN + "\"><authors><author></author></authors><commentList/></comments>"), box = kid(t, "comments"), list = kid(box, "commentList"); if (!list) throw cant(ODD); const old = kidsOf(list, "comment").find((x) => get(x, "ref") === ref), had = old ? textOf(kid(old, "text")) : "";
  if (text === null && !old) throw new Say("Not done: " + ref + " has no note."); if (old && !v0) throw cant(ODD); let v = v0 ? await e.text(v0.to) : VML; if (old) { drop(list, old); const r1 = a.r1 - 1, k1 = a.c1 - 1; if (text === null) v = v.replace(SHAPE, (x) => (noteAt(x, "Row")?.n === r1 && noteAt(x, "Column")?.n === k1 ? "" : x)); }
  if (text !== null) {
    const auth = kid(box, "authors"); let who = old ? get(old, "authorId") : ""; if (who === "") { const l = kidsOf(auth, "author"), i = l.findIndex((x) => textOf(x) === ""); if (i < 0) { auth.kids.push(el("author")); auth.self = false; who = l.length; } else who = i; } const n = el("comment", { ref, authorId: who, shapeId: has(kidsOf(list, "comment")[0] || el("x"), "shapeId") || !c0 ? 0 : null }, [el("text", {}, [el("r", {}, [el("rPr", {}, [el("sz", { val: 9 }), el("color", { indexed: 81 }), el("rFont", { val: "Tahoma" }), el("family", { val: 2 })]), { ...el("t", { "xml:space": "preserve" }), kids: [textXml(text)], self: false }])])]);
    const at = nodes(list).find((x) => { const p = rangeOf(get(x, "ref")); return p && (p.r1 > a.r1 || (p.r1 === a.r1 && p.c1 > a.c1)); }); if (at) list.kids.splice(list.kids.indexOf(at), 0, n); else list.kids.push(n); list.self = false;
    if (!old) { const id = Math.max(1024, ...[...v.matchAll(/id="_x0000_s(\d+)"/g)].map((m) => Number(m[1]))) + 1, i = v.lastIndexOf("</xml>"); if (i < 0) throw cant(ODD); v = v.slice(0, i) + shape(id, a.c1, a.r1, Math.min(20, 4 + text.split("\n").length + Math.floor(text.length / 25))) + v.slice(i); }
  }
  if (!kidsOf(list, "comment").length && !th) { await e.gone(c0.to); await e.unlink(sheet.path, c0.id); if (!/<(?:\w+:)?shape[\s>]/.test(v)) { await e.gone(v0.to); await e.unlink(sheet.path, v0.id); drop(s.ws, legacy); s.put(); } else e.put(v0.to, v); return { bytes: await e.save(), sheet: sheet.name, had, cell: ref }; }
  if (c0) e.put(c0.to, write(t)); else { const p = e.free("xl/comments"); await e.add(p, write(t), "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"); await e.link(sheet.path, "comments", p); }
  if (v0) e.put(v0.to, v); else { const p = e.free("xl/drawings/vmlDrawing", ".vml"); await e.ending("vml", "application/vnd.openxmlformats-officedocument.vmlDrawing"); e.put(p, v); const id = await e.link(sheet.path, "vmlDrawing", p); s.place(el("legacyDrawing", { "xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships", "r:id": id })); s.put(); }
  return { bytes: await e.save(), sheet: sheet.name, had, cell: ref };
}
