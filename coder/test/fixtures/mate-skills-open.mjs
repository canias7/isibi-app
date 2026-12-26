// The Mates' Plugins page open, with made-up Mates and made-up skills: on a computer or a phone. Used by mate-skills-page-1226.test.mjs.
import { site, chromium } from "../phone-site.mjs";
import { phoneApi, GROUPS } from "./phone-list.mjs";
import { IOS_UA } from "./phone-shell.mjs";
import { mateSkills } from "./mate-skills-fake.mjs";
let browser = null;
export const done = async () => { if (browser) await browser.close(); browser = null; };
export async function open({ phone = false, at = "/gloopy/plugins/skills", answer = null, groups = GROUPS, wait = true, ...o } = {}) {
  browser = browser || await chromium.launch(); const { on, skills, market, ...rest } = o, g = mateSkills({ on, skills, market }), base = phoneApi({ groups, answer }).api;
  const api = async (k, b, u) => { const a = await g.api(k, b, u); return a !== undefined ? a : base(k, b, u); };
  const x = await site(browser, { ...(phone ? { width: 393, height: 852, ua: IOS_UA } : { width: 1280, height: 800, touch: false }), start: at, ready: false, who: "u1", ...rest, api }), p = x.page; p.setDefaultTimeout(8000);
  if (wait) await p.waitForSelector("#gfGloopyApp .mks-row, #gfGloopyApp .mks-none:not(:has-text('Loading')), #gfGloopyApp .pgx-pane .cx-bar");
  const names = () => p.$$eval(".mks-row b", (l) => l.map((e) => e.textContent)), skill = async (n) => { await p.click(".mks-n:has(b:text-is(\"" + n + "\"))"); await p.waitForSelector(".mks-tx"); };
  const pick = async (sel, files) => { const c = p.waitForEvent("filechooser"); await p.click(sel); await (await c).setFiles(files.map((f) => (typeof f === "string" ? { name: f, mimeType: "application/octet-stream", buffer: Buffer.from("hello") } : f))); };
  return { ...x, p, g, names, skill, pick, end: () => x.ctx.close() };
}
