// THE FIRST PAGE OF GOFARTHER.DEV (2026-12-25): public/index.html #gfLanding, landing-boot.js, landing.js, landing.css and the Worker's
// side, src/coder-landing.mjs. In a real browser, served by the real Worker, so its safety headers, its files and its switches are the real ones.
//   SHOTS=<folder> also saves pictures at each width.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import WORKER from "../worker.js";
import { filesVersion } from "../make-landing-clips.mjs";
import { landingParts } from "../src/coder-landing.mjs";
import { hello } from "../src/gloopy-hello.mjs";
import { chromium } from "./fixtures/cloud-page.mjs";

const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.SHOTS || "", html = readFileSync(PUB + "index.html", "utf8");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
/** The page's files as Cloudflare hands them over: an etag, 304 for the same one, no answer to "Range". */
const ASSETS = { async fetch(q) {
  const at = new URL(q.url).pathname, f = path.join(PUB, at === "/" ? "index.html" : at === "/docs" ? "docs.html" : at);
  if (!existsSync(f) || !statSync(f).isFile()) return new Response("", { status: 404 });
  const b = readFileSync(f), etag = '"' + createHash("md5").update(b).digest("hex") + '"', headers = { "content-type": MIME[path.extname(f)] || "application/octet-stream", etag, "cache-control": "public, max-age=0, must-revalidate" };
  return q.headers.get("if-none-match") === etag ? new Response(null, { status: 304, headers }) : new Response(q.method === "HEAD" ? null : b, { headers });
} };
const env = (o = {}) => ({ CODER_ON: "on", APP_ORIGIN: "https://gofarther.dev", ASSETS, ...o });
const ask = (at, o = {}, e = {}) => WORKER.fetch(new Request("https://gofarther.dev" + at, o), env(e), { waitUntil() {} });

test("LP1 the two parts to come are off until their own switch is on; then the page names them, and a browser that kept the old page gets the new one", async () => {
  const kept = await ask("/"), etag = kept.headers.get("etag");
  assert.equal(await kept.text(), html, "off: the page exactly as it is kept");
  assert.equal((await ask("/", { headers: { "if-none-match": etag } })).status, 304);
  assert.deepEqual([landingParts({}), landingParts({ LANDING_TEAMS_ON: "off", LANDING_PLANS_ON: "1" }), landingParts(undefined)], [[], [], []]);
  for (const [e, want] of [[{ LANDING_TEAMS_ON: "on" }, "teams"], [{ LANDING_PLANS_ON: "on" }, "plans"], [{ LANDING_TEAMS_ON: "on", LANDING_PLANS_ON: "on" }, "teams plans"]]) for (const at of ["/", "/settings", "/no-such-page"]) {
    const r = await ask(at, { headers: { "if-none-match": etag } }, e), t = await r.text();
    assert.deepEqual([r.status, r.headers.get("etag")], [200, null], at); assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.ok(t.includes('<meta name="gf-landing" content="' + want + '" />'), at + " " + want); assert.equal(t.length, html.length + want.length);
  }
  // Prices and the Teams words are in templates: not part of the page while off.
  const shown = html.replace(/<template[\s\S]*?<\/template>/g, ""); assert.doesNotMatch(shown, /\$\d|Bring your people|on one bill/);
});

test("LP2 the recordings, pictures and font: small, their own types, kept a year with their version, in parts for Safari, allowed by the page's headers", async () => {
  const js = readFileSync(PUB + "landing.js", "utf8"); assert.ok(js.includes("const V = '" + filesVersion() + "'"), "landing.js asks for today's files (node make-landing-clips.mjs --version)");
  for (const c of ["coder", "coder-phone", "mate", "mate-phone"]) for (const [e, type, most] of [[".mp4", "video/mp4", 400], [".webm", "video/webm", 400], [".webp", "image/webp", 110], ["-start.webp", "image/webp", 90]]) {
    const at = "/landing/" + c + e, size = statSync(PUB + at).size; assert.ok(size > 3000 && size < most * 1024, at + " is " + size);
    const r = await ask(at + "?v=1"); assert.deepEqual([r.status, r.headers.get("content-type"), r.headers.get("cache-control"), r.headers.get("accept-ranges"), r.headers.get("x-content-type-options")], [200, type, "public, max-age=31536000, immutable", "bytes", "nosniff"]);
    assert.equal((await r.arrayBuffer()).byteLength, size);
  }
  const at = "/landing/coder.mp4", all = readFileSync(PUB + at), part = async (range, method = "GET") => { const r = await ask(at, { method, headers: { range } }); return [r.status, r.headers.get("content-range"), Buffer.from(await r.arrayBuffer())]; };
  assert.deepEqual(await part("bytes=0-1"), [206, "bytes 0-1/" + all.length, all.subarray(0, 2)]);
  assert.deepEqual(await part("bytes=100-"), [206, "bytes 100-" + (all.length - 1) + "/" + all.length, all.subarray(100)]);
  assert.deepEqual(await part("bytes=-5"), [206, "bytes " + (all.length - 5) + "-" + (all.length - 1) + "/" + all.length, all.subarray(-5)]);
  assert.deepEqual((await part("bytes=" + all.length + "-")).slice(0, 2), [416, "bytes */" + all.length]);
  assert.equal((await part("bytes=0-1", "HEAD"))[2].length, 0);
  assert.equal((await ask(at)).headers.get("cache-control"), "public, max-age=86400", "without a version: a day");
  const none = await ask("/landing/nothing.mp4?v=1"); assert.deepEqual([none.status, none.headers.get("cache-control")], [404, "no-store"], "a missing file is not the page");
  const csp = (await ask("/")).headers.get("content-security-policy"); assert.match(csp, /font-src 'self' /); assert.match(csp, /media-src 'self' /);
  assert.equal((await ask("/landing/dm-sans.woff2?v=5.3.1")).headers.get("content-type"), "font/woff2");
  assert.match(readFileSync(PUB + "landing/dm-sans-LICENSE.txt", "utf8"), /SIL Open Font License, Version 1\.1/); assert.match(readFileSync(PUB + "third-party-notices.txt", "utf8"), /DM Sans font/);
  const pic = readFileSync(PUB + "landing/share.png"); assert.deepEqual([pic.readUInt32BE(16), pic.readUInt32BE(20)], [1200, 630]); assert.match(html, /property="og:image" content="https:\/\/gofarther\.dev\/landing\/share\.png"/);
});

