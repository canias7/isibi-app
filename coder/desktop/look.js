// GO FARTHER'S OWN SETTINGS IN THE VOICE VIEW (owner, 2026-12-20: "2 things to move to the command center instead of coder, the
// language and the colors, meaning the dark and light thing ... in the settings in command center"). The voice view's menu has a
// Settings icon (a gear) whose tabs are Appearance (Light, Dark) and Language (the dictation languages). Both are the very
// settings Coder's page used: the theme (app.js window.gfTheme, saved in the page as gf_theme) and the dictation language
// (coder-voice.js, saved in the page as gf_voice.language). This file keeps the app's copy of the two and decides the answers;
// main.js asks Coder's page (op "look") and tells it (the voice:look message) when they change.
//   - The app's copy (look.json) wins once something was chosen here; until then the page's own values are shown.
//   - Changed while Coder's window is closed, the page takes them when it opens next (preload voice.look()).
// No Electron in this file, so the tests run it.
"use strict";

const fs = require("fs");
const { writeWhole } = require("./keep-file.js");

/** The dictation languages, the same list and names as Coder's page (coder/public/coder-voice.js LANGS; a test checks). */
const LANGS = [["cs", "Czech"], ["da", "Danish"], ["nl", "Dutch"], ["en", "English"], ["fr", "French"], ["de", "German"], ["el", "Greek"], ["hi", "Hindi"], ["id", "Indonesian"], ["it", "Italian"], ["ja", "Japanese"], ["ko", "Korean"], ["no", "Norwegian"], ["pl", "Polish"], ["pt", "Portuguese"], ["ru", "Russian"], ["es", "Spanish"], ["sv", "Swedish"], ["tr", "Turkish"], ["uk", "Ukrainian"]];
const THEMES = [["light", "Light"], ["dark", "Dark"]];
const DEFAULTS = { theme: "light", language: "en" };

const okTheme = (v) => (v === "light" || v === "dark" ? v : "");
const okLang = (v) => (LANGS.some(([c]) => c === v) ? v : "");
/** Only the two settings, each only when it is a known value. */
function clean(o) {
  const x = o && typeof o === "object" ? o : {};
  const out = {};
  if (okTheme(x.theme)) out.theme = x.theme;
  if (okLang(x.language)) out.language = x.language;
  return out;
}

/**
 * makeLook({ file, ask, push }):
 *   file  where the app's copy is kept (userData/look.json)
 *   ask   () → Promise of Coder's page's own { theme, language }, or null while it isn't open
 *   push  (look) → tells Coder's page at once (false while it isn't open)
 * → { get(), set(patch), saved() }
 *   get()   → { theme, language, themes, langs }: the app's copy over the page's values over the defaults
 *   set(p)  → the same after saving p (only known values) and telling the page; { error } for nothing known
 *   saved() → the app's copy alone (what the page takes when it opens)
 */
function makeLook({ file, ask = async () => null, push = () => false } = {}) {
  let kept = null;
  function saved() {
    if (kept) return { ...kept };
    try { kept = clean(JSON.parse(fs.readFileSync(file, "utf8"))); } catch { kept = {}; }
    return { ...kept };
  }
  function write(v) {
    kept = clean(v);
    try { writeWhole(file, JSON.stringify(kept)); } catch { /* kept for this run only */ }
  }
  const view = (v) => ({ ...DEFAULTS, ...v, themes: THEMES.map(([id, name]) => ({ id, name })), langs: LANGS.map(([id, name]) => ({ id, name })) });
  async function get() {
    const mine = saved();
    let page = {};
    if (!mine.theme || !mine.language) page = clean(await Promise.resolve(ask()).catch(() => null));
    return view({ ...page, ...mine });
  }
  async function set(patch) {
    const p = clean(patch);
    if (!p.theme && !p.language) return { ...(await get()), error: "Pick Light or Dark, or one of the languages." };
    // (The page's current value of the other setting is kept too, so both agree from now on.)
    const now = await get();
    write({ theme: now.theme, language: now.language, ...p });
    const v = view(saved());
    try { push({ theme: v.theme, language: v.language }); } catch { /* the page takes it when it opens */ }
    return v;
  }
  return { get, set, saved };
}

module.exports = { makeLook, clean, LANGS, THEMES, DEFAULTS };
