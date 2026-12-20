// THE SIGN-IN CARD'S EMAIL RULE (2026-12-19, found live on the test copy: the card said "We sent a 6-digit code to
// a@b..com"). The card uses voice-signin.js cleanEmail, the same rule letter for letter as the Worker's and the website's
// (coder/test/email-rule-1219.test.mjs runs the full table through all three).
//   ER-D1 the account (main process) refuses a bad address before anything is sent; a good one goes out cleaned
//   ER-D2 the card, in a browser (playwright): "a@b..com" and the other broken ones → "Enter a valid email.", nothing sent,
//         the card stays on the email; a good one goes on to the code
import test from "node:test";
import assert from "node:assert/strict";
import * as nodefs from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const SI = require("../voice-signin.js");
const { makeAccount } = require("../account.js");

const BAD = ["a@b..com", ".a@b.com", "a.@b.com", "a@-b.com", "a@b-.com", "a@b.c0m", '"a"@b.com', "a\u0001@b.com", "a b@c.com", "a@b"];

test("ER-D1 the account refuses a broken address before anything is sent; a good one is sent trimmed and lower case", async () => {
  const calls = [];
  const fetchFn = async (url, init = {}) => { calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body || "null") }); return new Response(JSON.stringify({ ok: true, step: "code", type: "email", ticket: "T" }), { status: 200 }); };
  const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("S" + s), decryptString: (b) => b.toString().slice(1) };
  const a = makeAccount({ server: "https://gofarther.dev/", file: join(mkdtempSync(join(tmpdir(), "gf-er-")), "account.bin"), fs: nodefs, safeStorage: safe, fetchFn });
  for (const e of BAD) { assert.equal(SI.cleanEmail(e), "", JSON.stringify(e)); assert.deepEqual(await a.sendCode(e), { error: "Enter a valid email." }, JSON.stringify(e)); }
  assert.deepEqual(calls, []);
  assert.deepEqual(await a.sendCode("  Chris+Tag@Example.COM "), { ok: true, email: "chris+tag@example.com" });
  assert.deepEqual(await a.sendCode("ñame@dominio.es"), { ok: true, email: "ñame@dominio.es" });
  assert.deepEqual(calls.map((c) => c.body.email), ["chris+tag@example.com", "ñame@dominio.es"]);
});

// ── THE CARD, IN A BROWSER (the same stand-ins as signin-1219's SG-10) ──
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const fakes = () => {
  const noop = () => {};
  const L = window.__log = { send: [] };
  const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" }, account: { signedIn: false } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", sample: async () => null,
    tts: async () => null, history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { subs.open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: noop, coderOpen: noop, coderLogo: noop, updateInstall: async () => ({}),
    onCoder: noop, onUpdate: noop, onAccount: (f) => { subs.account = f; },
    account: {
      sendCode: async (e) => { L.send.push(e); return { ok: true, email: e }; },
      verify: async () => ({ error: "no" }), resend: async () => ({ ok: true }), back: async () => ({ ok: true }),
      oauth: async () => ({ ok: true }), cancel: async () => ({ ok: true }), signOut: async () => ({ ok: true }), legal: noop, focus: noop,
    },
  };
  window.WebSocket = class { send() {} close() {} };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no microphone in this test"); };
};

test("ER-D2 the card: 'a@b..com' and other broken addresses say 'Enter a valid email.' and send nothing; a good one goes on", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay && !!window.VoiceCard && !!window.__emit);
    await p.evaluate(() => window.__emit("open", {}));
    await p.waitForSelector("#sicard:not([hidden])");
    const card = () => p.evaluate(() => { const c = document.getElementById("sicard"); return { step: c.dataset.step, err: (c.querySelector(".err") || {}).textContent || "", sub: (c.querySelector(".sub") || {}).textContent || "" }; });
    for (const e of BAD) {
      await p.fill("#siMail", e);
      await p.click("#sicard [data-si-go]");
      const c = await card();
      assert.equal(c.err, "Enter a valid email.", JSON.stringify(e));
      assert.notEqual(c.step, "code", JSON.stringify(e));
    }
    assert.deepEqual(await p.evaluate(() => window.__log.send), [], "nothing sent");
    await p.fill("#siMail", "a@b..com");
    await p.click("#sicard [data-si-go]");
    assert.equal((await card()).err, "Enter a valid email.");
    assert.doesNotMatch(await p.evaluate(() => document.getElementById("sicard").textContent), /We sent a 6-digit code to a@b\.\.com/);
    await p.fill("#siMail", "  Chris@Example.com ");
    await p.click("#sicard [data-si-go]");
    await p.waitForFunction(() => document.getElementById("sicard").dataset.step === "code");
    assert.equal((await card()).sub, "We sent a 6-digit code to chris@example.com");
    assert.deepEqual(await p.evaluate(() => window.__log.send), ["chris@example.com"]);
  } finally { await b.close(); }
});
