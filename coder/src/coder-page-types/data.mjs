// THE DATA TYPE (2026-12-07; Claude Code's artifact templates: "Your account can include others, such as Sheets,
// Whiteboards, or Data"). A table of records to look through: search, sort by a column, filter one column's value, a
// chart of one number column by another, and the rows (as shown) saved as a CSV file. The rows are the page's data,
// read-only on the page; to change them, Coder publishes the data file again.
import { shell, text, num, arr } from "./base.mjs";

export const COLUMN_TYPES = Object.freeze(["text", "number", "date"]);
export const CHART_KINDS = Object.freeze(["bar", "line"]);
export const MAX_ROWS = 5000;
export const MAX_COLUMNS = 50;

export const data = {
  id: "data",
  name: "Data",
  description: "A table of records to look through: search, sort, filter, a chart of one column, and the rows saved as CSV.",
  designSystems: false,
  capabilities: { downloads: {} },
  instructions: [
    "The data file is JSON: { \"title\": \"…\", \"description\": \"…\", \"columns\": [ … ], \"rows\": [ … ], \"chart\": { … } }, at most " + MAX_COLUMNS + " columns and " + MAX_ROWS + " rows.",
    "- each column: { \"key\": \"amount\", \"label\": \"Amount\", \"type\": \"text|number|date\" } (dates as YYYY-MM-DD). Columns may be left out: they are then taken from the first row's keys.",
    "- each row: an object by column key ({ \"amount\": 120, … }) or a list in the columns' order.",
    "- chart (optional): { \"kind\": \"bar|line\", \"x\": \"<a column key>\", \"y\": \"<a number column key>\" } — drawn from the rows people see after search and filter.",
    "Use only real data (from the repository, a file or what the owner gave); never make up rows. For numbers worked out into a summary, use the Dashboard type instead.",
  ].join("\n"),
  sample: {
    title: "Open orders",
    description: "Orders not yet shipped, by region.",
    columns: [{ key: "order", label: "Order", type: "text" }, { key: "region", label: "Region", type: "text" }, { key: "placed", label: "Placed", type: "date" }, { key: "amount", label: "Amount", type: "number" }],
    rows: [["A-1001", "North", "2026-11-28", 420], ["A-1002", "South", "2026-11-29", 180], ["A-1003", "North", "2026-11-30", 260], ["A-1004", "East", "2026-12-01", 510], ["A-1005", "West", "2026-12-02", 95], ["A-1006", "South", "2026-12-03", 330], ["A-1007", "East", "2026-12-04", 240]],
    chart: { kind: "bar", x: "order", y: "amount" },
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the data must be a JSON object with columns and rows" };
    if (!Array.isArray(d.rows)) return { error: "the data needs `rows`: a list of records" };
    if (d.rows.length > MAX_ROWS) return { error: "a Data page has at most " + MAX_ROWS + " rows" };
    let cols = arr(d.columns, MAX_COLUMNS + 1);
    if (cols.length > MAX_COLUMNS) return { error: "a Data page has at most " + MAX_COLUMNS + " columns" };
    if (!cols.length) { const first = d.rows.find((r) => r && typeof r === "object" && !Array.isArray(r)); cols = first ? Object.keys(first).slice(0, MAX_COLUMNS).map((k) => ({ key: k })) : []; }
    const seen = new Set(), columns = [];
    for (const [i, c] of cols.entries()) {
      const o = c && typeof c === "object" ? c : { key: c };
      let key = text(o.key, 60).trim() || "col" + (i + 1);
      while (seen.has(key)) key += "_";
      seen.add(key);
      columns.push({ key, label: text(o.label, 80).trim() || key, type: COLUMN_TYPES.includes(o.type) ? o.type : "text" });
    }
    if (!columns.length) return { error: "the data needs `columns`, or rows that are objects to take them from" };
    const cell = (v, c) => (c.type === "number" ? (v === "" || v == null ? null : num(String(v).replace(/[$,%\s]/g, ""), null)) : text(v, 500));
    const rows = d.rows.filter((r) => r && typeof r === "object").map((r) => columns.map((c, k) => cell(Array.isArray(r) ? r[k] : r[c.key], c)));
    let chart = null;
    if (d.chart && typeof d.chart === "object") {
      const x = columns.find((c) => c.key === text(d.chart.x, 60)), y = columns.find((c) => c.key === text(d.chart.y, 60));
      if (!x || !y) return { error: "the chart's x and y must be column keys" };
      if (y.type !== "number") return { error: "the chart's y must be a number column" };
      chart = { kind: CHART_KINDS.includes(d.chart.kind) ? d.chart.kind : "bar", x: x.key, y: y.key };
    }
    return { data: { title: text(d.title, 120) || "Data", description: text(d.description, 400), columns, rows, chart } };
  },
  render(dt, { ds, title } = {}) {
    return shell({ title: title || dt.title, ds, data: dt, type: "data", css: CSS, body: BODY, script: SCRIPT });
  },
};

