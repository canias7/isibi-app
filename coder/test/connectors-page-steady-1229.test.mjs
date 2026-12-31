// THE CONNECTORS PAGE, QUICK AND STEADY (2026-12-29): it opens before the chat under it, its reads go side by side, nothing is drawn again without a
// reason, what fails goes back and says so, a sign-in that comes back stays on the page. Drawn in Chromium over the Worker's own routes.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { connectors, rec, net, done, bucketOf, M } from "./fixtures/connectors-page.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 120_000 }, f), wait = (n) => new Promise((ok) => setTimeout(ok, n));
after(done);
const HAVE = () => [rec("cstripe001", "Stripe"), rec("cairtab001", "Airtable")], PLACES = [["Coder", "on"], ["Mates", null]];
const until = async (f, why) => { for (let i = 0; i < 160; i++) { if (await f()) return; await wait(50); } assert.fail("waited for " + why); };
const note = (p) => p.evaluate(() => { const n = [...document.querySelectorAll(".mcx .cx-note[role=status]")].find((e) => !e.hidden && e.getClientRects().length); return n ? n.textContent : ""; });
const later = (p) => p.evaluate(() => { const now = Date.now; Date.now = () => now() + 6000; window.dispatchEvent(new Event("focus")); }); // (the window in front again, a while later)
const manage = async (x, n) => { await x.row(n).locator("button").click(); await x.p.waitForSelector(".mcx-m li"); };

test("CPS1 the server reads what the two pages need side by side: the Mates' list and the Mates' own first answer", async () => {
  for (const [path, least, more] of [["/connectors?for=mates", 4, {}], ["/gloopy", 8, { cloudPaused: false, gloopyHost: { allowed: () => true } }]]) {
    const b = bucketOf(); await b.put(M.listKey("u1"), JSON.stringify(HAVE())); let at = 0, most = 0; const get = b.get;
    b.get = async (k) => { most = Math.max(most, ++at); await wait(15); at--; return get(k); };
    const env = { CODER_ON: "on", CODER_USERS: "ana@test.dev", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b, CODER_PUBLIC_URL: "https://gofarther.test" };
    const r = await handleCoder(new Request("https://gofarther.test/api/coder" + path, { headers: { Authorization: "Bearer ok" } }), env, { waitUntil: () => {} }, { authUser: async () => ({ id: "u1", email: "ana@test.dev" }), fetchFn: net().fetchFn, cloudPaused: true, ...more });
    assert.equal(r.status, 200, path); assert.ok(most >= least, path + ": " + most + " at once");
  }
});

T("CPS2 opened at its own address, the list doesn't wait for the chats, and stays when they have come", async () => {
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]");
    // (The chat last open, so it is the one this address opens under the page.)
    await p.goto("https://gofarther.test" + (gh ? "/" : "/gloopy")); if (gh) await p.click("#gfRecents .gf-item[data-chat]"); await p.waitForSelector(gh ? "#gfApp #cdIn" : "#gfGloopyApp #cdIn"); await wait(1200);
    let go = null, asked = 0; const held = new Promise((ok) => { go = ok; }); await x.ctx.route(gh ? /\/api\/coder\/projects$/ : /\/api\/coder\/gloopy\/groups$/, async (r) => { asked++; await held; return r.fallback(); });
    await p.goto("https://gofarther.test" + (gh ? "/plugins/connectors" : "/gloopy/plugins/connectors")); await p.waitForSelector(".mcx-row[data-row^=c]", { timeout: 6000 }); await until(() => asked, who + "'s chats are asked for");
    await p.evaluate(() => { window.__m = document.querySelector(".mcx"); }); go(); await wait(1500); assert.ok(await p.evaluate(() => window.__m.isConnected && !!window.__m.getClientRects().length), who + ": the page stays"); assert.deepEqual(x.errors, []); await x.end();
  }
});

T("CPS3 the window in front again: the same list is not drawn again; one taken off somewhere else while it is open is said, on the list", async () => {
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); await wait(400); await p.evaluate(() => { window.__m = document.querySelector('[data-row="cairtab001"]'); }); x.asked.length = 0;
    await later(p); await until(() => x.asked.some((k) => /^GET \/connectors/.test(k)), "read again"); await wait(300); assert.ok(await p.evaluate(() => window.__m.isConnected), who);
    await manage(x, "Airtable"); await wait(300); await M.removeConnector(x.bucket, "u1", "cairtab001", gh ? "coder" : "mates"); await later(p); await until(async () => (await note(p)) === "Airtable is no longer connected.", who + ": said"); assert.equal(await p.locator(".mcx-m").count(), 0); await x.end();
  }
});

