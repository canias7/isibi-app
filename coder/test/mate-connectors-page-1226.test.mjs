// THE MATES' CONNECTORS PAGE (2026-12-26; public/mate-connectors.js, inside mate-skills.js's page): its lists, an opened connector, Add custom
// connector, and the way back from a tool's sign-in. Drawn in Chromium over the Worker's own routes; the connector servers are made up.
// MCX_SHOT=<dir> saves pictures of what a check failed on.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, misfits } from "./phone-site.mjs";
import { connectors, rec, net, done, M } from "./fixtures/connectors-page.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
after(done);
const HAVE = () => [rec("cstripe001", "Stripe", { disabled: true }), rec("clinear001", "Linear", { status: "auth", auth: "oauth", tools: [] }), rec("cairtab001", "Airtable", { perms: { create_records: "ask", create_table: "block" } }), rec("ccompany01", "Company calendar")];
const names = (p) => p.$$eval(".mcx-row:not(.mcx-head) .mcx-n > span:last-child", (l) => l.map((e) => e.firstChild.textContent));
const note = (p, t) => p.waitForFunction((x) => { const n = document.querySelector("#gfGloopyApp .mcx .cx-note"); return n && !n.hidden && n.textContent === x; }, t);
const arrow = (p) => p.innerText("#gfGloopyApp .mks-page .cd-page-back"), dead = async (x) => { assert.deepEqual(x.errors, []); await x.end(); };
const add = async (x, url, name = "") => { const { p } = x; if (!(await p.locator(".mcx-add").count())) { await p.click('[data-cx="add"]'); } await p.fill("#mcxName", name); await p.fill("#mcxUrl", url); await p.click(".mcx-add [type=submit]"); };
const said = async (p) => { await p.waitForSelector(".mcx-e:not([hidden])", { timeout: 40_000 }); return p.innerText(".mcx-e"); };

T("MCX1 Yours: from A to Z, Type says Web or Custom, the status words, GitHub not there, one switched off greyed; values stand under their titles, on a phone under the name", async () => {
  for (const phone of [false, true]) {
    const x = await connectors({ have: HAVE(), phone }), { p } = x; await p.waitForSelector(".mcx-row[data-row]");
    assert.deepEqual(await names(p), ["Airtable", "Company calendar", "Linear", "Stripe"]);
    assert.deepEqual(await p.$$eval(".mcx-row[data-row]", (l) => l.map((r) => [r.querySelector(".mcx-ty").textContent, r.querySelector(".mcx-st").textContent, r.querySelector("button").textContent, r.classList.contains("is-off")])), [["Web", "Connected", "Manage", false], ["Custom", "Connected", "Manage", false], ["Web", "Needs sign-in", "Sign in", false], ["Web", "Off", "Manage", true]]);
    const at = await p.$$eval(".mcx-row", (l) => l.map((r) => [...r.children].slice(1, 3).map((c) => Math.round(c.getBoundingClientRect().left)))); if (!phone) for (const a of at) assert.deepEqual(a, at[0]);
    assert.deepEqual(await p.$$eval(".mcx-head > div", (l) => l.map((e) => e.textContent)), ["Connector", "Type", "Status", ""]); assert.equal(await p.locator('.mcx:has-text("GitHub")').count(), 0);
    if (phone) { const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); assert.ok(await p.$$eval(".mcx-row[data-row]", (l) => l.every((r) => { const [n, ty, st, bt] = [...r.children].map((c) => c.getBoundingClientRect()), mid = (b) => b.top + b.height / 2; return mid(ty) > mid(n) && Math.abs(mid(ty) - mid(st)) < 4 && st.left >= ty.right && st.right <= bt.left; })), "on a phone the kind and the state are on one line under the name (2026-12-29)"); }
    await p.fill(".cx-search input", "CAL"); assert.deepEqual(await names(p), ["Company calendar"]); await p.fill(".cx-search input", "<b>😀 عربي"); assert.match(await p.innerText(".mcx-none"), /No connector matches “<b>😀 عربي”/); assert.equal(await p.$eval(".mcx-row, .mcx-none", (e) => e.querySelectorAll("b").length), 0); await dead(x);
  }
});

