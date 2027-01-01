// CODER'S CONNECTORS PAGE (2026-12-27; public/coder-connectors.js over the page the Mates have): GitHub always first, its sign-in, On and Off, Disconnect
// and tools; Type "From GitHub"; Advanced in Add custom connector; what goes wrong. Drawn in Chromium over the Worker's own routes; the connector
// servers are made up. (The desktop app's part: connlist-1214.test.mjs. The server refusing what is off: gh-off-1227.test.mjs.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, misfits } from "./phone-site.mjs";
import { connectors, rec, net, done, M } from "./fixtures/connectors-page.mjs";
import { githubOffNow as githubOff } from "../src/coder-github.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
after(done);
const PLUG = "plugin:db-tools:query", HAVE = () => [rec("cstripe001", "Stripe", { disabled: true }), rec("clinear001", "Linear", { status: "auth", auth: "oauth", tools: [] }), rec("cairtab001", "Airtable"), rec("cplugin001", PLUG, { fromPlugin: "db-tools" })];
const G = '.mcx-row[data-row="github"]', note = (p, t) => p.waitForFunction((x) => { const n = document.querySelector("#gfApp .mcx .cx-note"); return n && !n.hidden && n.textContent === x; }, t);
const list = (p) => p.$$eval(".mcx-row[data-row]", (l) => l.map((r) => [r.querySelector(".mcx-n > span:last-child"), r.querySelector(".mcx-ty"), r.querySelector(".mcx-st"), r.querySelector("button")].map((e) => e.textContent)));
const end = async (x, ...known) => { assert.deepEqual(x.errors.filter((e) => !known.some((k) => k.test(e))), []); await x.end(); };
const kept = async (x) => JSON.parse(x.bucket.m.get("coder/u1/tools.json") || "{}"), until = async (f, why) => { for (let i = 0; i < 160; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail("waited for " + why); };
const now = (p, n) => p.locator('[data-cx-tool="github:' + n + '"] input:checked').getAttribute("value"), set = (p, n, v) => p.locator('[data-cx-tool="github:' + n + '"] input[value="' + v + '"]').evaluate((e) => e.click()), all = (p, g) => p.innerText('.mcx-sb[data-g="' + g + '"]');
const opened = async (o = {}) => { const x = await connectors({ gh: "on", have: HAVE(), ...o }); await x.p.click(G + " button"); await x.p.waitForSelector(".mcx-m li"); return x; };

T("CCP1 GitHub is first, the rest from A to Z; it says only Connected; not signed in: Needs sign-in and Sign in; off: Off; a plugin's connector is From GitHub under its own name; no maker's name", async () => {
  for (const phone of [false, true]) for (const [gh, row] of [["on", ["GitHub", "Web", "Connected", "Manage"]], ["out", ["GitHub", "Web", "Needs sign-in", "Sign in"]], ["off", ["GitHub", "Web", "Off", "Manage"]]]) {
    const x = await connectors({ gh, have: HAVE(), phone, dark: phone && gh === "on" }), { p } = x; await p.waitForSelector(G + " .mcx-st");
    await p.waitForFunction(() => !/Loading/.test(document.querySelector(".mcx").textContent));
    assert.deepEqual(await list(p), [row, ["Airtable", "Web", "Connected", "Manage"], ["Linear", "Web", "Needs sign-in", "Sign in"], ["query", "From GitHub", "Connected", "Manage"], ["Stripe", "Web", "Off", "Manage"]]);
    const t = await p.innerText(".mcx"); assert.doesNotMatch(t, /as ana|Built in|Made by|Import|Hide my secret keys/); assert.equal(await p.locator(G + ".is-off").count(), gh === "off" ? 1 : 0);
    const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await end(x);
  }
});

T("CCP2 Sign in starts GitHub's own sign-in, once for two presses; one that can't start says so and can be pressed again", async () => {
  const x = await connectors({ gh: "out" }), { p } = x; await p.waitForSelector(G + ' [data-cx="sign"]');
  await p.route("https://github.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>GitHub</h1>" }));
  x.answer = (k) => (k === "GET /github/start" ? [500, { error: "GitHub is busy. Try again." }] : null); await p.click(G + ' [data-cx="sign"]'); await note(p, "GitHub is busy. Try again."); x.answer = null; x.slow = 300;
  x.asked.length = 0; await p.evaluate((g) => { const b = () => document.querySelector(g + ' [data-cx="sign"]'); b().click(); b().click(); }, G); await p.waitForURL("https://github.com/**"); assert.equal(x.asked.filter((k) => /github\/start/.test(k)).length, 1); await end(x);
});

