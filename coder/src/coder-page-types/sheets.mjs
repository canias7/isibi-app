// THE SHEETS TYPE: a grid people fill in, with simple formulas (=A1+B2, =SUM(A1:A9), AVERAGE, MIN, MAX, COUNT, ROUND, ABS;
// + - * / ^ and brackets), kept in the page's database (collection "sheet", document "cells") so every viewer sees the
// same cells, and saved as .csv or .xlsx (the downloads capability; .xlsx with SheetJS from cdnjs, an allowed host).
import { shell, text, num } from "./base.mjs";

export const XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
export const SHEET_MAX = { cols: 26, rows: 500, cells: 5000 };
export const CELL_RE = /^[A-Z][1-9]\d{0,3}$/;

/**
 * THE FORMULA ENGINE (one function, so the page runs the very same code the tests do): `cells` { A1: "text" | "=formula" }
 * → { A1: value } where a value is a number, a string, or an error string ("#REF!", "#DIV/0!", "#CYCLE!", "#NAME?",
 * "#ERROR!").
 */
export function evalSheet(cells) {
  var out = {}, busy = {};
  var colN = function (c) { return c.charCodeAt(0) - 64; };
  var name = function (c, r) { return String.fromCharCode(64 + c) + r; };
  function isErr(v) { return typeof v === "string" && /^#[A-Z/0!?]+[!?]?$/.test(v); }
  function val(ref) {
    if (Object.prototype.hasOwnProperty.call(out, ref)) return out[ref];
    if (busy[ref]) return "#CYCLE!";
    var raw = cells[ref];
    if (raw === undefined || raw === null || raw === "") return null;
    raw = String(raw);
    var v;
    if (raw.charAt(0) === "=") { busy[ref] = true; v = formula(raw.slice(1)); busy[ref] = false; }
    else if (/^\s*-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(raw)) v = Number(raw);
    else v = raw;
    out[ref] = v;
    return v;
  }
  function formula(src) {
    var toks = [], i = 0, m;
    var re = /\s*(?:(\$?[A-Za-z]\$?\d+(?::\$?[A-Za-z]\$?\d+)?)(?![\w(])|([A-Za-z]+)\s*\(|(\d+\.?\d*|\.\d+)|("(?:[^"]|"")*")|([-+*/^(),&]))/y;
    while (i < src.length) {
      if (!src.slice(i).trim()) break;
      re.lastIndex = i; m = re.exec(src);
      if (!m) return "#ERROR!";
      i = re.lastIndex;
      if (m[1]) toks.push({ t: "ref", v: m[1].replace(/\$/g, "").toUpperCase() });
      else if (m[2]) toks.push({ t: "fn", v: m[2].toUpperCase() });
      else if (m[3]) toks.push({ t: "num", v: Number(m[3]) });
      else if (m[4]) toks.push({ t: "str", v: m[4].slice(1, -1).replace(/""/g, '"') });
      else toks.push({ t: "op", v: m[5] });
    }
    var p = 0;
    function peek() { return toks[p]; }
    function take(v) { var k = toks[p]; if (k && k.t === "op" && k.v === v) { p++; return true; } return false; }
    function range(a, b) {
      var c1 = colN(a[0]), r1 = +a.slice(1), c2 = colN(b[0]), r2 = +b.slice(1), list = [];
      if (Math.abs(c2 - c1) * Math.abs(r2 - r1) > 100000) return "#REF!";
      for (var c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) for (var r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) list.push(val(name(c, r)));
      return list;
    }
    function numOf(v) { if (isErr(v)) throw v; if (v === null || v === "") return 0; if (typeof v === "number") return v; var n = Number(v); if (isNaN(n)) throw "#VALUE!"; return n; }
    function primary() {
      var k = toks[p++];
      if (!k) throw "#ERROR!";
      if (k.t === "num" || k.t === "str") return k.v;
      if (k.t === "ref") { if (k.v.indexOf(":") >= 0) { var ab = k.v.split(":"); return range(ab[0], ab[1]); } var v = val(k.v); if (isErr(v)) throw v; return v === null ? 0 : v; }
      if (k.t === "op" && k.v === "(") { var e = expr(); if (!take(")")) throw "#ERROR!"; return e; }
      if (k.t === "op" && k.v === "-") return -numOf(power());
      if (k.t === "op" && k.v === "+") return numOf(power());
      if (k.t === "fn") {
        var args = [];
        if (!take(")")) { do args.push(expr()); while (take(",")); if (!take(")")) throw "#ERROR!"; }
        var flat = [];
        args.forEach(function (a) { if (Array.isArray(a)) a.forEach(function (x) { if (isErr(x)) throw x; if (typeof x === "number") flat.push(x); }); else flat.push(numOf(a)); });
        switch (k.v) {
          case "SUM": return flat.reduce(function (s, x) { return s + x; }, 0);
          case "AVERAGE": case "AVG": if (!flat.length) throw "#DIV/0!"; return flat.reduce(function (s, x) { return s + x; }, 0) / flat.length;
          case "MIN": return flat.length ? Math.min.apply(null, flat) : 0;
          case "MAX": return flat.length ? Math.max.apply(null, flat) : 0;
          case "COUNT": return flat.length;
          case "ROUND": { var f = Math.pow(10, flat[1] || 0); return Math.round(flat[0] * f) / f; }
          case "ABS": return Math.abs(flat[0] || 0);
          default: throw "#NAME?";
        }
      }
      throw "#ERROR!";
    }
    function power() { var a = primary(); while (take("^")) a = Math.pow(numOf(a), numOf(primary())); return a; }
    function term() { var a = power(); for (;;) { if (take("*")) a = numOf(a) * numOf(power()); else if (take("/")) { var b = numOf(power()); if (b === 0) throw "#DIV/0!"; a = numOf(a) / b; } else return a; } }
    function sum() { var a = term(); for (;;) { if (take("+")) a = numOf(a) + numOf(term()); else if (take("-")) a = numOf(a) - numOf(term()); else return a; } }
    function expr() { var a = sum(); while (take("&")) a = String(Array.isArray(a) ? "" : a) + String(sum()); return a; }
    try {
      var r = expr();
      if (p < toks.length) return "#ERROR!";
      if (Array.isArray(r)) return "#VALUE!";
      if (typeof r === "number" && !isFinite(r)) return "#DIV/0!";
      return typeof r === "number" ? Math.round(r * 1e10) / 1e10 : r;
    } catch (e) { return typeof e === "string" ? e : "#ERROR!"; }
  }
  Object.keys(cells).forEach(val);
  return out;
}

export const sheets = {
  id: "sheets",
  name: "Sheets",
  description: "A grid people fill in, with simple formulas (=SUM, =AVERAGE, A1 references), kept in the page's database; saves as .csv or .xlsx.",
  designSystems: false,
  capabilities: { db: {}, downloads: {} },
  instructions: [
    "The sheet's data file is JSON: { \"title\": \"…\", \"cells\": { \"A1\": \"Item\", \"B1\": \"Cost\", \"B4\": \"=SUM(B2:B3)\" }, \"cols\": 8, \"rows\": 20 }.",
    "Or give `table`: a list of rows, each a list of cells ([[\"Item\", \"Cost\"], [\"Rent\", 1200]]), put at A1. Columns go up to Z and rows up to 500.",
    "A cell is text, a number, or a formula starting with =: + - * / ^, brackets, references like A1 or $B$2, ranges like A1:A9, and SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS. Errors show as #REF!, #DIV/0!, #CYCLE!, #NAME? or #ERROR!.",
    "Put headings in the first row. People edit cells on the page; their edits are kept in the page's database (collection \"sheet\", document \"cells\", field `cells`), which then wins over the data file. To change a sheet someone has edited, change the database's copy.",
  ].join("\n"),
  sample: { title: "Monthly budget", cols: 5, rows: 12, table: [["Item", "Planned", "Spent", "Left"], ["Rent", 1200, 1200, "=B2-C2"], ["Food", 400, 352.5, "=B3-C3"], ["Travel", 150, 90, "=B4-C4"], ["Total", "=SUM(B2:B4)", "=SUM(C2:C4)", "=SUM(D2:D4)"], ["Average spent", "", "=AVERAGE(C2:C4)", ""]] },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the sheet's data must be a JSON object with title and cells (or table)" };
    const cells = {};
    const put = (ref, v) => { if (v === null || v === undefined || v === "") return; cells[ref] = typeof v === "number" ? String(v) : text(v, 1000); };
    if (Array.isArray(d.table)) {
      if (d.table.length > SHEET_MAX.rows) return { error: "a sheet has at most " + SHEET_MAX.rows + " rows" };
      d.table.forEach((row, r) => (Array.isArray(row) ? row : []).slice(0, SHEET_MAX.cols).forEach((v, c) => put(String.fromCharCode(65 + c) + (r + 1), v)));
    }
    if (d.cells && typeof d.cells === "object" && !Array.isArray(d.cells)) {
      for (const [k, v] of Object.entries(d.cells)) { const ref = String(k).toUpperCase(); if (!CELL_RE.test(ref) || +ref.slice(1) > SHEET_MAX.rows) return { error: "the cell name " + String(k).slice(0, 10) + " is not one of A1 to Z" + SHEET_MAX.rows }; put(ref, v); }
    }
    if (!Array.isArray(d.table) && !(d.cells && typeof d.cells === "object")) return { error: "the sheet needs `cells` ({ \"A1\": … }) or `table` (a list of rows)" };
    if (Object.keys(cells).length > SHEET_MAX.cells) return { error: "a sheet has at most " + SHEET_MAX.cells + " filled cells" };
    let maxC = 1, maxR = 1;
    for (const ref of Object.keys(cells)) { maxC = Math.max(maxC, ref.charCodeAt(0) - 64); maxR = Math.max(maxR, +ref.slice(1)); }
    const cols = Math.min(SHEET_MAX.cols, Math.max(maxC, Math.round(num(d.cols, 0)), Math.min(26, maxC + 2), 6));
    const rows = Math.min(SHEET_MAX.rows, Math.max(maxR, Math.round(num(d.rows, 0)), maxR + 5, 15));
    return { data: { title: text(d.title, 120) || "Sheet", cols, rows, cells } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "sheets", css: CSS, body: BODY, script: "var evalSheet=" + evalSheet.toString() + ";" + SCRIPT, head: '<script src="' + XLSX_URL + '" defer></script>' });
  },
};

const CSS = "body{display:flex;flex-direction:column;height:100vh}#bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--border)}#bar h1{font-size:18px;margin:0 8px 0 0}#bar .sp{flex:1}" +
  "#fx{display:flex;gap:8px;align-items:center;padding:6px 16px;border-bottom:1px solid var(--border);background:var(--surface)}#addr{width:56px;font-weight:600;color:var(--muted);font-size:14px}#fxIn{flex:1;min-width:0;border:1px solid var(--border);border-radius:6px;padding:5px 8px;background:var(--bg)}" +
  "#wrap{flex:1;overflow:auto}table{border-collapse:separate;border-spacing:0;font-size:14px}th,td{border-right:1px solid var(--border);border-bottom:1px solid var(--border);height:28px;padding:0}" +
  "th{position:sticky;top:0;background:var(--bg);color:var(--muted);font-weight:600;min-width:96px;z-index:1}th.rh{position:sticky;left:0;min-width:44px;z-index:2}tbody th{top:auto}" +
  "td{background:var(--surface);min-width:96px;max-width:240px;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:cell}td.num{text-align:right;font-variant-numeric:tabular-nums}td.err{color:#c0392b}td.sel{outline:2px solid var(--accent);outline-offset:-2px}" +
  "td input{width:100%;border:0;outline:0;background:transparent;padding:0;height:26px}";
const BODY = '<div id="bar"><h1 id="ttl"></h1><span class="tb-status" id="status" role="status"></span><span class="sp"></span><button class="tb-btn" id="csv">Save .csv</button><button class="tb-btn" id="xlsx">Save .xlsx</button></div>' +
  '<div id="fx"><span id="addr">A1</span><input id="fxIn" aria-label="Cell contents" autocomplete="off"></div><div id="wrap"><table id="grid" role="grid"></table></div>';
const SCRIPT = "var cells=Object.assign({},DATA.cells),COLS=DATA.cols,ROWS=DATA.rows,sel='A1',vals={},grid=document.getElementById('grid'),fxIn=document.getElementById('fxIn'),timer=null,ready=!DB;" +
  "document.getElementById('ttl').textContent=DATA.title;" +
  "function L(c){return String.fromCharCode(64+c)}function fmt(v){if(v===null||v===undefined)return'';if(typeof v==='number')return Math.abs(v)>=1e15?v.toExponential(4):String(Math.round(v*1e6)/1e6);return String(v)}" +
  "function build(){var h='<thead><tr><th class=\"rh\"></th>';for(var c=1;c<=COLS;c++)h+='<th scope=\"col\">'+L(c)+'</th>';h+='</tr></thead><tbody>';for(var r=1;r<=ROWS;r++){h+='<tr><th class=\"rh\" scope=\"row\">'+r+'</th>';for(var c2=1;c2<=COLS;c2++)h+='<td data-r=\"'+L(c2)+r+'\"></td>';h+='</tr>'}grid.innerHTML=h+'</tbody>'}" +
  "function paint(){vals=evalSheet(cells);grid.querySelectorAll('td').forEach(function(td){var ref=td.dataset.r,v=vals[ref];td.textContent=fmt(v);td.className=(typeof v==='number'?'num':'')+(typeof v==='string'&&/^#[A-Z\\/0!?]+[!?]?$/.test(v)?' err':'')+(ref===sel?' sel':'')})}" +
  "function pick(ref){sel=ref;document.getElementById('addr').textContent=ref;fxIn.value=cells[ref]||'';paint()}" +
  "function save(){clearTimeout(timer);timer=setTimeout(function(){if(!DB){status('Edits are kept only in this window');return}status('Saving…');DB.set('sheet','cells',{cells:cells,updated:new Date().toISOString()}).then(function(){status('Saved')}).catch(unsaved)},500)}" +
  "function setCell(ref,v){if(!ready)return;v=String(v);if(v==='')delete cells[ref];else cells[ref]=v;paint();save()}" +
  "function edit(td,first){if(!ready)return;var ref=td.dataset.r,inp=document.createElement('input');inp.value=first!=null?first:(cells[ref]||'');td.textContent='';td.appendChild(inp);inp.focus();" +
  "var done=false;function fin(keep,move){if(done)return;done=true;if(keep)setCell(ref,inp.value);else paint();if(move)step(move[0],move[1])}" +
  "inp.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();fin(true,[0,1])}else if(e.key==='Tab'){e.preventDefault();fin(true,[1,0])}else if(e.key==='Escape'){fin(false)}e.stopPropagation()};inp.onblur=function(){fin(true)}}" +
  "function step(dc,dr){var c=sel.charCodeAt(0)-64+dc,r=+sel.slice(1)+dr;c=Math.max(1,Math.min(COLS,c));r=Math.max(1,Math.min(ROWS,r));pick(L(c)+r)}" +
  "grid.addEventListener('click',function(e){var td=e.target.closest('td');if(td)pick(td.dataset.r)});grid.addEventListener('dblclick',function(e){var td=e.target.closest('td');if(td){pick(td.dataset.r);edit(td)}});" +
  "document.addEventListener('keydown',function(e){if(e.target===fxIn||e.target.tagName==='INPUT')return;var k=e.key,td=grid.querySelector('td[data-r=\"'+sel+'\"]');" +
  "if(k==='ArrowRight'){step(1,0)}else if(k==='ArrowLeft'){step(-1,0)}else if(k==='ArrowDown'){step(0,1)}else if(k==='ArrowUp'){step(0,-1)}else if(k==='Tab'){step(e.shiftKey?-1:1,0)}else if(k==='Enter'&&td){edit(td)}else if((k==='Delete'||k==='Backspace')&&!e.metaKey){setCell(sel,'');fxIn.value=''}else if(k.length===1&&!e.metaKey&&!e.ctrlKey&&td){edit(td,k)}else return;e.preventDefault()});" +
  "fxIn.addEventListener('keydown',function(e){if(e.key==='Enter'){setCell(sel,fxIn.value);step(0,1)}else if(e.key==='Escape'){fxIn.value=cells[sel]||''}});fxIn.addEventListener('change',function(){setCell(sel,fxIn.value)});" +
  "function used(){var mc=1,mr=1;Object.keys(cells).forEach(function(r){mc=Math.max(mc,r.charCodeAt(0)-64);mr=Math.max(mr,+r.slice(1))});return[mc,mr]}" +
  "function aoa(){var u=used(),rows=[];for(var r=1;r<=u[1];r++){var row=[];for(var c=1;c<=u[0];c++){var v=vals[L(c)+r];row.push(v===null||v===undefined?'':v)}rows.push(row)}return rows}" +
  "function csv(){return aoa().map(function(row){return row.map(function(v){v=String(v);return /[\",\\n\\r]/.test(v)||/^[=+\\-@]/.test(v)&&isNaN(Number(v))?'\"'+v.replace(/\"/g,'\"\"')+'\"':v}).join(',')}).join('\\r\\n')+'\\r\\n'}" +
  "function fname(){return (DATA.title||'sheet').replace(/[^\\w .-]+/g,'').trim().slice(0,60)||'sheet'}" +
  "document.getElementById('csv').onclick=function(){dl(fname()+'.csv',csv(),'text/csv')};" +
  "document.getElementById('xlsx').onclick=function(){var X=window.XLSX;if(!X){status('The .xlsx maker did not load; try Save .csv');return}var ws=X.utils.aoa_to_sheet(aoa());Object.keys(cells).forEach(function(r){var v=cells[r];if(v.charAt(0)==='='&&ws[r])ws[r].f=v.slice(1)});var wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,'Sheet1');var buf=X.write(wb,{type:'array',bookType:'xlsx'});dl(fname()+'.xlsx',new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')};" +
  "build();pick('A1');if(DB){status('Loading…');DB.get('sheet','cells').then(function(d){if(d&&d.cells&&typeof d.cells==='object'){cells=d.cells;pick(sel)}ready=true;status('Saved')}).catch(function(){status('Could not read the saved copy. Reload the page to edit it.')})}else status('Edits are kept only in this window');" +
  "window.__sheet={vals:function(){return vals},csv:csv,set:setCell};";
