/*
 * PLUGINS AND SKILLS ON CODER'S PAGE (the owner, 2026-11-23: the reference app's plugin, skill and onboarding tools in Coder;
 * container/coder-plugins.mjs has the tools, src/coder-plugins.mjs the storage). What this file draws:
 *   - the cards in the chat: a plugin or a skill to add (Add, Not now), a skill Coder wrote (Edit, Save, or Delete one of
 *     yours, Not now), the shared guide's link, and the role picker (chips, Other, Skip; Coder waits for it);
 *   - the Plugins page: its three tabs (hub), and /plugin. From GitHub is from-github.js, Skills mate-skills.js.
 * coder.js calls CoderPluginsUI.init once with what it needs, cardHTML while it draws a chat, and the panels from
 * the sidebar. Buttons are found by their data-cpx attribute, wherever they are.
 */
(function () {
  'use strict';
  let X = null; // { call, accountChanged(), esc, project(), draw(), running(), events(), showConnectors() }
  const st = { installed: null, done: {}, said: {}, ask: {}, saved: null, savedAsked: false, left: new Map(), skills: {}, guides: {}, base: {}, as: {}, loading: false };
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
  async function loadSaved(again) {
    if (!X || (!again && (st.saved || st.savedAsked))) return;
    st.savedAsked = true; const n = st.savedN = (st.savedN || 0) + 1;
    const r = await X.call('/owner-skills');
    // (Go Farther's, and the names of what is switched off on the Skills page: the / list, coder.js skillsSlash. 2026-12-27.)
    if (n === st.savedN && r && r.status === 200 && r.data && Array.isArray(r.data.saved)) { st.ours = Array.isArray(r.data.ours) ? r.data.ours : []; st.off = Array.isArray(r.data.off) ? r.data.off.map(low) : []; goneSince(Array.isArray(r.data.plugin) ? r.data.plugin : []); takeSaved(r.data.saved); redraw(); }
  }
  /** What the team and the plugins add now (`more`), and when each went that was there before: a chat's last list still names it (`left`; coder.js skillsSlash). 2026-12-31. */
  function goneSince(more) {
    const now = new Set(more.map((x) => low(x && x.name)));
    for (const x of st.more || []) if (!now.has(low(x.name))) st.left.set(low(x.name), Date.now());
    for (const n of now) st.left.delete(n);
    st.more = more;
  }
  /** What stopped being a plugin or a skill to add (2026-12-27): everybody has these, so a card from before offers no button for them. */
  const OURS_NOW = new Set(['code-review', 'testing', 'frontend', 'database', 'project-tracking', 'monitoring', 'docs-writer', 'commit-messages', 'explain-code', 'refactor-safely', 'security-check']);
  const takeSaved = (list) => { st.saved = new Map((list || []).map((s) => [String(s && s.name).toLowerCase(), s])); };
  const isSaved = (name, else_) => OURS_NOW.has(low(name)) || (st.saved ? st.saved.has(String(name).toLowerCase()) : else_);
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
  const CARD_WARN = 'A plugin can run programs on your computer and open your files. Add only ones you trust.';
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
    all: (f) => (f.conflict === 'changed' ? '<div class="skf-clash" role="alert"><p>/' + esc(f.orig.name) + ' was changed somewhere else since you opened it. Nothing is saved yet.</p><details><summary>See the other one</summary><p><b>' + esc(f.now.name) + '</b> \u00b7 ' + esc(f.now.description) + '</p><pre class="skf-other" tabindex="0" dir="auto">' + esc(f.now.text) + '</pre></details><div class="gf-askc-b">' + actBtn(f, 'theirs', 'Use the other one', true) + actBtn(f, 'mine', 'Save mine over it') + '</div></div>'
      : f.conflict === 'gone' ? '<div class="skf-clash" role="alert"><p>/' + esc(f.orig.name) + ' isn\u2019t there any more: it was deleted or renamed somewhere else. What you typed is still here.</p><div class="gf-askc-b">' + actBtn(f, 'asnew', 'Save it as a new skill') + '</div></div>'
      : f.errs.all ? '<div class="skf-err" role="alert">' + esc(f.errs.all) + '</div>' : ''),
  };
  const actBtn = (f, act, label, no) => '<button type="button" class="' + (no ? 'gf-askc-no' : 'gf-askc-yes') + '" data-skf-act="' + act + '" data-skf-form="' + esc(f.key) + '"' + (f.busy ? ' disabled' : '') + '>' + label + '</button>';
  /** What a skill's text brings that is easy to miss: settings of its own, and characters that don't show. */
  function notesOf(text, keptSettings) {
    const s = settingsIn(text), h = hiddenIn(text), power = s.filter((k) => /^(allowed-tools|hooks)$/.test(k));
    return (keptSettings && keptSettings.length ? '<p>It also has settings this text doesn\u2019t show: ' + esc(keptSettings.join(', ')) + '. They stay as they are.</p>' : '') +
      (s.length ? '<p>The part between the --- lines at the top is its settings: ' + esc(s.join(', ')) + '.' + (power.length ? ' With ' + esc(power.join(' and ')) + ', it can do things without asking you. Save it only if you know what they do.' : '') + '</p>' : '') +
      (h ? '<p>It has ' + num(h) + ' character' + (h === 1 ? '' : 's') + ' that can\u2019t be seen here but Coder reads.</p>' : '');
  }
  function fieldsHTML(f, notNow) {
    const at = (k) => ' id="' + fid(f, k) + '" data-skf="' + k + '" data-skf-form="' + esc(f.key) + '" aria-describedby="' + (k === 'when' ? '' : fid(f, k + '_hint') + ' ') + fid(f, k + '_err') + '"' + (f.errs[k] ? ' aria-invalid="true"' : '') + (f.busy ? ' readonly' : '') + ' dir="auto"';
    const err = (k) => '<div class="skf-err" id="' + fid(f, k + '_err') + '" data-skf-live="err-' + k + '" role="alert">' + live.err(f, k) + '</div>';
    return '<div class="skf-f"><label for="' + fid(f, 'name') + '">Name</label><div class="skf-hint" id="' + fid(f, 'name_hint') + '" data-skf-live="name">' + live.name(f) + '</div><input type="text" class="skf-in"' + at('name') + ' autocomplete="off" autocapitalize="none" spellcheck="false" value="' + esc(f.name) + '">' + err('name') + '</div>' +
      '<div class="skf-f"><label for="' + fid(f, 'when') + '">When should Coder use it?</label><input type="text" class="skf-in"' + at('when') + ' autocomplete="off" value="' + esc(f.when) + '">' + err('when') + '</div>' +
      '<div class="skf-f"><label for="' + fid(f, 'text') + '">What should it do?</label><textarea class="skf-in skf-text" rows="6"' + at('text') + (f.h ? ' style="height:' + f.h + 'px"' : '') + '>\n' + esc(f.text) + '</textarea>' + err('text') + '<div class="skf-hint skf-notes" id="' + fid(f, 'text_hint') + '" data-skf-live="text">' + live.text(f) + '</div></div>' +
      '<div data-skf-live="all">' + live.all(f) + '</div>' +
      '<div class="gf-askc-b">' + notNow + '<button type="button" class="gf-askc-no" data-skf-act="cancel" data-skf-form="' + esc(f.key) + '">Cancel</button><button type="submit" class="gf-askc-yes" data-skf-act="save" data-skf-form="' + esc(f.key) + '"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Saving\u2026' : 'Save skill') + '</button></div>';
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
  const discard = (f) => (!dirty(f) || !X.sure ? Promise.resolve(true) : X.sure('Leave without saving?', f.start.name ? 'Your changes will be lost.' : 'What you typed will be lost.', 'Leave', false, 'Keep editing'));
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
  /**
   * One proposed skill: { ask, html, keys }, what it asks, what is under that and its buttons. Alone on the card (`notNow` is the card's own "Not now")
   * its question is the card's title and "Not now" stands in its row of buttons; one of several is a part of its own (partHTML). 2026-12-31.
   */
  function propHTML(e, key, s, k, closed, notNow) {
    const at = ' data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '"', name = st.as[key + '#' + k] || s.name;
    // (By its place on the card, not its name: two of one name are two. PS14, 2026-12-22.)
    if (st.done[key + '#' + k] === 'ok' && isSaved(name, true)) return { ask: nice(name), html: (name === s.name ? line(s.description) : '') + line('/' + name + ' \u00b7 Saved', 'cpx-on'), keys: '<button type="button" class="gf-askc-yes" data-cpx="open-skill"' + at + '>Open</button>' };
    if (!closed && drafts().forms[propKey(key, k)] && !FORMS.has(propKey(key, k))) propForm(key, k, s).editing = true; // (Being changed when the page was loaded again.)
    const f = FORMS.get(propKey(key, k));
    const to = targetOf(s), b = to ? baseOf(to) : null, was = b && b.rev ? b : null, renames = was && low(was.name) !== low(s.name);
    const head = was ? (renames ? 'Renames your skill /' + was.name + ' to /' + s.name + '.' : 'Replaces your skill /' + was.name + '.') : '';
    const same = was && !renames && was.description === s.description && was.text.trim() === s.body.trim();
    const ask = closed || same ? nice(s.name) : renames ? 'Rename your skill ' + nice(was.name) + ' to ' + nice(s.name) + '?' : to ? 'Change your skill ' + nice(s.name) + '?' : 'Save ' + nice(s.name) + ' as a skill?';
    if (f && f.editing && !closed) return { ask, html: (head ? line(head, 'cpx-prop-is') : '') + '<form class="skf skf-card" novalidate data-form="' + esc(f.key) + '" aria-label="Change the skill before saving it">' + fieldsHTML(f, notNow) + '</form>', keys: '', form: true };
    const open = st.skills[key + ':' + k] === undefined ? !closed : !!st.skills[key + ':' + k];
    const texts = was && was.text.trim() !== s.body.trim(); // (Only its name or when it is used changes: the text is shown plain.)
    const busy = f && f.busy, wait = b === 'asking', off = busy || wait || b === 'failed';
    const keys = closed || same ? '' : '<button type="button" class="gf-askc-no" data-cpx="edit-skill"' + at + (off ? ' disabled' : '') + '>Edit</button><button type="button" class="gf-askc-yes" data-cpx="save-skill"' + at + (off ? ' disabled' : '') + '>' + (busy ? 'Saving\u2026' : was ? 'Save changes' : 'Save') + '</button>';
    const body = !open ? '' : texts ? '<div class="gf-askc-in is-all cpx-body cpx-diff" tabindex="0" role="group" dir="auto" aria-label="The whole instructions, with what changes marked">' + diffLines(was.text.trim(), s.body.trim()).map(lineHTML).join('') + '</div>' : '<div class="gf-askc-in is-all cpx-body" tabindex="0" role="group" dir="auto" aria-label="The whole instructions">' + esc(s.body) + '</div>';
    const notes = notesOf(s.body, was ? was.settings : []) + (hiddenIn(s.description) ? '<p>When it is used has characters that can\u2019t be seen.</p>' : '');
    const whenCh = was && was.description !== s.description ? '<p class="gf-askc-l cpx-prop-is">When it is used, until now: <span class="is-out">' + esc(was.description) + '</span></p>' : '';
    return { ask, keys, html: line(s.description) + line('/' + s.name + (same && !closed ? ' \u00b7 No changes' : ''), same && !closed ? 'cpx-on' : '') +
      (head && !same ? line(head + (texts ? ' What changes is marked below.' : ''), 'cpx-prop-is') : '') + whenCh +
      (b === 'failed' && !closed ? '<p class="gf-askc-err" role="alert">You have a skill called /' + esc(to) + ' already, and it could not be read, so what would change can\u2019t be shown. <button type="button" class="cpx-link" data-cpx="base-again"' + at + ' data-cpx-name="' + esc(to) + '">Try again</button></p>' : '') +
      (f && !closed ? ['name', 'when', 'text', 'all'].filter((x) => f.errs[x]).map((x) => '<p class="gf-askc-err" role="alert">' + esc(f.errs[x]) + '</p>').join('') : '') +
      body + (notes ? '<div class="gf-askc-l skf-notes">' + notes + '</div>' : '') +
      '<button type="button" class="gf-askc-all cpx-show" data-cpx="show"' + at + ' aria-expanded="' + open + '">' + (open ? 'Hide instructions' : 'Show instructions') + '</button>' };
  }
  function removeHTML(key, s, closed) {
    const at = key + '-' + low(s.name), gone = st.done[at] === 'ok' || (st.saved && !isSaved(s.name, false)), busy = st.done[at] === 'busy';
    return { ask: gone || closed ? nice(s.name) : 'Delete your skill ' + nice(s.name) + '?', html: line(s.description) + line('/' + s.name + (gone ? ' \u00b7 Deleted' : ''), gone ? 'cpx-on' : '') + (gone ? '' : line('Deleting takes it out of all your chats. It can\u2019t be brought back.')),
      keys: gone || closed ? '' : '<button type="button" class="gf-askc-yes" data-cpx="remove-skill" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(s.name) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Deleting\u2026' : 'Delete') + '</button>' };
  }
  function proposeHTML(e, key, closed, said, notNow) {
    loadSaved();
    const list = (e.skills || []).map((s) => ({ ...s, name: String(s.name || ''), description: String(s.description || ''), body: String(s.body || '') })), rm = Array.isArray(e.remove) ? e.remove : [];
    const left = list.some((s, k) => st.done[key + '#' + k] !== 'ok') || rm.some((s) => st.done[key + '-' + low(s.name)] !== 'ok' && isSaved(s.name, true)), no = left ? notNow : '', one = list.length + rm.length === 1;
    const parts = [...list.map((s, k) => propHTML(e, key, s, k, closed, one ? no : '')), ...rm.map((s) => removeHTML(key, s, closed))], tell = list.length ? line('Nothing is saved until you press Save. A saved skill works in all your chats.') : '';
    if (one) { const x = parts[0], it = '<div class="cpx-prop">' + x.html + '</div>'; return grayCard(key, ICON.skill, x.ask, x.form ? tell + said + it : it + tell + said + keysHTML(no + x.keys)); } // (being edited, the form has the buttons)
    const all = closed || !left ? 'Skills' : !list.length ? 'Delete these skills?' : !rm.length && list.every((s, k) => st.done[key + '#' + k] !== 'ok' && targetOf(s)) ? 'Change these skills?' : rm.length ? 'Make these changes to your skills?' : 'Save these skills?';
    return grayCard(key, ICON.skill, all, tell + parts.map((x) => '<div class="cpx-prop"><b class="cpx-name">' + esc(x.ask) + '</b>' + x.html + keysHTML(x.keys) + '</div>').join('') + said + keysHTML(no));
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
  // Each is the gray card of ask-card.js (2026-12-31): its question is the title, the thing's name in everyday letters, its code name small under it.
  const nice = (n) => { const s = String(n || '').replace(/^\//, '').replace(/@.*$/, ''), W = window.ToolWords; return W ? W.plainName(s) : s; };
  const line = (t, cls, role) => (t ? '<p class="gf-askc-l' + (cls ? ' ' + cls : '') + '"' + (role ? ' role="status"' : '') + '>' + esc(t) + '</p>' : ''), keysHTML = (b) => (b ? '<div class="gf-askc-b">' + b + '</div>' : '');
  const grayCard = (key, icon, title, rest, cls) => '<div class="gf-askc ' + (cls || 'cpx-card') + '"' + (key ? ' data-cpx-card="' + esc(key) + '"' : '') + '><div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + icon + '</span><b class="gf-askc-q">' + esc(title) + '</b></div>' + rest + '</div>';
  /**
   * What Coder suggests to add: rows of { name, description, code, btn(cls), on }. One: its question is the title and its button stands beside "Not now". Several: a row
   * each, with a small button of its own, and "Not now" under them.
   */
  function suggestCard(key, icon, rows, o) {
    const open = !o.closed && rows.some((r) => r.ask), small = (r) => '<small class="gf-askc-k">' + esc(r.code) + '</small>';
    if (rows.length === 1) { const r = rows[0]; return grayCard(key, icon, open ? 'Add ' + nice(r.name) + '?' : nice(r.name), line(o.reason, 'cpx-why') + '<div class="gf-askc-in is-all cpx-row"><div class="cpx-name">' + esc(r.description) + small(r) + '</div></div>' + o.rest + keysHTML(o.notNow + r.btn('gf-askc-yes'))); }
    return grayCard(key, icon, open ? 'Add any of these ' + o.many + '?' : 'Suggested ' + o.many, line(o.reason, 'cpx-why') + '<div class="gf-askc-in is-list">' + rows.map((r) => '<div class="gf-askc-it cpx-row"><div class="cpx-name"><b>' + esc(nice(r.name)) + '</b>' + esc(r.description) + small(r) + '</div>' + r.btn('gf-askc-s') + '</div>').join('') + '</div>' + o.rest + keysHTML(o.notNow));
  }
  function cardHTML(e) {
    const key = String(e.id || '');
    const closed = st.done[key] === 'closed';
    const said = st.said[key] ? '<p class="gf-askc-l cpx-note" role="status">' + esc(st.said[key]) + (st.failed && st.failed[key] ? ' <button type="button" class="cpx-link" data-cpx="details" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(st.failed[key]) + '">See details</button>' : '') + '</p>' : '';
    const notNow = closed ? '' : '<button type="button" class="gf-askc-no" data-cpx="close" data-cpx-id="' + esc(key) + '">Not now</button>', added = '<span class="cpx-on">Added</span>';
    const press = (act, name, words) => (cls) => '<button type="button" class="' + cls + '"' + (act ? ' data-cpx="' + act + '" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(name) + '"' : ' disabled') + '>' + words + '</button>';
    if (e.type === 'plugins_suggest') {
      loadInstalled(false);
      const rows = (e.plugins || []).map((p) => {
        // (Add, then Manage, as the reference app's card: Manage opens the plugin on the Plugins page. 2026-12-09.)
        const on = p.installed || (st.installed && st.installed.has(p.name)) || st.done[key + ':' + p.name] === 'ok', ours = OURS_NOW.has(low(p.name));
        const busy = st.done[key + ':' + p.name] === 'busy';
        return { name: p.name, description: p.description, code: p.name + ' \u00b7 ' + shownContents(p), ask: !ours && !on, btn: ours ? () => added : on ? press('manage', p.name, 'Manage') : busy ? press('', '', 'Adding\u2026') : closed ? () => '' : press('install', p.name, 'Add') };
      });
      return suggestCard(key, ICON.plug, rows, { many: 'plugins', closed, notNow, reason: e.reason, rest: line('Once added, it is on for your account, in every chat, until you turn it off.') + line(CARD_WARN, 'gf-askc-w cpx-warn') + said });
    }
    if (e.type === 'skills_suggest') {
      loadSaved();
      const rows = (e.skills || []).map((s) => { const on = isSaved(s.name, s.saved || st.done[key + ':' + s.name] === 'ok'); return { name: s.name, description: s.description, code: '/' + String(s.name).replace(/^\//, ''), ask: !on, btn: on ? () => added : closed ? () => '' : press('add-skill', s.name, 'Add') }; });
      return suggestCard(key, ICON.skill, rows, { many: 'skills', closed, notNow, reason: e.reason, rest: said });
    }
    if (e.type === 'skills_propose') return proposeHTML(e, key, closed, said, notNow);
    // (THE GUIDE'S LINK, 2026-12-22: which project it is for, and Stop sharing, which takes it down. A guide taken down since,
    // here or on its page, is asked about once as the card is drawn, so the card never says a dead link opens.)
    if (e.type === 'guide_shared') {
      const id = guideId(e.url), gone = guideState(id) === 'gone';
      // (In the gray card of ask-card.js, its link in the darker box: on a phone its words stood in a narrow column. 2026-12-31.)
      const card = (title, rest) => grayCard('', ICON.link, title, line(String(e.name || 'ONBOARDING.md') + (e.project ? ' · ' + e.project : '')) + rest, 'cpx-guide');
      if (gone) return card('Onboarding guide no longer shared', line('Its link opens nothing now.'));
      const url = esc(e.url), told = st.said['guide:' + id];
      return card(e.updated ? 'Onboarding guide updated' : 'Onboarding guide shared', line('Anyone signed in to Coder can open this link.' + (e.updated ? ' It is the same link as before.' : '')) +
        '<div class="gf-askc-in cd-el-url"><a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a></div>' + (e.keysHidden ? line('A key in the guide was hidden in the shared copy.') : '') + (told ? line(told, '', true) : '') +
        '<div class="gf-askc-b">' + (id ? '<button type="button" class="gf-askc-no" data-cpx="guide-stop" data-cpx-guide="' + esc(id) + '">Stop sharing</button>' : '') + '<button type="button" class="gf-askc-yes" data-cpx="copy" data-cpx-url="' + url + '">Copy link</button></div>');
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
  /** "Couldn't install: <plugin> (<reason>)", as the reference app's failed-install line. */
  function failText(name, r) { const why = String((r && r.data && r.data.error) || (r ? 'the server said ' + r.status : 'Coder\u2019s server could not be reached')).replace(/[.\s]+$/, ''); return 'Couldn\u2019t install: ' + name + ' (' + why + ')'; }
  function findEvent(id, type) { return (X && X.events ? X.events() : []).find((x) => x && String(x.id) === id && (!type || x.type === type)); }

  async function onClick(b) {
    const act = b.dataset.cpx, id = b.dataset.cpxId || '';
    if (act === 'close') { st.done[id] = 'closed'; keep(id, { closed: true }); return redraw(); }
    if (act === 'show') { const k = id + ':' + b.dataset.cpxK; st.skills[k] = b.getAttribute('aria-expanded') !== 'true'; return redraw(); }
    if (act === 'copy') { try { await navigator.clipboard.writeText(b.dataset.cpxUrl); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copy failed'; } return; }
    if (act === 'guide-stop') return guideStop(b.dataset.cpxGuide, b);
    // (One without a marketplace is one of ours from before: a skill now, on the Skills tab.)
    if (act === 'manage' || act === 'details') return b.dataset.cpxName.includes('@') ? fromGithub({ confirm: b.dataset.cpxName }) : hub(X && X.chat ? X.chat() : null, 'skills', null, '', b.dataset.cpxName);
    if (act === 'install') {
      const name = b.dataset.cpxName;
      // (Its page first, with what is inside and whether it runs code; the Install there puts it in.)
      if (name.includes('@')) return fromGithub({ confirm: name, onDone: (ok) => { if (ok) { st.done[id + ':' + name] = 'ok'; st.said[id] = name + ' is added for your account, in every chat.'; if (st.failed) delete st.failed[id]; } redraw(); } });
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
  }
  document.addEventListener('click', (ev) => { const b = ev.target && ev.target.closest && ev.target.closest('[data-cpx]'); if (b && !b.disabled) { ev.preventDefault(); onClick(b); } });

  // ── THE PANELS ────────────────────────────────────────────────────────────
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
  /** FROM GITHUB, the Plugins page's third tab (from-github.js), from /plugin and a chat's card: `o` is what to open in it, ctx.popts. */
  const fromGithub = (o) => hub(X && X.chat ? X.chat() : null, 'github', o || {});
  /**
   * THE PLUGINS PAGE (2026-12-27): Skills, Connectors, From GitHub, one white-pill switch in the page's bar, the same page the Mates have
   * (mate-skills.js hub, with `coder`). Each has its own address: /plugins/skills, /plugins/connectors, and /plugins for From GitHub, which every
   * installed desktop app knows (an address an app doesn't know gets no bridge: desktop/preload.js). `tab`: 'skills', 'connectors' or 'github'
   * ('installed', its name before, opens it too); `popts` go to From GitHub (a plugin to confirm, a tab, a search, a note).
   *
   * WHAT A TAB SHOWS comes from the file that draws it (Connectors: when that is there, else today's panel; Skills is mate-skills.js itself):
   *   Connectors   window.CoderConnectors.make(ctx)
   *   From GitHub  window.CoderFromGithub.panel(host, ctx)   host is the empty element it draws in
   * Both give { root, at(), back(quiet), open(id, quiet), say(note), end(), word? }, all optional: `at()` is the id of what is opened in it ('' for its
   * list), `back()` goes one step back in it and says whether there was one (`quiet`: the address has moved already, so without ctx.unstep),
   * `word` is what the arrow says over what is opened (else the tab's name). ctx: { X, ui: { layer, ask, why, toast, head, … }, step({ at: 'cx', id }), unstep(depth),
   * top() (the bar is drawn again: call it when at() changes), alive(), note, close(), popts, chat, changed() (a plugin came, went or changed) }. A thing inside an opened one is step({ at: 'cx2', id }). A pop-up is step({ at: 'cxnew' }).
   */
  const HUB_TABS = [['skills', 'Skills', 'skills'], ['connectors', 'Connectors', 'pconnectors'], ['github', 'From GitHub', 'plugins']];
  function hub(chat, tab, popts, cnote, skill) {
    // (MATES HAVE SKILLS OF THEIR OWN, 2026-12-26: the same page, with theirs.)
    if (chat && chat.gloopy) return window.MateSkills.hub({ X, tab, note: cnote });
    loadSaved(); // (What there is before anything is changed here: goneSince.)
    const none = { at: () => '', back: () => false, open: () => {}, say: () => {}, end: () => {} };
    const pane = (k, x) => {
      if (k === 'skills') return null; // (mate-skills.js draws it itself, from /coder-skills)
      const ctx = { X, chat, popts: k === 'github' ? popts || {} : {}, changed: () => { st.installed = null; loadSaved(true); }, ...x }, host = document.createElement('div'); host.className = 'pgx-pane'; host.dataset.hubPane = k;
      if (k === 'github') popts = null;
      const made = k === 'connectors' && window.CoderConnectors ? window.CoderConnectors.make(ctx) : k === 'github' ? window.CoderFromGithub.panel(host, ctx) : null;
      if (made) return Object.assign(made, { ...none, root: host, ...made });
      return { ...none, root: host };
    };
    return window.MateSkills.hub({ X, tab: tab === 'installed' ? 'github' : tab, note: cnote, coder: { tabs: HUB_TABS, pane, notes: (t) => notesOf(t, []), changed: () => { loadSaved(true); if (chat && typeof chat.changed === 'function') chat.changed(); } }, skill });
  }

  /**
   * /plugin TYPED IN A CHAT (2026-12-09; in line with From GitHub, 2026-12-27): alone, your plugins on the Plugins page; `install <GitHub link>`
   * opens the Add window with what is there; `install <name>@<marketplace>`, or a name from Discover, opens that plugin's page, with its Install;
   * `install <another git address>` adds the marketplace there and opens its plugin, or says the names of its several. `say` puts a line in
   * the chat. No AI call.
   */
  async function command(arg, say) {
    const a = String(arg || '').trim();
    if (!a) return fromGithub();
    const m = /^(?:install|i)\s+(\S+)\s*$/i.exec(a);
    if (!m) return say('Use /plugin to open your plugins, or /plugin install with a GitHub link or a name from Discover.');
    const t = m[1];
    if (/^[^@\s/]+@[^@\s/]+$/.test(t)) return fromGithub({ confirm: t });
    if (/^(?:https?:\/\/)?(?:www\.)?github\.com\/|^(?:git@|ssh:\/\/git@)github\.com[:/]/i.test(t) || /^[\w-]+\/[\w.-]+(?:[#@]\S+)?$/.test(t)) return fromGithub({ add: t.replace(/^(?:ssh:\/\/)?git@github\.com[:/]/i, 'https://github.com/').replace(/^([\w-]+\/[\w.-]+?)[#@]/, 'https://github.com/$1#').replace(/(?:\.git)?#(.+)$/, '/tree/$1') });
    if (/[/:]/.test(t)) {
      say('Reading ' + t + '…');
      const r = await X.call('/plugins/marketplaces', { method: 'POST', body: JSON.stringify({ source: t }) });
      if (!r || r.status !== 200 || !r.data || !r.data.marketplace) return say(failText(t, r));
      const mk = r.data.marketplace, l = mk.plugins.map((p) => p.name);
      if (l.length === 1) return fromGithub({ confirm: l[0] + '@' + mk.name });
      return say('Found ' + l.length + ' plugins there. Install one with /plugin install <name>@' + mk.name + ': ' + l.slice(0, 30).join(', ') + (l.length > 30 ? ' and ' + (l.length - 30) + ' more' : '') + '.');
    }
    // (Discover first: Code Review's own page never opened, as one of ours went by that name before there was a Discover. 2026-12-31.)
    const g = await X.call('/plugins/from-github'), low1 = t.toLowerCase();
    if (g && g.status === 200 && g.data && (g.data.list || []).some((p) => p.name === low1)) return fromGithub({ confirm: low1 + '@gofarther' });
    const r = await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name: t }) });
    return say(r && r.status === 200 ? (r.data && r.data.note) || t + ' is on, in every chat.' : failText(t, r));
  }

  window.CoderPluginsUI = {
    command,
    init(x) { X = x; },
    take,
    cardHTML,
    hub,
    /** The account's saved skills as this page last knew them ({ name, description }), or null when not read yet; `loadSaved` reads them. */
    savedSkills: () => (st.saved ? [...st.saved.values()] : null),
    /** Go Farther's skills that are on, { name, description, aliases }, the names of those switched off, and what the team and the account's plugins add (`more`), and what of that went, and when (`left`); null until they are known (asked for once). */
    accountSkills: () => { loadSaved(); return st.saved && st.off ? { ours: st.ours, off: st.off, more: st.more || [], left: st.left } : null; },
    loadSaved,
    _state: st,
  };
})();
