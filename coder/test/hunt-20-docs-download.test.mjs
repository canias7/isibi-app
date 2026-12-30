// THE GUIDE AND THE DOWNLOAD PAGE ON A PHONE (2026-12-26): a heading jumped to is not hidden by the bar under a notch; in the phone app
// the download page has a way back and offers no installer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";
import { handleDesktopDownload } from "../src/coder-desktop-dl.mjs";

test("H20-6 the guide on an iPhone with a notch: each section's heading is in view when jumped to", { ...noPw, timeout: 60000 }, async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    const s = await site(b, { ua: IOS_UA, init: shell(), start: "/docs", width: 393, height: 852 }), p = s.page;
    await (await s.ctx.newCDPSession(p)).send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34 } });
    const hidden = await p.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto"; const out = [];
      for (const a of document.querySelectorAll('.dc-nav a[href^="#"]')) {
        const e = document.querySelector(a.getAttribute("href")); e.scrollIntoView(); await new Promise((r) => requestAnimationFrame(r));
        const r = document.createRange(); r.selectNodeContents(e.querySelector("h2") || e); const top = r.getBoundingClientRect().top, bar = document.querySelector(".dc-top").getBoundingClientRect().bottom;
        if (top < bar) out.push(a.getAttribute("href") + " " + Math.round(top) + " under " + Math.round(bar));
      }
      return out;
    });
    assert.deepEqual(hidden, []); await s.ctx.close();
  } finally { await b.close(); }
});
test("H20-7 /download in the phone app: a way back and no installers; the website's page as it was, and one is never kept for the other", async () => {
  const get = async (ua) => { const r = await handleDesktopDownload(new Request("https://gofarther.dev/download", { headers: { "user-agent": ua } }), {}); return { r, t: await r.text() }; };
  for (const ua of [IOS_UA, ANDROID_UA]) {
    const { r, t } = await get(ua); assert.equal(r.status, 200); assert.doesNotMatch(t, /\/api\/desktop\//); assert.match(t, /on your computer/); assert.match(t, /<a[^>]* href="\/"/); assert.match(r.headers.get("cache-control"), /private/);
  }
  const { r, t } = await get("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"); assert.match(t, /\/api\/desktop\/win32/); assert.match(t, /\/api\/desktop\/darwin/); assert.match(r.headers.get("vary"), /user-agent/i);
});
test("H20-8 the download page at a phone's width: each button shows its words", { ...noPw, timeout: 60000 }, async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    const { page: p, ctx } = await site(b, { start: "/docs", width: 320, height: 568 });
    for (const ua of ["", IOS_UA]) {
      const html = await (await handleDesktopDownload(new Request("https://gofarther.dev/download", { headers: { "user-agent": ua } }), {})).text();
      await ctx.route("https://gofarther.test/download", (r) => r.fulfill({ contentType: "text/html", body: html })); await p.goto("https://gofarther.test/download");
      const got = await p.evaluate(() => [...document.querySelectorAll(".dl-app span")].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, r.width > 60 && r.left >= 0 && r.right <= innerWidth]; }));
      assert.deepEqual(got, ua ? [["Back to Go Farther", true]] : [["Download for Windows", true], ["Download for macOS", true]]); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
    }
  } finally { await b.close(); }
});
test("H20-9 the guide's own links: each leads to a part that is there, and each part's name is used once; nothing of the teams' Messages while they are off", async () => {
  const html = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]), to = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(to.filter((x) => !ids.includes(x)), []); assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
  assert.doesNotMatch(html, /Messages in a team|your team’s messages/); assert.match(html, /<h2>A team's security<\/h2>/); // (Teams are on since 2026-12-30.)
});
