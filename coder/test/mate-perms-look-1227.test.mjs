// THE LOOK OF MATES' PERMISSIONS PAGE (2026-12-27): groups with a count and one choice for all their rows, and rows whose small arrow
// shows their description; on a computer with no boxes, at a phone's width as cards. The page is real (public/gloopys.js,
// perm-cards.js, gloopy-shop.js); the server is made up (fixtures/gloopys-site.mjs). No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { FIRST_ROWS, TOOL_PERMISSIONS, ALL_KEYS, onPage, cleanPermissions } from "../container/gloopy-permissions.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const skip = pw ? false : "no browser here", wide = { width: 1280, height: 900 }, phone = { width: 390, height: 844, on: false }, small = { width: 320, height: 640, on: false };
const PLUGS = () => [{ id: "c1", name: "Gmail", tools: [{ name: "send", label: "Send an email", hint: "Sends it", mode: "allow" }, { name: "read", label: "Read email", hint: "", mode: "allow" }, { name: "pay", label: "Pay", hint: "Pays a bill", mode: "ask", always: true }] }];
const LIMITS = () => ({ ok: true, buys: [], limits: { each: { on: false, amount: "" }, month: { on: true, amount: "200" }, currency: "USD" }, month: { total: "$80.00" }, currencies: ["USD", "EUR"] });
/** What starts on Ask, put on Allow (2026-12-27). */
const OPEN = { buy: "allow", transfer: "allow", book: "allow", delete: "allow" };
/** The page, open. `team`: what its admin set; `g.fail`: saves are refused. */
async function open(b, o, { team = null, plugins = [], perms = {} } = {}) {
  const x = await oneSite(b, { dark: false, gloopy: {}, ...o }), { p } = x, g = gloopys(), lim = LIMITS(); p.setDefaultTimeout(15_000); g.plugins = plugins; g.perms = perms;
  g.answer = (m, path, c) => {
    if (path.endsWith("/purchases")) { if (c.limits) Object.assign(lim.limits, c.limits); return { status: 200, body: lim }; }
    if (!path.endsWith("/permissions")) return null;
    if (m === "POST" && g.fail) return { status: 500, body: { error: "Not now." } };
    if (m === "POST" && c.plugin) for (const t of plugins.find((y) => y.id === c.plugin).tools) if ((c.tools || [c.tool]).includes(t.name)) t.mode = c.mode;
    if (!team) return null;
    if (c.set) g.perms = { ...g.perms, ...c.set };
    return { status: 200, body: { ok: true, permissions: cleanPermissions(g.perms), list: FIRST_ROWS.filter((t) => onPage(t.key)), tools: TOOL_PERMISSIONS.filter((t) => !t.first && onPage(t.key)), plugins, on: {}, modes: ["ask", "allow", "deny"], team } };
  };
  await g.route(p); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await p.evaluate(() => document.querySelector("#glsPerm").click());
  await p.waitForSelector(".gls-perm"); await p.waitForSelector(".msp-lims");
  const card = (k) => p.locator('[data-card="' + k + '"]'), label = (k) => card(k).locator(".mcx-sb").innerText(), row = (k) => p.locator('[data-gfp-row="' + k + '"]');
  const choose = async (k, v) => { await card(k).locator(".mcx-sb").click(); await card(k).locator('.mcx-menu [data-v="' + v + '"]').click(); }, free = () => p.waitForFunction(() => !document.querySelector(".gls-perm:disabled"));
  const on = (k) => card(k).locator("input:checked").evaluateAll((l) => l.map((i) => i.value)), posts = () => g.posts.filter((q) => q[1].endsWith("/permissions")).map((q) => q[2]);
  /** The rows whose description shows. */
  const shown = () => p.$$eval("[data-gfp-row]", (l) => l.filter((q) => { const t = document.getElementById(q.getAttribute("aria-controls")), v = !!t.getClientRects().length; if (v !== (q.getAttribute("aria-expanded") === "true")) throw new Error(q.dataset.gfpRow); return v; }).map((q) => q.dataset.gfpRow));
  return { ...x, g, card, label, row, choose, free, on, posts, shown };
}
const each = (name, sizes, opt, f) => test(name, { skip, timeout: 240_000 }, async (t) => { const b = await pw.chromium.launch(); try { for (const o of sizes) await t.test(String(o.width), async () => { const x = await open(b, o, opt()); try { await f(x, o); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } }); } finally { await b.close(); } });

