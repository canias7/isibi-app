// TWO-FACTOR IN THE DESKTOP APP (2026-12-19). Fakes only, no network, no AI call.
//   2F-1  account.js: after the email code (or Google / GitHub) an account with two-factor waits for its code: signed out for the
//         app (no Coder, no page session, no voice), the card's view says `mfa`; a wrong code plainly; the right one signs in.
//   2F-2  Trust this computer for 30 days: the key pair sealed in device.bin (never in the clear, kept after signing out); only
//         the public key is sent; at the next sign-in this computer signs the session and gets its pass, no code; a trust the
//         Worker refuses is forgotten; switch off, no trust kept; no safeStorage, no trust.
//   2F-3  Coder's Worker says "two-factor code needed" later: a trusted computer gets a new pass and tries again; otherwise the
//         app goes back to the code step. Profile's Two-factor: status, enroll, turn on (the new session kept), turn off.
//   2F-4  The app's wiring: guarded IPC, the bridges, the page's check.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import * as nodefs from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const { makeAccount } = require("../account.js");

const fakeSafe = (on = true) => ({ isEncryptionAvailable: () => on, encryptString: (s) => Buffer.from("SEALED:" + Buffer.from(s).toString("hex")), decryptString: (b) => { const t = Buffer.from(b).toString(); if (!t.startsWith("SEALED:")) throw new Error("not sealed"); return Buffer.from(t.slice(7), "hex").toString(); } });
const jwt = (o) => "eyJ." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".sig";
const sess = (sid, aal, n) => ({ session: { access_token: jwt({ session_id: sid, aal, n }), refresh_token: "ref-" + n, expires_at: Date.now() + 3600_000, user: { id: "u1", email: "chris@example.com", name: "Chris Smith" } }, proof: "proof-" + sid });
/** A fake Worker with two-factor on for u1: the right code is 123456; a trust is "TRUST:<sha256 of the key>". */
function fakeWorker({ on = true } = {}) {
  const calls = [];
  let n = 0, sid = 0, refuseNext = false;
  const st = { on };
  const routes = {
    "/api/auth/signin": () => [200, { ok: true, ticket: "T1", type: "email" }],
    "/api/auth/verify": () => [200, sess("s" + ++sid, "aal1", ++n)],
    "/api/auth/mfa/status": (b, h) => [200, { ok: true, on: st.on, needed: st.on && !/aal2|pass/.test(h["x-coder-proof"] + JSON.parse(Buffer.from(h.authorization.split(".")[1], "base64url")).aal) }],
    "/api/auth/mfa/verify": (b, h) => {
      if (b.code !== "123456") return [400, { error: "That code didn't work. Enter the newest code from your authenticator app.", wrong: true }];
      const s = JSON.parse(Buffer.from(h.authorization.split(".")[1], "base64url")).session_id;
      return [200, { ...sess(s, "aal2", ++n), ...(b.trust ? { trust: "TRUST:" + createHash("sha256").update(b.trust.key).digest("hex") } : {}) }];
    },
    "/api/auth/mfa/trust": (b, h) => {
      const s = JSON.parse(Buffer.from(h.authorization.split(".")[1], "base64url")).session_id;
      const ok = b.trust === "TRUST:" + createHash("sha256").update(b.key).digest("hex") && nodeVerify("sha256", Buffer.from("go-farther-trust-v1\n" + s + "\nu1\n" + b.at), { key: createPublicKey({ key: Buffer.from(b.key, "base64url"), format: "der", type: "spki" }), dsaEncoding: "ieee-p1363" }, Buffer.from(b.sig, "base64url"));
      if (refuseNext) { refuseNext = false; return [403, { error: "This computer isn't trusted any more. Enter the code.", untrusted: true }]; }
      return ok ? [200, { ok: true, proof: h["x-coder-proof"] + ".pass" }] : [403, { error: "no", untrusted: true }];
    },
    "/api/auth/mfa/enroll": () => [200, { ok: true, factorId: "f9", qr: "data:image/svg+xml;charset=utf-8,%3Csvg%3E", secret: "JBSWY3DPEHPK3PXP" }],
    "/api/auth/mfa/enable": (b) => (b.code === "123456" ? (st.on = true, [200, sess("s" + sid, "aal2", ++n)]) : [400, { error: "That code didn't work. Enter the newest code from your authenticator app." }]),
    "/api/auth/mfa/off": (b) => (b.code === "123456" ? (st.on = false, [200, sess("s" + sid, "aal2", ++n)]) : [400, { error: "That code didn't work. Enter the newest code from your authenticator app." }]),
    "/api/auth/logout": () => [200, { ok: true }],
    "/api/coder/profile": (b, h) => (st.on && !/pass/.test(h["x-coder-proof"]) && JSON.parse(Buffer.from(h.authorization.split(".")[1], "base64url")).aal !== "aal2" ? [401, { error: "Two-factor code needed.", mfa: true }] : [200, { ok: true, name: "Chris" }]),
  };
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path: u.pathname, headers: init.headers || {}, body });
    const h = routes[u.pathname];
    if (!h) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    const [status, json] = h(body, init.headers || {});
    return new Response(JSON.stringify(json), { status });
  };
  return { calls, fetchFn, st, refuse: () => { refuseNext = true; } };
}
function newAccount(w, { safe = fakeSafe(), dir = mkdtempSync(join(tmpdir(), "gf-2fa-")) } = {}) {
  const changes = [];
  const a = makeAccount({ server: "https://gofarther.dev", file: join(dir, "account.bin"), fs: nodefs, safeStorage: safe, fetchFn: w.fetchFn, onChange: (k) => changes.push(k) });
  return { a, changes, dir };
}
const signIn = async (a) => { await a.sendCode("chris@example.com"); return a.verify("482913"); };

