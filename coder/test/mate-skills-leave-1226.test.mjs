// MATES' SKILLS: FILES DROPPED, A SECOND WHOLE SKILL, AND WHAT LEAVES THE PAGE BY ITSELF (2026-12-26; mate-skills.js, one-view.js, app.js gfPick,
// auth.js goTo and turn): the desktop app's place, a team, another account. The real page and, for teams and accounts, the real sign-in script.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { mateSkills } from "./fixtures/mate-skills-fake.mjs";
import { phoneApi, GROUPS } from "./fixtures/phone-list.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import * as K from "./team-page-kit.mjs";
let B = null; after(async () => { await done(); await K.done(); if (B) await B.close(); });
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => { const all = [], keep = (x) => { x.p.setDefaultTimeout(8000); all.push(x); return x; }; try { await f(async (o) => keep(await open(o)), keep); for (const x of all) assert.deepEqual(x.errors, []); } finally { for (const x of all) { await x.ctx.close().catch(() => {}); if (x.w) x.w.end(); } } });
const EDIT = '[data-mks="edit"]', wait = (p, ms = 300) => p.waitForTimeout(ms), names = (p) => p.$$eval(".mks-f:not(.mks-af) b", (l) => l.map((e) => e.textContent)), up = (p, n) => p.waitForSelector('.mks-f:not(.is-up):has(b:text-is("' + n + '"))'), toast = (p, t) => p.waitForSelector('.mks-toast:has-text("' + t + '")');
/** Files dragged over `sel`, and dropped there unless `over`: a name, or [name, bytes, folder]. → each event was kept from the browser. */
const drag = (p, sel, files, over) => p.$eval(sel, (e, [l, over]) => {
  const d = new DataTransfer(); for (const f of l) { const [n, size, dir] = [].concat(f); d.items.add(new File([new Uint8Array(size || 5)], n)); if (dir) { const i = d.items[d.items.length - 1]; Object.getPrototypeOf(i).webkitGetAsEntry = function () { const f = this.getAsFile(); return { isDirectory: f && f.name === n, name: n }; }; } }
  return (over ? ["dragenter", "dragover"] : ["dragenter", "dragover", "drop"]).map((k) => { const x = new DragEvent(k, { dataTransfer: d, bubbles: true, cancelable: true }); e.dispatchEvent(x); return x.defaultPrevented; });
}, [files, !!over]);
const whole = (o = {}) => ({ on: async (k, b, u) => { const n = u.searchParams.get("name") || ""; if (/read$/.test(k) && /\.md$/.test(n)) { if (o.slow) await o.slow; const x = n.slice(0, -3); return { ok: true, name: x, when: "", text: "From " + x, files: (o.files || [x + ".py", "both.txt"]).map((f) => ({ id: x + f, name: f, size: 9, kind: "Script" })) }; } } });