// ── in the browser ──
let server, home, browser; const flags = {}; const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 };
before(async () => {
  if (!chromium) return;
  server = http.createServer(async (q, s) => {
    try {
      const a = await WORKER.fetch(new Request("http://" + q.headers.host + q.url, { method: q.method, headers: q.headers }), env(flags), { waitUntil() {} });
      s.writeHead(a.status, Object.fromEntries([...a.headers].filter(([k]) => k !== "strict-transport-security"))); s.end(Buffer.from(await a.arrayBuffer()));
    } catch (e) { s.writeHead(500); s.end(String(e)); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); home = "http://127.0.0.1:" + server.address().port; browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const DESK_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140 Safari/537.36 GoFartherDesktop/9.9.9", APP_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 GoFartherApp/1.0";
/** The page as someone sees it. `seen` keeps every class <html> had, from the first moment. */
async function open({ width = 1440, height = 900, at = "/", dark = false, calm = false, ua, session = null, init = null, parts = [], hold = false } = {}) {
  for (const k of ["TEAMS", "PLANS"]) flags["LANDING_" + k + "_ON"] = parts.includes(k.toLowerCase()) ? "on" : "off";
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: calm ? "reduce" : "no-preference", serviceWorkers: "block", ...(ua ? { userAgent: ua } : {}), ...(width < 700 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(([d, s]) => {
    if (d) localStorage.setItem("gf_theme", "dark"); if (s && !sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("gf_session_v1", JSON.stringify(s)); }
    window.__seen = []; new MutationObserver(() => { const c = document.documentElement && document.documentElement.className; if (c) window.__seen.push(c); }).observe(document, { attributes: true, childList: true, subtree: true, attributeFilter: ["class"] });
    window.__shift = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shift += e.value; }).observe({ type: "layout-shift", buffered: true });
  }, [dark, session]);
  if (init) await ctx.addInitScript(init);
  const errors = [], blocked = [];
  await ctx.route((u) => u.origin !== home, (r) => (/^(data|blob):/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: "text/css", body: "" })));
  await ctx.route("**/api/**", (r) => { const u = new URL(r.request().url()).pathname; return r.fulfill(u.endsWith("/signin") ? { status: 200, json: { ok: true, ticket: "t" } } : u.endsWith("/providers") ? { status: 200, json: { providers: { google: true, github: true, apple: true } } } : { status: 200, json: { ok: true, projects: [], chats: [], repos: [] } }); });
  if (hold) await ctx.route("**/auth.js*", async (r) => { await new Promise((ok) => setTimeout(ok, 700)); return r.continue(); });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text()); });
  await p.goto(home + at, { waitUntil: "load" });
  return { ctx, p, errors, blocked, done: async () => { assert.deepEqual(errors, []); assert.deepEqual(blocked, []); await ctx.close(); } };
}
const shows = (p) => p.evaluate(() => { const on = (q) => { const e = document.querySelector(q); return !!e && e.checkVisibility(); }; return { page: on(".lp-hero"), card: on("#gfForm"), oldBar: on(".gf-top"), oldBox: on("#gfAsk"), app: on("#gfShell"), title: document.title }; });
const FRONT = { page: true, card: false, oldBar: false, oldBox: false, app: false, title: "Go Farther · Your new team of @mates is ready" }, CARD = { ...FRONT, page: false, card: true };
const SESSION = { access_token: "a.b.c", refresh_token: "r", expires_at: Date.now() + 9e6, user: { id: "u1", email: "maya@example.com" }, proof: "p" };

