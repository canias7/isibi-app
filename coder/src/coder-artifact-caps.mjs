/**
 * CODER'S PAGES' LIVE CAPABILITIES (2026-11-30, group B; Claude Code's artifact capabilities: "abilities the viewer grants the
 * page at open time", reached with `await claude.use(name)`, which answers null when this view cannot run it).
 *
 * Each is declared with `capabilities` on publish and only then served. The page runs in a sandboxed frame with no
 * same-origin rights, so it never calls Coder itself: the bridge below posts each call to the page wrapper at
 * gofarther.dev/page/<link> (public/page-view.js), which checks it came from its own frame and that the page declares it,
 * answers who is viewing itself, asks the viewer before a device is used, and sends the rest to Coder's server
 * (src/coder-artifact-live.mjs) with the viewer's sign-in, where it is checked again.
 *
 * - user {}: who is viewing (signed in or not, a name and initial), and whether they own or can edit the page.
 * - state {}: a small key/value store shared by every viewer, each key with a version (a set built on an old version is
 *   refused with the live value: merge and set again).
 * - artifact {}: the page saves a new version of itself (owner and editors); one built on an older version is refused.
 * - sample {}: ask Coder a question from the page (one short, low-effort answer; rate-limited; the owner's account).
 * - assets {} | { upload: "interact" }: files people add, kept with the page (editors; with "interact", commenters too).
 * - mcp, a refused call (live test 10, 2026-12-01): logged to the console, and a tool the page may not call (not read-only
 *   without write: true) also shows a small notice on the page, not a blank section.
 * - mcp (2026-12-02): callTool answers from this viewer's browser cache first when it has one, then hands the fresh answer
 *   to callTool's { onFresh } and a window 'claude:mcp-fresh' event (public/page-view.js).
 * - mcp { servers: [{ server, tools, write? }] }: the viewer's own connectors' listed tools (the owner's with live sharing on), read-only ones unless
 *   write: true; the owner allows each tool once for the page.
 * - device { use: [camera, microphone, location, screen, motion] }: asked in the wrapper; the frame gets those features only.
 */
export const DEVICE_KINDS = Object.freeze(["camera", "microphone", "location", "screen", "motion"]);
const empty = (name) => (cfg) => (cfg && typeof cfg === "object" && !Array.isArray(cfg) && Object.keys(cfg).length === 0 ? "" : "the " + name + " capability takes an empty config ({})");
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
export const LIVE_CAPABILITIES = Object.freeze({
  user: empty("user"),
  state: empty("state"),
  artifact: empty("artifact"),
  sample: empty("sample"),
  assets: (cfg) => (isObj(cfg) && Object.keys(cfg).every((k) => k === "upload") && (cfg.upload === undefined || cfg.upload === "interact") ? "" : "the assets capability takes {} or { upload: \"interact\" }"),
  mcp: (cfg) => {
    if (!isObj(cfg) || !Array.isArray(cfg.servers) || !cfg.servers.length || cfg.servers.length > 10 || Object.keys(cfg).some((k) => k !== "servers")) return "the mcp capability takes { servers: [{ server, tools }] } (1 to 10 servers)";
    for (const s of cfg.servers) {
      if (!isObj(s) || typeof s.server !== "string" || !s.server.trim() || s.server.length > 100) return "each mcp server needs its connector's name as server";
      if (!Array.isArray(s.tools) || !s.tools.length || s.tools.length > 50 || s.tools.some((t) => typeof t !== "string" || !t || t.length > 100)) return "each mcp server needs a non-empty tools list naming the tools the page calls";
      if (Object.keys(s).some((k) => !["server", "tools", "write", "account"].includes(k)) || (s.account !== undefined && (typeof s.account !== "string" || !/^[ac][a-z0-9]{6,20}$/.test(s.account))) || (s.write !== undefined && typeof s.write !== "boolean")) return "an mcp server entry takes server, tools, write (true or false) and account (one of the connector's account ids)";
    }
    return "";
  },
  device: (cfg) => (isObj(cfg) && Array.isArray(cfg.use) && cfg.use.length && Object.keys(cfg).length === 1 && cfg.use.every((k) => DEVICE_KINDS.includes(k)) ? "" : "the device capability takes { use: [...] } with one or more of " + DEVICE_KINDS.join(", ")),
});
export const LIVE_NAMES = Object.freeze(Object.keys(LIVE_CAPABILITIES));

