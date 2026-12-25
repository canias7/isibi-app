// VOICE FIRST, STAGE 2 (owner, 2026-12-19: "the sign in will be through the voice, not through Coder"; docs/owner-notes.md):
//   SG-1  The card's rules: the email, the six boxes (typing, pasting), the steps, the first name (no greeting since 2026-12-20).
//   SG-2  The email and its code → signed in; the session kept encrypted (a fake safeStorage), loaded again, never in the
//         clear; the voice view and the page get only what they need.
//   SG-3  The system can't encrypt: the session stays in memory only, nothing written.
//   SG-4  Renewals: one at a time; kept when it only failed for now; signed out when the session ended or no proof came back.
//   SG-5  The voice's token from the Worker with the app's session (a fake fetch); a refused token renewed once; a bad proof
//         signs out.
//   SG-6  Google / GitHub: the start address carries only the secret's SHA-256; the claim sends the secret; Cancel; too late.
//   SG-7  Sign out: the Worker asked (twice at most), this computer forgets at once, everyone told.
//   SG-8  The app's wiring: every IPC guarded; the voice's token, spoken lines and samples (and the screen helper's sign-in) no
//         longer through Coder's page; no Coder while signed out; the deep link taken here; the bridges; packaged files.
//   SG-9  Coder's page in the app (auth.js with a fake bridge): the app's session in memory only, renewals and signing out
//         through the app, a change reloads; the web keeps its own sign-in.
//   SG-10 The card in the overlay (playwright): signed out → email → code → signed in (no greeting); errors; Send a new code; Use
//         another email; Google waiting and Cancel; a browser sign-in that didn't finish; signed out again.
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import * as nodefs from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const SI = require("../voice-signin.js");
const { makeAccount } = require("../account.js");

// ── FAKES ──
const fakeSafe = (on = true) => ({ isEncryptionAvailable: () => on, encryptString: (s) => Buffer.from("SEALED:" + Buffer.from(s).toString("hex")), decryptString: (b) => { const t = Buffer.from(b).toString(); if (!t.startsWith("SEALED:")) throw new Error("not sealed"); return Buffer.from(t.slice(7), "hex").toString(); } });
const ACC = "acc-token-1", REF = "ref-token-1";
const workerSession = (n = 1, extra = {}) => ({ session: { access_token: "acc-token-" + n, refresh_token: "ref-token-" + n, expires_at: Date.now() + 3600_000, user: { id: "u1", email: "chris@example.com", ...extra } }, proof: "proof-" + n });
/** A fake Worker: routes → (body, headers) → [status, json] or "offline". Every call kept. */
function fakeWorker(routes) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path: u.pathname, search: u.search, method: init.method || "GET", headers: init.headers || {}, body });
    const h = routes[u.pathname];
    if (!h) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    const out = await h(body, init.headers || {}, calls.length);
    if (out === "offline") throw new TypeError("fetch failed");
    const [status, json] = out;
    return new Response(JSON.stringify(json), { status });
  };
  return { calls, fetchFn };
}
function newAccount(routes, { safe = fakeSafe(), dir = mkdtempSync(join(tmpdir(), "gf-acc-")), now } = {}) {
  const w = fakeWorker(routes);
  const changes = [];
  const file = join(dir, "account.bin");
  const a = makeAccount({ server: "https://gofarther.dev/", file, fs: nodefs, safeStorage: safe, fetchFn: w.fetchFn, onChange: (k) => changes.push(k), ...(now ? { now } : {}) });
  return { a, w, changes, file, dir };
}
const signinRoutes = (extra = {}) => ({
  "/api/auth/signin": (b) => (b.email === "chris@example.com" ? [200, { ok: true, step: "code", type: "email", ticket: "T1" }] : [429, { error: "Too many codes. Wait 3 minutes, then try again." }]),
  "/api/auth/verify": (b) => (b.code === "482913" && b.ticket === "T1" ? [200, workerSession(1, { name: "Chris Smith" })] : b.code === "000000" ? [400, { error: "Sign-in expired. Enter your email again.", restart: true }] : [400, { error: "That code isn't right. Check the email and try again." }]),
  ...extra,
});