test("LP3 signed out in a browser: the page; Sign in and both Get started open the card; Back, the browser's own Back and the logo come back to where you were", skip, async () => {
  const { p, done } = await open(); assert.deepEqual(await shows(p), FRONT);
  for (const q of ["#lpSignin", "#lpStart", ".lp-end [data-signin]"]) for (const back of ["#lpBack", "browser", ".lp-top .lp-logo"]) {
    await p.locator(q).scrollIntoViewIfNeeded(); const y = await p.evaluate(() => scrollY);
    await p.click(q); await p.waitForSelector("#gfMail:visible"); assert.deepEqual(await shows(p), CARD, q); assert.equal(await p.evaluate(() => scrollY), 0);
    await p.waitForFunction(() => document.activeElement.id === "gfMail"); assert.deepEqual(await p.evaluate(() => { const f = document.querySelector("#gfForm"); return [f.firstElementChild.textContent, f.querySelectorAll(".gf-logo, .gf-tag").length, [...f.querySelectorAll("#gfMates svg")].map((e) => e.dataset.shape).join(), Math.abs(f.querySelector("#gfMates").getBoundingClientRect().bottom - f.getBoundingClientRect().top) < 1]; }), ["Sign in to meet your Mates", 0, "robot,cat,coder,bunny", true], "three Mates and Coder's sign over the card, which starts at its title: no logo or tag of Coder's, people sign in for their Mates too"); assert.equal(await p.locator("#gfProviders button").count() >= 2, true); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("a, button")].filter((e) => e.checkVisibility() && !e.closest("#gfForm")).map((e) => e.getAttribute("aria-label") || e.textContent.trim())), ["Go Farther", "Back"], "the downloads and Docs are on the first page only");
    if (back === "browser") await p.goBack(); else await p.click(back);
    await p.waitForSelector(".lp-hero:visible"); assert.deepEqual(await shows(p), FRONT, back); assert.equal(await p.evaluate(() => scrollY), y, "the same place");
    assert.equal(await p.evaluate(() => document.activeElement.hasAttribute("data-signin")), true, "the keyboard is back on the button");
  }
  await p.goForward(); await p.waitForSelector("#gfMail:visible"); assert.deepEqual(await shows(p), CARD, "Forward: the card again");
  await p.reload(); await p.waitForSelector("#gfMail:visible"); assert.deepEqual(await shows(p), CARD, "loaded again on the card: the card"); await p.click("#lpBack"); await p.waitForSelector(".lp-hero:visible");
  // The card works as before: a wrong email is said, a right one goes to the code.
  await p.click("#lpSignin"); await p.fill("#gfMail", "no"); await p.click("#gfGo"); await p.waitForFunction(() => /valid email/.test(document.querySelector("#gfMsg").textContent));
  await p.click("#lpBack"); await p.click("#lpStart"); assert.equal(await p.textContent("#gfMsg"), "", "a fresh card"); await p.fill("#gfMail", "maya@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfCode:visible"); assert.match(await p.textContent("#gfTitle"), /Check your email/);
  await done();
});

test("LP3b signed in from the card, then out: the first page again, not the card", skip, async () => {
  const { p, done } = await open(); await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); assert.equal(await p.evaluate(() => history.state.gfSignin), true);
  await p.evaluate(() => window.gfLanding.show("")); assert.equal(await p.evaluate(() => (history.state || {}).gfSignin), undefined); await p.reload(); await p.waitForSelector(".lp-hero:visible"); assert.deepEqual(await shows(p), FRONT); await done();
});

test("LP4 its links: the two downloads as before, with their names on a phone too; Docs, Privacy, Terms; See it work goes to the window; words kept from the old box are not lost", skip, async () => {
  for (const width of [1440, 390]) {
    const { p, done } = await open({ width }); await p.evaluate(() => sessionStorage.setItem("gf_ask", "Fix the cart"));
    assert.deepEqual(await p.$$eval(".dl-app", (l) => l.filter((a) => a.checkVisibility()).map((a) => [a.getAttribute("href"), a.hasAttribute("download"), a.textContent])), [["/api/desktop/darwin/universal/dmg/latest/redirect", true, "Download for Mac"], ["/api/desktop/win32/x64/setup/latest/redirect", true, "Download for Windows"]]);
    const at = await p.evaluate(() => { const s = document.querySelector("#lpSignin").getBoundingClientRect(), d = document.querySelector(".lp-dl").getBoundingClientRect(); return [d.top >= s.bottom, Math.abs(d.right - s.right) < 1, document.querySelector(".dl-app span").getBoundingClientRect().width > 20]; });
    assert.deepEqual(at, [true, true, width === 1440], "under Sign in, on the right; only the icon on a phone");
    for (const h of ["/docs", "/privacy", "/terms", "/download"]) assert.ok(await p.locator(".lp-foot a[href='" + h + "']").isVisible(), h);
    await p.click(".lp-two a"); await p.waitForFunction(() => { const r = document.querySelector("#lpPanel").getBoundingClientRect(); return r.top >= 0 && r.top < 200; });
    await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); assert.equal(await p.evaluate(() => sessionStorage.getItem("gf_ask")), "Fix the cart"); await done();
  }
});

