// VOICE FIRST, STAGE 3 (owner, 2026-12-19; approved mock-ups mdl2, cc10/cc9, prof-23): every option in the voice view is an
// icon in the left menu whose panel opens beside it as little floating tabs (pointing shows it, a click keeps it, Esc closes; a
// tab with › opens its own column or box beside it the same way). The menu: the eye, Voice, Screen control, the update icon
// when there is one, then Profile. Screen control's panel: the switch, Model (Grok 4.7 → Low, Medium, High, Extra high), App
// access (None, Limited, Full: one on; Limited's apps and Full's never-these apps as one row of real icons, ✕ to remove, + to
// add), Permissions. Profile: the picture, name and email; Name, Photo, Plan, Sign out. Fakes only, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const src = (f) => readFileSync(join(here, "..", f), "utf8");

// (Each app's "real icon": a made-up picture as a data: URL, as the app's computerIcon gives.)
const ICON = (n) => "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><rect width="44" height="44" rx="10" fill="#36c"/><text x="22" y="28" font-size="16" text-anchor="middle" fill="#fff">' + n[0] + "</text></svg>").toString("base64");
const LIM = ["Google Chrome", "Figma", "Spotify", "Notion", "Discord", "Zoom", "Safari", "Slack"];
const NEV = ["1Password", "Bitwarden", "PayPal", "Coinbase", "Robinhood"];
const ALL = [{ name: "Calendar" }, { name: "Figma", running: true }, { name: "Preview" }, { name: "TextEdit", running: true }, { name: "Xcode" }, { name: "Zed" }];
const fakes = ([ICONS, LIM, NEV, ALL, platform]) => {
  const noop = () => {};
  window.__log = [];
  let cc = { mode: "limited", apps: LIM, blocked: NEV, platform, access: true, screen: "denied", supported: true };
  let helper = { model: "grok-4.7", effort: "medium", models: [{ id: "grok-4.7", name: "Grok 4.7", efforts: [{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }, { id: "xhigh", name: "Extra high" }] }] };
  let prof = { name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" };
  window.voiceApp = {
    state: async () => ({ tools: cc.mode === "none" ? [] : [{ name: "stop_screen_task" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => cc,
    computerSave: async (o) => { window.__log.push(["save", JSON.parse(JSON.stringify(o))]); cc = { ...cc, ...o }; return cc; },
    computerApps: async () => ({ apps: ALL }),
    computerIcon: async (n) => { window.__log.push(["icon", n]); return { name: n, icon: ICONS[n] || "" }; },
    computerAskAccess: async () => { window.__log.push(["askAccess"]); return cc; },
    computerPickApp: async () => { window.__log.push(["pick"]); return { name: "Blender" }; },
    computerOpenSettings: async (w) => { window.__log.push(["open", w]); return true; },
    screenHelper: async () => helper,
    setScreenHelper: async (o) => { window.__log.push(["helper", o]); helper = { ...helper, ...o }; return helper; },
    profile: async () => prof,
    profileSetName: async (n) => { window.__log.push(["name", n]); if (n.includes("!")) return { ok: false, error: "Not that name." }; prof = { ...prof, name: n }; return { ok: true, ...prof }; },
    profileSetPhoto: async (o) => { window.__log.push(["photo", o.type, o.data.length > 0]); prof = { ...prof, photo: "data:image/jpeg;base64,AAAA" }; return { ok: true, ...prof }; },
    profileRemovePhoto: async () => { window.__log.push(["rmphoto"]); prof = { ...prof, photo: "" }; return { ok: true, ...prof }; },
    account: { signOut: async () => { window.__log.push(["signout"]); return true; } },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, { platform = "darwin", patch = {} } = {}) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const icons = Object.fromEntries([...LIM, ...NEV, ...ALL.map((a) => a.name)].map((n) => [n, ICON(n)]));
  await p.addInitScript(fakes, [icons, LIM, NEV, ALL, platform]);
  const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  p.errors = errors;
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(([pick, patch]) => { localStorage.clear(); window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, target: { chat: "c1", title: "Tabs test" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1.5, volume: 80 }, mic: "allowed", ...patch }); }, [PICK, patch]);
  await p.waitForTimeout(150);
  return p;
}
const log = (p) => p.evaluate(() => window.__log);
const tabs = (p, panel) => p.evaluate((panel) => [...document.querySelectorAll('.rp[data-panel="' + panel + '"] > .tab, .rp[data-panel="' + panel + '"] > .head')].map((t) => t.innerText.replace(/\s+/g, " ").trim()), panel);
const panels = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => e.dataset.panel));
const away = async (p) => { await p.mouse.move(700, 120); await p.waitForTimeout(400); };
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

withPw("VP3-1 the menu: the eye, a line, Voice, Screen control, the update icon when there is one, a line, Profile (the picture, or the first letter on a light circle)", async (b) => {
  const p = await open(b);
  const items = () => p.evaluate(() => [...document.querySelectorAll("#rail .rc > *")].map((e) => (e.classList.contains("sep") ? "|" : e.dataset.rail)));
  assert.deepEqual(await items(), ["eye", "|", "voice", "screen", "|", "settings", "profile"]);
  await p.evaluate(() => { window.VoiceOverlay.S.update = { state: "available", version: "0.1.99" }; window.VoiceOverlay.show({}); });
  assert.deepEqual(await items(), ["eye", "|", "voice", "screen", "update", "|", "settings", "profile"]);
  assert.equal(await p.locator("[data-rail=profile]").getAttribute("aria-label"), "Profile");
  assert.equal((await p.locator("[data-rail=profile] .av").innerText()).trim(), "C", "the first letter");
  const bg = await p.locator("[data-rail=profile] .av").evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.equal(bg, "rgb(217, 212, 204)", "a light circle");
  // With a photo: the photo.
  await p.evaluate(async () => { window.voiceApp.profile = async () => ({ name: "chris", email: "c@x", photo: "data:image/png;base64,iVBORw0KGgo=", letter: "C" }); await window.VoiceOverlay.panels.loadProfile(); });
  assert.equal(await p.locator("[data-rail=profile] .av img").count(), 1);
  assert.deepEqual(p.errors, []);
});

withPw("VP3-2 Screen control's panel: four separate tabs (the switch, Model with its value, App access with the mode, Permissions ›); pointing shows it, leaving closes, a click keeps it, Esc closes", async (b) => {
  const p = await open(b);
  await p.hover("[data-rail=screen]");
  assert.deepEqual(await panels(p), ["screen"]);
  assert.deepEqual(await tabs(p, "screen"), ["Screen control", "Model Grok 4.7 · Medium ›", "App access Limited ›", "Permissions ›"]);
  // Separate pills, about 40 px tall and 220 wide, 8 px apart, dark; beside the menu.
  const boxes = await p.$$eval('.rp[data-panel="screen"] > .tab', (xs) => xs.map((x) => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return { y: r.y, h: r.height, w: r.width, rad: c.borderRadius, bg: c.backgroundColor }; }));
  for (const [i, x] of boxes.entries()) {
    assert.equal(x.h, 40); assert.ok(x.w >= 220, "at least 220 wide"); assert.equal(x.rad, "999px"); assert.equal(x.bg, "rgba(14, 14, 14, 0.9)");
    if (i) assert.equal(Math.round(x.y - boxes[i - 1].y - boxes[i - 1].h), 8, "8 px apart");
  }
  const rail = await p.locator("#rail .rc").boundingBox(), col = await p.locator('.rp[data-panel="screen"]').boundingBox();
  assert.ok(col.x >= rail.x + rail.width && col.x - (rail.x + rail.width) <= 12, "beside the menu");
  await away(p);
  assert.deepEqual(await panels(p), [], "leaving closes it");
  await p.click("[data-rail=screen]");
  await away(p);
  assert.deepEqual(await panels(p), ["screen"], "a click keeps it");
  await p.keyboard.press("Escape");
  assert.deepEqual(await panels(p), [], "Esc closes it");
  // The switch: the voice uses the screen (today's Screen control), green when on.
  await p.click("[data-rail=screen]");
  await p.click('.rp[data-panel="screen"] [data-screen]');
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), true);
  assert.equal(await p.locator('.rp[data-panel="screen"] [data-screen] .sw').getAttribute("aria-checked"), "true");
  assert.equal(await p.locator('.rp[data-panel="screen"] [data-screen] .sw').evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(126, 224, 138)", "green");
  assert.deepEqual(p.errors, []);
});

