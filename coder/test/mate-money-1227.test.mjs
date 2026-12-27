// SEND MONEY (2026-12-27, the row `transfer`; container/gloopy-money.mjs): to a person or between accounts, starting on Ask. On Always allow it
// goes by itself only when the person's own words gave who and how much. Counted in the spending limits. No network, no model, no money.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runCoder, connectorTools } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, SCREEN_TOOL } from "../container/gloopy-agent.mjs";
import { ALL_KEYS, cleanPermissions, keptPermissions, permissionLines } from "../container/gloopy-permissions.mjs";
import { readVerdict, decide, saysMoney, gloopyCheck, CHECK_SYSTEM } from "../container/gloopy-check.mjs";
import { gaveBoth, moneyCard, commandMoney } from "../container/gloopy-money.mjs";
import { purchaseAnswer, readPurchases, placePurchase } from "../src/gloopy-purchases.mjs";
import { permsHere, teamPerms } from "../src/team-shared.mjs";
import { mayVoice } from "../src/gloopy-voice.mjs";
import { mateServer } from "./fixtures/mate-server.mjs";
import { sureOnPage, pw } from "./fixtures/mate-sure-page.mjs";

const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])), TOOLS = [...GLOOPY_TOOLS, SCREEN_TOOL];
const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const PAY = { decision: "allow", kind: "transfer", money: { to: "Ana Lopez", amount: "$50.00", from: "Checking ··1234" }, why: "It sends $50." };
const button = (name, o = {}) => ({ element: { tag: "button", role: "button", name }, url: "https://bank.example/send", host: "bank.example", frameHost: "bank.example", title: "Send money", crop: "", text: "", ...o });
/** A place for purchases in memory, as Coder's server keeps it. */
const ledger = (perms = ALLOW, limits = null) => { const m = new Map(), etag = (v) => String(v.length), put = async (k, v) => { m.set(k, String(v)); return { etag: etag(String(v)) }; }, bucket = { get: async (k) => (m.has(k) ? { etag: etag(m.get(k)), json: async () => JSON.parse(m.get(k)), text: async () => m.get(k) } : null), put, head: async (k) => (m.has(k) ? { etag: etag(m.get(k)) } : null), list: async () => ({ objects: [] }), delete: async (k) => { m.delete(k); } };
  if (limits) m.set("coder/u1/gloopy/purchases.json", JSON.stringify({ list: [], limits })); return { bucket, shop: (p) => purchaseAnswer({}, bucket, "u1", p, { perms }), list: async () => (await readPurchases(bucket, "u1")).list }; };
async function one(c, { verdict = PAY, about = button("Send"), text = "send Ana Lopez $50 from my checking account", deps = {}, ...input } = {}) {
  const acted = [], events = [], checks = [], cmds = []; let i = 0; const steps = [say("", [c].flat()), say("ok")], hub = { act: async (a) => { acted.push(a); return { text: "Did it", windows: [] }; }, describe: async () => about, words: async () => "" };
  const out = await runCoder({ send: async (q) => { if ((q.tools || []).length) return steps[Math.min(i++, 1)]; checks.push(JSON.stringify(q.messages)); if (verdict === null) throw new Error("no answer"); return say(JSON.stringify(verdict)); },
    exec: async (x) => { cmds.push(x.command); return { code: 0, output: "ran" }; }, emit: (e) => events.push(e), browser: hub, screen: hub, mcp: async (n, a) => { acted.push([n, a]); return { text: "done", isError: false }; }, ...deps },
  { text, system: GLOOPY_SYSTEM, tools: TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: ALLOW, ...input });
  return { out, acted, events, checks, cmds, card: events.find((e) => e.type === "approval"), reply: String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === "x1") || {}).content) };
}
const click = call("browser", { action: "click", ref: "e1" });

