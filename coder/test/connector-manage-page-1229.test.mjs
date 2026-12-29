// A CONNECTOR'S PAGE (2026-12-29): whose account it is, a long list of changes on a phone, no connection, and the phone's highlight after a reload.
// SHOTS=folder keeps pictures.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { connectors, rec, net, bucketOf, done } from "./fixtures/connectors-page.mjs";
import { misfits } from "./phone-site.mjs";
after(done);
const shot = async (x, name) => { if (process.env.SHOTS) { await x.p.waitForTimeout(600); await x.p.screenshot({ path: process.env.SHOTS + "/" + name + ".png" }); } }, two = process.env.SHOTS ? { scale: 2 } : {};
const fits = async (p) => { const { out, wide } = await misfits(p); assert.deepEqual({ out, wide }, { out: [], wide: 0 }); };
const manage = async (x, name) => { await x.row(name).locator('[data-cx="open"]').click(); await x.p.waitForSelector(".mcx-hd"); };

for (const gh of [null, "on"]) for (const phone of [false, true]) test("MP1 " + (gh ? "Coder" : "the Mates") + (phone ? ", phone" : "") + ": one account says whose it is, and another is added beside it when it asks for a sign-in", async () => {
  const x = await connectors({ gh, phone, ...two, have: [rec("cnotion001", "Notion", { auth: "oauth", as: "ana.a-rather-long-address@sunnyshop.test" }), rec("cairtab001", "Airtable"), rec("clinear001", "Linear", { auth: "oauth", as: "ana@work.test", status: "auth" })] }), { p } = x;
  await manage(x, "Notion"); assert.match(await p.innerText(".mcx-m"), /Account: ana\.a-rather-long-address@sunnyshop\.test/); await fits(p); await shot(x, "account-" + (gh || "mates") + (phone ? "-phone" : "-pc"));
  await p.goBack(); await x.row("Airtable").waitFor(); await manage(x, "Airtable"); assert.doesNotMatch(await p.innerText(".mcx-m"), /Account:/, "one that isn't known has no line");
  await p.goBack(); await x.row("Linear").locator('[data-cx="sign"]').waitFor(); await x.end();
});

for (const gh of [null, "on"]) for (const phone of [false, true]) test("MP2 " + (gh ? "Coder" : "the Mates") + (phone ? ", phone" : "") + ": signed in again as somebody else, nothing changes, it says so, and + Add another account is where it says", async () => {
  const w = net({ signIn: ["mcp.linear.app"], who: "ana@work.test" }), x = await connectors({ gh, phone, ...two, w, ua: "" }), { p } = x, app = gh ? "#gfApp" : "#gfGloopyApp";
  const q = gh ? "" : "?for=mates", r = await x.raw("POST", "/connectors" + q, { name: "Linear", url: "https://mcp.linear.app/mcp" }); x.jar = r.headers.get("set-cookie").split(";")[0]; await x.raw("GET", "/connectors/callback?code=ok&state=" + new URL((await r.json()).signIn).searchParams.get("state"));
  // (Its sign-in ends, and the browser is at another account.)
  const had = w.fetchFn; w.who = "ana@home.test"; w.fetchFn = async (u, i = {}) => (/^grant_type=refresh_token|&grant_type=refresh_token/.test(String(i.body || "")) ? Response.json({ error: "invalid_grant" }, { status: 400 }) : (i.headers || {}).authorization === "Bearer a1" ? new Response("no", { status: 401 }) : had(u, i));
  const key = [...x.bucket.m.keys()].find((k) => x.bucket.m.get(k).startsWith("[") && x.bucket.m.get(k).includes("mcp.linear.app")), l = JSON.parse(x.bucket.m.get(key)); l[0].status = "auth"; await x.bucket.put(key, JSON.stringify(l));
  await p.reload(); await x.row("Linear").locator('[data-cx="sign"]').click(); await p.click("#yes"); await p.waitForFunction((a) => /You signed in with a different account, so nothing changed/.test(document.querySelector(a)?.innerText), app);
  const t = await p.innerText(app); assert.match(t, /Sign in as ana@work\.test, or open Linear and press “\+ Add another account”\./); assert.match(t, /Needs sign-in/); await fits(p); await shot(x, "swap-" + (gh ? "coder" : "mates") + (phone ? "-phone" : "-pc"));
  await x.row("Linear").locator(".mcx-n").click(); await p.waitForSelector(".mcx-hd"); assert.match(await p.innerText(".mcx-m"), /Account: ana@work\.test/); assert.equal(await p.locator('[data-cx="another"]').count(), 1); await x.end();
});