test("LP5 never in the desktop app, the phone app, an installed page or a pane, and never a flash of it for someone signed in or half way in", skip, async () => {
  const none = async (o, want, name) => { const { p, errors, ctx } = await open(o); await p.waitForFunction((w) => { const on = (q) => { const e = document.querySelector(q); return !!e && e.checkVisibility(); }; return on(w); }, want); const s = await shows(p); assert.equal(s.page, false, name); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("a")].filter((e) => e.checkVisibility() && /^\/(docs|download)/.test(e.getAttribute("href"))).map((e) => e.textContent)), [], name + ": Docs and the downloads are the website's"); assert.equal(s.title, "Go Farther · Coder", name); assert.ok(!(await p.evaluate(() => window.__seen)).some((c) => /gf-front/.test(c)), name + ": it flashed by"); assert.deepEqual(errors, []); await ctx.close(); return s; };
  assert.equal((await none({ ua: DESK_UA }, "#gfForm", "desktop app")).oldBar, false);
  assert.deepEqual([await none({ ua: APP_UA, width: 390, height: 844 }, "#gfForm", "phone app")].map((s) => [s.oldBar, s.oldBox, s.card]), [[false, false, true]], "the phone app opens on the sign-in card");
  await none({ init: () => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/standalone/.test(q) ? { matches: true, addEventListener() {} } : m(q)); } }, "#gfForm", "installed");
  for (const at of ["/", "/settings", "/gloopy"]) await none({ session: SESSION, at }, "#gfShell", "signed in at " + at);
  // Signed in, the two-factor code still to come; back from another site's sign-in; a session that just ended: the card, with no flash.
  for (const o of [{ session: { ...SESSION, mfa: true } }, { at: "/#gf_oauth_error=1" }, { init: () => sessionStorage.setItem("gf_signin_again", "1") }]) {
    const { p, done } = await open(o); await p.waitForSelector("#gfForm:visible"); assert.equal((await shows(p)).page, false); assert.ok(!(await p.evaluate(() => window.__seen)).some((c) => /gf-front/.test(c)), "it flashed by");
    if (o.session) { await p.waitForSelector("#gfStep3:not([hidden])"); assert.equal(await p.locator("#lpBack").isVisible(), false, "Cancel and sign out is the way back"); }
    else { await p.click("#lpBack"); await p.waitForSelector(".lp-hero:visible"); }
    await done();
  }
  // A link into the app, signed out: the first page, and the address stays for after signing in.
  const { p, done } = await open({ at: "/gloopy/schedule" }); assert.deepEqual(await shows(p), FRONT); await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); assert.equal(new URL(p.url()).pathname, "/gloopy/schedule"); await done();
  const f = await open(); await f.p.evaluate(() => { const i = document.createElement("iframe"); i.src = "/pane"; i.id = "pane"; document.body.append(i); }); const inner = await (await f.p.waitForSelector("#pane")).contentFrame(); await inner.waitForSelector("#gfGate:not([hidden])", { state: "attached" }); assert.equal(await inner.evaluate(() => document.documentElement.classList.contains("gf-front")), false); await f.ctx.close();
});

test("LP5b a link into the app, signed in to with Google or through a company, which come back to the front address: the page they were going to, also after one that didn't finish; nothing kept from an earlier one", skip, async () => {
  const claim = { status: 200, json: { session: SESSION, proof: "p" } }, path = (p) => p.evaluate(() => location.pathname + location.search);
  for (const at of ["/plugins/connectors", "/gloopy/plugins/connectors", "/gloopy/schedule?x=1"]) {
    const { ctx, p, done } = await open({ at }); let end = "#gf_oauth_error=1";
    await ctx.route("**/api/auth/oauth/**", (r) => (/claim/.test(r.request().url()) ? r.fulfill(claim) : r.fulfill({ contentType: "text/html", body: "<script>location.replace('/" + end + "')</script>" })));
    await p.click("#lpSignin"); await p.click('[data-provider="google"]'); await p.waitForFunction(() => /didn.t finish/.test((document.querySelector("#gfMsg") || {}).textContent || "")); assert.equal(await path(p), at, "no: the card, and the address is there for the next try");
    end = "#gf_oauth=" + "a".repeat(43); await p.click('[data-provider="google"]'); await p.waitForSelector("#gfShell:not([hidden])"); if (at === "/plugins/connectors") await p.waitForFunction(() => /\bDiscover\b/.test(document.body.innerText)); assert.equal((await path(p)).split("?")[0], at.split("?")[0]);
    assert.equal(await p.evaluate(() => sessionStorage.getItem("gf_signin_at")), null); await done();
  }
  // From the front page, after one that was left half way: the front page's own.
  const { ctx, p, done } = await open({ init: () => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); sessionStorage.setItem("gf_signin_at", "/settings"); } } });
  await ctx.route("**/api/auth/oauth/**", (r) => (/claim/.test(r.request().url()) ? r.fulfill(claim) : r.fulfill({ contentType: "text/html", body: "<script>location.replace('/#gf_oauth=" + "a".repeat(43) + "')</script>" })));
  await p.click("#lpSignin"); await p.click('[data-provider="google"]'); await p.waitForSelector("#gfShell:not([hidden])"); assert.match(await path(p), /^\/(gloopy)?$/); await done();
});