test("SG-1 the card's rules: a valid email, the six boxes, the steps, the first name", () => {
  assert.equal(SI.cleanEmail("  Chris@Example.com "), "chris@example.com");
  for (const bad of ["", "chris", "chris@", "@example.com", "chris@example", "a b@example.com", "x".repeat(65) + "@example.com"]) assert.equal(SI.cleanEmail(bad), "", bad);
  assert.equal(SI.digitsOf("Code: 482 913"), "482913");
  assert.equal(SI.digitsOf("482-913-77"), "482913", "six at most");
  const empty = Array(6).fill("");
  assert.deepEqual(SI.fillBoxes(empty, 0, "4"), { boxes: ["4", "", "", "", "", ""], next: 1, full: false }, "typing moves on");
  assert.deepEqual(SI.fillBoxes(["4", "8", "2", "", "", ""], 3, "a"), { boxes: ["4", "8", "2", "", "", ""], next: 3, full: false }, "a letter is ignored");
  assert.deepEqual(SI.fillBoxes(empty, 0, "482913"), { boxes: ["4", "8", "2", "9", "1", "3"], next: 5, full: true }, "a pasted code fills them all");
  assert.deepEqual(SI.fillBoxes(["4", "", "", "", "", ""], 1, "82 9"), { boxes: ["4", "8", "2", "9", "", ""], next: 4, full: false }, "from the box it went in");
  assert.equal(SI.codeOf(["4", "8", "2", "9", "1", "3"]), "482913");
  assert.equal(SI.next("start", "sent"), "code");
  assert.equal(SI.next("code", "sent"), "code", "a new code: still the boxes");
  assert.equal(SI.next("code", "another"), "start");
  assert.equal(SI.next("code", "restart"), "start");
  assert.equal(SI.next("start", "browser"), "waiting");
  assert.equal(SI.next("waiting", "cancel"), "start");
  assert.equal(SI.next("waiting", "failed"), "start");
  assert.equal(SI.next("code", "browser"), "code", "no provider while on the code");
  assert.equal(SI.next("waiting", "signedin"), "in");
  assert.equal(SI.next("in", "signedout"), "start");
  assert.equal(SI.next("nonsense", "x"), "start");
  assert.equal(SI.firstName("Chris Smith"), "Chris");
  assert.equal(SI.firstName("  "), "");
  assert.equal(SI.firstName("me@example.com"), "", "never a name made from the email");
  // (No greeting since 2026-12-20, owner: "i dont want it".)
  assert.equal(SI.greeting, undefined);
  assert.deepEqual([...SI.PROVIDERS], ["google", "github"]);
});

test("SG-2 the email and its code sign in; the session is kept sealed, loaded again, and handed out without its renewal token", async () => {
  const t = newAccount(signinRoutes({ "/api/coder/profile": (b, h) => (h.authorization === "Bearer " + ACC && h["x-coder-proof"] === "proof-1" ? [200, { ok: true, name: "Christopher" }] : [401, { error: "sign in first" }]) }));
  const { a, w } = t;
  assert.deepEqual(a.view(), { signedIn: false });
  assert.deepEqual(await a.sendCode("not an email"), { error: "Enter a valid email." });
  assert.equal(w.calls.length, 0, "a bad email never reaches the Worker");
  assert.deepEqual(await a.verify("482913"), { error: "Enter your email first.", restart: true });
  assert.deepEqual(await a.sendCode(" Chris@Example.com "), { ok: true, email: "chris@example.com" });
  assert.deepEqual(w.calls[0].body, { email: "chris@example.com" });
  assert.equal(a.pendingEmail(), "chris@example.com");
  assert.deepEqual(await a.verify("48291"), { error: "Enter the 6-digit code from the email." });
  assert.deepEqual(await a.verify("111111"), { error: "That code isn't right. Check the email and try again." }, "the Worker's words, plainly");
  assert.equal(a.signedIn(), false);
  assert.deepEqual(await a.verify("482 913"), { ok: true });
  // (Then the app asks whether two-factor is on, 2026-12-19: twofactor-1219.test.mjs.)
  assert.deepEqual(w.calls.filter((c) => c.path === "/api/auth/verify").at(-1).body, { email: "chris@example.com", code: "482913", type: "email", ticket: "T1" }, "the ticket goes back with the code");
  assert.deepEqual(t.changes, ["in"]);
  assert.deepEqual(a.view(), { signedIn: true, email: "chris@example.com", name: "Chris Smith", first: "Chris" }, "no token for the voice view");
  const ps = a.pageSession();
  assert.equal(ps.access_token, ACC); assert.equal(ps.proof, "proof-1");
  assert.equal("refresh_token" in ps, false, "the page never gets the renewal token");
  const raw = readFileSync(t.file, "utf8");
  assert.ok(raw.startsWith("SEALED:"));
  for (const secret of [ACC, REF, "proof-1"]) assert.equal(raw.includes(secret), false, secret);
  if (process.platform !== "win32") assert.equal(nodefs.statSync(t.file).mode & 0o077, 0, "only this user may read it");
  assert.equal(await a.loadName(), "Christopher", "the profile's own name wins");
  assert.equal(a.view().first, "Christopher");
  const again = makeAccount({ server: "https://gofarther.dev", file: t.file, fs: nodefs, safeStorage: fakeSafe(), fetchFn: async () => { throw new Error("no call"); } });
  assert.equal(again.signedIn(), true, "a new start loads it");
  assert.equal(again.pageSession().access_token, ACC);
  assert.equal(again.view().name, "Christopher");
  nodefs.writeFileSync(t.file, JSON.stringify({ access_token: "x", proof: "y" }));
  assert.equal(makeAccount({ server: "https://gofarther.dev", file: t.file, fs: nodefs, safeStorage: fakeSafe(), fetchFn: async () => null }).signedIn(), false, "a file that isn't sealed is not trusted");
  rmSync(t.dir, { recursive: true, force: true });
});

