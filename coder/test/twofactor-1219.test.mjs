// TWO-FACTOR AUTHENTICATION WITH AN AUTHENTICATOR APP (owner, 2026-12-19: optional, TOTP only; src/coder-twofactor.mjs and
// coder-auth.mjs). Supabase's MFA is faked here, like the real one where it matters: factors enrolled unverified, a challenge
// then a code, a right code turns the session into aal2 (same session id) and verifies the factor, removing a factor needs aal2.
//   TF-1  enroll → the QR code and the key; the first code turns it on; a wrong code is refused plainly; counted (5 / 15 min).
//   TF-2  the sign-in step is needed only when a verified factor exists and the session is aal1.
//   TF-3  Coder's routes: aal1 refused with "Two-factor code needed." (mfa), aal2 allowed; the desktop credential, Remote Control
//         and the voice's token routes too; no factor, nothing changes.
//   TF-4  trust this computer: the pass is given only to the computer whose key the trust names, signing this very session,
//         just now; useless on another computer, after 30 days, for another account, another session, or a factor made again.
//   TF-5  turning it off needs a current code, then the factor is removed with the aal2 session.
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as nodeSign } from "node:crypto";
import { authUser, proofFor, proofParts, aalOf, verifiedTotp, makeTrust, makePass, trustText, keyHashOf, TRUST_MS, MFA_TRIES } from "../src/coder-auth.mjs";
import { handleMfa, qrPicture, WORDS } from "../src/coder-twofactor.mjs";
import { handleCoder, MFA_NEEDED } from "../src/coder-routes.mjs";
import { handleDesktopRegister } from "../src/coder-local.mjs";
import { handleRemote } from "../src/coder-remote.mjs";
import worker from "../worker.js";