test("LP6 the Teams and Plans parts: nothing of them while off; each alone, and both, with their menu links", skip, async () => {
  for (const parts of [[], ["teams"], ["plans"], ["teams", "plans"]]) {
    const { p, done } = await open({ parts });
    const s = await p.evaluate(() => ({ menu: [...document.querySelectorAll(".lp-nav a")].filter((a) => a.checkVisibility()).map((a) => a.textContent), teams: !!document.querySelector("#lp-teams"), plans: !!document.querySelector("#lp-plans"), price: /\$20/.test(document.body.innerText), order: [...document.querySelectorAll("#gfLanding h2")].map((h) => h.innerText.replace(/\s+/g, " ").trim()), empty: [...document.querySelectorAll("#gfLanding > :not(svg):not(template)")].filter((e) => e.getBoundingClientRect().height < 40).length,
      gaps: [...document.querySelectorAll("#gfLanding > :not(svg):not(template)")].map((e) => e.getBoundingClientRect()).reduce((n, r, i, l) => n + (i && Math.abs(r.top - l[i - 1].bottom) > 1 ? 1 : 0), 0) }));
    assert.deepEqual(s, { menu: ["Coder and Mates", ...(parts.includes("teams") ? ["Teams"] : []), ...(parts.includes("plans") ? ["Plans"] : []), "Docs"], teams: parts.includes("teams"), plans: parts.includes("plans"), price: parts.includes("plans"),
      order: ["Meet your Mates and Coder.", ...(parts.includes("teams") ? ["Bring your people."] : []), ...(parts.includes("plans") ? ["Same features. Pick how much you use."] : []), "What will you make first?"], empty: 0, gaps: 0 }, parts.join("+") || "off");
    for (const t of parts) { await p.click(".lp-nav a[href='#lp-" + t + "']"); await p.waitForFunction((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top < innerHeight * 0.6 && r.bottom > 0; }, "#lp-" + t); }
    if (parts.length) { await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); assert.deepEqual(await p.$$eval(".lp-nav a", (l) => l.filter((a) => a.checkVisibility()).map((a) => a.textContent)), [], "on the card: no menu"); }
    await done();
  }
  assert.ok(html.indexOf("<h3>Mates</h3>") > 0 && html.indexOf("<h3>Mates</h3>") < html.indexOf("<h3>Coder</h3>"), "the Mates' card first");
});

const clip = (p) => p.evaluate(() => { const v = document.querySelector("#lpVid"); return { src: v.currentSrc.replace(/.*\/landing\/|\?.*/g, ""), paused: v.paused, tab: document.querySelector("[role=tab][aria-selected=true]").textContent, says: document.querySelector("#lpPlay").getAttribute("aria-label"), muted: v.muted }; });
const playing = (p, name) => p.waitForFunction((n) => { const v = document.querySelector("#lpVid"); return v.currentSrc.includes("/landing/" + n + ".") && !v.hidden && !v.paused && v.currentTime > 0.1; }, name);
/** The Mates window is code (landing-mate.js): `until` waits for something in it. */
const until = (p, f, ms = 60000) => p.waitForFunction(f, null, { timeout: ms }), says = (p, w) => p.waitForFunction((x) => document.querySelector("#lpPlay").getAttribute("aria-label") === x, w);
const asked = (p) => p.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /landing\/.*(mp4|webm|webp)/.test(n)));
test("LP7 the app window: the Mates first, by themselves and with no recording; Coder's only when asked for; tabs by mouse and keys; pause stays; off the screen it rests; the phone's own clip", skip, async () => {
  const { p, done } = await open({ height: 500 });
  assert.deepEqual(await p.$$eval("[role=tab]", (l) => l.map((b) => [b.textContent, b.getAttribute("aria-selected")])), [["Mates", "true"], ["Coder", "false"]], "the Mates first"); assert.match(await p.textContent("[data-says]:not([hidden])"), /names it Inbox/);
  await p.click(".lp-two a"); await until(p, () => document.querySelector("#lpMate .lpm-veil") && document.querySelector("#lpPanel").getBoundingClientRect().top < 300); assert.equal((await clip(p)).says, "Pause"); assert.equal(await p.locator("#lpVid").isVisible(), false); assert.deepEqual(await asked(p), [], "no recording is asked for");
  // Paused: it stands still, also after a scroll away and back; Play goes on from there.
  await p.click("#lpPlay"); await says(p, "Play"); const now = () => p.evaluate(() => document.querySelector("#lpMate").innerHTML); await p.waitForTimeout(400); const was = await now(); await p.waitForTimeout(900); assert.equal(await now(), was, "it stands still");
  await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" })); await p.waitForTimeout(400); await p.evaluate(() => document.querySelector("#lp-see").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(700); assert.equal(await now(), was, "still paused by the person");
  await p.click("#lpPlay"); await says(p, "Pause"); await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" })); await says(p, "Play"); await p.evaluate(() => document.querySelector("#lp-see").scrollIntoView({ behavior: "instant" })); await says(p, "Pause");
  // (Every scroll here is one jump: a press during a smooth one stops it half way, with the window off the screen, where it rests.)
  await p.click("#lpTab-coder"); await playing(p, "coder"); assert.deepEqual([(await clip(p)).muted, (await clip(p)).says, await p.locator("#lpMate").isVisible()], [true, "Pause", false]); assert.match(await p.textContent("[data-says]:not([hidden])"), /coffee shop/);
  // (Its end is told here, not reached: LP8 plays one to its real end.)
  await p.evaluate(() => { const v = document.querySelector("#lpVid"); v.pause(); v.dispatchEvent(new Event("ended")); }); await until(p, () => !document.querySelector("#lpMate").hidden, 15000).catch(async (e) => { throw new Error("the Mates did not come back: " + JSON.stringify(await clip(p)) + " " + e.message); }); assert.equal((await clip(p)).tab, "Mates", "Coder's ends, and the Mates come back");
  await p.focus("#lpTab-mate"); await p.keyboard.press("ArrowRight"); await playing(p, "coder"); assert.equal(await p.evaluate(() => document.activeElement.id), "lpTab-coder"); await p.keyboard.press("Home"); await says(p, "Pause"); assert.equal(await p.getAttribute("#lpTab-coder", "tabindex"), "-1"); assert.equal((await clip(p)).paused, true);
  const got = await asked(p); assert.ok(got.length && got.every((u) => /\/coder[a-z-]*\.\w+\?v=[0-9a-f]{10}$/.test(u)), "with their version"); await p.click("#lpSignin"); await says(p, "Play"); await done();
  const m = await open({ width: 390, height: 300 }); await m.p.tap(".lp-two a"); await until(m.p, () => document.querySelector("#lpMate.ph .lpm-s")); await m.p.tap("#lpTab-coder"); await playing(m.p, "coder-phone"); assert.ok((await asked(m.p)).every((n) => /-phone/.test(n))); await m.done();
});

