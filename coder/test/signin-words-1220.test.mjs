// SIGN-IN IN PLAIN WORDS (2026-12-20, found live in the desktop app against the test copy: a wrong email code on the voice
// view's sign-in card showed Supabase's own "Token has expired or is invalid"). src/coder-signin-words.mjs.
//   SW-1 the three copies (Worker, desktop card, website) are the same text
//   SW-2 Supabase's errors → plain words; anything else → "" ; Coder's own words are never changed
//   SW-3 the Worker's verify: a wrong code (Supabase's otp_expired) → "That code isn't right. Check it, or send a new one.";
//        an email Coder isn't open to gets the very same answer; Supabase down is not a wrong code; never Supabase's text
//   SW-4 the Worker's code sending: Supabase's limit, a failed email, a disabled sign-up and an unknown error, all plainly
//   SW-5 two-factor: whatever Supabase says, the app gets the Worker's own words, never Supabase's
//   SW-6 the website: an answer with Supabase's text (an older Worker) is shown plainly; the Worker's own words as they are
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { plainSigninError, supabaseErrorText } from "../src/coder-signin-words.mjs";
import { handleSignin, WRONG_CODE } from "../src/coder-signin.mjs";
import { handleMfa, WORDS } from "../src/coder-twofactor.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import { DELETED_WORDS } from "../src/coder-account-scope.mjs";

const require = createRequire(import.meta.url);
const HERE = (p) => new URL("../" + p, import.meta.url);
const SI = require("../desktop/voice-signin.js");

const between = (file) => {
  const s = readFileSync(HERE(file), "utf8");
  const a = s.indexOf("// SIGNIN-WORDS-START"), b = s.indexOf("// SIGNIN-WORDS-END");
  assert.ok(a >= 0 && b > a, file + " has the block");
  return s.slice(a, b).split("\n").map((l) => l.trim()).join("\n");
};

