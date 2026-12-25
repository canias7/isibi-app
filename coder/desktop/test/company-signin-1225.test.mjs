// SIGN IN THROUGH A COMPANY IN THE DESKTOP APP (2026-12-25; account.js ssoStart, main.js SIGNIN): the page of the company opens in the
// computer's browser, and only this app, with the secret it kept, can take what comes back. A stand-in server, no network.
import test from "node:test";
import assert from "node:assert/strict";
import nodefs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeAccount } = require("../account.js");
const read = (f) => nodefs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const TEAM = "0123456789ab", PLACE = "00000000-0000-8000-8000-0123456789ab", PROOF = "p".repeat(43), IN = PROOF + "~" + TEAM;

function setUp(answers) {
  const calls = [], safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("x" + s), decryptString: (b) => b.toString().slice(1) };
  const fetchFn = async (u, o) => { const p = new URL(u).pathname, body = JSON.parse(o.body); calls.push({ p, body, h: o.headers }); const a = answers[p] ? answers[p](body) : [404, {}]; return { ok: a[0] < 400, status: a[0], json: async () => a[1] }; };
  return { calls, a: makeAccount({ server: "https://gofarther.dev", file: join(nodefs.mkdtempSync(join(tmpdir(), "co-")), "account.bin"), fs: nodefs, safeStorage: safe, fetchFn, onChange: () => {} }) };
}

test("the company's step is told to the page, and a code can be asked for all the same", async () => {
  const { a, calls } = setUp({ "/api/auth/signin": (b) => (b.company ? [200, { step: "company", domain: "sunny-shop.com" }] : [200, { ticket: "t", type: "email" }]) });
  assert.deepEqual(await a.sendCode("leo@sunny-shop.com", true), { ok: true, email: "leo@sunny-shop.com", step: "company", domain: "sunny-shop.com" });
  assert.equal((await a.verify("123456")).restart, true, "no code was sent, so there is none to type");
  assert.deepEqual(await a.sendCode("leo@sunny-shop.com"), { ok: true, email: "leo@sunny-shop.com" }); assert.equal("company" in calls[calls.length - 1].body, false);
});

test("back from the company: only with the secret this app kept, once; the session stays the team's alone", async () => {
  const exp = Math.floor(Date.now() / 1000) + 3600, session = { access_token: "h." + b64({ sub: "c1", exp }) + ".s", refresh_token: "r1", expires_at: exp, user: { id: "c1", email: "leo@sunny-shop.com" } };
  let h = "";
  const { a, calls } = setUp({
    "/api/auth/sso/start": (b) => { h = b.h; return [200, { url: "https://login.company.test/in" }]; },
    "/api/auth/oauth/claim": (b) => (crypto.createHash("sha256").update(b.k).digest("base64url") === h ? [200, { session, proof: PROOF, place: { id: TEAM, uid: PLACE }, team: { id: TEAM, name: "Sunny Shop" } }] : [403, { error: "no" }]),
    "/api/auth/mfa/status": () => [200, { needed: false }],
  });
  assert.match((await a.oauthClaim("x".repeat(43))).error, /didn't finish/, "a link nobody here asked for signs nobody in"); assert.equal(calls.length, 0);
  assert.match((await a.ssoStart("not an address")).error, /valid email/);
  assert.deepEqual(await a.ssoStart("leo@sunny-shop.com"), { url: "https://login.company.test/in" });
  const start = calls.find((c) => c.p === "/api/auth/sso/start").body; assert.equal(start.from, "desktop"); assert.match(start.h, /^[\w-]{43}$/); assert.equal("k" in start, false, "the secret itself is not sent");
  assert.equal(a.oauthWaiting(), true); assert.equal((await a.oauthClaim("y".repeat(43))).ok, true); assert.equal(a.signedIn(), true);
  await a.call("GET", "/api/coder/me").catch(() => null);
  const s = a.pageSession(); assert.equal(s.proof, IN); assert.equal(s.user.id, PLACE, "in the team from the start: what this computer keeps is kept for that place"); assert.equal(s.place.id, TEAM);
  assert.ok(calls.filter((c) => c.h["x-coder-proof"]).every((c) => c.h["x-coder-proof"] === (c.p.startsWith("/api/auth/") ? PROOF : IN))); assert.ok(calls.some((c) => c.h["x-coder-proof"] === IN));
  assert.match((await a.oauthClaim("y".repeat(43))).error, /didn't finish/, "once");
});

test("the window: the company's page opens outside, only where links out may go, and the page can't choose the address", () => {
  const main = read("main.js"), pre = read("preload.js"), sso = /\n  sso: async[^\n]+/.exec(main)[0];
  assert.match(sso, /isSafeOutside\(r\.url\)/); assert.ok(sso.indexOf("isSafeOutside") < sso.indexOf("openOutside(r.url)")); assert.doesNotMatch(sso, /o\.url/);
  assert.match(main, /o\.company === true/); assert.match(pre, /company: !!o && o\.company === true/);
  assert.ok(require("../links.js").APP_PATHS.includes("/team/settings"));
});

test("a trusted computer whose pass ran out gets a new one: only the old pass is left out", async () => {
  const exp = Math.floor(Date.now() / 1000) + 3600, session = { access_token: "h." + b64({ sub: "c1", session_id: "s1", exp }) + ".s", refresh_token: "r1", expires_at: exp, user: { id: "c1", email: "leo@sunny-shop.com" } };
  let asked = "";
  const { a, calls } = setUp({
    "/api/auth/signin": () => [200, { ticket: "t", type: "email" }], "/api/auth/verify": () => [200, { session, proof: PROOF }], "/api/auth/mfa/status": () => [200, { needed: true }],
    "/api/auth/mfa/verify": () => [200, { session, proof: "p".repeat(43) + ".old-pass", trust: "trusted" }],
    "/api/auth/mfa/trust": () => { asked = calls[calls.length - 1].h["x-coder-proof"]; return [200, { proof: "p".repeat(43) + ".new-pass" }]; },
  });
  await a.sendCode("leo@sunny-shop.com"); assert.equal((await a.verify("123456")).mfa, true); assert.equal((await a.mfaVerify("654321", true)).ok, true);
  assert.equal(await a.checkCode(), true); assert.equal(asked, PROOF); assert.equal(a.pageSession().proof, "p".repeat(43) + ".new-pass");
});
