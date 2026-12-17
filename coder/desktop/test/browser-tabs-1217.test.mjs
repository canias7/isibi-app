// TABS IN THE BROWSER PANE (2026-12-17, the owner approved it; the reference app's desktop docs: "The Browser pane is a
// tabbed browser, so you can open documentation, issue trackers, or any other site next to your running app"). Each chat's
// pane has its own tabs, each its own web view (page, history, address); only the selected one is shown, the others stay
// loaded and parked; Coder's steps act on the tab they name. BT1-BT4 are plain (stand-in views); BT5 runs a real Electron
// (under xvfb-run where there is no display) with two tabs.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = fileURLToPath(new URL(".", import.meta.url));
const P = require("../browser-pane.js");
const GREY = [0x9c, 0xa3, 0xaf];

// A stand-in web view: its address is what was last loaded; events kept so the test can fire them.
function fakes() {
  const made = [], added = [], removed = [];
  let n = 0;
  class View {
    constructor() {
      const on = {};
      this.webContents = { id: ++n, url: "", title: "", closed: false, on: (e, f) => { (on[e] = on[e] || []).push(f); }, fire: (e, ...a) => (on[e] || []).forEach((f) => f(...a)), setWindowOpenHandler() {}, getURL() { return this.url; }, getTitle() { return this.title; }, isLoading: () => false, loadURL(u) { this.url = u; this.title = "T " + u; return Promise.resolve(); }, close() { this.closed = true; }, executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => ({ isEmpty: () => true }), navigationHistory: { canGoBack: () => false, canGoForward: () => false }, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } } };
      made.push(this);
    }
    setBounds(b) { this.bounds = b; } setVisible(v) { this.visible = v; }
  }
  const w = { contentView: { addChildView: (v) => added.push(v), removeChildView: (v) => removed.push(v) } };
  return { View, w, made, added, removed };
}
const PANE = { x: 700, y: 90, width: 500, height: 600 };

test("BT1 a chat's tabs: none until a page opens, ids 1 to 10 (the lowest free), the new tab selected, each its own page", async () => {
  const { View, w, made } = fakes();
  const told = [];
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send: (ch, m) => told.push([ch, m]), wait: async () => {} });
  const ask = (op, args = {}, lane = 0, chat = "c1") => pane.forAgent({ chat, folder: "/a", op, args, lane });
  assert.equal(P.TABS_MAX, 10);
  assert.deepEqual(await ask("tabs"), { tabs: [], sel: 0, max: 10 });
  pane.setBounds({ folder: "/a", chat: "c1", ...PANE });
  assert.equal(made.length, 0, "showing the pane opens no tab by itself (closing the last tab leaves it empty)");
  await ask("act", { action: "open", url: "https://one.test/" });
  assert.equal(made.length, 1, "Coder's first step opens tab 1");
  const t2 = await ask("newTab");
  assert.equal(t2.tabId, 2); assert.equal(t2.sel, 2);
  await ask("act", { action: "open", url: "https://two.test/" }, 1);
  const l = await ask("tabs");
  assert.deepEqual(l.tabs.map((t) => [t.id, t.url]), [[1, "https://one.test/"], [2, "https://two.test/"]]);
  assert.equal(l.sel, 2);
  assert.equal((await ask("describe", { ref: "" }, 0)).url, "https://one.test/");
  assert.equal((await ask("describe", { ref: "" }, 1)).url, "https://two.test/");
  // Only the selected tab sits where the pane is; the other is parked at the pane's size.
  assert.deepEqual(made[1].bounds, { x: 700, y: 90, width: 500, height: 600 });
  assert.deepEqual(made[0].bounds, { x: -499, y: -599, width: 500, height: 600 });
  // The page hears of the tabs with the selected one's address.
  const last = told.filter(([ch]) => ch === "desk:browser").at(-1)[1];
  assert.equal(last.chat, "c1"); assert.equal(last.url, "https://two.test/"); assert.equal(last.sel, 2); assert.equal(last.tabs.length, 2);
  // A tab that isn't there.
  await assert.rejects(ask("act", { action: "look" }, 4), /there is no tab 5 in the Browser pane/);
  // Another chat in the same folder: its own tabs.
  assert.deepEqual((await ask("tabs", {}, 0, "c2")).tabs, []);
});

