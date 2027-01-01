// THE PAGE: sign in (a code we email: no password, 2026-11-15), then Coder.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  // INSIDE AN APP (owner, 2026-11-06: the desktop and phone apps): the desktop
  // app says so in its browser name, an installed phone app opens full-screen.
  // There, the "Download for Mac / Windows" buttons are hidden.
  const inApp = /GoFartherDesktop\/|GoFartherApp\//.test(navigator.userAgent) || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (inApp) document.documentElement.classList.add('gf-inapp');
  // THE DESKTOP APP OPENS ON THE SIGN-IN BOX ONLY (owner, 2026-12-11): no landing page, top bar or download buttons
  // there, signed out or after signing out. The website in a normal browser keeps its landing page.
  const inDesktop = /GoFartherDesktop\//.test(navigator.userAgent) || !!window.gofartherDesktop;
  // THE THEME (settings screen, Appearance; owner, 2026-12-11: "get rid of Match system, have Light and Dark, Light as
  // default"): Light or Dark, saved on this device, Light when nothing is saved, whatever the computer is set to. The dark
  // style sheet loads switched off (media="not all"); Dark turns it on. theme-boot.js does the same before first paint.
  const THEME_KEY = 'gf_theme';
  function applyTheme(t) {
    const link = document.getElementById('gfDarkCss') || document.querySelector('link[href="/coder-dark.css"]');
    if (link) link.media = t === 'dark' ? 'all' : 'not all';
    document.documentElement.dataset.theme = t;
  }
  window.gfTheme = {
    get: () => { try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } },
    set: (t) => { const v = t === 'dark' ? 'dark' : 'light'; try { if (v === 'light') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, v); } catch (e) {} applyTheme(v); },
  };
  try { const old = localStorage.getItem(THEME_KEY); if (old !== null && old !== 'dark') localStorage.removeItem(THEME_KEY); } catch (e) {}
  applyTheme(window.gfTheme.get());
  if (inDesktop) document.documentElement.classList.add('gf-desktop');
  // IN THE PHONE APP: links to other sites open in the app's own browser sheet
  // (Safari / Chrome on top of the app), so the app is never left stuck on
  // another site. GitHub's sign-in and install pages stay in the app, like on
  // the desktop (Connect GitHub must come back here).
  // (An app from 1.1 on does all of this in phone-app.js; this is the first version's.)
  if (/GoFartherApp\//.test(navigator.userAgent) && !window.gfPhone) {
    const GITHUB_INSIDE = /^\/(login|session|sessions)(\/|$)|^\/apps\/[\w.-]+\/installations(\/|$)|^\/settings\/installations(\/|$)/;
    document.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      let u; try { u = new URL(a.getAttribute('href'), location.href); } catch { return; }
      if (u.origin === location.origin || !/^https?:$/.test(u.protocol)) return;
      e.preventDefault();
      if (u.hostname === 'github.com' && GITHUB_INSIDE.test(u.pathname)) { location.href = u.href; return; }
      const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
      if (B && B.open) B.open({ url: u.href }); else window.open(u.href, '_blank', 'noopener');
    }, true);
  }
  let step = 1;         // 1: the email, 2: the emailed code, 3: two-factor (the authenticator app's code, 2026-12-19), 4: their company's sign-in
  let company = '';     // (step 4: its web domain)
  let codeType = 'email';
  let busy = false;

  // WHICH AGENT: the address says (/gloopy), Coder otherwise.
  // (In the desktop app its place says, not the address: one-view.js, 2026-12-24.)
  let placed = '';
  const agentNow = () => placed || (/^\/gloopy(\/|$)/.test(location.pathname) ? 'gloopy' : 'coder');
  // (With something unsaved on the page that would close, the person is asked first: they may stay.)
  window.gfPick = (agent) => {
    const P = window.CoderPage, other = agentNow() !== agent, u = other && P && P.unsaved ? P.unsaved() : null, go = () => {
      // (The page's own address goes with it: the other agent, starting now, opened that page again from it. 2026-12-27.)
      if (agentNow() !== agent && P) { const c = P.cur; P.close(true); if (c) { if (c.set) P.from = P.agent = ''; P.setHash(''); } }
      placed = agent; pick(agent, false);
    };
    if (!u) return go();
    return u.ask().then((y) => { if (y) { u.drop(); go(); } });
  };
  let coderMounted = false, gloopyMounted = false;
  // (Settings are drawn by Coder's part of the page, Mate's own by Mate's: that part shows while they are open, and the place the person is in stays as
  // it was. coder.js PAGE.open, 2026-12-26. → whether this part starts now)
  window.gfShow = (agent) => { const first = agent === 'coder' ? !coderMounted : !gloopyMounted; pick(agent, false, true); return first; };
  function pick(agent, push, lent) {
    // (A page open in one tab, Tools or Settings, closes on going to the other: coder.js window.CoderPage.)
    if (push && agentNow() !== agent && window.CoderPage) window.CoderPage.close(true);
    // (On a phone Mate and Coder are two tabs at the bottom: Back doesn't go through them. phone-view.js, 2026-12-25.)
    const PH = window.gfPhoneUI, small = !!PH && PH.on();
    if (push && agentNow() !== agent) { try { history[small ? 'replaceState' : 'pushState'](small ? history.state : {}, '', agent === 'gloopy' ? '/gloopy' : '/'); } catch (e) {} }
    document.querySelectorAll('.gf-tab').forEach((t) => { const now = t.dataset.agent === agent; t.classList.toggle('on', now); if (now) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
    const was = !coderMounted && !gloopyMounted ? '' : $('gfApp').hidden ? 'gloopy' : 'coder';
    $('gfApp').hidden = agent !== 'coder';
    $('gfGloopyApp').hidden = agent !== 'gloopy';
    $('gfAgentName').textContent = agent === 'gloopy' ? 'Mates' : 'Coder';
    document.querySelector('.gf-rec').textContent = agent === 'gloopy' ? 'Your Mates' : 'Recents';
    if (!$(agent === 'gloopy' ? 'glsNew' : 'cdSideNew')) $('gfTopRight').textContent = ''; // (each draws its own + there: gloopys.js, coder.js)
    if (!lent) keepPlace(agent);
    if (agent === 'coder') {
      if (!coderMounted) { coderMounted = true; window.CoderView.mount($('gfApp'), { top: $('gfTopRight'), tools: $('gfColTools'), recents: $('gfRecents') }); }
      else window.CoderView.drawSide();
    } else {
      // GLOOPY'S CHAT (owner, 2026-11-09): your own Gloopy, drawn by coder.js as Gloopy.
      if (!gloopyMounted) { gloopyMounted = true; window.GloopyView.mount($('gfGloopyApp'), { tools: $('gfColTools'), recents: $('gfRecents') }); }
      else window.GloopyView.drawSide();
    }
    if (!small) sideOpen(false);
    if (PH && !lent) PH.place(agent);
    if (was !== agent && !lent) window.dispatchEvent(new CustomEvent('gf:agent', { detail: agent }));
  }
  // (Narrow, the left side slides in over the page; on a phone it is a page of its own: phone-view.js.)
  function sideOpen(on) { document.body.classList.toggle('gf-side-open', !!on); }
  // WHERE AN ACCOUNT OPENS (2026-12-25): its first sign-in in this browser or app opens on Mates, when they are on for it; after that,
  // the place it was in last. An address that names a chat or a page, and words waiting for Coder's box, win.
  const placeKey = () => 'gf_place_' + ((window.Auth.userId && window.Auth.userId()) || (window.Auth.email() || '').toLowerCase());
  let opened = false;
  const keepPlace = (agent) => { if (!opened) return; if (window.gfOne) agent = window.gfOne.place() === 'assistant' ? 'gloopy' : 'coder'; try { localStorage.setItem(placeKey(), agent); } catch (e) { /* none */ } };
  async function openFirst(known) {
    const q = new URLSearchParams(location.search), one = !!window.gfOne; let last = '', ask = '';
    try { last = localStorage.getItem(placeKey()) || localStorage.getItem('gf_last_place') || ''; ask = sessionStorage.getItem('gf_ask') || ''; } catch (e) { /* none */ }
    const go = (agent, sure) => { opened = sure !== false; if (agent !== agentNow()) { if (one) return window.gfOne.begin('assistant'); try { history.replaceState(history.state, '', '/gloopy'); } catch (e) { /* the address stays */ } } pick(agent, false); opened = true; if (window.gfPhoneUI) window.gfPhoneUI.seed(); };
    const plain = agentNow() === 'coder' && location.pathname === '/' && ![...q.keys()].length && !ask && (!one || window.gfOne.place() === 'coder');
    if (!plain || last === 'coder') return go(agentNow());
    if (last === 'gloopy' && !one) return go('gloopy');
    // (Whether they are on is the server's to say; a slow answer is not waited for.)
    const yes = await Promise.race([Promise.resolve(known).then(() => window.GloopyView.there()).catch(() => false), new Promise((ok) => setTimeout(ok, 3000))]);
    if (!opened) go(yes ? 'gloopy' : 'coder', yes !== undefined);
  }
  // THE FIRST PAGE IN A BROWSER (2026-12-25, landing-boot.js): 'front' (the page), 'signin' (the card under its top bar), '' (the app).
  const land = (to) => { if (window.gfLanding) window.gfLanding.show(to); };
  function showApp() {
    land('');
    $('gfGate').hidden = true;
    $('gfShell').hidden = false;
    const mail = window.Auth.email();
    // THE FOOTER'S NAME AND AVATAR (2026-12-12): from window.gfProfile, the one source (the photo when there is one).
    const meFoot = () => { const P = window.gfProfile; if (!P) { $('gfEmail').textContent = mail.split('@')[0] || mail; $('gfMeAv').textContent = (mail[0] || '?').toUpperCase(); return; } $('gfEmail').textContent = P.get().name; $('gfEmail').setAttribute('aria-label', P.get().name + ', your profile'); P.paint($('gfMeAv')); };
    meFoot();
    addEventListener('gf-profile', () => { meFoot(); if (window.gfTeam) window.gfTeam.draw(); });
    if (window.gfTeam) window.gfTeam.start();
    if (window.gfProfile) window.gfProfile.load();
    $('gfTabGloopy').innerHTML = window.gloopyHTML(25);
    // CODER'S LOGO, </_ (the owner, 2026-12-12; the typewriter before), in place of the laptop emoji.
    if (window.coderLogoHTML) $('gfTabCoder').innerHTML = window.gloopyHTML(25, 'coder');
    document.querySelectorAll('.gf-tab[data-agent]').forEach((t) => t.addEventListener('click', () => { opened = true; pick(t.dataset.agent, true); }));
    // THE PROFILE AND SETTINGS (2026-12-26): the name and the picture open one card over them, the gear Settings, a full page: account.js.
    const openSettings = (e) => { e.stopPropagation(); if (e.currentTarget !== $('gfGear') && window.gfAccount && window.gfAccount.card($('gfEmail'))) return; if (window.gfPhoneUI && window.gfPhoneUI.on()) window.gfPhoneUI.arm(); else window.dispatchEvent(new CustomEvent('gf:side', { detail: false })); window.dispatchEvent(new CustomEvent('gf:settings')); };
    $('gfGear').addEventListener('click', openSettings);
    $('gfMeAv').addEventListener('click', openSettings);
    $('gfEmail').addEventListener('click', openSettings);
    $('gfEmail').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSettings(e); } });
    $('gfScrim').addEventListener('click', () => sideOpen(false));
    const PH = window.gfPhoneUI;
    $('gfSideBtn').addEventListener('click', () => (PH && PH.on() ? PH.menu() : sideOpen(false)));
    addEventListener('gf:side', (e) => { const on = e.detail !== false; if (PH && PH.on()) return PH.side(on); sideOpen(on); });
    addEventListener('popstate', () => { const G = window.CoderPage; if (!G || !G.isSet(G.hash())) pick(agentNow(), false); if (PH) PH.popped(); });
    if (PH) PH.start();
    // GLOOPY NEEDS YOU (the docs, 2026-11-10): the mark on its tab, asked for when the page opens and when you come back.
    const attention = () => (window.GloopyView && window.GloopyView.attention ? window.GloopyView.attention().catch(() => {}) : null);
    openFirst(attention());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') attention(); });
  }
  /** Signed out: this browser gets none of the account's notifications any more, as in the phone app (phone-app.js signingOut, signedOut).
   *  `tell`: the server too, while still signed in. (Never holds the sign-out up for long.) */
  async function hush(tell) {
    const stop = async () => {
      const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration('/') : null, sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (!sub) return;
      await sub.unsubscribe();
      const token = tell ? await window.Auth.accessToken() : null;
      if (token) await fetch('/api/coder/push/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token, 'x-coder-proof': window.Auth.proof() }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    };
    await Promise.race([stop().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]);
  }
  function showGate() {
    $('gfShell').hidden = true;
    $('gfGate').hidden = false;
    if (window.gfPhone) window.gfPhone.signedOut(); else if (!mfaWait()) hush(false);
    if (inDesktop) { step = 1; openSignin(); return; }
    draw();
    if (!inApp) land('front');
    // (Opened from an invite to a team, 2026-12-25: the sign-in at once, and which email; team.js keeps the invite until then.)
    const invited = !!(window.gfTeam && window.gfTeam.invited && window.gfTeam.invited());
    // (An app opens on the card, 2026-12-25: the front page is the website's.)
    if (invited || inApp || (window.gfLanding && window.gfLanding.wants)) signinAsked();
    if (invited && !mfaWait()) say('To join the team, sign in with the email the invite is for.', true);
  }
  // (Four Mates look over the top of the card; gloopy.js has the figures, and may come after this file.)
  function mates() { const m = $('gfMates'); if (m && !m.firstChild && window.gloopyHTML) m.innerHTML = ['robot', 'cat', 'coder', 'bunny'].map((k) => window.gloopyHTML(62, k + ' own')).join(''); }
  document.addEventListener('DOMContentLoaded', mates);
  // THE LANDING PAGE: "Sign in", or sending from the ask box, opens the card.
  function openSignin() { mates(); $('gfGate').classList.add('signing'); land('signin'); drawProviders(); draw(); if (!inApp || inDesktop) setTimeout(() => $('gfMail').focus(), 0); } // (on a phone the keyboard would cover the card as the app opens)
  // What was typed in the ask box is kept for Coder's chat box after sign-in.
  function keepAsk() { try { const v = $('gfAskIn').value.trim(); if (v) { sessionStorage.setItem('gf_ask', v); sessionStorage.removeItem('gf_ask_who'); } } catch (e) { /* private mode */ } }
  // (Half way through signing in, waiting for the two-factor code: back to that step, not to the email.)
  function signinAsked() { if (mfaWait()) { openSignin(); mfaStep(); return; } step = 1; say(''); openSignin(); }
  window.gfSignin = signinAsked;
  $('gfSignin').addEventListener('click', () => { keepAsk(); step = 1; openSignin(); });
  $('gfAsk').addEventListener('submit', (e) => { e.preventDefault(); keepAsk(); openSignin(); });
  $('gfAskIn').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); keepAsk(); openSignin(); } });
  // ONE CARD FOR SIGNING IN AND SIGNING UP (the owner, 2026-11-15: "no passwords, just email codes pls"): the email, then
  // the code we send it; a new email's first code makes its account.
  function draw() {
    const mfa = step === 3, co = step === 4;
    $('gfTitle').textContent = co ? 'Sign in through your company' : mfa ? 'Two-factor authentication' : step === 2 ? 'Check your email' : 'Sign in to meet your Mates';
    $('gfSub').textContent = co ? 'People at ' + company + ' sign in on their company’s own page.' : mfa ? 'Enter the 6-digit code from your authenticator app.' : step === 2 ? 'We sent a code to ' : 'New here? Signing in makes your account.';
    $('gfSubTo').textContent = step === 2 ? $('gfMail').value.trim() : '';
    $('lpBack').hidden = mfa || (step === 1 && inApp); // (an app opens on the email: nothing before it)
    codeSix();
    $('gfProviders').hidden = step !== 1;
    $('gfOr').hidden = step !== 1;
    $('gfSmall').hidden = step !== 1;
    $('gfStep1').hidden = step !== 1;
    $('gfStep2').hidden = step !== 2;
    $('gfStep3').hidden = !mfa;
    $('gfMfaActs').hidden = !mfa;
    $('gfCoActs').hidden = !co;
    $('gfCoMail').hidden = !$('gfMail').value.trim();
    $('gfCoMail').disabled = $('gfCoBack').disabled = busy;
    $('gfCodeActs').hidden = step !== 2;
    $('gfLegal').hidden = mfa || step === 2;
    $('gfGo').textContent = busy ? 'One moment\u2026' : co ? 'Continue to your company' : mfa ? 'Verify' : step === 2 ? 'Sign in' : 'Continue with email';
    $('gfGo').disabled = busy;
    $('gfResend').disabled = busy;
    $('gfMfaOut').disabled = busy;
    document.querySelectorAll('.gf-cb').forEach((b) => { b.disabled = busy; });
  }
  // THE EMAILED CODE'S SIX BOXES (2026-12-25): one field holds the code, so typing, pasting and a phone's own "from Mail" all work; the boxes show it. The sixth number signs in.
  const codeNow = () => String($('gfCode').value || '').replace(/\D+/g, '').slice(0, 6);
  function codeSix() { const c = codeNow(); $('gfCodeSix').innerHTML = [0, 1, 2, 3, 4, 5].map((i) => '<b' + (i === Math.min(c.length, 5) ? ' class="now"' : '') + '>' + (c[i] || (i === c.length ? '<i></i>' : '')) + '</b>').join(''); }
  function codeTyped() { $('gfCode').value = codeNow(); codeSix(); say(''); if (step === 2 && !busy && codeNow().length === 6) $('gfForm').requestSubmit(); }
  /** One step back on the card: true, or false when it is the first one. */
  function cardBack() { if (busy) return true; if (step !== 2 && step !== 4) return false; step = 1; $('gfCode').value = ''; say(''); draw(); $('gfMail').focus(); return true; }
  /** Signed in, waiting for the two-factor code (auth.js). */
  const mfaWait = () => !!(window.Auth.mfaPending && window.Auth.mfaPending());
  // TWO-FACTOR'S SIX BOXES: typing fills them one by one, pasting fills them all, the sixth digit sends the code.
  const boxes = () => [...document.querySelectorAll('.gf-cb')];
  const mfaCode = () => boxes().map((b) => b.value).join('');
  function mfaFill(at, text) {
    const d = String(text || '').replace(/\D+/g, '').slice(0, 6), bs = boxes();
    let i = Math.max(0, Math.min(5, at));
    for (const c of d) { if (i > 5) break; bs[i++].value = c; }
    const next = bs[Math.min(i, 5)]; if (next) next.focus();
    if (bs.every((b) => /^\d$/.test(b.value))) $('gfForm').requestSubmit();
  }
  function mfaClear() { boxes().forEach((b) => { b.value = ''; }); }
  function mfaStep() { step = 3; mfaClear(); $('gfTrust').checked = true; draw(); setTimeout(() => { const b = boxes()[0]; if (b) b.focus(); }, 0); }
  // THE PROVIDER BUTTONS (owner, 2026-12-11): on a Mac (the desktop app on macOS, or a Mac browser) Apple, Google, GitHub;
  // everywhere else Google, GitHub. Then "or" and the email, which works as before.
  const isMac = (window.gofartherDesktop && window.gofartherDesktop.platform === 'darwin') || (/Macintosh|Mac OS X/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1));
  // (The iPhone app offers Apple as soon as it is switched on, as the App Store asks of an app with Google's sign-in: drawProviders.)
  const PROVIDERS = isMac ? ['apple', 'google', 'github'] : ['google', 'github'];
  const NAMES = { apple: 'Apple', google: 'Google', github: 'GitHub' };
  const ICONS = {
    apple: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.2 3-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.6-1-2.6-3.9zM13.9 5c.7-.8 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>',
    google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6H1.4a12 12 0 0 0 0 10.8l4-3z"/><path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"/></svg>',
    github: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.1c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z"/></svg>',
  };
  // Which are switched on (asked once); unknown counts as on, and the Worker checks again.
  let providersOn = null;
  const offText = (p) => (NAMES[p] || 'This') + ' sign-in isn\u2019t set up yet. Use email for now.';
  function drawProviders() {
    const box = $('gfProviders');
    if (box.dataset.drawn) return;
    box.dataset.drawn = '1';
    const provHTML = (p) => '<button type="button" class="gf-prov" data-provider="' + p + '">' + ICONS[p] + '<span>Continue with ' + NAMES[p] + '</span></button>';
    box.innerHTML = PROVIDERS.map(provHTML).join('');
    box.addEventListener('click', (e) => { const b = e.target && e.target.closest ? e.target.closest('.gf-prov') : null; if (b) provider(b.dataset.provider); });
    try { fetch('/api/auth/providers').then((r) => r.json()).then((d) => { providersOn = (d && d.providers) || null; if (providersOn && providersOn.apple && window.gfPhone && window.gfPhone.platform === 'ios' && !PROVIDERS.includes('apple')) { PROVIDERS.unshift('apple'); box.insertAdjacentHTML('afterbegin', provHTML('apple')); } }).catch(() => {}); } catch (e) { /* asked again by the Worker at the start */ }
  }
  // THE PAGE THEY WERE GOING TO (2027-01-01): a provider's or a company's sign-in comes back to the front address, so /plugins/connectors was lost by
  // Google and kept by the emailed code. It is kept in this tab meanwhile: `keepAt` on leaving, `backAt` once, on coming back.
  const AT_KEY = 'gf_signin_at';
  const keepAt = () => { try { const at = location.pathname + location.search; if (at === '/') sessionStorage.removeItem(AT_KEY); else sessionStorage.setItem(AT_KEY, at); } catch (e) { /* the front address, then */ } };
  const backAt = (now) => { let at = ''; try { at = sessionStorage.getItem(AT_KEY) || ''; sessionStorage.removeItem(AT_KEY); } catch (e) { /* none */ } return now === '/' && /^\/(?![/\\])/.test(at) ? at : now; };
  async function provider(p) {
    if (busy) return;
    say('');
    if (providersOn && providersOn[p] === false) return say(offText(p));
    try {
      // (The phone app does as the desktop app: the provider's page on top of it, and gofarther:// back.)
      const to = await window.Auth.oauthStart(p, inDesktop || !!window.gfPhone);
      if (window.gfPhone) { if (to) window.gfPhone.signIn(to); return; }
      // In the desktop app the provider's page opens in the computer's browser, which hands back through gofarther://.
      if (inDesktop) { if (to) window.open(location.origin + to, '_blank'); say('Finish signing in in your browser.', true); }
      else { keepAt(); location.href = to; }
    } catch (err) { say((err && err.message) || 'Something went wrong.'); }
  }
  // THROUGH THEIR COMPANY: this page goes there; the apps open it beside them and are brought back by their own link.
  async function toCompany() {
    const inPhone = /GoFartherApp\//.test(navigator.userAgent);
    if (inPhone && !window.gfPhone) throw new Error('Update the Go Farther app to sign in through your company, or open gofarther.dev in your browser.');
    const mail = $('gfMail').value.trim(), url = await window.Auth.ssoStart(mail ? { email: mail } : { domain: company }, inDesktop ? 'desktop' : inPhone ? 'phone' : 'web');
    if (inPhone) window.gfPhone.signIn(url); // (the sheet on top of the app; phone-app.js brings the end back)
    else if (!inDesktop) { keepAt(); location.href = url; return; }
    say('Finish signing in in your browser.', true);
  }
  /** `/?company=<domain>` (the link a company puts on its own page of apps), and what the sign-in service says when an answer was no good. */
  function companyReturn() {
    if (!location.search && !/gf_sso/.test(location.hash || '')) return false;
    const q = new URLSearchParams(location.search), h = new URLSearchParams(String(location.hash || '').slice(1)), W = window.gfSecurity;
    const name = String(q.get('company') || '').toLowerCase(), bad = [q.get('error'), q.get('error_code')].join(' ').trim(), w = h.get('gf_sso');
    if (!name && !bad && !w) return false;
    try { history.replaceState(null, '', name ? location.pathname : backAt(location.pathname)); } catch (e) {}
    if (!name && !w && !/saml|sso|server_error|invalid_request|validation|access_denied/.test(bad)) return false;
    step = 1; openSignin();
    if (/^[a-z0-9.-]{4,253}$/.test(name)) { $('gfMail').value = ''; company = name; step = 4; draw(); }
    else say(W ? W.words(w || 'refused') : 'Sign-in didn’t finish. Try again.');
    return true;
  }
  // BACK FROM THE PROVIDER: #gf_oauth=<id> (signed in), #gf_oauth_off=<provider>, #gf_oauth_error=1.
  async function oauthReturn() {
    const hash = String(location.hash || '');
    if (hash.indexOf('gf_oauth') < 0) return false;
    const h = new URLSearchParams(hash.slice(1));
    if (!h.has('gf_oauth') && !h.has('gf_oauth_off') && !h.has('gf_oauth_error')) return false;
    try { history.replaceState(null, '', backAt(location.pathname + location.search)); } catch (e) {}
    step = 1; openSignin();
    if (h.has('gf_oauth_off')) { say(offText(h.get('gf_oauth_off'))); return true; }
    if (h.has('gf_oauth_error')) { say(h.get('gf_oauth_error') === 'blocked' ? 'This account is blocked. If you think that is a mistake, write to us.' : 'Sign-in didn\u2019t finish. Try again, or use email.'); return true; }
    busy = true; draw();
    try { await window.Auth.oauthClaim(h.get('gf_oauth')); busy = false; if (mfaWait()) mfaStep(); else showApp(); }
    catch (err) { busy = false; draw(); say((err && err.message) || 'Sign-in didn\u2019t finish. Try again.'); }
    return true;
  }
  // (`ok`: good news, such as a new code sent, not an error.)
  function say(t, ok) { $('gfMsg').textContent = t || ''; $('gfMsg').classList.toggle('gf-ok', !!ok); }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const email = $('gfMail').value.trim();
    say('');
    busy = true; draw();
    try {
      if (step === 3) {
        const code = mfaCode();
        if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code from your authenticator app.');
        await window.Auth.mfaVerify(code, $('gfTrust').checked);
        busy = false; return showApp();
      }
      if (step === 4) { await toCompany(); busy = false; return draw(); }
      if (step === 2) {
        const code = codeNow();
        if (code.length !== 6) throw new Error('Enter the 6-digit code from the email.');
        await window.Auth.verifyCode(email, code, codeType);
        busy = false;
        if (mfaWait()) return mfaStep();
        return showApp();
      }
      if (!email) throw new Error('Enter your email.');
      if (!window.Auth.cleanEmail(email)) throw new Error('Enter a valid email.');
      const r = await window.Auth.sendCode(email);
      if (r && r.step === 'company') { company = String(r.domain || ''); step = 4; busy = false; return draw(); }
      codeType = (r && r.type) || 'email'; step = 2; $('gfCode').value = '';
    } catch (err) {
      // THE CODE'S TICKET RAN OUT (15 minutes), or too many tries: back to the email (the audit, 2026-11-06).
      if (err && err.restart) { step = 1; $('gfCode').value = ''; }
      if (step === 3) mfaClear();
      if (step === 2) $('gfCode').value = ''; // (a wrong code: six empty boxes, to type it again)
      say((err && err.message) || 'Something went wrong.');
    }
    busy = false; draw();
    if (step === 2) $('gfCode').focus();
    if (step === 3) boxes()[0].focus();
  }
  // (Their own account and Personal place, whatever their company does.)
  async function mailInstead() { if (busy) return; step = 2; $('gfCode').value = ''; await resend(); if ($('gfMsg').textContent && !$('gfMsg').classList.contains('gf-ok')) { step = 4; draw(); } else say(''); }
  // A NEW CODE for the same email (Supabase sends at most one a minute; Coder's Worker five per 15 minutes).
  async function resend() {
    if (busy) return;
    say('');
    busy = true; draw();
    try {
      const r = await window.Auth.sendCode($('gfMail').value.trim(), true);
      codeType = (r && r.type) || 'email'; $('gfCode').value = '';
      say('We sent a new code.', true);
    } catch (err) { say((err && err.message) || 'Something went wrong.'); }
    busy = false; draw();
    $('gfCode').focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('gfForm').addEventListener('submit', submit);
    $('gfResend').addEventListener('click', resend);
    $('gfCoMail').addEventListener('click', mailInstead);
    $('gfCoBack').addEventListener('click', () => { if (busy) return; step = 1; say(''); draw(); $('gfMail').focus(); });
    $('gfCode').addEventListener('input', codeTyped);
    for (const on of ['focus', 'click', 'keyup']) $('gfCode').addEventListener(on, () => { const f = $('gfCode'), n = f.value.length; if (f.selectionStart === f.selectionEnd && f.selectionStart !== n) f.setSelectionRange(n, n); }); // (typing always goes on after the last number)
    $('lpBack').addEventListener('click', () => { if (!cardBack() && window.gfLanding && window.gfLanding.back) window.gfLanding.back(); });
    // (Two-factor's boxes and "Cancel and sign out".)
    $('gfCbs').addEventListener('input', (e) => { const b = e.target.closest('.gf-cb'); if (!b) return; const v = b.value; b.value = ''; say(''); mfaFill(Number(b.dataset.gcb), v); });
    $('gfCbs').addEventListener('paste', (e) => { const b = e.target.closest('.gf-cb'); if (!b) return; e.preventDefault(); const d = String((e.clipboardData && e.clipboardData.getData('text')) || '').replace(/\D+/g, ''); if (d) mfaFill(d.length >= 6 ? 0 : Number(b.dataset.gcb), d); });
    $('gfCbs').addEventListener('keydown', (e) => {
      const b = e.target.closest('.gf-cb'); if (!b) return;
      const i = Number(b.dataset.gcb), bs = boxes();
      if (e.key === 'Backspace' && !b.value && i > 0) { e.preventDefault(); bs[i - 1].value = ''; bs[i - 1].focus(); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); bs[i - 1].focus(); }
      else if (e.key === 'ArrowRight' && i < 5) { e.preventDefault(); bs[i + 1].focus(); }
    });
    $('gfCbs').addEventListener('focusin', (e) => { if (e.target.select) e.target.select(); });
    $('gfMfaOut').addEventListener('click', async () => { if (busy) return; busy = true; draw(); await window.Auth.signOut().catch(() => false); busy = false; step = 1; mfaClear(); say(''); draw(); });
    // SIGN OUT, from the settings screen's Profile (2026-12-11; it was the account menu's last item).
    window.gfSignOut = async (o) => {
      await (window.gfPhone ? window.gfPhone.signingOut() : hush(true)); // (its notifications stop first)
      const done = await window.Auth.signOut();
      // (Not confirmed by the server: signed out here, and told so, as the reference app's /logout says where to revoke it.)
      if (done === false) { try { sessionStorage.setItem('gf_out_note', '1'); } catch (e) {} }
      // (After Delete account every session is over already: that is what is said, 2026-12-24.)
      if (o && o.deleted === true) { try { sessionStorage.setItem('gf_out_note', 'deleted'); } catch (e) {} }
      location.href = '/';
    };
    // (The desktop app's session first, stage 2: in the app the page waits for it, then shows Coder or waits for the app.)
    if (window.Auth.inApp) Promise.resolve(window.Auth.ready).then(start, start); else start();
  });
  // IN A DESKTOP APP WHOSE SIGN-IN IS IN ITS VOICE VIEW (0.1.80 to 0.1.96): no sign-in card, only a short line; the page reloads by
  // itself once the app is signed in (auth.js). Since then the app has this page's own card again (Auth.appSignin).
  function showAppWait() {
    $('gfShell').hidden = true;
    $('gfGate').hidden = false;
    $('gfGate').classList.add('gf-appwait');
    $('gfAppWait').hidden = false;
  }
  const OUT_NOTE = 'You are signed out on this device, but your other devices could not be signed out. Sign in and press Sign out again.';
  /** From the desktop app: a browser's sign-in that needs its two-factor code or didn't finish, a deleted account, an unconfirmed sign-out. */
  function appSaid(v) {
    if (window.Auth.isSignedIn()) return;
    if (v.mfa) { say(''); if (step !== 3) mfaStep(); }
    else if (v.error) { if (step === 3) { step = 1; draw(); } say(v.error); }
    else if (v.note === 'deleted') say('Your account was deleted.', true);
    else if (v.note === 'unconfirmed') say(OUT_NOTE);
  }
  function start() {
    if (window.Auth.appSignin) window.Auth.onApp(appSaid);
    if (window.Auth.isSignedIn()) showApp();
    else if (window.Auth.inApp && !window.Auth.appSignin) showAppWait();
    // (Signed in, waiting for the two-factor code: straight to its step.)
    else if (mfaWait()) { showGate(); openSignin(); mfaStep(); }
    else {
      showGate();
      // THE SESSION ENDED (the audit, 2026-11-06): straight to the sign-in card.
      if (window.Auth.justEnded()) { step = 1; openSignin(); say('Sign in again.'); }
      if (window.Auth.appSignin) appSaid({ note: window.Auth.appNote() });
      // A SIGN-OUT THE SERVER DID NOT CONFIRM (L-server-16): said on the sign-in card, once.
      let outNote = null;
      try { outNote = sessionStorage.getItem('gf_out_note'); sessionStorage.removeItem('gf_out_note'); } catch (e) {}
      // (Their name, address and picture, kept on this device by profile.js, go too. 2026-12-25.)
      if (outNote === 'deleted') try { Object.keys(localStorage).filter((k) => k.startsWith('gf_profile_v1')).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
      if (outNote === 'deleted') { step = 1; openSignin(); say('Your account was deleted.', true); }
      else if (outNote) { step = 1; openSignin(); say(OUT_NOTE); }
      if (!companyReturn()) oauthReturn();
      // (The desktop app brings a finished sign-in back by changing the address's #.)
      addEventListener('hashchange', () => { if (!window.Auth.isSignedIn()) oauthReturn(); });
    }
  }
})();
