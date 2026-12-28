// WHAT THE THIRD LIVE ROUND FOUND (2026-12-28): accounts, sign-ins, passwords, reviews, deleting. No network, no model.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { inTheirWords } from "../container/gloopy-schedule.mjs";
import { testText, logRun } from "../src/gloopy-schedules.mjs";
import { makeGloopyBrowser } from "../container/gloopy-local.mjs";
import { HERE_HELPER_BROWSER_TOOL, HELPER_BROWSER_TOOL } from "../container/gloopy-agent.mjs";
import { checkMessages, stepWords } from "../container/gloopy-check.mjs";
import { open, done } from "./fixtures/mate-more-open.mjs";
after(done);

test("a task a Mate writes is kept in the person's own words, and the owner of something else stays", () => {
  assert.equal(inTheirWords("Tell the owner the blue jacket in M is back, with the link"), "Tell me the blue jacket in M is back, with the link");
  assert.equal(inTheirWords("Check the owner's mail. If the owner has a bill due, notify the owner."), "Check my mail. If I have a bill due, notify me.");
  assert.equal(inTheirWords("Write to the owner of the flat when the owner asked for it"), "Write to the owner of the flat when I asked for it");
  assert.equal(inTheirWords("Read the news and tell me."), "Read the news and tell me.");
});

test("a routine started with a page's button says so, not that it is a test run", () => {
  const s = { id: "sabcdef1", name: "Morning news", task: "Read the news.", tz: "UTC", every: "day", time: "09:00" }, at = Date.UTC(2026, 11, 28, 9);
  assert.match(testText(s, at, true), /^\(“Morning news”, .*: the owner started it now with a button on your page\./); assert.doesNotMatch(testText(s, at, true), /test/i); assert.match(testText(s, at), /^\(Test run of/);
  const d = {}; logRun(d, s, "test", "", at, true); logRun(d, s, "test", "", at); assert.deepEqual(d.log.map((x) => x.page), [true, undefined]);
});

test("on the person's own computer a screenshot is not said to be saved as a file", async () => {
  const b = makeGloopyBrowser(async () => ({ text: "Did: Took a screenshot\nPage: X\nAddress: https://x.example/\n\n- heading", shot: "", thumb: "" }));
  assert.match((await b.act({ action: "screenshot" })).text, /^Did: Took a screenshot\nThe picture shows in the chat\. It is not saved as a file/);
  assert.match(HELPER_BROWSER_TOOL.function.description, /saves a picture in your folder/); assert.doesNotMatch(HERE_HELPER_BROWSER_TOOL.function.description, /saves a picture/);
});

test("Storage's search also looks through the files on this computer", async () => {
  const x = await open(), { p } = x;
  try {
    await p.evaluate(() => { const esc = (t) => String(t).replace(/</g, "&lt;"), H = window.makeGloopyHere({ S: { projects: [] }, LT: new Map(), ENDING: new Set(), GH: { on: true, label: "Mate" }, call: async () => ({}), esc, LOCAL: { gloopyFiles: async () => ({ ok: true, files: [{ file: "trips/Miami list.md", size: 900, at: 1 }, { file: "budget.csv", size: 900, at: 2 }] }) } });
      window.MateMore.storage({ call: async () => ({ status: 200, data: { items: [], space: null } }), page() {}, cloud: () => false, local: () => ({ files: H.files }), chat() {}, mate: () => null }); });
    await p.waitForSelector(".mm-here .gls-list li"); const seen = () => p.$$eval(".mm-here .gls-list li", (l) => l.filter((e) => e.getClientRects().length).map((e) => e.querySelector("b").textContent));
    assert.deepEqual(await seen(), ["Miami list.md", "budget.csv"]); await p.fill('.mm-bar input[type="search"]', "miami"); await p.waitForTimeout(60); assert.deepEqual(await seen(), ["Miami list.md"]);
    await p.fill('.mm-bar input[type="search"]', "zebra"); await p.waitForTimeout(60); assert.deepEqual(await seen(), []); assert.equal(await p.locator("[data-nofind]").innerText(), "Nothing found on this computer.");
    await p.fill('.mm-bar input[type="search"]', ""); await p.waitForTimeout(60); assert.equal((await seen()).length, 2); assert.equal(await p.locator("[data-nofind]").isVisible(), false);
  } finally { await x.close?.(); }
});

test("a tick in a form that is sent later is not asked about by itself: the check is told so, with the form's own words", () => {
  const about = { url: "https://ridge.example/signup", title: "Create an account", sends: false, element: { tag: "input", type: "checkbox", name: "I accept the terms", form: true, formAction: "https://ridge.example/signup" }, fields: [] };
  const [sys, user] = checkMessages({ step: stepWords({ action: "click", ref: "e9" }, about), about, convo: [{ role: "user", content: "Make me an account." }], rules: [] });
  assert.match(sys.content, /Ticking a box .* does nothing yet: kind "none", "allow"/); assert.match(user.content, /Click the checkbox “I accept the terms” \(in a form that sends to https:\/\/ridge\.example\/signup when it is submitted\)/);
});