const CSS = "body{padding:20px 16px 40px}main{max-width:1100px;margin:0 auto}h1{font-size:24px;margin:0 0 4px}#desc{color:var(--muted);margin:0 0 14px}" +
  "#bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}#bar input,#bar select{border:1px solid var(--border);background:var(--surface);border-radius:8px;padding:6px 10px;font-size:14px}#q{flex:1;min-width:160px}" +
  "#chart{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:12px;margin-bottom:12px}#chart svg{display:block;width:100%;height:220px}#chart text{fill:var(--muted);font-size:11px}#chart .bar{fill:var(--accent)}#chart .ln{stroke:var(--accent);stroke-width:2;fill:none}#chart .dot{fill:var(--accent)}#chart .ax{stroke:var(--border)}" +
  ".wrap{overflow:auto;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);max-height:70vh}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:8px 12px;border-bottom:1px solid var(--border);text-align:left;white-space:nowrap}" +
  "th{position:sticky;top:0;background:var(--surface);font-weight:600;cursor:pointer;user-select:none}th:hover{color:var(--accent)}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}tr:last-child td{border-bottom:0}#count{margin-top:8px}";
const BODY = '<main><h1 id="ttl"></h1><p id="desc"></p><div id="bar" role="toolbar"><input id="q" type="search" placeholder="Search" aria-label="Search the rows">' +
  '<select id="fcol" aria-label="Filter by column"></select><select id="fval" aria-label="Filter value"></select><button class="tb-btn" id="csv">Save .csv</button></div>' +
  '<div id="chart" hidden></div><div class="wrap"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div><div class="tb-status" id="count"></div><div class="tb-status" id="status" role="status"></div></main>';
