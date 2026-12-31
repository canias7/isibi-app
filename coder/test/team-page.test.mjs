// TEAMS ON THE PAGE (2026-12-25; public/team.js, team-pages.js): the switch, the yes, the team's pages for each kind of person, making a
// team, invites, running out; website and phone app, light and dark. The real page, sign-in script and Worker (team-page-kit.mjs).
//
//   TEAM_SHOTS=<folder> node --test test/team-page.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { shop, open, shot, skip, done } from "./team-page-kit.mjs";
import { world } from "./team-fakes.mjs";
import { proofFor } from "../src/coder-auth.mjs";

test.after(done);
const LOOKS = [["web", false], ["web", true], ["phone", false], ["phone", true]];
/** `make`: the world; f gets it and `page(person, o)`, whose pages must have no script error and nothing outside the screen. */
const run = (name, make, f) => test(name, skip, async () => {
  const s = await make(), pages = [];
  const page = async (who, o) => { const x = await open(s.w, who, o); pages.push(x); return x; };
  try { await f(s, page); for (const x of pages) { assert.deepEqual(x.errors, []); if (!x.p.isClosed() && x.p.url().startsWith("https://gofarther.test")) assert.deepEqual(await x.wide(), []); } } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); }
});
const busy = async (o) => {
  const s = await shop(o); await s.agree("mia"); await s.agree("leo");
  await s.chat("mia", "orders-aaaa1", "Orders page", [["Add a page with today’s orders", "The orders page is in. It lists today’s orders, newest first, with a search box."], ["Can it show the total too?", "Yes. The total for the day is at the top now."]]);
  await s.chat("mia", "menu-aaaa2", "Summer menu", [["Fix the prices in the menu", "Done."]], { status: "running" });
  await s.chat("leo", "stock-aaaa3", "Stock list", [["Make a stock list", "It is in."]]);
  await s.chat("mia", "notes-aaaa4", "Notes on her computer", [["private words", "ok"]], { where: "local" });
  await s.chat("sam", "gone-aaaa5", "Old job", [["x", "y"]]); s.w.forward(20 * 60000); await s.chat("mia", "menu-aaaa2", "Summer menu", [["Fix the prices in the menu", "Done."]], { status: "running" });
  await s.spend("mia", 0.62); await s.spend("leo", 0.31); await s.spend("ana", 0.18); return s;
};
/** Business and Personal (account.js): the card over the name on a computer, the panel under the name of the profile (the last tab) on a phone. */
const menu = async (x, phone) => { if (phone) { await x.p.waitForSelector("#gfTabYou"); if (!(await x.p.evaluate(() => document.body.classList.contains("ph-you")))) await x.p.click("#gfTabYou"); await x.p.click("#phYou button.ph-name"); return x.p.waitForSelector(".ac-sheet .ac-body"); } await x.p.waitForSelector("#tmMe:not([hidden])", { state: "attached" }); await x.p.evaluate(() => { if (!document.getElementById("acCard")) document.getElementById("gfEmail").click(); }); await x.p.waitForSelector("#acCard .ac-body"); };
/** A row pressed there: a team's own one, or Personal (""). */
const sw = async (x, id) => { await x.p.click('[data-tab="' + (id ? "team" : "own") + '"]'); await x.p.click('[data-sw="' + (id ? "team:" + id : "own") + '"]'); };
const into = (x, team) => x.p.waitForFunction((t) => window.Auth && window.Auth.team && window.Auth.team() === t && document.querySelector("#tmMe") && !document.querySelector(".ac-card, .ac-sheet"), team, { timeout: 20000 }); // (the card gone: not the page that is being left)

