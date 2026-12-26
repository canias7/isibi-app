// A LINK THAT IS NO PURCHASE (bug hunt, 2026-12-26): a link that says "Check out our blog" is no purchase.
// Real purchases stay refused.
import { test } from "node:test";
import assert from "node:assert/strict";
const S = await import("../container/coder-browser-safety.mjs");
const click = (name) => S.stepRisk({ kind: "click", el: { name, tag: "a" } });

test("H8-15 \"Check out our blog\" is a link; every way to pay is still refused", () => {
  for (const n of ["Check out our blog", "Check out the docs", "Check out what's new", "Check out these examples"]) assert.equal(click(n), null, n);
  for (const n of ["Check out", "Check out now", "Check out (3 items)", "Check out with PayPal", "Checkout", "Proceed to checkout", "Buy now", "Place order"]) assert.equal((click(n) || {}).kind, "purchase", n);
});
