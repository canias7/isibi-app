// DELETE ACCOUNT IN THE DESKTOP APP (2026-12-19): only with DELETE typed. Done, the app signs out everywhere (account.js forgets the
// session file) and the sign-in card comes back saying the account was deleted. The page's side: coder/test/one-view-1222.test.mjs
// (O5). Fakes only: no Worker, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import * as nodefs from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const { makeAccount } = require("../account.js");

// ── account.js ──
const fakeSafe = () => ({ isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("SEALED:" + Buffer.from(s).toString("hex")), decryptString: (b) => { const t = Buffer.from(b).toString(); if (!t.startsWith("SEALED:")) throw new Error("not sealed"); return Buffer.from(t.slice(7), "hex").toString(); } });
function signedInAccount(answer) {
  const calls = [], changes = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, method: init.method, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    if (u.pathname === "/api/auth/signin") return new Response(JSON.stringify({ ok: true, ticket: "T1", type: "email" }));
    if (u.pathname === "/api/auth/verify") return new Response(JSON.stringify({ session: { access_token: "acc-1", refresh_token: "ref-1", expires_at: Date.now() + 3600_000, user: { id: "u1", email: "chris@example.com" } }, proof: "proof-1" }));
    if (u.pathname === "/api/coder/account/delete") { const [status, json] = answer(); return new Response(JSON.stringify(json), { status }); }
    return new Response("{}", { status: 404 });
  };
  const file = join(mkdtempSync(join(tmpdir(), "gf-del-")), "account.bin");
  const a = makeAccount({ server: "https://gofarther.dev", file, fs: nodefs, safeStorage: fakeSafe(), fetchFn, onChange: (k) => changes.push(k) });
  return { a, calls, changes, file };
}
async function signIn(t) { await t.a.sendCode("chris@example.com"); assert.deepEqual(await t.a.verify("482913"), { ok: true }); assert.ok(existsSync(t.file)); t.calls.length = 0; t.changes.length = 0; }

test("DA-1 account.js deleteAccount: asks the Worker with DELETE and the session; done, the session file is gone and the app is told 'deleted'", async () => {
  const t = signedInAccount(() => [200, { ok: true, removed: 42, signin: "blocked" }]);
  await signIn(t);
  assert.deepEqual(await t.a.deleteAccount("DELETE"), { ok: true });
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].path, "/api/coder/account/delete");
  assert.equal(t.calls[0].method, "POST");
  assert.deepEqual(t.calls[0].body, { confirm: "DELETE" });
  assert.equal(t.calls[0].headers.authorization, "Bearer acc-1");
  assert.equal(t.calls[0].headers["x-coder-proof"], "proof-1");
  assert.equal(t.a.signedIn(), false);
  assert.equal(existsSync(t.file), false, "the session file is cleared");
  assert.deepEqual(t.changes, ["deleted"]);
  assert.deepEqual(t.a.view(), { signedIn: false });
});

test("DA-2 account.js deleteAccount: nothing is asked without DELETE; a refusal keeps the person signed in with the Worker's words", async () => {
  const t = signedInAccount(() => [502, { error: "Some of your data could not be deleted. Try again in a minute." }]);
  await signIn(t);
  for (const w of ["", "delete", "DELETE ", undefined]) assert.deepEqual(await t.a.deleteAccount(w), { error: "Type DELETE to confirm." });
  assert.equal(t.calls.length, 0);
  assert.deepEqual(await t.a.deleteAccount("DELETE"), { error: "Some of your data could not be deleted. Try again in a minute." });
  assert.equal(t.a.signedIn(), true);
  assert.ok(existsSync(t.file));
  assert.deepEqual(t.changes, []);
  const out = signedInAccount(() => [200, { ok: true }]);
  assert.deepEqual(await out.a.deleteAccount("DELETE"), { error: "Sign in first.", signin: true });
});

test("DA-3 main.js: asked by the app's own page only; done, the work here stops and the card is told; nothing on the computer is deleted", () => {
  const main = src("main.js");
  assert.match(main, /ipcMain\.handle\("one:deleteAccount", oneOnly\(\(o\) => account\(\)\.deleteAccount\(String\(o\.confirm \|\| ""\)\.slice\(0, 20\)\)\)\);/);
  assert.match(main, /if \(kind === "deleted"\) \{ signinNote = "deleted"; coderSignedOut\(\); \}/);
  assert.match(main, /function coderSignedOut\(\) \{[\s\S]{0,120}coderStop\(\);/); // (the window stays, for its sign-in card)
  assert.doesNotMatch(main.slice(main.indexOf('if (kind === "deleted")'), main.indexOf('if (kind === "deleted")') + 300), /rmSync|unlink|rm\(/);
  assert.match(src("preload.js"), /deleteAccount: \(confirm\) => ipcRenderer\.invoke\("one:deleteAccount", \{ confirm: String\(confirm \|\| ""\) \}\),/);
});