test("SG-2b the code's ticket ran out: back to the email; Send a new code; Use another email; the Worker's limit said plainly", async () => {
  const { a, w } = newAccount(signinRoutes());
  await a.sendCode("chris@example.com");
  assert.deepEqual(await a.verify("000000"), { error: "Sign-in expired. Enter your email again.", restart: true });
  assert.equal(a.pendingEmail(), "", "the code step is dropped");
  await a.sendCode("chris@example.com");
  assert.deepEqual(await a.resend(), { ok: true, email: "chris@example.com" });
  assert.equal(w.calls.filter((c) => c.path === "/api/auth/signin").length, 3);
  assert.deepEqual(a.back(), { ok: true });
  assert.equal(a.pendingEmail(), "");
  assert.deepEqual(await a.resend(), { error: "Enter your email first." });
  assert.deepEqual(await a.sendCode("other@example.com"), { error: "Too many codes. Wait 3 minutes, then try again." });
  const off = newAccount({ "/api/auth/signin": () => "offline" });
  assert.deepEqual(await off.a.sendCode("chris@example.com"), { error: "Sign-in could not be reached. Check your connection." });
});

test("SG-3 the system can't encrypt: signed in for now, in memory only, nothing written", async () => {
  const t = newAccount(signinRoutes(), { safe: fakeSafe(false) });
  await t.a.sendCode("chris@example.com");
  assert.deepEqual(await t.a.verify("482913"), { ok: true });
  assert.equal(t.a.signedIn(), true);
  assert.equal(existsSync(t.file), false, "never written in the clear");
});

test("SG-4 renewals: one at a time; kept when they only failed for now; signed out when the session ended or no proof came back", async () => {
  let clock = Date.now(), n = 1, mode = "ok", hits = 0;
  const t = newAccount(signinRoutes({
    "/api/auth/refresh": async (b) => {
      hits++;
      await new Promise((r) => setTimeout(r, 20));
      if (mode === "offline") return "offline";
      if (mode === "ended") return [401, { error: "Sign in again.", ended: true }];
      if (mode === "noproof") return [200, { session: workerSession(9).session }];
      assert.equal(b.refresh_token, "ref-token-" + n); assert.equal(b.proof, "proof-" + n);
      n++; return [200, workerSession(n)];
    },
  }), { now: () => clock });
  await t.a.sendCode("chris@example.com"); await t.a.verify("482913");
  assert.equal(await t.a.accessToken(), ACC, "fresh: no renewal");
  assert.equal(hits, 0);
  clock += 3600_000;
  const [x, y] = await Promise.all([t.a.accessToken(), t.a.accessToken()]);
  assert.equal(hits, 1, "two asks, one renewal");
  assert.equal(x, "acc-token-2"); assert.equal(y, "acc-token-2");
  assert.deepEqual(t.changes, ["in", "renewed"]);
  clock = Date.now();
  assert.equal((await t.a.refresh("acc-token-2")).access_token, "acc-token-3", "the token Coder refused is renewed even when it looks fresh");
  mode = "offline";
  assert.equal((await t.a.refresh("acc-token-3")).access_token, "acc-token-3", "no network: kept");
  assert.equal(t.a.signedIn(), true);
  mode = "noproof";
  assert.equal(await t.a.refresh("acc-token-3"), null, "no proof back: sign in again");
  assert.equal(t.changes.at(-1), "out");
  await t.a.sendCode("chris@example.com"); await t.a.verify("482913");
  mode = "ended";
  assert.equal(await t.a.refresh(ACC), null);
  assert.equal(t.a.signedIn(), false);
  assert.equal(existsSync(t.file), false, "forgotten on this computer");
});

