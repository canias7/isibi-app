// FRONT-END AUDIT, THE IN-PLACE REDRAW (2026-12-12; morphInto in public/coder.js, from helper-smooth-1212). Each redraw
// takes off the listeners the last one gave and gives them again; a node kept through the redraw (the Changes / Files pane,
// an open page, a card being typed in) keeps its own. Found and fixed: the kept side pane was given the chat's listeners
// again on every redraw (a click on it ran them many times), and `[data-mode]` matched the pane itself, so a click in the
// Changes pane set the chat's mode. Checked: no listener doubled or lost on any element through redraws, with each menu open;
// menus stay open; what is typed in the box and in the pages' fields keeps its value and focus. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { site, CHATS } from "./audit-lost-harness.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const [A, B] = CHATS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// (Every element's listeners, counted by type, by the element itself.)
const LS = `(() => { const L = new Map(); let n = 0; const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  const key = (t, f, o) => t + '|' + (typeof o === 'boolean' ? o : !!(o && o.capture)) + '|' + (f && (f.__lk || (f.__lk = ++n)));
  EventTarget.prototype.addEventListener = function (t, f, o) { if (this.nodeType === 1) { let m = L.get(this); if (!m) L.set(this, m = new Set()); m.add(key(t, f, o)); } return add.call(this, t, f, o); };
  EventTarget.prototype.removeEventListener = function (t, f, o) { const m = L.get(this); if (m && f) m.delete(key(t, f, o)); return rem.call(this, t, f, o); };
  let id = 0;
  window.__lsSnap = () => { const out = {}; for (const el of document.querySelectorAll('*')) { const m = L.get(el); if (!m || !m.size) continue; el.__lid = el.__lid || ++id; const by = {}; for (const x of m) { const t = x.split('|')[0]; by[t] = (by[t] || 0) + 1; } out[(el.id || el.tagName) + '@' + el.__lid] = by; } return out; }; })();`;
function diff(s1, s2) {
  const grew = [], lost = [];
  for (const [k, v] of Object.entries(s2)) if (s1[k]) for (const [t, n] of Object.entries(v)) if (n > (s1[k][t] || 0)) grew.push(k + " " + t);
  for (const [k, v] of Object.entries(s1)) if (s2[k]) for (const [t, n] of Object.entries(v)) if ((s2[k][t] || 0) < n) lost.push(k + " " + t);
  return { grew, lost };
}
async function withTurn(fn) {
  const H = await site(chromium);
  try {
    await H.ctx.addInitScript(LS);
    await H.reload(false); await H.open(A);
    await H.p.fill("#cdIn", "go"); await H.p.press("#cdIn", "Enter");
    for (let i = 0; i < 100 && !H.R[A].turns.length; i++) await wait(25);
    H.step(A, 1); await wait(700);
    await fn(H);
    assert.deepEqual(H.errors, []);
  } finally { await H.browser.close(); }
}

test("AM1 redraws while Coder works: no element's listeners doubled or lost; the box keeps what is typed and its focus", skip, () => withTurn(async (H) => {
  const s1 = await H.p.evaluate(() => window.__lsSnap());
  for (let k = 2; k < 7; k++) { H.step(A, k); await wait(450); }
  assert.deepEqual(diff(s1, await H.p.evaluate(() => window.__lsSnap())), { grew: [], lost: [] });
  await H.p.fill("#cdIn", "typing here"); await H.p.focus("#cdIn");
  H.text(A, 1); await wait(700);
  assert.equal(await H.p.inputValue("#cdIn"), "typing here");
  assert.equal(await H.p.evaluate(() => document.activeElement.id), "cdIn");
}));

test("AM2 the Changes / Files pane is kept through redraws and given its listeners once (it got the chat's again on every redraw); a click in it does not set the chat's mode", skip, () => withTurn(async (H) => {
  await H.p.click("#cdChgBtn"); await wait(400);
  assert.equal(await H.p.locator("#cdSidePane").count(), 1);
  const count = () => H.p.evaluate(() => { const s = window.__lsSnap(); const k = Object.keys(s).find((x) => x.startsWith("cdSidePane@")); return k ? s[k].click || 0 : 0; });
  const c1 = await count();
  for (let k = 2; k < 6; k++) { H.step(A, k); await wait(450); }
  assert.equal(await count(), c1, "the same listeners after four redraws");
  const mode = await H.p.evaluate(() => (document.querySelector("#cdPlanSw") || {}).textContent);
  await H.p.click("#cdSidePane"); await wait(300);
  assert.equal(await H.p.evaluate(() => (document.querySelector("#cdPlanSw") || {}).textContent), mode, "the mode switch did not change");
}));

test("AM3 each menu of the chat stays open through a redraw, with its listeners neither doubled nor lost", skip, () => withTurn(async (H) => {
  let k = 10;
  for (const sel of ["#cdOpenIn", "#cdAttach", "#cdDirChip", "#cdModelEff", "#cdPlanSw", "#cdCtxChip"]) {
    if (!(await H.p.locator(sel).count())) continue;
    await H.p.click(sel); await wait(250);
    const open = () => H.p.evaluate(() => [...document.querySelectorAll('.cd-title-menu, #cdAttachMenu, #cdDirMenu, .cd-mdd, .cd-ctxc')].filter((x) => x.offsetParent).length);
    const o1 = await open();
    const s1 = await H.p.evaluate(() => window.__lsSnap());
    H.step(A, ++k); await wait(600);
    assert.equal(await open(), o1, sel + " menu still open");
    assert.deepEqual(diff(s1, await H.p.evaluate(() => window.__lsSnap())), { grew: [], lost: [] }, sel);
    await H.p.keyboard.press("Escape"); await wait(100); await H.p.keyboard.press("Escape"); await wait(100);
  }
}));

test("AM4 the pages over the chat (Tools, Memory, Connectors, Schedule, Plugins, Pages) keep a field's value and focus through the chat's redraws", skip, () => withTurn(async (H) => {
  let k = 20;
  for (const path of ["/settings/tools", "/settings/memory", "/settings/connectors", "/schedule", "/plugins", "/pages"]) {
    await H.p.evaluate((u) => { history.pushState(null, "", u); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await wait(800);
    const has = await H.p.evaluate(() => { const i = [...document.querySelectorAll("input[type=text], input[type=search], input:not([type])")].find((x) => x.offsetParent && x.id !== "cdIn"); if (!i) return false; i.focus(); i.value = ""; return true; });
    if (!has) continue;
    await H.p.keyboard.type("abc");
    for (let j = 0; j < 2; j++) { H.step(A, ++k); await wait(450); }
    assert.equal(await H.p.evaluate(() => document.activeElement && document.activeElement.value), "abc", path);
  }
}));

test("AM5 leaving the chat and coming back after a turn: no listener doubled on what is drawn again", skip, () => withTurn(async (H) => {
  H.finish(A, "Done."); await wait(1200);
  const s1 = await H.p.evaluate(() => window.__lsSnap());
  await H.open(B); await H.open(A);
  assert.deepEqual(diff(s1, await H.p.evaluate(() => window.__lsSnap())).grew, []);
}));

test("AM6 in the code: a kept node is given each listener once; [data-mode] leaves the side pane out", () => {
  assert.match(JS, /const WIRED = new WeakMap\(\);/);
  assert.match(JS, /wireKept = kept\.filter\(\(k\) => k && k\.isConnected && root\.contains\(k\)\);\n    try \{ wire\(root\); \} finally \{ wireKept = \[\]; \}/);
  assert.match(JS, /on\('\[data-mode\]:not\(#cdSidePane\)', 'click'/);
});
