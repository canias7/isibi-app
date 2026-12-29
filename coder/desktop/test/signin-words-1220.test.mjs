// SIGN-IN'S PLAIN WORDS IN THE DESKTOP APP (2026-12-20, found live against the test copy): a wrong email code: the account (main
// process) hands the card plain words, even when an older Worker passed on "Token has expired or is invalid"; the Worker's own words
// come through as they are. And the page has the keyboard when the window opens. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodefs from "node:fs";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const SI = require("../signin-rules.js");
const { makeAccount } = require("../account.js");
const WRONG = "That code isn't right. Check it, or send a new one.";

const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("S" + s), decryptString: (b) => b.toString().slice(1) };
/** The real account, with a Worker that answers the code step with `verify` ([status, body]). */
function account(verify) {
  const fetchFn = async (url) => {
    const p = new URL(url).pathname;
    if (p === "/api/auth/signin") return new Response(JSON.stringify({ ok: true, step: "code", type: "email", ticket: "T" }), { status: 200 });
    const [status, body] = typeof verify === "function" ? verify() : verify;
    return new Response(JSON.stringify(body), { status });
  };
  return makeAccount({ server: "https://gofarther.dev/", file: join(mkdtempSync(join(tmpdir(), "gf-sw-")), "account.bin"), fs: nodefs, safeStorage: safe, fetchFn });
}

test("SW-D1 the account: Supabase's words from an older Worker become plain; the Worker's own words as they are", async () => {
  for (const [body, want] of [
    [{ error: "Token has expired or is invalid" }, WRONG],
    [{ error: WRONG }, WRONG],
    [{ error: "For security purposes, you can only request this after 30 seconds." }, "Wait 30 seconds, then send a new code."],
    [{ error: "Email not confirmed" }, "This email isn't confirmed yet. Send a new code and enter it."],
    [{ error: "Too many tries with the code. Wait 2 minutes, then start again.", restart: true }, "Too many tries with the code. Wait 2 minutes, then start again."],
    [{}, "Something went wrong. Try again."],
  ]) {
    const a = account([401, body]);
    assert.deepEqual(await a.sendCode("chris@example.com"), { ok: true, email: "chris@example.com" });
    const r = await a.verify("111111");
    assert.equal(r.error, want, JSON.stringify(body));
  }
  assert.equal(SI.plainSigninError("Token has expired or is invalid"), WRONG);
});

test("CB-3 the window: the page has the keyboard when it opens", () => {
  assert.match(readFileSync(new URL("../main.js", import.meta.url), "utf8"), /if \(!runHidden\) \{ w\.show\(\); winMax\(w\); try \{ page\.webContents\.focus\(\); \} catch \{ \/\* gone \*\/ \} \} \};/);
});
