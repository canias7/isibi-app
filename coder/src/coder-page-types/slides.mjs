// THE SLIDES TYPE: a 16:9 deck. Arrow keys, Space and Page Up/Down move; Home and End jump; S opens the presenter view
// (notes, the next slide, a timer); F goes full screen; a tap on the right two thirds goes on, the left third back; a swipe
// works on phones; the address keeps the slide (#3). Each slide's layout is one of title, bullets, two, quote, big, image.
import { shell, text, arr } from "./base.mjs";

export const LAYOUTS = Object.freeze(["title", "bullets", "two", "quote", "big", "section"]);
export const slides = {
  id: "slides",
  name: "Slides",
  description: "A 16:9 slide deck: arrow keys to move, a presenter view with notes and a timer, full screen. Takes a design system.",
  designSystems: true,
  capabilities: {},
  instructions: [
    "The deck's data file is JSON: { \"title\": \"…\", \"slides\": [ … ] }, at most 100 slides. Each slide has a `layout` and its fields:",
    "- title: `title`, `subtitle` (the first slide).",
    "- section: `title`, `subtitle` (a divider between parts).",
    "- bullets: `title`, `bullets` (a list of short lines, at most 7; **bold**, *italic*, `code` and [links](https://…) work).",
    "- two: `title`, `left` and `right`, each { \"heading\": \"…\", \"bullets\": [ … ] } (a comparison).",
    "- quote: `quote`, `by`.",
    "- big: `value` (one big number or word), `label`, `title` (one fact).",
    "Every slide may have `notes`: what to say, shown only in the presenter view (S).",
    "Write few words per slide: a title that says the point, then at most 5 short bullets. One idea per slide.",
  ].join("\n"),
  sample: {
    title: "Quarterly review",
    slides: [
      { layout: "title", title: "Quarterly review", subtitle: "What we shipped and what comes next", notes: "Welcome everyone." },
      { layout: "bullets", title: "We shipped three big things", bullets: ["The new **sign-in** flow", "Phone apps for iPhone and Android", "Pages you can share with one link"], notes: "Spend a minute on each." },
      { layout: "big", value: "42%", label: "more people finished sign-up", title: "Sign-up got easier" },
      { layout: "two", title: "Before and after", left: { heading: "Before", bullets: ["Five steps", "Email only"] }, right: { heading: "After", bullets: ["Two steps", "Email or GitHub"] } },
      { layout: "quote", quote: "It just works now.", by: "A customer" },
    ],
  },
  normalize(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { error: "the deck's data must be a JSON object with title and slides" };
    if (!Array.isArray(d.slides) || !d.slides.length) return { error: "the deck needs `slides`: a list of at least one slide" };
    if (d.slides.length > 100) return { error: "a deck has at most 100 slides" };
    const side = (s) => ({ heading: text(s && s.heading, 200), bullets: arr(s && s.bullets, 12).map((b) => text(b, 400)) });
    const out = [];
    for (const [i, s] of d.slides.entries()) {
      if (!s || typeof s !== "object") return { error: "slide " + (i + 1) + " is not an object" };
      const layout = LAYOUTS.includes(s.layout) ? s.layout : Array.isArray(s.bullets) ? "bullets" : i === 0 ? "title" : "bullets";
      out.push({ layout, title: text(s.title, 300), subtitle: text(s.subtitle, 400), bullets: arr(s.bullets, 12).map((b) => text(b, 400)), left: side(s.left), right: side(s.right), quote: text(s.quote, 600), by: text(s.by, 200), value: text(s.value, 40), label: text(s.label, 300), notes: text(s.notes, 4000) });
    }
    return { data: { title: text(d.title, 120) || out[0].title || "Slides", slides: out } };
  },
  render(data, { ds, title } = {}) {
    return shell({ title: title || data.title, ds, data, type: "slides", css: CSS, body: BODY, script: SCRIPT });
  },
};