test("BT2 the strip's steps: select shows that tab, close removes its view (the next one selected), the last closed leaves none", async () => {
  const { View, w, made, removed } = fakes();
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send: () => {}, wait: async () => {} });
  const ask = (op, args = {}, lane = 0) => pane.forAgent({ chat: "c1", folder: "/a", op, args, lane });
  pane.setBounds({ folder: "/a", chat: "c1", ...PANE });
  await ask("act", { action: "open", url: "https://one.test/" });
  await ask("newTab"); await ask("act", { action: "open", url: "https://two.test/" }, 1);
  await ask("newTab"); await ask("act", { action: "open", url: "https://three.test/" }, 2);
  let r = pane.tab({ folder: "/a", chat: "c1", action: "select", id: 1 });
  assert.equal(r.sel, 1); assert.equal(r.url, "https://one.test/");
  assert.deepEqual(made[0].bounds, { x: 700, y: 90, width: 500, height: 600 });
  assert.notDeepEqual(made[2].bounds, made[0].bounds);
  r = pane.tab({ folder: "/a", chat: "c1", action: "close", id: 1 });
  assert.deepEqual(r.tabs.map((t) => t.id), [2, 3]); assert.equal(r.sel, 2);
  assert.equal(made[0].webContents.closed, true); assert.deepEqual(removed, [made[0]]);
  // A new tab takes the lowest free id: 1 again, at the end of the strip, empty and selected; an empty tab is parked so the
  // page's "No page yet" shows.
  r = pane.tab({ folder: "/a", chat: "c1", action: "new" });
  assert.deepEqual(r.tabs.map((t) => t.id), [2, 3, 1]); assert.equal(r.sel, 1); assert.equal(r.url, "");
  assert.deepEqual(made[3].bounds, { x: -499, y: -599, width: 500, height: 600 });
  assert.throws(() => pane.tab({ folder: "/a", chat: "c1", action: "select", id: 9 }), /there is no tab 9/);
  for (const id of [2, 3, 1]) r = pane.tab({ folder: "/a", chat: "c1", action: "close", id });
  assert.deepEqual(r.tabs, []); assert.equal(r.sel, 0); assert.equal(r.url, "");
  assert.equal(await ask("running"), false);
  // The address bar with no tab opens one.
  r = await pane.nav({ folder: "/a", chat: "c1", action: "go", url: "https://again.test/" });
  assert.deepEqual(r.tabs.map((t) => [t.id, t.url]), [[1, "https://again.test/"]]);
});

test("BT3 at most 10 tabs in a chat: the 11th is refused with a clear error, from Coder and from the strip", async () => {
  const { View, w } = fakes();
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send: () => {}, wait: async () => {} });
  const ask = (op, args = {}, lane = 0) => pane.forAgent({ chat: "c1", folder: "/a", op, args, lane });
  for (let i = 0; i < 10; i++) await ask("newTab");
  assert.equal((await ask("tabs")).tabs.length, 10);
  await assert.rejects(ask("newTab"), /the Browser pane already has 10 tabs in this chat, the most it can have/);
  assert.throws(() => pane.tab({ folder: "/a", chat: "c1", action: "new" }), /already has 10 tabs/);
});

