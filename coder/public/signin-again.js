// "SIGN IN TO NOTION AGAIN" (2026-12-29): the card a chat shows when a connector's sign-in has ended and a schedule or an alert needs it (what
// it is about and when it comes: src/signin-ended.mjs). The same in a Mate's chat and in a cloud chat of Coder's, at the end of the chat.
//
// Sign in opens the service's own sign-in and comes back to this chat: which chat is kept here (WHERE), as the sign-in's answer only says that
// it is done. Another sign-in begun meanwhile (outSignIn in coder.js) forgets it. Loaded before mate-connectors.js, which takes the other returns.
(function () {
  'use strict';
  const WHERE = 'gf_signin_chat', FOR_MS = 15 * 60000, LOOK_MS = 20000, FAILED = 'The sign-in did not finish. Try again.';
  const store = { get: () => { try { const x = JSON.parse(localStorage.getItem(WHERE) || 'null'); return x && x.chat && Date.now() - x.at < FOR_MS ? x : null; } catch (e) { return null; } }, set: (x) => { try { if (x) localStorage.setItem(WHERE, JSON.stringify(x)); else localStorage.removeItem(WHERE); } catch (e) { /* none */ } } };
  const stateOf = (url) => { try { return new URL(url, location.href).searchParams.get('state') || ''; } catch (e) { return ''; } };
  /** Whose chat it is: their account, or their place in a team. */
  const whoNow = () => (window.Auth && window.Auth.userId && window.Auth.userId()) || '';
  /** Whether a sign-in that came back (`q`: its connector, for, state, and `at`: whose it is) is the one begun on a card. */
  const mine = (q, w) => !!w && (q.for === 'mates') === w.mates && (q.connector !== 'finish' || q.state === w.state) && (!q.at || !w.of || q.at === w.of);
  // (`code`: why not, in short, as the Connectors page says it. 2027-01-01.)
  const wrong = (how, w, code) => (window.MateConnectors && (window.MateConnectors.wrongOne({ how, account: w.account }, w.app).replace(/, or open .*$/, '.') || window.MateConnectors.unfinished(code))) || FAILED;

  /**
   * A SIGN-IN THAT CAME BACK TO AN APP, FINISHED (`call`: the page's own; `q`: what came with it). A phone that has just come back from its browser often has
   * no line for a moment, and the sign-in was lost with that one call. Asked again then: the server finishes each once, and says so the next time. 2027-01-01.
   * `github`: GitHub's, the same way. Its second no may be for one that arrived though its answer was lost, so it is asked whether GitHub is connected.
   */
  async function finishIt(call, q, github) {
    const ask = (path, o) => Promise.resolve(call(path, o)).catch(() => null), body = JSON.stringify(github ? { code: q.code || '', state: q.state || '' } : { code: q.code || '', state: q.state || '', iss: q.iss || '' });
    for (let i = 0; ; i++) {
      const r = await ask(github ? '/github/finish' : '/connectors/finish', { method: 'POST', body, limit: 90000 });
      if (github && i && r && r.status && r.status !== 200) { const g = await ask('/github'); return g && g.status === 200 && g.data && g.data.connected ? { status: 200, data: {} } : r; }
      if ((r && r.status && (github || r.status < 500)) || i > 2) return r || { status: 0, data: {} };
      await new Promise((ok) => setTimeout(ok, [1000, 3000, 6000][i]));
    }
  }

  // ── BACK FROM A SIGN-IN ── the address is the chat's from the start, so that chat opens.
  let come = null;
  try {
    const u = new URLSearchParams(location.search), q = {}; for (const k of ['connector', 'for', 'code', 'state', 'iss', 'at', 'why']) q[k] = u.get(k) || '';
    const w = q.connector ? store.get() : null;
    if (mine(q, w)) { store.set(null); come = { q, w }; history.replaceState(null, '', (w.mates ? '/gloopy' : '/') + '?chat=' + encodeURIComponent(w.chat)); }
  } catch (e) { /* the page opens as it is */ }

  const all = [];
  /** One side's cards. `X`: { S, call, esc, draw, signIn, badge (a connector's logo by its name), chat(): the open chat that may have one, "" for none, mates }. */
  function make(X) {
    const V = { chat: '', card: null, busy: false, note: '', err: '', n: 0 };
    const shown = () => !!X.S.root && X.S.root.isConnected && !!X.S.root.getClientRects().length && !document.hidden;
    const post = (path, b) => Promise.resolve(X.call(path, { method: 'POST', body: JSON.stringify(b) })).catch(() => null);
    const finish = (q) => finishIt(X.call, q);
    async function look() {
      const chat = X.chat(); if (V.chat !== chat) { V.chat = chat; V.card = null; V.busy = false; V.note = V.err = ''; } if (!chat) return;
      if (come && come.w.mates === !!X.mates && come.w.chat === chat) {
        const { q, w } = come; come = null; let how = q.connector, code = q.why;
        if (how === 'finish') { const r = await finish(q); how = r && r.status === 200 ? 'connected' : (r && r.data && r.data.why) || 'failed'; code = r && r.data && r.data.code; }
        if (how !== 'connected') V.err = wrong(how, w, code);
      }
      const n = ++V.n, r = await Promise.resolve(X.call('/connectors/ended?chat=' + encodeURIComponent(chat))).catch(() => null);
      if (n !== V.n || X.chat() !== chat || !r || r.status !== 200 || !r.data) return;
      const c = r.data.card && r.data.card.id ? r.data.card : null, was = V.card;
      if (!c || (was && was.id !== c.id)) { V.busy = false; V.note = ''; if (was) V.err = ''; }
      V.card = c; if (JSON.stringify(was) !== JSON.stringify(c)) X.draw();
    }
    async function signIn() {
      const c = V.card, chat = V.chat; if (!c || V.busy) return; V.busy = true; V.err = V.note = ''; X.draw();
      const r = await post('/connectors/' + encodeURIComponent(c.connector) + '/accounts/' + encodeURIComponent(c.account) + (c.side === 'mates' ? '?for=mates' : ''), {}), url = r && r.status === 200 && r.data ? r.data.signIn : '';
      if (V.card !== c) return;
      if (!url) { V.busy = false; V.err = r && r.status === 200 ? '' : (r && r.status && r.status !== 404 && r.data && r.data.error) || 'Its sign-in couldn’t be opened. Try again in a minute.'; X.draw(); return look(); }
      const old = window.MateConnectors && window.MateConnectors.oldApp ? window.MateConnectors.oldApp() : ''; if (old) { V.busy = false; V.err = old; return X.draw(); }
      // (In an app the sign-in opens in the browser, and this page stays: it can be pressed again.)
      const stays = !!window.gfPhone || !!window.gofartherDesktop; if (stays) { V.busy = false; V.note = 'Finish signing in in your browser, then come back here.'; }
      X.draw(); X.signIn(url); store.set({ chat, mates: !!X.mates, app: c.app || '', account: c.name || '', state: stateOf(url), of: whoNow(), at: Date.now() });
    }
    async function later() {
      const c = V.card; if (!c) return; V.n++; V.card = null; V.busy = false; V.note = V.err = ''; X.draw();
      let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* the schedule's own */ }
      const r = await post('/connectors/ended', { id: c.id, tz }); if ((!r || r.status !== 200) && !V.card && X.chat() === V.chat) { V.card = c; V.err = 'That could not be saved. Try again.'; X.draw(); }
    }
    document.addEventListener('click', (e) => { const b = e.target && e.target.closest ? e.target.closest('[data-sia]') : null; if (!b || !X.S.root || !X.S.root.contains(b)) return; e.preventDefault(); if (b.dataset.sia === 'yes') signIn(); else later(); });
    // (Signed in, or put away, on another device or the Connectors page: looked at again often while a card shows, else now and then.)
    let beat = 0; setInterval(() => { beat++; if (shown() && (V.card || beat % 6 === 0)) look(); }, Number(window.__gfSignMs) || LOOK_MS);
    for (const [o, ev] of [[window, 'focus'], [document, 'visibilitychange'], [window, 'gf:signin-closed'], [window, 'gf:signin-done']]) o.addEventListener(ev, () => { if (shown() && X.chat()) look(); });
    // (The browser's Back from the service's page shows this page as it was left, its Sign in waiting: it can be pressed again. 2027-01-01.)
    window.addEventListener('pageshow', (e) => { if (!e.persisted || !V.busy) return; V.busy = false; X.draw(); look(); });
    const html = () => {
      const chat = X.chat(); if (chat !== V.chat) setTimeout(look, 0); // (another chat was opened: its own card is asked for)
      const c = chat && chat === V.chat ? V.card : null; if (!c) return '';
      // (The gray ask card, ask-card.css, with this one's own words. 2026-12-31.)
      const ask = String(c.title || '').replace(/[?]?$/, '?');
      return '<div class="gf-askc cd-sia" role="group" aria-label="' + X.esc(ask) + '"><div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + X.badge(c.app || '') + '</span><b class="gf-askc-q">' + X.esc(ask) + '</b></div><p class="gf-askc-l">' + X.esc(c.line) + '</p>' + (V.err ? '<p class="gf-askc-err" role="alert">' + X.esc(V.err) + '</p>' : V.note ? '<p class="gf-askc-l" role="status">' + X.esc(V.note) + '</p>' : '') +
        '<div class="gf-askc-b"><button type="button" class="gf-askc-no" data-sia="no">Not now</button><button type="button" class="gf-askc-yes" data-sia="yes"' + (V.busy ? ' disabled' : '') + '>Sign in</button></div></div>';
    };
    // (Its chat didn't open: the phone's sign-in is finished all the same, as its code is good once and for minutes.)
    if (come && come.q.connector === 'finish' && come.w.mates === !!X.mates) setTimeout(() => { if (come && come.w.mates === !!X.mates) { const { q } = come; come = null; finish(q); } }, 15000);
    const me = { html, look, mates: !!X.mates, finish, say: (t) => { V.err = t; } }; all.push(me); return me;
  }
  window.SigninAgain = {
    make, finish: finishIt,
    /** Another sign-in is beginning: its return is its own. */
    forget: () => store.set(null),
    /** The desktop app's link back (coder.js signedBack): true when it was a card's; the page is still on its chat, and the card goes or says why not. */
    async back(q) {
      const w = store.get(); if (!q || !mine({ connector: q.connector || '', for: q.for || '', state: q.state || '' }, w)) return false;
      store.set(null); const v = all.find((x) => x.mates === w.mates); if (!v) return false;
      let how = 'failed', code = q.why; if (q.connector === 'finish') { const r = await v.finish(q); how = r && r.status === 200 ? 'connected' : (r && r.data && r.data.why) || 'failed'; code = r && r.data && r.data.code; }
      if (how !== 'connected') v.say(wrong(how, w, code)); await v.look(); return { chat: w.chat, mates: w.mates, ok: how === 'connected' };
    },
  };
})();
