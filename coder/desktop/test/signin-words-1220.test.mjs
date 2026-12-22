// THREE FIXES FOUND LIVE IN THE DESKTOP APP (2026-12-20, against test.gofarther.dev):
//   SW-D1 a wrong email code: the account (main process) hands the card plain words, even when an older Worker passed on
//         Supabase's "Token has expired or is invalid"; the Worker's own words come through as they are
//   SW-D2 the card, in a browser, with the real account behind it: a wrong code shows "That code isn't right. Check it, or send
//         a new one." (and a screenshot, CARD_SHOTS=<folder>)
//   CB-1  Coder's bar: nothing focused when it opens; no system focus style anywhere in it
//   CB-2  Coder's bar, in a browser: a mouse click on – leaves no ring (and doesn't focus it); the keyboard gets a subtle light
//         ring in the app's style, never orange (a screenshot, CARD_SHOTS=<folder>)
//   CB-3  Coder's window: the page has the keyboard when it opens, not the bar; the default window is 420x400
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodefs from "node:fs";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const SI = require("../voice-signin.js");
const CW = require("../coder-window.js");
const { makeAccount } = require("../account.js");
const SHOTS = process.env.CARD_SHOTS || "";
const WRONG = "That code isn't right. Check it, or send a new one.";

const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("S" + s), decryptString: (b) => b.toString().slice(1) };
/** The real account, with a Worker that answers the code step with `verify` ([status, body]). */
function account(verify) {
  const fetchFn = async (url) => {
    const p = new URL(url).pathname;
    if (p === "/api/auth/signin") return new Response(JSON.stringify({ ok: true, step: "code", type: "email", ticket: "T" }), { status: 200 });
    const [status, body] = typeof verify === "function" ? verify() : verify;
    return new Response(JSON.stringify(body), { status });
  };
  return makeAccount({ server: "https://gofarther.dev/", file: join(mkdtempSync(join(tmpdir(), "gf-sw-")), "account.bin"), fs: nodefs, safeStorage: safe, fetchFn });
}

test("SW-D1 the account: Supabase's words from an older Worker become plain; the Worker's own words as they are", async () => {
  for (const [body, want] of [
    [{ error: "Token has expired or is invalid" }, WRONG],
    [{ error: WRONG }, WRONG],
    [{ error: "For security purposes, you can only request this after 30 seconds." }, "Wait 30 seconds, then send a new code."],
    [{ error: "Email not confirmed" }, "This email isn't confirmed yet. Send a new code and enter it."],
    [{ error: "Too many tries with the code. Wait 2 minutes, then start again.", restart: true }, "Too many tries with the code. Wait 2 minutes, then start again."],
    [{}, "Something went wrong. Try again."],
  ]) {
    const a = account([401, body]);
    assert.deepEqual(await a.sendCode("chris@example.com"), { ok: true, email: "chris@example.com" });
    const r = await a.verify("111111");
    assert.equal(r.error, want, JSON.stringify(body));
  }
  assert.equal(SI.plainSigninError("Token has expired or is invalid"), WRONG);
});

// ── IN A BROWSER ──
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const fakes = () => {
  const noop = () => {};
  const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" }, account: { signedIn: false } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", sample: async () => null, tts: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { subs.open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: noop, coderOpen: noop, coderLogo: noop, updateInstall: async () => ({}), onCoder: noop, onUpdate: noop, onAccount: (f) => { subs.account = f; },
    // (The real account, in Node, behind the card: exposed by the test.)
    account: {
      sendCode: (e) => window.realSend(e), verify: (c) => window.realVerify(c),
      mfaVerify: async () => ({ error: "no" }), mfaCancel: async () => true, resend: async () => ({ ok: true }), back: async () => ({ ok: true }),
      oauth: async () => ({ ok: true }), cancel: async () => ({ ok: true }), signOut: async () => ({ ok: true }), legal: noop, focus: noop,
    },
  };
  window.WebSocket = class { send() {} close() {} };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no microphone in this test"); };
};

withPw("SW-D2 the card, with the real account behind it: a wrong code says \"That code isn't right. Check it, or send a new one.\"", async (b) => {
  // (The Worker as the test copy answered on 2026-12-20, before this fix: Supabase's own words.)
  const a = account([401, { error: "Token has expired or is invalid" }]);
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await p.exposeFunction("realSend", (e) => a.sendCode(e));
  await p.exposeFunction("realVerify", (c) => a.verify(c));
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceCard && !!window.__emit);
  await p.evaluate(() => window.__emit("open", {}));
  await p.waitForSelector("#sicard:not([hidden])");
  await p.fill("#siMail", "chris@example.com");
  await p.click("#sicard [data-si-go]");
  await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
  await p.keyboard.type("111111");
  await p.waitForFunction(() => (document.querySelector("#sicard .err") || {}).textContent);
  assert.equal((await p.textContent("#sicard .err")).trim(), WRONG);
  assert.doesNotMatch(await p.textContent("#sicard"), /Token has expired|invalid/i);
  if (SHOTS) await p.screenshot({ path: join(SHOTS, "wrong-code-card.png") });
  await p.close();
});

