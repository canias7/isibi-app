// DELETE › IN THE VOICE VIEW'S PROFILE (owner, 2026-12-20: "put delete account and delete data under the same thing, the tab
// delete, and then those 2"). Profile's tabs are now: the head, Name, Photo, Plan, Two-factor, Sign out, Delete ›. Delete › is
// one soft-red tab; pointing at it (or a click, which keeps it) opens a small floating column beside it, like Voice › or App
// access ›, with two soft-red tabs: "Delete data on this computer" and "Delete account". Each opens its own confirm box beside
// the column, unchanged: the same words, "Type DELETE to confirm", Cancel, and a red Delete that is on only with DELETE typed.
// Everything fits on screen (fitPanel) at 1440x900 and 1280x720, with the menu where it starts and parked just left of Coder's
// window. Fakes only (window.voiceApp): nothing is deleted, no Worker, no paid call.
// DELETE_GROUP_SHOTS=<dir> saves the screenshots (deviceScaleFactor 1).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const CW = require("../coder-window.js");
const SHOTS = process.env.DELETE_GROUP_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const SOFT_RED = "rgba(255, 140, 140, 0.95)";

const fakes = () => {
  const noop = () => {};
  window.__log = []; window.__cb = null;
  window.voiceApp = {
    state: async () => ({ tools: [{ name: "stop_screen_task" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
    computerSettings: async () => ({ mode: "limited", apps: [], blocked: [], platform: "darwin", access: true, screen: "granted" }), computerSave: async (o) => o, computerApps: async () => ({ apps: [] }), computerIcon: async () => ({ icon: "" }),
    screenHelper: async () => ({ model: "grok-4.7", effort: "medium", models: [] }), setScreenHelper: async (o) => o,
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }),
    twoFactor: async () => ({ on: false }),
    onCoder: (f) => { window.__cb = f; }, coderOpen: noop, coderLogo: noop, coderEye: noop,
    wipe: async (w) => { window.__log.push(["wipe", w]); return { ok: true }; },
    account: { signOut: async () => true, deleteAccount: async (w) => { window.__log.push(["delete", w]); return { error: "(test: not deleted)" }; } },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "manual", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, w = 1440, h = 900, eye = null) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes);
  if (eye) await p.addInitScript((e) => localStorage.setItem("gf-voice-eye", JSON.stringify(e)), eye);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, history: [], target: { chat: "c1", title: "T" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed", account: { signedIn: true } }), PICK);
  await p.waitForTimeout(500); // (past the slide-in)
  return p;
}
const coderOpen = (p, c) => p.evaluate((c) => window.__cb({ state: "open", glow: "", logo: null, rect: c }), c);
const tabs = (p, panel) => p.evaluate((panel) => [...document.querySelectorAll('.rp[data-panel="' + panel + '"] > .tab, .rp[data-panel="' + panel + '"] > .head')].map((t) => t.innerText.replace(/\s+/g, " ").trim()), panel);
const panels = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => e.dataset.panel));
const boxes = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => { const r = e.getBoundingClientRect(); return { panel: e.dataset.panel, lv: Number(e.dataset.lv), x: r.left, y: r.top, r: r.right, b: r.bottom }; }));
const floorOf = (p) => p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)));
const away = async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width - 30, 30); await p.waitForTimeout(400); };
const hover = async (p, sel) => { await p.hover(sel); await p.waitForTimeout(250); };
const overlaps = (a, c) => a.x < c.x + c.width && c.x < a.r && a.y < c.y + c.height && c.y < a.b;
const shot = async (p, name, coder) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.evaluate(() => { document.documentElement.style.background = "#000"; });
  if (coder) await p.evaluate((c) => { const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;background:#f7f6f3;z-index:99;font:600 13px system-ui;color:#111;box-sizing:border-box;padding:8px 12px;border-radius:10px`; d.textContent = "Coder (stand-in for its window)"; document.body.appendChild(d); }, coder);
  await p.screenshot({ path: join(SHOTS, name) });
  if (coder) await p.evaluate(() => document.getElementById("standin").remove());
};
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

withPw("DG-1 Profile's tabs: the head, Name, Photo, Plan, Two-factor, Sign out, Delete › (one soft-red tab, the two deletes are not in Profile itself)", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=profile]"); await p.waitForTimeout(150);
  assert.deepEqual(await tabs(p, "profile"), ["C chris chris@example.com", "Name chris ›", "Photo ›", "Plan Free while testing", "Two-factor Off ›", "Sign out", "Delete ›"]);
  const del = p.locator('.rp[data-panel="profile"] > [data-delete]');
  assert.equal(await del.count(), 1);
  assert.equal(await del.evaluate((e) => e.classList.contains("tab") && e.getAttribute("aria-haspopup")), "true");
  assert.equal(await del.locator(".nm").evaluate((e) => getComputedStyle(e).color), SOFT_RED, "Delete in soft red, as Sign out");
  assert.equal(await del.locator(".gt").evaluate((e) => getComputedStyle(e).color), SOFT_RED, "its › too");
  assert.equal(await p.locator('.rp[data-panel="profile"] [data-wipe], .rp[data-panel="profile"] [data-delacct]').count(), 0);
  assert.deepEqual(await panels(p), ["profile"], "nothing open beside it yet");
  assert.deepEqual(p.errors, []);
});