for (const [where, dark] of LOOKS) {
  const tag = where + (dark ? "-dark" : ""), phone = where === "phone";
  run("the owner's pages: " + tag, busy, async (s, page) => {
    await s.leo.post("/team/" + s.t.id + "/profile", {}); await s.leo.post("/profile", { name: "Leo", does: "Runs the front desk" }, { team: s.t.id });
    await s.ana.post("/team/" + s.t.id + "/skill", { name: "brand-voice", description: "How Sunny Shop writes", body: "Short and warm." }); await s.ana.post("/team/" + s.t.id + "/connector", { name: "Stock", url: "https://stock.example/mcp" }); await s.ana.post("/team/" + s.t.id + "/perm", { key: "buy", mode: "ask" });
    await s.ana.post("/team/" + s.t.id + "/invite", { emails: ["jo@shop.test"], kind: "standard", pay: true }); await s.spend("sam", 1); await s.sam.post("/team/" + s.t.id + "/ask");
    const x = await page(s.ana, { where, dark, team: s.t, at: "/team" }), { p, see, text } = x, go = async (k, words) => { await p.evaluate((h) => window.gfTeam.show(h), k); await see(words, ".tm-page"); await p.waitForTimeout(150); };
    await see("What your team is working on.", ".tm-page"); await see("Sam ran out", ".tm-page"); let t = await text(); assert.match(t, /4 people 1 working now/); assert.match(t, /Summer menu · Coder Working now/); await shot(p, "overview-" + tag); assert.deepEqual(await x.wide(), []);
    await go("team-people", "% used"); t = await text(); assert.match(t, phone ? /4 people · 5 seats / : /4 people · 5 seats · \$325 a month Change seats/); assert.match(t, /jo@shop\.test Standard · invited just now/); assert.match(t, /Runs the front desk/); await shot(p, "people-" + tag); assert.deepEqual(await x.wide(), []);
    if (phone) assert.ok(!t.includes("$")); else { assert.match(t, /Premium \$125/); }
    await p.click('[data-do^="menu:"] >> nth=1'); await see("Remove from the team"); await shot(p, "people-menu-" + tag); await p.keyboard.press("Escape");
    await go("team-usage", "% used"); t = await text(); assert.match(t, /This month\. Starts again on/); assert.match(t, /Ana Premium \(Admin\) · Mates 0%, Coder 18% 18% used/); assert.match(t, /Sam Standard · Mates 0%, Coder 100% 100% used Answer/); await shot(p, "usage-" + tag); assert.deepEqual(await x.wide(), []); if (phone) assert.ok(!t.includes("$"));
    await go("team-shared", "brand-voice"); t = await text(); assert.match(t, /Each person signs in with their own account/); await shot(p, "shared-" + tag);
    await go("set-team", "Transfer ownership"); t = await text(); assert.match(t, /Sunny Shop Edit team People .*Shared with the team Team permissions Premium seats can view Standard seats Their work and messages in this team\. Each person is asked first\. Sign-in and security Activity log Transfer ownership Delete team/); await shot(p, "team-" + tag); assert.deepEqual(await x.wide(), []);
    await go("team-security", "Company sign-in (SAML SSO)"); t = await text(); assert.ok(!t.includes("Coming soon")); await shot(p, "security-" + tag); await go("team-log", "Who opened which chat");
    await go("team-perms", "What the team can use"); await see("People can make it stricter", ".tm-page"); t = await text(); assert.ok(!t.includes("computer use"), "no switch for what no Mate has"); assert.match(t, /People can make it stricter, not looser/); assert.ok(!t.includes("Writing to each other") && !/people in the team writing/i.test(t), "no Messages switch while there are none"); await shot(p, "settings-" + tag);
    if (!phone) { await go("team-billing", "next bill"); await see("Ends in", ".tm-page"); t = await text(); assert.match(t, /\$325 next bill/); assert.match(t, /1 Premium seat Leo \$125/); assert.match(t, /2 Standard seats Mia, Sam \$50/); assert.match(t, /1 Standard seat Invited: jo@shop\.test \$25/); assert.match(t, /Save 17%, \$3,250 a year/); await shot(p, "billing-" + tag); }
    else { await p.evaluate(() => window.gfTeam.show("team-billing")); await p.waitForTimeout(400); assert.ok(!(await text()).includes("next bill"), "no bill in the phone app"); }
    await go("team-you", "Nobody. You’re the team’s admin."); await shot(p, "you-owner-" + tag);
    await p.evaluate(() => window.CoderPage.back()); await menu(x, phone); if (!phone) await see("Add a seat"); await p.waitForFunction((n) => document.querySelectorAll(".ac-team .ac-who").length > n, phone ? 3 : 4); /* (the people arrive a moment after the card) */ await shot(p, "switch-" + tag); t = (await p.innerText(phone ? ".ac-sheet" : "#acCard")).replace(/\s+/g, " "); assert.match(t, /Business .*Personal S Sunny Shop .*Ana Premium \(Admin\).*Leo Premium.*Standard.*Standard/); assert.equal(t.includes("Add a seat"), !phone, "seats aren’t bought in the app"); assert.doesNotMatch(t, /Create a team/, "one team for each person");
  });
  run("what a Premium seat sees, and a chat read: " + tag, busy, async (s, page) => {
    const x = await page(s.leo, { where, dark, team: s.t, at: "/team/people" }), { p, see, text } = x; await see("Mia", ".tm-page");
    assert.deepEqual((await p.evaluate(() => [...document.querySelectorAll(".tm-tabs [data-do]")].map((b) => b.textContent))), ["Overview", "People", "You"]); let t = await text(); for (const w of ["Invite", "$", "% used", "Give more"]) assert.ok(!t.includes(w), w);
    await p.click(`[data-do="person:${s.mia.id}"]`); await see("What Mia asked Coder and Mate", ".tm-page"); await see("Orders page", ".tm-page"); t = await text(); assert.match(t, /Chats on Mia’s own computer/); assert.ok(!t.includes("Notes on her computer")); assert.equal(await p.locator('[data-do^="read:"]').count(), 2); await shot(p, "person-" + tag);
    await p.click('[data-do="read:orders-aaaa1"]'); await see("The total for the day is at the top now.", ".tm-chat"); await see("Mia sees that you opened this chat", ".tm-page"); assert.equal(await p.locator(".tm-chat textarea, .tm-chat input").count(), 0); await shot(p, "read-" + tag); assert.deepEqual(await x.wide(), []);
    await p.goto("https://gofarther.test/team/person?who=" + s.ana.id); await see("Nobody in the team can view the admin’s work", ".tm-page"); assert.equal(await p.locator('[data-do^="read:"]').count(), 0);
    for (const k of ["usage", "settings", "permissions", "security", "activity", "billing", "shared"]) { await p.goto("https://gofarther.test/team/" + k); await p.waitForFunction(() => window.CoderPage && window.CoderPage.cur && !window.CoderPage.cur.wait && document.querySelector(".cd-set-body").innerText.trim()); assert.doesNotMatch(await p.innerText(".cd-set-main"), /What the team can use|Company sign-in|next bill|% used|Transfer ownership/, k); }
    const m = await page(s.mia, { where, dark, team: s.t, at: "/team/you" }); await m.see("Leo opened “Orders page”", ".tm-page"); await m.see("Ana and Leo", ".tm-page"); await shot(m.p, "you-" + tag);
    assert.ok(!(await m.p.innerText(".cd-set-nav")).includes("Team"), "no Team in a Standard seat's Settings"); await m.p.goto("https://gofarther.test/team/people"); await m.see("You and this team", ".cd-set-title");
  });
  run("the yes is asked before anything, and names who can read: " + tag, shop, async (s, page) => {
    const x = await page(s.mia, { where, dark, team: s.t }); await x.see("Your team’s admin and Premium seats can view your work and messages in this team"); await x.see("Ana and Leo can view your cloud chats with Coder and Mates and your messages in Sunny Shop, from now on."); await x.see("Personal account, passwords and chats on your own computer are never shown"); await shot(x.p, "agree-" + tag);
    await x.p.keyboard.press("Escape"); assert.equal(await x.p.locator(".tm-win").count(), 1, "only an answer closes it"); await x.p.click("text=I agree"); await x.p.waitForSelector(".tm-win", { state: "detached" }); assert.equal((await s.mia.get("/team")).d.teams[0].agreed, true);
    const l = await page(s.leo, { where, dark, team: s.t }); await l.see("Your team’s admin can view your work and messages in this team"); await l.see("Ana can view your cloud chats"); assert.ok(!(await l.text(".tm-win")).includes("Leo")); await l.p.click("text=Go to Personal"); await into(l, "");
  });
}
run("from Personal to the team and back: each call says where, each tab keeps its own, and signing out forgets it", shop, async (s, page) => {
  await s.agree("mia"); const x = await page(s.mia); await into(x, ""); assert.ok(x.calls.every((c) => !c[2].includes("~")));
  await menu(x); await sw(x, s.t.id); await into(x, s.t.id); await x.see("Sunny Shop", ".gf-me"); x.calls.length = 0; await x.p.reload(); await into(x, s.t.id); assert.ok(x.calls.filter((c) => c[1].startsWith("/api/coder/")).every((c) => c[2].endsWith("~" + s.t.id)));
  const y = await x.ctx.newPage(); await y.goto("https://gofarther.test/"); await y.waitForFunction((t) => window.Auth.team() === t, s.t.id); await y.evaluate(() => window.Auth.goTo(null)); await y.waitForFunction(() => window.Auth && window.Auth.team() === "" && document.querySelector("#tmMe")); await x.p.reload(); await into(x, s.t.id); await y.close();
  await x.p.evaluate(() => window.Auth.signOut().catch(() => {})); assert.equal(await x.p.evaluate(() => localStorage.getItem("gf_in_team") || sessionStorage.getItem("gf_in_team")), null);
});
// THE DESKTOP APP, its bridge made up (the real one: desktop/test/desk-app-1222.test.mjs, DA17): jobs on this computer are asked about.
const desk = (x, s, jobs) => x.ctx.addInitScript(([t, me, n]) => {
  if (!sessionStorage.getItem("d_s")) sessionStorage.setItem("d_s", localStorage.getItem("gf_session_v1")); // (the page in the app keeps none)
  const at = () => sessionStorage.getItem("d_at") || "", get = () => { const v = JSON.parse(sessionStorage.getItem("d_s")); return at() ? { ...v, proof: v.proof + "~" + t.id, user: { ...v.user, id: t.place }, place: { id: t.id, uid: t.place, person: me } } : v; };
  window.gofartherDesktop = { account: { get: async () => get(), refresh: async () => get(), onChange() {}, signOut: async () => true, mfa: async () => true, setPlace: async (id, stop) => { (window.sets = window.sets || []).push([id, stop]); if (n && !stop) return { ask: n }; sessionStorage.setItem("d_at", id); return { ok: true }; } } };
}, [{ id: s.t.id, place: x.place }, x.me, jobs]);
for (const dark of [false, true]) run("the desktop app, jobs working on this computer: asked before a switch, Stay stays, Switch goes; none, no question" + (dark ? ", dark" : ""), shop, async (s, page) => {
  await s.agree("mia"); const x = await page(s.mia, { dark }); Object.assign(x, { place: s.at.mia.place, me: s.mia.id }); await desk(x, s, 2); await x.p.reload(); await into(x, ""); await x.p.waitForSelector("#tmMe:not([hidden])", { state: "attached" });
  await menu(x); await sw(x, s.t.id); await x.see("Switch to Sunny Shop? 2 jobs are still working on this computer. Switching stops them. Stay Switch", ".tm-win"); assert.equal(await x.p.locator(".ac-card").count(), 0); await shot(x.p, "switch-jobs" + (dark ? "-dark" : "")); assert.deepEqual(await x.wide(), []);
  await x.p.click(".tm-win >> text=Stay"); assert.equal(await x.p.locator(".tm-win").count(), 0); assert.equal(await x.p.evaluate(() => window.Auth.team()), ""); await menu(x); await sw(x, s.t.id); await x.see("2 jobs", ".tm-win"); await x.p.keyboard.press("Escape"); assert.equal(await x.p.locator(".tm-win").count(), 0);
  assert.deepEqual(await x.p.evaluate(() => window.sets), [[s.t.id, false], [s.t.id, false]]); await menu(x); await sw(x, s.t.id); await x.see("2 jobs", ".tm-win"); await x.p.click('.tm-win [data-win="0"]'); await into(x, s.t.id); assert.equal(await x.p.evaluate(() => window.sets), undefined, "a new page");
  if (dark) return; await desk(x, s, 0); await x.p.reload(); await into(x, s.t.id); await menu(x); await sw(x, ""); await into(x, ""); // (nothing working: at once)
  await desk(x, s, 1); await x.p.reload(); await into(x, ""); await x.p.evaluate((t) => { void window.gfTeam.go(t); }, { id: s.t.id, name: "Sunny Shop" }); await x.see("1 job is still working on this computer. Switching stops it.", ".tm-win");
});
run("the desktop app, joining and leaving with a job working: joined and staying, it opens later; left and staying, the page says so", shop, async (s, page) => {
  await s.agree("mia"); const top = (x, t) => x.p.waitForFunction((w) => { const e = [...document.querySelectorAll(".tm-win")].pop(); return e && e.innerText.replace(/\s+/g, " ").includes(w); }, t, { timeout: 15000 }), press = (x, i) => x.p.locator(".tm-win").last().locator(`[data-win="${i}"]`).click();
  const jo = s.w.as("jo"), r = await s.ana.post("/team/" + s.t.id + "/invite", { emails: [jo.email], kind: "standard", pay: true }), link = new URL(r.d.sent[0].link), y = await page(jo); Object.assign(y, { place: "", me: jo.id }); await desk(y, s, 1);
  await y.p.goto("https://gofarther.test" + link.pathname + link.hash); await y.see("Join Sunny Shop", ".tm-one"); await y.p.click("#tmOneGo"); await top(y, "Switch to Sunny Shop? 1 job is still working on this computer."); await press(y, 1); await y.see("You’re in You stayed where you were. Your work goes on. Open it", ".tm-page"); await shot(y.p, "joined-stayed"); await y.p.click("#tmOpen"); await top(y, "Switch to Sunny Shop?"); await press(y, 1); await y.see("Open it", ".tm-page");
  const x = await page(s.mia, { team: s.t }); Object.assign(x, { place: s.at.mia.place, me: s.mia.id }); await desk(x, s, 1); await x.p.evaluate((t) => sessionStorage.setItem("d_at", t), s.t.id); await x.p.goto("https://gofarther.test/team/you"); await into(x, s.t.id);
  await x.see("Leave this team", ".tm-page"); await x.p.click('[data-do="leave"]'); await top(x, "Your chats there stay with it"); await press(x, 0); await top(x, "Switch to Personal? 1 job is still working on this computer."); await press(x, 1); await top(x, "You’re not in this team any more"); await x.p.waitForFunction(() => document.querySelectorAll(".tm-win").length === 1);
  await press(x, 0); await top(x, "1 job"); await press(x, 0); await into(x, "");
});
run("removed while the page is open: told so, and Personal is one press away", shop, async (s, page) => {
  await s.agree("mia"); const x = await page(s.mia, { team: s.t }); await into(x, s.t.id); await s.ana.post("/team/" + s.t.id + "/remove", { uid: s.mia.id });
  await x.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await x.p.evaluate(() => window.gfTeam.load()); await x.see("You’re not in this team any more"); await shot(x.p, "removed"); await x.p.click("text=Go to Personal"); await into(x, "");
});
run("switched off: nothing of teams shows, and the Plans page says Coming soon", async () => { const w = world({ teams: "off" }); return { w, ana: w.as("ana") }; }, async (s, page) => {
  const x = await page(s.ana); await x.p.waitForFunction(() => window.gfTeam.list); await x.p.waitForTimeout(300); assert.equal(await x.p.locator("#tmMe, .ac-tabs, .tm-win").count(), 0);
  await x.p.goto("https://gofarther.test/plans?for=business"); await x.see("Coming soon"); assert.equal(await x.p.locator("text=Create a team").count(), 0);
});
const PIC = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
for (const [where, dark] of [["web", false], ["web", true], ["small", false]]) run("making a team: paid for from the Plans page, then one setup screen, once: " + where + (dark ? "-dark" : ""), async () => { const w = world({ more: { APP_ORIGIN: "https://gofarther.test" } }); return { w, ana: w.as("ana") }; }, async (s, page) => {
  const tag = where + (dark ? "-dark" : ""), x = await page(s.ana, { where, dark, at: "/plans?for=business" }), { p, see, text } = x; await see("$150"); await shot(p, "plans-business-" + tag); await p.click('[data-pl="side:personal"]'); await see("$500"); await shot(p, "plans-personal-" + tag); await p.click('[data-pl="side:business"]'); await p.click("text=Create a team"); await p.waitForURL(/checkout\.stripe\.com/); assert.equal((await s.ana.get("/team")).d.teams.length, 0, "a payment stopped half-way makes nothing");
  await p.goto("https://gofarther.test/team/new"); await see("Create a team", ".tm-page"); let t = await text(); assert.match(t, /Monthly Your Premium seat and one Standard seat \$150/); assert.match(t, /Yearly Save 17% \$1,500/); assert.match(t, /\$25 for a Standard seat, \$125 for a Premium seat/); await shot(p, "create-" + tag);
  await p.goto("https://gofarther.test/team/new?paid=1"); await see("Checking your payment…"); s.w.stripe.pay(s.w.stripe.sessions.at(-1).url); await p.waitForFunction(() => window.Auth && window.Auth.team && /^[0-9a-f]{12}$/.test(window.Auth.team()), null, { timeout: 30000 });
  await see("Set up your team Choose your team’s name and logo.", ".tm-one"); await see("By continuing, you agree to the Terms and Privacy Policy.", ".tm-one"); await p.waitForTimeout(300); await shot(p, "setup-" + tag); await p.keyboard.press("Escape"); assert.equal(await p.locator(".tm-one").count(), 1, "a team needs its name");
  await p.setInputFiles("#tmLogoFile", { name: "a.png", mimeType: "image/png", buffer: PIC }); await p.waitForSelector("#tmLogo img"); await p.fill(".tm-one input[type=text], .tm-one .tm-in", "Sunny Shop"); await shot(p, "setup-filled-" + tag); await p.click("#tmOneGo"); await p.waitForSelector(".tm-one", { state: "detached" });
  t = (await s.ana.get("/team")).d.teams[0]; assert.equal(t.name, "Sunny Shop"); assert.ok(t.logo > 0); await p.reload(); await p.waitForSelector("#gfApp:not([hidden]), #gfGloopyApp:not([hidden])"); if (where === "small") await p.evaluate(() => window.gfPhoneUI.toList()); await see("Sunny Shop", ".gf-me"); await p.waitForTimeout(400); assert.equal(await p.locator(".tm-one").count(), 0, "once");
  await p.goto("https://gofarther.test/team/new"); await see("You’re already in a team.", ".tm-page"); assert.equal(await p.locator("#tmNew").count(), 0);
});
run("an invite: one screen, once; nothing is shared before Join, and not now is an answer too", async () => shop({ sees: false }), async (s, page) => {
  const jo = s.w.as("jo"), r = await s.ana.post("/team/" + s.t.id + "/invite", { emails: [jo.email], kind: "standard", pay: true }), at = new URL(r.d.sent[0].link).pathname + new URL(r.d.sent[0].link).hash, people = async () => (await s.ana.get("/team/" + s.t.id)).d.people.length;
  for (const [where, dark] of LOOKS) {
    const x = await page(jo, { where, dark, at }); await x.see("Join Sunny Shop Your team’s admin can view your work and messages in this team. Join By joining, you agree to the Terms and Privacy Policy.", ".tm-one"); await x.p.waitForTimeout(200); await shot(x.p, "invite-" + where + (dark ? "-dark" : ""));
    assert.ok(!x.p.url().includes("#"), "the secret is out of the address"); assert.ok(x.calls.every((c) => !c[1].includes(at.split(".").at(-1))), "and in no address asked for"); assert.equal(await people(), 4, "not in before Join");
    if (where === "web") { await x.p.keyboard.press("Escape"); await x.p.waitForURL("https://gofarther.test/"); assert.equal(await people(), 4); }
    if (where === "phone" && dark) { await x.p.click("#tmOneGo"); await into(x, s.t.id); assert.equal(await people(), 5); await x.p.waitForTimeout(600); assert.equal(await x.p.locator(".tm-over").count(), 0, "Join was the yes: not asked again"); assert.equal((await jo.get("/team")).d.teams[0].agreed, true); }
  }
  const eve = await page(s.w.as("eve"), { at }); await eve.see("This invite can’t be used", ".tm-page"); await shot(eve.p, "invite-bad");
  // (The link opened once more after Join: said, and the next address in the same tab opens as ever.)
  const again = await page(jo, { at }); await again.see("This invite was used already.", ".tm-page"); await again.p.goto("https://gofarther.test/settings/general"); await again.see("Appearance"); await again.p.waitForTimeout(400); assert.equal(new URL(again.p.url()).pathname, "/settings/general");
});
run("an invite for somebody who is in another team: said, and nothing taken", shop, async (s, page) => {
  const zoe = s.w.as("zoe"); await s.w.team(zoe, "Other"); const r = await s.ana.post("/team/" + s.t.id + "/invite", { emails: [zoe.email], kind: "standard", pay: true }), u = new URL(r.d.sent[0].link), x = await page(zoe, { at: u.pathname + u.hash });
  await x.see("You’re already in a team. Leave it first, or use another email address."); await shot(x.p, "invite-one-team"); assert.equal((await s.ana.get("/team/" + s.t.id)).d.people.length, 4);
});
run("inviting: what the bill becomes, a wrong email, a full team, a link to copy", async () => shop({ mail: false }), async (s, page) => {
  const x = await page(s.ana, { team: s.t, at: "/team/people" }), { p, see } = x; await see("Sam", ".tm-page"); await p.click('[data-do="invite"]'); await p.fill("#tmInv", "jo"); await p.click(".tm-win >> text=Buy 1 seat and invite"); await see("Check this email: jo");
  await p.fill("#tmInv", "jo@shop.test"); await see("From then on your bill is $325 a month."); await p.click('[data-kind="premium"]'); await see("From then on your bill is $425 a month."); await shot(p, "invite-people"); await p.click('[data-kind="standard"]'); await p.click(".tm-win >> text=Buy 1 seat and invite"); await see("Copy the link and send it yourself"); assert.match(await p.inputValue("#tmL0"), /^https:\/\/gofarther\.test\/team-invite#/); await shot(p, "invite-link"); await p.click("text=Done"); await see("jo@shop.test", ".tm-page");
  await s.ana.post("/team/" + s.t.id + "/invite", { emails: Array.from({ length: 95 }, (_, i) => "p" + i + "@shop.test"), kind: "standard", pay: true }); await p.reload(); await see("p94@shop.test", ".tm-page"); await p.click('[data-do="invite"]'); await see("This team is full"); await see("Contact sales"); await shot(p, "full");
});
for (const [where, dark] of LOOKS) run("run out: only they stop, they ask, and the owner picks: " + where + (dark ? "-dark" : ""), busy, async (s, page) => {
  await s.spend("mia", 0.38);
  const tag = where + (dark ? "-dark" : ""), phone = where === "phone", m = await page(s.mia, { where, dark, team: s.t, at: "/settings/plan" }); await m.see("Standard seat"); await m.see("Ask for more"); await shot(m.p, "seat-usage-" + tag); await m.p.click('[data-pl="askmore"] >> nth=-1'); await m.see("Ana gets a message that you ran out"); await shot(m.p, "ask-" + tag); await m.p.click("text=Ask Ana"); await m.see("Ana has your message"); await m.p.click(".tm-win >> text=OK"); await m.see("Ana was asked on");
  const x = await page(s.ana, { where, dark, team: s.t, at: "/team/usage" }), { p, see } = x; await see("Mia Standard · Mates 0%, Coder 100% 100% used Answer", ".tm-page"); await p.click(`[data-do="out:${s.mia.id}"]`); await see("Mia ran out"); const before = s.w.stripe.total();
  if (phone) { assert.ok(!(await x.text(".tm-win")).includes("$")); await shot(p, "ran-out-" + tag); await p.click("text=Let Mia know"); await p.waitForSelector(".tm-win", { state: "detached" }); assert.equal((await s.mia.get("/team")).d.teams[0].ask.answer, "wait"); assert.equal(s.w.stripe.total(), before); return; }
  await see("Your bill goes from $300 to $400 a month."); const now = /a month\. \$([\d.]+) now, for the days left/.exec(await x.text(".tm-win"))[1]; assert.ok(Number(now) > 99 && Number(now) <= 100, now); await shot(p, "ran-out-" + tag); await p.click('[data-pickone="more"]'); await see("Continue to pay $20"); await p.click('[data-pickone="seat"]'); await p.click(`text=Pay $${now} now`); await p.waitForSelector(".tm-win", { state: "detached" }); assert.equal(s.w.stripe.total(), before + Math.round(Number(now) * 100)); await see("Mia Premium", ".tm-page"); assert.ok(!/Mia Premium( · [^·]*)? 100% used/.test(await x.text()), "and Mia goes on at once");
  await m.p.reload(); await m.see("Premium seat");
});
run("the owner's switches: off for everybody, said where a member meets it", busy, async (s, page) => {
  const x = await page(s.ana, { team: s.t, at: "/team/permissions" }), { p, see } = x; await see("Voice", ".tm-page"); await p.click('[data-sw="part:voice"]'); await p.waitForFunction(() => !document.querySelector('[data-sw="part:voice"]').checked); await p.click('[data-do="list:apps"]'); await p.fill("#tmAppQ", "airt"); await see("Airtable", ".tm-page"); assert.equal(await p.inputValue("#tmAppQ"), "airt"); await p.click('[data-sw^="app:https://mcp.airtable"]'); await see("1 switched off", ".tm-page"); await shot(p, "settings-use"); await p.evaluate(() => window.gfTeam.show("team-log")); await see("Ana switched off Airtable for the team", ".tm-page");
  const m = await page(s.mia, { team: s.t, at: "/plugins/connectors" }); await m.p.click("text=Discover"); await m.see("Turned off by your team’s admin"); await shot(m.p, "off-member");
});
run("read only until it is paid, said to the owner and to the others; no connection says so", busy, async (s, page) => {
  s.w.stripe.subs.at(-1).status = "past_due"; await s.ana.get("/team/" + s.t.id + "?fresh=1"); const x = await page(s.ana, { team: s.t, at: "/team/billing" }); await x.see("Your last payment didn’t go through", ".tm-page"); await shot(x.p, "billing-past-due");
  s.w.forward(16 * 864e5); await s.ana.get("/team/" + s.t.id + "?fresh=1"); await x.p.reload(); await x.see("The team is read only", ".tm-page");
  const y = await page(s.ana, { team: s.t }); await into(y, s.t.id); y.ctl.down = true; await y.p.evaluate(() => window.gfTeam.show("team-people")); await y.see("could not be reached", ".tm-page"); await shot(y.p, "error"); y.ctl.down = false; await y.p.click(".tm-page >> text=Try again"); await y.see("Mia", ".tm-page");
});
run("one's own profile in the team; a name is only ever words", busy, async (s, page) => {
  const x = await page(s.mia, { team: s.t }), { p, see } = x; await into(x, s.t.id); await menu(x); await p.click('#acCard [data-ac="mine"]'); await see("Your profile in Sunny Shop"); await p.fill("#tmName", "<img src=x onerror=alert(1)>Mia"); await p.fill("#tmDoes", "Front desk"); await shot(p, "profile"); await p.click(".tm-win >> text=Save"); await p.waitForSelector(".tm-win", { state: "detached" });
  assert.equal((await s.mia.get("/profile")).d.name, "Mia", "Personal stays as it was"); const o = await page(s.ana, { team: s.t, at: "/team/people" }); await o.see("Front desk", ".tm-page"); assert.equal(await o.p.locator('.tm-page img[src="x"]').count(), 0);
});
run("leaving and deleting: the words before, and what is left after", busy, async (s, page) => {
  const m = await page(s.mia, { team: s.t, at: "/team/you" }); await m.see("Leave this team", ".tm-page"); const [file] = await Promise.all([m.p.waitForEvent("download"), m.p.click('[data-do="copy"]')]); assert.match(file.suggestedFilename(), /Sunny Shop chats\.txt/); await m.p.click('[data-do="leave"]'); await m.see("Your chats there stay with it"); await m.p.click(".tm-win >> text=Leave >> nth=-1"); await into(m, "");
  const x = await page(s.ana, { team: s.t, at: "/settings/team" }), { p, see } = x; await see("Delete team", ".tm-page"); await p.click('[data-do="delete"]'); await shot(p, "delete"); await p.fill("#tmOne", "nope"); await p.click(".tm-win >> text=Delete team"); await p.waitForFunction(() => { const e = document.querySelector(".tm-win .tm-err"); return e && !e.hidden; }); await p.fill("#tmOne", "Sunny Shop"); await p.click(".tm-win >> text=Delete team"); await into(x, ""); await menu(x); await p.click('[data-tab="team"]'); await see("Bring back Sunny Shop", "#acCard"); await p.click('[data-sw^="undo:"]'); await into(x, s.t.id);
});
run("a phone: Business and Personal under the name, Team in the Owner's Settings, and one's own page in everybody's", busy, async (s, page) => {
  const x = await page(s.leo, { where: "phone", team: s.t }), row = (y, k) => y.p.locator('.ac-row[data-ac="' + k + '"]'), general = async (y) => { await y.p.click("#phYou .ph-gear"); await row(y, "general").click(); await row(y, "settings").waitFor(); }; await into(x, s.t.id); await menu(x, true); await x.p.waitForFunction(() => document.querySelectorAll(".ac-sheet .ac-who").length > 1); assert.equal(await x.p.locator(".ac-sheet .ac-who").count(), 3, "a Premium seat: their own and the two Standard ones"); await shot(x.p, "phone-menu"); await x.p.keyboard.press("Escape"); await x.p.waitForSelector(".ac-sheet", { state: "detached" });
  await general(x); assert.equal(await x.p.isVisible("#gfTabYou"), true); await row(x, "team-you").click(); await x.p.waitForSelector(".tm-page"); await x.p.goBack(); await row(x, "team-you").waitFor(); await x.p.click(".cd-set-back"); assert.equal(await row(x, "set-team").count(), 0, "Team is the Owner's"); await x.p.click(".cd-set-back"); await x.p.waitForSelector("#phYou .ph-gear", { state: "visible" });
  await menu(x, true); await sw(x, ""); await into(x, ""); await menu(x, true); assert.equal(await x.p.getAttribute('[data-tab="own"]', "aria-selected"), "true"); assert.equal(await x.p.getAttribute('[data-sw="own"]', "aria-current"), "true"); assert.equal(await x.p.locator("#gfPlaceMessages").count(), 0, "nothing of a team");
  const o = await page(s.ana, { where: "phone", team: s.t, at: "/settings/plan" }); await o.see("Usage by person", ".cd-set-main"); assert.doesNotMatch(await o.p.innerText(".cd-set-main"), /\$|Buy|Manage plan|Payment method|Invoices/, "nothing in the phone app leads to paying, for the admin too"); await o.ctx.close();
  const m = await page(s.mia, { where: "phone", team: s.t }); await into(m, s.t.id); await m.p.click("#gfTabYou"); await m.p.click("#phYou .ph-edit"); await m.see("Your profile in Sunny Shop"); await m.p.keyboard.press("Escape"); await m.p.waitForSelector(".tm-win", { state: "detached" }); assert.equal(await m.p.isVisible("#phYou"), true);
});
run("somebody who has just signed in with a code sees their team at once, with no reload", busy, async (s, page) => {
  const x = await page(null), { p, see, ctl } = x, me = s.mia, proof = await proofFor(s.w.env, "sid-" + me.name);
  ctl.map = (at) => (at === "/api/auth/signin" ? { body: { ok: true, ticket: "t", type: "email" } } : at === "/api/auth/verify" ? { body: { ok: true, session: { access_token: me.token, refresh_token: "r", expires_at: Date.now() + 9e8, user: { id: me.id, email: me.email } }, proof } } : null);
  await p.click("#lpSignin"); await p.fill("#gfMail", me.email); await p.keyboard.press("Enter"); await p.waitForSelector("#gfCode:visible"); await p.fill("#gfCode", "123456");
  await p.waitForSelector("#gfShell:not([hidden])"); await p.waitForFunction((id) => (window.gfTeam.list || { teams: [] }).teams.some((t) => t.id === id), s.t.id, { timeout: 8000 });
  await menu(x); await p.waitForSelector('[data-tab="team"]'); await sw(x, s.t.id); await into(x, s.t.id); await see("Sunny Shop");
});
run("an invite opened signed out: the sign-in at once, saying which email", shop, async (s, page) => {
  const jo = s.w.as("jo"), r = await s.ana.post("/team/" + s.t.id + "/invite", { emails: [jo.email], kind: "standard", pay: true }), u = new URL(r.d.sent[0].link), x = await page(jo, { at: "/" });
  await x.p.evaluate(() => { window.Auth.signOut().catch(() => {}); }); await x.p.waitForFunction(() => window.Auth && !window.Auth.isSignedIn()); await x.p.waitForTimeout(800);
  await x.p.goto("https://gofarther.test" + u.pathname + u.hash); await x.p.waitForSelector("#gfMail:visible"); await x.see("To join the team, sign in with the email the invite is for."); assert.ok(!x.p.url().includes("#")); await shot(x.p, "invite-signed-out");
  await x.p.goto("https://gofarther.test/"); await x.p.waitForTimeout(500); assert.ok(!(await x.text("body")).includes("To join the team"));
});