test("2F-1 after the email code an account with two-factor waits for its code: signed out for the app until it is right", async () => {
  const w = fakeWorker();
  const { a, changes, dir } = newAccount(w);
  assert.deepEqual(await signIn(a), { ok: true, mfa: true });
  assert.equal(a.signedIn(), false, "no Coder, no voice");
  assert.equal(a.mfaPending(), true);
  assert.deepEqual(a.view(), { signedIn: false, mfa: true, email: "chris@example.com" });
  assert.equal(a.pageSession(), null, "Coder's page gets nothing");
  assert.deepEqual(changes, ["mfa"]);
  assert.deepEqual(await a.mfaVerify("12"), { error: "Enter the 6-digit code from your authenticator app." });
  assert.deepEqual(await a.mfaVerify("000000", false), { error: "That code didn't work. Enter the newest code from your authenticator app." });
  assert.equal(a.signedIn(), false);
  assert.deepEqual(await a.mfaVerify("123 456", false), { ok: true });
  assert.equal(a.signedIn(), true);
  assert.equal(a.view().name, "Chris Smith");
  assert.deepEqual(changes, ["mfa", "in"]);
  assert.equal(w.calls.at(-1).body.trust, undefined, "the switch off: no key sent");
  assert.equal(existsSync(join(dir, "device.bin")), false, "no key made either");
  // (Two-factor off: signed in at once, no step.)
  const w2 = fakeWorker({ on: false });
  const b = newAccount(w2);
  assert.deepEqual(await signIn(b.a), { ok: true });
  assert.equal(b.a.signedIn(), true);
  // (A new start while waiting for the code: still waiting.)
  const again = makeAccount({ server: "https://gofarther.dev", file: join(dir, "account.bin"), fs: nodefs, safeStorage: fakeSafe(), fetchFn: w.fetchFn });
  assert.equal(again.signedIn(), true, "this one finished");
  const c = newAccount(fakeWorker());
  await signIn(c.a);
  const again2 = makeAccount({ server: "https://gofarther.dev", file: join(c.dir, "account.bin"), fs: nodefs, safeStorage: fakeSafe(), fetchFn: w.fetchFn });
  assert.equal(again2.signedIn(), false);
  assert.equal(again2.view().mfa, true, "the card asks for the code again");
  // Cancel and sign out.
  assert.equal(await c.a.signOut(), true);
  assert.deepEqual(c.a.view(), { signedIn: false });
  rmSync(dir, { recursive: true, force: true }); rmSync(c.dir, { recursive: true, force: true });
});

