// A TEAM'S SECURITY ON THE PAGE, FROM END TO END (2026-12-25; public/team-security.js, app.js, auth.js). The real page in a browser with the
// real Worker, a pretend Supabase and a pretend company (secure-fakes.mjs): set up, tried, switched on, signed in through, refused, and
// two steps asked for; the website, the desktop app and the phone app, light and dark. No network, no account.
//
//   SEC_SHOTS=<folder> node --test test/team-security-page-1225.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { world, metadata, APP } from "./secure-fakes.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.SEC_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
let B = null;
test.after(async () => { if (B) await B.close(); });

/** The page in one place, signed in as `who` (or not). `as`: who signs in at the company, or null: it says no. */
async function open(w, { who = null, where = "web", dark = false, at = "/team/settings", as = null, app = "1.2.0", init = null } = {}) {
  B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] });
  const phone = where === "phone", errors = [], ctl = { as, down: false, hold: null, asked: [] };
  const ctx = await B.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, userAgent: "Mozilla/5.0 " + (phone ? "(iPhone) GoFartherApp/" + app : "(Macintosh)"), locale: "en-US" });
  const [proof, team] = who ? who.proof.split("~") : [], place = team ? JSON.stringify({ id: team, uid: Object.values(w.kept(team).people).find((x) => x.uid === who.uid).place, person: who.uid }) : "";
  await ctx.addInitScript(([s, d, pl]) => { if (location.host !== "gofarther.test") return; if (d) localStorage.setItem("gf_theme", "dark"); if (s && !sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("gf_session_v1", s); if (pl) localStorage.setItem("gf_in_team", pl); } }, [who ? JSON.stringify({ ...who.session, proof }) : "", dark, place]);
  if (phone) await ctx.addInitScript(() => { window.sheet = []; window.Capacitor = { Plugins: { Browser: { open: (o) => { window.sheet.push(o.url); }, close: async () => { window.sheet.push("closed"); } }, App: { addListener: (n, f) => { if (n === "appUrlOpen") window.appLink = (url) => f({ url }); }, getLaunchUrl: async () => null } } }; });
  if (init) await ctx.addInitScript(init);
  await ctx.route(APP + "/**", async (route) => {
    const q = route.request(), u = new URL(q.url());
    if (u.pathname.startsWith("/api/")) {
      ctl.asked.push(q.method() + " " + u.pathname);
      if (ctl.hold && /security/.test(u.pathname)) await ctl.hold;
      if (ctl.down && /security/.test(u.pathname)) return route.abort();
      const h = { ...q.headers() }; delete h.host;
      const r = await w.raw(u.pathname + u.search, { method: q.method(), headers: h, ...(q.postDataBuffer() ? { body: q.postDataBuffer() } : {}) });
      // (No GitHub here. Asked of the server all the same, which may refuse the team's place first.)
      if (r.status === 503 && u.pathname.startsWith("/api/coder/github")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(u.pathname.endsWith("repos") ? { ok: true, repos: [{ repo: "ana/shop" }] } : { ok: true, connected: true, login: "ana" }) });
      return route.fulfill(r);
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  // The company's own page: somebody signs in there and is sent back.
  await ctx.route("https://login.company.test/**", (route) => { const to = ctl.as ? w.company(route.request().url(), ctl.as) : null; return to ? route.fulfill({ status: 302, headers: { location: APP + to } }) : route.fulfill({ status: 302, headers: { location: APP + "/?error=server_error&error_code=unexpected_failure&error_description=x" } }); });
  await ctx.route(/^(?!https:\/\/(gofarther\.test|login\.company\.test)|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto(APP + at, { waitUntil: "domcontentloaded" });
  const see = (t, sel = "body") => p.waitForFunction(([a, s]) => [...document.querySelectorAll(s)].some((x) => x.innerText.replace(/\s+/g, " ").includes(a)), [t, sel], { timeout: 15000 }).catch(async () => { throw new Error("never saw: " + t + "\n" + (await p.innerText("body")).slice(-1500)); });
  const press = (t, sel = ".ts-dlg") => p.locator(sel).getByRole("button", { name: t, exact: true }).click();
  const flip = (t) => p.getByRole("switch", { name: t, exact: true }).click();
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, name + (where === "web" ? "" : "-" + where) + (dark ? "-dark" : "") + ".png") }); } };
  const fits = async () => assert.deepEqual(await p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(".ts *, .ts-dlg *, .ts-note *, #gfForm *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).map((e) => e.className + ":" + e.textContent.slice(0, 40)); }), []);
  return { ctx, p, ctl, errors, see, press, flip, shot, fits };
}
const run = (name, f) => test(name, { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const w = world(), all = [], go = async (o) => { const x = await open(w, o); all.push(x); return x; };
  try { await f(w, go); for (const x of all) assert.deepEqual(x.errors, []); } finally { for (const x of all) await x.ctx.close(); w.close(); }
});
/** Somebody signed in with their email account, in the team. */
const inside = (p, id) => ({ session: p.session, uid: p.uid, proof: p.proof.split("~")[0] + "~" + id });
const LOOKS = [["web", false], ["web", true], ["phone", false], ["phone", true]];

for (const [where, dark] of LOOKS) run("set up from nothing to on, " + where + (dark ? ", dark" : ""), async (w, go) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"); await w.join(t.owner, t.id, "leo@sunny-shop.com"); await w.join(t.owner, t.id, "sam@freelance.dev");
  const x = await go({ who: inside(t.owner, t.id), where, dark, as: { email: "ana@sunny-shop.com" } }), { p, see, press, shot, fits } = x;
  await see("People sign in with Google, Microsoft or Okta"); await see("1 of 3 people have it"); await shot("01-security"); await fits();
  await press("Set up", ".ts"); await see("Prove your company’s web domain"); await shot("02-domain");
  await p.fill('[name="domain"]', "gmail.com"); await press("Add"); await see("gmail.com", ".ts-err"); await shot("02-domain-refused");
  await p.fill('[name="domain"]', "sunny-shop.com"); await p.press('[name="domain"]', "Enter"); await see("gofarther-domain-verification="); await shot("03-domain-line"); await fits();
  await press("Check now"); await p.waitForSelector(".ts-err"); await shot("03-domain-notyet");
  w.txt.set("sunny-shop.com", [await p.innerText(".ts-cp code")]); await press("Check now"); await see("sunny-shop.com is proved."); await shot("04-domain-proved");
  await see("https://sb.test/auth/v1/sso/saml/acs"); await see("In Okta"); await shot("05-side-okta"); await fits();
  for (const [n, words] of [["Microsoft", "Enterprise applications"], ["Google", "Add custom SAML app"], ["Another", "Make a new SAML 2.0 app"]]) { await press(n); await see(words); await shot("05-side-" + n.toLowerCase()); await fits(); }
  await press("Next"); await see("Connect your company"); await p.fill('[name="link"]', "https://10.0.0.1/metadata"); await press("Connect"); await p.waitForSelector(".ts-err"); await shot("06-connect-refused"); await fits();
  await p.setInputFiles('[name="file"]', { name: "metadata.xml", mimeType: "text/xml", buffer: Buffer.from(metadata("https://idp.sunny-shop.com/saml")) }); await see("metadata.xml"); await shot("06-connect"); await press("Connect");
  await see("Connected to idp.sunny-shop.com"); await shot("07-test"); await press("Test sign-in");
  // (The phone app and the desktop app open the company's page beside them; the website goes there and comes back to this page.)
  if (where === "phone") { const url = await p.waitForFunction(() => window.sheet[0]).then((h) => h.jsonValue()); const r = await w.call(w.company(url, { email: "ana@sunny-shop.com" })); assert.match(r.raw, /All done/); const back = /gofarther:\/\/back\?n=[\w-]+/.exec(r.raw)[0]; await p.evaluate((u) => window.appLink(u), back); }
  await see("It works"); await see("ana@sunny-shop.com", ".ts-dlg"); await shot("08-works"); await fits(); assert.equal(new URL(p.url()).pathname + new URL(p.url()).hash, "/team/settings");
  await press("Turn on"); await see("Everyone uses it"); await shot("09-manage"); await fits();
  await x.flip("Everyone uses company sign-in"); await see("the team closes for them"); await see("sam@freelance.dev", ".ts-dlg"); await shot("10-need"); await press("Turn on"); await p.waitForSelector('[data-ts="need"][aria-checked="true"]');
  await x.flip("New people join by themselves"); await see("without an invite"); await shot("11-join"); await press("Turn on"); await p.waitForSelector('[data-ts="join"][aria-checked="true"]');
  await press("Disconnect"); await see("Type DISCONNECT"); assert.equal(await p.locator('[data-ts="cut"]').isDisabled(), true); await shot("12-disconnect"); await press("Cancel"); await press("Done");
  await see("On for sunny-shop.com. Everyone uses it"); await shot("13-on");
  await x.flip("Two-step sign-in for everyone"); await see("Who has two-step sign-in"); await see("Not yet", ".ts-dlg"); await shot("14-who"); await fits(); await press("Done");
  await press("See list", ".ts"); await see("ana proved sunny-shop.com"); await shot("15-events"); await fits(); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".ts-dlg"));
  assert.equal(await p.evaluate(() => !!document.querySelector("[data-tm-security] .ts-row")), true, "Escape closes the dialog, not the page under it");
  const S = w.kept(t.id).sec; assert.deepEqual([S.sso.on, S.sso.need, S.sso.join, S.mfa.on], [true, true, true, true]);
});