withPw("VP3-3 Model → Grok 4.7 ✓ → Low, Medium, High, Extra high with their one-line descriptions; a choice is saved and shows on the Model tab", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="model"]');
  assert.deepEqual(await panels(p), ["screen", "model"]);
  assert.match(await p.locator('.rp[data-panel="screen"] [data-sub="model"]').getAttribute("class"), /\bon\b/, "the open tab is white");
  assert.deepEqual(await tabs(p, "model"), ["Grok 4.7 ✓ ›"]);
  await p.hover('.rp [data-sub2="grok-4.7"]');
  assert.deepEqual(await panels(p), ["screen", "model", "effort"]);
  assert.deepEqual(await tabs(p, "effort"), ["Low Fastest, for simple steps", "Medium The default ✓", "High Thinks more, slower", "Extra high Thinks the most, slowest"]);
  // Each column beside the one before, level with its open tab.
  const m = await p.locator('.rp [data-sub="model"]').boundingBox(), g = await p.locator('.rp [data-sub2="grok-4.7"]').boundingBox(), e1 = await p.locator('.rp[data-panel="effort"] .tab').first().boundingBox();
  assert.ok(Math.abs(g.y - m.y) <= 1 && g.x > m.x + m.width, "Grok 4.7 level with Model");
  // (Level unless that would run over the bottom controls: then moved up to end 12px above them, 2026-12-20.)
  const eb = await p.locator('.rp[data-panel="effort"]').boundingBox(), fl = await p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect().top)));
  assert.ok((Math.abs(e1.y - g.y) <= 1 || Math.abs(eb.y + eb.height - (fl - 12)) <= 2) && eb.y + eb.height <= fl - 11 && e1.x > g.x + g.width, "the efforts level with Grok 4.7, or moved up to end above the controls");
  await p.click('.rp [data-heffort="xhigh"]');
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "helper"), [["helper", { model: "grok-4.7", effort: "xhigh" }]]);
  assert.match((await tabs(p, "screen"))[1], /Grok 4\.7 · Extra high/);
  assert.match((await tabs(p, "effort"))[3], /✓$/);
});

