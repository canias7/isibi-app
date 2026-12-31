// SIGNING IN AT ITS LIMITS (2026-12-25): codes sent and tried, wrong, old, repeated and somebody else's, each count exact and at the same
// moment; Google, GitHub and Apple with every wrong way back; a session renewed after its account is gone. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { handleSignin, WRONG_CODE } from "../src/coder-signin.mjs";
import { handleOAuth, FLOW_MS, DONE_MS, sha256 } from "../src/coder-oauth.mjs";
import { proofFor, TICKET_MS, CODE_WINDOW_MS, SEND_WINDOW_MS, IP_SEND_WINDOW_MS, networkOf } from "../src/coder-auth.mjs";
import { deletedKey } from "../src/coder-account-scope.mjs";

const idOf = (email) => "account-" + email.replace(/\W/g, "-");
const jwt = (c) => "x." + Buffer.from(JSON.stringify(c)).toString("base64url") + ".y";
function bucket() {
  const m = new Map(); let n = 0;
  return { m, get: async (k) => { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', text: async () => o.v } : null; }, head: async (k) => (m.has(k) ? {} : null), delete: async (k) => { m.delete(k); }, list: async () => ({ objects: [], truncated: false }),
    put: async (k, v, { onlyIf } = {}) => { const cur = m.get(k); if (onlyIf) { const a = onlyIf.get("if-match"); if (a && (!cur || a !== '"' + cur.etag + '"')) return null; if (onlyIf.get("if-none-match") === "*" && cur) return null; } m.set(k, { v, etag: "e" + ++n }); return {}; } };
}
/** Sign-in with a pretend Supabase that knows one live code for each email. */
function setup(t, more = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 25, 12) });
  const env = { SUPABASE_URL: "https://sb.example", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: "k".repeat(40), CODER_ON: "on", CODER_USERS: "everyone", CODER_BUCKET: bucket(), ...more }, S = { codes: new Map(), sent: 0, tried: 0, on: { google: true, github: true, apple: true }, sid: 0 };
  const session = (email) => ({ access_token: jwt({ session_id: "S" + ++S.sid }), refresh_token: "R" + S.sid, expires_in: 3600, user: { id: idOf(email), email } });
  S.fetch = async (u, o = {}) => {
    const path = new URL(u).pathname.replace("/auth/v1/", ""), b = o.body ? JSON.parse(o.body) : {};
    if (S.down) throw new Error("down");
    if (path === "settings") return Response.json({ external: S.on });
    if (path === "otp") { S.sent++; S.codes.set(b.email, "1234" + String(S.sent).padStart(2, "0")); return Response.json({}); }
    if (path === "verify") { S.tried++; if (S.codes.get(b.email) !== b.token) return Response.json({ error_code: "otp_expired", msg: "Token has expired or is invalid" }, { status: 403 }); S.codes.delete(b.email); return Response.json(session(b.email)); }
    if (path === "token" && b.auth_code) return b.auth_code === "good" && !S.usedCode ? (S.usedCode = 1, S.verifier = b.code_verifier, Response.json(session("g@x.test"))) : Response.json({}, { status: 400 });
    if (path === "token") return b.refresh_token === "R1" ? Response.json({ ...session("a@x.test"), access_token: jwt({ session_id: "S1" }) }) : Response.json({}, { status: 400 });
    return Response.json({}, { status: 404 });
  };
  const post = async (what, body, ip) => { const r = await handleSignin(new Request("https://gofarther.dev/api/auth/" + what, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: ip ? { "cf-connecting-ip": ip } : {} }), env, { fetchFn: S.fetch }); return { status: r.status, d: await r.json() }; };
  const oauth = async (path, init) => handleOAuth(new Request("https://gofarther.dev" + path, init), env, { fetchFn: S.fetch });
  return { env, S, post, oauth, go: (ms) => t.mock.timers.setTime(Date.now() + ms), ask: async (email) => (await post("signin", { email })).d.ticket };
}

