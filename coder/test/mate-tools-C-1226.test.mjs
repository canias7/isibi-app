// MATE'S TOOLS, CHECKED ONE BY ONE (2026-12-26): pages of the web, results to choose from, paying, pictures and videos, pages,
// skills and connected apps, with the values an AI really sends: null for what it leaves out, numbers as text, one thing instead of
// a list, other languages. Everything outside is a stand-in: no network, no money, no model.
import { turn as pageTurn, mate as aMate, fakeBucket } from "./fixtures/mate-pages.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mediaAsk } from "../container/gloopy-media.mjs";
import { makeMedia, madeKey, MEDIA_API } from "../src/gloopy-media.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { runCoder, connectorTools, searchTool } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, GLOOPY_SKILL_TOOL, gloopySkills, gloopySkillText } from "../container/gloopy-agent.mjs";
import { mateWords } from "../container/mate-core.mjs";
import { CHECK_SYSTEM } from "../container/gloopy-check.mjs";
import { cleanPermissions } from "../container/gloopy-permissions.mjs";
import { FIND_TOOL } from "../container/gloopy-buying.mjs";
import { cleanOption } from "../container/gloopy-shop.mjs";
import { purchaseAnswer, readPurchases } from "../src/gloopy-purchases.mjs";
import { findOffers } from "../src/gloopy-search.mjs";

