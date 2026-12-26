// PERSONAL AND TEAMS ON THE PAGE (2026-12-25): the switch at the bottom left, the Team line, what a person says yes to before they
// write in a team, making a team, coming in with an invite, one's own profile in a team, and asking for more use. The team's own
// pages are team-pages.js. The server's side is src/team-routes.mjs; while teams are switched off it says so and nothing here shows.
//
//   gfTeam.use(call, mount)   the page's own request function and its PAGE.mount
//   gfTeam.show(key)          the team's page of that address ("team-people" is /team/people)
//   gfTeam.create({ every, go })   the page that makes a team (`go`: straight to paying, from the Plans page's Business side)
//   gfTeam.refused(data)      a call was answered 403 with `place`: this place takes no work now, and why
//   gfTeam.strip()            the line above the message box about the team's bill; '' when there is none
//   gfTeam.label(chat)        the chat's top line that says who can read it; '' in Personal, and in a chat on this computer
//   gfTeam.menu(e)            the switch, opened from the person's line; false when there is nothing to switch
//   gfTeam.more()             "Ask for more"
(function () {
  'use strict';
  const T = window.gfTeam = { list: null, v: null, err: '', phone: /GoFartherApp\//.test(navigator.userAgent) };
  const Au = () => window.Auth || {}, D = window.gofartherDesktop, $ = (id) => document.getElementById(id);
  const esc = T.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = T.day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(Math.abs(t - Date.now()) > 300 * 864e5 ? { year: 'numeric' } : {}) });
  const why = T.why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Try again.' : 'Go Farther could not be reached. Check your connection.');
  const names = T.names = (l) => (l.length > 3 ? l.slice(0, 3).join(', ') + ' and ' + (l.length - 3) + (l.length === 4 ? ' other' : ' others') : l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0] || '');
  T.usd = (c) => '$' + (c / 100).toLocaleString('en-US', c % 100 ? { minimumFractionDigits: 2 } : {});
  const ICON = T.icon = Object.fromEntries(Object.entries({
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.6c1.9.9 3 2.8 3 5.4"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    check: '<path d="M5 13l4 4L19 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', updown: '<path d="M8 9l4-4 4 4M8 15l4 4 4-4"/>', back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', over: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
    usage: '<path d="M4 4v16h16M9 16v-5M13 16V7M17 16v-3"/>', shared: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', bill: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>', set: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>', me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>', dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  }).map(([k, d]) => [k, '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>']));

  // ── ASKING ──
  let ask = null; T.mount = null;
  const call = T.call = async (path, body) => { if (!ask) return { status: 0, data: null }; try { return (await ask('/team' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)) || { status: 0 }; } catch (e) { return { status: 0, data: null }; } };
  const here = T.here = () => (Au().team ? Au().team() : '');
  const mine = T.mine = () => (T.list && T.list.teams.find((t) => t.id === here())) || null;
  let at = 0, loading = null; T.asked = null;
  /** The person's teams, asked for at the start, when the window comes back, and now and then. */
  T.load = (paid) => {
    if (loading && !paid) return loading;
    const p = call(paid ? '?paid=1' : '').then((r) => {
      if (r.status === 200 && r.data && r.data.ok) { if (!Array.isArray(r.data.teams)) r.data = { on: false, teams: [] }; const had = JSON.stringify(T.list); T.list = r.data; T.err = ''; at = Date.now(); T.asked = (mine() && mine().ask) || null; if (r.data.made) T.made = r.data.made; if (had !== JSON.stringify(T.list)) { draw(); window.dispatchEvent(new CustomEvent('gf:plan')); } showLinks(); } else T.err = why(r);
      return r;
    }).finally(() => { if (loading === p) loading = null; });
    return (loading = p);
  };
  const stale = () => { if (ask && Au().isSignedIn && Au().isSignedIn() && Date.now() - at > (T.list && !T.list.on ? 600000 : 45000)) { at = Date.now(); T.load(); } };
  window.addEventListener('focus', stale);
  setInterval(() => { if (here() && document.visibilityState === 'visible') stale(); }, 15000);
  T.use = (c, m) => { ask = c; T.mount = m; stale(); };
  // (`stop`: jobs on this computer may end. Without it, any that are working are asked about first. → '' or what to say.)
  const STAYED = 'You stayed where you were. Your work goes on.';
  const go = T.go = async (team, to, stop) => { try { await Au().goTo(team, to, stop); return ''; } catch (e) { return e && e.jobs ? askJobs(e.jobs, team, to) : (e && e.message) || 'That didn’t work. Try again.'; } };
  /** "2 jobs are still working on this computer. Switching stops them." The desktop app only: elsewhere no work is on the computer. */
  const askJobs = (n, team, to) => new Promise((ok) => {
    let said = STAYED; const menu = document.querySelector('.tm-menu'); if (menu) { menu.remove(); $('gfEmail').focus(); }
    T.window({ title: 'Switch to ' + (team ? team.name || 'the team' : 'Personal') + '?', gone: () => ok(said), body: () => '<p>' + (n === 1 ? '1 job is still working on this computer. Switching stops it.' : n + ' jobs are still working on this computer. Switching stops them.') + '</p>', buttons: () => [['Switch', async () => { const bad = await go(team, to, true); said = bad; return bad || false; }, 'main'], ['Stay']] });
  });
  /** Out of the team they are in, for good: to Personal; staying, the page says they are not in it. */
  T.left = async () => { const bad = await go(null); if (bad !== STAYED) return bad || false; await T.load(true); return ''; };

  // ── FACES ── A picture is asked for once, with the sign-in; until it is there, and without one, the first letter.
  const pics = new Map();
  const face = T.face = (p, cls) => { const k = p.pic && p.uid ? p.uid + ':' + p.pic : '', src = k && pics.get(k); return '<span class="tm-av' + (cls ? ' ' + cls : '') + '"' + (k ? ' data-face="' + esc(k) + '"' : '') + ' aria-hidden="true">' + (src ? '<img src="' + src + '" alt="">' : esc((String(p.name || p.email || '?')[0] || '?').toUpperCase())) + '</span>'; };
  T.faces = (box) => box.querySelectorAll('[data-face]').forEach(async (el) => {
    const k = el.dataset.face; if (el.firstElementChild) return;
    if (!pics.has(k)) { pics.set(k, ''); try { const r = await fetch('/api/coder/team/' + (k.startsWith('logo~') ? k.slice(5).split(':')[0] + '/logo' : here() + '/photo?uid=' + encodeURIComponent(k.split(':')[0])), { headers: { Authorization: 'Bearer ' + await Au().accessToken(), 'x-coder-proof': Au().proof() } }); if (!r.ok) throw 0; const b = await r.blob(); pics.set(k, await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); })); } catch (e) { pics.delete(k); return; } }
    const src = pics.get(k); if (/^data:image\/(jpeg|png|webp);base64,/.test(src)) document.querySelectorAll('[data-face="' + CSS.escape(k) + '"]').forEach((x) => { x.innerHTML = '<img src="' + src + '" alt="">'; });
  });
  /** A team's sign: its logo, or its first letter. (`t`: { id, name, logo: since when }.) */
  const sign = T.sign = (t, cls) => { const k = t.logo && t.id ? 'logo~' + t.id + ':' + t.logo : '', src = k && pics.get(k); return '<span class="tm-av is-team' + (cls ? ' ' + cls : '') + '"' + (k ? ' data-face="' + esc(k) + '"' : '') + ' aria-hidden="true">' + (src ? '<img src="' + src + '" alt="">' : esc((String(t.name || '')[0] || '?').toUpperCase())) + '</span>'; };
  const KIND = T.kind = (t) => (t.role === 'owner' ? 'Premium (Admin)' : t.kind === 'standard' ? 'Standard' : 'Premium');

  // ── A WINDOW OVER THE PAGE ── { title, body, buttons: [[words, fn, 'main'|'bad']], fixed } → { box, close, draw }. A button's function may
  // answer with words: what went wrong, said in the window. `fixed`: only its buttons close it.
  T.window = (o) => {
    const from = document.activeElement, back = document.createElement('div'); back.className = 'tm-over'; let busy = false;
    const close = () => { document.removeEventListener('keydown', key, true); back.remove(); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); if (o.gone) o.gone(); };
    const w = { box: null, close, say(t) { const e = w.box.querySelector('.tm-err'); e.textContent = t || ''; e.hidden = !t; }, draw() {
      const f = document.activeElement, k = f && back.contains(f) ? f.id : '', buttons = o.buttons();
      back.innerHTML = '<div class="tm-win" role="dialog" aria-modal="true" aria-labelledby="tmWinT" tabindex="-1">' + (o.head ? o.head() : '<h2 id="tmWinT">' + esc(o.title) + '</h2>') + o.body() + '<p class="tm-err" role="alert" hidden></p><div class="tm-btns">' + (  // (The main button last, on the right, as in every other window of the app.)
        buttons.map((b, i) => [b, i]).sort(([a], [b]) => !!a[2] - !!b[2])).map(([[words, , look], i]) => '<button type="button" class="tm-btn' + (look === 'main' ? ' is-main' : look === 'bad' ? ' is-bad' : '') + '" data-win="' + i + '">' + esc(words) + '</button>').join('') + '</div></div>';
      w.box = back.firstElementChild; T.faces(back);
      buttons.forEach(([, fn], i) => { back.querySelector('[data-win="' + i + '"]').onclick = async (e) => { if (busy) return; if (!fn) return close(); const b = e.currentTarget, was = b.textContent; busy = true; w.say(''); back.querySelectorAll('[data-win]').forEach((x) => { x.disabled = true; }); b.textContent = 'One moment…'; let bad = ''; try { bad = await fn(w); } finally { busy = false; } if (!back.isConnected) return; if (b.isConnected) { back.querySelectorAll('[data-win]').forEach((x) => { x.disabled = false; }); b.textContent = was; } if (bad === false) return; if (bad) w.say(bad); else close(); }; });
      if (o.wire) o.wire(w); if (k && $(k)) $(k).focus();
    } };
    const key = (e) => {
      if (!back.isConnected) return document.removeEventListener('keydown', key, true);
      if ([...document.querySelectorAll('.tm-over')].pop() !== back) return; // (another one is over it)
      if (e.key === 'Escape') { e.stopPropagation(); if (!o.fixed && !busy) close(); }
      if (e.key === 'Tab') { const f = [...back.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,a[href]')], i = f.indexOf(document.activeElement); if (!f.length) return; if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    };
    document.addEventListener('keydown', key, true);
    if (!o.fixed) back.addEventListener('mousedown', (e) => { if (e.target === back && !busy) close(); });
    document.body.append(back); w.draw(); w.box.focus({ preventScroll: true });
    return w;
  };
  /**
   * ONE QUESTION OVER THE WHOLE APP, a card in the middle (all of the screen on a phone): { sign, title, text, body, main, fine, press, gone }.
   * `press(w)`: the one button; words it answers with are said there. `gone`: closed with Escape, beside it or its cross (none: it stays).
   */
  T.screen = (o) => {
    const back = document.createElement('div'); back.className = 'tm-over tm-first'; let busy = false; const from = document.activeElement;
    back.innerHTML = '<form class="tm-one" role="dialog" aria-modal="true" aria-labelledby="tmOneT" tabindex="-1">' + (o.gone ? '<button type="button" class="tm-x" id="tmOneX" aria-label="Not now">×</button>' : '') + '<div class="tm-ones">' + o.sign + '<h1 id="tmOneT">' + esc(o.title) + '</h1><p>' + esc(o.text) + '</p>' + (o.body || '') + '<p class="tm-err" role="alert" hidden></p></div><div class="tm-onee"><button type="submit" class="tm-btn is-main" id="tmOneGo">' + esc(o.main) + '</button><small>' + o.fine + ' <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</small></div></form>';
    const w = { box: back.firstElementChild, close() { document.removeEventListener('keydown', key, true); back.remove(); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); }, say(x) { const e = back.querySelector('.tm-err'); e.textContent = x || ''; e.hidden = !x; } };
    const no = () => { if (busy || !o.gone) return; w.close(); o.gone(); };
    const key = (e) => {
      if (!back.isConnected) return document.removeEventListener('keydown', key, true);
      if (e.key === 'Escape') { e.stopPropagation(); no(); }
      if (e.key === 'Tab') { const f = [...back.querySelectorAll('button:not(:disabled),input:not(:disabled):not([hidden]),a[href]')], i = f.indexOf(document.activeElement); if (f.length && (e.shiftKey ? i <= 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    };
    document.addEventListener('keydown', key, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) no(); }); if (o.gone) back.querySelector('#tmOneX').onclick = no;
    w.box.onsubmit = async (e) => { e.preventDefault(); if (busy) return; busy = true; w.say(''); const b = back.querySelector('#tmOneGo'); b.disabled = true; b.textContent = 'One moment…'; let bad = ''; try { bad = await o.press(w); } catch (x) { bad = 'That didn’t work. Try again.'; } busy = false; if (!back.isConnected) return; b.disabled = false; b.textContent = o.main; if (bad) w.say(bad); };
    document.body.append(back); if (o.wire) o.wire(w); T.faces(back); (back.querySelector('.tm-in') || w.box).focus({ preventScroll: true });
    return w;
  };
  /** After paying: the team's name and logo, once. */
  function setup(m) {
    let pic = ''; const letter = () => { const s = $('tmLogo'); if (s && !pic) s.firstElementChild.textContent = ($('tmTeamName').value.trim()[0] || '').toUpperCase(); };
    return T.screen({ sign: '<button type="button" class="tm-logo" id="tmLogo" aria-label="Choose a logo"><span class="tm-av is-team"></span><i aria-hidden="true">+</i></button><input type="file" id="tmLogoFile" accept="image/jpeg,image/png,image/webp" hidden>', title: 'Set up your team', text: 'Choose your team’s name and logo.', main: 'Continue', fine: 'By continuing, you agree to the',
      body: '<label class="tm-l" for="tmTeamName">Team name</label><input class="tm-in" id="tmTeamName" maxlength="60" autocomplete="organization">',
      wire: (w) => { letter(); $('tmTeamName').oninput = letter; $('tmLogo').onclick = () => $('tmLogoFile').click(); $('tmLogoFile').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; w.say(''); try { pic = await window.gfProfile.square(f); $('tmLogo').firstElementChild.innerHTML = '<img src="' + esc(pic) + '" alt="">'; } catch (x) { w.say('That picture couldn’t be read. Try a JPEG or PNG.'); } }; },
      press: async (w) => {
        const name = $('tmTeamName').value.trim(); if (!name) { $('tmTeamName').focus(); return 'Give the team a name.'; }
        if (pic) { const r = await call('/' + m.id + '/logo', { pic }); if (r.status !== 200) return why(r); }
        const r = await call('/' + m.id + '/set', { name }); if (r.status !== 200) return why(r);
        delete m.setup; m.name = name; openFor = ''; open = null; w.close(); await T.load(true); draw();
      } });
  }
  /** The Plans page's Business side, which is in Personal; a free account goes straight to making one. */
  T.business = (free) => { if (free) return T.create({}); if (here()) return go(null, '/plans?for=business'); if (window.gfPlan) window.gfPlan.show('plans', 'business'); };
  T.sure = (title, text, words, fn, bad) => T.window({ title, body: () => '<p>' + text + '</p>', buttons: () => [[words, fn, bad ? 'bad' : 'main'], ['Cancel']] });

  // ── THE PERSON'S LINE, THE SWITCH AND THE TEAM LINE ──
  const badge = (n) => (n ? '<span class="tm-n" aria-label="' + n + ' waiting for you">' + n + '</span>' : '');
  const some = () => !!(T.list && T.list.on && (T.list.teams.length || T.list.make || (T.list.deleted || []).length || here()));
  function draw() {
    const box = document.querySelector('.gf-me'); if (!box) return;
    const m = mine(), on = some(); let sub = $('tmMe'), nav = $('gfTeamNav');
    box.classList.toggle('has-team', on);
    if (on && !sub) { sub = document.createElement('small'); sub.id = 'tmMe'; box.append(sub); const c = document.createElement('span'); c.id = 'tmUpDown'; c.innerHTML = ICON.updown; box.append(c); }
    if (sub) { sub.hidden = !on; $('tmUpDown').hidden = !on; }
    // (Mate first, as in a team with Messages (messages.js) and on the phone: the places don't change order from Personal to a team.)
    if (on) { const g = document.querySelector('.gf-rail .gf-tab[data-agent="gloopy"]'); if (g && g.previousElementSibling) g.parentNode.prepend(g); }
    if (on) {
      const asks = T.list.teams.reduce((a, t) => a + (t.id === here() ? 0 : t.asks || 0), 0), where = m ? m.name + ' · ' + KIND(m) : here() ? 'Your team' : 'Personal';
      sub.innerHTML = '<span>' + esc(where) + '</span>' + badge(asks);
      for (const id of ['gfEmail', 'gfMeAv']) { $(id).setAttribute('aria-haspopup', 'menu'); $(id).setAttribute('aria-label', ($('gfEmail').textContent || '') + ', ' + where + '. Personal and teams'); }
    }
    const show = !!(m && !m.stop && m.kind !== 'standard');
    if (show && !nav) { nav = document.createElement('button'); nav.type = 'button'; nav.id = 'gfTeamNav'; nav.className = 'gf-nav'; $('gfColTools').after(nav); nav.onclick = () => { side(false); T.show('team'); }; }
    if (nav) { nav.hidden = !show; if (show) nav.innerHTML = ICON.team + '<span>Team</span>' + badge(m.asks); }
    gate();
    if (T.pages) T.pages.draw();
    if (window.gfPhoneUI) window.gfPhoneUI.who();
  }
  T.draw = draw;
  // (On a phone a page that opens closes the list by itself: phone-view.js.)
  const side = (on) => window.gfPhoneUI && window.gfPhoneUI.on() ? undefined : window.dispatchEvent(new CustomEvent('gf:side', { detail: on }));
  /** A deleted team comes back, and the page goes to it. */
  T.undo = async (id) => { const r = await call('/' + id + '/undo', {}); return r.status === 200 ? go(r.data.team) : why(r); };
  /** `at`: where to put it instead of the person's line; `done` once something of it opens. */
  T.menu = (at, done) => {
    if (!some()) return false;
    const had = document.querySelector('.tm-menu'); if (had) { had.remove(); return true; }
    const me = window.gfProfile ? window.gfProfile.get() : { name: Au().email() }, l = T.list, box = document.createElement('div'); box.className = 'tm-menu'; box.setAttribute('role', 'menu'); box.setAttribute('aria-label', 'Personal and teams');
    const row = (k, pic, b, s, on, n) => '<button type="button" role="menuitemradio" aria-checked="' + on + '" data-to="' + k + '">' + pic + '<span class="tm-two"><b>' + esc(b) + '</b><small>' + esc(s) + '</small></span>' + badge(n) + (on ? ICON.check : '') + '</button>', act = (k, icon, words) => '<button type="button" role="menuitem" class="is-act" data-to="' + k + '">' + icon + '<span>' + esc(words) + '</span></button>', m = mine();
    box.innerHTML = row('', '<span class="tm-av" aria-hidden="true">' + esc(((here() ? Au().email() : me.name) || '?')[0].toUpperCase()) + '</span>', 'Personal', 'Only you', !here()) + l.teams.map((t) => row(t.id, sign(t), t.name, 'Team · ' + t.people + (t.people === 1 ? ' person' : ' people'), t.id === here(), t.asks)).join('') +
      (l.deleted || []).map((t) => act('undo:' + t.id, ICON.back, 'Bring back ' + t.name + ', until ' + day(t.until))).join('') + (m && !m.stop ? act('profile', ICON.me, 'Your profile in ' + m.name) + act('you', ICON.eye, 'You and this team') : '') + (l.make ? act('create', ICON.plus, 'Create a team') : '') + '<p class="tm-err" role="alert" hidden></p>';
    (at || document.querySelector('.gf-me')).append(box); T.faces(box);
    const items = [...box.querySelectorAll('button')], off = (e) => { if (e && e.type === 'mousedown' && (box.contains(e.target) || (e.target.closest && e.target.closest('#gfEmail,#gfMeAv')))) return; box.remove(); document.removeEventListener('mousedown', off); document.removeEventListener('keydown', key, true); };
    const key = (e) => { if (!box.isConnected) return document.removeEventListener('keydown', key, true); const i = items.indexOf(document.activeElement); if (e.key === 'Escape' || e.key === 'Tab') { e.stopPropagation(); off(); $('gfEmail').focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); } };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', key, true);
    box.onclick = async (e) => {
      e.stopPropagation(); const b = e.target.closest('[data-to]'); if (!b) return; const k = b.dataset.to, bad = (t) => { const x = box.querySelector('.tm-err'); x.textContent = t; x.hidden = !t; };
      if (done && (/^(create|profile|you)$/.test(k) || k === here())) done();
      if (k === 'create') { off(); side(false); return T.business(l.free); }
      if (k === 'profile') { off(); T.profile(); return; }
      if (k === 'you') { off(); side(false); T.show('team-you'); return; }
      if (k === here()) return off();
      items.forEach((x) => { x.disabled = true; });
      if (k.startsWith('undo:')) bad(await T.undo(k.slice(5))); else bad(await go(k ? l.teams.find((t) => t.id === k) : null));
      items.forEach((x) => { x.disabled = false; });
    };
    items.find((x) => x.getAttribute('aria-checked') === 'true')?.focus();
    return true;
  };

  // ── WHAT STANDS BETWEEN A PERSON AND THE PLACE THEY ARE IN ── Out of the team, or teams switched off: said, and Personal is one press away.
  // Others can read their chats there: who, what and what not, and a yes, before anything can be written.
  let open = null, openFor = '';
  const STOP = { gone: ['You’re not in this team any more', 'Your chats there stay with the team. Your Personal place is as you left it.'], off: ['Teams are switched off just now', 'Nothing is lost. Your Personal place is as you left it.'] };
  const personal = ['Go to Personal', () => go(null)];
  function gate() {
    const m = mine(), k = !here() || (m && !m.stop && location.pathname.endsWith('/team/you')) || !T.list || !(Au().isSignedIn && Au().isSignedIn()) ? '' : !T.list.on ? 'off' : !m || m.stop === 'gone' ? 'gone' : m.stop === 'off' ? 'off' : m.stop ? '' : m.setup && m.works ? 'setup' : m.works && !m.agreed && m.askVer ? 'agree' + m.askVer + m.readers.join() : '';
    if (k === openFor && (!k || (open && open.box.isConnected))) return;
    if (open) open.close(); open = null; openFor = k; if (!k) return;
    if (STOP[k]) { open = T.window({ title: STOP[k][0], fixed: true, body: () => '<p>' + STOP[k][1] + '</p>', buttons: () => [[personal[0], personal[1], 'main']] }); return; }
    if (k === 'setup') { open = setup(m); return; }
    const all = m.readBy === 'premium';
    open = T.window({ fixed: true, title: (all ? 'Your team’s admin and Premium seats' : 'Your team’s admin') + ' can view your work and messages in this team',
      body: () => '<ul class="tm-ul"><li>' + esc(names(m.readers)) + ' can view your cloud chats with Coder and Mates and your messages in <b>' + esc(m.name) + '</b>, from now on.</li><li>You can see each time your work is opened, under “You and this team”.</li><li>Your <b>Personal</b> account, passwords and chats on your own computer are never shown to them.</li><li>If you leave, your work here stays with the team.</li></ul>',
      buttons: () => [['I agree', async () => { const r = await call('/' + m.id + '/agree', { ver: m.askVer }); if (r.status !== 200) { await T.load(); return why(r); } m.agreed = true; delete m.askVer; m.readable = r.data.me.ver; openFor = ''; T.load(); window.dispatchEvent(new CustomEvent('gf:plan')); }, 'main'], personal, ['Save a copy or leave', () => { setTimeout(() => T.show('team-you'), 0); }]] });
  }
  T.refused = (d) => { if (!here() || !d || !d.place) return; at = 0; if (d.place === 'gone' || d.place === 'off') { T.list = { ...(T.list || { teams: [] }), on: d.place !== 'off', teams: ((T.list && T.list.teams) || []).filter((t) => t.id !== here()) }; draw(); } else T.load(); };
  T.strip = () => {
    const m = mine(); if (!m || m.stop) return '';
    const own = m.role === 'owner', link = own && !T.phone ? '<button type="button" class="pl-link" data-tm-show="team-billing">Billing</button>' : '';
    const words = m.state === 'past_due' && own ? 'The team’s last payment didn’t go through. Change the card, or the team turns read only.' : !m.works ? (own ? 'This team is read only until it’s paid. Everything is still here.' : 'This team is read only until ' + m.owner + ' pays. Everything is still here.') : '';
    return words ? '<div class="pl-strip" role="status"><span>' + esc(words) + '</span>' + link + '</div>' : '';
  };
  /** Said before a chat on this computer is sent to the cloud (cloud-continue.js): there its words can be read. */
  T.reads = () => { const m = mine(); return m && !m.stop && m.readBy ? ' <b>' + esc(names(m.readers)) + ' can read the cloud chat, these words too.</b>' : ''; };
  T.label = (p) => {
    const m = mine(); if (!m || m.stop || !m.readBy || !m.agreed || (p && (p.where === 'local' || p.private))) return '';
    if (p && !p.teamRead && (p.turn > 0 || p.at)) return '';
    const all = m.readBy === 'premium' && !(p && p.teamRead && p.teamRead !== m.readable);
    return '<button type="button" class="tm-eye" data-tm-show="team-you" data-tip="' + esc(all ? names(m.readers) + ' can read this' : m.owner + ' can read this') + '">' + ICON.eye + '<span>' + (all ? 'Your admin and Premium seats can read this' : 'Your team’s admin can read this') + '</span></button>';
  };
  document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('[data-tm-show]'); if (b) { e.preventDefault(); T.show(b.dataset.tmShow); } });

  // ── ASKING FOR MORE ── The person whose use ran out tells the Owner (once a day at most); the Owner picks for themselves at once.
  T.answer = (a) => (!a ? '' : a.answer === 'wait' ? 'The answer: wait' + (a.until ? ' until ' + day(a.until) : '') + '.' : a.answer ? 'You were given more.' : mine() ? mine().owner + ' was asked on ' + day(a.at) + '.' : '');
  T.more = async () => {
    const m = mine(); if (!m) return;
    if (m.role === 'owner') return T.pages.ranOut(m.uid);
    T.window({ title: 'Ask for more', body: () => '<p>' + esc(m.owner) + ' gets a message that you ran out, and picks: a bigger seat, more once, or waiting until it starts again. Nothing you made is lost, and you can read all of it.</p>' + (T.asked ? '<p class="tm-dim">' + esc(T.answer(T.asked)) + '</p>' : ''),
      buttons: () => [[T.asked && !T.asked.answer ? 'Ask again' : 'Ask ' + m.owner, async (w) => { const r = await call('/' + m.id + '/ask', {}); if (r.status !== 200) return why(r); T.asked = r.data.ask; window.dispatchEvent(new CustomEvent('gf:plan')); w.box.innerHTML = '<h2 id="tmWinT">' + (r.data.sent ? 'Asked' : 'Asked already') + '</h2><p>' + esc(r.data.sent ? m.owner + ' has your message. The answer shows here.' : m.owner + ' was told today, so no second message was sent.') + '</p><div class="tm-btns"><button type="button" class="tm-btn is-main">OK</button></div>'; const b = w.box.querySelector('button'); b.onclick = w.close; b.focus(); return false; }, 'main'], ['Not now']] });
  };

  // ── ONE'S OWN PROFILE IN THE TEAM ──
  T.profile = async () => {
    const m = mine(), P = window.gfProfile; if (!m || !P) return;
    const r = await ask('/profile').catch(() => null), had = (r && r.status === 200 && r.data) || {}, st = { name: had.name || P.get().name, does: had.does || '', file: null, src: '', gone: false };
    T.window({ title: 'Your profile in ' + m.name,
      body: () => '<div class="tm-pic">' + (st.src || (!st.gone && P.get().photoUrl) ? '<span class="tm-av is-big"><img src="' + esc(st.src || P.get().photoUrl) + '" alt=""></span>' : face({ name: st.name }, 'is-big')) + '<div><button type="button" class="tm-btn" id="tmPic">Change picture</button>' + (st.src || (!st.gone && P.get().photoUrl) ? '<button type="button" class="tm-link" id="tmNoPic">Remove</button>' : '') + '<small>A photo or a logo</small></div><input type="file" id="tmFile" accept="image/jpeg,image/png,image/webp" hidden></div><label class="tm-l" for="tmName">Name</label><input class="tm-in" id="tmName" maxlength="40" value="' + esc(st.name) + '"><label class="tm-l" for="tmDoes">What you do <small>(optional)</small></label><input class="tm-in" id="tmDoes" maxlength="60" value="' + esc(st.does) + '"><p class="tm-dim">Your team sees this. Your Personal profile stays the same.</p>',
      wire: (w) => { $('tmPic').onclick = () => $('tmFile').click(); $('tmName').oninput = (e) => { st.name = e.target.value; }; $('tmDoes').oninput = (e) => { st.does = e.target.value; }; if ($('tmNoPic')) $('tmNoPic').onclick = () => { st.file = null; st.src = ''; st.gone = true; w.draw(); }; $('tmFile').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { st.file = f; st.gone = false; st.src = String(rd.result); w.draw(); }; rd.readAsDataURL(f); }; },
      buttons: () => [['Save', async () => {
        if (st.file) { const x = await P.setPhoto(st.file); if (!x.ok) return x.error; } else if (st.gone && P.get().photoUrl) { const x = await P.removePhoto(); if (!x.ok) return x.error; }
        const x = await ask('/profile', { method: 'POST', body: JSON.stringify({ name: st.name.trim(), does: st.does.trim() }) }); if (!x || x.status !== 200) return why(x || { status: 0 });
        await P.load(true); T.load(); if (T.pages) T.pages.fresh();
      }, 'main'], ['Cancel']] });
  };

  // ── PAGES WITHOUT A TEAM: making one, and an invite ──
  const page = (key, html, wire) => {
    const wrap = document.createElement('div'); wrap.className = 'cd-sure tm-wrap'; const box = document.createElement('div'); box.className = 'cd-sure-box tm-page tm-narrow'; wrap.append(box); let live = true;
    const p = { on: () => live && box.isConnected, close: () => { live = false; wrap.remove(); }, draw() { const f = document.activeElement, k = f && box.contains(f) ? f.id : '', a = k && f.selectionStart; box.innerHTML = html(); wire(box, p); if (k && $(k)) { $(k).focus(); try { $(k).setSelectionRange(a, a); } catch (e) { /* has none */ } } } };
    T.mount(wrap, key, () => { live = false; wrap.remove(); }); p.draw(); return p;
  };
  const say = (h, p, b) => '<div class="tm-say"><h1>' + esc(h) + '</h1><p>' + esc(p) + '</p>' + (b ? '<div class="tm-btns">' + b + '</div>' : '') + '</div>', btn = (id, words, main, off) => '<button type="button" class="tm-btn' + (main ? ' is-main' : '') + '" id="' + id + '"' + (off ? ' disabled' : '') + '>' + esc(words) + '</button>';
  T.emails = (t) => [...new Set(String(t || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
  T.leave = (url) => { if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(url || '')) return 'That page could not be opened.'; if (D) window.open(url, '_blank', 'noopener'); else location.assign(url); return ''; };
  const F = { every: 'month', go: false };
  T.create = (o = {}) => { if (o.every) F.every = o.every; F.go = o.go === true; T.show('team-new'); };
  function newPage() {
    const q = new URLSearchParams(location.search), st = { busy: false, err: '', wait: q.get('paid') === '1' ? 'back' : '', until: Date.now() + 90000, team: null };
    if (q.has('paid')) try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* stays */ }
    const L = () => T.list, before = new Set(((L() && L().teams) || []).map((t) => t.id));
    const done = async (team) => { keepLinks(team); st.team = team; p.draw(); const bad = await go(team); if (bad) { st.err = bad; p.draw(); } };
    async function look() {
      if (!p.on() || !st.wait || st.team) return;
      await T.load(true); const t = T.made || (L() && L().teams.find((x) => x.role === 'owner' && (!before.has(x.id) || (st.wait === 'back' && Date.now() > st.until - 80000)))); T.made = null;
      if (t) return done(t);
      if (Date.now() < st.until) setTimeout(look, 3000); else { st.wait = 'late'; p.draw(); }
    }
    const p = page('team-new', () => {
      const P = L() && L().prices, m = F.every;
      if (st.team) return say('You’re in', st.err || 'Opening ' + st.team.name + '…', st.err ? btn('tmTry', 'Open it', true) : '');
      if (st.wait === 'late') return say('No payment yet', 'If you paid, it can take a few minutes to show here. If you closed the payment page, nothing was charged and no team was made.', btn('tmLook', 'Look again', true) + btn('tmForm', 'Back'));
      if (st.wait) return say(st.wait === 'back' ? 'Checking your payment…' : 'Finish paying in your browser', st.wait === 'back' ? 'This takes a few seconds.' : 'The payment page is open in your browser. Your team opens here by itself when the payment is in.', st.wait === 'back' ? '' : btn('tmForm', 'Back'));
      if (!L()) return say('Create a team', T.err || 'Loading…', T.err ? btn('tmAgain', 'Try again') : '');
      if (!L().make && L().teams.length) return say('Create a team', 'You’re already in a team. Leave it first, or use another email address.');
      if (!L().make || !P) return say('Create a team', 'Teams can’t be made here just now.');
      const one = P.seats.find((x) => !x.premium), big = P.seats.find((x) => x.premium), way = (e, h, s, c) => '<button type="button" class="tm-pick" aria-pressed="' + (m === e) + '" data-every="' + e + '"><span><b>' + h + '</b><small>' + s + '</small></span><b>' + c + '</b></button>';
      return '<h1>Create a team</h1><p class="tm-sub">One place for your company. Your Personal chats stay yours.</p><form id="tmNew">' +
        (L().free ? '<p class="tm-dim">Your team is free.</p>' : way('month', 'Monthly', 'Your Premium seat and one Standard seat', esc(P.start.month)) + way('year', 'Yearly', 'Save ' + P.save + '%', esc(P.start.year)) +
        '<p class="tm-dim">More people: ' + esc(one.price[m]) + ' for a Standard seat, ' + esc(big.price[m]) + ' for a Premium seat, added to the bill when they join. Plus tax where it applies. Renews every ' + m + ' until you cancel.</p>') +
        (D && !Au().canTeam ? '<p class="tm-err" role="alert">Update Go Farther to use teams on this computer.</p>' : '') + (st.err ? '<p class="tm-err" role="alert">' + esc(st.err) + '</p>' : '') + '<div class="tm-btns"><button type="submit" class="tm-btn is-main"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'One moment…' : L().free ? 'Create the team' : 'Continue to payment') + '</button></div></form>';
    }, (box) => {
      const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
      on('tmTry', () => done(st.team)); on('tmLook', () => { st.wait = 'back'; st.until = Date.now() + 60000; p.draw(); look(); }); on('tmForm', () => { st.wait = ''; p.draw(); }); on('tmAgain', () => T.load().then(() => p.on() && p.draw()));
      box.querySelectorAll('[data-every]').forEach((b) => { b.onclick = () => { F.every = b.dataset.every; p.draw(); }; });
      if ($('tmNew')) $('tmNew').onsubmit = (e) => { e.preventDefault(); pay(); };
    });
    // (Its name and logo are asked for once it is paid for: setup().)
    async function pay() {
      if (st.busy) return; st.busy = true; st.err = ''; p.draw(); const r = await call('', { every: F.every, app: !!D }); st.busy = false;
      if (r.status === 200 && r.data.made) return done(r.data.made);
      if (r.status === 200) { st.err = T.leave(r.data.url); if (!st.err && D) { st.wait = 'browser'; st.until = Date.now() + 30 * 60000; setTimeout(look, 3000); } } else st.err = why(r);
      p.draw();
    }
    const begin = () => { if (F.go && T.list && T.list.make && T.list.prices && !st.wait) { F.go = false; pay(); } };
    // (Teams switched off: this page is not one of the app's. Home, as /team goes.)
    const none = () => { if (!p.on() || !T.list || T.list.on) return false; if (window.CoderPage) window.CoderPage.close(true); else p.close(); if (location.pathname !== '/') history.replaceState(null, '', '/'); return true; };
    if (st.wait) look(); if (!none()) { if (T.list) begin(); else T.load().then(() => none() || (p.on() && (p.draw(), begin()))); }
  }
  // THE FIRST INVITES THAT COULD NOT BE EMAILED: their links, shown once when the new team opens, as with any other invite.
  const LINKS = 'gf_team_links';
  const keepLinks = (t) => { const l = (t.sent || []).filter((x) => !x.emailed); if (l.length) try { sessionStorage.setItem(LINKS, JSON.stringify({ id: t.id, l })); } catch (e) { /* they can be sent again from People */ } };
  function showLinks() { let x = null; try { x = JSON.parse(sessionStorage.getItem(LINKS) || 'null'); } catch (e) { x = null; } if (!x || x.id !== here() || !T.pages) return; sessionStorage.removeItem(LINKS); T.pages.sent(x.l); }
  // AN INVITE'S LINK is /team-invite#<team>.<secret>: the part after # never reaches a server by itself. Kept in this tab over the sign-in.
  const INV = 'gf_team_invite', LINK = /^#([0-9a-f]{12})\.([\w-]{32})$/;
  if (location.pathname === '/team-invite') { const m = LINK.exec(location.hash); if (m) try { sessionStorage.setItem(INV, m[1] + '.' + m[2]); history.replaceState(null, '', '/team-invite'); } catch (e) { /* read from the address below */ } }
  const invite = () => { let t = ''; try { t = sessionStorage.getItem(INV) || ''; } catch (e) { /* none */ } const m = LINK.exec('#' + t) || LINK.exec(location.hash); return m ? { team: m[1], secret: m[2] } : null; };
  /** This page was opened from an invite. */
  T.invited = () => location.pathname === '/team-invite' && !!invite();
  function invitePage() {
    const i = invite(), st = { d: null, err: '', busy: false, in: null }, enter = async (t) => { st.in = { ...t, name: t.name || (st.d && st.d.team.name) || 'your team' }; st.err = await go(t); };
    const forget = () => { try { sessionStorage.removeItem(INV); } catch (e) { /* gone with the tab */ } };
    const p = page('team-invite', () => {
      if (!i) return say('This invite doesn’t work', 'Open the whole link from the invite, or ask for a new one.');
      if (st.in) return say('You’re in', st.err || 'Opening ' + st.in.name + '…', st.err ? btn('tmOpen', 'Open it', true) : '');
      if (!st.d) return st.err ? say('This invite can’t be used', st.err, st.again ? btn('tmAgain', 'Try again') : '') : say('Your invite', 'One moment…');
      return say('Your invite', 'One moment…');
    }, () => {
      if ($('tmOpen')) $('tmOpen').onclick = async () => { await enter(st.in); p.draw(); };
      if ($('tmAgain')) $('tmAgain').onclick = look; 
    });
    /** Asked once: what others there can see is said here, and Join is the yes to it. Nothing is shared before. */
    const join = () => { const t = st.d.team, all = t.premiumSees; T.screen({ sign: sign(t, 'is-one'), title: 'Join ' + t.name, text: (all ? 'Your team’s admin and people on Premium seats' : 'Your team’s admin') + ' can view your work and messages in this team.', main: 'Join', fine: 'By joining, you agree to the', gone: () => { forget(); location.href = '/'; },
      press: async (w) => { const r = await call('/join', { ...i, agree: all ? 'premium' : 'admin' }); if (r.status !== 200) return why(r); forget(); w.close(); await enter(r.data.team); p.draw(); return ''; } }); };
    async function look() { st.err = ''; p.draw(); const r = await call('/invite', i); if (r.status === 200) { st.d = r.data; if (p.on()) join(); } else { st.err = why(r); st.again = !r.status || r.status >= 500; if (r.data && r.data.why === 'inside') { forget(); await T.load(); const t = T.list && T.list.teams.find((x) => x.id === i.team); if (t) await enter(t); } } if (p.on()) p.draw(); }
    if (i) look();
  }
  T.show = (key) => {
    if (!T.mount) return false;
    if (key === 'team-new') { newPage(); return true; }
    if (key === 'team-invite') { invitePage(); return true; }
    return !!(T.pages && T.pages.show(key));
  };
  // (Signed in with an invite waiting, wherever the sign-in came back to.)
  T.start = () => { if (invite() && location.pathname !== '/team-invite') setTimeout(() => T.show('team-invite'), 0); };
})();
