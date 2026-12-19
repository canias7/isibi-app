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
const SI = require("./voice-signin");

const NET = "Sign-in could not be reached. Check your connection.";
const OAUTH_MS = 10 * 60 * 1000;
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const usable = (s) => (s && typeof s === "object" && typeof s.access_token === "string" && s.access_token && typeof s.proof === "string" && s.proof ? s : null);

/** What the Worker hands back ({ session, proof }) as kept here: the tokens, when they end, who it is, the proof. */
function fromWorker(d, name) {
  const s = d && d.session;
  if (!s || typeof s.access_token !== "string") return null;
  const u = s.user || {};
  return usable({
    access_token: s.access_token, refresh_token: String(s.refresh_token || ""), expires_at: Number(s.expires_at) || 0,
    user: { id: String(u.id || ""), email: String(u.email || ""), ...(u.name ? { name: String(u.name).slice(0, 80) } : {}) },
    proof: String((d && d.proof) || ""), ...(name ? { name } : {}),
  });
}

/**
 * makeAccount({ server, file, fs, safeStorage, fetchFn, now, onChange }):
 *   server   "https://gofarther.dev" (no trailing slash)
 *   file     where the encrypted session is kept (userData/account.bin)
 *   onChange called with "in", "out", "renewed" or "deleted" (the account was deleted: signed out too) when the session changes
 */
function makeAccount({ server, file, fs, safeStorage, fetchFn, now = () => Date.now(), random = (n) => crypto.randomBytes(n), onChange = () => {} }) {
  const base = String(server || "").replace(/\/+$/, "");
  const canSeal = () => { try { return !!safeStorage && safeStorage.isEncryptionAvailable(); } catch { return false; } };
  let session = (() => {
    try { if (!canSeal() || !fs.existsSync(file)) return null; return usable(JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))); } catch { return null; }
  })();
  let pending = null; // the email step: { email, ticket, type }
  let oauth = null;   // a provider's sign-in open in the browser: { k, provider, x }
  let refreshing = null;

  function persist() {
    try {
      if (!session) { fs.rmSync(file, { force: true }); return; }
      if (!canSeal()) return; // (kept in memory only: never in the clear)
      fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 });
    } catch { /* not kept: signed in until the app quits */ }
  }
  function set(s, kind) {
    const was = session;
    session = usable(s);
    persist();
    const k = kind || (!was && session ? "in" : was && !session ? "out" : session ? "renewed" : "");
    if (k) { try { onChange(k); } catch { /* the listener's own problem */ } }
  }

  async function post(path, body, auth) {
    let r;
    try {
      r = await fetchFn(base + path, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer " + auth.token, "x-coder-proof": auth.proof } : {}) }, body: JSON.stringify(body || {}) });
    } catch { const e = new Error(NET); e.offline = true; throw e; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(typeof d.error === "string" && d.error ? d.error : "Something went wrong. Try again."); e.ended = !!d.ended; e.restart = !!d.restart; e.status = r.status; throw e; }
    return d;
  }
  const fail = (e) => ({ error: (e && e.message) || "Something went wrong. Try again.", ...(e && e.restart ? { restart: true } : {}) });

  // ── THE EMAIL AND ITS CODE ──
  /** A code is emailed (a new email's first code also makes its account). */
  async function sendCode(email) {
    const e = SI.cleanEmail(email);
    if (!e) return { error: "Enter a valid email." };
    try {
      const d = await post("/api/auth/signin", { email: e });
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
      set(s, "in");
      return { ok: true };
    } catch (err) { if (err.restart) pending = null; return fail(err); }
  }

  // ── GOOGLE AND GITHUB, IN THE COMPUTER'S BROWSER ──
  // The same as the page's (auth.js oauthStart): a secret kept here, only its SHA-256 sent to the start; the finished sign-in
  // comes back through gofarther://signin?id=… and is taken only with the secret, so a link from anywhere else signs nobody in.
  function oauthStart(provider) {
    if (!SI.PROVIDERS.includes(provider)) return { error: "That sign-in isn't offered." };
    const k = b64url(random(32));
    oauth = { k, provider, x: now() + OAUTH_MS };
    const h = b64url(crypto.createHash("sha256").update(k).digest());
    return { url: base + "/api/auth/oauth/start?" + new URLSearchParams({ provider, h, from: "desktop" }).toString(), provider };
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
      set(s, "in");
      return { ok: true };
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
        set(fromWorker(d, s.name));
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
  async function call(path, body, { method = "POST" } = {}) {
    let tok = await accessToken();
    if (!tok) return { error: "Sign in first.", signin: true };
    for (let i = 0; i < 2; i++) {
      let r;
      try {
        r = await fetchFn(base + path, { method, headers: { authorization: "Bearer " + tok, "x-coder-proof": session ? session.proof : "", ...(method === "GET" ? {} : { "content-type": "application/json" }) }, ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) }) });
      } catch { return { error: NET, offline: true }; }
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && i === 0 && d.signin !== true) { const s = await refresh(tok); if (s && s.access_token !== tok) { tok = s.access_token; continue; } }
      if (r.status === 401 && d.signin === true && session) set(null); // (the Worker's proof no longer matches: sign in again)
      if (!r.ok) return { error: typeof d.error === "string" && d.error ? d.error : "Something went wrong. Try again.", status: r.status, ...(d.limit ? { limit: true } : {}) };
      return d && typeof d === "object" ? d : {};
    }
    return { error: "Something went wrong. Try again." };
  }
  /** The name for the greeting: the profile's own (Settings, Profile), else the one the provider gave. Kept with the session. */
  async function loadName() {
    if (!session) return "";
    const d = await call("/api/coder/profile", null, { method: "GET" }).catch(() => null);
    const n = String((d && !d.error && d.name) || (session && session.user && session.user.name) || "").trim().slice(0, 80);
    if (session && n && session.name !== n) { session = { ...session, name: n }; persist(); }
    return n;
  }
  /** Signed out everywhere: the Worker ends the session (tried twice); this computer forgets it at once. → false when the
   *  Worker didn't confirm. */
  async function signOut() {
    if (!session) return true;
    let tok = session.access_token;
    try { tok = (await accessToken()) || tok; } catch { /* the old one */ }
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

  return {
    sendCode, resend, back, verify, oauthStart, oauthCancel, oauthWaiting, oauthClaim, refresh, accessToken, call, loadName, signOut, deleteAccount,
    signedIn: () => !!session,
    pendingEmail: () => (pending ? pending.email : ""),
    /** For the voice view: who is signed in, never a token. */
    view: () => (session ? { signedIn: true, email: session.user.email, name: session.name || session.user.name || "", first: SI.firstName(session.name || session.user.name || "") } : { signedIn: false }),
    /** For Coder's page: what it needs to call Coder (no renewal token: only this process renews). */
    pageSession: () => (session ? { access_token: session.access_token, expires_at: session.expires_at, user: { ...session.user }, proof: session.proof } : null),
  };
}

module.exports = { makeAccount, fromWorker, NET, OAUTH_MS };
