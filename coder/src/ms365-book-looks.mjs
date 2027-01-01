// HOW A WORKBOOK'S CELLS LOOK, CHANGED IN THE FILE (2027-01-01): fonts, colours, lines, numbers, widths, merged cells, frozen rows, colour rules, dropdowns and
// limits, a sheet's protection. A look is a number in each cell that points to a list in the styles part; a changed look is a new one at the list's end, made
// from the one the cell had, so what isn't asked for stays (a bold cell made red stays bold).
import { Say } from "./own-words.mjs";
import { attr, colName, rangeOf, rangeName } from "./ms365-office.mjs";
import { cant, dayNumber } from "./ms365-xlsx.mjs";
import { parse, write, el, kid, kidsOf, deep, get, has, set, place, drop, textOf, setText, copy } from "./ms365-xml.mjs";
import { edit, pick, cellsIn, cellAt, cellAttr, setCellAttr, full, mergedOf, tablesOf, areas, areasText, meets, within, minus, BOOK_ORDER, ODD } from "./ms365-book.mjs";
import { pieces, refText, sheetText } from "./ms365-formula.mjs";
import { formulaIn } from "./ms365-formula-in.mjs";
import { prune } from "./ms365-book-shift.mjs";
import { shown } from "./ms365-book-cells.mjs";