T("CCP2b back from GitHub: on the Connectors page when it was begun there, and it says how it went; begun somewhere else, a no is said over the box, where nobody was told; each is said once", async () => {
  const x = await connectors({ gh: "out" }), { p } = x, sign = async () => { await p.waitForSelector(G + ' [data-cx="sign"]'); await p.click(G + ' [data-cx="sign"]'); await p.waitForURL("https://github.com/**"); };
  await p.route("https://github.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>GitHub</h1>" }));
  await sign(); await p.goto("https://gofarther.test/?github=failed"); await note(p, "GitHub did not connect. Try again."); assert.equal(new URL(p.url()).pathname + new URL(p.url()).search, "/plugins/connectors");
  await sign(); await p.goto("https://gofarther.test/?github=connected"); await note(p, "GitHub is connected.");
  await sign(); await p.goto("https://gofarther.test/?github=finish&code=c&state=s"); await note(p, "GitHub did not connect. Try again.");
  await p.goto("https://gofarther.test/?github=failed"); await p.waitForFunction(() => { const e = document.querySelector("#gfApp :is(#cdNlErr, .cd-errbar)"); return e && e.textContent === "GitHub did not connect. Try again." && e.getClientRects().length; }); assert.equal(await p.locator("#gfApp .mcx").count(), 0);
  await p.goto("https://gofarther.test/?github=connected"); await p.waitForSelector("#gfApp :is(#cdNlIn, #cdIn)"); await p.waitForTimeout(700); assert.equal(await p.locator("#gfApp :is(#cdNlErr, .cd-errbar, .mcx)").count(), 0); await end(x);
});

T("CCP3 GitHub's page: On/Off, Disconnect, the line, Read-only and Write/delete tools; choices are saved one by one and for a group, stay after a reload, and are Coder's own", async () => {
  for (const phone of [false, true]) {
    const x = await opened({ phone }), { p } = x, t = (await p.innerText(".mcx-m")).replace(/\s+/g, " "); assert.match(t, /^GitHub On Disconnect Work on your repositories and pull requests in cloud chats\. Tool permissions Read-only tools /); assert.deepEqual(await p.$$eval("section[data-g]", (l) => l.map((e) => e.querySelectorAll("li").length)), [2, 5]); assert.doesNotMatch(t, /https?:|every pull request|Review a pull request|Auto-fix a pull request/);
    assert.deepEqual(await p.$$eval(".mcx-m li .mcx-tn", (l) => l.map((e) => e.textContent.replace(/i$/, "").trim())).then((l) => ["Code review", "Auto-fix"].every((n) => l.includes(n))), true);
    assert.deepEqual([await now(p, "pr_read"), await now(p, "auto_fix"), await now(p, "push_branch")], ["allow", "ask", "ask"]);
    await set(p, "auto_fix", "deny"); await until(async () => (await kept(x)).tools?.["github:auto_fix"] === "deny" || (await kept(x))["github:auto_fix"] === "deny" || JSON.stringify(await kept(x)).includes('"github:auto_fix":"deny"'), "saved"); assert.equal(await all(p, "write"), "Custom");
    await p.click('.mcx-sb[data-g="write"]'); await p.click('.mcx-menu [data-v="allow"]'); await until(async () => (JSON.stringify(await kept(x)).match(/"github:\w+":"allow"/g) || []).length === 5, "the whole group"); assert.equal(await all(p, "write"), "Allow");
    // (Fast presses: the last one is what is kept.)
    x.slow = 120; await set(p, "pull", "deny"); await set(p, "pull", "ask"); await set(p, "pull", "deny"); await p.waitForTimeout(1200); x.slow = 0; assert.match(JSON.stringify(await kept(x)), /"github:pull":"deny"/);
    await p.reload(); await p.waitForSelector(".mcx-m li"); assert.deepEqual([await now(p, "auto_fix"), await now(p, "pull"), await now(p, "pr_read")], ["allow", "deny", "allow"]);
    assert.deepEqual(await misfits(p).then((m) => [m.wide, m.out]), [0, []]); await end(x);
  }
});

