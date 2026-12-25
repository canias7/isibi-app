// A CLOUD CHAT OPEN ON THE REAL PAGE, for the tests of its limits (2026-12-25): on a computer and at a phone's width.
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { chromium, openPage, world } from "./cloud-page.mjs";

const SHOTS = process.env.LIM_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
export const opt = { skip: !chromium && "playwright not installed", timeout: 110000 };
let B = null;
export const close = async () => { if (B) await B.close(); };
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
export const shot = (o, n) => (SHOTS ? o.p.screenshot({ path: SHOTS + "/" + n + ".png" }) : null);
export const WAYS = [["web", {}], ["phone", { phone: true, dark: true }]];
export async function start(t, way) {
  const R = await world(); t.after(() => R.stop()); const id = await R.scratch(); await R.send(id, "Build a small shop page"); await R.until(id);
  const o = await openPage(await browser(), R, { ...way, at: "/?chat=" + id }); t.after(() => o.ctx.close()); const p = o.p;
  await p.locator('.gf-item[data-chat="' + id + '"]').waitFor({ state: "attached" }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), id);
  o.R = R; o.id = id; o.pane = async (name) => { if (!way.phone) return p.locator(name === "Terminal" ? "#ctBtn" : "#cvBtn").click(); await p.locator("#cdPhMore").click(); await p.locator('.ph-sheet button:has-text("' + name + '")').click(); };
  o.fits = (sel) => p.evaluate((s) => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(s)].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).map((e) => e.id || e.className); }, sel);
  o.text = () => p.evaluate(() => [...document.querySelectorAll("#ctBody .cd-tp-x:not([hidden]) .xterm-rows > div")].map((d) => d.textContent.replace(/\u00a0/g, " ").trimEnd()).join("\n"));
  o.says = async (re, ms = 40000) => { for (const at = Date.now(); Date.now() - at < ms; await new Promise((r) => setTimeout(r, 100))) if (re.test(await o.text())) return; assert.fail("the terminal never said " + re + ":\n" + (await o.text())); };
  o.ready = async () => { await p.locator("#ctPane .xterm").first().waitFor(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden); };
  return o;
}
