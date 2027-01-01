// THE IPHONE AND ANDROID APPS (2026-12-25; the app itself is coder/mobile). The app shows this page, and this file is what the page
// does with the phone: sign-ins in the browser sheet and back, links, the back button, the status bar's color, a photo from the
// camera, saving and sharing files, and notifications. Nothing here runs anywhere else: `window.gfPhone` is there only in an app
// new enough to have what it needs (1.1 and later; an older one keeps app.js's own link rule).
(function () {
  'use strict';
  const v = /GoFartherApp\/(\d+)\.(\d+)/.exec(navigator.userAgent);
  if (!v || !(+v[1] > 1 || (+v[1] === 1 && +v[2] >= 1)) || window.gfPhone) return;
  const D = document, C = window.Capacitor || {}, P = C.Plugins || {};
  const ANDROID = /Android/.test(navigator.userAgent), PLATFORM = ANDROID ? 'android' : 'ios';
  const run = (plugin, name, arg) => { try { const f = P[plugin] && P[plugin][name]; return f ? Promise.resolve(f.call(P[plugin], arg === undefined ? {} : arg)) : Promise.reject(new Error('not in this app')); } catch (e) { return Promise.reject(e); } };
  const quiet = (p) => p.catch(() => null);
  const listen = (plugin, ev, fn) => { try { if (P[plugin] && P[plugin].addListener) P[plugin].addListener(ev, fn); } catch (e) { /* not in this app */ } };
  const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, x) => { try { if (x) localStorage.setItem(k, x); else localStorage.removeItem(k); } catch (e) { /* none */ } } };
  D.documentElement.classList.add('gf-phone', 'gf-phone-' + PLATFORM);

  let waiting = false; // (a sign-in, or GitHub's page where repositories are picked, is open in the sheet)
  // ── LINKS ── this site's pages stay in the app; everything else, and the Terms and Privacy pages (they have no way back of their
  // own), opens in the browser sheet on top of it.
  const SHEET_PATHS = /^\/(terms|privacy)(\/|$)/;
  const sheet = (url) => quiet(run('Browser', 'open', { url: String(url) }));
  /** Opens an address where it belongs. true: taken care of. */
  function go(href) {
    let u; try { u = new URL(href, location.href); } catch (e) { return false; }
    if (/^(mailto|tel|sms):$/.test(u.protocol)) { location.href = u.href; return true; }
    if (!/^https?:$/.test(u.protocol)) return false;
    if (u.origin === location.origin && !SHEET_PATHS.test(u.pathname)) location.assign(u.href); else { if (u.hostname === 'github.com' && /^\/(apps\/|settings\/installations)/.test(u.pathname)) waiting = true; sheet(u.href); }
    return true;
  }
  D.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (a.hasAttribute('download')) { if (saveLink(a)) e.preventDefault(); return; }
    let u; try { u = new URL(a.getAttribute('href'), location.href); } catch (x) { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    // (A link of this page's own, in this window: the page's own handlers and the browser do it.)
    if (u.origin === location.origin && !SHEET_PATHS.test(u.pathname) && a.target !== '_blank') return;
    if (e.defaultPrevented) return;
    e.preventDefault(); go(u.href);
  }, true);
  // (window.open would leave the app for the phone's browser, where nobody is signed in. An empty window is filled in a moment later.)
  window.open = function (url) {
    if (url) { go(url); return null; }
    return { opener: null, closed: false, close: () => {}, location: { set href(x) { go(x); } } };
  };

  // ── SIGN-INS ── the provider's, GitHub's and a connector's page in the browser sheet; its end comes back as gofarther://…
  function signIn(url) { waiting = true; return sheet(new URL(url, location.href).href); }
  const BACK = ['github', 'connector', 'for', 'pay', 'code', 'state', 'iss', 'why'];
  function cameBack(link) {
    let u; try { u = new URL(String(link || '')); } catch (e) { return false; }
    if (u.protocol !== 'gofarther:') return false;
    // (Android gives the link that opened the app again after each reload, and again when the app, closed by the phone meanwhile, is opened from its
    // recent apps: a sign-in long done was then said not to have finished. Each is used once, so it is remembered past the app's end, by a number
    // made from it: the link itself has a code in it. 2026-12-30.)
    let n = 5381, m = 52711; for (const c of u.href) { n = (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0; m = (Math.imul(m, 31) + c.charCodeAt(0)) >>> 0; }
    const id = n.toString(36) + '.' + m.toString(36);
    try { const l = String(localStorage.getItem('gf_back') || '').split(' '); if (l.includes(id)) return false; localStorage.setItem('gf_back', [...l, id].slice(-20).join(' ').trim()); } catch (e) { /* none */ }
    waiting = false; quiet(run('Browser', 'close'));
    const what = u.hostname || u.pathname.replace(/^\/+/, '').split('/')[0];
    if (what === 'signin') {
      const one = u.searchParams.get('id') || '';
      if (/^[A-Za-z0-9_-]{43}$/.test(one) && !(window.Auth && window.Auth.isSignedIn && window.Auth.isSignedIn())) location.hash = 'gf_oauth=' + one;
      return true;
    }
    if (what === 'back') {
      const q = new URLSearchParams();
      for (const k of BACK) { const x = u.searchParams.get(k); if (x) q.set(k, x); }
      if (q.has('github') || q.has('connector') || q.has('pay')) location.href = '/?' + q.toString();
      else window.dispatchEvent(new CustomEvent('gf:signin-closed')); // (a company's sign-in, or a try-out: team-security.js asks how it went)
      return true;
    }
    return true; // (any other gofarther:// link only opens the app)
  }
  listen('App', 'appUrlOpen', (e) => cameBack(e && e.url));
  quiet(run('App', 'getLaunchUrl')).then((r) => { if (r && r.url) cameBack(r.url); });
  // (The sheet closed by hand: whatever waited for the sign-in looks again. A finished one arrives just before or after this.)
  listen('Browser', 'browserFinished', () => { if (!waiting) return; setTimeout(() => { if (waiting) { waiting = false; window.dispatchEvent(new CustomEvent('gf:signin-closed')); } }, 600); });

  // ── THE BACK BUTTON (Android) ── closes what is open, one thing at a time; then the page before; then the app goes to the background.
  const seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  function back() {
    if (window.gfPhoto && window.gfPhoto.on()) { window.gfPhoto.close(); return 'photo'; } // (a picture, full screen: over whatever it was opened from)
    if (closeAsk() || (window.gfPlus && window.gfPlus.close(true))) return 'sheet';
    const U = window.gfPhoneUI && window.gfPhoneUI.on() ? window.gfPhoneUI : null;
    if (U && U.shut()) return 'panel';
    if (window.gfAskCard && window.gfAskCard.back()) return 'note'; // (an ask card's open note: its two buttons again)
    const x = D.getElementById('cdPhX') || D.getElementById('cdPcMin'); if (seen(x)) { x.click(); return 'live'; }
    const over = [...D.querySelectorAll('[role="menu"], [role="listbox"]:not(.cd-mention), [role="dialog"], [role="alertdialog"], .cd-peek')].filter((e) => seen(e) && !e.closest('.cd-in-page') && !e.matches('.cd-perm, .gf-pt')).pop();
    if (over) {
      const at = over.contains(D.activeElement) ? D.activeElement : over, was = over.getAttribute('class');
      at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      // (One with no Esc of its own: its own ✕, or the button that opened it.)
      if (seen(over) && over.getAttribute('class') === was) { const x = over.querySelector('[aria-label="Close"], [aria-label^="Close "]') || D.querySelector('[aria-expanded="true"][aria-haspopup]'); if (x) x.click(); }
      return 'over';
    }
    // (The sign-in screen: the step before; from its first one the app is left.)
    const S = D.getElementById('gfShell'), L = D.getElementById('lpBack');
    if (S && S.hidden) { if (seen(L)) { L.click(); return 'step'; } quiet(run('App', 'minimizeApp')); return 'away'; }
    // (A cloud chat's Files: the open file, then the list, then the chat.)
    const F = D.getElementById('cfPane');
    if (seen(F)) { const b = [...F.querySelectorAll('[data-cf="back"], [data-cf="shut"]')].filter(seen); (b.find((e) => e.dataset.cf === 'back') || b[0] || F).click(); return 'files'; }
    // (Its Terminal, Preview and Browser: the chat again.)
    for (const [id, s] of [['ctPane', '[data-ct="shut"]'], ['cvPane', '[data-cv="shut"]'], ['cwPane', '[data-cw="shut"]']]) { const e = D.getElementById(id); if (seen(e)) { e.querySelector(s).click(); return 'pane'; } }
    const G = window.CoderPage;
    if (G && G.cur) { if (G.cur.step && G.cur.step()) return 'step'; if (G.cur.set && G.up) G.up(); else if (G.cur.set && G.back) G.back(); else G.close(); return 'page'; }
    // (A chat and the profile lead back to the list; from there the app is left: phone-view.js.)
    if (U && U.back()) return 'list';
    if (!U && location.pathname !== '/' && history.length > 1) { history.back(); return 'history'; }
    quiet(run('App', 'minimizeApp')); return 'away';
  }
  if (ANDROID) listen('App', 'backButton', back);

  // ── THE STATUS BAR ── dark letters on the light look, light ones on the dark (DARK is the plugin's word for a dark background).
  // (A published page follows the phone's own look instead of the app's.)
  const dark = () => { const t = D.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  const bar = () => quiet(run('SystemBars', 'setStyle', { style: dark() ? 'DARK' : 'LIGHT' }));
  new MutationObserver(bar).observe(D.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  bar();

  // ── A SHORT LINE AT THE BOTTOM, with one thing to press at most ── (the one black note, mate-skills.js; a page of Coder's own, opened by itself, has only this. `ok`: it was done.)
  let toastT = 0;
  function toast(text, act, fn, ok) {
    const M = window.MateSkills && window.MateSkills.ui; if (M) return void M.toast(text, !ok, { act, fn, cls: 'gf-ph-toast' });
    const old = D.querySelector('.gf-ph-toast'); if (old) old.remove();
    const t = D.createElement('div'); t.className = 'gf-ph-toast'; t.setAttribute('role', 'status');
    const s = D.createElement('span'); s.textContent = text; t.append(s);
    if (act) { const b = D.createElement('button'); b.type = 'button'; b.textContent = act; b.onclick = () => { t.remove(); fn(); }; t.append(b); }
    D.body.append(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 5000);
  }

  // ── FILES A CHAT MADE ── a page can't save a file in an app. iPhone: the share sheet, which has Save to Files and Save Image.
  // Android: into Downloads, with Share beside it (an Android older than 10: the share sheet).
  const b64 = (text) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
  /** A data: address as { type, data (base64) }, or null. */
  function parts(href) {
    const m = /^data:([^;,]*)((?:;[^;,]*)*),([\s\S]*)$/.exec(String(href)); if (!m) return null;
    try { return { type: m[1] || 'text/plain', data: /;base64$/i.test(m[2]) ? decodeURIComponent(m[3]).replace(/\s+/g, '') : b64(decodeURIComponent(m[3])) }; } catch (e) { return null; }
  }
  // (Its end is kept, for the ending. Phones take at most 255 bytes, and one letter can be four.)
  const cleanName = (n) => { const l = [...String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '')].slice(-120); while (new TextEncoder().encode(l.join('')).length > 240) l.shift(); return l.join('') || 'file'; };
  const FOLDER = 'shared';
  async function share(name, x) {
    const w = await run('Filesystem', 'writeFile', { path: FOLDER + '/' + name, data: x.data, directory: 'CACHE', recursive: true });
    await run('Share', 'share', { title: name, files: [w.uri] }).catch((e) => { if (!/cancel/i.test(String((e && e.message) || e))) throw e; });
  }
  async function saveFile(name, href) {
    const x = parts(href), n = cleanName(name), failed = () => toast('That file could not be saved.');
    if (!x) return failed();
    const again = () => share(n, x).catch(failed);
    if (ANDROID) { try { await run('GoFarther', 'save', { name: n, type: x.type, data: x.data }); toast('Saved to Downloads', 'Share', again, true); return undefined; } catch (e) { /* an older Android: shared instead */ } }
    return again();
  }
  function saveLink(a) {
    const href = a.getAttribute('href') || '';
    if (/^data:/i.test(href)) { saveFile(a.getAttribute('download'), href); return true; }
    let u; try { u = new URL(href, location.href); } catch (e) { return false; }
    if (u.origin !== location.origin) { sheet(u.href); return true; }
    // (A file of this site: read, then saved the same way.)
    fetch(u.href).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('no file')))).then((b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }))
      .then((d) => saveFile(a.getAttribute('download') || u.pathname.split('/').pop(), d)).catch(() => toast('That file could not be saved.'));
    return true;
  }
  // (What was shared before is not needed any more.)
  quiet(run('Filesystem', 'rmdir', { path: FOLDER, directory: 'CACHE', recursive: true }));

  // ── A PHOTO FROM THE CAMERA (Android) ── the iPhone's own menu has Take Photo; Android's file picker has not, so it is asked first.
  let ask = null;
  function closeAsk() { if (!ask) return false; ask.remove(); ask = null; return true; }
  const takesPhotos = (i) => { const a = i.accept.toLowerCase(); return !i.dataset.plus && !i.hasAttribute('capture') && !i.webkitdirectory && (!a || /image\/|\*\/\*/.test(a)); };
  let passing = false;
  if (ANDROID) D.addEventListener('click', (e) => {
    const i = e.target;
    if (passing || !i || i.tagName !== 'INPUT' || i.type !== 'file' || !takesPhotos(i)) return;
    e.preventDefault(); e.stopImmediatePropagation(); closeAsk();
    const id = i.id, now = () => (i.isConnected ? i : (id && D.getElementById(id)) || i);
    const press = (camera) => {
      const x = now(), accept = x.getAttribute('accept'), many = x.multiple;
      closeAsk(); passing = true;
      if (camera) { x.setAttribute('capture', 'environment'); x.setAttribute('accept', 'image/*'); x.multiple = false; }
      try { x.click(); } finally {
        passing = false;
        if (camera) setTimeout(() => { x.removeAttribute('capture'); if (accept === null) x.removeAttribute('accept'); else x.setAttribute('accept', accept); x.multiple = many; }, 500);
      }
    };
    ask = D.createElement('div'); ask.className = 'gf-ph-ask';
    ask.innerHTML = '<div class="gf-ph-askbox" role="dialog" aria-modal="true" aria-label="Attach"><button type="button" data-k="camera">Take photo</button><button type="button" data-k="files">Photos and files</button><button type="button" data-k="no">Cancel</button></div>';
    ask.addEventListener('click', (ev) => { const b = ev.target.closest('[data-k]'); ev.stopPropagation(); if (!b) { if (ev.target === ask) closeAsk(); return; } if (b.dataset.k === 'no') closeAsk(); else press(b.dataset.k === 'camera'); });
    D.body.append(ask);
  }, true);

  // ── NOTIFICATIONS ── off, and not spoken of, until the server has Apple's or Google's key (GET /push says which) and, on Android,
  // this build has its Firebase settings and the phone has Google's services: without either they are never offered.
  const ON = 'gf_phone_push', ASKED = 'gf_phone_asked';
  let api = null, sent = '', built = null, last = null; // (`last`: what is waiting for the phone's token)
  const canBuild = () => (built = built || (ANDROID ? quiet(run('GoFarther', 'info')).then((r) => !!(r && r.push)) : Promise.resolve(!!P.PushNotifications)));
  const ready = async (info) => !!(info && info.native && info.native[PLATFORM] === true) && (await canBuild());
  const allowed = async () => { const r = await quiet(run('PushNotifications', 'checkPermissions')); return (r && r.receive) || 'denied'; };
  /** The phone's token from Apple or Google. */
  const token = () => new Promise((ok, no) => {
    const t = setTimeout(() => { last = null; no(new Error('The phone did not answer. Try again.')); }, 20000);
    last = (x, err) => { clearTimeout(t); last = null; if (x) ok(x); else no(new Error(err || 'This phone could not be added.')); };
    run('PushNotifications', 'register').catch(() => last && last('', 'Notifications can’t be switched on for this phone right now. Everything else works.'));
  });
  async function keep(t) {
    const was = store.get(ON); if (!api || (was === t && sent === t)) return { ok: true };
    const r = await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ native: PLATFORM, token: t, ...(was && was !== t && was !== '1' ? { was } : {}) }) });
    if (r.status !== 200) return { error: (r.data && r.data.error) || 'This phone could not be added.' };
    store.set(ON, t); sent = t; return { ok: true, devices: r.data.devices };
  }
  listen('PushNotifications', 'registration', (e) => { const t = e && e.value; if (!t) return; if (last) last(t); else if (store.get(ON)) keep(t); });
  // (The phone's own words for it are for programmers; a phone without Google's services never gets this far, GoFartherPlugin.java.)
  listen('PushNotifications', 'registrationError', () => { if (last) last('', 'Notifications can’t be switched on for this phone right now. Everything else works.'); });
  // (Tapped: the chat it is about. Only an address of this site, never one that leaves it.)
  listen('PushNotifications', 'pushNotificationActionPerformed', (e) => {
    const u = e && e.notification && e.notification.data && e.notification.data.url;
    if (typeof u === 'string' && /^\/(?![/\\])/.test(u)) location.href = u;
  });
  const push = {
    ready,
    /** Whether they are on for this phone: chosen here, and not refused in the phone's own settings. */
    state: async () => ({ on: !!store.get(ON) && (await allowed()) === 'granted', blocked: (await allowed()) === 'denied' }),
    on: async () => {
      if (ANDROID) await quiet(run('PushNotifications', 'createChannel', { id: 'jobs', name: 'Finished jobs and questions', importance: 4, visibility: 0 }));
      const r = await quiet(run('PushNotifications', 'requestPermissions'));
      if (!r || r.receive !== 'granted') return { error: 'Notifications are off for Go Farther in this phone’s settings.' };
      try { return await keep(await token()); } catch (e) { return { error: e.message }; }
    },
    off: async () => {
      const t = store.get(ON); store.set(ON, ''); sent = '';
      const r = t && api ? await api('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: PLATFORM + ':' + t }) }) : null;
      if (await canBuild()) await quiet(run('PushNotifications', 'unregister'));
      return { ok: true, devices: r && r.status === 200 ? r.data.devices : undefined };
    },
  };
  /** From coder.js once someone is signed in: the token is asked for again at each start, as Apple and Google change it. */
  async function start(call) {
    if (api) return; api = call;
    if (!store.get(ON)) return;
    const r = await call('/push').catch(() => null);
    if (r && r.status === 200 && (await ready(r.data)) && (await allowed()) === 'granted') token().then(keep).catch(() => {});
  }
  /** After the first message goes out: asked once, when notifications can work here at all. */
  async function messageSent() {
    if (!api || store.get(ASKED) || store.get(ON)) return;
    const r = await api('/push').catch(() => null);
    if (!r || r.status !== 200 || !(await ready(r.data)) || store.get(ASKED)) return;
    store.set(ASKED, '1');
    if (/^prompt/.test(await allowed())) await push.on();
  }
  /** Before signing out: this phone stops getting the account's notifications. (Never holds the sign-out up for long.) */
  const signingOut = () => (store.get(ON) ? Promise.race([push.off().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]) : Promise.resolve());
  /** Signed out without that (the session ended): the phone itself stops taking them. */
  async function signedOut() { if (!store.get(ON)) return; store.set(ON, ''); sent = ''; if (await canBuild()) quiet(run('PushNotifications', 'unregister')); }

  window.gfPhone = { platform: PLATFORM, go, signIn, back, cameBack, toast, save: saveFile, push, start, messageSent, signingOut, signedOut };
})();
