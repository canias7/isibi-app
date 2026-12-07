// THE MOTION TYPE (2026-12-07; Claude Code's `/motion [brief]`: "Make a new animation from your brief as a Claude Motion
// artifact", and its Motion template). An animation made from code: a stage of layers (shapes and text), each moved by
// keyframes on one timeline, played on the page with play / pause, a scrubber and loop. The page builds every frame from
// the data with requestAnimationFrame; nothing in the data runs. With "reduce motion" set, it opens paused.
import { shell, text, num, arr, cssValue } from "./base.mjs";

export const LAYER_KINDS = Object.freeze(["rect", "circle", "text"]);
export const EASINGS = Object.freeze(["linear", "ease-in", "ease-out", "ease-in-out"]);
export const TOKEN_COLORS = Object.freeze(["bg", "surface", "text", "muted", "accent", "accentText", "border"]);
export const MAX_LAYERS = 100;
export const MAX_KEYS = 60;
const PROPS = ["x", "y", "scale", "rotate", "opacity"];

/** A color from the data: a token name (accent …) as var(--accent), or a plain CSS color; else the fallback. */
export function colorOf(v, dflt) {
  const s = String(v == null ? "" : v).trim();
  if (TOKEN_COLORS.includes(s)) return "var(--" + s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()) + ")";
  return /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%]+\))$/.test(s) ? cssValue(s, 60) : dflt;
}

