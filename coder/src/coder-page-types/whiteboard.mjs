// THE WHITEBOARD TYPE: boxes, sticky notes, text and arrows people drag around together. The board is kept in the page's
// database (collection "board", document "main"), the same for every viewer, and read again every few seconds while no
// one is moving something, so a board two people have open stays in step. (Its shared state is the page's database: the
// one shared store Coder's pages have.)
import { shell, text, num, arr } from "./base.mjs";

export const KINDS = Object.freeze(["box", "note", "text"]);
export const NOTE_COLORS = Object.freeze(["yellow", "blue", "green", "pink", "grey"]);
export const whiteboard = {
  id: "whiteboard",
  name: "Whiteboard",
  description: "Boxes, arrows and sticky notes people drag around together: a brainstorm, a retro, a flowchart or an architecture sketch.",
  designSystems: false,
  capabilities: { db: {} },
  instructions: [
    "The board's data file is JSON: { \"title\": \"…\", \"items\": [ … ], \"arrows\": [ … ] }, at most 300 items and 300 arrows.",
    "- each item: { \"id\": \"a\", \"kind\": \"box|note|text\", \"x\": 40, \"y\": 40, \"w\": 180, \"h\": 80, \"text\": \"…\", \"color\": \"yellow|blue|green|pink|grey\" } (x and y in pixels from the top left; notes are the sticky ones).",
    "- each arrow: { \"from\": \"a\", \"to\": \"b\", \"label\": \"…\" } between two items' ids.",
    "Lay items out on a grid with room between them (about 60 px), left to right or top to bottom in the order things happen.",
    "People move, add, edit and connect items on the page; the board is kept in the page's database (collection \"board\", document \"main\", fields `items` and `arrows`), which then wins over the data file.",
  ].join("\n"),
  sample: {
    title: "Sprint retro",
    items: [
      { id: "h1", kind: "text", x: 40, y: 24, w: 220, h: 40, text: "What went well" }, { id: "h2", kind: "text", x: 320, y: 24, w: 220, h: 40, text: "What to change" }, { id: "h3", kind: "text", x: 600, y: 24, w: 220, h: 40, text: "Actions" },
      { id: "n1", kind: "note", x: 40, y: 80, w: 200, h: 110, text: "Phone app shipped on time", color: "green" }, { id: "n2", kind: "note", x: 40, y: 210, w: 200, h: 110, text: "Fewer bugs reported", color: "green" },
      { id: "n3", kind: "note", x: 320, y: 80, w: 200, h: 110, text: "Reviews took too long", color: "pink" }, { id: "b1", kind: "box", x: 600, y: 90, w: 220, h: 90, text: "Two reviewers per change, same day" },
    ],
    arrows: [{ from: "n3", to: "b1", label: "fix" }],
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the board's data must be a JSON object with title, items and arrows" };
    if (!Array.isArray(d.items)) return { error: "the board needs `items`: a list of boxes, notes and text" };
    if (d.items.length > 300 || arr(d.arrows, 1000).length > 300) return { error: "a board has at most 300 items and 300 arrows" };
    const seen = new Set(), items = [];
    for (const [i, it] of d.items.entries()) {
      if (!it || typeof it !== "object") continue;
      let id = text(it.id, 40) || "i" + (i + 1);
      while (seen.has(id)) id += "_";
      seen.add(id);
      const kind = KINDS.includes(it.kind) ? it.kind : "box";
      items.push({ id, kind, x: Math.round(num(it.x, 40 + (i % 5) * 240)), y: Math.round(num(it.y, 40 + Math.floor(i / 5) * 160)), w: Math.max(40, Math.min(2000, Math.round(num(it.w, kind === "note" ? 200 : 180)))), h: Math.max(30, Math.min(2000, Math.round(num(it.h, kind === "note" ? 120 : kind === "text" ? 40 : 80)))), text: text(it.text, 2000), color: NOTE_COLORS.includes(it.color) ? it.color : kind === "note" ? "yellow" : "" });
    }
    const arrows = arr(d.arrows, 300).filter((a) => a && seen.has(text(a.from, 40)) && seen.has(text(a.to, 40))).map((a, i) => ({ id: text(a.id, 40) || "a" + (i + 1), from: text(a.from, 40), to: text(a.to, 40), label: text(a.label, 120) }));
    return { data: { title: text(d.title, 120) || "Whiteboard", items, arrows } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "whiteboard", css: CSS, body: BODY, script: SCRIPT });
  },
};