const CSS = "html,body{height:100%;overflow:hidden}body{display:flex;flex-direction:column}" +
  "#stageWrap{flex:1;position:relative;min-height:0}#stage{position:absolute;left:50%;top:50%;width:1280px;height:720px;transform-origin:center center;background:var(--surface);border-radius:var(--radius);box-shadow:0 2px 30px rgba(0,0,0,.12);overflow:hidden}" +
  ".slide{position:absolute;inset:0;padding:80px 96px;display:flex;flex-direction:column;justify-content:center;gap:24px}.slide h1{font-size:76px;line-height:1.05;margin:0;letter-spacing:-.02em}.slide h2{font-size:54px;line-height:1.1;margin:0 0 12px;letter-spacing:-.01em}" +
  ".slide .sub{font-size:32px;color:var(--muted);margin:0}.slide ul{margin:0;padding-left:1.1em;font-size:34px;line-height:1.45}.slide li{margin:.2em 0}.slide li::marker{color:var(--accent)}" +
  ".l-title{justify-content:flex-end;padding-bottom:110px;border-left:14px solid var(--accent)}.l-section{background:var(--accent);color:var(--accent-text)}.l-section .sub{color:inherit;opacity:.8}" +
  ".cols{display:grid;grid-template-columns:1fr 1fr;gap:48px}.cols h3{font-size:34px;margin:0 0 8px;color:var(--accent)}.cols ul{font-size:30px}" +
  ".l-quote blockquote{font-size:60px;line-height:1.2;margin:0;font-family:var(--font-heading)}.l-quote blockquote::before{content:'\\201C';color:var(--accent)}.l-quote blockquote::after{content:'\\201D';color:var(--accent)}.l-quote .by{font-size:30px;color:var(--muted)}" +
  ".l-big .value{font-size:220px;line-height:1;font-weight:700;color:var(--accent);letter-spacing:-.04em}.l-big .label{font-size:40px}" +
  "code{font-family:ui-monospace,Menlo,monospace;background:var(--bg);padding:.05em .3em;border-radius:6px}a{color:var(--accent)}" +
  "#bar{display:flex;align-items:center;gap:8px;padding:8px 16px;border-top:1px solid var(--border);background:var(--bg)}#count{min-width:70px;text-align:center;color:var(--muted);font-size:14px}#bar .sp{flex:1}" +
  "#notes{display:none;border-top:1px solid var(--border);background:var(--surface);padding:12px 16px;gap:16px;max-height:40vh}body.presenter #notes{display:flex}#notesText{flex:1;overflow:auto;font-size:18px;white-space:pre-wrap}#nextBox{width:240px;flex:none}#nextBox .lbl{font-size:12px;color:var(--muted)}#nextTitle{font-weight:600}#timer{font-variant-numeric:tabular-nums;font-size:22px}" +
  "@media (max-width:640px){#bar{padding:8px}#nextBox{display:none}}";
const BODY = '<div id="stageWrap"><div id="stage" role="region" aria-roledescription="slide deck"></div></div>' +
  '<div id="notes" aria-label="Presenter notes"><div id="notesText"></div><div id="nextBox"><div class="lbl">Next</div><div id="nextTitle"></div><div class="lbl" style="margin-top:8px">Time</div><div id="timer">0:00</div></div></div>' +
  '<div id="bar"><button class="tb-btn" id="prev" aria-label="Previous slide">&larr;</button><span id="count"></span><button class="tb-btn" id="next" aria-label="Next slide">&rarr;</button><span class="sp"></span>' +
  '<button class="tb-btn" id="pres" aria-pressed="false" title="Presenter view (S)">Notes</button><button class="tb-btn" id="full" title="Full screen (F)">Full screen</button></div>';
