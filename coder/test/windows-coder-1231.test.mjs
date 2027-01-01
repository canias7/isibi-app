// THE LAST WINDOWS THAT WERE THEIR OWN (2026-12-31): a question you answered, Background, a page in its window, a picture full size, Add from GitHub,
// Import logins, Add local connector and a page that asks for the camera are drawn as New skill's window (or as "Are you sure"), the same in Coder and
// with a Mate, on a computer, a phone and in the dark, and at 320 px; what each one does is in its own tests. The buttons of the pages are round, and a
// "yes" is red only where something is gone for good. No network, no model.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "./phone-site.mjs";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { cloudChat, machine, job } from "./fixtures/bg-page.mjs";
import { fromGithub, done as ghDone } from "./fixtures/from-github-page.mjs";
import { LOOKS, named, newSkill, same, look, still, both, outside } from "./fixtures/window-look.mjs";

const TT = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 240_000 }, f), PUB = new URL("../public/", import.meta.url), src = (f) => readFileSync(new URL(f, PUB), "utf8");
let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] })); after(async () => { if (B) await B.close(); }); after(done); after(ghDone);
const siteOf = (phone, dark, small) => ({ ...(phone ? (small ? { width: 320, height: 568 } : { width: 393, height: 852 }) : { width: 1280, height: 860, touch: false, ua: undefined }), dark }), WHO = ["coder", "mate"], SMALL = [true, false, true];
const u = (text, at) => ({ type: "user", text, at }), end = (text, at) => ({ type: "done", text, at });
/** The colours and sizes of some parts, and where they stand in the window. */
const parts = (p, box, l) => p.evaluate(([box, l]) => { const b = document.querySelector(box), o = b.getBoundingClientRect(); return Object.fromEntries(Object.entries(l).map(([n, q]) => { const e = b.querySelector(q); if (!e) return [n, null]; const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [n, { bg: s.backgroundColor, color: s.color, round: s.borderTopLeftRadius, font: s.fontSize + " " + s.fontWeight, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(o.right - r.right), left: Math.round(r.left - o.left) }]; })); }, [box, l]);
/** New skill's own parts, drawn in the page that is open. */
const refParts = async (p) => { await p.evaluate(() => { window.__ref = window.MateSkills.ui.layer("is-new zz-ref", "Reference", window.MateSkills.ui.head("Reference") + '<div class="mks-form"><p>Words</p></div><div class="mks-end"><button type="button" class="mks-b" data-n>No</button><button type="button" class="mks-b is-k" data-y>Yes</button></div>', {}); }); await still(p); const r = await parts(p, ".zz-ref .mks-box", { title: "h2", x: ".mks-r", no: "[data-n]", yes: "[data-y]" }), g = await p.$eval(".zz-ref .mks-box", (e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderTopLeftRadius, getComputedStyle(e.parentNode).backgroundColor]; }); await p.evaluate(() => window.__ref.close()); await p.waitForSelector(".zz-ref", { state: "detached" }); return { ...r, ground: g }; };
const btn = (x) => x && [x.bg, x.color, x.round, x.h];