T("CCP4 Off and On are kept, and keep the sign-in; off, all but the switch and Disconnect is grey; by keyboard too", async () => {
  const x = await opened(), { p } = x; await p.focus('[data-cx="flip"]'); await p.keyboard.press("Enter"); await until(() => githubOff(x.bucket, "u1"), "off kept");
  assert.equal(await p.getAttribute('[data-cx="flip"]', "aria-checked"), "false"); assert.ok(x.bucket.m.has("coder/u1/github.json"), "the sign-in stays"); assert.equal(await p.locator(".mcx-m li input:not(:disabled)").evaluateAll((l) => l.filter((e) => !e.closest("[inert], fieldset[disabled]")).length), 0);
  await p.reload(); await p.waitForSelector('[data-cx="flip"][aria-checked="false"]'); await p.click(".mks-page .cd-page-back"); await p.waitForSelector(G + ".is-off");
  await p.click(G + " button"); await p.click('[data-cx="flip"]'); await until(async () => !(await githubOff(x.bucket, "u1")), "on again"); await p.waitForSelector(".mcx-m li"); assert.equal(await now(p, "push_branch"), "ask"); await end(x);
});

T("CCP5 Disconnect: the words, Escape and Cancel keep it, then GitHub waits for a sign-in; another connector has the same words with its name", async () => {
  const x = await opened(), { p } = x, ask = async () => (await p.innerText('[role="alertdialog"]')).replace(/\s+/g, " ").trim(); await p.click('[data-cx="disconnect"]');
  assert.equal(await ask(), "Disconnect GitHub? Coder won’t be able to use it anymore. Nothing in your GitHub is deleted. You can connect it again later. Cancel Disconnect"); await p.keyboard.press("Escape"); await p.waitForSelector('[role="alertdialog"]', { state: "detached" }); assert.ok(await p.isVisible(".mcx-m")); assert.ok(x.bucket.m.has("coder/u1/github.json"));
  await p.click('[data-cx="disconnect"]'); await p.click('[role="alertdialog"] [data-yes]'); await note(p, "GitHub is disconnected."); assert.deepEqual((await list(p))[0], ["GitHub", "Web", "Needs sign-in", "Sign in"]); assert.ok(!x.bucket.m.has("coder/u1/github.json"));
  await p.click('[data-row="cairtab001"] button'); await p.click('[data-cx="disconnect"]'); assert.match(await ask(), /^Disconnect Airtable\? Coder won’t be able to use it anymore\. Nothing in your Airtable is deleted\. You can connect it again later\./); await p.click('[role="alertdialog"] [data-yes]'); await note(p, "Airtable is disconnected."); await end(x);
});

T("CCP6 Turn off all connectors turns GitHub off for Coder too, says it, and leaves the Mates alone", async () => {
  const x = await connectors({ gh: "on", have: HAVE() }), { p } = x; await p.waitForSelector(G + " .is-ok"); await p.click("[data-cx-all]"); await note(p, "All connectors are off."); await until(() => githubOff(x.bucket, "u1"), "GitHub counts as off"); await p.reload(); await p.waitForSelector(G); assert.ok(await p.isChecked("[data-cx-all]"));
  const said = async () => (await list(p)).map((r) => r[0] + ": " + r[2]); await p.waitForFunction(() => !/Loading/.test(document.querySelector(".mcx").textContent)); assert.deepEqual(await said(), ["GitHub: Off", "Airtable: Off", "Linear: Needs sign-in", "query: Off", "Stripe: Off"]);
  assert.equal((await (await x.raw("GET", "/connectors?for=mates")).json()).allOff, false); await p.click("[data-cx-all]"); await note(p, "Connectors are back on."); await until(async () => !(await githubOff(x.bucket, "u1")), "on");
  await until(async () => (await said()).join() === "GitHub: Connected,Airtable: Connected,Linear: Needs sign-in,query: Connected,Stripe: Off", "each as it was"); await end(x);
});