test("emails and codes of every shape: refused in plain words before anything is sent or counted", async (t) => {
  const { S, post, ask } = setup(t);
  for (const e of ["", " ", "a", "a@", "@b.co", "a@b", "a b@x.test", "a@b..com", "a@x.test\nbcc:b@x.test", null, 7, {}, ["a@x.test"], "a".repeat(400) + "@x.test"]) { const r = await post("signin", { email: e }); assert.equal(r.status, 400, JSON.stringify(e)?.slice(0, 30)); assert.equal(r.d.error, "Enter a valid email."); }
  for (const b of ["{", "null", "[]", "7", ""]) assert.equal((await post("signin", b)).status, 400, b); assert.equal(S.sent, 0);
  const ticket = await ask(" A@X.test "); for (const code of ["", "123", "12345678901", "abcdef", "12 34 5a", null, 123456, {}, "１２３４５６"]) assert.equal((await post("verify", { email: "a@x.test", code, ticket })).status, 400, String(code)); assert.equal(S.tried, 0);
  const ok = await post("verify", { email: "A@x.TEST", code: " 1234-01 ", ticket }); assert.equal(ok.status, 200, "pasted with spaces, in capitals: " + ok.d.error); assert.ok(ok.d.proof); assert.equal(ok.d.session.user.email, "a@x.test");
});

test("a code works once, for its own email, with its own ticket, for 15 minutes to the second", async (t) => {
  const { S, post, ask, go } = setup(t), A = "a@x.test", ticket = await ask(A), code = S.codes.get(A);
  for (const bad of ["", null, "x", ticket + "x", ticket.slice(0, -1), "e30." + ticket.split(".")[1], await ask("b@x.test")]) { const r = await post("verify", { email: A, code, ticket: bad }); assert.equal(r.status, 401); assert.equal(r.d.restart, true); } assert.equal(S.tried, 0, "the sign-in service isn't even asked");
  assert.equal((await post("verify", { email: A, code, ticket, type: "signup" })).status, 401); go(TICKET_MS - 1); assert.equal((await post("verify", { email: A, code, ticket })).status, 200);
  const again = await post("verify", { email: A, code, ticket: await ask(A) }); assert.equal(again.d.error, WRONG_CODE, "used already"); const late = await ask(A); go(TICKET_MS); assert.equal((await post("verify", { email: A, code: S.codes.get(A), ticket: late })).d.restart, true);
});

test("five wrong codes, not six, one by one or all at once; a new code doesn't start the count again; a right one does", async (t) => {
  const { S, post, ask, go } = setup(t), A = "a@x.test"; let ticket = await ask(A); const wrong = (x = ticket) => post("verify", { email: A, code: "000000", ticket: x });
  for (let i = 0; i < 5; i++) assert.equal((await wrong()).status, 401); let r = await wrong(); assert.equal(r.status, 429); assert.match(r.d.error, /Wait 15 minutes/); ticket = await ask(A); assert.equal((await post("verify", { email: A, code: S.codes.get(A), ticket })).status, 429, "the right one waits as well");
  assert.equal((await post("verify", { email: "b@x.test", code: "000000", ticket: await ask("b@x.test") })).status, 401, "nobody else waits"); go(CODE_WINDOW_MS - 1); assert.equal((await wrong(await ask(A))).status, 429); go(1);
  ticket = await ask(A); assert.equal((await post("verify", { email: A, code: S.codes.get(A), ticket })).status, 200); ticket = await ask(A); const before = S.tried, all = await Promise.all(Array.from({ length: 40 }, () => wrong())); assert.ok(S.tried - before <= 5, "at most five got through: " + (S.tried - before)); assert.ok(all.every((x) => [401, 429].includes(x.status)));
});

