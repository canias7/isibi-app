// SEVERAL GLOOPYS (2026-12-24): how Gloopy's place looks when its account has a computer of its own (the server answers
// `screen: true`; until then coder.js draws it as before and nothing here runs). coder.js makes one of these for its Gloopy view
// and asks it for: the sidebar (search and +, Schedule, Plugins, the first Gloopy, the others as contacts), the chat's bar, a new
// Gloopy's first messages, the OK bubble, the line that says where it runs, and the "New Gloopy" and Schedule screens.
// A LOCAL GLOOPY (one that runs on the person's computer) is offered only when the desktop app's side gives
// window.gfLocalGloopys (gloopy-here.js): { list() → entries as the server's, with where: 'local'; create({ name, job, look, person })
// → { id } or { error }; edit(id, { name, job, look }) and remove(id) → { ok } or { error } }. Its chat opens here as the cloud's do.
(function () {
  const svg = (d, s, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', plus: '<path d="M12 5v14M5 12h14"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L20 3.5M16.5 7l3 3"/>', disk: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>', down: '<path d="M6 9.5l6 6 6-6"/>', 
    plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', shield: '<path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6z"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18z"/>', local: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.500l4 4"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
    share: '<path d="M12 15V3.5M7.5 7.5L12 3l4.5 4.5M6 11H5v10h14V11h-1"/>', trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l.8 13.5h9.4l.8-13.5M10 10.5v6M14 10.5v6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5 12 13l8.5-5.5"/>', cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  };
  const ic = (n, s) => svg(I[n], s || 18);
  const SHAPES = (window.gloopyCritters || ['drip']).map((k) => [k, k === 'ufo' ? 'UFO' : k[0].toUpperCase() + k.slice(1)]);
  const TINTS = (window.gloopyTints || ['black']).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), tintOf = (g) => (window.gloopyTint ? window.gloopyTint(g && g.look) : 'black');
  const MAIN = 'gloopy-main';
  const LOCAL = () => (window.gfLocalGloopys && typeof window.gfLocalGloopys.create === 'function' ? window.gfLocalGloopys : null);
  // (MATES ARE IN THE CLOUD, 2026-12-28: one can be made and work on this computer only while the desktop app's switch for it is on. Without it LOCAL() only
  // reads and deletes the ones made before, and nothing offers a place to choose.)
  const MAY = () => { const L = LOCAL(); return L && L.may && L.may() ? L : null; };

  const OFF = 'Mate isn’t switched on yet';

  // ── A WINDOW OVER THE PAGE: its title and close; Escape, Tab kept inside, focus given back. Coder's Schedule page (coder-schedule.js) uses it too. ──
  // (It is New skill's window, mate-skills.css: what is in it goes in `mks-form`, its buttons in `mks-end`, and on a phone it comes from the bottom.
  // `is-ask`: the small one of "Are you sure", without the X. 2026-12-31.)
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function dialog(title, inner, cls) {
    const from = document.activeElement, fromId = from && from.id, veil = document.createElement('div'), sure = /\bis-ask\b/.test(cls || ''), U = window.MateSkills.ui;
    veil.className = 'gls-veil' + (sure ? '' : ' mks-veil is-new'); veil.innerHTML = '<form class="gls-dlg ' + (sure ? '' : 'mks-box ') + (cls || '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" novalidate>' + (sure ? '<div class="gls-dh"><b>' + esc(title) + '</b></div>' : U.head(title)) + inner + '</form>';
    const box = veil.firstChild, x = box.querySelector('[data-x]');
    const close = () => { document.removeEventListener('keydown', key, true); if (rest) rest(); veil.remove(); if (window.gfMateVoice) window.gfMateVoice.hush(); const b = from && from.isConnected ? from : fromId && document.getElementById(fromId); if (b && b.focus) b.focus(); };
    const key = (e) => {
      if ([...document.querySelectorAll('.gls-veil')].pop() !== veil || document.querySelector('.gls-veil ~ .cd-sure')) return; // (a question of Coder's own over it has the keys)
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return box.classList.contains('is-kept') && box.parentNode.querySelector(':is(textarea, input, .gls-dlg).is-typed') ? undefined : close(); } // (`is-kept`: what was typed is not lost to a key; a choice in a list alone, such as whose task it is, is nothing typed.)
      if (e.key !== 'Tab') return;
      const f = [...box.querySelectorAll('button,input,select,textarea')].filter((x) => !x.disabled && x.getClientRects().length && !(x.type === 'radio' && !x.checked)), a = document.activeElement;
      if (!f.length) return;
      if (!box.contains(a) || (e.shiftKey ? a === f[0] : a === f[f.length - 1])) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    };
    document.addEventListener('keydown', key, true);
    veil.onmousedown = (e) => { if (e.target === veil && !box.querySelector('.is-typed')) close(); };
    box.addEventListener('input', (e) => e.target.classList.add('is-typed'));
    veil.addEventListener('pointerdown', (e) => { if (!e.isTrusted) veil.onmousedown(e); }); // (pulled down on a phone, phone-motion.js: as a press beside it)
    if (x) { x.classList.add('gls-x'); x.onclick = close; }
    document.body.append(veil); const rest = sure ? null : U.above(veil, true);
    const err = (t) => { const p = box.querySelector('.gls-err'); if (p) { p.textContent = t || ''; p.hidden = !t; } };
    return { box, close, err };
  }
  /** A yes or no first: true, or false. */
  // (The same window as Coder's own, askSure: mate-skills.css, "ARE YOU SURE". No X, as there: Cancel, Escape and a press outside close it. 2026-12-31.)
  // (`safe`: a yes deletes nothing for good, so it is black.)
  const ask = (title, text, yes, safe) => new Promise((done) => {
    const d = dialog(title, '<p class="gls-p">' + esc(text) + '</p><div class="gls-row"><button type="button" class="gls-pill" data-no>Cancel</button><button type="submit" class="gls-pill ' + (safe ? 'is-main' : 'is-bad') + '">' + esc(yes) + '</button></div>', 'is-ask');
    const veil = d.box.parentNode, o = new MutationObserver(() => { if (!veil.isConnected) { o.disconnect(); done(said); } }); let said = false;
    o.observe(document.body, { childList: true });
    d.box.querySelector('[data-no]').onclick = d.close; d.box.onsubmit = (e) => { e.preventDefault(); said = true; d.close(); };
    d.box.querySelector('[data-no]').focus();
  });
  window.gfDialog = { dialog, ask };

  window.makeGloopys = function (X) {
    const { S, call, esc } = X;
    const shapeOf = (g) => (g && g.look && SHAPES.some((c) => c[0] === g.look.shape) ? g.look.shape : 'drip');
    /** How it is drawn: its critter in the colour picked for it (gloopy.js), black until one is. */
    const faceOf = (g) => shapeOf(g) + ' ' + tintOf(g);
    const fig = (h, shape) => '<span class="gls-g" aria-hidden="true">' + (typeof window.gloopyHTML === 'function' ? window.gloopyHTML(h, shape) : '') + '</span>';
    const nameOf = (g) => { const n = (g && (g.name || g.title)) || 'Mate'; return n === 'Gloopy' && g.id === 'gloopy-main' ? 'Mate' : n; }; // (its first name, until 2026-12-24)
    /** The open one; while its chat is being read, as the list knows it. */
    const cur = () => S.project || list().find((x) => x.id === S.opening) || null;
    const nowName = () => nameOf(cur());
    const list = () => S.gloopys || [];
    // WHERE AN EMPTY MATE STARTS (2026-12-25): picked under the box of its empty screen. The account's first Mate always is in the cloud, so
    // Local there opens one like it on this computer, made once and quiet (no first words). Nothing is moved or deleted: until the other of
    // the two has something said in it, only the picked one is listed. Kept for each account: { id: the one here, at: 'local' | 'cloud' }.
    const PAIR = () => 'gf_mate_starts_' + ((window.Auth && window.Auth.userId && window.Auth.userId()) || '');
    const pair = () => (MAY() ? pairKept() : null), pairKept = () => { try { const v = JSON.parse(localStorage.getItem(PAIR()) || 'null'); return v && LOCAL() && list().some((g) => g.id === v.id && isLocal(g)) ? v : null; } catch (e) { return null; } };
    const pairPut = (v) => { try { localStorage.setItem(PAIR(), JSON.stringify(v)); } catch (e) { /* for this visit */ } };
    const unpicked = (g) => { const v = pair(); return !!v && g.id === (v.at === 'local' ? MAIN : v.id) && !g.last && g.status !== 'running' && !g.asking; };
    const front = (id) => { const v = pair(), g = v && id === MAIN && list().find((x) => x.id === MAIN); return g && unpicked(g) ? v.id : id; };
    // THE STARTING MATE (2026-12-26): every account has one from the start (MAIN, and the one here like it). It is listed, and opened, only
    // once something was said in it or it was given a name or a job; until then a person has no Mates, and the screen says how to make one.
    // (A first message that still waits for a computer has no turn yet: seen in the open chat, or asked for as the page opens.)
    const said = (g) => S.glSaid === g.id || !!(S.project && S.project.id === g.id && ((S.queue || []).length || (S.events || []).length) && (S.glSaid = g.id));
    const untouched = (g) => (g.id === MAIN || g.id === (pairKept() || {}).id) && !g.last && !(g.turn > 0) && !g.waiting && !g.pending && !g.asking && g.status !== 'running' && nameOf(g) === 'Mate' && !(g.job || '').trim() && !said(g);
    /** The person's own Mates: what the list, a group and a schedule offer. */
    const mine = () => list().filter((g) => !unpicked(g) && !untouched(g));
    const listed = () => list().filter((g) => (!unpicked(g) && !untouched(g)) || (S.project && S.project.id === g.id && !(MG && MG.cur())));
    /** The latest chat, a Mate's or a group's ('' for none): where Mates opens. */
    const latest = (own) => ([...mine(), ...(MG && !own ? MG.rows('') : [])].sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0] || {}).id || '';
    const land = () => { const id = latest(); if (id) return openOne(id); if (window.CoderPage && window.CoderPage.cur) window.CoderPage.close(); if (MG) MG.close(); shutSide(); return none(); };
    const isLocal = (g) => !!g && (g.where === 'local' || g.here === true);
    const say = (r, f) => (r && r.data && r.data.error) || (r && r.error) || f;

    // ── TIMES ──
    const hm = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const dayDiff = (d) => { const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(d); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 864e5); };
    /** A contact's time: now, 9:02, Yest., Mon, Dec 3. */
    const short = (at) => { const t = Number(at); if (!t) return ''; const d = new Date(t), n = dayDiff(d); return Date.now() - t < 60e3 ? 'now' : n <= 0 ? hm(d).replace(/\s?[AP]M$/i, '') : n === 1 ? 'Yest.' : n < 7 ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
    const long = (at) => { const d = new Date(Number(at)), n = dayDiff(d); return (n === 0 ? 'Today ' : n === 1 ? 'Yesterday ' : n === -1 ? 'Tomorrow ' : n > 0 && n < 7 ? d.toLocaleDateString([], { weekday: 'long' }) + ' ' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ') + hm(d); };
    /** The small time over the first message, and after an hour's silence. */
    let lastAt = 0;
    const timeLine = (e, i, from) => { if (i === from) lastAt = 0; const t = Number(e && e.at); if (!t) return ''; const show = !e.hello && e.type !== 'hello' && (e.type === 'user' || !lastAt) && t - lastAt > 36e5; lastAt = Math.max(lastAt, t); return show ? '<time class="gls-time" datetime="' + new Date(t).toISOString() + '">' + esc(long(t)) + '</time>' : ''; };

    // ── THE SIDEBAR ──
    // (Its card waits after its turn too: the row then read the step's own words, a command with this computer's paths. 2026-12-28.)
    const cardWaits = (g) => { const at = S.project && S.project.id === g.id, w = at ? S.project : g; return X.waits(w) && w.waiting !== 'question' && !(at && X.question && X.question(['question'])); };
    const lineOf = (g) => (g.asking || cardWaits(g) || (S.project && S.project.id === g.id && X.asks && X.asks()) ? 'Needs your OK' : S.project && S.project.id === g.id && S.running ? 'Working on it…' : g.status === 'running' ? 'Working on it…' : S.project && S.project.id === g.id && X.question && X.question(['question']) ? 'Has a question for you' : /^(?:Run a command|(?:Create|Edit|Change|Write) [^:]{1,30}): /.test(g.last || '') ? 'Working on it…' : g.last || (g.job ? g.job.split('\n')[0] : 'Say hello'));
    /** MORE, as Coder's sidebar has it (2026-12-28): the Vault and Storage, in a small menu under it. */
    const MORE = [['vault', 'key', 'Vault'], ['storage', 'disk', 'Storage']];
    function moreMenu() {
      const b = document.getElementById('glsMore'); if (shutMenu) { const was = shutMenu.id === 'more'; shutMenu(); if (was) return; } if (!b) return;
      const m = document.createElement('div'); m.className = 'gf-rowmenu gf-moremenu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'More');
      m.innerHTML = MORE.map(([k, i, n]) => '<button type="button" role="menuitem" data-gls-more="' + k + '">' + ic(i, 19) + '<span>' + n + '</span></button>').join('');
      b.parentNode.append(m); b.setAttribute('aria-expanded', 'true'); b.classList.add('is-open');
      const close = held(m, 'more', () => { const x = document.getElementById('glsMore'); if (x && !m.isConnected) x.classList.remove('is-open'); return x; }); m.firstChild.focus();
      m.onclick = (e) => { const x = e.target.closest('[data-gls-more]'); if (!x) return; close(); ({ vault, storage })[x.dataset.glsMore](); };
    }
    const vault = () => { shutSide(); window.MateMore.vault({ call, vault: X.vault, here: () => !!(S.project && S.project.here), base: () => '/projects/' + encodeURIComponent(S.project ? S.project.id : MAIN) }); };
    const storage = () => { shutSide(); window.MateMore.storage({ call, page: (x) => X.openPage(x.id, MAIN, x.name), versions: X.pageVersions, link: X.pageLink, cloud: () => !S.glOff, local: () => (LOCAL() && LOCAL().files && list().some(isLocal) ? LOCAL() : null), chat: (id) => { if (window.CoderPage.cur) window.CoderPage.close(); openOne(id); }, mate: (id) => { const g = list().find((x) => x.id === id); return g ? { name: nameOf(g), html: fig(24, faceOf(g)) } : null; } }); };
    const plus = (b) => (MG && !S.glOff ? MG.plus(() => form(), b) : form());
    function side(sd) {
      if (!sd || !sd.tools || !sd.tools.isConnected) return;
      // (+ is at the top right of the side menu, over the places' tabs; a phone has its own there: phone-view.js.)
      const right = document.getElementById('gfTopRight');
      if (right && !right.querySelector('#glsNew')) { right.innerHTML = '<button type="button" class="gf-rb" id="glsNew" aria-label="New Mate or group" aria-haspopup="menu" aria-expanded="false" data-tip="New Mate or group">' + ic('plus', 22) + '</button>'; right.firstChild.onclick = (e) => plus(e.currentTarget); }
      if (!sd.tools.querySelector('#glsSched')) {
        sd.tools._gfHtml = null; sd.recents._gfHtml = null; sd.recents._gls = null;
        sd.tools.innerHTML = '<div class="gls-nv"><button type="button" id="glsSched">' + ic('clock', 20) + 'Schedule</button><button type="button" id="glsPlug">' + ic('plug', 20) + 'Plugins</button><button type="button" id="glsPerm">' + ic('shield', 20) + 'Permissions</button><div class="gf-more-wrap"><button type="button" class="gf-more-nav" id="glsMore" aria-haspopup="menu" aria-expanded="false">' + ic('more', 20) + 'More<span class="gf-more-chev">' + ic('down', 16) + '</span></button></div></div>';
        sd.tools.querySelector('#glsMore').onclick = () => moreMenu();
        sd.tools.querySelector('#glsSched').onclick = () => schedule();
        sd.tools.querySelector('#glsPlug').onclick = () => X.plugins();
        sd.tools.querySelector('#glsPerm').onclick = () => permissions();
      }
      if (X.mark) X.mark();
      people(sd);
    }
    // ── ON A PHONE (2026-12-25, phone-view.js) ── the whole screen is this list, all the Mates and the groups in it, as a messages app has
    // them: the figure, the name, the time, the last words or "Working on it…", and a dot for what came since it was last looked at.
    const PHU = () => (window.gfPhoneUI && window.gfPhoneUI.on() ? window.gfPhoneUI : null);
    const SEEN = 'gf_mate_seen';
    const seenAll = () => { try { const v = JSON.parse(localStorage.getItem(SEEN) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
    const seenPut = (v) => { try { localStorage.setItem(SEEN, JSON.stringify(v)); } catch (e) { /* none */ } };
    const onNow = (own) => (MG && MG.cur() ? MG.cur() : own); // (a group over the Mate's chat is the one looked at)
    // (By the later of this clock and the chat's own time: with a slow clock here, what was just read stayed new. 2026-12-26.)
    const timeOf = (id) => Math.max(0, ...[...((MG && window.gfMateGroups && window.gfMateGroups.list()) || []), ...list(), S.project].filter((g) => g && g.id === id).map((g) => Number(g.at) || 0));
    const seenNow = (id) => { if (id) seenPut({ ...(seenAll() || {}), [id]: Math.max(Date.now(), timeOf(id)) }); };
    /** Looked at until now: the chat being left, or the one on screen as the page goes. */
    window.addEventListener('gf:list', (e) => { if (!S.root || S.root.hidden || !S.many) return; seenNow(onNow(S.project && S.project.id)); if (e.detail) { refresh(); X.drawSide(); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && X.shown && X.shown()) seenNow(onNow(X.shown())); });
    window.addEventListener('gf:mate-groups', () => X.drawSide());
    /** Its line in the list, whether it is new, and whether it waits for a yes. */
    const lineAt = (g, shown, seen) => {
      const busy = g.group ? g.working : g.status === 'running' || (S.project && S.project.id === g.id && S.running), asks = g.group ? g.needs : g.asking || (S.project && S.project.id === g.id && (X.waits(S.project) || (X.asks && X.asks())));
      if (asks) return [g.group ? g.needs + ' needs your OK' : 'Needs your OK', true, true];
      if (busy) return [g.group ? g.working + ' is working on it…' : 'Working on it…', false];
      return [g.last || (g.group ? (g.members || []).map(nameOf).join(', ') : (g.job || '').split('\n')[0] || 'Say hello'), !!g.last && g.id !== shown && !/^You: /.test(g.last) && (Number(g.at) || 0) > (Number(seen[g.id]) || 0)];
    };
    // (How many OTHER chats have something new, in the back button of the one that shows. 2026-12-26.)
    const others = () => { const G = PHU() && PHU().groups(), open = onNow(S.project && S.project.id), seen = seenAll(); return [...(G && G.list ? G.list() : []), ...listed()].filter((g) => g.id !== open && lineAt(g, open, seen || Object.fromEntries([[g.id, g.at]]))[1]).length; };
    const backBits = () => { const n = PHU() ? others() : 0; return ['Back' + (n ? ', ' + n + (n === 1 ? ' other chat has' : ' other chats have') + ' something new' : ''), window.gfPhoneUI ? window.gfPhoneUI.pill(n) : '']; };
    const back = () => { const [say, inner] = backBits(); return ' aria-label="' + say + '">' + inner; };
    const mark = () => { const [say, inner] = backBits(); if (S.root) S.root.querySelectorAll('.ph-bk').forEach((b) => { if (b.getAttribute('aria-label') !== say) { b.setAttribute('aria-label', say); b.innerHTML = inner; } }); };
    function phPeople(sd, U) {
      const q = String(S.glQ || '').trim().toLowerCase(), G = U.groups(), every = [...(G && G.list ? G.list() : []), ...listed()];
      const shown = onNow(X.shown ? X.shown() : ''); let seen = seenAll();
      if (!seen && every.length) { seen = {}; for (const g of every) seen[g.id] = Number(g.at) || 0; seenPut(seen); } // (this phone's first look: nothing is new)
      const line = (g) => lineAt(g, shown, seen || {}); mark();
      // (The main Mate is its figure beside the search, so it is a row only when it is what was searched for.)
      const main = every.find((g) => g.id === MAIN), all = every.filter((g) => q || g !== main), m = document.getElementById('glsMain');
      if (m) { const l = main && line(main), say = l && l[1] ? (l[2] ? ': ' + l[0] : ', new') : ''; m.hidden = !main; if (main) { const h = fig(38, faceOf(main)) + (say ? '<i class="ph-new"></i>' : ''); if (m._h !== h) { m.innerHTML = h; m._h = h; } m.setAttribute('aria-label', nameOf(main) + say); } }
      const rows = all.filter((g) => !q || [nameOf(g), g.last, g.job, ...(g.members || []).map(nameOf)].some((t) => String(t || '').toLowerCase().includes(q))).sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
      const html = rows.map((g) => {
        const [text, fresh, asks] = line(g), m = g.members || [];
        return '<button type="button" class="gls-bot ph-row" data-gl="' + esc(g.id) + '"' + (g.group ? ' data-group' : '') + '><span class="ph-av">' + (g.group ? U.pair(33, faceOf(m[0]), faceOf(m[1])) : fig(32, faceOf(g))) + '</span><span class="ph-tx"><span class="ph-l"><b>' + esc(nameOf(g)) + '</b><small>' + esc(short(g.at)) + '</small></span>' +
          '<span class="ph-m' + (asks ? ' is-new' : '') + '"><span>' + esc(text) + '</span>' + (fresh ? '<i class="ph-new" role="img" aria-label="New"></i>' : '') + '</span></span></button>';
      }).join('') || '<p class="gls-none' + (!q && S.phase === 'loading' ? ' phs' : '') + '" role="status">' + (q ? 'Nothing found.' : S.phase === 'error' || S.phase === 'off' ? esc(S.error || 'Mate is not switched on yet.') + (S.phase === 'error' ? '<br><button type="button" class="gls-pill" id="phRetry">Try again</button>' : '') : S.phase === 'loading' ? 'Loading your Mates…' : main ? 'Press + to make another Mate.' : 'No Mates yet. Press + to make your first one.') + '</p>';
      if (sd.recents._gls === html && sd.recents._gfHtml === null) return;
      const at = document.activeElement, had = sd.recents.contains(at) && at.dataset ? at.dataset.gl : '';
      sd.recents.innerHTML = html; sd.recents._gls = html; sd.recents._gfHtml = null;
      const again = sd.recents.querySelector('#phRetry'); if (again) again.onclick = () => X.load();
      sd.recents.querySelectorAll('[data-gl]').forEach((b) => {
        const id = b.dataset.gl, grp = b.hasAttribute('data-group');
        b.onclick = () => { seenNow(id); if (grp) U.groups().open(id); else openOne(id); };
        b.oncontextmenu = (e) => { e.preventDefault(); const g = list().find((x) => x.id === id); if (g) menu(g); }; // (held: phone-view.js)
        if (had === id) b.focus({ preventScroll: true });
      });
    }
    /** A Mate held in the list: Edit and Delete. */
    function menu(g) {
      const U = PHU(); if (!U || !g) return;
      const own = { ...g, name: nameOf(g) };
      U.sheet([{ icon: 'pen', name: 'Edit', note: 'Name, icon and job', go: () => form(own) },
        { icon: 'bin', name: g.id === MAIN ? 'Clear chat' : 'Delete', bad: true, go: async () => { const bad = await removeOne(own); if (bad) (await form(own)).err(bad); } }], nameOf(g));
    }
    /** The search over them, on a phone only (made once, so typing never loses its place). */
    function phFind(sd, U) {
      let f = document.getElementById('glsFind'); if (!U) { if (f) f.remove(); return; }
      if (f) return;
      f = document.createElement('div'); f.id = 'glsFind'; f.className = 'gls-sr'; f.innerHTML = '<button type="button" class="ph-main" id="glsMain" data-gl="' + MAIN + '"></button><label>' + ic('find', 20) + '<input id="glsQ" type="search" placeholder="Search" aria-label="Search your Mates" autocomplete="off" spellcheck="false" value="' + esc(S.glQ || '') + '"></label>'; sd.recents.before(f);
      const m = f.querySelector('.ph-main'); m.onclick = () => { seenNow(MAIN); openOne(front(MAIN)); }; m.oncontextmenu = (e) => { e.preventDefault(); const g = list().find((x) => x.id === MAIN); if (g) menu(g); };
      const q = f.querySelector('input');
      q.oninput = () => { S.glQ = q.value; people(sd); };
      q.onkeydown = (e) => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; S.glQ = ''; people(sd); } else if (e.key === 'Enter' || e.key === 'ArrowDown') { const b = sd.recents.querySelector('[data-gl]'); if (b) { e.preventDefault(); if (e.key === 'Enter') b.click(); else b.focus(); } } };
    }
    function people(sd) {
      const U = PHU(); phFind(sd, U); if (U) return phPeople(sd, U); S.glQ = '';
      const q = String(S.glQ || '').trim().toLowerCase(), cur = window.CoderPage && window.CoderPage.row() ? '' : MG && MG.cur() ? MG.cur() : S.project && S.phase === 'chat' ? S.project.id : S.opening || '';
      const fits = (g) => !q || [nameOf(g), g.last, g.job].some((t) => String(t || '').toLowerCase().includes(q));
      const all = listed(), rest = [...all.filter(fits), ...(MG && !S.glOff ? MG.rows(q) : [])].sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
      const on = (g) => (g.id === cur ? ' aria-current="true"' : '');
      const html = rest.map((g) => (g.group ? MG.row(g) : '<div class="gls-one"><button type="button" class="gls-bot" data-gl="' + esc(g.id) + '"' + on(g) + '>' + fig(24, faceOf(g)) + '<span class="gls-who"><span><b>' + esc(nameOf(g)) + '</b><small>' + esc(short(g.at)) + '</small></span>' + (lineOf(g) === 'Say hello' ? '' : '<em' + (lineOf(g) === 'Needs your OK' ? ' class="is-ok"' : '') + '>' + esc(lineOf(g)) + '</em>') + '</span></button><button type="button" class="gls-ib gls-more" data-more="' + esc(g.id) + '" aria-label="Options for ' + esc(nameOf(g)) + '" aria-haspopup="menu">' + svg(I.more, 18, 2.8) + '</button></div>')).join('') +
        (!rest.length ? '<p class="gls-sr-only">No Mates yet.</p>' : '');
      if (sd.recents._gls === html && sd.recents._gfHtml === null) return;
      const at = sd.recents.contains(document.activeElement) ? document.activeElement.dataset || {} : {}, had = at.gl || at.more || '', key = at.more ? 'more' : 'gl';
      sd.recents.innerHTML = html; sd.recents._gls = html; sd.recents._gfHtml = null;
      sd.recents.querySelectorAll('[data-gl]').forEach((b) => {
        if (MG && MG.is(b.dataset.gl)) { b.onclick = () => openOne(b.dataset.gl); b.oncontextmenu = (e) => { e.preventDefault(); MG.open(b.dataset.gl); }; return; }
        const own = () => list().find((x) => x.id === b.dataset.gl), more = b.parentNode.querySelector('.gls-more');
        // (A finger held on it opens its menu, as the button does; the lift after it opens nothing.)
        let hold = 0, held = false, from = null;
        const drop = () => { clearTimeout(hold); hold = 0; };
        const menu = () => { drop(); if (held) return; held = true; const g = own(); if (g) options(g, more); };
        b.onpointerdown = (e) => { drop(); held = false; from = e.pointerType === 'touch' ? [e.clientX, e.clientY] : null; if (from) hold = setTimeout(menu, 500); };
        b.onpointermove = (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) drop(); };
        b.onpointerup = b.onpointercancel = drop;
        b.onclick = () => { if (held) { held = false; return; } openOne(b.dataset.gl); };
        b.oncontextmenu = (e) => { e.preventDefault(); if (from) return menu(); const g = own(); if (g) form(g); };
        more.onclick = () => { const g = own(); if (g) options(g, more); };
      });
      if (had) { const b = [...sd.recents.querySelectorAll('[data-' + key + ']')].find((x) => x.dataset[key] === had); if (b) b.focus({ preventScroll: true }); }
    }
    /** One Mate's menu: Edit and Delete, at its "⋯". */
    let shutMenu = null;
    function options(g, at) {
      const again = shutMenu && shutMenu.id === g.id; if (shutMenu) shutMenu(); if (again) return;
      const m = document.createElement('div'); m.className = 'gls-menu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', nameOf(g));
      m.innerHTML = '<button type="button" role="menuitem" data-do="edit">' + ic('pen', 16) + 'Edit</button><button type="button" role="menuitem" data-do="delete" class="is-bad">' + ic('bin', 16) + (g.id === MAIN ? 'Clear chat' : 'Delete') + '</button>';
      document.body.append(m); at.setAttribute('aria-expanded', 'true');
      const r = at.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
      m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px'; m.style.top = (r.bottom + 4 + h > innerHeight - 8 ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
      const close = held(m, g.id, () => [...document.querySelectorAll('.gls-more')].find((x) => x.dataset.more === g.id)), items = [...m.children];
      items[0].onclick = () => { close(true); form(g); };
      items[1].onclick = async () => { close(true); const bad = await removeOne(g); if (bad) (await form(g)).err(bad); };
      items[0].focus({ preventScroll: true });
    }
    /** An open menu's keys and what closes it. `btn()`: the button it came from, found again after a redraw; `veil`: what lies over the page behind it. → close(back) */
    function held(m, id, btn, veil) {
      const items = [...m.children], out = (e) => { const b = btn(); if (veil) return; if (!m.contains(e.target) && !(b && b.contains(e.target))) close(); }, away = () => close();
      const key = (e) => {
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return close(true); }
        const i = items.indexOf(document.activeElement), to = { ArrowDown: (i + 1) % items.length, ArrowUp: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
        if (to !== undefined) { e.preventDefault(); items[to].focus(); }
      };
      const close = (back) => { shutMenu = null; (veil || m).remove(); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', away); const b = btn(); if (b) { b.setAttribute('aria-expanded', 'false'); if (back) b.focus(); } };
      close.id = id; shutMenu = close;
      document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true); window.addEventListener('resize', away);
      return close;
    }
    const shutSide = () => { if (S.phStay) return; try { window.dispatchEvent(new CustomEvent('gf:side', { detail: false })); } catch (e) { /* none */ } };
    function openOne(id) {
      if (MG && MG.is(id)) return MG.open(id);
      if (MG) { const was = MG.cur(); MG.close(); if (was && S.project && S.project.id === id && !S.opening) { shutSide(); try { sessionStorage.setItem('gf_gloopy_last', id); } catch (e) { /* none */ } if (window.CoderPage && window.CoderPage.cur) window.CoderPage.close(); return X.look(id); } }
      shutSide();
      try { sessionStorage.setItem('gf_gloopy_last', id); } catch (e) { /* none */ }
      return X.open(id);
    }

    // ── THE LIST, kept fresh: when a turn ends, and now and then while it shows ──
    const taken = async (l) => { const L = LOCAL(), here = L && typeof L.list === 'function' ? await Promise.resolve().then(() => L.list()).catch(() => null) : null; S.gloopys = [...l.filter((g) => g && g.id), ...(Array.isArray(here) ? here : []).map((g) => ({ ...g, where: 'local' }))]; window.dispatchEvent(new CustomEvent('gf:mates', { detail: S.gloopys.filter((g) => g.where !== 'local') })); };
    /** (`stay`: another chat is about to open.) */
    async function refresh(stay) {
      // (The cloud's could not be read, or there are none for this account: the ones on this computer are still told apart.)
      const [r] = await Promise.all([S.glCloud === false ? null : call('/gloopy/chats'), MG && MG.load()]), got = r && r.status === 200 && r.data && Array.isArray(r.data.chats);
      if (!got && !LOCAL()) return false;
      await taken(got ? r.data.chats : list().filter((g) => !isLocal(g))); X.drawSide();
      // (The app told of this computer's only now: the one picked opens, unless something is typed already.)
      const to = home() && S.project.id === MAIN && !String(S.draft || '').trim() ? front(MAIN) : MAIN; if (to !== MAIN && !moving) openOne(to);
      else if (!stay && S.phase === 'chat' && !S.project && !S.opening && !(MG && MG.cur()) && latest() && !(PHU() && PHU().listOpen())) openOne(S.openFailed && list().some((x) => x.id === S.openFailed) ? S.openFailed : latest()); // (the first one, made somewhere else; one that could not be opened: that one again, not the newest. Never from a phone's list, which closed by itself: 2026-12-30.)
      return !!got;
    }
    let timer = 0, beat = 0, wasRunning = false, linked = false;
    async function load(d) {
      await taken(Array.isArray(d.chats) && d.chats.length ? d.chats : d.gloopy ? [d.gloopy] : []);
      if (!timer) timer = setInterval(() => { if (!document.hidden && S.many && S.root && S.root.getClientRects().length && (++beat % 4 === 0 || list().some((g) => g.status === 'running' && !(S.project && S.project.id === g.id)))) refresh(); }, 5000); // (Every 20 seconds; every 5 while another one works.)
      let last = ''; try { last = sessionStorage.getItem('gf_gloopy_last') || ''; } catch (e) { /* none */ }
      // (A notification's: /gloopy?chat=<id> opens that one, once. 2026-12-25.)
      const want = /^\/gloopy\/?$/.test(location.pathname) ? new URLSearchParams(location.search).get('chat') || '' : '';
      if (want) { last = want; try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* none */ } }
      // (A group was open, or is the latest chat: it shows over a Mate's chat, once that is drawn; a phone on its list stays there.)
      if (MG) { const p = MG.load().then(() => X.drawSide()); if (!last) { await p; const l = latest(); if (MG.is(l)) last = l; } if (MG.is(last)) { const g = last; p.then(() => setTimeout(() => { if (MG.rows('').some((x) => x.id === g) && !(PHU() && PHU().listOpen())) MG.open(g); }, 0)); } }
      // (Nothing kept open, or what was is gone: the latest one. Under a group whose Mates are all deleted, the starting one.)
      if (!want && !latest() && list().some((g) => g.id === MAIN)) { const q = await call('/projects/' + MAIN), v = (q && q.data) || {}; if ((v.queue || []).length || (v.events || []).length) S.glSaid = MAIN; }
      return want && list().some((g) => g.id === want) ? want : mine().some((g) => g.id === last) ? last : latest(true) || (MG && (MG.is(last) || latest()) ? front(MAIN) : '');
    }
    /** No Gloopy yet (this account has none in the cloud): the page offers the first one. */
    const none = () => { Object.assign(S, { phase: 'chat', project: null, opening: '', events: [], queue: [], error: '', running: false }); X.draw(); X.drawSide(); };

    // ── NOT SWITCHED ON YET (`S.glOff`; the server answers `paused`): the same screens, to look at. Nothing is asked of the server and
    // nothing is made up; what would need Gloopy says so beside what was pressed, and what was typed stays. ──
    function off() {
      if (window.CoderPage && window.CoderPage.cur) window.CoderPage.close();
      S.gloopys = [{ id: MAIN, name: 'Mate', look: { shape: 'drip', color: 'yellow' } }];
      Object.assign(S, { glOff: true, many: true, screenOK: true, glCloud: true, cards: [], logins: [], phase: 'chat', project: { id: MAIN, kind: 'gloopy', name: 'Mate', title: 'Mate', turn: 0 }, opening: '', events: [], queue: [], error: '', running: false });
      X.draw(); X.drawSide();
    }
    /** Says it beside what was pressed (the box's own button when a key was). */
    let tipT = 0;
    const tipOff = () => { const o = document.querySelector('.gls-tip'); if (o) o.remove(); };
    document.addEventListener('pointerdown', tipOff, true); document.addEventListener('keydown', tipOff, true); // (gone at the next thing done)
    function offSay(el) {
      const a = document.activeElement, vis = (e) => e && e.getClientRects().length, one = (s) => [...document.querySelectorAll('#gfGloopyApp ' + s)].find(vis);
      const at = el || (a && a.closest && a.closest('button') && vis(a) ? a : one('.cd-main-send') || one('#cdVoiceMode') || one('#cdForm')), f = at && at.closest('#cdForm'); tipOff();
      const t = document.createElement('span'); t.className = 'gls-tip'; t.setAttribute('role', 'status'); t.textContent = OFF; document.body.append(t);
      const r = at ? at.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: innerHeight / 2, bottom: innerHeight / 2 }, w = t.offsetWidth, h = t.offsetHeight, top = f ? f.getBoundingClientRect().top : r.top;
      t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; t.style.top = (top - h - 8 < 62 ? r.bottom + 8 : top - h - 8) + 'px';
      clearTimeout(tipT); tipT = setTimeout(tipOff, 3500);
    }
    /** What a request gets then, unsent: null lets it through (reading the account's own settings and plugins). `own`: Gloopy's; else Coder's part of the page, on Gloopy's Plugins page. */
    function refuse(own, path, init) {
      const p = String(path || ''), change = !!init && (!!init.raw || (!!init.method && init.method !== 'GET'));
      const no = { status: 503, data: { error: OFF + '.', paused: true } };
      if (!own) return (change && /^\/(plugins|owner-skills|mate-skills|connectors|tool-choices|gh-auto\/(review|autofix-repo))(?=[/?]|$)/.test(p)) || /^\/github\/(start|disconnect|state)(?=[/?]|$)/.test(p) ? no : null;
      return change || /^\/(gloopy|projects)(?=[/?]|$)/.test(p) ? no : null;
    }

    // ── THE CHAT'S BAR ──
    /** Its voice chat is on, in this chat. */
    const talking = () => { const v = X.voice && X.voice(); return !!(v && v.on() && S.project && v.id() === S.project.id); };
    /** ITS COMPUTER, ON OR OFF (2026-12-26), on a computer and on a phone: a laptop, white on black while this Mate uses it (or you do), crossed out
     *  while it doesn't. Pressed, it shows its screen and hides it. None where a Mate has no computer to show. */
    function laptop(p) {
      if (!S.screenOK || isLocal(p)) return PHU() ? '<span class="gls-nopc"></span>' : '';
      const on = X.pcOn(), say = esc(nowName()) + '’s computer: ' + (on ? 'on' : 'off');
      return '<button type="button" class="gf-rb gls-pc' + (on ? ' is-on' : '') + '" id="cdPc" aria-label="' + say + '" data-tip="' + say + '" aria-pressed="' + X.scrOn() + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5.500" width="14" height="10" rx="1.800"/><path d="M2.500 18.800h19"/>' + (on ? '' : '<path class="gls-cross" d="M4 3l16 18.500"/><path d="M4 3l16 18.500"/>') + '</svg></button>';
    }
    function state() {
      if (S.glOff) return '';
      if (talking()) return X.voice().word();
      if (S.running || (S.sending && S.project && S.sendingFor === S.project.id)) return X.asks && X.asks() ? 'Waiting for you' : 'Working on it…';
      // (Its questions wait too: with one open it said Ready. 2026-12-28.)
      if (S.project && (X.waits(S.project) || (X.question && X.question()))) return 'Waiting for you';
      if (S.project && X.doing(S.project.pending)) return 'Working on it…';
      return (S.queue || []).length ? 'Waiting for its computer' : 'Ready';
    }
    function head() {
      const p = cur(), U = PHU();
      if (U && first()) return '<div class="cd-head gls-top is-none">' + U.topBar() + '</div>'; // (nothing to list yet: the list's own bar, over New Mate)
      if (home() || first()) return '<div class="cd-head gls-top"><button type="button" class="gf-rb' + (U ? ' ph-bk" id="cdMenu"' + back() : '" id="cdMenu" aria-label="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9h16M4 15h10"/></svg>') + '</button><button type="button" class="gf-rb" data-gl-plus aria-label="New Mate or group" aria-haspopup="menu">' + ic('plus', 22) + '</button></div>';
      // (Its figure, name and state in a pill that floats over the chat, 2026-12-26; pressed, it opens its settings, on a phone too.)
      const say = '<small role="status">' + (S.project ? state() : '') + '</small>';
      if (U) return '<div class="cd-head gls-head"><button type="button" class="gf-rb ph-bk" id="cdMenu"' + back() + '</button>' + (p ? '<button type="button" class="ph-who gls-chip" data-gl-edit aria-label="' + esc(nowName()) + ': change its name, look or job">' + fig(30, faceOf(p)) + '<span><b>' + esc(nowName()) + '</b>' + say + '</span></button>' + laptop(p) : '') + '</div>';
      return '<div class="cd-head gls-head"><button type="button" class="cd-menu" id="cdMenu" aria-label="Your Mates">☰</button>' +
        (p ? '<div class="gls-chip">' + fig(28, faceOf(p)) + '<span><button type="button" class="gls-me" data-gl-edit data-tip="Name, icon, color and job" aria-label="' + esc(nowName()) + ': change its name, icon, color or job"><b>' + esc(nowName()) + '</b></button>' + say + '</span></div>' : '') + (S.project && !isLocal(p) && window.gfTeam ? window.gfTeam.label(S.project) : '') +
        (p && window.gfUse ? window.gfUse.html('head') : '') + (p ? laptop(p) : '') + '</div>';
    }
    // ── WHERE IT RUNS ── on the empty screen a button with a menu, on a computer; once something is said, the plain label. A phone has none.
    // (The button is there only while Mates can run on this computer too: MAY.)
    const RUN = () => window.gfRunsOn || {};
    let moving = false, whErr = '';
    const picks = () => { const p = S.project, v = pair(); return !!MAY() && home() && !S.glOff && !PHU() && !RUN().phone && (p.id === MAIN || (!!v && p.id === v.id)); };
    const placeOf = (g) => (isLocal(g) ? 'local' : 'cloud'), PNAME = { local: 'Local', cloud: 'Cloud' };
    const pickBtn = () => document.querySelector('#gfGloopyApp .gls-pick');
    const pickHTML = () => { const at = placeOf(cur()); return '<div class="gls-wh is-pick"><button type="button" class="gls-pick" data-gl-where aria-haspopup="menu" aria-expanded="' + !!(shutMenu && shutMenu.id === 'where') + '" aria-label="Runs on: ' + PNAME[at] + '"' + (moving ? ' aria-busy="true"' : '') + '>' + ic(at, 17) + PNAME[at] + '<i aria-hidden="true">▾</i></button>' + (whErr ? '<span role="alert">' + esc(whErr) + '</span>' : '') + '</div>'; };
    function whereMenu(b) {
      const again = shutMenu && shutMenu.id === 'where'; if (shutMenu) shutMenu(); if (again || moving) return;
      const now = placeOf(cur()), no = { local: '', cloud: S.glCloud === false ? 'Not on yet' : '' }, note = { cloud: 'Keeps working with your computer off', local: 'Works on this computer and its files' };
      const m = document.createElement('div'); m.className = 'gls-menu gls-places'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Runs on');
      m.innerHTML = ['cloud', 'local'].map((k) => '<button type="button" role="menuitemradio" data-to="' + k + '" aria-checked="' + (k === now) + '"' + (no[k] ? ' aria-disabled="true"' : '') + '>' + ic(k, 21) + '<span><b>' + PNAME[k] + '</b><small>' + (no[k] || note[k]) + '</small></span>' + (k === now ? svg('<path d="M5 12.500l4.500 4.500L19 7.500"/>', 18, 2) : '') + '</button>').join('');
      document.body.append(m); b.setAttribute('aria-expanded', 'true');
      const r = b.getBoundingClientRect(), h = m.offsetHeight; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px'; m.style.top = (r.bottom + 8 + h > innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px';
      const close = held(m, 'where', pickBtn); m.onclick = (e) => { const x = e.target.closest('button'); if (!x || x.hasAttribute('aria-disabled')) return; close(true); if (x.dataset.to !== placeOf(cur())) pickPlace(x.dataset.to); };
      m.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
    }
    /** The other place, for a Mate nothing was said to yet: the one there like it opens, with what is typed. */
    async function pickPlace(to) {
      const p = S.project; if (moving || !picks()) return;
      const L = MAY(), v = pair(), g = { ...p, ...(list().find((x) => x.id === p.id) || {}) }, o = { name: nameOf(g), job: g.job || '', look: { ...(g.look || {}), shape: shapeOf(g), color: 'pick-' + tintOf(g) } }; if (!L) return;
      const same = (x) => !!x && nameOf(x) === o.name && (x.job || '') === o.job && shapeOf(x) === o.look.shape && tintOf(x) === tintOf(o), other = to === 'cloud' ? MAIN : v && v.id, had = list().find((x) => x.id === other);
      moving = true; whErr = ''; X.draw(); let r = null;
      try {
        if (to === 'cloud') r = same(had) ? {} : await call('/gloopy/chats/' + MAIN, { method: 'POST', body: JSON.stringify(o) });
        else r = had ? (same(had) ? {} : await L.edit(other, o)) : await L.create({ ...o, quiet: true });
      } catch (e) { r = null; }
      moving = false;
      const id = other || (r && r.id);
      if (!r || r.error || (r.status && r.status !== 200) || !id) { whErr = say(r, 'That did not work. Try again.'); return X.draw(); }
      // (Something was said, or another one opened, meanwhile: it stays as it is. The new one waits for the next time.)
      const still = S.project && S.project.id === p.id && home(); pairPut({ id: to === 'cloud' ? v.id : id, at: still ? to : placeOf(g) });
      await refresh(); if (!still || !S.project || S.project.id !== p.id || !home()) return X.drawSide();
      if (RUN().set) RUN().set('gloopy', to);
      const d = S.drafts || (S.drafts = {}); d[id] = { draft: S.draft || '', pics: S.pics || [], comments: [], attach: [], pastes: S.pastes || [] }; Object.assign(S, { draft: '', pics: [], pastes: [] });
      await openOne(id); const b = pickBtn(); if (b) b.focus({ preventScroll: true });
    }
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-gl-where]'); if (b) whereMenu(b); });
    const where = () => { if (picks()) return pickHTML(); whErr = ''; if (shutMenu && shutMenu.id === 'where') shutMenu(); return label(); };
    // (The plain label: on a computer, the website too, in every chat and on the empty screen; only the line saying so while Mate isn't switched on. A phone has none.)
    const label = () => (S.glOff && home() && !LOCAL()) || PHU() || RUN().phone ? (S.glOff ? '<div class="gls-wh"><span class="gls-off">' + OFF + '</span></div>' : '') : '<div class="gls-wh">' + (isLocal(cur()) ? ic('local', 15) + 'Local' : ic('cloud', 15) + 'Cloud') + (S.glOff ? '<span class="gls-off">' + OFF + '</span>' : '') + '</div>';

    // ── ITS FIRST MESSAGES ──
    // THE EMPTY HOME (2026-12-25): a chat with nothing said in it yet, on every width: its figure, one short line, and the box right under
    // it on a computer, at the bottom on a phone. No bar over it: a phone has the menu's round button and + there (and a narrow window).
    // The line is another one each time this opens (hello-lines.js), and the same while it is only drawn again.
    const LINE = window.gfHello.line('mate'); let homeId = '';
    const home = () => !!(S.many && !talking() && S.phase === 'chat' && S.project && !S.opening && !(S.events || []).length && !(S.queue || []).length && !S.running && !S.sending && !(MG && MG.cur()));
    const first = () => S.phase === 'chat' && !S.project && !S.opening && !(MG && MG.cur()) && !latest();
    const newLine = () => { LINE.next(); const e = document.querySelector('#gfGloopyApp .gls-line'); if (e) { e.textContent = LINE.text(); LINE.fit(e); } };
    const fitLine = () => LINE.fit(document.querySelector('#gfGloopyApp .gls-line'));
    window.addEventListener('gf:agent', (e) => { if (e.detail === 'gloopy' && home()) newLine(); }); window.addEventListener('resize', fitLine); window.addEventListener('gf:list', fitLine);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLine);
    // THE LATEST CHAT is opened by the place's icon, pressed again while it shows (from another chat, or a page such as Schedule; 2026-12-26).
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.gf-place[data-place="assistant"][aria-current], .gf-tab.on[data-agent="gloopy"]');
      if (b && S.many && !PHU() && S.phase === 'chat') setTimeout(() => (S.glOff ? openOne(MAIN) : land()), 0);
    }, true);
    const hi = () => '<div class="gls-hi">' + fig(76, faceOf(S.project)) + '<h2>' + esc(nowName()) + '</h2></div>';
    // (A Mate that has been talked to says its chat is loading: the greeting showed until its messages came. 2026-12-26.)
    const loading = () => { const g = !S.project && S.opening ? list().find((x) => x.id === S.opening) : null; return !!S.opening && !S.project && !(g && !g.last && !(g.turn > 0)); };
    const empty = () => loading() ? '<div class="cd-loading-chat" role="status" aria-live="polite"><span class="cd-spin" aria-hidden="true"></span> Loading…</div>' : first() ? '<div class="cd-thread gls-first gls-start"><div class="gls-hi"><div class="gls-trio">' + ['bunny', 'drip', 'robot'].map((k) => fig(PHU() ? 66 : 74, k)).join('') + '</div><h1>Create your first Mate</h1><p>Give it a name and a job.<br>Then just talk to it.</p><button type="button" class="gls-pill is-main" data-gl-new>' + ic('plus', 20) + 'New Mate</button></div></div>' : '<div class="cd-thread gls-first gls-bare"><div class="gls-hi">' + fig(PHU() ? 74 : 82, faceOf(S.project)) + '<h1 class="gls-line">' + esc(LINE.text()) + '</h1></div></div>';
    /** The setup bubble and the question with its answers (src/gloopy-hello.mjs); no buttons once the person has written. */
    function hello(e, i) {
      const live = !(S.project && S.project.ended) && !S.running && !S.sending && !S.events.slice(i + 1).some((x) => x.type === 'user');
      if (e.kind === 'connect') return '<div class="gf-askc" role="group" aria-label="' + esc(e.title) + '"><div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + ic(e.what === 'calendar' ? 'cal' : 'mail', 20) + '</span><b class="gf-askc-q">' + esc(e.title) + '</b></div><p class="gf-askc-l">' + esc(e.text) + '</p>' + (live ? '<div class="gf-askc-b"><button type="button" class="gf-askc-no cd-card-no cd-start" data-answer="' + esc(e.say) + '">' + esc(e.other) + '</button><button type="button" class="gf-askc-yes cd-card-yes" data-gl-connect>' + esc(e.yes) + '</button></div>' : '') + '</div>';
      return '<div class="cd-ai"><p>' + esc(e.text) + '</p></div>' + (live ? '<div class="gls-picks">' + (e.picks || []).map((t) => '<button type="button" class="cd-start gls-pill" data-answer="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>' : '');
    }
    /** After each drawing: what a click on the new parts does, and the list again once a turn has ended. */
    function drawn(root) {
      // ("0 running tasks" says nothing here: the link is there only when something runs.)
      if (S.many) root.querySelectorAll('.cd-bgline').forEach((b) => { if (/^0 /.test(b.textContent)) b.remove(); });
      root.classList.toggle('gls', !!S.many);
      const h = home(); if (!h) homeId = ''; else if (homeId !== S.project.id) { if (homeId !== '' || LINE.used) newLine(); homeId = S.project.id; LINE.used = true; }
      root.classList.toggle('gls-home', h || (!!S.many && first())); root.classList.toggle('ph-home', !!PHU() && (h || first())); if (window.gfPhoneUI) window.gfPhoneUI.none(!!PHU() && first());
      if (h) fitLine();
      if (!root._gls) {
        root._gls = true;
        root.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-gl-edit],[data-gl-connect],[data-gl-new],[data-gl-plus]'); if (!t || !S.many) return; if (t.hasAttribute('data-gl-plus')) plus(t); else if (t.hasAttribute('data-gl-new')) form(); else if (t.hasAttribute('data-gl-edit')) { if (!S.project) return; const g = list().find((x) => x.id === S.project.id) || S.project; form({ ...g, name: nowName() }); } else X.plugins('connectors'); });
      }
      if (MG) MG.drawn();
      if (SH && S.many && !linked) { linked = true; setTimeout(() => SH.arrived(), 0); }
      if (TM && S.many) TM.wire(root);
      if (wasRunning && !S.running) refresh();
      wasRunning = !!S.running;
    }

    const { dialog, ask } = window.gfDialog; // (a window over the page, and a yes or no: above)

    // GROUP CHATS (mate-groups.js), and replies, reactions and the lines Mates leave (mate-touch.js), 2026-12-25.
    const MG = window.makeMateGroups ? window.makeMateGroups({ S, call, esc, list, mine, nameOf, shapeOf: faceOf, fig, dialog, ask, say, isLocal, MAY, short, long, shutSide, openOne, newMate: () => form(), held, menu: () => shutMenu, land, prose: (t) => X.prose(t), drawSide: () => X.drawSide(), back: () => (PHU() ? back() : '') }) : null;
    const SH = window.makeMateShare ? window.makeMateShare({ S, call, esc, dialog, ask, say, fig, shapeOf: faceOf, nameOf, isLocal, openOne, refresh: () => refresh(true), LOCAL, MAY }) : null;
    const TM = window.makeMateMarks ? window.makeMateMarks({ S, call, esc, draw: () => X.draw(), name: nowName, open: openOne, tell: (t) => X.tell(t) }) : null;

    // ── NEW GLOOPY, and the same window to change or delete one ──
    // (Its settings, 2026-12-26: share, its look and the trash are in one row under its figure; the animals and colours show once its look is
    // pressed. Its voice and language are picked where one talks with it: what was saved stays as it is.)
    // (A long text pasted in is kept whole and said to be too long: a box that stops at its most would lose the end of it.)
    const LONG = 2000, tooLong = (t) => 'That is too long: it can be 2,000 characters, and it has ' + t.length.toLocaleString('en-US') + '.';
    async function form(g) {
      const used = list().map(shapeOf), tint = tintOf(g), shape = g ? shapeOf(g) : (SHAPES.find((c) => c[0] !== 'drip' && !used.includes(c[0])) || SHAPES[1])[0];
      const L = g ? null : MAY(), main = !!g && g.id === MAIN, R = window.gfRunsOn, here = !!(L && (S.glCloud === false || (R && R.now('gloopy') === 'local')));
      const seg = (v, n, i, on) => '<label><input type="radio" name="glsWhere" value="' + v + '"' + (on ? ' checked' : '') + (v === 'cloud' && S.glCloud === false ? ' disabled' : '') + '><span>' + ic(i, 18) + n + '</span></label>';
      const d = dialog(g ? 'Change ' + nameOf(g) : 'New Mate', '<div class="mks-form"><div class="gls-big">' + fig(PHU() ? 92 : 88, shape + ' ' + tint) + '</div>' +
        (g ? '<div class="gls-acts">' + (SH && !S.glOff ? '<button type="button" class="gls-act" data-share aria-label="Share ' + esc(nameOf(g)) + '" data-tip="Share">' + svg(I.share, 21, 1.8) + '</button>' : '') + '<button type="button" class="gls-act is-look" aria-expanded="false" aria-controls="glsLook">Change its look</button>' +
          '<button type="button" class="gls-act is-trash" data-del aria-label="' + (main ? 'Clear this chat' : 'Delete ' + esc(nameOf(g))) + '" data-tip="' + (main ? 'Clear this chat' : 'Delete') + '">' + svg(I.trash, 21, 1.8) + '</button></div>' : '') + '<div id="glsLook"' + (g ? ' hidden' : '') + '>' +
        '<fieldset class="gls-cols"><legend class="gls-sr-only">Icon</legend>' + SHAPES.map((c) => '<label data-tip="' + c[1] + '"><input type="radio" name="glsShape" value="' + c[0] + '" aria-label="' + c[1] + '"' + (c[0] === shape ? ' checked' : '') + '><span>' + fig(PHU() ? 32 : 27, c[0]) + '</span></label>').join('') + '</fieldset>' +
        '<fieldset class="gls-tints"><legend class="gls-sr-only">Color</legend>' + TINTS.map((c) => '<label data-tint="' + c[0] + '" data-tip="' + c[1] + '"><input type="radio" name="glsTint" value="' + c[0] + '" aria-label="' + c[1] + '"' + (c[0] === tint ? ' checked' : '') + '><span></span></label>').join('') + '</fieldset></div>' +
        '<label class="gls-l" for="glsName">Name</label><input id="glsName" class="gls-in" type="text" maxlength="40" autocomplete="off" placeholder="Inbox" value="' + esc(g ? nameOf(g) : '') + '">' +
        '<label class="gls-l" for="glsJob">Its job</label><textarea id="glsJob" class="gls-in" rows="1" placeholder="Read my email every morning and tell me what matters.">' + esc((g && g.job) || '') + '</textarea>' +
        // (The choice is the one kept by runs-on.js; none while Mates are only in the cloud.)
        (L ? '<fieldset class="gls-seg"><legend class="gls-l">Runs on</legend><div>' + seg('cloud', 'Cloud', 'cloud', !here) + seg('local', 'Local', 'pc', here) + '</div></fieldset>' : '') +
        '</div><p class="gls-err" role="alert" hidden></p><div class="mks-end"><button type="submit" class="mks-b is-k">' + (g ? 'Save' : 'Create') + '</button></div>');
      const $ = (s) => d.box.querySelector(s), name = $('#glsName'), go = $('[type="submit"]');
      const look = $('.is-look'); if (look) look.onclick = () => { const l = $('#glsLook'), on = l.hidden; l.hidden = !on; look.setAttribute('aria-expanded', String(on)); if (on) $('[name="glsShape"]:checked').focus({ preventScroll: true }); };
      const val = (n) => $('[name="' + n + '"]:checked').value, job = $('#glsJob');
      d.box.querySelectorAll('[name="glsShape"], [name="glsTint"]').forEach((r) => { r.onchange = () => { $('.gls-big').innerHTML = fig(PHU() ? 92 : 88, val('glsShape') + ' ' + val('glsTint')); }; });
      // (The job's box is as tall as its words, up to a point.)
      const grow = () => { job.style.height = 'auto'; job.style.height = Math.min(job.scrollHeight + 2, 190) + 'px'; }; job.addEventListener('input', grow); grow();
      if (L && R) d.box.querySelectorAll('[name="glsWhere"]').forEach((r) => { r.onchange = () => R.set('gloopy', r.value); });
      // (On a phone the keyboard waits until a box is tapped: it would lie over the critters.)
      if (PHU()) (g ? $('.gls-x') : $('[name="glsShape"]:checked')).focus({ preventScroll: true }); else { name.focus(); if (g) name.select(); }
      let busy = false;
      d.box.onsubmit = async (e) => {
        e.preventDefault(); if (busy) return;
        const o = { name: name.value.trim(), job: $('#glsJob').value.trim(), look: { shape: val('glsShape'), color: 'pick-' + val('glsTint') } };
        if (!o.name) { d.err('Give it a name.'); return name.focus(); }
        if (o.job.length > LONG) { d.err(tooLong(o.job)); return $('#glsJob').focus(); }
        const local = g ? isLocal(g) : !!$('[name="glsWhere"][value="local"]:checked');
        busy = true; go.disabled = true; d.err('');
        const P = window.gfProfile, who = P && P.get ? String(P.get().name || '').split(' ')[0] : '', person = who ? who[0].toUpperCase() + who.slice(1) : '';
        const r = local && LOCAL() ? await Promise.resolve().then(() => (g ? LOCAL().edit(g.id, o) : LOCAL().create({ ...o, person }))).catch(() => null)
          : await call('/gloopy/chats' + (g ? '/' + encodeURIComponent(g.id) : ''), { method: 'POST', body: JSON.stringify(g ? o : { ...o, person }) });
        busy = false; go.disabled = false;
        const id = r && (r.id || (r.data && r.data.project && r.data.project.id));
        if (!r || r.error || (r.status && r.status !== 200) || (!g && !id)) return d.err(say(r, 'That did not work. Try again.'));
        d.close();
        if (g) { if (S.project && S.project.id === g.id) Object.assign(S.project, { name: o.name, title: o.name, job: o.job, look: { ...(S.project.look || {}), ...o.look } }); X.draw(); return refresh(); }
        await refresh(true); return openOne(id);
      };
      if ($('[data-share]')) $('[data-share]').onclick = () => { d.close(); SH.share(g); };
      if (g) $('[data-del]').onclick = async () => { const bad = await removeOne(g, d.close); if (bad) d.err(bad); };
      return d;
    }
    /** Asks, then deletes it (the main one: clears its chat). Answers what went wrong, or ''. */
    async function removeOne(g, gone) {
      const main = g.id === MAIN;
      if (!(await ask(main ? 'Clear this chat?' : 'Delete ' + nameOf(g) + '?', main ? 'Your messages with ' + nameOf(g) + ' and what it remembers from them go away for good.' : 'Its messages, what it remembers and its schedules go away for good. Files on the computer stay.', main ? 'Clear' : 'Delete'))) return '';
      const r = isLocal(g) && LOCAL() ? await Promise.resolve().then(() => LOCAL().remove(g.id)).catch(() => null) : await call('/projects/' + encodeURIComponent(g.id), { method: 'DELETE' });
      if (!r || r.error || (r.status && r.status !== 200)) return say(r, 'It could not be deleted. Try again.');
      if (S.glSaid === g.id) S.glSaid = ''; if (S.project && S.project.id === g.id) Object.assign(S, { events: [], queue: [] }); // (its words are gone)
      if (gone) gone(); await refresh(true);
      if (!S.project || S.project.id === g.id) { if (PHU()) PHU().toList(); S.phStay = !!PHU(); try { land(); } finally { S.phStay = false; } }
      return '';
    }

    // ── SCHEDULE (mate-schedule.js): every Mate's tasks on the days they run, and their alerts ──
    const SCH = window.makeMateSchedule ? window.makeMateSchedule({ S, X, MAIN, OFF, call, esc, ic, fig, faceOf, nameOf, list, mine, isLocal, LOCAL, MAY, hm, say, ask, dialog, openOne, refresh, shutSide, PHU }) : null;
    const schedule = () => SCH && SCH.open();
    // ── PERMISSIONS (2026-12-24): what it does for the person first, then its tools, then each plugin's, each Always allow, Ask or Never ──
    const STEP = { allow: 0, ask: 1, deny: 2 }; // (in a team a choice can be stricter than its owner's, never looser: 2026-12-25)
    // (Each one's sign, the second word, isn't drawn on this page now: 2026-12-27.)
    const PERM_CARDS = [
      ['money', 'card', 'Money and bookings', ['buy', 'transfer', 'book', 'delete']],
      ['messages', 'chat', 'Messages and posts', ['post']],
      ['accounts', 'user', 'Your accounts', ['login', 't_codes', 'security', 'close', 'signup', 'account', 'share']],
      ['web', 'globe', 'Web and browser', ['t_upload', 't_download']],
      ['files', 'file', 'Files', ['t_read', 't_write', 't_edit', 't_find']],
      ['schedules', 'clock', 'Schedules', ['t_resched']],
      ['create', 'image', 'Pictures and videos', ['t_image', 't_video']],
      ['coding', 'term', 'Coding', ['t_coder']],
      ['phone', 'phone', 'Your phone', null],
    ];
    const P = window.gfPerm;
    async function permissions() {
      shutSide();
      const wrap = document.createElement('div'), at = '/projects/' + MAIN + '/permissions'; wrap.className = 'gls-page gfp-page';
      const outside = (e) => { if (menu && !(e.target.closest && e.target.closest('.mcx-sel'))) shut(); };
      window.CoderPage.mount(wrap, 'mate-permissions', () => { document.removeEventListener('pointerdown', outside, true); wrap.remove(); }); document.addEventListener('pointerdown', outside, true);
      let d = null, bad = '', menu = null; // (`menu`: the group whose one choice is open)
      // (`x.at`: a plugin's tool, { plugin, tool }; `x.always`: its service asks every time, so it is never on Always allow.)
      const greys = (x) => ['allow', 'ask', 'deny'].filter((m) => (x.always && m === 'allow') || (!x.at && STEP[(d.team || {})[x.key]] > STEP[m]) || (d.team && x.off && /team/.test(x.off)));
      // (What always shows on a row: not set up yet, what a team's admin set, and a tool that asks every time. The rest is its description.)
      const notes = (x) => [!x.at && d.team && d.team[x.key] ? 'Your team’s admin set ' + (d.team[x.key] === 'deny' ? 'Never.' : 'Ask at least.') : '', x.always ? 'It asks every time.' : ''].filter(Boolean).join(' ');
      const row = (x) => '<li>' + P.row({ key: x.key, name: x.label, hint: x.hint, warn: x.off, note: notes(x) }) +
        (!x.at && (d.locked || []).includes(x.key) ? P.locked(x.label, 'allow', 'Always on') : P.pick({ label: x.label, name: x.key, now: x.at ? x.mode : d.permissions[x.key], grey: greys(x), cls: 'gls-perm', attrs: x.at ? 'data-plugin="' + esc(x.at.plugin) + '" data-tool="' + esc(x.at.tool) + '"' : '' })) + '</li>';
      // (WHAT THE PERSON SET EARLIER on a row that is not here any more, or is locked now: it still holds, and one press puts it back. Nobody else has this group. 2026-12-28.)
      const EM = { ask: 'Ask', deny: 'Never', allow: 'Allow' }, before = () => { const l = d.earlier || []; return l.length ? '<section class="gfp-card" data-card-was>' + P.top('Set by you earlier', l.length) + '<ul class="gls-list">' + l.map((x) => '<li><div class="gfp-t"><b>' + esc(x.label) + '</b><small>On ' + EM[x.mode] + ' since you set it</small></div><button type="button" class="gls-pill" data-was="' + esc(x.key) + '" data-to="' + esc(x.back) + '" aria-label="' + esc(x.label + ': set to ' + EM[x.back]) + '">Set to ' + EM[x.back] + '</button></li>').join('') + '</ul></section>' : ''; };
      const group = (k, t, l) => '<section class="gfp-card" data-card="' + esc(k) + '">' + P.top(t, l.length, '<span class="mcx-sel"></span>') + '<ul class="gls-list">' + l.map(row).join('') + '</ul></section>';
      // (Every row by its subject; one no card names goes in Other, so none is lost.)
      // (Which rows there are is the server's word, container/gloopy-permissions.mjs. The Vault's is not here: on Never from before, the Vault's page says so, with the way to allow it.)
      const byCard = () => { const was = new Set((d.earlier || []).map((x) => x.key)), all = [...(d.list || []), ...(d.tools || [])].filter((x) => !was.has(x.key)), left = new Set(all);
        const l = PERM_CARDS.map(([k, , t, keys]) => { const r = (keys ? keys.map((q) => all.find((x) => x.key === q)).filter(Boolean) : all.filter((x) => x.key.startsWith('t_ph') && left.has(x))); r.forEach((x) => left.delete(x)); return r.length ? group(k, t, r) + (k === 'money' ? '<section class="gfp-card" data-limits></section>' : '') : ''; });
        return l.join('') + (left.size ? group('other', 'Other', [...left]) : ''); };
      const plug = (c) => group('plugin:' + c.id, c.name, c.tools.map((t) => ({ ...t, key: 'plugin:' + c.id + ':' + t.name, at: { plugin: c.id, tool: t.name } })));
      const plugs = () => (d.plugins && d.plugins.length ? d.plugins.map(plug).join('') : '<section class="gfp-card">' + P.top('Plugins') + '<p class="gls-sub">No plugins connected yet. <button type="button" class="gls-lnk" data-plugins>Open Plugins</button></p></section>');
      const kept = (g, key) => { if (!g.plugin) return d.permissions[key]; const c = (d.plugins || []).find((x) => x.id === g.plugin), t = c && c.tools.find((x) => x.name === g.tool); return t ? t.mode : ''; };
      // A GROUP'S ONE CHOICE: what its rows are on now, and those of the choices one of them can take.
      const rows = (c) => [...c.querySelectorAll('.gls-perm')], picked = (f) => (f.querySelector('input:checked') || {}).value, takes = (f, v) => [...f.querySelectorAll('input')].find((i) => i.value === v && !i.disabled); // (its own `disabled`: not the one of a row being saved)
      function all(c) {
        const s = c.querySelector('.mcx-sel'), l = rows(c), v = l.map(picked), had = s.contains(document.activeElement);
        s.outerHTML = P.all({ g: c.dataset.card, label: c.querySelector('h2').textContent, now: v.every((x) => x === v[0]) ? v[0] : '', open: menu === c, can: ['allow', 'ask', 'deny'].filter((m) => l.some((f) => takes(f, m))) });
        if (had) c.querySelector('.mcx-sb').focus({ preventScroll: true });
      }
      const shut = () => { const c = menu; menu = null; if (c) all(c); };
      // SAVING, one after the other: rows `l` of the card `c`, already on what was chosen. Not kept: they go back to what they were, and the page says so. (A row changed again meanwhile waits for its last save.)
      let line = Promise.resolve(), n = 0; const last = new Map();
      function keep(c, l, body) {
        const mine = ++n, e = wrap.querySelector('.gls-err'); e.hidden = true; for (const f of l) { last.set(f, mine); f.disabled = true; } all(c);
        const go = async () => {
          const r = await call(at, { method: 'POST', body: JSON.stringify(body) }), ok = r.status === 200 && r.data && r.data.permissions;
          if (ok) d = r.data; else { e.textContent = say(r, 'That did not work. Try again.'); e.hidden = false; }
          for (const f of l) if (last.get(f) === mine) { f.querySelectorAll('input').forEach((x) => { x.checked = kept(f.dataset, x.name) === x.value; }); f.disabled = false; }
          all(c);
        };
        return (line = line.then(go, go));
      }
      wrap.addEventListener('change', async (e) => {
        const f = e.target.closest('.gls-perm'), g = f && f.dataset; if (!f) return;
        await keep(f.closest('.gfp-card'), [f], g.plugin ? { plugin: g.plugin, tool: g.tool, mode: e.target.value } : { set: { [e.target.name]: e.target.value } });
        const c = f.querySelector('input:checked'); if (c && wrap.isConnected && (!document.activeElement || document.activeElement === document.body)) c.focus();
      });
      wrap.addEventListener('click', (e) => {
        const w = e.target.closest('[data-was]'); if (w) { w.disabled = true; line = line.then(async () => { const r = await call(at, { method: 'POST', body: JSON.stringify({ set: { [w.dataset.was]: w.dataset.to } }) }); bad = r.status === 200 && r.data && r.data.permissions ? '' : say(r, 'That did not work. Try again.'); if (!bad) d = r.data; if (wrap.isConnected) { paint(); const h = wrap.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); } }); return; }
        const b = e.target.closest('.mcx-sel button'), c = b && b.closest('.gfp-card'), was = menu; if (!b) return; shut(); if (was) c.querySelector('.mcx-sb').focus({ preventScroll: true });
        if (b.dataset.cx === 'group') { if (was !== c) { menu = c; all(c); P.menuUp(c.querySelector('.mcx-menu')); } return; }
        const v = b.dataset.v, l = v ? rows(c).filter((f) => picked(f) !== v && takes(f, v)) : [], g = l.length && l[0].dataset; if (!l.length) return;
        for (const f of l) takes(f, v).checked = true;
        keep(c, l, g.plugin ? { plugin: g.plugin, tools: l.map((f) => f.dataset.tool), mode: v } : { set: Object.fromEntries(l.map((f) => [takes(f, v).name, v])) });
      });
      wrap.addEventListener('keydown', (e) => { const m = e.target.closest('.mcx-menu'); if (m) P.menuKey(e, m, shut); });
      function paint() {
        wrap.innerHTML = '<div class="gls-ph"><h1>Permissions</h1></div><p class="gls-sub">What your Mates may do on their own.</p><p class="gls-err" role="alert"' + (bad ? '' : ' hidden') + '>' + esc(bad) + '</p>' +
          (d ? '<div class="gfp-grid">' + byCard() + plugs() + before() + '</div><div data-rules></div>' : S.glOff ? '<p class="gls-none">' + OFF + '. Its permissions will be listed here.</p>' : bad ? '' : '<p class="gls-sub" role="status">Loading…</p>');
        wrap.querySelectorAll('.gfp-card[data-card]').forEach(all);
        { const b = wrap.querySelector('[data-plugins]'); if (b) b.onclick = () => X.plugins(); }
        { const l = wrap.querySelector('[data-limits]'); if (l && window.MateShop) window.MateShop.limits(l, { call, at: '/projects/' + MAIN + '/purchases' }); }
        { const r = wrap.querySelector('[data-rules]'); if (r && X.rules) X.rules(r); } // (watching each run, and your own rules: coder.js)
      }
      paint();
      if (S.glOff) return;
      const r = await call(at); if (r.status === 200 && r.data && r.data.permissions) d = r.data; else bad = say(r, 'Your permissions could not be read. Try again.');
      if (wrap.isConnected) paint();
    }
    // ── SETTINGS: FILES (what you sent it and what it made, all your Gloopys') and MEMORY (this one's own, and what all of them know) ──
    const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    async function files(box) {
      if (isLocal(cur()) && LOCAL()) return LOCAL().files(box);
      box.innerHTML = '<div></div><div></div>'; const into = box.firstChild; pages(box.lastChild);
      const at = '/projects/' + MAIN + '/files', put = (l) => {
        into.innerHTML = '<p class="gls-sub">Files you sent your Mates, and files they made for you.</p>' + (!l ? '<p class="gls-sub" role="status">Loading…</p>' : !l.length ? '<p class="gls-none">No files yet.</p>' : '<ul class="gls-list">' + l.map((f) => '<li><div><b>' + esc(f.name) + '</b><small>' + esc(size(Number(f.size) || 0)) + '</small></div><button type="button" class="gls-pill" data-file-get="' + esc(f.id) + '" data-file-name="' + esc(f.name) + '">Download</button><button type="button" class="gls-ib" data-rm="' + esc(f.id) + '" data-name="' + esc(f.name) + '" aria-label="Delete ' + esc(f.name) + '" data-tip="Delete">' + ic('bin', 16) + '</button></li>').join('') + '</ul>') + '<p class="gls-err" role="alert" hidden></p>';
        into.querySelectorAll('[data-file-get]').forEach((b) => { b.onclick = () => X.getFile(b); });
        into.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => { if (await ask('Delete “' + b.dataset.name + '”?', 'It goes away for good.', 'Delete')) set(await call(at, { method: 'POST', body: JSON.stringify({ remove: b.dataset.rm }) })); }; });
      };
      const set = (r) => { if (!into.isConnected) return; if (r.status === 200 && r.data) return put(r.data.files || []); const p = into.querySelector('.gls-err'), w = into.querySelector('[role="status"]'); if (w) w.remove(); p.textContent = say(r, 'That did not work. Try again.'); p.hidden = false; };
      put(null); set(await call(at));
    }
    /** PAGES it made, under the files: open one, or delete it. (Nothing is shown while there are none.) */
    async function pages(into) {
      const at = '/projects/' + MAIN + '/pages', set = (r) => {
        if (!into.isConnected) return;
        if (r.status !== 200 || !r.data) { const p = into.querySelector('.gls-err'); if (p) { p.textContent = say(r, 'That did not work. Try again.'); p.hidden = false; } return; }
        const l = r.data.pages || [];
        into.innerHTML = !l.length ? '' : '<h2 class="gls-h2">Pages</h2><ul class="gls-list">' + l.map((x) => '<li><div><b>' + esc(x.title) + '</b><small>' + esc([long(x.updated || x.at), (() => { const g = list().find((y) => y.id === x.mate); return g ? nameOf(g) : ''; })()].filter(Boolean).join(' · ')) + '</small></div><button type="button" class="gls-pill" data-open="' + esc(x.id) + '">Open</button><button type="button" class="gls-ib" data-rm="' + esc(x.id) + '" data-name="' + esc(x.title) + '" aria-label="Delete ' + esc(x.title) + '" data-tip="Delete">' + ic('bin', 16) + '</button></li>').join('') + '</ul><p class="gls-err" role="alert" hidden></p>';
        into.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => X.openPage(b.dataset.open, MAIN, b.closest('li').querySelector('b').textContent); });
        into.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => { if (await ask('Delete “' + b.dataset.name + '”?', 'The page and its link go away for good.', 'Delete')) set(await call(at, { method: 'POST', body: JSON.stringify({ remove: b.dataset.rm }) })); }; });
      };
      set(await call(at));
    }
    // ── SETTINGS, COMPUTER: how its computer is, and Update, Restart and Reset ──
    const PC = {
      update: ['Update', 'The newest system. Everything on it is kept.', 'Update its computer?', 'It starts again with the newest system. Everything on it is kept.'],
      recover: ['Restart', 'For when it is stuck. Its disk is checked and it starts again.', 'Restart its computer?', 'What it is doing now stops. Its files and sign-ins are kept.'],
      reset: ['Reset', 'A new computer. Its work files and browser sign-ins are kept.', 'Reset its computer?', 'Programs it installed and anything outside its work files go away for good.'],
    };
    const PCIS = { awake: 'On', waking: 'Starting', asleep: 'Asleep. It wakes up when there is something to do.', sleeping: 'Asleep. It wakes up when there is something to do.', held: 'Busy for a moment', away: 'Put away. It comes back with everything on it when you write.', back: 'On its way back. This takes a few minutes.', none: 'Not made yet. It starts with your first message.', offline: 'Off right now. Your messages wait for it.' };
    let pc = null, pcSaid = '', pcAt = 0, pcBusy = false;
    async function computer(into, again) {
      const at = '/projects/' + MAIN + '/computer', here = () => { const n = document.querySelector('.gls-pcs'); return n || into; };
      const row = (b, small, end) => '<div class="cd-gset-row"><span class="cd-gset-what"><b>' + esc(b) + '</b><small>' + esc(small) + '</small></span>' + end + '</div>';
      const paint = () => {
        const el = here(), can = pc && !['none', 'offline'].includes(pc.state);
        el.innerHTML = '<section><h3 class="cd-gset-sl">Its computer</h3><div class="cd-gset-card">' + row('State', pc ? PCIS[pc.state] || 'On' : pcSaid ? '' : 'Loading…', '') +
          (can ? Object.keys(PC).map((k) => row(PC[k][0], k === 'update' && pc.update ? 'A newer system is ready. Everything on it is kept.' : PC[k][1], '<button type="button" class="cd-gset-pill" data-pc="' + k + '"' + (pcBusy ? ' disabled' : '') + '>' + PC[k][0] + '</button>')).join('') : '') + '</div>' + (pcSaid ? '<p class="gls-sub" role="status">' + esc(pcSaid) + '</p>' : '') + '</section>';
        el.querySelectorAll('[data-pc]').forEach((b) => { b.onclick = async () => {
          const k = b.dataset.pc; if (pcBusy || !(await ask(PC[k][2], PC[k][3], PC[k][0], k !== 'reset'))) return;
          pcBusy = true; pcSaid = 'Working on it. This can take a minute.'; paint();
          const r = await call(at, { method: 'POST', body: JSON.stringify({ do: k }) });
          pcBusy = false; pcSaid = r.status === 200 ? 'Done.' : say(r, 'That did not work. Try again in a minute.'); pcAt = Date.now(); computer(here(), true);
        }; });
      };
      // (What became of the last press stays through a redraw of the window for a while: 2026-12-25.)
      if (!again && !pcBusy) { if (Date.now() - pcAt > 15000) pcSaid = ''; pc = null; }
      paint();
      const r = await call(at); if (r.status === 200 && r.data && r.data.computer) pc = r.data.computer; else if (!pcSaid) pcSaid = say(r, 'It could not be read. Try again.');
      if (here().isConnected) paint();
    }
    const bringRow = (into, o) => { if (!SH) return; into.insertAdjacentHTML('beforeend', '<button type="button" class="gls-pill" data-bring>Bring memory from another assistant</button>'); into.lastChild.onclick = () => SH.bring({ ...o, done: () => { if (into.isConnected) memory(into); } }); };
    async function memory(into) {
      if (isLocal(cur()) && LOCAL()) { await LOCAL().memory(into); if (into.isConnected && LOCAL().notes && into.querySelector('form')) bringRow(into, { read: LOCAL().notes, save: LOCAL().notesSave }); return; }
      const id = S.project ? S.project.id : MAIN, at = '/gloopy/chats/' + encodeURIComponent(id), kinds = [S.project && ['memory', 'What ' + nowName() + ' remembers', at + '/memory'], ['notes', 'What all your Mates know about you', '/gloopy/notes']].filter(Boolean);
      into.innerHTML = '<p class="gls-sub" role="status">Loading…</p>';
      const r = await call(at); if (!into.isConnected) return;
      if (r.status !== 200 || !r.data) { into.innerHTML = '<p class="gls-err" role="alert">' + esc(say(r, 'It could not be read. Try again.')) + '</p>'; return; }
      into.innerHTML = kinds.map(([k, label]) => '<form data-kind="' + k + '"><label class="gls-l" for="gls-' + k + '">' + esc(label) + '</label><textarea class="gls-in" id="gls-' + k + '" rows="5" placeholder="Nothing yet.">' + esc(r.data[k] || '') + '</textarea><div class="gls-row"><span role="status"></span><button type="submit" class="gls-pill is-main">Save</button></div></form>').join('');
      // (A memory from another assistant, looked at line by line before it is kept: mate-share.js.)
      bringRow(into, { read: async () => { const x = await call(at); return x.status === 200 && x.data ? String(x.data.notes || '') : null; }, save: async (t) => { const x = await call('/gloopy/notes', { method: 'POST', body: JSON.stringify({ notes: t }) }); return x.status === 200 ? { ok: true } : { error: say(x, '') }; } });
      into.querySelectorAll('form').forEach((f) => { f.onsubmit = async (e) => { e.preventDefault(); e.stopPropagation(); const k = f.dataset.kind, b = f.querySelector('button'), out = f.querySelector('[role="status"]'); b.disabled = true; out.textContent = ''; const x = await call(kinds.find((y) => y[0] === k)[2], { method: 'POST', body: JSON.stringify({ [k]: f.querySelector('textarea').value }) }); b.disabled = false; out.textContent = x.status === 200 ? 'Saved' : say(x, 'It could not be saved. Try again.'); }; });
    }
    /** A step's card as a bubble with two buttons ("Always allow" is in Settings, under Permissions). */
    // WHO SAID IT (2026-12-25), as in Coder's chat: the Mate's own figure left of each of its messages, a card too, none at the line of what it did
    // ("Thinking…" has one while nothing is over it), and the person's picture right of each of theirs (every one since 2026-12-30); on a phone a small name over the first of each turn as well.
    // (What went wrong has one where an answer starts with it, as Coder's. 2026-12-31.)
    const ITS = /^<(?:div|section|form)[^>]* class="(?:[^"]* )?(?:cd-ai|cd-secret|cd-ask|cd-todo|cd-paused|msp|cd-made|cd-filecard|cd-thinkline|gf-askc|tl)[ "]/, DID = /^<div[^>]* class="(?:[^"]* )?(?:tl|cd-thinkline)[ "]/;
    const myName = () => (window.gfHello && window.gfHello.first()) || 'You';
    function sides(out, me) {
      const ph = PHU(), res = [], mark = () => '<div class="cd-aav gls-aav" aria-hidden="true">' + fig(28, faceOf(S.project)) + '</div>'; let who = '';
      for (const h of out) {
        if (!h) continue;
        if (/^<div class="(?:cd-user|mg-q is-you)/.test(h)) {
          if (ph && who !== 'you') res.push('<p class="gls-nm is-you">' + esc(myName()) + '</p>');
          who = 'you'; res.push(h.split(/(?=<div class="cd-user[ "])/).map((x) => (x.startsWith('<div class="cd-user') ? me(x) : x)).join('')); continue;
        }
        if (h.startsWith('<p class="gls-time">Scheduled: ')) who = ''; // (its own time came: a new answer)
        else if (ITS.test(h) || (who !== 'mate' && h.startsWith('<div class="cd-err">'))) { const first = who !== 'mate'; if (ph && first) res.push('<p class="gls-nm">' + esc(nowName()) + '</p>'); who = 'mate'; if (!DID.test(h) || (first && h.includes('cd-thinkline'))) res.push(mark()); }
        res.push(h);
      }
      return res;
    }
    const card = (h, step) => h.replace(/^<div class="cd-secret cd-approve"><div class="cd-secret-icon">[\s\S]*?<\/div><b class="cd-secret-t">[\s\S]*?<\/b>/, () => '<div class="cd-secret cd-approve gls-ok"><small>Needs your OK</small><b class="cd-secret-t">' + esc(step.charAt(0).toUpperCase() + step.slice(1)) + '?</b>')
      .replace(/<button[^>]*data-approve="always"[^>]*>Always allow<\/button>/, '').replace(/(data-approve="deny"[^>]*>)Deny</, '$1Not now<').replace(/(data-approve="once"[^>]*>)Allow once</, '$1Allow<');
    /** The Mate pressed is there, but its chat could not be read. */
    const lost = () => !!S.openFailed && !(MG && MG.cur()) && !S.glOff && !S.opening && list().some((g) => g.id === S.openFailed);
    return { home, first, lost, bare: () => home() || first(), menu, side, load, none, off, offSay, refuse, openOne, card, files, memory, computer, refresh, head, where, hi, sides, empty, hello, timeLine, drawn, marks: TM, groups: MG, form, schedule, permissions, vault, storage, name: nowName, nameOf, ask, fig, shapeOf: faceOf };
  };
})();
