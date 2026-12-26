// EVERY LIMIT OF MATE'S TOOLS: at it goes whole; one over is said in words, never cut. The real turn loop, with a list of answers for the
// AI and pretend browser, Vault and Worker. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { checkScreenAsk } from "../container/gloopy-screen.mjs";
import { checkWatch } from "../container/gloopy-watch.mjs";
import { TASK_MAX } from "../container/gloopy-schedule.mjs";
import { socialTools } from "../container/mate-social.mjs";
import { makeBuying } from "../container/gloopy-buying.mjs";
import { checkContact, cleanHint, CONTACT_PARTS } from "../src/gloopy-vault.mjs";
import { lineAsk } from "../container/gloopy-lines.mjs";
import { cleanOption } from "../container/gloopy-shop.mjs";
import { findOffers } from "../src/gloopy-search.mjs";

const X = (n) => "x".repeat(n), DAY = 86_400_000, okHost = () => true;
const call = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }), end = { message: { role: "assistant", content: "Done." } };
const ALLOWED = { message: { role: "assistant", content: JSON.stringify({ decision: "allow", why: "", kind: "none", rule: "none" }) } };
async function one(name, args, deps = {}, extra = {}) {
  const events = [], steps = [call(name, args, "a"), end]; let i = 0;
  const out = await runCoder({ send: async (q) => (q.tools && q.tools.length ? steps[Math.min(i++, 1)] : ALLOWED), exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), ...deps },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
  return { events, said: String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === "a") || {}).content) };
}
const browser = { describe: async (ref) => ({ url: "https://shop.example/", host: "shop.example", frameHost: "shop.example", title: "Shop", fields: [], element: ref ? { tag: "input", type: "password", password: true, secure: true } : null }), act: async () => ({ text: "ok" }) };

test("what the owner reads on a card is whole: a step to do, a reason, what is being bought", async () => {
  for (const [tool, base, k, n] of [["handoff", { task: "t", reason: "r" }, "task", 200], ["handoff", { task: "t", reason: "r" }, "reason", 300], ["sign_in", { password_ref: "e1", reason: "r" }, "reason", 300]]) {
    const at = await one(tool, { ...base, [k]: X(n) }, { browser }), e = at.events.find((x) => ["handoff", "signin"].includes(x.type)); assert.equal(e && e[k], X(n), tool + " " + k);
    const over = await one(tool, { ...base, [k]: X(n + 1) }, { browser }); assert.equal(over.said, "error: " + k + " is over " + n + " characters: say it shorter"); assert.ok(!over.events.some((x) => ["handoff", "signin"].includes(x.type)));
  }
  for (const [k, n] of [["reason", 300], ["delivery", 200], ["cancellation", 200], ["ship_to", 300], ["total", 40]]) assert.equal((await one("pay", { number_ref: "e1", total: "$5", reason: "tea", delivery: "soon", cancellation: "none", [k]: X(n + 1) }, { browser })).said, "error: " + k + " is over " + n + " characters: say it shorter");
  const items = (n) => Array.from({ length: n }, (_, i) => ({ name: "Tea " + i })), pay = (n) => one("pay", { number_ref: "e1", total: "$5", reason: "tea", delivery: "soon", cancellation: "none", items: items(n) }, { browser });
  assert.doesNotMatch((await pay(20)).said, /at most 20/); assert.match((await pay(21)).said, /^error: items: at most 20/);
});

test("a call's and a meeting's name, and words to look for: at the limit whole, over it refused", async () => {
  const c = (who) => lineAsk("phone_call", { op: "call", number: "+14155550132", goal: "Ask.", who }), m = (title) => lineAsk("meeting", { op: "join", link: "https://meet.google.com/abc-defg-hij", title });
  assert.equal(c(X(60)).who, X(60)); assert.match(c(X(61)).error, /who is over 60 characters/); assert.equal(m(X(80)).title, X(80)); assert.match(m(X(81)).error, /title is over 80 characters/);
  const asked = [], fetchFn = async (_u, o) => { asked.push(JSON.parse(o.body).params.arguments.catalog.query); return new Response(JSON.stringify({ result: { structuredContent: { products: [] } } })); }, find = (query) => findOffers({ SHOP_SEARCH: "on" }, bucketOf(), "u1", { kind: "products", query }, { fetchFn });
  await find(X(200)); assert.deepEqual(asked, [X(200)]); assert.match((await find(X(201))).error, /query is over 200 characters/); assert.equal(asked.length, 1);
});

test("a name in Persian or an emoji of several parts is kept as it was written, in the Vault and among results", () => {
  const name = "علی\u200cرضا 👩\u200d🚀"; assert.equal(checkContact({ name }).contact.name, name); assert.equal(cleanHint(name), name);
  assert.equal(cleanOption({ name, url: "https://a.example/t" }, { currency: "", at: 1, n: 1 }).option.name, name); assert.equal(cleanHint("a\u200bb\u202ec"), "a b c");
});