withPw("VP3-4 App access: None, Limited, Full as switches, exactly one on (Limited at first); the one clicked turns on and is saved at once; clicking the one on does nothing; None turns Screen control off", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="access"]');
  assert.deepEqual(await tabs(p, "access"), ["None", "Limited 8 apps ›", "Full ›"]);
  const on = () => p.$$eval('.rp[data-panel="access"] [data-ccmode]', (xs) => xs.filter((x) => x.getAttribute("aria-checked") === "true").map((x) => x.dataset.ccmode));
  assert.deepEqual(await on(), ["limited"]);
  await p.click('.rp [data-ccmode="limited"]');
  await p.waitForTimeout(100);
  assert.equal((await log(p)).filter((x) => x[0] === "save").length, 0, "the one on: nothing");
  await p.click('.rp [data-ccmode="full"]');
  await p.waitForTimeout(100);
  assert.deepEqual(await on(), ["full"], "only one on");
  assert.deepEqual((await log(p)).filter((x) => x[0] === "save"), [["save", { mode: "full" }]]);
  assert.match((await tabs(p, "screen"))[2], /App access Full/);
  // None: saved, the voice's tools read again (no screen tools), the Screen control switch off and dimmed.
  await p.evaluate(() => { window.VoiceOverlay.S.screen = true; });
  await p.click('.rp [data-ccmode="none"]');
  await p.waitForTimeout(150);
  assert.deepEqual(await on(), ["none"]);
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), false);
  assert.match(await p.locator('.rp[data-panel="screen"] [data-screen]').getAttribute("class"), /\bdis\b/);
  // Back to Limited from None on a Mac: the Mac's permissions asked (the Screen Recording one is off here).
  await p.click('.rp [data-ccmode="limited"]');
  await p.waitForTimeout(150);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "askAccess"), [["askAccess"]]);
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.tools.length), 1, "the screen tools back");
});