const SB = "https://sb.example";
const KEY = Buffer.alloc(32, 7).toString("base64");
const jwt = (claims) => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".c2ln";
function fakeBucket() {
  const m = new Map(); let n = 0;
  const holds = (k, onlyIf) => { if (!onlyIf) return true; const cur = m.get(k); const match = onlyIf.get("if-match"); if (match !== null && (!cur || match !== '"' + cur.etag + '"')) return false; if (onlyIf.get("if-none-match") === "*" && cur) return false; return true; };
  return { m,
    async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', text: async () => o.v, json: async () => JSON.parse(o.v) } : null; },
    async put(k, v, opts = {}) { if (!holds(k, opts.onlyIf)) return null; const etag = "e" + ++n; m.set(k, { v: String(v), etag }); return { key: k, etag }; },
    async delete(k) { m.delete(k); }, async head(k) { return m.has(k) ? {} : null; },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
/** Supabase's Auth with MFA (TOTP), faked. The authenticator's right code is 123456. */
function fakeSupabase() {
  const users = { u1: { id: "u1", email: "chris@example.com", factors: [] }, u2: { id: "u2", email: "sam@example.com", factors: [] } };
  const tokens = new Map(); let n = 0;
  const calls = [];
  const mint = (uid, sid, aal) => { const t = jwt({ sub: uid, session_id: sid, aal, n: ++n }); tokens.set(t, { uid, sid, aal }); return t; };
  const session = (uid, sid, aal) => ({ access_token: mint(uid, sid, aal), refresh_token: "r" + n, expires_in: 3600, user: { id: uid, email: users[uid].email } });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url), method = init.method || "GET";
    const h = new Headers(init.headers || {});
    const tok = (h.get("authorization") || "").replace(/^Bearer /, "");
    const who = tokens.get(tok);
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ path: u.pathname, method, aal: who && who.aal });
    if (!who) return res(401, { msg: "invalid JWT" });
    const user = users[who.uid];
    if (u.pathname === "/auth/v1/user" && method === "GET") return res(200, JSON.parse(JSON.stringify(user)));
    if (u.pathname === "/auth/v1/factors" && method === "POST") {
      if (body.factor_type !== "totp") return res(422, { msg: "bad type" });
      if (user.factors.some((f) => f.friendly_name === body.friendly_name)) return res(422, { msg: "A factor with the friendly name already exists" });
      const f = { id: "f" + ++n, factor_type: "totp", status: "unverified", friendly_name: body.friendly_name };
      user.factors.push(f);
      return res(200, { id: f.id, type: "totp", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>', secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/Go%20Farther:chris@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Go%20Farther" } });
    }
    const m = /^\/auth\/v1\/factors\/([^/]+)(?:\/(challenge|verify))?$/.exec(u.pathname);
    if (m) {
      const f = user.factors.find((x) => x.id === decodeURIComponent(m[1]));
      if (!f) return res(404, { msg: "factor not found" });
      if (!m[2] && method === "DELETE") {
        if (user.factors.some((x) => x.status === "verified") && who.aal !== "aal2") return res(403, { msg: "AAL2 required" });
        user.factors = user.factors.filter((x) => x !== f);
        return res(200, { id: f.id });
      }
      if (m[2] === "challenge") return res(200, { id: "c" + ++n, type: "totp", expires_at: 0 });
      if (m[2] === "verify") {
        if (!body.challenge_id) return res(422, { msg: "challenge" });
        if (body.code !== "123456") return res(422, { error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
        f.status = "verified";
        return res(200, session(who.uid, who.sid, "aal2"));
      }
    }
    return res(404, { msg: "not here" });
  };
  return { users, tokens, calls, fetchFn, signIn: (uid = "u1", sid = "s-" + ++n) => mint(uid, sid, "aal1") };
}
const env = (extra = {}) => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: KEY, CODER_BUCKET: fakeBucket(), CODER_USERS: "chris@example.com,sam@example.com", CODER_ON: "on", ...extra });
const sidOf = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).session_id;
const proofOf = (e, t) => proofFor(e, sidOf(t));
async function mfa(e, sb, action, token, body = {}, { proof, now } = {}) {
  const r = await handleMfa(new Request("https://gofarther.dev/api/auth/mfa/" + action, { method: "POST", headers: { authorization: "Bearer " + token, "x-coder-proof": proof || (await proofOf(e, token)), "content-type": "application/json" }, body: JSON.stringify(body) }), e, { fetchFn: sb.fetchFn, ...(now ? { now } : {}) });
  return { status: r.status, d: await r.json() };
}
const who = (e, sb, token, proof) => authUser(new Request("https://gofarther.dev/api/coder/chats", { headers: { authorization: "Bearer " + token, "x-coder-proof": proof } }), e, { fetchFn: sb.fetchFn });
/** Turns two-factor on for u1 → the aal2 token. */
async function turnOn(e, sb, token) {
  const en = await mfa(e, sb, "enroll", token);
  const on = await mfa(e, sb, "enable", token, { factorId: en.d.factorId, code: "123456" });
  assert.equal(on.status, 200);
  return on.d.session.access_token;
}
/** A computer's key pair, as the desktop app makes it. */
function computer() {
  const k = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pub = k.publicKey.export({ type: "spki", format: "der" }).toString("base64url");
  return { pub, sign: (text) => nodeSign("sha256", Buffer.from(text), { key: k.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url") };
}

test("TF-1 enroll → QR and key; the first code turns it on (aal2, same session); a wrong code plainly; 5 tries per 15 minutes", async () => {
  const e = env(), sb = fakeSupabase(), t = sb.signIn();
  assert.deepEqual((await mfa(e, sb, "status", t)).d, { ok: true, on: false, needed: false });
  const en = await mfa(e, sb, "enroll", t);
  assert.equal(en.status, 200);
  assert.match(en.d.qr, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/, "Supabase's SVG as a picture the app can show");
  assert.equal(en.d.secret, "JBSWY3DPEHPK3PXP");
  // (Opened again before finishing: the unverified one goes, a new one is made.)
  const en2 = await mfa(e, sb, "enroll", t);
  assert.equal(en2.status, 200);
  assert.equal(sb.users.u1.factors.length, 1);
  assert.notEqual(en2.d.factorId, en.d.factorId);
  const bad = await mfa(e, sb, "enable", t, { factorId: en2.d.factorId, code: "000000" });
  assert.equal(bad.status, 400, "a wrong code is not 401 (the app's 401 renews the session)");
  assert.equal(bad.d.error, WORDS.wrong);
  assert.equal((await mfa(e, sb, "enable", t, { factorId: en2.d.factorId, code: "12345" })).d.error, WORDS.code, "not six digits: Supabase isn't asked");
  const ok = await mfa(e, sb, "enable", t, { factorId: en2.d.factorId, code: "123 456" });
  assert.equal(ok.status, 200);
  assert.equal(aalOf(ok.d.session.access_token), "aal2");
  assert.equal(sidOf(ok.d.session.access_token), sidOf(t), "Supabase keeps the session");
  assert.equal(ok.d.proof, await proofOf(e, ok.d.session.access_token));
  assert.equal(verifiedTotp(sb.users.u1).length, 1);
  assert.equal((await mfa(e, sb, "enroll", ok.d.session.access_token)).status, 409, "already on");
  // RATE LIMIT: five code checks per 15 minutes per account, before Supabase is asked.
  const t2 = sb.signIn();
  const before = sb.calls.filter((c) => c.path.endsWith("/verify")).length;
  for (let i = 0; i < MFA_TRIES; i++) assert.equal((await mfa(e, sb, "verify", t2, { code: "999999" })).status, 400);
  const sixth = await mfa(e, sb, "verify", t2, { code: "123456" });
  assert.equal(sixth.status, 429);
  assert.match(sixth.d.error, /^Too many tries\. Wait 15 minutes, then try again\.$/);
  assert.equal(sb.calls.filter((c) => c.path.endsWith("/verify")).length - before, MFA_TRIES, "the sixth never reaches Supabase");
  // (A session made outside the Worker's own sign-in can't touch two-factor.)
  assert.equal((await mfa(e, sb, "status", sb.signIn(), {}, { proof: "forged" })).status, 401);
  // (Only accounts Coder is open to.)
  assert.equal((await mfa(env({ CODER_USERS: "other@example.com" }), sb, "enroll", sb.signIn())).status, 403);
  assert.equal(qrPicture("javascript:alert(1)"), "", "only an SVG becomes a picture");
});

test("TF-2 the sign-in step only when a verified factor exists and the session is aal1; a right code gives aal2 and a proof", async () => {
  const e = env(), sb = fakeSupabase();
  assert.equal((await mfa(e, sb, "status", sb.signIn())).d.needed, false, "no factor: no step");
  // (A factor started and never finished doesn't count.)
  await mfa(e, sb, "enroll", sb.signIn());
  assert.equal((await mfa(e, sb, "status", sb.signIn())).d.needed, false, "unverified: no step");
  await turnOn(e, sb, sb.signIn());
  const t = sb.signIn();
  assert.deepEqual((await mfa(e, sb, "status", t)).d, { ok: true, on: true, needed: true });
  const v = await mfa(e, sb, "verify", t, { code: "123456" });
  assert.equal(v.status, 200);
  assert.equal(v.d.trust, undefined, "the switch was off: no trust");
  assert.deepEqual((await mfa(e, sb, "status", v.d.session.access_token, {}, { proof: v.d.proof })).d, { ok: true, on: true, needed: false });
  assert.equal((await mfa(e, sb, "verify", t, { code: "abc" })).d.error, WORDS.code);
});

test("TF-3 Coder's routes: aal1 refused (\"Two-factor code needed.\", mfa), aal2 allowed; the desktop credential and Remote Control too", async () => {
  const e = env(), sb = fakeSupabase();
  const t0 = sb.signIn();
  // (Two-factor off: nothing changes.)
  assert.equal((await who(e, sb, t0, await proofOf(e, t0))).id, "u1");
  const t2 = await turnOn(e, sb, t0);
  const t1 = sb.signIn();
  assert.deepEqual(await who(e, sb, t1, await proofOf(e, t1)), { mfa: true });
  assert.equal((await who(e, sb, t2, await proofOf(e, t2))).id, "u1", "aal2");
  const deps = { authUser: (r) => authUser(r, e, { fetchFn: sb.fetchFn }) };
  const ask = (path, tok, init = {}) => new Request("https://gofarther.dev" + path, { ...init, headers: { authorization: "Bearer " + tok, "x-coder-proof": init.proof || "", ...(init.headers || {}) } });
  for (const path of ["/api/coder/chats", "/api/coder/profile", "/api/coder/voice/session"]) {
    const r = await handleCoder(ask(path, t1, { proof: await proofOf(e, t1), method: path.includes("voice") ? "POST" : "GET" }), e, { waitUntil() {} }, { ...deps, cloudPaused: true });
    assert.equal(r.status, 401, path);
    assert.deepEqual(await r.json(), { error: MFA_NEEDED, mfa: true }, path);
  }
  const ok = await handleCoder(ask("/api/coder/profile", t2, { proof: await proofOf(e, t2) }), e, { waitUntil() {} }, { ...deps, cloudPaused: true });
  assert.equal(ok.status, 200, "aal2 gets in");
  const reg = await handleDesktopRegister(ask("/api/coder/desktop/register", t1, { method: "POST", proof: await proofOf(e, t1), headers: { "x-coder-desktop-app": "1", "content-type": "application/json" } }), e, { ...deps, coderAllowed: () => true });
  assert.equal(reg.status, 401);
  assert.equal((await reg.json()).mfa, true, "the desktop credential");
  const rc = await handleRemote(ask("/api/coder/remote/list", t1, { proof: await proofOf(e, t1) }), e, { ...deps, coderAllowed: () => true });
  assert.equal(rc.status, 401);
  assert.equal((await rc.json()).mfa, true, "Remote Control");
  assert.equal(MFA_NEEDED, "Two-factor code needed.");
});

test("TF-4 trust this computer: only that computer's key, signing this very session, now; useless elsewhere, after 30 days, or for a factor made again", async () => {
  const e = env(), sb = fakeSupabase();
  await turnOn(e, sb, sb.signIn());
  const pc = computer(), thief = computer();
  const t0 = sb.signIn();
  const v = await mfa(e, sb, "verify", t0, { code: "123456", trust: { key: pc.pub } });
  const trust = v.d.trust;
  assert.ok(trust, "the switch on: a trust");
  const T0 = Date.now();
  // A LATER SIGN-IN ON THIS COMPUTER: it signs the new session and gets a pass; with it, Coder lets it in at aal1.
  const t1 = sb.signIn();
  const p1 = await proofOf(e, t1);
  const at = T0;
  const good = await mfa(e, sb, "trust", t1, { trust, key: pc.pub, at, sig: pc.sign(trustText(sidOf(t1), "u1", at)) }, { now: T0 });
  assert.equal(good.status, 200);
  assert.equal(proofParts(good.d.proof).base, p1, "the sign-in proof, with the pass after it");
  assert.equal((await who(e, sb, t1, good.d.proof)).id, "u1", "trusted for this session");
  assert.equal((await mfa(e, sb, "status", t1, {}, { proof: good.d.proof })).d.needed, false);
  // ANOTHER SESSION (a token stolen from elsewhere) with this session's pass: refused.
  const t3 = sb.signIn();
  assert.deepEqual(await who(e, sb, t3, (await proofOf(e, t3)) + "." + proofParts(good.d.proof).pass), { mfa: true }, "a pass is for its own session only");
  // ANOTHER COMPUTER with the stolen trust: its own key isn't the one the trust names; the right key without its private key can't sign.
  const t4 = sb.signIn();
  const atk = (o) => mfa(e, sb, "trust", t4, { trust, at, ...o }, { now: T0 });
  assert.equal((await atk({ key: thief.pub, sig: thief.sign(trustText(sidOf(t4), "u1", at)) })).status, 403, "another key");
  assert.equal((await atk({ key: pc.pub, sig: thief.sign(trustText(sidOf(t4), "u1", at)) })).status, 403, "signed by another key");
  assert.equal((await atk({ key: pc.pub, sig: pc.sign(trustText(sidOf(t1), "u1", at)) })).status, 403, "a signature of another session");
  assert.equal((await atk({ key: pc.pub, sig: pc.sign(trustText(sidOf(t4), "u1", at - 6 * 60 * 1000)), at: at - 6 * 60 * 1000 })).status, 403, "an old signature");
  assert.equal((await atk({ key: pc.pub, sig: "" })).d.untrusted, true);
  // ANOTHER ACCOUNT: the trust names u1.
  sb.users.u2.factors = [{ id: sb.users.u1.factors[0].id, factor_type: "totp", status: "verified" }];
  const s2 = sb.signIn("u2");
  assert.equal((await mfa(e, sb, "trust", s2, { trust, key: pc.pub, at, sig: pc.sign(trustText(sidOf(s2), "u2", at)) }, { now: T0 })).status, 403);
  // AFTER 30 DAYS: the trust and every pass made from it end.
  const late = T0 + TRUST_MS + 1000;
  const t5 = sb.signIn();
  assert.equal((await mfa(e, sb, "trust", t5, { trust, key: pc.pub, at: late, sig: pc.sign(trustText(sidOf(t5), "u1", late)) }, { now: late })).status, 403, "the trust ran out");
  const shortPass = await makePass(e, { sid: sidOf(t1), uid: "u1", factor: sb.users.u1.factors[0].id, until: Date.now() - 1 });
  assert.deepEqual(await who(e, sb, t1, p1 + "." + shortPass), { mfa: true }, "a pass past its trust's end");
  // A FORGED TRUST (not signed by the Worker): refused.
  const forged = Buffer.from(JSON.stringify({ u: "u1", f: sb.users.u1.factors[0].id, k: await keyHashOf(thief.pub), x: late })).toString("base64url") + "." + "A".repeat(43);
  assert.equal((await mfa(e, sb, "trust", t4, { trust: forged, key: thief.pub, at, sig: thief.sign(trustText(sidOf(t4), "u1", at)) }, { now: T0 })).status, 403);
  // TWO-FACTOR OFF AND ON AGAIN: a new factor; the old trust and pass are worth nothing.
  const off = await mfa(e, sb, "off", t1, { code: "123456" }, { proof: good.d.proof });
  assert.equal(off.status, 200);
  assert.equal(verifiedTotp(sb.users.u1).length, 0);
  await turnOn(e, sb, sb.signIn());
  assert.deepEqual(await who(e, sb, t1, good.d.proof), { mfa: true }, "the old pass");
  const t6 = sb.signIn();
  assert.equal((await mfa(e, sb, "trust", t6, { trust, key: pc.pub, at, sig: pc.sign(trustText(sidOf(t6), "u1", at)) }, { now: T0 })).status, 403, "the old trust");
  assert.ok(await makeTrust(e, { uid: "u1", factor: "f", keyHash: "k" }));
});

test("TF-5 turning it off needs a current code first; then the factor is removed with the aal2 session", async () => {
  const e = env(), sb = fakeSupabase();
  const t2 = await turnOn(e, sb, sb.signIn());
  const p2 = await proofOf(e, t2);
  assert.equal((await mfa(e, sb, "off", t2, {}, { proof: p2 })).d.error, WORDS.code, "no code, nothing done");
  assert.equal((await mfa(e, sb, "off", t2, { code: "111111" }, { proof: p2 })).d.error, WORDS.wrong);
  assert.equal(verifiedTotp(sb.users.u1).length, 1, "still on");
  const before = sb.calls.length;
  const off = await mfa(e, sb, "off", t2, { code: "123456" }, { proof: p2 });
  assert.equal(off.status, 200);
  const del = sb.calls.slice(before).find((c) => c.method === "DELETE");
  assert.equal(del.aal, "aal2", "Supabase removes it only for aal2");
  assert.equal(sb.users.u1.factors.length, 0);
  assert.equal((await mfa(e, sb, "off", off.d.session.access_token, { code: "123456" }, { proof: off.d.proof })).d.error, WORDS.off);
  // (Off: an aal1 session gets in again.)
  const t = sb.signIn();
  assert.equal((await who(e, sb, t, await proofOf(e, t))).id, "u1");
});

test("TF-6 the Worker routes /api/auth/mfa/* to two-factor", async () => {
  const r = await worker.fetch(new Request("https://gofarther.dev/api/auth/mfa/nope", { method: "POST" }), { SUPABASE_URL: SB, SUPABASE_ANON_KEY: "a" }, { waitUntil() {} });
  assert.equal(r.status, 404);
  const g = await worker.fetch(new Request("https://gofarther.dev/api/auth/mfa/status", { method: "GET" }), { SUPABASE_URL: SB, SUPABASE_ANON_KEY: "a" }, { waitUntil() {} });
  assert.equal(g.status, 405);
});