test("BT4 the wiring: main.js and preload pass the chat and the tab steps; Cmd/Ctrl+T and W in a tab's own page", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8"), pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), src = readFileSync(new URL("../browser-pane.js", import.meta.url), "utf8");
  assert.match(main, /ipcMain\.handle\("desk:paneTab", allowed\(\(o\) => \{ const f = String\(\(o && o\.folder\) \|\| ""\); if \(!fold\(\)\.isTrusted\(f\)\) throw/);
  assert.match(pre, /paneTab: \(o\) => ipcRenderer\.invoke\("desk:paneTab"/);
  for (const k of ["paneBounds", "paneNav", "paneFile", "panePick"]) assert.match(pre, new RegExp(k + ": \\(o\\) => ipcRenderer\\.invoke\\(\"desk:" + k + "\", \\{ folder: String\\(\\(o && o\\.folder\\) \\|\\| \"\"\\), chat: String"), k);
  assert.match(pre, /tabs: m\.tabs\.slice\(0, 10\)/);
  assert.match(src, /wc\.on\("before-input-event"/);
  assert.match(src, /if \(k === "t"\) \{ if \(s\.tabs\.size < TABS_MAX\) newTab\(s\); \} else closeTab\(s, id\);/);
});

// ── A REAL ELECTRON ─────────────────────────────────────────────────────────────────────────────────────────────────────
const electron = (() => {
  for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) {
    try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ }
  }
  return "";
})();
const hasXvfb = process.platform === "linux" && !process.env.DISPLAY ? spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0 : true;
const runnable = electron && hasXvfb && process.platform !== "win32";
const near = (c, want, d = 14) => c && c.every((v, i) => Math.abs(v - want[i]) <= d);

test("BT5 real Electron, two tabs: each keeps its page and history, switching shows the right one, grey boxes on the second tab, a hidden tab's picture is its own, closing", { skip: !runnable && "electron or a display is not available" }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "pane-tabs-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  try { rmSync(ud, { recursive: true, force: true }); } catch { /* the system clears it */ }
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  assert.deepEqual(o.empty.tabs, []); assert.equal(o.running0, false);
  assert.deepEqual(o.one.tabs.map((t) => t.id), [1]);
  assert.equal(o.made.tabId, 2);
  // 1. each tab keeps its own page and history
  assert.match(o.d1.url, /\/red2$/); assert.match(o.d2.url, /\/blue$/);
  assert.deepEqual(o.two.tabs.map((t) => t.title), ["Red two", "Blue page"]);
  assert.equal(o.viewCount, 2);
  assert.deepEqual(o.hist, { one: true, two: false }, "tab 1 can go back to its first page; tab 2 has only its own");
  // 2. switching shows the right one: the selected tab where the pane is, the other parked off the window
  assert.deepEqual(o.shownSel2.blue, { x: 0, y: 0, width: 800, height: 600 });
  assert.ok(o.shownSel2.red2.x < 0 && o.shownSel2.red2.y < 0, JSON.stringify(o.shownSel2));
  assert.deepEqual(o.shownSel1.red2, { x: 0, y: 0, width: 800, height: 600 });
  assert.ok(o.shownSel1.blue.x < 0 && o.shownSel1.blue.y < 0);
  assert.equal(o.selAfter, 1);
  // 3. grey boxes on a tab that isn't the first (a screenshot, a GIF frame and a zoom), and 4. a hidden tab's picture is its
  // own page: tab 2 (hidden) blue, tab 1 (shown) red, never the other's
  assert.ok(o.shot2, "a picture of the hidden tab"); assert.ok(near(o.shot2.pw, GREY), "password on tab 2: " + JSON.stringify(o.shot2));
  assert.ok(near(o.shot2.bg, [0, 0, 255]), "tab 2's own page: " + JSON.stringify(o.shot2.bg));
  assert.ok(near(o.shot1.bg, [204, 0, 0], 20) && near(o.shot1.at, [204, 0, 0], 20), "tab 1's picture has nothing of tab 2: " + JSON.stringify(o.shot1));
  assert.match(o.text2[1], /^Page: Blue page$/);
  assert.ok(near(o.gif2.pw, GREY) && near(o.gif2.bg, [0, 0, 255]), "GIF frame: " + JSON.stringify(o.gif2));
  assert.ok(near(o.zoom2, GREY), "zoom: " + JSON.stringify(o.zoom2));
  // 5. another chat: its own tabs
  assert.deepEqual(o.otherChat.tabs, []);
  // 6. closing
  assert.deepEqual(o.afterClose.tabs, [2]); assert.equal(o.afterClose.sel, 2); assert.match(o.afterClose.url, /\/blue$/);
  assert.equal(o.afterClose.views, 1, "the closed tab's view left the window");
  assert.deepEqual(o.afterClose.blue, { x: 0, y: 0, width: 800, height: 600 });
  assert.match(o.noTab3.error, /there is no tab 3/);
  // 7. the cap, 8. none left
  assert.match(o.capError, /already has 10 tabs/); assert.equal(o.capCount, 10);
  assert.deepEqual(o.allClosed.tabs.tabs, []); assert.equal(o.allClosed.running, false); assert.equal(o.allClosed.views, 0);
  assert.ok(o.events > 3); assert.equal(o.chatOnEvents, true);
});
