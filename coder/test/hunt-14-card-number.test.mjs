// A card number followed by its expiry date or code was read as one long number, so it was not seen as a card number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { looksSecret, factsOf } from "../container/mate-core.mjs";
import { hasCard, lineAsk } from "../container/gloopy-lines.mjs";

const CARDS = ["4242 4242 4242 4242 12/28", "4242424242424242 123", "4242 4242 4242 4242 12 28 123", "4242-4242-4242-4242-123", "378282246310005 1234", "3782 822463 10005 12/28", "id 77 4242 4242 4242 4242"];
const PLAIN = ["call +1 415 555 0132 or 212 555 0100", "order 1234 5678 9012 3456 78", "2026-12-26 09-30-00 2026-12-27", "ISBN 978 3 16 148410 0", "4242 4242 4242 4241 12/28"];

test("a card number is seen with its expiry date and code beside it", () => {
  for (const x of CARDS) { assert.ok(looksSecret("pay with " + x), x); assert.ok(hasCard("pay with " + x), x); }
  for (const x of PLAIN) { assert.ok(!looksSecret(x), x); assert.ok(!hasCard(x), x); }
});

test("it is left out of memory brought from another assistant, and never said on a call", () => {
  const got = factsOf("- My name is Sam\n- My card is 4242 4242 4242 4242 12/28 123");
  assert.deepEqual(got.facts, ["My name is Sam"]); assert.equal(got.secrets, 1);
  const a = lineAsk("phone_call", { op: "call", number: "+14155550132", who: "The shop", goal: "Pay with 4242 4242 4242 4242 12/28", facts: "", agree: "" });
  assert.match(a.error || "", /card number is never said/);
});