const call = (name, args, id = "t1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const use = (name, args, id) => say("", [call(name, args, id)]);
/** One job of Mate's in the real runner, the model scripted, `deps` its computer: what it was told, and what the person sees. */
async function job(steps, deps = {}, opts = {}) {
  const events = [], asked = []; let i = 0;
  const out = await runCoder({ exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), ...deps, send: async (req) => { if (deps.send && !(req.tools || []).some((t) => t.function)) return deps.send(req); if (String(req.messages[0].content).startsWith(CHECK_SYSTEM)) return say(JSON.stringify({ decision: "allow", why: "fine", kind: "none" })); asked.push(req); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; } },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: { buy: "allow", book: "allow", delete: "allow" }, ...opts });
  return { out, events, asked, reply: (id = "t1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content), step: (id = "t1") => events.find((e) => e.type === "result" && e.id === id), last: (t) => events.filter((e) => e.type === t).at(-1) };
}

test("TC1 pictures and videos: what is left out may be null, and a prompt or a path keeps its joined letters", () => {
  const p = mediaAsk("create_image", { prompt: "A fox", shape: null, pictures: null, name: null });
  assert.deepEqual([p.error, p.shape, p.pictures, p.name], [undefined, "", [], "picture"]);
  const v = mediaAsk("create_video", { prompt: "A fox", shape: null, size: null, seconds: null, first: null, last: null, pictures: null, name: null });
  assert.deepEqual([v.error, v.shape, v.size, v.seconds, v.first], [undefined, "", "480p", 6, ""]);
  assert.equal(mediaAsk("create_video", { prompt: "x", seconds: "8" }).seconds, 8);
  const family = "👩\u200d👩\u200d👧", word = "می\u200cخواهم";
  const q = mediaAsk("create_image", { prompt: family + " " + word + "\u200b\u202e", pictures: ["files/" + word + ".png"] });
  assert.equal(q.prompt, family + " " + word, "joined, and nothing hidden"); assert.deepEqual(q.pictures, ["files/" + word + ".png"]);
  assert.equal(mediaAsk("create_image", { prompt: "one\n\ntwo\tthree" }).prompt, "one\n\ntwo\tthree", "its lines stay");
  assert.match(mediaAsk("create_image", { prompt: "x", shape: "2:1" }).error, /shape is one of/); assert.match(mediaAsk("create_video", { prompt: "x", size: "4k" }).error, /480p or 720p/);
  assert.match(mediaAsk("create_video", { prompt: "x", first: "a.png", shape: "9:16" }).error, /keeps that picture's shape/, "never quietly another shape than asked"); assert.equal(mediaAsk("create_video", { prompt: "x", first: "a.png" }).error, undefined);
});

test("TC2 a finished video too big to keep says so at once, instead of being waited for", async () => {
  const bucket = bucketOf(), env = { XAI_API_KEY: "test" }, J = (x) => new Response(JSON.stringify(x));
  let fetched = 0;
  const go = (b) => makeMedia(env, bucket, { uid: "u1" }, b, { fetchFn: async (u) => {
    if (u === MEDIA_API + "/videos/generations") return J({ request_id: "r1" });
    if (u.startsWith(MEDIA_API)) return J({ status: "done", video: { url: "https://vid.example/v.mp4" }, usage: { cost_in_usd_ticks: 7 } });
    fetched++; return new Response("x", { headers: { "content-length": String(5e9) } });
  } });
  const a = await go({ do: "video", prompt: "Waves", seconds: 6, size: "480p" }), r = await go({ do: "video-look", id: a.id });
  assert.deepEqual([r.ok, r.why, fetched], [false, "keep", 1]); const rec = bucket.read(madeKey("u1")); assert.deepEqual([rec.ticks, Object.keys(rec.waiting).length], [7, 0], "its cost counted");
});

// ── results, the search services and paying ──
const FIELDS = { e1: { name: "Card number", tag: "input", type: "", card: "number" }, e2: { name: "Expiry", tag: "input", type: "", card: "exp" }, e3: { name: "CVC", tag: "input", type: "", card: "cvc" }, e9: { name: "Place order", tag: "button", type: "submit" } };
/** A pretend checkout, with Coder's real list of purchases behind it. */
function shop(over = {}) {
  const s = { page: "Lamp $42.00\nDelivery $7.00\nTotal $49.00", clicks: [], cards: [], bucket: bucketOf() };
  const browser = { words: async () => s.page, describe: async (ref) => ({ host: "shop.example", site: "shop.example", url: "https://shop.example/pay", title: "Pay", element: ref ? FIELDS[ref] || null : null, frameHost: "shop.example" }), act: async (a) => { if (a.action === "click") { s.clicks.push(a.ref); s.page = "Thank you"; } return { text: s.page, url: "https://shop.example/pay", title: "Pay" }; }, payWithSaved: async (x) => { s.cards.push(x); return { ok: true, label: "Visa ending 4242" }; } };
  let order = null;
  s.deps = { browser, shopChat: "gloopy", order: { get: () => order, set: (o) => { order = o; }, done: () => { order = null; } }, shop: (p) => purchaseAnswer({ CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, s.bucket, "u1", p, { perms: { buy: "allow", book: "allow" }, fetchFn: async () => new Response("") }), ...over };
  s.opts = { savedCards: [{ id: "c1", label: "Visa ending 4242", default: true, code: true }] };
  s.book = async () => (await readPurchases(s.bucket, "u1")).list;
  return s;
}
const PAY = { number_ref: "e1", expiry_ref: "e2", cvc_ref: "e3", total: "$49.00", currency: "USD", reason: "Lamp", items: [{ name: "Lamp", quantity: 1, price: "$42.00" }], delivery: "Tue 30 Dec", cancellation: "30 days" };
const LOOK = use("browser", { action: "look" }, "l0"), PRESS = use("browser", { action: "click", ref: "e9" }, "k1");

test("TC3 pay with every field filled, result null or empty, pays; what isn't paid or not paid is asked again, never noted as not paid", async () => {
  for (const result of [null, ""]) { const s = shop(), t = await job([LOOK, use("pay", { ...PAY, result, note: null }), say("ok")], s.deps, s.opts); assert.equal(s.cards.length, 1, t.reply()); assert.equal(t.last("paid"), undefined); }
  let s = shop(), t = await job([LOOK, use("pay", PAY, "p1"), PRESS, use("pay", { result: "Paid", note: "Order 7" }), say("ok")], s.deps, s.opts);
  assert.equal(t.last("paid").ok, true, t.reply()); assert.equal((await s.book())[0].status, "paid");
  s = shop(); t = await job([LOOK, use("pay", PAY, "p1"), PRESS, use("pay", { result: "success" }), say("ok")], s.deps, s.opts);
  assert.match(t.reply(), /^error: result is "paid" or "not paid"/); assert.equal((await s.book())[0].status, "placing", "nothing was noted"); assert.equal(t.step().code, 1);
  s = shop(); t = await job([LOOK, use("pay", PAY, "p1"), PRESS, use("pay", { result: "not_paid", note: "declined" }), say("ok")], s.deps, s.opts); assert.equal(t.last("paid").ok, false);
});

test("TC4 pay: one item instead of a list, and numbers as text or text as numbers, are in the order all the same", async () => {
  const s = shop(), t = await job([LOOK, use("pay", { ...PAY, total: 49, currency: "usd", kind: "Buy", items: { name: "Lamp 灯 💡", quantity: "2", price: 21 } }), say("ok")], s.deps, s.opts);
  assert.equal(s.cards.length, 1, t.reply()); assert.deepEqual(t.last("pay").items, [{ name: "Lamp 灯 💡", quantity: 2, price: "21" }]); assert.deepEqual((await s.book())[0].items, [{ name: "Lamp 灯 💡", quantity: 2, price: "21" }]);
  const again = await job([LOOK, use("pay", PAY, "p1"), PRESS, use("pay", { result: "paid" }, "r1"), use("browser", { action: "look" }, "l1"), say("ok")], s.deps, s.opts); assert.equal(again.last("paid").ok, true);
  s.page = "Total $49.00"; const no = await job([LOOK, use("pay", PAY), say("ok")], s.deps, s.opts); assert.match(no.reply(), /already bought here/);
  const yes = await job([LOOK, use("pay", { ...PAY, again: "true" }), say("ok")], s.deps, s.opts); assert.doesNotMatch(yes.reply(), /already bought/, "again as text counts");
});

test("TC5 options: one result instead of a list, numbers as a page writes them, sold out as text; its step has no notes meant for Mate", async () => {
  const o = (x) => cleanOption({ name: "Lamp", url: "https://shop.example/l", ...x }).option;
  assert.deepEqual([o({ rating: "4,5" }).rating, o({ rating: "8.7", rating_of: "10" }).of, o({ reviews: "1,234" }).reviews, o({ reviews: "1 234 567" }).reviews, o({ rating: null, reviews: null }).rating], [4.5, 10, 1234, 1234567, undefined]);
  assert.deepEqual([o({ available: "false" }).gone, o({ available: "true" }).gone, o({ available: null }).gone, o({ available: false }).gone], [true, undefined, undefined, true]);
  assert.deepEqual(o({ facts: { label: "Size", value: "M" } }).facts, [{ label: "Size", value: "M" }]);
  const s = shop(), t = await job([LOOK, use("options", { title: null, kind: null, currency: "usd", items: { name: "Lamp", url: "https://shop.example/l", price: "42.00" } }), say("ok")], s.deps);
  assert.equal(t.last("options").items[0].priceText, "$42.00", t.reply()); assert.match(t.reply(), /Don't list them again/);
  assert.equal(t.step().output, "Lamp · $42.00 · shop.example"); assert.equal(t.step().label, "Showed 1 result");
  const many = await job([LOOK, use("options", { items: Array(13).fill({ name: "x", url: "https://a.example/" }) }), say("ok")], s.deps); assert.match(many.reply(), /1 to 12 results/);
});

test("TC6 options with ids of find_offers when the server can't be reached: said so, not that there is no such result", async () => {
  const s = shop({ shop: async () => { throw new Error("down"); } }), t = await job([use("options", { items: [{ name: "Lamp", found: "oabcdefgh" }] }), say("ok")], s.deps);
  assert.match(t.reply(), /can't be read now/); assert.doesNotMatch(t.reply(), /no result of find_offers/);
});

test("TC7 find_offers keeps to what was asked, or says what is wrong; never a search with the owner's limit left out", async () => {
  const sent = [], env = { SHOP_SEARCH: "on", DUFFEL_KEY: "k", DUFFEL_STAYS: "on" };
  const go = (s) => findOffers(env, bucketOf(), "u1", s, { now: Date.UTC(2026, 11, 27, 12), fetchFn: async (u, i) => { sent.push(JSON.parse(i.body)); return new Response(JSON.stringify(u.includes("mcp.shop") ? { result: { structuredContent: { products: [] } } } : { data: { offers: [], results: [] } })); } });
  const cat = async (s) => { assert.equal((await go({ kind: "products", query: "lamp", ...s })).error, undefined); return sent.at(-1).params.arguments.catalog; };
  assert.deepEqual((await cat({ currency: "eur", country: "pt", max_price: 80 })), { query: "lamp", context: { address_country: "PT", currency: "EUR" }, filters: { price: { max: 8000 } }, pagination: { limit: 10 } });
  assert.equal((await cat({ max_price: "£80" })).context.currency, "GBP", "its own sign says it"); assert.equal((await cat({ currency: null, country: null, max_price: null })).filters, undefined);
  const n = sent.length, F = { kind: "flights", from: "lis", to: "JFK", start: "2027-01-05" }, H = { kind: "hotels", latitude: "38.7", longitude: -9.1, start: "2027-01-05", end: "2027-01-07" };
  for (const [s, re] of [[{ kind: "products", query: "x", max_price: "80" }, /with currency/], [{ kind: "products", query: "x", max_price: "€80", currency: "USD" }, /one currency/], [{ kind: "products", query: "x", country: "United States" }, /two letters/], [{ kind: "products", query: "x", currency: "dollars" }, /three letters/],
    [{ ...F, end: "2027-01-01" }, /before start/], [{ ...F, cabin: "sleeper" }, /cabin is/], [{ ...F, people: 10 }, /1 to 9/], [{ ...F, people: 0 }, /1 to 9/], [{ ...H, people: 9 }, /1 to 8/], [{ ...H, latitude: null }, /latitude/], [{ ...H, longitude: "" }, /longitude/], [{ ...H, end: H.start }, /check-out/]]) { const r = await go(s); assert.match(String(r.error), re, JSON.stringify(s)); assert.equal(r.fix, true); }
  assert.equal(sent.length, n, "nothing was searched for");
  await go({ ...F, cabin: "Premium Economy", people: "2" }); assert.deepEqual([sent.at(-1).data.cabin_class, sent.at(-1).data.passengers.length, sent.at(-1).data.slices[0].origin], ["premium_economy", 2, "LIS"]);
  await go(H); assert.equal(sent.at(-1).data.location.geographic_coordinates.latitude, 38.7);
  // In the chat: what is wrong with the request is said as that, not as a service that failed.
  const s = shop({ shop: async (b) => (b.search.query ? { ok: true, from: "Shop", options: [{ id: "oabcdefgh", name: "Lamp", site: "a.example", price: { amount: 4200, currency: "USD" } }] } : { error: "give query: what to look for", fix: true }) }), tools = [...GLOOPY_TOOLS, FIND_TOOL];
  let t = await job([use("find_offers", { kind: "products" }), say("ok")], s.deps, { tools }); assert.equal(t.reply(), "error: give query: what to look for");
  t = await job([use("find_offers", { kind: "products", query: "lamp" }), say("ok")], s.deps, { tools }); assert.match(t.reply(), /\[oabcdefgh\] Lamp/); assert.equal(t.step().output, "Lamp · $42.00 · a.example");
});

test("TC7b Web search on Never stops the search in shops and travel services too, whatever is kept for it: nothing is asked of a shop", async () => {
  for (const kept of [{ t_search: "deny" }, { t_search: "deny", t_finder: "allow" }, { t_search: "deny", t_finder: "ask" }]) {
    assert.equal(cleanPermissions(kept).t_finder, "deny"); let asked = 0; const s = shop({ shop: async () => { asked++; return { ok: true, from: "Shop", options: [] }; } });
    const t = await job([use("find_offers", { kind: "products", query: "lamp" }), say("ok")], s.deps, { tools: [...GLOOPY_TOOLS, FIND_TOOL], permissions: cleanPermissions(kept) });
    assert.match(t.reply(), /never allow|no such tool|not there/i); assert.equal(asked, 0, JSON.stringify(kept));
  }
  assert.equal(cleanPermissions({}).t_finder, "allow"); assert.equal(cleanPermissions({ t_search: "allow" }).t_finder, "allow");
});

// ── connected apps, skills and pages ──
const APP = (more = {}) => connectorTools([{ name: "mcp__crm__find", label: "Crm: find", readOnly: true, perm: "allow", description: "Find", parameters: { type: "object", properties: { q: { type: "string" } } } }, { name: "mcp__crm__send", label: "Crm: send", perm: "allow", description: "Send", parameters: { type: "object", properties: { to: { type: "string" } } }, ...more }]);

test("TC8 Stop ends a connected app's running call at once, tells the app, and says it may have been done; the calls after it do not run", async () => {
  let stop = false, told = null; const began = Date.now(), ran = [];
  const deps = { stopped: async () => stop, mcp: (name, args, o) => new Promise((ok) => { ran.push(name); setTimeout(() => { stop = true; }, 50); o.signal.addEventListener("abort", () => { told = true; }); setTimeout(() => ok({ text: "late", isError: false }), 8000).unref(); }) };
  const t = await job([say("", [call("mcp__crm__send", { to: "a" }), call("mcp__crm__find", {}, "t2")]), say("never")], deps, { connectors: APP() });
  assert.ok(Date.now() - began < 4000, "not waited for"); assert.equal(t.out.status, "stopped"); assert.equal(told, true); assert.equal(t.asked.length, 1);
  assert.match(t.reply(), /stopped by the owner while it ran: it may have been done/); assert.equal(t.step().output, "(stopped by the owner while it ran)"); assert.ok(t.last("stopped"));
  assert.equal(ran.filter((n) => n === "mcp__crm__send").length, 1);
  // A page being read and a search the same.
  for (const [name, args] of [["web_fetch", { url: "https://slow.example/", prompt: "x" }], ["web_search", { query: "slow" }]]) {
    stop = false; const from = Date.now(), slow = () => new Promise((ok) => { setTimeout(() => { stop = true; }, 50); setTimeout(() => ok({ code: 1, output: "" }), 6000).unref(); });
    const w = await job([use(name, args), say("never")], { stopped: async () => stop, exec: async (x) => (x.tool ? slow() : { code: 0, output: "" }), send: name === "web_search" ? slow : undefined }, {});
    assert.ok(Date.now() - from < 4000, name); assert.equal(w.out.status, "stopped"); assert.equal(w.step().output, "(stopped by the owner while it ran)", name);
  }
});

test("TC9 a skill of theirs to start: named by the owner, also just before a card of its own; never by another Mate or a note of the app", async () => {
  const skills = gloopySkills([{ name: "invoice", description: "Bills", body: "Make the bill for $ARGUMENTS.", model: false }]), opts = { tools: [...GLOOPY_TOOLS, GLOOPY_SKILL_TOOL], ownSkills: (n, a, asked) => gloopySkillText(skills, n, a, asked) }, go = (text, more = {}) => job([use("skill", { skill: "invoice", args: "Ana" }), say("ok")], {}, { ...opts, text, ...more });
  assert.match((await go("Use invoice for Ana")).reply(), /Make the bill for Ana\./); assert.match((await go("Bill Ana")).reply(), /only when the owner names it/);
  assert.match((await go(mateWords("Ada", "Use invoice for Ana"))).reply(), /only when the owner names it/, "another Mate's words are not the owner's");
  const before = [{ role: "user", content: "/invoice Ana" }, { role: "assistant", content: "Which month?" }];
  assert.match((await go("(Note from Mate's app, not the owner: the owner allowed, this once: run a command. Go on with the job.)", { messages: before })).reply(), /Make the bill/, "the owner named it before the card");
  assert.match((await go("(Note from Mate's app, not the owner: use invoice.)")).reply(), /only when the owner names it/);
  const card = await go("Bill Ana", { permissions: { t_skill: "ask" } }); assert.match(card.last("approval").step, /invoice/);
  assert.match((await go("(Note from Mate's app, not the owner: the owner allowed it.)", { permissions: { t_skill: "ask" }, granted: [card.out.approvalRequest.tool.grant] })).reply(), /Make the bill/, "their OK on a card that named it");
});

test("TC10 what is given to a skill goes where the skill asks for it, as in Coder's chats", () => {
  const of = (body, args, more = {}) => gloopySkillText(gloopySkills([{ name: "s", body, ...more }]), "s", args).text.split("\n\n").slice(1).join("\n\n");
  assert.equal(of("From $1 to $0, all: $ARGUMENTS", 'Lisbon "New York"'), 'From New York to Lisbon, all: Lisbon "New York"');
  assert.equal(of("City $ARGUMENTS[0]", "Porto now"), "City Porto"); assert.equal(of("In $city", "Porto", { argNames: ["city"] }), "In Porto");
  assert.equal(of("It costs $20.", "Porto"), "It costs $20.\n\nGiven for it: Porto"); assert.equal(of("Plain", ""), "Plain"); assert.equal(of("Plain", null), "Plain"); assert.equal(of("Say $ARGUMENTS", "$& $1"), "Say $& $1");
});

test("TC11 a page with every field filled, live and id null, is published", async () => {
  const b = fakeBucket(), t = await pageTurn(b, "u1", aMate(b, "u1"), [call("page", { action: "publish", file_path: "pages/a.html", title: "Plan 📋 計画", url: null, label: null, live: null, icon: null, capabilities: null, files: null }, "pg1")], { files: { "pages/a.html": "<p>Hi</p>" } });
  assert.match(t.told("pg1"), /^Published the page “Plan 📋 計画”/); assert.equal(t.pages.length, 1); assert.equal([...b.m.keys()].some((k) => k.includes("/live/")), false);
});

test("TC12 every tool of every connected app can be used, also with many: found by its name or by words, none missing in silence", async () => {
  const apps = connectorTools(["crm", "mail", "books"].flatMap((a) => Array.from({ length: 60 }, (_, i) => ({ name: "mcp__" + a + "__do_" + i, label: a + ": do_" + i, server: a, readOnly: true, perm: "allow", description: a === "books" && i === 59 ? "Compta facture émise" : "Does thing " + i + " of this app, and says what came of it" })))), ran = [];
  const t = await job([use("connector_search", { query: "émise" }, "s1"), use("mcp__books__do_59", {}), say("ok")], { mcp: async (n) => { ran.push(n); return { text: "fine", isError: false }; } }, { connectors: apps });
  assert.deepEqual(ran, ["mcp__books__do_59"], t.reply()); assert.ok(t.asked[0].tools.length < 100, "their full definitions wait until they are found");
  const said = t.asked[0].tools.find((x) => x.function.name === "connector_search").function.description, names = (said.match(/mcp__\w+/g) || []).length; assert.equal(names, 180);
  assert.match(searchTool(Array.from({ length: 900 }, (_, i) => ({ name: "mcp__a__tool_" + i, label: "A: tool_" + i }))).function.description, /\(and \d+ more: look for them by words or by app\)/);
  // (An app whose tools don't fit in the list is named all the same: a Mate took it for not connected. 2026-12-31.)
  const many = searchTool(["Notion", "Linear", "Acme (work)"].flatMap((n, k) => Array.from({ length: 400 }, (_, i) => ({ name: "mcp__app" + k + "__tool_" + i, label: n + ": Tool " + i })))).function.description;
  assert.match(many, /more: look for them by words or by app\)\nConnected too, with all their tools among those: Linear, Acme \(work\)$/);
  assert.doesNotMatch(searchTool([{ name: "mcp__a__x", label: "A: X" }]).function.description, /Connected too/);
});

test("TC13 a value left out as null is left out for every tool of Mate's, one it must give is still asked for; web_fetch names what a Mate has", async () => {
  const find = async () => say("FOUND"), go = (name, args) => job([use(name, args), say("ok")], { send: find, vault: { edit: async (x) => ({ ok: true, login: { site: x.site, username: "ana", nickname: x.nickname || "", hint: x.hint || "" }, x }) } }, { tools: [...GLOOPY_TOOLS] });
  let t = await go("web_search", { query: "lamps", allowed_domains: null, blocked_domains: null }); assert.match(t.reply(), /^Web search results for query: "lamps"/);
  t = await go("web_fetch", { url: "https://a.example/", prompt: null }); assert.match(t.reply(), /`prompt`/);
  t = await go("web_search", { query: "lamps", allowed_domains: "a.example" }); assert.match(t.reply(), /expected as `array`/);
  const f = GLOOPY_TOOLS.find((x) => x.function.name === "web_fetch").function.description; assert.match(f, /use your browser, where the owner is signed in/); assert.doesNotMatch(f, /`gh`/);
});

test("TC20 a page's own file: Write and Edit on Ask don't ask for it, any other file still does, and Never holds", async () => {
  const cards = async (path, permissions = {}, name = "write", root) => { const r = await job([use(name, name === "write" ? { path, content: "<title>Trip</title>" } : { path, old_string: "a", new_string: "b" }), say("ok")], { ...(root ? { root } : {}) }, { permissions: { buy: "allow", ...permissions } }); return r.events.filter((e) => e.type === "approval").length; };
  for (const root of ["", "/data/mate"]) {
    assert.equal(await cards("pages/trip.html", {}, "write", root), 0, root); assert.equal(await cards("pages/trip/style.css", {}, "write", root), 0); assert.equal(await cards("pages/trip.html", {}, "edit", root), 0);
    for (const other of ["trip.html", "files/pages/trip.html", "pages/../trip.html", "/etc/pages/trip.html", "pages/run.sh", "pages"]) assert.equal(await cards(other, {}, "write", root), 1, other + " " + root);
  }
  assert.equal(await cards("pages/trip.html", { t_page: "ask" }), 1);
  assert.match(GLOOPY_TOOLS.find((t) => t.function.name === "page").function.description, /Write a page's file in pages\//);
  const never = await job([use("write", { path: "pages/trip.html", content: "x" }), say("ok")], {}, { permissions: { t_write: "deny" } }); assert.match(never.reply(), /Never|turned off|isn.t allowed|off in/i);
});