test("MP6 the phone app, back from a sign-in that was finished already: it says so, and nothing is signed in anew", async () => {
  const w = net({ signIn: ["wiki.example.com"] }), bucket = bucketOf(), begin = await connectors({ w, bucket, phone: true }), c = await (await begin.raw("POST", "/connectors?for=mates", { name: "Team wiki", url: "https://wiki.example.com/mcp" }, { "x-gf-app": "1" })).json(), state = new URL(c.signIn).searchParams.get("state"); await begin.end();
  for (const said of ["Team wiki is connected.", "Team wiki was connected already."]) { const x = await connectors({ w, bucket, phone: true, at: "/?" + new URLSearchParams({ for: "mates", connector: "finish", code: "ok", state }) }); await x.p.waitForFunction((t) => document.querySelector(".mcx .cx-note:not([hidden])")?.textContent === t, said); assert.equal(await x.row("Team wiki").locator(".mcx-st").innerText(), "Connected"); assert.equal(w.n, 1); await x.end(); }
});

for (const phone of [false, true]) test("MP3 300 changed tools with long names" + (phone ? ", phone" : "") + ": a few are named, the rest counted, and all of it stays in its box", async () => {
  const names = Array.from({ length: 306 }, (_, i) => "tool_number_" + i + "_with_a_very_long_name_that_goes_on_and_on_for_a_while"), one = (name, description) => ({ name, description, inputSchema: { type: "object", properties: {} } });
  const x = await connectors({ phone, ...two, w: net({ tools: names.map((n) => one(n, "now")) }), have: [rec("cairtab001", "Airtable", { tools: [...names.slice(300).map((n) => one(n, "before")), one("one", ""), one("two", "")], toolsAt: 1 })] }), { p } = x;
  await manage(x, "Airtable"); const box = p.locator(".cx-warnbox"); await box.waitFor(); const t = await box.innerText();
  assert.match(t, /tool_number_4_[a-z_]+ and 295 more/); assert.doesNotMatch(t, /tool_number_5_/); assert.match(t, /Removed: one, two/); assert.match(t, /Changed: [^\n]*tool_number_305_/, "one more than a few is named, not counted");
  assert.deepEqual(await box.evaluate((e) => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll("code")].filter((c) => [...c.getClientRects()].some((q) => q.right > r.right + 0.5)).length; }), 0); await fits(p); await shot(x, "changes" + (phone ? "-phone" : "-pc")); await x.end();
});

for (const [gh, who] of [["on", "Go Farther"], [null, "Mate"]]) test("MP4 " + (gh ? "Coder's" : "the Mates'") + " page with no connection says that " + who + " could not be reached", async () => {
  const x = await connectors({ gh, have: [rec("cairtab001", "Airtable")] }), { p } = x; await manage(x, "Airtable"); await p.route("**/api/coder/connectors**", (r) => r.abort());
  await p.click('[data-cx="flip"]'); await p.waitForFunction((w) => document.querySelector(".cx-note:not([hidden])")?.textContent.includes(w + " could not be reached. Check your connection."), who); await x.end();
});

test("MP5 the phone, opened straight on a Coder page or a Mates' one: the highlight is under its own tab", async () => {
  for (const at of ["/plugins/connectors", "/gloopy/plugins/connectors"]) {
    const x = await connectors({ gh: at.includes("gloopy") ? null : "on", phone: true, ...two, at, have: [rec("cairtab001", "Airtable")] }), { p } = x; await x.row("Airtable").waitFor(); await p.waitForFunction(() => document.querySelector('.gf-tab[data-agent="gloopy"]:not([hidden])')); await p.waitForTimeout(700);
    const [pill, tab] = await p.evaluate(() => [".phm-pill", '.gf-tab[aria-current="page"]'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
    assert.deepEqual(pill, tab, at); await shot(x, "tabs-" + (at.includes("gloopy") ? "mates" : "coder")); await x.end();
  }
});
