// LIVE PAGES (2026-12-25; container/mate-live.mjs, src/mate-live.mjs, public/mate-live.js). No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { cleanLive, valueOf } from "../container/mate-live.mjs";
import { keepLive, readLive, liveFor, livePress, withLive } from "../src/mate-live.mjs";
import { keepPages, turn, mate, call, ALLOW } from "./fixtures/mate-pages.mjs";
import { toolPermission } from "../container/gloopy-permissions.mjs";
import { connectorTools } from "../container/coder-agent.mjs";
import { rig, bucketOf } from "./fixtures/mate-rig.mjs";
const P = "pabcdefghij", LIVE = { values: [{ id: "open", name: "Open orders", plugin: "c1", tool: "count", input: { state: "open" }, pick: "items.length" }], buttons: [{ id: "brief", name: "Morning brief", routine: "s1" }, { id: "remind", name: "Remind them", plugin: "c1", tool: "send", input: { to: "all", text: "Hi" } }] };
const conn = (perms = {}) => [{ id: "c1", name: "Shop", url: "https://shop.example/mcp", status: "ok", perms, tools: [{ name: "count", readOnly: true, inputSchema: {} }, { name: "send", title: "Send a message", inputSchema: {} }] }];
async function ready(perms = { count: "allow" }) {
  const b = bucketOf(); await b.put("connectors/u1.json", JSON.stringify(conn(perms))); await keepPages(b, "u1", [{ id: P, title: "Shop", html: "<p>" }]); await keepLive(b, "u1", [{ id: P, live: LIVE }]);
  const calls = [], runs = [], o = { env: {}, bucket: b, uid: "u1", on: true, schedules: async () => ({ items: [{ id: "s1", name: "Brief", task: "Tell me the news" }] }), runJob: async (id) => { runs.push(id); return new Response("{}"); }, call: async (_e, _b, uid, id, tool, input) => { calls.push([uid, id, tool, input]); return { text: '{"items":[1,2,3]}' }; } };
  return { b, calls, runs, o, press: (body, more) => livePress({ ...o, body, ...more }) };
}
test("ML1 what a page may declare: only connected apps' tools, a value only one that reads, ids once, limits; what a value shows", () => {
  const toolOf = (n) => ({ mcp__shop__count: { plugin: "c1", tool: "count", reads: true }, mcp__shop__send: { plugin: "c1", tool: "send", reads: false } })[n] || null;
  const v = (o) => cleanLive({ values: [{ id: "a", name: "A", tool: "mcp__shop__count", ...o }] }, toolOf); assert.deepEqual(v({ pick: "x.y" }).live.values[0], { id: "a", name: "A", plugin: "c1", tool: "count", input: {}, pick: "x.y" });
  assert.match(v({ tool: "mcp__shop__send" }).error, /can change things/); assert.match(v({ tool: "bash" }).error, /not one of the owner's connected apps/); assert.match(v({ id: "a b" }).error, /own id/); assert.match(cleanLive({ values: Array(21).fill({}) }, toolOf).error, /at most 20/); assert.match(cleanLive({ buttons: [{ id: "a", name: "A" }] }, toolOf).error, /no routine/); assert.equal(cleanLive({}, toolOf).live, null);
  assert.equal(valueOf('{"a":[{"b":5}]}', "a.0.b"), "5"); assert.equal(valueOf('{"a":[1,2]}', "a.length"), "2"); assert.equal(valueOf('{"a":1}', "constructor"), ""); assert.equal(valueOf("plain\nwords"), "plain words");
  assert.equal(toolPermission("page", { action: "publish", live: LIVE }).key, "t_live"); assert.equal(toolPermission("page", { action: "publish" }).key, "t_page"); assert.equal(toolPermission("page", { live: {} }).key, "t_page");
});
test("ML2 values are read as the owner, at most once a minute; a failure keeps the last one; a tool on Ask or Never is not read; Never on the row stops all", async () => {
  const r = await ready(), now = Date.now(); let x = await r.press({ refresh: P }, { now }); assert.equal(x.body.live.values[0].text, "3"); assert.deepEqual(r.calls, [["u1", "c1", "count", { state: "open" }]]);
  await r.press({ refresh: P }, { now: now + 30_000 }); assert.equal(r.calls.length, 1); x = await r.press({ refresh: P }, { now: now + 61_000, call: async () => ({ isError: true, text: "error: down" }) }); assert.equal(x.body.live.values[0].text, "3"); assert.match(x.body.live.values[0].error, /Shop did not answer: down/); assert.equal((await readLive(r.b, "u1", P)).now.open.text, "3");
  assert.equal((await r.press({ refresh: P }, { on: false })).status, 403); assert.equal((await r.press({ run: P, button: "remind" }, { on: false })).status, 403);
  for (const perm of ["ask", "block", undefined]) { const y = await ready(perm ? { count: perm } : {}), z = await y.press({ refresh: P }); assert.equal(y.calls.length, 0); assert.match(z.body.live.values[0].error, perm === "block" ? /set to Never/ : /Shop: Count is set to Ask in Permissions, and a number refreshes with nobody there to ask\. Set it to Always allow there/); }
});
test("ML3 a button does only what was kept for it: a routine or one action; not one the app has on Never; the owner is told what it does", async () => {
  const r = await ready(), l = await liveFor(r.b, "u1", P, r.o.schedules); assert.deepEqual(l.buttons.map((b) => [b.what, b.detail]), [["Runs “Brief” from your Schedule now.", "Tell me the news"], ["Uses Shop: Send a message.", "to: all\ntext: Hi"]]);
  assert.equal((await r.press({ run: P, button: "brief", input: { x: 1 } })).status, 200); assert.deepEqual(r.runs, ["s1"]); await r.press({ run: P, button: "remind", input: { to: "someone else" }, tool: "count" }); assert.deepEqual(r.calls, [["u1", "c1", "send", { to: "all", text: "Hi" }]]); assert.equal((await r.press({ run: P, button: "nope" })).status, 404); assert.equal((await r.press({ run: "pzzzzzzzzzz", button: "brief" })).status, 404);
  const n = await ready({ send: "block" }); assert.match((await n.press({ run: P, button: "remind" })).body.error, /set to Never/); assert.equal(n.calls.length, 0);
  // Published again without `live`: as it was; with an empty one: gone.
  await keepLive(r.b, "u1", [{ id: P }]); assert.ok(await readLive(r.b, "u1", P)); await keepLive(r.b, "u1", [{ id: P, live: null }]); assert.equal(await readLive(r.b, "u1", P), null);
});
test("ML4 the page as served: saved values that can't break out of the script, a plain page untouched", async () => {
  const { b } = await ready(); await b.put("coder/u1/gloopy/live/" + P + ".json", JSON.stringify({ ...LIVE, now: { open: { text: "</script><b>1", at: 1 } } })); const s = await withLive(b, "u1", P, "<!doctype html><head></head><p>"); assert.doesNotMatch(s.html, /<\/script><b>/); assert.doesNotMatch(s.html, /Send a message|"input"|c1/, "how it is read stays on the server");
  assert.equal(s.live, true); assert.deepEqual(await withLive(b, "u1", "pzzzzzzzzzz", "<p>"), { html: "<p>", live: false });
  const m = [...b.m.values()].map(String).join("\n"); assert.doesNotMatch(m, /"csp"/);
});
test("ML5 the page tool in a turn: a live page published with its app's real tool; a value that could change things is refused; another account can't press", { timeout: 60_000 }, async () => {
  const CONN = connectorTools([{ name: "mcp__shop__count", label: "Shop: count", readOnly: true, perm: "allow", server: "c1", tool: "count", description: "x" }, { name: "mcp__shop__send", label: "Shop: send", perm: "allow", server: "c1", tool: "send", description: "x" }]);
  const page = (id, tool) => call("page", { file_path: "pages/x.html", title: "Shop", live: { values: [{ id: "open", name: "Open", tool }] } }, id), b = bucketOf(), m = mate(b, "u1"), files = { "pages/x.html": "<p>" };
  const t = await turn(b, "u1", m, [[page("a", "mcp__shop__send"), page("b", "mcp__shop__count")]], { files, connectors: CONN });
  assert.match(t.told("a"), /can change things/); assert.equal(t.pages.length, 1); assert.deepEqual((await readLive(b, "u1", t.pages[0].id)).values, [{ id: "open", name: "Open", plugin: "c1", tool: "count", input: {} }]);
  assert.doesNotMatch(t.told("b"), /set to Ask/); const asks = await turn(b, "u1", m, [page("a", "mcp__shop__count")], { files, connectors: CONN.map((x) => ({ ...x, perm: "ask" })) }); assert.equal(asks.pages.length, 1, "published all the same"); assert.match(asks.told("a"), /“Open” won't refresh yet: what reads it is set to Ask.*Always allow for it in Permissions/);
  const never = await turn(b, "u1", m, [page("a", "mcp__shop__count")], { files, connectors: CONN, permissions: { ...ALLOW, t_live: "deny" } }); assert.match(never.told("a"), /^not done: .*never allows/); assert.equal(never.pages.length, 0);
  const r = await rig(); try { await r.json("gloopy"); await keepPages(r.bucket, "u1", [{ id: P, title: "Shop", html: "<p>" }]); await keepLive(r.bucket, "u1", [{ id: P, live: LIVE }]); const at = "projects/gloopy-main/pages", post = (body, user) => r.json(at, { method: "POST", body, user });
    assert.equal((await post({ open: P })).live.buttons[0].gone, "That was deleted from your Schedule."); await r.json("gloopy", { user: "u2" }); assert.equal((await post({ run: P, button: "brief" }, "u2")).status, 404); assert.equal((await post({ run: P, button: "brief" })).status, 404); await r.perms({ t_live: "deny" }); assert.equal((await post({ run: P, button: "brief" })).status, 403); await post({ remove: P }); assert.equal(await readLive(r.bucket, "u1", P), null); } finally { r.stop(); }
});
const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const PAGE = '<!doctype html><html><head><title>Shop</title><style>body{font:16px/1.5 system-ui;margin:28px;color:#222}h1{font-size:24px}.n{font-size:44px;font-weight:700}button{font:inherit;border:0;border-radius:99px;padding:9px 16px;margin:0 6px 12px 0;background:#eee}[aria-selected=true]{background:#222;color:#fff}td{padding:6px 18px 6px 0}input{font:inherit;padding:7px 12px;border:1px solid #ccc;border-radius:10px}</style></head><body><h1>Shop today</h1><p><span class="n" data-live="open">2</span> open orders</p><button data-run="brief">Morning brief</button><button data-run="remind">Remind them</button><div><button data-tab="orders">Orders</button><button data-tab="notes">Notes</button></div><section data-panel="orders"><p><input data-filter="#t" placeholder="Filter" aria-label="Filter"></p><table id="t"><tr><th>Who</th></tr><tr><td>Anna</td><td>Boots</td></tr><tr><td>Ben</td><td>Hat</td></tr></table></section><section data-panel="notes"><p>Ship by Friday.</p></section></body></html>';
test("ML6 in a browser: values, tabs, a filter; a press asks first, Cancel runs nothing, Run runs it once; anyone else sees no buttons", { skip: pw ? false : "no browser here" }, async () => {
  const { b, o, calls } = await ready(), browser = await pw.chromium.launch(); try {
    const live = await liveFor(b, "u1", P, o.schedules), ctx = await browser.newContext(), p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.setDefaultTimeout(8000);
    const file = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
    await p.route("https://gofarther.dev/**", async (r) => { const s = await withLive(b, "u1", P, PAGE), u = new URL(r.request().url()).pathname; return u === "/p" ? r.fulfill({ contentType: "text/html", headers: { "content-security-policy": s.csp }, body: s.html }) : r.fulfill({ contentType: "text/html", body: "<style>" + file("mate-live.css") + "</style><div id=bar></div><iframe id=f sandbox='allow-scripts' style='width:700px;height:500px'></iframe>" }); });
    await p.exposeFunction("srv", async (body) => { const r = await livePress({ ...o, body }); return { status: r.status, data: r.body }; });
    const go = async (owner) => { await p.goto("https://gofarther.dev/"); await p.addScriptTag({ content: file("mate-live.js") }); await p.evaluate(([l, own]) => { const f = document.getElementById("f"); if (own) window.mateLive({ frame: f, bar: document.getElementById("bar"), id: "pabcdefghij", live: l, call: (x) => window.srv(x) }); f.src = "/p"; }, [live, owner]); const f = p.frameLocator("#f"); await f.locator("h1").waitFor(); return f; };
    let f = await go(true); await f.locator('[data-live]:text-is("3")').waitFor(); assert.match(await p.innerText("#bar"), /^Updated .*Refresh$/s); assert.equal(await f.locator('[data-panel="notes"]').isVisible(), false); await f.locator('[data-tab="notes"]').click(); assert.equal(await f.locator('[data-panel="notes"]').isVisible(), true); assert.equal(await f.locator('[data-panel="orders"]').isVisible(), false); await f.locator('[data-tab="orders"]').click();
    await f.locator("[data-filter]").fill("ann"); assert.equal(await f.locator("td:visible").count(), 2); await f.locator('[data-run="remind"]').click(); await p.waitForSelector(".ml-dlg"); assert.doesNotMatch(await p.$eval(".ml-dlg pre", (e) => getComputedStyle(e).fontFamily), /mono/i); assert.match(await p.innerText(".ml-dlg"), /Run “Remind them”\?\s+Uses Shop: Send a message\.\s+to: all\s+text: Hi/); const n = calls.length; await p.click("[data-no]"); assert.equal(calls.length, n); await p.waitForTimeout(1100);
    await f.locator('[data-run="remind"]').click(); await p.click("[data-yes]"); await p.waitForSelector('.ml-dlg:has-text("Done.")'); assert.equal(calls.filter((c) => c[2] === "send").length, 1); await p.click("[data-no]"); assert.equal(await p.locator(".ml-dlg").count(), 0);
    f = await go(false); assert.equal(await f.locator("[data-live]").innerText(), "3", "the saved value"); assert.equal(await f.locator("[data-run]:visible").count(), 0); assert.deepEqual(errs, []);
  } finally { await browser.close(); }
});