T("CPS4 Turn off all connectors that isn't saved goes back, also when the list can't be read; pressed three times with the first one failing, the last press shows", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); x.answer = () => [500, { error: "Storage is busy." }]; await p.click("[data-cx-all]"); await until(async () => (await note(p)) === "Storage is busy.", "said"); assert.equal(await p.isChecked("[data-cx-all]"), false);
  let n = 0; x.slow = 100; x.answer = (k) => (/settings/.test(k) && !n++ ? [500, { error: "Storage is busy." }] : null); for (let i = 0; i < 3; i++) await p.click("[data-cx-all]"); await until(async () => n === 3 && (await note(p)) === "All connectors are off.", "the last one"); await wait(400);
  assert.equal(await p.isChecked("[data-cx-all]"), true); assert.equal((await (await x.raw("GET", "/connectors?for=mates")).json()).allOff, true); await x.end();
});

T("CPS5 a save that gets no answer goes back and says so, and the next press is saved", async () => {
  const x = await connectors({ have: HAVE(), init: "{ const t = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (n) => t(n === 30000 ? 700 : n); }" }), { p } = x, sw = () => p.getAttribute(".mcx .mks-sw", "aria-checked"); await manage(x, "Airtable"); await wait(300);
  x.answer = (k) => (/\/state/.test(k) ? new Promise(() => {}) : null); await p.click(".mcx .mks-sw"); assert.equal(await sw(), "false"); await until(async () => /could not be reached/.test(await note(p)), "said"); assert.equal(await sw(), "true");
  x.answer = null; await p.click(".mcx .mks-sw"); await until(async () => (await M.readConnectors(x.bucket, "u1", "mates")).find((c) => c.id === "cairtab001").disabled, "saved"); assert.equal(await sw(), "false"); await x.end();
});

T("CPS6 a Connect that fails, pressed with the keyboard: the keyboard is on it again", async () => {
  const x = await connectors({ have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); await p.click('[data-cx-tab="discover"]'); await p.fill(".cx-search input", "sentry"); x.slow = 150; x.answer = (k) => (/^POST/.test(k) ? [400, { error: "Nothing answered." }] : null);
  await p.focus('.mcx-row [data-cx="connect"]'); await p.keyboard.press("Enter"); await until(async () => (await note(p)) === "Nothing answered.", "said"); assert.match(await p.evaluate(() => document.activeElement.getAttribute("aria-label") || ""), /^Connect Sentry/); await x.end();
});

T("CPS7 the desktop app, a sign-in begun on an opened connector and finished in the browser: said on the page as it is, never loaded again, and Back has no dead step", async () => {
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, desk: "new", have: HAVE(), w: net({ signIn: ["mcp.notion.com"], who: "a@x.test" }) }), { p } = x, q = gh ? "" : "?for=mates", k = M.CATALOG.find((c) => c.name === "Notion"); await p.waitForSelector(".mcx-row[data-row]");
    const r = await x.raw("POST", "/connectors" + q, { name: k.name, url: k.url }); x.jar = r.headers.get("set-cookie").split(";")[0]; await x.raw("GET", "/api/coder/connectors/callback?code=ok&state=" + encodeURIComponent(new URL((await r.json()).signIn).searchParams.get("state")));
    x.w.who = "b@x.test"; x.head = { "x-gf-app": "desktop" }; await p.reload(); let to = ""; await x.ctx.route("https://auth.example.com/**", (e) => { to = e.request().url(); return e.fulfill({ status: 204, body: "" }); }); await manage(x, "Notion");
    await p.click('[data-cx="another"]'); await until(async () => { const b = p.locator(".mks-veil [data-yes]"); if (await b.count()) await b.click(); return to; }, "its sign-in"); await p.evaluate(() => { window.__m = document.querySelector(".mcx"); });
    await p.evaluate(([state, m]) => window.__back({ connector: "finish", code: "ok", state, ...(m ? { for: "mates" } : {}) }), [new URL(to).searchParams.get("state"), !gh]); await until(async () => (await note(p)) === (gh ? "Signed in: the connector is ready." : "Notion is connected."), who + ": said");
    await until(async () => /2 accounts/.test(await p.innerText('.mcx-row[data-row]:has-text("Notion")')), "the new account"); assert.ok(await p.evaluate(() => window.__m.isConnected), who + ": the same page"); assert.equal(await p.evaluate(() => history.state && history.state.mks ? history.state.mks.at : ""), "", who + ": no step left"); await x.end();
  }
});

