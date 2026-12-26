// NUMBERS THAT ARE NO CARD (bug hunt, 2026-12-26): a time in milliseconds typed into a form. Card numbers stay refused.
import { test } from "node:test";
import assert from "node:assert/strict";
const S = await import("../container/coder-browser-safety.mjs");

test("H8-16 a time in milliseconds or microseconds is no card number; card numbers are", () => {
  const luhn = (from) => { for (let i = from; ; i++) { let s = 0; const d = String(i); for (let k = 0; k < d.length; k++) { let x = Number(d[d.length - 1 - k]); if (k % 2) { x *= 2; if (x > 9) x -= 9; } s += x; } if (s % 10 === 0) return d; } };
  for (const t of [luhn(1766740000000), luhn(1766740000000000)]) { assert.equal(S.looksLikeCardOrId(t), false, t); assert.equal(S.stepRisk({ kind: "type", el: { name: "created_at" }, text: t }), null); }
  for (const c of ["4242424242424242", "4242 4242 4242 4242", "5555555555554444", "378282246310005", "4222222222222", "6011111111111117", "3056930009020004", "123-45-6789"]) assert.equal(S.looksLikeCardOrId(c), true, c);
});