const Q = [{ header: "Payment", text: "How should people pay?", options: [{ label: "By card", description: "The card service takes the payment" }, { label: "By invoice", description: "You send a bill" }] }];
for (const [phone, dark, small] of [...LOOKS, SMALL]) TT("WC1 a question you answered opens in New skill's window, the same in Coder and with a Mate: " + named(phone, dark) + (small ? ", 320" : ""), async () => {
  const ref = await newSkill(open, phone, dark), seen = [];
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [u("Add a buy button", T - 9e3), { type: "question", at: T - 5e3, questions: Q, ...(who === "coder" ? { pid: "p1" } : {}) }, ...(who === "coder" ? [{ type: "permanswer", pid: "p1", choice: "answers", picks: [{ options: [0] }], at: T - 4e3 }] : [u("By card", T - 4e3)]), end("Good.", T - 3e3)], { site: siteOf(phone, dark, small) }), { p } = c;
    await p.click(c.A + "[data-qline-show]"); await p.waitForSelector(".cd-qpop-box"); await still(p);
    const l = await look(p, ".cd-qpop-box").catch(() => null), box = l || await p.$eval(".cd-qpop-box", (e) => { const s = getComputedStyle(e), h = getComputedStyle(e.querySelector("h2")), x = e.querySelector(".mks-r[data-x]").getBoundingClientRect(), r = e.getBoundingClientRect(); return { box: [r.width, s.padding, s.borderRadius, s.backgroundColor, s.boxShadow, s.color, s.fontSize, getComputedStyle(e.parentNode).backgroundColor].join(" "), title: [h.fontSize, h.fontWeight, h.letterSpacing, h.wordSpacing, h.lineHeight, h.color].join(" "), x: [x.width, x.height, r.right - x.right, Math.round(x.top - r.top)].join(" ") }; });
    const [a, b] = both(box, { ...ref, ask: undefined }, small ? ["box"] : []); assert.deepEqual({ box: a.box, title: a.title, x: a.x }, { box: b.box, title: b.title, x: b.x }, who); assert.deepEqual(await outside(p, ".cd-qpop-box"), []); seen.push((await p.innerText(".cd-qpop-box")).replace(/\n✓ Answered$/, "")); // (Coder's own quiet line under it stays.)
    await p.click(".cd-qpop [data-x]"); await p.waitForSelector(".cd-qpop", { state: "detached" }); await p.click(c.A + "[data-qline-show]"); await p.waitForSelector(".cd-qpop"); await p.keyboard.press("Escape"); await p.waitForSelector(".cd-qpop", { state: "detached" }); await c.end();
  }
  assert.equal(seen[0], seen[1]); assert.match(seen[0], /How should people pay\?[\s\S]*By card[\s\S]*By invoice/);
});

for (const [phone, dark] of LOOKS) TT("WC2 Background: its name at the left, New skill's X at the right, plain words, nothing blue, the same with a Mate: " + named(phone, dark), async () => {
  const seen = [];
  for (const mate of [false, true]) {
    const x = await cloudChat(await browser(), machine({ background: [job("job1", "npm run dev"), job("job2", "Watch the log", { monitor: true, command: "tail -f log" })] }), { mate, dark, ...(phone ? { width: 393, height: 852 } : { width: 1280, height: 860 }) }), { p } = x, W = x.A + ".cd-bgp";
    await x.until(async () => /2 running/.test((await x.link()) || "")); const R = await refParts(p); await x.openBg(); await still(p); await p.mouse.move(2, 2);
    const g = await parts(p, W, { title: ".cd-bgp-title", x: ".cd-bgp-top .mks-r[data-bg-close]" });
    assert.deepEqual([g.title.font, g.title.color, btn(g.x), g.x.w], [R.title.font, R.title.color, btn(R.x), R.x.w]); assert.ok(g.title.left < 40 && g.x.right < 40, "the name at the left, the X at the right: " + JSON.stringify(g)); assert.equal(await p.$eval(W, (e) => getComputedStyle(e).backgroundColor), R.ground[0]);
    const kinds = await p.$$eval(W + " [data-bg-kind]", (l) => l.map((e) => (e.getAttribute("aria-label") || e.textContent).replace(/[\d,].*/, "").trim())); const words = await p.innerText(W); assert.doesNotMatch(kinds.join(" ") + words, /Monitor|Workflow|Shell/); seen.push(kinds);
    const blue = await p.$$eval(W + ", " + W + " *", (l) => l.filter((e) => e.getClientRects().length).flatMap((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.borderTopWidth === "0px" ? "" : s.borderTopColor]; }).filter((c) => { const m = /^rgb\((\d+), (\d+), (\d+)\)/.exec(c || ""); return m && +m[3] > +m[1] + 40 && +m[3] > +m[2] + 10; })); assert.deepEqual(blue, [], "nothing blue");
    const r = await p.$eval(W, (e) => { const b = e.getBoundingClientRect(); return [b.left >= 0, b.right <= innerWidth, b.top >= 0, b.bottom <= innerHeight + 1]; }); assert.deepEqual(r, [true, true, true, true]);
    await p.click(W + " [data-bg-close]"); await p.waitForSelector(W, { state: "detached" }); await x.end();
  }
  assert.deepEqual(seen[1], seen[0]); assert.ok(["Helpers", "Helper teams", "Commands", "Watching", "Connectors"].every((w) => seen[0].some((k) => k.startsWith(w))), seen[0].join("|"));
});

