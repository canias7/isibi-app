// THE DASHBOARD TYPE: numbers, charts and tables from the page's data, each one showing where it came from. A number is
// either given (`value`, with its `source`) or worked out on the page from one of the data's own files (`from`: a CSV
// file's column summed, averaged, counted, its smallest, largest or last value), and then its source says so: "Sum of
// amount in sales.csv". Charts are drawn as inline SVG (bar or line), in the tokens' colors, in light and dark.
import { shell, text, num, arr } from "./base.mjs";

export const OPS = Object.freeze(["sum", "avg", "count", "min", "max", "last"]);
export const FORMATS = Object.freeze(["number", "percent", "currency", "text"]);

/** A CSV file's rows as objects (first row: the column names). Quotes, commas and new lines inside quotes work. */
export function parseCsv(src) {
  var rows = [], row = [], cell = "", q = false, s = String(src || "");
  for (var i = 0; i < s.length; i++) {
    var ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  rows = rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
  var head = (rows.shift() || []).map(function (h) { return String(h).trim(); });
  return rows.map(function (r) { var o = {}; head.forEach(function (h, k) { o[h] = r[k] === undefined ? "" : r[k]; }); return o; });
}
/** One number worked out from a file: → { value, how } or { error }. */
export function fromFile(files, f) {
  var rows = files[f.file];
  if (!rows) return { error: "no file " + f.file };
  var nums = rows.map(function (r) { return Number(String(r[f.column] == null ? "" : r[f.column]).replace(/[$,%\s]/g, "")); }).filter(function (n) { return isFinite(n) && !isNaN(n); });
  if (f.op !== "count" && rows.length && !(f.column in rows[0])) return { error: "no column " + f.column + " in " + f.file };
  var v = f.op === "count" ? rows.length : !nums.length ? 0 : f.op === "sum" ? nums.reduce(function (a, b) { return a + b; }, 0) : f.op === "avg" ? nums.reduce(function (a, b) { return a + b; }, 0) / nums.length : f.op === "min" ? Math.min.apply(null, nums) : f.op === "max" ? Math.max.apply(null, nums) : nums[nums.length - 1];
  var word = { sum: "Sum", avg: "Average", count: "Count of rows", min: "Smallest", max: "Largest", last: "Last value" }[f.op];
  return { value: Math.round(v * 1e6) / 1e6, how: word + (f.op === "count" ? "" : " of " + f.column) + " in " + f.file + " (" + rows.length + " rows)" };
}

export const dashboard = {
  id: "dashboard",
  name: "Dashboard",
  description: "Numbers, charts and tables from the page's own data files, each showing its source.",
  designSystems: false,
  capabilities: {},
  instructions: [
    "The dashboard's data file is JSON: { \"title\": \"…\", \"subtitle\": \"…\", \"sources\": [ … ], \"files\": { … }, \"numbers\": [ … ], \"charts\": [ … ], \"tables\": [ … ] }.",
    "- `sources`: where the data came from, each { \"id\": \"s1\", \"name\": \"Sales export\", \"detail\": \"from the shop's admin, 2026-11-28\" }.",
    "- `files`: the page's own data files by name, each a CSV text (first row the column names), e.g. { \"sales.csv\": \"day,amount\\n1,120\\n2,90\" } (at most 2 MB in all).",
    "- `numbers`: each { \"label\": \"Revenue\", \"value\": 1234, \"format\": \"number|percent|currency|text\", \"unit\": \"USD\", \"change\": \"+4% on last week\", \"source\": \"s1\" }, or worked out from a file with \"from\": { \"file\": \"sales.csv\", \"column\": \"amount\", \"op\": \"sum|avg|count|min|max|last\" } in place of value. EVERY number needs `source` (a source's id) or `from`: the page shows each number's source under it. Never make up a number.",
    "- `charts`: each { \"title\": \"…\", \"type\": \"bar|line\", \"labels\": [ … ], \"series\": [ { \"name\": \"…\", \"values\": [ … ] } ], \"source\": \"s1\" }, or from a file: \"from\": { \"file\": \"sales.csv\", \"x\": \"day\", \"y\": [\"amount\"] }.",
    "- `tables`: each { \"title\": \"…\", \"columns\": [ … ], \"rows\": [[ … ]], \"source\": \"s1\" }, or \"from\": { \"file\": \"sales.csv\" } for the whole file.",
    "Lead with the 3 to 5 numbers that matter most; one chart per question.",
  ].join("\n"),
  sample: {
    title: "Shop this week", subtitle: "Monday to Sunday, 23 to 29 November",
    sources: [{ id: "shop", name: "Shop orders export", detail: "orders.csv, downloaded 29 November" }, { id: "survey", name: "Customer survey", detail: "48 answers" }],
    files: { "orders.csv": "day,orders,revenue\nMon,31,1240\nTue,28,1102\nWed,35,1480\nThu,40,1650\nFri,52,2210\nSat,61,2604\nSun,44,1870" },
    numbers: [
      { label: "Revenue", format: "currency", unit: "USD", from: { file: "orders.csv", column: "revenue", op: "sum" } },
      { label: "Orders", from: { file: "orders.csv", column: "orders", op: "sum" } },
      { label: "Busiest day's orders", from: { file: "orders.csv", column: "orders", op: "max" } },
      { label: "Happy customers", value: 0.92, format: "percent", change: "+3 points on last week", source: "survey" },
    ],
    charts: [{ title: "Revenue by day", type: "bar", from: { file: "orders.csv", x: "day", y: ["revenue"] } }, { title: "Orders by day", type: "line", from: { file: "orders.csv", x: "day", y: ["orders"] } }],
    tables: [{ title: "Orders by day", from: { file: "orders.csv" } }],
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the dashboard's data must be a JSON object" };
    const files = {};
    let size = 0;
    if (d.files && typeof d.files === "object" && !Array.isArray(d.files)) for (const [k, v] of Object.entries(d.files)) {
      const n = text(k, 80).trim();
      if (!/^[\w .-]{1,80}$/.test(n) || typeof v !== "string") return { error: "each of `files` is a name (letters, digits, . - _) with its CSV text" };
      size += v.length; if (size > 2 * 1024 * 1024) return { error: "the dashboard's files are at most 2 MB in all" };
      files[n] = v;
    }
    const sources = arr(d.sources, 50).filter((s) => s && typeof s === "object").map((s, i) => ({ id: text(s.id, 40) || "s" + (i + 1), name: text(s.name, 200) || "Source " + (i + 1), detail: text(s.detail, 400) }));
    const ids = new Set(sources.map((s) => s.id));
    const parsed = {};
    for (const k of Object.keys(files)) parsed[k] = parseCsv(files[k]);
    const from = (f, what) => {
      if (!f || typeof f !== "object") return null;
      const file = text(f.file, 80);
      if (!files[file]) return { error: what + ": `from` names the file " + JSON.stringify(file) + ", which is not in `files`" };
      const none = [f.x, ...(Array.isArray(f.y) ? f.y : [f.y])].find((c) => c && parsed[file][0] && !(text(c, 80) in parsed[file][0]));
      if (none) return { error: what + ": no column " + text(none, 80) + " in " + file };
      return { file, column: text(f.column, 80), op: OPS.includes(f.op) ? f.op : "sum", x: text(f.x, 80), y: arr(typeof f.y === "string" && f.y ? [f.y] : f.y, 8).map((c) => text(c, 80)) };
    };
    const numbers = [];
    for (const [i, n] of arr(d.numbers, 24).entries()) {
      if (!n || typeof n !== "object") continue;
      const label = text(n.label, 120) || "Number " + (i + 1);
      const f = from(n.from, "the number “" + label + "”");
      if (f && f.error) return f;
      if (f && f.op !== "count" && !f.column) return { error: "the number “" + label + "”: `from` needs the column to " + f.op };
      if (f) { const got = fromFile(parsed, f); if (got.error) return { error: "the number “" + label + "”: " + got.error }; }
      if (!f && n.value === undefined) return { error: "the number “" + label + "” needs `value` (with its `source`) or `from`" };
      if (!f && !ids.has(text(n.source, 40))) return { error: "the number “" + label + "” needs `source`: the id of one of `sources`, so the page can show where it came from" };
      numbers.push({ label, ...(f ? { from: f } : { value: typeof n.value === "number" ? n.value : text(n.value, 60), source: text(n.source, 40) }), format: FORMATS.includes(n.format) ? n.format : "number", unit: text(n.unit, 12), change: text(n.change, 120), note: text(n.note, 300) });
    }
    const charts = [];
    for (const c of arr(d.charts, 12)) {
      if (!c || typeof c !== "object") continue;
      const title = text(c.title, 120) || "Chart";
      const f = from(c.from, "the chart “" + title + "”");
      if (f && f.error) return f;
      let labels = arr(c.labels, 400).map((l) => text(l, 40)), series = arr(c.series, 8).map((s) => ({ name: text(s && s.name, 60), values: arr(s && s.values, 400).map((v) => num(v, 0)) }));
      if (f) {
        const rows = parsed[f.file], ys = f.y.length ? f.y : Object.keys(rows[0] || {}).filter((k) => k !== f.x).slice(0, 1);
        labels = rows.map((r) => text(r[f.x], 40)).slice(0, 400);
        series = ys.map((y) => ({ name: y, values: rows.slice(0, 400).map((r) => num(String(r[y] == null ? "" : r[y]).replace(/[$,%\s]/g, ""), 0)) }));
      } else if (!ids.has(text(c.source, 40))) return { error: "the chart “" + title + "” needs `source` (one of `sources`) or `from`" };
      if (!series.length || !series[0].values.length) return { error: "the chart “" + title + "” has no values" };
      charts.push({ title, type: c.type === "line" ? "line" : "bar", labels, series, ...(f ? { how: "From " + f.file + ": " + series.map((s) => s.name).join(", ") + " by " + (f.x || "row") } : { source: text(c.source, 40) }) });
    }
    const tables = [];
    for (const t of arr(d.tables, 8)) {
      if (!t || typeof t !== "object") continue;
      const title = text(t.title, 120) || "Table";
      const f = from(t.from, "the table “" + title + "”");
      if (f && f.error) return f;
      let columns = arr(t.columns, 20).map((c) => text(c, 60)), rows = arr(t.rows, 500).map((r) => arr(r, 20).map((v) => text(v, 200)));
      if (f) { const rs = parsed[f.file]; columns = Object.keys(rs[0] || {}).slice(0, 20); rows = rs.slice(0, 500).map((r) => columns.map((c) => text(r[c], 200))); }
      else if (!ids.has(text(t.source, 40))) return { error: "the table “" + title + "” needs `source` (one of `sources`) or `from`" };
      tables.push({ title, columns, rows, ...(f ? { how: (parsed[f.file].length > rows.length ? "First " + rows.length + " of " + parsed[f.file].length + " rows of " + f.file : "All of " + f.file + " (" + parsed[f.file].length + " rows)") } : { source: text(t.source, 40) }) });
    }
    if (!numbers.length && !charts.length && !tables.length) return { error: "the dashboard needs at least one of `numbers`, `charts` or `tables`" };
    return { data: { title: text(d.title, 120) || "Dashboard", subtitle: text(d.subtitle, 300), sources, files, numbers, charts, tables } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "dashboard", css: CSS, body: BODY, script: "var parseCsv=" + parseCsv.toString() + ";var fromFile=" + fromFile.toString() + ";" + SCRIPT });
  },
};

