// Every floating panel fits (owner-approved fix, 2026-12-20; found live at 1440x900 in the real app): Voice › opened a list of
// about 24 voices that ran down over the transcript and mic buttons and the wave, and Profile → Two-factor › opened its box
// level with its tab, so the six code boxes and Turn on were cut off at the bottom. Now every panel and box ends above the
// bottom controls (12px clear) and below the window's top, wherever the menu was dragged; the voice list is made shorter and
// scrolls (the thin dark scrollbar of the sign-in card, the wheel scrolls the list, the chosen voice in view); a box too tall
// even then scrolls inside itself. Fakes only (window.voiceApp), no paid call. VOICE_FIT_SHOTS=<dir> saves screenshots.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_FIT_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const QR = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><rect width="21" height="21" fill="#fff"/><rect x="1" y="1" width="7" height="7"/><rect x="13" y="1" width="7" height="7"/><rect x="1" y="13" width="7" height="7"/><rect x="10" y="10" width="3" height="3"/></svg>').toString("base64");
const fakes = ([QR]) => {
  const noop = () => {};
  const cc = { mode: "limited", apps: ["Figma", "Notion", "Slack"], blocked: ["1Password"], platform: "darwin", access: true, screen: "denied", supported: true };
  const helper = { model: "grok-4.7", effort: "medium", models: [{ id: "grok-4.7", name: "Grok 4.7", efforts: [{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }, { id: "xhigh", name: "Extra high" }] }] };
  window.voiceApp = {
    state: async () => ({ tools: [{ name: "stop_screen_task" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
    computerSettings: async () => cc, computerSave: async (o) => ({ ...cc, ...o }), computerApps: async () => ({ apps: [{ name: "Calendar" }, { name: "Xcode" }] }), computerIcon: async (n) => ({ name: n, icon: "" }),
    computerAskAccess: async () => cc, computerPickApp: async () => null, computerOpenSettings: async () => true,
    screenHelper: async () => helper, setScreenHelper: async (o) => ({ ...helper, ...o }),
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }),
    profileSetName: async () => ({ ok: true }), profileSetPhoto: async () => ({ ok: true }), profileRemovePhoto: async () => ({ ok: true }),
    twoFactor: async () => ({ on: false }),
    twoFactorEnroll: async () => ({ factorId: "f9", qr: QR, secret: "I2HD47TWU6Z0BN5VXBTABRL0XP3FM7LA" }),
    account: { signOut: async () => true },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, width, height) {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes, [QR]);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate((pick) => { localStorage.clear(); window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, target: { chat: "c1", title: "Fit test" }, settings: { voice: "rex", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed" }); }, PICK);
  await p.waitForTimeout(500); // (past the slide-in)
  return p;
}
/** The top of the bottom controls (the wave, the microphone and the Transcript). */
const floorOf = (p) => p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)));
const boxOf = (p, panel) => p.evaluate((panel) => { const e = document.querySelector('#rail .rp[data-panel="' + panel + '"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, panel);
const allBoxes = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => { const r = e.getBoundingClientRect(); return { panel: e.dataset.panel, x: r.left, y: r.top, b: r.bottom, r: r.right }; }));
const away = async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width - 30, 30); await p.waitForTimeout(400); };
async function openSub(p, icon, sub, sub2) {
  await away(p);
  await p.hover(`[data-rail=${icon}]`); await p.waitForTimeout(250);
  if (sub) { await p.hover(`#rail [data-sub="${sub}"]`); await p.waitForTimeout(250); }
  if (sub2) { await p.hover(`#rail [data-sub2="${sub2}"]`); await p.waitForTimeout(250); }
}
function inside(box, v, floor, what) {
  assert.ok(box, what + ": shown");
  assert.ok(box.y >= 0, what + ": not above the window's top (" + box.y + ")");
  assert.ok(box.b <= floor, what + ": ends above the bottom controls (" + Math.round(box.b) + " > " + Math.round(floor) + ")");
  assert.ok(box.x >= 0 && box.r <= v.width, what + ": inside the window sideways");
}
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const SIZES = [[1440, 900], [1280, 720], [1024, 640]];

withPw("VF1 the voice list and the two-factor box are fully inside the window and above the bottom controls at 1440x900, 1280x720 and 1024x640", async (b) => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [w, h] of SIZES) {
    const p = await open(b, w, h);
    const v = { width: w, height: h }, floor = await floorOf(p);
    assert.ok(floor > h / 2 && floor < h - 100, "the bottom controls are where they should be");
    await openSub(p, "voice", "voice");
    const vb = await boxOf(p, "voice");
    inside(vb, v, floor - 11, w + "x" + h + " voice list");
    if (SHOTS && w >= 1280) await p.screenshot({ path: join(SHOTS, "voice-list-" + w + "x" + h + ".png") });
    await openSub(p, "profile", "twofa");
    await p.waitForSelector('#rail .rp[data-panel="twofa"] .qr img');
    await p.waitForTimeout(150);
    const tb = await boxOf(p, "twofa");
    inside(tb, v, floor - 11, w + "x" + h + " two-factor box");
    // Its code boxes and Turn on are on the screen, not cut off.
    const parts = await p.evaluate(() => [...document.querySelectorAll('#rail .rp[data-panel="twofa"] .tcb, #rail .rp[data-panel="twofa"] [data-tfgo]')].map((e) => e.getBoundingClientRect().bottom));
    assert.equal(parts.length, 7);
    for (const y of parts) assert.ok(y <= floor, "a code box or Turn on above the controls");
    if (SHOTS && w >= 1280) await p.screenshot({ path: join(SHOTS, "two-factor-" + w + "x" + h + ".png") });
    assert.deepEqual(p.errors, []);
    await p.close();
  }
});

