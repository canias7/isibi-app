// SIGN IN WITH APPLE, GOOGLE OR GITHUB (owner, 2026-12-11): src/coder-oauth.mjs, the card (public/*), the desktop return.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { handleOAuth, isOAuthPath, sha256 } from "../src/coder-oauth.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const KEY = "k".repeat(40);
function bucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
}
const jwt = (claims) => "x." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".y";
function setup({ on = { google: true, github: false, apple: false }, tokenOk = true } = {}) {
  const env = { SUPABASE_URL: "https://sb.example", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: KEY, CODER_BUCKET: bucket() };
  const calls = [];
  const fetchFn = async (u, o = {}) => {
    calls.push([String(u), o]);
    if (String(u).endsWith("/auth/v1/settings")) return new Response(JSON.stringify({ external: on }));
    if (String(u).includes("grant_type=pkce")) return tokenOk ? new Response(JSON.stringify({ access_token: jwt({ session_id: "S1" }), refresh_token: "R", expires_in: 3600, user: { id: "u1", email: "me@example.com" } })) : new Response("{}", { status: 400 });
    return new Response("{}", { status: 404 });
  };
  const call = (path, init) => handleOAuth(new Request("https://gofarther.dev" + path, init), env, { fetchFn });
  return { env, calls, call };
}
const K = "a".repeat(43);

test("SO1: the routes are recognised; providers says which are switched on", async () => {
  assert.ok(isOAuthPath("/api/auth/providers") && isOAuthPath("/api/auth/oauth/start") && isOAuthPath("/api/auth/oauth/claim"));
  assert.ok(!isOAuthPath("/api/auth/signin"));
  const s = setup();
  assert.deepEqual(await (await s.call("/api/auth/providers")).json(), { providers: { apple: false, google: true, github: false } });
});

