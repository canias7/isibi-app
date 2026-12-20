// TWO-FACTOR IN THE DESKTOP APP (owner, 2026-12-19; mock-ups p1 and p3). Fakes only, no network, no AI call.
//   2F-1  account.js: after the email code (or Google / GitHub) an account with two-factor waits for its code: signed out for the
//         app (no Coder, no page session, no voice), the card's view says `mfa`; a wrong code plainly; the right one signs in.
//   2F-2  Trust this computer for 30 days: the key pair sealed in device.bin (never in the clear, kept after signing out); only
//         the public key is sent; at the next sign-in this computer signs the session and gets its pass, no code; a trust the
//         Worker refuses is forgotten; switch off, no trust kept; no safeStorage, no trust.
//   2F-3  Coder's Worker says "two-factor code needed" later: a trusted computer gets a new pass and tries again; otherwise the
//         app goes back to the code step. Profile's Two-factor: status, enroll, turn on (the new session kept), turn off.
//   2F-4  The app's wiring: guarded IPC, the bridges, the page's check.
//   2F-5  The card's step (playwright): title, line, six boxes, the switch on, Verify, Cancel and sign out, Contact us; sent on
//         the sixth digit; pasting; a wrong code; the switch off; Cancel and sign out; shown after the email code.
//   2F-6  Profile → Two-factor (playwright): the tab between Plan and Sign out with Off ›; its box (QR, key, six boxes, Turn on);
//         turned on → On ›; its box offers Turn off, which asks a current code first.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import * as nodefs from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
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
  assert.equal(a.view().first, "Chris");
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