T("MCX2 Discover: one list from A to Z with no groups and no Status title; a connected one stays, Connected; Connect adds it only to the Mates and says so; what it needs signs in", async () => {
  const x = await connectors({ have: HAVE(), w: net({ signIn: ["mcp.notion.com"] }) }), { p } = x; await p.click('[data-cx-tab="discover"]');
  const l = await names(p); assert.ok(l.length > 100, String(l.length)); assert.deepEqual(l, [...l].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }))); assert.equal(new Set(l).size, l.length, "each name once");
  assert.deepEqual(await p.$$eval(".mcx-head > div", (e) => e.map((d) => d.textContent)), ["Connector", "Type", ""]); assert.equal(await p.locator(".mcx .cx-chip, .mcx .cx-group").count(), 0);
  assert.equal(await x.row("Airtable").locator(".mcx-st.is-ok").innerText(), "Connected"); assert.equal(await x.row("Linear").locator("button").innerText(), "Sign in"); assert.equal(await x.row("Stripe").locator(".mcx-st").innerText(), "Off");
  await p.fill(".cx-search input", "sentry"); await p.click('.mcx-row [data-cx="connect"]'); await note(p, "Sentry is connected."); assert.equal(await p.getAttribute('[data-cx-tab="yours"]', "aria-selected"), "true"); assert.deepEqual(await names(p), ["Airtable", "Company calendar", "Linear", "Sentry", "Stripe"]);
  assert.ok((await x.list("mates")).includes("Sentry")); assert.ok(!(await x.list("coder")).includes("Sentry")); await dead(x);
});

T("MCX3 Manage: one arrow, in the bar, says where it goes; the browser's Back and a reload keep the place; it checks itself without holding the page up; no address, no Check again, no All tools", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); assert.match(await arrow(p), /Back to chat/); x.slow = 1500; await x.row("Airtable").locator("button").click();
  await p.waitForSelector(".mcx-m li", { timeout: 1000 }); assert.match(await arrow(p), /Your connectors/); assert.equal(await p.locator(".mks-page .cd-page-back:visible, .mcx [data-act=back]").count(), 1); assert.ok(await p.isVisible('[data-mks-top="skills"]'), "Skills and Connectors stay there");
  await p.waitForTimeout(200); assert.ok(x.asked.includes("POST /connectors/cairtab001?for=mates"), "checked by itself"); const t = await p.innerText(".mcx"); assert.doesNotMatch(t, /Check again|https?:|All tools|All:/); assert.match(t, /Tool permissions/);
  x.slow = 0; await p.reload(); await p.waitForSelector(".mcx-m li"); assert.match(await arrow(p), /Your connectors/); await p.goBack(); await p.waitForSelector(".mcx-row[data-row]"); assert.match(await arrow(p), /Back to chat/); await p.goForward(); await p.waitForSelector(".mcx-m"); await p.click(".mks-page .cd-page-back"); await p.waitForSelector(".mcx-row[data-row]");
  await x.row("Airtable").locator("button").click(); await p.click('[data-mks-top="skills"]'); await p.click('[data-mks-top="connectors"]'); await p.waitForSelector(".mcx-row[data-row]"); assert.match(await arrow(p), /Back to chat/); await dead(x);
  const y = await connectors({ have: HAVE(), phone: true }), q = y.p; await y.row("Airtable").locator("button").click(); await q.waitForSelector(".mcx-m"); await q.click(".mks-page .cd-page-back"); await q.waitForSelector(".mcx-row[data-row]"); await dead(y);
});

