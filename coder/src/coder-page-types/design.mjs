// THE DESIGN TYPE: a canvas of artboards (a phone screen, a desktop page, a card), each a set of layers: rectangles, ellipses,
// text, buttons, inputs and image placeholders, placed in pixels. Drag the canvas to move around, the wheel or + and − to
// zoom, Fit to see every artboard. Colors can be the tokens' names (accent, surface, text, muted, border, bg), so a design
// with a design system attached takes its colors, type and corners.
import { shell, text, num, arr, cssValue, tokenName, kebab, TOKEN_NAMES } from "./base.mjs";

export const LAYER_KINDS = Object.freeze(["rect", "ellipse", "text", "button", "input", "image"]);
/** A color from the data: a token's name (accent -> var(--accent); a design system's own color as $brand -> var(--brand)), or a plain CSS color. */
export function colorOf(v, dflt = "") {
  const s = String(v == null ? "" : v).trim();
  if (!s) return dflt;
  const name = s.startsWith("$") ? tokenName(s.slice(1)) : TOKEN_NAMES.includes(s) ? s : "";
  if (name) return "var(--" + kebab(name) + ")";
  return cssValue(s, 60) || dflt;
}
export const design = {
  id: "design",
  name: "Design",
  description: "A canvas of artboards (screens, pages, cards) built from layers. Takes a design system.",
  designSystems: true,
  // (2026-12-01: the owner and editors change elements on the page, which saves its data file (user, artifact); each
  // artboard exports as PNG or PDF (downloads).)
  capabilities: { user: {}, artifact: {}, downloads: {} },
  instructions: [
    "The design's data file is JSON: { \"title\": \"…\", \"artboards\": [ { \"name\": \"Home, phone\", \"width\": 390, \"height\": 844, \"background\": \"bg\", \"layers\": [ … ] } ] }, at most 30 artboards of at most 300 layers.",
    "Each layer: { \"kind\": \"rect|ellipse|text|button|input|image\", \"x\": 24, \"y\": 80, \"w\": 342, \"h\": 48, … } in pixels from the artboard's top left, drawn in order (later on top), with:",
    "- rect and ellipse: `fill`, `stroke`, `radius`; text: `text`, `size` (px), `weight` (400 to 800), `color`, `align` (left|center|right); button: `text`, `fill`, `color`; input: `text` (its placeholder); image: `text` (what the picture shows; drawn as a placeholder).",
    "Colors are the tokens' names (bg, surface, text, muted, accent, accentText, border) or CSS colors (#1d1d1b). Use the tokens, so an attached design system colors the design.",
    "Common sizes: phone 390×844, tablet 820×1180, desktop 1440×900. Keep a 16 to 24 px margin and an 8 px grid.",
    "On the page, the owner and editors select an element on an artboard and change it, and their edits save to this data file automatically (a new version). Read the page before you publish its data again, so their edits are not lost. Each artboard exports as PNG or PDF.",
  ].join("\n"),
  sample: {
    title: "Sign-in screens",
    artboards: [
      { name: "Sign in, phone", width: 390, height: 844, background: "bg", layers: [
        { kind: "text", x: 24, y: 120, w: 342, h: 44, text: "Welcome back", size: 34, weight: 700 },
        { kind: "text", x: 24, y: 170, w: 342, h: 24, text: "Sign in to keep going.", size: 17, color: "muted" },
        { kind: "input", x: 24, y: 240, w: 342, h: 52, text: "Email" }, { kind: "input", x: 24, y: 308, w: 342, h: 52, text: "Password" },
        { kind: "button", x: 24, y: 388, w: 342, h: 52, text: "Sign in" },
        { kind: "text", x: 24, y: 460, w: 342, h: 24, text: "Forgot your password?", size: 15, color: "accent", align: "center" } ] },
      { name: "Signed in, phone", width: 390, height: 844, background: "bg", layers: [
        { kind: "rect", x: 0, y: 0, w: 390, h: 220, fill: "accent", radius: 0 }, { kind: "ellipse", x: 24, y: 96, w: 72, h: 72, fill: "surface" },
        { kind: "text", x: 112, y: 112, w: 254, h: 40, text: "Hi, Sam", size: 28, weight: 700, color: "accentText" },
        { kind: "rect", x: 24, y: 252, w: 342, h: 140, fill: "surface", stroke: "border", radius: 16 }, { kind: "image", x: 40, y: 268, w: 108, h: 108, text: "Chart" },
        { kind: "text", x: 164, y: 284, w: 190, h: 60, text: "Your week: 12 tasks done", size: 17, weight: 600 } ] },
    ],
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the design's data must be a JSON object with title and artboards" };
    if (!Array.isArray(d.artboards) || !d.artboards.length) return { error: "the design needs `artboards`: a list of at least one artboard" };
    if (d.artboards.length > 30) return { error: "a design has at most 30 artboards" };
    const boards = [];
    for (const [i, a] of d.artboards.entries()) {
      if (!a || typeof a !== "object") return { error: "artboard " + (i + 1) + " is not an object" };
      if (arr(a.layers, 1000).length > 300) return { error: "an artboard has at most 300 layers" };
      const W = Math.max(40, Math.min(4000, Math.round(num(a.width, 390)))), H = Math.max(40, Math.min(6000, Math.round(num(a.height, 844))));
      const layers = arr(a.layers, 300).filter((l) => l && typeof l === "object").map((l) => ({
        kind: LAYER_KINDS.includes(l.kind) ? l.kind : "rect", x: Math.round(num(l.x, 0)), y: Math.round(num(l.y, 0)), w: Math.max(1, Math.round(num(l.w, 100))), h: Math.max(1, Math.round(num(l.h, 40))),
        text: text(l.text, 1000), size: Math.max(6, Math.min(200, num(l.size, 16))), weight: Math.max(100, Math.min(900, Math.round(num(l.weight, 400) / 100) * 100)), align: ["left", "center", "right"].includes(l.align) ? l.align : "left",
        fill: colorOf(l.fill), stroke: colorOf(l.stroke), color: colorOf(l.color), radius: num(l.radius, -1) < 0 ? -1 : Math.min(1000, num(l.radius)),
      }));
      boards.push({ name: text(a.name, 120) || "Artboard " + (i + 1), width: W, height: H, background: colorOf(a.background, "var(--bg)"), layers });
    }
    return { data: { title: text(d.title, 120) || "Design", artboards: boards } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "design", css: CSS, body: BODY, script: SCRIPT });
  },
};