const SCRIPT = "var C=DATA.columns,R=DATA.rows,sortK=-1,sortD=1;document.getElementById('ttl').textContent=DATA.title;var de=document.getElementById('desc');de.textContent=DATA.description;if(!DATA.description)de.hidden=true;" +
  "var q=document.getElementById('q'),fcol=document.getElementById('fcol'),fval=document.getElementById('fval');" +
  "function opt(s,v,t){var o=document.createElement('option');o.value=v;o.textContent=t;s.appendChild(o)}opt(fcol,'','All columns');C.forEach(function(c,i){if(c.type!=='number')opt(fcol,String(i),c.label)});" +
  "function fillVals(){fval.textContent='';opt(fval,'','Any value');var i=fcol.value;fval.hidden=i==='';if(i==='')return;var vs={};R.forEach(function(r){vs[r[i]]=1});Object.keys(vs).sort().slice(0,500).forEach(function(v){opt(fval,'='+v,v||'(empty)')})}" +
  "function fmt(v,c){if(v==null)return'';if(c.type==='number')return Number(v).toLocaleString();return String(v)}" +
  "function shown(){var s=q.value.trim().toLowerCase(),fi=fcol.value,fv=fval.value;var out=R.filter(function(r){if(fi!==''&&fv!==''&&'='+String(r[fi])!==fv)return false;if(!s)return true;for(var k=0;k<r.length;k++)if(String(r[k]==null?'':r[k]).toLowerCase().indexOf(s)>=0)return true;return false});" +
  "if(sortK>=0){var num=C[sortK].type==='number';out=out.slice().sort(function(a,b){var x=a[sortK],y=b[sortK];if(x==null||x==='')return 1;if(y==null||y==='')return-1;return(num?x-y:String(x).localeCompare(String(y)))*sortD})}return out}" +
  "function head(){var h=document.getElementById('head');h.textContent='';C.forEach(function(c,i){var th=document.createElement('th');th.textContent=c.label+(sortK===i?(sortD>0?' \\u2191':' \\u2193'):'');if(c.type==='number')th.className='n';th.setAttribute('aria-sort',sortK===i?(sortD>0?'ascending':'descending'):'none');th.onclick=function(){if(sortK===i)sortD=-sortD;else{sortK=i;sortD=1}draw()};h.appendChild(th)})}" +
  "var NS='http://www.w3.org/2000/svg';function el(n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);return e}" +
  "function chart(rows){var box=document.getElementById('chart');if(!DATA.chart){box.hidden=true;return}box.hidden=false;box.textContent='';var xi=-1,yi=-1;C.forEach(function(c,i){if(c.key===DATA.chart.x)xi=i;if(c.key===DATA.chart.y)yi=i});" +
  "var pts=rows.filter(function(r){return r[yi]!=null}).slice(0,200);var W=800,H=220,P=34,s=el('svg',{viewBox:'0 0 '+W+' '+H,preserveAspectRatio:'none',role:'img','aria-label':C[yi].label+' by '+C[xi].label});box.appendChild(s);if(!pts.length)return;" +
  "var mx=Math.max.apply(null,pts.map(function(r){return r[yi]}).concat([0])),mn=Math.min.apply(null,pts.map(function(r){return r[yi]}).concat([0])),sp=(mx-mn)||1,y=function(v){return H-P-(v-mn)/sp*(H-P-10)},bw=(W-P)/pts.length;" +
  "s.appendChild(el('line',{x1:P,x2:W,y1:y(0),y2:y(0),'class':'ax'}));var t=el('text',{x:2,y:14});t.textContent=Number(mx).toLocaleString();s.appendChild(t);" +
  "if(DATA.chart.kind==='line'){var d='';pts.forEach(function(r,k){var cx=P+bw*k+bw/2;d+=(k?'L':'M')+cx+' '+y(r[yi]);s.appendChild(el('circle',{cx:cx,cy:y(r[yi]),r:3,'class':'dot'}))});s.insertBefore(el('path',{d:d,'class':'ln'}),s.firstChild.nextSibling)}" +
  "else pts.forEach(function(r,k){var v=r[yi],a=y(Math.max(v,0)),b=y(Math.min(v,0));var rc=el('rect',{x:P+bw*k+bw*0.15,y:a,width:bw*0.7,height:Math.max(1,b-a),'class':'bar'});var ti=el('title',{});ti.textContent=r[xi]+': '+Number(v).toLocaleString();rc.appendChild(ti);s.appendChild(rc)});" +
  "if(pts.length<=24)pts.forEach(function(r,k){var tx=el('text',{x:P+bw*k+bw/2,y:H-8,'text-anchor':'middle'});tx.textContent=String(r[xi]).slice(0,10);s.appendChild(tx)})}" +
  "function draw(){head();var rows=shown(),b=document.getElementById('body');b.textContent='';rows.slice(0,1000).forEach(function(r){var tr=document.createElement('tr');C.forEach(function(c,i){var td=document.createElement('td');td.textContent=fmt(r[i],c);if(c.type==='number')td.className='n';tr.appendChild(td)});b.appendChild(tr)});" +
  "document.getElementById('count').textContent=rows.length+' of '+R.length+' rows'+(rows.length>1000?' (first 1000 shown)':'');chart(rows)}" +
  "function csvCell(v){v=v==null?'':String(v);return/[\",\\n\\r]/.test(v)?'\"'+v.replace(/\"/g,'\"\"')+'\"':v}" +
  "document.getElementById('csv').onclick=function(){var lines=[C.map(function(c){return csvCell(c.label)}).join(',')].concat(shown().map(function(r){return r.map(csvCell).join(',')}));dl((DATA.title||'data').replace(/[^\\w -]+/g,'').trim().replace(/\\s+/g,'-').toLowerCase()+'.csv',lines.join('\\n')+'\\n','text/csv')};" +
  "q.oninput=draw;fcol.onchange=function(){fillVals();draw()};fval.onchange=draw;fillVals();draw();window.__data={shown:shown};";
