// ROWS AND COLUMNS PUT IN OR TAKEN OUT, IN THE FILE (2027-01-01). Everything behind them moves, and everything that points there has to follow: formulas on every
// sheet, names, colour rules, lists, notes, merged cells, tables, charts, pictures, filters, print areas. Each of them is moved as Excel moves it, or nothing is
// done at all. What would be refused by Excel too, or is not surely right here (a pivot table on the sheet, one formula that fills several cells, a rule that
// looks at the row above), is said. Rows a formula counts on by themselves are not deleted: it would only say #REF!.
import { Say } from "./own-words.mjs";
import { colName, rangeOf, rangeName, unesc as unq, ROWS_MAX, COLS_MAX } from "./ms365-office.mjs";
import { cant, inside } from "./ms365-xlsx.mjs";
import { parse, write, el, kid, kidsOf, nodes, deep, get, set, drop, textOf, setText } from "./ms365-xml.mjs";
import { edit, pick, openSheet, cellsIn, cellAt, cellAttr, setCellAttr, formulaOf, full, settle, mergedOf, tablesOf, areas, areasText, mayName } from "./ms365-book.mjs";
import { everyFormula } from "./ms365-book-sheets.mjs";
import { withRefs, offset, pieces } from "./ms365-formula.mjs";

const same = (a, b) => a.toLowerCase() === b.toLowerCase(), ODD_PARTS = { scenarios: "scenarios", cellWatches: "watched cells", customSheetViews: "views of its own", oleObjects: "an object of another program", controls: "buttons or boxes", smartTags: "smart tags", dataConsolidate: "data put together from other places" };

/** Where things are afterwards. `v`: a row or a column. */
function mover({ at, n, del, max }) {
  const pt = (v) => (!del ? (v >= at ? v + n : v) : v < at ? v : v >= at + n ? v - n : null);
  /** A stretch: what is left of it, or null. One that reaches the sheet's end still does (a single cell there is a place like any other). */
  const span = (a, b) => { const x = del && a >= at && a < at + n ? at : pt(a), y = b === max && a < b ? max : del && b >= at && b < at + n ? at - 1 : pt(b); return x === null || y === null || x > y || x > max ? null : [x, Math.min(y, max)]; };
  return { pt, span };
}
/**
 * `axis`: "rows" or "cols"; `at`: the first one (a number); `n`: how many; `del`: taken out. `check`: nothing is changed, only looked whether a formula would
 * lose what it counts on (for a workbook Microsoft's Excel changes). → { bytes, sheet }
 */