T("ML1 files dropped on New skill are added as Add files adds them: the same limits and words, a whole skill asks first, a folder is said", async (go) => {
  const { p } = await go(whole()); await p.click(".mks-new"); assert.deepEqual(await drag(p, "#mks-name", ["a.pdf"], true), [true, true]); await p.waitForSelector(".is-new .mks-drop, .is-new.mks-drop"); await p.waitForSelector(".mks-drop", { state: "detached" }); assert.equal(await p.locator(".mks-f").count(), 0);
  assert.deepEqual(await drag(p, ".is-new h2", ["a.pdf", ["big.pdf", 11 * 1048576], "a.pdf", ["Trips", 0, true]]), [true, true, true]); await up(p, "a"); assert.deepEqual(await names(p), ["a"]); assert.equal(await p.locator(".mks-drop").count(), 0);
  const e = await p.innerText(".is-new .mks-ferr"); assert.match(e, /big\.pdf.* was not added: it is 11 MB, and a file can be up to 10 MB/); assert.match(e, /a\.pdf.* was not added: there is a file with that name already/); assert.match(e, /Trips.* was not added: it is a folder/);
  await p.fill("#mks-text", "Mine"); await drag(p, ".mks-veil.is-new", ["Rent.md"]); await p.waitForSelector('.is-ask:has-text("Fill in from")'); await drag(p, ".is-ask", ["b.pdf"]); await toast(p, "Answer the question first"); await p.click("[data-no]"); await up(p, "Rent"); assert.equal(await p.inputValue("#mks-text"), "Mine"); assert.deepEqual(await names(p), ["a", "Rent"]);
});
T("ML2 dropped while editing: added and saved; while it is saving, not", async (go) => {
  let let1; const slow = new Promise((r) => { let1 = r; }), { p, g, skill } = await go({ on: async (k) => { if (/^PUT/.test(k)) await slow; } }); await skill("Trip planner"); await p.click(EDIT); await drag(p, "#mks-text", ["Plan.txt"], true); await p.waitForSelector(".mks-form.mks-drop"); await drag(p, "#mks-text", ["Plan.txt"]); await up(p, "Plan"); assert.equal(await p.inputValue("#mks-text"), "Do it.");
  await p.click('[data-mks="save"]'); await drag(p, ".mks-form", ["Late.txt"]); await toast(p, "One moment"); let1(); await p.waitForSelector(".mks-hd"); assert.deepEqual(g.skills.find((s) => s.id === "s1").files.map((f) => f.name), ["Plan.txt"]);
});
T("ML3 dropped anywhere else while Skills is open: never opened by the browser, and a word says where they go", async (go) => {
  const { p, g, skill } = await go(), url = p.url(); for (const s of [".mks-rows", ".gf-side, #gfSideWrap"]) { assert.deepEqual(await drag(p, s, ["a.pdf"]), [true, true, true]); await toast(p, "open New skill or edit one of yours"); await p.evaluate(() => document.querySelector(".mks-toast").remove()); }
  await skill("Trip planner"); await drag(p, ".mks-tx", ["a.pdf"]); await toast(p, "open New skill"); await p.click(EDIT); await drag(p, "#gfSideWrap", ["a.pdf"]); await toast(p, "Drop the files on the skill you are editing"); await wait(p); assert.deepEqual(await names(p), []); assert.equal(g.posts.length, 0); assert.equal(p.url(), url);
});
T("ML4 a second whole skill takes the first one's files away with its words; the ones the person added stay, also under the same name", async (go) => {
  const { p, pick } = await go(whole()), l = async () => (await names(p)).sort().join(); await p.click(".mks-new"); await pick("[data-addf]", ["One.md", "mine.pdf"]); await up(p, "mine"); assert.equal(await l(), "One,both,mine");
  await pick("[data-addf]", ["Two.md"]); await p.click("[data-no]"); await up(p, "Two"); assert.equal(await l(), "One,Two,both,mine", "kept: nothing goes"); assert.equal(await p.inputValue("#mks-text"), "From One"); await p.click('[aria-label="Remove Two.md"]');
  await p.click('[aria-label="Remove both.txt"]'); await pick("[data-addf]", ["both.txt"]); await up(p, "both"); await pick("[data-addf]", ["Two.md"]); await p.click("[data-yes]"); await p.waitForFunction(() => document.querySelector("#mks-text").value === "From Two"); assert.equal(await l(), "Two,both,mine"); assert.match(await p.innerText(".is-new .mks-ferr"), /both\.txt.* was not added: there is a file with that name already/);
  assert.match(await p.innerHTML(".is-new .mks-files"), /data-drop="k[^"]+" aria-label="Remove both\.txt"/, "the person's own one");
});

/** Skills in the desktop app's layout, on Mates. */
const app = async (keep) => {
  B = B || await chromium.launch(); const g = mateSkills(), base = phoneApi({ groups: GROUPS }).api, x = keep(await oneSite(B, { dark: false, place: "assistant", gloopy: {} })), { p } = x; await serve(p, g, base);
  await p.reload(); await p.waitForSelector("html[data-place='assistant'] #glsPlug"); await p.click("#glsPlug"); await p.waitForSelector(".mks-row"); return { ...x, g, calls: () => p.evaluate(() => window.__one.calls.filter((c) => c[0] === "go").map((c) => c[1])), place: (id) => p.evaluate((i) => window.__one.place(i, 0), id), now: () => p.evaluate(() => document.documentElement.dataset.place) };
};
const serve = (p, g, base) => p.route("**/api/coder/**", async (r) => { const q = r.request(), u = new URL(q.url()); let b = {}; try { b = q.postDataJSON() || {}; } catch { /* a file */ } const k = q.method() + " " + u.pathname; let a = await g.api(k, b, u); if (a === undefined && /\/(gloopy|projects\/(gloopy|group)-)/.test(u.pathname)) a = await base(k, b, u); if (a === undefined) return r.fallback(); const [s, d] = Array.isArray(a) ? a : [200, a]; return r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(d) }); });
const typed = async (p) => { await p.click(".mks-new"); await p.fill("#mks-text", "Not saved yet"); }, still = async (p) => { assert.equal(await p.locator(".is-ask").count(), 0); assert.equal(await p.inputValue("#mks-text"), "Not saved yet"); };

