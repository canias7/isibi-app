// THE SIGN-IN CARD ON A SHORT WINDOW (owner, 2026-12-19: "this one yes, Fix: shrink the card to fit, or let it scroll").
// Before: the card was centred with a transform, so on a short window it went above the top (800x500: -3px; 640x420: -38px,
// the logo cut off). Now:
//   SF-1  At 1440x900, 800x500, 640x420 and 480x360, every step of the card (the start, the start with an error, the start with
//         a note, the email's code, the code with an error, waiting for the browser, two-factor, two-factor with an error) sits
//         inside the window: its top >= 0 and its bottom <= the window's height; the logo is never above the top; when it
//         can't fit, it scrolls inside itself and its last button can be scrolled to.
//   SF-2  The quitting ✕ never overlaps the card and stays clickable at every size.
//   SF-3  A tall window: the card is the approved size (380px wide) a little above the middle, as before; short ones shrink.
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));

test("SF-0 the card's CSS: no transform centring, a max height, scrolls inside itself, shrinks on short heights", () => {
  const html = readFileSync(join(here, "..", "voice.html"), "utf8");
  const rule = html.match(/\.sicard\{position:fixed[^}]*\}/)[0];
  assert.doesNotMatch(rule, /translate\(-50%,-50%\)/, "no vertical centring by transform (it went above the top)");
  assert.match(rule, /max-height:calc\(100vh - /);
  assert.match(rule, /overflow-y:auto/);
  assert.match(rule, /width:min\(380px,calc\(100vw - 116px\)\)/, "never under the ✕");
  assert.match(html, /@media \(max-height:620px\)\{/);
  assert.match(html, /@media \(max-height:440px\)\{/);
});

const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const fakes = () => {
  const noop = () => {};
  const subs = {};
  window.__quit = 0;
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" }, account: { signedIn: false } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", sample: async () => null, tts: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { subs.open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: () => { window.__quit++; }, coderOpen: noop, coderLogo: noop, updateInstall: async () => ({}), onCoder: noop, onUpdate: noop, onAccount: (f) => { subs.account = f; },
    account: {
      sendCode: async (e) => (e === "chris@example.com" ? { ok: true, email: e } : { error: "Too many codes. Wait 3 minutes, then try again." }),
      verify: async () => ({ error: "That code isn't right. Check the email and try again." }),
      mfaVerify: async () => ({ error: "That code didn't work. Enter the newest code from your authenticator app." }),
      mfaCancel: async () => true, resend: async () => ({ ok: true }), back: async () => ({ ok: true }),
      oauth: async (p) => ({ ok: true, waiting: true, provider: p }), cancel: async () => ({ ok: true }),
      signOut: async () => ({ ok: true }), legal: noop, focus: noop,
    },
  };
  window.WebSocket = class { send() {} close() {} };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no microphone in this test"); };
};
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const SIZES = [[1440, 900], [800, 500], [640, 420], [480, 360]];
const step = (p, s) => p.waitForFunction((x) => document.getElementById("sicard").dataset.step === x, s);
const errShown = (p) => p.waitForFunction(() => (document.querySelector("#sicard .err") || {}).textContent);

/** Where the card, its logo, its last control and the ✕ are; whether the ✕ is the thing at its own centre. */
const measure = (p) => p.evaluate(() => {
  const c = document.getElementById("sicard"), q = document.getElementById("quit");
  const r = c.getBoundingClientRect(), lg = c.querySelector(".lg").getBoundingClientRect(), qr = q.getBoundingClientRect();
  const hit = document.elementFromPoint(qr.left + qr.width / 2, qr.top + qr.height / 2);
  c.scrollTop = c.scrollHeight;
  const last = [...c.querySelectorAll("button,a,input,[role=switch]")].pop().getBoundingClientRect();
  const out = {
    step: c.dataset.step, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, H: innerHeight,
    logoTop: lg.top, scrolls: c.scrollHeight > c.clientHeight + 1, lastBottom: last.bottom,
    quit: { left: qr.left, right: qr.right, top: qr.top, bottom: qr.bottom }, quitHit: !!hit && q.contains(hit),
  };
  c.scrollTop = 0;
  return out;
});
function check(m, label) {
  assert.ok(m.top >= 0, label + ": the card's top is in the window (" + m.top + ")");
  assert.ok(m.bottom <= m.H + 0.5, label + ": the card's bottom is in the window (" + m.bottom + " > " + m.H + ")");
  if (!m.scrolls) assert.ok(m.logoTop >= m.top, label + ": the logo is inside the card");
  assert.ok(m.lastBottom <= m.bottom + 0.5, label + ": scrolled down, the last control can be reached");
  const overlap = m.left < m.quit.right && m.right > m.quit.left && m.top < m.quit.bottom && m.bottom > m.quit.top;
  assert.equal(overlap, false, label + ": the ✕ doesn't overlap the card");
  assert.equal(m.quitHit, true, label + ": the ✕ is clickable");
}

withPw("SF-1/SF-2 every step of the card fits the window at 1440x900, 800x500, 640x420 and 480x360; the ✕ stays clear and clickable", async (b) => {
  for (const [w, h] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay && !!window.VoiceCard && !!window.__emit);
    await p.evaluate(() => window.__emit("open", {}));
    await p.waitForSelector("#sicard:not([hidden])");
    const at = (s) => w + "x" + h + " " + s;
    check(await measure(p), at("start"));
    await p.click("#sicard [data-si-go]");
    await errShown(p);
    check(await measure(p), at("start, error"));
    await p.evaluate(() => window.VoiceCard.note("Your account was deleted."));
    check(await measure(p), at("start, note"));
    await p.fill("#siMail", "chris@example.com");
    await p.click("#sicard [data-si-go]");
    await step(p, "code");
    check(await measure(p), at("code"));
    await p.keyboard.type("111111");
    await errShown(p);
    check(await measure(p), at("code, error"));
    await p.click("[data-si=another]");
    await step(p, "start");
    await p.click("[data-si-prov=google]");
    await step(p, "waiting");
    check(await measure(p), at("waiting"));
    await p.evaluate(() => window.__emit("account", { signedIn: false, error: "Sign-in didn't finish. Try again." }));
    await step(p, "start");
    check(await measure(p), at("browser failed"));
    await p.evaluate(() => window.__emit("account", { signedIn: false, mfa: true }));
    await step(p, "mfa");
    check(await measure(p), at("two-factor"));
    await p.click("#sicard [data-cb='0']");
    await p.keyboard.type("999999");
    await errShown(p);
    check(await measure(p), at("two-factor, error"));
    await p.click("#quit");
    assert.equal(await p.evaluate(() => window.__quit), 1, at("the ✕ quits"));
    await p.close();
  }
});

withPw("SF-3 a tall window keeps the approved card (380px, a little above the middle); a short one shrinks its logo and buttons", async (b) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceCard && !!window.__emit);
  await p.evaluate(() => window.__emit("open", {}));
  await p.waitForSelector("#sicard:not([hidden])");
  const tall = await measure(p);
  assert.equal(tall.width, 380);
  assert.equal(tall.scrolls, false);
  const mid = (tall.top + tall.bottom) / 2;
  assert.ok(mid > 900 * 0.4 && mid < 900 * 0.48, "a little above the middle (" + mid + ")");
  const sizes = () => p.evaluate(() => [getComputedStyle(document.querySelector("#sicard .lg")).height, getComputedStyle(document.querySelector("#sicard .bt")).height]);
  assert.deepEqual(await sizes(), ["44px", "42px"]);
  await p.setViewportSize({ width: 640, height: 420 });
  assert.deepEqual(await sizes(), ["28px", "32px"]);
  await p.setViewportSize({ width: 800, height: 500 });
  assert.deepEqual(await sizes(), ["34px", "36px"]);
});
