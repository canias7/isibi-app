// MATE'S BROWSER WHEN THE PAGE IS THE TROUBLE (2026-12-26): one that stops answering or crashes, files that open a tab of their own, sites
// that answer with an error or never finish.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { hasBrowser, FROZEN, CRASHED } from "../container/gloopy-browser.mjs";
import { withBrowser } from "./fixtures/mate-browser-pages.mjs";

const skip = !hasBrowser() && "no Playwright Chromium on this machine";

test("MB2 a page that stops answering: said in its time, another site opens after it, and a helper's page goes on meanwhile; a page that crashed says so once", { skip }, () => withBrowser(async ({ act, ref, open, dir }) => {
  await open("/hang", 1); await open("/hang");
  await assert.rejects(act({ action: "click", ref: ref("Freeze") }), (e) => e.message === FROZEN);
  assert.match((await act({ action: "look" }, 1)).text, /Page: Hang/);
  await assert.rejects(act({ action: "look" }), (e) => e.message === FROZEN);
  assert.match((await open("/form")).text, /Page: Form/);
  // (Every page's own process ended, as when its computer runs out of memory.)
  const all = spawnSync("ps", ["-eo", "pid,ppid,args"], { encoding: "utf8" }).stdout.split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean), mine = new Set(all.filter((m) => m[3].includes(dir)).map((m) => m[1]));
  for (let i = 0; i < 6; i++) for (const m of all) if (mine.has(m[2])) mine.add(m[1]);
  const pages = all.filter((m) => mine.has(m[1]) && /--type=renderer/.test(m[3])); assert.ok(pages.length); for (const m of pages) process.kill(Number(m[1]), "SIGKILL");
  await new Promise((ok) => setTimeout(ok, 800));
  await assert.rejects(act({ action: "look" }), (e) => e.message === CRASHED); assert.match((await open("/form")).text, /Page: Form/);
}));

test("MB3 a file that opens in a tab of its own leaves Mate on the page with the link; a window that closes, and Back in a new tab, go back to the page they came from, a helper's too", { skip }, () => withBrowser(async ({ act, ref, open }) => {
  for (const lane of [0, 1]) {
    await open("/opener", lane);
    const t0 = Date.now(), r = await act({ action: "click", ref: ref("Paper") }, lane); assert.match(r.text, /Page: Opener/); assert.deepEqual((r.downloads || []).map((d) => d.name), ["paper.pdf"]); assert.ok(Date.now() - t0 < 9000);
    assert.match((await act({ action: "click", ref: ref("Open window") }, lane)).text, /Page: Pop/);
    assert.match((await act({ action: "click", ref: ref("Close me") }, lane)).text, /Page: Opener/);
    await act({ action: "click", ref: ref("Open window") }, lane);
    const back = (await act({ action: "back" }, lane)).text; assert.match(back, /Page: Opener/); assert.match(back, /in a tab of its own, which is closed now/);
  }
}));

test("MB5 a site that answers with an error says which; a page that never finishes is shown as far as it came; an address works right after one that failed; a storm of messages is kept short", { skip }, () => withBrowser(async ({ act, ref, open }) => {
  const slow = open("/half", 1); // (20 seconds, in a tab beside)
  assert.match((await open("/gone")).text, /The site answered with an error: 404/);
  await assert.rejects(open("/reset"), /could not be loaded/); assert.match((await open("/form")).text, /Page: Form/);
  await open("/alerts"); const t = (await act({ action: "click", ref: ref("Storm") })).text; assert.match(t, /n7/); assert.doesNotMatch(t, /n8/); assert.match(t, /22 more things/);
  const half = (await slow).text; assert.match(half, /still loading/); assert.match(half, /"Already here"/);
}));

test("MB7 the owner's Stop reaches the browser: a page that never comes stops loading, and what is asked next is done at once, in Mate's tab and a helper's", { skip: !hasBrowser() && "no browser", timeout: 120_000 }, () => withBrowser(async ({ act, open, ref, hub }) => {
  for (const lane of [0, 1]) {
    await open("/away", lane); const go = ref("Go"), base = /^Address: (.*)away/m.exec((await act({ action: "look" }, lane)).text)[1];
    for (const a of [{ action: "open", url: base + "never" }, { action: "click", ref: go }]) {
      const c = new AbortController(), t = Date.now(), p = hub.act(a, lane, { signal: c.signal }).then((r) => r.text, (e) => e.message); setTimeout(() => c.abort(), 800);
      assert.match((await act({ action: "look" }, lane)).text, /Page: Away/, a.action); assert.ok(Date.now() - t < 8000, a.action + " took " + (Date.now() - t)); await p;
    }
  }
}));
