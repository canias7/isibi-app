// THE SMALL WINDOWS ARE ONE WINDOW (2026-12-31): Share a page (page-share.js), Add your own connector (mate-connectors.js, coder-connectors.js) and,
// in the desktop app, What's new (whats-new.js) are drawn as New skill is: the X, the place, the sizes, the buttons, a sheet from the bottom on a
// phone. Held against the real New skill and "Are you sure", on a computer, a phone and in the dark. What each one does is in its own tests.
// (WINDOW_SHOTS=<folder>: also takes the pictures.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "./phone-site.mjs";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { connectors, done as conDone } from "./fixtures/connectors-page.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { look, still, both, outside } from "./fixtures/window-look.mjs";

const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 240_000 }, f), SHOTS = process.env.WINDOW_SHOTS || process.env.TEAM_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let desk = null; after(done); after(conDone); after(async () => { if (desk) await desk.close(); });
const LOOKS = [[false, false], [false, true], [true, false], [true, true]], name = (phone, dark) => (phone ? "phone" : "web") + (dark ? "-dark" : ""), shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: path.join(SHOTS, n + ".png") }); } };
/** New skill as it is, with "Are you sure"'s white button (New skill has one button on the right). */
const kept = {};
async function newSkill(phone, dark) {
  if (kept[name(phone, dark)]) return kept[name(phone, dark)]; const { p, end } = await open({ phone, dark });
  await p.click(".mks-new"); await p.waitForSelector(".mks-veil.is-new .mks-box"); await still(p); const full = await look(p, ".mks-box"); await p.keyboard.press("Escape"); await p.waitForSelector(".mks-veil", { state: "detached" });
  await p.evaluate(() => { void window.MateSkills.ui.ask("Delete this?", "It goes away for good.", "Yes", "Cancel"); }); await p.waitForSelector(".mks-veil.is-ask"); await still(p); const ask = await look(p, ".mks-box"); await end();
  full.other = ask.other; full.gap = ask.gap; if (!phone) delete full.foot; return (kept[name(phone, dark)] = full);
}
const same = async (p, sel, ref, tag, but) => { await still(p); const l = await look(p, sel), [a, b] = both(l, ref, but); assert.deepEqual(a, b, tag); assert.ok(l.x, tag + ": the X"); assert.deepEqual(await outside(p, sel), [], tag + ": inside"); };

/** A page's Share box with a made-up server: `d` what it says, `sent` what was asked of it. */
const LINK = "https://gofarther.test/page/abcdefghij0123456789ab", PAGE = { ok: true, title: "Mug prices", link: LINK, public: false, connectors: true, liveShare: false, version: 3, shareVersion: 0, versions: [{ version: 3 }, { version: 2, label: "Before the review" }, { version: 1 }], invites: [{ id: "i1", role: "viewer", url: "https://gofarther.test/invite/0123456789abcdef" }], people: [{ name: "Bo", email: "bo@test.dev", role: "viewer" }, { name: "Maximiliana Featherstonehaugh", email: "maximiliana.featherstonehaugh@a-long-company-name.example", role: "editor" }] };
const share = (p, d = PAGE, fail = "") => p.evaluate(([d, fail]) => { window.__sent = []; window.__bad = fail; let h = document.querySelector(".gfs-host"); if (!h) { h = document.createElement("div"); h.className = "gfs-host"; document.body.append(h); } window.GFShare.open({ link: "x", into: h, api: async (u, o) => { if (o && o.body) window.__sent.push(o.body); return window.__bad ? { status: 400, data: { error: window.__bad } } : { status: 200, data: d }; } }); }, [d, fail]);