const SCRIPT = "var S=DATA.slides,cur=0,stage=document.getElementById('stage'),t0=0;" +
  "function list(items){var u=document.createElement('ul');items.forEach(function(b){u.appendChild(mk('li','',b))});return u}" +
  "function build(s){var d=mk('section','slide l-'+s.layout);" +
  "if(s.layout==='title'||s.layout==='section'){d.appendChild(mk('h1','',s.title));if(s.subtitle)d.appendChild(mk('p','sub',s.subtitle))}" +
  "else if(s.layout==='bullets'){if(s.title)d.appendChild(mk('h2','',s.title));d.appendChild(list(s.bullets))}" +
  "else if(s.layout==='two'){if(s.title)d.appendChild(mk('h2','',s.title));var c=mk('div','cols');[s.left,s.right].forEach(function(x){var col=document.createElement('div');if(x.heading)col.appendChild(mk('h3','',x.heading));col.appendChild(list(x.bullets));c.appendChild(col)});d.appendChild(c)}" +
  "else if(s.layout==='quote'){d.appendChild(mk('blockquote','',s.quote));if(s.by)d.appendChild(mk('p','by','— '+s.by))}" +
  "else if(s.layout==='big'){if(s.title)d.appendChild(mk('h2','',s.title));d.appendChild(mk('div','value',s.value));d.appendChild(mk('div','label',s.label))}return d}" +
  "function fit(){var w=document.getElementById('stageWrap'),k=Math.min((w.clientWidth-24)/1280,(w.clientHeight-24)/720);stage.style.transform='translate(-50%,-50%) scale('+Math.max(k,.1)+')'}" +
  "function show(i){cur=Math.max(0,Math.min(S.length-1,i));stage.textContent='';var el=build(S[cur]);el.setAttribute('aria-label','Slide '+(cur+1)+' of '+S.length);stage.appendChild(el);document.getElementById('count').textContent=(cur+1)+' / '+S.length;" +
  "document.getElementById('notesText').textContent=S[cur].notes||'No notes for this slide.';var n=S[cur+1];document.getElementById('nextTitle').textContent=n?(n.title||n.quote||n.value||''):'End of the deck';" +
  "try{history.replaceState(null,'','#'+(cur+1))}catch(e){}document.body.dataset.slide=cur+1}" +
  "function go(d){show(cur+d)}" +
  "document.getElementById('prev').onclick=function(){go(-1)};document.getElementById('next').onclick=function(){go(1)};" +
  "function pres(){var on=document.body.classList.toggle('presenter');document.getElementById('pres').setAttribute('aria-pressed',on);if(on&&!t0)t0=Date.now();fit()}" +
  "document.getElementById('pres').onclick=pres;function full(){var r=document.documentElement;if(document.fullscreenElement)document.exitFullscreen();else if(r.requestFullscreen)r.requestFullscreen().catch(function(){})}document.getElementById('full').onclick=full;" +
  "document.addEventListener('keydown',function(e){if(e.metaKey||e.ctrlKey||e.altKey)return;var k=e.key;if(k==='ArrowRight'||k==='ArrowDown'||k==='PageDown'||k===' '||k==='n'){e.preventDefault();go(1)}else if(k==='ArrowLeft'||k==='ArrowUp'||k==='PageUp'||k==='p'||k==='Backspace'){e.preventDefault();go(-1)}else if(k==='Home'){show(0)}else if(k==='End'){show(S.length-1)}else if(k==='s'||k==='S'){pres()}else if(k==='f'||k==='F'){full()}});" +
  "stage.addEventListener('click',function(e){if(e.target.closest('a'))return;var r=stage.getBoundingClientRect();go(e.clientX-r.left<r.width/3?-1:1)});" +
  "var tx=null;stage.addEventListener('touchstart',function(e){tx=e.touches[0].clientX},{passive:true});stage.addEventListener('touchend',function(e){if(tx==null)return;var dx=e.changedTouches[0].clientX-tx;if(Math.abs(dx)>40)go(dx<0?1:-1);tx=null});" +
  "setInterval(function(){if(!t0)return;var s=Math.floor((Date.now()-t0)/1000);document.getElementById('timer').textContent=Math.floor(s/60)+':'+('0'+s%60).slice(-2)},1000);" +
  "window.addEventListener('resize',fit);var h=parseInt((location.hash||'').slice(1),10);show(h>0?h-1:0);fit();";
