// THE MAIN SITE'S TRIAL WITH FAKE MONEY (2026-12-30; plan-config.mjs, planTrial): every account needs a plan, only a test key counts, and what is
// bought stays apart: from what will be bought with real money, and from test.gofarther.dev, which shares Stripe's test side.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { planTrial, bookOf, onceOf, canSell, plansOn, teamsOn, canSellTeams, plansMode, freeEmail } from "../src/plan-config.mjs";
import { payForm } from "../src/pay-form.mjs";
import { account } from "../src/plan-ledger.mjs";
import { team } from "../src/team-ledger.mjs";
import { gate } from "../src/plan-meter.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { openToEmail } from "../src/coder-open.mjs";
import { setUp, trialOn, missingFor, NEWS_URL, LIVE_NEWS_URL } from "../stripe-test-setup.mjs";
import { stripJsonc } from "../test-copy.mjs";
import { planEnv, planSpace } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { PRICE_LINE } from "./team-fakes.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8"), LIVE = JSON.parse(stripJsonc(read("../wrangler.jsonc"))).vars;
const site = (S, more = {}) => {
  const env = planEnv("on", more), kept = new Map();
  env.CODER_BUCKET = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k) } : null), put: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
  const me = async (what, body) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { "user-agent": "Chrome" } }), env, null, { authUser: async () => ({ id: "u1", email: "a@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  return { env, me, news: async (o) => (await handlePlan(await S.news(o), env, null, {}, { fetchFn: S.fetch })).status };
};
const PRO = { kind: "plan", plan: "pro", every: "month" };

test("PT1 the live settings: plans and teams on, for every account, with fake money only, on our own payment page", () => {
  assert.deepEqual([LIVE.CODER_PLANS, LIVE.CODER_TEAMS, LIVE.CODER_PLAN_TRIAL, LIVE.CODER_PLANS_ALL, LIVE.STRIPE_MANAGED, LIVE.CODER_MESSAGES], ["on", "on", "on", "on", "off", "off"]);
  assert.equal(LIVE.CODER_FREE_USERS, undefined, "nobody is on a free list");
  const env = { ...LIVE };
  for (const e of String(LIVE.CODER_USERS).split(",").map((x) => x.trim())) { assert.equal(freeEmail(env, e), false); assert.equal(openToEmail(env, e), e !== "everyone"); }
  assert.ok(openToEmail(env, "somebody@x.test"), "still open to anybody");
});

test("PT2 in the trial a real key sells nothing: no plans, no teams, no form, nobody stopped", async () => {
  const on = planEnv("on", { CODER_PLAN_TRIAL: "on", CODER_TEAMS: "on", TEAM: {}, CODER_BUCKET: {}, STRIPE_MANAGED: "off" });
  assert.ok(planTrial(on) && canSell(on) && plansOn(on));
  for (const k of ["sk_live_x", "rk_live_x", "whatever"]) { const env = { ...on, STRIPE_SECRET_KEY: k }; assert.deepEqual([canSell(env), plansMode(env), canSellTeams(env)], [false, "count", false], k); assert.equal(await gate(env, "u9", "a@x.test"), null); }
  assert.equal(payForm({ ...on, STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PUBLISHABLE_KEY: "pk_test_x" }), "pk_test_x");
  assert.equal(payForm({ ...on, STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PUBLISHABLE_KEY: "pk_live_x" }), "");
  // Without the trial a real key counts, as before.
  assert.equal(canSell({ ...on, CODER_PLAN_TRIAL: "off", STRIPE_SECRET_KEY: "sk_live_x" }), true);
});

test("PT3 every account needs a plan, those written out in CODER_USERS too; only CODER_FREE_USERS is let off", async () => {
  const env = planEnv("on", { CODER_PLANS_ALL: "on" });
  assert.equal((await gate(env, "u1", "owner@x.test")).status, 402);
  env.CODER_FREE_USERS = "friend@x.test"; assert.equal(await gate(env, "u2", "friend@x.test"), null);
  env.CODER_PLANS_ALL = "off"; assert.equal(await gate(env, "u1", "owner@x.test"), null);
});

test("PT4 what was bought in the trial is kept under its own name: with the trial over everybody starts with no plan, and it is there again if it goes on", async () => {
  const S = fakeStripe(), t = site(S, { CODER_PLAN_TRIAL: "on" }), r = await t.me("/checkout", PRO);
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(S.pay(r.data.url)); assert.equal(await t.news(S.sessions.at(-1)), 200);
  assert.equal((await t.me("")).data.state, "active"); assert.equal(await gate(t.env, "u1", "a@x.test"), null);
  assert.deepEqual([...t.env.PLAN_ACCOUNT.all.keys()], ["trial:u1"]);
  t.env.CODER_PLAN_TRIAL = "off";
  assert.equal((await t.me("")).data.state, "none"); assert.equal((await gate(t.env, "u1", "a@x.test")).status, 402); assert.equal((await account(t.env, "u1", "who")).customer || "", "");
  // (Late news of a trial's customer changes nothing of the real record.)
  assert.equal(await t.news(S.sessions.at(-1)), 200); assert.equal((await t.me("")).data.state, "none");
  t.env.CODER_PLAN_TRIAL = "on"; assert.equal((await t.me("")).data.state, "active");
  const names = []; const TEAM = { idFromName: (n) => (names.push(n), n), get: () => ({ fetch: async () => Response.json({}) }) };
  await team({ TEAM, CODER_PLAN_TRIAL: "on" }, "abcdefabcdef", "who"); await team({ TEAM }, "abcdefabcdef", "who");
  assert.deepEqual(names, ["trial:abcdefabcdef", "abcdefabcdef"]); assert.equal(bookOf({}, "u1"), "u1");
});

test("PT5 the same person on both sites with one Stripe: two customers and two pages, and what is paid on one is not a plan on the other", async () => {
  const S = fakeStripe(), copy = site(S), live = site(S, { CODER_PLAN_TRIAL: "on" });
  const a = await copy.me("/checkout", PRO), b = await live.me("/checkout", PRO);
  assert.deepEqual([a.status, b.status, Object.keys(S.customers).length, S.sessions.length], [200, 200, 2, 2]); assert.notEqual(a.data.url, b.data.url);
  assert.ok(S.pay(a.data.url)); const paid = S.sessions.find((s) => s.status === "complete");
  assert.equal(await live.news(paid), 200); assert.equal(await copy.news(paid), 200);
  assert.deepEqual([(await copy.me("")).data.state, (await live.me("?fresh=1")).data.state], ["active", "none"]);
  assert.ok(S.pay(b.data.url), "the other site's page was not closed"); assert.equal((await live.me("?fresh=1")).data.state, "active");
  assert.ok(S.asked.some((x) => x.key === "customer-u1") && S.asked.some((x) => x.key === "trial-customer-u1")); assert.equal(onceOf({}, "x"), "x");
});

test("PT6 the deploy makes the main site's own address for the news with the test key, only while the trial is on, and then uses only the test key's values", async () => {
  assert.equal(trialOn(read("../wrangler.jsonc")), true); assert.equal(trialOn('{ "vars": { "CODER_PLAN_TRIAL": "off" } } // off'), false); assert.equal(trialOn('{ "vars": {} }'), false);
  assert.equal(LIVE_NEWS_URL, "https://gofarther.dev/api/coder/plan/webhook");
  const hooks = [{ id: "we_copy", url: NEWS_URL, metadata: { made_by: "go-farther-test-copy" } }], domains = [], gone = []; let n = 0;
  const fetchFn = async (url, init) => {
    const u = new URL(url), [, , kind, id] = u.pathname.split("/"), q = new URLSearchParams(init.body || "");
    if (init.method === "GET") return Response.json({ data: kind === "webhook_endpoints" ? hooks : [], has_more: false });
    if (init.method === "DELETE") { gone.push(id); return Response.json({ id }); }
    if (kind === "payment_method_domains") domains.push(q.get("domain_name"));
    if (kind === "webhook_endpoints") hooks.push({ id: "we_" + ++n, url: q.get("url"), metadata: { made_by: q.get("metadata[made_by]") } });
    return Response.json({ id: kind.slice(0, 4) + "_" + ++n, enabled: true, secret: "whsec_live1" });
  };
  await setUp("sk_test_x", { fetchFn, news: LIVE_NEWS_URL });
  assert.deepEqual([hooks.map((h) => h.url), gone, domains], [[NEWS_URL, LIVE_NEWS_URL], [], ["gofarther.dev"]], "the test copy's address is left alone");
  await setUp("sk_test_x", { fetchFn, news: LIVE_NEWS_URL }); assert.equal(gone.length, 1); assert.notEqual(gone[0], "we_copy");
  const steps = read("../../.github/workflows/deploy-coder.yml").split(/\n      - name: /), at = steps.findIndex((s) => /run: node stripe-test-setup\.mjs live$/m.test(s)), keys = steps.findIndex((s) => s.startsWith('"Live: its keys"'));
  assert.ok(at > 0 && at < keys); assert.match(steps[at], /if: env\.TARGET == 'live'\n/); assert.match(steps[at], /STRIPE_SECRET_KEY: \$\{\{ secrets\.CODER_TEST_STRIPE_SECRET_KEY \}\}/);
  assert.match(steps[keys], /STRIPE_SECRET_KEY: \$\{\{ env\.MADE_STRIPE_TRIAL && secrets\.CODER_TEST_STRIPE_SECRET_KEY \|\| /);
  assert.match(steps[keys], /STRIPE_PUBLISHABLE_KEY: \$\{\{ env\.MADE_STRIPE_TRIAL && secrets\.CODER_TEST_STRIPE_PUBLISHABLE_KEY \|\| /);
});

// What a step of the live deploy is given for a name, worked out as GitHub does: from what earlier steps wrote (`env`) and the secrets there are.
const given = (step, name, { env = {}, secrets = {} }) => {
  const said = read("../../.github/workflows/deploy-coder.yml").split(/\n      - name: /).find((s) => s.startsWith(step)), m = new RegExp("\\n +" + name + ": \\$\\{\\{ (.+?) \\}\\}\\n").exec(said);
  const full = (o) => new Proxy(o, { get: (t, k) => t[k] || "" });
  return String(new Function("env", "secrets", "startsWith", "return " + m[1])(full(env), full(secrets), (a, b) => String(a).toLowerCase().startsWith(b.toLowerCase())));
};
const NAMES = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICES", "STRIPE_PUBLISHABLE_KEY"], REAL = { STRIPE_SECRET_KEY: "sk_live_1", STRIPE_WEBHOOK_SECRET: "whsec_real", STRIPE_PRICES: "pro_month=price_real", STRIPE_PUBLISHABLE_KEY: "pk_live_1" }, TRY = { CODER_TEST_STRIPE_SECRET_KEY: "sk_test_1", CODER_TEST_STRIPE_PUBLISHABLE_KEY: "pk_test_1" };
const keys = (o) => NAMES.map((n) => given('"Live: its keys"', n, o));

test("PT7 while the trial is on the deploy never puts the real keys in, also when Stripe's test side can't be made ready; with it over it uses them", () => {
  const made = { MADE_STRIPE_TRIAL: "yes", MADE_STRIPE_WEBHOOK_SECRET: "whsec_made", MADE_STRIPE_PRICES: "pro_month=price_made" };
  assert.deepEqual(keys({ env: made, secrets: { ...REAL, ...TRY } }), ["sk_test_1", "whsec_made", "pro_month=price_made", "pk_test_1"]);
  // (Nothing for a name: it is left out, and the Worker keeps the one it has.)
  assert.deepEqual(keys({ env: { MADE_STRIPE_TRIAL: "yes" }, secrets: { ...REAL, ...TRY } }), ["sk_test_1", "", "", "pk_test_1"]);
  assert.deepEqual(keys({ env: { MADE_STRIPE_TRIAL: "yes" }, secrets: REAL }), ["", "", "", ""]);
  assert.deepEqual(keys({ secrets: { ...REAL, ...TRY } }), Object.values(REAL));
  // The step before says that the trial is on whatever happens to it.
  const dir = mkdtempSync(join(tmpdir(), "trial-")), at = join(dir, "env"); writeFileSync(at, "");
  try {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("../stripe-test-setup.mjs", import.meta.url)), "live"], { env: { PATH: process.env.PATH, GITHUB_ENV: at, STRIPE_SECRET_KEY: "nothing" }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /^::warning::/m); assert.equal(readFileSync(at, "utf8"), "MADE_STRIPE_TRIAL=yes\n");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("PT8 the trial over: the deploy goes on only with the payment account's own keys all there", () => {
  const text = read("../wrangler.jsonc"), over = text.replace('"CODER_PLAN_TRIAL": "on"', '"CODER_PLAN_TRIAL": "off"'), STEP = '"Live: the plans\' trial', all = PRICE_LINE;
  assert.notEqual(over, text);
  const look = (secrets, t = over) => missingFor(t, { key: given(STEP, "REAL_KEY", { secrets }), news: given(STEP, "REAL_NEWS", { secrets }), prices: given(STEP, "REAL_PRICES", { secrets }) });
  const right = { ...REAL, STRIPE_PRICES: all };
  assert.deepEqual(look(right), []); assert.deepEqual(look({ ...right, STRIPE_SECRET_KEY: "rk_live_1" }), []);
  assert.equal(look({}).length, 3); assert.match(look({ ...right, STRIPE_SECRET_KEY: "" })[0], /^STRIPE_SECRET_KEY /); assert.match(look({ ...right, STRIPE_SECRET_KEY: "sk_test_1" })[0], /^STRIPE_SECRET_KEY /);
  assert.match(look({ ...right, STRIPE_WEBHOOK_SECRET: "" })[0], /^STRIPE_WEBHOOK_SECRET /);
  assert.deepEqual(look({ ...right, STRIPE_PRICES: all.split(",").filter((x) => !/team_standard_year|pack/.test(x)).join(",") }), ["STRIPE_PRICES (without pack, team_standard_year)"]);
  // With the trial on, or plans not on, nothing is asked for.
  assert.deepEqual(look({}, text), []); assert.deepEqual(look({}, over.replace('"CODER_PLANS": "on"', '"CODER_PLANS": "off"')), []);
});
