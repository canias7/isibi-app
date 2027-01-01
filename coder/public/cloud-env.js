// CLOUD ENVIRONMENTS ON THE PAGE (2026-12-24): the button beside "Cloud" on a new cloud chat ("Default ▾"), its menu, the form
// for one environment (network, variables, setup script, saved keys), and "Edit environment" in a cloud chat's ⋯ menu. The server's
// side is src/coder-envroutes.mjs. A chat on this computer has its own "This computer" menu, which is not this.
//
// It is one piece, as runs-on.js: `gfCloudEnv.html(repo)` anywhere in the markup draws the button, with nothing to wire: the presses
// are heard here, and the page draws again on the event `gf:cloud-env`.
//
//   gfCloudEnv.use(call)        the page's own request function (path under /api/coder, options) → { status, data }
//   gfCloudEnv.html(repo)       the button and, while it is open, its menu ('' while cloud chats are off)
//   gfCloudEnv.now(repo)        the environment's id, sent as `envId` with a new cloud chat ('': the server picks, Default)
//   gfCloudEnv.menuItem(chat)   "Edit environment" for that chat's ⋯ menu ('' for a chat on a computer)
//   gfCloudEnv.edit(id)         opens the form; '' for a new one
//   gfCloudEnv.shut()           closes the menu
(function () {
  'use strict';
  const KEY = 'gf_cloud_env' + (window.Auth && window.Auth.team && window.Auth.team() ? '.' + window.Auth.team() : ''), DEFAULT = 'default';
  let ask = null, list = null, failed = false, off = false, loading = null, open = false, form = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tell = () => window.dispatchEvent(new CustomEvent('gf:cloud-env'));
  const svg = (d) => '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const BOX = svg('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>'), PEN = svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'), PLUS = svg('<path d="M12 5v14M5 12h14"/>');

  async function call(path, init) { if (!ask) return { status: 0, data: null }; try { return (await ask(path, init)) || { status: 0, data: null }; } catch (e) { return { status: 0, data: null }; } }
  const post = (path, body) => call(path, { method: 'POST', body: JSON.stringify(body) });
  const whyNot = (r, else1) => (r.data && r.data.error ? String(r.data.error).replace(/^./, (c) => c.toUpperCase()).replace(/([^.!?…])$/, '$1.') : r.status === 0 ? 'Coder could not be reached. Try again.' : else1);
  function load() {
    if (loading || !ask) return loading;
    loading = call('/environments').then((r) => {
      loading = null; failed = false; off = false;
      if (r.status === 200 && r.data && Array.isArray(r.data.environments)) list = r.data.environments;
      else if (r.data && r.data.paused) off = true; else failed = true;
      tell();
    });
    return loading;
  }
  const kept = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  function keep(id) { try { localStorage.setItem(KEY, id); } catch (e) { /* for this page only */ } }
  // The one picked here (one put away on another device no longer counts); else the one last used with this project; else ''.
  const now = (repo) => { const xs = list || [], k = kept(); if (k && xs.some((x) => x.id === k)) return k; const r = repo ? xs.filter((x) => (x.repos || []).includes(repo)).sort((a, b) => (b.used || 0) - (a.used || 0))[0] : null; return r ? r.id : ''; };
  const nameOf = (id) => { const e = (list || []).find((x) => x.id === id); return e ? e.name : 'Default'; };

  function html(repo) {
    if (off) return '';
    // (Read once for a page; again each time the menu opens.)
    if (!list && !failed) setTimeout(load, 0);
    const cur = now(repo) || DEFAULT, name = nameOf(cur);
    return '<div class="gf-ro ce-ctl" data-ce><button type="button" class="gf-ro-btn' + (open ? ' is-open' : '') + '" data-ce-btn aria-haspopup="menu" aria-expanded="' + open + '" aria-label="Environment: ' + esc(name) + '" data-tip="The network, variables and setup this chat gets">' + BOX + '<span class="ce-nm">' + esc(name) + '</span><i class="gf-ro-caret" aria-hidden="true">▾</i></button>' + (open ? menuHTML(cur) : '') + '</div>';
  }
  function menuHTML(cur) {
    const row = (e) => '<div class="ce-row" role="none"><button type="button" class="gf-ro-row' + (e.id === cur ? ' is-on' : '') + '" role="menuitemradio" aria-checked="' + (e.id === cur) + '" data-ce-pick="' + esc(e.id) + '"><span class="gf-ro-t"><b>' + esc(e.name) + '</b></span><span class="gf-ro-ck" aria-hidden="true">' + (e.id === cur ? '✓' : '') + '</span></button>' +
      '<button type="button" class="ce-pen" role="menuitem" data-ce-edit="' + esc(e.id) + '" aria-label="Edit ' + esc(e.name) + '" data-tip="Edit">' + PEN + '</button></div>';
    return '<div class="gf-ro-menu gf-menu ce-menu" role="menu" aria-label="Environment"><div class="gf-ro-h" role="none">Environment</div>' +
      (list ? '<div class="ce-list" role="none">' + list.map(row).join('') + '</div>' : failed ? '<p class="ce-say">Your environments could not be loaded. <button type="button" class="ce-link" data-ce-retry>Try again</button></p>' : '<p class="ce-say">Loading…</p>') +
      (list ? '<div class="ce-line" role="none"></div><button type="button" class="gf-ro-row" role="menuitem" data-ce-edit="">' + PLUS + '<span class="gf-ro-t">New environment</span></button>' : '') + '</div>';
  }
  function shut(focus) { if (!open) return; open = false; tell(); if (focus) { const b = document.querySelector('[data-ce-btn]'); if (b) b.focus(); } }
  /** "Edit environment", for a cloud chat's ⋯ menu: `chat` is its row in the list. */
  const menuItem = (chat) => (!chat || chat.where === 'local' || chat.kind === 'gloopy' || chat.agent === 'gloopy' || off ? '' : '<button type="button" role="menuitem" data-ce-chat="' + esc(chat.id) + '">' + (window.gfIcon ? window.gfIcon('gear', 16) : '') + 'Edit environment</button>');

  document.addEventListener('click', (e) => {
    const at = e.target && e.target.closest ? e.target : null; if (!at) return;
    const on = (sel) => at.closest(sel);
    let x;
    if ((x = on('[data-ce-chat]'))) { const id = x.dataset.ceChat; setTimeout(() => edit('', id), 0); return; }
    if (on('[data-ce-btn]')) { open = !open; if (open) load(); tell(); if (open && e.detail === 0) { const f = document.querySelector('.ce-menu [aria-checked="true"], .ce-menu button'); if (f) f.focus(); } return; }
    if (on('[data-ce-retry]')) { failed = false; load(); tell(); return; }
    if ((x = on('[data-ce-pick]'))) { keep(x.dataset.cePick); shut(true); return; }
    if ((x = on('[data-ce-edit]'))) { const id = x.dataset.ceEdit; shut(); edit(id); return; }
    if (!on('.ce-menu')) shut();
  }, true); // (before the page's own menus see it, as runs-on.js)
  document.addEventListener('keydown', (e) => {
    if (form && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (form.adding) { form.adding = false; keysDraw(); } else close(); return; }
    if (form && e.key === 'Tab') { const xs = [...form.el.querySelectorAll('button, input, textarea, select')].filter((x) => !x.disabled && x.offsetParent); if (!xs.length) return; const i = xs.indexOf(document.activeElement); if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === xs.length - 1)) { e.preventDefault(); xs[e.shiftKey ? xs.length - 1 : 0].focus(); } return; }
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const xs = [...document.querySelectorAll('.ce-menu button')]; if (!xs.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    xs[(xs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : xs.length - 1) + xs.length) % xs.length].focus();
  }, true);

  // ── The form ──
  const NET = { none: ['None', 'Commands can’t reach the internet.'], limited: ['Limited', 'Commands reach only the websites allowed here or with a saved key.'], full: ['Full', 'Commands can reach any website.'] };
  const $ = (sel) => form && form.el.querySelector(sel);
  /** `id`: an environment; '' for a new one. `chat`: the open chat whose environment it is. */
  async function edit(id, chat) {
    close();
    const f = form = { id: id || '', chat: chat || '', back: document.activeElement, el: document.createElement('div'), net: 'limited', pkgs: true, adding: false, sure: '', keys: [], denied: null };
    f.el.className = 'ce-veil mks-veil is-new'; document.body.appendChild(f.el); f.low = window.MateSkills.ui.above(f.el);
    if (!id && !chat) return paint({ name: '', network: { mode: 'trusted', hosts: [], defaults: true }, varsText: '', script: '', secrets: [] });
    f.el.innerHTML = '<div class="ce-box mks-box" role="dialog" aria-modal="true" aria-label="Edit environment"><p class="ce-help" role="status">Loading…</p></div>';
    if (chat) {
      const c = await call('/environments?chat=' + encodeURIComponent(chat)); if (form !== f) return;
      if (c.status !== 200 || !c.data || !c.data.envId) return stuck(whyNot(c, 'This chat’s environment could not be opened.'));
      f.id = c.data.envId;
    }
    const r = await call('/environments/' + encodeURIComponent(f.id)); if (form !== f) return;
    if (r.status !== 200 || !r.data || !r.data.environment) return stuck(whyNot(r, 'This environment could not be opened.'));
    paint(r.data.environment);
  }
  function stuck(why) {
    form.el.innerHTML = '<div class="ce-box mks-box" role="dialog" aria-modal="true" aria-label="Edit environment">' + window.MateSkills.ui.head('Edit environment') + '<p class="mks-err" role="alert">' + esc(why) + '</p><div class="mks-end"><button type="button" class="mks-b" data-f="close">Close</button></div></div>';
    form.el.onclick = (e) => { if (e.target.closest('[data-f="close"], [data-x]')) close(); }; $('[data-f="close"]').focus();
  }
  function close() { if (!form) return; const b = form.back; form.low(); form.el.remove(); form = null; if (b && b.isConnected && b.focus) b.focus(); }
  function paint(e) {
    const f = form, n = e.network || {};
    f.def = !!e.isDefault; f.keys = e.secrets || []; f.net = n.mode === 'none' || n.mode === 'full' ? n.mode : 'limited'; f.pkgs = n.defaults !== false; f.was = e; f.hosts = (n.hosts || []).join('\n');
    const area = (id, label, rows, value, hint, help) => '<div class="mks-fd"><label for="' + id + '">' + label + '</label><textarea class="ce-code" id="' + id + '" rows="' + rows + '" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="' + hint + '">' + esc(value) + '</textarea></div><p class="ce-help">' + help + '</p>';
    f.el.innerHTML = '<div class="ce-box mks-box" role="dialog" aria-modal="true" aria-labelledby="ceT">' + window.MateSkills.ui.head(f.id ? 'Edit environment' : 'New environment', 'ceT') + '<div class="mks-form">' +
      (e.unreadable ? '<p class="mks-err">The saved settings of this environment can’t be read any more. Fill them in again and save.</p>' : '') + (e.archived ? '<p class="ce-help">This environment is archived. The chats that use it go on with it.</p>' : '') +
      '<div class="mks-fd"><label for="ceName">Name</label><input id="ceName" type="text" maxlength="64" autocomplete="off" placeholder="My project" value="' + esc(e.name || '') + '"' + (f.def ? ' disabled' : '') + '></div>' +
      '<h2 id="ceNetL">Network access</h2><div class="ce-seg" role="radiogroup" aria-labelledby="ceNetL">' + Object.keys(NET).map((m) => '<button type="button" role="radio" data-net="' + m + '">' + NET[m][0] + '</button>').join('') + '</div><p class="ce-help" id="ceNetH"></p>' +
      '<div id="ceLim"><label class="ce-sw"><span><b>Allow known places for code</b><small>npm, PyPI, GitHub and others that packages come from</small></span><input type="checkbox" class="cd-switch" role="switch" id="cePkgs"' + (f.pkgs ? ' checked' : '') + '></label>' +
        area('ceHosts', 'Allowed websites', 3, f.hosts, 'api.example.com&#10;*.example.org', 'One per line. Start with *. for everything under a website.') + '</div>' +
      area('ceVars', 'Variables', 3, e.varsText || '', 'API_URL=https://example.com', 'Values your project reads, one NAME=value per line. Commands can read them, so passwords don’t belong here: use a saved key.') +
      ((e.varsDropped || []).length ? '<p class="ce-help ce-warn">Not used, because the computer sets it itself: ' + esc(e.varsDropped.join(', ')) + '</p>' : '') +
      area('ceScript', 'Setup script', 4, e.script || '', '#!/bin/bash&#10;apt-get install -y ffmpeg', 'Commands that run as admin in a new chat, before its first message, for at most 5 minutes. What they install is kept about two days, so the next chats start with it.') +
      '<h2>Saved keys</h2><div id="ceKeys"></div>' +
      '<p class="ce-help" id="ceWhen">' + (f.id ? 'In chats you already have, network and key changes arrive in about a minute, and variables with your next message. A changed setup script runs only in new chats.' : '') + '</p>' +
      '</div><p class="mks-err" role="alert" id="ceErr" hidden></p><div class="mks-end" id="ceFoot"></div></div>';
    f.el.onclick = pressed; f.el.onchange = (x) => { if (x.target.id === 'cePkgs') f.pkgs = x.target.checked; };
    f.el.oninput = (x) => { if (/^ceK/.test(x.target.id) && f.keyErr) { f.keyErr = ''; $('#ceKErr').hidden = true; } else if (!/^ceK/.test(x.target.id)) err(''); };
    netDraw(); keysDraw(); footDraw();
    (f.def ? $('[data-net="' + f.net + '"]') : $('#ceName')).focus();
  }
  function netDraw() { for (const b of form.el.querySelectorAll('[data-net]')) { const on = b.dataset.net === form.net; b.setAttribute('aria-checked', String(on)); b.classList.toggle('is-on', on); } $('#ceNetH').textContent = NET[form.net][1]; $('#ceLim').hidden = form.net !== 'limited'; }
  function keysDraw(typed) {
    const f = form, t = typed || {};
    const in1 = (k, label, hint, type) => '<div class="mks-fd"><label for="ceK' + k + '">' + label + '</label><input id="ceK' + k + '" type="' + (type || 'text') + '" autocomplete="' + (type ? 'new-password' : 'off') + '" autocapitalize="off" spellcheck="false" placeholder="' + hint + '" value="' + esc(type ? '' : t[k] || '') + '"></div>';
    $('#ceKeys').innerHTML = (!f.id ? '<p class="ce-help">You can add keys once the environment is created.</p>' :
      '<p class="ce-help">Added to requests to their website, on their way out. Commands never see them, and they are never shown again.</p>' +
      f.keys.map((k) => '<div class="ce-key"><span><b>' + esc(k.name || k.hosts[0]) + '</b><small>' + esc(k.hosts.join(', ')) + (k.notSent ? ' · not used: ' + esc(k.notSent) : '') + '</small></span>' + (f.sure === k.id ? '<button type="button" class="ce-red" data-delyes="' + esc(k.id) + '">Delete key</button>' : '<button type="button" class="ce-x" data-del="' + esc(k.id) + '" aria-label="Delete the key for ' + esc(k.hosts[0]) + '" data-tip="Delete">✕</button>') + '</div>').join('') +
      (f.adding ? '<div class="ce-add">' + in1('Host', 'Website', 'api.example.com') + in1('Val', 'Key', 'Paste it here', 'password') + in1('Name', 'Name (optional)', 'What it is for') +
        '<div class="mks-fd"><label for="ceKHow">Sent as</label><select id="ceKHow">' + HOW.map(([v, l]) => '<option value="' + v + '"' + (t.How === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
        '<p class="mks-err" role="alert" id="ceKErr"' + (f.keyErr ? '' : ' hidden') + '>' + esc(f.keyErr || '') + '</p><div class="mks-end"><button type="button" class="mks-b" data-f="keyno">Cancel</button><button type="button" class="mks-b is-k" data-f="keysave"' + (f.keyBusy ? ' disabled' : '') + '>Save key</button></div></div>'
        : '<button type="button" class="mks-b is-s ce-plus" data-f="keyadd">' + PLUS + 'Add key</button>'));
  }
  // (The ways nearly every service takes a key.)
  const HOW = [['Authorization|Bearer', 'Authorization: Bearer (most services)'], ['Authorization|Basic', 'Authorization: Basic'], ['Authorization|', 'Authorization, the key alone'], ['X-Api-Key|', 'X-Api-Key']];
  function footDraw() {
    const f = form;
    $('#ceFoot').innerHTML = (f.id && !f.def && !(f.was && f.was.archived) ? (f.arch ? '<p class="ce-help">Its chats keep working.</p><button type="button" class="ce-red" data-f="archyes">Archive it</button>' : '<button type="button" class="ce-red" data-f="arch">Archive</button>') + '<span class="mks-gap"></span>' : '') +
      '<button type="button" class="mks-b" data-f="close">Cancel</button><button type="button" class="mks-b is-k" data-f="save"' + (f.busy ? ' disabled aria-busy="true"' : '') + '>' + (f.id ? 'Save' : 'Create') + '</button>';
  }
  const err = (t) => { const p = $('#ceErr'); p.textContent = t || ''; p.hidden = !t; };
  async function pressed(e) {
    const f = form, b = e.target.closest('button'); if (!b) return;
    if (b.dataset.net) { f.net = b.dataset.net; return netDraw(); }
    if (b.dataset.del) { f.sure = b.dataset.del; keysDraw(typed()); const y = $('[data-delyes]'); if (y) y.focus(); return; }
    if (b.dataset.delyes) return keyDelete(b.dataset.delyes);
    const what = b.dataset.f;
    if (what === 'close' || b.dataset.x !== undefined) return close();
    if (what === 'keyadd' || what === 'keyno') { f.adding = what === 'keyadd'; f.keyErr = ''; f.sure = ''; keysDraw(); const t = $(f.adding ? '#ceKHost' : '[data-f="keyadd"]'); if (t) t.focus(); return; }
    if (what === 'keysave') return keySave();
    if (what === 'arch') { f.arch = true; footDraw(); $('[data-f="archyes"]').focus(); return; }
    if (what === 'archyes') return save({ archive: true });
    if (what === 'save') return save(null);
  }
  const typed = () => ($('#ceKHost') ? { Host: $('#ceKHost').value, Name: $('#ceKName').value, How: $('#ceKHow').value } : {});
  async function save(only) {
    const f = form; if (f.busy) return;
    const name = $('#ceName').value.trim();
    if (!only && !name) { err('Give it a name.'); return $('#ceName').focus(); }
    if (!only && f.adding && $('#ceKVal').value.trim()) return err('Save the key first, or cancel it.');
    // (Only what the form shows; a website blocked by an older setting stays blocked.)
    const body = only || { ...(f.def ? {} : { name }), network: { mode: f.net, defaults: f.pkgs, hosts: $('#ceHosts').value.split(/[\s,]+/).filter(Boolean) }, varsText: $('#ceVars').value, script: $('#ceScript').value };
    f.busy = true; err(''); footDraw();
    const r = await post('/environments' + (f.id ? '/' + encodeURIComponent(f.id) : ''), body); if (form !== f) return;
    f.busy = false;
    if (r.status !== 200 || !r.data || !r.data.ok) { footDraw(); return err(whyNot(r, 'The environment could not be saved. Try again.')); }
    list = r.data.environments || list;
    // (A new one made on the new chat's page is the one that chat gets.)
    if (!f.id && r.data.environment) keep(r.data.environment.id);
    close(); tell();
  }
  async function keySave() {
    const f = form; if (f.keyBusy) return;
    const t = typed(), value = $('#ceKVal').value.trim(), [name, prefix] = t.How.split('|');
    const no = (why) => { f.keyErr = why; const p = $('#ceKErr'); p.textContent = why; p.hidden = false; };
    if (!t.Host.trim()) { no('Type the website, like api.example.com.'); return $('#ceKHost').focus(); }
    if (!value) { no('Paste the key.'); return $('#ceKVal').focus(); }
    f.keyBusy = true;
    const site = t.Host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const r = await post('/environments/' + encodeURIComponent(f.id) + '/secret', { name: t.Name.trim(), hosts: [site], headers: [{ name, prefix, value }] }); if (form !== f) return;
    f.keyBusy = false;
    if (r.status !== 200 || !r.data || !r.data.ok) return no(whyNot(r, 'The key could not be saved. Try again.'));
    f.keys = r.data.secrets; f.adding = false; f.keyErr = ''; keysDraw(); $('[data-f="keyadd"]').focus();
  }
  async function keyDelete(id) {
    const f = form, r = await call('/environments/' + encodeURIComponent(f.id) + '/secret?id=' + encodeURIComponent(id), { method: 'DELETE' }); if (form !== f) return;
    f.sure = '';
    if (r.status !== 200 || !r.data || !r.data.ok) err(whyNot(r, 'The key could not be deleted. Try again.')); else f.keys = r.data.secrets;
    keysDraw(typed());
  }

  window.gfCloudEnv = { use: (f) => { ask = f; }, html, now, menuItem, edit: (id) => edit(id), shut: () => shut(),
    // (For Coder's "Chat settings" on a phone, chat-box.js: the same choice, drawn there.)
    choice: (repo) => { if (off) return null; if (!list && !failed) setTimeout(load, 0); const cur = now(repo) || DEFAULT; return { cur, name: nameOf(cur), list, failed }; }, pick: (id) => { keep(id); tell(); } };
})();
