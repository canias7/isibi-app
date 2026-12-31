// SIGNED OUT OF A BROWSER (2026-12-31): the account's notifications stop there, as they do in the phone app: at once with Sign out, and when
// the session ended somewhere else. The real page and Worker (test/fixtures/joined.mjs); the browser's own push is a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { joined, chromium, sleep } from "./fixtures/joined.mjs";
import { readPush } from "../src/coder-push.mjs";

let ok = false; if (chromium) try { const b = await chromium.launch({ args: ["--no-sandbox"] }); await b.close(); ok = true; } catch { /* no browser here */ }
const skip = ok ? false : process.env.CODER_TESTS_NEED_BROWSER === "1" ? false : "no browser here";
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (await f()) return; await sleep(100); } throw new Error("never: " + what); };
const END = "https://fcm.googleapis.com/fcm/send/abc", b64 = (n) => Buffer.alloc(n, 4).toString("base64url");
/** The browser's push, on for this browser until it is let go of (t_push). */
const pushy = (ctx) => ctx.addInitScript((end) => {
  if (!localStorage.getItem("t_push")) localStorage.setItem("t_push", "on");
  const sub = { endpoint: end, unsubscribe: async () => { localStorage.setItem("t_push", "off"); return true; } }, reg = { pushManager: { getSubscription: async () => (localStorage.getItem("t_push") === "on" ? sub : null) } };
  Object.defineProperty(Navigator.prototype, "serviceWorker", { configurable: true, get: () => ({ getRegistration: async () => reg, addEventListener() {} }) });
}, END);

test("signing out of a browser, or being signed out elsewhere, stops the account's notifications there", { skip, timeout: 170000 }, async () => {
  const J = await joined({}), b = await J.browser(), at = "ana@shop.example.com";
  try {
    const ana = J.person(at), devices = async () => (await readPush(J.w.env, J.w.bucket, ana.id)).subs.length, here = (p) => p.evaluate(() => localStorage.getItem("t_push"));
    assert.equal((await ana.post("/push/subscribe", { endpoint: END, keys: { p256dh: b64(65), auth: b64(16) } })).status, 200); assert.equal(await devices(), 1);
    const x = await J.open(b, { as: at, before: pushy }); await x.p.waitForSelector("#gfShell:not([hidden])"); assert.equal(await here(x.p), "on");
    await x.p.evaluate(() => window.gfSignOut()); await x.p.waitForSelector("#gfGate:not([hidden])", { state: "attached" });
    assert.equal(await here(x.p), "off"); assert.equal(await devices(), 0); await x.ctx.close();
    // Signed out from another device: this browser finds out by itself.
    const y = await J.open(b, { as: at, before: pushy }); await y.p.waitForSelector("#gfShell:not([hidden])"); assert.equal(await here(y.p), "on");
    await y.p.evaluate(() => window.Auth.end()); await y.p.waitForSelector("#gfGate:not([hidden])", { state: "attached" }); await until(async () => (await here(y.p)) === "off", "the browser let go of them");
    for (const w of [x, y]) assert.deepEqual(w.errors, []);
  } finally { await b.close(); await J.end(); }
});