test("the Vault: a nickname, a hint and each part of a contact go whole or not at all", async () => {
  const got = [], vault = { edit: async (x) => { got.push(x); return { ok: true, login: { site: x.site, ...x } }; }, card: async (x) => { got.push(x); return { ok: true, card: x }; }, contact: async (x) => { got.push(x.add); return { ok: true, contact: x.add }; } };
  for (const [base, k, n] of [[{ site: "a.example" }, "nickname", 60], [{ site: "a.example" }, "hint", 200], [{ what: "card", card: "c1" }, "nickname", 60], [{ what: "card", card: "c1" }, "hint", 200], ...Object.entries(CONTACT_PARTS).map(([p, m]) => [{ what: "contact" }, p, m])]) {
    await one("vault", { ...base, [k]: X(n) }, { vault }, { savedCards: [{ id: "c1", label: "Visa" }] }); assert.equal(got.pop()[k], X(n), JSON.stringify(base) + k);
    assert.match((await one("vault", { ...base, [k]: X(n + 1) }, { vault }, { savedCards: [{ id: "c1", label: "Visa" }] })).said, new RegExp("^error: " + k + " is over " + n)); assert.equal(got.length, 0);
  }
  for (const [k, n] of Object.entries(CONTACT_PARTS)) if (!["email", "phone"].includes(k)) { assert.equal(checkContact({ email: "a@b.co", [k]: X(n) }).contact[k], X(n)); assert.match(checkContact({ email: "a@b.co", [k]: X(n + 1) }).error, new RegExp("is over " + n + " characters\\.$")); }
});

test("coming back is at least five minutes ahead, also when a card asks first, and the tool says so", async () => {
  const add = (o, wake) => one("schedule", { action: "add", name: "Tea", task: "Look.", time_zone: "UTC", ...o }, { now: () => Date.UTC(2026, 11, 26, 12) }, { permissions: { wake } });
  for (const wake of ["ask", "allow"]) {
    for (const o of [{ in_minutes: 2 }, { in_minutes: 4 }, { at: "2026-12-26 12:04" }]) { const r = await add(o, wake); assert.equal(r.said, "error: come back at least 5 minutes from now", wake); assert.ok(!r.events.some((e) => e.type === "approval")); }
    for (const o of [{ in_minutes: 5 }, { in_minutes: 10080 }, { at: "2026-12-26 12:05" }]) assert.doesNotMatch((await add(o, wake)).said, /^error/, wake + JSON.stringify(o));
  }
  assert.match(GLOOPY_TOOLS.find((t) => t.function.name === "schedule").function.parameters.properties.in_minutes.description, /5 to 10080/);
});

test("a routine offered keeps its whole task, or is refused with its length", () => {
  const offer = (n) => socialTools({ self: { routine: { no: [] } }, zone: "UTC" }).run("suggest_routine", { name: "Sales", every: "day", time: "09:00", task: X(n) });
  assert.equal(offer(TASK_MAX).events[0].task, X(TASK_MAX)); const over = offer(TASK_MAX + 1); assert.match(over.text, /too long: it can be 2,000 characters, and it has 2,001/); assert.deepEqual(over.events, []);
});

test("typing on the screen: 5,000 characters go whole, one more types nothing", () => {
  assert.equal(checkScreenAsk({ action: "type", text: X(5000) }).text.length, 5000); assert.throws(() => checkScreenAsk({ action: "type", text: X(5001) }), /over 5,000 characters: nothing was typed/);
});

test("a watch: its words go whole or are refused; its days count from now, also for one that is changed", () => {
  const now = Date.UTC(2026, 11, 26), w = (o, was) => checkWatch({ kind: "mail", task: "Tell me.", ...o }, { now, okHost, was });
  for (const [k, n] of [["text", 200], ["from", 120], ["subject", 200]]) { assert.equal(w({ [k]: X(n) })[k], X(n)); assert.throws(() => w({ [k]: X(n + 1) }), new RegExp(k + " is over " + n)); }
  for (const [k, n] of [["by", 60], ["branch", 120]]) assert.throws(() => w({ kind: "github", repo: "a/b", [k]: X(n + 1) }), new RegExp(k + " is over " + n));
  assert.equal(w({}).until, now + 30 * DAY); for (const d of [1, 89, 90]) assert.equal(w({ days: d }).until, now + d * DAY); assert.equal(w({ days: 91 }).until, now + 90 * DAY);
  for (const days of [0, -1, "soon"]) assert.throws(() => w({ days }), /days is how many days from now, up to 90/);
  const old = { ...w({}), id: "wabcdefghij", at: now - 100 * DAY, until: now + 5 * DAY };
  assert.equal(w({ name: "Post" }, old).until, old.until, "a new name alone doesn't end it"); assert.equal(w({ days: 30 }, old).until, now + 30 * DAY);
});

test("results to choose from: 12 and 8 facts each, one more is refused", async () => {
  const b = makeBuying({ ask: async (x) => (x.op === "offers" ? { options: [] } : {}), look: async () => "", now: () => 1, zone: "UTC" }), item = (f = 0) => ({ name: "Tea", url: "https://a.example/t", facts: Array.from({ length: f }, (_, i) => ({ label: "L" + i, value: "v" })) });
  assert.equal((await b.show({ items: Array(12).fill(item()) })).event.items.length, 12); assert.match((await b.show({ items: Array(13).fill(item()) })).no, /1 to 12/); assert.match((await b.show({ items: [] })).no, /1 to 12/);
  assert.equal((await b.show({ items: [item(8)] })).event.items[0].facts.length, 8); assert.match((await b.show({ items: [item(1), item(9)] })).no, /item 2: at most 8 facts/);
});