withPw("VP3-5 Limited's apps: one row of real icons; the mouse wheel scrolls it sideways; pointing at an icon shows its name and a plain ✕; ✕ removes and saves", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="access"]');
  await p.hover('.rp [data-sub2="limited"]');
  assert.deepEqual(await panels(p), ["screen", "access", "limited"]);
  assert.match(await p.locator('.rp[data-panel="limited"] .hd').innerText(), /^Limited: the apps it may use · 8$/);
  await p.waitForFunction(() => document.querySelectorAll('.rp[data-panel="limited"] .tile img').length === 8);
  const srcs = await p.$$eval('.rp[data-panel="limited"] .tile', (xs) => xs.map((x) => [x.dataset.tile, (x.querySelector("img") || {}).src || ""]));
  assert.deepEqual(srcs.map((x) => x[0]), ["Google Chrome", "Figma", "Spotify", "Notion", "Discord", "Zoom", "Safari", "Slack"]);
  for (const [, s] of srcs) assert.match(s, /^data:image\/svg\+xml;base64,/, "the real icon");
  const ys = await p.$$eval('.rp[data-panel="limited"] .tile', (xs) => [...new Set(xs.map((x) => Math.round(x.getBoundingClientRect().y)))]);
  assert.equal(ys.length, 1, "one row");
  // The wheel, up and down, scrolls it left and right.
  const strip = p.locator('.rp[data-panel="limited"] .strip');
  assert.equal(await strip.evaluate((e) => e.scrollLeft), 0);
  const sb = await strip.boundingBox();
  await p.mouse.move(sb.x + 100, sb.y + sb.height - 20);
  await p.mouse.wheel(0, 120);
  await p.waitForTimeout(100);
  assert.ok(await strip.evaluate((e) => e.scrollLeft) > 0, "scrolled sideways");
  assert.match(await strip.evaluate((e) => getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage), /linear-gradient/, "the edges fade");
  await strip.evaluate((e) => { e.scrollLeft = 0; });
  // Pointing at Figma: its name above, a plain ✕ at its corner (no circle).
  const t = p.locator('.rp[data-panel="limited"] [data-tile="Figma"]');
  assert.equal(await t.locator(".tip").isVisible(), false);
  await t.hover();
  assert.equal(await t.locator(".tip").isVisible(), true);
  assert.equal(await t.locator(".tip").innerText(), "Figma");
  const tip = await t.locator(".tip").boundingBox(), tb = await t.boundingBox();
  assert.ok(tip.y + tip.height <= tb.y, "above it");
  const rm = t.locator(".rm");
  assert.equal(await rm.isVisible(), true);
  assert.equal((await rm.innerText()).trim(), "\u2715");
  assert.equal(await rm.evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)", "no circle");
  await rm.click();
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "save"), [["save", { apps: LIM.filter((n) => n !== "Figma") }]]);
  assert.match(await p.locator('.rp[data-panel="limited"] .hd').innerText(), /· 7$/);
  assert.equal(await p.locator('.rp[data-panel="limited"] [data-tile="Figma"]').count(), 0);
  assert.match((await tabs(p, "access"))[1], /Limited 7 apps/);
  assert.deepEqual(p.errors, []);
});

withPw("VP3-6 + opens 'Add an app': the computer's apps, the open ones first; the search narrows them; + adds and saves; ✓ on one already there; 'Choose from the Applications folder…' adds the one picked", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="access"]');
  await p.hover('.rp [data-sub2="limited"]');
  await p.click('.rp[data-panel="limited"] [data-addapp]');
  await p.waitForSelector('.rp[data-panel="picker"] .ai');
  assert.deepEqual(await panels(p), ["screen", "access", "limited", "picker"]);
  assert.equal(await p.locator('.rp[data-panel="picker"] .hd').innerText(), "Add an app: the apps on this computer");
  const rows = () => p.$$eval('.rp[data-panel="picker"] .ai', (xs) => xs.map((x) => [x.dataset.addname, x.querySelector(".pl").textContent]));
  assert.deepEqual(await rows(), [["Figma", "\u2713"], ["TextEdit", "+"], ["Calendar", "+"], ["Preview", "+"], ["Xcode", "+"], ["Zed", "+"]], "open now first; Figma already allowed");
  assert.equal(await p.locator('.rp[data-panel="picker"] [data-addname="Figma"] .pl').evaluate((e) => getComputedStyle(e).color), "rgb(126, 224, 138)", "a green ✓");
  // The search, typed: the field keeps its focus.
  await p.click('.rp[data-panel="picker"] [data-appq]');
  await p.keyboard.type("x");
  assert.deepEqual(await rows(), [["TextEdit", "+"], ["Xcode", "+"]]);
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.hasAttribute("data-appq")), true);
  await p.click('.rp[data-panel="picker"] [data-addname="Xcode"]');
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "save").at(-1), ["save", { apps: [...LIM, "Xcode"] }]);
  assert.equal(await p.locator('.rp[data-panel="limited"] [data-tile="Xcode"]').count(), 1, "in the row");
  // Nothing found.
  await p.fill('.rp[data-panel="picker"] [data-appq]', "qqq");
  assert.match(await p.locator('.rp[data-panel="picker"] .plist').innerText(), /No app called that/);
  // The system's picker.
  assert.equal(await p.locator('.rp[data-panel="picker"] [data-pickapp]').innerText(), "Choose from the Applications folder\u2026");
  await p.click('.rp[data-panel="picker"] [data-pickapp]');
  await p.waitForTimeout(150);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "pick"), [["pick"]]);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "save").at(-1), ["save", { apps: [...LIM, "Xcode", "Blender"] }]);
  // + again closes the list.
  await p.click('.rp[data-panel="limited"] [data-addapp]');
  assert.deepEqual(await panels(p), ["screen", "access", "limited"]);
  assert.deepEqual(p.errors, []);
});