T("MCX4 permissions: each tool's own switch, a group's menu that sets them all and says Custom only while they differ; saved for the Mates alone, in the order they were pressed", async () => {
  for (const phone of [false, true]) {
    const x = await connectors({ have: HAVE(), phone }), { p } = x, g = (k) => p.innerText('.mcx-sb[data-g="' + k + '"]'), tool = (n) => p.locator('[data-cx-tool="' + n + '"]'), now = (n) => tool(n).locator("input:checked").getAttribute("value"), kept = async (side) => (await M.readConnectors(x.bucket, "u1", side)).find((c) => c.id === "cairtab001").perms;
    await x.row("Airtable").locator("button").click(); await p.waitForSelector(".mcx-m li"); assert.deepEqual([await g("read"), await g("write"), await now("create_records"), await now("update_records"), await now("create_table")], ["Ask", "Custom", "ask", "ask", "deny"]);
    await p.click('.mcx-sb[data-g="write"]'); assert.deepEqual(await p.$$eval(".mcx-menu button", (l) => l.map((b) => b.textContent + (b.getAttribute("aria-checked") === "true" ? "*" : ""))), ["Custom*", "Allow", "Ask", "Never"]); await p.click('.mcx-menu [data-v="ask"]');
    assert.equal(await g("write"), "Ask"); for (const n of ["create_records", "update_records", "create_table"]) assert.equal(await now(n), "ask"); await p.click('.mcx-sb[data-g="write"]'); assert.deepEqual(await p.$$eval(".mcx-menu button", (l) => l.map((b) => b.textContent)), ["Allow", "Ask", "Never"]); await p.keyboard.press("Escape"); assert.equal(await p.locator(".mcx-menu").count(), 0);
    x.slow = 150; const press = (n, v) => tool(n).locator('input[value="' + v + '"]').evaluate((e) => e.click()); await press("search", "deny"); await press("search", "ask"); await press("search", "deny"); await press("list_records", "allow"); assert.equal(await g("read"), "Custom"); await p.waitForTimeout(1500); x.slow = 0;
    const k = await kept("mates"); assert.deepEqual([k.search, k.list_records, k.create_table, k.update_records], ["block", "allow", "ask", "ask"]); assert.deepEqual([await now("search"), await now("list_records")], ["deny", "allow"]); assert.equal((await kept("coder")).create_table, "block", "Coder's stay as they were");
    assert.equal(await p.locator(".mcx-gt:visible").count(), phone ? 0 : 2); if (!phone) { await p.click('.mcx-gt[data-g="read"]'); assert.equal(await p.locator('section[data-g="read"] li:visible').count(), 0); }
    x.cut = true; x.answer = () => [500, { error: "x" }]; await press("create_table", "allow"); await p.waitForTimeout(300); x.answer = null; await p.waitForSelector(".cx-note:not([hidden])"); await p.reload(); await p.waitForSelector(".mcx-m li"); assert.equal(await now("create_table"), "ask"); await dead(x);
  }
});

T("MCX5 off: all but the switch and Disconnect is grey and can't be pressed, with no box about it; on again it works; Coder's is untouched", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await x.row("Company calendar").locator("button").click(); await p.waitForSelector(".mcx-m li"); assert.match(await p.innerText(".cx-warnbox"), /^Custom connector\./); assert.equal(await p.innerText(".mcx .mks-sw"), "On"); await p.click(".mcx .mks-sw"); assert.equal(await p.innerText(".mcx .mks-sw"), "Off");
  assert.deepEqual(await p.evaluate(() => { const o = (q) => getComputedStyle(document.querySelector(q)).opacity; return [document.querySelector(".mcx-dim").inert, o(".mcx-dim") !== "" && o(".mcx-dim") < 0.5, o(".mcx-who") !== "" && o(".mcx-who") < 0.5, o(".mcx .mks-sw")]; }), [true, true, true, "1"]); /* (read in one go: the page is drawn again when the save answers) */ assert.equal(await p.locator('.mcx-m :text("turned off"), .mcx-m .cx-note:visible').count(), 0); assert.ok(await p.isEnabled('[data-cx="disconnect"]'));
  await p.waitForTimeout(300); const st = async (s) => !!(await M.readConnectors(x.bucket, "u1", s)).find((c) => c.id === "ccompany01").disabled; assert.deepEqual([await st("mates"), await st("coder")], [true, false]);
  await p.goBack(); assert.ok(await p.$eval('[data-row="ccompany01"]', (e) => e.classList.contains("is-off"))); await x.row("Company calendar").locator("button").click(); await p.click(".mcx .mks-sw"); await p.waitForTimeout(300); assert.equal(await st("mates"), false); assert.equal(await p.$eval(".mcx-dim", (e) => e.inert), false);
  for (let i = 0; i < 5; i++) await p.click(".mcx .mks-sw"); await p.waitForTimeout(800); assert.equal(await st("mates"), true); assert.equal(await p.innerText(".mcx .mks-sw"), "Off"); await dead(x);
});