T("CCP7 + Add on the website: Custom connector, and Local connector greyed with Only in the desktop app; on a phone it opens Custom at once", async () => {
  const x = await connectors({ gh: "on" }), { p } = x; await p.click('[data-cx="add"]'); assert.equal((await p.innerText(".cx-addmenu")).replace(/\s+/g, " ").trim(), "Custom connector A tool on the internet that isn’t in Discover Local connector Only in the desktop app"); assert.ok(await p.$eval('.cx-addmenu [data-cx="local"]', (e) => e.disabled || e.getAttribute("aria-disabled") === "true"));
  assert.deepEqual(await p.$eval(".cx-addmenu", (e) => { const r = e.getBoundingClientRect(), b = document.querySelector('[data-cx="add"]').getBoundingClientRect(); return [r.top >= b.bottom, r.left >= 0, r.right <= innerWidth, r.bottom <= innerHeight]; }), [true, true, true, true], "under its button, whole on the screen");
  await p.keyboard.press("Escape"); assert.equal(await p.locator(".cx-addmenu").count(), 0); assert.ok(await p.isVisible(G)); await end(x);
  const y = await connectors({ gh: "on", phone: true }); await y.p.click('[data-cx="add"]'); await y.p.waitForSelector(".mcx-add"); assert.equal(await y.p.locator(".cx-addmenu").count(), 0); await y.p.keyboard.press("Escape"); assert.equal(await y.p.locator(".mcx-add").count(), 0); await end(y);
});

T("CCP8 Add custom connector: Advanced is closed at first; sign in later, a client of one's own and scopes are sent; a wrong address and a slow answer; two presses add it once; only Coder's", async () => {
  for (const [phone, width] of [[false], [true, 320]]) {
    const x = await connectors({ gh: "on", phone, ...(width ? { width } : {}), w: net({ signIn: ["sec.example.com"] }) }), { p } = x; await p.waitForSelector(G); if (width) await p.setViewportSize({ width, height: 640 });
    await p.click('[data-cx="add"]'); if (!phone) await p.click('.cx-addmenu [data-cx="custom"]'); await p.waitForSelector(".mcx-add"); assert.equal(await p.$eval(".mcx-add details", (e) => e.open), false);
    await p.fill("#mcxUrl", "not an address"); await p.click(".mcx-add [type=submit]"); await p.waitForSelector(".mcx-e:not([hidden])"); assert.ok((await p.innerText(".mcx-e")).length > 8);
    await p.fill("#mcxName", "Our <b>tool</b>"); await p.fill("#mcxUrl", "https://sec.example.com/mcp"); await p.click(".mcx-add summary"); await p.check("input[name=mcxWhen][value=later]"); await p.fill("#mcxCid", "my-client"); await p.fill("#mcxCsec", "hush-hush"); await p.fill("#mcxScopes", "read write"); assert.match(await p.innerText(".mcx-add .cx-cb"), /^https:\/\/gofarther\.test\/api\/coder\/connectors\/callback/);
    const m = await p.evaluate(() => { const b = document.querySelector(".mcx-add [type=submit]"); b.scrollIntoView(); const r = b.getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth]; }); assert.deepEqual(m, [true, true], "Continue can be reached");
    let body = null, n = 0; x.slow = 300; x.answer = (k, b) => { if (k === "POST /connectors") { n++; body = b; } return null; }; await p.evaluate(() => { const f = document.querySelector(".mcx-add"), g = f.matches("form") ? f : f.querySelector("form"); g.requestSubmit(); g.requestSubmit(); });
    await note(p, "Our <b>tool</b> is added. Sign in when you need it."); assert.equal(n, 1); assert.deepEqual([body.later, body.clientId, body.clientSecret, body.scopes], [true, "my-client", "hush-hush", "read write"]); assert.equal(await p.locator(".mcx-n b").count(), 0);
    assert.ok(![...x.bucket.m.values()].some((v) => String(v).includes("hush-hush")), "the secret is sealed"); assert.deepEqual([(await x.list("coder")).length, (await x.list("mates")).length], [1, 0]); await end(x);
  }
});