for (const [name, o] of [["a computer", { width: 1280, height: 900 }], ["a phone", { width: 390, height: 844 }]]) test("LP7b a Mate is made, on " + name + ": its figure picked, its name and job typed, what it says is what the app says, the morning's email; then round again", skip, async () => {
  const { p, done } = await open(o); await p.evaluate(() => { window.__on = []; new MutationObserver(() => { const e = document.querySelector("#lpMate .lpm-cols .on"); if (e && window.__on.at(-1) !== e.dataset.k) window.__on.push(e.dataset.k); }).observe(document.querySelector("#lpMate"), { subtree: true, childList: true, attributes: true }); document.querySelector("#lpPanel").scrollIntoView({ block: "center", behavior: "instant" }); });
  await until(p, () => /drafts/.test((document.querySelector("#lpMate .lpm-log") || {}).textContent)); assert.deepEqual(await p.evaluate(() => window.__on), ["drip", "cat"], "one figure is picked, no trying of others");
  await p.evaluate(() => Promise.all([...document.querySelectorAll("#lpMate .lpm-log .lpm-pop")].flatMap((e) => e.getAnimations()).map((a) => a.finished.catch(() => {}))));
  const s = await p.evaluate(() => { const q = (x) => document.querySelector("#lpMate " + x), box = q(".lpm-box").getBoundingClientRect(), end = q(".lpm-log").lastElementChild.getBoundingClientRect(), w = document.querySelector("#lpPanel").getBoundingClientRect(); return { first: q(".lpm-m").textContent, hello: q(".lpm-ai").textContent, head: q(".lpm-head b").textContent, room: Math.round(box.top - end.bottom), clear: box.top - end.bottom >= 12, inside: box.right <= w.right && box.left >= w.left, focus: document.querySelectorAll("#lpMate :is(a,button,input,textarea,[tabindex])").length }; });
  assert.match(s.first, /^Inboxnow3 emails need you today$/); assert.deepEqual([s.head, s.clear, s.inside, s.focus], ["Inbox", true, true, 0], JSON.stringify(s));
  const real = hello({ name: "Inbox", job: "Read my email every morning and tell me what matters.", person: "Maya", has: () => true }).events[0].text; assert.equal(s.hello.replace(/’/g, "'"), real.replace(/’/g, "'"), "the app's own first words");
  await until(p, () => /Austin/.test(document.querySelector("#lpMate .lpm-log").textContent)); await done();
});

test("LP8 someone who asked for less motion: the finished picture, still, and Play; one at a time", skip, async () => {
  const { p, done } = await open({ calm: true }); await p.click(".lp-two a"); await until(p, () => /drafts/.test((document.querySelector("#lpMate .lpm-log") || {}).textContent), 5000);
  let c = await clip(p); assert.deepEqual([c.paused, c.says], [true, "Play"]); await p.click("#lpPlay"); await until(p, () => /Austin/.test(document.querySelector("#lpMate .lpm-log").textContent)); await says(p, "Pause");
  await p.click("#lpPlay"); await p.click("#lpTab-coder"); await p.waitForTimeout(400); assert.equal((await clip(p)).paused, true, "a tab doesn't start it");
  await p.click("#lpPlay"); await playing(p, "coder"); await p.evaluate(() => { const v = document.querySelector("#lpVid"); v.currentTime = v.duration - 0.1; }); await p.waitForFunction(() => document.querySelector("#lpVid").ended); await p.waitForTimeout(1900); c = await clip(p); assert.deepEqual([c.tab, c.says], ["Coder", "Play"], "the Mates do not start by themselves");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".lp-un path")).animationName), "none"); await done();
});