T("MCX6 Disconnect asks first, in these words; Cancel leaves it; Disconnect takes it from the Mates only and says so; one already gone elsewhere is no mistake", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await x.row("Airtable").locator("button").click(); await p.click('[data-cx="disconnect"]'); const b = p.locator('.mks-veil [role="alertdialog"]');
  assert.deepEqual((await b.innerText()).split("\n").filter(Boolean), ["Disconnect Airtable?", "Your Mates won’t be able to use it anymore. Nothing in your Airtable is deleted. You can connect it again later.", "Cancel", "Disconnect"]); await b.locator('button:text-is("Cancel")').click(); assert.ok((await x.list()).includes("Airtable"));
  await p.click('[data-cx="disconnect"]'); await b.locator('button:text-is("Disconnect")').click(); await note(p, "Airtable is disconnected."); assert.ok(!(await names(p)).includes("Airtable")); assert.match(await arrow(p), /Back to chat/); assert.deepEqual([(await x.list("mates")).includes("Airtable"), (await x.list("coder")).includes("Airtable")], [false, true]);
  await x.row("Stripe").locator("button").click(); await M.removeConnector(x.bucket, "u1", "cstripe001", { side: "mates" }).catch(() => {}); await p.click('[data-cx="disconnect"]'); await b.locator('button:text-is("Disconnect")').click(); await note(p, "Stripe is disconnected."); await dead(x);
});

T("MCX7 + Add opens its window at once, on the website, in the desktop app and on a phone: a Mate's connector is of one kind", async () => {
  for (const o of [{}, { desk: "new" }, { phone: true }]) { const x = await connectors(o), { p } = x; assert.equal(await p.getAttribute('[data-cx="add"]', "aria-haspopup"), null); await p.click('[data-cx="add"]'); assert.equal(await p.innerText(".mcx-add h2"), "Add custom connector"); assert.equal(await p.locator('.cx-addmenu, [data-cx="local"]').count(), 0); await dead(x); }
  for (const dark of [false, true]) { const x = await connectors({ phone: true, dark }); await x.p.click('[data-cx="add"]'); const c2 = await x.p.$eval(".mcx-add [type=submit]", (e) => { const s = getComputedStyle(e), sum = (t) => t.match(/\d+/g).slice(0, 3).reduce((a, b) => a + Number(b), 0); return Math.abs(sum(s.color) - sum(s.backgroundColor)); }); assert.ok(c2 > 400, "Continue can be read: " + c2); await dead(x); }
});

T("MCX8 Add custom connector: its words, name first, no Advanced; what is wrong is said in the window with what was typed kept, and nothing half-added is left; it fits a small phone", async () => {
  const w = net({ dead: ["dead.example.com", "localhost", "10.0.0.1", "x"], broken: ["web.example.com"], signIn: ["locked.example.com"], refuse: true }), x = await connectors({ w }), { p } = x; await p.click('[data-cx="add"]');
  assert.deepEqual((await p.innerText(".mcx-add .mks-box")).split("\n").filter(Boolean), ["Add custom connector", "Connect your Mates to a tool that isn’t in the list, like your company’s own software or a server you’re building.", "Name", "Web address", "Only use connectors from developers you trust. Go Farther doesn’t check which tools they offer or whether they change.", "Cancel", "Continue"]);
  assert.deepEqual(await p.$$eval(".mcx-add input", (l) => l.map((i) => i.id + "|" + i.placeholder)), ["mcxName|For example, Company calendar", "mcxUrl|https://mcp.example.com/mcp"]); assert.equal(await p.evaluate(() => document.activeElement.id), "mcxName");
  for (const [u, re] of [["", /Type its web address/], ["   ", /Type its web address/], ["not an address", /./], ["ftp://x.example.com", /./], ["https://localhost/mcp", /./], ["https://10.0.0.1/mcp", /./], ["https://dead.example.com/mcp", /./], ["https://web.example.com/mcp", /./], ["https://nothing.example.com/other", /./], ["https://locked.example.com/mcp", /^This tool can’t be added with a link\.$/]]) {
    await add(x, u, "Kept 😀"); const t = await said(p); assert.match(t, re, u); assert.ok(t.length < 200, u + ": " + t); assert.doesNotMatch(t, /client id|client secret|OAuth|undefined|\{/i, u); assert.equal(await p.inputValue("#mcxUrl"), u); assert.equal(await p.inputValue("#mcxName"), "Kept 😀"); assert.deepEqual(await x.list(), [], u); assert.ok(await p.isEnabled(".mcx-add [type=submit]"));
    await p.fill("#mcxUrl", "x"); assert.equal(await p.locator(".mcx-e:not([hidden])").count(), 0);
  }
  await p.click(".mcx-add [data-no]"); assert.equal(await p.locator(".mcx-add").count(), 0); await dead(x);
  for (const [width, height] of [[320, 568], [360, 640]]) { const y = await connectors({ phone: true, w: net({ dead: ["dead.example.com"] }) }), q = y.p; await q.setViewportSize({ width, height }); await q.click('[data-cx="add"]'); await add(y, "https://dead.example.com/mcp"); await said(q); const b = await q.locator(".mcx-add .mks-box").boundingBox(), go = await q.locator(".mcx-add [type=submit]").boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= width && b.y >= 0 && b.y + b.height <= height, JSON.stringify(b)); assert.ok(go.y + go.height <= height, JSON.stringify(go)); await dead(y); }
});

