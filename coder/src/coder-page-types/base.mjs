// THE PAGE TYPES' SHARED PIECES (2026-11-30, group C of the Pages work: Claude Code's Artifact types, "ready-made pages, such
// as slide decks, documents or designs, that take Claude's content as data"). Each type is a fixed viewer page; the page's
// own data (a JSON file Coder writes) is put in it as a JSON script tag, never as HTML, so the viewer builds the page from
// text with textContent and nothing in the data can run. Colors are tokens on :root, redefined for dark mode (the page
// contract), and a Design System page's tokens, when one is attached, take their place.

export const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The page's data as a JSON script tag that can't close itself early. */
export const dataTag = (d) => '<script type="application/json" id="pageData">' + JSON.stringify(d).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + "</script>";
/** The data a page made from a type was built from, read back from its HTML (dataTag), or null. */
export function dataIn(html) { const m = /<script type="application\/json" id="pageData">([\s\S]*?)<\/script>/.exec(String(html || "")); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } }
export const READ_DATA = "var DATA=JSON.parse(document.getElementById('pageData').textContent);";

/** The tokens every type uses (names in camelCase; CSS variables in kebab-case: accentText -> --accent-text). */
export const TOKEN_NAMES = Object.freeze(["bg", "surface", "text", "muted", "accent", "accentText", "border"]);
export const BASE_TOKENS = Object.freeze({
  light: Object.freeze({ bg: "#f6f5f1", surface: "#ffffff", text: "#1d1d1b", muted: "#6b6a64", accent: "#2f6fdf", accentText: "#ffffff", border: "#e2e0d9" }),
  dark: Object.freeze({ bg: "#161615", surface: "#222220", text: "#ededea", muted: "#a3a29b", accent: "#7ba8ff", accentText: "#0d1a33", border: "#383834" }),
});
export const BASE_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const kebab = (k) => String(k).replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
/** A CSS value from the data, or "" when it could break out of its declaration. */
export const cssValue = (v, max = 120) => { const s = String(v == null ? "" : v).trim().slice(0, max); return s && /^[#\w\s,.%()'"+-]+$/.test(s) ? s : ""; };
/** A token name (letters and digits, starting with a letter) from the data. */
export const tokenName = (k) => (/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(String(k)) ? String(k) : "");
/** A theme's tokens: the base ones, then the design system's (only safe names and values). */
function themeOf(base, extra) {
  const out = { ...base };
  if (extra && typeof extra === "object") for (const [k, v] of Object.entries(extra)) { const n = tokenName(k), c = cssValue(v, 60); if (n && c) out[n] = c; }
  return out;
}
/** The :root tokens for light and dark, from an attached design system (normalized; or null). */
export function tokenCss(ds) {
  const t = (ds && ds.tokens) || {};
  const light = themeOf(BASE_TOKENS.light, t.light), dark = themeOf(BASE_TOKENS.dark, t.dark);
  const body = cssValue(ds && ds.font && ds.font.body, 200) || BASE_FONT;
  const heading = cssValue(ds && ds.font && ds.font.heading, 200) || body;
  const radius = cssValue(ds && ds.radius, 20) || "10px";
  const vars = (x) => Object.entries(x).map(([k, v]) => "--" + kebab(k) + ":" + v).join(";");
  return ":root{color-scheme:light dark;" + vars(light) + ";--font:" + body + ";--font-heading:" + heading + ";--radius:" + radius + "}" +
    '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){color-scheme:dark;' + vars(dark) + "}}" +
    ':root[data-theme="dark"]{color-scheme:dark;' + vars(dark) + '}:root[data-theme="light"]{color-scheme:light}';
}
/** Google Fonts a design system names (only family names; loaded from fonts.googleapis.com, the one allowed host). */
export function fontLinks(ds) {
  const fams = (ds && ds.font && Array.isArray(ds.font.googleFonts) ? ds.font.googleFonts : []).map((f) => String(f).trim()).filter((f) => /^[A-Za-z0-9 ]{1,40}$/.test(f)).slice(0, 4);
  return fams.length ? '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?' + fams.map((f) => "family=" + f.replace(/ /g, "+") + ":wght@400;600;700").join("&") + '&display=swap">' : "";
}
export const RESET = "*{box-sizing:border-box}html,body{margin:0;padding:0}body{background:var(--bg);color:var(--text);font-family:var(--font);line-height:1.5;-webkit-font-smoothing:antialiased}" +
  "h1,h2,h3{font-family:var(--font-heading)}button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer}" +
  ".tb-btn{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:8px;padding:6px 12px;font-size:14px;line-height:1.2}.tb-btn:hover{border-color:var(--muted)}.tb-btn[aria-pressed=true],.tb-btn.is-on{background:var(--accent);color:var(--accent-text);border-color:var(--accent)}" +
  ".tb-status{color:var(--muted);font-size:13px}";
/** A whole page: its title, tokens, the type's CSS, its body, its data and its script. */
export function shell({ title, css = "", body = "", script = "", data, ds = null, head = "", type = "" }) {
  return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>" + esc(title) + "</title>" + (type ? '<meta name="page-type" content="' + esc(type) + '">' : "") + fontLinks(ds) + head +
    "<style>" + tokenCss(ds) + RESET + css + "</style></head><body>" + body + dataTag(data) +
    "<script>(function(){" + NAME_SHIM + READ_DATA + INLINE_MD + DB_HELPERS + script + "})();</script></body></html>";
}
/** Functions put in the page with fn.toString() (sheets' evalSheet, dashboard's parseCsv) carry the bundler's `__name(fn, "x")`
 * helper calls when Wrangler builds the Worker (esbuild keepNames); the page has no such helper, so it threw "__name is not
 * defined" and the Sheets grid stayed empty (live test 6, 2026-12-01). This tiny stand-in makes those calls harmless. */
export const NAME_SHIM = "var __name=function(f){return f};";
/** In the page: inline Markdown (bold, italic, code, links to http(s)) as safe DOM, appended to `el`; mk(tag, class, text). */
export const INLINE_MD = "function inl(el,s){s=String(s==null?'':s);var re=/(\\*\\*([^*]+)\\*\\*|\\*([^*\\s][^*]*)\\*|`([^`]+)`|\\[([^\\]]+)\\]\\((https?:[^)\\s]+)\\))/g,i=0,m;while((m=re.exec(s))){if(m.index>i)el.appendChild(document.createTextNode(s.slice(i,m.index)));var n;" +
  "if(m[2]){n=document.createElement('strong');n.textContent=m[2]}else if(m[3]){n=document.createElement('em');n.textContent=m[3]}else if(m[4]){n=document.createElement('code');n.textContent=m[4]}else{n=document.createElement('a');n.textContent=m[5];n.href=m[6];n.target='_blank';n.rel='noopener'}" +
  "el.appendChild(n);i=re.lastIndex}if(i<s.length)el.appendChild(document.createTextNode(s.slice(i)));return el}" +
  "function mk(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)inl(e,text);return e}";
/** In the page: the shared database when the page has it (Coder adds it when the page is served), files to save, a status line. */
export const DB_HELPERS = "var DB=window.claude&&window.claude.db?window.claude.db:null;" +
  "function status(t){var s=document.getElementById('status');if(s)s.textContent=t}" +
  "function unsaved(e){status(e&&e.code==='not_found'?'Not saved: only people with edit access can change this page':'Not saved: '+e.message)}" +
  "function dl(name,data,type){if(window.claude&&window.claude.download)return window.claude.download(name,data,type).then(function(){status('Ready to save: '+name)}).catch(function(e){status(e.message)});status('Saving files works when the page is opened from gofarther.dev');return Promise.resolve()}";

/**
 * WHAT WAS CUT TO FIT (2026-12-26): a list or a text longer than its type keeps was cut without a word. `cutsIn(data, make)`
 * runs `make` (a type's normalize) and answers { out, cut }: `cut` one line for each, naming where it is in the data.
 */
let cuts = null;
const cutAt = (v, max) => { if (cuts && !cuts.some((c) => c.v === v)) cuts.push({ v, max }); };
export function cutsIn(data, make) {
  cuts = [];
  let out, all; try { out = make(data); } finally { all = cuts; cuts = null; }
  const where = (v, at, path, depth) => {
    if (at === v) return path || "the data";
    if (depth > 6 || !at || typeof at !== "object") return "";
    for (const [k, x] of Object.entries(at)) { const p = where(v, x, Array.isArray(at) ? path + "[" + k + "]" : path ? path + "." + k : k, depth + 1); if (p) return p; }
    return "";
  };
  const lines = all.slice(0, 5).map(({ v, max }) => (where(v, data, "", 0) || "a value") + " has " + v.length.toLocaleString("en-US") + (typeof v === "string" ? " characters" : " entries") + ": only the first " + max.toLocaleString("en-US") + " were kept");
  return { out, cut: lines.join("; ") + (all.length > 5 ? "; and " + (all.length - 5) + " more" : "") };
}
/** Plain text from the data, cut to `max`. */
export const text = (v, max = 2000) => { if (v == null) return ""; const t = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""); if (t.length > max) cutAt(typeof v === "string" ? v : t, max); return t.slice(0, max); };
export const num = (v, dflt = 0) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : dflt);
export const arr = (v, max = 200) => { if (!Array.isArray(v)) return []; if (v.length > max) cutAt(v, max); return v.slice(0, max); };
