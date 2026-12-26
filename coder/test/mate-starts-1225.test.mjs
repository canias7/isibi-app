// WHERE AN EMPTY MATE STARTS (2026-12-25; public/gloopys.js): "Cloud ▾" under the box of the empty screen. Mac and Windows pick between
// Cloud and Local; the website shows Local greyed; an app from before says to update; a phone has no button; after the first message it
// is the plain label. The real page; the server and the desktop app are stand-ins; no AI call.
//   STARTS_SHOTS=<folder> node --test test/mate-starts-1225.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";

const skip = { ...noPw, timeout: 120000 }, SHOTS = process.env.STARTS_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
/** The desktop app's part of the page. `mates`: its Mates on this computer, as gloopy-here.js gives them; kept over a reload. */
const app = ({ mates = true, off = false, platform = "darwin" } = {}) => `(() => {
  window.__did = []; const ok = async () => ({}), K = 't_here', all = () => JSON.parse(localStorage.getItem(K) || '[]'), put = (l) => localStorage.setItem(K, JSON.stringify(l));
  window.gofartherDesktop = { platform: '${platform}', local: { info: async () => ({ computer: 'Studio', computerId: '${"0123456789abcdef".repeat(2)}', platform: '${platform}', signedIn: true }), recent: async () => []${off ? ", gloopy: async () => ({ on: false, turnedOff: true })" : ""} },
    one: { voice: async () => ({ on: false }), onVoice() {}, place: async () => ({ place: 'assistant' }), go: async (to) => ({ place: to }), onPlace() {}, onQuiet() {}, squares: ok, setLook: ok, twoFactor: async () => ({ on: false }) } };
  if (${mates}) window.gfLocalGloopys = { list: async () => all(), browser() {},
    create: async (o) => { window.__did.push(['create', o]); if (window.__refuse) return { error: window.__refuse }; if (window.__wait) await window.__wait; const id = 'local-n' + (all().length + 1); put([...all(), { id, name: o.name, title: o.name, job: o.job, look: o.look, last: o.quiet ? '' : 'Hi, I am ' + o.name, at: Date.now(), status: 'idle', where: 'local' }]); return { id }; },
    edit: async (id, o) => { window.__did.push(['edit', id, o]); put(all().map((g) => (g.id === id ? { ...g, ...o } : g))); return { ok: true }; }, remove: async (id) => { window.__did.push(['remove', id]); put(all().filter((g) => g.id !== id)); return { ok: true }; } };
})();`;
/** The page on its empty Mate. `d`: the desktop app's part, or null for the website. */
async function open(d, { width = 1280, height = 800, touch = false, dark = false, ua, said = [] } = {}) {
  const main = { id: "gloopy-main", name: "Mate", look: { shape: "drip" }, status: "idle", at: 0, last: "", job: "" }, st = { events: said, last: "", posts: [] };
  const w = phoneApi({ chats: () => [], mates: [], answer: (k, b) => {
    if (k === "GET /gloopy" || k === "GET /gloopy/chats") { const g = { ...main, last: st.last }; return { ok: true, gloopy: g, chats: [g], browser: true, screen: true, cards: [], logins: [] }; }
    if (k === "GET /projects/gloopy-main") return { project: { ...main, title: main.name, kind: "gloopy", agent: "gloopy", turn: 0 }, events: st.events, messages: [], queue: [] };
    if (k.startsWith("POST ") || k.startsWith("DELETE ")) st.posts.push([k, b]);
    if (k === "POST /gloopy/chats/gloopy-main") { Object.assign(main, b); return { ok: true, project: main }; }
    const here = /^GET \/projects\/(local-n\d+)$/.exec(k); if (here) return { project: { id: here[1], name: main.name, title: main.name, look: main.look, here: true, kind: "gloopy", turn: 0, status: "idle" }, events: st.here || [], messages: [], queue: [] };
    return undefined;
  } });
  const x = await site(await browser(), { ready: false, width, height, touch, dark, ...(ua ? { ua } : {}), start: "/gloopy", api: w.api, scale: SHOTS ? 2 : 1, who: "u1", init: d ? app(d) : "" }), { page: p } = x;
  // (The app's own page asks whether this account has Mates as it starts; here it is asked for, and its place pressed.)
  const ready = async (id) => { await p.waitForFunction(() => window.GloopyView); await p.evaluate(() => window.GloopyView.attention()); if (d) await p.click('.gf-place[data-place="assistant"]'); await openFirst(p, id); };
  await ready();
  const items = () => p.$$eval(".gls-places button", (l) => l.map((b) => [b.dataset.to, b.innerText.trim().split("\n").filter(Boolean).join(": "), b.getAttribute("aria-checked"), b.getAttribute("aria-disabled")]));
  const names = () => p.$$eval("[data-gl]:not([data-gl=''])", (l) => l.map((b) => b.dataset.gl)), now = () => p.evaluate(() => window.GloopyView._state.project && window.GloopyView._state.project.id);
  return { ...x, p, st, ready, again: async (id) => { await p.reload(); await ready(id); }, items, names, now, shot: async (n) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + "/" + n + ".png" }); } }, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const CLOUD = "Cloud: Keeps working with your computer off", LOCAL = "Local: Works on this computer and its files", at = (p, t) => p.waitForFunction((w) => { const b = document.querySelector(".gls-pick"); return b && b.innerText.includes(w); }, t);