const CSS = "main{max-width:1160px;margin:0 auto;padding:28px 16px 60px}header h1{font-size:28px;margin:0}header p{margin:4px 0 0;color:var(--muted)}" +
  ".nums{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;margin:24px 0}.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:16px 18px}" +
  ".n-label{font-size:14px;color:var(--muted)}.n-value{font-size:34px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin:2px 0}.n-change{font-size:13px}.src{font-size:12px;color:var(--muted);margin-top:8px;border-top:1px dashed var(--border);padding-top:6px}.src b{font-weight:600}" +
  ".charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:14px}.card h2{font-size:16px;margin:0 0 8px}svg{display:block;width:100%;height:auto}.axis{stroke:var(--border)}.lbl{fill:var(--muted);font-size:11px}" +
  ".legend{display:flex;gap:12px;font-size:12px;color:var(--muted);margin-top:4px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}" +
  ".tables{margin-top:14px;display:grid;gap:14px}.tw{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--border)}th{color:var(--muted);font-weight:600}td.num{text-align:right;font-variant-numeric:tabular-nums}" +
  "#sources{margin-top:24px;font-size:13px;color:var(--muted)}#sources h2{font-size:14px;color:var(--text)}#sources li{margin:2px 0}.tip{position:fixed;pointer-events:none;background:var(--text);color:var(--bg);font-size:12px;padding:4px 8px;border-radius:6px;display:none}";
