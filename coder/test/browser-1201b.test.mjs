// CODER'S BROWSER, RECHECK 2 (2026-12-01) against Claude Code's chrome docs and changelog:
// navigate addresses with a port and no scheme ("example.com:8080") now ask about the site like any other (they skipped the
// site card), a web address with no readable site is refused (changelog: asking to allow the host "https" when a URL "had
// a scheme but a host that could not be parsed"), and browser_batch has 150 seconds ("a long `browser_batch` call now has
// 150 seconds to answer"). container/coder-chrome.mjs (navTarget, siteGate, BATCH_SECONDS).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as CH from "../container/coder-chrome.mjs";

function run(name, args, extra = {}, act = async () => ({})) {
  const out = { replies: [], events: [], acted: [], cards: [] };
  const hub = { act: async (a) => { out.acted.push(a); return act(a); }, running: async () => true };
  const ctx = {
    args, id: "t1", deps: { chrome: hub }, emit: (e) => out.events.push(e), reply: (t) => out.replies.push(t), root: "/tmp",
    siteRule: () => ({}), askOwner: async (c) => { out.cards.push(c); return { choice: "no" }; }, answerOutcome: (a) => (a.choice === "no" ? "no" : "go"),
    ...extra,
  };
  return CH.chromeTool(name, ctx).then(() => out);
}

test("navTarget: a host with a port and no scheme is https, localhost is http, full addresses stay", () => {
  assert.equal(CH.navTarget("example.com:8080/x"), "https://example.com:8080/x");
  assert.equal(CH.navTarget("localhost:3000"), "http://localhost:3000");
  assert.equal(CH.navTarget("http://a.org"), "http://a.org");
  assert.equal(CH.siteOfUrl(CH.navTarget("example.com:8080")), "example.com");
});

test("navigate to example.com:8080 asks about example.com first (it used to open unasked)", async () => {
  const o = await run("navigate", { url: "example.com:8080" });
  assert.equal(o.cards.length, 1);
  assert.equal(o.cards[0].site, "example.com");
  assert.equal(o.acted.filter((a) => a.action === "open").length, 0, "said no: nothing opened");
});

test("a web address with no readable site is refused before the browser is touched", async () => {
  const o = await run("navigate", { url: "https://exa mple.com" });
  assert.equal(o.cards.length, 0);
  assert.equal(o.acted.length, 0);
  assert.match(o.replies[0], /no site Coder can read/);
  assert.equal(o.events.find((e) => e.type === "result").code, 1);
});

test("browser_batch: 150 seconds in all; a step past it is reported as timed out, with what was done", async () => {
  assert.equal(CH.BATCH_SECONDS, 150);
  let n = 0;
  const o = await run("browser_batch", { actions: [{ tool: "navigate", input: { url: "back" } }, { tool: "navigate", input: { url: "back" } }] },
    { batchMs: 80 }, () => (++n === 1 ? {} : new Promise(() => {})));
  const r = o.replies.join("\n");
  assert.match(r, /browser_batch timed out after 0 seconds at step 2 \(navigate\)/);
  assert.match(r, /look at the page before repeating it/);
  assert.match(r, /Done before it:\n\[1\] navigate/);
});
