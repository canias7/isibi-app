// A FORMULA AS IT IS WRITTEN BY HAND, MADE INTO WHAT AN .XLSX KEEPS (2027-01-01). Excel does this when somebody types one; here nobody does, and a formula put in
// the file as it was typed shows #NAME? or makes Excel call the whole workbook damaged. So: one that isn't whole (a bracket missing, ; between its parts, a
// sheet or a column that isn't there) is not written, and it is said why; newer functions get the name the file has for them (XLOOKUP is _xlfn.XLOOKUP there);
// [@Price] becomes the table's own way to say it; and one that gives several cells is marked as such, or only its first result would show.
// Microsoft's names for newer functions: https://support.microsoft.com/office/issue-an-xlfn-prefix-is-displayed-in-front-of-a-formula-882f1ef7-68fb-4fcd-8d54-9fbb77fd5025
import { Say } from "./own-words.mjs";
import { pieces, refText, sheetText } from "./ms365-formula.mjs";

const NEWER = new Set(("ACOT ACOTH AGGREGATE ANCHORARRAY ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR BYCOL BYROW CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST CHOOSECOLS CHOOSEROWS COMBINA CONCAT CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DETECTLANGUAGE DROP ENCODEURL ERF.PRECISE ERFC.PRECISE EXPAND EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FIELDVALUE FILTER FILTERXML FLOOR.MATH FLOOR.PRECISE FORECAST.ETS FORECAST.ETS.CONFINT FORECAST.ETS.SEASONALITY FORECAST.ETS.STAT FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS GROUPBY HSTACK HYPGEOM.DIST IFNA IFS IMAGE IMCOSH IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ISFORMULA ISOMITTED ISOWEEKNUM LAMBDA LET LOGNORM.DIST LOGNORM.INV MAKEARRAY MAP MAXIFS MINIFS MODE.MULT MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC PERCENTOF PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI PIVOTBY POISSON.DIST QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ REDUCE REGEXEXTRACT REGEXREPLACE REGEXTEST RRI SCAN SEC SECH SEQUENCE SHEET SHEETS SINGLE SKEW.P SORT SORTBY STDEV.P STDEV.S STOCKHISTORY SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW TRANSLATE TRIMRANGE UNICHAR UNICODE UNIQUE VALUETOTEXT VAR.P VAR.S VSTACK WEBSERVICE WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR Z.TEST").split(" ")), WS = new Set(["FILTER", "SORT"]);
/** They give several cells by themselves. */
const SEVERAL = new Set(("ANCHORARRAY BYCOL BYROW CHOOSECOLS CHOOSEROWS DROP EXPAND FILTER FREQUENCY GROUPBY GROWTH HSTACK LINEST LOGEST MAKEARRAY MAP MINVERSE MMULT MODE.MULT MUNIT PIVOTBY RANDARRAY REDUCE SCAN SEQUENCE SORT SORTBY STOCKHISTORY TAKE TEXTSPLIT TOCOL TOROW TRANSPOSE TREND TRIMRANGE UNIQUE VSTACK WRAPCOLS WRAPROWS XLOOKUP").split(" "));
/** They take one value: given several cells, they answer for each. */
const EACH = new Set(("ABS CEILING CHAR CHOOSE CLEAN CODE CONCATENATE DATE DATEVALUE DAY EOMONTH EDATE EVEN EXACT EXP FIND FIXED FLOOR HOUR IF IFERROR IFNA IFS INT ISBLANK ISERR ISERROR ISEVEN ISFORMULA ISLOGICAL ISNA ISNONTEXT ISNUMBER ISODD ISTEXT LEFT LEN LN LOG LOG10 LOWER MID MINUTE MOD MONTH MROUND NOT NUMBERVALUE ODD POWER PROPER QUOTIENT REPLACE REPT RIGHT ROUND ROUNDDOWN ROUNDUP SEARCH SECOND SIGN SQRT SUBSTITUTE SWITCH TEXT TEXTAFTER TEXTBEFORE TIME TIMEVALUE TRIM TRUNC UPPER VALUE WEEKDAY WEEKNUM YEAR").split(" ")), DEEP = new Set(["IF", "IFS", "IFERROR", "IFNA", "CHOOSE", "SWITCH"]), OWN = new Set(["SUMPRODUCT", "LOOKUP", "MMULT"]);
const PARTS = ["#All", "#Data", "#Headers", "#Totals", "#This Row"], low = (s) => s.toLowerCase();