test("SG-5 the voice's token comes from the Worker with the app's session; a refused token is renewed once; a bad proof signs out", async () => {
  let refused = true, proofBad = false;
  const t = newAccount(signinRoutes({
    "/api/auth/refresh": () => [200, workerSession(2)],
    "/api/coder/voice/session": (b, h) => {
      if (proofBad) return [401, { error: "Sign in again.", signin: true }];
      if (refused && h.authorization === "Bearer " + ACC) { refused = false; return [401, { error: "sign in first" }]; }
      return h.authorization === "Bearer acc-token-2" && h["x-coder-proof"] === "proof-2" && b.model === "grok-voice-3.0" ? [200, { token: "xai-secret", expiresAt: 1, url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", model: "grok-voice-3.0" }] : [400, { error: "bad" }];
    },
    "/api/coder/voice/tts": () => [429, { error: "Spoken reports have reached today's limit.", limit: true }],
  }));
  assert.deepEqual(await t.a.call("/api/coder/voice/session", { model: "grok-voice-3.0" }), { error: "Sign in first.", signin: true }, "signed out: nothing is asked");
  assert.equal(t.w.calls.length, 0);
  await t.a.sendCode("chris@example.com"); await t.a.verify("482913");
  const r = await t.a.call("/api/coder/voice/session", { model: "grok-voice-3.0" });
  assert.equal(r.token, "xai-secret");
  const asks = t.w.calls.filter((c) => c.path === "/api/coder/voice/session");
  assert.equal(asks.length, 2, "tried again once, with the renewed token");
  assert.deepEqual(await t.a.call("/api/coder/voice/tts", { text: "hi" }), { error: "Spoken reports have reached today's limit.", status: 429, limit: true });
  proofBad = true;
  assert.equal((await t.a.call("/api/coder/voice/session", {})).status, 401);
  assert.equal(t.a.signedIn(), false, "the Worker's proof no longer matches: sign in again");
  const off = newAccount(signinRoutes({ "/api/coder/voice/session": () => "offline" }));
  await off.a.sendCode("chris@example.com"); await off.a.verify("482913");
  assert.deepEqual(await off.a.call("/api/coder/voice/session", {}), { error: "Sign-in could not be reached. Check your connection.", offline: true });
  assert.equal(off.a.signedIn(), true, "offline: still signed in");
});

test("SG-6 Google / GitHub: only the secret's SHA-256 goes to the start; the claim sends the secret; Cancel and too late", async () => {
  let clock = Date.now();
  const t = newAccount({ "/api/auth/oauth/claim": (b) => (b.id === "ID1" && b.k && b.k.length >= 40 ? [200, workerSession(1, { name: "Chris GitHub" })] : [400, { error: "Sign-in didn't finish. Try again." }]) }, { now: () => clock });
  assert.deepEqual(t.a.oauthStart("facebook"), { error: "That sign-in isn't offered." });
  assert.equal(t.a.oauthWaiting(), false);
  const s = t.a.oauthStart("github");
  const u = new URL(s.url);
  assert.equal(u.origin + u.pathname, "https://gofarther.dev/api/auth/oauth/start");
  assert.equal(u.searchParams.get("provider"), "github");
  assert.equal(u.searchParams.get("from"), "desktop", "the browser hands back to the app");
  assert.equal(t.a.oauthWaiting(), true);
  assert.deepEqual(await t.a.oauthClaim("ID1"), { ok: true });
  const k = t.w.calls[0].body.k;
  assert.equal(u.searchParams.get("h"), createHash("sha256").update(k).digest("base64url"), "the start carries only its SHA-256");
  assert.equal(s.url.includes(k), false);
  assert.equal(t.a.view().first, "Chris", "the provider's name");
  assert.equal(t.a.oauthWaiting(), false, "taken once");
  assert.deepEqual(await t.a.oauthClaim("ID1"), { error: "Sign-in didn't finish. Try again." }, "a second link signs nobody in");
  const t2 = newAccount({ "/api/auth/oauth/claim": () => [200, workerSession(1)] }, { now: () => clock });
  t2.a.oauthStart("google"); t2.a.oauthCancel();
  assert.equal(t2.a.oauthWaiting(), false);
  assert.deepEqual(await t2.a.oauthClaim("ID1"), { error: "Sign-in didn't finish. Try again." });
  t2.a.oauthStart("google"); clock += 11 * 60_000;
  assert.equal(t2.a.oauthWaiting(), false);
  assert.deepEqual(await t2.a.oauthClaim("ID1"), { error: "Sign-in didn't finish. Try again." });
  assert.equal(t2.w.calls.length, 0, "never claimed");
});

test("SG-7 sign out: this computer forgets at once, the Worker is asked with the session (twice at most), everyone is told", async () => {
  let tries = 0;
  const t = newAccount(signinRoutes({ "/api/auth/logout": (b, h) => { tries++; assert.equal(h.authorization, "Bearer " + ACC); assert.equal(h["x-coder-proof"], "proof-1"); return tries === 1 ? "offline" : [200, { ok: true }]; } }));
  await t.a.sendCode("chris@example.com"); await t.a.verify("482913");
  assert.equal(existsSync(t.file), true);
  assert.equal(await t.a.signOut(), true);
  assert.equal(tries, 2);
  assert.equal(t.a.signedIn(), false);
  assert.equal(existsSync(t.file), false);
  assert.deepEqual(t.changes, ["in", "out"]);
  assert.equal(await t.a.signOut(), true, "already out");
  const t2 = newAccount(signinRoutes({ "/api/auth/logout": () => [500, { error: "down" }] }));
  await t2.a.sendCode("chris@example.com"); await t2.a.verify("482913");
  assert.equal(await t2.a.signOut(), false, "not confirmed: said so");
  assert.equal(t2.a.signedIn(), false, "but signed out here all the same");
});

test("SG-8 the app's wiring: guarded IPC; the voice no longer goes through Coder's page; no Coder while signed out; the deep link taken here", () => {
  const main = read("main.js"), pre = read("preload.js"), vpre = read("voice-preload.js"), html = read("voice.html");
  for (const ch of ["sendCode", "resend", "back", "verify", "oauth", "cancel", "signOut"]) assert.match(main, new RegExp('ipcMain\\.handle\\("account:' + ch + '", accountOnly\\('), ch);
  assert.match(main, /const accountOnly = \(f\) => voiceOnly\(/);
  assert.match(main, /ipcMain\.on\("account:legal", \(e, which\) => \{ if \(fromVoice\(e\) && \(which === "terms" \|\| which === "privacy"\)\)/);
  assert.match(main, /ipcMain\.on\("account:focus", \(e\) => \{ if \(fromVoice\(e\)\)/);
  for (const ch of ["page", "pageRefresh", "pageSignOut"]) assert.match(main, new RegExp('ipcMain\\.handle\\("account:' + ch + '", allowed\\('), ch);
  assert.match(main, /if \(win && !win\.isDestroyed\(\) && isAppRoute\(win\.webContents\.getURL\(\)\)\) win\.webContents\.send\("account:changed", account\(\)\.pageSession\(\)\)/, "a change goes only to the app's own page");
  assert.match(main, /makeAccount\(\{ server: HOME, file: path\.join\(app\.getPath\("userData"\), "account\.bin"\), fs, safeStorage: require\("electron"\)\.safeStorage/);
  assert.match(main, /if \(!account\(\)\.signedIn\(\)\) return \{ error: VOICE_SIGNED_OUT, signin: true \};/);
  assert.match(main, /account\(\)\.call\("\/api\/coder\/voice\/session"/);
  assert.doesNotMatch(main, /voice\/tts/, "no spoken line any more: it went with the greeting, 2026-12-20");
  assert.match(main, /account\(\)\.call\("\/api\/coder\/voice\/sample"/);
  assert.doesNotMatch(main, /voicePage\.ask\("(session|tts|sample|auth)"/, "no longer through Coder's page");
  assert.match(main, /auth: accountAuth,/, "the screen helper's model calls use the app's sign-in too");
  assert.match(main, /return \{ token: t\.token, expiresAt: t\.expiresAt, url: t\.url, model: t\.model,/, "only the token's own fields go on");
  assert.match(main, /if \(ONE \|\| account\(\)\.signedIn\(\)\) createWindow\(\);\n  if \(!ONE\) voiceShow\(\);/);
  assert.match(main, /function coderOpen\(at\) \{\n  \/\/ [^\n]*\n  if \(!account\(\)\.signedIn\(\)\) \{ signinShow\(\); return; \}/);
  assert.match(main, /if \(kind === "out"\) \{ coderSignedOut\(\); toVoice\("voice:account", account\(\)\.view\(\)\); \}/);
  assert.match(main, /coderLogo = null; coderState = "open";/);
  // (No greeting since 2026-12-20: the voice view is told the account only.)
  assert.match(main, /async function accountIn\(\) \{\n  await account\(\)\.loadName\(\)\.catch\(\(\) => ""\);\n  if \(ONE\) voiceEnd\(\); else toVoice\("voice:account", account\(\)\.view\(\)\);/);
  assert.doesNotMatch(main, /greet:|SI\.greeting|"voice:tts"/);
  assert.match(main, /if \(account\(\)\.oauthWaiting\(\)\) \{ if \(!account\(\)\.signedIn\(\)\) signinShow\(\); else if \(!ONE\) voiceShow\(\); accountClaim\(id\); return; \}/);
  assert.match(main, /if \(r\.url\) \{ shell\.openExternal\(r\.url\); return \{ ok: true, waiting: true, provider: r\.provider \}; \}/);
  assert.match(main, /account: account\(\)\.view\(\) \};/, "the overlay learns who is signed in, never a token");
  assert.match(pre, /account: \{\n    get: \(\) => ipcRenderer\.invoke\("account:page"\),/);
  assert.match(pre, /onChange: \(fn\) => \{ if \(typeof fn === "function"\) ipcRenderer\.on\("account:changed"/);
  assert.match(vpre, /verify: \(code\) => ipcRenderer\.invoke\("account:verify", \{ code: String\(code \|\| ""\)\.slice\(0, 20\) \}\),/);
  assert.match(vpre, /onAccount: on\("voice:account"\),/);
  assert.doesNotMatch(vpre, /access_token|refresh_token/, "no session for the overlay");
  assert.match(html, /<script src="voice-signin\.js"><\/script>\n<script src="voice-overlay\.js"><\/script>\n<script src="voice-card\.js"><\/script>/);
  assert.match(html, /connect-src wss:\/\/api\.x\.ai wss:\/\/coder\.gofarther\.dev wss:\/\/test\.gofarther\.dev wss:\/\/jessica\.gofarther\.dev; /, "the overlay reaches only the voice line and our own server");
  const pkg = JSON.parse(read("package.json"));
  for (const f of ["account.js", "voice-signin.js", "voice-card.js"]) assert.ok(pkg.build.files.includes(f), f);
  assert.doesNotMatch(read("account.js"), /console\.(log|error|warn)/, "tokens are never logged");
});

test("SG-9 Coder's page in the app: the app's session, in memory only; renewals and signing out through the app; the web unchanged", async () => {
  const src = readFileSync(join(here, "..", "..", "public", "auth.js"), "utf8");
  function load(desk, stored) {
    const store = new Map(stored ? [["gf_session_v1", JSON.stringify(stored)]] : []);
    const g = { reloads: 0 };
    const win = { addEventListener() {}, ...(desk ? { gofartherDesktop: { account: desk } } : {}) };
    const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const location = { reload: () => { g.reloads++; } };
    const sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    new Function("window", "localStorage", "sessionStorage", "location", "navigator", "fetch", src)(win, localStorage, sessionStorage, location, {}, async () => { throw new Error("no fetch from the page in the app"); });
    return { Auth: win.Auth, store, g };
  }
  const page = { access_token: "a1", expires_at: Date.now() + 3600_000, user: { id: "u1", email: "chris@example.com", name: "Chris Smith" }, proof: "p1" };
  let change = null, outs = 0;
  const asked = [];
  const desk = { get: async () => page, refresh: async (refused) => { asked.push(refused); return { ...page, access_token: "a2" }; }, signOut: async () => { outs++; return true; }, onChange: (f) => { change = f; } };
  const { Auth, store, g } = load(desk, { access_token: "old", refresh_token: "r", proof: "x" });
  assert.equal(Auth.inApp, true);
  assert.equal(store.has("gf_session_v1"), false, "the page's own sign-in from before is dropped");
  assert.equal(Auth.isSignedIn(), false, "not until the app answers");
  await Auth.ready;
  assert.equal(Auth.isSignedIn(), true);
  assert.equal(await Auth.accessToken(), "a1");
  assert.equal(Auth.proof(), "p1");
  assert.equal(Auth.name(), "Chris Smith");
  assert.equal(store.size, 0, "nothing in this browser's storage");
  assert.equal((await Auth.refresh("a1")).access_token, "a2", "the app renews");
  assert.deepEqual(asked, ["a1"]);
  change({ ...page, access_token: "a3" });
  assert.equal(await Auth.accessToken(), "a3", "a renewed token: kept");
  assert.equal(g.reloads, 0, "no reload for a renewal");
  change(null);
  assert.equal(g.reloads, 1, "signed out: the page reloads and waits for the app");
  assert.equal(await Auth.signOut(), true);
  assert.equal(outs, 1, "signed out through the app, everywhere");
  const web = load(null, { access_token: "w1", refresh_token: "r", expires_at: Date.now() + 3600_000, proof: "wp", user: { id: "u", email: "e" } });
  assert.equal(web.Auth.inApp, false);
  await web.Auth.ready;
  assert.equal(web.Auth.isSignedIn(), true, "the web (or an older app): its own sign-in, as before");
  assert.equal(web.store.has("gf_session_v1"), true);
  const appjs = readFileSync(join(here, "..", "..", "public", "app.js"), "utf8"), index = readFileSync(join(here, "..", "..", "public", "index.html"), "utf8");
  assert.match(appjs, /if \(window\.Auth\.inApp\) Promise\.resolve\(window\.Auth\.ready\)\.then\(start, start\); else start\(\);/, "the web starts at once, as before");
  assert.match(appjs, /if \(window\.Auth\.isSignedIn\(\)\) showApp\(\);\n    else if \(window\.Auth\.inApp && !window\.Auth\.appSignin\) showAppWait\(\);/);
  assert.match(index, /id="gfAppWait" role="status" hidden><b>Sign in to Go Farther<\/b>/);
});

// ── THE CARD, IN A BROWSER ──
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const fakes = () => {
  const noop = () => {};
  const L = window.__log = { send: [], verify: [], resend: 0, back: 0, oauth: [], cancel: 0, legal: [], tts: [], focus: 0, reports: 0 };
  const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" }, account: { signedIn: false } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", sample: async () => null,
    tts: async (t) => { L.tts.push(t); return null; },
    history: async () => [], saveHistory: async () => true, reports: async () => { L.reports++; return []; },
    onOpen: (f) => { subs.open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: noop, coderOpen: noop, coderLogo: noop, updateInstall: async () => ({}),
    onCoder: noop, onUpdate: noop, onAccount: (f) => { subs.account = f; },
    account: {
      sendCode: async (e) => { L.send.push(e); return e === "chris@example.com" ? { ok: true, email: e } : { error: "Too many codes. Wait 3 minutes, then try again." }; },
      verify: async (c) => { L.verify.push(c); return c === "482913" ? { ok: true } : c === "000000" ? { error: "Sign-in expired. Enter your email again.", restart: true } : { error: "That code isn't right. Check the email and try again." }; },
      resend: async () => { L.resend++; return { ok: true, email: "chris@example.com" }; },
      back: async () => { L.back++; return { ok: true }; },
      oauth: async (p) => { L.oauth.push(p); return { ok: true, waiting: true, provider: p }; },
      cancel: async () => { L.cancel++; return { ok: true }; },
      signOut: async () => ({ ok: true }), legal: (w) => L.legal.push(w), focus: () => { L.focus++; },
    },
  };
  window.WebSocket = class { send() {} close() {} };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no microphone in this test"); };
};
async function open(b) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay && !!window.VoiceCard && !!window.__emit);
  await p.evaluate(() => window.__emit("open", {}));
  await p.waitForSelector("#sicard:not([hidden])");
  return p;
}
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const cardText = (p) => p.evaluate(() => { const c = document.getElementById("sicard"); return { step: c.dataset.step, h1: c.querySelector("h1") && c.querySelector("h1").textContent, sub: c.querySelector(".sub") && c.querySelector(".sub").textContent, err: (c.querySelector(".err") || {}).textContent || "", buttons: [...c.querySelectorAll("button")].map((x) => x.textContent.trim()) }; });
const shown = (p) => p.evaluate(() => ["#rail", "#left", "#right", "#cp"].map((s) => getComputedStyle(document.querySelector(s)).visibility));

withPw("SG-10a signed out: the card (Welcome, Google, GitHub, or, the email, the small print); the rest hidden, the wave dimmed, the ✕ stays", async (b) => {
  const p = await open(b);
  const c = await cardText(p);
  assert.equal(c.step, "start");
  assert.equal(c.h1, "Welcome to Go Farther");
  assert.equal(c.sub, "Sign in to start talking.");
  assert.deepEqual(c.buttons, ["Continue with Google", "Continue with GitHub", "Continue with email"]);
  assert.equal(await p.getAttribute("#siMail", "placeholder"), "you@example.com");
  assert.equal(await p.locator("#sicard .fine").innerText(), "We'll email you a code. By continuing, you agree to the Terms and Privacy Policy.");
  assert.equal(await p.evaluate(() => document.body.classList.contains("signin")), true);
  assert.deepEqual(await shown(p), ["hidden", "hidden", "hidden", "hidden"], "the menu, the bottom controls, Talking in");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".clogo")).visibility), "hidden", "Coder's logo");
  assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById("wave")).opacity), "0.35");
  assert.equal(await p.locator("#quit").isVisible(), true);
  const st = await p.evaluate(() => { const s = getComputedStyle(document.getElementById("sicard")); return [s.width, s.borderTopLeftRadius, s.backgroundColor, s.borderTopColor]; });
  assert.deepEqual(st, ["380px", "20px", "rgba(14, 14, 14, 0.9)", "rgba(255, 255, 255, 0.14)"], "the look the owner approved");
  assert.equal(await p.evaluate(() => window.__log.reports), 0, "nothing listens while signed out");
  await p.click("[data-si-legal=terms]"); await p.click("[data-si-legal=privacy]");
  assert.deepEqual(await p.evaluate(() => window.__log.legal), ["terms", "privacy"]);
  await p.click("#siMail");
  assert.ok((await p.evaluate(() => window.__log.focus)) >= 1, "pressing the card gives the voice view the keyboard");
});

withPw("SG-10b email → code → signed in: a bad email said plainly; the six boxes fill as typed and send at once; a wrong code; no greeting", async (b) => {
  const p = await open(b);
  await p.click("#sicard [data-si-go]");
  assert.equal((await cardText(p)).err, "Enter a valid email.");
  assert.deepEqual(await p.evaluate(() => window.__log.send), [], "nothing sent");
  await p.fill("#siMail", "other@example.com");
  await p.press("#siMail", "Enter");
  await p.waitForFunction(() => document.querySelector("#sicard .err").textContent);
  assert.equal((await cardText(p)).err, "Too many codes. Wait 3 minutes, then try again.", "the Worker's limit, plainly");
  await p.fill("#siMail", "chris@example.com");
  await p.click("#sicard [data-si-go]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
  let c = await cardText(p);
  assert.equal(c.h1, "Check your email");
  assert.equal(c.sub, "We sent a 6-digit code to chris@example.com");
  assert.deepEqual(c.buttons, ["Sign in", "Send a new code", "Use another email"]);
  assert.equal(await p.locator("#sicard [data-cb]").count(), 6);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.cb), "0", "the first box ready");
  await p.keyboard.type("111111");
  await p.waitForFunction(() => document.querySelector("#sicard .err").textContent);
  c = await cardText(p);
  assert.equal(c.err, "That code isn't right. Check the email and try again.", "under the boxes");
  const boxes = () => p.evaluate(() => [...document.querySelectorAll("#sicard [data-cb]")].map((x) => x.value));
  assert.deepEqual(await boxes(), ["", "", "", "", "", ""]);
  await p.keyboard.type("47");
  await p.keyboard.press("Backspace");
  assert.equal(await p.evaluate(() => document.activeElement.dataset.cb), "1", "Backspace goes back a box and clears it");
  await p.keyboard.type("8291");
  assert.deepEqual(await boxes(), ["4", "8", "2", "9", "1", ""]);
  await p.click("#sicard [data-si-go]");
  assert.equal((await cardText(p)).err, "Enter the 6-digit code from the email.", "not sent half-typed");
  await p.click("[data-cb='5']");
  await p.keyboard.type("3");
  await p.waitForFunction(() => window.__log.verify.length === 2);
  assert.deepEqual(await p.evaluate(() => window.__log.verify), ["111111", "482913"], "sent at once when full");
  // (No greeting, 2026-12-20: even a greet from an older app is neither shown nor said.)
  await p.evaluate(() => window.__emit("account", { signedIn: true, email: "chris@example.com", name: "Chris", first: "Chris", greet: "Hi Chris, you're in. What are we working on today?" }));
  await p.waitForFunction(() => document.getElementById("sicard").hidden);
  assert.equal(await p.evaluate(() => document.body.classList.contains("signin")), false);
  assert.deepEqual(await shown(p), ["visible", "visible", "visible", "visible"], "the controls come back");
  assert.equal(await p.locator("#greet").count(), 0, "nothing shown");
  assert.deepEqual(await p.evaluate(() => window.__log.tts || []), [], "nothing said");
  assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /you're in|What are we working on/);
  await p.waitForFunction(() => window.__log.reports === 1);
  await p.evaluate(() => window.__emit("account", { signedIn: false }));
  await p.waitForSelector("#sicard:not([hidden])");
  assert.equal((await cardText(p)).step, "start", "signed out again: the card at its first step");
  assert.equal(await p.locator("#greet").count(), 0);
});

withPw("SG-10c Send a new code; Use another email; a pasted code; a code whose time ran out goes back to the email", async (b) => {
  const p = await open(b);
  await p.fill("#siMail", "chris@example.com");
  await p.click("#sicard [data-si-go]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
  await p.click("[data-si=resend]");
  await p.waitForFunction(() => window.__log.resend === 1 && document.querySelector("#sicard .err").textContent);
  assert.equal((await cardText(p)).err, "We sent a new code.");
  assert.equal(await p.evaluate(() => document.querySelector("#sicard .err").classList.contains("ok")), true, "good news, not an error");
  await p.click("[data-si=another]");
  assert.equal((await cardText(p)).step, "start");
  assert.equal(await p.inputValue("#siMail"), "chris@example.com", "the email is kept to fix");
  assert.equal(await p.evaluate(() => window.__log.back), 1);
  await p.click("#sicard [data-si-go]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
  await p.focus("[data-cb='2']");
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "Code: 000 000"); document.querySelector("[data-cb='2']").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "start");
  assert.deepEqual(await p.evaluate(() => window.__log.verify), ["000000"], "a pasted code fills every box and goes");
  assert.equal((await cardText(p)).err, "Sign-in expired. Enter your email again.");
});

withPw("SG-10d Google: Waiting for your browser… and Cancel; GitHub: a browser sign-in that didn't finish is said on the card", async (b) => {
  const p = await open(b);
  await p.click("[data-si-prov=google]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "waiting");
  let c = await cardText(p);
  assert.equal(c.h1, "Waiting for your browser\u2026");
  assert.equal(c.sub, "Finish signing in with Google in your browser. Go Farther opens when you're done.");
  assert.deepEqual(c.buttons, ["Cancel"]);
  await p.click("[data-si=cancel]");
  assert.equal((await cardText(p)).step, "start");
  assert.equal(await p.evaluate(() => window.__log.cancel), 1);
  await p.click("[data-si-prov=github]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "waiting");
  assert.deepEqual(await p.evaluate(() => window.__log.oauth), ["google", "github"]);
  await p.evaluate(() => window.__emit("account", { signedIn: false, error: "Sign-in didn't finish. Try again." }));
  c = await cardText(p);
  assert.equal(c.step, "start");
  assert.equal(c.err, "Sign-in didn't finish. Try again.");
});