withPw("DG-2 pointing at Delete › opens its column of two soft-red tabs beside it; a click keeps it; Esc closes everything", async (b) => {
  const p = await open(b);
  await hover(p, "[data-rail=profile]");
  await hover(p, "#rail [data-delete]");
  assert.deepEqual(await panels(p), ["profile", "delete"]);
  assert.deepEqual(await tabs(p, "delete"), ["Delete data on this computer", "Delete account"]);
  for (const sel of ['.rp[data-panel="delete"] [data-wipe] .nm', '.rp[data-panel="delete"] [data-delacct] .nm']) assert.equal(await p.locator(sel).evaluate((e) => getComputedStyle(e).color), SOFT_RED, sel);
  const col = await p.evaluate(() => { const e = document.querySelector('.rp[data-panel="delete"]'); return { ft: e.classList.contains("ft"), sub: e.classList.contains("sub"), lv: e.dataset.lv, role: e.getAttribute("role") }; });
  assert.deepEqual(col, { ft: true, sub: true, lv: "2", role: "menu" }, "a floating column like Voice › or App access ›");
  // Level with the Delete › tab, beside the Profile panel.
  const [pr, dl] = await boxes(p);
  const tab = await p.locator("#rail [data-delete]").boundingBox();
  assert.ok(dl.y <= tab.y + 1 && dl.b >= tab.y + tab.height - 1, "level with its tab (moved up only to stay above the bottom controls) " + JSON.stringify({ dl, tab, pr }));
  assert.ok(dl.x >= pr.r || dl.r <= pr.x, "beside the Profile panel, not over it");
  // The Delete › tab shows as the open one.
  assert.equal(await p.locator("#rail [data-delete]").evaluate((e) => e.classList.contains("on")), true);
  // Pointing at another Profile tab closes the column; back on Delete › opens it again.
  await hover(p, '#rail [data-sub="photo"]');
  assert.deepEqual(await panels(p), ["profile", "photo"]);
  await hover(p, "#rail [data-delete]");
  assert.deepEqual(await panels(p), ["profile", "delete"]);
  // Pointed at only, it closes when the mouse leaves; a click keeps it.
  await away(p);
  assert.deepEqual(await panels(p), []);
  await hover(p, "[data-rail=profile]");
  await p.click("#rail [data-delete]");
  await away(p);
  assert.deepEqual(await panels(p), ["profile", "delete"], "kept after a click");
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  assert.deepEqual(await panels(p), []);
  assert.deepEqual(p.errors, []);
});

