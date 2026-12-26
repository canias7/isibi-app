// THE FIRST MESSAGE TO A MATE (2026-12-26): it is on screen with the working dots in the moment Send is pressed, however long its
// computer takes, and also while its chat is still being read, when it used to do nothing. A chat that can't be read, or another one
// opened first, has it back in its box. The page in a real browser with made-up answers; no AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), TR = "gloopy-chat-travel000001", MO = "gloopy-chat-money0000001";
let B = null; test.after(async () => { if (B) await B.close(); });
async function run(o, f) {
  B = B || await chromium.launch();
  const s = await oneSite(B, { dark: false, gloopy: {}, ...(o.phone ? { on: false, web: true, width: 390, height: 844, touch: true } : {}) }), { p } = s, g = gloopys(), x = { ...s, g, slow: { get: 0, message: 0 }, bad: {}, said: [] };
  p.setDefaultTimeout(15000);
  await g.route(p);
  await p.route(/\/api\/coder\/projects\/gloopy-[^/?]+(\/message)?(\?|$)/, async (r) => {
    const q = r.request(), id = new URL(q.url()).pathname.split("/")[4], msg = q.url().includes("/message");
    if (!msg && q.method() !== "GET") return r.fallback();
    await sleep(msg ? x.slow.message : x.slow.get);
    if (!msg) return x.bad.get ? r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"The stand-in said no."}' }) : r.fallback();
    const b = q.postDataJSON(), c = g.chats.find((y) => y.id === id); x.said.push([id, b.text, (b.images || []).length]);
    const json = (y) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(y) });
    if (c.status === "running") { (c.q = c.q || []).push({ qid: "q" + x.said.length, text: b.text }); return json({ ok: true, queued: true, queue: c.q }); }
    Object.assign(c, { status: "running", turn: 1 }); g.events[id] = [...(g.events[id] || []), { type: "user", at: Date.now(), text: b.text }]; return json({ ok: true, project: c });
  });
  await p.evaluate(() => window.GloopyView.attention());
  if (o.phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm");
  x.show = (id) => p.evaluate((i) => { window.GloopyView.show(i); }, id);
  x.press = (t) => p.evaluate((t) => { const R = document.querySelector("#gfGloopyApp"), b = R.querySelector("#cdIn"); b.focus(); b.value = t; b.dispatchEvent(new Event("input", { bubbles: true })); R.querySelector("#cdForm").requestSubmit(); return { mine: [...R.querySelectorAll("#cdLog .cd-user .cd-bubble")].map((e) => e.textContent.trim()).filter((v) => v.includes(t)).length, dots: !!R.querySelector("#cdLog .gls-dots, #cdLog .cd-thinkline, #cdLog [class*=dots]"), box: R.querySelector("#cdIn").value, load: !!R.querySelector(".cd-loading-chat") }; }, t);
  x.box = () => p.inputValue("#gfGloopyApp #cdIn"); x.log = () => p.innerText("#gfGloopyApp #cdLog");
  x.until = async (f, what) => { for (let i = 0; i < 300; i++) { if (await f()) return; await sleep(50); } assert.fail("waited in vain: " + what); };
  try { await f(x); assert.deepEqual(s.errors, []); } finally { await s.ctx.close(); }
}
const NOW = { mine: 1, dots: true, box: "", load: false };

for (const phone of [false, true]) test("H21-M1 " + (phone ? "a phone" : "the desktop app") + ": to a new Mate, and to one whose chat is still being read, everything 3 s late: shown at once, once, and sent", skip, () => run({ phone }, async (x) => {
  const { p } = x;
  await x.show(MAIN); await p.waitForFunction((id) => { const S = window.GloopyView._state; return S && S.project && S.project.id === id; }, MAIN); x.slow.message = 3000; x.slow.get = 3000;
  assert.deepEqual(await x.press("Hello new one"), NOW); await x.until(() => x.said.length === 1, "the message");
  await x.show(MO); await sleep(100); assert.deepEqual(await x.press("Add the new ones too"), NOW);
  await p.fill("#gfGloopyApp #cdIn", "And June"); await p.press("#gfGloopyApp #cdIn", "Enter"); assert.match(await x.log(), /And June/); await p.fill("#gfGloopyApp #cdIn", "half");
  await x.until(() => x.said.length === 3, "both"); await sleep(600);
  assert.deepEqual(x.said.map((s) => s.slice(0, 2)), [[MAIN, "Hello new one"], [MO, "Add the new ones too"], [MO, "And June"]]);
  const t = await x.log(); assert.match(t, /Add up the receipts/); assert.equal(t.split("Add the new ones too").length, 2); assert.equal(t.split("And June").length, 2); assert.equal(await x.box(), "half");
}));

test("H21-M2 its chat can't be read, or another one is opened first: the words are back in its box and nothing was sent", skip, () => run({}, async (x) => {
  const { p } = x;
  x.slow.get = 700; x.bad.get = true; await x.show(MO); await sleep(100); assert.deepEqual(await x.press("Keep these words"), NOW);
  await p.waitForFunction(() => /said no/.test(document.querySelector("#gfGloopyApp").innerText)); assert.equal((await p.evaluate(() => { const S = window.GloopyView._state, b = document.querySelector("#gfGloopyApp #cdIn"); return b ? b.value : S.draft; })), "Keep these words");
  x.bad.get = false; await x.show(TR); await p.waitForFunction(() => /nonstop/.test(document.querySelector("#gfGloopyApp #cdLog").innerText)); assert.equal(await x.box(), "");
  await x.show(MO); await p.waitForFunction(() => document.querySelector("#gfGloopyApp #cdIn").value === "Keep these words"); await p.waitForFunction(() => /receipts/.test(document.querySelector("#gfGloopyApp #cdLog").innerText)); await p.fill("#gfGloopyApp #cdIn", "");
  await x.show(TR); await sleep(100); await x.press("For travel"); await x.show(MO); await p.waitForFunction(() => /receipts/.test(document.querySelector("#gfGloopyApp #cdLog").innerText)); assert.equal(await x.box(), ""); await sleep(900);
  await x.show(TR); await p.waitForFunction(() => document.querySelector("#gfGloopyApp #cdIn").value === "For travel"); assert.deepEqual(x.said, []);
}));
