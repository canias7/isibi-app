// MATE'S BROWSER WHEN A STEP IS CUT SHORT (2026-12-26): by the owner's Stop, or by a window that closes itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasBrowser } from "../container/gloopy-browser.mjs";
import { withBrowser } from "./fixtures/mate-browser-pages.mjs";

const skip = !hasBrowser() && "no Playwright Chromium on this machine";

test("MB7 the owner's Stop reaches the browser: a page that never comes stops loading, and what is asked next is done at once, in Mate's tab and a helper's", { skip, timeout: 120_000 }, () => withBrowser(async ({ act, open, ref, hub }) => {
  for (const lane of [0, 1]) {
    await open("/away", lane); const go = ref("Go"), base = /^Address: (.*)away/m.exec((await act({ action: "look" }, lane)).text)[1];
    for (const a of [{ action: "open", url: base + "never" }, { action: "click", ref: go }]) {
      const c = new AbortController(), t = Date.now(), p = hub.act(a, lane, { signal: c.signal }).then((r) => r.text, (e) => e.message); setTimeout(() => c.abort(), 800);
      assert.match((await act({ action: "look" }, lane)).text, /Page: Away/, a.action); assert.ok(Date.now() - t < 8000, a.action + " took " + (Date.now() - t)); await p;
    }
  }
}));

test("MB8 a window that closes itself at any moment of the step that closed it: the step is done, and Mate goes on from the page behind it", { skip, timeout: 120_000 }, () => withBrowser(async ({ act, open, ref }) => {
  for (const n of [0, 700, 1100]) for (const lane of n ? [0] : [0, 1]) {
    await open("/openers", lane); assert.match((await act({ action: "click", ref: ref("w" + n) }, lane)).text, /Page: Pop/);
    const t = (await act({ action: "click", ref: ref("Close me") }, lane)).text; assert.match(t, /^Did: Clicked “Close me”/, String(n)); if (n < 1000) assert.match(t, /Page: Openers/, n + " " + lane);
    await new Promise((ok) => setTimeout(ok, 600)); assert.match((await act({ action: "look" }, lane)).text, /Page: Openers/);
  }
}));

test("MB5 a site that answers with an error says which; a page that never finishes is shown as far as it came; an address works right after one that failed; a storm of messages is kept short", { skip }, () => withBrowser(async ({ act, ref, open }) => {
  const slow = open("/half", 1); // (20 seconds, in a tab beside)
  assert.match((await open("/gone")).text, /The site answered with an error: 404/);
  await assert.rejects(open("/reset"), /could not be loaded/); assert.match((await open("/form")).text, /Page: Form/);
  await open("/alerts"); const t = (await act({ action: "click", ref: ref("Storm") })).text; assert.match(t, /n7/); assert.doesNotMatch(t, /n8/); assert.match(t, /22 more things/);
  const half = (await slow).text; assert.match(half, /still loading/); assert.match(half, /"Already here"/);
}));
