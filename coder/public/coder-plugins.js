/*
 * PLUGINS AND SKILLS ON CODER'S PAGE (the owner, 2026-11-23: the reference app's plugin, skill and onboarding tools in Coder;
 * container/coder-plugins.mjs has the tools, src/coder-plugins.mjs the storage). What this file draws:
 *   - the cards in the chat: Suggested plugins (Install, Not now), Suggested skills (Add, Not now), Proposed skills (Edit,
 *     Save, or Delete one of yours, Not now), the shared guide's link, and the role picker (chips, Other, Skip; Coder waits for it);
 *   - the Plugins page: the installed plugins' panel (Installed, Discover, Marketplaces) and the Skills list (the repository's, saved
 *     ones and plugins').
 * coder.js calls CoderPluginsUI.init once with what it needs, cardHTML/roleHTML while it draws a chat, and the panels from
 * the sidebar. Buttons are found by their data-cpx attribute, wherever they are.
 */
(function () {
  'use strict';
  let X = null; // { call, accountChanged(), esc, project(), draw(), running(), events(), showConnectors() }
  // (The desktop app's bridge, for this computer's switch per account plugin; none in a browser.)
  const HERE = typeof window !== 'undefined' && window.gofartherDesktop && window.gofartherDesktop.local && typeof window.gofartherDesktop.local.pluginSync === 'function' ? window.gofartherDesktop.local : null;
  const st = { installed: null, done: {}, said: {}, ask: {}, saved: null, savedAsked: false, skills: {}, roleSent: {}, roleOther: {}, guides: {}, base: {}, as: {}, loading: false };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    plug: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/></svg>',
    skill: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  };
  const redraw = () => { if (X && X.draw) X.draw(); };
  async function loadInstalled(force) {
    if (!X || st.loading || (st.installed && !force)) return;
    st.loading = true;
    const r = await X.call('/plugins');
    st.loading = false;
    st.installed = r && r.status === 200 && r.data && Array.isArray(r.data.installed) ? installedSet(r.data.installed) : new Set();
    redraw();
  }

  // (THE ACCOUNT'S SAVED SKILLS BY NAME, once: a suggested skill says Added while it is saved, however long ago it was added,
  // and Add again once it was removed. PS15, 2026-12-22.)
  async function loadSaved() {
    if (!X || st.saved || st.savedAsked) return;
    st.savedAsked = true;
    const r = await X.call('/owner-skills');
    if (r && r.status === 200 && r.data && Array.isArray(r.data.saved)) { takeSaved(r.data.saved); redraw(); }
  }
  const takeSaved = (list) => { st.saved = new Map((list || []).map((s) => [String(s && s.name).toLowerCase(), s])); };
  const isSaved = (name, else_) => (st.saved ? st.saved.has(String(name).toLowerCase()) : else_);
  // (What was answered on a chat's cards, kept with the chat: `suggestCards`, read with it; each answer is saved. PS15.)
  function take(cards) {
    for (const id of Object.keys(cards && typeof cards === 'object' ? cards : {})) {
      const c = cards[id] || {};
      if (c.closed) st.done[id] = 'closed';
      for (const n of Array.isArray(c.added) ? c.added : []) st.done[id + ':' + n] = 'ok';
      for (const k of Array.isArray(c.saved) ? c.saved : []) st.done[id + '#' + k] = 'ok';
      for (const [k, n] of Object.entries(c.savedAs && typeof c.savedAs === 'object' ? c.savedAs : {})) st.as[id + '#' + k] = String(n);
      for (const n of Array.isArray(c.removed) ? c.removed : []) st.done[id + '-' + low(n)] = 'ok';
    }
  }
  function keep(card, want) {
    const p = X && X.project && X.project();
    // (Not a private chat's: nothing of it is kept.)
    if (!p || !p.id || (X.privateChat && X.privateChat(p.id))) return;
    X.call('/suggest-cards', { method: 'POST', body: JSON.stringify({ project: p.id, card, ...want }) }).catch(() => {});
  }
  // (Both names of an installed plugin: name and name@marketplace, so a card's either name finds it.)
  const installedSet = (list) => new Set(list.flatMap((p) => [p.name, p.id].filter(Boolean)));
  // (THE SUGGESTION CARD'S WARNING, 2026-12-09: plugins run code with access to your files and shell, as the reference app's.)
  const CARD_WARN = 'Plugins can run code on your computer, with access to your files and shell. Add only plugins you trust.';
  // ── A SKILL'S FORM (the New skill screen, owner-approved drawing, 2026-12-22) ─────────────────────────────────────────────
  // One form for three places: New skill and Edit on the Plugins page, and Edit on a chat's proposed skill. Name, when Coder should
  // use it, what it should do. Saved through POST /owner-skills (src/coder-plugins.mjs saveSkill); a wrong field is said beside it.
  // WHAT IS TYPED IS NEVER LOST: each form is kept as it is typed (this tab's sessionStorage, for the signed-in person only)
  // until it is saved or discarded. Limits: SKILL_BODY_MAX and SKILL_DESC_KEPT there.
  const NAME_OK = /^[a-z0-9][a-z0-9_-]{0,63}$/i, NAME_MAX = 64, WHEN_MAX = 250, TEXT_MAX = 20000, DRAFTS = 'gf_skill_drafts';
  const low = (n) => String(n || '').replace(/^\//, '').toLowerCase();
  const num = (n) => Number(n).toLocaleString('en-US');
  /** "Weekly report" as a skill's name: weekly-report. '' when nothing of it can be one. */
  const tidyName = (t) => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^[-_]+/, '').slice(0, NAME_MAX).replace(/[-_]+$/, '');
  /** The names of what a text's own settings block (--- … --- at its top) sets, as container/coder-skill-names.mjs splitSkill. */
  const settingsIn = (t) => { const m = /^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(String(t || '').replace(/\r\n?/g, '\n').trim()); return m ? [...new Set([...m[0].matchAll(/^([A-Za-z][\w-]*)[ \t]*:/gm)].map((x) => x[1]))] : []; };
  /** Characters that show as nothing but are read by Coder, so what is approved can hold words no one saw. */
  const hiddenIn = (t) => (String(t || '').match(/[\u200b\u2060-\u2064\u202a-\u202e\u2066-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu) || []).length;
  const FORMS = new Map();
  let kept = null;
  const whoNow = () => { try { const A = window.Auth; return String((A && A.userId && A.userId()) || (A && A.email && A.email()) || ''); } catch (e) { return ''; } };
  function drafts() {
    const who = whoNow();
    if (!who) return kept || { who, forms: {}, open: '' };
    if (!kept) { try { kept = JSON.parse(sessionStorage.getItem(DRAFTS) || 'null'); } catch (e) { kept = null; } }
    if (!kept || typeof kept !== 'object' || kept.who !== who || !kept.forms || typeof kept.forms !== 'object') { if (kept && kept.who !== who) FORMS.clear(); kept = { who, forms: {}, open: '' }; }
    return kept;
  }
  const keepDrafts = () => { try { if (Object.keys(kept.forms).length) sessionStorage.setItem(DRAFTS, JSON.stringify(kept)); else sessionStorage.removeItem(DRAFTS); } catch (e) { /* no room: this page still has it */ } };
  const dirty = (f) => f.name !== f.start.name || f.when !== f.start.when || f.text !== f.start.text;
  function keepForm(f) {
    const d = drafts(), p = X && X.project && X.project();
    // (A card's text in a private chat is kept nowhere but on the page.)
    if (dirty(f) && !(f.card && p && X.privateChat && X.privateChat(p.id))) {
      d.forms[f.key] = { orig: f.orig, settings: f.settings, start: f.start, name: f.name, when: f.when, text: f.text, card: f.card || null, at: Date.now() };
      const ks = Object.keys(d.forms); if (ks.length > 20) for (const k of ks.sort((a, b) => d.forms[a].at - d.forms[b].at).slice(0, ks.length - 20)) if (k !== f.key) delete d.forms[k];
    } else delete d.forms[f.key];
    if (d === kept) keepDrafts();
  }
  function dropForm(key) { FORMS.delete(key); const d = drafts(); delete d.forms[key]; if (d.open === key) d.open = ''; if (d === kept) keepDrafts(); }
  function openForm(key, made) {
    const d = drafts();
    if (FORMS.has(key)) return FORMS.get(key);
    const k = d.forms[key], s = made || (k && k.start) || { name: '', when: '', text: '' };
    const f = { key, orig: null, settings: [], card: null, ...(made || {}), start: { name: s.name, when: s.when, text: s.text }, name: s.name, when: s.when, text: s.text, errs: {}, offer: '', busy: false, conflict: '', h: 0 };
    if (k) Object.assign(f, { orig: k.orig || null, settings: k.settings || [], start: k.start, name: String(k.name || ''), when: String(k.when || ''), text: String(k.text || ''), card: k.card || null, back: true });
    FORMS.set(key, f);
    return f;
  }
  const fid = (f, k) => 'skf_' + f.key.replace(/[^\w-]/g, '_') + '_' + k;
  const oneLine = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  /** The first field that is not right ('' when all are), each with its words in f.errs. */
  function checkForm(f) {
    const n = f.name.trim(), w = oneLine(f.when), t = f.text.trim();
    f.errs = {}; f.offer = '';
    if (!n) f.errs.name = 'Give the skill a name.';
    else if (!NAME_OK.test(n)) {
      f.offer = tidyName(n);
      f.errs.name = n.length > NAME_MAX && /^[\w-]+$/.test(n) ? 'A name can have at most ' + NAME_MAX + ' characters. This one has ' + num(n.length) + '.' : 'A name can only have letters a to z, digits, - and _, with no spaces.' + (/^[-_]/.test(n) ? ' It starts with a letter or a digit.' : '');
    }
    if (!w) f.errs.when = 'Say when Coder should use it.';
    else if (w.length > WHEN_MAX) f.errs.when = 'This can have at most ' + WHEN_MAX + ' characters. It has ' + num(w.length) + '.';
    if (!t) f.errs.text = 'Say what the skill should do.';
    else if (t.length > TEXT_MAX) f.errs.text = 'This can have at most ' + num(TEXT_MAX) + ' characters. It has ' + num(t.length) + '.';
    return f.errs.name ? 'name' : f.errs.when ? 'when' : f.errs.text ? 'text' : '';
  }
  /** Which skill of the person's this form changes: null saves a new one. On a card, a name of its own makes a new skill and leaves theirs. */
  const changes = (f) => (f.orig && f.card && !f.card.renames && low(f.name.trim()) !== low(f.orig.name) ? null : f.orig);
  const live = {
    name: (f) => 'You\u2019ll type this to use it: <b dir="ltr">/' + esc(NAME_OK.test(f.name.trim()) ? f.name.trim() : tidyName(f.name) || 'name') + '</b>' + (f.card && f.orig && !changes(f) ? '. It is saved as a new skill; your /' + esc(f.orig.name) + ' stays as it is.' : ''),
    text: (f) => notesOf(f.text, changes(f) ? f.settings : []),
    err: (f, k) => (f.errs[k] ? esc(f.errs[k]) + (k === 'name' && f.offer ? ' <button type="button" class="skf-link" data-skf-act="offer" data-skf-form="' + esc(f.key) + '">Use ' + esc(f.offer) + '</button>' : '') : ''),
    all: (f) => (f.conflict === 'changed' ? '<div class="skf-clash" role="alert"><p>/' + esc(f.orig.name) + ' was changed somewhere else since you opened it. Nothing is saved yet.</p><details><summary>See the other one</summary><p><b>' + esc(f.now.name) + '</b> \u00b7 ' + esc(f.now.description) + '</p><pre class="skf-other" tabindex="0" dir="auto">' + esc(f.now.text) + '</pre></details><div class="skf-row">' + actBtn(f, 'mine', 'Save mine over it') + actBtn(f, 'theirs', 'Use the other one') + '</div></div>'
      : f.conflict === 'gone' ? '<div class="skf-clash" role="alert"><p>/' + esc(f.orig.name) + ' isn\u2019t there any more: it was deleted or renamed somewhere else. What you typed is still here.</p><div class="skf-row">' + actBtn(f, 'asnew', 'Save it as a new skill') + '</div></div>'
      : f.errs.all ? '<div class="skf-err" role="alert">' + esc(f.errs.all) + '</div>' : ''),
  };
  const actBtn = (f, act, label) => '<button type="button" class="skf-btn" data-skf-act="' + act + '" data-skf-form="' + esc(f.key) + '"' + (f.busy ? ' disabled' : '') + '>' + label + '</button>';
  /** What a skill's text brings that is easy to miss: settings of its own, and characters that don't show. */
  function notesOf(text, keptSettings) {
    const s = settingsIn(text), h = hiddenIn(text), power = s.filter((k) => /^(allowed-tools|hooks)$/.test(k));
    return (keptSettings && keptSettings.length ? '<p>It also has settings this text doesn\u2019t show: ' + esc(keptSettings.join(', ')) + '. They stay as they are.</p>' : '') +
      (s.length ? '<p>The part between the --- lines at the top is its settings: ' + esc(s.join(', ')) + '.' + (power.length ? ' With ' + esc(power.join(' and ')) + ', it can do things without asking you. Save it only if you know what they do.' : '') + '</p>' : '') +
      (h ? '<p>It has ' + num(h) + ' character' + (h === 1 ? '' : 's') + ' that can\u2019t be seen here but Coder reads.</p>' : '');
  }
  function fieldsHTML(f) {
    const at = (k) => ' id="' + fid(f, k) + '" data-skf="' + k + '" data-skf-form="' + esc(f.key) + '" aria-describedby="' + (k === 'when' ? '' : fid(f, k + '_hint') + ' ') + fid(f, k + '_err') + '"' + (f.errs[k] ? ' aria-invalid="true"' : '') + (f.busy ? ' readonly' : '') + ' dir="auto"';
    const err = (k) => '<div class="skf-err" id="' + fid(f, k + '_err') + '" data-skf-live="err-' + k + '" role="alert">' + live.err(f, k) + '</div>';
    return '<div class="skf-f"><label for="' + fid(f, 'name') + '">Name</label><div class="skf-hint" id="' + fid(f, 'name_hint') + '" data-skf-live="name">' + live.name(f) + '</div><input type="text" class="skf-in"' + at('name') + ' autocomplete="off" autocapitalize="none" spellcheck="false" value="' + esc(f.name) + '">' + err('name') + '</div>' +
      '<div class="skf-f"><label for="' + fid(f, 'when') + '">When should Coder use it?</label><input type="text" class="skf-in"' + at('when') + ' autocomplete="off" value="' + esc(f.when) + '">' + err('when') + '</div>' +
      '<div class="skf-f"><label for="' + fid(f, 'text') + '">What should it do?</label><textarea class="skf-in skf-text" rows="6"' + at('text') + (f.h ? ' style="height:' + f.h + 'px"' : '') + '>\n' + esc(f.text) + '</textarea>' + err('text') + '<div class="skf-hint skf-notes" id="' + fid(f, 'text_hint') + '" data-skf-live="text">' + live.text(f) + '</div></div>' +
      '<div data-skf-live="all">' + live.all(f) + '</div>' +
      '<div class="skf-foot"><button type="button" class="skf-btn" data-skf-act="cancel" data-skf-form="' + esc(f.key) + '">Cancel</button><button type="submit" class="skf-btn skf-go" data-skf-act="save" data-skf-form="' + esc(f.key) + '"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Saving\u2026' : 'Save skill') + '</button></div>';
  }
  const formEl = (f) => document.querySelector('.skf[data-form="' + CSS.escape(f.key) + '"]');
  const setHTML = (n, h) => { if (n && n.dataset.was !== h) { n.dataset.was = h; n.innerHTML = h; } };
  /** The form on the page brought up to date without touching the boxes, so the cursor and a word being composed stay. */
  function showForm(f) {
    const el = formEl(f);
    if (!el) return;
    for (const n of el.querySelectorAll('[data-skf-live]')) { const k = n.dataset.skfLive; setHTML(n, k.startsWith('err-') ? live.err(f, k.slice(4)) : live[k](f)); }
    for (const n of el.querySelectorAll('[data-skf]')) { if (f.errs[n.dataset.skf]) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); n.readOnly = f.busy; if (n.value !== f[n.dataset.skf]) n.value = f[n.dataset.skf]; }
    const go = el.querySelector('[data-skf-act="save"]'); if (go) { go.disabled = f.busy; go.textContent = f.busy ? 'Saving\u2026' : 'Save skill'; }
    growForm(f);
  }
  /** The instructions' box as tall as its text, to most of a window's height; then it scrolls. */
  function growForm(f) {
    const t = document.getElementById(fid(f, 'text'));
    if (!t || !t.offsetParent) return;
    const pg = t.closest('.cd-page, #cdLog'), top = pg ? pg.scrollTop : 0;
    t.style.height = 'auto';
    f.h = Math.max(136, Math.min(t.scrollHeight + 2, Math.max(220, Math.round(innerHeight * 0.6))));
    t.style.height = f.h + 'px';
    if (pg) pg.scrollTop = top;
  }
  const focusField = (f, k) => { const n = document.getElementById(fid(f, k)); if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); } };
  /** Saves a form. → what the server answered when it is saved, else null with the reason on the form (f.errs, f.conflict). */
  async function saveForm(f) {
    if (f.busy) return null;
    const bad = checkForm(f);
    f.conflict = ''; f.exists = false;
    if (bad) { showForm(f); focusField(f, bad); return null; }
    f.busy = true; showForm(f);
    const orig = changes(f), sent = { name: f.name.trim(), description: oneLine(f.when), body: f.text.trim(), ...(orig ? { edit: { name: orig.name, rev: orig.rev } } : {}) };
    let r = null;
    try { r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify(sent) }); } catch (e) { r = null; }
    f.busy = false;
    const d = (r && r.data) || {};
    if (r && r.status === 200 && d.ok) {
      const s = d.skill || sent;
      if (st.saved) { if (orig) st.saved.delete(low(orig.name)); st.saved.set(low(s.name), { name: s.name, description: s.description }); }
      if (orig) delete st.base[low(orig.name)];
      delete st.base[low(s.name)];
      dropForm(f.key);
      return { ...d, skill: s };
    }
    const say = String(d.error || '').trim();
    if (d.changed && d.now) { f.conflict = 'changed'; f.now = d.now; }
    else if (d.gone) f.conflict = 'gone';
    else if (d.exists) { f.errs.name = 'You already have a skill called ' + ((d.was && d.was.name) || sent.name) + '. Pick another name' + (f.card || orig ? '.' : ', or open that one in Yours to change it.'); f.exists = true; }
    else if (d.field && say) f.errs[{ name: 'name', description: 'when' }[d.field] || 'text'] = say;
    else f.errs.all = (r && r.status >= 400 && say ? say.replace(/([^.!?])$/, '$1.') : 'Coder can\u2019t be reached right now.') + ' It isn\u2019t saved yet. What you typed is still here: try again in a moment.';
    showForm(f);
    if (f.errs.name || f.errs.when || f.errs.text) focusField(f, f.errs.name ? 'name' : f.errs.when ? 'when' : 'text');
    return null;
  }
  const discard = (f) => (!dirty(f) || !X.sure ? Promise.resolve(true) : X.sure(f.start.name ? 'Discard your changes?' : 'Discard this skill?', 'What you typed here is not saved.', 'Discard'));
  /** A press on a form's own buttons; Cancel and Save go on in `f.done(saved | null)`, which the place it is in sets. */
  async function formAct(act, f) {
    if (!f || f.busy) return;
    if (act === 'offer') { f.name = f.offer; f.offer = ''; delete f.errs.name; keepForm(f); showForm(f); return focusField(f, 'name'); }
    if (act === 'cancel') { if (!(await discard(f))) { const b = formEl(f) && formEl(f).querySelector('[data-skf-act="cancel"]'); if (b) b.focus(); return; } dropForm(f.key); return f.done && f.done(null); }
    if (act === 'mine') { f.orig = { name: f.now.name, rev: f.now.rev }; f.settings = f.now.settings || []; }
    if (act === 'theirs') { const n = f.now; Object.assign(f, { conflict: '', errs: {}, orig: { name: n.name, rev: n.rev }, settings: n.settings || [], name: n.name, when: n.description, text: n.text, start: { name: n.name, when: n.description, text: n.text } }); keepForm(f); showForm(f); return focusField(f, 'text'); }
    if (act === 'asnew') { f.orig = null; f.settings = []; }
    const got = await saveForm(f);
    if (got && f.done) f.done(got);
  }
  document.addEventListener('click', (ev) => { const b = ev.target && ev.target.closest && ev.target.closest('[data-skf-act]'); if (b && !b.disabled) { ev.preventDefault(); formAct(b.dataset.skfAct, FORMS.get(b.dataset.skfForm)); } });
  document.addEventListener('submit', (ev) => { const el = ev.target; if (el && el.matches && el.matches('form.skf')) { ev.preventDefault(); formAct('save', FORMS.get(el.dataset.form)); } });
  document.addEventListener('input', (ev) => {
    const t = ev.target, k = t && t.dataset && t.dataset.skf, f = k && FORMS.get(t.dataset.skfForm);
    if (!f) return;
    f[k] = t.value; delete f.errs[k]; delete f.errs.all; if (k === 'name') f.offer = '';
    // (Too long is said as it happens, not only at Save.)
    if (k === 'when' && oneLine(f.when).length > WHEN_MAX) f.errs.when = 'This can have at most ' + WHEN_MAX + ' characters. It has ' + num(oneLine(f.when).length) + '.';
    if (k === 'text' && f.text.trim().length > TEXT_MAX) f.errs.text = 'This can have at most ' + num(TEXT_MAX) + ' characters. It has ' + num(f.text.trim().length) + '.';
    keepForm(f); showForm(f);
  });
  addEventListener('resize', () => { for (const f of FORMS.values()) if (formEl(f)) growForm(f); });

  // ── A CHAT'S PROPOSED SKILLS ──────────────────────────────────────────────
  /** What changes between two texts, line by line: [[' ' | '-' | '+', line]], every line of the new one among them. */
  function diffLines(a, b) {
    const x = String(a).split('\n'), y = String(b).split('\n'), out = [];
    let s = 0, e = 0;
    while (s < x.length && s < y.length && x[s] === y[s]) s++;
    while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
    const p = x.slice(s, x.length - e), q = y.slice(s, y.length - e), n = p.length, m = q.length;
    for (const l of x.slice(0, s)) out.push([' ', l]);
    if (n * m > 1e6) { for (const l of p) out.push(['-', l]); for (const l of q) out.push(['+', l]); }
    else {
      const w = m + 1, t = new Uint16Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = p[i] === q[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < n || j < m) { if (i < n && j < m && p[i] === q[j]) { out.push([' ', p[i++]]); j++; } else if (i < n && (j >= m || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push(['-', p[i++]]); else out.push(['+', q[j++]]); }
    }
    for (const l of e ? x.slice(x.length - e) : []) out.push([' ', l]);
    return out;
  }
  const lineHTML = ([k, l]) => (k === ' ' ? '<div>' + esc(l) + '\n</div>' : '<div class="' + (k === '-' ? 'is-out' : 'is-in') + '"><span class="skf-sr">' + (k === '-' ? 'Taken out: ' : 'Put in: ') + '</span>' + esc(l) + '\n</div>');
  /** The person's own skill a proposal would change, as it is now: read once, 'asking' or 'failed' meanwhile. */
  function baseOf(name) {
    const k = low(name);
    if (st.base[k] === undefined) {
      st.base[k] = 'asking';
      Promise.resolve(X.call('/owner-skills/' + encodeURIComponent(name))).then((r) => { const s = r && r.status === 200 && r.data && r.data.skill; if (s && s.source === 'saved' && s.rev) st.base[k] = s; else { st.base[k] = 'failed'; if (r && (r.status === 404 || s) && st.saved) { st.saved.delete(k); delete st.base[k]; } } redraw(); }, () => { st.base[k] = 'failed'; redraw(); });
    }
    return st.base[k];
  }
  const propKey = (id, k) => 'card:' + id + '#' + k;
  /** Which of the person's skills a proposed one changes: its old name when it renames one, else its own name; '' for a new one. */
  const targetOf = (s) => { const n = s.replaces && isSaved(s.replaces, false) ? s.replaces : s.name; return isSaved(n, false) ? n : ''; };
  function propForm(id, k, s) {
    const key = propKey(id, k), had = FORMS.get(key);
    if (had) return had;
    const to = targetOf(s), b = to ? baseOf(to) : null;
    const f = openForm(key, { name: s.name, when: s.description, text: s.body, orig: b && b.rev ? { name: b.name, rev: b.rev } : null, settings: b && b.rev ? b.settings || [] : [], card: { id, k, renames: !!(to && low(to) !== low(s.name)) } });
    f.done = (got) => { f.editing = false; if (got) propSaved(id, k, got); redraw(); focusCard(id, k, got ? 'open-skill' : 'edit-skill'); };
    return f;
  }
  const focusCard = (id, k, act) => setTimeout(() => { const b = document.querySelector('[data-cpx="' + act + '"][data-cpx-id="' + CSS.escape(id) + '"][data-cpx-k="' + k + '"]'); if (b) b.focus({ preventScroll: true }); }, 0);
  function propSaved(id, k, got) {
    const n = got.skill.name;
    st.done[id + '#' + k] = 'ok'; st.as[id + '#' + k] = n;
    keep(id, { saved: [Number(k)], savedAs: { [k]: n } });
    st.said[id] = '/' + n + ' is saved' + (got.renamed ? ', in place of /' + got.renamed : got.replaced ? ', in place of the one you had' : '') + ': Coder can use it from your next message.';
  }
  function propHTML(e, key, s, k, closed) {
    const at = ' data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '"', name = st.as[key + '#' + k] || s.name;
    // (By its place on the card, not its name: two of one name are two. PS14, 2026-12-22.)
    if (st.done[key + '#' + k] === 'ok' && isSaved(name, true)) return '<div class="cpx-prop">' + rowHTML(ICON.skill, '/' + name, name === s.name ? s.description : '', '', '<span class="cpx-on">Saved</span><button type="button" class="cpx-btn" data-cpx="open-skill"' + at + '>Open</button>') + '</div>';
    if (!closed && drafts().forms[propKey(key, k)] && !FORMS.has(propKey(key, k))) propForm(key, k, s).editing = true; // (Being changed when the page was loaded again.)
    const f = FORMS.get(propKey(key, k));
    const to = targetOf(s), b = to ? baseOf(to) : null, was = b && b.rev ? b : null, renames = was && low(was.name) !== low(s.name);
    const head = was ? '<p class="cpx-prop-is">' + (renames ? 'Renames your skill <b>/' + esc(was.name) + '</b> to <b>/' + esc(s.name) + '</b>.' : 'Replaces your skill <b>/' + esc(was.name) + '</b>.') : '';
    if (f && f.editing && !closed) return '<div class="cpx-prop">' + (head ? head + '</p>' : '') + '<form class="skf skf-card" novalidate data-form="' + esc(f.key) + '" aria-label="Change the skill before saving it">' + fieldsHTML(f) + '</form></div>';
    const open = st.skills[key + ':' + k] === undefined ? !closed : !!st.skills[key + ':' + k];
    const same = was && !renames && was.description === s.description && was.text.trim() === s.body.trim();
    const texts = was && was.text.trim() !== s.body.trim(); // (Only its name or when it is used changes: the text is shown plain.)
    const busy = f && f.busy, wait = b === 'asking', off = busy || wait || b === 'failed';
    const btns = closed ? '' : same ? '<span class="cpx-on">No changes</span>' : '<button type="button" class="cpx-btn" data-cpx="edit-skill"' + at + (off ? ' disabled' : '') + '>Edit</button><button type="button" class="cpx-btn cpx-go" data-cpx="save-skill"' + at + (off ? ' disabled' : '') + '>' + (busy ? 'Saving\u2026' : was ? 'Save changes' : 'Save') + '</button>';
    const body = !open ? '' : texts ? '<div class="cpx-body cpx-diff" tabindex="0" role="group" dir="auto" aria-label="The whole instructions, with what changes marked">' + diffLines(was.text.trim(), s.body.trim()).map(lineHTML).join('') + '</div>' : '<pre class="cpx-body" tabindex="0" dir="auto" aria-label="The whole instructions">' + esc(s.body) + '</pre>';
    const notes = notesOf(s.body, was ? was.settings : []) + (hiddenIn(s.description) ? '<p>When it is used has characters that can\u2019t be seen.</p>' : '');
    const whenCh = was && was.description !== s.description ? '<p class="cpx-prop-is">When it is used, until now: <span class="is-out">' + esc(was.description) + '</span></p>' : '';
    return '<div class="cpx-prop">' + rowHTML(ICON.skill, '/' + s.name, s.description, '', btns) +
      (head && !same ? head + (texts ? ' What changes is marked below.' : '') + '</p>' : '') + whenCh +
      (b === 'failed' && !closed ? '<p class="cpx-prop-is cpx-err" role="alert">You have a skill called /' + esc(to) + ' already, and it could not be read, so what would change can\u2019t be shown. <button type="button" class="cpx-link" data-cpx="base-again"' + at + ' data-cpx-name="' + esc(to) + '">Try again</button></p>' : '') +
      (f && !closed ? ['name', 'when', 'text', 'all'].filter((x) => f.errs[x]).map((x) => '<p class="cpx-prop-is cpx-err" role="alert">' + esc(f.errs[x]) + '</p>').join('') : '') +
      body + (notes ? '<div class="cpx-prop-is skf-notes">' + notes + '</div>' : '') +
      '<button type="button" class="cpx-show" data-cpx="show"' + at + ' aria-expanded="' + open + '">' + (open ? 'Hide instructions' : 'Show instructions') + '</button></div>';
  }
  function removeHTML(key, s, closed) {
    const at = key + '-' + low(s.name), gone = st.done[at] === 'ok' || (st.saved && !isSaved(s.name, false));
    return '<div class="cpx-prop">' + rowHTML(ICON.skill, '/' + s.name, s.description, gone ? '' : 'Deleting takes it out of all your chats. It can\u2019t be brought back.', gone ? '<span class="cpx-on">Deleted</span>' : closed ? '' : '<button type="button" class="cpx-btn" data-cpx="remove-skill" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(s.name) + '"' + (st.done[at] === 'busy' ? ' disabled' : '') + '>' + (st.done[at] === 'busy' ? 'Deleting\u2026' : 'Delete') + '</button>') + '</div>';
  }
  function proposeHTML(e, key, closed, said, foot) {
    loadSaved();
    const list = (e.skills || []).map((s) => ({ ...s, name: String(s.name || ''), description: String(s.description || ''), body: String(s.body || '') })), rm = Array.isArray(e.remove) ? e.remove : [];
    const title = !list.length ? (rm.length === 1 ? 'Delete a skill' : 'Delete skills') : list.every((s, k) => st.done[key + '#' + k] !== 'ok' && targetOf(s)) && !rm.length ? (list.length === 1 ? 'Change a skill' : 'Change skills') : list.length + rm.length === 1 ? 'Proposed skill' : 'Proposed skills';
    const left = list.some((s, k) => st.done[key + '#' + k] !== 'ok') || rm.some((s) => st.done[key + '-' + low(s.name)] !== 'ok' && isSaved(s.name, true));
    return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>' + title + '</b>' + (list.length ? '<span class="cpx-sub">Nothing is saved until you press Save. A saved skill works in all your chats.</span>' : '') + '</div>' +
      list.map((s, k) => propHTML(e, key, s, k, closed)).join('') + rm.map((s) => removeHTML(key, s, closed)).join('') + said + (left ? foot : '') + '</div>';
  }
  /** The proposed-skills card's own buttons. */
  async function propAct(act, b) {
    const id = b.dataset.cpxId || '', k = b.dataset.cpxK, name = b.dataset.cpxName || '';
    if (act === 'base-again') { delete st.base[low(name)]; return redraw(); }
    if (act === 'open-skill') { const n = st.as[id + '#' + k] || ((findEvent(id, 'skills_propose') || { skills: [] }).skills[Number(k)] || {}).name; return hub(X.chat ? X.chat() : null, 'skills', null, '', n); }
    if (act === 'remove-skill') {
      const at = id + '-' + low(name);
      st.done[at] = 'busy'; redraw();
      const r = await X.call('/owner-skills/' + encodeURIComponent(name), { method: 'DELETE' }).catch(() => null);
      if (r && (r.status === 200 || r.status === 404)) { st.done[at] = 'ok'; if (st.saved) st.saved.delete(low(name)); delete st.base[low(name)]; dropForm('edit:' + low(name)); keep(id, { removed: [name] }); st.said[id] = '/' + name + ' is deleted.'; }
      else { delete st.done[at]; st.said[id] = '/' + name + ' could not be deleted: ' + ((r && r.data && r.data.error) || 'Coder can\u2019t be reached right now. Try again in a moment.'); }
      return redraw();
    }
    const e = findEvent(id, 'skills_propose'), s = e && e.skills && e.skills[Number(k)];
    if (!s) return;
    delete st.said[id];
    if (act === 'edit-skill') { const f = propForm(id, k, s); f.errs = {}; f.editing = true; redraw(); showForm(f); return focusField(f, 'name'); }
    // SAVE, as it is shown: the text of the card itself, and for a change the skill it was compared with.
    const f = propForm(id, k, s), go = saveForm(f);
    redraw();
    const got = await go;
    if (got) return f.done(got);
    // (The name is taken by one saved meanwhile, or the skill changed or went: shown again as it is now, to look at first.)
    if (f.exists || f.conflict) {
      st.said[id] = f.conflict === 'gone' ? 'Your skill /' + f.orig.name + ' isn\u2019t there any more. Saving makes a new one.' : f.conflict ? 'Your skill /' + f.orig.name + ' was changed somewhere else meanwhile. Look at what changes now, then save.' : 'You already have a skill called /' + s.name + '. Look at what would change, then save.';
      if (f.conflict === 'changed') st.base[low(f.orig.name)] = { ...f.now, source: 'saved' };
      else if (f.conflict === 'gone') { if (st.saved) st.saved.delete(low(f.orig.name)); delete st.base[low(f.orig.name)]; }
      else { delete st.base[low(s.name)]; if (!st.saved) st.saved = new Map(); st.saved.set(low(s.name), { name: s.name, description: '' }); }
      dropForm(f.key);
    } else if (f.errs.name || f.errs.when || f.errs.text) { f.editing = true; redraw(); showForm(f); return focusField(f, f.errs.name ? 'name' : f.errs.when ? 'when' : 'text'); }
    return redraw();
  }

  // ── THE CARDS ─────────────────────────────────────────────────────────────
  function rowHTML(icon, name, desc, extra, btn) {
    return '<div class="cpx-row">' + '<span class="cpx-ic">' + icon + '</span><div class="cpx-name"><b>' + esc(name) + '</b><span>' + esc(desc) + '</span>' + (extra ? '<small>' + esc(extra) + '</small>' : '') + '</div>' + btn + '</div>';
  }
  function cardHTML(e) {
    const key = String(e.id || '');
    const closed = st.done[key] === 'closed';
    const said = st.said[key] ? '<div class="cpx-note" role="status">' + esc(st.said[key]) + (st.failed && st.failed[key] ? ' <button type="button" class="cpx-link" data-cpx="details" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(st.failed[key]) + '">See details</button>' : '') + '</div>' : '';
    const foot = closed ? '' : '<div class="cpx-foot"><button type="button" class="cpx-later" data-cpx="close" data-cpx-id="' + esc(key) + '">Not now</button></div>';
    if (e.type === 'plugins_suggest') {
      loadInstalled(false);
      const rows = (e.plugins || []).map((p) => {
        // (Add, then Manage, as the reference app's card: Manage opens the plugin on the Plugins page. 2026-12-09.)
        const on = p.installed || (st.installed && st.installed.has(p.name)) || st.done[key + ':' + p.name] === 'ok';
        const busy = st.done[key + ':' + p.name] === 'busy';
        const btn = on ? '<button type="button" class="cpx-btn" data-cpx="manage" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(p.name) + '">Manage</button>'
          : busy ? '<button type="button" class="cpx-btn" disabled>Adding…</button>'
          : closed ? '' : '<button type="button" class="cpx-btn" data-cpx="install" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(p.name) + '">Add</button>';
        return rowHTML(ICON.plug, p.name, p.description, p.name + ': ' + shownContents(p), btn);
      }).join('');
      return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>Suggested plugins</b><span class="cpx-sub">Adding one turns it on for your account, in every chat, and it stays on until you turn it off.</span></div>' + (e.reason ? '<p class="cpx-why">' + esc(e.reason) + '</p>' : '') + rows +
        '<p class="cpx-warn cpx-cardwarn">' + esc(CARD_WARN) + '</p>' + said + foot + '</div>';
    }
    if (e.type === 'skills_suggest') {
      loadSaved();
      const rows = (e.skills || []).map((s) => {
        const on = isSaved(s.name, s.saved || st.done[key + ':' + s.name] === 'ok');
        return rowHTML(ICON.skill, s.name, s.description, '', on ? '<span class="cpx-on">Added</span>' : closed ? '' : '<button type="button" class="cpx-btn" data-cpx="add-skill" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(s.name) + '">Add</button>');
      }).join('');
      return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>Suggested skills</b></div>' + (e.reason ? '<p class="cpx-why">' + esc(e.reason) + '</p>' : '') + rows + said + foot + '</div>';
    }
    if (e.type === 'skills_propose') return proposeHTML(e, key, closed, said, foot);
    // (THE GUIDE'S LINK, 2026-12-22: which project it is for, and Stop sharing, which takes it down. A guide taken down since,
    // here or on its page, is asked about once as the card is drawn, so the card never says a dead link opens.)
    if (e.type === 'guide_shared') {
      const id = guideId(e.url), gone = guideState(id) === 'gone';
      const what = String(e.name || 'ONBOARDING.md') + (e.project ? ' · ' + e.project : '');
      if (gone) return '<div class="cpx-card"><div class="cpx-head"><b>Onboarding guide no longer shared</b></div>' + rowHTML(ICON.link, what, 'Its link opens nothing now.', '', '') + '</div>';
      const stop = id ? '<button type="button" class="cpx-later" data-cpx="guide-stop" data-cpx-guide="' + esc(id) + '">Stop sharing</button>' : '';
      const hid = e.keysHidden ? '<div class="cpx-note">A key in the guide was hidden in the shared copy.</div>' : '';
      return '<div class="cpx-card"><div class="cpx-head"><b>' + (e.updated ? 'Onboarding guide updated' : 'Onboarding guide shared') + '</b></div>' + rowHTML(ICON.link, what, 'Anyone signed in to Coder can open this link.' + (e.updated ? ' It is the same link as before.' : ''), '', '<button type="button" class="cpx-btn" data-cpx="copy" data-cpx-url="' + esc(e.url) + '">Copy link</button>' + stop) +
        '<div class="cpx-url"><a href="' + esc(e.url) + '" target="_blank" rel="noopener noreferrer">' + esc(e.url) + '</a></div>' + hid + (st.said['guide:' + id] ? '<div class="cpx-note" role="status">' + esc(st.said['guide:' + id]) + '</div>' : '') + said + '</div>';
    }
    return '';
  }
  const guideId = (url) => (/[?&]share=(guide-[0-9a-f]{16})(?:&|$)/.exec(String(url || '')) || [])[1] || '';
  function guideState(id) {
    if (!id || !X || !X.call) return '';
    if (st.guides[id] === undefined) { st.guides[id] = ''; Promise.resolve(X.call('/shared/' + id)).then((r) => { if (r && r.status === 404 && st.guides[id] === '') { st.guides[id] = 'gone'; redraw(); } }, () => {}); }
    return st.guides[id];
  }
  async function guideStop(id, b) {
    if (X.sure && !(await X.sure('Stop sharing this guide?', 'Its link will open nothing, for everyone. Your ONBOARDING.md file stays as it is. Sharing it again makes a new link.', 'Stop sharing'))) return;
    b.disabled = true;
    const r = await X.call('/shared/' + encodeURIComponent(id), { method: 'DELETE' });
    if (r && (r.status === 200 || r.status === 404)) { st.guides[id] = 'gone'; delete st.said['guide:' + id]; if (X.guideStopped) X.guideStopped(); else redraw(); return; }
    b.disabled = false;
    // (On the guide's own page there is no card to say it on: the button says it.)
    if (b.closest('.cd-shared')) { b.textContent = 'Still shared. Try again'; return; }
    st.said['guide:' + id] = 'The guide is still shared: ' + ((r && r.data && r.data.error) || 'Coder\u2019s server could not be reached. Try again.');
    redraw();
  }
  /** What each role installs, said before it is picked: "Backend: the database plugin, and adds Neon and Supabase to Connectors". */
  function roleGives(options) {
    const l = (options || []).filter((o) => o && o.plugin);
    return l.length ? '<ul class="cpx-gives">' + l.map((o) => '<li><b>' + esc(o.label) + ':</b> the ' + esc(o.plugin) + ' plugin' + (Array.isArray(o.connectors) && o.connectors.length ? ', and adds ' + esc(o.connectors.join(' and ')) + ' to Connectors' : '') + '</li>').join('') + '</ul>' : '';
  }
  /** THE ROLE PICKER (the reference app's ShowOnboardingRolePicker): chips, a box for another role, Skip. Coder waits for it. */
  function roleHTML(e, live, ans) {
    const q = (e.questions && e.questions[0]) || { question: 'What kind of work do you do?', options: [] };
    const pid = String(e.pid || '');
    const sent = st.roleSent[pid];
    let done = '';
    if (ans) {
      const p = Array.isArray(ans.picks) && ans.picks[0];
      const label = p && Array.isArray(p.options) && p.options.length ? (q.options[p.options[0]] || {}).label : p && p.other ? p.other : '';
      done = '<div class="cpx-note">' + (ans.choice === 'answers' && label ? 'You picked: <b>' + esc(label) + '</b>' : 'Closed without a pick.') + '</div>';
    }
    const on = live && !sent;
    return '<div class="cpx-card cpx-roles" data-cpx-card="' + esc(pid) + '"><div class="cpx-head"><b>' + esc(q.question) + '</b><span class="cpx-sub">Pick one and Coder installs a plugin for it.</span></div>' +
      '<div class="cpx-chips" role="group" aria-label="Roles">' + (q.options || []).map((o, k) => '<button type="button" class="cpx-chip" data-cpx="role" data-cpx-pid="' + esc(pid) + '" data-cpx-k="' + k + '"' + (on ? '' : ' disabled') + ' data-tip="' + esc(o.description || '') + '">' + esc(o.label) + '</button>').join('') + '</div>' + (on ? roleGives(q.options) : '') +
      (on ? '<div class="cpx-other"><input type="text" class="cpx-in" data-cpx-other="' + esc(pid) + '" placeholder="Or type your role" aria-label="Your role" value="' + esc(st.roleOther[pid] || '') + '"><button type="button" class="cpx-btn" data-cpx="role-other" data-cpx-pid="' + esc(pid) + '">Pick</button><button type="button" class="cpx-later" data-cpx="role-skip" data-cpx-pid="' + esc(pid) + '">Skip</button></div>' : '') +
      (st.said[pid] ? '<div class="cpx-note" role="status">' + esc(st.said[pid]) + '</div>' : '') + done + '</div>' + (on ? '<div class="cd-ask-wait">Needs your input</div>' : '');
  }
  async function roleAnswer(pid, choice, answers) {
    if (!X || st.roleSent[pid]) return;
    const p = X.project();
    if (!p) return;
    st.roleSent[pid] = choice; redraw();
    const r = await X.call('/projects/' + encodeURIComponent(p.id) + '/answer', { method: 'POST', body: JSON.stringify({ pid, choice, ...(answers ? { answers } : {}) }) });
    if (!r || r.status !== 200) { delete st.roleSent[pid]; st.said[pid] = (r && r.data && r.data.error) || 'Your answer could not be sent. Try again.'; }
    redraw();
  }
  /** "Couldn't install: <plugin> (<reason>)", as the reference app's failed-install line. */
  function failText(name, r) { const why = String((r && r.data && r.data.error) || (r ? 'the server said ' + r.status : 'Coder\u2019s server could not be reached')).replace(/[.\s]+$/, ''); return 'Couldn\u2019t install: ' + name + ' (' + why + ')'; }
  function findEvent(id, type) { return (X && X.events ? X.events() : []).find((x) => x && String(x.id) === id && (!type || x.type === type)); }

  async function onClick(b) {
    const act = b.dataset.cpx, id = b.dataset.cpxId || '';
    if (act === 'close') { st.done[id] = 'closed'; keep(id, { closed: true }); return redraw(); }
    if (act === 'show') { const k = id + ':' + b.dataset.cpxK; st.skills[k] = b.getAttribute('aria-expanded') !== 'true'; return redraw(); }
    if (act === 'copy') { try { await navigator.clipboard.writeText(b.dataset.cpxUrl); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copy failed'; } return; }
    if (act === 'guide-stop') return guideStop(b.dataset.cpxGuide, b);
    if (act === 'manage') return pluginsPanel({ tab: 'installed', q: b.dataset.cpxName.split('@')[0] });
    if (act === 'details') return pluginsPanel(b.dataset.cpxName.includes('@') ? { confirm: b.dataset.cpxName } : { tab: 'catalog', q: b.dataset.cpxName });
    if (act === 'install') {
      const name = b.dataset.cpxName;
      // (A marketplace plugin: its details with the trust warning first, then Install sends the owner's yes. 2026-12-09.)
      if (name.includes('@')) return pluginsPanel({ confirm: name, onDone: (ok) => { if (ok) { st.done[id + ':' + name] = 'ok'; st.said[id] = name + ' is added for your account, in every chat.'; if (st.failed) delete st.failed[id]; } redraw(); } });
      st.done[id + ':' + name] = 'busy'; redraw();
      const r = await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name }) });
      if (r && r.status === 200) { st.done[id + ':' + name] = 'ok'; if (st.installed) st.installed.add(name); if (st.failed) delete st.failed[id]; st.said[id] = (r.data && r.data.note) || name + ' is added for your account, in every chat' + (r.data && r.data.added && r.data.added.length ? '. Sign in to ' + r.data.added.join(' and ') + ' in Connectors.' : '.'); }
      else { delete st.done[id + ':' + name]; st.said[id] = failText(name, r); st.failed = st.failed || {}; st.failed[id] = name; }
      return redraw();
    }
    if (act === 'add-skill') {
      const name = b.dataset.cpxName; b.disabled = true;
      const r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify({ name }) });
      if (r && r.status === 200) { st.done[id + ':' + name] = 'ok'; if (st.saved) st.saved.set(name.toLowerCase(), { name, description: '' }); keep(id, { added: [name] }); st.said[id] = name + ' is added: Coder can use it from your next message.'; }
      else st.said[id] = (r && r.data && r.data.error) || name + ' could not be added.';
      return redraw();
    }
    if (act === 'save-skill' || act === 'edit-skill' || act === 'open-skill' || act === 'remove-skill' || act === 'base-again') return propAct(act, b);
    const pid = b.dataset.cpxPid || '';
    if (act === 'role') return roleAnswer(pid, 'answers', [{ options: [Number(b.dataset.cpxK)], other: '' }]);
    if (act === 'role-other') { const t = String(st.roleOther[pid] || '').trim(); if (!t) return; return roleAnswer(pid, 'answers', [{ options: [], other: t.slice(0, 100) }]); }
    if (act === 'role-skip') return roleAnswer(pid, 'skip', null);
  }
  document.addEventListener('click', (ev) => { const b = ev.target && ev.target.closest && ev.target.closest('[data-cpx]'); if (b && !b.disabled) { ev.preventDefault(); onClick(b); } });
  document.addEventListener('input', (ev) => { const t = ev.target; if (t && t.dataset && t.dataset.cpxOther) st.roleOther[t.dataset.cpxOther] = t.value; });
  document.addEventListener('keydown', (ev) => { const t = ev.target; if (ev.key === 'Enter' && t && t.dataset && t.dataset.cpxOther) { ev.preventDefault(); const b = t.parentNode.querySelector('[data-cpx="role-other"]'); if (b) onClick(b); } });

  // ── THE PANELS ────────────────────────────────────────────────────────────
  /**
   * THE PLUGINS PANEL: installed ones with their switch, Update, Remove and settings; Discover; Marketplaces; Errors; a search.
   * It is the Plugins page's Installed part (2026-12-22): from there, from /plugin and from a chat's card it is the same one.
   */
  // WHAT A PLUGIN CONTAINS, ON THE PAGE (owner, 2026-11-28): only skills (slash commands count as skills) and connectors,
  // "2 skills · 1 connector"; its helpers and hooks are not shown.
  function shownContents(p) {
    // (A chat's card carries the contents in words, "1 skill, 1 command, Neon and Supabase connectors", or "from the … marketplace":
    // they are read from those words. Before, every card said "no skills or connectors". PS1, 2026-12-22.)
    if (typeof p.contents === 'string' && !p.skills && !p.commands && !p.connectors) {
      const w = p.contents, num = (re) => Number((re.exec(w) || [])[1]) || 0, cn = /(?:^|, )([^,]+) connectors?$/.exec(w);
      if (/^from the .* marketplace$/.test(w)) return w;
      return shownContents({ skills: Array(num(/(\d+) skills?\b/) + num(/(\d+) commands?\b/)), connectors: cn ? cn[1].split(' and ') : [] });
    }
    const n = (p.skills || []).length + (p.commands || []).length, c = (p.connectors || []).length, l = (p.lspServers || []).length;
    // (Its language servers count too: an LSP-only plugin read "no skills or connectors". 2026-12-09.)
    return [n ? n + ' skill' + (n === 1 ? '' : 's') : '', c ? c + ' connector' + (c === 1 ? '' : 's') : '', l ? l + ' LSP server' + (l === 1 ? '' : 's') : ''].filter(Boolean).join(' · ') || 'no skills or connectors';
  }
  // ── THE PLUGINS PAGE's PIECES (2026-12-09, "match the reference app") ───────
  /** A plugin's shown name: its displayName, else its name. */
  const shownName = (p) => String((p && p.displayName) || (p && p.name) || '');
  /** What came with an install, or could not: the plugins it needs, and connectors there was no room for. */
  const cameWith = (d) => (d && d.dependencies && d.dependencies.length ? ' It needs ' + d.dependencies.join(', ') + ', installed with it.' : '') + (d && d.connectorsLeft && d.connectorsLeft.length ? ' No room for its ' + (d.connectorsLeft.length > 1 ? 'connectors ' : 'connector ') + d.connectorsLeft.join(', ') + ': you have the most connectors there can be. Remove one, then update the plugin.' : '');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  /**
   * WILL INSTALL (the reference app's install view): the components the plugin is known to hold (a built-in or installed one),
   * else what its marketplace entry declares, else that they are found when it installs (a plugin inside the marketplace) or
   * that no summary is available (one from elsewhere).
   */
  function willInstall(p) {
    const part = (one, many, names) => names && names.length ? plural(names.length, one, many) + ': ' + names.join(', ') : '';
    if (p && p.contents !== undefined && !p.declared) {
      const out = [part('command', 'commands', p.commands), part('agent', 'agents', p.agents), part('skill', 'skills', p.skills), part('hook', 'hooks', p.hooks), part('MCP server', 'MCP servers', p.connectors), part('LSP server', 'LSP servers', p.lspServers)].filter(Boolean);
      if (out.length) return out;
    }
    const d = p && p.declared;
    if (d) {
      const out = [part('command', 'commands', d.commands), part('agent', 'agents', d.agents), part('skill', 'skills', d.skills), part('hook', 'hooks', d.hooks), part('MCP server', 'MCP servers', d.mcpServers), part('LSP server', 'LSP servers', d.lspServers)].filter(Boolean);
      if (out.length) return out;
    }
    return [p && p.inMarket ? 'Components will be discovered at installation' : 'Component summary not available for remote plugin'];
  }
  /** Its links: Open homepage, and View on GitHub (its repository, or the GitHub repository it comes from). */
  function linksHTML(p) {
    const gh = p.repository && /^https:\/\/github\.com\//.test(p.repository) ? p.repository : p.repo ? 'https://github.com/' + p.repo : '';
    const a = (href, label, k) => '<a class="cpx-btn cpx-linkbtn" data-pp-link="' + k + '" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    return (p.homepage ? a(p.homepage, 'Open homepage', 'home') : '') + (gh ? a(gh, 'View on GitHub', 'github') : p.repository ? a(p.repository, 'Open repository', 'repo') : '');
  }
  const dayOf = (t) => { const d = new Date(typeof t === 'number' ? t : Date.parse(t)); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); };
  const tokensLine = (n) => (typeof n === 'number' && n > 0 ? 'About ' + n.toLocaleString('en-US') + ' tokens of context in every chat' : '');
  /** Whether version `a` is newer than `b`: by their numbers (1.10.0 is after 1.9.0); two that are not numbers, when they differ. */
  function newerThan(a, b) {
    const num = (x) => (/^v?(\d+(?:\.\d+)*)$/.exec(String(x).trim()) || [])[1];
    const m = num(a), n = num(b);
    if (!m || !n) return String(a) !== String(b);
    const x = m.split('.').map(Number), y = n.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  const RECENT = 30 * 24 * 60 * 60 * 1000;
  /**
   * WHAT IS WRONG, PLUGIN BY PLUGIN (the reference app's Errors tab): each problem with a line on what to do about it.
   * → [{ id, what, help }].
   */
  function problemsOf(installed, markets) {
    const out = [];
    for (const p of installed || []) {
      const id = p.id || p.name;
      if (p.notLoaded) out.push({ id, what: 'Not loaded: ' + p.notLoaded + '.', help: 'Remove one of the two plugins, or turn the other one off, then send a new message.' });
      if (p.hooksLeftOut) out.push({ id, what: 'Its hooks were not run: ' + p.hooksLeftOut + ' has the same name, and its hooks run instead.', help: 'Turn ' + p.hooksLeftOut + ' off, or remove it, to run this plugin’s hooks.' });
      if (p.skipped && p.skipped.length) out.push({ id, what: 'Parts left out: ' + p.skipped.join(', ') + '.', help: 'Their paths point outside the plugin’s folder. Ask the plugin’s author to fix them, then choose Update.' });
      const need = Object.entries(p.userConfig || {}).filter(([, o]) => o && o.required && (o.sensitive ? !o.set : o.value === '' || o.value == null)).map(([k, o]) => o.title || k);
      if (need.length) out.push({ id, what: 'Needs settings: ' + need.join(', ') + '.', help: 'Open its Settings on the Installed tab and fill them in.' });
    }
    for (const mk of markets || []) if (mk.refreshError) out.push({ id: mk.name, what: 'The marketplace could not be refreshed: ' + mk.refreshError, help: 'Its last saved list is shown' + (mk.lastUpdated ? ' (from ' + dayOf(mk.lastUpdated) + ')' : '') + '. Check its address, then choose Update on the Marketplaces tab.' });
    // (What its list holds that could not be read, 2026-12-22: before, those plugins were missing without a word.)
    for (const mk of markets || []) if (mk.leftOut && mk.leftOut.count) out.push({ id: mk.name, what: plural(mk.leftOut.count, 'entry', 'entries') + ' of its list left out: ' + mk.leftOut.first.join('; ') + (mk.leftOut.count > mk.leftOut.first.length ? '; and ' + (mk.leftOut.count - mk.leftOut.first.length) + ' more' : '') + '.', help: 'Ask the marketplace’s owner to fix its list, then choose Update on the Marketplaces tab.' });
    return out;
  }
  // CODER'S OWN MARKETPLACE (owner, 2026-12-09): served by this copy's Worker; anyone who added another one keeps it.
  const OFFICIAL_SOURCE = (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.origin : 'https://gofarther.dev') + '/plugins/marketplace.json';
  async function pluginsPanel(opts) {
    const o = opts && typeof opts === 'object' && !(typeof Event !== 'undefined' && opts instanceof Event) ? opts : {};
    // (o.into: the Plugins page's own place for it, o.close closing that page, o.count(n) its number. Without it, the page opens.)
    if (!o.into) { hub(X && X.chat ? X.chat() : null, 'installed', o); return; }
    const box = o.into, close = o.close || (() => {});
    box.classList.add('cpx-panel');
    // (Escape, as on Skills: out of a question first, then out of the page.)
    const key = (e) => {
      if (!box.isConnected) return document.removeEventListener('keydown', key);
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.cd-sure')) return;
      if (v.ask || v.confirm) { v.ask = null; v.confirm = null; paint(); } else { document.removeEventListener('keydown', key); close(); }
    };
    document.addEventListener('keydown', key);
    // (`o.suggested`: plugin ids the open folder's settings suggest, pinned on top of Discover.)
    const v = { tab: o.tab || 'installed', q: o.q || '', note: o.note || '', installed: [], catalog: [], markets: [], src: '', err: '', busy: '', trust: '', confirm: null, ask: null, cfg: '', showOff: false, suggested: (Array.isArray(o.suggested) ? o.suggested : []).map(String) };
    const load = async () => {
      // (THIS COMPUTER'S SWITCH PER PLUGIN, 2026-12-09, in the desktop app: whether chats here load it as name@synced.)
      if (HERE) { try { v.sync = await HERE.pluginSync(); } catch (e) { v.sync = null; } }
      const r = await X.call('/plugins');
      v.loaded = true;
      if (r && r.status === 200 && r.data) { v.installed = r.data.installed || []; v.catalog = r.data.catalog || []; v.markets = r.data.marketplaces || []; v.trust = r.data.trustWarning || ''; v.err = ''; st.installed = installedSet(v.installed); }
      else v.err = (r && r.data && r.data.error) || 'Plugins could not be loaded.';
    };
    const match = (p) => !v.q || (p.name + ' ' + (p.displayName || '') + ' ' + p.description + ' ' + (p.skills ? shownContents(p) : '') + ' ' + (p.category || '')).toLowerCase().includes(v.q.toLowerCase());
    // (Installed, 2026-11-28, as the reference app's Installed tab: each plugin's id and version, its on/off switch, Update for a
    // marketplace plugin, and its userConfig options under Settings. A sensitive option shows only whether it is set.)
    const cfgForm = (p) => '<form class="cpx-cfg" data-pp-cfg="' + esc(p.id) + '">' + Object.entries(p.userConfig).map(([k, o]) => '<label class="cpx-cfgrow"><span>' + esc(o.title || k) + (o.required ? ' *' : '') + (o.description ? '<small>' + esc(o.description) + '</small>' : '') + '</span>' +
      (o.type === 'boolean' ? '<input type="checkbox" class="cd-switch" role="switch" name="' + esc(k) + '"' + (o.value === true ? ' checked' : '') + '>'
        : o.options && o.options.length ? '<select class="cpx-in" name="' + esc(k) + '"><option value=""></option>' + o.options.map((x) => '<option' + (x === o.value ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>'
          : '<input class="cpx-in" name="' + esc(k) + '" type="' + (o.sensitive ? 'password' : o.type === 'number' ? 'number' : 'text') + '" autocomplete="off" value="' + (o.sensitive ? '' : esc(Array.isArray(o.value) ? o.value.join(',') : o.value == null ? '' : String(o.value))) + '" placeholder="' + (o.sensitive ? (o.set ? 'Set (type to replace)' : 'Not set') : '') + '">') + '</label>').join('') +
      '<div class="cpx-cfgfoot"><button type="submit" class="cpx-btn">Save</button></div></form>';
    // (UPDATE ONLY WHEN THERE IS ONE, 2026-12-22: the marketplace's list names a newer version than the one here. A list that gives
    // no version can't say, so the button stays, and tells when nothing is newer.)
    const listed = (p) => { const mk = v.markets.find((m) => m.name === p.marketplace); return mk && mk.plugins.find((x) => x.name === p.name); };
    const hasUpdate = (p) => { const e = p.marketplace && listed(p); return !!e && (!e.version || !p.version || newerThan(e.version, p.version)); };
    // AN INSTALLED PLUGIN'S ROW: its shown name, id, what it holds, version, last update, context cost, links, and its buttons.
    const row = (p) => {
      const id = p.id || p.name;
      return '<li class="cpx-prow' + (p.enabled === false ? ' cpx-off' : '') + '" data-pp-row="' + esc(id) + '"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span><small>' + esc(id + ': ' + shownContents(p)) + '</small>' +
      (p.skills.length || p.commands.length ? '<small>Skills: ' + esc([...p.skills, ...p.commands].map((s) => (p.ns || p.name) + ':' + s).join(', ')) + '</small>' : '') +
      (p.version || p.updatedAt || p.at ? '<small>' + esc([p.version ? 'Version ' + p.version : '', p.updatedAt || p.at ? 'Last updated ' + dayOf(p.updatedAt || p.at) : ''].filter(Boolean).join(' · ')) + '</small>' : '') +
      (tokensLine(p.tokens) ? '<small class="cpx-tok">' + esc(tokensLine(p.tokens)) + '</small>' : '') +
      (p.notLoaded ? '<small class="cpx-err">Not loaded: ' + esc(p.notLoaded) + '</small>' : '') +
      (p.hooksLeftOut ? '<small class="cpx-err">Hooks not run: ' + esc(p.hooksLeftOut) + ' has the same name</small>' : '') +
      (p.localServers ? '<small>Connectors that run on your computer: ' + esc(p.localServers.join(', ')) + '</small>' : '') +
      (linksHTML(p) ? '<span class="cpx-links">' + linksHTML(p) + '</span>' : '') +
      (p.userConfig ? '<button type="button" class="cpx-link" data-pp="cfg" data-pp-name="' + esc(p.id) + '">' + (v.cfg === p.id ? 'Hide settings' : 'Settings') + '</button>' + (v.cfg === p.id ? cfgForm(p) : '') : '') + '</div>' +
      (v.busy === id ? '<span class="cpx-on">…</span>' : '<span class="cpx-acts"><button type="button" class="cpx-star' + (p.favorite ? ' on' : '') + '" data-pp="fav" data-pp-name="' + esc(id) + '" aria-pressed="' + !!p.favorite + '" aria-label="' + esc((p.favorite ? 'Unpin ' : 'Pin ') + id) + '" data-tip="' + (p.favorite ? 'Favourite: pinned on top' : 'Pin on top') + '">' + (p.favorite ? '★' : '☆') + '</button>' + (HERE && v.sync && p.enabled !== false ? '<label class="cpx-here" data-tip="Load ' + esc(p.name) + '@synced in chats on this computer (saved in ~/.coder/settings.json)"><input type="checkbox" class="cd-switch" role="switch" data-pp-here="' + esc(p.name) + '"' + (v.sync.all !== false && !(v.sync.off || []).includes(String(p.name).toLowerCase()) ? ' checked' : '') + (v.sync.all === false ? ' disabled' : '') + '> This computer</label>' : '') + (hasUpdate(p) ? '<button type="button" class="cpx-btn" data-pp="update" data-pp-name="' + esc(p.id) + '">Update</button>' : '') + '<label class="cx-switch" data-tip="' + (p.enabled === false ? 'Off: turn on' : 'On: turn off') + '"><input type="checkbox" role="switch" data-pp-on="' + esc(id) + '" aria-label="' + esc(id + ' on') + '"' + (p.enabled === false ? '' : ' checked') + '><span></span></label><button type="button" class="cpx-btn cpx-rm" data-pp="remove" data-pp-name="' + esc(id) + '">Remove</button></span>') + '</li>';
    };
    /** INSTALLED, GROUPED (the reference app's): favourites on top, then the rest, then "Not used recently", then the plugins switched off, folded. */
    const installedHTML = () => {
      const all = v.installed.filter(match);
      if (!v.loaded) return '<p class="gf-none cpx-empty">Loading…</p>';
      if (v.err && !v.installed.length) return ''; // (The line above says what went wrong: not "none installed".)
      if (!v.installed.length) return '<div class="cpx-empty-box"><p class="gf-none cpx-empty">No plugins installed yet.</p><button type="button" class="cpx-btn" data-pp="hub-add">Browse plugins</button></div>';
      if (!all.length) return '<p class="gf-none cpx-empty">No installed plugin matches.</p>';
      const now = Date.now(), on = all.filter((p) => p.enabled !== false), off = all.filter((p) => p.enabled === false);
      const stale = (p) => !p.favorite && p.lastUsed && now - p.lastUsed > RECENT;
      const fav = on.filter((p) => p.favorite), rest = on.filter((p) => !p.favorite && !stale(p)), old = on.filter(stale);
      const group = (label, list, k) => list.length ? '<div class="cpx-grp" data-pp-grp="' + k + '">' + esc(label) + ' <i>' + list.length + '</i></div><ul class="cpx-list">' + list.map(row).join('') + '</ul>' : '';
      return (fav.length ? group('Favourites', fav, 'fav') : '') + (rest.length ? (fav.length || old.length ? group('Installed', rest, 'on') : '<ul class="cpx-list">' + rest.map(row).join('') + '</ul>') : '') + group('Not used recently', old, 'old') +
        (off.length ? '<button type="button" class="cpx-grp cpx-fold" data-pp="fold" aria-expanded="' + v.showOff + '">' + (v.showOff ? '▾' : '▸') + ' Disabled <i>' + off.length + '</i></button>' + (v.showOff ? '<ul class="cpx-list" data-pp-grp="off">' + off.map(row).join('') + '</ul>' : '') : '');
    };
    /** DISCOVER: Coder's plugins and every added marketplace's, the folder's suggestions pinned on top, installed ones marked. */
    const discoverItems = () => {
      const items = [];
      for (const p of v.catalog) items.push({ key: p.name, p, mk: null });
      for (const mk of v.markets) for (const p of mk.plugins) items.push({ key: p.name + '@' + mk.name, p, mk });
      const sug = (it) => v.suggested.includes(it.key) || v.suggested.includes(it.p.name);
      return [...items.filter(sug).map((it) => ({ ...it, suggested: true })), ...items.filter((it) => !sug(it))].filter((it) => match(it.p));
    };
    const discoverRow = (it) => {
      const p = it.p, key = it.key;
      return '<li class="cpx-prow" data-pp-row="' + esc(key) + '"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (it.suggested ? '<i class="cpx-cat cpx-sug">Suggested for this directory</i>' : '') + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span>' +
        '<small>' + esc(key + (it.mk ? ' · from ' + it.mk.name : ' · built in') + (p.version ? ' · version ' + p.version : '') + (p.lastUpdated ? ' · last updated ' + dayOf(p.lastUpdated) : '')) + '</small>' +
        '<small class="cpx-will">Will install: ' + esc(willInstall(p).join(' · ')) + '</small>' +
        (tokensLine(p.tokens) ? '<small class="cpx-tok">' + esc(tokensLine(p.tokens)) + '</small>' : '') +
        (linksHTML(p) ? '<span class="cpx-links">' + linksHTML(p) + '</span>' : '') + '</div>' +
        (v.busy === key ? '<span class="cpx-on">…</span>' : p.installed ? '<span class="cpx-on">Installed</span>' : it.mk ? '<button type="button" class="cpx-btn" data-pp="mk-install" data-pp-name="' + esc(p.name) + '" data-pp-mk="' + esc(it.mk.name) + '">Install</button>' : '<button type="button" class="cpx-btn" data-pp="install" data-pp-name="' + esc(p.name) + '">Install</button>') + '</li>';
    };
    const staleHTML = (mk) => mk.refreshError ? '<div class="cpx-warn cpx-stale" role="status">Couldn’t refresh ' + esc(mk.name) + ': ' + esc(mk.refreshError) + ' Showing its last saved list' + (mk.lastUpdated ? ', from ' + esc(dayOf(mk.lastUpdated)) : '') + '.</div>' : '';
    const discoverHTML = () => {
      if (!v.loaded) return '<p class="gf-none cpx-empty">Loading…</p>';
      if (v.err && !v.catalog.length) return '';
      const list = discoverItems();
      const warn = v.markets.filter((mk) => mk.refreshError).map(staleHTML).join('');
      if (!v.catalog.length && !v.markets.some((mk) => mk.plugins.length) && !v.q) return warn + '<div class="cpx-empty-box"><p class="gf-none cpx-empty">No plugins yet.</p><button type="button" class="cpx-btn cpx-go" data-pp="add-official">Add the Go Farther marketplace</button></div>';
      return warn + (list.length ? '<ul class="cpx-list">' + list.map(discoverRow).join('') + '</ul>' : '<p class="gf-none cpx-empty">No plugin matches.</p>');
    };
    const errorsHTML = () => {
      const list = problemsOf(v.installed, v.markets);
      return list.length ? '<ul class="cpx-list cpx-errs">' + list.map((e) => '<li class="cpx-prow"><div class="cpx-name"><b>' + esc(e.id) + '</b><span class="cpx-err">' + esc(e.what) + '</span><small>' + esc(e.help) + '</small></div></li>').join('') + '</ul>' : '<p class="gf-none cpx-empty">No problems: every plugin loaded.</p>';
    };
    // (THE TRUST WARNING, the reference app's word for word, with the plugin's details, before a marketplace install: plugins/security.md.)
    const confirmHTML = (c) => '<div class="cpx-trust"><div class="cpx-trust-h"><b>' + esc(shownName(c.p)) + '</b><span>' + esc(c.name) + '@' + esc(c.mk.name) + '</span>' + (c.p.version ? '<span>Version ' + esc(c.p.version) + '</span>' : '') + '</div>' +
      (c.p.description ? '<p>' + esc(c.p.description) + '</p>' : '') +
      '<dl><dt>Marketplace</dt><dd>' + esc(c.mk.name) + (c.mk.tier && c.mk.tier !== 'third-party' ? ' (' + esc(c.mk.tier) + ')' : ' (third-party)') + '</dd><dt>Source</dt><dd>' + esc(c.mk.source && c.mk.source.repo ? 'github.com/' + c.mk.source.repo + (c.mk.source.ref ? '#' + c.mk.source.ref : '') : c.mk.source && c.mk.source.url || '') + '</dd>' + (c.p.homepage ? '<dt>Homepage</dt><dd>' + esc(c.p.homepage) + '</dd>' : '') + '<dt>Will install</dt><dd class="cpx-will">' + willInstall(c.p).map(esc).join('<br>') + '</dd></dl>' +
      (linksHTML(c.p) ? '<div class="cpx-links">' + linksHTML(c.p) + '</div>' : '') +
      '<p class="cpx-warn">' + esc(v.trust) + '</p><div class="cpx-trust-row"><button type="button" class="cpx-btn" data-pp="trust-no">Cancel</button><button type="button" class="cpx-btn cpx-go" data-pp="trust-yes">Install</button></div></div>';
    /** THE QUESTIONS ASKED FIRST: adding a marketplace, removing one, and uninstalling a plugin that keeps data. */
    const askHTML = (a) => {
      const wrap = (title, body, btns) => '<div class="cpx-trust cpx-ask" data-pp-ask="' + a.kind + '"><div class="cpx-trust-h"><b>' + title + '</b></div>' + body + '<div class="cpx-trust-row">' + btns + '</div></div>';
      const cancel = '<button type="button" class="cpx-btn" data-pp="ask-no">Cancel</button>';
      if (a.kind === 'mk-add') return wrap('Add marketplace?', '<dl><dt>Source</dt><dd>' + esc(a.src) + '</dd></dl><p class="cpx-warn">Plugins can run code on your computer, with access to your files and shell. Only add marketplaces you trust: every plugin you install from it can do this.</p>', cancel + '<button type="button" class="cpx-btn cpx-go" data-pp="ask-yes">Trust marketplace and continue</button>');
      if (a.kind === 'mk-remove') return wrap('Remove the marketplace ' + esc(a.name) + '?', a.plugins.length ? '<p>This uninstalls ' + plural(a.plugins.length, 'plugin') + ' installed from it:</p><ul class="cpx-asklist">' + a.plugins.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul><p class="cpx-warn">Their data, options and secrets are deleted too.</p>' : '<p>No plugin is installed from it.</p>', cancel + '<button type="button" class="cpx-btn cpx-rm" data-pp="ask-yes">Remove marketplace</button>');
      if (a.kind === 'uninstall') return wrap('Uninstall ' + esc(a.id) + '?', '<p>Also delete its data folder? It holds what the plugin saved, and stays for a reinstall if you keep it.</p>', cancel + '<button type="button" class="cpx-btn" data-pp="ask-keep">Keep data</button><button type="button" class="cpx-btn cpx-rm" data-pp="ask-yes">Delete data</button>');
      return '';
    };
    // MARKETPLACES (the reference app's, 2026-11-23): added by Git URL (owner/repo or a GitHub address, #ref for a branch) or a
    // marketplace.json URL; each lists its plugins with Install. Downloads keep the reference app's limits (src/coder-marketplace.mjs).
    const marketsHTML = () => '<form class="cpx-mkadd" data-pp-mkform><input class="cpx-in" name="src" placeholder="Git URL: owner/repo, https://github.com/owner/repo or a marketplace.json URL" aria-label="Marketplace Git URL" value="' + esc(v.src) + '"><button type="submit" class="cpx-btn"' + (v.busy === ':add' ? ' disabled' : '') + '>' + (v.busy === ':add' ? 'Adding…' : 'Add marketplace') + '</button></form>' +
      (v.markets.length ? v.markets.map((mk) => '<div class="cpx-mk" data-pp-mkbox="' + esc(mk.name) + '"><div class="cpx-mk-h"><b>' + esc(mk.name) + '</b><span>' + esc(mk.source && mk.source.repo ? mk.source.repo + (mk.source.ref ? '#' + mk.source.ref : '') : mk.source && mk.source.url || '') + (mk.owner ? ' · ' + esc(mk.owner) : '') + (mk.lastUpdated ? ' · updated ' + esc(dayOf(mk.lastUpdated)) : '') + '</span><label class="cpx-auto" data-tip="Auto-update: refresh this marketplace and update its plugins in the background"><input type="checkbox" class="cd-switch" role="switch" data-pp-auto="' + esc(mk.name) + '"' + (mk.autoUpdate ? ' checked' : '') + '> Auto-update</label><button type="button" class="cpx-btn" data-pp="mk-refresh" data-pp-name="' + esc(mk.name) + '">' + (v.busy === mk.name ? 'Updating…' : 'Update') + '</button><button type="button" class="cpx-btn cpx-rm" data-pp="mk-remove" data-pp-name="' + esc(mk.name) + '">Remove</button></div>' + staleHTML(mk) + '<ul class="cpx-list">' +
        mk.plugins.filter(match).map((p) => '<li class="cpx-prow"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span><small>' + esc(p.name + '@' + mk.name) + '</small></div>' + (v.busy === p.name + '@' + mk.name ? '<span class="cpx-on">…</span>' : p.installed ? '<span class="cpx-on">Installed</span>' : '<button type="button" class="cpx-btn" data-pp="mk-install" data-pp-name="' + esc(p.name) + '" data-pp-mk="' + esc(mk.name) + '">Install</button>') + '</li>').join('') + '</ul></div>').join('') : '<p class="gf-none cpx-empty">No marketplaces yet. Add one by its Git URL: Coder reads its marketplace file.</p>');
    const addMarket = async (src) => {
      v.busy = ':add'; v.note = ''; v.tab = 'markets'; paint();
      const r = await X.call('/plugins/marketplaces', { method: 'POST', body: JSON.stringify({ source: src }) });
      v.busy = '';
      if (r && r.status === 200 && r.data && r.data.marketplace) { v.note = 'Added the marketplace ' + r.data.marketplace.name + ' (' + r.data.marketplace.plugins.length + ' plugins).'; v.src = ''; }
      else v.note = (r && r.data && r.data.error) || 'The marketplace could not be added.';
      await load(); paint();
    };
    // (THE KEYBOARD KEEPS ITS PLACE as the panel is drawn again: the same button, switch or box; in a question its first button, and
    // after it the button that asked.)
    const NAMES = ['data-pp-tab', 'data-pp-on', 'data-pp-here', 'data-pp-auto', 'data-pp', 'data-pp-name', 'data-pp-mk'];
    let last = '';
    const nameOf = (el) => el.classList.contains('cpx-q') ? '.cpx-q' : el.name === 'src' ? '[name="src"]' : NAMES.filter((n) => el.hasAttribute(n)).map((n) => '[' + n + '="' + CSS.escape(el.getAttribute(n)) + '"]').join('');
    box.addEventListener('focusin', (e) => { const n = nameOf(e.target); if (n && !e.target.closest('.cpx-trust')) last = n; });
    const focusNow = () => { const a = document.activeElement; if (a && a !== document.body && !box.contains(a)) return null; return { sel: a && box.contains(a) && nameOf(a) || last, at: a && a.selectionStart !== undefined && a.classList.contains('cpx-q') ? a.selectionStart : -1 }; };
    const focusBack = (had, asking) => {
      if (!had || !had.sel) return;
      const el = asking ? box.querySelector('.cpx-trust-row button') : box.querySelector(had.sel) || box.querySelector(last || had.sel) || box.querySelector('[data-pp-tab="' + v.tab + '"]');
      if (!el) return;
      el.focus({ preventScroll: !asking });
      if (had.at >= 0 && el.classList.contains('cpx-q')) try { el.setSelectionRange(had.at, had.at); } catch (e) {}
    };
    const paint = () => {
      const nErr = problemsOf(v.installed, v.markets).length;
      if (!box.isConnected) return;
      if (o.count && v.loaded && !(v.err && !v.installed.length)) o.count(v.installed.length);
      if (v.tab === 'errors' && !nErr && v.loaded) v.tab = 'installed';
      const seg = (k, label) => '<button type="button" role="tab" data-pp-tab="' + k + '" aria-selected="' + (v.tab === k) + '"' + (v.tab === k ? ' class="on"' : '') + '>' + label + '</button>';
      const asking = !!(v.ask || v.confirm), had = focusNow();
      box.innerHTML = '<div class="cx-bar"><div class="cx-seg" role="tablist" aria-label="Installed plugins, Discover and Marketplaces">' + seg('installed', 'Installed') + seg('catalog', 'Discover') + seg('markets', 'Marketplaces') + (nErr ? seg('errors', 'Errors ' + nErr) : '') + '</div>' +
        '<label class="cx-search">' + SK_ICON.search + '<input class="cpx-q" placeholder="Search" aria-label="Search plugins" value="' + esc(v.q) + '" autocomplete="off"></label>' +
        '<button type="button" class="cx-btn cx-add" data-pp="hub-add">+ Add</button></div>' +
        (v.note ? '<div class="cx-note cpx-note" role="status">' + esc(v.note) + '</div>' : '') + (v.err ? '<div class="cx-note cpx-err">' + esc(v.err) + '</div>' : '') +
        '<div class="pgx-pbody">' + (v.ask ? askHTML(v.ask) : v.confirm ? confirmHTML(v.confirm) : v.tab === 'markets' ? marketsHTML() : v.tab === 'errors' ? errorsHTML() : v.tab === 'catalog' ? discoverHTML() : installedHTML()) + '</div>';
      focusBack(had, asking);
      box.querySelectorAll('[data-pp-tab]').forEach((b) => { b.onclick = () => { v.tab = b.dataset.ppTab; v.note = ''; v.ask = null; v.confirm = null; paint(); }; });
      const q = box.querySelector('.cpx-q'); q.oninput = () => { v.q = q.value; paint(); };
      const form = box.querySelector('[data-pp-mkform]');
      // (Adding asks first, with the trust warning: the reference app's "Trust marketplace and continue".)
      // (What is typed stays when the page is drawn again: a search, or an answer that arrives, emptied it. 2026-12-22.)
      if (form) form.elements.src.oninput = () => { v.src = form.elements.src.value; };
      if (form) form.onsubmit = (ev) => { ev.preventDefault(); v.src = form.elements.src.value.trim(); if (!v.src) return; v.ask = { kind: 'mk-add', src: v.src }; v.note = ''; paint(); };
      box.querySelectorAll('[data-pp-on]').forEach((b) => { b.onchange = async () => {
        const id = b.dataset.ppOn; v.busy = ''; b.disabled = true;
        const r = await X.call('/plugins/' + encodeURIComponent(id) + '/enabled', { method: 'POST', body: JSON.stringify({ enabled: b.checked }) });
        v.note = r && r.status === 200 ? id + (b.checked ? ' is on in your chats.' + (r.data && r.data.alsoOn && r.data.alsoOn.length ? ' Also on, because it needs ' + (r.data.alsoOn.length > 1 ? 'them' : 'it') + ': ' + r.data.alsoOn.join(', ') + '.' : '') : ' is off: its skills, agents, hooks and connectors are not used until you turn it on.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
        await load(); paint(); redraw();
      }; });
      box.querySelectorAll('[data-pp-here]').forEach((b) => { b.onchange = async () => {
        const n = b.dataset.ppHere; b.disabled = true;
        try { v.sync = await HERE.setPluginSync({ name: n, on: b.checked }); v.note = n + '@synced is ' + (b.checked ? 'on' : 'off') + ' in chats on this computer.'; if (X.accountChanged) X.accountChanged(); }
        catch (e) { v.note = String((e && e.message) || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '') || 'That did not work. Try again.'; }
        paint();
      }; });
      box.querySelectorAll('[data-pp-auto]').forEach((b) => { b.onchange = async () => {
        const r = await X.call('/plugins/marketplaces/' + encodeURIComponent(b.dataset.ppAuto) + '/auto', { method: 'POST', body: JSON.stringify({ on: b.checked }) });
        v.note = r && r.status === 200 ? 'Auto-update is ' + (b.checked ? 'on' : 'off') + ' for ' + b.dataset.ppAuto + '.' : (r && r.data && r.data.error) || 'That did not work.';
        await load(); paint();
      }; });
      box.querySelectorAll('[data-pp-cfg]').forEach((f) => { f.onsubmit = async (ev) => {
        ev.preventDefault();
        const id = f.dataset.ppCfg, p = v.installed.find((x) => x.id === id), values = {};
        for (const [k, o] of Object.entries((p && p.userConfig) || {})) { const el = f.elements[k]; if (!el) continue; values[k] = o.type === 'boolean' ? el.checked : el.value; }
        const btn = f.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const r = await X.call('/plugins/' + encodeURIComponent(id) + '/config', { method: 'POST', body: JSON.stringify({ values }) });
        // (Not saved: the form keeps what was typed, a secret included, and says why. It was emptied. 2026-12-22.)
        if (!r || r.status !== 200) {
          v.note = '';
          let say = f.querySelector('.cpx-err'); if (!say) { say = document.createElement('p'); say.className = 'cpx-err'; say.setAttribute('role', 'alert'); f.append(say); }
          say.textContent = (r && r.data && r.data.error) || 'These settings could not be saved. Try again.';
          if (btn) btn.disabled = false;
          return;
        }
        v.note = r && r.status === 200 ? 'Saved the settings of ' + id + '.' + (r.data && r.data.missing && r.data.missing.length ? ' Still needed: ' + r.data.missing.join(', ') + '.' : '') : (r && r.data && r.data.error) || 'That did not work.';
        await load(); paint();
      }; });
      box.querySelectorAll('[data-pp]').forEach((b) => { b.onclick = async () => {
        const name = b.dataset.ppName, act = b.dataset.pp;
        if (act === 'hub-add') { v.tab = 'catalog'; v.note = ''; v.ask = null; v.confirm = null; paint(); box.querySelector('.cpx-q').focus(); return; }
        if (act === 'cfg') { v.cfg = v.cfg === name ? '' : name; paint(); return; }
        if (act === 'fold') { v.showOff = !v.showOff; paint(); return; }
        if (act === 'trust-no' || act === 'ask-no') { v.confirm = null; v.ask = null; paint(); return; }
        if (act === 'add-official') { v.ask = { kind: 'mk-add', src: OFFICIAL_SOURCE }; v.src = OFFICIAL_SOURCE; paint(); return; }
        if (act === 'fav') {
          const p = v.installed.find((x) => (x.id || x.name) === name);
          const r = await X.call('/plugins/' + encodeURIComponent(name) + '/favorite', { method: 'POST', body: JSON.stringify({ on: !(p && p.favorite) }) });
          v.note = r && r.status === 200 ? (r.data && r.data.favorite ? name + ' is pinned on top.' : name + ' is no longer pinned.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
          await load(); paint(); return;
        }
        if (act === 'mk-install') { const mk = v.markets.find((m) => m.name === b.dataset.ppMk); const p = mk && mk.plugins.find((x) => x.name === name); if (mk && p) { v.confirm = { name, mk, p }; v.note = ''; paint(); } return; }
        if (act === 'mk-remove') { v.ask = { kind: 'mk-remove', name, plugins: v.installed.filter((p) => p.marketplace === name).map((p) => p.id || p.name) }; v.note = ''; paint(); return; }
        if (act === 'remove') {
          const p = v.installed.find((x) => (x.id || x.name) === name);
          // (A marketplace plugin has a data folder: the reference app asks whether to delete it. A built-in one has none.)
          if (p && p.marketplace) { v.ask = { kind: 'uninstall', id: name }; v.note = ''; paint(); return; }
        }
        if (act === 'ask-yes' || act === 'ask-keep') {
          const a = v.ask; v.ask = null;
          if (!a) return paint();
          if (a.kind === 'mk-add') return addMarket(a.src);
          if (a.kind === 'mk-remove') {
            v.busy = a.name; paint();
            const r = await X.call('/plugins/marketplaces/' + encodeURIComponent(a.name), { method: 'DELETE' });
            v.busy = '';
            v.note = r && r.status === 200 ? 'Removed the marketplace ' + a.name + (r.data && r.data.removed && r.data.removed.length ? ' and uninstalled ' + r.data.removed.join(', ') + ' (their data, options and secrets are deleted)' : '') + '.' : (r && r.data && r.data.error) || 'That did not work. Try again.';
            await load(); paint(); redraw(); return;
          }
          if (a.kind === 'uninstall') {
            const keep = act === 'ask-keep';
            v.busy = a.id; paint();
            const r = await X.call('/plugins/' + encodeURIComponent(a.id) + (keep ? '?data=keep' : ''), { method: 'DELETE' });
            v.busy = '';
            v.note = r && r.status === 200 ? a.id + ' is removed. ' + (keep ? 'Its data folder is kept.' : 'Its data folder is deleted.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
            await load(); paint(); redraw(); return;
          }
          return paint();
        }
        if (act === 'trust-yes' || act === 'mk-refresh') {
          const c = v.confirm, mk = c ? c.mk.name : name, pn = c ? c.name : '';
          v.confirm = null; v.busy = c ? pn + '@' + mk : mk; paint();
          const r = c ? await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name: pn, marketplace: mk, accepted: true }) }) : await X.call('/plugins/marketplaces/' + encodeURIComponent(mk) + '/refresh', { method: 'POST' });
          v.busy = '';
          const d = (r && r.data) || {};
          // (Update on a marketplace updates its installed plugins too, and says which it left for you: the reference app's.)
          v.note = c ? (r && r.status === 200 ? d.note || pn + '@' + mk + ' is installed for all your chats.' + (d.added && d.added.length ? ' Sign in to ' + d.added.join(' and ') + ' in Connectors.' : '') + cameWith(d) : failText(pn + '@' + mk, r)) :
            r && r.status === 200 ? 'Updated the marketplace ' + mk + '.' + (d.updated && d.updated.length ? ' Updated ' + d.updated.join(', ') + '.' : '') + (d.same && d.same.length ? ' Already up to date: ' + d.same.join(', ') + '.' : '') + (d.left && d.left.length ? ' Left for you: ' + d.left.map((x) => x.id + ' (' + x.reason + ')').join(', ') + '.' : '') : d.error || 'That did not work. Try again.';
          if (c && typeof o.onDone === 'function') o.onDone(!!(r && r.status === 200));
          await load(); paint(); redraw();
          return;
        }
        if (act === 'update') {
          v.busy = name; paint();
          const r = await X.call('/plugins/' + encodeURIComponent(name) + '/update', { method: 'POST' });
          v.busy = '';
          v.note = r && r.status === 200 && r.data ? (r.data.note || (r.data.updated ? name + ' is updated' : name + ' is up to date.')) + (r.data.updated ? '. It loads in your chats’ next message.' + cameWith(r.data) : '') : (r && r.data && r.data.error) || 'That did not work. Try again.';
          await load(); paint(); redraw();
          return;
        }
        v.busy = name; paint();
        const r = act === 'install' ? await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name }) }) : await X.call('/plugins/' + encodeURIComponent(name), { method: 'DELETE' });
        v.busy = '';
        if (r && r.status === 200) v.note = act === 'install' ? (r.data && r.data.note) || name + ' is installed.' + (r.data && r.data.added && r.data.added.length ? ' Sign in to ' + r.data.added.join(' and ') + ' in Connectors.' : '') : name + ' is removed.';
        else v.note = act === 'install' ? failText(name, r) : (r && r.data && r.data.error) || 'That did not work. Try again.';
        await load(); paint(); redraw();
      }; });
    };
    paint();
    await load();
    // (Opened on one marketplace plugin, from a chat's card or /plugin install name@marketplace: its details and the trust
    // warning. A plugin not listed yet: the marketplace is read again first, as the reference app does. 2026-12-09.)
    if (o.confirm) {
      const m = /^([^@]+)@(.+)$/.exec(String(o.confirm));
      const has = () => m && v.markets.some((x) => x.name === m[2].toLowerCase());
      const find = () => { const mk = m && v.markets.find((x) => x.name === m[2].toLowerCase()); const p = mk && mk.plugins.find((x) => x.name === m[1].toLowerCase()); return mk && p ? { name: p.name, mk, p } : null; };
      let c = find();
      if (!c && has()) { v.note = 'Reading the marketplace ' + m[2] + ' again…'; paint(); await X.call('/plugins/marketplaces/' + encodeURIComponent(m[2].toLowerCase()) + '/refresh', { method: 'POST' }); await load(); c = find(); }
      v.note = '';
      if (c && c.p.installed) { v.tab = 'installed'; v.q = c.name; v.note = c.name + '@' + c.mk.name + ' is already installed.' + (v.installed.some((p) => (p.id || p.name) === c.name + '@' + c.mk.name && hasUpdate(p)) ? ' To get a newer version, use Update.' : ''); }
      else if (c) v.confirm = c;
      else { v.tab = 'markets'; v.note = 'Couldn\u2019t install: ' + o.confirm + ' (' + (has() ? 'the marketplace ' + m[2] + ' has no plugin called ' + m[1] : m ? 'no marketplace called ' + m[2] + ' has been added' : 'give it as name@marketplace') + ')'; }
    }
    paint();
  }
  /** THE SKILLS PAGE (the sidebar's Plugins ▸ Skills), redone like the Connectors page (owner, 2026-12-05: "similar to the
   * connectors"): the same title row, Yours and Discover, a search and the same rows. Yours: every skill this chat can use, each
   * with where it comes from (the folder's name, Yours, Plugin, Built in); a row opens the skill, read-only. Discover: the skills
   * that can be added (Add moves one to Yours). `chat` is { skills: [{ name, description, hint, source, file, text, cut, plugin }],
   * folder, builtin: [names] }, or null with no chat open. */
  const SK_ICON = {
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
    chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  };
  /** A skill's one line: its argument hint taken off the front, and a cut description ending in "…" at a word, never mid-word. */
  function skillLine(d, max) {
    let t = String(d || '').replace(/\s+/g, ' ').trim().replace(/^(?:<[^>]{1,80}>|\[[^\]]{1,80}\])(?:\s+(?:<[^>]{1,80}>|\[[^\]]{1,80}\]))*\s*·\s*/, '');
    const cap = max || 200;
    if (t.length >= cap - 1 && !/[.!?…]$/.test(t)) { t = t.slice(0, cap); const sp = t.lastIndexOf(' '); t = (sp > 40 ? t.slice(0, sp) : t).replace(/[\s,;:·-]+$/, '') + '…'; }
    return t;
  }
  // (Personal: the person's own skills in ~/.claude/skills on their computer. Yours: the ones saved in their Coder account with
  // Add. 2026-12-06.)
  const SK_TAG = { saved: 'Yours', personal: 'Personal', builtin: 'Built in', plugin: 'Plugin', connector: 'Connector' };
  const SK_SOURCES = ['folder', 'personal', 'saved', 'plugin', 'connector', 'builtin'];
  async function skillsPanel(chat, opts) {
    // (opts.into, 2026-12-12: drawn in the Plugins page's Skills tab; opts.close closes that page, opts.count(n) its number.)
    const hub = opts && opts.into ? opts : null;
    const page = hub ? hub.into : document.createElement('div');
    if (!hub) { page.className = 'cx sk'; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Skills'); }
    // (Leaving the page: the chat's / list is asked for again, as a skill may have been added or removed. 2026-12-06.)
    const close = () => { document.removeEventListener('keydown', key); if (hub) hub.close(); else page.remove(); if (chat && typeof chat.changed === 'function') chat.changed(); };
    const key = (e) => { if (hub && !page.isConnected) return document.removeEventListener('keydown', key); if (e.key === 'Escape' && !e.isComposing && !document.querySelector('.cd-sure')) { if (v.form) leaveForm(); else if (v.open) { v.open = ''; paint(); } else close(); } };
    if (hub) {} else if (window.CoderPage) window.CoderPage.mount(page, 'skills', () => close()); else document.body.append(page);
    const v = { saved: [], plugin: [], catalog: [], err: '', note: '', tab: 'yours', q: '', open: '', text: {}, busy: '', loaded: false, fresh: '', form: '' };
    document.addEventListener('keydown', key);
    const load = async () => {
      const r = await X.call('/owner-skills');
      if (r && r.status === 200 && r.data) { v.saved = r.data.saved || []; takeSaved(v.saved); v.plugin = r.data.plugin || []; v.catalog = r.data.catalog || []; v.failed = r.data.failed || []; v.err = ''; }
      else v.err = (r && r.data && r.data.error) || 'Your skills could not be loaded.';
      v.loaded = true;
    };
    const folder = chat && chat.folder ? String(chat.folder) : '';
    /** Every skill this chat can use, one per name: the chat's own list first, then your saved and plugin ones it hasn't named. */
    const yours = () => {
      const builtin = new Set(((chat && chat.builtin) || []).map(low));
      const savedSet = new Set(v.saved.map((s) => low(s.name)));
      const plugSet = new Set(v.plugin.map((s) => low(s.name)));
      const out = [], seen = new Map();
      v.dupes = [];
      // (Two skills of one name: the first one is used, and the page says so, as the reference app warns. 2026-12-09.)
      const put = (s, src) => { const k = low(s.name); if (!k) return; if (seen.has(k)) { const first = seen.get(k); if (first !== src && !v.dupes.some((d) => d.name === k)) v.dupes.push({ name: String(s.name).replace(/^\//, ''), used: first, other: src }); return; } seen.set(k, src); out.push({ ...s, name: String(s.name).replace(/^\//, ''), source: src }); };
      for (const s0 of (chat && chat.skills) || []) {
        let s = s0; const k = low(s.name);
        // (A saved one is as the account has it now: one renamed, changed or deleted since the chat's last message isn't shown as it was.)
        if (s.source === 'saved' && v.loaded && !v.err) { const own = v.saved.find((x) => low(x.name) === k.slice(k.lastIndexOf(':') + 1)); if (!own) continue; s = { ...s, description: own.description }; }
        // (A source the list doesn't give is never guessed to be the folder's: a chat saved before the list named it showed a
        // personal skill as the folder's. Unknown: no tag. 2026-12-06.)
        put(s, SK_SOURCES.includes(s.source) ? s.source : savedSet.has(k) ? 'saved' : plugSet.has(k) || k.includes(':') ? 'plugin' : builtin.has(k) ? 'builtin' : '');
      }
      for (const s of v.saved) put(s, 'saved');
      for (const s of v.plugin) put({ ...s, plugin: String(s.source || '').replace(/^plugin\s*/, '') }, 'plugin');
      const rank = { folder: 0, personal: 1, saved: 2, plugin: 3, connector: 4, builtin: 5, '': 0 };
      return out.map((s, i) => [s, i]).sort((a, b) => ((rank[a[0].source] || 0) - (rank[b[0].source] || 0)) || a[1] - b[1]).map(([s]) => s);
    };
    const srcName = (src) => src === 'folder' ? (folder || 'this folder') : SK_TAG[src] || 'another place';
    const tagOf = (s) => s.source === 'folder' ? (folder || 'This folder') : SK_TAG[s.source] || '';
    const tagHTML = (s, attr) => tagOf(s) ? '<span class="sk-tag"' + (attr ? ' data-src="' + esc(s.source) + '"' : '') + '>' + esc(tagOf(s)) + '</span>' : '';
    const match = (s) => !v.q || (s.name + ' ' + (s.description || '')).toLowerCase().includes(v.q.toLowerCase());
    const badge = '<span class="cx-badge sk-ic">' + ICON.skill + '</span>';
    const nameCell = (s) => '<div class="cx-name">' + badge + '<span><span class="sk-n">/' + esc(s.name) + '</span><span class="cx-about sk-line">' + esc(skillLine(s.description) || 'No description.') + '</span></span></div>';
    const topRow = (title) => '<div class="cx-top"><div class="cx-h">' + title + '</div><button type="button" class="cx-x" data-sk="close" aria-label="Close">' + SK_ICON.close + '</button></div>';
    const listView = () => {
      const all = yours();
      const have = new Set(all.map((s) => low(s.name)));
      const rows = v.tab === 'yours'
        ? all.filter(match).map((s) => '<div class="cx-row cx-click sk-row" data-sk-open="' + esc(s.name) + '" tabindex="0" role="button" aria-label="/' + esc(s.name) + ', open">' + nameCell(s) + '<div class="cx-tcol">' + tagHTML(s, true) + '</div><div class="cx-scol sk-go">' + SK_ICON.chev + '</div></div>').join('')
        : v.catalog.filter((s) => !have.has(low(s.name)) && match(s)).map((s) => '<div class="cx-row sk-row" data-sk-row="' + esc(s.name) + '">' + nameCell(s) + '<div class="cx-tcol"><span class="sk-tag">Coder</span></div><div class="cx-scol"><button type="button" class="cx-btn cx-btn-dark" data-sk="add" data-sk-name="' + esc(s.name) + '"' + (v.busy ? ' disabled' : '') + '>' + (v.busy === s.name ? 'Adding…' : 'Add') + '</button></div></div>').join('');
      const none = v.tab === 'yours'
        ? (v.q && all.length ? 'No skill matches.' : 'No skills yet. Make one with New skill, or add one from Discover.')
        : (v.q ? 'No skill matches.' : 'Nothing more to add here. Every skill in Discover is in Yours.');
      return (hub ? '' : topRow('Skills') +
        '<div class="cx-sub">Recipes Coder follows. Type / and a skill’s name to run one. Coder also loads one by itself when a task matches. Plugin skills come with the plugins you install from a chat’s Suggested plugins card, and with the plugins turned on for this computer.</div>') +
        '<div class="cx-bar"><div class="cx-seg" role="tablist"><button type="button" role="tab" aria-selected="' + (v.tab === 'yours') + '" data-tab="yours"' + (v.tab === 'yours' ? ' class="on"' : '') + '>Yours</button><button type="button" role="tab" aria-selected="' + (v.tab === 'discover') + '" data-tab="discover"' + (v.tab === 'discover' ? ' class="on"' : '') + '>Discover</button></div>' +
        '<label class="cx-search">' + SK_ICON.search + '<input id="skQ" placeholder="Search" aria-label="Search skills" value="' + esc(v.q) + '" autocomplete="off"></label>' +
        '<button type="button" class="cx-btn cx-add" data-sk="new">+ New skill</button></div>' + unsaved() +
        (v.note ? '<div class="cx-note" role="status">' + esc(v.note) + '</div>' : '') + (v.err ? '<div class="cx-note cpx-err">' + esc(v.err) + '</div>' : '') +
        (v.tab === 'yours' ? (v.dupes || []).map((d) => '<div class="cx-note sk-dupe" role="status">Two skills are named /' + esc(d.name) + ' (' + esc(srcName(d.used)) + ' and ' + esc(srcName(d.other)) + '). The one from ' + esc(srcName(d.used)) + ' is used; rename the other to use both.</div>').join('') +
          (chat && typeof chat.issues === 'function' ? chat.issues() || [] : []).map((t) => '<div class="cx-note cpx-err sk-issue" role="status">' + esc(t) + '</div>').join('') +
          (v.failed || []).map((f) => '<div class="cx-note cpx-err sk-failed" role="status">The plugin ' + esc(f.plugin) + ' failed to load (' + esc(f.reason) + '), so its skills are not available' + (f.skills.length ? ': ' + esc(f.skills.map((n) => '/' + n).join(', ')) : '') + '.</div>').join('') : '') +
        (v.tab === 'yours' && (!chat || chat.noChat) ? '<div class="cx-note">Open a chat to see its folder’s own skills too.</div>' : '') +
        '<div class="cx-table"><div class="cx-row cx-head"><div class="cx-name">Skill</div><div class="cx-tcol">From</div><div class="cx-scol"></div></div>' + (rows || (v.loaded && v.err && (v.tab === 'discover' || !all.length) ? '' : v.loaded ? '<div class="cx-empty sk-empty">' + esc(none) + '</div>' : '<div class="cx-empty">Loading…</div>')) + '</div>';
    };
    const detailView = (s) => {
      const t = v.text[low(s.name)];
      const where = s.source === 'folder' ? (s.file ? (folder ? folder + '/' : '') + s.file : 'In ' + (folder || 'this folder') + '’s .coder folder')
        : s.source === 'personal' ? (s.file ? s.file + ' · on this computer, for all your folders' : 'In your own ~/.coder/skills on this computer, for all your folders')
        : s.source === 'saved' ? 'Saved in your Coder account, for all your chats'
        : s.source === 'builtin' ? 'Built into Coder'
        : s.source === 'plugin' ? 'From the plugin ' + (s.plugin || String(s.name).split(':')[0]) + (s.file ? ' · ' + s.file : '')
        : s.source === 'connector' ? 'From a connector' : '';
      const body = typeof t === 'string' ? t : s.text || '';
      return '<div class="cx-top"><button type="button" class="cx-backb" data-sk="back">' + SK_ICON.back + 'All skills</button><button type="button" class="cx-x" data-sk="close" aria-label="Close">' + SK_ICON.close + '</button></div>' +
        '<div class="cx-dhead"><div class="cx-name cx-dname">' + badge + '<span class="sk-dn">/' + esc(s.name) + '</span>' + tagHTML(s) + '</div><div class="cx-dacts">' +
        (s.source === 'saved' ? '<button type="button" class="cx-btn" data-sk="edit" data-sk-name="' + esc(s.name) + '"' + (v.busy ? ' disabled' : '') + '>' + (v.busy === 'edit' ? 'Opening…' : 'Edit') + '</button><button type="button" class="cx-btn" data-sk="remove" data-sk-name="' + esc(s.name) + '"' + (v.busy ? ' disabled' : '') + '>Delete</button>' : '') + '</div></div>' +
        (v.note ? '<div class="cx-note" role="status">' + esc(v.note) + '</div>' : '') +
        '<p class="cx-desc sk-full">' + esc(String(s.description || 'No description.')) + '</p>' +
        '<div class="cx-ph">How to run it</div><p class="cx-desc sk-how">Type <code>/' + esc(s.name) + '</code> in the message box' + (s.hint ? ', then what it asks for: <code>/' + esc(s.name) + ' ' + esc(s.hint) + '</code>' : '') + (s.manual ? '. It runs only when you type it.</p>' : '. Coder also loads it by itself when a task matches.</p>') +
        (where ? '<div class="cx-ph">Where it lives</div><p class="cx-desc sk-where">' + esc(where) + '</p>' : '') +
        '<div class="cx-ph">Its instructions</div>' + (body ? '<pre class="sk-text" tabindex="0" aria-label="The skill’s instructions, read-only">' + esc(body) + (s.cut ? '\n…' : '') + '</pre>' + (s.cut ? '<p class="cx-desc">The first part is shown. The whole text is in its file.</p>' : '')
          : '<p class="cx-desc">' + (t === null || v.fresh === 'asking' ? 'Loading…' : s.source === 'builtin' ? 'One of Coder’s own skills: its text is part of Coder and isn’t shown here.'
            : s.source === 'connector' || s.source === 'saved' ? 'Its text isn’t shown here.'
            : v.fresh === 'yes' ? 'Its text could not be read from its file.' : 'Its text shows here once a chat in this folder has started.') + '</p>');
    };
    // (A new skill begun and left with All skills: it waits here, not in the way.)
    const unsaved = () => { const k = drafts().forms.new; return k ? '<div class="cx-note sk-unsaved" role="status">You have a new skill you haven’t saved yet' + (tidyName(k.name) ? ': <b>/' + esc(tidyName(k.name)) + '</b>' : '') + '. <button type="button" class="skf-link" data-sk="new">Keep writing</button></div>' : ''; };
    const formView = (f) => '<form class="skf" novalidate data-form="' + esc(f.key) + '" aria-labelledby="skfTitle"><button type="button" class="cx-backb" data-sk="form-back">' + SK_ICON.back + 'All skills</button><h2 class="skf-title" id="skfTitle">' + (f.start.name ? 'Edit /' + esc(f.start.name) : 'New skill') + '</h2>' + (f.back ? '<div class="cx-note skf-back" role="status">What you typed before is still here.</div>' : '') + fieldsHTML(f) + '</form>';
    const paint = () => {
      if (hub && hub.count && v.loaded && page.isConnected) hub.count(yours().length);
      const f = v.form && FORMS.get(v.form);
      if (v.form && !f) v.form = '';
      if (f) {
        // (A list that arrives never draws the form again: the cursor and a word being composed stay.)
        const el = page.querySelector('.skf'); if (el && el.dataset.form === f.key) return showForm(f);
        if (hub && !page.isConnected) return;
        page.innerHTML = '<div class="cx-in">' + formView(f) + '</div>';
        page.querySelector('[data-sk="form-back"]').onclick = leaveForm;
        return growForm(f);
      }
      const s = v.open && yours().find((x) => low(x.name) === low(v.open));
      if (v.open && !s) v.open = '';
      const qFocus = document.activeElement && document.activeElement.id === 'skQ';
      if (hub && !page.isConnected) return;
      page.innerHTML = '<div class="cx-in">' + (s ? detailView(s) : listView()) + '</div>';
      const q = page.querySelector('#skQ');
      if (q) { q.oninput = () => { v.q = q.value; paint(); }; if (qFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
      page.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { v.tab = b.dataset.tab; v.note = ''; paint(); const t = page.querySelector('[data-tab="' + v.tab + '"]'); if (t) t.focus(); }; });
      page.querySelectorAll('[data-sk-open]').forEach((r) => { const go = () => openSkill(r.dataset.skOpen); r.onclick = go; r.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
      page.querySelectorAll('[data-sk]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); act(b); }; });
    };
    const toTop = () => { page.scrollTop = 0; const pg = page.closest('.cd-page'); if (pg) pg.scrollTop = 0; };
    const openSkill = async (name) => {
      v.open = name; v.note = ''; paint(); toTop();
      const back = page.querySelector('[data-sk="back"]'); if (back) back.focus();
      const s = yours().find((x) => low(x.name) === low(name));
      if (s && s.source === 'saved' && !s.text) {
        // (Read again each time: it may have been changed on another computer or in a chat.)
        if (v.text[low(name)] === undefined) { v.text[low(name)] = null; paint(); }
        const r = await X.call('/owner-skills/' + encodeURIComponent(s.name));
        v.text[low(name)] = r && r.status === 200 && r.data && r.data.skill ? String(r.data.skill.body || '') : '';
        if (v.open === name) paint();
      }
    };
    // ── New skill and Edit ──
    // (Left with All skills or Escape: what is typed stays, in the note on the list or behind Edit.)
    const leaveForm = () => { const f = FORMS.get(v.form); if (f && f.busy) return; const was = f && f.start.name; if (f && !dirty(f)) dropForm(f.key); drafts().open = ''; v.form = ''; v.open = was || ''; v.note = ''; if (kept) keepDrafts(); paint(); toTop(); const b = page.querySelector(was ? '[data-sk="edit"]' : '.cx-add'); if (b) b.focus(); };
    const showNew = (f, first) => {
      v.form = f.key; v.note = '';
      f.done = async (got) => {
        const was = f.start.name;
        v.form = '';
        if (got) { delete v.text[low(was)]; delete v.text[low(got.skill.name)]; v.open = was ? got.skill.name : ''; v.q = ''; v.tab = 'yours'; await Promise.all([load(), refresh()]); v.note = '/' + got.skill.name + ' is saved: it is in Yours, and Coder can use it from your next message.'; if (chat && typeof chat.changed === 'function') chat.changed(); }
        else { v.open = was || ''; v.note = ''; }
        if (!page.isConnected) return;
        if (v.open) { const n = v.note; await openSkill(v.open); v.note = n; paint(); const e = page.querySelector('[data-sk="edit"]'); if (e) e.focus(); return; }
        paint(); toTop();
        const r = got && Array.from(page.querySelectorAll('[data-sk-open]')).find((x) => low(x.dataset.skOpen) === low(got.skill.name)), b = r || page.querySelector('.cx-add'); if (b) b.focus();
      };
      drafts().open = f.key; if (kept) keepDrafts();
      paint(); toTop();
      if (first) { const n = document.getElementById(fid(f, 'name')); if (n) n.focus({ preventScroll: true }); }
    };
    const edit = async (name) => {
      const k = 'edit:' + low(name);
      if (FORMS.has(k) || drafts().forms[k]) return showNew(openForm(k), true);
      v.busy = 'edit'; v.note = ''; paint();
      const r = await X.call('/owner-skills/' + encodeURIComponent(name)).catch(() => null), s = r && r.status === 200 && r.data && r.data.skill;
      v.busy = '';
      if (!s || s.source !== 'saved') { v.note = r && (r.status === 404 || s) ? '/' + name + ' isn’t there any more: it was deleted or renamed somewhere else.' : '/' + name + ' could not be opened: ' + ((r && r.data && r.data.error) || 'try again in a moment.'); if (r && (r.status === 404 || s)) { v.open = ''; await load(); } return paint(); }
      if (!page.isConnected || low(v.open) !== low(name)) return;
      showNew(openForm(k, { name: s.name, when: s.description || '', text: s.text, orig: { name: s.name, rev: s.rev }, settings: s.settings || [] }), true);
    };
    const act = async (b) => {
      const a = b.dataset.sk;
      if (a === 'new') return showNew(openForm('new'), true);
      if (a === 'edit') return edit(b.dataset.skName);
      if (a === 'close') return close();
      if (a === 'back') { const was = v.open; v.open = ''; v.note = ''; paint(); const r = Array.from(page.querySelectorAll('[data-sk-open]')).find((x) => x.dataset.skOpen === was); if (r) r.focus(); return; }
      const name = b.dataset.skName;
      if (a === 'add') {
        v.busy = name; paint();
        const r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify({ name }) });
        v.busy = '';
        v.note = r && r.status === 200 ? '/' + name + ' is added: it is in Yours, and Coder can use it from your next message.' : (r && r.data && r.data.error) || '/' + name + ' could not be added.';
        await Promise.all([load(), refresh()]); return paint();
      }
      if (a === 'remove') {
        // (Asked first: one typed by hand is nowhere else. 2026-12-22.)
        if (X.sure && !(await X.sure('Delete /' + name + '?', 'It goes from all your chats and can’t be brought back.', 'Delete'))) { const d = page.querySelector('[data-sk="remove"]'); if (d) d.focus(); return; }
        b.disabled = true;
        const r = await X.call('/owner-skills/' + encodeURIComponent(name), { method: 'DELETE' });
        if (r && (r.status === 200 || r.status === 404)) { v.open = ''; delete v.text[low(name)]; dropForm('edit:' + low(name)); v.note = '/' + name + ' is deleted.'; } else v.note = '/' + name + ' could not be deleted: ' + ((r && r.data && r.data.error) || 'try again in a moment.');
        await Promise.all([load(), refresh()]); return paint();
      }
    };
    // (THE CHAT'S RUNNER ASKED AGAIN, 2026-12-06: when it is running, its list as it is now replaces the saved one's skills
    // by name; the saved one's others (built in, connectors) stay. Not running: the saved list as it is.)
    const refresh = async () => {
      if (!chat || typeof chat.refresh !== 'function') return;
      v.fresh = 'asking';
      let got = null; try { got = await chat.refresh(); } catch (er) { got = null; }
      if (Array.isArray(got)) {
        const names = new Set(got.map((s) => low(s.name)));
        chat.skills = [...got, ...((chat.skills || []).filter((s) => !names.has(low(s.name)) && (s.source === 'builtin' || s.source === 'connector')))];
        v.fresh = 'yes';
      } else v.fresh = 'no';
    };
    // (Coming back, or the page loaded again, with a form half typed: it is there as it was left.)
    if (!(hub && hub.open)) { const k = drafts().open; if (k && (drafts().forms[k] || (FORMS.has(k) && dirty(FORMS.get(k)))) && (k === 'new' || k.startsWith('edit:'))) { const f = openForm(k); f.back = true; showNew(f, false); } }
    paint();
    await Promise.all([load(), refresh()]);
    if (hub && hub.open && !v.form && !v.open) await openSkill(hub.open); else paint();
  }

  /**
   * THE PLUGINS PAGE (owner-approved mockups, 2026-12-12: "everything in one place"): the sidebar's Plugins, with the title
   * "Plugins" and an underlined tab row, Skills N · Connectors N · Installed N. Skills: the Skills page; Connectors: the Connectors
   * page; Installed (2026-12-22): the plugins panel. Each has its own address: /plugins/skills, /plugins/connectors, and /plugins
   * for Installed, which the panel always had and every installed desktop app knows (an address an app doesn't know gets no
   * bridge: desktop/preload.js). The sidebar opens Skills. `tab` is 'skills', 'connectors' or 'installed'; `popts` go to
   * Installed (a plugin to confirm, a tab, a search, a note).
   */
  const HUB_TABS = [['skills', 'Skills', 'skills'], ['connectors', 'Connectors', 'pconnectors'], ['installed', 'Installed', 'plugins']];
  const HUB_SUB = {
    skills: 'Everything that extends Coder, in one place. Skills are recipes Coder follows: type / and a name, or Coder loads one when a task matches.',
    connectors: 'Connectors let Coder use your apps and services (MCP). Web connectors work in every chat; ones on this computer only in local chats.',
    installed: 'A plugin bundles skills and connectors, and is installed or removed as one. Installed plugins work in all your chats; their skills are named plugin:skill.',
  };
  function hub(chat, tab, popts, cnote, skill) {
    const t0 = HUB_TABS.some((x) => x[0] === tab) ? tab : 'skills';
    const page = document.createElement('div'); page.className = 'cx sk pgx'; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Plugins');
    const h = { tab: t0, n: { skills: null, connectors: null, installed: null } };
    const P = window.CoderPage;
    const key = (k) => (HUB_TABS.find((x) => x[0] === k) || HUB_TABS[0])[2];
    const close = () => { if (P && P.cur && P.cur.wrap === page) P.close(); else page.remove(); };
    if (P) P.mount(page, key(t0), () => page.remove()); else document.body.append(page);
    page.innerHTML = '<div class="cx-in"><div class="cx-top"><div class="cx-h">Plugins</div><button type="button" class="cx-x" data-hub="close" aria-label="Close">' + SK_ICON.close + '</button></div>' +
      '<div class="cx-sub pgx-sub"></div><div class="pgx-tabs" role="tablist" aria-label="Skills, Connectors and Installed"></div><div class="pgx-body"></div></div>';
    const tabsEl = page.querySelector('.pgx-tabs'), body = page.querySelector('.pgx-body'), sub = page.querySelector('.pgx-sub');
    const drawTabs = () => {
      const had = tabsEl.contains(document.activeElement); // (A number that arrives draws the row again: the keyboard stays on it.)
      tabsEl.innerHTML = HUB_TABS.map(([k, label]) => '<button type="button" role="tab" class="pgx-tab' + (h.tab === k ? ' on' : '') + '" data-hub-tab="' + k + '" aria-selected="' + (h.tab === k) + '">' + label + (h.n[k] == null ? '' : '<i>' + h.n[k] + '</i>') + '</button>').join('');
      tabsEl.querySelectorAll('[data-hub-tab]').forEach((b) => { b.onclick = () => show(b.dataset.hubTab, true); });
      if (had) tabsEl.querySelector('.on').focus();
    };
    const counter = (k) => (n) => { if (h.n[k] === n) return; h.n[k] = n; drawTabs(); };
    const show = (k, byClick) => {
      h.tab = k; sub.textContent = HUB_SUB[k];
      drawTabs();
      if (byClick) { if (P && P.cur && P.cur.wrap === page) { P.cur.hash = key(k); P.setHash(key(k)); } const b = tabsEl.querySelector('[data-hub-tab="' + k + '"]'); if (b) b.focus(); }
      const into = document.createElement('div'); into.className = 'pgx-pane cpx-modal'; into.dataset.hubPane = k;
      body.replaceChildren(into);
      const o = { into, close, count: counter(k), note: k === 'connectors' ? cnote || '' : '' };
      if (k === 'connectors') cnote = '';
      if (k === 'skills') { if (skill) o.open = skill; skill = ''; skillsPanel(chat, o); }
      else if (k === 'installed') { const po = popts || {}; popts = null; pluginsPanel({ ...po, ...o, note: po.note || '' }); }
      else { if (X && X.connectors) X.connectors(o); else into.innerHTML = '<div class="cx-empty">Connectors are not available here.</div>'; }
    };
    page.querySelector('[data-hub="close"]').onclick = close;
    show(t0, false);
    // (The other tabs' numbers, read once: each tab sets its own exactly when it is drawn.)
    if (X && X.call) {
      if (t0 !== 'skills') X.call('/owner-skills').then((r) => {
        if (h.n.skills != null || !(r && r.status === 200 && r.data)) return;
        const names = new Set([...((chat && chat.skills) || []), ...(r.data.saved || []), ...(r.data.plugin || [])].map((s) => String(s.name || '').replace(/^\//, '').toLowerCase()).filter(Boolean));
        counter('skills')(names.size);
      }, () => {});
      if (t0 !== 'installed') X.call('/plugins').then((r) => { if (h.n.installed == null && r && r.status === 200 && r.data && Array.isArray(r.data.installed)) counter('installed')(r.data.installed.length); }, () => {});
      if (t0 !== 'connectors') Promise.all([X.call('/connectors'), X.call('/github')]).then(([r, g]) => { if (h.n.connectors == null && r && r.status === 200 && r.data) counter('connectors')((r.data.connectors || []).length + (g && g.status === 200 && g.data && g.data.connected ? 1 : 0)); }, () => {});
    }
    return page;
  }

  /**
   * /plugin TYPED IN A CHAT (2026-12-09, as the reference app's): alone, your installed plugins on the Plugins page; `install <name>@<marketplace>` opens
   * that plugin's details with the trust warning; `install <git address>` adds the marketplace there and opens its plugin (or
   * its list when it has several); `install <name>` adds a built-in plugin. `say` puts a line in the chat. No AI call.
   */
  async function command(arg, say) {
    const a = String(arg || '').trim();
    if (!a) return pluginsPanel();
    const m = /^(?:install|i)\s+(\S+)\s*$/i.exec(a);
    if (!m) return say('Use /plugin to open the Plugins page, /plugin install <name>@<marketplace>, or /plugin install <git address>.');
    const t = m[1];
    if (/^[^@\s/]+@[^@\s/]+$/.test(t)) return pluginsPanel({ confirm: t });
    if (/[/:]/.test(t)) {
      say('Adding the marketplace ' + t + '…');
      const r = await X.call('/plugins/marketplaces', { method: 'POST', body: JSON.stringify({ source: t }) });
      if (!r || r.status !== 200 || !r.data || !r.data.marketplace) return say(failText(t, r));
      const mk = r.data.marketplace;
      if (mk.plugins.length === 1) return pluginsPanel({ confirm: mk.plugins[0].name + '@' + mk.name });
      return pluginsPanel({ tab: 'markets', note: 'Added the marketplace ' + mk.name + ' (' + mk.plugins.length + ' plugins). Pick one to install.' });
    }
    const r = await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name: t }) });
    if (r && r.status === 200) { if (st.installed) st.installed.add(t); return say((r.data && r.data.note) || t + ' is added for your account, in every chat.'); }
    return say(failText(t, r));
  }

  window.CoderPluginsUI = {
    command,
    init(x) { X = x; },
    take,
    cardHTML,
    roleHTML,
    pluginsPanel,
    willInstall,
    problemsOf,
    skillsPanel,
    hub,
    skillLine,
    /** The account's saved skills as this page last knew them ({ name, description }), or null when not read yet; `loadSaved` reads them. */
    savedSkills: () => (st.saved ? [...st.saved.values()] : null),
    loadSaved,
    _state: st,
  };
})();
