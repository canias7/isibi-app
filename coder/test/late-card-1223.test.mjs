// A HELPER'S QUESTION AFTER CODER'S TURN SHOWS AT ONCE (2026-12-23). Found by the real app's test on Windows: the card came only
// with the next look at the chat's background list, up to 20 seconds late, and never when the page didn't know the helper ran.
//   LK1  a card of a helper the page knew nothing of shows within seconds, and goes when it no longer waits
//   LK2  the quicker look stays on this computer: the server's saved chat is asked for no more often than before
// The page in a real browser with the real runner; only the background list's answer is faked. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, say, sleep, send, idle, seesText, withChat } from "./chat-harness.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
const fake = (p) => p.evaluate(() => {
  const L = window.gofartherDesktop.local, real = L.call; window.__late = []; window.__looks = 0;
  L.call = async (q) => {
    if (!String(q.path).startsWith("/bgstate")) return real(q);
    window.__looks++; return { status: 200, body: { ok: true, background: window.__late.length ? [{ id: "h1", desc: "writes one.txt", command: "", at: Date.now(), deadline: 0, helper: "agent" }] : [], finished: [], untold: 0, late: window.__late, running: false } };
  };
});

test("LK1, LK2 a helper's card the page knew nothing of shows within seconds; the server is asked no more often", skip, async () => {
  await withChat(() => say("All done here."), async ({ p }) => {
    await send(p, "Hello there"); await seesText(p, "All done here."); await idle(p); await sleep(1000);
    const asked = []; p.on("request", (r) => { const u = new URL(r.url()); if (r.method() === "GET" && /^\/api\/coder\/projects\/[^/]+$/.test(u.pathname)) asked.push(Date.now()); });
    await fake(p);
    await sleep(12000);
    assert.ok((await p.evaluate(() => window.__looks)) >= 2, "this computer's own list is looked at every few seconds");
    assert.ok(asked.length <= 1, "the server's saved chat at most every 20 seconds: " + asked.length);
    await p.evaluate(() => { window.__late = [{ type: "permission", pid: "plate01", id: "w1", tool: "bash", command: "npm run late", desc: "Run the late one", lines: ["npm run late"], agent: "agent-1 · writes one.txt", why: "asks first", at: Date.now(), late: true }]; });
    await seesText(p, "npm run late", 8000);
    await p.evaluate(() => { window.__late = []; });
    await p.waitForFunction(() => !document.body.innerText.includes("npm run late"), null, { timeout: 8000 });
  });
});
