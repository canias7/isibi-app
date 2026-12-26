// A TYPED COMMAND OVER WHAT IT CAN TAKE says so and stays in the box, and nothing is sent: /goal (4,000), /loop (3,000), and
// /init, /review and the other commands that start a turn (2,000). At its limit each goes whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip, site, send, turns, idle } from "./hunt-9-page-kit.mjs";
import { slashTurn } from "../src/coder-routes.mjs";

test("H9-L1 at the limit the words go whole", () => {
  for (const c of ["init", "review", "security-review", "team-onboarding"]) { const t = "y".repeat(1999) + "Z"; assert.ok(slashTurn("/" + c + " " + t, { local: true }).text.includes(t), c); }
  const l = "y".repeat(2999) + "Z"; assert.ok(slashTurn("/loop " + l).text.includes(l)); assert.ok(slashTurn("/loop 5m " + l).text.includes(l));
});

test("H9-L2 over the limit: said, kept in the box, not sent", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    for (const [cmd, max, say] of [["/goal", 4000, "A goal condition can be up to 4,000 characters (this one has 4,001)."], ["/loop", 3000, "What follows /loop can be up to 3,000 characters (this one has 3,001)."], ["/review", 2000, "What follows /review can be up to 2,000 characters (this one has 2,001)."]]) {
      const t = cmd + " " + "x".repeat(max + 1);
      await send(p, t);
      await p.waitForFunction((s) => document.body.textContent.includes(s), say);
      assert.equal(await p.inputValue("#cdIn"), t, cmd + " stays in the box");
    }
    assert.equal((await turns(p)).length, 0); assert.equal(api.filter((x) => /\/goal$/.test(x[1])).length, 0);
    await send(p, "/goal " + "x".repeat(4000));
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    assert.equal((await turns(p))[0].goal.condition.length, 4000);
    await idle(p); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