const PIC = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#c84"/></svg>').toString("base64"), LINK = "https://gofarther.dev/page/ABCDEFGHIJ0123456789ab";
for (const [phone, dark, small] of [...LOOKS, SMALL]) TT("WC3 a page in its window: New skill's ground, corners and round buttons, from the bottom on a phone, the same with a Mate: " + named(phone, dark) + (small ? ", 320" : ""), async () => {
  const seen = [];
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [u("Make me a page", T - 9e3), { type: "page", id: "pg1", title: "Mug prices", artifact: true, version: 1, pageLink: LINK, at: T - 8e3 }, end("Here it is.", T - 7e3)], { site: siteOf(phone, dark, small) }), { p } = c, R = await refParts(p);
    await p.waitForSelector(c.A + ".cd-pagecard [data-page-win]", { state: "attached" }); await p.evaluate((q) => document.querySelector(q).click(), c.A + ".cd-pagecard [data-page-win]"); await p.waitForSelector(".cd-pwin"); await still(p); await p.mouse.move(2, 2);
    const g = await parts(p, ".cd-pwin", { title: ".cd-pwin-t", copy: "[data-pwin-copy]", size: "[data-pwin-size]", x: ".cd-pwin-bar .mks-r:last-child" }), k = await p.$eval(".cd-pwin", (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { ground: s.backgroundColor, round: [s.borderTopLeftRadius, s.borderBottomLeftRadius], left: r.left, right: Math.round(innerWidth - r.right), foot: Math.round(innerHeight - r.bottom), top: r.top }; });
    assert.equal(k.ground, R.ground[0]); assert.equal(k.round[0], R.ground[1]); assert.deepEqual([g.x.w, g.x.round, g.x.bg, g.x.color], [R.x.w, R.x.round, R.x.bg, R.x.color]); assert.equal(g.copy.round, R.no.round); assert.equal(g.copy.bg, R.no.bg); if (phone) assert.deepEqual([k.left, k.right, k.foot, k.round[1]], [0, 0, 0, "0px"]); assert.ok(k.top >= 0 && k.left >= 0 && k.right >= 0);
    assert.equal(await p.$$eval(".cd-pwin-bar *", (l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth); }).length), 0); seen.push([g, k]); await p.click(".cd-pwin-bar .mks-r:last-child"); await p.waitForSelector(".cd-pwin", { state: "detached" }); await c.end();
  }
  assert.deepEqual(seen[1], seen[0]);
});

for (const [phone, dark] of LOOKS) TT("WC4 a picture full size is one look in Coder and with a Mate; its name and size, Download and the X are there on a computer: " + named(phone, dark), async () => {
  const seen = [];
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [{ ...u("The button is cut off", T - 9e3), images: 1, thumbs: [PIC] }, end("Fixed.", T - 7e3)], { site: siteOf(phone, dark) }), { p } = c;
    await p.click(c.A + ".cd-thumbs img"); await p.waitForSelector("#phPhoto img"); await still(p); assert.equal(await p.locator("#cdPeek, #cdView").count(), 0, "no second window");
    const g = await p.evaluate(() => { const v = document.querySelector("#phPhoto"), r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); }; return { buttons: [...v.querySelectorAll(".phv-top button")].filter((e) => e.getClientRects().length).map((e) => [e.getAttribute("aria-label"), ...r(e), getComputedStyle(e).borderRadius]), name: v.querySelector(".phv-n").textContent, shown: !!v.querySelector(".phv-n").getClientRects().length, pic: r(v.querySelector(".phv-p:not([aria-hidden]) > img")), ground: getComputedStyle(v.querySelector(".phv-bg")).backgroundColor, focus: v.contains(document.activeElement) }; });
    assert.ok(g.buttons.some((b) => b[0] === "Close") && g.buttons.length >= 2, JSON.stringify(g.buttons)); assert.ok(g.focus); if (!phone) { assert.equal(g.name, "Image · 300×200"); assert.ok(g.shown); assert.deepEqual(g.pic.slice(2), [300, 200], "not blown up"); assert.ok(g.buttons.some((b) => b[0] === "Download")); }
    await p.keyboard.press("Escape"); await p.waitForSelector("#phPhoto", { state: "detached" }); seen.push(g); await c.end();
  }
  assert.deepEqual(seen[1], seen[0]);
});