withPw("DG-3 each tab opens its own confirm box beside the column, unchanged; Delete is on only with DELETE; Cancel closes the box and keeps the column", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=profile]"); await p.waitForTimeout(150);
  await p.click("#rail [data-delete]");
  const CASES = [
    { tab: "wipe", field: "[data-pwipe]", go: "[data-pwipego]", no: "[data-pwipeno]", title: "Delete all Go Farther data on this computer?", log: "wipe",
      text: "This deletes Coder’s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice’s saved words and screen-control settings. Your project files and your account are not touched. This can’t be undone." },
    { tab: "delacct", field: "[data-pdel]", go: "[data-pdelgo]", no: "[data-pdelno]", title: "Delete your account?", log: "delete",
      text: "This removes what your account has on Go Farther: settings, connectors, plugins, pages and chat records. Chats, memory and files on your computer aren’t touched. This can’t be undone." },
  ];
  for (const c of CASES) {
    // Pointing at the tab opens its box; only that one.
    await hover(p, `.rp[data-panel="delete"] [data-${c.tab}]`);
    assert.deepEqual(await panels(p), ["profile", "delete", c.tab], c.tab + " opens its own box");
    const box = p.locator(`.rp[data-panel="${c.tab}"]`);
    assert.equal(await box.getAttribute("data-lv"), "3");
    assert.equal(await box.getAttribute("role"), "dialog");
    assert.equal(await box.locator(".dt").innerText(), c.title);
    assert.equal(await box.locator(".dx").innerText(), c.text);
    assert.equal(await box.locator("label").innerText(), "Type DELETE to confirm");
    assert.deepEqual((await box.locator("button").allInnerTexts()).map((t) => t.trim()), ["Cancel", "Delete"]);
    assert.equal(await p.locator(`.rp[data-panel="delete"] [data-${c.tab}]`).evaluate((e) => e.classList.contains("on")), true, "its tab shows as open");
    const [, col, bx] = await boxes(p);
    assert.ok(bx.x >= col.r || bx.r <= col.x, c.tab + ": beside the column, not over it");
    // A click keeps it; Delete only with DELETE.
    await p.click(`.rp[data-panel="delete"] [data-${c.tab}]`);
    assert.equal(await p.locator(c.go).isDisabled(), true, "empty: off");
    for (const [typed, off] of [["delete", true], ["DELET", true], ["DELETE!", true], ["DELETE", false], [" DELETE ", false], ["", true]]) {
      await p.fill(c.field, typed);
      assert.equal(await p.locator(c.go).isDisabled(), off, c.tab + " " + JSON.stringify(typed));
    }
    await p.fill(c.field, "delete");
    await p.press(c.field, "Enter");
    await p.click(c.go, { force: true });
    assert.deepEqual(await p.evaluate(() => window.__log), [], "nothing asked without DELETE");
    assert.equal(await p.locator(c.go).evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(229, 72, 77, 0.35)");
    await p.fill(c.field, "DELETE");
    assert.equal(await p.locator(c.go).isDisabled(), false);
    await p.mouse.move(5, 5);
    assert.equal(await p.locator(c.go).evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(229, 72, 77)", "red");
    // Cancel: the box closes and forgets the typing; the Delete column stays.
    await p.click(c.no);
    assert.deepEqual(await panels(p), ["profile", "delete"], c.tab + ": Cancel keeps the column");
    await p.click(`.rp[data-panel="delete"] [data-${c.tab}]`);
    assert.equal(await p.locator(c.field).inputValue(), "");
    await p.click(c.no);
  }
  // Each Delete still asks the app with the word (the account's refused by the fake, so the test signs nothing out).
  await p.click('.rp[data-panel="delete"] [data-delacct]');
  await p.fill("[data-pdel]", "DELETE"); await p.click("[data-pdelgo]"); await p.waitForTimeout(150);
  assert.match(await p.locator('.rp[data-panel="delacct"] .err').innerText(), /not deleted/);
  await p.click("[data-pdelno]");
  await p.click('.rp[data-panel="delete"] [data-wipe]');
  await p.fill("[data-pwipe]", "DELETE"); await p.click("[data-pwipego]");
  await p.waitForFunction(() => /restarting/.test(document.querySelector('#rail .rp[data-panel="wipe"] .dx').textContent));
  assert.deepEqual(await p.evaluate(() => window.__log), [["delete", "DELETE"], ["wipe", "DELETE"]]);
  assert.deepEqual(p.errors, []);
});