test("codes sent: 5 for one email, 20 from one place, 100 in all; the count opens again when its time is over", async (t) => {
  const { S, post, go } = setup(t), send = (email, ip) => post("signin", { email }, ip).then((r) => r.status); for (let i = 0; i < 5; i++) assert.equal(await send("a@x.test"), 200); assert.equal(await send("a@x.test"), 429); assert.equal(await send("A@X.TEST "), 429, "written another way it is the same email"); go(SEND_WINDOW_MS); assert.equal(await send("a@x.test"), 200);
  go(IP_SEND_WINDOW_MS); S.sent = 0; for (let i = 0; i < 20; i++) assert.equal(await send("i" + i + "@x.test", "1.2.3.4"), 200); assert.equal(await send("j@x.test", "1.2.3.4"), 429); assert.equal(await send("j@x.test", "1.2.3.5"), 200); for (let i = 21; i < 100; i++) assert.equal(await send("k" + i + "@x.test"), 200, i); const r = await post("signin", { email: "last@x.test" }); assert.equal(r.status, 429); assert.match(r.d.error, /Too many codes right now/); assert.equal(S.sent, 100); go(IP_SEND_WINDOW_MS); assert.equal(await send("last@x.test"), 200);
});

test("one place is one network: a home's or a phone's own IPv6 addresses count together, the network next door apart", async (t) => {
  const { S, post } = setup(t), send = (email, ip) => post("signin", { email }, ip).then((r) => r.status);
  for (let i = 0; i < 20; i++) assert.equal(await send("s" + i + "@x.test", "2a02:12:3:4:" + (i + 1).toString(16) + "::" + i), 200);
  assert.equal(await send("t@x.test", "2a02:12:3:4:ffff:1:2:3"), 429); assert.equal(await send("t@x.test", "2A02:0012:3:4::9"), 429, "written another way it is the same network"); assert.equal(S.sent, 20);
  assert.equal(await send("t@x.test", "2a02:12:3:5::1"), 200); assert.equal(await send("u@x.test", "1.2.3.4"), 200);
  for (const [ip, net] of [["1.2.3.4", "1.2.3.4"], ["::1", "0:0:0:0::/64"], ["2a02::5", "2a02:0:0:0::/64"], ["2a02:1::2:3:4:5:6", "2a02:1:0:2::/64"], ["1:2:3:4:5:6:7:8", "1:2:3:4::/64"], ["1:2:3:4:5::", "1:2:3:4::/64"], ["", ""]]) assert.equal(networkOf(ip), net, ip);
});

test("not open to an email: the same answers in every way, and nothing sent", async (t) => {
  const { S, post } = setup(t, { CODER_USERS: "a@x.test" }), y = await post("signin", { email: "a@x.test" }), n = await post("signin", { email: "z@x.test" }); assert.deepEqual([n.status, Object.keys(n.d)], [y.status, Object.keys(y.d)]); assert.equal(S.sent, 1); for (const [e, k] of [["a@x.test", y], ["z@x.test", n]]) { const r = await post("verify", { email: e, code: "000000", ticket: k.d.ticket }); assert.equal(r.status, 401); assert.equal(r.d.error, WRONG_CODE); }
});

test("the sign-in service is down, or half set up: said plainly, nobody is signed out for it", async (t) => {
  const { S, env, post, ask } = setup(t), ticket = await ask("a@x.test"); S.down = true; for (const [w, b] of [["signin", { email: "b@x.test" }], ["verify", { email: "a@x.test", code: "123401", ticket }], ["refresh", { refresh_token: "R1" }]]) { const r = await post(w, b); assert.equal(r.status, 502, w); assert.ok(!r.d.ended); assert.match(r.d.error, /Try again/); } S.down = false;
  for (const k of ["CODER_TOKEN_KEY", "CODER_BUCKET"]) { const was = env[k]; env[k] = ""; assert.equal((await post("signin", { email: "c@x.test" })).status, 503, k); env[k] = was; }
});