T("MCX9 added: straight to Yours with '<Name> is connected.'; no name gives its own; the longest, emoji and right-to-left names stay in their row; pressed twice it is added once; the window closed meanwhile keeps the list right", async () => {
  for (const phone of [false, true]) {
    const x = await connectors({ phone }), { p } = x; await add(x, "https://one.example.com/mcp", "Team wiki"); await note(p, "Team wiki is connected."); assert.equal(await p.locator(".mcx-add").count(), 0); await add(x, "https://two.example.com/mcp"); await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 2); const own = (await names(p)).find((n) => n !== "Team wiki"); assert.ok(own && !/undefined/.test(own), own);
    await add(x, "https://three.example.com/mcp", "W".repeat(60)); await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 3); assert.ok((await names(p)).some((n) => n.length === 40)); await add(x, "https://four.example.com/mcp", "تقويم الشركة 📅"); await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 4); const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]);
    x.slow = 600; await p.click('[data-cx="add"]'); await p.fill("#mcxUrl", "https://five.example.com/mcp"); await p.evaluate(() => { const f = document.querySelector(".mcx-add form"); f.requestSubmit(); f.requestSubmit(); }); await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 5); assert.equal(x.asked.filter((k) => /^POST \/connectors\?/.test(k)).length, 5);
    await add(x, "https://six.example.com/mcp", "Six"); await p.click(".mcx-add [data-no]"); await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 6); assert.deepEqual(await x.list("coder"), []); await dead(x);
  }
});

T("MCX10 the tool's own sign-in, in this window: back on the MATES' Yours, connected and said; refused there, it says so and still needs its sign-in; the browser's Back from it leaves the page ready", async () => {
  const w = net({ signIn: ["wiki.example.com"] }), x = await connectors({ w }), { p } = x; await add(x, "https://wiki.example.com/mcp", "Team wiki"); await p.waitForSelector("#no"); await p.click("#no"); await note(p, "The sign-in did not finish. Try again."); assert.equal(await x.row("Team wiki").locator(".mcx-st").innerText(), "Needs sign-in"); assert.equal(new URL(p.url()).pathname + new URL(p.url()).search, "/gloopy/plugins/connectors");
  await x.row("Team wiki").locator("button").click(); await p.waitForSelector("#yes"); await p.goBack(); await p.waitForSelector(".mcx-row[data-row]"); assert.ok(await x.row("Team wiki").locator("button").isEnabled());
  await x.row("Team wiki").locator("button").click(); await p.waitForSelector("#yes"); await p.click("#yes"); await note(p, "Team wiki is connected."); assert.equal(await x.row("Team wiki").locator(".mcx-st").innerText(), "Connected"); assert.match(await arrow(p), /Back to chat/); assert.ok(await p.isVisible("#gfGloopyApp")); assert.deepEqual(await x.list("coder"), []);
  await p.reload(); await p.waitForSelector(".mcx-row[data-row]"); assert.equal(await p.locator(".cx-note:visible").count(), 0, "said once"); await dead(x);
});