T("ML5 the desktop app changes the place by itself: asked first; staying tells the app, leaving goes; back where one is, the question goes", async (_, keep) => {
  const { p, place, now, calls } = await app(keep); await typed(p); await place("coder"); await p.waitForSelector(".is-ask"); assert.equal(await now(), "assistant"); await p.click("[data-no]"); await wait(p); await still(p); assert.deepEqual(await calls(), ["assistant"]); assert.equal(await now(), "assistant");
  await place("coder"); await p.waitForSelector(".is-ask"); await place("screen"); await place("assistant"); await wait(p); await still(p); await place("coder"); await place("coder"); await p.waitForSelector(".is-ask"); assert.equal(await p.locator(".is-ask").count(), 1);
  await p.click("[data-yes]"); await p.waitForFunction(() => document.documentElement.dataset.place === "coder"); await wait(p); assert.equal(await p.locator(".mks-veil, .mks-page").count(), 0); assert.equal(await p.isVisible("#gfApp"), true); assert.deepEqual(await calls(), ["assistant"]);
  await place("assistant"); await wait(p); assert.equal(await now(), "assistant"); assert.equal(await p.isVisible("#gfGloopyApp"), true);
});
T("ML6 a chat's notification opens Coder, or the page picks the other agent: asked once; saved words are not asked about", async (go, keep) => {
  const { p, now, calls } = await app(keep); await typed(p); await p.evaluate(() => { window.gfOne.to("coder"); window.gfPick("coder"); }); await p.waitForSelector(".is-ask"); assert.equal(await p.locator(".is-ask").count(), 1); await p.click("[data-no]"); await wait(p); await still(p); assert.equal(await now(), "assistant"); assert.equal((await calls()).at(-1), "assistant");
  await p.evaluate(() => { window.gfOne.to("coder"); window.gfPick("coder"); }); await p.click("[data-yes]"); await wait(p); assert.equal(await now(), "coder"); assert.equal(await p.isVisible("#gfApp"), true); assert.equal(await p.locator(".mks-page").count(), 0);
  const w = await go(); await typed(w.p); await w.p.evaluate(() => { window.gfPick("coder"); }); await w.p.waitForSelector(".is-ask"); await w.p.click("[data-no]"); await still(w.p); await w.p.evaluate(() => { window.gfPick("coder"); }); await w.p.click("[data-yes]"); await w.p.waitForSelector("#gfApp:not([hidden])", { state: "attached" }); assert.equal(await w.p.locator(".mks-page").count(), 0);
  const c = await go(); await c.p.evaluate(() => { window.gfPick("coder"); }); assert.equal(await c.p.locator(".mks-page, .is-ask").count(), 0, "nothing typed: at once");
});