test("MS1 Mac and Windows: Local and back, by mouse and by keys; what is typed goes along; only the picked one is listed; nothing is deleted or moved; kept over a reload", skip, async () => {
  for (const platform of ["darwin", "win32"]) {
    const o = await open({ platform }), { p } = o; await at(p, "Cloud"); await p.fill("#gfGloopyApp #cdIn", "Sort my photos");
    await p.click(".gls-pick"); assert.deepEqual(await o.items(), [["cloud", CLOUD, "true", null], ["local", LOCAL, "false", null]]); assert.equal(await p.getAttribute(".gls-pick", "aria-expanded"), "true"); await o.shot("menu-" + platform);
    await p.click('.gls-places [data-to="local"]'); await at(p, "Local"); await p.waitForFunction(() => window.GloopyView._state.project.id === "local-n1");
    assert.deepEqual(await o.names(), ["local-n1"]); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "Sort my photos"); assert.equal(await p.locator("#gfGloopyApp .gls-line").count(), 1, "still the empty screen");
    assert.deepEqual(await p.evaluate(() => window.__did.map((x) => [x[0], x[1].name, x[1].look.shape, x[1].quiet])), [["create", "Mate", "drip", true]]);
    await p.focus(".gls-pick"); await p.keyboard.press("Enter"); await p.waitForSelector(".gls-places"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".gls-places").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.className), "gls-pick");
    await o.again("local-n1"); await at(p, "Local"); assert.deepEqual(await o.names(), ["local-n1"], "after a reload too");
    await p.focus(".gls-pick"); await p.keyboard.press("Enter"); await p.waitForSelector(".gls-places"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Enter"); await at(p, "Cloud"); await p.waitForFunction(() => window.GloopyView._state.project.id === "gloopy-main"); assert.deepEqual(await o.names(), ["gloopy-main"]);
    await p.click(".gls-pick"); await p.click('.gls-places [data-to="local"]'); await at(p, "Local"); await p.waitForFunction(() => window.GloopyView._state.project.id === "local-n1");
    assert.deepEqual(await p.evaluate(() => window.__did), [], "the same one again, not another"); assert.deepEqual(o.st.posts.filter(([k]) => /gloopy\/chats|DELETE/.test(k)), []);
    await o.end();
  }
});
test("MS2 the other one shows again once something is said in it; its changes go along with a pick", skip, async () => {
  const o = await open({}), { p } = o; await at(p, "Cloud"); await p.click(".gls-pick"); await p.click('.gls-places [data-to="local"]'); await at(p, "Local"); await p.waitForFunction(() => window.GloopyView._state.project.id === "local-n1");
  o.st.last = "Your parcel is here"; await p.evaluate(() => window.GloopyView.heard ? window.GloopyView.heard() : 0); await o.again("local-n1"); await p.waitForSelector('[data-gl="gloopy-main"]'); assert.deepEqual((await o.names()).sort(), ["gloopy-main", "local-n1"]);
  o.st.last = ""; await p.evaluate(() => { const l = JSON.parse(localStorage.t_here); l[0].name = l[0].title = "Rosa"; localStorage.t_here = JSON.stringify(l); }); await o.again("local-n1"); await at(p, "Local"); await p.click(".gls-pick"); await p.click('.gls-places [data-to="cloud"]'); await at(p, "Cloud");
  assert.deepEqual(o.st.posts.filter(([k]) => /gloopy\/chats/.test(k)).map(([k, b]) => [k, b.name]), [["POST /gloopy/chats/gloopy-main", "Rosa"]]); await o.end();
});
test("MS3 one that can't be made says why, and nothing changed; written to meanwhile, it stays where it is", skip, async () => {
  const o = await open({}), { p } = o; await at(p, "Cloud"); await p.evaluate(() => { window.__refuse = "Mate is turned off on this computer."; }); await p.fill("#gfGloopyApp #cdIn", "Hello"); await p.click(".gls-pick"); await p.click('.gls-places [data-to="local"]'); await p.waitForSelector('.gls-wh [role="alert"]');
  assert.match(await p.innerText('.gls-wh [role="alert"]'), /turned off on this computer/); assert.equal(await o.now(), "gloopy-main"); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "Hello"); assert.deepEqual(await o.names(), ["gloopy-main"]);
  await p.evaluate(() => { window.__refuse = ""; window.__wait = new Promise((r) => { window.__go = r; }); }); await p.click(".gls-pick"); await p.click('.gls-places [data-to="local"]'); await p.waitForSelector('.gls-pick[aria-busy="true"]');
  await p.evaluate(() => { const S = window.GloopyView._state; S.events = [{ type: "user", at: Date.now(), text: "Hello" }]; window.__go(); }); await p.waitForTimeout(500); assert.equal(await o.now(), "gloopy-main", "it stays open"); assert.ok((await o.names()).includes("gloopy-main")); await o.end();
});
test("MS4 after the first message: the plain label, as before", skip, async () => {
  const said = [{ type: "user", at: Date.now(), text: "Hi" }, { type: "done", at: Date.now(), text: "Hello!" }], o = await open({}, { said }), { p } = o; await p.waitForFunction(() => /Hello!/.test(document.querySelector("#gfGloopyApp").innerText)); assert.equal(await p.locator(".gls-pick").count(), 0); assert.equal((await p.innerText("#gfGloopyApp .gls-wh")).trim(), "Cloud"); await o.end();
  for (const phone of [false, true]) { // (the website says it too, on a computer; a phone does not)
    const w = await open(null, { said, ...(phone ? { width: 393, height: 852, touch: true } : {}) }); await w.p.waitForFunction(() => /Hello!/.test(document.querySelector("#gfGloopyApp").innerText)); assert.equal(await w.p.locator("#gfGloopyApp .gls-wh:visible").count(), phone ? 0 : 1);
    if (!phone) { const l = await w.p.locator("#gfGloopyApp .gls-wh").boundingBox(), f = await w.p.locator("#gfGloopyApp .cd-compose").boundingBox(); assert.equal((await w.p.innerText("#gfGloopyApp .gls-wh")).trim(), "Cloud"); assert.ok(l.y >= f.y + f.height - 1 && l.y + l.height <= 800, "under the box"); await w.shot("chat-web"); } await w.end();
  }
});
test("MS5 the website: Local is greyed with why, reached by the keys and never picked; New Mate says the same; light, dark and a short window", skip, async () => {
  for (const o0 of [{}, { dark: true }, { height: 420 }]) {
    const o = await open(null, o0), { p } = o; await at(p, "Cloud"); await p.click(".gls-pick"); assert.deepEqual(await o.items(), [["cloud", CLOUD, "true", null], ["local", "Local: Only in the desktop apps", "false", "true"]]);
    const r = await p.locator(".gls-places").boundingBox(); assert.ok(r.y >= 0 && r.y + r.height <= (o0.height || 800), JSON.stringify(r)); await o.shot("menu-web" + (o0.dark ? "-dark" : o0.height ? "-short" : ""));
    await p.keyboard.press("ArrowDown"); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), "local"); await p.keyboard.press("Enter"); await p.click('.gls-places [data-to="local"]', { force: true }); await p.waitForTimeout(150); assert.equal(await o.now(), "gloopy-main"); assert.match(await p.innerText(".gls-pick"), /Cloud/); await p.keyboard.press("Escape");
    await p.click("#glsNew"); await p.waitForTimeout(100); await p.evaluate(() => { const b = document.querySelector('[data-new="mate"]'); if (b) b.click(); }); await p.waitForSelector("#glsName"); assert.deepEqual(await p.$$eval('[name="glsWhere"]', (l) => l.map((x) => [x.value, x.checked, x.disabled])), [["cloud", true, false], ["local", false, true]]); assert.match(await p.innerText(".gls-seg"), /only in the desktop apps/); await o.end();
  }
});
test("MS6 a desktop app without Mates on the computer: greyed, to update it; one where that is turned off: not on yet", skip, async () => {
  for (const [d, why] of [[{ mates: false }, "Update the app to use this"], [{ mates: false, off: true }, "Not on yet"]]) { const o = await open(d), { p } = o; await at(p, "Cloud"); await p.waitForTimeout(500); await p.click(".gls-pick"); assert.deepEqual((await o.items())[1], ["local", "Local: " + why, "false", "true"]); await o.end(); }
});
test("MS7 phones, the apps and the website at a phone's width: no button and no label", skip, async () => {
  for (const ua of [undefined, "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 GoFartherApp/1.1.0"]) { const o = await open(null, { width: 393, height: 852, touch: true, ua }), { p } = o; await p.waitForSelector("#gfGloopyApp .gls-line"); assert.equal(await p.locator(".gls-pick, .gls-wh").count(), 0); await o.end(); }
});