/** Every word's colour against what is behind it, by the usual rule; [worst, words]. */
const contrast = (p) => p.evaluate(() => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m[3] === 0 ? null : m; }, lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let worst = [99, ""]; const w = document.createTreeWalker(document.querySelector("#gfLanding"), NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest(".lp-sr,template") || e.getBoundingClientRect().width < 4) continue; let b = e, bg = null; while (b && !(bg = rgb(getComputedStyle(b).backgroundColor))) b = b.parentElement; const a = lum(rgb(getComputedStyle(e).color)), z = lum(bg || [255, 255, 255]), r = (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05); if (r < worst[0]) worst = [r, n.data.trim()]; }
  return worst;
});
for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [821, 900], [844, 390], [1130, 800], [1440, 900], [2200, 1200]]) test("LP9 " + width + " wide, light and dark, parts off and on: nothing runs off the side, nothing jumps, the words are readable, headings in order, a ring on what the keyboard is on", skip, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const dark of [false, true]) for (const parts of [[], ["teams", "plans"]]) {
    const name = [width, dark ? "dark" : "light", parts.length ? "all" : "off"].join("-"), { p, done } = await open({ width, height, dark, parts, calm: true });
    await p.evaluate(() => document.fonts.ready); assert.ok(await p.evaluate(() => document.fonts.check('500 16px "DM Sans"')), "its own font");
    assert.ok((await p.evaluate(() => window.__shift)) < 0.02, name + " jumped: " + (await p.evaluate(() => window.__shift)));
    const m = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, over: [...document.querySelectorAll("#gfLanding *")].filter((e) => e.checkVisibility() && !e.closest(".lp-sr,symbol,defs") && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 4), heads: [...document.querySelectorAll("#gfLanding :is(h1,h2,h3)")].map((h) => Number(h.tagName[1])),
      dl: (() => { const a = document.querySelector(".lp-dl").getBoundingClientRect(), h = document.createRange(); h.selectNodeContents(document.querySelector(".lp-hero h1")); return [...h.getClientRects()].some((r) => r.width && r.left < a.right && r.right > a.left && r.top < a.bottom - 2 && r.bottom > a.top && r.height < 140 && r.top + r.height * 0.15 < a.bottom); })() }));
    assert.deepEqual([m.wide <= 0, m.over, m.dl], [true, [], false], name); assert.equal(m.heads[0], 1); assert.ok(m.heads.every((h, i) => !i || h <= m.heads[i - 1] + 1) && m.heads.filter((h) => h === 1).length === 1, "headings: " + m.heads);
    const [r, words] = await contrast(p); assert.ok(r >= 4.5, name + ": " + r.toFixed(2) + " " + words);
    if (SHOTS) { await p.evaluate(() => document.querySelector("#lp-see").scrollIntoView()); await p.waitForTimeout(500); await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await p.waitForTimeout(150); await p.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true }); }
    await p.keyboard.press("Tab"); const ring = await p.evaluate(() => { const a = document.activeElement; return [!!a.closest("#gfLanding"), getComputedStyle(a).outlineStyle, parseFloat(getComputedStyle(a).outlineWidth) >= 2]; }); assert.deepEqual(ring, [true, "solid", true], name);
    await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " card"); assert.equal(await p.evaluate(() => { const c = document.querySelector("#gfForm").getBoundingClientRect(); return [...document.querySelectorAll(".dl-app, .lp-btn")].filter((n) => n.checkVisibility()).map((n) => n.getBoundingClientRect()).some((r) => r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top); }), false, name + ": a button over the card");
    if (SHOTS && !parts.length) await p.screenshot({ path: path.join(SHOTS, name + "-signin.png") });
    await done();
  }
});
test("LP10 pressed before the app's own script is there: the card opens as soon as it is", skip, async () => {
  const { p, done } = await open({ hold: true, init: () => { document.addEventListener("readystatechange", () => { if (document.readyState === "interactive") { const t = setInterval(() => { const b = document.querySelector("#lpStart"); if (window.gfLandingMoved && b) { clearInterval(t); window.__early = typeof window.gfSignin !== "function"; b.click(); } }, 0); } }); } });
  await p.waitForSelector("#gfMail:visible"); assert.deepEqual(await shows(p), CARD); assert.equal(await p.evaluate(() => window.__early), true); await done();
});

test("LP10 the sign-in card on a short laptop screen is whole, its Mates clear of the bar; in dark the page is one shade; asked for a code, the Mates stay", skip, async () => {
  for (const dark of [false, true]) {
    const { p, done } = await open({ width: 1366, height: 640, dark }); await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible");
    const s = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), bg = (q) => getComputedStyle(document.querySelector(q)).backgroundColor; return { end: r("#gfForm").bottom <= innerHeight, clear: r("#gfMates svg").top >= r(".lp-top .lp-logo").bottom && r("#lpBack").right < r(".lp-top .lp-logo").left && r("#lpBack").bottom < r("#gfForm").top, one: bg("body") === bg("#gfGate") }; });
    assert.deepEqual(s, { end: true, clear: true, one: true }, dark ? "dark" : "light");
    await p.fill("#gfMail", "maya@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfCode:visible"); assert.equal(await p.textContent("#gfTitle"), "Check your email"); assert.equal(await p.locator("#gfMates svg").count(), 4); await done();
  }
});

test("LP11 on a phone, signing in is the whole screen and not a card, in the app and on the website, light and dark: one plain page, the figures whole, nothing past the edge", skip, async () => {
  for (const ua of [APP_UA, undefined]) for (const dark of [false, true]) for (const [width, height] of [[390, 844], [320, 568]]) {
    const { p, done } = await open({ width, height, dark, ua }); if (!ua) await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible"); await p.waitForSelector("#gfMates svg");
    const s = await p.evaluate(() => { const c = getComputedStyle(document.querySelector("#gfForm")), bg = (q) => getComputedStyle(document.querySelector(q)).backgroundColor, r = (q) => document.querySelector(q).getBoundingClientRect(), b = document.querySelector("#lpBack");
      return { card: [c.backgroundColor, c.boxShadow, c.borderTopWidth, c.borderTopLeftRadius], one: bg("body") === bg("#gfGate"), color: bg("#gfGate"), whole: r("#gfMates svg").bottom <= r("#gfForm").top + 1, side: document.documentElement.scrollWidth <= innerWidth, back: b.checkVisibility() && r("#lpBack").top >= r(".lp-top .lp-logo").bottom && r("#lpBack").bottom <= r("#gfMates svg").top + 8 }; });
    assert.deepEqual(s, { card: ["rgba(0, 0, 0, 0)", "none", "0px", "0px"], one: true, color: dark ? "rgb(27, 27, 27)" : "rgb(255, 255, 255)", whole: true, side: true, back: !ua }, [ua ? "app" : "web", dark, width].join(" ")); await done();
  }
});