withPw("VP3-7 Full: 'Full: any app, but never these · N' with the never-these apps' icons, + at the top right, ✕ removes from that list", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="access"]');
  await p.hover('.rp [data-sub2="full"]');
  assert.deepEqual(await panels(p), ["screen", "access", "full"]);
  assert.equal(await p.locator('.rp[data-panel="full"] .hd').innerText(), "Full: any app, but never these \u00b7 5");
  assert.deepEqual(await p.$$eval('.rp[data-panel="full"] .tile', (xs) => xs.map((x) => x.dataset.tile)), NEV);
  const box = await p.locator('.rp[data-panel="full"]').boundingBox(), plus = await p.locator('.rp[data-panel="full"] [data-addapp]').boundingBox();
  assert.ok(plus.x + plus.width > box.x + box.width - 20 && plus.y < box.y + 20, "+ at the top right");
  await p.locator('.rp[data-panel="full"] [data-tile="PayPal"]').hover();
  await p.click('.rp[data-panel="full"] [data-rmapp="PayPal"]');
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "save"), [["save", { blocked: NEV.filter((n) => n !== "PayPal") }]]);
  // The + list marks the never-these ones with ✓.
  await p.click('.rp[data-panel="full"] [data-addapp]');
  await p.waitForSelector('.rp[data-panel="picker"] .ai');
  assert.equal(await p.locator('.rp[data-panel="picker"] [data-addname="Figma"] .pl').innerText(), "+");
});

withPw("VP3-8 Permissions: on a Mac Screen Recording, Accessibility and Microphone with their state and 'Open System Settings'; on Windows the microphone only; elsewhere no links", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=screen]");
  await p.hover('.rp [data-sub="perms"]');
  assert.deepEqual(await panels(p), ["screen", "perms"]);
  const rows = (q) => q.$$eval('.rp[data-panel="perms"] .pr', (xs) => xs.map((x) => [x.dataset.perm, x.querySelector(".nm").textContent, x.querySelector(".pv").textContent.trim(), (x.querySelector(".open") || {}).textContent || ""]));
  assert.deepEqual(await rows(p), [["screen", "Screen Recording", "Not allowed", "Open System Settings"], ["access", "Accessibility", "\u2713 Allowed", "Open System Settings"], ["mic", "Microphone", "\u2713 Allowed", "Open System Settings"]]);
  await p.click('.rp [data-openperm="screen"]');
  await p.waitForTimeout(50);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "open"), [["open", "screen"]]);
  // The microphone refused: said so.
  await p.evaluate(() => { window.VoiceOverlay.S.mic = "blocked"; window.VoiceOverlay.show({}); });
  assert.equal((await rows(p))[2][2], "Not allowed");
  const w = await open(b, { platform: "win32" });
  await w.click("[data-rail=screen]"); await w.hover('.rp [data-sub="perms"]');
  assert.deepEqual(await rows(w), [["mic", "Microphone", "\u2713 Allowed", "Open Settings"]]);
  const l = await open(b, { platform: "linux" });
  await l.click("[data-rail=screen]"); await l.hover('.rp [data-sub="perms"]');
  assert.deepEqual(await rows(l), [["mic", "Microphone", "\u2713 Allowed", ""]]);
});

