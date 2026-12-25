// TWO-FACTOR ON THE WEBSITE (2026-12-19): the page's own sign-in (public/auth.js, app.js) asks for the authenticator app's code
// after the email code when the account has two-factor on, in the page's light style; "Trust this computer for 30 days" keeps
// a non-extractable key in this browser; Coder's calls that come back "two-factor code needed" go to that step.
//   TW-1  the page's code: the step, the boxes, the switch, the trust's key, coder.js's handling (read).
//   TW-2  in a browser (fake Worker): email → code → the two-factor step (not Coder); wrong code; right code → Coder; with
//         the switch on, the next sign-in in this browser skips the code; another browser (no key) is asked.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import path from "node:path";
const require = createRequire(import.meta.url);
const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => readFileSync(path.join(PUB, f), "utf8");

test("TW-1 the page's code: the step's words, the switch, a key that can't be read out, coder.js sends a refused call to the step", () => {
  const html = read("index.html"), app = read("app.js"), auth = read("auth.js"), coder = read("coder.js");
  assert.match(html, /<label class="gf-trust"><span>Trust this computer for 30 days<\/span><input type="checkbox" class="cd-switch" role="switch" id="gfTrust" checked \/><\/label>/, "a sliding switch, on");
  assert.equal((html.match(/class="gf-cb"/g) || []).length, 6);
  assert.match(html, /<button type="button" class="gf-prov gf-mfa-out" id="gfMfaOut">Cancel and sign out<\/button><p class="gf-small gf-lost">Lost your phone\? <a href="\/privacy#contact"/);
  assert.match(app, /mfa \? 'Two-factor authentication'/);
  assert.match(app, /mfa \? 'Enter the 6-digit code from your authenticator app\.'/);
  assert.match(app, /mfa \? 'Verify'/);
  assert.match(app, /if \(bs\.every\(\(b\) => \/\^\\d\$\/\.test\(b\.value\)\)\) \$\('gfForm'\)\.requestSubmit\(\);/, "sent on the sixth digit");
  assert.match(auth, /subtle\.generateKey\(\{ name: 'ECDSA', namedCurve: 'P-256' \}, false, \['sign', 'verify'\]\)/, "the private key can't be read out");
  assert.match(auth, /isSignedIn: \(\) => !!session && !session\.mfa/);
  assert.match(coder, /if \(r\.status === 401 && data\.mfa === true && window\.Auth && window\.Auth\.needMfa\)/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const jwt = (o) => "eyJ." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".sig";
/** The Worker's sign-in and two-factor, faked for u1 (two-factor on; the authenticator's right code is 123456). */
function worker() {
  const log = [];
  let sid = 0;
  const claims = (h) => JSON.parse(Buffer.from(String(h || "").replace("Bearer ", "").split(".")[1], "base64url").toString());
  const sess = (s, aal) => ({ access_token: jwt({ session_id: s, aal }), refresh_token: "r", expires_at: Date.now() + 3600e3, user: { id: "u1", email: "chris@example.com" } });
  const answer = (a, b, h) => {
    log.push([a, b]);
    if (a === "providers") return [200, { providers: { google: true, github: true, apple: false } }];
    if (a === "signin") return [200, { ok: true, step: "code", type: "email", ticket: "T" }];
    if (a === "verify") return [200, { ok: true, session: sess("s" + ++sid, "aal1"), proof: "P" + sid }];
    if (a === "mfa/status") return [200, { ok: true, on: true, needed: claims(h.authorization).aal !== "aal2" && !/\./.test(h["x-coder-proof"]) }];
    if (a === "mfa/verify") {
      if (b.code !== "123456") return [400, { error: "That code didn't work. Enter the newest code from your authenticator app.", wrong: true }];
      const c = claims(h.authorization);
      return [200, { ok: true, session: sess(c.session_id, "aal2"), proof: h["x-coder-proof"], ...(b.trust ? { trust: "TRUST:" + createHash("sha256").update(b.trust.key).digest("hex") } : {}) }];
    }
    if (a === "mfa/trust") {
      const c = claims(h.authorization);
      const ok = b.trust === "TRUST:" + createHash("sha256").update(b.key).digest("hex") && nodeVerify("sha256", Buffer.from("go-farther-trust-v1\n" + c.session_id + "\nu1\n" + b.at), { key: createPublicKey({ key: Buffer.from(b.key, "base64url"), format: "der", type: "spki" }), dsaEncoding: "ieee-p1363" }, Buffer.from(b.sig, "base64url"));
      return ok ? [200, { ok: true, proof: h["x-coder-proof"] + ".PASS" }] : [403, { error: "no", untrusted: true }];
    }
    return [404, { error: "not found" }];
  };
  return { log, answer };
}
async function page(browser, ctx, w) {
  const p = await ctx.newPage();
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  await p.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== "gofarther.test") return route.fulfill({ status: 200, body: "", contentType: "text/css" });
    if (u.pathname.startsWith("/api/auth/")) {
      const req = route.request();
      const [status, json] = w.answer(u.pathname.slice(10), req.postData() ? JSON.parse(req.postData()) : {}, req.headers());
      return route.fulfill({ status, json });
    }
    if (u.pathname.startsWith("/api/")) return route.fulfill({ status: 200, json: { ok: true, chats: [], repos: [] } });
    let f = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!existsSync(f) || u.pathname.endsWith("/")) f = path.join(PUB, "index.html");
    return route.fulfill({ body: readFileSync(f), contentType: TYPES[path.extname(f)] || "text/html" });
  });
  await p.goto("https://gofarther.test/");
  return p;
}
async function emailCode(p) {
  await p.click("#lpSignin");
  await p.fill("#gfMail", "chris@example.com");
  await p.click("#gfGo");
  await p.waitForSelector("#gfStep2:not([hidden])");
  await p.fill("#gfCode", "654321"); // (the sixth number sends it)
}
const view = (p) => p.evaluate(() => ({ title: document.getElementById("gfTitle").textContent, sub: document.getElementById("gfSub").textContent, go: document.getElementById("gfGo").textContent, msg: document.getElementById("gfMsg").textContent, step3: !document.getElementById("gfStep3").hidden, providers: !document.getElementById("gfProviders").hidden, shell: !document.getElementById("gfShell").hidden, trust: document.getElementById("gfTrust").checked, out: document.getElementById("gfMfaOut").textContent, legal: !document.querySelector(".gf-legal").hidden }));

