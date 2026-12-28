// WHAT THE THIRD LIVE ROUND FOUND (2026-12-28): accounts, sign-ins, passwords, reviews, deleting. No network, no model.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { inTheirWords } from "../container/gloopy-schedule.mjs";
import { testText, logRun } from "../src/gloopy-schedules.mjs";
import { makeGloopyBrowser } from "../container/gloopy-local.mjs";
import { GLOOPY_SYSTEM, HERE_HELPER_BROWSER_TOOL, HELPER_BROWSER_TOOL } from "../container/gloopy-agent.mjs";
import { checkMessages, stepWords } from "../container/gloopy-check.mjs";
import { siteCard } from "../container/mate-cards.mjs";
import { turn, call, say } from "./fixtures/mate-cards.mjs";
import { askedWords } from "../container/gloopy-shop.mjs";
import { mateServer } from "./fixtures/mate-server.mjs";
import * as V from "../src/gloopy-vault.mjs";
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

test("Show password works at once, while the Mate is still finishing its turn", async () => {
  const s = await mateServer(); s.env.CODER_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
  await V.saveLogin(s.env, s.env.CODER_BUCKET, "u1", { site: "b.example", username: "ana", password: "made-one", made: true }); const [l] = await V.readLogins(s.env, s.env.CODER_BUCKET, "u1");
  const card = { type: "password", id: "pw2", site: "b.example", username: "ana", login: l.id }, was = s.deps.container; s.deps.container = () => ({ fetch: async (r) => (new URL(r.url).pathname === "/state" ? Response.json({ running: true, events: [card] }) : was().fetch(r)) });
  assert.equal((await s.go(s.P + "password", { id: "pw2" })).status, 404, "no turn runs: only what the chat kept"); s.m.set("coder/u1/gloopy-main/meta.json", JSON.stringify({ ...s.meta(), status: "running" }));
  assert.deepEqual((await s.go(s.P + "password", { id: "pw2" })).d, { ok: true, password: "made-one" }); assert.equal((await s.go(s.P + "password", { id: "pw9" })).status, 404);
});

test("a recovery email and two-step sign-in read as a setting on their card, not as a button's name", () => {
  const about = { element: { tag: "button", name: "Save recovery email" }, fields: [{ label: "Recovery email", kind: "email", value: "b@x.example", was: "a@x.example" }] };
  assert.deepEqual(siteCard("security", { about, site: "r.example" }), { kind: "account", title: "Change this setting?", at: "r.example", lines: ["Recovery email: from a@x.example to b@x.example.", "This changes how you sign in."], no: "Don’t change it", yes: "Allow" });
  assert.deepEqual(siteCard("security", { about: { element: { tag: "button", name: "Turn on two-step sign-in" }, fields: [] }, site: "r.example" }).lines, ["The button “Turn on two-step sign-in”.", "This changes how you sign in."]);
  assert.deepEqual(siteCard("security", { about: { element: { tag: "button", name: "Save" }, fields: [{ label: "Recovery email", kind: "email", value: "b@x.example" }] }, site: "r.example" }).lines[0], "Recovery email: b@x.example.");
  assert.equal(siteCard("security", { about: { element: { tag: "button", name: "Save", passwords: [1] }, fields: [] }, site: "r.example" }), null, "a password has its own card");
});

test("the check is told what a form changes: a box unticked too", () => {
  const about = { url: "https://r.example/account", title: "Account", sends: true, element: { tag: "button", name: "Save changes", form: true }, fields: [{ label: "City", kind: "text", value: "Newport", was: "Testville" }, { label: "Offers", kind: "checkbox", value: "chosen" }, { label: "Weekly email", kind: "checkbox", value: "", was: "On" }] };
  const [, u] = checkMessages({ step: "Click the button “Save changes”", about, convo: [{ role: "user", content: "Turn off the weekly email" }], rules: [] });
  assert.match(u.content, /WHAT IT CHANGES .*\n<<<CHANGES\nCity: Testville → Newport\nWeekly email: on → off\nCHANGES>>>/);
});

test("a Mate is told never to delete or change the closest match instead of what was named", () => { assert.match(GLOOPY_SYSTEM, /named to delete, cancel, change or send isn't there, never take the closest one instead: say what is there and ask which one/); });

test("the file card names a file of the Mate's folder by its name, and says new or replaced; one elsewhere keeps its whole path", async () => {
  const deps = { root: "/work/robin", here: () => "/work/robin", where: (p) => resolve("/work/robin", p) }, permissions = { t_write: "ask", t_edit: "ask" };
  const card = async (name, args, files = {}) => (await turn([say("", [call(name, args)]), say("No.")], { deps, permissions, files })).card, w = (path, files) => card("write", { path, content: "x" }, files);
  let c = await w("/work/robin/list.txt"); assert.deepEqual([c.at, c.lines], ["list.txt", ["A new file in your Mate’s folder."]]);
  c = await w("/work/robin/list.txt", { "/work/robin/list.txt": 5 }); assert.deepEqual([c.at, c.lines], ["list.txt", ["It replaces the file that is there now."]]);
  c = await w("/etc/hosts2"); assert.deepEqual([c.at, c.lines], ["/etc/hosts2", undefined]);
  c = await card("edit", { path: "/work/robin/list.txt", old_string: "Bring towels.", new_string: "Bring hats." }); assert.deepEqual([c.at, c.lines], ["list.txt", ["Changes “towels.” to “hats.”."]]);
});

test("the chat list's line for a turn that ended on a card is said to the person", () => {
  assert.equal(askedWords("asked the owner to take over: Fill in the form."), "Asked you to take over: Fill in the form."); assert.equal(askedWords("asked the owner's OK to: Post it"), "Asked your OK to: Post it"); assert.equal(askedWords("The owner of the flat wrote."), "The owner of the flat wrote.");
});