// Supabase's own answers (GoTrue), as it words them → what is shown.
export const TABLE = [
  [{ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, "That code isn't right. Check it, or send a new one."],
  ["Token has expired or is invalid", "That code isn't right. Check it, or send a new one."],
  ["Email link is invalid or has expired", "That code isn't right. Check it, or send a new one."],
  [{ error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 42 seconds." }, "Wait 42 seconds, then send a new code."],
  ["For security purposes, you can only request this after 1 second.", "Wait 1 second, then send a new code."],
  [{ error_code: "over_email_send_rate_limit", msg: "Email rate limit exceeded" }, "Too many codes right now. Wait a few minutes, then try again."],
  [{ error_code: "over_request_rate_limit", msg: "Request rate limit reached" }, "Too many codes right now. Wait a few minutes, then try again."],
  [{ error_code: "email_not_confirmed", msg: "Email not confirmed" }, "This email isn't confirmed yet. Send a new code and enter it."],
  [{ error_code: "email_address_invalid", msg: 'Email address "a@b.co" is invalid' }, "Enter a valid email."],
  ["Unable to validate email address: invalid format", "Enter a valid email."],
  [{ error_code: "user_banned", msg: "User is banned" }, "This account can't sign in."],
  [{ error_code: "otp_disabled", msg: "Signups not allowed for otp" }, "Sign-in by email isn't open to this address."],
  [{ error_code: "email_address_not_authorized", msg: "Email address not authorized" }, "Sign-in by email isn't open to this address."],
  [{ error_code: "unexpected_failure", msg: "Error sending magic link email" }, "The code could not be sent. Try again in a minute."],
  [{ error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" }, "That code didn't work. Enter the newest code from your authenticator app."],
  [{ error_code: "mfa_challenge_expired", msg: "MFA challenge has expired" }, "That code didn't work. Enter the newest code from your authenticator app."],
  [{ error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" }, "Sign in again."],
  [{ error_description: "Invalid Refresh Token: Refresh Token Not Found" }, "Sign in again."],
];
const raw = (x) => (typeof x === "string" ? x : supabaseErrorText(x));
// The Worker's and the apps' own words: they are already plain and must come through as they are.
const OWN = [WRONG_CODE, "Enter a valid email.", "Enter the code from the email.", "Start again: enter your email.", "Too many codes for this email. Wait 3 minutes, then try again.",
  "Too many tries with the code. Wait 2 minutes, then start again.", "Too many tries at once. Try again in a minute.", "Sign-in could not be reached. Try again.", "Sign-in did not finish. Try again.",
  "sign-in is not set up", "The code could not be sent. Try again in a minute.", DELETED_WORDS, ...Object.values(WORDS).filter((w) => typeof w === "string"), WORDS.many(15), "Something went wrong. Try again.", "Coder is not open to this account yet."];

test("SW-1 one function, letter for letter, in the Worker, the desktop card and the website", () => {
  const w = between("src/coder-signin-words.mjs");
  assert.equal(between("desktop/voice-signin.js"), w, "the desktop card's copy");
  assert.equal(between("public/auth.js"), w, "the website's copy");
  assert.equal(typeof SI.plainSigninError, "function");
});

test("SW-2 Supabase's errors in plain words, in all three; anything else is \"\"; Coder's own words are left alone", () => {
  const ctx = vm.createContext({});
  vm.runInContext(between("public/auth.js") + "\nthis.f = plainSigninError;", ctx);
  for (const [sb, want] of TABLE) {
    const t = raw(sb);
    assert.equal(plainSigninError(t), want, t);
    assert.equal(SI.plainSigninError(t), want, "desktop: " + t);
    assert.equal(ctx.f(t), want, "website: " + t);
  }
  for (const w of OWN) {
    assert.equal(plainSigninError(w), "", w);
    // (Ours are put through the safety net on the apps' side: they must come out unchanged.)
    assert.equal(SI.plainSigninError(w) || w, w);
  }
  for (const x of ["", null, undefined, "something nobody expected", 42]) assert.equal(plainSigninError(x), "");
  assert.equal(supabaseErrorText({ error_code: "otp_expired", msg: "Token has expired or is invalid", other: "secret" }), "otp_expired Token has expired or is invalid");
  assert.equal(supabaseErrorText(null), "");
});

// ── the Worker ──
const KEY = Buffer.alloc(32, 7).toString("base64");
function fakeBucket() {
  const m = new Map(); let n = 0;
  return { m,
    async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', text: async () => o.v, json: async () => JSON.parse(o.v) } : null; },
    async put(k, v, opts = {}) { const cur = m.get(k); const oi = opts.onlyIf; if (oi) { const match = oi.get ? oi.get("if-match") : null; if (match !== null && match !== undefined && (!cur || match !== '"' + cur.etag + '"')) return null; if (oi.get && oi.get("if-none-match") === "*" && cur) return null; } const etag = "e" + ++n; m.set(k, { v: String(v), etag }); return { key: k, etag }; },
    async delete(k) { m.delete(k); }, async head(k) { return m.has(k) ? {} : null; },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const envFor = (extra = {}) => ({ SUPABASE_URL: "https://sb.example", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: KEY, CODER_ON: "on", CODER_USERS: "me@example.com", CODER_BUCKET: fakeBucket(), ...extra });
/** Supabase that sends codes and answers every code check with `verify` ([status, body]). */
const supa = ({ otp = [200, {}], verify }) => {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const path = new URL(url).pathname.replace("/auth/v1/", "");
    calls.push(path);
    const [status, body] = path === "otp" ? otp : verify;
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetchFn };
};
const post = async (env, sb, action, body) => {
  const r = await handleSignin(new Request("https://gofarther.dev/api/auth/" + action, { method: "POST", body: JSON.stringify(body) }), env, { fetchFn: sb.fetchFn });
  const text = await r.text();
  return { status: r.status, text, d: JSON.parse(text) };
};
const ticketFor = async (env, sb, email = "me@example.com") => (await post(env, sb, "signin", { email })).d.ticket;

test("SW-3 the Worker's verify: a wrong code in plain words, the same for an email Coder isn't open to; Supabase down isn't a wrong code; never Supabase's text", async () => {
  const env = envFor();
  const wrong = supa({ verify: [403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }] });
  const r = await post(env, wrong, "verify", { email: "me@example.com", code: "111111", type: "email", ticket: await ticketFor(env, wrong) });
  assert.deepEqual([r.status, r.d], [401, { error: "That code isn't right. Check it, or send a new one." }]);
  assert.doesNotMatch(r.text, /Token has expired|otp_expired/);
  assert.equal(WRONG_CODE, "That code isn't right. Check it, or send a new one.");
  // (Not open to this email: no code was sent and Supabase isn't asked; the answer can't be told apart.)
  const env2 = envFor({ CODER_USERS: "someone@example.com" });
  const nb = supa({ verify: [500, {}] });
  const n = await post(env2, nb, "verify", { email: "me@example.com", code: "111111", type: "email", ticket: await ticketFor(env2, nb) });
  assert.deepEqual([n.status, n.d], [401, { error: WRONG_CODE }]);
  assert.equal(nb.calls.includes("verify"), false);
  // Supabase's other refusals, plainly, and its limit as a 429.
  for (const [status, body, want, code] of [
    [429, { error_code: "over_request_rate_limit", msg: "Request rate limit reached" }, "Too many codes right now. Wait a few minutes, then try again.", 429],
    [400, { error_code: "email_not_confirmed", msg: "Email not confirmed" }, "This email isn't confirmed yet. Send a new code and enter it.", 401],
    [403, { error_code: "user_banned", msg: "User is banned" }, "This account can't sign in.", 401],
    [400, { msg: "some brand new error text from Supabase" }, WRONG_CODE, 401],
    [400, {}, WRONG_CODE, 401],
    [500, { msg: "database is on fire" }, "Sign-in could not be reached. Try again.", 502],
    [503, {}, "Sign-in could not be reached. Try again.", 502],
  ]) {
    const e = envFor(), sb = supa({ verify: [status, body] });
    const x = await post(e, sb, "verify", { email: "me@example.com", code: "111111", type: "email", ticket: await ticketFor(e, sb) });
    assert.deepEqual([x.status, x.d.error], [code, want], JSON.stringify(body));
    if (body.msg) assert.equal(x.text.includes(body.msg), false, "never Supabase's text: " + body.msg);
  }
});

test("SW-4 the Worker's code sending: Supabase's limit, a failed email, a disabled sign-up and an unknown error, plainly", async () => {
  for (const [status, body, want, code] of [
    [429, { error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 42 seconds." }, "Wait 42 seconds, then send a new code.", 429],
    [429, { error_code: "over_email_send_rate_limit", msg: "Email rate limit exceeded" }, "Too many codes right now. Wait a few minutes, then try again.", 429],
    [500, { error_code: "unexpected_failure", msg: "Error sending magic link email" }, "The code could not be sent. Try again in a minute.", 502],
    [422, { error_code: "otp_disabled", msg: "Signups not allowed for otp" }, "Sign-in by email isn't open to this address.", 502],
    [400, { error_code: "email_address_invalid", msg: 'Email address "me@example.com" is invalid' }, "Enter a valid email.", 502],
    [500, { msg: "pq: connection refused at 10.0.0.3" }, "The code could not be sent. Try again in a minute.", 502],
  ]) {
    const r = await post(envFor(), supa({ otp: [status, body] }), "signin", { email: "me@example.com" });
    assert.deepEqual([r.status, r.d], [code, { error: want }], body.msg);
    assert.equal(r.text.includes(body.msg), false, "never Supabase's text");
  }
});

test("SW-5 two-factor: whatever Supabase says, the Worker's own words, never Supabase's", async () => {
  const jwt = (c) => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(c)).toString("base64url") + ".c2ln";
  const tok = jwt({ sub: "u1", session_id: "s1", aal: "aal1" });
  const user = { id: "u1", email: "me@example.com", factors: [{ id: "f1", factor_type: "totp", status: "verified" }] };
  for (const [step, status, body, want] of [
    ["verify", 422, { error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" }, WORDS.wrong],
    ["verify", 422, { error_code: "mfa_challenge_expired", msg: "MFA challenge 1234 has expired, verify against another challenge or create a new challenge." }, WORDS.wrong],
    ["verify", 429, { error_code: "over_request_rate_limit", msg: "Request rate limit reached" }, WORDS.busy],
    ["verify", 500, { msg: "internal server error: pq broken" }, WORDS.down],
    ["challenge", 500, { msg: "internal server error: pq broken" }, WORDS.down],
    ["challenge", 404, { error_code: "mfa_factor_not_found", msg: "Factor not found" }, WORDS.down],
  ]) {
    const env = envFor();
    const fetchFn = async (url, init = {}) => {
      const p = new URL(url).pathname.replace("/auth/v1/", ""), m = init.method || "GET";
      const res = (s, b) => new Response(JSON.stringify(b), { status: s });
      if (p === "user" && m === "GET") return res(200, user);
      if (p.endsWith("/challenge")) return step === "challenge" ? res(status, body) : res(200, { id: "c1" });
      if (p.endsWith("/verify")) return res(status, body);
      return res(404, { msg: "not here" });
    };
    const r = await handleMfa(new Request("https://gofarther.dev/api/auth/mfa/verify", { method: "POST", headers: { authorization: "Bearer " + tok, "x-coder-proof": await proofFor(env, "s1"), "content-type": "application/json" }, body: JSON.stringify({ code: "111111" }) }), env, { fetchFn });
    const text = await r.text();
    assert.equal(JSON.parse(text).error, want, step + " " + body.msg);
    assert.equal(text.includes(body.msg), false, "never Supabase's text");
  }
  assert.equal(plainSigninError("Invalid TOTP code entered"), WORDS.wrong, "the apps' safety net says the Worker's own words");
});

test("SW-6 the website: Supabase's text from an older Worker is shown plainly; the Worker's own words as they are", async () => {
  let answer = [401, { error: "Token has expired or is invalid" }];
  const fetch = async () => new Response(JSON.stringify(answer[1]), { status: answer[0] });
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const window = { addEventListener() {} };
  vm.runInContext(readFileSync(HERE("public/auth.js"), "utf8"), vm.createContext({ window, localStorage: mem(), sessionStorage: mem(), navigator: {}, location: { reload() {} }, fetch }));
  await window.Auth.sendCode("me@example.com").catch(() => {});
  await assert.rejects(window.Auth.verifyCode("me@example.com", "111111", "email"), (e) => e.message === WRONG_CODE);
  answer = [401, { error: WRONG_CODE }];
  await assert.rejects(window.Auth.verifyCode("me@example.com", "111111", "email"), (e) => e.message === WRONG_CODE);
  answer = [429, { error: "Too many tries with the code. Wait 2 minutes, then start again.", restart: true }];
  await assert.rejects(window.Auth.verifyCode("me@example.com", "111111", "email"), (e) => e.message === "Too many tries with the code. Wait 2 minutes, then start again." && e.restart === true);
  answer = [429, { error: "For security purposes, you can only request this after 9 seconds." }];
  await assert.rejects(window.Auth.sendCode("me@example.com"), (e) => e.message === "Wait 9 seconds, then send a new code.");
});
