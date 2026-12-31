// SIGN-IN, THE PAGE'S SIDE (2026-11-05: moved to the server). The page talks
// only to Coder's Worker (/api/auth/*), which talks to Supabase. The page keeps
// its session (the tokens) and asks the Worker for a fresh one before it ends.
//
// A CODE WE EMAIL, NO PASSWORD (the owner, 2026-11-15: "no passwords, just
// email codes pls"): sending the code gives a ticket, kept here until the code
// step sends it back; the code step gives the session and the Worker's proof
// that it happened there (the audit, 2026-11-06), kept with the session and
// sent with every call to Coder (x-coder-proof). A session without a proof is
// not used: sign in once more.
const SESSION_KEY = 'gf_session_v1';
const AGAIN_KEY = 'gf_signin_again';

const Auth = (() => {
  // IN THE DESKTOP APP, ONE SIGN-IN FOR THE WHOLE APP (stage 2, 2026-12-19): the app
  // signs in and hands this page the same session (desktop/preload.js `account`). Here
  // the page keeps it in memory only, never in this browser's storage, asks the app for a renewal (only the app renews), and
  // signs out through the app, which signs out everywhere. An older app without it: the page signs in itself, as before.
  const DESK = (typeof window !== 'undefined' && window.gofartherDesktop && window.gofartherDesktop.account) || null;
  // (Since 2026-12-23 signing in is this page's own card: the app does each step (desktop/main.js SIGNIN) and hands back the
  // session through DESK.onChange, which loads the page signed in. An older app without it has a card of its own.)
  const ONE = (typeof window !== 'undefined' && window.gofartherDesktop && window.gofartherDesktop.one) || null;
  const APP = DESK && ONE && typeof ONE.signin === 'function' ? ONE : null;
  let appWaits = false, appNote = ''; // (two-factor's code is needed; what the card says once)
  const appLoads = () => new Promise(() => {}); // (signed in: the page is being loaded again)
  async function appDo(op, o) {
    const r = await Promise.resolve(APP.signin(op, o)).catch(() => null);
    if (!r || !r.ok) { const e = new Error((r && r.error) || 'Something went wrong. Try again.'); e.restart = !!(r && r.restart); throw e; }
    if (r.mfa) appWaits = true;
    return r;
  }
  let session = null; // { access_token, refresh_token, expires_at (ms), user: { id, email }, proof }
  let ticket = '';    // from the code being sent, for the code step (15 minutes)

  // PERSONAL OR A TEAM (2026-12-25; src/team-place.mjs): where this tab is, { id: the team, uid: this person's place there, person }.
  // Each tab keeps its own (a new one starts where the last one was). The proof sent with every call names the team, and the Worker
  // asks each time whether this person is in it. In the desktop app the app holds it, for its local chats too; what this page
  // remembers of it is only for its own scripts, which start before the app has answered.
  const PLACE_KEY = 'gf_in_team', PLACE_DESK = 'gf_in_team_app';
  const okPlace = (p) => (p && typeof p === 'object' && /^[0-9a-f]{12}$/.test(p.id) && typeof p.uid === 'string' && p.uid && typeof p.person === 'string' && p.person ? { id: p.id, uid: p.uid, person: p.person } : null);
  let place = null;
  const deskPlace = (() => { try { return DESK ? localStorage.getItem(PLACE_DESK) || '' : ''; } catch (e) { return ''; } })();
  function placeNow() {
    if (DESK) return session ? (okPlace(session.place) || {}).id || '' : deskPlace;
    return place && session && session.user && place.person === session.user.id ? place.id : '';
  }
  if (!DESK) try { const t = sessionStorage.getItem(PLACE_KEY); place = okPlace(JSON.parse(t === null ? localStorage.getItem(PLACE_KEY) || 'null' : t)); } catch (e) { place = null; }
  /** Go to a team ({ id, place }) or, with null, to Personal; then `to` opens. Throws what went wrong, in words; in the desktop app also
   *  with `jobs`, how many are working on this computer and would stop: nothing changed, and `stop` goes all the same. */
  async function goTo(team, to, stop) {
    // (Something unsaved on the page: asked before anything changes. `stop` comes after that question, so not twice.)
    const u = stop === true ? null : unsaved();
    if (u) { if (window.gfAccount) window.gfAccount.close(); if (!(await u.ask())) throw new Error('You stayed where you were. What you typed is still here.'); }
    going = true; try { await goNow(team, to, stop); } finally { going = false; }
  }
  async function goNow(team, to, stop) {
    if (DESK) {
      if (typeof DESK.setPlace !== 'function') throw new Error('Update Go Farther to use teams on this computer.');
      const r = await Promise.resolve(DESK.setPlace(team ? team.id : '', stop === true)).catch(() => null);
      if (r && r.ask) throw Object.assign(new Error('Work is still going on this computer.'), { jobs: r.ask });
      if (!r || !r.ok) throw new Error((r && r.error) || 'That didn\u2019t work. Try again.');
    } else {
      place = team ? okPlace({ id: team.id, uid: team.place, person: session && session.user && session.user.id }) : null;
      try { const t = JSON.stringify(place); sessionStorage.setItem(PLACE_KEY, t); localStorage.setItem(PLACE_KEY, t); } catch (e) { throw new Error('This browser has to keep a little data to use a team.'); }
    }
    letGo(); location.href = to || '/';
  }

  // WHAT IS NOT SAVED ON THE PAGE (2026-12-26; mate-skills.js, through coder.js PAGE.unsaved): asked about before the page is left for a
  // team, or because the account changed somewhere else. An account that changed can't be held back: until the person has let go of
  // what they typed, this page asks the server for nothing, so nothing of theirs is saved for somebody else.
  const unsaved = () => { const P = window.CoderPage; return (P && P.unsaved && P.unsaved()) || null; };
  const letGo = () => { const u = unsaved(); if (u) u.drop(); };
  let going = false, turned = null; // (`turned`: { go, was }: the page has to be left, `was` is whose it is)
  function turn(go, was) {
    if (going) letGo();
    if (turned) { turned.go = go; return; }
    const u = unsaved(); if (!u) return go();
    const t = turned = { go, was };
    u.ask((session ? 'Another account is signed in now.' : 'You are signed out now.') + ' What you typed here can’t be saved any more. Keep editing if you want to copy it first.').then((y) => {
      if (turned !== t) return; if (y) { letGo(); return t.go(); }
      const i = setInterval(() => { if (turned !== t) clearInterval(i); else if (!unsaved()) { clearInterval(i); t.go(); } }, 300);
    });
  }
  /** The same person is signed in again: the page goes on, and what they typed can be saved. */
  function turnedBack() { if (!turned || who() !== turned.was) return false; turned = null; ending = false; const u = unsaved(); if (u) u.hush(); return true; }

  const usable = (s) => (s && typeof s.access_token === 'string' && s.access_token && typeof s.proof === 'string' && s.proof ? s : null);
  let wasIn = false, leaving = false; // (signed in when this page opened, or since; signing out: see end() and signOut())
  function load() { if (DESK) return session; try { session = usable(JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')); } catch (e) { session = null; } return session; }
  function save(s) { session = usable(s); if (session) { wasIn = true; leaving = false; } if (DESK) return; try { if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session)); else localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  async function post(action, body, token, proof) {
    let r;
    try {
      r = await fetch('/api/auth/' + action, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(proof ? { 'x-coder-proof': proof } : {}) }, body: JSON.stringify(body || {}) });
    } catch (e) { throw new Error('Sign-in could not be reached. Check your connection.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const t = typeof d.error === 'string' ? d.error : ''; const err = new Error(plainSigninError(t) || t || 'Something went wrong'); err.ended = !!d.ended; err.restart = !!d.restart; err.status = r.status; throw err; }
    return d;
  }

  /** The email as it is sent: trimmed and lower case, or "" when it isn't one. The same rule, letter for letter, as the
   *  Worker's (coder/src/coder-email.mjs) and the desktop app's (coder/desktop/signin-rules.js), 2026-12-19. */
  // EMAIL-RULE-START
  function cleanEmail(s) {
    const e = String(s == null ? "" : s).trim().toLowerCase();
    if (!e || e.length > 254) return "";
    const at = e.lastIndexOf("@");
    if (at < 1 || at > 64) return "";
    const atom = "[\\p{L}\\p{M}0-9!#$%&'*+/=?^_`{|}~-]+", label = "[\\p{L}\\p{M}0-9](?:[\\p{L}\\p{M}0-9-]{0,61}[\\p{L}\\p{M}0-9])?";
    const rule = new RegExp("^" + atom + "(?:\\." + atom + ")*@(?:" + label + "\\.)+\\p{L}{2,24}$", "u");
    return rule.test(e) ? e : "";
  }
  // EMAIL-RULE-END
  /** Supabase's sign-in errors in plain words, "" for anything else. The same function, letter for letter, as the Worker's
   *  (coder/src/coder-signin-words.mjs) and the desktop app's (coder/desktop/signin-rules.js), 2026-12-20: the Worker
   *  already says them plainly; this is the website's safety net for an answer from an older Worker. */
  // SIGNIN-WORDS-START
  function plainSigninError(raw) {
    const s = String(raw == null ? "" : raw).toLowerCase().replace(/\s+/g, " ").trim();
    if (!s) return "";
    const secs = /request this after (\d+) seconds?/.exec(s);
    if (secs) { const n = Math.max(1, Number(secs[1])); return "Wait " + n + (n === 1 ? " second" : " seconds") + ", then send a new code."; }
    if (/totp|mfa_verification_failed|mfa_challenge_expired|mfa_factor_not_found/.test(s)) return "That code didn't work. Enter the newest code from your authenticator app.";
    if (/session_not_found|session from session_id|refresh token not found|invalid refresh token|invalid jwt|bad_jwt/.test(s)) return "Sign in again.";
    if (/otp_expired|token has expired|expired or is invalid|invalid or has expired|invalid otp|invalid token|token not found|user not found|invalid login|otp has expired/.test(s)) return "That code isn't right. Check it, or send a new one.";
    if (/rate limit|rate_limit|too many requests|over_request|over_email_send|over_sms_send/.test(s)) return "Too many codes right now. Wait a few minutes, then try again.";
    if (/email_not_confirmed|email not confirmed/.test(s)) return "This email isn't confirmed yet. Send a new code and enter it.";
    if (/email_address_invalid|unable to validate email|email address .*is invalid|invalid format/.test(s)) return "Enter a valid email.";
    if (/user_banned|user is banned/.test(s)) return "This account can't sign in.";
    if (/signup_disabled|otp_disabled|signups not allowed|email_provider_disabled|email logins are disabled|email_address_not_authorized|address not authorized/.test(s)) return "Sign-in by email isn't open to this address.";
    if (/error sending|smtp|unexpected_failure/.test(s)) return "The code could not be sent. Try again in a minute.";
    return "";
  }
  // SIGNIN-WORDS-END
  /** A code is emailed (a new email's first code also makes its account); the ticket is kept for the code step. A broken
   *  address ("a@b..com") is refused here, before anything is sent. */
  // (THROUGH THEIR COMPANY, 2026-12-25: the server answers { step: "company", domain } for an address whose team signs in there;
  //  `mail`: a code all the same. An older desktop app or Worker just sends the code.)
  async function sendCode(email, mail) {
    const e = cleanEmail(email);
    if (!e) { const err = new Error('Enter a valid email.'); err.status = 400; throw err; }
    if (APP) return appDo('sendCode', { email: e, company: !mail });
    const d = await post('signin', { email: e, ...(mail ? {} : { company: true }) }); if (d.step === 'company') return d; ticket = d.ticket || ''; return d;
  }
  /** The emailed code, with the ticket → signed in, with the proof. */
  async function verifyCode(email, code, type) {
    if (APP) { const r = await appDo('verify', { code }); return r.mfa ? null : appLoads(); }
    const d = await post('verify', { email, code, type, ticket });
    save({ ...d.session, proof: d.proof });
    if (!session) throw new Error('Sign-in did not finish. Try again.');
    ticket = '';
    await arrived();
    return session;
  }

  // TWO-FACTOR (2026-12-19; coder/src/coder-twofactor.mjs): an account with an authenticator app turned on is kept with `mfa`
  // after the email code or Google / GitHub, until its six digits are entered; until then the page shows the code step, not
  // Coder. TRUST THIS COMPUTER FOR 30 DAYS: this browser's own key pair (ECDSA P-256), its private key made non-extractable and
  // kept in IndexedDB, so no script can read it out; only the public key is sent. The Worker's trust (kept in localStorage)
  // names that key, and at a later sign-in this browser signs the new session with it to get a pass for that session.
  const TRUST_KEY = 'gf_trust_v1';
  const subtle = (typeof crypto !== 'undefined' && crypto.subtle) || null;
  function idb(mode, fn) {
    return new Promise((ok, no) => {
      if (typeof indexedDB === 'undefined') return no(new Error('no IndexedDB'));
      const r = indexedDB.open('gf-device', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('keys');
      r.onerror = () => no(r.error);
      r.onsuccess = () => { const tx = r.result.transaction('keys', mode); const q = fn(tx.objectStore('keys')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); };
    });
  }
  /** This browser's key: { priv (a CryptoKey that can't be read out), pub (SPKI, base64url) }, made once; null when it can't. */
  async function deviceKey() {
    if (!subtle) return null;
    try {
      const had = await idb('readonly', (st) => st.get('k'));
      if (had && had.priv && had.pub) return had;
      const k = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      const d = { priv: k.privateKey, pub: b64(await subtle.exportKey('spki', k.publicKey)) };
      await idb('readwrite', (st) => st.put(d, 'k'));
      return d;
    } catch (e) { return null; }
  }
  const trusts = () => { try { return JSON.parse(localStorage.getItem(TRUST_KEY) || '{}') || {}; } catch (e) { return {}; } };
  function keepTrust(uid, t) { try { const all = trusts(); if (t) all[uid] = t; else delete all[uid]; localStorage.setItem(TRUST_KEY, JSON.stringify(all)); } catch (e) {} }
  const sidOf = (tok) => { try { const p = String(tok || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p + '==='.slice((p.length + 3) % 4))).session_id || ''; } catch (e) { return ''; } };
  /** A trusted browser's pass for this session → the proof with it, or ''. */
  async function useTrust(s) {
    const uid = s && s.user && s.user.id;
    const t = uid ? trusts()[uid] : '';
    const sid = sidOf(s && s.access_token);
    if (!t || !sid) return '';
    const d = await deviceKey();
    if (!d) return '';
    const at = Date.now();
    try {
      const sig = b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, d.priv, new TextEncoder().encode('go-farther-trust-v1\n' + sid + '\n' + uid + '\n' + at)));
      const r = await post('mfa/trust', { trust: t, key: d.pub, at, sig }, s.access_token, String(s.proof).split('.')[0]);
      return typeof r.proof === 'string' ? r.proof : '';
    } catch (e) { if (e && e.status === 403) keepTrust(uid, ''); return ''; }
  }
  /** Just signed in: does this account still need its code? A trusted browser gets its pass; otherwise `mfa` is kept. */
  async function arrived() {
    const s = session;
    if (!s) return;
    let st = null;
    try { st = await post('mfa/status', {}, s.access_token, s.proof); } catch (e) { st = null; }
    if (!st || !st.needed) return;
    const p = await useTrust(s);
    save(p ? { ...s, proof: p, mfa: false } : { ...s, mfa: true });
  }
  /** The six digits from the authenticator app (and the trust switch) → signed in. */
  async function mfaVerify(code, trust) {
    if (APP) { await appDo('mfaVerify', { code, trust }); return appLoads(); }
    const over = () => { save(null); const e = new Error('Sign in again.'); e.restart = true; return e; };
    const s = session;
    if (!s || !s.mfa) throw over();
    const d = trust ? await deviceKey() : null;
    // (The step may have waited for hours: its token is renewed first, and once more when it is refused. Only a session that
    //  really ended goes back to the email.)
    let r = null;
    for (let i = 0; !r; i++) {
      if (!(await accessToken())) throw over();
      const t = session.access_token;
      try { r = await post('mfa/verify', { code, ...(d ? { trust: { key: d.pub } } : {}) }, t, session.proof); }
      catch (e) {
        if (e.status === 409 && session) { save({ ...session, mfa: false }); return session; } // (turned off elsewhere meanwhile: no code is needed)
        if (e.status !== 401) throw e;
        const n = i ? null : await refresh(t);
        if (i || !session) throw over();
        if (!n) throw new Error('Sign-in could not be checked. Try again in a minute.');
      }
    }
    if (d && typeof r.trust === 'string' && r.trust) keepTrust(s.user.id, r.trust);
    save({ ...r.session, proof: r.proof });
    if (!session) throw new Error('Sign-in did not finish. Try again.');
    return session;
  }
  let stepLate = false; // (another tab found that the code is needed, while this one shows Coder)
  /** Coder refused this session for two-factor: a trusted browser's pass, or back to the code step. → true when it may go on. */
  async function needMfa() {
    if (DESK) { try { return (await DESK.mfa()) === true; } catch (e) { return false; } }
    const s = session;
    if (!s) return false;
    if (s.mfa) { if (stepLate) location.reload(); return false; }
    const p = await useTrust(s), now = session;
    // (Renewed, signed out or signed in anew while that was asked: what is kept now is never put back to the older one.)
    if (!now || sidOf(now.access_token) !== sidOf(s.access_token)) return !!now;
    if (p) { save({ ...now, proof: p }); return true; }
    save({ ...now, mfa: true });
    location.reload();
    return false;
  }

  // TWO-FACTOR IN THE PROFILE, ON THE WEBSITE AND THE PHONE (2026-12-24): the desktop app does these steps itself
  // (desktop/account.js twoFactor); here the page asks the same routes with its own session, and keeps the new one a right code
  // gives. Every check stays the server's. One at a time with a renewal, which would use the token this replaces.
  const locked = (f) => (navigator.locks && navigator.locks.request ? navigator.locks.request('gf-token-refresh', f) : f());
  async function tfAsk(action, body, keeps) {
    if (DESK) return { error: 'Two-factor is in the desktop app’s Profile.' };
    if (!(await accessToken())) return { error: 'Sign in again.' };
    return locked(async () => {
      const s = load(); if (!s || s.mfa) return { error: 'Sign in again.' };
      try {
        const d = await post('mfa/' + action, body, s.access_token, s.proof);
        if (!keeps) return d;
        if (!usable({ ...d.session, proof: d.proof })) return { error: 'Something went wrong. Try again.' };
        save({ ...d.session, proof: d.proof }); return { ok: true };
      } catch (e) { return { error: e.message }; }
    });
  }
  const twoFactor = {
    status: () => tfAsk('status', {}).then((d) => (d.error ? d : { on: d.on === true })),
    enroll: () => tfAsk('enroll', {}),
    enable: (factorId, code) => tfAsk('enable', { factorId, code }, true),
    disable: (code) => tfAsk('off', { code }, true),
  };

  // SIGN IN WITH APPLE, GOOGLE OR GITHUB (2026-12-11; the Worker's side: src/coder-oauth.mjs). The page makes a secret,
  // keeps it here, and sends only its SHA-256 to the start; the finished sign-in is handed out only with the secret.
  const OAUTH_KEY = 'gf_oauth_k';
  const b64 = (bytes) => { let t = ''; for (const b of new Uint8Array(bytes)) t += String.fromCharCode(b); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  /** A secret kept here for the claim, 10 minutes → its SHA-256, which is all that is sent. */
  async function oauthKeep() {
    const k = b64(crypto.getRandomValues(new Uint8Array(32)));
    try { localStorage.setItem(OAUTH_KEY, JSON.stringify({ k, x: Date.now() + 10 * 60 * 1000 })); } catch (e) { throw new Error('Sign-in needs this browser to keep a little data. Use email instead.'); }
    return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)));
  }
  /** The company's own sign-in page, for an email or a domain → its address ('' when the desktop app opened the browser). */
  async function ssoStart(who, from) {
    if (APP) { await appDo('sso', { email: who.email || 'a@' + who.domain }); return ''; }
    const d = await post('sso/start', { ...who, h: await oauthKeep(), from });
    if (!/^https:\/\//.test(d.url || '')) throw new Error('Something went wrong. Try again.');
    return d.url;
  }
  const oauthWaiting = () => { try { return Date.now() < JSON.parse(localStorage.getItem(OAUTH_KEY)).x; } catch (e) { return false; } };
  /** The address that starts the provider's sign-in. */
  async function oauthStart(provider, desktop) {
    if (APP) { await appDo('oauth', { provider }); return ''; } // (the app opened the browser)
    const h = await oauthKeep();
    return '/api/auth/oauth/start?' + new URLSearchParams({ provider, h, from: desktop ? 'desktop' : 'web' }).toString();
  }
  /** The finished sign-in (its one-time id from the address) → signed in, with the proof. */
  async function oauthClaim(id) {
    if (APP) throw new Error('Sign-in didn\u2019t finish. Try again.'); // (the app takes the ones it started; this one was from before it was opened)
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(OAUTH_KEY) || 'null'); localStorage.removeItem(OAUTH_KEY); } catch (e) { kept = null; }
    if (!kept || typeof kept.k !== 'string' || !(Date.now() < kept.x)) throw new Error('Sign-in didn\u2019t finish. Try again.');
    const d = await post('oauth/claim', { id, k: kept.k });
    save({ ...d.session, proof: d.proof });
    if (!session) throw new Error('Sign-in didn\u2019t finish. Try again.');
    // (Signed in through a company: that opens one team, and this page is in it from the start.)
    if (d.place) { place = okPlace({ ...d.place, person: session.user && session.user.id }); try { const t = JSON.stringify(place); sessionStorage.setItem(PLACE_KEY, t); localStorage.setItem(PLACE_KEY, t); } catch (e) { /* for as long as the page is open */ } }
    await arrived();
    return session;
  }

  // ONE REFRESH AT A TIME, across tabs too: two refreshes with the same token
  // would end the session everywhere. `refused`: the token Coder just refused,
  // renewed even when it looks fresh (a clock running behind), unless another
  // tab already did.
  let refreshing = null;
  function refresh(refused) {
    // (In the desktop app: the app renews, once for everyone; what it hands back is kept.)
    if (DESK) return Promise.resolve().then(() => DESK.refresh(refused || '')).then((s) => { const had = who(); session = usable(s); if (had && !session) turn(() => location.reload(), had); return session; }, () => session);
    if (!session || !session.refresh_token) return Promise.resolve(null);
    if (refreshing) return refreshing;
    const run = async () => {
      const stored = load();
      if (stored && stored.expires_at - Date.now() > 60000 && stored.access_token !== refused) return stored;
      if (!stored || !stored.refresh_token) return null;
      // The proof goes along; the Worker hands it back while it is valid. What
      // the Worker returns is kept: no proof back means sign in again.
      try { const d = await post('refresh', { refresh_token: stored.refresh_token, proof: stored.proof }); save({ ...d.session, proof: d.proof, ...(stored.mfa ? { mfa: true } : {}) }); return session; }
      catch (e) {
        const now = load();
        if (now && now.refresh_token !== stored.refresh_token) return now; // another tab already did it
        if (e.ended) save(null);
        return null;
      }
    };
    refreshing = (navigator.locks && navigator.locks.request ? navigator.locks.request('gf-token-refresh', run) : run()).finally(() => { refreshing = null; });
    return refreshing;
  }
  async function accessToken() {
    if (!session || turned) return null;
    if (!session.expires_at || Date.now() > session.expires_at - 60000) await refresh();
    return session ? session.access_token : null;
  }
  // (L-server-16: an old token is renewed first, so the logout really ends the session; the answer is read and tried
  // again once. Answers false when the server did not confirm, so the page can say so.)
  async function signOut() {
    // (The words left in the boxes, kept on the device by the apps, go too, and the page keeps none from here: placeKeep in coder.js. 2026-12-30. So do the connectors' answers a page kept: page-view.js, 2026-12-31.)
    window.gfLeft = true; try { for (const st of [localStorage, sessionStorage]) for (const k of Object.keys(st)) if (/^(?:gfMcp:|gf_(?:(?:place_app|place_mate_app|mg_box)$|(?:place|place_mate|place_app|place_mate_app|mg_box):|msg_))/.test(k)) st.removeItem(k); } catch (e) { /* none kept */ }
    // (In the desktop app: signed out everywhere, by the app.)
    if (DESK) { let r = true; try { r = await DESK.signOut(); } catch (e) { r = false; } session = null; appWaits = false; return r !== false; }
    let token = null;
    try { token = await accessToken(); } catch (e) { token = session && session.access_token; }
    const proof = session && session.proof;
    leaving = true;
    save(null);
    try { sessionStorage.removeItem(PLACE_KEY); localStorage.removeItem(PLACE_KEY); } catch (e) { /* tied to the person anyway */ }
    if (!token) return true;
    for (let i = 0; i < 2; i++) {
      try { const d = await post('logout', {}, token, proof); if (d && d.revoked !== false) return true; } catch (e) {}
    }
    return false;
  }

  // THE SESSION ENDED ON THE SERVER (the audit, 2026-11-06: the page stayed
  // stuck when a session ended on another device): it is ended here too and the
  // page goes back to sign-in, once, however many calls were refused. The page
  // reloads only when this browser really forgot the session, so it never loops.
  let ending = false;
  function end() {
    // (Signed out by the person: a call still on its way is refused then, and that is no news: no “Sign in again.”)
    if (ending || turned || (leaving && !session)) return;
    // (In the desktop app: the app checks with Coder's server; it signs out everywhere only when the session really ended.)
    if (DESK) { ending = true; refresh(session && session.access_token).finally(() => { ending = false; }); return; }
    ending = true;
    const had = who();
    save(null);
    const kept = load();
    session = null;
    if (kept) return; // this browser would bring it back after a reload: no reload
    // A page opened signed out already shows the sign-in card: reloading it would only open it signed out again, and a
    // call made there without a token would end it again, a loop (2026-12-10, about four reloads a second). No reload.
    if (!wasIn) { ending = false; return; }
    try { sessionStorage.setItem(AGAIN_KEY, '1'); } catch (e) {}
    turn(() => location.reload(), had);
  }
  /** True once after `end()`: the sign-in card says "Sign in again." */
  function justEnded() {
    try { const v = sessionStorage.getItem(AGAIN_KEY); sessionStorage.removeItem(AGAIN_KEY); return v === '1'; } catch (e) { return false; }
  }

  // Another tab signed in or out, or as someone else (2026-12-22: the page went on showing the first account's chats): follow it.
  const who = () => (session ? String((session.user && session.user.id) || 'yes') : '');
  window.addEventListener('storage', (e) => {
    if (DESK || e.key !== SESSION_KEY) return;
    const had = who(), waited = !!session && !!session.mfa;
    try { session = usable(e.newValue ? JSON.parse(e.newValue) : null); } catch (err) { session = null; }
    // (The two-factor code entered in another tab opens this one too. Asked for there, this one goes to the step at its next call.)
    if (session && !waited && session.mfa) stepLate = true;
    if (turnedBack()) return;
    if (had !== who() || (waited && session && !session.mfa)) turn(() => location.reload(), had);
  });


  load();
  // BACK FROM A CONNECTOR'S SIGN-IN, WHERE IT WAS BEGUN (2026-12-30): a service may end it in a new tab, and a new tab opens where the last one
  // was, so Personal said "Signed in" of what went to the team. `at`: whose list it went to, `by`: whose place in a team that is. This tab goes there; somebody else's is nothing to say here.
  // (A pressed notification says so too, 2026-12-31: a team's chat was looked for in Personal, and another chat opened. coder-push.mjs deviceHomes.)
  if (!DESK) try {
    const u = new URL(location.href); let at = u.searchParams.get('at') || ''; const me = (session && session.user && session.user.id) || '', t = /^([0-9a-f]{8})-([0-9a-f]{4})-8[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/.exec(at);
    if (at && me && at !== (placeNow() ? place.uid : me)) {
      if (at === me || (t && u.searchParams.get('by') === me)) { place = t ? okPlace({ id: t[1] + t[2], uid: at, person: me }) : null; sessionStorage.setItem(PLACE_KEY, JSON.stringify(place)); }
      else { history.replaceState(null, '', location.pathname); at = ''; }
    }
    // (Said once: left in the address, it would bring the tab back from Personal at its next load.)
    if (at && me && !u.searchParams.get('connector')) { u.searchParams.delete('at'); u.searchParams.delete('by'); history.replaceState(null, '', u.pathname + u.search); }
  } catch (e) { /* the page opens where this tab was */ }
  // (The desktop app's session, asked for once at the start; app.js waits for it. Then every change: a renewed token is kept;
  //  signed in or out reloads the page, as a sign-in in another tab does on the web.)
  const ready = DESK ? Promise.resolve().then(() => DESK.get()).then((s) => { session = usable(s); }, () => { session = null; }).then(async () => {
    if (!APP || session) return;
    const st = await Promise.resolve(APP.signin('state')).catch(() => null) || {};
    appWaits = st.mfa === true; appNote = String(st.note || '');
  }).then(() => {
    // (The scripts that started before the app answered used the place this page remembered: another one now, and it loads once more.)
    if (!session || placeNow() === deskPlace) return;
    try { localStorage.setItem(PLACE_DESK, placeNow()); } catch (e) { return; }
    location.reload(); return new Promise(() => {});
  }) : Promise.resolve();
  if (DESK) {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {} // (the page's own sign-in from before: the app's is used now)
    // (Signed out with the sign-in card here: at the page's start, not at the Settings or chat that was open.)
    DESK.onChange((s) => { const had = who(); session = usable(s); if (turnedBack() || had === who()) return; turn(() => { if (APP && !session) location.href = '/'; else location.reload(); }, had); });
  }
  if (session) wasIn = true;
  // A STORED SESSION THIS PAGE CANNOT USE (no proof: from before 2026-11-06) is
  // removed, not just ignored. A tab still open on the old page then reloads into
  // this one at once, instead of renewing the session without a proof later and
  // signing this tab out (the audit, 2026-11-06, after review).
  try { if (!session && localStorage.getItem(SESSION_KEY)) localStorage.removeItem(SESSION_KEY); } catch (e) {}
  return {
    ready, inApp: !!DESK, appSignin: !!APP,
    /** What the app's sign-in card says once: 'deleted' or 'unconfirmed'. */
    appNote: () => { const n = appNote; appNote = ''; return n; },
    /** A browser's sign-in came back needing its two-factor code, or didn't finish; or a sign-out wasn't confirmed. */
    onApp: (fn) => { if (APP && APP.onSignin) APP.onSignin((v) => { if (v.mfa) appWaits = true; fn(v); }); },
    sendCode, verifyCode, oauthStart, oauthClaim, oauthWaiting, ssoStart, refresh, accessToken, signOut, end, justEnded, mfaVerify, needMfa, twoFactor, cleanEmail,
    isSignedIn: () => !!session && !session.mfa,
    /** Signed in, waiting for the two-factor code. */
    mfaPending: () => appWaits || (!!session && !!session.mfa),
    /** (With the team's id when this tab is in a team. In the app its session has it already.) */
    proof: () => (session && session.proof ? session.proof + (!DESK && placeNow() ? '~' + placeNow() : '') : ''),
    /** The team this tab is in, or ''. */
    team: placeNow, goTo, canTeam: !DESK || typeof DESK.setPlace === 'function',
    email: () => (session && session.user && session.user.email) || '',
    /** The person, the same one in Personal and in every team. */
    person: () => (session && ((session.place || {}).person || (session.user && session.user.id))) || '',
    userId: () => (!DESK && placeNow() ? place.uid : (session && session.user && session.user.id) || ''),
    // (For the settings screen's Profile, 2026-12-11: the name the account gave, and how it signed in, when known.)
    name: () => { const u = (session && session.user) || {}; const m = u.user_metadata || {}; return String(m.full_name || m.name || m.user_name || u.name || '').trim(); },
    provider: () => { const m = (session && session.user && session.user.app_metadata) || {}; return String(m.provider || '').toLowerCase(); },
  };
})();

window.Auth = Auth;
