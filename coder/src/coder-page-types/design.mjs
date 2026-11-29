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
  capabilities: {},
  instructions: [
    "The design's data file is JSON: { \"title\": \"…\", \"artboards\": [ { \"name\": \"Home, phone\", \"width\": 390, \"height\": 844, \"background\": \"bg\", \"layers\": [ … ] } ] }, at most 30 artboards of at most 300 layers.",
    "Each layer: { \"kind\": \"rect|ellipse|text|button|input|image\", \"x\": 24, \"y\": 80, \"w\": 342, \"h\": 48, … } in pixels from the artboard's top left, drawn in order (later on top), with:",
    "- rect and ellipse: `fill`, `stroke`, `radius`; text: `text`, `size` (px), `weight` (400 to 800), `color`, `align` (left|center|right); button: `text`, `fill`, `color`; input: `text` (its placeholder); image: `text` (what the picture shows; drawn as a placeholder).",
    "Colors are the tokens' names (bg, surface, text, muted, accent, accentText, border) or CSS colors (#1d1d1b). Use the tokens, so an attached design system colors the design.",
    "Common sizes: phone 390×844, tablet 820×1180, desktop 1440×900. Keep a 16 to 24 px margin and an 8 px grid.",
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
        fill: colorOf(l.fill), stroke: colorOf(l.stroke), color: colorOf(l.color), radius: Math.max(0, Math.min(1000, num(l.radius, -1))),
      }));
      boards.push({ name: text(a.name, 120) || "Artboard " + (i + 1), width: W, height: H, background: colorOf(a.background, "var(--bg)"), layers });
    }
    return { data: { title: text(d.title, 120) || "Design", artboards: boards } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "design", css: CSS, body: BODY, script: SCRIPT });
  },
};

const CSS = "html,body{height:100%}body{display:flex;flex-direction:column;overflow:hidden}#bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 16px;border-bottom:1px solid var(--border);z-index:2;background:var(--bg)}#bar h1{font-size:17px;margin:0 8px 0 0}#bar .sp{flex:1}#zoom{min-width:52px;text-align:center;color:var(--muted);font-size:13px}" +
  "#view{flex:1;overflow:hidden;position:relative;cursor:grab;background:color-mix(in srgb,var(--bg) 88%,var(--text) 12%);touch-action:none}#view.pan{cursor:grabbing}#canvas{position:absolute;left:0;top:0;transform-origin:0 0}" +
  ".ab{position:absolute}.ab-name{position:absolute;top:-26px;left:0;font-size:13px;color:var(--muted);white-space:nowrap}.ab-body{position:absolute;inset:0;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.12),0 8px 30px rgba(0,0,0,.08)}" +
  ".ly{position:absolute;display:flex;align-items:center;overflow:hidden;white-space:pre-wrap;line-height:1.25}.ly.k-button{justify-content:center;font-weight:600;border-radius:var(--radius)}.ly.k-input{border:1.5px solid var(--border);background:var(--surface);color:var(--muted);padding:0 14px;border-radius:var(--radius)}" +
  ".ly.k-image{justify-content:center;color:var(--muted);font-size:13px;background:repeating-linear-gradient(45deg,var(--border) 0 2px,transparent 2px 12px);border:1px solid var(--border);border-radius:calc(var(--radius) / 2)}.ly.k-text{align-items:flex-start}";