withPw("VF2 the voice list scrolls inside itself (the wheel too, not the page), the chosen voice in view; hovering keeps it open", async (b) => {
  const p = await open(b, 1280, 720);
  await openSub(p, "voice", "voice");
  const st = () => p.evaluate(() => { const l = document.querySelector('#rail [data-keep="vl"]'), on = l.querySelector(".is-on"); const lr = l.getBoundingClientRect(), or = on.getBoundingClientRect(); return { sh: l.scrollHeight, ch: l.clientHeight, top: l.scrollTop, onIn: or.top >= lr.top - 1 && or.bottom <= lr.bottom + 1, ov: getComputedStyle(l).overflowY, sw: getComputedStyle(l).scrollbarWidth, sc: getComputedStyle(l).scrollbarColor, ob: getComputedStyle(l).overscrollBehaviorY }; });
  let s = await st();
  assert.ok(s.sh > s.ch + 40, "more voices than fit: it scrolls");
  assert.equal(s.ov, "auto");
  assert.equal(s.sw, "thin", "the thin scrollbar");
  assert.match(s.sc, /rgba\(255, 255, 255, 0\.25\)/, "the sign-in card's dark scrollbar");
  assert.equal(s.ob, "contain", "the wheel never scrolls the page");
  assert.ok(s.onIn, "the chosen voice is in view");
  // The wheel over the list scrolls it; the panel stays open.
  await p.evaluate(() => { document.querySelector('#rail [data-keep="vl"]').scrollTop = 0; });
  const lb = await p.locator('#rail [data-keep="vl"]').boundingBox();
  await p.mouse.move(lb.x + lb.width / 2, lb.y + 20);
  await p.mouse.wheel(0, 200); await p.waitForTimeout(400);
  s = await st();
  assert.ok(s.top > 0, "the wheel scrolled the list");
  assert.equal(await p.evaluate(() => document.scrollingElement.scrollTop), 0, "not the page");
  assert.ok(await boxOf(p, "voice"), "still open after scrolling");
  // Pointing at another voice in the scrolled list keeps it open and where it was scrolled to.
  const top = s.top;
  await p.mouse.move(lb.x + lb.width / 2, lb.y + 60); await p.waitForTimeout(400);
  assert.ok(await boxOf(p, "voice"), "still open");
  assert.equal((await st()).top, top);
  // Opened again, the chosen voice (a late one) is scrolled into view.
  const last = await p.evaluate(() => [...document.querySelectorAll('#rail [data-keep="vl"] [data-voice]')].pop().dataset.voice);
  await p.evaluate((v) => { window.VoiceOverlay.S.settings.voice = v; }, last);
  await openSub(p, "voice", "voice");
  s = await st();
  assert.ok(s.onIn && s.top > 0, "a voice at the end is scrolled into view");
  assert.deepEqual(p.errors, []);
});

