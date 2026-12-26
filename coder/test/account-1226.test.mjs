// THE ACCOUNT CARD, BUSINESS AND PERSONAL, AND SETTINGS (2026-12-26; public/account.js, PAGE in coder.js, the profile in phone-view.js).
// The real page in a real browser: with plans and teams off (phone-site.mjs' stand-in server) and on (team-page-kit.mjs, the real Worker).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shop, open, browser, done, skip } from "./team-page-kit.mjs";
import { site } from "./phone-site.mjs";

after(done);
const words = (p, sel) => p.locator(sel).allInnerTexts().then((l) => l.map((x) => x.replace(/\s+/g, " ").trim()));
const MONEY = /\$|plan|usage|seat|team|business|upgrade/i;
const at = (p) => p.evaluate(() => location.pathname + " " + ((window.CoderPage.cur || {}).hash || ""));
const settled = (p) => p.waitForFunction(() => window.CoderPage && window.CoderPage.cur && !window.CoderPage.cur.wait);
const planned = (o) => o.p.waitForFunction(() => window.gfPlan && window.gfPlan.on() && window.gfTeam.list && window.gfTeam.list.on);

test("a computer, with plans and teams off: the card has no tabs, no usage and no word about money; the gear is a page", skip, async () => {
  const { page: p, ctx, errors } = await site(await browser(), { width: 1280, height: 800, touch: false });
  const chat = await p.evaluate(() => location.pathname + location.hash);
  await p.click("#gfEmail"); await p.waitForSelector("#acCard");
  const card = await p.innerText("#acCard"); assert.match(card, /Ana Silva[\s\S]*Edit profile/); assert.doesNotMatch(card, MONEY);
  assert.equal(await p.locator("#acCard [role=tab], #acCard .ac-foot").count(), 0);
  await p.keyboard.press("Escape"); assert.equal(await p.locator("#acCard").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.id), "gfEmail");
  await p.click("#gfEmail"); await p.mouse.click(900, 300); assert.equal(await p.locator("#acCard").count(), 0, "a click beside it closes it");
  await p.click(".gf-gear"); await settled(p); assert.equal(await at(p), "/settings/general general");
  assert.deepEqual(await words(p, ".cd-set-item"), ["General", "Help", "Sign out"]);
  const box = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), b = r(".cd-set-body"), m = r(".cd-set-main"); return { page: r(".cd-set-page").width, body: b.width, mid: Math.abs((b.left + b.right) / 2 - (m.left + m.right) / 2) }; });
  assert.equal(box.page, 1280, "the whole window"); assert.equal(box.body, 640); assert.ok(box.mid < 9, "in the middle");
  assert.doesNotMatch(await p.innerText(".cd-set-page"), MONEY);
  await p.click(".cd-set-back"); await p.waitForFunction(() => !window.CoderPage.cur); assert.equal(await p.evaluate(() => location.pathname + location.hash), chat, "back in the chat it was opened from");
  assert.deepEqual(errors, []); await ctx.close();
});

test("General: each row opens its own page, with an arrow back up, and none of today's controls is lost", skip, async () => {
  const { page: p, ctx, errors } = await site(await browser(), { width: 1280, height: 800, touch: false, start: "/settings/general" });
  await settled(p);
  const rows = await words(p, ".ac-row .ac-n"); for (const x of ["Notifications", "Appearance", "Voice", "Coder settings", "Two-step sign-in", "Privacy Policy", "Terms of Service", "Delete account"]) assert.ok(rows.includes(x), x + " in " + rows);
  for (const [key, title, sel] of [["notifications", "Notifications", "#cdNotifyDev"], ["appearance", "Appearance", "input, button"], ["voice", "Voice", "select, input"], ["settings", "Coder settings", "#cdSetHooks"], ["delete-account", "Delete account", "button"]]) {
    await p.click('.ac-row[data-ac="' + key + '"]'); await p.waitForFunction((k) => window.CoderPage.cur.hash === k && !window.CoderPage.cur.wait, key); await p.waitForSelector(".cd-set-body " + sel, { state: "attached" });
    assert.equal(await p.innerText(".cd-set-title"), title); assert.deepEqual(await words(p, ".cd-set-item.on"), ["General"], "its list still says where one is");
    await p.click(".cd-set-up"); await p.waitForSelector('.ac-row[data-ac="' + key + '"]');
  }
  for (const [from, to] of [["/settings/tools", "permissions"], ["/notifications", "notifications"], ["/settings/appearance", "appearance"], ["/settings/two-step", "two-step"], ["/settings/help", "help"]]) {
    await p.goto("https://gofarther.test" + from); await p.waitForFunction((k) => window.CoderPage && window.CoderPage.cur && window.CoderPage.cur.hash === k, to, { timeout: 15000 });
  }
  assert.deepEqual(errors, []); await ctx.close();
});