const POLICY = { camera: ["camera"], microphone: ["microphone"], location: ["geolocation"], screen: ["display-capture"], motion: ["accelerometer", "gyroscope", "magnetometer"] };
/** The browser features a page's devices need (for the frame's allow attribute and the Permissions-Policy header). */
export const deviceFeatures = (caps) => [...new Set(((caps && caps.device && caps.device.use) || []).filter((k) => POLICY[k]).flatMap((k) => POLICY[k]))];
export const permissionsPolicy = (caps) => { const f = deviceFeatures(caps); return f.length ? f.map((x) => x + "=*").join(", ") : ""; };

/** The capabilities the wrapper serves for this page (the live ones it declares, and db when declared). */
export const servedCaps = (caps) => Object.keys(caps || {}).filter((k) => LIVE_CAPABILITIES[k] || k === "db" || k === "downloads");

/**
 * THE BRIDGE, put in the page's head when it declares a live capability: window.claude.use(name) -> the namespace, or null
 * (not declared, or no wrapper answered within 10 seconds, e.g. opened on its own).
 */
export const BRIDGE_SCRIPT = "<script>(function(){var C=window.claude=window.claude||{},P=window.parent,n=0,w={},f={},ready=null;" +
  "function send(m){try{P.postMessage(m,'*')}catch(e){}}function warn(m,show){try{console.error('[connector] '+m)}catch(x){}if(!show||document.getElementById('gf-cap-warn'))return;var d=document.createElement('div');d.id='gf-cap-warn';d.setAttribute('role','alert');d.textContent='A connector call was refused: '+m;d.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;padding:10px 12px;border-radius:8px;background:#fff4e5;color:#5c3b00;border:1px solid #e8b04a;font:13px/1.4 system-ui,sans-serif';(document.body||document.documentElement).appendChild(d)}" +
  "window.addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};if(d.gfBridge==='ready'&&ready)ready.ok(d);if(d.gfCapReply&&w[d.gfCapReply.id]){var r=d.gfCapReply,h=w[r.id];delete w[r.id];if(!r.ok&&h.c==='mcp')warn(r.message||'error',r.code==='blocked_by_policy');r.ok?h.ok(r.value):h.no(Object.assign(new Error(r.message||'error'),r.value===undefined?{code:r.code||'error'}:{code:r.code||'error',value:r.value}))}if(d.gfCapFresh&&f[d.gfCapFresh.id]){var g=f[d.gfCapFresh.id];delete f[d.gfCapFresh.id];try{g.cb&&g.cb(d.gfCapFresh.value)}catch(x){}try{window.dispatchEvent(new CustomEvent('claude:mcp-fresh',{detail:{server:g.s,tool:g.t,input:g.i,value:d.gfCapFresh.value}}))}catch(x){}}});" +
  "var hello=P===window?Promise.resolve(null):new Promise(function(ok){ready={ok:ok};send({gfBridge:'hello'});setTimeout(function(){ok(null)},10000)});" +
  "function call(cap,op,args,fr){return new Promise(function(ok,no){var id=++n;w[id]={ok:ok,no:no,c:cap};if(fr)f[id]=fr;send({gfCap:{id:id,cap:cap,op:op,args:args===undefined?null:args}})})}" +
  "var NS={user:function(){return{me:function(){return call('user','me')},isOwner:function(){return call('user','me').then(function(v){return v.role==='owner'})},canEdit:function(){return call('user','me').then(function(v){return v.role==='owner'||v.role==='editor'})}}}," +
  "state:function(){return{get:function(k){return call('state','get',{key:k})},set:function(k,v,o){return call('state','set',{key:k,value:v,version:o&&o.version})},delete:function(k,o){return call('state','delete',{key:k,version:o&&o.version})},list:function(){return call('state','list')}}}," +
  "artifact:function(){return{publish:function(h){return call('artifact','publish',{html:String(h)})},version:function(){return call('artifact','version')},publishData:function(d,b){return call('artifact','publishData',{data:d,base:b})}}}," +
  "sample:function(){var f=function(i){return call('sample','ask',{input:i})};f.json=function(i){return f(i).then(function(r){return JSON.parse(String(r.text).replace(/^```(json)?|```$/g,''))})};return f}," +
  "assets:function(){return{upload:function(b,o){return call('assets','upload',{blob:b,name:(o&&o.name)||b.name||'file'})},list:function(){return call('assets','list')},get:function(id){return call('assets','get',{id:id})},delete:function(id){return call('assets','delete',{id:id})}}}," +
  "mcp:function(){return{listTools:function(){return call('mcp','list')},callTool:function(s,t,i,o){return call('mcp','call',{server:s,tool:t,input:i||{}},{s:s,t:t,i:i||{},cb:o&&typeof o.onFresh==='function'?o.onFresh:null})}}}," +
  "device:function(){return{request:function(k){return call('device','request',{kind:k})}}}," +
  "db:function(){return C.db||null},downloads:function(){return C.download?{save:function(o){return C.download(o.filename,o.data,o.mimeType)}}:null}};var memo={};" +
  "C._cap=call;C._ready=hello;C.use=function(name){if(!memo[name])memo[name]=hello.then(function(r){if(!r||!(r.caps||[]).indexOf||r.caps.indexOf(name)<0||!NS[name])return null;var v=NS[name]();return v?Object.freeze(v):null});return memo[name]}})();</script>";