T("CCP9 what fails says so and shows nothing that wasn't kept: a choice, the switch, the list of tools, GitHub's own answer; then it works again", async () => {
  const x = await opened(), { p } = x; x.answer = (k) => (/tool-choices/.test(k) ? [500, { error: "x" }] : null); await set(p, "push_branch", "allow"); await p.waitForSelector(".mcx .cx-note:not([hidden])"); await until(async () => (await now(p, "push_branch")) === "ask", "shown as it is kept"); assert.doesNotMatch(JSON.stringify(await kept(x)), /push_branch":"allow/);
  x.answer = (k) => (/github\/state/.test(k) ? [500, { error: "x" }] : null); await p.click('[data-cx="flip"]'); await until(async () => (await p.getAttribute('[data-cx="flip"]', "aria-checked")) === "true", "still on"); assert.equal(await githubOff(x.bucket, "u1"), false);
  x.answer = (k) => (/^GET .*tool-choices/.test(k) ? [500, {}] : null); await p.reload(); await note(p, "Its tools could not be loaded. Try again."); await p.goto("https://gofarther.test/plugins/skills"); await p.waitForSelector('[data-mks-top="connectors"]'); x.answer = (k) => (/^GET \/github$/.test(k) ? [500, {}] : null); await p.click('[data-mks-top="connectors"]'); await p.waitForSelector(G + " .is-warn"); assert.equal(await p.innerText(G + " .mcx-st"), "Not working"); assert.equal((await list(p)).length, 5, "the others are there");
  x.answer = null; await p.click(G + " button"); await p.waitForSelector(G + " .is-ok"); await end(x, /^$/);
});

T("CCP10 two tabs: what one saves, the other shows when it is looked at again; a slow GitHub never holds up the rest, and never says Needs sign-in meanwhile", async () => {
  const x = await connectors({ gh: "on", have: HAVE() }), { p } = x; await p.waitForSelector(G + " .is-ok"); await x.raw("POST", "/github/state", { off: true }); await x.raw("POST", "/tool-choices", { id: "github:pull", value: "deny" });
  await p.evaluate(() => { const d = Date.now; Date.now = () => d() + 6000; dispatchEvent(new Event("focus")); }); await p.waitForSelector(G + ".is-off"); await x.raw("POST", "/github/state", { off: false }); await end(x);
  const y = await connectors({ gh: "on", have: HAVE(), at: "/plugins/skills" }), q = y.p; y.answer = (k) => (/^GET \/github$/.test(k) ? new Promise((r) => setTimeout(() => r([200, { connected: true, login: "ana" }]), 2500)) : null); await q.evaluate(() => { window.__saw = false; new MutationObserver(() => { const r = document.querySelector('.mcx-row[data-row="github"]'); if (r && /Needs sign-in/.test(r.textContent)) window.__saw = true; }).observe(document.body, { childList: true, subtree: true }); });
  await q.click('[data-mks-top="connectors"]'); await q.waitForSelector('[data-row="cairtab001"]', { timeout: 2000 }); await q.waitForSelector(G + " .is-ok"); assert.equal(await q.evaluate(() => window.__saw), false); await end(y);
});

T("CCP11 many connectors, long and odd names, 320 wide and dark: nothing runs off the side, GitHub stays first, the search finds by name, Escape shuts a tool menu and not the page", async () => {
  const many = Array.from({ length: 90 }, (_, i) => rec("cmany" + String(i).padStart(5, "0"), i % 3 ? "ツール عربي " + i : "W".repeat(40) + i)), x = await connectors({ gh: "on", have: many, phone: true, dark: true }), { p } = x; await p.setViewportSize({ width: 320, height: 640 }); await p.waitForSelector(G + " .is-ok");
  const l = await list(p); assert.equal(l.length, 91); assert.equal(l[0][0], "GitHub"); const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]);
  await p.fill(".mcx .cx-search input", "git"); assert.deepEqual((await list(p)).map((r) => r[0]), ["GitHub"]); await p.click(G + " button"); await p.waitForSelector(".mcx-m li"); assert.deepEqual(await misfits(p).then((v) => [v.wide, v.out]), [0, []]);
  await p.click('.mcx-sb[data-g="read"]'); await p.keyboard.press("Escape"); assert.equal(await p.locator(".mcx-menu").count(), 0); assert.ok(await p.isVisible(".mcx-m")); await p.click(".mks-page .cd-page-back"); await p.waitForSelector(G); await end(x);
});

T("CCP12 the Mates' page has none of it: no GitHub, no hidden-keys switch, no Advanced", async () => {
  const y = await connectors({ have: HAVE() }); await y.p.waitForSelector(".mcx-row[data-row]"); assert.equal(await y.p.locator('#gfGloopyApp [data-row="github"], #gfGloopyApp .mcx-sec').count(), 0); await y.p.click('[data-cx="add"]'); if (await y.p.locator('[data-cx="custom"]').count()) await y.p.click('[data-cx="custom"]'); await y.p.waitForSelector(".mcx-add"); assert.equal(await y.p.locator(".mcx-add details").count(), 0); await end(y);
});
