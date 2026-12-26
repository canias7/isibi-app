// THE DESIGN SYSTEM TYPE: a reference page of a brand's tokens (colors in light and dark), type, spacing, corners and its
// components drawn live from those tokens. A Slides or Design page can attach one (`design_system`: its url): its tokens
// then color, set and round that page.
import { shell, text, num, arr, cssValue, tokenName, TOKEN_NAMES } from "./base.mjs";

export const COMPONENT_KINDS = Object.freeze(["button", "input", "card", "badge", "alert", "tabs"]);
// A SYNCED COMPONENT'S LOOK (2026-12-01, /design-sync): the repository's real components, rendered on Coder's machine,
// arrive as element trees ([tag, { attr: value }, ...children], text as strings), never as HTML. Only the tags and
// attributes below are kept (no on* handlers, no script, no outside links), and the page builds them with createElement.
export const TREE_TAGS = new Set("div span p a button input label select option textarea h1 h2 h3 h4 h5 h6 ul ol li strong em b i u s small code pre kbd blockquote section header footer nav main article aside form fieldset legend table thead tbody tfoot tr td th caption hr br figure figcaption details summary progress meter svg g path circle ellipse rect line polyline polygon text tspan defs title desc".split(" "));
const TREE_ATTRS = new Set("class id role title type name value placeholder disabled checked readonly selected multiple required for alt href tabindex style rows cols min max step open hidden lang dir width height viewBox d fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule clip-rule cx cy r rx ry x y x1 y1 x2 y2 points transform opacity xmlns focusable".split(" "));
const cleanStyle = (v) => String(v).replace(/url\s*\(|expression\s*\(|@import|[\\<>]/gi, "").slice(0, 2000);
/** One element tree, cleaned, or null (at most 600 nodes, 24 deep). */
export function cleanTree(t) {
  let left = 600;
  const isAttrs = (x) => x && typeof x === "object" && !Array.isArray(x);
  const walk = (n, depth) => {
    if (left-- <= 0 || depth > 24) return null;
    if (typeof n === "string" || typeof n === "number") return String(n).slice(0, 2000);
    if (!Array.isArray(n) || typeof n[0] !== "string") return null;
    const tag = n[0].toLowerCase(); if (!TREE_TAGS.has(tag)) return null;
    const attrs = {};
    for (const [k, v] of Object.entries(isAttrs(n[1]) ? n[1] : {}).slice(0, 40)) {
      if (!(TREE_ATTRS.has(k) || /^(aria|data)-[a-z0-9-]{1,40}$/.test(k))) continue;
      let val = String(v == null ? "" : v).slice(0, 4000);
      if (k === "href" && !/^#[\w-]*$/.test(val)) val = "#";
      if (k === "style") val = cleanStyle(val);
      attrs[k] = val;
    }
    const kids = []; for (const c of n.slice(isAttrs(n[1]) ? 2 : 1)) { const w = walk(c, depth + 1); if (w != null) kids.push(w); }
    return [tag, attrs, ...kids];
  };
  const out = walk(t, 0);
  return out == null || typeof out === "string" ? null : out;
}
/** The components' own CSS, kept inside each preview: nothing that loads from elsewhere (no @import, no url()). */
export function cleanCss(css) {
  if (typeof css !== "string" || !css.trim()) return "";
  return css.replace(/@import[^;]*;?/gi, "").replace(/url\s*\([^)]*\)/gi, "none").replace(/expression\s*\(/gi, "").replace(/<\/?\s*style/gi, "").replace(/\\/g, "").slice(0, 200000);
}
/** A design system's data, normalized: { name, description, tokens: { light, dark }, font, radius, spacing, scale, components }. */
export function normalizeDesignSystem(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the design system's data must be a JSON object" };
  const theme = (t) => { const out = {}; if (t && typeof t === "object") for (const [k, v] of Object.entries(t).slice(0, 40)) { const n = tokenName(k), c = cssValue(v, 60); if (n && c) out[n] = c; } return out; };
  const tokens = { light: theme(d.tokens && d.tokens.light), dark: theme(d.tokens && d.tokens.dark) };
  if (!Object.keys(tokens.light).length) return { error: "the design system needs `tokens.light`: its colors, such as { \"accent\": \"#5b3df5\", \"bg\": \"#ffffff\", \"text\": \"#111111\" }" };
  const font = { body: cssValue(d.font && d.font.body, 200), heading: cssValue(d.font && d.font.heading, 200), googleFonts: arr(d.font && d.font.googleFonts, 4).map((f) => text(f, 40)).filter((f) => /^[A-Za-z0-9 ]{1,40}$/.test(f)) };
  const scale = arr(d.scale, 12).filter((s) => s && typeof s === "object").map((s) => ({ name: text(s.name, 40) || "Text", size: Math.max(8, Math.min(120, num(s.size, 16))), weight: Math.max(100, Math.min(900, Math.round(num(s.weight, 400) / 100) * 100)), lineHeight: Math.max(0.8, Math.min(3, num(s.lineHeight, 1.4))) }));
  const spacing = arr(d.spacing, 16).map((v) => Math.max(0, Math.min(400, num(v, 0)))).filter((v) => v > 0);
  const components = arr(d.components, 2040).filter((c) => c && typeof c === "object").map((c) => {
    const examples = arr(c.examples, 8).filter((x) => x && typeof x === "object").map((x) => ({ label: text(x.label, 60) || "Default", tree: cleanTree(x.tree) })).filter((x) => x.tree != null);
    return { name: text(c.name, 60) || "Component", kind: examples.length ? "custom" : COMPONENT_KINDS.includes(c.kind) ? c.kind : "card", description: text(c.description, 400), ...(text(c.file, 300) ? { file: text(c.file, 300) } : {}), ...(examples.length ? { examples } : {}) };
  });
  const css = cleanCss(d.css);
  const source = d.source && typeof d.source === "object" && text(d.source.repo, 200) ? { repo: text(d.source.repo, 200), synced: text(d.source.synced, 40) } : null;
  return { data: { name: text(d.name, 120) || "Design system", description: text(d.description, 600), tokens, font, radius: cssValue(d.radius, 20), spacing: spacing.length ? spacing : [4, 8, 12, 16, 24, 32, 48], scale: scale.length ? scale : [{ name: "Display", size: 44, weight: 700, lineHeight: 1.1 }, { name: "Heading", size: 28, weight: 700, lineHeight: 1.2 }, { name: "Body", size: 16, weight: 400, lineHeight: 1.5 }, { name: "Small", size: 13, weight: 400, lineHeight: 1.4 }], components: components.length ? components : COMPONENT_KINDS.slice(0, 5).map((k) => ({ name: k[0].toUpperCase() + k.slice(1), kind: k, description: "" })), ...(css ? { css } : {}), ...(source ? { source } : {}) } };
}

export const designSystem = {
  id: "design-system",
  name: "Design System",
  description: "A reference page of a brand's tokens: colors (light and dark), type, spacing, corners and components. Slides and Design pages can attach one.",
  designSystems: false,
  capabilities: {},
  instructions: [
    "The design system's data file is JSON: { \"name\": \"…\", \"description\": \"…\", \"tokens\": { \"light\": { … }, \"dark\": { … } }, \"font\": { \"body\": \"…\", \"heading\": \"…\", \"googleFonts\": [ \"Inter\" ] }, \"radius\": \"12px\", \"spacing\": [4, 8, 16, 24, 32], \"scale\": [ … ], \"components\": [ … ] }.",
    "- `tokens.light` and `tokens.dark`: colors by name. The pages use these names: " + TOKEN_NAMES.join(", ") + " (accentText is the text on an accent fill). Others (brand, success, warning, danger…) are shown too, and a Design page can use one as $brand.",
    "- `font`: CSS font stacks; `googleFonts`: family names loaded from Google Fonts (the one font host pages may use).",
    "- `scale`: the type sizes, each { \"name\": \"Heading\", \"size\": 28, \"weight\": 700, \"lineHeight\": 1.2 }.",
    "- `components`: each { \"name\": \"Primary button\", \"kind\": \"" + COMPONENT_KINDS.join("|") + "\", \"description\": \"when to use it\" }: drawn live from the tokens.",
    "- A design system synced from a repository with /design-sync is written by the sync itself: its components carry `examples` (the real components, rendered), `css` their styles and `source` the repository. Don't edit such a page by hand: change the code and run /design-sync again.",
    "Take the values from the brand's own sources (its site's CSS, its brand guide, the code's theme file): never invent a real company's colors. Check text on bg and accentText on accent are readable (4.5:1).",
    "To use it, start a Slides or Design page with design_system set to this page's url.",
  ].join("\n"),
  sample: {
    name: "Harbor", description: "Calm blues and warm neutrals for a friendly, trustworthy product.",
    tokens: { light: { bg: "#f7f6f2", surface: "#ffffff", text: "#14213d", muted: "#5c6478", accent: "#1f6feb", accentText: "#ffffff", border: "#e1ded6", success: "#1a7f4b", warning: "#b7791f", danger: "#c53030" }, dark: { bg: "#0f1523", surface: "#182033", text: "#e8ecf4", muted: "#9aa4b8", accent: "#6ea8ff", accentText: "#0b1730", border: "#2a3550", success: "#4cc38a", warning: "#f0b45b", danger: "#f87171" } },
    font: { body: "Inter, system-ui, sans-serif", heading: "Inter, system-ui, sans-serif", googleFonts: ["Inter"] }, radius: "12px", spacing: [4, 8, 12, 16, 24, 32, 48],
    scale: [{ name: "Display", size: 48, weight: 700, lineHeight: 1.05 }, { name: "Heading", size: 28, weight: 700, lineHeight: 1.2 }, { name: "Title", size: 20, weight: 600, lineHeight: 1.3 }, { name: "Body", size: 16, weight: 400, lineHeight: 1.5 }, { name: "Small", size: 13, weight: 400, lineHeight: 1.4 }],
    components: [{ name: "Primary button", kind: "button", description: "The one main action on a screen." }, { name: "Text field", kind: "input", description: "Labels above, help text below." }, { name: "Card", kind: "card", description: "Groups related content." }, { name: "Badge", kind: "badge", description: "Short status words." }, { name: "Alert", kind: "alert", description: "Tells people something went wrong, and what to do." }, { name: "Tabs", kind: "tabs", description: "Switches between views of the same thing." }],
  },
  normalize: normalizeDesignSystem,
  render(data, { title } = {}) {
    // (A design system's page is drawn in its own tokens: it is its own design system.)
    return shell({ title: title || data.name, ds: data, data, type: "design-system", css: CSS, body: BODY, script: SCRIPT });
  },
};

const CSS = "main{max-width:1080px;margin:0 auto;padding:28px 16px 64px}header{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between}header h1{font-size:34px;margin:0}header p{margin:4px 0 0;color:var(--muted);max-width:640px}" +
  "section{margin-top:36px}section>h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:0 0 12px}" +
  ".sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}.swc{border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;background:var(--surface)}.swc .chip{height:72px;display:flex}.swc .chip span{flex:1}.swc .meta{padding:8px 10px;font-size:13px}.swc .meta b{display:block}.swc code{color:var(--muted);font-size:12px}" +
  ".ty{display:grid;gap:10px}.ty .row{display:flex;gap:16px;align-items:baseline;border-bottom:1px solid var(--border);padding-bottom:10px}.ty .row .k{width:140px;flex:none;font-size:13px;color:var(--muted)}" +
  ".sp-row{display:flex;align-items:center;gap:12px;margin:6px 0;font-size:13px;color:var(--muted)}.sp-row i{display:block;height:14px;background:var(--accent);border-radius:3px}" +
  ".comps{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px}.comp{border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);padding:16px}.comp h3{font-size:15px;margin:0}.comp p{font-size:13px;color:var(--muted);margin:2px 0 14px}" +
  ".c-button{background:var(--accent);color:var(--accent-text);border:0;border-radius:var(--radius);padding:10px 18px;font-weight:600}.c-button.ghost{background:transparent;color:var(--accent);border:1.5px solid var(--accent);margin-left:8px}" +
  ".c-input label{display:block;font-size:13px;font-weight:600;margin-bottom:4px}.c-input input{width:100%;border:1.5px solid var(--border);border-radius:var(--radius);padding:9px 12px;background:var(--bg)}.c-input small{color:var(--muted)}" +
  ".c-card{border:1px solid var(--border);border-radius:var(--radius);padding:14px;background:var(--bg)}.c-badge{display:inline-block;padding:2px 10px;border-radius:999px;background:color-mix(in srgb,var(--accent) 15%,transparent);color:var(--accent);font-size:13px;font-weight:600;margin-right:6px}" +
  ".c-alert{border-left:4px solid var(--danger,#c53030);background:color-mix(in srgb,var(--danger,#c53030) 10%,var(--surface));padding:10px 12px;border-radius:calc(var(--radius) / 2);font-size:14px}" +
  ".synced{margin:0 0 16px;padding:8px 12px;border:1px solid var(--border);border-radius:calc(var(--radius) / 2);background:var(--surface);font-size:13px;color:var(--muted)}.ex{margin-top:10px}.ex small{display:block;color:var(--muted);font-size:12px;margin-bottom:4px}.ex .stage{border:1px dashed var(--border);border-radius:calc(var(--radius) / 2);padding:12px;background:var(--bg);overflow-x:auto}.comp .file{font-size:12px;color:var(--muted)}" +
  ".c-tabs{display:flex;gap:4px;border-bottom:1px solid var(--border)}.c-tabs span{padding:8px 12px;font-size:14px;color:var(--muted)}.c-tabs span.on{color:var(--text);border-bottom:2px solid var(--accent);font-weight:600}.radius{display:flex;gap:16px;align-items:center}.radius div{width:64px;height:64px;background:var(--surface);border:2px solid var(--accent);border-radius:var(--radius)}";
const BODY = '<main><p class="synced" id="synced" hidden></p><header><div><h1 id="ttl"></h1><p id="desc"></p></div><div><button class="tb-btn" id="th" aria-pressed="false">Show dark</button></div></header>' +
  '<section><h2>Colors</h2><div class="sw" id="colors"></div></section><section><h2>Type</h2><div class="ty" id="type"></div></section>' +
  '<section><h2>Spacing</h2><div id="spacing"></div></section><section><h2>Corners</h2><div class="radius"><div></div><span id="rad"></span></div></section><section><h2>Components</h2><div class="comps" id="comps"></div></section></main>';
const SCRIPT = "document.getElementById('ttl').textContent=DATA.name;document.getElementById('desc').textContent=DATA.description||'';" +
  "var root=document.documentElement,dark=matchMedia('(prefers-color-scheme: dark)').matches;function theme(){root.dataset.theme=dark?'dark':'light';var b=document.getElementById('th');b.textContent=dark?'Show light':'Show dark';b.setAttribute('aria-pressed',dark)}document.getElementById('th').onclick=function(){dark=!dark;theme()};theme();" +
  "var names=Object.keys(DATA.tokens.light);Object.keys(DATA.tokens.dark).forEach(function(k){if(names.indexOf(k)<0)names.push(k)});var cs=document.getElementById('colors');" +
  "names.forEach(function(k){var c=mk('div','swc'),ch=mk('div','chip'),a=document.createElement('span'),b=document.createElement('span');a.style.background=DATA.tokens.light[k]||'transparent';b.style.background=DATA.tokens.dark[k]||DATA.tokens.light[k]||'transparent';a.title='Light';b.title='Dark';ch.appendChild(a);ch.appendChild(b);c.appendChild(ch);var m=mk('div','meta');m.appendChild(mk('b','',k));m.appendChild(mk('code','',(DATA.tokens.light[k]||'—')+' / '+(DATA.tokens.dark[k]||'—')));c.appendChild(m);cs.appendChild(c)});" +
  "var ty=document.getElementById('type');DATA.scale.forEach(function(s){var r=mk('div','row');r.appendChild(mk('div','k',s.name+' · '+s.size+'/'+s.weight));var t=mk('div','','The quick brown fox jumps over the lazy dog');t.style.fontSize=s.size+'px';t.style.fontWeight=s.weight;t.style.lineHeight=s.lineHeight;if(s.size>=24)t.style.fontFamily='var(--font-heading)';r.appendChild(t);ty.appendChild(r)});" +
  "var sp=document.getElementById('spacing');DATA.spacing.forEach(function(v){var r=mk('div','sp-row'),i=document.createElement('i');i.style.width=v+'px';r.appendChild(i);r.appendChild(document.createTextNode(v+'px'));sp.appendChild(r)});document.getElementById('rad').textContent=getComputedStyle(root).getPropertyValue('--radius').trim();" +
  "function demo(k){var d=document.createElement('div');if(k==='button'){var b=mk('button','c-button','Continue'),g=mk('button','c-button ghost','Cancel');d.appendChild(b);d.appendChild(g)}else if(k==='input'){d.className='c-input';d.appendChild(mk('label','','Email'));var i=document.createElement('input');i.placeholder='you@example.com';d.appendChild(i);d.appendChild(mk('small','','We never share it.'))}" +
  "else if(k==='card'){d.className='c-card';d.appendChild(mk('strong','','Weekly summary'));d.appendChild(mk('div','','12 tasks done, 3 to go.'))}else if(k==='badge'){d.appendChild(mk('span','c-badge','New'));d.appendChild(mk('span','c-badge','Beta'))}else if(k==='alert'){d.className='c-alert';d.textContent='The file could not be saved. Try again in a minute.'}" +
  "else{d.className='c-tabs';['Overview','Activity','Settings'].forEach(function(t,i){d.appendChild(mk('span',i?'':'on',t))})}return d}" +
  // (A synced component: its rendered examples, built from the cleaned trees in a shadow root with the repository's CSS.)
  "var SVG='http://www.w3.org/2000/svg',SAFE=/^(class|id|role|title|type|name|value|placeholder|disabled|checked|readonly|selected|multiple|required|for|alt|href|tabindex|style|rows|cols|min|max|step|open|hidden|lang|dir|width|height|viewBox|d|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|fill-rule|clip-rule|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|points|transform|opacity|xmlns|focusable|aria-[a-z0-9-]+|data-[a-z0-9-]+)$/;" +
  "function build(n,svg){if(typeof n==='string')return document.createTextNode(n);if(!Array.isArray(n))return document.createTextNode('');var t=String(n[0]),s=svg||t==='svg',e=s?document.createElementNS(SVG,t):document.createElement(t),a=n[1]||{};Object.keys(a).forEach(function(k){if(!SAFE.test(k)||/^on/i.test(k))return;var v=String(a[k]);if(k==='href'&&!/^#/.test(v))v='#';try{e.setAttribute(k,v)}catch(_){}});for(var i=2;i<n.length;i++)e.appendChild(build(n[i],s));return e}" +
  "var CSS=(DATA.css||'').replace(/:root\\b/g,':host');function stage(c){var w=document.createElement('div');c.examples.forEach(function(x){var ex=mk('div','ex');ex.appendChild(mk('small','',x.label));var st=mk('div','stage'),h=document.createElement('div');st.appendChild(h);var r=h.attachShadow?h.attachShadow({mode:'open'}):h;if(CSS){var y=document.createElement('style');y.textContent=CSS;r.appendChild(y)}r.appendChild(build(x.tree,false));ex.appendChild(st);w.appendChild(ex)});return w}" +
  "if(DATA.source){var sy=document.getElementById('synced');sy.hidden=false;sy.textContent='Synced from '+DATA.source.repo+(DATA.source.synced?' on '+DATA.source.synced.slice(0,10):'')+'. This page follows the code: change the components there and run /design-sync again.'}" +
  "var cp=document.getElementById('comps');DATA.components.forEach(function(c){var b=mk('div','comp');b.appendChild(mk('h3','',c.name));if(c.file)b.appendChild(mk('div','file',c.file));b.appendChild(mk('p','',c.description||(c.examples?'':c.kind)));b.appendChild(c.examples?stage(c):demo(c.kind));cp.appendChild(b)});";