/**
 * COMMENTING ON ONE ELEMENT (every page opened at /page/<link>): the wrapper turns pick mode on (gfPick), the viewer clicks an
 * element, and its place (a short CSS path) and text go back to the wrapper (gfPicked); gfShow outlines a thread's element.
 */
export const PICKER_SCRIPT = "<script>(function(){var P=window.parent;if(P===window)return;var on=false,last=null,typed=0;function words(el){return String(el.innerText||el.alt||'').trim().slice(0,200)}" +
  "function sel(el){var p=[];while(el&&el.nodeType===1&&el!==document.body&&el!==document.documentElement&&p.length<6){var s=el.tagName.toLowerCase();if(el.id&&window.CSS&&CSS.escape){p.unshift(s+'#'+CSS.escape(el.id));break}var i=1,x=el;while((x=x.previousElementSibling))if(x.tagName===el.tagName)i++;p.unshift(s+':nth-of-type('+i+')');el=el.parentElement}return p.join(' > ')||'body'}" +
  "function mark(el,c){if(last){last.style.outline=last.__gfo||''}last=el;if(el){el.__gfo=el.style.outline;el.style.outline='2px solid '+c}}" +
  "addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};if(d.gfPick!==undefined){on=!!d.gfPick;if(!on)mark(null)}if(d.gfBusy!==undefined)P.postMessage({gfBusy:Date.now()-typed<60000},'*');if(typeof d.gfShow==='string'){var el=null,how='ok';try{el=document.querySelector(d.gfShow)}catch(x){}var w=String(d.gfText||'');if(w&&(!el||words(el)!==w)){var f=null,all=document.body?document.body.getElementsByTagName('*'):[];for(var i=0;i<all.length&&i<20000;i++)if((all[i].textContent||'').length<9999&&words(all[i])===w)f=all[i];if(f)el=f;else how=el?'changed':'gone'}else if(!el)how='gone';if(el){el.scrollIntoView({block:'center',behavior:'smooth'});mark(el,'#d97706')}P.postMessage({gfShown:how},'*')}});" +
  "addEventListener('input',function(){typed=Date.now()},true);" +
  "addEventListener('mouseover',function(e){if(on)mark(e.target,'#2563eb')},true);" +
  "addEventListener('click',function(e){if(!on)return;e.preventDefault();e.stopPropagation();on=false;var el=e.target;mark(null);P.postMessage({gfPicked:{selector:sel(el),text:words(el)}},'*')},true)})();</script>";
