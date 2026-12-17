// THE PAGE'S LANGUAGE (the owner, 2026-12-17: "add like the 50 most used languages for now, translating the app coder speaks
// about and how coder talks both"). Loaded first, in <head>, so the page is in its language from its first paint.
//
// HOW IT WORKS. Each language is one file, /i18n/<code>.json: the page's English words → that language's. Nothing in the
// page's own code changes: once a language other than English is on, every text the page shows, and its placeholder, title
// and aria-label, is looked up as it appears and shown in that language when the file has it. Anything a file doesn't have
// stays English. A text with a number or a name in it matches its "{n}" / "{name}" entry. The chat itself (Coder's answers,
// your messages, chat names, code, commands, file names) is never touched: SKIP below. `t()` is there for code that wants a
// translated string directly.
//
// THE CHOICE. Settings ▸ General ▸ Language, saved with the account's settings (so the desktop app, the phone app and the
// browser agree) and remembered on this device so the next start shows it at once. "Automatic" (the default) is this
// computer's language when it is one of the 50, else English. Arabic, Urdu, Persian and Hebrew turn the page right to left.
// The same list is container/coder-languages.mjs (Coder's answers; test lang-1217 keeps them equal).
(function () {
  'use strict';
  // [code, its own name, its English name, right-to-left]
  const LANGS = [
    ['en', 'English', 'English', false], ['zh-CN', '简体中文', 'Chinese (Simplified)', false], ['zh-TW', '繁體中文', 'Chinese (Traditional)', false],
    ['hi', 'हिन्दी', 'Hindi', false], ['es', 'Español', 'Spanish', false], ['fr', 'Français', 'French', false], ['ar', 'العربية', 'Arabic', true],
    ['bn', 'বাংলা', 'Bengali', false], ['pt', 'Português', 'Portuguese', false],
    ['ru', 'Русский', 'Russian', false], ['ur', 'اردو', 'Urdu', true], ['id', 'Bahasa Indonesia', 'Indonesian', false], ['de', 'Deutsch', 'German', false],
    ['ja', '日本語', 'Japanese', false], ['sw', 'Kiswahili', 'Swahili', false], ['mr', 'मराठी', 'Marathi', false], ['te', 'తెలుగు', 'Telugu', false],
    ['tr', 'Türkçe', 'Turkish', false], ['ta', 'தமிழ்', 'Tamil', false], ['vi', 'Tiếng Việt', 'Vietnamese', false], ['ko', '한국어', 'Korean', false],
    ['it', 'Italiano', 'Italian', false], ['th', 'ไทย', 'Thai', false], ['gu', 'ગુજરાતી', 'Gujarati', false], ['fa', 'فارسی', 'Persian', true],
    ['pl', 'Polski', 'Polish', false], ['uk', 'Українська', 'Ukrainian', false], ['kn', 'ಕನ್ನಡ', 'Kannada', false], ['ml', 'മലയാളം', 'Malayalam', false],
    ['pa', 'ਪੰਜਾਬੀ', 'Punjabi', false], ['fil', 'Filipino', 'Filipino (Tagalog)', false], ['ha', 'Hausa', 'Hausa', false], ['my', 'မြန်မာ', 'Burmese', false],
    ['ro', 'Română', 'Romanian', false], ['nl', 'Nederlands', 'Dutch', false], ['el', 'Ελληνικά', 'Greek', false], ['cs', 'Čeština', 'Czech', false],
    ['hu', 'Magyar', 'Hungarian', false], ['sv', 'Svenska', 'Swedish', false], ['he', 'עברית', 'Hebrew', true], ['ms', 'Bahasa Melayu', 'Malay', false],
    ['am', 'አማርኛ', 'Amharic', false], ['yo', 'Yorùbá', 'Yoruba', false], ['ne', 'नेपाली', 'Nepali', false], ['si', 'සිංහල', 'Sinhala', false],
    ['km', 'ខ្មែរ', 'Khmer', false], ['da', 'Dansk', 'Danish', false], ['fi', 'Suomi', 'Finnish', false], ['nb', 'Norsk', 'Norwegian', false],
    ['uz', 'Oʻzbekcha', 'Uzbek', false],
  ];
  const BY = new Map(LANGS.map((l) => [l[0].toLowerCase(), l]));
  const ALIASES = { zh: 'zh-CN', 'zh-hans': 'zh-CN', 'zh-sg': 'zh-CN', 'zh-hant': 'zh-TW', 'zh-hk': 'zh-TW', 'zh-mo': 'zh-TW', tl: 'fil', no: 'nb', nn: 'nb', iw: 'he', in: 'id', 'pa-guru': 'pa' };
  // (The files' version: a new one is fetched, not the copy this device keeps, when it changes.)
  const VERSION = '2026-12-17.2';
  const KEY = 'gf-lang', TKEY = 'gf-lang-table';
  // The parts of the page never translated: the chat's own words, chat names, code, and what is typed.
  const SKIP = 'script,style,code,pre,kbd,samp,svg,[contenteditable="true"],[data-no-i18n],.cd-ai,.cd-bubble,.cd-peer-bubble,.gf-item-t,.cd-title-t';
  const ATTRS = ['placeholder', 'title', 'aria-label'];

  function codeOf(tag) {
    const t = String(tag || '').trim().replace(/_/g, '-').toLowerCase();
    if (!t || t.length > 35) return '';
    if (BY.has(t)) return BY.get(t)[0];
    if (ALIASES[t]) return ALIASES[t];
    const parts = t.split('-');
    for (let n = parts.length - 1; n >= 1; n--) { const p = parts.slice(0, n).join('-'); if (BY.has(p)) return BY.get(p)[0]; if (ALIASES[p]) return ALIASES[p]; }
    if (parts[0] === 'zh') return parts.includes('hant') || parts.includes('tw') || parts.includes('hk') ? 'zh-TW' : 'zh-CN';
    return '';
  }
  function computerLang() {
    const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]) || [];
    for (const l of list) { const c = codeOf(l); if (c) return c; }
    return 'en';
  }
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private window */ } } };

  let chosen = codeOf(store.get(KEY) || '');         // the saved choice: a code, or '' for Automatic
  if (chosen && !BY.has(chosen.toLowerCase())) chosen = '';
  let code = 'en', table = null, plural = new Map(), patterns = [], obs = null, asked = 0;

  function setTable(obj) {
    table = new Map(); plural = new Map(); patterns = [];
    for (const k of Object.keys(obj || {})) {
      const v = obj[k];
      // (A count's words, by the language's plural forms: { one, few, many, other, ... }, as Intl.PluralRules names them.)
      if (v && typeof v === 'object' && typeof v.other === 'string') { plural.set(k, v); continue; }
      if (typeof v !== 'string' || !v) continue;
      if (/\{\w+\}/.test(k)) {
        const names = [];
        const src = '^' + k.split(/(\{\w+\})/).map((p) => { const m = /^\{(\w+)\}$/.exec(p); if (m) { names.push(m[1]); return '(.+?)'; } return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('') + '$';
        patterns.push({ re: new RegExp(src), names, to: v });
      }
      table.set(k, v);
    }
  }
  const fill = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m)) : String(s));
  /** The English text in the page's language (English when there is no translation), with {name}s filled in. */
  function t(text, vars) { const s = String(text); return fill((table && table.get(s)) || s, vars); }
  /** A count in words, with the plural form the page's language uses for that number ({n} is the number, written the
   *  language's way). `text` is the English for many ("{n} files"), `one` the English for one ("{n} file"). Never add an
   *  "s": Arabic has six forms, Polish and Russian three, Japanese one. */
  function tn(text, n, vars, one) {
    const num = Number(n), s = String(text), forms = table ? plural.get(s) : null;
    let rule = 'other';
    try { rule = new Intl.PluralRules(forms ? code : 'en').select(num); } catch (e) { /* an old browser: other */ }
    const pick = forms ? (forms[rule] || forms.other) : (rule === 'one' && one ? one : s);
    let shown = String(n);
    try { shown = Number.isFinite(num) ? num.toLocaleString(code === 'en' ? 'en-US' : code) : shown; } catch (e) { /* as it is */ }
    return fill(pick, Object.assign({}, vars || {}, { n: shown }));
  }
  // One shown text → its translation, or null.
  function look(s) {
    if (!table) return null;
    const k = s.trim();
    if (!k || !/[A-Za-z]/.test(k)) return null;
    let v = table.get(k);
    if (v == null) {
      const k1 = k.replace(/\s+/g, ' ');
      v = table.get(k1);
      if (v == null) for (const p of patterns) { const m = p.re.exec(k1); if (m) { const vars = {}; p.names.forEach((n, i) => { vars[n] = m[i + 1]; }); v = fill(p.to, vars); break; } }
    }
    if (v == null) return null;
    const lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0];
    return lead + v + tail;
  }
  // (Each text node and attribute keeps its English and what was shown, so a change of language starts from the English,
  // and a text the page puts there later is taken as the new English.)
  const textWas = new WeakMap(), attrWas = new WeakMap();
  const skipped = (el) => !el || (el.closest && el.closest(SKIP));
  function doText(n) {
    if (n.parentElement && n.parentElement.tagName === 'TEXTAREA') return;
    const now = n.nodeValue, w = textWas.get(n);
    if (code === 'en') { if (w) { textWas.delete(n); if (now === w.out) n.nodeValue = w.en; } return; }
    const en = w && now === w.out ? w.en : now;
    const out = look(en);
    if (out == null) { if (w) textWas.delete(n); if (w && now === w.out) n.nodeValue = en; return; }
    textWas.set(n, { en, out });
    if (now !== out) n.nodeValue = out;
  }
  function doAttr(el, a) {
    const now = el.getAttribute(a);
    if (now == null) return;
    let m = attrWas.get(el); const w = m && m[a];
    if (code === 'en') { if (w) { delete m[a]; if (now === w.out) el.setAttribute(a, w.en); } return; }
    const en = w && now === w.out ? w.en : now;
    const out = look(en);
    if (out == null) { if (w) { delete m[a]; if (now === w.out) el.setAttribute(a, en); } return; }
    if (!m) { m = {}; attrWas.set(el, m); }
    m[a] = { en, out };
    if (now !== out) el.setAttribute(a, out);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipped(root.parentElement)) doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && skipped(root)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    if (root.nodeType === 1) for (const a of ATTRS) if (root.hasAttribute(a)) doAttr(root, a);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else for (const a of ATTRS) if (n.hasAttribute(a)) doAttr(n, a);
    }
  }
  function onChange(list) {
    for (const r of list) {
      if (r.type === 'childList') r.addedNodes.forEach(walk);
      else if (r.type === 'characterData') { if (!skipped(r.target.parentElement)) doText(r.target); }
      else if (r.type === 'attributes' && !skipped(r.target)) doAttr(r.target, r.attributeName);
    }
  }
  function watch(on) {
    if (on && !obs && typeof MutationObserver === 'function') {
      obs = new MutationObserver(onChange);
      obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    } else if (!on && obs) { obs.disconnect(); obs = null; }
  }
  function mark() {
    const l = BY.get(code.toLowerCase()), root = document.documentElement;
    root.lang = code; root.dir = l && l[3] ? 'rtl' : 'ltr';
  }
  // The page in `c` now: its words from this device's copy at once, then the file's newest.
  function apply(c, obj) {
    code = c; mark();
    if (c === 'en') { table = null; patterns = []; } else setTable(obj || {});
    // (A change while the observer runs: take the records waiting first, so none is read with the new table by mistake.)
    if (obs) onChange(obs.takeRecords());
    watch(c !== 'en');
    if (document.body) walk(document.body);
    walk(document.head && document.querySelector('title') ? document.querySelector('title') : null);
    relabel();
    try { window.dispatchEvent(new CustomEvent('gf:lang', { detail: { code: c } })); } catch (e) { /* old browser */ }
  }
  function cached(c) {
    try { const x = JSON.parse(store.get(TKEY) || 'null'); return x && x.code === c ? x : null; } catch (e) { return null; }
  }
  async function load(c) {
    const n = ++asked;
    const have = cached(c);
    if (have && have.v === VERSION) { if (n === asked) apply(c, have.table); return true; }
    if (have) apply(c, have.table);
    try {
      const r = await fetch('/i18n/' + encodeURIComponent(c) + '.json?v=' + encodeURIComponent(VERSION), { credentials: 'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      const obj = await r.json();
      if (n !== asked) return false;
      store.set(TKEY, JSON.stringify({ code: c, v: VERSION, table: obj }));
      apply(c, obj);
      return true;
    } catch (e) { if (n === asked && !have) apply('en'); return false; }
  }
  /** Use the account's saved choice (a code, or '' for Automatic). The page calls it once its settings are read, and on a change. */
  function setChoice(saved) {
    const old = { 'pt-br': 'pt', 'pt-pt': 'pt' }[String(saved).toLowerCase()]; // (the two Portuguese entries of earlier on 2026-12-17)
    chosen = old || (typeof saved === 'string' && BY.has(saved.toLowerCase()) ? BY.get(saved.toLowerCase())[0] : '');
    store.set(KEY, chosen || null);
    relabel();
    const c = chosen || computerLang();
    if (c === code && (c === 'en' || table)) return Promise.resolve(true);
    if (c === 'en') { asked++; apply('en'); return Promise.resolve(true); }
    return load(c);
  }
  // (Every picker on the page shows the choice now: the settings card may have been drawn again before it changed.)
  function relabel() { document.querySelectorAll && document.querySelectorAll('.gf-langbtn').forEach((b) => { if (typeof b.gfLabel === 'function') b.textContent = b.gfLabel(); }); }
  /** The locale for dates and numbers the page formats: [] (the computer's own) in English. */
  const locale = () => (code === 'en' ? [] : [code]);

  // THE LANGUAGE PICKER (Settings ▸ General): a button with the choice, and a list to search, each language in its own
  // name with its English name in grey. `onPick(code)`, '' for Automatic.
  function picker(btn, onPick) {
    if (!btn) return;
    const name = (c) => { const l = BY.get(String(c).toLowerCase()); return l ? l[1] : ''; };
    const label = () => (chosen ? name(chosen) : t('Automatic') + ' · ' + name(computerLang()));
    btn.textContent = label();
    btn.gfLabel = label;
    btn.setAttribute('data-no-i18n', '');
    btn.setAttribute('aria-haspopup', 'listbox');
    let pop = null;
    const close = () => { if (pop) { pop.remove(); pop = null; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', away, true); window.removeEventListener('resize', close); document.removeEventListener('scroll', moved, true); } };
    const moved = (e) => { if (pop && !pop.contains(e.target)) close(); };
    // (On the page itself, fixed under the button: the settings' cards clip what is inside them.)
    const place = () => {
      const r = btn.getBoundingClientRect(), w = Math.min(280, window.innerWidth - 16), h = Math.min(360, window.innerHeight - 16);
      const rtl = document.documentElement.dir === 'rtl';
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, rtl ? r.left : r.right - w));
      const below = r.bottom + 6 + h <= window.innerHeight - 8;
      pop.style.cssText = 'position:fixed;width:' + w + 'px;left:' + left + 'px;' + (below ? 'top:' + (r.bottom + 6) + 'px' : 'bottom:' + (window.innerHeight - r.top + 6) + 'px');
    };
    const away = (e) => { if (pop && !pop.contains(e.target) && e.target !== btn) close(); };
    btn.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (pop) return close();
      pop = document.createElement('div'); pop.className = 'gf-langpop'; pop.setAttribute('data-no-i18n', '');
      const q = document.createElement('input'); q.type = 'search'; q.className = 'gf-langq'; q.placeholder = t('Search languages'); q.setAttribute('aria-label', t('Search languages')); q.autocomplete = 'off'; q.spellcheck = false;
      const ul = document.createElement('div'); ul.className = 'gf-langlist'; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', t('Language'));
      const rows = [['', t('Automatic'), name(computerLang())]].concat(LANGS.map((l) => [l[0], l[1], l[2]]));
      const draw = () => {
        const s = q.value.trim().toLowerCase();
        const hit = rows.filter((r) => !s || (r[1] + ' ' + r[2] + ' ' + r[0]).toLowerCase().includes(s));
        ul.innerHTML = '';
        for (const r of hit) {
          const o = document.createElement('button'); o.type = 'button'; o.className = 'gf-langopt' + (r[0] === chosen ? ' is-on' : ''); o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(r[0] === chosen)); o.dataset.lang = r[0];
          const a = document.createElement('span'); a.className = 'gf-lang-n'; a.textContent = r[1];
          const b = document.createElement('span'); b.className = 'gf-lang-e'; b.textContent = r[2];
          if (r[0]) { a.lang = r[0]; a.dir = 'auto'; }
          o.append(a, b);
          o.onclick = () => { close(); Promise.resolve(onPick(r[0])).then(relabel, () => {}); };
          ul.append(o);
        }
        if (!hit.length) { const p = document.createElement('p'); p.className = 'gf-lang-none'; p.textContent = t('No language matches.'); ul.append(p); }
      };
      q.oninput = draw;
      q.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); } else if (e.key === 'Enter') { const f = ul.querySelector('.gf-langopt'); if (f) { e.preventDefault(); f.click(); } } };
      pop.append(q, ul); draw();
      (document.getElementById('gfApp') || document.body).append(pop); place(); btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('mousedown', away, true); window.addEventListener('resize', close); document.addEventListener('scroll', moved, true);
      q.focus({ preventScroll: true });
      const on = ul.querySelector('.is-on'); if (on) ul.scrollTop = Math.max(0, on.offsetTop - ul.clientHeight / 2);
    };
  }

  window.GF_I18N = { LANGS, VERSION, codeOf, computerLang, t, tn, setChoice, locale, picker, choice: () => chosen, code: () => code, rtl: () => { const l = BY.get(code.toLowerCase()); return !!(l && l[3]); }, look };
  // At once, from this device's copy: no English flash before the account's settings are read.
  const first = chosen || computerLang();
  if (first !== 'en') { const have = cached(first); if (have) apply(first, have.table); else { code = first; mark(); } load(first); } else mark();
})();
