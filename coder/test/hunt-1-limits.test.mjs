// SIGN-IN'S SIZES, EXACTLY AT AND ONE OVER (2026-12-26): through the real Worker with secure-fakes.mjs. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./secure-fakes.mjs";
import { cleanEmail as signinEmail } from "../src/coder-email.mjs";
import { cleanEmail as teamEmail } from "../src/team-ledger.mjs";

const run = (name, fn) => test(name, async () => { const w = world(); try { await fn(w); } finally { w.close(); } });
const L63 = "d".repeat(63), long = (n) => { const tail = "." + L63 + "." + L63 + ".com", at = "a".repeat(64) + "@"; return at + "b".repeat(n - at.length - tail.length) + tail; };

test("an address: 64 before the @, 63 in a part, 24 at the end, 254 in all; teams take the same length", () => {
  for (const [ok, over] of [["a".repeat(64) + "@x.com", "a".repeat(65) + "@x.com"], ["a@" + L63 + ".com", "a@" + L63 + "d.com"], ["a@x." + "c".repeat(24), "a@x." + "c".repeat(25)], ["a@x.co", "a@x.c"], [long(254), long(255)]]) {
    assert.equal(signinEmail(ok), ok); assert.equal(signinEmail(over), "", over.length + " " + over.slice(-20));
  }
  assert.equal(long(254).length, 254); for (const n of [200, 201, 254]) assert.equal(teamEmail(long(n)), long(n), n); assert.equal(teamEmail(long(255)), "");
});
run("a code of 4 to 10 digits is asked about; 3 and 11 are not", async (w) => {
  const email = "leo@sunny-shop.com", { ticket } = (await w.call("/api/auth/signin", { body: { email } })).d, go = (n) => w.call("/api/auth/verify", { body: { email, ticket, code: "9".repeat(n) } }).then((r) => r.status);
  assert.deepEqual([await go(3), await go(4), await go(10), await go(11)], [400, 401, 401, 400]);
});
run("a renewal's key: 512 characters is asked about, 513 is not", async (w) => {
  const go = (n) => w.call("/api/auth/refresh", { body: { refresh_token: "r".repeat(n) } }).then((r) => r.status); assert.deepEqual([await go(512), await go(513)], [401, 400]);
});
run("deleting the account: the word exactly, in capitals", async (w) => {
  const leo = await w.byCode("leo@sunny-shop.com");
  for (const confirm of [undefined, "", "delete", "DELETE IT", 7]) { const r = await w.call("/api/coder/account/delete", { who: leo, body: { confirm } }); assert.equal(r.status, 400, String(confirm)); assert.match(r.d.error, /DELETE/); }
});
