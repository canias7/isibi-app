// THE SCHEDULE AND MEMORY SCREENS AND THE NEW TASK FORM FIT (2026-12-22): at window and phone widths, light and dark, in today's
// layout and the new one, nothing runs off the side and each part is wide enough to read.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { site } from "./local-safe-1202-page.mjs";

const require = createRequire(import.meta.url), SHOTS = process.env.FIT_SHOTS || "", TAG = process.env.FIT_TAG || "after";
let chromium = null; try { ({ chromium } = require("playwright")); } catch { /* none here */ }
const LONG = "check-the-whole-shop-for-broken-links-and-write-them-down-every-morning-1", FOLDER = "/Users/ana/projects/shop";
const BRIDGE = (one, dark) => `(() => { try { if (${dark}) localStorage.setItem('gf_theme', 'dark'); } catch (e) {} const D = window.gofartherDesktop, now = Date.now(), H = 3600000;
  ${one ? "D.one = { voice: async () => ({ on: false }), onVoice: () => {}, place: async () => ({ place: 'coder' }), go: async (to) => ({ place: to }), onPlace: () => {}, squares: async () => {}, setLook: async () => {}, look: async () => ({}), onLook: () => {} };" : ""}
  const T = [{ name: '${LONG}'.slice(0, 60), prompt: 'Look through every page. '.repeat(30) }, { name: 'one-time', schedule: { kind: 'once', at: now + 48 * H } }].map((x) => ({ description: 'Looks through every page of the shop', prompt: 'Do it.', folder: '${FOLDER}', mode: 'auto', model: '', effort: '', enabled: true, createdAt: now, nextRunAt: now + H, running: false, file: '/f/' + 'long/'.repeat(20) + 'SKILL.md', ended: '', jitterMs: 180000, schedule: { kind: 'daily', time: '09:00' },
    history: Array.from({ length: 34 }, (_, i) => ({ at: now - i * 24 * H, scheduledFor: now - i * 24 * H, via: 'schedule', ...(i ? { status: 'started', chat: 'c' + i } : { status: 'failed', why: "Its folder can't be used: ${FOLDER}/a-very-long-folder-name-without-any-space-in-it is gone, was moved, or is no longer trusted. Press Edit and choose the folder again." }) })), ...x }));
  D.scheduled.list = async () => T;
  const L = D.local, w = (n) => 'word'.repeat(n);
  L.memory = async () => ({ ok: true, dir: '/f/' + w(40), files: Object.fromEntries([['MEMORY.md', '- [Tests](tests.md): npm test'], [w(25) + '.md', '---\\nname: ' + w(30) + '\\ndescription: ' + w(60) + '\\ntype: project\\n---\\n' + w(300)]]), skipped: [], total: 2 }); })();`;
/** What runs off the side or is squeezed: names, for the message. */
const bad = (p) => p.evaluate(() => {
  const out = [], W = innerWidth;
  for (const e of document.querySelectorAll('.cd-sc-split, .cd-sc-split > *, .cd-sc-split button, .cd-sc-form, .cd-sc-form button, .cd-sc-form input, .cd-sc-form select, .cd-sc-form textarea, .cd-memory, .cd-memory > *, .cd-memory button, .cd-memory textarea, .cd-mem-info code, .cd-mem-desc')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const n = (e.id || e.className || e.tagName) + ' ' + Math.round(r.left) + '-' + Math.round(r.right);
    if (r.right > W + 1 || r.left < -1 || (/cd-mem-(info|desc)|^$/.test(e.className) && e.matches('code, .cd-mem-desc') && e.parentElement.scrollWidth > e.parentElement.clientWidth + 1)) out.push('off the side: ' + n);
  }
  for (const e of document.querySelectorAll('.cd-sc-split > *, .cd-memory > *')) { const r = e.getBoundingClientRect(); if (r.width && r.width < 230) out.push('squeezed: ' + e.className + ' ' + Math.round(r.width)); }
  for (const e of document.querySelectorAll('.cd-sc-split, .cd-memory')) { for (let q = e; q && q !== document.documentElement; q = q.parentElement) if (q.scrollWidth > q.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(q).overflowX)) out.push('scrolls sideways: ' + q.className); }
  for (const e of document.querySelectorAll('.cd-sc-run, .cd-sc-dh, .cd-sc-side')) if (e.scrollWidth > e.clientWidth + 1) out.push('runs out of its box: ' + e.className);
  return [...new Set(out)];
});
for (const one of [false, true]) for (const dark of [false, true]) test("SF" + (one ? 2 : 1) + (dark ? "b" : "a") + " Schedule, its form and Memory fit from 360 to 1440 wide: " + (one ? "the new layout" : "today's layout") + ", " + (dark ? "dark" : "light"), { timeout: 170000, skip: !chromium && "no browser here" }, async () => {
  const browser = await chromium.launch(), real = browser.newContext.bind(browser), wrong = [];
  browser.newContext = async (c) => { const ctx = await real(c), add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); await add(BRIDGE(one, dark)); }; return ctx; };
  try {
    const { p, errors } = await site(browser, { width: 1280, height: 860 });
    const sizes = [1440, 1301, 1300, 1100, 1000, 900, 800, 700, 640, 390, 360];
    const at = async (what) => { for (const width of sizes) { await p.setViewportSize({ width, height: 860 }); await p.waitForTimeout(120); for (const x of await bad(p)) wrong.push(what + " at " + width + ": " + x); if (SHOTS && [1280, 1100, 800, 390].includes(width)) await p.screenshot({ path: path.join(SHOTS, ["2026-12-22", what, width, dark ? "dark" : "light", one ? "new" : "today", TAG].join("-") + ".png") }); } await p.setViewportSize({ width: 1280, height: 860 }); };
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains("gf-one")), one);
    await p.click("#cdSideSchedule"); await p.waitForSelector("[data-lsc-pick]"); await p.click("[data-lsc-pick]"); await at("schedule");
    await p.click('[data-lsc-pick="one-time"]'); await p.click("[data-lsc-edit]"); await p.waitForSelector("#cdLscAt"); await at("schedule-form"); await p.click("[data-lsc-fx]");
    await p.click("#cdSideMemory"); await p.waitForSelector(".cd-memory [data-tab=auto]"); await p.click("#cdMemRepo"); await p.locator("[data-folder]", { hasText: "shop" }).first().click(); await p.click(".cd-memory [data-tab=auto]"); await p.locator(".cd-mem-item", { hasText: "wordword" }).first().click({ timeout: 8000 }); await at("memory");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  assert.deepEqual(wrong, []);
});
