// ONE SIGN-IN FOR THE WHOLE APP (owner, 2026-12-19: "the sign in will be through the voice, not through Coder"; voice first,
// stage 2). The main process holds the signed-in session: the voice view's card signs in through here (email and the 6-digit
// code, or Google / GitHub in the computer's browser), the voice asks Coder's Worker for its own voice token with it, and
// Coder's page is handed the same session (preload.js `account`), so there is no second sign-in inside Coder.
//
// The same Worker routes as the page's sign-in (coder/src/coder-signin.mjs, coder-oauth.mjs); the rate limits stay the
// Worker's. The session is kept on this computer encrypted with the system's own keychain (Electron safeStorage), in the app's
// own folder; when the system can't encrypt it is kept in memory only, never written in the clear. Tokens are never logged.
// Only this process renews the session (one renewal at a time: two renewals with the same token would end it everywhere); the
// page asks here instead of renewing its own.
"use strict";

const crypto = require("node:crypto");
const nodePath = require("node:path");
const SI = require("./voice-signin");
const { writeWhole } = require("./keep-file.js");

const NET = "Sign-in could not be reached. Check your connection.";
const OAUTH_MS = 10 * 60 * 1000;
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const usable = (s) => (s && typeof s === "object" && typeof s.access_token === "string" && s.access_token && typeof s.proof === "string" && s.proof ? s : null);
/** Whose session it is. */
const uidOf = (s) => String((s && s.user && s.user.id) || "");
/** The session id inside a Supabase access token (its middle part), or "". */
function sidOf(token) {
  try { const c = JSON.parse(Buffer.from(String(token || "").split(".")[1] || "", "base64url").toString("utf8")); return c && typeof c.session_id === "string" ? c.session_id : ""; } catch { return ""; }
}
/** What this computer signs for its two-factor pass: the same text as coder/src/coder-auth.mjs trustText. */
const trustText = (sid, uid, at) => "go-farther-trust-v1\n" + sid + "\n" + uid + "\n" + at;

/** What the Worker hands back ({ session, proof }) as kept here: the tokens, when they end, who it is, the proof. */
function fromWorker(d, name) {
  const s = d && d.session;
  if (!s || typeof s.access_token !== "string") return null;
  const u = s.user || {};
  return usable({
    access_token: s.access_token, refresh_token: String(s.refresh_token || ""), expires_at: Number(s.expires_at) || 0,
    user: { id: String(u.id || ""), email: String(u.email || ""), ...(u.name ? { name: String(u.name).slice(0, 80) } : {}) },
    proof: String((d && d.proof) || ""), ...(name ? { name } : {}),
    // (Signed in through a company: that opens one team, and the app is in it from the start.)
    ...(d.place && /^[0-9a-f]{12}$/.test(d.place.id) && /^[0-9a-f-]{36}$/.test(String(d.place.uid || "")) ? { place: { id: d.place.id, uid: d.place.uid } } : {}),
  });
}

/**
 * makeAccount({ server, file, fs, safeStorage, fetchFn, now, onChange }):
 *   server   "https://gofarther.dev" (no trailing slash)
 *   file     where the encrypted session is kept (userData/account.bin)
 *   onChange called with "in", "out", "renewed" or "deleted" (the account was deleted: signed out too) when the session changes
 */