T("MCX11 the desktop app: the sign-in's end comes by the app's link and is finished here, on the page it was begun on; an app from before sends no word of it and works as it did", async () => {
  for (const side of ["mates", "coder"]) {
    const w = net({ signIn: ["wiki.example.com"] }), x = await connectors({ w, desk: "new" }), { p } = x, heads = []; await p.waitForSelector(".mcx .cx-bar"); p.on("request", (r) => { if (/\/connectors/.test(r.url())) heads.push(r.headers()["x-gf-app"]); }); await p.waitForFunction(() => typeof window.__back === "function");
    x.head = { "x-gf-app": "desktop" }; const c = await (await x.raw("POST", "/connectors" + (side === "mates" ? "?for=mates" : ""), { name: "Team wiki", url: "https://wiki.example.com/mcp" }, x.head)).json(), st = new URL(c.signIn).searchParams.get("state");
    const back = await x.raw("GET", "/connectors/callback?code=ok&state=" + encodeURIComponent(st)), link = back.headers.get("location") || /gofarther:\/\/back\?[^"']+/.exec(await back.text())[0].replace(/&amp;/g, "&"), q = Object.fromEntries(new URL(link).searchParams); assert.equal(q.connector, "finish"); assert.equal(q.for, side === "mates" ? "mates" : undefined);
    // (No line for a moment as the app comes to the front: asked once more, and finished.)
    let cut = 0; await x.ctx.route("**/connectors/finish**", (r) => (cut++ ? r.fallback() : r.abort("connectionreset"))); await p.evaluate((v) => window.__back(v), q);
    await note(p, "Team wiki is connected."); assert.equal(cut, 2); assert.equal(await x.row("Team wiki").locator(".mcx-st").innerText(), "Connected");
    assert.ok(heads.length && heads.every((h) => h === "desktop"), JSON.stringify(heads)); await p.evaluate(() => window.__back({ connector: "failed", for: "mates" })); await note(p, "The sign-in did not finish. Try again."); await dead(x);
  }
  const old = await connectors({ desk: "old" }), hs = []; old.p.on("request", (r) => { if (/\/connectors/.test(r.url())) hs.push(r.headers()["x-gf-app"]); }); await old.p.reload(); await old.p.waitForSelector(".mcx .cx-bar"); assert.ok(hs.length && hs.every((h) => !h)); await dead(old);
});

T("MCX12 when the answer is slow, broken, missing or signed out: the page says so and Try again works; nothing it holds is lost", async () => {
  for (const [what, a, re] of [["broken", () => [200, { nope: 1 }], /could not be loaded/], ["500", () => [500, { error: "x" }], /./], ["signed out", () => [401, { error: "sign in" }], /./]]) {
    const x = await connectors({ have: HAVE(), slow: 0 }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); x.answer = a; await p.reload(); await p.waitForSelector(".mcx-none button"); assert.match(await p.innerText(".mcx-none"), re, what); assert.doesNotMatch(await p.innerText(".mcx-none"), /undefined|\[object/); x.answer = null; await p.click(".mcx-none button"); await p.waitForSelector(".mcx-row[data-row]"); await dead(x);
  }
  const x = await connectors({ have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); await x.ctx.setOffline(true); await x.ctx.route("**/api/coder/connectors**", (r) => r.abort()); await add(x, "https://one.example.com/mcp", "One"); assert.ok(await said(p)); assert.equal(await p.inputValue("#mcxUrl"), "https://one.example.com/mcp"); await x.end();
});

T("MCX17 Turn off all connectors: at once each that works says a grey Off, in Discover too; one that needs a sign-in still says so; back on, or not saved, each says what it was", async () => {
  for (const phone of [false, true]) {
    const x = await connectors({ have: HAVE(), phone }), { p } = x, l = () => p.$$eval(".mcx-row[data-row]", (e) => e.map((r) => [r.querySelector(".mcx-st").textContent, r.querySelector(".mcx-st").className, r.classList.contains("is-off"), r.querySelector("button").textContent])); await p.waitForSelector(".mcx-row[data-row]");
    const was = await l(), OFF = ["Off", "mcx-st is-off", true, "Manage"], off = [OFF, OFF, was[2], OFF]; assert.deepEqual(was.map((r) => r[0]), ["Connected", "Connected", "Needs sign-in", "Off"]);
    x.slow = 1500; await p.click("[data-cx-all]"); assert.deepEqual(await l(), off, "before the answer"); x.slow = 0; await note(p, "All connectors are off."); assert.deepEqual(await l(), off); assert.equal(await p.locator(".mcx .is-ok").count(), 0);
    await p.reload(); await p.waitForSelector(".mcx-row[data-row]"); assert.deepEqual(await l(), off, "after a reload"); await p.click('[data-cx-tab="discover"]'); assert.equal(await x.row("Airtable").locator(".mcx-st").innerText(), "Off"); assert.equal(await p.locator(".mcx .is-ok").count(), 0); await p.click('[data-cx-tab="yours"]');
    await p.click("[data-cx-all]"); await note(p, "Connectors are back on."); assert.deepEqual(await l(), was);
    x.answer = (k) => (/settings/.test(k) ? [500, { error: "Storage is busy." }] : null); await p.click("[data-cx-all]"); await note(p, "Storage is busy."); assert.deepEqual(await l(), was, "not saved"); await x.end();
  }
});

T("MCX13 Turn off all is the Mates' own; two windows: what the other did is there when this one comes back; one gone meanwhile leaves its page", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await p.click("[data-cx-all]"); await note(p, "All connectors are off."); assert.deepEqual([(await M.readConnectorSettings(x.bucket, "u1", "mates")).allOff, !!(await M.readConnectorSettings(x.bucket, "u1", "coder")).allOff], [true, false]); await p.click("[data-cx-all]"); await note(p, "Connectors are back on.");
  await x.row("Airtable").locator("button").click(); await p.waitForSelector(".mcx-m li"); await M.changeConnectors(x.bucket, "u1", (l) => l.filter((c) => c.id !== "cairtab001")); await p.click(".mcx .mks-sw"); await p.waitForSelector(".mcx-row[data-row]"); assert.ok(!(await names(p)).includes("Airtable")); assert.match(await arrow(p), /Back to chat/);
  await p.waitForTimeout(5100); await M.changeConnectors(x.bucket, "u1", (l) => l.filter((c) => c.id !== "clinear001")); await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await p.waitForFunction(() => !document.querySelector('[data-row="clinear001"]')); await dead(x);
});

T("MCX14 a connector with very many tools, long names and markup in them: all shown as text, none out of the page, light and dark", async () => {
  const many = Array.from({ length: 300 }, (_, i) => ({ name: "tool_" + i + (i % 7 ? "" : "_" + "x".repeat(50)), title: i === 3 ? "<img src=x onerror=window.__bad=1>" : undefined, description: "D".repeat(i % 5 ? 20 : 2000), inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: i % 2 === 0 } }));
  for (const [phone, dark] of [[true, true], [false, true], [true, false]]) { const x = await connectors({ w: net({ tools: many }), phone, dark }), { p } = x; await add(x, "https://big.example.com/mcp", "Big"); await note(p, "Big is connected."); await x.row("Big").locator("button").click(); await p.waitForFunction(() => document.querySelectorAll(".mcx-m li").length === 300); const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); assert.equal(await p.evaluate(() => window.__bad), undefined); await p.click('.mcx-sb[data-g="write"]'); await p.click('.mcx-menu [data-v="deny"]'); await p.waitForTimeout(400); assert.equal(Object.values((await M.readConnectors(x.bucket, "u1", "mates"))[0].perms).filter((v) => v === "block").length, 150); await dead(x); }
});