withPw("VP3-9 Profile: the picture, name and email; Name › opens 'Your name' with Save (Enter too); Photo › Change and Remove; Plan; Sign out (soft red) signs the app out", async (b) => {
  const p = await open(b);
  await p.hover("[data-rail=profile]");
  assert.deepEqual(await panels(p), ["profile"]);
  assert.deepEqual(await tabs(p, "profile"), ["C chris chris@example.com", "Name chris ›", "Photo ›", "Plan Free while testing", "Two-factor ›", "Sign out", "Delete ›"], "(Two-factor between Plan and Sign out, 2026-12-19: twofactor-1219.test.mjs; Delete › with its two deletes, 2026-12-20: delete-group-1220.test.mjs)");
  assert.equal(await p.locator('.rp[data-panel="profile"] [data-signout] .so').evaluate((e) => getComputedStyle(e).color), "rgba(255, 140, 140, 0.95)", "soft red");
  assert.equal(await p.locator('.rp[data-panel="profile"]').innerText().then((t) => /GitHub/.test(t)), false, "no GitHub");
  await p.click('.rp [data-sub="name"]');
  assert.deepEqual(await panels(p), ["profile", "name"]);
  assert.match(await p.locator('.rp[data-panel="name"]').innerText(), /^Your name/);
  await p.fill("[data-pname]", "Chris A");
  await p.click("[data-psave]");
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "name"), [["name", "Chris A"]]);
  assert.deepEqual(await panels(p), ["profile"], "saved: the box closes");
  assert.deepEqual((await tabs(p, "profile")).slice(0, 2), ["C Chris A chris@example.com", "Name Chris A ›"]);
  // Enter saves; an error shows in the box.
  await p.click('.rp [data-sub="name"]');
  await p.fill("[data-pname]", "No!");
  await p.press("[data-pname]", "Enter");
  await p.waitForTimeout(100);
  assert.equal(await p.locator('.rp[data-panel="name"] .err').innerText(), "Not that name.");
  await p.fill("[data-pname]", "  ");
  await p.click("[data-psave]");
  assert.equal(await p.locator('.rp[data-panel="name"] .err').innerText(), "Type a name, 1 to 40 characters.");
  // Photo: Change photo (a file picked) and Remove photo.
  await p.hover('.rp [data-sub="photo"]');
  assert.deepEqual(await p.$$eval('.rp[data-panel="photo"] .it', (xs) => xs.map((x) => x.textContent)), ["Change photo"]);
  await p.setInputFiles('.rp[data-panel="photo"] [data-pfile]', { name: "me.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") });
  await p.waitForTimeout(150);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "photo"), [["photo", "image/png", true]]);
  assert.equal(await p.locator("[data-rail=profile] .av img").count(), 1, "the menu shows the photo");
  await p.hover('.rp [data-sub="photo"]');
  await p.click('.rp [data-prmphoto]');
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "rmphoto"), [["rmphoto"]]);
  assert.equal(await p.locator("[data-rail=profile] .av img").count(), 0);
  // Sign out: the app's (stage 2's account).
  await p.click('.rp [data-signout]');
  await p.waitForTimeout(100);
  assert.deepEqual((await log(p)).filter((x) => x[0] === "signout"), [["signout"]]);
  assert.deepEqual(await panels(p), []);
  assert.deepEqual(p.errors, []);
});

withPw("VP3-10 the Voice panel as floating tabs too: Voice, Speed, Volume as separate pills; their panels beside them keep working", async (b) => {
  const p = await open(b);
  await p.hover("[data-rail=voice]");
  const xs = await p.$$eval('.rp[data-panel="main"] > .tab', (xs) => xs.map((x) => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return { y: r.y, h: r.height, rad: c.borderRadius, bg: c.backgroundColor }; }));
  assert.equal(xs.length, 3);
  for (const [i, x] of xs.entries()) { assert.equal(x.h, 40); assert.equal(x.rad, "999px"); if (i) assert.equal(Math.round(x.y - xs[i - 1].y - xs[i - 1].h), 8); }
  assert.equal(await p.locator('.rp[data-panel="main"]').evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)", "no box around them");
  await p.hover('.rp [data-sub="voice"]');
  assert.ok(await p.locator('.rp[data-panel="voice"] .vl > .tab').count() > 3, "the voices as tabs");
  await p.click('.rp[data-panel="voice"] [data-voice="rex"]');
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.settings.voice), "rex");
  await p.hover('.rp [data-sub="volume"]');
  await p.evaluate(() => { const i = document.querySelector("[data-volume]"); i.value = "40"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await p.locator('.rp [data-sub="volume"] .v').innerText(), "40%");
});

withPw("VP3-11 near the right edge the columns and boxes open to the left; near the bottom they move up; all stay on the screen", async (b) => {
  const q = await open(b);
  await q.evaluate(() => { localStorage.setItem("gf-voice-eye", JSON.stringify({ x: 1220, y: 640 })); });
  await q.reload(); await q.waitForFunction(() => !!window.VoiceOverlay);
  await q.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, mic: "allowed" }), PICK);
  await q.click("[data-rail=screen]");
  await q.hover('.rp [data-sub="access"]'); await q.hover('.rp [data-sub2="limited"]');
  await q.click('.rp[data-panel="limited"] [data-addapp]');
  await q.waitForSelector('.rp[data-panel="picker"] .ai');
  const rail = await q.locator("#rail .rc").boundingBox();
  let prevX = rail.x;
  for (const id of ["screen", "access", "limited", "picker"]) {
    const r = await q.locator('.rp[data-panel="' + id + '"]').boundingBox();
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1280 && r.y + r.height <= 800, id + " on the screen: " + JSON.stringify(r));
    assert.ok(r.x + r.width <= prevX, id + " to the left of the one before");
    prevX = r.x;
  }
});