test("2F-2 trust this computer for 30 days: a sealed key pair, only the public key sent, the next sign-in skips the code", async () => {
  const w = fakeWorker();
  const { a, dir } = newAccount(w);
  await signIn(a);
  assert.deepEqual(await a.mfaVerify("123456", true), { ok: true });
  const sent = w.calls.find((c) => c.path === "/api/auth/mfa/verify" && c.body.trust);
  assert.match(sent.body.trust.key, /^[A-Za-z0-9_-]{80,}$/, "the public key (SPKI)");
  const raw = readFileSync(join(dir, "device.bin"), "utf8");
  assert.ok(raw.startsWith("SEALED:"), "sealed with the keychain");
  assert.equal(raw.includes("PRIVATE KEY"), false, "never in the clear");
  for (const c of w.calls) assert.equal(JSON.stringify(c.body || {}).includes("PRIVATE"), false, "the private key never leaves");
  // Signed out (kept on this computer), then signed in again: no code.
  await a.signOut();
  assert.equal(existsSync(join(dir, "device.bin")), true, "the trust outlives signing out");
  assert.deepEqual(await signIn(a), { ok: true });
  assert.equal(a.signedIn(), true, "no code asked");
  assert.match(a.pageSession().proof, /\.pass$/, "the session's proof carries its pass");
  const tr = w.calls.filter((c) => c.path === "/api/auth/mfa/trust").at(-1);
  assert.equal(tr.headers["x-coder-proof"].includes("."), false, "the sign-in proof alone goes with it");
  // The Worker refuses the trust (ran out, or two-factor made again): forgotten; the code is asked.
  await a.signOut();
  w.refuse();
  assert.deepEqual(await signIn(a), { ok: true, mfa: true });
  const before = w.calls.filter((c) => c.path === "/api/auth/mfa/trust").length;
  await a.signOut();
  assert.deepEqual(await signIn(a), { ok: true, mfa: true });
  assert.equal(w.calls.filter((c) => c.path === "/api/auth/mfa/trust").length, before, "not tried again");
  // Another computer (another folder, its own key) with no trust of its own: the code.
  const other = newAccount(w);
  assert.deepEqual(await signIn(other.a), { ok: true, mfa: true });
  // No safeStorage: no trust (no key made, none sent).
  const w3 = fakeWorker();
  const plain = newAccount(w3, { safe: fakeSafe(false) });
  await signIn(plain.a);
  assert.deepEqual(await plain.a.mfaVerify("123456", true), { ok: true });
  assert.equal(w3.calls.find((c) => c.path === "/api/auth/mfa/verify").body.trust, undefined);
  rmSync(dir, { recursive: true, force: true }); rmSync(other.dir, { recursive: true, force: true }); rmSync(plain.dir, { recursive: true, force: true });
});