T("MCX15 the phone app: the sign-in's end opens the Mates' Yours and is finished there, once; one made up, used again or refused says so and connects nothing", async () => {
  const w = net({ signIn: ["wiki.example.com"] }), bucket = (await import("./fixtures/connectors-page.mjs")).bucketOf(), begin = await connectors({ w, bucket, phone: true }), H = { "x-gf-app": "1" };
  const c = await (await begin.raw("POST", "/connectors?for=mates", { name: "Team wiki", url: "https://wiki.example.com/mcp" }, H)).json(), st = new URL(c.signIn).searchParams.get("state"); await begin.end();
  const link = (q) => "/?" + new URLSearchParams({ for: "mates", ...q }), go = async (q, t) => { const x = await connectors({ w, bucket, phone: true, at: link(q) }); await note(x.p, t); assert.equal(new URL(x.p.url()).pathname + new URL(x.p.url()).search, "/gloopy/plugins/connectors"); await dead(x); };
  const no = "The sign-in did not finish. Try again."; await go({ connector: "failed" }, no); const bad = await connectors({ w, bucket, phone: true, at: link({ connector: "finish", code: "ok", state: "made-up" }) }); await bad.p.waitForSelector(".mcx .cx-note:not([hidden]):not(:text('Finishing'))"); assert.doesNotMatch(await bad.p.innerText(".mcx .cx-note"), /connected|undefined/); assert.equal((await M.readConnectors(bucket, "u1", "mates"))[0].status, "auth"); await dead(bad);
  await go({ connector: "finish", code: "ok", state: st }, "Team wiki is connected."); assert.deepEqual([(await M.readConnectors(bucket, "u1", "mates"))[0].status, (await M.readConnectors(bucket, "u1", "coder")).length], ["ok", 0]);
  const again = await connectors({ w, bucket, phone: true, at: link({ connector: "finish", code: "ok", state: st }) }); await again.p.waitForSelector(".mcx .cx-note:not([hidden]):not(:text('Finishing'))"); assert.doesNotMatch(await again.p.innerText(".mcx .cx-note"), /is connected/); assert.equal(await again.row("Team wiki").locator(".mcx-st").innerText(), "Connected", "it stays connected"); await dead(again);
});

