// A card that always asks (2026-12-27, container/mate-sure.mjs), as the person sees it: the real page with a made-up Mate, in a chat that
// waits on `card`. `shots`: a folder for its pictures (SURE_SHOTS), taken only when it is given. `press`: the button's words.
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./one-site.mjs";
import { gloopys } from "./gloopys-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
export const pw = (() => { for (const p of [join(here, "../.."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const TR = "gloopy-chat-travel000001";
// (The ask card, 2026-12-30, or a card with words of its own: money, a sign-in.)
const CARD = "#gfGloopyApp :is(.gf-askc, .gls-ok)", BTNS = "#gfGloopyApp :is(.gf-askc [data-approve], .gls-ok .cd-secret-btns button)";
/** What a person sees and can press on the card, at 1280 wide and on a phone; then `press` is pressed (on the computer's width). */
export async function sureOnPage({ name, said, card, press, dark = false }) {
  const browser = await require(pw).chromium.launch(), shots = process.env.SURE_SHOTS || "", out = {};
  try {
    for (const phone of [false, true]) {
      const g = gloopys(), c = g.chats.find((x) => x.id === TR); g.events[TR] = [{ type: "user", at: Date.now() - 9e4, text: said }, { type: "approval", id: "a1", at: Date.now(), ...card }]; c.pending = { id: "a1", step: card.step }; c.waiting = "approval";
      const x = await oneSite(browser, { dark, gloopy: {}, ...(phone ? { on: false, width: 390, height: 844, scale: 2, touch: true } : { width: 1280, height: 800 }) }), { p } = x; p.setDefaultTimeout(10_000);
      await g.route(p); await p.evaluate(() => window.GloopyView.attention());
      if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
      await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await p.evaluate((id) => window.GloopyView.show(id), TR); await p.waitForSelector(BTNS); await p.waitForTimeout(500);
      const got = { text: await p.innerText(CARD), buttons: await p.$$eval(BTNS, (l) => l.map((b) => b.textContent)), fits: await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".gls-ok button, .gf-askc button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })) };
      if (shots) await p.screenshot({ path: join(shots, name + (phone ? "-phone" : "-1280") + ".png") });
      if (!phone && press) { await p.locator(BTNS).filter({ hasText: new RegExp("^" + press + "$") }).click(); await p.waitForTimeout(400); got.posts = g.posts.filter((q) => /\/approve$/.test(q[1])).map((q) => { const { go, ...said } = q[2]; return said; }); /* (`go`: what the server goes on with, 2026-12-29: mate-card-page-1229.) */ }
      got.errors = x.errors.slice(); out[phone ? "phone" : "wide"] = got; await x.ctx.close();
    }
  } finally { await browser.close(); }
  return out;
}
/** A Mate's chat with these events and no card, the same two ways: what `sel` says there. */
export async function chatOnPage({ name, events, sel }) {
  const browser = await require(pw).chromium.launch(), shots = process.env.SURE_SHOTS || "", out = {};
  try {
    for (const phone of [false, true]) {
      const g = gloopys(); g.events[TR] = events;
      const x = await oneSite(browser, { dark: false, gloopy: {}, ...(phone ? { on: false, width: 390, height: 844, scale: 2, touch: true } : { width: 1280, height: 800 }) }), { p } = x; p.setDefaultTimeout(10_000);
      await g.route(p); await p.evaluate(() => window.GloopyView.attention());
      if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
      await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await p.evaluate((id) => window.GloopyView.show(id), TR); await p.waitForSelector("#gfGloopyApp .cd-ai"); await p.waitForTimeout(500);
      if (shots) await p.screenshot({ path: join(shots, name + (phone ? "-phone" : "-1280") + ".png") });
      out[phone ? "phone" : "wide"] = { text: await p.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.innerText).join("\n"), sel), errors: x.errors.slice() }; await x.ctx.close();
    }
  } finally { await browser.close(); }
  return out;
}
/** Coder's own card for a step (container/install-source.mjs), in a chat that is at work. */
export async function coderCard({ name, card, dark = false }) {
  const browser = await require(pw).chromium.launch(), shots = process.env.SURE_SHOTS || "", out = {};
  try {
    for (const phone of [false, true]) {
      const x = await oneSite(browser, { dark, on: !phone, ...(phone ? { width: 390, height: 844, scale: 2, touch: true } : { width: 1280, height: 800 }) }), { p } = x; p.setDefaultTimeout(10_000);
      const events = [{ type: "user", at: Date.now() - 9e4, text: "Set up the image converter for the shop" }, { type: "text", text: "I'll install the converter first." }, { type: "permission", pid: "p1", at: Date.now(), ...card }];
      await p.route(/\/api\/coder\/projects\/c1(?:\/state)?(?:\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(/\/state/.test(r.request().url()) ? { running: true, events: [], next: events.length, status: "running" } : { project: { id: "c1", title: "Fix login page", repo: "sam/my-shop", branch: "coder/fix", mode: "auto", status: "running" }, events, messages: [], queue: [], running: true }) }));
      await p.$eval(".gf-item[data-chat='c1']", (e) => e.click()); await p.waitForSelector("#gfApp .gf-askc.is-live [data-perm-choice]"); await p.waitForTimeout(500);
      const got = { text: await p.innerText("#gfApp .gf-askc.is-live"), buttons: await p.$$eval("#gfApp .gf-askc.is-live [data-perm-choice]", (l) => l.map((b) => b.innerText.replace(/\n/g, " "))), fits: await p.evaluate(() => [...document.querySelectorAll("#gfApp .gf-askc.is-live button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), errors: x.errors.slice() };
      if (shots) await p.screenshot({ path: join(shots, name + (phone ? "-phone" : "-1280") + ".png") });
      out[phone ? "phone" : "wide"] = got; await x.ctx.close();
    }
  } finally { await browser.close(); }
  return out;
}