run("loading, out of reach, not switched on, and somebody else's", async (w, go) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), pro = await w.join(t.owner, t.id, "pro@sunny-shop.com", "premium"), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com");
  const x = await go({ who: inside(t.owner, t.id) }); await x.see("Company sign-in (SAML SSO)");
  let free; x.ctl.hold = new Promise((ok) => { free = ok; }); await x.p.reload(); await x.see("One moment…", ".ts"); await x.shot("20-loading"); x.ctl.down = true; x.ctl.hold = null; free();
  await x.see("Check your connection."); await x.shot("21-out-of-reach"); x.ctl.down = false; await x.press("Try again", ".ts"); await x.see("Company sign-in (SAML SSO)");
  w.env.SUPABASE_SERVICE_KEY = ""; await x.p.reload(); await x.see("Not switched on at Go Farther yet"); await x.press("Set up", ".ts"); await x.see("isn’t switched on at Go Farther yet"); await x.shot("22-not-ready"); w.env.SUPABASE_SERVICE_KEY = "service-key-never-shown";
  for (const who of [pro, leo]) { const m = await go({ who: inside(who, t.id) }); await m.p.waitForSelector("#gfShell:not([hidden])"); await m.p.waitForTimeout(1500); assert.equal((await m.p.innerText("body")).includes("Company sign-in (SAML SSO)"), false); if (who === leo) await m.shot("24-not-owner"); assert.equal(m.ctl.asked.some((q) => /security/.test(q)), false); }
});