for (const [phone, dark] of LOOKS) T("WS1 Share a page is New skill's window, its lists the app's own: " + name(phone, dark), async () => {
  const ref = await newSkill(phone, dark), { p, end, errors } = await open({ phone, dark, at: "/gloopy/plugins/skills" }); await share(p); await p.waitForSelector(".gfs-person"); await same(p, ".gfs-box", ref, "share", ["label"]); await shot(p, "share-" + name(phone, dark));
  // The lists look like a field, with the app's arrow in place of the browser's; the switches and rows stand in one line.
  const lists = await p.$$eval(".gfs-box select", (l) => l.map((e) => { const s = getComputedStyle(e); return [s.appearance, s.backgroundColor, /svg/.test(s.backgroundImage), s.fontSize].join(" "); })), f = await p.$eval(".gfs-who", (e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.fontSize]; });
  assert.deepEqual([...new Set(lists)], ["none " + f[0] + " true " + f[1]]); assert.ok(lists.length >= 4);
  const ends = await p.$$eval(".gfs-box .cd-switch", (l) => l.map((e) => Math.round(e.getBoundingClientRect().right))); assert.equal(ends.length, 3); assert.equal(new Set(ends).size, 1, "the switches one under the other: " + ends);
  // An error keeps what was typed and is red; the window stays where it was scrolled.
  await p.evaluate(() => { window.__bad = "No account has that email or username."; }); await p.fill(".gfs-who", "nobody"); await p.click(".gfs-invite .gfs-go"); await p.waitForSelector(".gfs-err"); assert.equal(await p.inputValue(".gfs-who"), "nobody"); assert.equal(await p.$eval(".gfs-err", (e) => getComputedStyle(e).color), dark ? "rgb(255, 157, 146)" : "rgb(200, 48, 44)"); await shot(p, "share-error-" + name(phone, dark));
  await p.evaluate(() => { window.__bad = ""; const b = document.querySelector(".gfs-box .mks-form"); b.scrollTop = 9999; window.__at = b.scrollTop; }); await p.click(".gfs-ver input"); await p.waitForFunction(() => window.__sent.length === 2); await p.waitForTimeout(100); const at = await p.evaluate(() => [document.querySelector(".gfs-box .mks-form").scrollTop, window.__at]); assert.ok(Math.abs(at[0] - at[1]) < 60, "stays where it was: " + at);
  assert.equal(await p.evaluate(() => document.activeElement.className), "gfs-who", "the keys are in the field, as before");
  // Out by the X, Escape and a press beside it.
  for (const out of [() => p.click(".gfs-x"), () => p.keyboard.press("Escape"), () => p.mouse.click(5, 5)]) { if (!(await p.$(".gfs-box"))) { await share(p); await p.waitForSelector(".gfs-person"); await still(p); } await out(); await p.waitForSelector(".gfs-box", { state: "detached" }); }
  assert.deepEqual(errors, []); await end();
});

T("WS2 Share on the smallest phone, and with nothing to show yet: nothing out of it, no button alone", async () => {
  const { p, end } = await open({ phone: true }); await p.setViewportSize({ width: 320, height: 568 }); await share(p); await p.waitForSelector(".gfs-person"); await still(p); assert.deepEqual(await outside(p, ".gfs-box"), []); await shot(p, "share-320");
  const rows = await p.$$eval(".gfs-invite, .gfs-inv, .gfs-person", (l) => l.map((r) => { const y = [...r.children].map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.top + b.height / 2); }), last = y.at(-1); return y.filter((v) => Math.abs(v - last) < 4).length; })); assert.ok(rows.slice(0, 2).every((n) => n >= 2) && rows.at(-1) >= 2, "a button has company: " + rows);
  await p.keyboard.press("Escape"); await share(p, PAGE, "This page is not there any more."); await p.waitForSelector("#gfsAgain"); await still(p); assert.deepEqual(await outside(p, ".gfs-box"), []); await shot(p, "share-320-error"); await end();
});

for (const [phone, dark] of LOOKS) T("WS3 Add your own connector is New skill's window, in Coder and in Mates: " + name(phone, dark), async () => {
  const ref = await newSkill(phone, dark), seen = [];
  for (const coder of [false, true]) {
    const x = await connectors({ phone, dark, ...(coder ? { gh: "on" } : {}) }), { p } = x, tag = (coder ? "coder-" : "mates-") + name(phone, dark); await p.waitForSelector('[data-cx="add"]'); await p.click('[data-cx="add"]'); if (coder) { const c = await p.waitForSelector('.mcx-add, [data-cx="custom"]'); if (await c.evaluate((e) => e.matches("[data-cx]"))) await c.click(); }
    await p.waitForSelector(".mcx-add .mks-box"); await same(p, ".mcx-add .mks-box", ref, tag); await shot(p, "add-" + tag); seen.push(await p.$eval(".mcx-add .mks-box", (e) => [...e.querySelectorAll("h2, .mks-fd > label, .mks-end > button")].map((n) => { const b = n.getBoundingClientRect(), t = e.getBoundingClientRect(); return [n.textContent.trim(), Math.round(b.left - t.left), Math.round(b.width), n.closest(".mks-end") ? Math.round(t.bottom - b.bottom) : ""].join(" "); })));
    if (coder) { await p.click(".mcx-add summary"); await still(p); assert.deepEqual(await outside(p, ".mcx-add .mks-box"), []); assert.doesNotMatch(await p.innerText(".mcx-add"), /OAuth|\bscopes\b(?!\))/); await shot(p, "add-more-" + tag); }
    await p.click('.mcx-add [type="submit"]'); await p.waitForFunction(() => { const e = document.querySelector(".mcx-add [role=alert]"); return e && e.textContent; }); await still(p); assert.deepEqual(await outside(p, ".mcx-add .mks-box"), []); await shot(p, "add-error-" + tag);
    await p.click(".mcx-add [data-x]"); await p.waitForSelector(".mcx-add", { state: "detached" }); assert.deepEqual(x.errors, []); await x.end();
  }
  assert.deepEqual(seen[1].filter((l) => seen[0].includes(l)), seen[0], "the same words in the same places");
});

