// THE APP'S TWO-FACTOR STEP LEFT WAITING (2026-12-26): its token ran out, the session is over, the server is out of reach, or two-factor
// is no longer on. A pretend Worker, no network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const { makeAccount } = createRequire(import.meta.url)("../account.js");
const jwt = (o) => "e." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".s";
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };

function setup(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "gf-hunt1-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const S = { on: true, now: 1e12, n: 0, asked: [] }, sess = () => { S.live = jwt({ session_id: "s", n: ++S.n }); return { session: { access_token: S.live, refresh_token: "r" + S.n, expires_at: S.now + 3600e3, user: { id: "u1", email: "leo@example.com" } }, proof: "P" }; };
  const fetchFn = async (url, init) => {
    const a = new URL(url).pathname.replace("/api/auth/", ""), b = JSON.parse(init.body), tok = String(init.headers.authorization || "").slice(7), say = (s, d) => new Response(JSON.stringify(d), { status: s }); S.asked.push(a);
    if (a === "signin") return say(200, { ticket: "T", type: "email" });
    if (a === "verify") return say(200, sess());
    if (a === "refresh") { if (S.offline) throw new Error("no network"); return S.dead ? say(401, { error: "the session ended", ended: true }) : say(200, sess()); }
    if (S.dead || tok !== S.live || S.now >= S.end) return say(401, { error: "Sign in again.", signin: true });
    if (a === "mfa/status") return say(200, { ok: true, on: S.on, needed: S.on });
    if (a === "mfa/verify") return !S.on ? say(409, { error: "Two-factor isn't on." }) : b.code === "123456" ? say(200, sess()) : say(400, { error: "That code didn't work.", wrong: true });
    return say(404, {});
  };
  const seen = [], a = makeAccount({ server: "https://gofarther.dev", file: join(dir, "account.bin"), fs, safeStorage, fetchFn, now: () => S.now, onChange: (k) => seen.push(k) });
  return { S, a, seen, begin: async () => { await a.sendCode("leo@example.com"); assert.equal((await a.verify("111111")).mfa, true); } };
}

test("left for hours: renewed first, then the code signs in; a wrong one is only wrong", async (t) => {
  const { S, a, begin } = setup(t); await begin(); S.now += 5 * 3600e3;
  assert.deepEqual(await a.mfaVerify("000000"), { error: "That code didn't work." }); assert.equal(a.mfaPending(), true);
  assert.deepEqual(await a.mfaVerify("123456"), { ok: true }); assert.equal(a.signedIn(), true);
});
test("a token refused before its time: renewed once and tried again", async (t) => {
  const { S, a, begin } = setup(t); await begin(); S.live = "another"; assert.deepEqual(await a.mfaVerify("123456"), { ok: true });
});
test("the session is over: back to the start; out of reach: still waiting", async (t) => {
  const { S, a, begin } = setup(t); await begin(); S.live = "another"; S.offline = true;
  const r = await a.mfaVerify("123456"); assert.ok(r.error); assert.ok(!r.restart); assert.equal(a.mfaPending(), true, "not signed out for a lost connection");
  S.offline = false; S.dead = true; assert.equal((await a.mfaVerify("123456")).restart, true); assert.equal(a.mfaPending(), false); assert.equal(a.signedIn(), false);
});
test("two-factor turned off elsewhere meanwhile: in", async (t) => {
  const { S, a, seen, begin } = setup(t); await begin(); S.on = false; assert.deepEqual(await a.mfaVerify("123456"), { ok: true }); assert.equal(a.signedIn(), true); assert.equal(seen.at(-1), "in");
});