for (const [where, dark] of LOOKS) run("signing in through the company, " + where + (dark ? ", dark" : ""), async (w, go) => {
  const t = await w.withSso(); await w.join(t.owner, t.id, "leo@sunny-shop.com");
  const x = await go({ where, dark, at: "/", as: { email: "leo@sunny-shop.com" } }), { p, see, shot } = x;
  const type = async () => { await p.evaluate(() => { if (!document.getElementById("gfGate").classList.contains("signing")) document.getElementById("gfSignin").click(); }); await p.fill("#gfMail", "leo@sunny-shop.com"); await p.click("#gfGo"); await see("Sign in through your company"); };
  await type(); await see("People at sunny-shop.com"); await shot("30-card"); await x.fits();
  // A code all the same: their own account.
  await p.click("#gfCoMail"); await see("Check your email"); await p.click("#lpBack"); await type();
  await p.click("#gfGo");
  if (where === "phone") { const url = await p.waitForFunction(() => window.sheet[0]).then((h) => h.jsonValue()); await see("Finish signing in in your browser."); await shot("31-card-browser"); const r = await w.call(w.company(url, x.ctl.as)); assert.equal(r.status, 200); const link = /gofarther:\/\/signin\?id=[\w-]{43}/.exec(r.raw)[0];
    await p.evaluate(() => window.appLink("gofarther://signin?id=../../x")); await p.evaluate((u) => window.appLink(u), link); }
  await p.waitForSelector("#gfShell:not([hidden])"); const s = await p.evaluate(() => JSON.parse(localStorage.getItem("gf_session_v1"))); assert.equal(s.proof.includes("~"), false); assert.ok((await p.evaluate(() => window.Auth.proof())).endsWith("~" + t.id)); assert.equal(s.user.email, "leo@sunny-shop.com");
  for (let i = 0; i < 50 && !x.ctl.asked.includes("GET /api/coder/projects"); i++) await p.waitForTimeout(100); assert.ok(x.ctl.asked.includes("GET /api/coder/projects")); await p.waitForTimeout(500); assert.equal(await p.locator(".ts-dlg").count(), 0, "and their team is open");
});
run("signing in: the company's own link, a refusal, and an app from before", async (w, go) => {
  const t = await w.withSso();
  const a = await go({ at: "/?company=sunny-shop.com", as: { email: "new@sunny-shop.com" } }); await a.see("People at sunny-shop.com"); assert.equal(await a.p.locator("#gfCoMail").isHidden(), true); assert.equal(new URL(a.p.url()).search, "");
  await a.p.click("#gfGo"); await a.see("You are not in this team yet. Ask your team’s owner to invite you.", "#gfMsg"); await a.shot("32-refused");
  const b = await go({ at: "/?company=sunny-shop.com", as: null }); await b.see("People at"); await b.p.click("#gfGo"); await b.see("Your company’s sign-in did not let you in.", "#gfMsg");
  const c = await go({ at: "/?company=sunny-shop.com", where: "phone", app: "0.1.0" }); await c.see("People at"); await c.p.click("#gfGo"); await c.see("Update the Go Farther app", "#gfMsg"); assert.deepEqual(await c.p.evaluate(() => window.sheet), []);
  assert.ok(t.id);
});