// THE VIEWER (2026-12-01, "Design pages: edit and export"; Claude Code's design canvas: "Open the published artifact in a
// desktop browser to review the artboards. Select an element on an artboard and change it, and your edits save automatically.
// You can export each artboard as PNG or PDF."):
// - Review: drag to move around, the wheel or + and − to zoom, Fit, and the artboard picker.
// - Edit (the owner and editors only, asked through the user capability): click an element to select it; its panel changes
//   its text, place, size and colors. Each change saves the page's data file a moment later (the artifact capability's
//   publishData, pinned to the version the edit was built on, so a newer version saved elsewhere is never overwritten).
//   Viewers, and the page opened anywhere else, only review.
// - Export: PNG and PDF of the chosen artboard (the selected element's, else the picker's), drawn in the page on a canvas;
//   the PDF is written in the page too (one page, the artboard's size, the picture inside), handed over with downloads.
const CSS = "html,body{height:100%}body{display:flex;flex-direction:column;overflow:hidden}#bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 16px;border-bottom:1px solid var(--border);z-index:2;background:var(--bg)}#bar h1{font-size:17px;margin:0 8px 0 0}#bar .sp{flex:1}#zoom{min-width:52px;text-align:center;color:var(--muted);font-size:13px}" +
  "#main{flex:1;display:flex;min-height:0;position:relative}" +
  "#view{flex:1;overflow:hidden;position:relative;cursor:grab;background:color-mix(in srgb,var(--bg) 88%,var(--text) 12%);touch-action:none}#view.pan{cursor:grabbing}#view.edit .ly{cursor:pointer}#canvas{position:absolute;left:0;top:0;transform-origin:0 0}" +
  ".ab{position:absolute}.ab-name{position:absolute;top:-26px;left:0;font-size:13px;color:var(--muted);white-space:nowrap}.ab-body{position:absolute;inset:0;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.12),0 8px 30px rgba(0,0,0,.08)}" +
  ".ly{position:absolute;display:flex;align-items:center;overflow:hidden;white-space:pre-wrap;line-height:1.25}.ly.k-button{justify-content:center;font-weight:600;border-radius:var(--radius)}.ly.k-input{border:1.5px solid var(--border);background:var(--surface);color:var(--muted);padding:0 14px;border-radius:var(--radius)}" +
  ".ly.k-image{justify-content:center;color:var(--muted);font-size:13px;background:repeating-linear-gradient(45deg,var(--border) 0 2px,transparent 2px 12px);border:1px solid var(--border);border-radius:calc(var(--radius) / 2)}.ly.k-text{align-items:flex-start}" +
  ".ly.sel{outline:2px solid var(--accent);outline-offset:1px}" +
  "#panel{width:260px;flex:none;border-left:1px solid var(--border);background:var(--bg);overflow:auto;padding:12px 14px;font-size:13px}#panel[hidden]{display:none}#panel h2{font-size:14px;margin:0 0 10px;display:flex;align-items:center;gap:8px}#panel h2 span{flex:1}" +
  "#panel label{display:block;margin:0 0 8px;color:var(--muted)}#panel label[hidden]{display:none}#panel input,#panel select,#panel textarea{display:block;width:100%;margin-top:3px;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:6px;padding:5px 7px;font-size:13px}#panel textarea{min-height:56px;resize:vertical}" +
  "#panel .row{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}" +
  "@media (max-width:640px){#panel{position:absolute;left:0;right:0;bottom:0;width:auto;max-height:50%;border-left:0;border-top:1px solid var(--border)}}";