test("Help: the guide and Report a problem; no Contact support until there is an address for it", skip, async () => {
  assert.match(readFileSync(new URL("../public/account.js", import.meta.url), "utf8"), /const SUPPORT_ADDRESS = '';/);
  const { page: p, ctx } = await site(await browser(), { width: 1280, height: 800, touch: false, start: "/settings/help" });
  await settled(p); assert.deepEqual(await words(p, ".ac-row"), ["Guide", "Report a problem"]);
  assert.equal(await p.getAttribute(".ac-row[data-ac=guide]", "href"), "/docs");
  await p.click('.ac-row[data-ac="report"]'); await p.waitForSelector(".cd-set-body textarea"); assert.equal(await p.innerText(".cd-set-title"), "Report a problem"); await ctx.close();
});

test("a phone, with plans and teams off: the name, the gear, the photo and Edit profile, and nothing else", skip, async () => {
  for (const [width, height] of [[393, 852], [412, 892]]) {
    const { page: p, ctx, errors } = await site(await browser(), { width, height, list: true });
    await p.click("#gfTabYou"); await p.waitForSelector("#phYou .ph-gear");
    assert.equal((await p.innerText("#phYou")).replace(/\s+/g, " ").trim(), "Ana Silva A Edit profile"); assert.equal(await p.locator("#phYou button.ph-name").count(), 0, "the name opens nothing");
    assert.equal(await p.locator("#acUse").count(), 0);
    await p.click(".ph-gear"); await settled(p); assert.equal(await at(p), "/settings set"); assert.deepEqual(await words(p, ".ac-row"), ["General", "Help", "Sign out"]);
    await p.click('.ac-row[data-ac="general"]'); await p.waitForSelector('.ac-row[data-ac="settings"]'); await p.click('.ac-row[data-ac="settings"]'); await p.waitForSelector("#cdSetHooks", { state: "attached" });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await p.click(".cd-set-back"); await p.waitForSelector('.ac-row[data-ac="settings"]'); await p.click(".cd-set-back"); await p.waitForSelector('.ac-row[data-ac="out"]'); await p.click(".cd-set-back"); await p.waitForFunction(() => !window.CoderPage.cur);
    assert.ok(await p.isVisible("#phYou"), "back on the profile"); assert.deepEqual(errors, []); await ctx.close();
  }
});