test("TW-2 in a browser: the two-factor step after the email code; a wrong code; the right one opens Coder; a trusted browser skips it next time", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const w = worker();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let p = await page(browser, ctx, w);
    await emailCode(p);
    await p.waitForSelector("#gfStep3:not([hidden])");
    let v = await view(p);
    assert.deepEqual([v.title, v.sub, v.go, v.trust, v.out, v.providers, v.shell, v.legal], ["Two-factor authentication", "Enter the 6-digit code from your authenticator app.", "Verify", true, "Cancel and sign out", false, false, false], "the step, not Coder");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.gcb), "0", "the first box ready");
    assert.equal(await p.evaluate(() => window.Auth.isSignedIn()), false, "not signed in until the code");
    await p.keyboard.type("111111");
    await p.waitForFunction(() => document.getElementById("gfMsg").textContent);
    assert.equal((await view(p)).msg, "That code didn't work. Enter the newest code from your authenticator app.");
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".gf-cb")].map((b) => b.value).join("")), "", "the boxes cleared");
    // A reload while waiting: still the step.
    await p.reload();
    await p.waitForSelector("#gfStep3:not([hidden])");
    // The right code, pasted, the switch on → Coder.
    await p.focus(".gf-cb[data-gcb='0']");
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "123-456"); document.querySelector(".gf-cb[data-gcb='0']").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.waitForFunction(() => !document.getElementById("gfShell").hidden);
    const verify = w.log.filter((l) => l[0] === "mfa/verify").at(-1)[1];
    assert.equal(verify.code, "123456");
    assert.match(verify.trust.key, /^[A-Za-z0-9_-]{80,}$/, "only the public key is sent");
    assert.equal(await p.evaluate(() => window.Auth.isSignedIn()), true);
    // Signed out, then in again in this browser: no code (its own key signs the new session).
    // (Sign-out may reload the page itself: that ends evaluate's page, which is fine here. It failed CI now and then.)
    await p.evaluate(() => window.Auth.signOut()).catch((e) => { if (!/context was destroyed|navigation/i.test(String(e && e.message))) throw e; });
    // (The page's own reload can also cut this visit short, "interrupted by another navigation": visited again. 2026-12-22.)
    for (let i = 0; ; i++) { try { await p.goto("https://gofarther.test/"); break; } catch (e) { if (i >= 5 || !/interrupted by another navigation/.test(String(e && e.message))) throw e; await new Promise((ok) => setTimeout(ok, 300)); } }
    await emailCode(p);
    await p.waitForFunction(() => !document.getElementById("gfShell").hidden);
    assert.match(await p.evaluate(() => window.Auth.proof()), /\.PASS$/);
    await p.close(); await ctx.close();
    // Another browser (another computer: no key, no trust): asked.
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    p = await page(browser, ctx2, w);
    await emailCode(p);
    await p.waitForSelector("#gfStep3:not([hidden])");
    // The switch off and Cancel and sign out.
    await p.click("#gfTrust");
    assert.equal((await view(p)).trust, false);
    await p.click("#gfMfaOut");
    await p.waitForFunction(() => !document.getElementById("gfStep1").hidden);
    assert.equal(await p.evaluate(() => window.Auth.mfaPending()), false);
    await ctx2.close();
  } finally { await browser.close(); }
});