T("MCX16 turned off by the team, not working, tools changed, the most there can be: each says so and offers only what helps", async () => {
  const x = await connectors({ have: [rec("cteam00001", "Notion"), rec("cbroke0001", "Broken", { status: "error", error: "the MCP server answered 500" }), rec("cchang0001", "Moved", { changes: { added: ["search"], removed: ["old_one"], changed: [] } })], w: net({ dead: ["cbroke0001.example.com"] }) }), { p } = x; await p.waitForSelector(".mcx-row[data-row]");
  assert.equal(await x.row("Moved").locator(".mcx-st").innerText(), "Tools changed"); assert.equal(await x.row("Broken").locator(".mcx-st").innerText(), "Not working"); assert.equal(await x.row("Broken").locator("button").innerText(), "Reconnect");
  await x.row("Moved").locator("button").click(); await p.click('[data-cx="seen"]'); assert.equal(await p.locator('.mcx-m :text("tools changed")').count(), 0); await p.waitForTimeout(300); assert.equal((await M.readConnectors(x.bucket, "u1", "mates")).find((c) => c.id === "cchang0001").changes, undefined); assert.ok((await M.readConnectors(x.bucket, "u1", "coder")).find((c) => c.id === "cchang0001").changes, "Coder's is still to be seen"); await p.goBack();
  await p.click('[data-row="cbroke0001"] .mcx-n'); await p.waitForSelector(".mcx-bad"); assert.match(await p.innerText(".mcx-bad"), /Not working/); await p.goBack();
  x.answer = (k) => (k === "GET /connectors" ? [200, { ok: true, connectors: [{ id: "cteam00001", name: "Notion", url: "https://mcp.notion.com/mcp", status: "ok", disabled: true, teamOff: true, tools: [{ name: "a", readOnly: true, perm: "allow" }] }], catalog: [{ name: "Notion", url: "https://mcp.notion.com/mcp", teamOff: true }, { name: "Linear", url: "https://mcp.linear.app/mcp", teamOff: true }] }] : null); await p.reload(); await p.waitForSelector(".mcx-row[data-row]");
  assert.match(await x.row("Notion").innerText(), /Turned off by your team’s admin/); assert.equal(await x.row("Notion").locator("button").count(), 0); await p.click('[data-row="cteam00001"] .mcx-n'); await p.waitForSelector(".mcx-m"); assert.equal(await p.isEnabled(".mcx .mks-sw"), false); assert.ok(await p.isEnabled('[data-cx="disconnect"]')); await p.goBack(); await p.click('[data-cx-tab="discover"]'); assert.equal(await p.locator('[data-cx="connect"]').count(), 0); await dead(x);
  const full = await connectors({ mates: Array.from({ length: M.CONNECTORS_MAX }, (_, i) => rec("cfull" + String(i).padStart(5, "0"), "Full " + i)) }); await full.p.waitForSelector(".mcx-row[data-row]"); assert.equal((await names(full.p)).length, M.CONNECTORS_MAX); await add(full, "https://one.example.com/mcp"); assert.match(await said(full.p), /the most there can be\. Disconnect one first\./); await dead(full);
});