/** What stands between a table's [ ]: { f (as the file has it), one (a single cell), cols }. */
function inTable(s) {
  let x = s.slice(1, -1).trim(); const tell = (t) => PARTS.find((p) => low(p) === low(t.trim()));
  if (x[0] === "@") { x = x.slice(1).trim(); x = !x ? "#This Row" : "[#This Row]," + (x[0] === "[" ? x : "[" + x + "]"); }
  const items = [], re = /\[((?:'[\s\S]|[^\]'[])*)\]|([,:])|((?:'[\s\S]|[^\]'[,:])+)/g, whole = !x.includes("[") || !/^\s*\[/.test(x); let out = "";
  if (whole) { const p = tell(x); return { f: "[" + (p || x) + "]", one: p === "#This Row", cols: p || !x ? [] : [plain(x)] }; }
  for (const m of x.matchAll(re)) { if (m[2]) { out += m[2]; continue; } const t = m[1] ?? m[3].trim(); if (!t) continue; const p = tell(t); items.push(p || t); out += "[" + (p || t) + "]"; }
  const cols = items.filter((t) => !PARTS.includes(t)).map(plain); return { f: "[" + out + "]", one: items.some((t) => /^#(?:This Row|Totals|Headers)$/.test(t)) && cols.length === 1, cols };
}
const plain = (t) => t.replace(/'([\s\S])/g, "$1");

/**
 * `f`: the formula, without its =. `sheets`: the names of the workbook's sheets. `tables`: [{ name, cols: [titles] }], all of them; `own`: the name of the one the
 * cell is in. `books`: how many other workbooks it is joined to. `rule`: it is for a colour rule, which takes less. What isn't given isn't held against it. → { f, many }; a Say when it can't be written.
 */
export function formulaIn(f, { sheets = null, tables = null, own = "", books = 0, at = "", rule = false } = {}) {
  const no = (why) => new Say("Not done: the formula =" + (f.length > 120 ? f.slice(0, 120) + "…" : f) + (at ? " for " + at : "") + " isn’t right: " + why + "."); if (f.length > 8000) throw no("it is longer than Excel takes (8,192 characters)");
  // Its pieces without the spaces between them (`gap`: one stood before it). `i`: the piece that comes now.
  const T = []; let gap = false, i = 0, spread = false; for (const p of pieces(f)) if (/^\s+$/.test(p.s)) gap = true; else { T.push({ ...p, gap }); gap = false; }
  if (rule && T.some((t) => t.s[0] === "[" || t.s === "{")) throw no(T.some((t) => t.s === "{") ? "a colour rule can’t have a list in { }" : "a colour rule can’t use a table’s name. Write its cells, like $B$2:$B$9");
  const out = [], inside = [], names = new Set(), put = (s) => out.push(s), is = (s) => !!T[i] && T[i].s === s, take = (s) => is(s) && (put(s), i++, true), said = (t) => "“" + t.s.slice(0, 40) + "”";
  /** Here each of several cells is reckoned with by itself. (SUMPRODUCT does that without being told, but not for an IF in it.) */
  const spot = () => { let deep = false; for (const n of [...inside].reverse()) if (DEEP.has(n)) deep = true; else if (OWN.has(n) && !deep) return; spread = true; };
  const wrong = (t) => (!t ? no(f.trim() ? "something is missing at its end" : "it is empty") : t.s === ";" ? no("its parts are separated by commas, not by ;") : /^["“”„]$/.test(t.s) ? no("words in it stand between two straight \" \"") : t.s === "'" ? no("a sheet’s name in it has to end with '!") : t.s === ")" ? no("there is a ) where something else has to come") : /^[*/^&=<>,:%]$/.test(t.s) ? no("something is missing before " + said(t)) : no(said(t) + " doesn’t belong there"));
  const end = (s) => { if (take(s)) return; throw !T[i] ? no("a closing " + s + " is missing") : /^[;"“”„'#!]$/.test(T[i].s) ? wrong(T[i]) : no("something is missing before " + said(T[i])); };

  /** Things with + - * / … between them. → whether it gives several cells. */
  function sum() {
    let many = false, signs = 0; for (;;) {
      while (take("+") || take("-")) signs++; many = thing() || many; while (take("%")) signs++;
      const s = T[i] && T[i].s, two = T[i + 1] && ((s === "<" && /^[=>]$/.test(T[i + 1].s)) || (s === ">" && T[i + 1].s === "=")); if (!/^[-+*/^&=<>]$/.test(s || "")) break; put(two ? s + T[i + 1].s : s); i += two ? 2 : 1; signs++;
    } if (many && signs) spot(); return many;
  }
  /** One thing: a cell, a number, a function …, and what makes one place of two (A1:INDEX(…), or a space where both meet). */
  function thing() {
    let many = one(); for (let t; (t = T[i]);) {
      if (t.s === ":") { take(":"); one(); many = true; } else if (t.s === "(" && !t.gap && out[out.length - 1] === ")") many = args("") || many; else if (t.gap && (t.of || t.ref || t.word || t.s[0] === "[")) { put(" "); one(); } else break;
    } return many;
  }
  function one() {
    const t = T[i], n = T[i + 1]; if (!t) throw wrong(t); const s = t.s;
    if (t.of) return onSheet(t, n); if (t.ref) { i++; if (is("#")) { i++; put("_xlfn.ANCHORARRAY(" + refText(t.ref) + ")"); return true; } put(refText(t.ref)); return !t.ref.one && (t.ref.kind !== "cells" || t.ref.a[0] !== t.ref.b[0] || t.ref.a[1] !== t.ref.b[1]); }
    if (s === "@") { i++; if (T[i] && (T[i].ref || T[i].of)) { put("_xlfn.SINGLE("); one(); put(")"); return false; } return thing(); }
    if (s === "(") { take("("); let many = sum(); while (take(",")) many = sum() || true; end(")"); return many; }
    if (s === "{") return list(); if (s[0] === "[") { i++; if (/\.xl\w+\]$/i.test(s)) throw no("it looks into another workbook, and only Excel itself can join two"); if (!own) throw no(said(t) + " is a column of a table, and the cell is in none: the table’s name comes first, like Sales" + s.slice(0, 40)); return column(own, s); }
    if (t.word) {
      const name = s.replace(/^_xlfn\.(?:_xlws\.)?|^_xlpm\./i, ""), up = name.toUpperCase(), mine = names.has(low(name));
      if (n && n.s === "(") { i++; if (up === "LET" || up === "LAMBDA") for (const w of params(T, i, up)) names.add(w); put(mine ? "_xlpm." + name : NEWER.has(up) ? "_xlfn." + (WS.has(up) ? "_xlws." : "") + up : s); return args(up); }
      if (n && n.s[0] === "[" && !n.gap) { i += 2; return column(s, n.s); } i++; put(mine ? "_xlpm." + name : /^(?:true|false)$/i.test(s) ? up : s); return false;
    }
    if (/^"./.test(s)) { if (s.slice(1, -1).replace(/""/g, "\"").length > 255) throw no("a text in a formula has at most 255 characters"); i++; put(s); return false; } if (/^(?:#.|[\d.])/.test(s)) { i++; put(s); return false; } throw wrong(t);
  }
  /** What a function is given. */
  function args(fn) {
    take("("); inside.push(fn); let several = false, zero = false; if (!is(")")) for (;;) { if (is(",") || is(")")) zero = true; else { const at0 = out.length, many = sum(); several = several || many; if (out.slice(at0).join("") === "0") zero = true; } if (!take(",")) break; } end(")");
    const each = EACH.has(fn) && several; if (each) spot(); inside.pop(); return each || SEVERAL.has(fn) || (fn === "INDEX" && zero);
  }
  function list() { take("{"); for (;;) { while (take("-") || take("+")); const t = T[i]; if (!t || !(/^(?:"[\s\S]|#.|[\d.])/.test(t.s) || /^(?:true|false)$/i.test(t.s))) throw t ? no("a list in { } takes only numbers and words") : no("a closing } is missing"); i++; put(t.s); if (!take(",") && !take(";")) break; } end("}"); return true; }
  function onSheet(t, n) {
    const o = t.of; i++; if (!n || !(n.ref || n.word || n.s === "#REF!")) throw no("after " + said(t) + " comes a cell, like " + t.s + "A1");
    if (o.book) { const b = /\[(\d+)\]/.exec(t.s); if (!b || Number(b[1]) > books) throw no("it looks into another workbook, and only Excel itself can join two"); put(t.s); }
    else { for (const x of [o.name, o.to]) if (x && sheets && !sheets.some((y) => low(y) === low(x))) throw no("there is no sheet called “" + x + "”. There are: " + sheets.slice(0, 30).map((y) => "“" + y + "”").join(", ") + ". A name with a space is written like 'My sheet'!A1"); put(t.s[0] === "'" ? t.s : o.to ? "'" + t.s.slice(0, -1) + "'!" : sheetText(o.name) + "!"); }
    if (!is("#REF!") && T[i + 1] && T[i + 1].s === "#" && n.ref) { const at0 = out.pop(); i += 2; put("_xlfn.ANCHORARRAY(" + at0 + refText(n.ref) + ")"); return true; } return one();
  }
  function column(name, s) { const t = tables && tables.find((x) => low(x.name) === low(name)), x = inTable(s); if (tables && !t) throw no("there is no table called “" + name + "”" + (tables.length ? ". There are: " + tables.map((y) => "“" + y.name + "”").join(", ") : " in the workbook")); for (const c of t ? x.cols : []) if (!t.cols.some((y) => low(y) === low(c))) throw no("the table “" + t.name + "” has no column “" + c + "”. It has: " + t.cols.slice(0, 40).map((y) => "“" + y + "”").join(", ")); put((t ? t.name : name) + x.f); return !x.one; }

  const many = sum(); if (T[i]) throw T[i].s === ")" ? no("it has a ) too many") : T[i].s === "," ? no("a comma stands outside of the brackets (one and a half is written 1.5)") : /^[;"“”„'#!]$/.test(T[i].s) ? wrong(T[i]) : no("something is missing before " + said(T[i]));
  return { f: out.join(""), many: many || spread };
}
/** The names a LET or a LAMBDA gives: they are words of its own, not names of the workbook. */
function params(P, open, fn) { const args = [[]]; let n = 0; for (let k = open; k < P.length; k++) { const s = P[k].s; if (s === "(" || s === "{") { if (n++) args[args.length - 1].push(P[k]); } else if (s === ")" || s === "}") { if (!--n) break; args[args.length - 1].push(P[k]); } else if (s === "," && n === 1) args.push([]); else if (!/^\s+$/.test(s)) args[args.length - 1].push(P[k]); } return args.slice(0, -1).filter((_, i) => fn === "LAMBDA" || i % 2 === 0).filter((a) => a.length === 1 && a[0].word).map((a) => low(a[0].s.replace(/^_xlpm\./i, ""))); }
/** A formula as Excel shows it: without the names only the file has. */
export const formulaOut = (f) => (f.includes("_xl") ? pieces(f).map((p) => (p.word ? p.s.replace(/^(?:_xlfn\.(?:_xlws\.)?|_xlpm\.)/i, "") : p.s)).join("") : f);
