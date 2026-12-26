// What mate-page-1224 and mate-page-b-1224 share: Mate's page walked in a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { matePage } from "./mate-page.mjs";
import { say } from "./mate-rig.mjs";
import { addWebhook } from "../../src/gloopy-webhooks.mjs";
import { keepPages } from "../../src/gloopy-pages.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const HOOK = "h" + "a1b2c3d4e5f6g7h8i9j0";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ok = () => say('{"decision":"allow","kind":"none","why":""}');
const walk = (name, o, f) => test(name, { timeout: 300_000 }, async (t) => {
  if (!pw) return t.skip("no browser"); const b = await pw.chromium.launch();
  const x = await matePage(b, o), { p, r } = x;
  x.phone = o.on === false;
  // (On a phone, 2026-12-26: the list, its popup and the profile have what the sidebar has; and from the list back into the open chat.)
  x.listed = () => p.evaluate(() => !!window.gfPhoneUI && window.gfPhoneUI.listOpen());
  // (The two-lines button at the top left: the list's own, or, with no Mates to list, the same one on "Create your first Mate".)
  x.two = ":is(#gfSideBtn, [data-ph-two]):visible";
  x.side = async (go) => { const mates = async () => { await p.click('.ac-row[data-ac="mate-settings"]'); await p.waitForSelector(".cd-gset"); }; if (!x.phone) { if (go) await p.click({ permissions: "#glsPerm", "": "#gfGear" }[go.slice(1)]); if (go === "=") await mates(); return; } if (go === "#" || (go && go.slice(1) !== "permissions")) { await p.click("#gfTabYou"); await p.click("#phYou .ph-gear"); await p.click('.ac-row[data-ac="general"]'); return mates(); } if (!(await x.listed())) await p.click("#gfGloopyApp #cdMenu"); if (go) { await p.click(x.two); await p.click('.ph-pop [data-go="permissions"]'); } };
  x.chat = async () => { if (x.phone && ((await p.isVisible("#phYou")) || (await p.isVisible(".cd-set-page")))) await p.click('.gf-tab[data-agent="gloopy"]'); if (x.phone && (await x.listed())) await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:side", { detail: false }))); };
  x.send = async (s) => { await p.fill("#gfGloopyApp #cdIn", s); await p.press("#gfGloopyApp #cdIn", "Enter"); };
  x.see = (s, ms = 60000) => p.waitForFunction((w) => document.querySelector("#gfGloopyApp").innerText.includes(w), s, { timeout: ms });
  // (Each wait ends as soon as the page is there: the long limits are for a machine busy with other tests, where the browser can stand still
  // for over ten seconds. 2026-12-25.)
  // (A reload on the desktop opens the app's own first place: Mate's is one press away, as for a person.)
  x.reload = async () => { await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.GloopyView && document.querySelector(".gf-place, .gf-tab")); await p.waitForTimeout(800); if (!(await p.locator("#gfGloopyApp.gls #cdForm").isVisible())) { await p.evaluate(() => window.GloopyView.attention()); await p.evaluate((ph) => document.querySelector(ph ? '.gf-tab[data-agent="gloopy"]' : '.gf-place[data-place="assistant"]').click(), x.phone); } };
  x.steps = (l) => { let i = 0; r.answer = (q) => ((q.tools || []).length ? l[Math.min(i++, l.length - 1)] : ok()); };
  x.make = async (n, job) => { await x.side(); await p.click(x.phone ? "#phAdd" : "#glsNew"); await p.click('[data-new="mate"]'); await p.fill("#glsName", n); await p.fill("#glsJob", job); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((w) => document.querySelector(".gls-me b, .gls-head .ph-who b")?.textContent === w, n); };
  try { await f(x, t).catch(async (e) => { console.log((await p.innerText("body").catch(() => "(the page did not answer)")).slice(-900).replace(/\n+/g, " | ")); throw e; }); assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []); } finally { await x.end(); await b.close(); }
});
const DESK = {}, PHONE = { width: 390, height: 844, on: false };

export { test, assert, createRequire, matePage, say, addWebhook, keepPages, pw, HOOK, call, ok, walk, DESK, PHONE };