withPw("VF3 after dragging the menu to the bottom-left and the top-left, every panel and box is inside the window and above the bottom controls", async (b) => {
  const p = await open(b, 1280, 720);
  const v = { width: 1280, height: 720 }, floor = await floorOf(p);
  const OPEN = [["voice", "voice"], ["voice", "speed"], ["voice", "volume"], ["screen", "model"], ["screen", "effort"], ["screen", "access", "limited"], ["screen", "perms"], ["profile", "name"], ["profile", "photo"], ["profile", "twofa"], ["profile", "delete", "wipe"], ["profile", "delete", "delacct"]];
  for (const [where, to] of [["bottom-left", { x: 10, y: 715 }], ["top-left", { x: 10, y: 4 }]]) {
    await away(p);
    const eye = await p.locator("[data-rail=eye]").boundingBox();
    await p.mouse.move(eye.x + 20, eye.y + 20); await p.mouse.down();
    await p.mouse.move(eye.x + 60, eye.y + 60, { steps: 4 });
    await p.mouse.move(to.x + 20, to.y, { steps: 6 }); await p.mouse.up();
    await p.waitForTimeout(200);
    const rc = await p.locator("#rail .rc").boundingBox();
    assert.ok(where === "top-left" ? rc.y <= 10 : rc.y + rc.height >= 700, where + ": the menu was moved there");
    for (const [icon, sub, sub2] of OPEN) {
      await openSub(p, icon, sub, sub2);
      if (sub === "twofa") { await p.waitForSelector('#rail .rp[data-panel="twofa"] .qr img'); await p.waitForTimeout(150); }
      const bs = await allBoxes(p);
      assert.ok(bs.length >= (sub2 ? 3 : 2), where + " " + icon + "/" + sub + ": its panels are open (" + bs.map((x) => x.panel) + ")");
      for (const x of bs) inside({ ...x, w: x.r - x.x, h: x.b - x.y }, v, floor - 11, where + " " + icon + "/" + sub + " → " + x.panel);
    }
  }
  assert.deepEqual(p.errors, []);
});

withPw("VF4 a window too short for a box even after moving it up: the box scrolls inside itself, never off the screen", async (b) => {
  const p = await open(b, 900, 520);
  const floor = await floorOf(p);
  await openSub(p, "profile", "twofa");
  await p.waitForSelector('#rail .rp[data-panel="twofa"] .qr img'); await p.waitForTimeout(150);
  const tb = await boxOf(p, "twofa");
  inside(tb, { width: 900, height: 520 }, floor - 11, "short window two-factor box");
  const s = await p.evaluate(() => { const e = document.querySelector('#rail .rp[data-panel="twofa"]'); return { fit: e.classList.contains("fitscroll"), sh: e.scrollHeight, ch: e.clientHeight, ov: getComputedStyle(e).overflowY }; });
  assert.ok(s.fit && s.ov === "auto" && s.sh > s.ch, "it scrolls inside itself");
  assert.deepEqual(p.errors, []);
});

test("VF5 the rule lives in the shared fit function, for every panel", () => {
  const o = src("voice-overlay.js"), c = src("voice-panels.css");
  assert.match(o, /function fitFloor\(\)/);
  assert.match(o, /floor = fitFloor\(\)/);
  assert.match(o, /class="vl" data-keep="vl" data-fit/);
  assert.match(c, /\.rp\.fitscroll\{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin/);
  assert.doesNotMatch(c, /\.rp\.ft \.vl::-webkit-scrollbar\{display:none\}/);
});
