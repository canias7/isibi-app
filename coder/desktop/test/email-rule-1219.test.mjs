// THE SIGN-IN'S EMAIL RULE IN THE DESKTOP APP (2026-12-19, found live on the test copy: "We sent a 6-digit code to a@b..com"):
// signin-rules.js cleanEmail, the same rule letter for letter as the Worker's and the website's (coder/test/email-rule-1219.test.mjs
// runs the full table through all three): the account (main process) refuses a bad address before anything is sent; a good one goes
// out cleaned.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodefs from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const SI = require("../signin-rules.js");
const { makeAccount } = require("../account.js");

const BAD = ["a@b..com", ".a@b.com", "a.@b.com", "a@-b.com", "a@b-.com", "a@b.c0m", '"a"@b.com', "a\u0001@b.com", "a b@c.com", "a@b"];

test("ER-D1 the account refuses a broken address before anything is sent; a good one is sent trimmed and lower case", async () => {
  const calls = [];
  const fetchFn = async (url, init = {}) => { calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body || "null") }); return new Response(JSON.stringify({ ok: true, step: "code", type: "email", ticket: "T" }), { status: 200 }); };
  const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("S" + s), decryptString: (b) => b.toString().slice(1) };
  const a = makeAccount({ server: "https://gofarther.dev/", file: join(mkdtempSync(join(tmpdir(), "gf-er-")), "account.bin"), fs: nodefs, safeStorage: safe, fetchFn });
  for (const e of BAD) { assert.equal(SI.cleanEmail(e), "", JSON.stringify(e)); assert.deepEqual(await a.sendCode(e), { error: "Enter a valid email." }, JSON.stringify(e)); }
  assert.deepEqual(calls, []);
  assert.deepEqual(await a.sendCode("  Chris+Tag@Example.COM "), { ok: true, email: "chris+tag@example.com" });
  assert.deepEqual(await a.sendCode("ñame@dominio.es"), { ok: true, email: "ñame@dominio.es" });
  assert.deepEqual(calls.map((c) => c.body.email), ["chris+tag@example.com", "ñame@dominio.es"]);
});
