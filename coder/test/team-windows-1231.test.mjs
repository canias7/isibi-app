// A TEAM'S SMALL WINDOWS (2026-12-31; public/team.js T.window, team-pages.js): they are the app's one small window. One with fields or things
// to pick is New skill's (the X, the place, the sizes, a sheet from the bottom on a phone); a question is "Are you sure". Measured against
// the real ones, on a computer, a phone and in the dark. What each button does is in team-page and team-seats-page.
//
//   TEAM_SHOTS=<folder> node --test test/team-windows-1231.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { shop, open, shot, skip, done } from "./team-page-kit.mjs";
import { look, still } from "./fixtures/window-look.mjs";

test.after(done);
const LOOKS = [["web", false], ["web", true], ["phone", false], ["phone", true]];
/** Nothing outside the screen or the window; no button alone on a second row. */
const fits = async (p) => assert.deepEqual(await p.evaluate(() => {
  const w = [...document.querySelectorAll(".tm-win")].pop(), r = w.getBoundingClientRect(), out = [...w.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < r.left || b.right > r.right); }).map((e) => e.className), b = [...w.querySelectorAll(".mks-end > button")].map((e) => e.getBoundingClientRect()), rows = new Set(b.map((x) => Math.round(x.top))).size;
  return [out, r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1, rows === 1 || (rows === b.length && new Set(b.map((x) => x.width)).size === 1)];
}), [[], true, true]);

for (const [where, dark] of LOOKS) test("TW1 each window is New skill's or Are you sure's: " + where + (dark ? ", dark" : ""), skip, async () => {
  const s = await shop(), tag = where + (dark ? "-dark" : ""), phone = where === "phone", pages = [], page = async (who, o) => { const x = await open(s.w, who, { where, dark, team: s.t, ...o }); pages.push(x); return x; };
  try {
    await s.spend("mia", 1); const x = await page(s.ana, { at: "/plugins/skills" }), { p, see } = x; await p.click(".mks-new"); await p.waitForSelector(".mks-veil.is-new .mks-box"); await still(p); const full = await look(p, ".mks-box"); await shot(p, "ref-new-skill-" + tag); await p.keyboard.press("Escape");
    await p.waitForSelector(".mks-veil", { state: "detached" }); await p.evaluate(() => { void window.MateSkills.ui.ask("Delete this?", "It goes away for good.", "Yes", "Cancel"); }); await p.waitForSelector(".mks-veil.is-ask"); await still(p); const ask = await look(p, ".mks-box"); await p.click("[data-no]");
    full.other = ask.other; full.gap = ask.gap; delete ask.foot; if (!phone) delete full.foot; // (New skill has one button on the right; how far from the bottom says something only of a sheet)
    /** The window that is open now, named for its picture, against the one it must be. */
    const same = async (y, name, ref, but = []) => { await y.waitForSelector(".tm-win"); await still(y); const l = await look(y, ".tm-win"), a = {}, b = {}; for (const k of Object.keys(ref)) if (!but.includes(k) && l[k]) { a[k] = l[k]; b[k] = ref[k]; } assert.deepEqual(a, b, name); assert.equal(!!l.x, ref === full, name + ": the X"); await fits(y); await shot(y, name + "-" + tag); };
    const shut = async (y, how) => { if (how) await how(); else await y.keyboard.press("Escape"); await y.waitForSelector(".tm-win", { state: "detached" }); };
    await p.evaluate(() => window.gfTeam.show("team-people")); await see("Mia", ".tm-page"); await shot(p, "people-" + tag);
    await p.click('[data-do="invite"]'); await p.fill("#tmInv", "kim@shop.test"); await same(p, "invite", full); await p.click('[data-kind="premium"]'); assert.equal(await p.locator('.tm-win [data-kind="premium"][aria-pressed="true"]').count(), 1); assert.equal(await p.inputValue("#tmInv"), "kim@shop.test"); await shut(p, () => p.click(".tm-win [data-x]"));
    if (!phone) { await p.click('[data-do="seats"]'); await same(p, "seats", full, ["field"]); await p.click("#tmMore_standard"); await see("You pay $25 now", ".tm-win"); await fits(p); await shot(p, "seats-more-" + tag); await shut(p, () => p.mouse.click(5, 5)); }
    await p.evaluate((u) => { void window.gfTeam.pages.ranOut(u); }, s.mia.id); await see("Mia ran out", ".tm-win"); await same(p, "ran-out", full); await shut(p);
    await p.evaluate(() => window.gfTeam.show("team-people")); await see("Mia", ".tm-page"); await p.click('[data-do="menu:' + s.mia.id + '"]'); await p.click('.tm-pop button:has-text("Remove from")'); await see("Remove Mia?", ".tm-win"); await same(p, "remove", ask); await shut(p, () => p.click(".tm-win >> text=Cancel"));
    await p.evaluate(() => window.gfTeam.show("set-team")); await see("Delete team", ".tm-page"); await p.click('[data-do="rename"]'); await see("Edit team", ".tm-win"); await same(p, "edit", full); await shut(p); await p.click('[data-do="hand"]'); await see("Hand the team over?", ".tm-win"); await same(p, "hand", full); await shut(p);
    await p.click('[data-do="delete"]'); await see("Type Sunny Shop to delete it", ".tm-win"); await p.fill("#tmOne", "nope"); await p.click(".tm-win .is-bad"); await p.waitForSelector(".tm-win .tm-err:not([hidden])"); await same(p, "delete", full, ["main"]); await shut(p);
    const m = await page(s.mia); await m.see("Your team’s admin and Premium seats can view your work and messages in this team", ".tm-win"); await same(m.p, "agree", ask, phone ? ["gap", "other"] : ["box"]); await m.p.keyboard.press("Escape"); await m.p.mouse.click(5, 5); assert.equal(await m.p.locator(".tm-win").count(), 1, "only an answer closes it");
    if (phone) assert.equal(await m.p.evaluate(() => new Set([...document.querySelectorAll(".tm-win .mks-end > button")].map((b) => b.getBoundingClientRect().top)).size), 3, "its three buttons under each other");
    await m.p.click("text=I agree"); await m.p.waitForSelector(".tm-win", { state: "detached" }); await m.p.evaluate(() => { void window.gfTeam.more(); }); await m.see("Ask for more", ".tm-win"); await same(m.p, "ask", ask); await m.p.click("text=Ask Ana"); await m.see("Ana has your message", ".tm-win"); await same(m.p, "asked", ask); await shut(m.p, () => m.p.click(".tm-win >> text=OK"));
    await m.p.evaluate(() => { void window.gfTeam.profile(); }); await m.see("Your profile in Sunny Shop", ".tm-win"); await same(m.p, "profile", full); await shut(m.p); await m.p.evaluate(() => window.gfTeam.show("set-team")); await m.p.click('[data-do="leave"]'); await m.see("Leave Sunny Shop?", ".tm-win"); await same(m.p, "leave", ask); await shut(m.p, () => m.p.click(".tm-win >> text=Cancel"));
    await s.ana.post("/team/" + s.t.id + "/remove", { uid: s.mia.id }); await m.p.reload(); await m.see("You’re not in this team any more", ".tm-win"); await same(m.p, "gone", ask); await m.p.keyboard.press("Escape"); assert.equal(await m.p.locator(".tm-win").count(), 1);
    for (const y of pages) assert.deepEqual(y.errors, []);
  } finally { for (const y of pages) await y.ctx.close().catch(() => {}); s.w.end(); }
});

