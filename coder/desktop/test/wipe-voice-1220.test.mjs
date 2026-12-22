// DELETE DATA ON THIS COMPUTER IN THE VOICE VIEW'S PROFILE (owner, 2026-12-20: app-wide things move out of Coder's Settings to
// the voice view). A soft-red floating tab "Delete data on this computer" (since 2026-12-20 the first in Delete ›'s column, after Sign out); its floating box
// has the same words as Coder's Settings had, "Type DELETE to confirm" and a red Delete that is on only with DELETE typed. The
// app is asked through voice:wipe (the voice window only), which is the same wipe as before (wipe.js: a note, then a restart;
// the next start deletes). Fakes and temp folders only: nothing real is deleted, no Worker, no paid call.
// WIPE_VOICE_SHOT=<dir> saves the screenshots (deviceScaleFactor 1).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const W = require("../wipe.js");
const SHOT = process.env.WIPE_VOICE_SHOT || "";
const TEXT = "This deletes Coder’s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice’s saved words and screen-control settings. Your project files and your account are not touched. This can’t be undone.";

// ── main.js: the IPC, run as written with fakes ──
/** main.js's fromVoice, voiceOnly and the voice:wipe handler, run with a fake Electron and the real wipe.js. */
function wipeHandler(userData) {
  const m = src("main.js");
  const line = (start) => { const i = m.indexOf(start); assert.ok(i >= 0, start); return m.slice(i, m.indexOf("\n", i)); };
  const a = m.indexOf("const wipeAsk = "), b = m.indexOf("\n", m.indexOf('ipcMain.handle("voice:wipe"'));
  assert.ok(a > 0 && b > a);
  const code = line("const fromVoice = ") + "\n" + line("const voiceOnly = ") + "\n" + m.slice(a, b);
  const handlers = {}, did = [];
  const voiceWin = { isDestroyed: () => false, webContents: { id: "voice" } };
  const app = { getPath: (k) => { assert.equal(k, "userData"); return userData; }, relaunch: () => did.push("relaunch"), quit: () => did.push("quit") };
  const env = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, voiceWin, W, app, setTimeout: (f) => f(), quitting: false };
  // eslint-disable-next-line no-new-func
  new Function("ipcMain", "voiceWin", "W", "app", "setTimeout", "let quitting = false;\n" + code)(env.ipcMain, voiceWin, W, app, env.setTimeout);
  return { run: handlers["voice:wipe"], voiceWin, did };
}

test("WV-1 voice:wipe is the voice window's only: any other sender is refused and nothing is marked", () => {
  const ud = mkdtempSync(join(tmpdir(), "wipe-voice-1220-"));
  try {
    const h = wipeHandler(ud);
    assert.equal(typeof h.run, "function");
    assert.throws(() => h.run({ sender: { id: "coder" } }, { confirm: "DELETE" }), /not allowed/);
    assert.throws(() => h.run({ sender: {} }, { confirm: "DELETE" }), /not allowed/);
    assert.equal(existsSync(join(ud, W.PENDING)), false);
    assert.deepEqual(h.did, []);
  } finally { rmSync(ud, { recursive: true, force: true }); }
});

test("WV-2 voice:wipe from the voice window: only DELETE; then the same wipe as before (wipe.js's note) and a restart", () => {
  const ud = mkdtempSync(join(tmpdir(), "wipe-voice-1220-"));
  try {
    const h = wipeHandler(ud);
    const e = { sender: h.voiceWin.webContents };
    for (const v of ["", "delete", "DELETE ", "DELET"]) assert.deepEqual(h.run(e, { confirm: v }), { ok: false, error: "Type DELETE to confirm." }, JSON.stringify(v));
    assert.deepEqual(h.run(e, {}), { ok: false, error: "Type DELETE to confirm." });
    assert.equal(existsSync(join(ud, W.PENDING)), false, "no note without the word");
    assert.deepEqual(h.did, []);
    assert.deepEqual(h.run(e, { confirm: "DELETE" }), { ok: true });
    assert.ok(existsSync(join(ud, W.PENDING)), "wipe.js's note, which the next start acts on");
    assert.deepEqual(h.did, ["relaunch", "quit"]);
  } finally { rmSync(ud, { recursive: true, force: true }); }
});