const CSS = "html,body{height:100%}body{display:flex;flex-direction:column;overflow:hidden}#bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 16px;border-bottom:1px solid var(--border);background:var(--bg);z-index:3}#bar h1{font-size:17px;margin:0 8px 0 0}#bar .sp{flex:1}" +
  "#view{flex:1;overflow:auto;position:relative;background-color:var(--bg);background-image:radial-gradient(var(--border) 1px,transparent 1px);background-size:24px 24px}#board{position:relative;width:3000px;height:2000px}" +
  "#links{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}#links path{stroke:var(--muted);stroke-width:2;fill:none}#links path.sel{stroke:var(--accent);stroke-width:3}#links .hit{stroke:transparent;stroke-width:14;pointer-events:stroke;cursor:pointer}#links text{fill:var(--muted);font-size:12px;paint-order:stroke;stroke:var(--bg);stroke-width:4px}" +
  ".it{touch-action:none;position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;padding:10px;font-size:15px;line-height:1.35;cursor:grab;user-select:none;overflow:hidden;word-break:break-word}.it.drag{cursor:grabbing;z-index:5}.it.sel{outline:2px solid var(--accent);outline-offset:2px}.it [contenteditable]{outline:none;cursor:text;user-select:text;min-width:20px}" +
  ".k-box{background:var(--surface);border:1.5px solid var(--text);border-radius:var(--radius)}.k-text{font-size:20px;font-weight:700;justify-content:flex-start;text-align:left;padding:4px}" +
  ".k-note{box-shadow:0 2px 6px rgba(0,0,0,.15);border-radius:3px;color:#1d1d1b}.c-yellow{background:#fde68a}.c-blue{background:#bfdbfe}.c-green{background:#bbf7d0}.c-pink{background:#fbcfe8}.c-grey{background:#e5e7eb}" +
  ".grip{position:absolute;right:0;bottom:0;width:14px;height:14px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--muted) 50%);opacity:0}.it:hover .grip,.it.sel .grip{opacity:.5}body.connect .it{cursor:crosshair}";
const BODY = '<div id="bar" role="toolbar"><h1 id="ttl"></h1><button class="tb-btn" id="addBox">+ Box</button><button class="tb-btn" id="addNote">+ Note</button><button class="tb-btn" id="addText">+ Text</button>' +
  '<button class="tb-btn" id="connect" aria-pressed="false" title="Click one item, then another">Connect</button><select class="tb-btn" id="color" aria-label="Note color"><option value="yellow">Yellow</option><option value="blue">Blue</option><option value="green">Green</option><option value="pink">Pink</option><option value="grey">Grey</option></select>' +
  '<button class="tb-btn" id="del">Delete</button><span class="sp"></span><span class="tb-status" id="status" role="status"></span></div>' +
  '<div id="view"><div id="board"><svg id="links" aria-hidden="true"><defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor" style="fill:var(--muted)"/></marker></defs><g id="lk"></g></svg></div></div>';