// ── THE APP'S SIDE ──
test("VP3-12 the app's wiring: the new asks are the voice overlay's only; the + list's system picker; the Mac's and Windows' settings panes; the files are packed", () => {
  const main = src("main.js"), pre = src("voice-preload.js"), pkg = JSON.parse(src("package.json"));
  for (const ch of ["voice:computerPickApp", "voice:computerOpenSettings", "voice:profile", "voice:profileSetName", "voice:profileSetPhoto", "voice:profileRemovePhoto"]) {
    assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", voiceOnly\\('), ch + " guarded");
    assert.match(pre, new RegExp('"' + ch + '"'), ch + " in the preload");
  }
  assert.match(main, /dialog\.showOpenDialog\(voiceWin, o\)/, "over the voice view");
  assert.match(main, /Privacy_ScreenCapture[\s\S]*Privacy_Accessibility[\s\S]*Privacy_Microphone/);
  assert.match(main, /ms-settings:privacy-microphone/);
  assert.match(main, /voicePage\.ask\("profileReload", \{\}\)/, "the page reads its profile again after a change");
  assert.doesNotMatch(pre, /"voice:signOut"/, "signing out is the account's (stage 2)");
  for (const f of ["voice-panels.js", "voice-panels.css", "voice-profile.js"]) assert.ok(pkg.build.files.includes(f), f + " packed");
  const html = src("voice.html");
  assert.match(html, /<link rel="stylesheet" href="voice-panels\.css">/);
  assert.match(html, /<script src="voice-panels\.js"><\/script>[\s\S]*<script src="voice-overlay\.js"><\/script>/);
});

test("VP3-13 'Choose from the Applications folder…': the picker's options and the app's name from the path picked", () => {
  const A = require("../computer-apps.js");
  const mac = A.pickAppOptions({ platform: "darwin" });
  assert.equal(mac.defaultPath, "/Applications"); assert.deepEqual(mac.filters, [{ name: "Apps", extensions: ["app"] }]); assert.deepEqual(mac.properties, ["openFile"]);
  const win = A.pickAppOptions({ platform: "win32", env: { ProgramData: "C:\\ProgramData" } });
  assert.equal(win.defaultPath, "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs"); assert.deepEqual(win.filters[0].extensions, ["lnk", "exe"]);
  assert.equal(A.appNameOfPath("/Applications/Figma.app", "darwin"), "Figma");
  assert.equal(A.appNameOfPath("/Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app/", "darwin"), "Adobe Photoshop 2025");
  assert.equal(A.appNameOfPath("C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Slack.lnk", "win32"), "Slack");
  assert.equal(A.appNameOfPath("C:\\Program Files\\Zed\\zed.exe", "win32"), "zed");
  assert.equal(A.appNameOfPath("/Users/a/notes.txt", "darwin"), "", "not an app");
  assert.equal(A.appNameOfPath("/usr/bin/x", "linux"), "");
});

