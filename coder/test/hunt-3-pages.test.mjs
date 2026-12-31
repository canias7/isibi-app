// The teams' pages where something went wrong: a planned seat change, first invites without email, joining a team with rules, odd
// words, a slow or lost connection. The real page, sign-in script and Worker (team-page-kit.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { shop, open, shot, skip, done } from "./team-page-kit.mjs";
import { world } from "./team-fakes.mjs";

test.after(done);
const run = (name, make, f) => test(name, skip, async () => {
  const s = await make(), pages = [], page = async (who, o) => { const x = await open(s.w, who, o); pages.push(x); return x; };
  try { await f(s, page); for (const x of pages) { assert.deepEqual(x.errors, []); assert.deepEqual(await x.wide(), []); } } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); }
});
const APP = { more: { APP_ORIGIN: "https://gofarther.test" } };

for (const [where, dark] of [["web", false], ["web", true], ["small", false]]) run("a smaller seat from the next bill can be taken back: " + where + (dark ? "-dark" : ""), shop, async (s, page) => {
  await s.ana.post("/team/" + s.t.id + "/seat", { uid: s.leo.id, kind: "standard" }); assert.equal(s.w.stripe.bill(), 20000);
  const x = await page(s.ana, { where, dark, team: s.t, at: "/team/people" }); await x.see("Standard $25 from", ".tm-page"); await shot(x.p, "h3-keep-" + where + (dark ? "-dark" : "")); assert.deepEqual(await x.wide(), []);
  await x.p.click('[data-do="keep:' + s.leo.id + '"]'); await x.p.waitForFunction(() => !document.querySelector('[data-do^="keep:"]')); assert.equal(s.w.stripe.bill(), 30000);
  const m = await page(s.leo, { where, team: s.t, at: "/team/people" }); await m.see("Mia", ".tm-page"); assert.equal(await m.p.locator('[data-do^="keep:"]').count(), 0);
});
run("the first invites could not be emailed: their links are shown once the team opens", async () => { const w = world({ plans: false, free: "ana@shop.test", ...APP }); return { w, ana: w.as("ana") }; }, async (s, page) => {
  const x = await page(s.ana, { at: "/team/new" }), { p, see } = x; await see("Create a team", ".tm-page");
  // (The page asks for no emails before the team is there; the server still takes them with it.)
  await p.route("**/api/coder/team", (r) => (r.request().method() === "POST" ? r.fallback({ postData: JSON.stringify({ ...r.request().postDataJSON(), emails: ["leo@shop.test"] }) }) : r.fallback())); await p.click("text=Create the team");
  await see("Copy the link and send it yourself"); await p.waitForFunction(() => /^[0-9a-f]{12}$/.test(window.Auth.team())); const link = await p.inputValue("#tmL0"); assert.match(link, /^https:\/\/gofarther\.test\/team-invite#/); await shot(p, "h3-links"); await p.click("text=Done");
  const [team, secret] = link.split("#")[1].split("."); assert.equal((await s.w.as("leo").post("/team/join", { team, secret })).status, 200);
  await p.reload(); await p.waitForFunction(() => window.gfTeam && window.gfTeam.list); await p.waitForTimeout(300); assert.equal(await p.locator(".tm-win").count(), 0, "once");
});
for (const where of ["web", "small"]) run("joining a team that asks for two steps: in, and then asked for them: " + where, shop, async (s, page) => {
  const jo = s.w.as("jo"), r = await s.ana.post("/team/" + s.t.id + "/invite", { emails: [jo.email], kind: "standard", pay: true }), u = new URL(r.d.sent[0].link); s.w.env.TEAM.all.get(s.t.id).it.s.sec = { mfa: { on: true, also: false }, sso: {}, domains: [], events: [], resets: {} };
  const x = await page(jo, { where, at: u.pathname + u.hash }); await x.see("Join Sunny Shop", ".tm-first"); await x.p.click("#tmOneGo"); await x.p.waitForFunction((t) => window.Auth && window.Auth.team() === t, s.t.id); await x.see("two-step"); await shot(x.p, "h3-mfa-" + where);
});
run("odd names, a lost connection and two presses: words stay words, nothing is done twice", shop, async (s, page) => {
  const odd = '<b>"Ünï\' & שלום</b> 🎂', url = "/team/" + s.t.id; await s.ana.post(url + "/set", { name: odd }); await s.ana.post(url + "/skill", { name: "a-b", description: "<i>when</i>", body: "</textarea><b>x" });
  const x = await page(s.ana, { team: s.t, at: "/team/shared" }), { p, see } = x; await see("<i>when</i>", ".tm-page"); await p.click('[data-do="editskill:a-b"]'); assert.equal(await p.inputValue("#tm_body"), "</textarea><b>x"); assert.equal(await p.getAttribute("#tm_description", "maxlength"), "250");
  await p.fill("#tm_body", "b".repeat(20001)); await p.click(".tm-win >> text=Save"); await see("20,000 letters at most", ".tm-win"); assert.equal((await p.inputValue("#tm_body")).length, 20001, "what was written is still there"); await p.keyboard.press("Escape");
  await p.evaluate(() => window.gfTeam.show("team-people")); await see("Sam", ".tm-page"); await p.click('[data-do="invite"]'); await p.fill("#tmInv", "jo@shop.test"); x.ctl.down = true; const paid = s.w.stripe.total(); await p.click(".tm-win >> text=Buy 1 seat and invite"); await see("could not be reached", ".tm-win"); assert.equal(await p.inputValue("#tmInv"), "jo@shop.test"); x.ctl.down = false;
  await p.dblclick('.tm-win [data-win="0"]'); await see("Invite sent"); assert.equal(s.w.sent.filter((m) => m.to === "jo@shop.test").length, 1); assert.equal(s.w.stripe.total() - paid, 2500, "one seat");
  await p.keyboard.press("Escape"); await p.evaluate(() => window.gfTeam.show("set-team")); await see(odd.replace(/\s+/g, " "), ".tm-page"); await p.click('[data-do="delete"]'); await see("Delete " + odd + "?", ".tm-win"); await p.fill("#tmOne", odd); await p.evaluate(() => { window.before = 1; }); await p.click(".tm-win >> text=Delete team"); await p.waitForFunction(() => !window.before && window.Auth && window.Auth.team() === ""); // (the page starts anew then)
});