test("CB-1 Coder's bar: no autofocus, no system focus colour; a click doesn't take the focus; the keyboard's ring is the app's own", () => {
  const html = readFileSync(join(here, "..", "coder-bar.html"), "utf8");
  const js = readFileSync(join(here, "..", "coder-bar.js"), "utf8");
  assert.doesNotMatch(html, /autofocus/i);
  assert.match(html, /\.b:focus\{outline:none\}/);
  assert.match(html, /\.b:focus-visible\{outline:none;box-shadow:inset 0 0 0 2px rgba\(255,255,255,\.55\);color:#fff\}/);
  assert.doesNotMatch(html.replace(/\/\*[\s\S]*?\*\//g, ""), /-webkit-focus-ring-color|orange|outline:[^;}]*auto/i);
  assert.match(js, /addEventListener\("mousedown", \(e\) => \{ if \(e\.target && e\.target\.closest && e\.target\.closest\("\[data-act\]"\)\) e\.preventDefault\(\); \}\);/);
});

/** The bar's – button: what has the focus, and how the button looks. */
const minLook = (p) => p.evaluate(() => {
  const b = document.querySelector('[data-act="min"]'), cs = getComputedStyle(b);
  return { focused: document.activeElement === b, visible: b.matches(":focus-visible"), outline: cs.outlineStyle + " " + cs.outlineWidth, ring: cs.boxShadow };
});

withPw("CB-2 Coder's bar in a browser: opened, nothing focused; a mouse click on – leaves no ring; the keyboard gets a light one, never orange", async (b) => {
  const p = await b.newPage({ viewport: { width: 420, height: CW.BAR_H }, deviceScaleFactor: 1 });
  await p.addInitScript(() => { window.__acts = []; window.coderBar = { act: (a) => window.__acts.push(a), onState: () => {} }; });
  await p.goto(pathToFileURL(join(here, "..", "coder-bar.html")).href);
  await p.waitForSelector('[data-act="min"]');
  let m = await minLook(p);
  assert.equal(m.focused, false, "nothing focused when it opens");
  assert.equal(m.ring, "none");
  await p.mouse.click(420 - 40 * 2.5, CW.BAR_H / 2);
  assert.deepEqual(await p.evaluate(() => window.__acts), ["min"], "the click still minimizes");
  m = await minLook(p);
  assert.equal(m.focused, false, "a click doesn't focus –");
  assert.match(m.outline, /^none /);
  assert.equal(m.ring, "none", "no ring after a click");
  if (SHOTS) await p.screenshot({ path: join(SHOTS, "bar-after-click.png") });
  // The keyboard (the bar opened afresh): Tab reaches –; a subtle light ring, inside the button, no outline, no orange.
  await p.reload();
  await p.waitForSelector('[data-act="min"]');
  await p.keyboard.press("Tab");
  m = await minLook(p);
  assert.equal(m.focused, true, "Tab reaches –");
  assert.equal(m.visible, true);
  assert.match(m.outline, /^none /, "no outline (the system's colour)");
  assert.match(m.ring, /^rgba\(255, 255, 255, 0\.55\) 0px 0px 0px 2px inset$/);
  assert.doesNotMatch(m.ring + m.outline, /rgb\(2[0-9]{2}, 1[0-9]{2}, [0-9]{1,2}\)/, "not orange");
  if (SHOTS) await p.screenshot({ path: join(SHOTS, "bar-keyboard-focus.png") });
  await p.close();
});

test("CB-3 Coder's window: the page has the keyboard when it opens, not the bar; the default size is 420x400, the least 384x240 (384 since the zoom, zoom-1220)", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.match(main, /if \(coderState === "open" && !runHidden\) \{ w\.show\(\); winMax\(w\); try \{ page\.webContents\.focus\(\); \} catch \{ \/\* gone \*\/ \} coderMoved\(\); \}/);
  assert.deepEqual([CW.DEFAULT_W, CW.DEFAULT_H, CW.MIN_W, CW.MIN_H, CW.BAR_H], [420, 400, 384, 240, 32]);
  // Bottom right, still above the voice view's controls, on a 1280x800 screen and a short 1366x728 one.
  for (const a of [{ x: 0, y: 0, width: 1280, height: 800 }, { x: 0, y: 0, width: 1366, height: 728 }]) {
    const d = CW.coderBounds({}, [a]);
    assert.equal(d.x + d.width, a.width - CW.RIGHT_GAP);
    assert.equal(d.y + d.height, a.height - CW.BOTTOM_GAP);
    assert.ok(d.y >= 0 && d.height === 400);
  }
});