export const motion = {
  id: "motion",
  name: "Motion",
  description: "An animation made from code: shapes and text moved by keyframes on a timeline, with play, pause and a scrubber.",
  designSystems: false,
  capabilities: {},
  instructions: [
    "The animation's data file is JSON: { \"title\": \"…\", \"width\": 960, \"height\": 540, \"duration\": 6, \"loop\": true, \"background\": \"bg\", \"layers\": [ … ] }, at most " + MAX_LAYERS + " layers; duration in seconds (0.5 to 120).",
    "- each layer: { \"id\": \"a\", \"kind\": \"rect|circle|text\", \"text\": \"…\" (text only), \"w\": 120, \"h\": 80, \"size\": 32 (text's font size), \"color\": \"accent\", \"radius\": 12, \"ease\": \"linear|ease-in|ease-out|ease-in-out\", \"keys\": [ … ] }.",
    "- each key (at most " + MAX_KEYS + " per layer, any order): { \"t\": 0, \"x\": 100, \"y\": 200, \"scale\": 1, \"rotate\": 0, \"opacity\": 1 } — t in seconds; x and y are the layer's center in stage pixels; a value left out keeps the one before. Between keys the values move with the layer's ease.",
    "- colors: a token name (bg, surface, text, muted, accent, accentText, border: they follow light and dark) or a hex color.",
    "Tell one idea per few seconds; layers drawn later are on top. Keep text short and large enough to read (24 px or more on a 960 px stage).",
  ].join("\n"),
  sample: {
    title: "Deploy pipeline",
    width: 960, height: 540, duration: 6, loop: true, background: "bg",
    layers: [
      { id: "t", kind: "text", text: "From commit to live", size: 40, color: "text", keys: [{ t: 0, x: 480, y: 90, opacity: 0 }, { t: 0.8, opacity: 1 }] },
      { id: "a", kind: "rect", w: 200, h: 90, radius: 14, color: "surface", keys: [{ t: 0.4, x: 180, y: 290, scale: 0.6, opacity: 0 }, { t: 1.2, scale: 1, opacity: 1 }] },
      { id: "al", kind: "text", text: "Commit", size: 26, color: "text", keys: [{ t: 0.4, x: 180, y: 290, opacity: 0 }, { t: 1.2, opacity: 1 }] },
      { id: "b", kind: "rect", w: 200, h: 90, radius: 14, color: "surface", keys: [{ t: 1.6, x: 480, y: 290, scale: 0.6, opacity: 0 }, { t: 2.4, scale: 1, opacity: 1 }] },
      { id: "bl", kind: "text", text: "Tests", size: 26, color: "text", keys: [{ t: 1.6, x: 480, y: 290, opacity: 0 }, { t: 2.4, opacity: 1 }] },
      { id: "c", kind: "rect", w: 200, h: 90, radius: 14, color: "accent", keys: [{ t: 2.8, x: 780, y: 290, scale: 0.6, opacity: 0 }, { t: 3.6, scale: 1, opacity: 1 }] },
      { id: "cl", kind: "text", text: "Live", size: 26, color: "accentText", keys: [{ t: 2.8, x: 780, y: 290, opacity: 0 }, { t: 3.6, opacity: 1 }] },
      { id: "dot", kind: "circle", w: 26, h: 26, color: "accent", ease: "ease-in-out", keys: [{ t: 1.2, x: 180, y: 390, opacity: 0 }, { t: 1.4, opacity: 1 }, { t: 2.6, x: 480 }, { t: 3.8, x: 780 }, { t: 4.4, opacity: 1 }, { t: 5, opacity: 0 }] },
    ],
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the animation's data must be a JSON object with layers" };
    if (!Array.isArray(d.layers)) return { error: "the animation needs `layers`: a list of shapes and text" };
    if (d.layers.length > MAX_LAYERS) return { error: "an animation has at most " + MAX_LAYERS + " layers" };
    const width = Math.max(160, Math.min(3840, Math.round(num(d.width, 960)))), height = Math.max(90, Math.min(2160, Math.round(num(d.height, 540))));
    const duration = Math.max(0.5, Math.min(120, num(d.duration, 5)));
    const seen = new Set(), layers = [];
    for (const [i, l] of d.layers.entries()) {
      if (!l || typeof l !== "object") continue;
      let id = text(l.id, 40) || "l" + (i + 1);
      while (seen.has(id)) id += "_";
      seen.add(id);
      const kind = LAYER_KINDS.includes(l.kind) ? l.kind : "rect";
      const keys = arr(l.keys, MAX_KEYS).filter((k) => k && typeof k === "object").map((k) => {
        const o = { t: Math.max(0, Math.min(duration, num(k.t, 0))) };
        for (const p of PROPS) if (k[p] !== undefined && Number.isFinite(Number(k[p]))) o[p] = Number(k[p]);
        return o;
      }).sort((a, b) => a.t - b.t);
      if (!keys.length) keys.push({ t: 0, x: width / 2, y: height / 2 });
      layers.push({
        id, kind, text: kind === "text" ? text(l.text, 300) : "",
        w: Math.max(1, Math.min(4000, Math.round(num(l.w, kind === "circle" ? 60 : 120)))), h: Math.max(1, Math.min(4000, Math.round(num(l.h, kind === "circle" ? 60 : 80)))),
        size: Math.max(6, Math.min(400, Math.round(num(l.size, 32)))), radius: Math.max(0, Math.min(2000, Math.round(num(l.radius, 0)))),
        color: colorOf(l.color, kind === "text" ? "var(--text)" : "var(--accent)"), ease: EASINGS.includes(l.ease) ? l.ease : "ease-in-out", keys,
      });
    }
    return { data: { title: text(d.title, 120) || "Animation", width, height, duration, loop: d.loop !== false, background: colorOf(d.background, "var(--bg)"), layers } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "motion", css: CSS, body: BODY, script: SCRIPT });
  },
};

/** A layer's values at time t (seconds): each property from the keys around t, eased; the same code runs in the page. */
export function frameAt(layer, t) {
  var out = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }, props = ["x", "y", "scale", "rotate", "opacity"];
  var ease = function (e, p) { return e === "linear" ? p : e === "ease-in" ? p * p : e === "ease-out" ? 1 - (1 - p) * (1 - p) : p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; };
  for (var i = 0; i < props.length; i++) {
    var k = props[i], prev = null, next = null;
    for (var j = 0; j < layer.keys.length; j++) { var key = layer.keys[j]; if (key[k] === undefined) continue; if (key.t <= t) prev = key; else if (!next) next = key; }
    if (!prev && !next) continue;
    if (!prev) { out[k] = next[k]; continue; }
    if (!next || next.t === prev.t) { out[k] = prev[k]; continue; }
    out[k] = prev[k] + (next[k] - prev[k]) * ease(layer.ease, (t - prev.t) / (next.t - prev.t));
  }
  return out;
}