test("2F-4 the app's wiring: guarded IPC, the bridges, the page's check, Contact us", () => {
  const main = read("main.js"), vp = read("voice-preload.js"), pre = read("preload.js");
  for (const ch of ["account:mfaVerify", "account:mfaCancel"]) assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", accountOnly\\('), ch);
  assert.match(main, /ipcMain\.handle\("account:mfaVerify", accountOnly\(signsIn\(/, "a right code greets and opens Coder");
  for (const ch of ["voice:twoFactor", "voice:twoFactorEnroll", "voice:twoFactorEnable", "voice:twoFactorDisable"]) assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", voiceOnly\\('), ch);
  assert.match(main, /ipcMain\.handle\("account:pageMfa", allowed\(\(\) => account\(\)\.checkCode\(\)\)\)/);
  assert.match(main, /if \(kind === "mfa"\) \{ coderSignedOut\(\); toVoice\("voice:account", account\(\)\.view\(\)\); \}/, "Coder goes; the card asks");
  assert.match(main, /if \(r\.ok && !r\.mfa\) await accountIn\(\);/, "Google / GitHub: no greeting before the code");
  assert.match(main, /which === "contact"\) shell\.openExternal\(HOME \+ SI\.CONTACT_PATH\)/);
  assert.match(vp, /mfaVerify: \(code, trust\) => ipcRenderer\.invoke\("account:mfaVerify"/);
  assert.match(vp, /twoFactorEnable: \(factorId, code\) => ipcRenderer\.invoke\("voice:twoFactorEnable"/);
  assert.match(pre, /mfa: \(\) => ipcRenderer\.invoke\("account:pageMfa"\)/);
  assert.equal(require("../voice-signin.js").CONTACT_PATH, "privacy#contact");
  assert.match(readFileSync(join(here, "..", "..", "src", "coder-legal.mjs"), "utf8"), /<h2 id="contact">Contact<\/h2>/, "the same contact as the Privacy page");
});

// ── IN A BROWSER ──
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const cardFakes = (start) => {
  const noop = () => {};
  const L = window.__log = { mfa: [], cancel: 0, legal: [], verify: [] };
  const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" }, account: start }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", sample: async () => null, tts: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { subs.open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: noop, coderOpen: noop, coderLogo: noop, updateInstall: async () => ({}), onCoder: noop, onUpdate: noop, onAccount: (f) => { subs.account = f; },
    account: {
      sendCode: async (e) => ({ ok: true, email: e }),
      verify: async (c) => { L.verify.push(c); return { ok: true, mfa: true }; },
      mfaVerify: async (c, t) => { L.mfa.push([c, t]); return c === "123456" ? { ok: true } : { error: "That code didn't work. Enter the newest code from your authenticator app." }; },
      mfaCancel: async () => { L.cancel++; return true; },
      signOut: async () => true, legal: (w) => L.legal.push(w), focus: noop, back: async () => ({ ok: true }), resend: async () => ({ ok: true }), oauth: async () => ({}), cancel: async () => ({}),
    },
  };
  window.WebSocket = class { send() {} close() {} };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no microphone"); };
};
async function openCard(b, start) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(cardFakes, start);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceCard && !!window.__emit);
  await p.evaluate(() => window.__emit("open", {}));
  await p.waitForSelector("#sicard:not([hidden])");
  return p;
}
const card = (p) => p.evaluate(() => { const c = document.getElementById("sicard"); return { step: c.dataset.step, h1: c.querySelector("h1").textContent, sub: c.querySelector(".sub").textContent, err: (c.querySelector(".err") || {}).textContent || "", buttons: [...c.querySelectorAll("button")].map((x) => x.textContent.trim()), boxes: c.querySelectorAll("[data-cb]").length, trust: c.querySelector("[data-si-trust]") && c.querySelector("[data-si-trust]").getAttribute("aria-checked"), lost: (c.querySelector(".lost") || {}).textContent || "" }; });

withPw("2F-5 the card's two-factor step: as the mock-up; sent on the sixth digit; pasting; a wrong code; the switch; Cancel and sign out; after the email code", async (b) => {
  const p = await openCard(b, { signedIn: false, mfa: true, email: "chris@example.com" });
  let c = await card(p);
  assert.equal(c.step, "mfa");
  assert.equal(c.h1, "Two-factor authentication");
  assert.equal(c.sub, "Enter the 6-digit code from your authenticator app.");
  assert.equal(c.boxes, 6);
  assert.equal(c.trust, "true", "Trust this computer: on by default");
  assert.equal(await p.locator("#sicard .tr").innerText(), "Trust this computer for 30 days");
  assert.deepEqual(c.buttons, ["Verify", "Cancel and sign out"]);
  assert.equal(c.lost, "Lost your phone? Contact us");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("#sicard [data-si-trust]")).backgroundColor), "rgb(242, 242, 242)", "the switch light when on (mock-up)");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("#sicard .cb")).fontSize), "22px");
  assert.deepEqual(await p.evaluate(() => ["#rail", "#cp"].map((s) => getComputedStyle(document.querySelector(s)).visibility)), ["hidden", "hidden"], "nothing else until the code");
  // A wrong code, typed: sent on the sixth digit, said plainly, the boxes cleared.
  await p.click("#sicard [data-cb='0']");
  await p.keyboard.type("111111");
  await p.waitForFunction(() => document.querySelector("#sicard .err").textContent);
  c = await card(p);
  assert.equal(c.err, "That code didn't work. Enter the newest code from your authenticator app.");
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("#sicard [data-cb]")].map((x) => x.value)), ["", "", "", "", "", ""]);
  // The switch off, then a pasted code.
  await p.click("#sicard [data-si-trust]");
  assert.equal((await card(p)).trust, "false");
  await p.click("#sicard [data-cb='0']");
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "123 456"); document.querySelector("#sicard [data-cb='0']").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await p.waitForFunction(() => window.__log.mfa.length === 2);
  assert.deepEqual(await p.evaluate(() => window.__log.mfa), [["111111", true], ["123456", false]]);
  await p.evaluate(() => window.__emit("account", { signedIn: true, email: "chris@example.com", greet: "Hi Chris, you're in. What are we working on today?" }));
  await p.waitForFunction(() => document.getElementById("sicard").hidden);
  // Contact us, and Cancel and sign out.
  await p.evaluate(() => window.__emit("account", { signedIn: false, mfa: true, email: "chris@example.com" }));
  await p.waitForSelector("#sicard:not([hidden])");
  assert.equal((await card(p)).step, "mfa", "asked again later: the code step");
  assert.equal((await card(p)).trust, "true", "the switch on again");
  await p.click("#sicard [data-si-legal=contact]");
  assert.deepEqual(await p.evaluate(() => window.__log.legal), ["contact"]);
  await p.click("#sicard [data-si=mfacancel]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "start");
  assert.equal(await p.evaluate(() => window.__log.cancel), 1);
  // After the email code, for an account with two-factor: its step on the same card.
  await p.fill("#siMail", "chris@example.com");
  await p.click("#sicard [data-si-go]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
  await p.click("#sicard [data-cb='0']");
  await p.keyboard.type("482913");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "mfa");
  assert.equal((await card(p)).h1, "Two-factor authentication");
  await p.close();
});