test("TW2 a small phone: the words that don't fit side by side go under each other, a long window scrolls inside itself, and a pull down closes it", skip, async () => {
  const s = await shop(), x = await open(s.w, s.ana, { where: "small", team: s.t, at: "/team/people" }), { p, see } = x;
  try {
    await p.setViewportSize({ width: 320, height: 568 }); await see("Mia", ".tm-page"); await p.click('[data-do="invite"]'); await p.fill("#tmInv", "kim@shop.test, lee@shop.test, max@shop.test"); await see("and invite", ".tm-win"); await still(p); await fits(p); await shot(p, "small-invite");
    const form = await p.evaluate(() => { const f = document.querySelector(".tm-win .mks-form"); f.scrollTop = 20; return [f.scrollHeight > f.clientHeight, f.scrollTop]; }); assert.deepEqual(form, [true, 20]); await p.evaluate(() => document.querySelector('.tm-win [data-kind="premium"]').click()); assert.equal(await p.evaluate(() => document.querySelector(".tm-win .mks-form").scrollTop) > 0, true, "it stays where it was"); await p.click(".tm-win >> text=Cancel"); await p.waitForSelector(".tm-win", { state: "detached" });
    await p.click('[data-do="seats"]'); await p.click("#tmMore_premium"); await see("You pay $125 now", ".tm-win"); await still(p); await fits(p); await shot(p, "small-seats"); await p.keyboard.press("Escape"); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); s.w.end(); }
});