T("CPS8 the internet back: a list that could not be read comes by itself, and logos that failed are asked for again", async () => {
  const x = await connectors({ gh: "on", have: HAVE() }), { p } = x; await p.waitForSelector(".mcx-row[data-row]"); let out = true; await x.ctx.route("**/logos/**", (r) => (out ? r.abort() : r.fallback())); x.answer = (k) => (out && /^GET \/connectors/.test(k) ? [500, { error: "x" }] : null);
  await p.reload(); await p.waitForSelector('.mcx-none [data-cx="again"]'); out = false; await p.evaluate(() => window.dispatchEvent(new Event("online"))); await p.waitForSelector('.mcx-row[data-row="cairtab001"] img');
  out = true; await p.reload(); await p.waitForSelector('.mcx-none [data-cx="again"]'); x.answer = null; await p.click('[data-cx="again"]'); await p.waitForSelector('.mcx-row[data-row="cairtab001"] .cx-badge:not(.cx-logo)'); out = false; await p.evaluate(() => window.dispatchEvent(new Event("online"))); await p.waitForSelector('.mcx-row[data-row="cairtab001"] img'); await x.end();
});

T("CPS9 what an app says of itself is shown as words, never as a part of the page", async () => {
  const bad = '<img src=x onerror="window.__ran=1"><b>B</b>', x = await connectors({ gh: "on", have: [rec("chost00001", bad.slice(0, 40), { url: "https://host.example.com/mcp" }), ...HAVE()], w: net({ tools: [{ name: "t" + bad, title: bad, description: '"><script>window.__ran=2</script>', inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }] }) }), { p } = x;
  await p.waitForSelector('[data-row="chost00001"]'); await p.click('[data-row="chost00001"] button'); await until(async () => /onerror/.test((await p.locator(".mcx-tn").first().textContent()) || ""), "its tools"); await p.hover(".mcx-tn .cx-info"); await p.locator(".mcx-m li input").last().evaluate((e) => e.click()); await wait(300);
  assert.equal(await p.evaluate(() => window.__ran || 0), 0); assert.equal(await p.locator('.mcx img[src="x"], .mcx-tn b, .mcx script').count(), 0); assert.deepEqual(x.errors, []); await x.end();
});

T("CPS10 far down a long tool list: a save that fails is said where the person is, the next press takes it away, and nothing moves under the hand, also when its tools changed meanwhile", async () => {
  const list = (n) => Array.from({ length: n }, (_, i) => ({ name: "tool_" + i, title: "Tool number " + i, description: "Does " + i, inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }));
  const x = await connectors({ have: [rec("cbig000001", "Neon", { tools: list(120).map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, readOnly: true })) })], w: net({ tools: list(121) }) }), { p } = x;
  const spot = () => p.evaluate(() => document.querySelector('[data-cx-tool="tool_60"]').getBoundingClientRect().top), said = () => p.evaluate(() => { const n = document.querySelector(".mcx .cx-note"), r = n.getBoundingClientRect(), h = document.querySelector(".mks-top").getBoundingClientRect(); return [n.textContent, !n.hidden && r.top >= h.bottom - 1 && r.bottom < innerHeight]; });
  await p.waitForSelector(".mcx-row[data-row]"); x.slow = 900; await x.row("Neon").locator("button").click(); await p.waitForSelector(".mcx-m li"); await p.evaluate(() => document.querySelector('[data-cx-tool="tool_60"]').scrollIntoView({ block: "center" })); const at = await spot();
  await until(async () => /tools changed since/.test(await p.innerText(".mcx-m")), "the check when it opens"); x.slow = 0; assert.ok(Math.abs((await spot()) - at) < 2, "the tool stays where it was");
  x.answer = (k) => (/perms/.test(k) ? [500, { error: "Storage is busy." }] : null); const press = (v) => p.locator('[data-cx-tool="tool_60"] input[value="' + v + '"]').evaluate((e) => e.click()); await press("deny"); await until(async () => (await said())[0] === "Storage is busy.", "said"); assert.deepEqual(await said(), ["Storage is busy.", true]); assert.ok(Math.abs((await spot()) - at) < 2);
  x.answer = null; await press("deny"); await until(async () => (await said())[0] === "", "gone with the next press"); assert.ok(Math.abs((await spot()) - at) < 2); await x.end();
});