each("PL1 all rows show, all closed; an arrow or its name opens only its own description; nothing goes sideways", [wide, phone, small], () => ({ plugins: PLUGS() }), async ({ p, card, row, shown }, o) => {
  assert.equal(await p.locator(".gls-perm:visible").count(), ALL_KEYS.filter((k) => onPage(k)).length + 2); assert.deepEqual(await shown(), []); assert.equal(await p.locator(".gls-page :is(.gfp-ic, .gfp-more)").count(), 0);
  await row("buy").locator("svg").click(); assert.deepEqual(await shown(), ["buy"]); await row("post").locator("b").click(); assert.deepEqual(await shown(), ["buy", "post"]); await row("buy").click(); assert.deepEqual(await shown(), ["post"]);
  // (No line of its own right above "Watch over each run", whose card has one: at a phone's width there were two. 2026-12-28.)
  await p.waitForSelector(".gfp-page .cd-gset-main", { state: "attached" }); assert.equal(await p.$eval(".gfp-page .cd-gset-main", (e) => getComputedStyle(e).borderTopWidth), "0px");
  // (The whole name and the space around it are one press; the switch beside it opens nothing. A tool with no description has no arrow.)
  await p.locator("li:has([name=book]) .gls-perm label").first().click(); assert.deepEqual(await shown(), ["post"]); assert.equal(await row("plugin:c1:read").count(), 0); assert.equal(await row("plugin:c1:send").count(), 1);
  // (What isn't a description shows without it.)
  assert.equal(await p.getByText("It asks every time.").isVisible(), true); assert.equal(await p.getByText("$80.00 so far").isVisible(), true);
  // Spending limits: the same rows, and one stays open when a switch redraws them.
  await row("each").click(); await p.locator('[data-ms-lim="month"]').click(); await p.waitForFunction(() => !document.querySelector('[data-ms-amt="month"]')); assert.deepEqual(await shown(), ["each", "post"]);
  await p.$$eval('[data-gfp-row][aria-expanded="false"]', (l) => l.forEach((e) => e.click())); // (all open: the longest the page gets)
  assert.deepEqual(await p.evaluate(() => [document.documentElement, ...document.querySelectorAll(".gls-page, .gls-page .gfp-card, .gls-page li, .gfp-t")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + e.textContent.slice(0, 40))), []);
  const c = card("money"), look = await c.evaluate((e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderTopLeftRadius]), n = c.locator(".mcx-c");
  if (o.width > 760) { assert.deepEqual(look, ["0px", "0px"], "no boxes"); assert.equal(await n.innerText(), String(await c.locator("li").count())); } else { assert.deepEqual(look, ["1px", "20px"], "cards"); assert.equal(await n.isVisible(), false); }
});

each("PL2 a group's one choice sets its rows in one save and says Custom while they differ; one that isn't kept goes back", [wide, phone], () => ({ plugins: PLUGS(), perms: OPEN }), async ({ p, g, card, label, choose, free, on, posts }) => {
  assert.equal(await label("money"), "Allow"); assert.equal(await label("accounts"), "Ask"); const others = await on("messages");
  await choose("money", "ask"); await free(); assert.equal(await label("money"), "Ask"); assert.deepEqual([...new Set(await on("money"))], ["ask"]); assert.equal(posts().length, 1); assert.deepEqual(posts()[0], { set: Object.fromEntries((await card("money").locator(".gls-perm").evaluateAll((l) => l.map((f) => f.querySelector("input").name))).map((k) => [k, "ask"])) }); assert.deepEqual(await on("messages"), others);
  await p.click('.gls-perm label:has([name="buy"][value="deny"])'); await free(); assert.equal(await label("money"), "Custom");
  // (While they differ the menu says so, and Custom itself changes nothing; nor does what they are on already.)
  await card("money").locator(".mcx-sb").click(); assert.deepEqual(await card("money").locator(".mcx-menu button").allInnerTexts(), ["Custom", "Allow", "Ask", "Never"]); await card("money").locator('[data-v=""]').click(); assert.equal(await p.locator(".mcx-menu").count(), 0); assert.equal(posts().length, 2);
  // Only the rows that change are sent.
  await choose("money", "deny"); await free(); assert.equal("buy" in posts()[2].set, false); assert.equal(await label("money"), "Never"); await choose("money", "deny"); assert.equal(posts().length, 3);
  g.fail = true; await choose("money", "allow"); await p.waitForFunction(() => !document.querySelector(".gls-page > .gls-err").hidden); await free(); assert.equal(await p.innerText(".gls-page > .gls-err"), "Not now."); assert.equal(await label("money"), "Never"); assert.deepEqual([...new Set(await on("money"))], ["deny"]); g.fail = false;
  // A connector's: in one save too, and a tool that asks every time is left on Ask.
  await choose("plugin:c1", "deny"); await free(); assert.deepEqual(posts().at(-1), { plugin: "c1", tools: ["send", "read", "pay"], mode: "deny" }); assert.equal(await p.locator(".gls-page > .gls-err").isVisible(), false);
  await choose("plugin:c1", "ask"); await free(); await choose("plugin:c1", "allow"); await free(); assert.deepEqual(posts().at(-1), { plugin: "c1", tools: ["send", "read"], mode: "allow" }); assert.deepEqual(await on("plugin:c1"), ["allow", "allow", "ask"]); assert.equal(await label("plugin:c1"), "Custom");
});