function makeAccount({ server, file, deviceFile, fs, safeStorage, fetchFn, now = () => Date.now(), random = (n) => crypto.randomBytes(n), onChange = () => {}, waitMs = 30_000, renewMs = 5000 }) {
  const base = String(server || "").replace(/\/+$/, "");
  const canSeal = () => { try { return !!safeStorage && safeStorage.isEncryptionAvailable(); } catch { return false; } };
  let session = (() => {
    try { if (!canSeal() || !fs.existsSync(file)) return null; return usable(JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))); } catch { return null; }
  })();
  let pending = null; // the email step: { email, ticket, type }
  let oauth = null;   // a provider's sign-in open in the browser: { k, provider, x }
  let refreshing = null;
  // TWO-FACTOR (2026-12-19; coder/src/coder-twofactor.mjs): a session from Google, GitHub or the email code whose account has an
  // authenticator app turned on is kept with `mfa: true` until its code is entered: until then the app is signed out (no Coder,
  // no voice, no page session) and the card asks for the code.
  //
  // TRUST THIS COMPUTER FOR 30 DAYS: this computer's own key pair (ECDSA P-256), made once and kept sealed with the system's
  // keychain (safeStorage) in device.bin, next to the session but apart from it, so signing out keeps it. Only the public key ever
  // leaves; the Worker's trust names its SHA-256. At a later sign-in this computer signs that session with its private key, and
  // the Worker hands back a pass for that one session. Without safeStorage nothing is trusted (the code is asked each time).
  const devFile = deviceFile || nodePath.join(nodePath.dirname(file), "device.bin");
  function device(make = true) {
    if (!canSeal()) return null;
    let d = null;
    try { if (fs.existsSync(devFile)) d = JSON.parse(safeStorage.decryptString(fs.readFileSync(devFile))); } catch { d = null; }
    if (!d || typeof d.priv !== "string" || typeof d.pub !== "string") {
      if (!make) return null; // (only the trust switch makes a key)
      const k = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      d = { priv: k.privateKey.export({ type: "pkcs8", format: "pem" }), pub: b64url(k.publicKey.export({ type: "spki", format: "der" })), trust: {} };
      if (!saveDevice(d)) return null;
    }
    if (!d.trust || typeof d.trust !== "object") d.trust = {};
    return d;
  }
  function saveDevice(d) { try { writeWhole(devFile, safeStorage.encryptString(JSON.stringify(d)), { fsx: fs, mode: 0o600 }); return true; } catch { return false; } }
  /** This computer's trust for this account, used for this session: the session with its pass, or null (the code is needed). */
  async function useTrust(s) {
    const d = device(false);
    const t = d && s && s.user ? d.trust[s.user.id] : "";
    const sid = s ? sidOf(s.access_token) : "";
    if (!t || !sid) return null;
    const at = now();
    let sig;
    try { sig = b64url(crypto.sign("sha256", Buffer.from(trustText(sid, s.user.id, at)), { key: d.priv, dsaEncoding: "ieee-p1363" })); } catch { return null; }
    try {
      const r = await post("/api/auth/mfa/trust", { trust: t, key: d.pub, at, sig }, { token: s.access_token, proof: String(s.proof).split(".")[0] });
      return typeof r.proof === "string" && r.proof ? { ...s, proof: r.proof, mfa: false } : null;
    } catch (e) {
      // (No longer trusted: run out, or two-factor turned off and on again. Forgotten; the code is asked.)
      if (e && e.status === 403) { delete d.trust[s.user.id]; saveDevice(d); }
      return null;
    }
  }
  /** Just signed in (`s`): does this account still need its two-factor code? A trusted computer gets its pass; otherwise the
   *  session is kept waiting for the code (`mfa`), and the app stays signed out. → { ok } or { ok, mfa: true }. */
  async function arrived(s) {
    let st = null;
    try { st = await post("/api/auth/mfa/status", {}, { token: s.access_token, proof: s.proof }); } catch { st = null; }
    if (!st || !st.needed) { set(s, "in"); return { ok: true }; }
    const t = await useTrust(s);
    if (t) { set(t, "in"); return { ok: true }; }
    set({ ...s, mfa: true }, "mfa");
    return { ok: true, mfa: true };
  }
  /** The six digits from the authenticator app → signed in. `trust`: this computer is trusted for 30 days. */
  async function mfaVerify(code, trust) {
    if (!session || !session.mfa) return { error: "Sign in first.", restart: true };
    const c = SI.digitsOf(code);
    if (c.length !== SI.CODE_LEN) return { error: "Enter the 6-digit code from your authenticator app." };
    const d = trust ? device() : null;
    let s = null;
    const ask = async () => { s = session; return post("/api/auth/mfa/verify", { code: c, ...(d ? { trust: { key: d.pub } } : {}) }, { token: s.access_token, proof: s.proof }); };
    try {
      // (The step may have waited for hours: its token is renewed first, and once more when it is refused.)
      await refresh();
      if (!session) return { error: "Sign in again.", restart: true };
      let r;
      try { r = await ask(); }
      catch (err) {
        if (!err || err.status !== 401) throw err;
        await refresh(s.access_token);
        if (!session) return { error: "Sign in again.", restart: true };
        if (session === s) return { error: "Sign-in could not be checked. Try again in a minute." };
        r = await ask();
      }
      const n = fromWorker(r, s.name);
      if (!n) return { error: "Sign-in didn't finish. Try again." };
      if (d && typeof r.trust === "string" && r.trust) { d.trust[n.user.id] = r.trust; saveDevice(d); }
      set(n, "in");
      return { ok: true };
    } catch (err) {
      if (err && err.status === 409 && session) { set({ ...session, mfa: false }, "in"); return { ok: true }; } // (turned off elsewhere meanwhile: no code is needed)
      if (err && err.status === 401) set(null, "out"); // (the session itself ended: sign in again)
      return fail(err);
    }
  }
  /** Coder's Worker said this session needs its code (turned on elsewhere, or the trust ran out): the trust is tried once, else
   *  the app goes back to the code step. → true when the session may go on (with its new pass). */
  async function needCode() {
    const s = session;
    if (!s || s.mfa) return false;
    const t = await useTrust(s);
    if (session !== s) return false;
    if (t) { set(t, "renewed"); return true; }
    set({ ...s, mfa: true }, "mfa");
    return false;
  }
  /** Coder's page was refused for two-factor: checked here (the page has no say in it). */
  async function checkCode() {
    const s = session;
    if (!s || s.mfa) return false;
    let st = null;
    try { st = await post("/api/auth/mfa/status", {}, { token: s.access_token, proof: s.proof }); } catch { return true; }
    return st && st.needed ? needCode() : true;
  }

  function persist() {
    try {
      if (!session) { fs.rmSync(file, { force: true }); return; }
      if (!canSeal()) return; // (kept in memory only: never in the clear)
      // (Written whole: it is renewed every hour, and a computer that stopped in the middle asked for a new sign-in. 2026-12-26.)
      writeWhole(file, safeStorage.encryptString(JSON.stringify(session)), { fsx: fs, mode: 0o600 });
    } catch { /* not kept: signed in until the app quits */ }
  }
  function set(s, kind) {
    const was = session;
    session = usable(s);
    // (The place goes on with the same person's renewed session, never with somebody else's.)
    if (session && session.place === undefined && was && was.place && uidOf(was) === uidOf(session)) session = { ...session, place: was.place };
    persist();
    const k = kind || (!was && session ? "in" : was && !session ? "out" : session ? "renewed" : "");
    if (k) { try { onChange(k); } catch { /* the listener's own problem */ } }
  }

  async function post(path, body, auth) {
    let r;
    try {
      r = await fetchFn(base + path, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer " + auth.token, "x-coder-proof": auth.proof } : {}) }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(waitMs) });
    } catch { const e = new Error(NET); e.offline = true; throw e; }
    const d = await r.json().catch(() => ({}));
    // (Never Supabase's own words, 2026-12-20: a known one from an older Worker is put plainly here too.)
    if (!r.ok) { const t = typeof d.error === "string" ? d.error : ""; const e = new Error(SI.plainSigninError(t) || t || "Something went wrong. Try again."); e.ended = !!d.ended; e.restart = !!d.restart; e.status = r.status; throw e; }
    return d;
  }
  const fail = (e) => ({ error: (e && e.message) || "Something went wrong. Try again.", ...(e && e.restart ? { restart: true } : {}) });

  // ── THE EMAIL AND ITS CODE ──
  /** A code is emailed (a new email's first code also makes its account). */
  // (`company`: the page knows the step where an address's company signs its people in, 2026-12-25; the voice view's card asks for a code.)
  async function sendCode(email, company = false) {
    const e = SI.cleanEmail(email);
    if (!e) return { error: "Enter a valid email." };
    try {
      const d = await post("/api/auth/signin", { email: e, ...(company ? { company: true } : {}) });
      if (d.step === "company") return { ok: true, email: e, step: "company", domain: String(d.domain || "") };
      pending = { email: e, ticket: String(d.ticket || ""), type: String(d.type || "email") };
      return { ok: true, email: e };
    } catch (err) { return fail(err); }
  }
  const resend = () => (pending ? sendCode(pending.email) : Promise.resolve({ error: "Enter your email first." }));
  /** Use another email: the code step is dropped. */
  function back() { pending = null; return { ok: true }; }
  /** The emailed code → signed in. */
  async function verify(code) {
    if (!pending) return { error: "Enter your email first.", restart: true };
    const c = SI.digitsOf(code);
    if (c.length !== SI.CODE_LEN) return { error: "Enter the 6-digit code from the email." };
    try {
      const d = await post("/api/auth/verify", { email: pending.email, code: c, type: pending.type, ticket: pending.ticket });
      const s = fromWorker(d);
      if (!s) return { error: "Sign-in didn't finish. Try again." };
      pending = null; oauth = null;
      return await arrived(s);
    } catch (err) { if (err.restart) pending = null; return fail(err); }
  }

  // ── GOOGLE AND GITHUB, IN THE COMPUTER'S BROWSER ──
  // The same as the page's (auth.js oauthStart): a secret kept here, only its SHA-256 sent to the start; the finished sign-in
  // comes back through gofarther://signin?id=… and is taken only with the secret, so a link from anywhere else signs nobody in.
  function oauthStart(provider) {
    // (Apple: on the page's card, on a Mac; the voice view's card has Google and GitHub.)
    if (provider !== "apple" && !SI.PROVIDERS.includes(provider)) return { error: "That sign-in isn't offered." };
    const k = b64url(random(32));
    oauth = { k, provider, x: now() + OAUTH_MS };
    const h = b64url(crypto.createHash("sha256").update(k).digest());
    return { url: base + "/api/auth/oauth/start?" + new URLSearchParams({ provider, h, from: "desktop" }).toString(), provider };
  }
  /** Their company's sign-in (2026-12-25): the server says where, for an address whose team signs in there; back as above. */
  async function ssoStart(email) {
    const e = SI.cleanEmail(email), k = b64url(random(32));
    if (!e) return { error: "Enter a valid email." };
    try {
      const d = await post("/api/auth/sso/start", { email: e, h: b64url(crypto.createHash("sha256").update(k).digest()), from: "desktop" });
      oauth = { k, provider: "company", x: now() + OAUTH_MS };
      return { url: String(d.url || "") };
    } catch (err) { return fail(err); }
  }
  function oauthCancel() { oauth = null; return { ok: true }; }
  const oauthWaiting = () => !!oauth && now() < oauth.x;
  async function oauthClaim(id) {
    const o = oauth; oauth = null;
    if (!o || !(now() < o.x)) return { error: "Sign-in didn't finish. Try again." };
    try {
      const s = fromWorker(await post("/api/auth/oauth/claim", { id: String(id || ""), k: o.k }));
      if (!s) return { error: "Sign-in didn't finish. Try again." };
      pending = null;
      return await arrived(s);
    } catch (err) { return fail(err); }
  }

  // ── THE SESSION ──
  /** A fresh session when it is about to end (or `refused`, the token Coder just refused). Kept when the renewal only failed
   *  for now (no network); forgotten when the Worker says it ended or gives no proof back. */
  function refresh(refused) {
    if (!session || !session.refresh_token) return Promise.resolve(session);
    if (refreshing) return refreshing;
    const run = async () => {
      const s = session;
      if (s.expires_at - now() > 60000 && s.access_token !== refused) return s;
      try {
        const d = await post("/api/auth/refresh", { refresh_token: s.refresh_token, proof: s.proof });
        if (session !== s) return session; // (signed out meanwhile)
        const n = fromWorker(d, s.name);
        set(n && s.mfa ? { ...n, mfa: true } : n);
      } catch (e) { if (e.ended && session === s) set(null); }
      return session;
    };
    refreshing = run().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function accessToken() {
    if (!session) return null;
    if (!session.expires_at || now() > session.expires_at - 60000) await refresh();
    return session ? session.access_token : null;
  }
  /**
   * A call to Coder's Worker with the session (the voice's token, its spoken lines, the profile's name). A refused token is
   * renewed once and the call tried again. → the Worker's answer, or { error, status? }.
   */
  async function call(path, body, { method = "POST", own = false } = {}) {
    const placeOf = (s) => (s && s.place ? s.place.id : ""), was = placeOf(session);
    let tok = await accessToken();
    if (!tok || placeOf(session) !== was) return { error: "Sign in first.", signin: true };
    // (The same between Personal and a team: 2026-12-25.)
    // (Asked for one account, never done or ended for another that signed in while it was on its way. 2026-12-22.)
    const uid = uidOf(session), same = () => !!session && uidOf(session) === uid && placeOf(session) === was;
    for (let i = 0; i < 2; i++) {
      let r;
      try {
        r = await fetchFn(base + path, { method, headers: { authorization: "Bearer " + tok, "x-coder-proof": session ? (own || path.startsWith("/api/auth/") ? session.proof : wire(session)) : "", ...(method === "GET" ? {} : { "content-type": "application/json" }) }, ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) }) });
      } catch { return { error: NET, offline: true }; }
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && i === 0 && d.signin !== true) { const s = await refresh(tok); if (!same()) return { error: "Sign in first.", signin: true }; if (s && s.access_token !== tok) { tok = s.access_token; continue; } }
      if (r.status === 401 && d.signin === true && same() && session.access_token === tok) set(null); // (the Worker's proof no longer matches: sign in again)
      // (Two-factor: this session needs its code. A trusted computer gets a new pass and tries once more; else the code step.)
      if (r.status === 401 && d.mfa === true && same() && !session.mfa && i === 0) { if (await needCode()) { tok = session.access_token; continue; } }
      if (r.status === 401 && d.mfa === true) return { error: typeof d.error === "string" && d.error ? d.error : "Two-factor code needed.", status: 401, mfa: true };
      if (!r.ok) return { error: typeof d.error === "string" && d.error ? d.error : "Something went wrong. Try again.", status: r.status, ...(d.limit ? { limit: true } : {}) };
      return d && typeof d === "object" ? d : {};
    }
    return { error: "Something went wrong. Try again." };
  }
  /** The proof as calls send it: with the team's id when the app is in a team (src/team-place.mjs). */
  const wire = (s) => String(s.proof) + (s.place ? "~" + s.place.id : "");
  /**
   * PERSONAL OR A TEAM (2026-12-25), for the whole app: `id` is one of this person's teams, "" is Personal. The Worker says which
   * place is theirs there; from then on everything on this computer that is kept for the account signed in is kept for that place
   * (pageSession below gives the place's id), so local chats, tasks and logins of one never show in the other. → { ok } or { error }.
   * `jobs`: how many are working on this computer, counted once the place is known to be theirs; any, and nothing changes: { ask: n }.
   */
  async function setPlace(id, jobs) {
    if (!session || session.mfa) return { error: "Sign in first.", signin: true };
    const uid = uidOf(session);
    let to = null;
    if (id) {
      const d = await call("/api/coder/team", null, { method: "GET", own: true });
      if (d.error) return { error: d.error };
      const t = (Array.isArray(d.teams) ? d.teams : []).find((x) => x && x.id === id);
      if (!t || !/^[0-9a-f]{12}$/.test(t.id) || !/^[0-9a-f-]{36}$/.test(String(t.place || "")) || t.place === uid) return { error: "You are not in this team any more." };
      to = { id: t.id, uid: t.place };
    }
    const from = session && session.place ? session.place.id : "";
    if (jobs && from !== (to ? to.id : "")) { const n = Number(await jobs()) || 0; if (n) return { ask: n }; }
    if (!session || session.mfa || uidOf(session) !== uid) return { error: "Sign in first.", signin: true };
    const { name, ...rest } = session;
    set({ ...rest, place: to }, "place");
    return { ok: true };
  }
  /** The person's name: the profile's own (Settings, Profile), else the one the provider gave. Kept with the session. */
  async function loadName() {
    if (!session) return "";
    const uid = uidOf(session);
    const d = await call("/api/coder/profile", null, { method: "GET" }).catch(() => null);
    if (!session || uidOf(session) !== uid) return ""; // (another account by now: its name is its own)
    const n = String((d && !d.error && d.name) || (session && session.user && session.user.name) || "").trim().slice(0, 80);
    if (session && n && session.name !== n) { session = { ...session, name: n }; persist(); }
    return n;
  }
  /** Signed out everywhere: the Worker ends the session (tried twice); this computer forgets it at once. → false when the
   *  Worker didn't confirm. */
  async function signOut() {
    if (!session) return true;
    let tok = session.access_token;
    // (A renewal that gets no answer never holds up the sign-out.)
    let t; const late = new Promise((ok) => { t = setTimeout(() => ok(""), renewMs); });
    try { tok = (await Promise.race([accessToken(), late])) || tok; } catch { /* the old one */ }
    clearTimeout(t);
    const proof = session ? session.proof : "";
    if (!session) return true;
    pending = null; oauth = null;
    set(null, "out");
    for (let i = 0; i < 2; i++) {
      try { const d = await post("/api/auth/logout", {}, { token: tok, proof }); if (d && d.revoked !== false) return true; } catch { /* again */ }
    }
    return false;
  }

  /**
   * DELETE THE ACCOUNT (owner, 2026-12-19; Profile → Delete account, with DELETE typed): Coder's Worker deletes everything it
   * keeps for this account and ends all its sessions (coder/src/coder-account-delete.mjs). Then this computer forgets the
   * session at once, as a sign-out does ("deleted": the card says so). Files and chat folders on this computer stay.
   * → { ok } or { error }.
   */
  async function deleteAccount(confirm) {
    if (!session) return { error: "Sign in first.", signin: true };
    if (confirm !== "DELETE") return { error: "Type DELETE to confirm." };
    const d = await call("/api/coder/account/delete", { confirm: "DELETE" });
    if (!d || d.error || d.ok !== true) return { error: (d && d.error) || "The account could not be deleted. Try again." };
    pending = null; oauth = null;
    set(null, "deleted");
    return { ok: true };
  }

  // ── TWO-FACTOR IN THE PROFILE (the voice view's Profile, Two-factor) ──
  /** A session the Worker hands back after a code (turned on or off): kept, with its name. */
  function took(d) { const n = d && !d.error ? fromWorker(d, session && session.name) : null; if (n) set(n, "renewed"); return n; }
  const twoFactor = {
    /** → { on } or { error }. */
    async status() { const d = await call("/api/auth/mfa/status", {}); return d.error ? { error: d.error } : { on: d.on === true }; },
    /** A new authenticator → { factorId, qr, secret } or { error }. */
    async enroll() { const d = await call("/api/auth/mfa/enroll", {}); return d.error ? { error: d.error } : { factorId: String(d.factorId || ""), qr: String(d.qr || ""), secret: String(d.secret || "") }; },
    /** Its first code turns it on (Supabase ends this account's other sessions) → { ok, on: true } or { error }. */
    async enable(factorId, code) {
      const c = SI.digitsOf(code);
      if (c.length !== SI.CODE_LEN) return { error: "Enter the 6-digit code from your authenticator app." };
      const d = await call("/api/auth/mfa/enable", { factorId: String(factorId || ""), code: c });
      if (d.error) return { error: d.error };
      return took(d) ? { ok: true, on: true } : { error: "Two-factor could not be turned on. Try again." };
    },
    /** A current code, then it is turned off → { ok, on: false } or { error }. */
    async disable(code) {
      const c = SI.digitsOf(code);
      if (c.length !== SI.CODE_LEN) return { error: "Enter the 6-digit code from your authenticator app." };
      const d = await call("/api/auth/mfa/off", { code: c });
      if (d.error) return { error: d.error };
      const d2 = device(false); if (d2 && session && d2.trust[session.user.id]) { delete d2.trust[session.user.id]; saveDevice(d2); }
      return took(d) ? { ok: true, on: false } : { error: "Two-factor could not be turned off. Try again." };
    },
  };

  const ready = () => !!session && !session.mfa;
  return {
    sendCode, resend, back, verify, oauthStart, ssoStart, oauthCancel, oauthWaiting, oauthClaim, refresh, accessToken, call, loadName, signOut, deleteAccount,
    mfaVerify, needCode, checkCode, twoFactor, setPlace,
    signedIn: ready,
    /** Signed in, waiting for the two-factor code. */
    mfaPending: () => !!session && !!session.mfa,
    pendingEmail: () => (pending ? pending.email : ""),
    /** For the voice view: who is signed in, never a token (waiting for the two-factor code: `mfa`, and the app stays out). */
    view: () => (ready() ? { signedIn: true, email: session.user.email, name: session.name || session.user.name || "", first: SI.firstName(session.name || session.user.name || "") } : session ? { signedIn: false, mfa: true, email: session.user.email } : { signedIn: false }),
    /** For Coder's page: what it needs to call Coder (no renewal token: only this process renews). None until the code. */
    pageSession: () => (ready() ? { access_token: session.access_token, expires_at: session.expires_at, user: { ...session.user, ...(session.place ? { id: session.place.uid } : {}) }, proof: wire(session), ...(session.place ? { place: { id: session.place.id, uid: session.place.uid, person: session.user.id } } : {}) } : null),
  };
}

module.exports = { makeAccount, fromWorker, NET, OAUTH_MS };