T("CPS11 Disconnect with a slow server: the button says it is working and can't be pressed again; one that fails says so and can be pressed again", async () => {
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, have: HAVE() }), { p } = x, yes = () => p.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click(), b = p.locator('[data-cx="disconnect"]'); await p.waitForSelector(".mcx-row[data-row]"); await manage(x, "Airtable"); await wait(300); x.asked.length = 0;
    x.answer = (k) => (/^DELETE/.test(k) ? [500, { error: "Storage is busy." }] : null); await b.click(); await yes(); await until(async () => (await note(p)) === "Storage is busy.", who + ": said"); assert.equal(await b.innerText(), "Disconnect"); assert.ok(await b.isEnabled());
    x.answer = null; x.slow = 700; await b.click(); await yes(); await until(async () => (await b.innerText()) === "Disconnecting…", who + ": working"); assert.ok(await b.isDisabled()); await until(async () => (await note(p)) === "Airtable is disconnected.", "gone"); x.slow = 0;
    assert.equal(x.asked.filter((k) => /^DELETE/.test(k)).length, 2); assert.deepEqual(x.errors, []); await x.end();
  }
});

T("CPS12 a group folded stays folded when the page is drawn again; Mark as seen that isn't saved brings the box back; an account that waits for its sign-in starts it from its own row", async () => {
  const two = rec("cnotion001", "Notion", { auth: "oauth", as: "ana@gmail.com", accounts: ["coder", "mates"].map((side) => ({ id: "asunnyshop1", side, n: 2, at: 2, as: "ana@sunnyshop.com", auth: "oauth", status: "auth" })) }), changed = { added: ["search"], changed: [], removed: [] };
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, have: [rec("cairtab001", "Airtable", { changes: changed }), two], w: net({ signIn: ["mcp.notion.com"] }) }), { p } = x; await p.waitForSelector(".mcx-row[data-row]");
    await manage(x, "Airtable"); await wait(300); const box = () => p.locator('.mcx-m :text("tools changed")').count(); assert.equal(await box(), 1); x.answer = (k) => (/^GET \/connectors|\/state/.test(k) ? [500, { error: "Storage is busy." }] : null); await p.click('[data-cx="seen"]'); await until(async () => (await note(p)) === "Storage is busy.", who + ": said"); assert.equal(await box(), 1, who); x.answer = null; await p.goBack();
    await manage(x, "Airtable"); await p.click('[data-cx="fold"][data-g="read"]'); const shut = () => p.locator('.mcx-g[data-g="read"].is-shut').count(); assert.equal(await shut(), 1); assert.equal(await p.getAttribute('[data-cx="fold"][data-g="read"]', "aria-expanded"), "false"); await p.click(".mcx .mks-sw"); await wait(200); await p.click(".mcx .mks-sw"); await wait(300); assert.equal(await shut(), 1, who); await p.goBack();
    await manage(x, "Notion"); let to = ""; await x.ctx.route("https://auth.example.com/**", (e) => { to = e.request().url(); return e.fulfill({ status: 204, body: "" }); }); await p.click('[data-cx="asign"][data-id="asunnyshop1"]'); await until(async () => { const b = p.locator(".mks-veil [data-yes]"); if (await b.count()) await b.click(); return to; }, who + ": its sign-in"); assert.deepEqual(x.errors, []); await x.end();
  }
});

T("CPS13 one that was disconnected on another device while this list was open: Reconnect says so and its row goes; opening it says so on the list", async () => {
  for (const [who, gh] of PLACES) {
    const x = await connectors({ gh, have: [rec("cacme00001", "Acme", { status: "error", error: "It did not answer." }), rec("cbeta00001", "Beta"), rec("cgamma0001", "Gamma")] }), { p } = x, side = gh ? "" : "?for=mates"; await x.row("Acme").waitFor(); await x.row("Gamma").waitFor();
    for (const id of ["cacme00001", "cbeta00001"]) assert.equal((await x.raw("DELETE", "/connectors/" + id + side)).status, 200);
    await x.row("Acme").locator("button", { hasText: "Reconnect" }).click(); await until(async () => /any more|no such/.test(await note(p)), who + ": said"); await until(async () => !(await x.row("Acme").count()), who + ": its row goes");
    assert.deepEqual([await x.row("Beta").count(), await x.row("Gamma").count()], [0, 1], who); assert.deepEqual(x.errors, []); await x.end();
    const y = await connectors({ gh, have: [rec("cbeta00001", "Beta"), rec("cgamma0001", "Gamma")] }); await y.row("Beta").waitFor(); await y.raw("DELETE", "/connectors/cbeta00001" + side); await y.row("Beta").locator("button").click();
    await until(async () => (await note(y.p)) === "Beta is no longer connected.", who + ": opened, it is said"); assert.equal(await y.p.locator(".mcx-hd").count(), 0, who + ": the list, not its page"); assert.deepEqual(y.errors, []); await y.end();
  }
});