const COLOURS = { black: "000000", white: "FFFFFF", red: "FF0000", green: "00B050", blue: "0070C0", yellow: "FFFF00", orange: "FFC000", purple: "7030A0", grey: "BFBFBF", gray: "BFBFBF", "light green": "C6EFCE", "light red": "FFC7CE", "light yellow": "FFEB9C", "light blue": "DDEBF7", "light grey": "F2F2F2", "light gray": "F2F2F2", pink: "FF99CC", brown: "833C0B", "dark blue": "1F3864", "dark green": "375623", "dark red": "C00000" };
/** "#1F4E79" or "red" as RRGGBB; "" for "none". */
export function colour(s, what = "A colour") { const t = String(s).trim().toLowerCase(); if (t === "none") return ""; const m = /^#?([0-9a-f]{6})$/.exec(t) || /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(t); const c = COLOURS[t] || (m ? (m[3] ? m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : m[1]).toUpperCase() : ""); if (!c) throw new Say("Not done: " + what + " is like #1F4E79, or a word like red, green, blue, yellow or light blue."); return c; }
/** A way to show numbers, as Excel writes it. */
export function numberCode(kind, { decimals = null, currency = "" } = {}) {
  const d = decimals === null ? "" : decimals ? "." + "0".repeat(decimals) : "", two = decimals === null ? ".00" : d, c = String(currency || "").trim().replace(/"/g, "");
  switch (kind) {
    case "general": return "General"; case "text": return "@"; case "number": return "#,##0" + d; case "percent": return "0" + d + "%"; case "day": return "m/d/yyyy"; case "time": return "h:mm"; case "day and time": return "m/d/yyyy h:mm";
    case "money": return c && !/^(?:[$£¥₹₩₽₺₫]|[A-Z]{2}\$)$/.test(c) ? "#,##0" + two + " \"" + c + "\"" : "\"" + (c || "$") + "\"#,##0" + two;
    default: { const why = wrongCode(kind); if (why !== null) throw new Say("Not done: “" + kind.slice(0, 60) + "” isn’t a way to show numbers Excel knows" + why + ". Use one of the words, or a format like 0.00 or dd/mm/yyyy."); return kind; }
  }
}
/** What is wrong with a format somebody wrote; null when Excel takes it. (One it doesn't take makes it call the whole workbook damaged.) */
function wrongCode(code) {
  if (!code.trim() || /[\n\r]/.test(code) || code.length > 200) return ""; const x = code.replace(/"[^"]*"|\\[\s\S]|[_*][\s\S]/g, "\u0001"); if (x.includes("\"")) return ": a quote isn’t closed"; if (x.split(";").length > 4) return ": it has at most four parts";
  const y = x.replace(/\[(?:black|blue|cyan|green|magenta|red|white|yellow|color ?\d{1,2}|h+|m+|s+|(?:[<>]=?|=|<>)\s*-?\d+(?:\.\d+)?|\$[^\]]*|dbnum\d+|natnum\d+)\]/gi, "\u0001"); if (/[[\]]/.test(y)) return ": what stands in [ ] is a colour, a condition like [>100], or [h]";
  for (const [w] of y.replace(/am\/pm|a\/p/gi, "\u0001").replace(/(?<=[0#?])e[+-](?=[0#?])/gi, "\u0001").matchAll(/\p{L}+/gu)) if (!/^(?:general|(?:y+|m+|d+|h+|s+|b+|g+|e+)+)$/i.test(w)) return ": words in it stand in \" \", like 0 \"" + w + "\"";
  return y.split(";").some((s) => /[#0?]/.test(s) && /[yd]/i.test(s) && !/[hs]/i.test(s)) ? ": numbers and days don’t go together" : null;
}
const KNOWN = { General: 0, 0: 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10, "m/d/yyyy": 14, "h:mm": 20, "m/d/yyyy h:mm": 22, "@": 49 };
const FONT = ["b", "i", "strike", "condense", "extend", "outline", "shadow", "u", "vertAlign", "sz", "color", "name", "family", "charset", "scheme"], STYLES = ["numFmts", "fonts", "fills", "borders", "cellStyleXfs", "cellXfs", "cellStyles", "dxfs", "tableStyles", "colors", "extLst"], rgb = (c) => "FF" + c;

/** The styles part: derive(number, change) → the number of a look made from another. */
export async function stylesOf(e) {
  const r = (await e.rels(e.book.main)).find((x) => x.type === "styles"); if (!r || !e.has(r.to)) throw cant(ODD); const t = parse(await e.text(r.to)), st = kid(t, "styleSheet"), xfs = kid(st, "cellXfs"); if (!xfs) throw cant(ODD); const done = new Map(), all = kidsOf(xfs, "xf");
  /** A node in one of the lists: the same one if it is there, else put last. → its number. */
  const listed = (box, is, n) => { let b = kid(st, box); if (!b) b = place(st, el(box, { count: 0 }), STYLES); const l = kidsOf(b, is), s = write(n), i = l.findIndex((x) => write(x) === s); if (i >= 0) return i; b.kids.push(n); b.self = false; set(b, "count", l.length + 1); return l.length; };
  const side = (is, x) => (x ? el(is, { style: x.style }, [el("color", { rgb: rgb(x.color) })]) : el(is));
  function derive(from, how) {
    const key = from + JSON.stringify(how); if (done.has(key)) return done.get(key); const base = all[from] || all[0]; if (!base) throw cant(ODD); const x = copy(base);
    if (how.font) {
      const f = copy(kidsOf(kid(st, "fonts"), "font")[Number(get(base, "fontId")) || 0] || el("font")); const put = (is, attrs) => { const o = kid(f, is); if (o) drop(f, o); if (attrs) place(f, el(is, attrs), FONT); };
      for (const k of ["b", "i", "u"]) if (how.font[k] !== undefined) put(k, how.font[k] ? {} : null); if (how.font.sz) put("sz", { val: how.font.sz }); if (how.font.color) put("color", { rgb: rgb(how.font.color) }); if (how.font.name) { put("name", { val: how.font.name }); put("scheme", null); put("family", null); put("charset", null); }
      set(x, "fontId", listed("fonts", "font", f)); set(x, "applyFont", 1);
    }
    if (how.fill !== undefined) { set(x, "fillId", how.fill ? listed("fills", "fill", el("fill", {}, [el("patternFill", { patternType: "solid" }, [el("fgColor", { rgb: rgb(how.fill) }), el("bgColor", { indexed: 64 })])])) : 0); set(x, "applyFill", 1); }
    if (how.border) { const b = copy(kidsOf(kid(st, "borders"), "border")[Number(get(base, "borderId")) || 0] || el("border")); for (const is of ["left", "right", "top", "bottom"]) { if (how.border[is] === undefined) continue; const o = kid(b, is), n = side(is, how.border[is]); if (o) b.kids[b.kids.indexOf(o)] = n; else place(b, n, ["start", "end", "left", "right", "top", "bottom", "diagonal", "vertical", "horizontal"]); } set(x, "borderId", listed("borders", "border", b)); set(x, "applyBorder", 1); }
    if (how.number !== undefined) { let id = KNOWN[how.number]; if (id === undefined) { const l = kidsOf(kid(st, "numFmts"), "numFmt"), o = l.find((n) => get(n, "formatCode") === how.number); if (o) id = Number(get(o, "numFmtId")); else { id = Math.max(163, ...l.map((n) => Number(get(n, "numFmtId")) || 0)) + 1; let b = kid(st, "numFmts"); if (!b) b = place(st, el("numFmts", { count: 0 }), STYLES); b.kids.push(el("numFmt", { numFmtId: id, formatCode: how.number })); b.self = false; set(b, "count", l.length + 1); } } set(x, "numFmtId", id); set(x, "applyNumberFormat", 1); }
    if (how.align) { let a = kid(x, "alignment"); if (!a) { a = el("alignment"); x.kids.unshift(a); x.self = false; } for (const [k, v] of Object.entries(how.align)) set(a, k, v); set(x, "applyAlignment", 1); }
    const s = write(x), i = all.findIndex((n) => write(n) === s), n = i >= 0 ? i : all.push(x) - 1; if (i < 0) { xfs.kids.push(x); set(xfs, "count", all.length); } done.set(key, n); return n;
  }
  /** A look for a colour rule. */
  const rule = ({ fill, color, bold }) => { const k = []; if (color || bold) k.push(el("font", {}, [...(bold ? [el("b")] : []), ...(color ? [el("color", { rgb: rgb(color) })] : [])])); if (fill) k.push(el("fill", {}, [el("patternFill", {}, [el("bgColor", { rgb: rgb(fill) })])])); let b = kid(st, "dxfs"); if (!b) b = place(st, el("dxfs", { count: 0 }), STYLES); b.kids.push(el("dxf", {}, k)); b.self = false; const n = kidsOf(b, "dxf").length; set(b, "count", n); return n - 1; };
  /** Whether a look takes everything as words ("@"). */
  const words = (n) => { const id = Number(get(all[n] || el("x"), "numFmtId")) || 0, own = kidsOf(kid(st, "numFmts"), "numFmt").find((x) => Number(get(x, "numFmtId")) === id); return own ? get(own, "formatCode") === "@" : id === 49; };
  return { derive, rule, words, put: () => e.put(r.to, write(t)) };
}
/** A range as a tool is given it. */
export function area(text, max = 0, what = "\"range\"") { const r = rangeOf(text); if (!r) throw new Say("Not done: " + what + " is like A1:D20."); const n = (r.r2 - r.r1 + 1) * (r.c2 - r.c1 + 1); if (max && n > max) throw new Say("Not done: that is " + n.toLocaleString("en-US") + " cells, at most " + max.toLocaleString("en-US") + " at once."); return r; }
/** The look a cell has that isn't written yet: its row's, or its column's. */
export function lookAt(s, row, c) { const own = row && /\bcustomFormat="(?:1|true)"/.test(row.head) ? attr(row.head, "s") : ""; if (own) return Number(own); const k = kidsOf(kid(s.ws, "cols"), "col").find((x) => Number(get(x, "min")) <= c && Number(get(x, "max")) >= c); return k ? Number(get(k, "style")) || 0 : 0; }

/** The looks of a range. `how`: { font, fill, number, align, lines: { where: "all" | "outline" | "top" | "bottom" | "none", style, color } }. */
export async function formatCells(bytes, { sheet: which = "", range, how }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which), st = await stylesOf(e), r = range, L = how.lines;
  const sides = (n, c) => { if (!L) return undefined; const x = L.where === "none" ? null : { style: L.style, color: L.color }; if (L.where === "all" || L.where === "none") return { left: x, right: x, top: x, bottom: x }; const b = {}; if (n === r.r1 && L.where !== "bottom") b.top = x; if (n === r.r2 && L.where !== "top") b.bottom = x; if (L.where === "outline") { if (c === r.c1) b.left = x; if (c === r.c2) b.right = x; } return Object.keys(b).length ? b : undefined; };
  for (let n = r.r1; n <= r.r2; n++) {
    const row = s.row(n, true); for (let c = r.c1; c <= r.c2; c++) { const had = cellAt(row, c, false), x = had || cellAt(row, c); cellsIn(row); const border = sides(n, c), from = had ? Number(cellAttr(x, "s")) || 0 : lookAt(s, row, c); setCellAttr(x, "s", st.derive(from, { font: how.font, fill: how.fill, number: how.number, align: how.align, ...(border ? { border } : {}) })); }
    // (A row's height that Excel worked out itself is worked out again.)
    if ((how.font && how.font.sz) || (how.align && how.align.wrapText !== undefined)) if (!/\bcustomHeight="(?:1|true)"/.test(row.head)) row.head = row.head.replace(/\s(?:ht|x14ac:dyDescent)="[^"]*"/g, "");
  }
  s.put(); st.put(); return { bytes: await e.save(), sheet: sheet.name };
}

// ── WIDTHS, HEIGHTS, MERGED, FROZEN ──
/** Columns c1 to c2 get these attributes; those beside them keep theirs. */
export function setCols(s, c1, c2, attrs) {
  let box = kid(s.ws, "cols"); if (!box) box = s.place(el("cols")); const out = []; let at = c1; const mine = (a, b, from) => { const n = from ? copy(from) : el("col"); n.head = n.head.replace(/(?:^|\s)(?:min|max)="[^"]*"/g, ""); n.head = " min=\"" + a + "\" max=\"" + b + "\"" + (n.head && !/^\s/.test(n.head) ? " " : "") + n.head; return n; };
  for (const k of kidsOf(box, "col")) { const a = Number(get(k, "min")), b = Number(get(k, "max")); if (b < c1 || a > c2) { out.push([a, k]); continue; } if (a < c1) out.push([a, mine(a, c1 - 1, k)]); const x = Math.max(a, c1), y = Math.min(b, c2); if (at < x) out.push([at, Object.entries(attrs).reduce((n, [q, v]) => set(n, q, v), mine(at, x - 1))]); out.push([x, Object.entries(attrs).reduce((n, [q, v]) => set(n, q, v), mine(x, y, k))]); at = y + 1; if (b > c2) out.push([c2 + 1, mine(c2 + 1, b, k)]); }
  if (at <= c2) out.push([at, Object.entries(attrs).reduce((n, [q, v]) => set(n, q, v), mine(at, c2))]); box.kids = out.sort((x, y) => x[0] - y[0]).map((x) => x[1]); box.self = false;
}
/** `cols`/`rows`: [from, to]; `width` in characters, `height` in points, or `fit`. `textOf(x, row)`: what a cell shows. */
export async function setSizes(bytes, { sheet: which = "", cols = null, rows = null, width = null, height = null, fit = false }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which);
  if (cols) {
    if (!fit) setCols(s, cols[0], cols[1], { width: Math.round((width + 0.7109375) * 1e6) / 1e6, customWidth: 1, bestFit: null });
    else { const long = new Map(), skip = mergedOf(s).map((m) => m.range); for (const { r, c, v } of await shown(e, sheet)) if (c >= cols[0] && c <= cols[1] && !skip.some((m) => m.c1 !== m.c2 && within({ c1: c, c2: c, r1: r, r2: r }, m))) long.set(c, Math.max(long.get(c) || 0, ...String(v).split("\n").map((x) => x.length))); for (const [c, n] of long) setCols(s, c, c, { width: Math.min(80, Math.max(6, n * 1.1 + 2)) , customWidth: 1, bestFit: 1 }); if (!long.size) throw new Say("Not done: those columns are empty."); }
  }
  if (rows) { if (rows[1] - rows[0] >= 5000) throw new Say("Not done: at most 5,000 rows at once."); for (let n = rows[0]; n <= rows[1]; n++) { const row = s.row(n, !fit); if (!row) continue; cellsIn(row); row.head = row.head.replace(/\s(?:ht|customHeight|x14ac:dyDescent)="[^"]*"/g, "") + (fit ? "" : " ht=\"" + height + "\" customHeight=\"1\""); } }
  s.put(); return { bytes: await e.save(), sheet: sheet.name };
}
export async function mergeCells(bytes, { sheet: which = "", range: r, split = false }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which), old = mergedOf(s).filter((m) => meets(m.range, r)); let n = 0;
  if (split) { if (!old.length) throw new Say("Not done: no cells there are merged."); for (const m of old) { prune(s.ws, m.node); n++; } }
  else {
    if (r.c1 === r.c2 && r.r1 === r.r2) throw new Say("Not done: that is one cell."); if (old.length) throw new Say("Not done: some cells there are merged already (" + rangeName(old[0].range) + "). Split them first."); const t = (await tablesOf(e, sheet)).find((x) => meets(x.range, r)); if (t) throw new Say("Not done: cells of a table (“" + t.name + "”) can’t be merged.");
    for (let k = r.r1; k <= r.r2; k++) { const row = s.row(k); for (const x of row ? cellsIn(row, false) : []) if (x.c >= r.c1 && x.c <= r.c2 && full(x) && !(x.c === r.c1 && k === r.r1)) throw lose(colName(x.c) + k); }
    let box = kid(s.ws, "mergeCells"); if (!box) box = s.place(el("mergeCells")); box.kids.push(el("mergeCell", { ref: rangeName(r) })); box.self = false; n = 1;
  }
  const box = kid(s.ws, "mergeCells"); if (box) set(box, "count", kidsOf(box, "mergeCell").length); s.put(); return { bytes: await e.save(), sheet: sheet.name, n };
}
export const lose = (at) => new Say("Not done: " + at + " has something too, and merged cells keep only what is in the first. Put it there first, or empty " + at + ".");
/** The first rows and columns stay in sight. 0 and 0: none. */
export async function freeze(bytes, { sheet: which = "", rows = 0, cols = 0 }) {
  const e = await edit(bytes), { w, put, s, sheet } = await pick(e, which, { locked: true }); if (!kid(w, "bookViews")) { place(w, el("bookViews", {}, [el("workbookView")]), BOOK_ORDER); put(); }
  let views = kid(s.ws, "sheetViews"); if (!views) views = s.place(el("sheetViews")); let v = kidsOf(views, "sheetView")[0]; if (!v) { v = el("sheetView", { workbookViewId: 0 }); views.kids.push(v); views.self = false; }
  for (const is of ["pane", "selection"]) for (const x of kidsOf(v, is)) drop(v, x); for (const k of ["topLeftCell"]) set(v, k, null); if (get(v, "view") === "pageLayout") set(v, "view", null);
  if (rows || cols) { const pane = rows && cols ? "bottomRight" : rows ? "bottomLeft" : "topRight"; v.kids.unshift(el("pane", { xSplit: cols || null, ySplit: rows || null, topLeftCell: colName(cols + 1) + (rows + 1), activePane: pane, state: "frozen" }), ...(rows && cols ? [el("selection", { pane: "topRight" }), el("selection", { pane: "bottomLeft" })] : []), el("selection", { pane })); v.self = false; }
  s.put(); return { bytes: await e.save(), sheet: sheet.name };
}

// ── COLOUR RULES, LISTS AND LIMITS ──
const quote = (s) => { if (String(s).length > 255) throw new Say("Not done: words in a rule have at most 255 characters."); return "\"" + String(s).replace(/"/g, "\"\"") + "\""; };
/** A value in a rule: a number, a day, words, or a formula after "=". `sheets`: the names of the workbook's sheets. */
export function inRule(v, day0, sheets = null) { if (typeof v === "number") return String(v); const s = String(v); if (s.length > 1 && s[0] === "=") return formulaIn(s.slice(1), { sheets, rule: true }).f; if (/^(?:true|false)$/i.test(s)) return s.toUpperCase(); if (/^-?\d+(?:\.\d+)?$/.test(s)) return s; const d = dayNumber(s, day0); return d === null ? quote(s) : String(d); }
export async function addRule(bytes, { sheet: which = "", range: r, when, value, value2, count, fill, color, bold, scale }) {
  const e = await edit(bytes), { s, sheet, all } = await pick(e, which), st = await stylesOf(e), day0 = e.book.day0, sheets = all.map((x) => x.name), first = colName(r.c1) + r.r1, need = (v) => { if (v === undefined || v === null || v === "") throw new Say("Not done: say the value too."); return inRule(v, day0, sheets); }; let rule;
  const dxf = when === "scale" ? null : st.rule({ fill, color, bold }), x = (type, more = {}, kids = []) => el("cfRule", { type, dxfId: dxf, priority: 1, ...more }, kids), f = (t) => setText(el("formula"), t);
  if (when === "over" || when === "under" || when === "equal") rule = x("cellIs", { operator: { over: "greaterThan", under: "lessThan", equal: "equal" }[when] }, [f(need(value))]);
  else if (when === "between") rule = x("cellIs", { operator: "between" }, [f(need(value)), f(need(value2))]);
  else if (when === "contains") { const t = String(value ?? ""); if (!t) throw new Say("Not done: say the value too."); rule = x("containsText", { operator: "containsText", text: t }, [f("NOT(ISERROR(SEARCH(" + quote(t) + "," + first + ")))")]); }
  else if (when === "top" || when === "bottom") rule = x("top10", { rank: count || 10, bottom: when === "bottom" ? 1 : null });
  else if (when === "duplicates") rule = x("duplicateValues");
  else rule = el("cfRule", { type: "colorScale", priority: 1 }, [el("colorScale", {}, [...scale.map((_, i) => el("cfvo", i === 0 ? { type: "min" } : i === scale.length - 1 ? { type: "max" } : { type: "percentile", val: 50 })), ...scale.map((c) => el("color", { rgb: rgb(c) }))])]);
  // (The newest counts first, as in Excel.)
  for (const o of deep(s.ws, "cfRule")) if (has(o, "priority")) set(o, "priority", Number(get(o, "priority")) + 1); s.place(el("conditionalFormatting", { sqref: rangeName(r) }, [rule])); s.put(); st.put(); return { bytes: await e.save(), sheet: sheet.name };
}
/** Rules or limits taken from a range: where one goes on beside it, only those cells are left out of it. → how many were touched. */
function without(s, r, which) {
  const box = which === "colours" ? kidsOf(s.ws, "conditionalFormatting") : kidsOf(kid(s.ws, "dataValidations"), "dataValidation"), newer = deep(s.ws, which === "colours" ? "conditionalFormatting" : "dataValidation").filter((x) => kid(x, "sqref")); let n = 0;
  for (const p of [...box, ...newer.filter((x) => !box.includes(x))]) {
    const sq = kid(p, "sqref"), was = areas(sq ? textOf(sq) : get(p, "sqref")); if (!was.some((a) => meets(a, r))) continue; const now = was.flatMap((a) => minus(a, r)); n++; if (!now.length) { prune(s.ws, p); continue; }
    const top = (l) => Math.min(...l.map((a) => a.r1)) + "," + Math.min(...l.map((a) => a.c1)); if (top(now) !== top(was) && ["formula", "formula1", "formula2", "f"].some((is) => deep(p, is).some((x) => pieces(textOf(x)).some((y) => y.ref && y.ref.abs.includes(false))))) throw cant("the rule there goes on beside those cells (" + areasText(was) + ") and looks at each cell’s own row. Take it off all of them, or");
    if (sq) setText(sq, areasText(now)); else set(p, "sqref", areasText(now));
  }
  const d = kid(s.ws, "dataValidations"); if (d) set(d, "count", kidsOf(d, "dataValidation").length); return n;
}
export async function deleteRules(bytes, { sheet: which = "", range: r, what }) { const e = await edit(bytes), { s, sheet } = await pick(e, which), n = without(s, r, what); if (!n) throw new Say("Not done: there are no " + (what === "colours" ? "colour rules" : "lists or limits") + " on those cells."); s.put(); return { bytes: await e.save(), sheet: sheet.name, n }; }
/** What a range takes. `kind`: list, whole, number, day, length. */
export async function limitCells(bytes, { sheet: which = "", range: r, kind, options = null, from = "", min = null, max = null, say = "", empty = true }) {
  const e = await edit(bytes), { s, sheet, all } = await pick(e, which), day0 = e.book.day0; let attrs = {}, f1 = "", f2 = null;
  if (kind === "list") {
    if (from) { const p = pieces(from.replace(/^=/, "")).filter((x) => x.s.trim()), ref = p.find((x) => x.ref); if (!ref || p.length > 2 || ref.ref.book || ref.ref.to || (ref.ref.a[0] !== ref.ref.b[0] && ref.ref.a[1] !== ref.ref.b[1])) throw new Say("Not done: \"options_from\" is one column or row of cells, like Lists!A2:A20, or 'My lists'!A2:A20."); if (ref.ref.sheet && !all.some((x) => x.name.toLowerCase() === ref.ref.sheet.toLowerCase())) throw new Say("There is no sheet called “" + ref.ref.sheet + "”."); f1 = (ref.ref.sheet ? sheetText(ref.ref.sheet) + "!" : "") + refText({ ...ref.ref, abs: [true, true, true, true] }); }
    else { const l = (options || []).map((x) => String(x).trim()).filter(Boolean); if (!l.length) throw new Say("Not done: give what can be chosen (\"options\", or \"options_from\")."); if (l.some((x) => x.includes(",")) || l.join(",").length > 255) throw new Say("Not done: a list written into the cells has at most 255 characters and no commas in a choice. Put the choices in cells and name those with \"options_from\"."); f1 = quote(l.join(",")); } attrs = { type: "list" };
  } else {
    if (min === null && max === null) throw new Say("Not done: say from what (\"min\") or up to what (\"max\")."); const v = (x) => { const n = typeof x === "number" ? x : kind === "day" ? dayNumber(String(x), day0) : String(x).trim() ? Number(x) : null; if (n === null || !Number.isFinite(n)) throw new Say("Not done: “" + String(x).slice(0, 40) + "” is no " + (kind === "day" ? "day like 2026-12-28." : "number.")); return n; };
    attrs = { type: { whole: "whole", number: "decimal", day: "date", length: "textLength" }[kind], operator: min !== null && max !== null ? null : min !== null ? "greaterThanOrEqual" : "lessThanOrEqual" }; f1 = String(v(min !== null ? min : max)); if (min !== null && max !== null) { f2 = String(v(max)); if (Number(f1) > Number(f2)) throw new Say("Not done: \"min\" is more than \"max\"."); }
  }
  without(s, r, "limits"); let box = kid(s.ws, "dataValidations"); if (!box) box = s.place(el("dataValidations")); const t = (is, x) => setText(el(is), x);
  box.kids.push(el("dataValidation", { ...attrs, allowBlank: empty ? 1 : null, showInputMessage: 1, showErrorMessage: 1, error: say ? say.slice(0, 255) : null, sqref: rangeName(r) }, [t("formula1", f1), ...(f2 !== null ? [t("formula2", f2)] : [])])); box.self = false; set(box, "count", kidsOf(box, "dataValidation").length); s.put(); return { bytes: await e.save(), sheet: sheet.name };
}
/** A sheet protected without a password, or not any more. */
export async function protect(bytes, { sheet: which = "", on }) {
  const e = await edit(bytes), { s, sheet } = await pick(e, which, { locked: true }), p = kid(s.ws, "sheetProtection"), is = p && /^(?:1|true)$/.test(get(p, "sheet")); if (on === !!is) throw new Say("The sheet “" + sheet.name + "” is " + (on ? "already" : "not") + " protected.");
  if (!on && ["password", "hashValue", "algorithmName"].some((k) => get(p, k))) throw new Say("Not done: “" + sheet.name + "” is protected with a password, and can’t be opened here. Whoever knows it takes it off in Excel (Review, Unprotect Sheet).");
  if (p) drop(s.ws, p); if (on) s.place(el("sheetProtection", { sheet: 1, objects: 1, scenarios: 1 })); s.put(); return { bytes: await e.save(), sheet: sheet.name };
}
