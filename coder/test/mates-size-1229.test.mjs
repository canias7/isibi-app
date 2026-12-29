// MATES AT CODER'S SIZE ON A COMPUTER, THE CHAT'S LOADING, AND A PAGE THAT NEVER SCROLLS (2026-12-29; public/gloopys.css, coder.css,
// app.css). The real page; the server is a stand-in. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 90000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const T = Date.now() - 60e3, EV = [{ type: "user", at: T, text: "Find flights to Austin" }, { type: "done", at: T + 5, text: "Best one is $218." }];
async function open(o = {}) {
  const w = phoneApi({ answer: (k) => (k === "GET /projects/gloopy-rosa" ? { project: { id: "gloopy-rosa", name: "Rosa", title: "Rosa", look: { shape: "cat" }, kind: "gloopy", agent: "gloopy", turn: 1, status: "idle" }, events: EV, messages: [], queue: [] } : undefined) });
  const x = await site(await browser(), { ready: false, width: 1280, height: 800, touch: false, scale: 1, start: "/gloopy", api: w.api, ...o }), { page: p } = x;
  await p.waitForSelector("#gfGloopyApp.gls #cdForm"); await p.waitForSelector('[data-gl="gloopy-rosa"]', { state: "attached" }); await p.evaluate(() => window.GloopyView.show("gloopy-rosa"));
  await p.waitForFunction(() => document.querySelector("#gfGloopyApp").innerText.includes("Best one is $218.")); await p.waitForTimeout(300);
  const at = (s) => p.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((y) => y.getBoundingClientRect().width), r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(e).fontSize]; }, s);
  return { ...x, p, at, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const G = "#gfGloopyApp ";
test("SZ1 on a computer: the text is 15, the round buttons 32; on a phone they stay big enough for a finger", skip, async () => {
  const c = await open();
  for (const s of [G + ".cd-ai", G + ".cd-user > .cd-bubble", G + ".cd-compose textarea", ".gls-nv button", ".gls-bot"]) assert.equal((await c.at(s))[2], "15px", s);
  for (const s of [G + ".cd-attach", G + ".gls-head .gls-pc", ".gf-sidetop .gf-rb"]) assert.deepEqual((await c.at(s)).slice(0, 2), [32, 32], s);
  assert.equal((await c.at(G + ".cd-compose"))[1], 50); await c.end();
  const f = await open({ width: 390, height: 844, touch: true });
  assert.ok((await f.at(G + ".cd-attach"))[0] >= 40); assert.equal((await f.at(G + ".cd-ai"))[2], "16.5px"); await f.end();
});
test("SZ2 a chat that is loading: a round ring and the word, in the middle", skip, async () => {
  const { p, end } = await open();
  const r = await p.evaluate(() => { const L = document.querySelector("#gfGloopyApp .cd-log"); L.innerHTML = '<div class="cd-loading-chat"><span class="cd-spin"></span> Loading…</div>'; const s = L.querySelector(".cd-spin"), d = L.firstChild.getBoundingClientRect(); return { w: s.offsetWidth, h: s.offsetHeight, at: getComputedStyle(L.firstChild).justifyContent, tall: d.height > 200 }; });
  assert.deepEqual(r, { w: 12, h: 12, at: "center", tall: true }); await end();
});
test("SZ3 something out of its place in a long chat never makes the page itself scroll", skip, async () => {
  const { p, end } = await open();
  const r = await p.evaluate(() => { const e = document.createElement("i"); e.style.cssText = "position:absolute;top:1500px;width:1px;height:1px"; document.querySelector("#gfGloopyApp .cd-log").append(e); scrollTo(0, 9999); return [document.documentElement.scrollHeight, scrollY]; });
  assert.deepEqual(r, [800, 0]); await end();
});