const profFakes = ([qr, on]) => {
  const noop = () => {};
  window.__log = [];
  let tf = { on };
  const prof = { name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" };
  window.voiceApp = {
    state: async () => ({ tools: [] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => ({ mode: "limited", apps: [], blocked: [], platform: "darwin" }), computerSave: async (o) => o, screenHelper: async () => null,
    profile: async () => prof,
    twoFactor: async () => tf,
    twoFactorEnroll: async () => { window.__log.push(["enroll"]); return { factorId: "f1", qr, secret: "JBSWY3DPEHPK3PXP" }; },
    twoFactorEnable: async (id, code) => { window.__log.push(["enable", id, code]); if (code !== "123456") return { error: "That code didn't work. Enter the newest code from your authenticator app." }; tf = { on: true }; return { ok: true, on: true }; },
    twoFactorDisable: async (code) => { window.__log.push(["disable", code]); if (code !== "123456") return { error: "That code didn't work. Enter the newest code from your authenticator app." }; tf = { on: false }; return { ok: true, on: false }; },
    account: { signOut: async () => true },
  };
  window.WebSocket = class { send() {} close() {} };
};
const QR_SVG = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="1" height="1"/></svg>');
async function openProfile(b, on) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(profFakes, [QR_SVG, on]);
  const errors = []; p.on("pageerror", (e) => errors.push(String(e))); p.errors = errors;
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(() => window.VoiceOverlay.show({ tools: [], pick: { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low"] }] }, target: { chat: "c1", title: "x" }, settings: { voice: "ara", speed: 1, volume: 80 }, mic: "allowed" }));
  await p.waitForTimeout(150);
  await p.click("[data-rail=profile]");
  await p.waitForSelector('.rp[data-panel="profile"] [data-twofa]');
  return p;
}
const ptabs = (p) => p.evaluate(() => [...document.querySelectorAll('.rp[data-panel="profile"] > .tab')].map((t) => t.innerText.replace(/\s+/g, " ").trim()));

withPw("2F-6 Profile → Two-factor: the tab between Plan and Sign out; Off ›: the setup box; turned on → On ›; Turn off asks a current code first", async (b) => {
  const p = await openProfile(b, false);
  assert.deepEqual(await ptabs(p), ["Name chris ›", "Photo ›", "Plan Free while testing", "Two-factor Off ›", "Sign out", "Delete data on this computer", "Delete account"]);
  await p.click("[data-twofa]");
  await p.waitForSelector('.rp[data-panel="twofa"] .qr img');
  const box = () => p.evaluate(() => { const x = document.querySelector('.rp[data-panel="twofa"]'); return { dt: x.querySelector(".dt").textContent, dx: x.querySelector(".dx").textContent, key: (x.querySelector(".key") || {}).textContent || "", boxes: x.querySelectorAll("[data-tfcb]").length, buttons: [...x.querySelectorAll("button")].map((y) => y.textContent.trim()), err: (x.querySelector(".err") || {}).textContent || "", qr: (x.querySelector(".qr img") || {}).src || "" }; });
  let x = await box();
  assert.equal(x.dt, "Turn on two-factor");
  assert.equal(x.dx, "Scan with your authenticator app, then enter the code it shows.");
  assert.equal(x.qr, QR_SVG, "the QR code Supabase made");
  assert.equal(x.key, "Can\u2019t scan? JBSW Y3DP EHPK 3PXP");
  assert.equal(x.boxes, 6);
  assert.deepEqual(x.buttons, ["Turn on"]);
  assert.equal(await p.evaluate(() => document.querySelector("[data-twofa]").classList.contains("on")), true, "its tab white while open");
  // A wrong code, typed; then a pasted right one and Turn on.
  await p.click("[data-tfcb='0']");
  await p.keyboard.type("000000");
  await p.click("[data-tfgo]");
  await p.waitForFunction(() => document.querySelector('.rp[data-panel="twofa"] .err'));
  x = await box();
  assert.equal(x.err, "That code didn't work. Enter the newest code from your authenticator app.");
  await p.click("[data-tfgo]");
  assert.equal((await box()).err, "Enter the 6-digit code from your authenticator app.", "not sent empty");
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "123456"); document.querySelector("[data-tfcb='0']").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("[data-tfcb]")].map((i) => i.value)), ["1", "2", "3", "4", "5", "6"]);
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => /On/.test(document.querySelector("[data-twofa]").innerText));
  assert.deepEqual((await p.evaluate(() => window.__log)).filter((l) => l[0] === "enable"), [["enable", "f1", "000000"], ["enable", "f1", "123456"]]);
  assert.equal((await ptabs(p))[3], "Two-factor On ›");
  x = await box();
  assert.equal(x.dt, "Two-factor is on");
  assert.deepEqual(x.buttons, ["Turn off"]);
  assert.equal(x.boxes, 0, "no code asked until Turn off");
  await p.click("[data-tfoff]");
  x = await box();
  assert.equal(x.dt, "Turn off two-factor");
  assert.equal(x.dx, "Enter the current code from your authenticator app to turn it off.");
  assert.deepEqual(x.buttons, ["Cancel", "Turn off"]);
  await p.click("[data-tfgo]");
  assert.equal((await box()).err, "Enter the 6-digit code from your authenticator app.");
  assert.equal((await p.evaluate(() => window.__log)).some((l) => l[0] === "disable"), false, "nothing turned off without a code");
  await p.click("[data-tfcb='0']");
  await p.keyboard.type("123456");
  await p.click("[data-tfgo]");
  await p.waitForFunction(() => /Off/.test(document.querySelector("[data-twofa]").innerText));
  assert.deepEqual((await p.evaluate(() => window.__log)).filter((l) => l[0] === "disable"), [["disable", "123456"]]);
  assert.deepEqual(p.errors, []);
  await p.close();
  // Opened with it on: On ›, and Cancel goes back without asking anything.
  const q = await openProfile(b, true);
  assert.equal((await ptabs(q))[3], "Two-factor On ›");
  await q.click("[data-twofa]");
  await q.click("[data-tfoff]");
  await q.click("[data-tfno]");
  assert.equal(await q.evaluate(() => document.querySelector('.rp[data-panel="twofa"] .dt').textContent), "Two-factor is on");
  assert.equal(await q.evaluate(() => window.__log.length), 0, "no enroll while on");
  await q.close();
});