for (const [w, h] of [[1440, 900], [1280, 720]]) {
  for (const parked of [false, true]) {
    const where = parked ? "the menu parked just left of Coder's window" : "the menu where it starts";
    withPw(`DG-4 ${w}x${h}, ${where}: Delete ›, its column and each box are on the screen, above the bottom controls and clear of Coder`, async (b) => {
      const c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
      const p = await open(b, w, h, parked ? { x: c.x - 64, y: c.y + 20 } : null);
      await coderOpen(p, c); await p.waitForTimeout(150);
      const floor = await floorOf(p);
      const rc = await p.locator("#rail .rc").boundingBox();
      assert.ok(!overlaps({ x: rc.x, y: rc.y, r: rc.x + rc.width, b: rc.y + rc.height }, c), "the menu clear of Coder");
      if (parked) assert.ok(rc.x + rc.width <= c.x && c.x - (rc.x + rc.width) < 40, "the menu is right beside Coder, on its left " + JSON.stringify({ rc, c }));
      for (const sub2 of ["", "wipe", "delacct"]) {
        await away(p);
        await hover(p, "[data-rail=profile]");
        await hover(p, "#rail [data-delete]");
        if (sub2) await hover(p, `.rp[data-panel="delete"] [data-${sub2}]`);
        const bs = await boxes(p);
        assert.deepEqual(bs.map((x) => x.panel), ["profile", "delete", ...(sub2 ? [sub2] : [])]);
        for (const x of bs) {
          const what = `${w}x${h} ${parked ? "parked" : "start"} ${sub2 || "column"} → ${x.panel} ${JSON.stringify(x)}`;
          assert.ok(x.x >= 0 && x.r <= w && x.y >= 0, what + ": inside the window");
          assert.ok(x.b <= floor - 11, what + ": above the bottom controls (" + floor + ")");
          assert.ok(!overlaps(x, c), what + ": clear of Coder's window " + JSON.stringify(c));
        }
        for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) assert.ok(!overlaps(bs[j], { x: bs[i].x, y: bs[i].y, width: bs[i].r - bs[i].x, height: bs[i].b - bs[i].y }), `${w}x${h} ${bs[j].panel} not over ${bs[i].panel}`);
        if (w === 1440 && parked) await shot(p, sub2 ? "delete-" + sub2 + "-box-1440x900.png" : "delete-column-1440x900.png", c);
      }
      assert.deepEqual(p.errors, []);
    });
  }
}

test("DG-5 the code: Delete › in Profile, the two deletes in its column (data-sub2), each box a level deeper; Cancel keeps the column", () => {
  const vp = src("voice-panels.js");
  assert.match(vp, /tab\('data-sub="delete" data-delete aria-haspopup="true"', '<span class="nm so">Delete<\/span><span class="v so">' \+ GT/);
  assert.match(vp, /tab\('data-sub2="wipe" data-wipe aria-haspopup="dialog"', '<span class="nm so">Delete data on this computer<\/span>', S\.sub2 === "wipe"\)/);
  assert.match(vp, /tab\('data-sub2="delacct" data-delacct aria-haspopup="dialog"', '<span class="nm so">Delete account<\/span>', S\.sub2 === "delacct"\)/);
  assert.doesNotMatch(vp, /data-sub="wipe"|data-sub="delacct"/, "no longer tabs of Profile itself");
  assert.match(vp, /S\.sub === "delete" && S\.sub2 === "delacct"[\s\S]{0,200}data-panel="delacct" data-lv="3"/);
  assert.match(vp, /S\.sub === "delete" && S\.sub2 === "wipe"[\s\S]{0,200}data-panel="wipe" data-lv="3"/);
  assert.match(vp, /P\.del = ""; P\.err = ""; S\.sub2 = ""; ctx\.redraw\(\);/);
  assert.match(vp, /P\.wipe = ""; P\.err = ""; S\.sub2 = ""; ctx\.redraw\(\);/);
  const css = src("voice-panels.css");
  assert.match(css, /\.rp\.ft \.tab \.v\.so \.gt\{color:rgba\(255,140,140,\.95\)\}/);
  assert.match(css, /\.rp\.fbox\.delbox\{width:264px;/);
  assert.match(css, /\.rp\.fbox\.wipebox\{width:264px\}/);
});
