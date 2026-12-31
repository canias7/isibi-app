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

test("the card with a page open: whole, over the page, and each button in it can be pressed", skip, async () => {
  const { page: p, ctx, errors } = await site(await browser(), { width: 1280, height: 800, touch: false });
  for (const page of ["#cdSidePlugins", "#cdSideMemory"]) {
    await p.click(page); await settled(p); await p.click("#gfEmail"); await p.waitForSelector("#acCard");
    assert.deepEqual(await p.evaluate(() => { const c = document.getElementById("acCard"), r = c.getBoundingClientRect(); return [r.right > document.querySelector(".cd-page").getBoundingClientRect().left + 40, ...[[r.right - 24, r.top + 30], [r.right - 24, r.bottom - 10]].map(([x, y]) => c.contains(document.elementFromPoint(x, y)))]; }), [true, true, true], page);
    await p.keyboard.press("Escape"); assert.equal(await p.locator("#acCard").count(), 0);
  }
  await p.click("#gfEmail"); await p.click("#acCard .ac-edit", { timeout: 3000 }); await p.waitForSelector("#acCard", { state: "detached" }); assert.deepEqual(errors, []); await ctx.close();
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

test("a team's admin on a computer: seats, Add a seat, a long list scrolls; the month's use is not in it but at the top right of the window", skip, async () => {
  const { w, ana, t, spend } = await shop(); await spend("ana", 0.32);
  const o = await open(w, ana, { team: t, height: 800 }), { p } = o; await planned(o);
  assert.equal((await p.innerText("#tmMe")).trim(), "Sunny Shop", "only the team's name under the person's"); assert.equal(await p.locator("#gfTeamNav, #tmSide").count(), 0, "no Team in the sidebar");
  await p.click("#gfEmail"); await o.see("Add a seat", "#acCard"); await o.see("Mia", "#acCard");
  assert.deepEqual(await words(p, "#acCard [role=tab]"), ["Business", "Personal"]); const rows = await words(p, "#acCard .ac-who"); assert.equal(rows.length, 5); assert.match(rows[0], /Ana Premium \(Admin\)/); assert.equal(rows.filter((x) => /Standard$/.test(x)).length, 2);
  assert.equal(await p.locator("#acCard .ac-who[aria-current] .ac-now").count(), 1); assert.doesNotMatch(await p.innerText("#acCard"), /This month|%/);
  // (The Personal row's letter is the shown name's first one, not the email's.)
  await p.evaluate(() => { window.Auth.name = () => "Zoe"; }); await p.click("#acCard #acTab_own"); assert.deepEqual(await p.evaluate(() => [document.querySelector("#acCard .ac-who .ac-face").textContent, document.querySelector("#acCard .ac-who b").textContent]), ["Z", "Zoe"]); await p.click("#acCard #acTab_team"); await o.see("Mia", "#acCard");
  const before = o.calls.length; await p.locator("#acCard .ac-who", { hasText: "Mia" }).click(); await p.waitForSelector("#gfSeat"); assert.equal(await p.locator("#acCard").count(), 0); await p.click("#gfSeat .gs-back"); assert.equal(await p.locator("#gfSeat").count(), 0); assert.deepEqual(o.calls.slice(before).filter(([m]) => m !== "GET"), []);
  o.ctl.map = (path, m) => (m === "GET" && path === "/api/coder/team/" + t.id ? { body: { id: t.id, name: "Sunny Shop", people: Array.from({ length: 40 }, (_, i) => ({ uid: "u" + i, name: "Person " + i, role: "member", kind: "standard" })) } } : null);
  await p.keyboard.press("Escape"); await p.reload(); await planned(o); await p.click("#gfEmail"); await o.see("Person 39", "#acCard");
  const g = await p.evaluate(() => { const c = document.getElementById("acCard").getBoundingClientRect(), b = document.querySelector("#acCard .ac-body"); return { top: c.top, scrolls: b.scrollHeight > b.clientHeight + 50, end: c.bottom - b.getBoundingClientRect().bottom }; });
  assert.ok(g.top >= 0 && g.scrolls && g.end >= 0 && g.end < 20, JSON.stringify(g)); assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("Mates' and Coder's own parts of the month are under it, as the server counts them; without them only the whole", skip, async () => {
  const { w, ana, t, spend } = await shop(); await spend("ana", 0.32); const o = await open(w, ana, { team: t }), { p } = o; await planned(o);
  const use = async () => { await p.waitForSelector("[data-ut]:visible"); await p.click("[data-ut]:visible"); await p.waitForSelector("#utPop"); }; await use(); assert.deepEqual(await words(p, "#utPop .ac-part"), ["Mates 0%", "Coder 32%"]); assert.match((await p.innerText("#utPop")).replace(/\s+/g, " "), /This month 32% Resets on \w+ \d+/); assert.doesNotMatch(await p.innerText("#utPop"), /week|today/i);
  await p.keyboard.press("Escape"); await p.evaluate(() => window.CoderPage.open("plan")); await settled(p); assert.doesNotMatch(await p.innerText(".cd-set-main"), /this week|today/i);
  const base = await p.evaluate(async () => (await fetch("/api/coder/plan", { headers: { authorization: "Bearer " + (await window.Auth.accessToken()), "x-coder-proof": window.Auth.proof() } })).json()); assert.ok(base.ok && base.month && base.split, "the plan's own answer");
  o.ctl.map = (path) => (path === "/api/coder/plan" ? { body: { ...base, split: undefined } } : null); await p.goto("https://gofarther.test/"); await planned(o); await use(); assert.equal(await p.locator("#utPop .ac-part").count(), 0); await o.ctx.close();
});

test("a teammate's row opens their place, read only: for the admin, and for a Premium seat only while the admin's switch is on", skip, async () => {
  const { w, ana, leo, mia, t, agree, chat } = await shop({ sees: false }); await agree("mia"); await agree("leo"); await chat("mia", "menu-1", "Menu page", [["Make the menu", "The menu is made."]]);
  const l = await open(w, leo, { team: t }); await planned(l); await l.p.click("#gfEmail"); await l.p.waitForSelector("#acCard .ac-who"); await l.p.waitForTimeout(800); assert.deepEqual(await words(l.p, "#acCard .ac-who"), ["L Leo Premium"], "his own row alone while it is off");
  const o = await open(w, ana, { team: t }), { p } = o; await planned(o); await p.evaluate(() => window.CoderPage.open("set-team")); const sw = p.locator('[role="switch"][aria-label="Premium seats can view Standard seats"]'); await sw.waitFor(); assert.equal(await sw.isChecked(), false);
  await sw.click(); await p.waitForFunction(() => document.querySelector('[data-sw="sees"]').checked); await p.waitForTimeout(500); assert.equal((await ana.get("/team/" + t.id)).d.premiumSees, true); await p.evaluate(() => window.gfTeam.show("team-log")); await o.see("Ana let Premium seats view Standard seats", ".tm-page"); await p.click(".cd-set-back");
  await p.click("#gfEmail"); await p.click('#acCard .ac-who:has-text("Mia")'); await o.see("Menu page", "#gfSeat"); assert.equal(await p.locator("#acCard").count(), 0); assert.doesNotMatch(await p.innerText("#gfSeat"), /view only/i);
  await p.click("#gfSeat .gs-back"); assert.equal(await p.locator("#gfSeat").count(), 0); await p.evaluate(() => window.gfTeam.show("team-log")); await o.see("Ana opened the work of Mia", ".tm-page");
  await agree("mia"); await l.p.reload(); await planned(l); await l.p.click("#gfEmail"); await l.p.waitForSelector('#acCard .ac-who:has-text("Mia")'); assert.deepEqual(await words(l.p, "#acCard .ac-who"), ["L Leo Premium", "M Mia Standard", "S Sam Standard"], "not the admin's");
  await l.p.click('#acCard .ac-who:has-text("Mia")'); await l.p.waitForSelector("#gfSeat"); await l.ctx.close();
  // On a phone, from the sheet; and from Personal the team opens first.
  const s = await open(w, ana, { where: "small" }); await planned(s); await s.p.click("#gfTabYou"); await s.p.click("button.ph-name"); await s.p.click('.ac-sheet [data-tab="team"]'); await s.p.click('.ac-sheet .ac-who:has-text("Mia")'); await s.see("Menu page", "#gfSeat"); assert.equal(await s.p.evaluate(() => window.gfTeam.here()), t.id);
  assert.deepEqual([...o.errors, ...s.errors], []); await o.ctx.close(); await s.ctx.close();
});

test("the admin opens Change seats with Add a seat, then invites somebody, and gets the links that could not be emailed; Edit team keeps a name and a logo", skip, async () => {
  const { w, ana, t } = await shop(), o = await open(w, ana, { team: t }), { p } = o; await planned(o); w.mailDown = true;
  await p.click("#gfEmail"); await p.click('#acCard .ac-who:has-text("Add a seat")'); await o.see("Change seats", ".tm-win"); await p.click('.tm-win [data-win="1"]'); await p.click('.tm-head [data-do="invite"]'); await p.fill("#tmInv", "jo@shop.test"); await p.click(".tm-win >> text=Buy 1 seat and invite"); await o.see("Copy the link and send it yourself", ".tm-win"); assert.match(await p.inputValue("#tmL0"), /^https:\/\/gofarther\.test\/team-invite/); await p.click(".tm-win >> text=Done");
  await p.evaluate(() => window.CoderPage.open("set-team")); await p.click('[data-do="rename"]'); await p.setInputFiles("#tmLogoFile", { name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }); await p.waitForSelector("#tmLogo img"); await p.fill("#tmOne", "Sunny Bakery"); await p.click(".tm-win >> text=Save"); await p.waitForSelector(".tm-win", { state: "detached" });
  await p.waitForSelector(".tm-id .ac-logo img"); await o.see("Sunny Bakery", ".tm-id"); const d = (await ana.get("/team/" + t.id)).d; assert.equal(d.name, "Sunny Bakery"); assert.ok(d.logo > 0);
  await p.click('[data-do="rename"]'); await p.click("#tmLogoNo"); assert.equal(await p.locator("#tmLogo img").count(), 0); await p.click(".tm-win >> text=Save"); await p.waitForSelector(".tm-win", { state: "detached" }); assert.equal((await ana.get("/team/" + t.id)).d.logo, 0);
  await p.evaluate(() => window.gfTeam.show("team-log")); await o.see("Ana changed the team’s logo", ".tm-page"); await o.see("Ana removed the team’s logo", ".tm-page"); assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("Settings, Team: the admin's list leads to each part; a Standard seat has no Team and sees only its own row", skip, async () => {
  const { w, ana, mia, t } = await shop(), o = await open(w, ana, { team: t, at: "/settings/team" }), { p } = o; await o.see("Transfer ownership");
  assert.deepEqual((await words(p, ".cd-set-item")).slice(0, 4), ["Team", "Billing", "Usage", "General"]);
  for (const [name, see, key] of [["People", "Leo", "team-people"], ["Shared with the team", "Skills", "team-shared"], ["Team permissions", "What Mate may do", "team-perms"], ["Sign-in and security", "Who can view people’s work", "team-security"], ["Activity log", "Who opened which chat", "team-log"]]) {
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
  const web = await open(w, lone, { where: "small" }); await planned(web); await web.p.click("#gfTabYou"); await web.p.click("button.ph-name"); await web.p.click('.ac-sheet [data-tab="team"]'); await web.see("Create a team", ".ac-sheet"); assert.match(await web.p.innerText(".ac-sheet .ac-none"), /From \$150 a month, with 2 seats/); await web.ctx.close();
  const app = await open(w, lone, { where: "phone" }); await planned(app); await app.p.click("#gfTabYou"); await app.p.click("button.ph-name"); await app.p.click('.ac-sheet [data-tab="team"]'); await app.see("No team yet", ".ac-sheet"); assert.doesNotMatch(await app.p.innerText("body"), /\$\d/); assert.equal(await app.p.locator(".ac-sheet .ac-none button").count(), 0);
  assert.deepEqual([...web.errors, ...app.errors], []); await app.ctx.close();
});
