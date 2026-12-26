// THE PAGE'S SIGN-IN, HUNTED (2026-12-26): a real browser with a pretend Worker. A session that ends later, a second tab, and the
// two-factor step left open for hours or no longer needed. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url), PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null; try { chromium = require("playwright").chromium; } catch { chromium = null; }
const jwt = (o) => "eyJ." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".sig";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
/** `S`: two (two-factor on), needs (this session still needs its code), life (how long a token says it lasts), dead (the session ended), stale (tokens refused). */
async function site(t, S) {
  const browser = await chromium.launch(); t.after(() => browser.close());
  const ctx = await browser.newContext(), log = []; let n = 0;
  const token = () => jwt({ session_id: "s1", n: ++n }), sess = () => { S.live = token(); return { access_token: S.live, refresh_token: "r" + n, expires_at: Date.now() + (S.life ?? 3600e3), user: { id: "u1", email: "leo@example.com" } }; };
  await ctx.route("**/*", (route) => {
    const q = route.request(), u = new URL(q.url()); if (u.hostname !== "gofarther.test") return route.fulfill({ status: 200, body: "", contentType: "text/css" });
    const say = (status, json) => route.fulfill({ status, json });
    if (u.pathname.startsWith("/api/auth/")) {
      const a = u.pathname.slice(10), b = q.postData() ? JSON.parse(q.postData()) : {}, tok = String(q.headers().authorization || "").slice(7); log.push(a);
      if (a === "providers") return say(200, { providers: {} });
      if (a === "signin") return say(200, { ok: true, step: "code", type: "email", ticket: "T" });
      if (a === "verify") return say(200, { ok: true, session: sess(), proof: "P" });
      if (a === "refresh") return S.offline ? say(502, { error: "Try again.", ended: false }) : S.dead ? say(401, { error: "the session ended", ended: true }) : (S.stale = false, S.life = 3600e3, say(200, { ok: true, session: sess(), proof: "P" }));
      if (a === "logout") return say(200, { ok: true });
      if (S.dead || S.stale || tok !== S.live) return say(401, { error: "Sign in again.", signin: true });
      if (a === "mfa/status") return say(200, { ok: true, on: S.two, needed: S.two && S.needs !== false });
      if (a === "mfa/verify") return !S.two ? say(409, { error: "Two-factor isn't on." }) : b.code !== "123456" ? say(400, { error: "That code didn't work.", wrong: true }) : (S.needs = false, say(200, { ok: true, session: sess(), proof: "P", ...(b.trust ? { trust: "T" } : {}) }));
      if (a === "mfa/trust") return void setTimeout(() => say(200, { ok: true, proof: "P.pass" }), 700);
      return say(404, {});
    }
    if (u.pathname.startsWith("/api/")) return S.dead ? say(401, { error: "sign in first" }) : S.two && S.needs !== false ? say(401, { error: "Two-factor code needed.", mfa: true }) : say(200, { ok: true, cloud: true, chats: [], projects: [], repos: [] });
    let f = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname); if (!existsSync(f) || u.pathname.endsWith("/")) f = path.join(PUB, "index.html");
    return route.fulfill({ body: readFileSync(f), contentType: TYPES[path.extname(f)] || "text/html" });
  });
  const open = async () => { const p = await ctx.newPage(); await p.goto("https://gofarther.test/"); return p; };
  const byCode = async (p) => { await p.click("#lpSignin"); await p.fill("#gfMail", "leo@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfStep2:not([hidden])"); await p.fill("#gfCode", "654321"); };
  return { log, open, byCode };
}
const inApp = (p) => p.waitForFunction(() => document.getElementById("gfShell")?.hidden === false, null, { timeout: 20000 });
const atStep3 = (p) => p.waitForSelector("#gfStep3:not([hidden])", { timeout: 20000 });
const type = async (p, code) => { await p.focus(".gf-cb[data-gcb='0']"); await p.keyboard.type(code); };
const said = (p) => p.waitForFunction(() => document.getElementById("gfMsg")?.textContent, null, { timeout: 20000 }).then((h) => h.jsonValue());
const opts = { skip: !chromium && "playwright not installed" };