test("WV-3 the bridges: voice-preload has wipe (the word only); Coder's page preload has none; main.js has no wipe:run", () => {
  assert.match(src("voice-preload.js"), /wipe: \(confirm\) => ipcRenderer\.invoke\("voice:wipe", \{ confirm: String\(confirm \|\| ""\)\.slice\(0, 20\) \}\),/);
  assert.doesNotMatch(src("preload.js"), /"wipe:run"|wipe: \{/);
  assert.doesNotMatch(src("main.js"), /"wipe:run"/);
  assert.match(src("main.js"), /ipcMain\.handle\("voice:wipe", voiceOnly\(/);
  assert.ok(src("voice-panels.js").includes(JSON.stringify(TEXT).slice(1, -1).replace(/’/g, "\\u2019")), "the same words as Coder's Settings had");
});

// ── THE PANEL, IN THE REAL voice.html ──
const fakes = () => {
  const noop = () => {};
  window.__log = [];
  window.__fail = false;
  window.voiceApp = {
    state: async () => ({ tools: [{ name: "stop_screen_task" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => ({ mode: "limited", apps: [], blocked: [], platform: "darwin", access: true, screen: "granted" }), computerSave: async (o) => o, computerApps: async () => ({ apps: [] }), computerIcon: async () => ({ icon: "" }),
    screenHelper: async () => ({ model: "grok-4.7", effort: "medium", models: [] }), setScreenHelper: async (o) => o,
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }),
    twoFactor: async () => ({ on: false }),
    wipe: async (w) => { window.__log.push(["wipe", w]); return window.__fail ? { ok: false, error: "It couldn't be started. Try again." } : { ok: true }; },
    onAccount: () => noop,
    account: { signOut: async () => true, deleteAccount: async () => ({ ok: true }), sendCode: async () => ({}), resend: async () => ({}), back: async () => ({}), verify: async () => ({}), oauth: async () => ({}), cancel: async () => ({}), legal: noop, focus: noop },
  };
  window.WebSocket = class { send() {} close() {} };
};
async function open(b, size = { width: 1280, height: 800 }) {
  const p = await b.newPage({ viewport: size, deviceScaleFactor: 1 });
  await p.addInitScript(fakes);
  const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  p.errors = errors;
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(() => { localStorage.clear(); window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick: { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium"] }] }, target: { chat: "c1", title: "T" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed", account: { signedIn: true } }); });
  await p.waitForTimeout(150);
  await p.click("[data-rail=profile]");
  await p.waitForTimeout(150);
  return p;
}
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const goOff = (p) => p.locator("[data-pwipego]").isDisabled();
/** Delete › (owner, 2026-12-20: the two deletes grouped in its own column), then Delete data on this computer. */
const openWipe = async (p) => { await p.click("[data-delete]"); await p.click("[data-wipe]"); };
const shot = async (p, name) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await p.mouse.move(1, 1).catch(() => {}); await p.waitForTimeout(120); await p.screenshot({ path: join(SHOT, name) }); };

withPw("WV-4 the tab: 'Delete data on this computer' in soft red, the first tab of Delete ›'s column (after Sign out, 2026-12-20)", async (b) => {
  const p = await open(b);
  const names = await p.evaluate(() => [...document.querySelectorAll('.rp[data-panel="profile"] > .tab')].map((t) => t.innerText.replace(/\s+/g, " ").trim()));
  assert.deepEqual(names.slice(-2), ["Sign out", "Delete ›"]);
  await p.click("[data-delete]");
  const col = await p.evaluate(() => [...document.querySelectorAll('.rp[data-panel="delete"] > .tab')].map((t) => t.innerText.trim()));
  assert.deepEqual(col, ["Delete data on this computer", "Delete account"]);
  assert.equal(await p.locator("[data-wipe] .so").evaluate((e) => getComputedStyle(e).color), "rgba(255, 140, 140, 0.95)", "soft red, as Sign out");
  assert.equal(await p.locator("[data-wipe]").evaluate((e) => e.classList.contains("tab")), true);
  await shot(p, "1-profile-panel.png");
  assert.deepEqual(p.errors, []);
});

withPw("WV-5 the box: the same words, the field, Cancel and a red Delete enabled only on DELETE; Delete asks the app with the word", async (b) => {
  const p = await open(b);
  await openWipe(p);
  const box = p.locator('.rp[data-panel="wipe"]');
  assert.equal(await box.count(), 1);
  assert.equal(await box.locator(".dt").innerText(), "Delete all Go Farther data on this computer?");
  assert.equal(await box.locator(".dx").innerText(), TEXT);
  assert.equal(await box.locator("label").innerText(), "Type DELETE to confirm");
  assert.equal(await goOff(p), true, "empty: off");
  await shot(p, "2-confirm-box.png");
  for (const [typed, off] of [["delete", true], ["DELET", true], ["DELETE!", true], ["DELETE", false], ["", true]]) {
    await p.fill("[data-pwipe]", typed);
    assert.equal(await goOff(p), off, JSON.stringify(typed));
  }
  await p.fill("[data-pwipe]", "delete");
  await p.press("[data-pwipe]", "Enter");
  await p.click("[data-pwipego]", { force: true });
  assert.deepEqual(await p.evaluate(() => window.__log), [], "nothing asked without DELETE");
  await p.fill("[data-pwipe]", "DELETE");
  await p.mouse.move(900, 100);
  assert.equal(await p.locator("[data-pwipego]").evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(229, 72, 77)", "red");
  await shot(p, "3-confirm-typed.png");
  // Cancel closes it and forgets the typing.
  await p.click("[data-pwipeno]");
  assert.equal(await box.count(), 0);
  await openWipe(p);
  assert.equal(await p.locator("[data-pwipe]").inputValue(), "");
  // Delete: the app gets the word, and the box says the app restarts.
  await p.fill("[data-pwipe]", "DELETE");
  await p.click("[data-pwipego]");
  await p.waitForFunction(() => /restarting/.test(document.querySelector('#rail .rp[data-panel="wipe"] .dx').textContent));
  assert.deepEqual(await p.evaluate(() => window.__log), [["wipe", "DELETE"]]);
  assert.equal(await goOff(p), true, "not asked twice");
  assert.deepEqual(p.errors, []);
});

withPw("WV-6 a refusal stays in the box, said plainly, and can be tried again", async (b) => {
  const p = await open(b);
  await p.evaluate(() => { window.__fail = true; });
  await openWipe(p);
  await p.fill("[data-pwipe]", "DELETE");
  await p.press("[data-pwipe]", "Enter");
  await p.waitForTimeout(150);
  assert.match(await p.locator('.rp[data-panel="wipe"] .err').innerText(), /couldn't be started/);
  assert.equal(await goOff(p), false);
  assert.deepEqual(p.errors, []);
});

withPw("WV-7 the box never goes off-screen (fitPanel), in a short window too", async (b) => {
  for (const size of [{ width: 1280, height: 800 }, { width: 900, height: 520 }]) {
    const p = await open(b, size);
    await openWipe(p);
    await p.waitForTimeout(150);
    const r = await p.locator('.rp[data-panel="wipe"]').evaluate((e) => { const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right }; });
    assert.ok(r.top >= 8 - 0.5 && r.bottom <= size.height && r.left >= 0 && r.right <= size.width, JSON.stringify({ size, r }));
    await p.close();
  }
});
