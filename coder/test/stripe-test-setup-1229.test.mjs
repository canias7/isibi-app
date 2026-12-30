// The test copy's payments set up by the deploy (2026-12-29): stripe-test-setup.mjs against a small pretend Stripe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setUp, sold, EVENTS, NEWS_URL } from "../stripe-test-setup.mjs";
import { PRICE_NAMES, teamPriceNames, canSell, canSellTeams, pricesOf } from "../src/plan-config.mjs";

function fake() {
  const S = { products: [], prices: [], webhook_endpoints: [], payment_method_domains: [], asked: [] };
  let n = 0;
  const nest = (q) => { const o = {}; for (const [k, v] of new URLSearchParams(q)) { const path = k.replaceAll("]", "").split("["); let at = o; path.forEach((x, i) => { at = at[x] = i === path.length - 1 ? v : at[x] || {}; }); } return o; };
  S.fetch = async (url, init) => {
    const u = new URL(url), [, , kind, id] = u.pathname.split("/"), m = init.method || "GET";
    S.asked.push(m + " " + kind);
    if (m === "GET") return Response.json({ data: S[kind], has_more: false });
    if (m === "DELETE") { S[kind] = S[kind].filter((x) => x.id !== id); return Response.json({ id, deleted: true }); }
    if (S.refuse === kind) return Response.json({ error: { code: "no" } }, { status: 400 });
    if (id) { const x = S[kind].find((y) => y.id === id); x.enabled = nest(init.body).enabled === "true"; return Response.json(x); }
    const b = nest(init.body), x = { id: kind.slice(0, 5) + "_" + ++n, active: true, ...b };
    if (kind === "prices") {
      x.id = "price_" + n; x.unit_amount = Number(b.unit_amount);
      if (b.transfer_lookup_key) for (const p of S.prices) if (p.lookup_key === b.lookup_key) p.lookup_key = null;
    }
    S[kind].push(x);
    return Response.json(kind === "webhook_endpoints" ? { ...x, secret: "whsec_" + n } : x);
  };
  return S;
}

test("ST1 a key that is not a test key is refused before Stripe is asked anything", async () => {
  for (const k of ["sk_live_abc", "rk_live_abc", "pk_test_abc", "", undefined]) { const S = fake(); await assert.rejects(setUp(k, { fetchFn: S.fetch }), /not a Stripe test key/); assert.equal(S.asked.length, 0); }
});

test("ST2 the first time everything is made, at plan-config's prices; the next time the same prices are used, and there is one address for the news", async () => {
  const S = fake(), names = [...PRICE_NAMES, ...teamPriceNames()], a = await setUp("sk_test_x", { fetchFn: S.fetch });
  assert.equal(a.made, names.length);
  const env = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: a.secret, STRIPE_PRICES: a.prices, CODER_TEAMS: "on", TEAM: {}, CODER_BUCKET: {} };
  assert.ok(canSell(env) && canSellTeams(env), "all that plans and teams need is there");
  const p = pricesOf(env), by = (n) => S.prices.find((x) => x.id === p[n]);
  assert.deepEqual(Object.keys(p).sort(), [...names].sort());
  for (const w of sold().flatMap((s) => s.prices)) { assert.equal(by(w.name).unit_amount, w.cents, w.name); assert.equal((by(w.name).recurring || {}).interval || "", w.every, w.name); assert.equal(by(w.name).tax_behavior, "exclusive"); }
  const b = await setUp("sk_test_x", { fetchFn: S.fetch });
  assert.deepEqual([b.made, b.prices, S.products.length, S.webhook_endpoints.length], [0, a.prices, sold().length, 1]);
  assert.notEqual(b.secret, a.secret);
  assert.deepEqual([S.webhook_endpoints[0].url, Object.values(S.webhook_endpoints[0].enabled_events)], [NEWS_URL, [...EVENTS]]);
});

test("ST3 a price that is no longer plan-config's gets a new one; somebody else's address is left alone", async () => {
  const S = fake(), a = await setUp("sk_test_x", { fetchFn: S.fetch });
  S.webhook_endpoints.push({ id: "theirs", url: NEWS_URL, metadata: {} });
  S.prices.find((x) => x.lookup_key === "gf_pro_month").unit_amount = 1500;
  const b = await setUp("sk_test_x", { fetchFn: S.fetch });
  assert.equal(b.made, 1);
  assert.notEqual(pricesOf({ STRIPE_PRICES: b.prices }).pro_month, pricesOf({ STRIPE_PRICES: a.prices }).pro_month);
  assert.ok(S.webhook_endpoints.some((x) => x.id === "theirs"));
});

test("ST5 the address for Apple Pay and Google Pay: told once, switched on again if it was off, and a refusal stops nothing", async () => {
  const S = fake(), a = await setUp("sk_test_x", { fetchFn: S.fetch }); await setUp("sk_test_x", { fetchFn: S.fetch });
  assert.equal(a.wallets, true); assert.deepEqual(S.payment_method_domains.map((x) => x.domain_name), ["test.gofarther.dev"]);
  S.payment_method_domains[0].enabled = false; assert.equal((await setUp("sk_test_x", { fetchFn: S.fetch })).wallets, true); assert.equal(S.payment_method_domains[0].enabled, true);
  const T = fake(); T.refuse = "payment_method_domains"; const b = await setUp("sk_test_x", { fetchFn: T.fetch }); assert.equal(b.wallets, false); assert.match(b.secret, /^whsec_/);
});

test("ST4 the deploy runs it for test.gofarther.dev, with the test key only (the main site's trial has its own step: plan-trial-1230)", () => {
  const f = readFileSync(new URL("../../.github/workflows/deploy-coder.yml", import.meta.url), "utf8"), step = f.split(/\n      - name: /).filter((x) => /node stripe-test-setup\.mjs(?! live)/.test(x));
  assert.equal(step.length, 1);
  assert.match(step[0], /if: env\.TARGET == 'test' && env\.COPY == 'test'\n/);
  // (A command on the "run:" line itself may hold no ": ", or GitHub can't read the file at all.)
  for (const l of f.split("\n")) { const m = /^\s*(?:- )?run: (?![|>"'])(.*)$/.exec(l); if (m) assert.doesNotMatch(m[1], /: |\s#/, l); }
  assert.match(step[0], /STRIPE_SECRET_KEY: \$\{\{ secrets\.CODER_TEST_STRIPE_SECRET_KEY \}\}/);
});