test("2F-3 the Worker asks for the code later: a trusted computer tries again with a new pass, else the code step; Profile's two-factor", async () => {
  const w = fakeWorker({ on: false });
  const { a, changes, dir } = newAccount(w);
  await signIn(a);
  assert.equal(a.signedIn(), true);
  // Profile → Two-factor: off; a new authenticator; a wrong code; turned on (the new session kept).
  assert.deepEqual(await a.twoFactor.status(), { on: false });
  assert.deepEqual(await a.twoFactor.enroll(), { factorId: "f9", qr: "data:image/svg+xml;charset=utf-8,%3Csvg%3E", secret: "JBSWY3DPEHPK3PXP" });
  assert.deepEqual(await a.twoFactor.enable("f9", "1"), { error: "Enter the 6-digit code from your authenticator app." });
  assert.deepEqual(await a.twoFactor.enable("f9", "000000"), { error: "That code didn't work. Enter the newest code from your authenticator app." });
  assert.deepEqual(await a.twoFactor.enable("f9", "123456"), { ok: true, on: true });
  assert.match(a.pageSession().access_token, /^eyJ\./);
  assert.equal(JSON.parse(Buffer.from(a.pageSession().access_token.split(".")[1], "base64url")).aal, "aal2", "the aal2 session kept");
  assert.ok(changes.includes("renewed"));
  // Turning it off asks a current code first.
  assert.deepEqual(await a.twoFactor.disable(""), { error: "Enter the 6-digit code from your authenticator app." });
  assert.deepEqual(await a.twoFactor.disable("123456"), { ok: true, on: false });
  // Now it is on elsewhere and this session is aal1: Coder refuses → the code step.
  w.st.on = true;
  const b = newAccount(fakeWorker({ on: false }));
  const wb = fakeWorker({ on: false });
  const acc = makeAccount({ server: "https://gofarther.dev", file: join(b.dir, "account.bin"), fs: nodefs, safeStorage: fakeSafe(), fetchFn: wb.fetchFn, onChange: (k) => b.changes.push(k) });
  await signIn(acc);
  wb.st.on = true;
  const r = await acc.call("/api/coder/profile", null, { method: "GET" });
  assert.equal(r.mfa, true);
  assert.equal(acc.signedIn(), false, "back to the code step");
  assert.deepEqual(b.changes.slice(-1), ["mfa"]);
  // A trusted computer: the same refusal gets a new pass and the call goes through.
  await acc.mfaVerify("123456", true);
  await acc.signOut();
  await signIn(acc);
  assert.equal(acc.signedIn(), true, "trusted");
  const pass = acc.pageSession().proof;
  const ok = await acc.call("/api/coder/profile", null, { method: "GET" });
  assert.equal(ok.name, "Chris");
  assert.equal(acc.pageSession().proof, pass);
  assert.equal(await acc.checkCode(), true, "the page's check: fine");
  rmSync(dir, { recursive: true, force: true }); rmSync(b.dir, { recursive: true, force: true });
});

test("2F-4 the app's wiring: guarded IPC, the bridge, the page's check, Contact us", () => {
  const main = read("main.js"), pre = read("preload.js");
  assert.match(main, /mfaVerify: signsIn\(\(o\) => account\(\)\.mfaVerify\(/, "a right code opens Coder");
  for (const ch of ["one:signin", "one:twoFactor", "one:twoFactorEnroll", "one:twoFactorEnable", "one:twoFactorDisable"]) assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", oneOnly\\('), ch);
  assert.match(main, /ipcMain\.handle\("account:pageMfa", allowed\(\(\) => account\(\)\.checkCode\(\)\)\)/);
  assert.match(main, /if \(kind === "mfa"\) coderSignedOut\(\);/, "the work here stops; the card asks");
  assert.match(main, /if \(r\.ok && !r\.mfa\) accountIn\(\);/, "Google / GitHub: Coder opens only after the code");
  assert.match(pre, /twoFactorEnable: \(factorId, code\) => ipcRenderer\.invoke\("one:twoFactorEnable"/);
  assert.match(pre, /mfa: \(\) => ipcRenderer\.invoke\("account:pageMfa"\)/);
  assert.match(readFileSync(join(here, "..", "..", "src", "coder-legal.mjs"), "utf8"), /<h2 id="contact">Contact<\/h2>/, "what the card's Contact us opens");
});