test("a team's Owner on a computer: seats, Add a seat, the month's use at the bottom, and a long list scrolls over it", skip, async () => {
  const { w, ana, t, spend } = await shop(); await spend("ana", 0.32);
  const o = await open(w, ana, { team: t, height: 800 }), { p } = o; await planned(o);
  assert.equal((await p.innerText("#tmMe")).trim(), "Sunny Shop", "only the team's name under the person's"); assert.equal(await p.locator("#gfTeamNav, #tmSide").count(), 0, "no Team in the sidebar");
  await p.click("#gfEmail"); await o.see("Add a seat", "#acCard"); await o.see("Mia", "#acCard");
  assert.deepEqual(await words(p, "#acCard [role=tab]"), ["Business", "Personal"]); const rows = await words(p, "#acCard .ac-who"); assert.equal(rows.length, 5); assert.match(rows[0], /Ana Premium \(Admin\)/); assert.equal(rows.filter((x) => /Standard$/.test(x)).length, 2);
  assert.equal(await p.locator("#acCard .ac-who[aria-current] .ac-now").count(), 1); assert.match((await p.innerText("#acCard .ac-foot")).replace(/\s+/g, " "), /This month 32% Resets \w+ \d+/);
  const before = o.calls.length; await p.locator("#acCard .ac-who", { hasText: "Mia" }).click(); await p.waitForTimeout(200); assert.ok(await p.isVisible("#acCard"), "somebody else's seat opens nothing yet"); assert.deepEqual(o.calls.slice(before).filter(([m]) => m !== "GET"), []);
  o.ctl.map = (path, m) => (m === "GET" && path === "/api/coder/team/" + t.id ? { body: { id: t.id, name: "Sunny Shop", people: Array.from({ length: 40 }, (_, i) => ({ uid: "u" + i, name: "Person " + i, role: "member", kind: "standard" })) } } : null);
  await p.keyboard.press("Escape"); await p.reload(); await planned(o); await p.click("#gfEmail"); await o.see("Person 39", "#acCard");
  const g = await p.evaluate(() => { const c = document.getElementById("acCard").getBoundingClientRect(), b = document.querySelector("#acCard .ac-body"), f = document.querySelector("#acCard .ac-foot").getBoundingClientRect(); return { top: c.top, scrolls: b.scrollHeight > b.clientHeight + 50, foot: c.bottom - f.bottom }; });
  assert.ok(g.top >= 0 && g.scrolls && g.foot < 20, JSON.stringify(g)); assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("Mates' and Coder's own parts show once the server tells them apart, and not before", skip, async () => {
  const { w, ana, t } = await shop(), o = await open(w, ana, { team: t }), { p } = o; await planned(o);
  await p.click("#gfEmail"); await p.waitForSelector("#acCard .ac-foot"); assert.equal(await p.locator("#acCard .ac-part").count(), 0);
  const base = await p.evaluate(async () => (await fetch("/api/coder/plan", { headers: { authorization: "Bearer " + (await window.Auth.accessToken()), "x-coder-proof": window.Auth.proof() } })).json()); assert.ok(base.ok && base.month, "the plan's own answer");
  o.ctl.map = (path) => (path === "/api/coder/plan" ? { body: { ...base, on: true, month: { ...base.month, used: 32 }, split: { mates: 19, coder: 13 } } } : null);
  await p.reload(); await p.waitForFunction(() => window.gfPlan && window.gfPlan.on() && window.gfPlan.month()); await p.click("#gfEmail"); await p.waitForSelector("#acCard .ac-part");
  assert.deepEqual(await words(p, "#acCard .ac-part"), ["Mates 19%", "Coder 13%"]); await o.ctx.close();
});

test("Settings, Team: the Owner's list leads to each part; a Standard seat has no Team and sees only its own row", skip, async () => {
  const { w, ana, mia, t } = await shop(), o = await open(w, ana, { team: t, at: "/settings/team" }), { p } = o; await o.see("Transfer ownership");
  assert.deepEqual((await words(p, ".cd-set-item")).slice(0, 3), ["Team", "Plan and usage", "General"]);
  for (const [name, see, key] of [["People", "Leo", "team-people"], ["Shared with the team", "Skills", "team-shared"], ["Team permissions", "What Mate may do", "team-perms"], ["Sign-in and security", "Who can read AI chats", "team-security"], ["Activity log", "Who opened which chat", "team-log"]]) {
    await p.locator(".ac-row", { hasText: name }).click(); await p.waitForFunction((k) => window.CoderPage.cur.hash === k, key); await o.see(see, ".cd-set-main"); assert.deepEqual(await words(p, ".cd-set-item.on"), ["Team"]);
    await p.click(".cd-set-up"); await o.see("Transfer ownership");
  }
  await p.locator(".ac-row", { hasText: "Delete team" }).click(); await p.waitForSelector(".tm-over"); await p.keyboard.press("Escape"); assert.deepEqual(o.errors, []); await o.ctx.close();
  await mia.post("/team/" + t.id + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
  const m = await open(w, mia, { team: t }); await planned(m); await m.p.click("#gfEmail"); await m.p.waitForSelector("#acCard .ac-who"); assert.deepEqual(await words(m.p, "#acCard .ac-who"), ["M Mia Standard"]);
  await m.p.keyboard.press("Escape"); await m.p.click(".gf-gear"); await settled(m.p); assert.ok(!(await words(m.p, ".cd-set-item")).includes("Team")); assert.ok((await words(m.p, ".ac-row")).includes("You and this team")); assert.deepEqual(m.errors, []); await m.ctx.close();
});

test("a phone with teams on: the name opens Business and Personal; the use sits under the tabs; the app shows no price", skip, async () => {
  const { w, ana, t, spend } = await shop(); await spend("ana", 0.32);
  const o = await open(w, ana, { team: t, where: "small" }), { p } = o; await planned(o);
  await p.click("#acUse"); await p.waitForSelector(".ac-usage"); assert.match((await p.innerText(".ac-usage")).replace(/\s+/g, " "), /Usage This month 32% Resets on /); await p.click(".ac-dn"); await p.waitForSelector(".ac-usage", { state: "detached" });
  await p.click("#gfTabYou"); await p.click("button.ph-name"); await o.see("Add a seat", ".ac-sheet"); assert.equal(await p.getAttribute('.ac-sheet [data-tab="team"]', "aria-selected"), "true");
  await p.click('.ac-sheet [data-tab="own"]'); assert.equal(await p.locator(".ac-sheet .ac-who").count(), 1); await p.keyboard.press("Escape"); await p.waitForSelector(".ac-sheet", { state: "detached" }); await o.ctx.close();
  const lone = w.as("zoe"); await lone.post("/profile", { name: "Zoe" });
  const web = await open(w, lone, { where: "small" }); await planned(web); await web.p.click("#gfTabYou"); await web.p.click("button.ph-name"); await web.p.click('.ac-sheet [data-tab="team"]'); await web.see("Create a team", ".ac-sheet"); assert.match(await web.p.innerText(".ac-sheet .ac-none"), /From \$\d+ a month/); await web.ctx.close();
  const app = await open(w, lone, { where: "phone" }); await planned(app); await app.p.click("#gfTabYou"); await app.p.click("button.ph-name"); await app.p.click('.ac-sheet [data-tab="team"]'); await app.see("No team yet", ".ac-sheet"); assert.doesNotMatch(await app.p.innerText("body"), /\$\d/); assert.equal(await app.p.locator(".ac-sheet .ac-none button").count(), 0);
  assert.deepEqual([...web.errors, ...app.errors], []); await app.ctx.close();
});
