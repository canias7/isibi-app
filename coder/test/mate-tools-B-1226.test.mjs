// MATE'S BROWSER, WHERE NOBODY HAD LOOKED (2026-12-26): very long pages, lists, and fields that take only part. Its real browser, on
// pages of the test's own server. (What goes wrong outside: mate-tools-B2-1226.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasBrowser, outlineInView, plainError, OUTLINE_MAX } from "../container/gloopy-browser.mjs";
import { withBrowser } from "./fixtures/mate-browser-pages.mjs";

const skip = !hasBrowser() && "no Playwright Chromium on this machine";

test("MB1 a very long page: what is in view after scrolling has its numbers, to the last button, and the gaps are said", { skip }, () => withBrowser(async ({ act, ref, open }) => {
  const top = (await open("/long")).text;
  assert.match(top, /"Pick 0"/); assert.doesNotMatch(top, /"Pick 1499"/); assert.match(top, /lines of the page left out here: scroll to see what is below\]/); assert.ok(top.length < OUTLINE_MAX + 2500);
  const end = (await act({ action: "press", key: "End" })).text;
  assert.match(end, /"Pick 1499"/); assert.match(end, /"Menu"/); assert.match(end, /left out here: scroll to see what is above\]/); assert.doesNotMatch(end, /\[box=/);
  assert.match((await act({ action: "click", ref: ref("Pick 1499") })).text, /Page: hit 1499/);
  assert.match((await act({ action: "scroll" })).text, /Nothing scrolled: this is the end of the page/);
  assert.doesNotMatch((await act({ action: "scroll", direction: "up" })).text, /Nothing scrolled/);
  // (A page that scrolls inside itself, with the mouse still over its bar.)
  await open("/app"); await act({ action: "hover", ref: ref("Home") }); assert.doesNotMatch((await act({ action: "scroll" })).text, /Nothing scrolled/);
}));

test("MB4 a list's choice by its words, its value or in small letters; one that isn't there is said at once with what is; a list of several adds; fields that can't take it say why", { skip }, () => withBrowser(async ({ act, ref, open }) => {
  await open("/form"); const at = Object.fromEntries(["Country", "Many", "Max", "Off", "Day", "Num"].map((n) => [n, ref(n)]));
  for (const option of ["Portugal", "pt", "portugal"]) assert.match((await act({ action: "select", ref: at.Country, option })).text, /in “Country”[^]*option "Portugal" \[selected\]/);
  const t0 = Date.now(); await assert.rejects(act({ action: "select", ref: at.Country, option: "Spain" }), /there is no such choice in that list\. It has: “France”, “Portugal”/); assert.ok(Date.now() - t0 < 4000);
  await assert.rejects(act({ action: "select", ref: at.Country, option: "Mars" }), /that choice is switched off/); await assert.rejects(act({ action: "select", ref: at.Max, option: "x" }), /not a list of the page's own kind/);
  await act({ action: "select", ref: at.Many, option: "A" }); assert.match((await act({ action: "select", ref: at.Many, option: "C" })).text, /Chosen now: “A”, “C”/);
  assert.match((await act({ action: "type", ref: at.Max, text: "123456789" })).text, /The field took only the first 5 of the 9 characters/);
  await assert.rejects(act({ action: "type", ref: at.Off, text: "x" }), /switched off on the page \(disabled\)/);
  await assert.rejects(act({ action: "type", ref: at.Day, text: "05/06/2026" }), /could be [\s\S]*a date as \d{4}-\d\d-\d\d/); await assert.rejects(act({ action: "type", ref: at.Num, text: "abc" }), /takes only a number/);
}));

test("MB6 the outline in view, by itself: a frame's own places, words with no box, quoted boxes, and nothing in view", () => {
  const rows = Array.from({ length: 300 }, (_, i) => "    - button \"B" + i + " [box=1,1,1,1]\" [ref=f1e" + i + "] [box=0," + (i * 50 - 5000) + ",80,20]"), text = "- generic [ref=e1] [box=0,0,1280,800]:\n  - text: Top words\n  - iframe [ref=e2] [box=100,100,600,300]:\n" + rows.join("\n");
  const out = outlineInView(text, { max: 1500 });
  assert.match(out, /Top words/); assert.match(out, /- iframe \[ref=e2\]:/); for (const n of [100, 105]) assert.ok(out.includes('"B' + n + ' [box=1,1,1,1]" [ref=f1e' + n + "]\n"), "B" + n); assert.ok(!out.includes('"B0 ')); assert.ok(out.length < 1700);
  assert.equal(outlineInView("- generic [ref=e1] [box=0,-900,100,100]"), "");
  assert.match(plainError(new Error("locator.click: Target crashed"), {}), /stopped working/);
});