export async function shift(bytes, { sheet: which = "", axis, at, n, del = false, check = false }) {
  const e = await edit(bytes), { w, put, all, sheet, s } = await pick(e, which, { locked: check }), { ws } = s, rows = axis === "rows", k = rows ? 1 : 0, max = rows ? ROWS_MAX : COLS_MAX, { pt, span } = mover({ at, n, del, max }), A = rows ? ["r1", "r2"] : ["c1", "c2"];
  const stop = (why) => { if (!check) throw cant(why); }, lost = (where) => new Say("Not done: " + where + " uses what is there, and would show an error without it. Change that first."), what = (rows ? "row" : "column") + "s";
  if (at + n - 1 > max) throw new Say("Not done: that goes past the end of the sheet.");
  for (const [is, why] of Object.entries(ODD_PARTS)) if (kid(ws, is)) stop("the sheet “" + sheet.name + "” has " + why); const rels = await e.rels(sheet.path);
  if (rels.some((r) => r.type === "pivotTable")) stop("the sheet “" + sheet.name + "” has a pivot table"); if (rels.some((r) => /^(?:tableSingleCells|queryTable|control|oleObject|package)$/.test(r.type))) stop("the sheet “" + sheet.name + "” is filled from another place");
  /** A range moved, or null when it goes. */
  const moved = (r) => { const x = span(r[A[0]], r[A[1]]); return x ? { ...r, [A[0]]: x[0], [A[1]]: x[1] } : null; };
  const list = (l) => l.map(moved).filter(Boolean), cut = (r) => del && r[A[0]] < at + n && r[A[1]] >= at;
  /** A place in a formula moved. `home`: the sheet the formula is on. */
  const mine = (r, home) => (r.to ? (stop("a formula counts over several sheets in a row"), false) : same(r.sheet || home, sheet.name)) && !(r.kind === (rows ? "cols" : "rows")) && !(r.a[k] === 1 && r.b[k] === max);
  const follow = (f, home, where) => withRefs(f, (r) => {
    if (!mine(r, home)) return undefined; const a = Math.min(r.a[k], r.b[k]), b = Math.max(r.a[k], r.b[k]), x = r.one ? [pt(a), pt(a)] : span(a, b); if (!x || x[0] === null) throw lost(where()); if (x[1] > max) throw cant("a formula’s place would go past the end of the sheet");
    if (x[0] === a && x[1] === b) return undefined; const flip = r.a[k] > r.b[k], A1 = [...r.a], B1 = [...r.b]; A1[k] = flip ? x[1] : x[0]; B1[k] = flip ? x[0] : x[1]; return { ...r, a: A1, b: B1 };
  });
  /** A rule's formula is said for the first of its cells, and means the same place seen from each of the others. */
  const rule = (f, home, was, now, where) => withRefs(f, (r) => {
    if (!mine(r, home)) return undefined; const from = Math.min(...was.map((x) => x[A[0]])), to = Math.max(...was.map((x) => x[A[1]])), own = same(home, sheet.name), first = own ? Math.min(...now.map((x) => x[A[0]])) : from, out = [[...r.a], [...r.b]], fixed = [r.abs[k], r.abs[k + 2]];
    if (fixed[0] && fixed[1]) { const x = r.one ? [pt(r.a[k]), pt(r.a[k])] : span(Math.min(r.a[k], r.b[k]), Math.max(r.a[k], r.b[k])); if (!x || x[0] === null) throw lost(where()); out[0][k] = x[0]; out[1][k] = x[1]; return { ...r, a: out[0], b: out[1] }; }
    for (const i of [0, 1]) {
      const v = [r.a, r.b][i][k]; if (fixed[i]) { const x = pt(v); if (x === null) throw lost(where()); out[i][k] = x; continue; } const far = v + (to - from), d = v - from;
      if (Math.max(v, far) < at && (!own || to < at)) continue; if (own && from >= at + (del ? n : 0) && v >= at + (del ? n : 0)) { out[i][k] = pt(v); continue; }
      if (own && d === 0 && was[0][A[0]] === from) { out[i][k] = first; continue; } stop(where() + " looks at other " + what + " than its own");
    } return { ...r, a: out[0], b: out[1] };
  });

  // ── THE CELLS OF EVERY SHEET ──
  const tables = await tablesOf(e, sheet);
  for (const x of all) {
    if (x.chart) continue; const home = x.node === sheet.node ? s : null, xml = home ? "" : await e.text(x.path); if (!home && !mayName(xml, sheet.name)) continue;
    const o = home || (await openSheet(e, x, { locked: true })), groups = new Map(); let touched = false;
    for (const r of o.list()) {
      if (!/<f\b/.test(r.raw ?? "<f")) continue; if (home && del && rows && r.n >= at && r.n < at + n && !/t="shared"/.test(r.raw)) continue;
      for (const c of cellsIn(r, false)) {
        const f = formulaOf(c); if (!f) continue; const t = (/\bt="(\w+)"/.exec(f.head) || [])[1] || "", si = (/\bsi="(\d+)"/.exec(f.head) || [])[1]; let text = unq(f.text), head = f.head;
        if (t === "dataTable") { stop("the sheet “" + x.name + "” has a what-if table"); continue; }
        if (t === "shared") { if (text) groups.set(si, { r: r.n, c: c.c, text }); const g = groups.get(si); if (!g) { stop("the workbook was made in an unusual way"); continue; } text = offset(g.text, r.n - g.r, c.c - g.c); if (text === null) { stop("a formula at " + colName(c.c) + r.n + " of “" + x.name + "” can’t be followed"); continue; } head = head.replace(/\s(?:t|si|ref)="[^"]*"/g, ""); }
        if (home && del && (rows ? r.n : c.c) >= at && (rows ? r.n : c.c) < at + n && t !== "array") continue;
        if (t === "array" && home) { const a = rangeOf((/\bref="([^"]*)"/.exec(f.head) || [])[1]); if (a) { const whole = a[A[0]] === a[A[1]]; if (!whole && (del ? cut(a) && !(a[A[0]] >= at && a[A[1]] < at + n) : at > a[A[0]] && at <= a[A[1]])) stop("one formula fills " + rangeName(a) + ", which would be cut in two"); const b = moved(a); if (!b) continue; head = head.replace(/\bref="[^"]*"/, "ref=\"" + rangeName(b) + "\""); } }
        const now = follow(text, x.name, () => "the sheet “" + x.name + "” (" + colName(c.c) + r.n + ")"); if (now === text && head === f.head) continue;
        r.raw = null; touched = true; c.body = c.body.replace(f.raw, () => "<f" + head.replace(/\s+$/, "") + (now ? ">" + q(now) + "</f>" : "/>"));
      } settle(r);
    }
    if (!home) { if (rest(o, x.name, false) || touched) o.put(); }
  }
  /** What is beside the cells and has formulas or places: rules, lists, small charts in cells. */
  function rest(o, name, own) {
    let c = false; const gone = [];
    for (const p of [...kidsOf(o.ws, "conditionalFormatting"), ...kidsOf(kid(o.ws, "dataValidations"), "dataValidation"), ...withPlace(o.ws)]) {
      const sq = kid(p, "sqref"), was = areas(sq ? textOf(sq) : get(p, "sqref")); if (!was.length) continue; const now = own ? list(was) : was; if (own && !now.length) { gone.push(p); continue; }
      const where = () => (/validation/i.test(p.is) ? "a list or a limit of cells on “" : p.is === "sparkline" ? "a small chart in a cell on “" : "a colour rule on “") + name + "” (" + areasText(was) + ")";
      for (const is of ["formula", "formula1", "formula2", "f"]) for (const x of deep(p, is)) { if (nodes(x).length) continue; const v = textOf(x), t = p.is === "sparkline" ? follow(v, name, where) : rule(v, name, was, now, where); if (t !== v) { setText(x, t); c = true; } }
      if (own && areasText(now) !== areasText(was)) { if (sq) setText(sq, areasText(now)); else set(p, "sqref", areasText(now)); c = true; }
    }
    for (const g of deep(o.ws, "sparklineGroup")) for (const x of kidsOf(g, "f")) { const v = textOf(x), t = follow(v, name, () => "small charts in cells"); if (t !== v) { setText(x, t); c = true; } }
    if (gone.length) { c = true; for (const p of gone) prune(o.ws, p); const d = kid(o.ws, "dataValidations"); if (d) set(d, "count", kidsOf(d, "dataValidation").length); } return c;
  }

  // ── THE SHEET ITSELF ──
  for (const m of mergedOf(s)) { const r = m.range, x = moved(r); if (del && r[A[0]] >= at && r[A[0]] < at + n && r[A[1]] >= at + n) stop("the merged cells " + rangeName(r) + " are only partly in them"); if (!x || (x.c1 === x.c2 && x.r1 === x.r2)) prune(ws, m.node); else set(m.node, "ref", rangeName(x)); }
  const mm = kid(ws, "mergeCells"); if (mm) set(mm, "count", kidsOf(mm, "mergeCell").length);
  rest(s, sheet.name, true); const links = [], idOf = (h) => (/:id\s*=\s*"([^"]*)"/.exec(h.head) || [])[1];
  for (const h of kidsOf(kid(ws, "hyperlinks"), "hyperlink")) { const r = rangeOf(get(h, "ref")), x = r && moved(r); if (r && !x) { prune(ws, h); const id = idOf(h); if (id && !kidsOf(kid(ws, "hyperlinks"), "hyperlink").some((y) => idOf(y) === id)) links.push(id); } else if (r) set(h, "ref", rangeName(x)); }
  for (const [box, is] of [["ignoredErrors", "ignoredError"], ["protectedRanges", "protectedRange"]]) for (const p of kidsOf(kid(ws, box), is)) { const now = list(areas(get(p, "sqref"))); if (now.length) set(p, "sqref", areasText(now)); else prune(ws, p); }
  for (const is of ["autoFilter", "sortState"]) { const f = kid(ws, is), r = f && rangeOf(get(f, "ref")); if (!r) continue; filterMoved(f, r); const x = moved(r); if (!x || (del && rows && r.r1 >= at && r.r1 < at + n)) { stop("the filter’s title row is in them"); continue; } set(f, "ref", rangeName(x)); }
  const br = kid(ws, rows ? "rowBreaks" : "colBreaks"); for (const b of kidsOf(br, "brk")) { const v = pt(Number(get(b, "id")) + 1); if (v === null) drop(br, b); else set(b, "id", v - 1); } if (br) { const l = kidsOf(br, "brk").length; set(br, "count", l); set(br, "manualBreakCount", l); if (!l) drop(ws, br); }
  const dim = kid(ws, "dimension"); if (dim) drop(ws, dim);
  function filterMoved(f, r) {
    if (rows) { for (const x of deep(f, "sortCondition")) { const y = rangeOf(get(x, "ref")), z = y && moved(y); if (z) set(x, "ref", rangeName(z)); } return; }
    for (const c of kidsOf(f, "filterColumn")) { const v = r.c1 + Number(get(c, "colId")), x = pt(v), first = span(r.c1, r.c2); if (x === null || !first) { stop("one of the columns is filtered"); continue; } set(c, "colId", x - first[0]); } if (deep(f, "sortCondition").length) { const t = kid(f, "sortState"); if (t) drop(f, t); else if (f.is === "sortState") f.kids = []; }
  }
  // Tables.
  const fill = [];
  for (const t of tables) {
    const r = t.range, x = moved(r), inside = at > r[A[0]] && at <= r[A[1]], i = at - r.c1, cols = kid(t.node, "tableColumns"), lc = kidsOf(cols, "tableColumn"), some = "the table “" + t.name + "”";
    if ((cut(r) || inside) && (deep(t.node, "xmlColumnPr").length || (await e.rels(t.path)).some((y) => y.type === "queryTable"))) stop(some + " is filled from another place");
    if (del && cut(r)) { if (!x) stop(some + " is in them as a whole"); if (rows && ((t.top && r.r1 >= at && r.r1 < at + n) || (t.sum && r.r2 >= at && r.r2 < at + n))) stop("the title or totals row of " + some + " is in them"); if (rows && x && x.r2 - x.r1 + 1 - t.top - t.sum < 1) stop(some + " would have no rows left"); }
    for (const c of lc) for (const is of ["calculatedColumnFormula", "totalsRowFormula"]) { const f = kid(c, is); if (!f) continue; const v = textOf(f); if (pieces(v).some((y) => y.ref && mine(y.ref, sheet.name) && !(y.ref.abs[k] && y.ref.abs[k + 2]))) stop(some + " has a formula that names single cells"); else setText(f, follow(v, sheet.name, () => some)); if (rows && !del && inside && is === "calculatedColumnFormula") for (let j = 0; j < n; j++) fill.push([at + j, r.c1 + lc.indexOf(c), textOf(f)]); }
    if (!rows && !del && inside) { const have = new Set(lc.map((c) => get(c, "name").toLowerCase())), made = []; let id = Math.max(0, ...lc.map((c) => Number(get(c, "id")) || 0)), no = 1; for (let j = 0; j < n; j++) { while (have.has("column" + no)) no++; have.add("column" + no); made.push(el("tableColumn", { id: ++id, name: "Column" + no })); if (t.top) fill.push([r.r1, at + j, "Column" + no, true]); } cols.kids.splice(cols.kids.indexOf(lc[i]), 0, ...made); }
    if (!rows && del && cut(r) && x) { const out = lc.filter((c, j) => r.c1 + j >= at && r.c1 + j < at + n), low = out.map((c) => get(c, "name").toLowerCase().replace(/(['[\]#])/g, "'$1")); for (const c of out) drop(cols, c); await everyFormula(e, w, all, (f, a) => { if ((a.sheet === sheet.name || new RegExp(t.name.replace(/[.\\]/g, "\\$&"), "i").test(f)) && pieces(f).some((y) => y.s[0] === "[" && low.some((z) => y.s.toLowerCase().includes("[" + z + "]")))) throw lost((a.sheet ? "the sheet “" + a.sheet + "” (" + a.where() + ")" : a.where())); }); }
    if (x) { set(t.node, "ref", rangeName(x)); set(cols, "count", kidsOf(cols, "tableColumn").length); for (const is of ["autoFilter", "sortState"]) { const f = kid(t.node, is), y = f && rangeOf(get(f, "ref")); if (!y) continue; filterMoved(f, y); const z = is === "autoFilter" ? { ...x, r2: x.r2 - (t.sum ? 1 : 0) } : moved(y); if (z) set(f, "ref", rangeName(z)); else drop(t.node, f); } t.put(); }
  }
  // The rows, and the widths of the columns.
  const l = s.list(), look = (c) => (cellAttr(c, "s") ? { c: c.c, head: " s=\"" + cellAttr(c, "s") + "\"", body: "" } : null);
  if (rows) {
    if (!del && l.some((r) => r.n + n > max && cellsIn(r, false).some(full))) throw new Say("Not done: there is something in the last rows of the sheet, which would fall off."); if (!del) while (l.length && l[l.length - 1].n + n > max) l.pop();
    const from = !del && s.row(tables.some((t) => t.top && t.range.r1 === at - 1 && t.range.r2 >= at) ? at : at - 1), looks = from ? cellsIn(from, false).map(look).filter(Boolean) : [], own = from ? (/\ss="\d+"/.exec(" " + from.head) || [""])[0] + (/\scustomFormat="[^"]*"/.exec(" " + from.head) || [""])[0] : "";
    s.rows = l.filter((r) => pt(r.n) !== null); for (const r of s.rows) { const m = pt(r.n); if (m === r.n) continue; r.n = m; r.raw = null; r.head = r.head.replace(/(^|\s)r="\d+"/, "$1r=\"" + m + "\""); if (!r.cells) r.body = r.body.replace(/(<c\b[^>]*?\sr="[A-Z]+)\d+"/g, "$1" + m + "\""); }
    if (!del && (looks.length || own)) { const i = s.rows.findIndex((r) => r.n >= at + n), made = Array.from({ length: n }, (_, j) => ({ n: at + j, head: " r=\"" + (at + j) + "\"" + own, body: "", raw: null, cells: looks.map((c) => ({ ...c })) })); s.rows.splice(i < 0 ? s.rows.length : i, 0, ...made); }
  } else {
    for (const r of l) { const cells = cellsIn(r, false); if (!cells.length || cells[cells.length - 1].c < (del ? at : at - 1)) continue; const left = !del && cells.find((c) => c.c === at - 1), out = []; for (const c of cells) { const m = pt(c.c); if (m === null) continue; if (m > max) { if (full(c)) throw new Say("Not done: there is something in the last columns of the sheet, which would fall off."); continue; } out.push(m === c.c ? c : { ...c, c: m }); } const st = left && look(left); if (st) out.splice(out.findIndex((c) => c.c >= at + n) < 0 ? out.length : out.findIndex((c) => c.c >= at + n), 0, ...Array.from({ length: n }, (_, j) => ({ ...st, c: at + j }))); r.cells = out; r.raw = null; settle(r); }
    const cols = kid(ws, "cols"); for (const c of kidsOf(cols, "col")) { const a = Number(get(c, "min")), b = Number(get(c, "max")); let x = span(a, b); if (!x) { drop(cols, c); continue; } if (!del && b === at - 1) x = [a, Math.min(max, b + n)]; set(c, "min", x[0]); set(c, "max", x[1]); } if (cols && !kidsOf(cols, "col").length) drop(ws, cols);
  }
  for (const [r, c, v, words] of fill) { const x = cellAt(s.row(r, true), c); const i = inside(words ? v : { f: v }); setCellAttr(x, "t", i.t); x.body = i.body; }
  s.put();
  // ── NOTES, PICTURES, CHARTS, NAMES ──
  for (const r of rels) {
    if (r.out || !e.has(r.to)) continue;
    if (r.type === "comments" || r.type === "threadedComment") { const t = parse(await e.text(r.to)); for (const box of [kid(kid(t, "comments"), "commentList"), kid(t, "ThreadedComments")]) for (const c of box ? nodes(box) : []) { const p = rangeOf(get(c, "ref")), x = p && moved(p); if (p && !x && !del) throw new Say("Not done: there is a note in the last " + what + " of the sheet, which would fall off."); if (!x) drop(box, c); else set(c, "ref", rangeName(x)); } e.put(r.to, write(t)); }
    if (r.type === "vmlDrawing" && kid(ws, "legacyDrawing") && /(?::id)\s*=\s*"([^"]*)"/.exec(kid(ws, "legacyDrawing").head)?.[1] === r.id) {
      const x = await e.text(r.to); e.put(r.to, x.replace(SHAPE, (sh) => { if (!/ObjectType="Note"/.test(sh)) { stop("the sheet “" + sheet.name + "” has buttons or boxes"); return sh; } const tag = rows ? "Row" : "Column", m = noteAt(sh, tag); if (!m) return sh; const v = pt(m.n + 1); if (v === null) return ""; const by = v - 1 - m.n; return !by ? sh : sh.replace(m.all, () => m.open + (v - 1) + m.end).replace(/(<(?:\w+:)?Anchor>)([^<]*)(<\/(?:\w+:)?Anchor>)/, (_, a, b, c) => { const p = b.split(",").map((y) => Number(y)); if (p.length === 8) { p[rows ? 2 : 0] += by; p[rows ? 6 : 4] += by; } return a + p.join(", ") + c; }); }));
    }
    if (r.type === "drawing") {
      const t = parse(await e.text(r.to)), box = nodes(t)[0]; let c = false;
      for (const a of box ? nodes(box) : []) { const from = kid(a, "from"), to = kid(a, "to"), is = rows ? "row" : "col", f = from && kid(from, is); if (!f || get(a, "editAs") === "absolute") continue; const v = Number(textOf(f)), x = pt(v + 1) ?? at, by = x - 1 - v, end = to && kid(to, is), z = end ? Number(textOf(end)) : 0; if (by) setText(f, x - 1);
        // (One that lies over the new rows grows with them, unless it only moves; taken out under it, it keeps its size.)
        if (end) { const y = by || del || get(a, "editAs") === "oneCell" ? z + by : pt(z + 1) - 1; if (y !== z) setText(end, Math.min(max - 1, y)); if (y !== z || by) c = true; } else if (by) c = true; }
      if (c) e.put(r.to, write(t));
    }
  }
  const dead = []; await everyFormula(e, w, all, (f, a) => {
    if (a.kind === "name") { if (!/^_xlnm\./.test(a.name) && pieces(f).some((p) => p.ref && !p.ref.book && mine(p.ref, a.sheet) && !(p.ref.abs[k] && p.ref.abs[k + 2]))) { stop("the name “" + a.name + "” has no fixed place"); return undefined; } if (/^_xlnm\./.test(a.name)) try { return follow(f, a.sheet, a.where); } catch (x) { if (!(x instanceof Say) || check) throw x; dead.push(a.node); return undefined; } }
    if (a.kind === "pivot" && !rows) { const p = pieces(f).find((y) => y.ref); if (p && mine(p.ref, "") && p.ref.b[0] >= at && p.ref.a[0] < at + (del ? n : 0)) stop("a pivot table is made from those columns"); }
    return follow(f, a.sheet, a.where);
  }, { outside: true });
  const d = kid(w, "definedNames"); for (const x of dead) drop(d, x); if (d && !kidsOf(d, "definedName").length) drop(w, d); if (check) return { sheet: sheet.name };
  for (const id of links) await e.unlink(sheet.path, id); put(); e.chain = true; e.values = true; return { bytes: await e.save(), sheet: sheet.name };
}
const q = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A note's box in its old kind of drawing (what stands before the colon, each program chooses itself), and the row or column it says it is on. */
export const SHAPE = /<(\w+:)?shape\b[\s\S]*?<\/\1shape>/g;
export function noteAt(sh, tag) { const m = new RegExp("(<(?:\\w+:)?" + tag + ">\\s*)(\\d+)(\\s*</(?:\\w+:)?" + tag + ">)").exec(sh); return m && { all: m[0], open: m[1], n: Number(m[2]), end: m[3] }; }
/** Newer things of a sheet say their place as a child: <xm:sqref>. */
function withPlace(n, out = []) { for (const x of nodes(n)) { if (x.is === "sheetData") continue; if (kid(x, "sqref")) out.push(x); else withPlace(x, out); } return out; }
/** A node taken out, with what held only it. */
export function prune(root, n) { const way = []; const find = (x) => { for (const y of nodes(x)) { if (y === n || find(y)) { way.push([x, y]); return true; } } return false; }; if (!find(root)) return; for (const [up, x] of way) { drop(up, x); if (up === root || (nodes(up).length && !(up.is === "sparklineGroup" && !kid(up, "sparklines")) && !(up.is === "cfRule"))) break; } }