for (const [phone, dark] of LOOKS) TT("WC5 Add from GitHub is New skill's window at every step; Install is black at the right, Done white: " + named(phone, dark), async () => {
  const ref = await newSkill(open, phone, dark), x = await fromGithub({ phone, dark }), { p } = x, W = ".fg-add .mks-box", ends = () => p.$$eval(W + " .mks-end > :is(button, a)", (l) => l.map((e) => e.textContent.trim()));
  await p.click('[data-fg="add"]'); await p.waitForSelector("#fgLink"); await same(assert, p, W, ref, "the form", ["main"]); assert.deepEqual(await ends(), ["Cancel", "Add"]);
  await p.fill("#fgLink", "acme/three"); await p.click(".fg-w [type=submit]"); await p.waitForSelector('.fg-w [data-w="open"]'); await p.mouse.move(2, 2); await same(assert, p, W, ref, "what was found", ["main", "field"]); assert.deepEqual(await ends(), ["Done"]);
  assert.equal((await look(p, W)).main, ref.other, "Done is the white one"); assert.notEqual((await parts(p, W, { put: '[data-w="put"]' })).put.bg, (await parts(p, W, { done: '[data-w="done"]' })).done.bg);
  await p.click('.fg-w [data-w="open"]'); await p.waitForSelector('.fg-w [data-w="back"]'); await p.mouse.move(2, 2); await same(assert, p, W, ref, "one of them", ["other", "gap", "field"]); assert.deepEqual(await ends(), ["See it on GitHub", "Install"]);
  await p.click('.fg-w .mks-end [data-w="put"]'); await p.waitForSelector(".fg-w .fg-ok"); await still(p); assert.deepEqual(await ends(), ["See it on GitHub", "Done"]); await p.click('.fg-w [data-w="back"]'); await p.waitForSelector('.fg-w [data-w="open"]'); await p.keyboard.press("Escape"); await p.waitForSelector(".fg-add", { state: "detached" }); assert.deepEqual(x.errors, []); await x.end();
});

TT("WC6 Add from GitHub at 320 px: nothing outside it, no button alone on a row", async () => {
  const x = await fromGithub({ phone: true }), { p } = x; await p.setViewportSize({ width: 320, height: 568 }); await p.click('[data-fg="add"]'); await p.waitForSelector("#fgLink"); await still(p); assert.deepEqual(await outside(p, ".fg-add .mks-box"), []);
  await p.fill("#fgLink", "acme/three"); await p.click(".fg-w [type=submit]"); await p.waitForSelector('.fg-w [data-w="open"]'); await still(p); assert.deepEqual(await outside(p, ".fg-add .mks-box"), []); await p.click('.fg-w [data-w="open"]'); await p.waitForSelector('.fg-w [data-w="back"]'); await still(p); assert.deepEqual(await outside(p, ".fg-add .mks-box"), []); await x.end();
});

test("WC7 every button of the pages is round, whatever page it is on", () => {
  const css = src("coder.css") + src("coder-plugins.css") + src("team.css") + src("plans.css"), round = (sel) => { const at = css.split("\n").filter((l) => l.includes(sel + " {") || l.includes(sel + ",")); return at.some((l) => /border-radius: (?:99px|999px|22px|20px|50%)/.test(l)); };
  for (const s of [".cx-btn", ".cd-btn", ".cd-btn-2", ".cd-mem-btn", ".cd-list-btn", ".tm-btn", ".pl-btn", ".skf-btn", ".cpx-btn"]) assert.ok(round(s), s);
});

test("WC8 a yes is red only where something is gone for good", () => {
  const js = src("coder.js"), asks = [...js.matchAll(/askSure\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)"|`([^`]*)`)[\s\S]{0,700}?\)(?=\)|;| \?| &&|\s)/g)].map((m) => m[0]);
  for (const [words, black] of [["Trust this folder?", true], ["Turn on Remote Control?", true], ["Discard", false]]) { const l = asks.filter((a) => a.includes(words)); assert.ok(l.length, "asked: " + words); for (const a of l) assert.equal(/, true\)$/.test(a), black, a.slice(0, 200)); }
});