/** Skills with the real sign-in script, for somebody in a team, who is now in Personal. `desk`: in the desktop app. */
const member = async (keep, desk) => {
  const s = await K.shop(); await s.agree("mia"); const x = keep(Object.assign(await K.open(s.w, s.mia), { w: s.w })), { p } = x, g = mateSkills(); await serve(p, g, phoneApi({ groups: GROUPS }).api);
  if (desk) await x.ctx.addInitScript(([v, t, n]) => { const at = () => sessionStorage.getItem("d_at") || "", who = () => sessionStorage.getItem("d_who") || v.user.id, get = () => (who() === "none" ? null : at() ? { ...v, user: { ...v.user, id: t.place }, place: { id: t.id, uid: t.place, person: v.user.id } } : { ...v, user: { ...v.user, id: who() } }); let tell = () => {}; window.turnTo = (id) => { sessionStorage.setItem("d_who", id); tell(get()); }; window.sets = []; window.gofartherDesktop = { account: { get: async () => get(), refresh: async () => get(), onChange: (f) => { tell = f; }, signOut: async () => true, mfa: async () => true, setPlace: async (id, stop) => { window.sets.push(id); if (n && !stop) return { ask: n }; sessionStorage.setItem("d_at", id); tell(get()); return { ok: true }; } } }; },
    [await p.evaluate(() => JSON.parse(localStorage.getItem("gf_session_v1"))), { id: s.t.id, place: s.at.mia.place }, desk === true ? 0 : desk]);
  await p.goto("https://gofarther.test/gloopy/plugins/skills"); await p.waitForSelector(".mks-row"); await p.waitForSelector("#tmMe:not([hidden])", { state: "attached" }); p.on("dialog", (d) => { x.native = (x.native || 0) + 1; void d.accept(); });
  return Object.assign(x, { g, s, team: () => p.evaluate(() => window.Auth.team()), to: async () => { await p.click("#gfEmail"); await p.click('#acCard [data-tab="team"]'); assert.equal(await p.locator(".is-ask").count(), 0, "a tab of the card leads nowhere"); await p.click('[data-sw="team:' + s.t.id + '"]'); } });
};
T("ML7 going to a team: asked before anything changes; staying stays in the place one was in, leaving goes there, with no second question", async (_, keep) => {
  const x = await member(keep), { p, skill } = x, id = x.s.t.id; await p.click(".mks-n"); await p.click(EDIT); await p.fill("#mks-text", "Not saved yet"); await x.to(); await p.waitForSelector(".is-ask"); assert.equal(await x.team(), ""); assert.equal(await p.locator("#acCard").count(), 0); await p.click("[data-no]"); await wait(p); await still(p); assert.equal(await x.team(), ""); assert.equal(await p.evaluate(() => (sessionStorage.getItem("gf_in_team") || "null")), "null");
  await p.click('[data-mks="save"]'); await p.waitForSelector(".mks-hd"); assert.equal(x.g.skills.find((s) => s.text === "Not saved yet").rev, 2); await p.click(EDIT); await p.fill("#mks-text", "Again"); await x.to(); await p.click("[data-yes]"); await p.waitForFunction((t) => window.Auth && window.Auth.team() === t && !document.querySelector(".mks-page"), id); assert.equal(x.native, undefined);
});
T("ML8 the desktop app, going to a team with a job working: asked about the words, then the job; staying at either keeps both", async (_, keep) => {
  const x = await member(keep, 1), { p } = x, id = x.s.t.id, sets = () => p.evaluate(() => window.sets); await p.click(".mks-n"); await p.click(EDIT); await p.fill("#mks-text", "Not saved yet"); await x.to(); await p.click("[data-no]"); await wait(p); await still(p); assert.deepEqual(await sets(), []);
  await x.to(); await p.click("[data-yes]"); await p.waitForSelector(".tm-win:has-text('1 job is still working')"); await p.click(".tm-win >> text=Stay"); await wait(p); await still(p); assert.equal(await x.team(), "");
  await x.to(); await p.click("[data-yes]"); await p.click('.tm-win [data-win="0"]'); await p.waitForFunction((t) => window.Auth && window.Auth.team() === t && !document.querySelector(".mks-page"), id);
});
T("ML9 another account signed in from another tab: asked; staying keeps the words to copy and saves nothing for the other account; let go of, the page is the new account's", async (_, keep) => {
  const x = await member(keep), { p } = x, y = await x.ctx.newPage(); await y.goto("https://gofarther.test/auth.js"); const was = await y.evaluate(() => localStorage.getItem("gf_session_v1")), leo = JSON.stringify({ ...JSON.parse(was), access_token: x.s.leo.token, user: { id: x.s.leo.id, email: x.s.leo.email } }), sign = (v) => y.evaluate((s) => (s ? localStorage.setItem("gf_session_v1", s) : localStorage.removeItem("gf_session_v1")), v), kept = () => y.evaluate(() => JSON.parse(localStorage.getItem("gf_session_v1") || "{}").user);
  await typed(p); await p.fill("#mks-name", "Mine"); await sign(leo); await p.waitForSelector('.is-ask:has-text("Another account is signed in now")'); await p.click("[data-no]"); await still(p); await p.click("[data-save]"); await p.waitForSelector('.is-new .mks-ferr:has-text("not signed in to this account any more")'); await still(p); assert.equal(x.g.posts.length, 0); assert.equal((await kept()).id, x.s.leo.id, "the other account stays signed in");
  await sign(was); await wait(p); await p.click("[data-save]"); await p.waitForSelector(".mks-toast"); assert.equal(x.g.skills.at(-1).name, "Mine", "the same person again: saved");
  await typed(p); await sign(""); await p.waitForSelector('.is-ask:has-text("You are signed out now")'); await sign(was); await wait(p); await still(p); await sign(leo); await p.click("[data-no]"); await p.click(".is-new [data-x]"); await p.click("[data-yes]"); await p.waitForFunction((i) => window.Auth && window.Auth.userId() === i && !document.querySelector(".mks-veil"), x.s.leo.id); assert.equal(x.native, undefined);
});
T("ML10 the desktop app with another account: asked by the page itself, and leaving loads it", async (_, keep) => {
  const x = await member(keep, true), { p } = x, turn = (i) => p.evaluate((v) => window.turnTo(v), i); await typed(p); await turn(x.s.leo.id); await p.waitForSelector(".is-ask"); assert.equal(x.native, undefined); await p.click("[data-no]"); await still(p); await turn(x.s.mia.id); await turn(x.s.leo.id); await p.click("[data-yes]"); await p.waitForFunction((i) => window.Auth && window.Auth.userId() === i && !document.querySelector(".mks-veil"), x.s.leo.id); assert.equal(x.native, undefined);
  await p.goto("https://gofarther.test/gloopy/plugins/skills"); await typed(p); await p.reload(); await p.waitForSelector(".mks-row"); assert.equal(x.native, undefined, "the app's window asks nothing, so it is never held");
});