test("signed in on this page, the session ended elsewhere later: back to the card, not a page that no longer works", opts, async (t) => {
  const S = {}, w = await site(t, S), p = await w.open();
  await w.byCode(p); await inApp(p); S.dead = true;
  await p.evaluate(() => { window.CoderView.drawSide(); document.dispatchEvent(new Event("visibilitychange")); window.Auth.refresh("x").then(() => window.Auth.end()); });
  assert.equal(await said(p), "Sign in again."); assert.equal(await p.evaluate(() => document.getElementById("gfShell").hidden), true);
  const loads = w.log.filter((a) => a === "providers").length; await p.waitForTimeout(1500); assert.ok(w.log.filter((a) => a === "providers").length <= loads + 1, "and no loop");
});

test("two tabs at the two-factor step: the code in one opens the other too", opts, async (t) => {
  const S = { two: true }, w = await site(t, S), a = await w.open(), b = await w.open();
  await w.byCode(a); await atStep3(a); await atStep3(b);
  await type(a, "123456"); await inApp(a); await inApp(b);
});

test("the two-factor step left open until its token ran out: the code still works", opts, async (t) => {
  for (const how of [{ life: 30e3 }, { stale: true }]) {
    const S = { two: true }, w = await site(t, S), p = await w.open(); S.life = how.life; await w.byCode(p); await atStep3(p); S.stale = how.stale || !!how.life;
    await type(p, "123456"); await inApp(p);
  }
});

test("the session over while the step waited: back to the email; the server out of reach: still at the step", opts, async (t) => {
  const S = { two: true }, w = await site(t, S), p = await w.open(); await w.byCode(p); await atStep3(p);
  S.stale = S.offline = true; await type(p, "123456"); await said(p); assert.equal(await p.isVisible("#gfStep3"), true); assert.equal(await p.evaluate(() => window.Auth.mfaPending()), true);
  S.offline = false; S.dead = true; await type(p, "123456"); await p.waitForSelector("#gfStep1:not([hidden])", { timeout: 20000 }); assert.equal(await said(p), "Sign in again."); assert.equal(await p.evaluate(() => window.Auth.mfaPending()), false);
});

test("two-factor turned off elsewhere while the step waited: in, not stuck", opts, async (t) => {
  const S = { two: true }, w = await site(t, S), p = await w.open(); await w.byCode(p); await atStep3(p); S.two = false; await type(p, "123456"); await inApp(p);
});

test("the code is needed while something is typed: the words are there again after it", opts, async (t) => {
  const S = {}, w = await site(t, S), p = await w.open(); await w.byCode(p); await inApp(p);
  await p.waitForSelector("#cdNlIn", { timeout: 20000 }); await p.fill("#cdNlIn", "my long message");
  S.two = true; await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await atStep3(p);
  await type(p, "123456"); await inApp(p); await p.waitForFunction(() => { const x = document.getElementById("cdNlIn"); return x && x.value === "my long message"; }, null, { timeout: 20000 });
});

test("a trusted browser's pass comes while the session is renewed: the renewed one is kept", opts, async (t) => {
  const S = { two: true }, w = await site(t, S), p = await w.open(); await w.byCode(p); await atStep3(p); await p.evaluate(() => { document.getElementById("gfTrust").checked = true; }); await type(p, "123456"); await inApp(p);
  const [went, kept] = await p.evaluate(async () => { const at = () => JSON.parse(localStorage.getItem("gf_session_v1")), was = at(), pass = window.Auth.needMfa(); await new Promise((r) => setTimeout(r, 200)); const n = await window.Auth.refresh(was.access_token); const ok = await pass; return [ok, at().refresh_token === n.refresh_token && at().refresh_token !== was.refresh_token && at().proof]; });
  assert.deepEqual([went, kept], [true, "P.pass"]);
});