const FIELD = (id, label, kinds, input) => '<label id="l-' + id + '" data-k="' + kinds + '">' + label + input + "</label>";
const NUM = (id) => '<input id="f-' + id + '" type="number" step="1">';
const COLOR = (id) => '<input id="f-' + id + '" type="text" spellcheck="false" placeholder="accent, #1d1d1b">';
const BODY = '<div id="bar"><h1 id="ttl"></h1><span class="tb-status" id="status" role="status"></span><span class="sp"></span><button class="tb-btn" id="out" aria-label="Zoom out">&minus;</button><span id="zoom"></span><button class="tb-btn" id="in" aria-label="Zoom in">+</button><button class="tb-btn" id="fit">Fit</button><select class="tb-btn" id="jump" aria-label="Go to artboard"></select>' +
  '<button class="tb-btn" id="png" title="Export this artboard as PNG">PNG</button><button class="tb-btn" id="pdf" title="Export this artboard as PDF">PDF</button></div>' +
  '<div id="main"><div id="view"><div id="canvas"></div></div><aside id="panel" hidden aria-label="Selected element"><h2><span id="p-kind"></span><button class="tb-btn" id="p-close" aria-label="Deselect">&times;</button></h2>' +
  FIELD("text", "Text", "text button input image", '<textarea id="f-text"></textarea>') +
  '<div class="row">' + FIELD("x", "X", "all", NUM("x")) + FIELD("y", "Y", "all", NUM("y")) + FIELD("w", "Width", "all", NUM("w")) + FIELD("h", "Height", "all", NUM("h")) + "</div>" +
  '<div class="row">' + FIELD("size", "Size", "text button input", NUM("size")) + FIELD("weight", "Weight", "text", '<select id="f-weight">' + [100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => "<option>" + w + "</option>").join("") + "</select>") + "</div>" +
  FIELD("align", "Align", "text", '<select id="f-align"><option>left</option><option>center</option><option>right</option></select>') +
  FIELD("fill", "Fill", "rect ellipse button", COLOR("fill")) + FIELD("stroke", "Stroke", "rect ellipse", COLOR("stroke")) + FIELD("color", "Text color", "text button", COLOR("color")) +
  FIELD("radius", "Corner radius", "rect button input image", NUM("radius")) + "</aside></div>";
