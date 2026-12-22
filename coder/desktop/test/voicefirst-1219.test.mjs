// THE DESKTOP APP BECOMES VOICE FIRST, STAGE 1 (owner, 2026-12-19; docs/owner-notes.md "The desktop app becomes voice first"):
//   VF1-1  Coder's window: its default place and size (small, bottom right, above the voice view's controls), a saved one kept
//          on a screen, a bad one dropped.
//   VF1-2  The logo: where it shows, its glow per state (– green, ✕ red, none while open), Coder reopened where it was left.
//   VF1-3  A press that moves less than 4 px is a click; the logo kept inside the voice view.
//   VF1-4  The voice view's ✕ quits at once, and nothing hides itself instead (quitting first); Coder's ✕ stops Coder's work.
//   VF1-5  No voice key: no voice-key.js, no Double Shift, no Esc closing the voice, no key setting on the page or in the guide.
//   VF1-6  The voice while Coder is off: the tools that need Coder say so; open_coder opens it.
//   VF1-7  Updates belong to the voice view: the page gets no update bridge; the voice gets the status.
//   VF1-8  The overlay (playwright): the update icon only while there is an update, its panel per state and its action;
//          the ✕ quits; Coder's logo click and drag; the shading's hole; Esc doesn't close.
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const CW = require("../coder-window.js");
const VT = require("../voice-tools.js");
const V = require("../voice.js");

const SCREEN = [{ x: 0, y: 0, width: 1280, height: 800 }];