each("PL3 two choices made one right after the other: the last one stays", [wide], () => ({ perms: OPEN }), async ({ p, label, choose, free, on, posts }) => {
  let go; const held = new Promise((ok) => { go = ok; }); let n = 0; await p.route(/\/permissions$/, async (r) => { if (r.request().method() === "POST" && !n++) await held; await r.fallback(); });
  await choose("money", "ask"); await choose("money", "deny"); assert.equal(await label("money"), "Never"); go(); await free(); assert.equal(await label("money"), "Never"); assert.deepEqual([...new Set(await on("money"))], ["deny"]); assert.deepEqual(posts().map((q) => q.set.buy), ["ask", "deny"]);
});

each("PL4 the keyboard: Enter and Space on a row, the menu by its arrows, Escape and Tab; a press beside it closes it", [wide], () => ({ perms: OPEN }), async ({ p, row, card, label, free, shown, posts }) => {
  await row("buy").focus(); assert.equal(await row("buy").evaluate((e) => e.tagName + e.type), "BUTTONbutton"); await p.keyboard.press("Enter"); assert.deepEqual(await shown(), ["buy"]); await p.keyboard.press("Space"); assert.deepEqual(await shown(), []);
  const at = () => p.evaluate(() => document.activeElement.innerText.trim()), sb = card("money").locator(".mcx-sb"); assert.equal(await sb.getAttribute("aria-label"), "Money and bookings, all at once: Allow");
  await sb.focus(); await p.keyboard.press("Enter"); assert.equal(await at(), "Allow"); assert.equal(await sb.getAttribute("aria-expanded"), "true"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".mcx-menu").count(), 0); assert.equal(await sb.evaluate((e) => e === document.activeElement), true); assert.equal(await p.isVisible(".gls-page"), true);
  await p.keyboard.press("Enter"); await p.keyboard.press("ArrowDown"); assert.equal(await at(), "Ask"); await p.keyboard.press("End"); assert.equal(await at(), "Never"); await p.keyboard.press("Home"); await p.keyboard.press("ArrowUp"); assert.equal(await at(), "Never"); await p.keyboard.press("Enter"); await free();
  assert.equal(await label("money"), "Never"); assert.equal(await sb.evaluate((e) => e === document.activeElement), true, "back on its button"); assert.equal(posts().length, 1);
  await p.keyboard.press("Enter"); await p.keyboard.press("Tab"); assert.equal(await p.locator(".mcx-menu").count(), 0); await sb.click(); await p.locator(".gls-page h1").click(); assert.equal(await p.locator(".mcx-menu").count(), 0);
  // (A second group's menu closes the first one's, and a second press its own.)
  await sb.click(); await card("messages").locator(".mcx-sb").click(); assert.equal(await p.locator(".mcx-menu").count(), 1); await card("messages").locator(".mcx-sb").click(); assert.equal(await p.locator(".mcx-menu").count(), 0);
});

each("PL5 in a team: what the admin set always shows, and a group's choice leaves alone a row that can't take it", [wide], () => ({ team: { buy: "ask", ...Object.fromEntries(["send", "t_call", "post", "t_meet"].map((k) => [k, "deny"])) }, perms: { buy: "ask", transfer: "allow", book: "deny", delete: "allow", send: "deny", t_call: "deny", post: "deny", t_meet: "deny" } }), async ({ p, card, choose, free, label, posts }) => {
  assert.equal(await p.locator('li:has([name="buy"])').getByText("Your team’s admin set Ask at least.").isVisible(), true); assert.equal(await p.isDisabled('[name="buy"][value="allow"]'), true);
  await choose("money", "allow"); await free(); assert.deepEqual(posts().at(-1), { set: { book: "allow" } }); assert.equal(await p.isChecked('[name="buy"][value="ask"]'), true); assert.equal(await label("money"), "Custom");
  await card("messages").locator(".mcx-sb").click(); assert.deepEqual(await card("messages").locator(".mcx-menu button").evaluateAll((l) => l.map((e) => [e.innerText.trim(), e.disabled])), [["Allow", true], ["Ask", true], ["Never", false]]);
});