const SCRIPT = String.raw`var cv=document.getElementById('canvas'),view=document.getElementById('view'),panel=document.getElementById('panel'),jump=document.getElementById('jump'),GAP=80,z=1,px=40,py=60,pos=[],X=0,nodes=[],sel=null,editable=false,ART=null,ver=0,timer=0,saving=false,again=false;
function $(id){return document.getElementById(id)}
$('ttl').textContent=DATA.title;
var TOK=['bg','surface','text','muted','accent','accentText','border'];
function kebab(k){return String(k).replace(/[A-Z]/g,function(m){return '-'+m.toLowerCase()})}
function camel(k){return String(k).replace(/-([a-z])/g,function(m,c){return c.toUpperCase()})}
/* A color as typed (a token's name, $name for a design system's own, or a CSS color) -> what the layer draws with; null when it can't be used. */
function colorIn(v){var s=String(v==null?'':v).trim();if(!s)return '';var n=s.charAt(0)==='$'?s.slice(1):TOK.indexOf(s)>=0?s:'';if(n)return /^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(n)?'var(--'+kebab(n)+')':null;return s.length<=60&&/^[#\w\s,.%()'"+-]+$/.test(s)?s:null}
/* ...and back, for the panel and the data file: var(--accent-text) -> accentText; a design system's own -> $name. */
function colorOut(v){var m=/^var\(--([a-z0-9-]+)\)$/.exec(String(v||''));if(!m)return v||'';var n=camel(m[1]);return TOK.indexOf(n)>=0?n:'$'+n}
function draw(n,l){n.className='ly k-'+l.kind+(sel&&sel.l===l?' sel':'');n.removeAttribute('style');n.textContent='';n.style.left=l.x+'px';n.style.top=l.y+'px';n.style.width=l.w+'px';n.style.height=l.h+'px';
if(l.kind==='rect'||l.kind==='ellipse'){n.style.background=l.fill||'var(--surface)';if(l.stroke)n.style.border='1.5px solid '+l.stroke;n.style.borderRadius=l.kind==='ellipse'?'50%':(l.radius>=0?l.radius+'px':'0')}
else if(l.kind==='text'){n.textContent=l.text;n.style.fontSize=l.size+'px';n.style.fontWeight=l.weight;n.style.color=l.color||'var(--text)';n.style.justifyContent=l.align==='center'?'center':l.align==='right'?'flex-end':'flex-start';n.style.textAlign=l.align;if(l.size>=24)n.style.fontFamily='var(--font-heading)'}
else if(l.kind==='button'){n.textContent=l.text||'Button';n.style.background=l.fill||'var(--accent)';n.style.color=l.color||'var(--accent-text)';n.style.fontSize=(l.size||16)+'px';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}
else if(l.kind==='input'){n.textContent=l.text;n.style.fontSize=(l.size||16)+'px';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}else{n.textContent=l.text||'Image';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}}
DATA.artboards.forEach(function(a,i){var ab=document.createElement('div');ab.className='ab';ab.style.left=X+'px';ab.style.top='0px';ab.style.width=a.width+'px';ab.style.height=a.height+'px';pos.push([X,0,a.width,a.height]);X+=a.width+GAP;
var nm=document.createElement('div');nm.className='ab-name';nm.textContent=a.name;ab.appendChild(nm);var body=document.createElement('div');body.className='ab-body';body.style.background=a.background;nodes.push([]);
a.layers.forEach(function(l,j){var n=document.createElement('div');n.setAttribute('data-a',i);n.setAttribute('data-l',j);draw(n,l);body.appendChild(n);nodes[i].push(n)});
ab.appendChild(body);cv.appendChild(ab);var o=document.createElement('option');o.value=i;o.textContent=a.name;jump.appendChild(o)});
function apply(){cv.style.transform='translate('+px+'px,'+py+'px) scale('+z+')';$('zoom').textContent=Math.round(z*100)+'%'}
function fitTo(x,y,w,h){var vw=view.clientWidth-64,vh=view.clientHeight-100;z=Math.max(.05,Math.min(2,vw/w,vh/h));px=(view.clientWidth-w*z)/2-x*z;py=(view.clientHeight-h*z)/2-y*z+12;apply()}
function fitAll(){var H=Math.max.apply(null,pos.map(function(p){return p[3]}));fitTo(0,0,X-GAP,H)}
function zoomAt(f,cx,cy){var nz=Math.max(.05,Math.min(4,z*f));px=cx-(cx-px)*nz/z;py=cy-(cy-py)*nz/z;z=nz;apply()}
$('in').onclick=function(){zoomAt(1.25,view.clientWidth/2,view.clientHeight/2)};$('out').onclick=function(){zoomAt(.8,view.clientWidth/2,view.clientHeight/2)};$('fit').onclick=fitAll;
jump.onchange=function(){var p=pos[+this.value];fitTo(p[0],p[1],p[2],p[3])};
view.addEventListener('wheel',function(e){e.preventDefault();var r=view.getBoundingClientRect();if(e.ctrlKey||e.metaKey||Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.shiftKey&&e.deltaMode===0&&Math.abs(e.deltaY)>=50)zoomAt(e.deltaY<0?1.1:.9,e.clientX-r.left,e.clientY-r.top);else{px-=e.deltaX;py-=e.deltaY;apply()}},{passive:false});
var pan=null;view.addEventListener('pointerdown',function(e){var t=e.target&&e.target.closest?e.target.closest('.ly'):null;pan={x:e.clientX,y:e.clientY,px:px,py:py,t:t,moved:false};view.classList.add('pan');try{view.setPointerCapture(e.pointerId)}catch(x){}});
view.addEventListener('pointermove',function(e){if(!pan)return;if(Math.abs(e.clientX-pan.x)+Math.abs(e.clientY-pan.y)>4)pan.moved=true;px=pan.px+e.clientX-pan.x;py=pan.py+e.clientY-pan.y;apply()});
view.addEventListener('pointerup',function(){var p=pan;pan=null;view.classList.remove('pan');if(p&&!p.moved&&editable){if(p.t)select(+p.t.getAttribute('data-a'),+p.t.getAttribute('data-l'));else select(-1)}});
function typing(e){var t=e.target;return t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){if(typing(e))e.target.blur();return select(-1)}if(typing(e))return;if(e.key==='+'||e.key==='=')$('in').click();else if(e.key==='-')$('out').click();else if(e.key==='0')fitAll()});
window.addEventListener('resize',fitAll);fitAll();
/* SELECT AND CHANGE */
var F=['text','x','y','w','h','size','weight','align','fill','stroke','color','radius'];
function select(a,j){if(sel)nodes[sel.a][sel.j].classList.remove('sel');sel=a>=0?{a:a,j:j,l:DATA.artboards[a].layers[j]}:null;if(!sel){panel.hidden=true;return}
nodes[a][j].classList.add('sel');jump.value=a;var l=sel.l;$('p-kind').textContent=l.kind.charAt(0).toUpperCase()+l.kind.slice(1)+' on '+DATA.artboards[a].name;
F.forEach(function(k){var lab=$('l-'+k),ks=lab.getAttribute('data-k');lab.hidden=!(ks==='all'||ks.split(' ').indexOf(l.kind)>=0);var f=$('f-'+k),v=l[k];f.value=k==='fill'||k==='stroke'||k==='color'?colorOut(v):k==='radius'?(v>=0?v:0):v==null?'':v});panel.hidden=false}
$('p-close').onclick=function(){select(-1)};
F.forEach(function(k){var f=$('f-'+k);f.addEventListener(f.tagName==='SELECT'?'change':'input',function(){if(!sel||!editable)return;var l=sel.l,v=f.value;
if(k==='fill'||k==='stroke'||k==='color'){var c=colorIn(v);if(c===null){f.setAttribute('aria-invalid','true');return}f.removeAttribute('aria-invalid');l[k]=c}
else if(k==='text')l.text=String(v).slice(0,1000);else if(k==='align')l.align=v;
else{var x=Number(v);if(v===''||!isFinite(x))return;x=Math.round(x);if(k==='w'||k==='h')x=Math.max(1,x);if(k==='size')x=Math.max(6,Math.min(200,x));if(k==='weight')x=Math.max(100,Math.min(900,x));if(k==='radius')x=Math.max(0,Math.min(1000,x));l[k]=x}
draw(nodes[sel.a][sel.j],l);changed()})});
/* The data file as the type keeps it: token names back in place of their CSS. */
function toData(){return{title:DATA.title,artboards:DATA.artboards.map(function(a){return{name:a.name,width:a.width,height:a.height,background:colorOut(a.background),layers:a.layers.map(function(l){var o={kind:l.kind,x:l.x,y:l.y,w:l.w,h:l.h};if(l.text)o.text=l.text;if(l.kind==='text'||l.kind==='button'||l.kind==='input')o.size=l.size;if(l.kind==='text'){o.weight=l.weight;o.align=l.align}['fill','stroke','color'].forEach(function(k){if(l[k])o[k]=colorOut(l[k])});if(l.radius>=0)o.radius=l.radius;return o})}})}}
function changed(){status('Edited');clearTimeout(timer);timer=setTimeout(save,600)}
function save(){if(!ART||!editable)return;if(saving){again=true;return}saving=true;status('Saving…');
ART.publishData(toData(),ver).then(function(v){ver=v.version;saving=false;status('Saved');if(again){again=false;save()}},function(e){saving=false;again=false;if(e&&e.code==='conflict'){editable=false;view.classList.remove('edit');select(-1);status('A newer version was saved elsewhere. Reload to see it; your last change was not saved.')}else status('Not saved: '+((e&&e.message)||'error'))})}
window.__design={toData:toData,select:select,version:function(){return ver},editable:function(){return editable}};
if(window.claude&&window.claude.use)Promise.all([window.claude.use('user'),window.claude.use('artifact')]).then(function(r){if(!r[0]||!r[1])return null;return r[0].canEdit().then(function(ok){if(!ok)return null;return r[1].version().then(function(v){ver=Number(v&&v.version)||1;ART=r[1];editable=true;view.classList.add('edit');status('Select an element to change it')})})}).catch(function(){});
/* EXPORT: the artboard drawn on a canvas from the elements' own styles */
function current(){return sel?sel.a:+jump.value||0}
function rr(g,x,y,w,h,r){r=Math.max(0,Math.min(r,w/2,h/2));g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function lines(g,t,max){var out=[];String(t).split('\n').forEach(function(p){var ws=p.split(' '),cur='';ws.forEach(function(w){var s=cur?cur+' '+w:w;if(cur&&g.measureText(s).width>max){out.push(cur);cur=w}else cur=s});out.push(cur)});return out}
function paint(ai,scale){var a=DATA.artboards[ai],c=document.createElement('canvas');c.width=Math.round(a.width*scale);c.height=Math.round(a.height*scale);var g=c.getContext('2d');g.scale(scale,scale);
var body=cv.children[ai].lastChild;g.fillStyle=getComputedStyle(body).backgroundColor;g.fillRect(0,0,a.width,a.height);
a.layers.forEach(function(l,j){var n=nodes[ai][j],s=getComputedStyle(n),r=l.kind==='ellipse'?Math.max(l.w,l.h):parseFloat(s.borderTopLeftRadius)||0,bw=parseFloat(s.borderTopWidth)||0;
g.save();rr(g,l.x,l.y,l.w,l.h,r);g.clip();var bg=s.backgroundColor;if(bg&&bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent'){g.fillStyle=bg;g.fill()}
if(l.kind==='image'){g.strokeStyle=s.borderTopColor;g.lineWidth=2;for(var d=-l.h;d<l.w;d+=12){g.beginPath();g.moveTo(l.x+d,l.y+l.h);g.lineTo(l.x+d+l.h,l.y);g.stroke()}}
if(bw){g.lineWidth=bw*2;g.strokeStyle=s.borderTopColor;rr(g,l.x,l.y,l.w,l.h,r);g.stroke()}
var t=n.textContent;if(t){var fs=parseFloat(s.fontSize)||16,pad=parseFloat(s.paddingLeft)||0;g.font=s.fontWeight+' '+fs+'px '+s.fontFamily;g.fillStyle=s.color;g.textBaseline='middle';
var al=l.kind==='text'?l.align:l.kind==='input'?'left':'center',ls=lines(g,t,l.w-pad*2),lh=fs*1.25,top=l.kind==='text'?l.y+lh/2:l.y+l.h/2-(ls.length-1)*lh/2;g.textAlign=al;
var tx=al==='center'?l.x+l.w/2:al==='right'?l.x+l.w-pad:l.x+pad;ls.forEach(function(line,k){g.fillText(line,tx,top+k*lh)})}g.restore()});return c}
function fileName(ai,ext){return (String(DATA.artboards[ai].name).replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-')||'artboard')+'.'+ext}
function bytes(s){var b=new Uint8Array(s.length);for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b}
/* A one-page PDF: the artboard's size in points, its picture (a JPEG) filling the page. */
function pdfOf(jpg,W,H,pw,ph){var parts=[],len=0,offs=[];function add(x){var b=typeof x==='string'?bytes(x):x;parts.push(b);len+=b.length}function obj(n,body){offs[n]=len;add(n+' 0 obj\n'+body+'\nendobj\n')}
add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,'<</Type/Pages/Kids[3 0 R]/Count 1>>');obj(3,'<</Type/Page/Parent 2 0 R/MediaBox[0 0 '+W+' '+H+']/Resources<</XObject<</Im0 5 0 R>>>>/Contents 4 0 R>>');
var cs='q '+W+' 0 0 '+H+' 0 0 cm /Im0 Do Q';obj(4,'<</Length '+cs.length+'>>\nstream\n'+cs+'\nendstream');
offs[5]=len;add('5 0 obj\n<</Type/XObject/Subtype/Image/Width '+pw+'/Height '+ph+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+jpg.length+'>>\nstream\n');add(jpg);add('\nendstream\nendobj\n');
var x=len,t='xref\n0 6\n0000000000 65535 f \n';for(var i=1;i<=5;i++)t+=('000000000'+offs[i]).slice(-10)+' 00000 n \n';add(t+'trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n'+x+'\n%%EOF\n');
var out=new Uint8Array(len),o=0;parts.forEach(function(p){out.set(p,o);o+=p.length});return out}
$('png').onclick=function(){var ai=current(),c=paint(ai,2);c.toBlob(function(b){dl(fileName(ai,'png'),b,'image/png')},'image/png')};
$('pdf').onclick=function(){var ai=current(),a=DATA.artboards[ai],c=paint(ai,2),u=c.toDataURL('image/jpeg',0.92);dl(fileName(ai,'pdf'),new Blob([pdfOf(bytes(atob(u.split(',')[1])),a.width,a.height,c.width,c.height)],{type:'application/pdf'}),'application/pdf')};
window.__design.paint=paint;window.__design.pdfOf=pdfOf;`;