for (const [where, dark] of LOOKS) run("a team that asks for more, " + where + (dark ? ", dark" : ""), async (w, go) => {
  const t = await w.withSso(), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com"), here = (p) => inside(p, t.id);
  await w.sec(t.owner, t.id, "sso", { need: true });
  const x = await go({ who: here(leo), where, dark, at: "/", as: { email: "leo@sunny-shop.com" } }), { p, see, press, shot } = x;
  await see("Sunny Shop uses company sign-in"); assert.equal((await p.innerText("body")).includes("not open to this account"), false); await shot("40-needs-company"); await x.fits(); await p.keyboard.press("Escape"); await see("Sunny Shop uses company sign-in");
  await press("Continue to your company");
  if (where === "phone") { const url = await p.waitForFunction(() => window.sheet[0]).then((h) => h.jsonValue()); await see("I’m done"); await shot("41-needs-company-browser"); await press("I’m done"); await see("You are not signed in there yet."); await shot("41-not-yet"); await x.fits(); await w.call(w.company(url, x.ctl.as)); await press("I’m done"); }
  await p.waitForFunction(() => !document.querySelector(".ts-dlg") && document.getElementById("gfShell") && !document.getElementById("gfShell").hidden && !location.hash); await p.waitForTimeout(600); assert.equal(await p.locator(".ts-dlg").count(), 0);
  // Two steps asked for: set up here, and the team opens.
  await w.sec(t.owner, t.id, "sso", { need: false }); await w.sec(t.owner, t.id, "mfa", { on: true, also: true });
  await p.reload(); await see("Sunny Shop asks for two-step sign-in"); await shot("42-needs-two"); await x.fits(); await press("Set it up"); await see("Scan this with your authenticator app"); await shot("43-two-code"); await x.fits();
  await p.fill('[name="code"]', "111111"); await press("Turn on"); await see("That code didn't work"); await p.fill('[name="code"]', "654321"); await press("Turn on");
  await p.waitForFunction(() => { const s = JSON.parse(localStorage.getItem("gf_session_v1") || "null"); return s && JSON.parse(atob(s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal === "aal2"; }); await p.waitForTimeout(800); assert.equal(await p.locator(".ts-dlg").count(), 0);
});
run("a second step about to come off is said, and stopped", async (w, go) => {
  w.env.CODER_PLANS = "on";
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), leo = await w.twoStep(await w.join(t.owner, t.id, "leo@sunny-shop.com")); await w.call("/api/coder/projects", { who: leo, team: t.id });
  const o = await go({ who: inside(t.owner, t.id) }); await o.press("2 of 2 people have it", ".ts"); await o.press("Lost it?"); await o.see("Turn off leo’s second step?"); await o.shot("50-reset"); await o.press("Turn it off in 24 hours"); await o.see("asked by ana"); await o.shot("51-reset-asked");
  const x = await go({ who: leo, at: "/" }); await x.see("asked to turn off your two-step sign-in", ".ts-note"); await x.shot("52-reset-told"); await x.fits(); await x.press("Keep it on", ".ts-note"); await x.p.waitForFunction(() => !document.querySelector(".ts-note")); assert.deepEqual(w.kept(t.id).sec.resets, {});
});
