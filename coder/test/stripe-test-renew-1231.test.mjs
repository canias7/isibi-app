// The payment test button (coder/stripe-test-renew.mjs, .github/workflows/test-stripe.yml): only a test key, only the customers made for it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { look, renew, refund, testKey } from "../stripe-test-renew.mjs";

const at = (f) => new URL(f, import.meta.url), env = { STRIPE_SECRET_KEY: "sk_test_x" };
function fake({ declined = false, none = false } = {}) {
  const calls = [], now = Math.floor(Date.now() / 1000), sub = (id) => ({ id, status: "active", created: now - 50, items: { data: [{ price: { unit_amount: 2000 }, quantity: 1, current_period_end: now + 9e5 }] } });
  const inv = { id: "in_1", billing_reason: "subscription_cycle", status: "draft", total: 2000, created: now + 100, attempted: false };
  const customers = [{ id: "cus_real", email: "somebody@example.com", created: now }, { id: "cus_1", email: "x+gfpay1@example.com", created: now - 90 }, { id: "cus_2", email: "x+gfpay2@example.com", created: now - 60 }];
  const fetchFn = async (url, init) => {
    const u = new URL(url), p = u.pathname.slice(3), m = init.method; calls.push(m + " " + p + (u.searchParams.get("customer") ? "?" + u.searchParams.get("customer") : ""));
    const list = (data) => new Response(JSON.stringify({ data, has_more: false })), one = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (p === "/customers") return list(customers);
    if (/payment_methods$/.test(p)) return list([{ id: "pm_1", type: "card", card: { brand: "visa", last4: "4242" } }]);
    if (p === "/subscriptions") return list([sub("sub_" + u.searchParams.get("customer"))]);
    if (p === "/invoices") return list([inv]);
    if (p === "/charges") return list([{ id: "ch_1", amount: 2000, paid: true, status: "succeeded", created: now }]);
    if (/finalize$/.test(p)) { inv.status = "open"; return one(inv); }
    if (/pay$/.test(p)) { inv.attempted = true; if (declined) return one({ error: { code: "card_declined" } }, 402); inv.status = "paid"; return one(inv); }
    if (p === "/invoices/create_preview") { const b = new URLSearchParams(String(init.body)); assert.equal(b.get("subscription"), "sub_" + b.get("customer")); return none ? one({ error: { code: "invoice_upcoming_none" } }, 404) : one({ amount_due: 1500, next_payment_attempt: now + 9e5, lines: { data: [{ amount: 2000 }, { amount: -500 }] } }); }
    if (p === "/refunds") return one({ amount: 2000, status: "succeeded" });
    return one(p.startsWith("/invoices/") ? inv : sub("sub_x"));
  };
  return { fetchFn, calls };
}

test("ST1. Only a test key: a live one, or none, does nothing", () => {
  for (const k of ["", "sk_live_abc", "pk_test_abc", "sk_test_"]) assert.equal(testKey(k), false, k);
  assert.ok(testKey("sk_test_abc") && testKey("rk_test_abc"));
  assert.throws(() => execFileSync(process.execPath, [new URL("../stripe-test-renew.mjs", import.meta.url).pathname, "look"], { env: { ...process.env, STRIPE_SECRET_KEY: "sk_live_abc" }, stdio: "pipe" }));
});

test("ST2. Only the customers made for this are read or changed, and nothing printed names one", async () => {
  const f = fake(), said = [], wait = async () => {}, say = (x) => said.push(x);
  await look(env, { ...f, say }); await renew(env, "", { ...f, say, wait }); await refund(env, "1", { ...f, say });
  assert.ok(!f.calls.some((c) => c.includes("cus_real")), f.calls.join("\n"));
  assert.ok(f.calls.includes("POST /subscriptions/sub_cus_2"), "without a number, the newest");
  assert.doesNotMatch(said.join("\n"), /@|cus_|sub_|in_\d|pm_|sk_/);
  assert.match(said.join("\n"), /right after: subscription_cycle, paid, \$20\.00/);
});

test("ST3. A declined renewal is said, and is no failure of the button", async () => {
  const f = fake({ declined: true }), said = []; await renew(env, "2", { ...f, say: (x) => said.push(x), wait: async () => {} });
  assert.match(said.join("\n"), /the main card was declined: card_declined/);
  await assert.rejects(renew(env, "9", { ...f, say: () => {}, wait: async () => {} }), /no such test customer/);
});

test("ST5. The next bill as Stripe reckons it, credits too; none when nothing renews", async () => {
  const said = [], say = (x) => said.push(x); await look(env, { ...fake(), say }); assert.equal(said.filter((x) => /^  next bill: \$15\.00 on \d{4}-\d\d-\d\d \d\d:\d\d, \$20\.00 \+ -\$5\.00$/.test(x)).length, 2, said.join("\n"));
  said.length = 0; await look(env, { ...fake({ none: true }), say }); assert.equal(said.filter((x) => x === "  next bill: none").length, 2);
});

test("ST4. The workflow has the test key alone", () => {
  const y = readFileSync(at("../../.github/workflows/test-stripe.yml"), "utf8");
  assert.deepEqual([...new Set(y.match(/secrets\.\w+/g))], ["secrets.CODER_TEST_STRIPE_SECRET_KEY"]);
  assert.match(y, /contents: read/);
});