test("VF1-1 Coder's window: small at the bottom right by default; a saved place kept on its screen; a bad one dropped", () => {
  const d = CW.coderBounds({}, SCREEN);
  assert.deepEqual(d, { x: 1280 - 24 - 420, y: 800 - 300 - 400, width: 420, height: 400 }, "taller since 2026-12-20 (320 cut the message box off)");
  assert.ok(d.y + d.height <= 800 - 200, "above the voice view's 'Talking in' and the chat's pills");
  assert.deepEqual(CW.coderBounds({ x: 100, y: 50, width: 700, height: 500 }, SCREEN), { x: 100, y: 50, width: 700, height: 500 });
  assert.deepEqual(CW.coderBounds({ x: 1000, y: 600, width: 700, height: 500 }, SCREEN), { x: 580, y: 800 - 226 - 500, width: 700, height: 500 }, "kept wholly on the screen, and moved up clear of the voice view's bottom controls (coderpos-1220)");
  assert.deepEqual(CW.coderBounds({ x: 5000, y: 50, width: 700, height: 500 }, SCREEN), d, "on no screen: the default");
  assert.deepEqual(CW.coderBounds({ x: 10, y: 10, width: 100, height: 80 }, SCREEN), d, "smaller than the least: the default");
  // A second screen is used when the window was there.
  const two = [SCREEN[0], { x: 1280, y: 0, width: 1920, height: 1080 }];
  assert.deepEqual(CW.coderBounds({ x: 1400, y: 100, width: 600, height: 400 }, two), { x: 1400, y: 100, width: 600, height: 400 });
  const main = read("main.js");
  assert.match(main, /const stateFile = \(\) => path\.join\(app\.getPath\("userData"\), ONE \? "window\.json" : "coder-window\.json"\);/, "its place and size are kept");
  assert.match(main, /new BaseWindow\(\{ \.\.\.b, minWidth: CW\.MIN_W, minHeight: CW\.MIN_H, title: "Coder", backgroundColor: "#faf9f7", show: false, frame: false/);
  assert.match(main, /setWindowButtonVisibility\(false\)/, "no traffic lights on a Mac");
});

test("VF1-1b the bar is the app's, not the page's: its own file and view above the page; – □ ✕ and drag", () => {
  const html = read("coder-bar.html"), js = read("coder-bar.js"), pre = read("coder-bar-preload.js"), main = read("main.js");
  assert.match(html, /<div class="t">Coder<\/div>/);
  for (const [act, t] of [["min", "Minimize"], ["max", "Maximize"], ["close", "Close Coder"]]) assert.match(html, new RegExp('data-act="' + act + '"[^>]*title="' + t + '"'));
  assert.match(html, /\.bar\{[^}]*-webkit-app-region:drag/, "drag the bar to move the window");
  assert.match(html, /\.b\{-webkit-app-region:no-drag/);
  assert.match(js, /m\.title = on \? "Restore" : "Maximize"/);
  assert.match(pre, /if \(a === "min" \|\| a === "max" \|\| a === "close"\) ipcRenderer\.send\("coderbar:" \+ a\)/);
  assert.match(main, /bar\.webContents\.loadFile\(path\.join\(__dirname, "coder-bar\.html"\)\)/);
  assert.match(main, /w\.coderBar\.setBounds\(\{ x: 0, y: 0, width: cw, height: top \}\);\n  w\.pageBox\.setBounds\(\{ x: 0, y: top, width: cw, height: h \}\);/, "the page under the bar, not under it");
  assert.match(main, /win\.paneHost : null/, "the Browser pane's views share the page's box");
  for (const ch of ["min", "max", "close"]) assert.match(main, new RegExp('ipcMain\\.on\\("coderbar:' + ch + '", \\(e\\) => \\{ if \\(!?fromBar\\(e\\)'), ch);
  const pkg = JSON.parse(read("package.json"));
  for (const f of ["coder-window.js", "coder-bar.html", "coder-bar.js", "coder-bar-preload.js"]) assert.ok(pkg.build.files.includes(f), f);
});

test("VF1-2 the logo: none while open, green while hidden, red when off; at the window's corner; Coder reopens where it was left", () => {
  assert.equal(CW.next("open", "minimize"), "min");
  assert.equal(CW.next("min", "close"), "off", "a hidden Coder closed is off");
  assert.equal(CW.next("open", "close"), "off");
  assert.equal(CW.next("off", "minimize"), "off", "nothing to hide");
  assert.equal(CW.next("off", "open"), "open"); assert.equal(CW.next("min", "open"), "open");
  assert.deepEqual(CW.logoView("open"), { show: false, glow: "" });
  assert.deepEqual(CW.logoView("min"), { show: true, glow: "green" });
  assert.deepEqual(CW.logoView("off"), { show: true, glow: "red" });
  const w = { x: 836, y: 220, width: 420, height: 320 };
  const logo = CW.logoAt(w);
  assert.deepEqual(logo, { x: 836 + 420 - 48, y: 220 + 320 - 48 });
  assert.deepEqual(CW.windowAtLogo(logo, w, SCREEN), w, "not moved: the same place");
  assert.deepEqual(CW.windowAtLogo({ x: 876, y: 276 }, w, SCREEN), { x: 504, y: 4, width: 420, height: 320 }, "moved: its corner on the logo's");
  assert.deepEqual(CW.windowAtLogo({ x: 10, y: 10 }, w, SCREEN), { x: 0, y: 0, width: 420, height: 320 }, "kept on the screen");
  const html = read("voice.html");
  assert.match(html, /<path d="M30 34L14 50l16 16"\/><path d="M42 70l16-40"\/><path d="M66 70h20"\/>/, "the white Coder mark");
  assert.match(html, /\.clogo\{[^}]*border-radius:12px;background:#000/, "a plain black rounded square");
  assert.doesNotMatch(html.match(/\.clogo\{[^}]*\}/)[0], /border:1px|outline/, "no grey ring");
  assert.match(html, /\.clogo\.green\{box-shadow:[^}]*rgba\(74,222,128/);
  assert.match(html, /\.clogo\.red\{box-shadow:[^}]*rgba\(252,165,165/);
});

test("VF1-3 a press that moves less than 4 px is a click; the logo stays inside the voice view", () => {
  assert.equal(CW.isClick({ x: 10, y: 10 }, { x: 12, y: 12 }), true);
  assert.equal(CW.isClick({ x: 10, y: 10 }, { x: 14, y: 10 }), false);
  assert.deepEqual(CW.clampLogo({ x: -50, y: 2000 }, 1280, 800), { x: 4, y: 800 - 48 - 4 });
});

test("VF1-4 the voice view's ✕ quits (asked first while Coder works, 2026-12-22); nothing hides itself instead; Coder's ✕ stops Coder's work and keeps the app", () => {
  const main = read("main.js"), html = read("voice.html"), ov = read("voice-overlay.js"), pre = read("voice-preload.js");
  assert.match(html, /<button type="button" class="pill icon quit" id="quit" data-hit data-quit aria-label="Quit Go Farther">/);
  assert.match(ov, /if \(el\.closest\("\[data-quit\]"\)\) \{ if \(app && app\.quit\) app\.quit\(\); return; \}/, "no question");
  assert.match(pre, /quit: \(\) => ipcRenderer\.send\("voice:quit"\)/);
  assert.match(main, /ipcMain\.on\("voice:quit", \(e\) => \{ if \(fromVoice\(e\) && ONE && account\(\)\.signedIn\(\)\) \{ oneGo\("coder"\); return; \} if \(fromVoice\(e\)\) \{ quitting = true; app\.quit\(\); \} \}\);/);
  // Coder's window, closing while quitting: it just closes. Otherwise ✕ is coderClose.
  assert.match(main, /w\.on\("close", \(e\) => \{\n    coderSave\(\);\n    if \(quitting\) return;\n    e\.preventDefault\(\);\n    if \(ONE\) \{ oneClosed\(\); return; \}\n    coderCloseAsk\(\);/);
  // The voice view can't be closed but by quitting.
  assert.match(main, /voiceWin\.on\("close", \(e\) => \{ if \(!quitting\) e\.preventDefault\(\); \}\);/);
  const one = main.slice(main.indexOf("function oneClosed("), main.indexOf("\n}\n", main.indexOf("function oneClosed("))); // (the new layout's own, off here)
  assert.doesNotMatch(main.replace(one, ""), /hideOnClose\(|voiceKeeps/, "keep-running rules no longer hide a window instead of quitting");
  assert.match(main, /onQuitting\(\(e\) => \{\n  quitting = true;/, "the existing clean-up still runs");
  const close = main.slice(main.indexOf("function coderClose() {"), main.indexOf("function coderOpen("));
  for (const s of ["localRun.stopAll()", "deskTools.stopAll()", "paneTools.closeAll()", "w.destroy()"]) assert.ok(close.includes(s), s);
  assert.match(main, /for \(const v of \[page, bar\]\) \{ try \{ if \(!v\.webContents\.isDestroyed\(\)\) v\.webContents\.close\(\); \}/, "the page is really gone");
  // The voice view at start and on activation; the tray.
  assert.match(main, /createWindow\(\);\n[^\n]*\n  if \(!ONE \|\| !account\(\)\.signedIn\(\)\) voiceShow\(\);\n  trayUpdate\(\);/);
  // (2026-12-21: the Dock icon kept first, float.js keepDock.)
  assert.match(main, /app\.on\("activate", \(\) => \{ keepDock\(app\); if \(ONE\) \{ oneFront\(\); return; \} voiceShow\(\);/);
  assert.match(main, /\{ label: "Open Go Farther", click: \(\) => \(ONE \? oneFront\(\) : voiceShow\(\)\) \}, \{ label: "Open Coder", click: \(\) => showWin\(\) \}, \{ type: "separator" \}, \.\.\.quitItems\("Quit Go Farther"\)/);
  // The updater's restart still marks quitting first (0.1.76).
  assert.match(main, /onQuit: \(\) => \{ quitting = true; \}/);
});

test("VF1-5 no voice key: no file, no Double Shift, Esc doesn't close the voice, no key setting on the page or in the guide", () => {
  assert.equal(existsSync(join(here, "..", "voice-key.js")), false);
  const main = read("main.js"), ov = read("voice-overlay.js"), pre = read("preload.js"), vpre = read("voice-preload.js");
  assert.doesNotMatch(main, /voice-key|makeVoiceKey|voiceToggle|voiceApplyKey|"voice:close"|"voice:toggle"|"voice:askAccess"/);
  assert.doesNotMatch(pre, /"voice:askAccess"|"voice:toggle"/);
  assert.doesNotMatch(vpre, /close: |accessAnswer/);
  // (changed 2026-12-19, stage 3: Esc also forgets the panels' deeper boxes, Panels.closed.)
  assert.match(ov, /if \(e\.key === "Escape"\) \{ if \(S\.menu \|\| S\.pin \|\| S\.hov\) \{ S\.menu = ""; S\.pin = ""; S\.hov = ""; S\.sub = ""; Panels\.closed\(\); drawControls\(\); \} return; \}/, "Esc closes a menu only");
  assert.doesNotMatch(ov, /app\.close\(\)/);
  assert.deepEqual(Object.keys(V.DEFAULTS).sort(), ["alwaysConnected", "speed", "voice", "voiceModel", "volume"]);
  assert.equal(JSON.parse(read("package.json")).build.files.includes("voice-key.js"), false);
  const page = readFileSync(join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.doesNotMatch(page, /cdSetVmKey|cdSetVmOn|cdSetVmAccess|Double Shift \(tap Shift twice\)/);
  assert.match(page, /id="cdSetVmAlways"/, "Always connected stays");
  const docs = readFileSync(join(here, "..", "..", "public", "docs.html"), "utf8");
  assert.doesNotMatch(docs, /Tap Shift twice|tap Shift twice|your voice key/);
  assert.match(docs, /Voice mode is the app: it's there as soon as Go Farther opens, and stays up\./);
  assert.doesNotMatch(readFileSync(join(here, "..", "..", "README.md"), "utf8"), /Double Shift anywhere on the computer/);
});

test("VF1-6 the voice while Coder is off: what needs Coder says so; open_coder opens it", async () => {
  let off = true, opened = 0, asked = 0;
  const pageOps = [];
  const t = VT.makeVoiceTools({ page: async (op, a) => { asked++; pageOps.push([op, a]); return { ok: true }; }, target: () => "c1", coderOff: () => off, app: async (n) => (n === "open_coder" ? (opened++, { ok: true }) : null) });
  for (const n of ["list_chats", "send_to_chat", "read_chat2", "start_chat", "switch_chat", "change_settings"]) {
    const r = JSON.parse(await t.run(n, "{}"));
    assert.equal(r.error, "Coder is off. Ask the person if they want it opened.", n);
  }
  assert.equal(asked, 0, "nothing reaches a page that isn't there");
  assert.deepEqual(JSON.parse(await t.run("open_coder", "{}")), { ok: true });
  assert.equal(opened, 1);
  off = false;
  assert.deepEqual(JSON.parse(await t.run("list_chats", "{}")), { ok: true });
  // (2026-12-20: open_coder is also the old open_chat: Coder open and a chat picked, the page shows that chat.)
  assert.deepEqual(JSON.parse(await t.run("open_coder", "{}")), { ok: true });
  assert.deepEqual(pageOps.at(-1), ["open", { chat: "c1" }]);
  assert.equal(opened, 1, "the app's open is for Coder off or New chat");
  assert.match(JSON.parse(await t.run("open_chat", "{}")).error, /no tool named open_chat/);
  assert.equal(VT.CODER_OFF, CW.CODER_OFF);
  const def = VT.TOOL_DEFS.find((d) => d.name === "open_coder");
  assert.match(def.description, /only once the person said yes/);
  const main = read("main.js");
  assert.match(main, /if \(name === "open_coder"\) \{ const was = coderState; coderOpen\(\);/);
  assert.match(main, /coderOff: \(\) => coderState === "off",/);
  // (Stage 2, 2026-12-19: the voice's token no longer comes through Coder's page, so it talks while Coder is off too.)
  assert.doesNotMatch(main, /VOICE_CODER_OFF/);
  assert.match(main, /const t = await account\(\)\.call\("\/api\/coder\/voice\/session", \{ model: voiceSet\(\)\.get\(\)\.voiceModel \}\);/);
});

test("VF1-7 updates are Go Farther's: the page gets no update bridge (its item stays hidden); the voice view gets the status", () => {
  const pre = read("preload.js"), vpre = read("voice-preload.js"), main = read("main.js");
  assert.equal(pre.split("update: {").length, 2); { const b = /\.\.\.\(Array\.isArray\(process\.argv\) && process\.argv\.includes\("--gf-one-view"\) \? \{([^]*?)\n  \} : \{\}\),/.exec(pre); assert.ok(b && b[1].includes("\n    update: {"), "only in the new layout: inside its own block"); }
  assert.match(vpre, /updateInstall: \(\) => ipcRenderer\.invoke\("voice:updateInstall"\)/);
  assert.match(vpre, /onUpdate: on\("voice:update"\)/);
  assert.match(main, /coder: coderView\(\), update: updateStatus\(\), news: whatsNew\(\)\.pending\(\), account: account\(\)\.view\(\) \};/);
  // The page's item draws nothing with no bridge.
  const box = { hidden: false, innerHTML: "x", addEventListener() {} };
  const g = { document: { readyState: "complete", getElementById: () => null }, window: {} };
  new Function("window", "document", readFileSync(join(here, "..", "..", "public", "update-item.js"), "utf8"))(g.window, g.document);
  assert.equal(g.window.GfUpdate.mount(box, undefined), false);
  assert.equal(box.hidden, true);
});

// ── THE OVERLAY, IN A BROWSER ──
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const fakes = () => {
  const noop = () => {};
  window.__log = { quit: 0, open: [], logo: [], install: 0 };
  const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    quit: () => { window.__log.quit++; }, coderOpen: (p) => window.__log.open.push(p), coderLogo: (p) => window.__log.logo.push(p),
    updateInstall: async () => { window.__log.install++; return { state: "downloading", version: "0.1.99", percent: 0 }; },
    onCoder: (f) => { subs.coder = f; }, onUpdate: (f) => { subs.update = f; },
  };
  window.WebSocket = class { send() {} close() {} };
};
async function open(b, patch = {}) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate((patch) => window.VoiceOverlay.show({ pick: { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok", efforts: ["medium"] }] }, target: { chat: "", title: "" }, ...patch }), patch);
  return p;
}
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const railIds = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rc [data-rail]")].map((e) => e.dataset.rail));

withPw("VF1-8a the update icon only while there is an update; its panel per state; Download, then Restart to update", async (b) => {
  const p = await open(b);
  // (changed 2026-12-19, stage 3: Screen control is always in the menu, Profile at its end.)
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "settings", "profile"], "no update: no icon");
  for (const [st, words] of [["available", "Download"], ["downloading", "Downloading\u2026 45%"], ["ready", "Restart to update"]]) {
    await p.evaluate((st) => window.__emit("update", { state: st, version: "0.1.99", percent: 45, manual: false }), st);
    assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "update", "settings", "profile"], st);
    await p.hover("[data-rail=update]");
    await p.waitForTimeout(50);
    assert.equal(await p.locator(".rp[data-panel=update] .uh").innerText(), "Go Farther 0.1.99 is ready", st);
    assert.equal((await p.locator(".rp[data-panel=update] .ub").innerText()).trim(), words, st);
    await p.mouse.move(640, 300); await p.waitForTimeout(350);
    assert.equal(await p.locator(".rp[data-panel=update]").count(), 0, "leaving hides it");
  }
  // An unsigned Mac: from the website.
  await p.evaluate(() => window.__emit("update", { state: "available", version: "0.1.99", manual: true }));
  await p.click("[data-rail=update]");
  assert.equal((await p.locator(".rp[data-panel=update] .ub").innerText()).trim(), "Download from the website");
  await p.mouse.move(640, 300); await p.waitForTimeout(350);
  assert.equal(await p.locator(".rp[data-panel=update]").count(), 1, "a click keeps it");
  await p.click(".rp[data-panel=update] [data-upd]");
  await p.waitForTimeout(50);
  assert.equal(await p.evaluate(() => window.__log.install), 1);
  assert.equal((await p.locator(".rp[data-panel=update] .ub").innerText()).trim(), "Downloading\u2026 0%", "the answer shows at once");
  await p.evaluate(() => window.__emit("update", { state: "none" }));
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "settings", "profile"], "gone again");
  assert.equal(await p.locator(".rp[data-panel=update]").count(), 0);
});

withPw("VF1-8b the ✕ quits; Esc doesn't close the voice; the eye hides the ✕ and the logo too", async (b) => {
  const p = await open(b, { coder: { state: "min", glow: "green", logo: { x: 1208, y: 492 }, rect: null } });
  const q = await p.locator("#quit").boundingBox();
  assert.ok(q.x + q.width > 1240 && q.y < 40, "top right");
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => document.body.classList.contains("on")), true, "still up");
  await p.click("#quit");
  assert.equal(await p.evaluate(() => window.__log.quit), 1);
  await p.click("[data-rail=eye]");
  assert.equal(await p.locator("#quit").isVisible(), false);
  assert.equal(await p.locator("#clogo").isVisible(), false);
});

withPw("VF1-8c Coder's logo: hidden while open (a hole in the shading), green when hidden, red when off; a click opens Coder, a drag moves it", async (b) => {
  const p = await open(b, { coder: { state: "open", glow: "", logo: null, rect: { x: 836, y: 220, width: 420, height: 320 } } });
  assert.equal(await p.locator("#clogo").isVisible(), false);
  assert.equal(await p.evaluate(() => document.body.classList.contains("chole") && document.body.style.getPropertyValue("--cx")), "836px", "the shading leaves Coder's window alone");
  // Maximized over the top-right corner: the quitting ✕ moves below Coder's bar.
  await p.evaluate(() => window.__emit("coder", { state: "open", rect: { x: 0, y: 0, width: 1280, height: 800 } }));
  assert.equal(await p.evaluate(() => document.getElementById("quit").style.top), "44px");
  await p.evaluate(() => window.__emit("coder", { state: "min", glow: "green", logo: { x: 1208, y: 492 }, rect: null }));
  assert.equal(await p.locator("#clogo").isVisible(), true);
  assert.equal(await p.evaluate(() => document.body.classList.contains("chole")), false);
  assert.equal(await p.evaluate(() => document.getElementById("quit").style.top), "");
  assert.deepEqual(await p.evaluate(() => [document.getElementById("clogo").className, document.getElementById("clogo").style.left, document.getElementById("clogo").style.top]), ["clogo green", "1208px", "492px"]);
  // A press that barely moves is a click: Coder opens where the logo is.
  await p.mouse.move(1232, 516); await p.mouse.down(); await p.mouse.move(1234, 517); await p.mouse.up();
  assert.deepEqual(await p.evaluate(() => window.__log.open), [{ x: 1208, y: 492 }]);
  assert.deepEqual(await p.evaluate(() => window.__log.logo), []);
  // A drag moves it, kept inside, and doesn't open.
  await p.mouse.move(1232, 516); await p.mouse.down(); await p.mouse.move(600, 300, { steps: 8 }); await p.mouse.up();
  assert.deepEqual(await p.evaluate(() => window.__log.logo), [{ x: 576, y: 276 }]);
  assert.equal(await p.evaluate(() => window.__log.open.length), 1);
  await p.mouse.move(600, 300); await p.mouse.down(); await p.mouse.move(-400, 2000, { steps: 8 }); await p.mouse.up();
  assert.deepEqual(await p.evaluate(() => window.__log.logo[1]), { x: 4, y: 800 - 48 - 4 });
  await p.evaluate(() => window.__emit("coder", { state: "off", glow: "red", logo: { x: 100, y: 100 }, rect: null }));
  assert.equal(await p.evaluate(() => document.getElementById("clogo").className), "clogo red");
  assert.equal(await p.locator("#clogo").getAttribute("aria-label"), "Open Coder (it's off)");
});