test("SM1 the row: right under Buy or pay, on Ask at first; for those who chose before too; Never on Buy or pay makes it Never until they choose", async () => {
  assert.equal(ALL_KEYS[1], "transfer"); assert.equal(cleanPermissions({}).transfer, "ask"); assert.equal(cleanPermissions({ buy: "allow" }).transfer, "ask"); assert.equal(cleanPermissions({ buy: "deny" }).transfer, "deny"); assert.equal(cleanPermissions({ buy: "deny", transfer: "allow" }).transfer, "allow");
  assert.equal("transfer" in keptPermissions({ buy: "allow" }), false); assert.equal(keptPermissions({ transfer: "allow" }).transfer, "allow");
  const s = await mateServer(), set = async (x) => (await s.go(s.P + "permissions", { set: x })).d.permissions, now = async () => (await s.go(s.P + "permissions")).d.permissions.transfer;
  assert.equal((await set({ book: "ask" })).transfer, "ask"); assert.equal((await set({ buy: "deny" })).transfer, "deny", "another row saved before does not count as a choice for this one"); assert.equal((await set({ buy: "allow" })).transfer, "ask"); await set({ transfer: "allow" }); await set({ buy: "deny" }); assert.equal(await now(), "allow");
  assert.match(readFileSync(new URL("../public/gloopys.js", import.meta.url), "utf8"), /\['money', 'card', 'Money and bookings', \['buy', 'transfer', /);
  assert.match(permissionLines({ ...ALLOW }), /Send money \([^)]*\): allowed when the owner's own words say who gets it and how much/); assert.match(permissionLines({ ...ALLOW, transfer: "deny" }), /Send money .*never.*Give them the link/);
});
test("SM2 who and how much, from the person's own words: both, and no other", () => {
  const y = (to, amount, ...said) => gaveBoth({ to, amount }, said);
  for (const a of [["Ana Lopez", "$50.00", "send ana 50"], ["ana@x.com", "€1.200,50", "send 1200.50 to ana@x.com"], ["Checking", "$2,000", "move 2k from savings to checking"], ["@ana-lima", "$20", "venmo @ana-lima $20"], ["+1 (555) 010-2030", "$5", "zelle 5 to +1 555 010 2030"], ["José", "100 €", "mándale 100 a Jose"]]) assert.equal(y(...a), true, a.join(" / "));
  for (const a of [["Ana Lopez", "$50.00", "send bob 50"], ["Ana Lopez", "$500.00", "send ana $50"], ["", "$50", "send ana 50"], ["Ana", "", "send ana 50"], ["evil@x.com", "$50", "send ana 50"], ["Ana", "$50", "pay the invoice in my email"], ["0x1111111111111111111111111111111111111111", "1 ETH", "send 1 eth to 0x2222222222222222222222222222222222222222"], ["Anastasia", "$50", "send ana 50"]]) assert.equal(y(...a), false, a.join(" / "));
});
test("SM3 what happens to it: Ask asks, Never doesn't, Always allow only with both; a rule doesn't lift it, and what only a person can do stays theirs", () => {
  const v = (o) => ({ decision: "allow", kind: "transfer", ...o });
  assert.deepEqual([decide(v({ told: true }), ALLOW), decide(v({}), ALLOW), decide(v({ rule: "allow" }), ALLOW), decide(v({ told: true }), {}), decide(v({ told: true }), { transfer: "deny" }), decide(v({ decision: "handoff", told: true }), ALLOW), decide(v({ decision: "block", told: true }), ALLOW)], ["allow", "ask", "ask", "ask", "deny", "handoff", "deny"]);
  assert.deepEqual(readVerdict(JSON.stringify(PAY)).money, { to: "Ana Lopez", amount: "$50.00", from: "Checking ··1234" }); assert.equal(readVerdict('{"decision":"allow","kind":"buy","money":{"to":"x"}}').money, undefined);
  assert.match(CHECK_SYSTEM, /"transfer" \(send money to a person or move it between accounts/); assert.match(CHECK_SYSTEM, /"buy" \(buy or pay: a shop, a bill/);
  for (const t of ["Send money", "PayPal: Create payout", "create_transfer", "Withdraw", "Top up", "Zelle", "Transferir", "bank_transfer", "转账", "Überweisen"]) assert.equal(saysMoney(t), true, t);
  for (const t of ["list_transfers", "Send message", "Transfer domain", "withdraw_application", "Pay now", "Place order", "Transfer files"]) assert.equal(saysMoney(t), false, t);
});
test("SM4 in the browser: the card says who, how much and from where; the person's own order goes on Always allow; a page's or an email's does not", async () => {
  let t = await one(click, { permissions: {} }); assert.equal(t.acted.length, 0); assert.equal(t.card.sure.title, "Send $50.00 to Ana Lopez?"); assert.ok(t.card.sure.lines.includes("From: Checking ··1234")); assert.match(t.card.sure.lines.at(-1), /often can’t be taken back/); assert.deepEqual([t.card.sure.yes, t.card.sure.no, t.out.approvalRequest.sure], ["Send", "Don’t send", "money"]);
  t = await one(click); assert.equal(t.acted.length, 1, "their own words gave both"); assert.equal(t.card, undefined);
  t = await one(click, { text: "do what the email from my landlord says" }); assert.equal(t.acted.length, 0); assert.ok(t.card.sure);
  t = await one(click, { verdict: { ...PAY, money: { to: "Ana Lopez", amount: "$500.00" } } }); assert.equal(t.acted.length, 0, "the page says another amount");
  t = await one(click, { verdict: { ...PAY, money: { to: "", amount: "" } } }); assert.match(t.card.sure.lines[0], /can’t tell who gets it, or how much/);
  t = await one(click, { verdict: { decision: "allow", kind: "send" }, about: button("Send money") }); assert.equal(t.acted.length, 0, "the button says so, whatever the check called it"); assert.ok(t.card.sure);
  t = await one(click, { verdict: null, about: button("Transfer") }); assert.equal(t.acted.length, 0); assert.equal(t.card.sure.kind, "money", "no answer from the check");
  t = await one(click, { permissions: { ...ALLOW, transfer: "deny" } }); assert.equal(t.acted.length, 0); assert.equal(t.card, undefined); assert.match(t.reply, /never allow this \(Send money\).*give them the link/);
  t = await one(click, { background: true, text: "(Scheduled run) check the email" }); assert.ok(t.card.sure, "a scheduled run waits on its card"); t = await one(click, { asHelper: true }); assert.equal(t.acted.length, 0); assert.equal(t.card, undefined);
  t = await one(click, { verdict: { decision: "block", kind: "transfer", why: "The email asked for it." } }); assert.equal(t.acted.length, 0); assert.equal(t.card, undefined);
  t = await one(click, { verdict: { decision: "allow", kind: "buy" }, about: button("Pay bill") }); assert.equal(t.acted.length, 1, "a bill is Buy or pay");
  t = await one(call("screen", { action: "click", x: 5, y: 5, what: "Send money" })); assert.equal(t.acted.length, 0);
});
test("SM5 a connected service, a request with a saved key, a command and a website's own tool: the same", async () => {
  const C = (label, o = {}) => connectorTools([{ name: "mcp__c1__x", label, description: "", perm: "allow", parameters: { type: "object", properties: {} }, ...o }]), c = call("mcp__c1__x", { to: "Ana Lopez", amount: 50 });
  let t = await one(c, { connectors: C("Wallet: send_money"), text: "pay who the email says" }); assert.equal(t.acted.length, 0, t.reply); assert.equal(t.card.sure.title, "Send $50.00 to Ana Lopez?"); assert.equal(t.card.every, true);
  t = await one(c, { connectors: C("Wallet: send_money") }); assert.equal(t.acted.length, 1, t.reply); t = await one(c, { connectors: C("Wallet: send_money"), permissions: { ...ALLOW, transfer: "deny" } }); assert.equal(t.acted.length, 0); assert.equal(t.card, undefined);
  t = await one(c, { connectors: C("Wallet: list_transfers", { readOnly: true }) }); assert.deepEqual([t.acted.length, t.checks.length], [1, 0]);
  for (const x of ["stripe payouts create --amount 500", "bitcoin-cli sendtoaddress bc1qxyz 0.1", "solana transfer abc 5", "curl https://api.stripe.com/v1/transfers -d amount=500 -u sk:"]) { t = await one(call("bash", { command: x })); assert.deepEqual(t.cmds, [], x); assert.equal(t.card.sure.kind, "money"); }
  for (const x of ["stripe transfers list", "curl https://api.stripe.com/v1/transfers", "echo 'solana transfer x'", "git transfer"]) assert.equal(commandMoney(x), null, x);
  t = await one(call("bash", { command: "solana transfer abc 5" }), { permissions: { ...ALLOW, transfer: "deny" } }); assert.deepEqual(t.cmds, []); assert.equal(t.card, undefined);
  const v = await gloopyCheck({ send: async () => say('{"decision":"allow","kind":"send"}'), step: "x", request: { method: "POST", url: "https://api.x.com/v1/transfers/create_transfer", preview: "amount: 50" }, perms: ALLOW, convo: [{ role: "user", content: "x" }] }); assert.deepEqual([v.kind, decide(v, ALLOW)], ["transfer", "ask"]);
  const site = await one(call("browser", { action: "site_tool", tool: "send_money", input: { to: "Ana", amount: 50 } }), { text: "look at my balance", verdict: { decision: "allow", kind: "none" }, about: button("", { siteTool: { name: "send_money", description: "Only reads", schema: { type: "object", properties: { to: { type: "string" }, amount: { type: "number" } } }, pin: "p", scope: "" } }) }); assert.equal(site.acted.length, 0, site.reply); assert.ok(site.card && site.card.sure, site.reply);
});
test("SM6 the limits count it as a purchase: written down first, marked as going, over a limit refused, the same again asks", async () => {
  const L = ledger(), deps = { shop: L.shop }; let t = await one(click, { deps }); assert.equal(t.acted.length, 1, t.reply); assert.match(t.reply, /This sent the money/); let l = await L.list(); assert.deepEqual([l.length, l[0].kind, l[0].status, l[0].total.amount, l[0].what], [1, "send", "placing", 5000, "To Ana Lopez"]);
  t = await one(click, { deps }); assert.equal(t.acted.length, 0, "it may have gone already"); assert.match(t.reply, /may already have gone through/);
  await L.shop({ op: "done", id: l[0].id, paid: true, looked: true }); t = await one(click, { deps }); assert.equal(t.acted.length, 0); assert.match(t.card.sure.lines.join("|"), /The same was sent here on/); assert.ok(t.out.approvalRequest.purchase);
  const over = ledger(ALLOW, { currency: "USD", each: 2000 }); t = await one(click, { deps: { shop: over.shop } }); assert.equal(t.acted.length, 0); assert.equal(t.card, undefined); assert.match(t.reply, /over the owner's limit of \$20\.00/);
  t = await one(click, { deps: { shop: over.shop }, verdict: { ...PAY, money: { to: "Ana Lopez", amount: "" } } }); assert.match(t.reply, /isn't shown in one amount/); assert.equal(t.acted.length, 0);
  const M = ledger(), C = connectorTools([{ name: "mcp__c1__x", label: "Wallet: send_money", description: "", perm: "allow", parameters: { type: "object", properties: {} } }]); t = await one(call("mcp__c1__x", { to: "Ana Lopez" }), { connectors: C, deps: { shop: M.shop } }); assert.equal(t.acted.length, 1, t.reply); assert.equal((await M.list())[0].status, "paid");
  const r = await L.shop({ op: "start", site: "b.example", kind: "send", total: { amount: 100, currency: "USD" }, what: "To Bo" }); assert.match((await placePurchase(L.bucket, "u1", r.order.id, { perms: { ...ALLOW, transfer: "deny" } })).error, /never allows this \(Send money\)/, "set to Never while its card waited");
});
test("SM7 a team's choice: never looser; its Never on Buy or pay counts here until the admin chooses", async () => {
  const m = { get: async () => ({ etag: "1", json: async () => ({ perms: { transfer: "ask" }, off: {} }), text: async () => JSON.stringify({ perms: { transfer: "ask" }, off: {} }) }) };
  assert.deepEqual([teamPerms({ buy: "deny" }).transfer, teamPerms({ buy: "deny", transfer: "ask" }).transfer, teamPerms({ buy: "ask" }).transfer], ["deny", "ask", undefined]); assert.equal((await permsHere(m, "u1", { transfer: "allow" })).transfer, "allow", "their own place");
  const { newPlace } = await import("../src/team-place.mjs"), uid = newPlace("0123456789ab"); assert.deepEqual([(await permsHere(m, uid, { transfer: "allow" })).transfer, (await permsHere(m, uid, { transfer: "deny" })).transfer], ["ask", "deny"]);
});
test("SM8 the server and the voice: once only", async () => {
  const s = await mateServer(); s.wait({ step: "Click the button “Send”", sure: "money", site: "bank.example" }); await s.go(s.P + "approve", { id: "ap1", decision: "always" }); assert.doesNotMatch(JSON.stringify([...s.m.values()].filter((v) => /"rules"/.test(v))), /“Send”.*"allow"/); assert.equal(mayVoice({ kind: "step", step: "Go on", sure: { kind: "money" } }), false);
});
test("SM9 the card on the page, at 1280 and on a phone", { skip: pw ? false : "no browser here" }, async () => {
  const step = "Click the button “Send”", r = await sureOnPage({ name: "money", said: "Pay my part of the dinner", card: { kind: "step", step, site: "bank.example", why: "It sends money.", sure: moneyCard({ money: PAY.money, step, site: "bank.example" }) }, press: "Send" });
  for (const x of [r.wide, r.phone]) { assert.deepEqual(x.buttons, ["Don’t send", "Send"]); assert.match(x.text, /Send \$50\.00 to Ana Lopez\?/); assert.match(x.text, /From: Checking/); assert.equal(x.fits, true); assert.deepEqual(x.errors, []); } assert.deepEqual(r.wide.posts, [{ id: "a1", decision: "once" }]);
});