test("a session renewed: with its own proof only, and not at all once the account is deleted", async (t) => {
  const { env, post } = setup(t), proof = await proofFor(env, "S1"), r = await post("refresh", { refresh_token: "R1", proof }); assert.equal(r.d.proof, proof); assert.equal((await post("refresh", { refresh_token: "R1", proof: await proofFor(env, "S2") })).d.proof, undefined);
  for (const x of ["", null, "x".repeat(513), {}]) assert.equal((await post("refresh", { refresh_token: x })).status, 400); assert.equal((await post("refresh", { refresh_token: "old" })).d.ended, true); await env.CODER_BUCKET.put(deletedKey(idOf("a@x.test")), "{}"); assert.equal((await post("refresh", { refresh_token: "R1", proof })).status, 401);
});

test("Google, GitHub, Apple: the way back works once, in time, for the page that began it; cancelled or made up, it ends calmly", async (t) => {
  const k = "a".repeat(43), h = await sha256(k);
  for (const provider of ["google", "github", "apple"]) {
    const { S, env, oauth, go } = setup(t), begin = async () => { const r = await oauth("/api/auth/oauth/start?provider=" + provider + "&h=" + h); assert.equal(r.status, 302); const u = new URL(r.headers.get("location")); assert.equal(u.searchParams.get("provider"), provider); return new URL(u.searchParams.get("redirect_to")).searchParams.get("s"); }, back = async (s, code = "good") => (await oauth("/api/auth/oauth/callback?s=" + s + "&code=" + code)).headers.get("location"), claim = async (id, key = k) => { const r = await oauth("/api/auth/oauth/claim", { method: "POST", body: JSON.stringify({ id, k: key }) }); return { status: r.status, d: await r.json() }; };
    for (const s of ["", "x", "b".repeat(43), "../../x"]) assert.equal(await back(s), "/#gf_oauth_error=1"); assert.equal(await back(await begin(), ""), "/#gf_oauth_error=1", "cancelled there"); assert.equal(await back(await begin(), "wrong"), "/#gf_oauth_error=1"); assert.equal(await back(await begin(), "x".repeat(513)), "/#gf_oauth_error=1");
    const old = await begin(); go(FLOW_MS); assert.equal(await back(old), "/#gf_oauth_error=1"); const s = await begin(), to = await back(s), id = to.split("=")[1]; assert.match(id, /^[\w-]{43}$/); assert.equal(await back(s), "/#gf_oauth_error=1", "used twice");
    assert.equal((await claim(id, "c".repeat(43))).status, 401); assert.equal((await claim("b".repeat(43))).status, 401); for (const x of ["", null, {}, "../x"]) assert.equal((await claim(x)).status, 400); const got = await claim(id); assert.equal(got.status, 200); assert.ok(got.d.proof); assert.equal((await claim(id)).status, 401, "once");
    S.usedCode = 0; const id2 = (await back(await begin())).split("=")[1]; go(DONE_MS); assert.equal((await claim(id2)).status, 401, "too late"); assert.equal([...env.CODER_BUCKET.m.keys()].filter((x) => x.includes("/done/")).length, 0); S.on = {}; assert.match((await oauth("/api/auth/oauth/start?provider=" + provider + "&h=" + h)).headers.get("location"), /gf_oauth_off/);
    S.on = { google: true, github: true, apple: true }; S.usedCode = 0; await env.CODER_BUCKET.put(deletedKey(idOf("g@x.test")), "{}"); assert.equal(await back(await begin()), "/#gf_oauth_error=1", "a deleted account"); t.mock.timers.reset();
  }
  const { oauth } = setup(t); for (const q of ["", "?provider=facebook&h=" + h, "?provider=google", "?provider=google&h=x", "?provider=__proto__&h=" + h]) { const r = await oauth("/api/auth/oauth/start" + q); assert.equal(r.status, 302); assert.match(r.headers.get("location"), /^\/#gf_oauth_/); }
});