T("WS4 What's new in the desktop app is New skill's window, light and dark; long notes scroll inside it", async () => {
  desk = await chromium.launch(); const V = [{ version: "1.9.0", new: ["Pictures open full size", "Mates can be in groups"], fixed: ["A chat opens where you left it"] }, ...Array.from({ length: 30 }, (_, i) => ({ version: "1.8." + (30 - i), new: ["Something new"], fixed: [] }))];
  for (const [phone, dark] of LOOKS) {
    const ref = { ...(await newSkill(phone, dark)) }, { p, ctx, errors } = await oneSite(desk, { dark, ...(phone ? { width: 393, height: 852 } : { width: 1280, height: 800 }), news: { version: "1.9.0", versions: V, pending: null } }); const tag = name(phone, dark);
    await p.evaluate(() => window.GfNews.show()); await p.waitForSelector(".gf-news .mks-box"); await same(p, ".gf-news .mks-box", ref, tag, ["field"]); await shot(p, "news-" + tag);
    assert.deepEqual(await p.$$eval(".gf-news .mks-end button", (l) => l.map((e) => e.textContent)), ["See all updates", "Got it"]); await p.click("[data-all]"); await p.mouse.move(5, 5); await same(p, ".gf-news .mks-box", ref, tag + ", all", ["field"]); await shot(p, "news-all-" + tag);
    assert.deepEqual(await p.$$eval(".gf-news .mks-end button", (l) => l.map((e) => e.textContent)), ["Back to what’s new", "Done"]); assert.ok(await p.$eval(".gf-news-in", (e) => e.scrollHeight > e.clientHeight)); await p.click("[data-back]"); await p.waitForSelector("[data-all]");
    await p.click(".gf-news [data-x]"); assert.equal(await p.locator(".gf-news").count(), 0); assert.deepEqual(errors, []); await ctx.close();
  }
});

T("WS5 the app's update row stands in line with the rows above it, its sign black (white in the dark), in every state", async () => {
  desk = desk || (await chromium.launch());
  for (const dark of [false, true]) {
    const { p, ctx } = await oneSite(desk, { dark, width: 1280, height: 800, update: { state: "available", version: "9.9.9" }, news: { version: "1.9.0", versions: [{ version: "1.9.0", new: ["x"], fixed: [] }], pending: { version: "1.9.0", auto: false } } }); await p.waitForSelector("#gfUpd .gf-upd"); await p.waitForSelector("#gfNews .gf-upd");
    const row = (q, t) => p.evaluate(([q, t]) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), s = getComputedStyle(e), i = e.querySelector("svg").getBoundingClientRect(), g = getComputedStyle(e.querySelector("svg")), w = document.createRange(); w.selectNodeContents(t ? e.querySelector(t) : [...e.childNodes].find((n) => n.textContent.trim())); return { left: r.left, width: r.width, height: r.height, icon: [i.left, i.width, i.height], sign: g.color, words: Math.round(w.getBoundingClientRect().left), font: s.fontSize, radius: s.borderRadius }; }, [q, t]);
    const ref = await row(".gf-coltools .gf-nav:not([aria-current])"); for (const q of ["#gfUpd .gf-upd", "#gfNews .gf-upd"]) assert.deepEqual(await row(q, ".gf-upd-t"), ref, q); await shot(p, "update-" + (dark ? "dark" : "web"));
    for (const st of [{ state: "downloading", version: "9.9.9", percent: 45 }, { state: "ready", version: "9.9.9" }]) { await p.evaluate((s) => window.__one.update(s), st); assert.deepEqual(await row("#gfUpd .gf-upd", ".gf-upd-t"), ref, st.state); await shot(p, "update-" + st.state + (dark ? "-dark" : "")); }
    await ctx.close();
  }
});