const BODY = '<div id="bar"><h1 id="ttl"></h1><span class="sp"></span><button class="tb-btn" id="out" aria-label="Zoom out">&minus;</button><span id="zoom"></span><button class="tb-btn" id="in" aria-label="Zoom in">+</button><button class="tb-btn" id="fit">Fit</button><select class="tb-btn" id="jump" aria-label="Go to artboard"></select></div><div id="view"><div id="canvas"></div></div>';
const SCRIPT = "var cv=document.getElementById('canvas'),view=document.getElementById('view'),GAP=80,z=1,px=40,py=60,pos=[],X=0;document.getElementById('ttl').textContent=DATA.title;" +
  "DATA.artboards.forEach(function(a,i){var ab=document.createElement('div');ab.className='ab';ab.style.left=X+'px';ab.style.top='0px';ab.style.width=a.width+'px';ab.style.height=a.height+'px';pos.push([X,0,a.width,a.height]);X+=a.width+GAP;" +
  "var nm=document.createElement('div');nm.className='ab-name';nm.textContent=a.name;ab.appendChild(nm);var body=document.createElement('div');body.className='ab-body';body.style.background=a.background;" +
  "a.layers.forEach(function(l){var n=document.createElement('div');n.className='ly k-'+l.kind;n.style.left=l.x+'px';n.style.top=l.y+'px';n.style.width=l.w+'px';n.style.height=l.h+'px';" +
  "if(l.kind==='rect'||l.kind==='ellipse'){n.style.background=l.fill||'var(--surface)';if(l.stroke)n.style.border='1.5px solid '+l.stroke;n.style.borderRadius=l.kind==='ellipse'?'50%':(l.radius>=0?l.radius+'px':'0')}" +
  "else if(l.kind==='text'){n.textContent=l.text;n.style.fontSize=l.size+'px';n.style.fontWeight=l.weight;n.style.color=l.color||'var(--text)';n.style.justifyContent=l.align==='center'?'center':l.align==='right'?'flex-end':'flex-start';n.style.textAlign=l.align;if(l.size>=24)n.style.fontFamily='var(--font-heading)'}" +
  "else if(l.kind==='button'){n.textContent=l.text||'Button';n.style.background=l.fill||'var(--accent)';n.style.color=l.color||'var(--accent-text)';n.style.fontSize=(l.size||16)+'px';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}" +
  "else if(l.kind==='input'){n.textContent=l.text;n.style.fontSize=(l.size||16)+'px';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}else{n.textContent=l.text||'Image';if(l.radius>=0)n.style.borderRadius=l.radius+'px'}body.appendChild(n)});" +
  "ab.appendChild(body);cv.appendChild(ab);var o=document.createElement('option');o.value=i;o.textContent=a.name;document.getElementById('jump').appendChild(o)});" +
  "function apply(){cv.style.transform='translate('+px+'px,'+py+'px) scale('+z+')';document.getElementById('zoom').textContent=Math.round(z*100)+'%'}" +
  "function fitTo(x,y,w,h){var vw=view.clientWidth-64,vh=view.clientHeight-100;z=Math.max(.05,Math.min(2,vw/w,vh/h));px=(view.clientWidth-w*z)/2-x*z;py=(view.clientHeight-h*z)/2-y*z+12;apply()}" +
  "function fitAll(){var H=Math.max.apply(null,pos.map(function(p){return p[3]}));fitTo(0,0,X-GAP,H)}" +
  "function zoomAt(f,cx,cy){var nz=Math.max(.05,Math.min(4,z*f));px=cx-(cx-px)*nz/z;py=cy-(cy-py)*nz/z;z=nz;apply()}" +
  "document.getElementById('in').onclick=function(){zoomAt(1.25,view.clientWidth/2,view.clientHeight/2)};document.getElementById('out').onclick=function(){zoomAt(.8,view.clientWidth/2,view.clientHeight/2)};document.getElementById('fit').onclick=fitAll;" +
  "document.getElementById('jump').onchange=function(){var p=pos[+this.value];fitTo(p[0],p[1],p[2],p[3])};" +
  "view.addEventListener('wheel',function(e){e.preventDefault();var r=view.getBoundingClientRect();if(e.ctrlKey||e.metaKey||Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.shiftKey&&e.deltaMode===0&&Math.abs(e.deltaY)>=50)zoomAt(e.deltaY<0?1.1:.9,e.clientX-r.left,e.clientY-r.top);else{px-=e.deltaX;py-=e.deltaY;apply()}},{passive:false});" +
  "var pan=null;view.addEventListener('pointerdown',function(e){pan={x:e.clientX,y:e.clientY,px:px,py:py};view.classList.add('pan');view.setPointerCapture(e.pointerId)});view.addEventListener('pointermove',function(e){if(!pan)return;px=pan.px+e.clientX-pan.x;py=pan.py+e.clientY-pan.y;apply()});view.addEventListener('pointerup',function(){pan=null;view.classList.remove('pan')});" +
  "document.addEventListener('keydown',function(e){if(e.key==='+'||e.key==='=')document.getElementById('in').click();else if(e.key==='-')document.getElementById('out').click();else if(e.key==='0')fitAll()});" +
  "window.addEventListener('resize',fitAll);fitAll();";