test("VP3-14 the profile with the app's own sign-in: read (with the photo), the name changed and checked, the photo made small and sent, removed; signed out says so", async () => {
  const VP = require("../voice-profile.js");
  const calls = [];
  let store = { name: "Chris", photo: true, photoAt: 5 };
  const account = {
    signedIn: () => true, view: () => ({ signedIn: true, email: "chris@example.com", name: "chris g" }),
    accessToken: async () => "tok", pageSession: () => ({ proof: "pf" }), loadName: async () => store.name,
    call: async (path, body, o = {}) => { calls.push(["call", path, o.method || "POST", body]); if ((o.method || "POST") === "GET") return { ok: true, ...store }; if (body.name === "bad") return { error: "No." }; store.name = body.name; return { ok: true, name: body.name }; },
  };
  const fetchFn = async (u, o) => {
    calls.push(["fetch", u, o.method, o.headers.authorization, o.headers["x-coder-proof"], o.headers["content-type"] || "", o.body ? o.body.length : 0]);
    if (o.method === "GET") return { ok: true, headers: { get: () => "image/jpeg" }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    if (o.method === "POST") { store.photo = true; store.photoAt = 9; return { ok: true, json: async () => ({ ok: true, photoAt: 9 }) }; }
    store.photo = false; return { ok: true, json: async () => ({ ok: true }) };
  };
  // A fake nativeImage: a 400×300 picture; JPEG under 60 KB at quality 76.
  const ops = [];
  const img = { isEmpty: () => false, getSize: () => ({ width: 400, height: 300 }), crop: (r) => { ops.push(["crop", r]); return img; }, resize: (r) => { ops.push(["resize", r.width, r.height]); return img; }, toJPEG: (q) => { ops.push(["jpeg", q]); return Buffer.alloc(q > 76 ? 70 * 1024 : 30 * 1024); } };
  const nativeImage = { createFromBuffer: (b) => (b.length ? img : { isEmpty: () => true }) };
  const pr = VP.makeProfile({ account, server: "https://gofarther.dev", fetchFn, nativeImage });
  const g = await pr.get();
  assert.deepEqual(g, { name: "Chris", email: "chris@example.com", photo: "data:image/jpeg;base64,AQID", letter: "C", plan: "Free while testing" });
  assert.deepEqual(calls.find((c) => c[0] === "fetch"), ["fetch", "https://gofarther.dev/api/coder/profile/photo", "GET", "Bearer tok", "pf", "", 0]);
  // The photo is kept: not fetched again while photoAt is the same.
  calls.length = 0; await pr.get();
  assert.equal(calls.filter((c) => c[0] === "fetch").length, 0);
  // The name.
  assert.deepEqual(await pr.setName("a\nb"), { ok: false, error: "The name can't have line breaks or control characters." });
  assert.deepEqual(await pr.setName("x".repeat(41)), { ok: false, error: "The name can be 40 characters at most." });
  assert.deepEqual(await pr.setName("bad"), { ok: false, error: "No." });
  const n = await pr.setName("  Chris A ");
  assert.equal(n.ok, true); assert.equal(n.name, "Chris A");
  assert.deepEqual(calls.filter((c) => c[0] === "call" && c[2] === "POST").at(-1), ["call", "/api/coder/profile", "POST", { name: "Chris A" }]);
  // The photo: the middle square, 256×256, JPEG under 60 KB, sent as image/jpeg.
  assert.equal((await pr.setPhoto({ data: "AAAA", type: "image/gif" })).ok, false);
  assert.equal((await pr.setPhoto({ data: "not base64!", type: "image/png" })).ok, false);
  calls.length = 0;
  const ph = await pr.setPhoto({ data: Buffer.from("picture").toString("base64"), type: "image/png" });
  assert.equal(ph.ok, true, JSON.stringify(ph));
  assert.deepEqual(ops.slice(0, 4), [["crop", { x: 50, y: 0, width: 300, height: 300 }], ["resize", 256, 256], ["jpeg", 86], ["jpeg", 76]]);
  assert.deepEqual(calls.find((c) => c[0] === "fetch").slice(0, 7), ["fetch", "https://gofarther.dev/api/coder/profile/photo", "POST", "Bearer tok", "pf", "image/jpeg", 30 * 1024]);
  assert.match(ph.photo, /^data:image\/jpeg;base64,/);
  const rm = await pr.removePhoto();
  assert.equal(rm.ok, true); assert.equal(rm.photo, "");
  // Signed out.
  const out = VP.makeProfile({ account: { ...account, signedIn: () => false }, server: "x", fetchFn, nativeImage });
  assert.deepEqual(await out.get(), { error: "Sign in first.", signin: true });
  assert.equal(VP.shrink({ isEmpty: () => true }).error, "That picture couldn't be read. Try a JPEG or PNG.");
});

test("VP3-15 the panels' code: Esc closes every level; a redraw keeps a row's scroll and the field being typed in; the wheel is taken over an app row only", () => {
  const ov = src("voice-overlay.js"), vp = src("voice-panels.js");
  assert.match(ov, /const RAIL_PANELS = new Set\(\["voice", "screen", "update", "settings", "profile"\]\);/);
  assert.match(ov, /S\.sub = ""; Panels\.closed\(\); drawControls\(\); \} return; \}/);
  assert.match(ov, /for \(const el of \$\("rail"\)\.querySelectorAll\("\[data-keep\]"\)\) kept\[el\.dataset\.keep\] = \[el\.scrollLeft, el\.scrollTop\];/);
  assert.match(ov, /document\.addEventListener\("wheel", \(e\) => \{ Panels\.wheel\(e\); \}, \{ passive: false \}\);/);
  assert.match(vp, /const s = e\.target && e\.target\.closest && e\.target\.closest\("#rail \.strip"\);\n\s+if \(!s\) return false;/);
  assert.match(vp, /function closed\(\) \{ S\.sub2 = ""; S\.picker = false;/);
});