const BODY = '<main><header><h1 id="ttl"></h1><p id="sub"></p></header><section class="nums" id="nums" aria-label="Key numbers"></section><section class="charts" id="charts"></section><section class="tables" id="tables"></section><section id="sources"></section></main><div class="tip" id="tip"></div>';
const SCRIPT = "var files={};Object.keys(DATA.files).forEach(function(k){files[k]=parseCsv(DATA.files[k])});var SRC={};DATA.sources.forEach(function(s){SRC[s.id]=s});var tip=document.getElementById('tip');" +
  "document.getElementById('ttl').textContent=DATA.title;document.getElementById('sub').textContent=DATA.subtitle||'';" +
  "var NF=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});" +
  "function show(v,f,unit){if(typeof v!=='number')return String(v);if(f==='percent')return NF.format(Math.round(v*1000)/10)+'%';if(f==='currency'){try{return new Intl.NumberFormat(undefined,{style:'currency',currency:/^[A-Z]{3}$/.test(unit)?unit:'USD',maximumFractionDigits:v>=1000?0:2}).format(v)}catch(e){}}return NF.format(v)+(unit&&f!=='currency'?' '+unit:'')}" +
  "function srcLine(el,id,how){var p=document.createElement('div');p.className='src';var b=document.createElement('b');b.textContent='Source: ';p.appendChild(b);var s=id&&SRC[id];p.appendChild(document.createTextNode(how?how:s?s.name+(s.detail?' · '+s.detail:''):'not given'));el.appendChild(p)}" +
  "var nums=document.getElementById('nums');DATA.numbers.forEach(function(n){var c=mk('div','card');c.appendChild(mk('div','n-label',n.label));var v=n.value,how='';if(n.from){var g=fromFile(files,n.from);v=g.error?'—':g.value;how=g.error||g.how}" +
  "var vv=mk('div','n-value');vv.textContent=show(v,n.format,n.unit);c.appendChild(vv);if(n.change)c.appendChild(mk('div','n-change',n.change));if(n.note)c.appendChild(mk('div','n-label',n.note));srcLine(c,n.source,how);nums.appendChild(c)});" +
  "var COLORS=['var(--accent)','#e07b39','#3a9d6e','#9b59b6','#c0392b','#16a2b8','#8c7a00','#d6336c'];var NS='http://www.w3.org/2000/svg';function el(t,a){var e=document.createElementNS(NS,t);for(var k in a)e.setAttribute(k,a[k]);return e}" +
  "function chart(c){var W=560,H=260,P={l:48,r:12,t:12,b:34},iw=W-P.l-P.r,ih=H-P.t-P.b,all=[];c.series.forEach(function(s){all=all.concat(s.values)});var mx=Math.max.apply(null,all.concat([0])),mn=Math.min.apply(null,all.concat([0]));if(mx===mn)mx=mn+1;" +
  "var svg=el('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':c.title});function y(v){return P.t+ih-(v-mn)/(mx-mn)*ih}for(var k=0;k<=4;k++){var gv=mn+(mx-mn)*k/4,gy=y(gv);svg.appendChild(el('line',{x1:P.l,x2:W-P.r,y1:gy,y2:gy,class:'axis'}));var t=el('text',{x:P.l-6,y:gy+4,'text-anchor':'end',class:'lbl'});t.textContent=NF.format(Math.round(gv*100)/100);svg.appendChild(t)}" +
  "var n=c.labels.length||c.series[0].values.length,bw=iw/n,step=Math.ceil(n/12);for(var i=0;i<n;i+=step){var tx=el('text',{x:P.l+bw*i+bw/2,y:H-12,'text-anchor':'middle',class:'lbl'});tx.textContent=c.labels[i]||String(i+1);svg.appendChild(tx)}" +
  "c.series.forEach(function(s,si){var col=COLORS[si%COLORS.length];if(c.type==='line'){var d='';s.values.forEach(function(v,i){d+=(i?'L':'M')+(P.l+bw*i+bw/2)+' '+y(v)});svg.appendChild(el('path',{d:d,fill:'none',stroke:col,'stroke-width':2.5}));s.values.forEach(function(v,i){var dot=el('circle',{cx:P.l+bw*i+bw/2,cy:y(v),r:4,fill:col});hover(dot,(c.labels[i]||'')+' · '+s.name+': '+NF.format(v));svg.appendChild(dot)})}" +
  "else{var gw=bw*.7/c.series.length;s.values.forEach(function(v,i){var x=P.l+bw*i+bw*.15+gw*si,y0=y(Math.max(v,0)),h=Math.abs(y(v)-y(0));var r=el('rect',{x:x,y:y0,width:Math.max(gw-2,1),height:Math.max(h,1),rx:3,fill:col});hover(r,(c.labels[i]||'')+' · '+s.name+': '+NF.format(v));svg.appendChild(r)})}});return svg}" +
  "function hover(n,t){n.addEventListener('mousemove',function(e){tip.textContent=t;tip.style.display='block';tip.style.left=(e.clientX+12)+'px';tip.style.top=(e.clientY-28)+'px'});n.addEventListener('mouseleave',function(){tip.style.display='none'})}" +
  "var ch=document.getElementById('charts');DATA.charts.forEach(function(c){var k=mk('figure','card');k.style.margin='0';k.appendChild(mk('h2','',c.title));k.appendChild(chart(c));if(c.series.length>1){var lg=mk('div','legend');c.series.forEach(function(s,si){var it=document.createElement('span');var sw=document.createElement('i');sw.style.background=COLORS[si%COLORS.length];it.appendChild(sw);it.appendChild(document.createTextNode(s.name));lg.appendChild(it)});k.appendChild(lg)}srcLine(k,c.source,c.how);ch.appendChild(k)});" +
  "var tb=document.getElementById('tables');DATA.tables.forEach(function(t){var k=mk('div','card');k.appendChild(mk('h2','',t.title));var w=mk('div','tw'),tab=document.createElement('table'),hr=document.createElement('tr');t.columns.forEach(function(c){var th=document.createElement('th');th.textContent=c;hr.appendChild(th)});var th0=document.createElement('thead');th0.appendChild(hr);tab.appendChild(th0);var bd=document.createElement('tbody');t.rows.forEach(function(r){var tr=document.createElement('tr');r.forEach(function(v){var td=document.createElement('td');td.textContent=v;if(v!==''&&!isNaN(Number(v)))td.className='num';tr.appendChild(td)});bd.appendChild(tr)});tab.appendChild(bd);w.appendChild(tab);k.appendChild(w);srcLine(k,t.source,t.how);tb.appendChild(k)});" +
  "var sc=document.getElementById('sources');if(DATA.sources.length||Object.keys(files).length){sc.appendChild(mk('h2','','Sources'));var ul=document.createElement('ul');DATA.sources.forEach(function(s){ul.appendChild(mk('li','',s.name+(s.detail?' · '+s.detail:'')))});Object.keys(files).forEach(function(f){ul.appendChild(mk('li','','File '+f+' · '+files[f].length+' rows'))});sc.appendChild(ul)}";