test("SO2: a provider that is off goes back calmly (web: #gf_oauth_off; desktop: a small page), never to Supabase", async () => {
  const s = setup();
  const h = await sha256(K);
  const r = await s.call("/api/auth/oauth/start?provider=github&h=" + h);
  assert.equal(r.headers.get("location"), "/#gf_oauth_off=github");
  const d = await s.call("/api/auth/oauth/start?provider=github&from=desktop&h=" + h);
  assert.match(await d.text(), /GitHub sign-in isn&#39;t set up yet/);
  assert.equal((await s.call("/api/auth/oauth/start?provider=evil&h=" + h)).headers.get("location"), "/#gf_oauth_error=1");
});

test("SO2b: a sign-in service that can't be asked for a moment is not one that is off: the page is told so, and the start says to try again", async () => {
  const h = await sha256(K);
  for (const down of [async () => { throw new TypeError("fetch failed"); }, async () => new Response("busy", { status: 503 }), async () => new Response("<html>")]) {
    const env = { SUPABASE_URL: "https://sb.example", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: KEY, CODER_BUCKET: bucket() }, call = (p) => handleOAuth(new Request("https://gofarther.dev" + p), env, { fetchFn: down });
    assert.deepEqual(await (await call("/api/auth/providers")).json(), { providers: null }, "the page lets the button be pressed");
    assert.equal((await call("/api/auth/oauth/start?provider=google&h=" + h)).headers.get("location"), "/#gf_oauth_error=1");
    const t = await (await call("/api/auth/oauth/start?provider=google&from=desktop&h=" + h)).text(); assert.match(t, /Go back to the app and try again/); assert.doesNotMatch(t, /set up yet/);
  }
  assert.match(read("public/app.js"), /providersOn = \(d && d\.providers\) \|\| null/, "the page: none known, none refused");
});

test("SO3: the full web round trip: PKCE start, one-time state, code exchange, claim only with the page's secret, once", async () => {
  const s = setup();
  const h = await sha256(K);
  const r = await s.call("/api/auth/oauth/start?provider=google&h=" + h);
  const to = new URL(r.headers.get("location"));
  assert.equal(to.origin + to.pathname, "https://sb.example/auth/v1/authorize");
  assert.equal(to.searchParams.get("provider"), "google");
  assert.equal(to.searchParams.get("code_challenge_method"), "s256");
  const back = new URL(to.searchParams.get("redirect_to"));
  assert.equal(back.origin + back.pathname, "https://gofarther.dev/api/auth/oauth/callback");
  const state = back.searchParams.get("s");
  const kept = s.env.CODER_BUCKET.m.get("coder/oauth/flow/" + state + ".json"); // (Sealed, 2026-12-29: the verifier is seen at the exchange.)
  const cb = await s.call("/api/auth/oauth/callback?s=" + state + "&code=C1");
  const ex = s.calls.find((c) => c[0].includes("grant_type=pkce"));
  const { auth_code, code_verifier: verifier, ...rest } = JSON.parse(ex[1].body);
  assert.deepEqual([auth_code, rest], ["C1", {}]);
  assert.equal(await sha256(verifier), to.searchParams.get("code_challenge"), "S256 of the verifier kept here");
  assert.ok(!to.toString().includes(verifier), "the verifier never leaves the Worker");
  assert.ok(kept && !kept.includes(verifier), "nor is it kept in plain words");
  const id = /^\/#gf_oauth=([A-Za-z0-9_-]{43})$/.exec(cb.headers.get("location"))[1];
  // The state is used once.
  assert.equal((await s.call("/api/auth/oauth/callback?s=" + state + "&code=C1")).headers.get("location"), "/#gf_oauth_error=1");
  const claim = (k) => s.call("/api/auth/oauth/claim", { method: "POST", body: JSON.stringify({ id, k }) });
  assert.equal((await claim("b".repeat(43))).status, 401, "another secret gets nothing");
  const ok = await (await claim(K)).json();
  assert.equal(ok.session.user.email, "me@example.com");
  assert.ok(ok.proof.length > 20, "the Worker's proof comes with it");
  assert.equal((await claim(K)).status, 401, "only once");
});

test("SO4: desktop finishes into gofarther://signin; a failed exchange gives no session", async () => {
  const s = setup();
  const r = await s.call("/api/auth/oauth/start?provider=google&from=desktop&h=" + (await sha256(K)));
  const state = new URL(new URL(r.headers.get("location")).searchParams.get("redirect_to")).searchParams.get("s");
  const cb = await s.call("/api/auth/oauth/callback?s=" + state + "&code=C1");
  assert.match(cb.headers.get("location"), /^gofarther:\/\/signin\?id=[A-Za-z0-9_-]{43}$/);
  const f = setup({ tokenOk: false });
  const r2 = await f.call("/api/auth/oauth/start?provider=google&h=" + (await sha256(K)));
  const st2 = new URL(new URL(r2.headers.get("location")).searchParams.get("redirect_to")).searchParams.get("s");
  assert.equal((await f.call("/api/auth/oauth/callback?s=" + st2 + "&code=C1")).headers.get("location"), "/#gf_oauth_error=1");
  assert.equal([...f.env.CODER_BUCKET.m.keys()].filter((k) => k.includes("/done/")).length, 0);
});

test("SO5: the card: Apple only on a Mac, Google and GitHub everywhere, the new words, the Terms line, email unchanged", () => {
  const js = read("public/app.js"), html = read("public/index.html"), auth = read("public/auth.js");
  assert.match(js, /const PROVIDERS = isMac \? \['apple', 'google', 'github'\] : \['google', 'github'\];/);
  assert.match(js, /' sign-in isn\\u2019t set up yet\. Use email for now\.'/);
  assert.match(js, /'Continue with email'/);
  assert.match(html, /New here\? Signing in makes your account\./);
  assert.match(html, /We’ll email you a code\./);
  assert.match(html.replace(/<[^>]+>/g, ''), /By continuing, you agree to the Terms and Privacy Policy\./);
  assert.match(auth, /sendCode, verifyCode, oauthStart, oauthClaim/);
  assert.doesNotMatch(html + js, /Claude|Anthropic/);
});

test("SO6: the desktop app opens the start in the browser and reads only gofarther://signin?id=<43>", () => {
  const require = createRequire(import.meta.url);
  const { isSigninStart, signinIdOf } = require("../desktop/links.js");
  assert.ok(isSigninStart("https://gofarther.dev/api/auth/oauth/start?provider=google"));
  assert.ok(!isSigninStart("https://evil.example/api/auth/oauth/start"));
  assert.equal(signinIdOf("gofarther://signin?id=" + K), K);
  assert.equal(signinIdOf("gofarther://signin?id=" + K + "&x=1"), "");
  assert.equal(signinIdOf("gofarther://other?id=" + K), "");
  const main = read("desktop/main.js");
  assert.match(main, /app\.setAsDefaultProtocolClient\("gofarther"\)/);
  assert.match(main, /app\.on\("open-url"/);
  assert.match(read("desktop/package.json"), /"schemes": \[\s*"gofarther"\s*\]/);
});
