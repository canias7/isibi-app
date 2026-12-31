// AN ALERT IN ONE'S OWN WORDS WHILE THE PLAN DOESN'T RUN (2026-12-31; src/coder-alerts.mjs goOnWith, gaveUp): what happened on GitHub can't be read
// then. It says so with the plan's own reason, on the alert and in the notification, as an alert with nothing to read does. The real Worker on
// stand-ins; no network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig } from "./fixtures/alerts-rig.mjs";
import { planSpace, member, KEYS } from "./plan-fakes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";

const MIN = 60_000, USED = "You've used all of this month's plan.";
test("AP1 the month's plan is used up: the reason stays on the alert and is what the notification says, once; nothing starts", async () => {
  const r = await alertsRig();
  try {
    Object.assign(r.env, KEYS, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), CODER_USERS: "everyone" }); await member(r.env, "u1");
    r.ai.read = () => ({ connector: "github", events: ["pull_request.opened"], condition: "it is urgent", when: "an urgent pull request is opened", repos: [] });
    assert.equal((await r.make({ name: "Urgent ones", instructions: "When an urgent pull request is opened, review it." })).status, 200);
    await account(r.env, "u1", "open", { id: "all", est: 1, who: "coder" }); await account(r.env, "u1", "close", { id: "all", ticks: monthOf("pro") * 1.1 });
    await r.g.hook("pull_request", r.opened()); assert.equal((await r.alerts())[0].trouble, USED); assert.deepEqual(await r.told(), [], "not yet: it is tried again");
    const t = Date.now(); for (let i = 1; i <= 14; i++) await r.minute(t + i * 6 * MIN);
    assert.equal(r.db.rows("SELECT 1 FROM news").length, 0); assert.equal(r.chats().length, 0);
    assert.equal((await r.alerts())[0].trouble, USED); assert.deepEqual((await r.told()).map((x) => [x.title, x.body]), [["Urgent ones", "It could not finish. " + USED]]);
  } finally { r.stop(); }
});
