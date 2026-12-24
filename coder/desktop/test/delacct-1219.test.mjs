// DELETE ACCOUNT IN THE VOICE VIEW'S PROFILE (owner, 2026-12-19): a soft-red "Delete account" tab (since 2026-12-20 in Delete ›'s column, after Sign out); its box asks
// "Delete your account?", says what goes and that files on the computer aren't touched, and its red Delete works only with
// DELETE typed (Cancel beside it). Done, the app signs out everywhere (account.js forgets the session file), Coder's window goes
// and the sign-in card comes back saying "Your account was deleted." Fakes only: no Worker, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import * as nodefs from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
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

test("DA-3 main.js: account:delete for the voice view only; 'deleted' closes Coder's window and the card is told; the preload passes only the word", () => {
  const main = src("main.js");
  assert.match(main, /ipcMain\.handle\("account:delete", accountOnly\(\(o\) => account\(\)\.deleteAccount\(String\(o\.confirm \|\| ""\)\.slice\(0, 20\)\)\)\);/);
  assert.match(main, /if \(kind === "deleted"\) \{ signinNote = "deleted"; coderSignedOut\(\); toVoice\("voice:account", \{ \.\.\.account\(\)\.view\(\), deleted: true \}\); \}/);
  // (coderSignedOut ends Coder's window and its work: coderStop destroys the window. Nothing on the computer is deleted.)
  assert.match(main, /function coderSignedOut\(\) \{[\s\S]{0,120}coderStop\(\{ keep: ONE \}\);/); // (in the new layout the window stays, for its sign-in card)
  assert.doesNotMatch(main.slice(main.indexOf('if (kind === "deleted")'), main.indexOf('if (kind === "deleted")') + 300), /rmSync|unlink|rm\(/);
  const pre = src("voice-preload.js");
  assert.match(pre, /deleteAccount: \(confirm\) => ipcRenderer\.invoke\("account:delete", \{ confirm: String\(confirm \|\| ""\)\.slice\(0, 20\) \}\),/);
});

// ── THE PANEL AND THE CARD, IN THE REAL voice.html ──
const fakes = () => {
  const noop = () => {};
  window.__log = [];
  let acct = null;
  window.__fail = false;
  window.voiceApp = {
    state: async () => ({ tools: [{ name: "stop_screen_task" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => ({ mode: "limited", apps: [], blocked: [], platform: "darwin", access: true, screen: "granted" }), computerSave: async (o) => o, computerApps: async () => ({ apps: [] }), computerIcon: async () => ({ icon: "" }),
    screenHelper: async () => ({ model: "grok-4.7", effort: "medium", models: [] }), setScreenHelper: async (o) => o,
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }),
    onAccount: (fn) => { acct = fn; return noop; },
    account: {
      signOut: async () => true,
      deleteAccount: async (w) => {
        window.__log.push(["delete", w]);
        if (window.__fail) return { error: "Some of your data could not be deleted. Try again in a minute." };
        setTimeout(() => acct({ signedIn: false, deleted: true }), 20); // (as main.js tells the voice view)
        return { ok: true };
      },
      sendCode: async () => ({}), resend: async () => ({}), back: async () => ({}), verify: async () => ({}), oauth: async () => ({}), cancel: async () => ({}), legal: noop, focus: noop,
    },
  };
  window.WebSocket = class { send() {} close() {} };
};
async function open(b) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(fakes);
  const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  p.errors = errors;
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(() => { localStorage.clear(); window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick: { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium"] }] }, target: { chat: "c1", title: "T" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed", account: { signedIn: true } }); });
  await p.waitForTimeout(150);
  await p.click("[data-rail=profile]");
  await p.waitForTimeout(100);
  return p;
}
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const goOff = (p) => p.locator("[data-pdelgo]").isDisabled();
/** Delete › (owner, 2026-12-20: the two deletes grouped in its own column), then Delete account. */
const openDel = async (p) => { await p.click("[data-delete]"); await p.click("[data-delacct]"); };

withPw("DA-4 the tab: 'Delete account' in soft red, the second tab of Delete ›'s column (Delete › after Sign out, 2026-12-20)", async (b) => {
  const p = await open(b);
  const names = await p.evaluate(() => [...document.querySelectorAll('.rp[data-panel="profile"] > .tab')].map((t) => t.innerText.replace(/\s+/g, " ").trim()));
  assert.deepEqual(names.slice(-2), ["Sign out", "Delete ›"]);
  assert.equal(await p.locator("[data-delacct]").count(), 0, "not in Profile itself any more");
  await p.click("[data-delete]");
  const col = await p.evaluate(() => [...document.querySelectorAll('.rp[data-panel="delete"] > .tab')].map((t) => t.innerText.trim()));
  assert.deepEqual(col, ["Delete data on this computer", "Delete account"]); // (wipe-voice-1220.test.mjs, delete-group-1220.test.mjs)
  assert.equal(await p.locator("[data-delacct] .so").evaluate((e) => getComputedStyle(e).color), "rgba(255, 140, 140, 0.95)", "soft red, as Sign out");
  assert.equal(await p.locator("[data-delacct]").evaluate((e) => e.classList.contains("tab")), true);
  assert.deepEqual(p.errors, []);
});

withPw("DA-5 the box: its words, the field, Cancel and a red Delete enabled only when the field says DELETE", async (b) => {
  const p = await open(b);
  await openDel(p);
  const box = p.locator('.rp[data-panel="delacct"]');
  assert.equal(await box.count(), 1);
  const text = (await box.innerText()).replace(/\s+/g, " ");
  assert.match(text, /^Delete your account\? This removes what your account has on Go Farther: settings, connectors, plugins, pages and chat records\. Chats, memory and files on your computer aren’t touched\. This can’t be undone\. Type DELETE to confirm/);
  assert.equal(await goOff(p), true, "empty: off");
  for (const [typed, off] of [["delete", true], ["DELET", true], ["DELETE!", true], ["DELETE", false], [" DELETE ", false], ["", true]]) {
    await p.fill("[data-pdel]", typed);
    assert.equal(await goOff(p), off, JSON.stringify(typed));
  }
  // Enter or a click with the button off asks nothing.
  await p.fill("[data-pdel]", "delete");
  await p.press("[data-pdel]", "Enter");
  await p.click("[data-pdelgo]", { force: true });
  assert.deepEqual(await p.evaluate(() => window.__log), []);
  assert.equal(await p.locator("[data-pdelgo]").evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(229, 72, 77, 0.35)");
  await p.fill("[data-pdel]", "DELETE");
  await p.mouse.move(900, 100);
  assert.equal(await p.locator("[data-pdelgo]").evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(229, 72, 77)", "red");
  // Cancel closes the box and forgets the typing.
  await p.click("[data-pdelno]");
  assert.equal(await box.count(), 0);
  await openDel(p);
  assert.equal(await p.locator("[data-pdel]").inputValue(), "");
  assert.deepEqual(p.errors, []);
});

withPw("DA-6 after success the app signs out: the panel closes and the sign-in card comes back with 'Your account was deleted.'", async (b) => {
  const p = await open(b);
  await openDel(p);
  await p.fill("[data-pdel]", "DELETE");
  await p.click("[data-pdelgo]");
  await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(() => window.__log), [["delete", "DELETE"]]);
  assert.equal(await p.locator("#rail .rp[data-lv]").count(), 0, "the panel is closed");
  assert.equal(await p.evaluate(() => document.body.classList.contains("signin")), true);
  const card = p.locator("#sicard");
  assert.equal(await card.isVisible(), true);
  assert.match(await card.innerText(), /Welcome to Go Farther/);
  assert.equal((await card.locator(".gone").innerText()).trim(), "Your account was deleted.");
  // (Signed in again later, the line is gone.)
  await p.evaluate(() => { window.VoiceCard.hide(); window.VoiceCard.show(); });
  assert.equal(await card.locator(".gone").count(), 0);
  assert.deepEqual(p.errors, []);
});

withPw("DA-7 a refusal stays in the box, said plainly, and the person stays signed in", async (b) => {
  const p = await open(b);
  await p.evaluate(() => { window.__fail = true; });
  await openDel(p);
  await p.fill("[data-pdel]", "DELETE");
  await p.press("[data-pdel]", "Enter");
  await p.waitForTimeout(150);
  assert.match(await p.locator('.rp[data-panel="delacct"] .err').innerText(), /could not be deleted/);
  assert.equal(await p.evaluate(() => document.body.classList.contains("signin")), false);
  assert.equal(await goOff(p), false, "it can be tried again");
});
