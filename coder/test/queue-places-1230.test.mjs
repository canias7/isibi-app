// WORDS NOT SENT YET, AND PERSONAL OR A TEAM (2026-12-30): what is typed in one is never in the other's box, and is there again when the person comes back.
// The real page and the real Worker (team-page-kit.mjs). No network, no AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { skip, shop, open, done } from "./team-page-kit.mjs";
test.after(done);
const IN = "#gfApp #cdNlIn", box = (x) => x.p.inputValue(IN);
const to = async (x, t) => { await x.p.evaluate((v) => { void window.Auth.goTo(v); }, t ? { id: t.id, place: t.place } : null); await x.p.waitForFunction((v) => window.Auth && window.Auth.team() === v && window.CoderView && window.CoderView._state.who === window.Auth.userId(), t ? t.id : "", { timeout: 20000 }); await x.p.waitForSelector(IN); await x.p.waitForTimeout(300); };
// (The desktop app holds the session, and where the person is: as in team-page.test.mjs.)
const desk = (x, t, me) => x.ctx.addInitScript(([t, me]) => {
  if (!sessionStorage.getItem("d_s")) sessionStorage.setItem("d_s", localStorage.getItem("gf_session_v1")); Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " GoFartherDesktop/1.0" });
  const at = () => sessionStorage.getItem("d_at") || "", get = () => { const v = JSON.parse(sessionStorage.getItem("d_s")); return at() ? { ...v, proof: v.proof + "~" + t.id, user: { ...v.user, id: t.place }, place: { id: t.id, uid: t.place, person: me } } : v; };
  window.gofartherDesktop = { account: { get: async () => get(), refresh: async () => get(), onChange() {}, signOut: async () => true, mfa: async () => true, setPlace: async (id) => { sessionStorage.setItem("d_at", id); return { ok: true }; } } };
}, [{ id: t.id, place: t.place }, me]);
for (const where of ["web", "phone", "desktop"]) test(where + ": the words typed in Personal are not in the team's box, nor the other way round; each is there again on the way back", skip, async () => {
  const s = await shop(), x = await open(s.w, s.ana, { where: where === "desktop" ? "web" : where }), t = s.at.ana; if (where === "desktop") await desk(x, t, s.ana.id);
  x.ctl.map = (at, m) => (at === "/api/coder/projects" && m === "GET" ? { body: { projects: [], cloud: true } } : null); await x.p.reload(); // (cloud chats on)
  await x.p.waitForFunction(() => window.CoderView && window.CoderView._state.who); await x.p.waitForSelector(IN); await x.p.fill(IN, "for me alone");
  await to(x, t); assert.equal(await box(x), "", "not in the team's"); await x.p.fill(IN, "for the team");
  await to(x, null); assert.equal(await box(x), "for me alone"); await to(x, t); assert.equal(await box(x), "for the team"); await to(x, null); assert.equal(await box(x), "for me alone");
  if (where !== "web") { await x.p.evaluate(() => { for (const k of ["gf_place", "gf_place_mate"]) sessionStorage.removeItem(k); window.gfLeft = true; }); await to(x, t); assert.equal(await box(x), "for the team", "and in an app opened again"); }
  await x.p.waitForTimeout(1200); await x.p.evaluate(() => window.Auth.signOut()); assert.deepEqual(await x.p.evaluate(() => [localStorage, sessionStorage].flatMap((s) => Object.keys(s).filter((k) => /for (me alone|the team)/.test(s.getItem(k)) && k !== "gf_place"))), [], "signed out: none is kept for either");
  assert.deepEqual(x.errors, []); await x.ctx.close();
});
