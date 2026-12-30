// THE CLOSED BUTTONS UNDER CODER'S BOX ON A COMPUTER ARE PLAIN TEXT (2026-12-30; `.cd-tx` in public/coder.css): the model and effort, the mode and the
// context. No line and no ground until the mouse or the keyboard is on one, or its menu is open. Measured on the real page; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 900, touch: false, ua: undefined }, IDS = ["cdModelEff", "cdPlanSw", "cdCtxChip"], EV = [{ type: "user", at: T, text: "hi" }, { type: "done", at: T + 1, text: "Done." }];
const ctx = (used) => ({ model: "grok-4.7", window: 256000, used, free: 1000, buffer: 40000, autoPct: 95, parts: [{ name: "Messages", tokens: used }] });
const open = async (o) => openChat(await browser(), "coder", EV, o), NONE = "rgba(0, 0, 0, 0)";
/** One button as it is drawn: its ground, line, height, letters, and how its words stand out from what is behind the page. */
const look = (p, id) => p.$eval("#" + id, (e) => {
  const s = getComputedStyle(e), n = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number), lum = (c) => { const [r, g, b] = n(c).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let g = e; while (g && getComputedStyle(g).backgroundColor === "rgba(0, 0, 0, 0)") g = g.parentElement; const bg = getComputedStyle(g || document.body).backgroundColor;
  const ratio = (c) => { const [a, b] = [lum(c), lum(bg)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  return { bg: s.backgroundColor, line: s.borderTopWidth, h: Math.round(e.getBoundingClientRect().height), size: s.fontSize, color: s.color, ratio: Math.min(...[e, ...e.querySelectorAll("span, em")].map((x) => ratio(getComputedStyle(x).color))) };
});

for (const dark of [false, true]) test("PP1 plain text until it is pointed at, on the keyboard or open; its words are easy to read" + (dark ? ", dark" : ""), skip, async () => {
  const c = await open({ site: { ...PC, dark }, project: { context: ctx(30000) } }), { p } = c;
  assert.equal((await p.innerText("#cdModelEff")).trim(), "Grok 4.7 Low"); assert.equal(await p.getAttribute("#cdModelEff", "aria-label"), "Model and effort: Grok 4.7 · Low"); assert.equal(await p.locator("#gfApp #cdModelEff > .cd-tx-v").count(), 1); assert.equal(await p.locator("#gfApp #cdPlanSw > .cd-tx-v").count(), 1);
  const color = await p.$eval("#cdModelEff > span", (e) => [getComputedStyle(e).color, getComputedStyle(e.querySelector("em")).color]); assert.notEqual(color[0], color[1], "the effort is gray beside the model");
  for (const id of IDS) {
    await p.mouse.move(5, 5); await p.evaluate(() => document.activeElement.blur()); const a = await look(p, id); assert.deepEqual([a.bg, a.line, a.h, a.size], [NONE, "0px", 28, "13px"], id); assert.ok(a.ratio >= 4.5, id + " " + a.ratio);
    await p.hover("#" + id); const h = await look(p, id); assert.notEqual(h.bg, NONE, id + " pointed at"); assert.ok(h.ratio >= 4.5, id + " " + h.ratio);
    await p.mouse.move(5, 5); await p.focus("#" + id); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), id); assert.notEqual((await look(p, id)).bg, NONE, id + " with the keyboard on it");
    await p.click("#" + id); await p.mouse.move(5, 5); await p.waitForFunction((i) => document.getElementById(i).getAttribute("aria-expanded") === "true", id); assert.notEqual((await look(p, id)).bg, NONE, id + " open"); await p.click("#" + id);
  }
  await c.end();
});

test("PP2 Plan is blue and a nearly full context amber; a new chat's buttons look the same", skip, async () => {
  const c = await open({ site: PC, project: { mode: "plan", context: ctx(230000) } }), { p } = c, one = (await look(p, "cdModelEff")).color, plan = (await look(p, "cdPlanSw")).color, full = await look(p, "cdCtxChip");
  assert.equal(plan, "rgb(47, 93, 138)"); assert.equal(full.color, "rgb(138, 90, 8)"); assert.notEqual(one, plan); assert.equal(full.bg, NONE); assert.ok(full.ratio >= 4.5);
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlPlan"); await p.mouse.move(5, 5); for (const id of ["cdModelEff", "cdNlPlan"]) { const a = await look(p, id); assert.deepEqual([a.bg, a.line, a.h, a.size], [NONE, "0px", 28, "13px"], id); } await c.end();
});

test("PP3 a narrow window and long names: nothing goes past the box, no button is cut, and the three stay on one line", skip, async () => {
  for (const width of [820, 1000]) {
    const c = await open({ site: { ...PC, width }, project: { mode: "plan", repo: "ana/a-very-long-name-of-a-repository-that-goes-on", branch: "coder/a-long-branch-name-that-goes-on-and-on", context: ctx(230000) } }), { p } = c;
    const r = await p.evaluate((ids) => { const b = (e) => e.getBoundingClientRect(), box = b(document.querySelector("#gfApp .cd-compose")), l = ids.map((i) => document.getElementById(i)); return { out: l.filter((e) => b(e).right > box.right + 1 || b(e).left < box.left - 1).length, cut: l.filter((e) => e.scrollWidth > e.clientWidth + 1).length, tops: new Set(l.map((e) => Math.round(b(e).top))).size, wide: document.documentElement.scrollWidth > innerWidth }; }, IDS);
    assert.deepEqual(r, { out: 0, cut: 0, tops: 1, wide: false }, String(width)); await c.end();
  }
});