const SCRIPT = "var B={items:DATA.items.slice(),arrows:DATA.arrows.slice()},board=document.getElementById('board'),lk=document.getElementById('lk'),sel=null,selA=null,connectFrom=null,busy=false,timer=null,lastSaved='',ready=!DB,gen=0;" +
  "document.getElementById('ttl').textContent=DATA.title;var NS='http://www.w3.org/2000/svg';" +
  "function byId(id){for(var i=0;i<B.items.length;i++)if(B.items[i].id===id)return B.items[i];return null}" +
  "function edge(a,b){var cx=a.x+a.w/2,cy=a.y+a.h/2,dx=b.x+b.w/2-cx,dy=b.y+b.h/2-cy;if(!dx&&!dy)return[cx,cy];var k=Math.min(Math.abs((a.w/2+6)/(dx||1e-9)),Math.abs((a.h/2+6)/(dy||1e-9)));return[cx+dx*k,cy+dy*k]}" +
  "function drawLinks(){lk.textContent='';B.arrows.forEach(function(a){var f=byId(a.from),t=byId(a.to);if(!f||!t)return;var p=edge(f,t),q=edge(t,f),d='M'+p[0]+' '+p[1]+'L'+q[0]+' '+q[1];" +
  "var h=document.createElementNS(NS,'path');h.setAttribute('d',d);h.setAttribute('class','hit');h.onclick=function(e){e.stopPropagation();selA=a.id;sel=null;draw()};lk.appendChild(h);" +
  "var l=document.createElementNS(NS,'path');l.setAttribute('d',d);l.setAttribute('marker-end','url(#head)');if(selA===a.id)l.setAttribute('class','sel');lk.appendChild(l);" +
  "if(a.label){var tx=document.createElementNS(NS,'text');tx.setAttribute('x',(p[0]+q[0])/2);tx.setAttribute('y',(p[1]+q[1])/2-6);tx.setAttribute('text-anchor','middle');tx.textContent=a.label;lk.appendChild(tx)}})}" +
  "function draw(){board.querySelectorAll('.it').forEach(function(n){n.remove()});B.items.forEach(function(it){var n=document.createElement('div');n.className='it k-'+it.kind+(it.kind==='note'?' c-'+(it.color||'yellow'):'')+(sel===it.id?' sel':'');n.dataset.id=it.id;" +
  "n.style.left=it.x+'px';n.style.top=it.y+'px';n.style.width=it.w+'px';n.style.height=it.h+'px';var s=document.createElement('span');s.textContent=it.text;n.appendChild(s);var g=document.createElement('div');g.className='grip';n.appendChild(g);board.appendChild(n)});drawLinks()}" +
  "function save(){clearTimeout(timer);timer=setTimeout(function(){var body=JSON.stringify(B);if(body===lastSaved)return;if(!ready){status('Could not read the saved board. Reload the page to change it.');return}lastSaved=body;gen++;if(!DB){status('Changes are kept only in this window');return}status('Saving…');DB.set('board','main',{items:B.items,arrows:B.arrows,updated:new Date().toISOString()}).then(function(){gen++;status('Saved')}).catch(function(e){gen++;if(e.code!=='not_found')lastSaved='';unsaved(e)})},400)}" +
  "var drag=null;board.addEventListener('pointerdown',function(e){var n=e.target.closest('.it');if(!n){sel=null;selA=null;connectFrom=null;draw();return}if(e.target.isContentEditable)return;var it=byId(n.dataset.id);" +
  "if(document.body.classList.contains('connect')){if(!connectFrom){connectFrom=it.id;sel=it.id;draw();status('Now click the item to point to')}else if(connectFrom!==it.id){B.arrows.push({id:'a'+Date.now().toString(36),from:connectFrom,to:it.id,label:''});connectFrom=null;sel=it.id;draw();save();status('Connected')}return}" +
  "sel=it.id;selA=null;busy=true;drag={it:it,n:n,sx:e.clientX,sy:e.clientY,ox:it.x,oy:it.y,ow:it.w,oh:it.h,resize:e.target.classList.contains('grip')};n.classList.add('drag','sel');board.querySelectorAll('.it.sel').forEach(function(o){if(o!==n)o.classList.remove('sel')});n.setPointerCapture(e.pointerId);e.preventDefault()});" +
  "board.addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;if(drag.resize){drag.it.w=Math.max(40,Math.round(drag.ow+dx));drag.it.h=Math.max(30,Math.round(drag.oh+dy));drag.n.style.width=drag.it.w+'px';drag.n.style.height=drag.it.h+'px'}else{drag.it.x=Math.max(0,Math.round(drag.ox+dx));drag.it.y=Math.max(0,Math.round(drag.oy+dy));drag.n.style.left=drag.it.x+'px';drag.n.style.top=drag.it.y+'px'}drawLinks()});" +
  "board.addEventListener('pointerup',function(){if(!drag)return;var moved=drag.it.x!==drag.ox||drag.it.y!==drag.oy||drag.it.w!==drag.ow||drag.it.h!==drag.oh;drag.n.classList.remove('drag');drag=null;busy=false;if(moved)save()});" +
  "board.addEventListener('dblclick',function(e){var n=e.target.closest('.it');if(!n)return;var it=byId(n.dataset.id),s=n.querySelector('span');busy=true;s.contentEditable='true';s.focus();var r=document.createRange();r.selectNodeContents(s);var w=window.getSelection();w.removeAllRanges();w.addRange(r);" +
  "s.onblur=function(){s.contentEditable='false';it.text=s.textContent.slice(0,2000);busy=false;save()};s.onkeydown=function(k){if(k.key==='Escape'||(k.key==='Enter'&&!k.shiftKey)){k.preventDefault();s.blur()}}});" +
  "function add(kind){var v=document.getElementById('view'),id='i'+Date.now().toString(36);B.items.push({id:id,kind:kind,x:Math.round(v.scrollLeft+60+Math.random()*80),y:Math.round(v.scrollTop+60+Math.random()*80),w:kind==='note'?200:kind==='text'?220:180,h:kind==='note'?120:kind==='text'?40:80,text:kind==='note'?'New note':kind==='text'?'Heading':'New box',color:kind==='note'?document.getElementById('color').value:''});sel=id;draw();save()}" +
  "document.getElementById('addBox').onclick=function(){add('box')};document.getElementById('addNote').onclick=function(){add('note')};document.getElementById('addText').onclick=function(){add('text')};" +
  "document.getElementById('connect').onclick=function(){var on=document.body.classList.toggle('connect');this.setAttribute('aria-pressed',on);connectFrom=null;status(on?'Click one item, then the one it points to':'')};" +
  "document.getElementById('color').onchange=function(){var it=sel&&byId(sel);if(it&&it.kind==='note'){it.color=this.value;draw();save()}};" +
  "function del(){if(sel){B.items=B.items.filter(function(i){return i.id!==sel});B.arrows=B.arrows.filter(function(a){return a.from!==sel&&a.to!==sel});sel=null}else if(selA){B.arrows=B.arrows.filter(function(a){return a.id!==selA});selA=null}else return;draw();save()}" +
  "document.getElementById('del').onclick=del;document.addEventListener('keydown',function(e){if(e.target.isContentEditable||/INPUT|SELECT/.test(e.target.tagName))return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();del()}});" +
  "function idle(){return !(busy||drag||timer&&lastSaved!==JSON.stringify(B))}" +
  "function fromDb(d){if(d&&Array.isArray(d.items)){var body=JSON.stringify({items:d.items,arrows:Array.isArray(d.arrows)?d.arrows:[]});if(body!==JSON.stringify(B)){B=JSON.parse(body);lastSaved=body;draw()}}}" +
  "draw();if(DB){status('Loading…');DB.get('board','main').then(function(d){fromDb(d);ready=true;status('Saved')}).catch(function(){status('Could not read the saved board. Reload the page to change it.')});setInterval(function(){if(!ready||!idle())return;var g=gen;DB.get('board','main').then(function(d){if(g===gen&&idle())fromDb(d)}).catch(function(){})},4000)}else status('Changes are kept only in this window');" +
  "window.__board={state:function(){return B}};";