const CSS = "html,body{height:100%}body{display:flex;flex-direction:column;overflow:hidden}#bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 16px;border-bottom:1px solid var(--border)}#bar h1{font-size:17px;margin:0 8px 0 0}" +
  "#seek{flex:1;min-width:120px;accent-color:var(--accent)}#time{font-variant-numeric:tabular-nums;min-width:86px;text-align:right}#wrap{flex:1;display:flex;align-items:center;justify-content:center;padding:16px;min-height:0}" +
  "#stage{position:relative;overflow:hidden;border:1px solid var(--border);border-radius:var(--radius);transform-origin:0 0;flex:none}.ly{position:absolute;left:0;top:0;display:flex;align-items:center;justify-content:center;will-change:transform,opacity;white-space:nowrap}.ly.k-text{font-weight:700;font-family:var(--font-heading)}";
const BODY = '<div id="bar" role="toolbar"><h1 id="ttl"></h1><button class="tb-btn" id="play" aria-label="Play">Play</button><input id="seek" type="range" min="0" step="0.01" aria-label="Time">' +
  '<span class="tb-status" id="time"></span><button class="tb-btn" id="loop" aria-pressed="true">Loop</button><span class="tb-status" id="status" role="status"></span></div><div id="wrap"><div id="sizer"><div id="stage"></div></div></div>';
const SCRIPT = "var frameAt=" + frameAt.toString() + ";" +
  "var D=DATA,st=document.getElementById('stage'),seek=document.getElementById('seek'),pb=document.getElementById('play'),lb=document.getElementById('loop'),t=0,playing=false,last=0,loop=D.loop,nodes=[];" +
  "document.getElementById('ttl').textContent=D.title;st.style.width=D.width+'px';st.style.height=D.height+'px';st.style.background=D.background;seek.max=D.duration;lb.setAttribute('aria-pressed',loop);" +
  "D.layers.forEach(function(l){var n=document.createElement('div');n.className='ly k-'+l.kind;if(l.kind==='text'){n.textContent=l.text;n.style.fontSize=l.size+'px';n.style.color=l.color}else{n.style.width=l.w+'px';n.style.height=l.h+'px';n.style.background=l.color;n.style.borderRadius=l.kind==='circle'?'50%':l.radius+'px'}st.appendChild(n);nodes.push(n)});" +
  "function fit(){var w=document.getElementById('wrap'),s=Math.min((w.clientWidth-32)/D.width,(w.clientHeight-32)/D.height,1);s=s>0?s:1;st.style.transform='scale('+s+')';var z=document.getElementById('sizer');z.style.width=D.width*s+'px';z.style.height=D.height*s+'px'}" +
  "function paint(){D.layers.forEach(function(l,i){var f=frameAt(l,t),n=nodes[i];n.style.transform='translate('+f.x+'px,'+f.y+'px) translate(-50%,-50%) rotate('+f.rotate+'deg) scale('+f.scale+')';n.style.opacity=Math.max(0,Math.min(1,f.opacity))});seek.value=t;document.getElementById('time').textContent=t.toFixed(1)+' / '+D.duration.toFixed(1)+' s'}" +
  "function tick(now){if(!playing)return;t+=(now-last)/1000;last=now;if(t>=D.duration){if(loop)t=t%D.duration;else{t=D.duration;setPlay(false)}}paint();if(playing)requestAnimationFrame(tick)}" +
  "function setPlay(on){playing=on;pb.textContent=on?'Pause':'Play';pb.setAttribute('aria-label',on?'Pause':'Play');if(on){if(t>=D.duration)t=0;last=performance.now();requestAnimationFrame(tick)}}" +
  "pb.onclick=function(){setPlay(!playing)};seek.oninput=function(){t=Number(seek.value);paint()};lb.onclick=function(){loop=!loop;lb.setAttribute('aria-pressed',loop)};" +
  "document.addEventListener('keydown',function(e){if(e.key===' '&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='INPUT'){e.preventDefault();setPlay(!playing)}});" +
  "window.addEventListener('resize',fit);fit();paint();var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce)status('Paused: reduce motion is on');else setPlay(true);" +
  "window.__motion={seek:function(s){t=s;paint()},pause:function(){setPlay(false)},state:function(){return{t:t,playing:playing}}};";