// THE CODE SCREEN AND THE WAY BACK (2026-12-25)
test("LP12 the way back is at the page's top left, never on the card: from the code to the email, from the email to the first page; an app has it on the code only", skip, async () => {
  for (const [width, height, ua] of [[1440, 900], [1200, 800], [390, 844], [390, 844, APP_UA]]) {
    const { p, done } = await open({ width, height, ua }), name = width + (ua ? " app" : ""); if (!ua) await p.click("#lpSignin"); await p.waitForSelector("#gfMail:visible");
    const at = () => p.evaluate(() => { const b = document.querySelector("#lpBack"), r = b.getBoundingClientRect(), f = document.querySelector("#gfForm"), m = document.querySelector("#gfMates svg").getBoundingClientRect(), l = document.querySelector(".lp-top .lp-logo"), k = l.getBoundingClientRect();
      return { there: b.checkVisibility(), inside: f.contains(b), corner: r.left < 40 && r.top < 100, clear: r.bottom <= m.top && !(l.checkVisibility() && r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top) }; });
    const good = { there: true, inside: false, corner: true, clear: true };
    if (ua) assert.equal((await at()).there, false, name); else assert.deepEqual(await at(), good, name);
    await p.fill("#gfMail", "maya@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfCode:visible"); assert.deepEqual(await at(), good, name + " code");
    await p.click("#lpBack"); await p.waitForSelector("#gfMail:visible"); assert.equal(await p.inputValue("#gfMail"), "maya@example.com", "the address is still there");
    if (!ua) { await p.click("#lpBack"); await p.waitForSelector(".lp-hero:visible"); } await done();
  }
});
test("LP13 the code's six boxes: they show what is typed, take a pasted code with words round it, and the sixth number signs in; on a phone it is all in the middle of the screen", skip, async () => {
  const { p, done } = await open({ width: 390, height: 844, ua: APP_UA }); await p.waitForSelector("#gfMail:visible");
  await p.evaluate(() => { window.__codes = []; window.Auth.verifyCode = async (e, c) => { window.__codes.push(c); throw new Error("That code isn't right."); }; });
  await p.fill("#gfMail", "maya@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfCode:visible");
  const boxes = () => p.evaluate(() => [...document.querySelectorAll("#gfCodeSix b")].map((b) => b.textContent + (b.classList.contains("now") ? "<" : "")).join("|")), codes = () => p.evaluate(() => window.__codes);
  assert.equal(await boxes(), "<|||||"); await p.keyboard.type("4a17"); assert.equal(await boxes(), "4|1|7|<||"); assert.deepEqual(await codes(), []);
  assert.deepEqual(await p.evaluate(() => { const g = getComputedStyle(document.querySelector("#gfGate"), "::after").position, c = getComputedStyle(document.querySelector("#gfForm"), "::before"); return [g, c.position, c.top]; }), ["static", "fixed", "0px"], "the fade under the clock is not the room that keeps the page in the middle");
  assert.deepEqual(await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return [Math.abs(r("#gfMates").top - (innerHeight - r("#gfForm").bottom)) < 12, document.querySelector("#gfLegal").checkVisibility(), document.querySelector("#gfForm .gf-sub").innerText]; }), [true, false, "We sent a code to maya@example.com"]);
  await p.click("#gfGo"); await p.waitForFunction(() => /6-digit code/.test(document.querySelector("#gfMsg").textContent)); assert.deepEqual(await codes(), [], "three numbers are not a code");
  await p.evaluate(() => { const i = document.querySelector("#gfCode"); i.focus(); i.select(); document.execCommand("insertText", false, "Your code is 123 456."); });
  await p.waitForFunction(() => /isn't right/.test(document.querySelector("#gfMsg").textContent)); assert.deepEqual(await codes(), ["123456"], "sent once, by itself"); assert.equal(await boxes(), "<|||||", "empty, to type it again");
  await p.keyboard.type("654321"); await p.waitForFunction(() => window.__codes.length === 2); assert.deepEqual(await codes(), ["123456", "654321"]);
  await p.setViewportSize({ width: 390, height: 500 }); assert.ok(await p.evaluate(() => document.querySelector("#gfGo").getBoundingClientRect().bottom <= innerHeight && document.querySelector("#gfMates svg").getBoundingClientRect().top >= 0), "with the keyboard open the boxes and the button are still in sight"); await done();
});
test("LP14 on a phone or a tablet the first page has no Mac and Windows downloads; the page's foot still links to them", skip, async () => {
  for (const [ua, width] of [["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1", 390], ["Mozilla/5.0 (Linux; Android 15; SM-S931B) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36", 412]]) {
    const { p, done } = await open({ ua, width }); assert.equal(await p.locator(".dl-app:visible").count(), 0, ua); assert.ok(await p.locator("#lpSignin").isVisible()); assert.ok(await p.locator(".lp-foot a[href='/download']").isVisible()); await done();
  }
});
