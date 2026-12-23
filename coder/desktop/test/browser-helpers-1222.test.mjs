// A HELPER'S OWN BROWSER TABS, CLOSING A TAB, AND CODER'S DEV SERVERS (2026-12-22, docs/tool-by-tool.md O-BR3 and O-BR4), the parts that need
// no real browser: HT1 to HT3 a helper's tabs, HT4 which tabs Coder may close, HT5 which servers it may stop and what their logs hold. The
// rest runs in a real Electron: browser-ai-live.mjs (suite browser-dry).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const require = createRequire(import.meta.url);
const P = require("../browser-pane.js"), D = require("../desk.js");

function pane(more = {}) {
  const told = [], focus = [], made = [];
  let n = 0;
  class View {
    constructor() {
      const id = ++n;
      this.webContents = Object.assign(new EventEmitter(), { id, url: "", closed: false, setWindowOpenHandler(f) { this.open = f; }, getURL() { return this.url; }, getTitle() { return "T " + this.url; }, isLoading: () => false, loadURL(u) { this.url = u; return Promise.resolve(); }, close() { this.closed = true; }, focus: () => focus.push(id), executeJavaScript: async () => "- button \"Go\" [ref=e1]", capturePage: async () => ({ isEmpty: () => true }), session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } }, navigationHistory: { canGoBack: () => false, canGoForward: () => false },
        debugger: Object.assign(new EventEmitter(), { isAttached: () => true, attach() {}, sendCommand: async () => ({}) }) });
      made.push(this);
    }
    setBounds(b) { this.b = b; } getBounds() { return this.b; } setVisible(v) { this.v = v; }
  }
  const w = { contentView: { addChildView() {}, removeChildView() {} } };
  const p = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send: (ch, m) => told.push([ch, m]), wait: async () => {}, ...more });
  p.setBounds({ folder: "/a", chat: "c", x: 700, y: 90, width: 500, height: 600 });
  return { p, told, focus, made, ask: (op, args = {}, lane = 0, helper = "") => p.forAgent({ chat: "c", folder: "/a", op, args, lane, ...(helper ? { helper } : {}) }) };
}
const open = (x, url, lane = 0, helper = "") => x.ask("act", { action: "open", url }, lane, helper);
const urls = async (x, helper) => (await x.ask("tabs", {}, 0, helper)).tabs.map((t) => t.url);

test("HT1 each helper has tabs of its own: none sees, uses or closes the chat's or another's; the page hears nothing of them", async () => {
  const x = pane();
  await open(x, "https://chat.test/");
  const before = x.told.length;
  await Promise.all([open(x, "https://one.test/", 0, "h1"), open(x, "https://two.test/", 0, "h2")]);
  assert.deepEqual([await urls(x, ""), await urls(x, "h1"), await urls(x, "h2")], [["https://chat.test/"], ["https://one.test/"], ["https://two.test/"]]);
  const t = await x.ask("tabs", {}, 0, "h1"); assert.equal(t.helper, "h1"); assert.equal(t.max, 3);
  await assert.rejects(x.ask("act", { action: "look" }, 1, "h1"), /there is no tab 2/);
  assert.equal((await x.ask("cc", { op: "closeTab", tabId: 1 }, 0, "h1")).closed, true);
  assert.deepEqual([await urls(x, ""), await urls(x, "h1"), await urls(x, "h2")], [["https://chat.test/"], [], ["https://two.test/"]], "only its own tab went");
  assert.equal(x.told.length, before, "nothing of a helper's reaches the page");
});

test("HT2 three tabs each and nine in all; ending one closes its tabs alone, ending the chat's run closes the rest, never the chat's", async () => {
  const x = pane();
  await open(x, "https://chat.test/");
  for (const h of ["h1", "h2", "h3"]) for (let i = 0; i < 3; i++) await x.ask("newTab", {}, 0, h);
  await assert.rejects(x.ask("newTab", {}, 0, "h1"), /already have 3 browser tabs/);
  await assert.rejects(x.ask("newTab", {}, 0, "h4"), /already have 9 browser tabs open together/);
  await x.ask("endHelper", {}, 0, "h1");
  assert.equal(x.made.filter((v) => v.webContents.closed).length, 3);
  assert.equal((await x.ask("newTab", {}, 0, "h4")).tabId, 1, "room again");
  assert.equal((await x.ask("tabs", {}, 0, "h2")).tabs.length, 3);
  await x.ask("endHelpers");
  assert.equal(x.made.filter((v) => !v.webContents.closed).length, 1);
  assert.deepEqual(await urls(x, ""), ["https://chat.test/"]);
});

test("HT3 a helper's tab is never where the pane is, so it takes no click, key or focus from the person's", async () => {
  const x = pane();
  await open(x, "https://chat.test/");
  const n = x.focus.length;
  await open(x, "https://one.test/", 0, "h1");
  await x.ask("act", { action: "press", key: "a" }, 0, "h1").catch(() => {});
  assert.deepEqual(x.made[0].b, { x: 700, y: 90, width: 500, height: 600 }, "the chat's tab stays in its place");
  assert.ok(x.made[1].b.x < 0 && x.made[1].b.y < 0, "the helper's is parked");
  assert.deepEqual(x.focus.slice(n).filter((id) => id !== 1), []);
});

test("HT4 Coder closes only a tab it opened: not one the person opened, and one that isn't there is said", async () => {
  const x = pane(), close = (tabId) => x.ask("cc", { op: "closeTab", tabId });
  await open(x, "https://one.test/"); await x.ask("newTab");
  await x.p.tab({ folder: "/a", chat: "c", action: "new" });
  assert.equal((await x.ask("tabs")).tabs.length, 3);
  assert.deepEqual(await close(3), { found: true, closed: false });
  assert.deepEqual(await close(7), { found: false });
  assert.equal((await x.ask("tabs")).tabs.length, 3);
  assert.equal((await close(2)).closed, true); assert.equal((await close(1)).closed, true);
  assert.deepEqual((await x.ask("tabs")).tabs.map((t) => t.id), [3]);
  // (With no tab at all, asking for one to be closed opens none.)
  const y = pane(); assert.deepEqual(await y.ask("cc", { op: "closeTab", tabId: 1 }), { found: false }); assert.equal(y.made.length, 0);
});

test("HT5 dev servers: listed with who started each; Coder stops its own in the same chat only; the log keeps lines whole, errors marked, the oldest dropped", async () => {
  const kids = [];
  const desk = D.makeDesk({ folders: { isTrusted: () => true }, busy: async () => false, read: () => JSON.stringify({ configurations: ["web", "api", "own"].map((name, i) => ({ name, program: "s.js", port: 4100 + i })) }),
    spawn: () => { const c = Object.assign(new EventEmitter(), { pid: 0, killed: 0, kill() { c.killed++; }, stdout: new EventEmitter(), stderr: new EventEmitter() }); kids.push(c); return c; } });
  // (Never answers: it is on the list from the moment it runs.)
  const start = (name, by) => { desk.previewStart({ folder: "/f", name, open: false, ...(by ? { by } : {}) }).catch(() => {}); };
  start("web", "chat:c"); start("api", "chat:c\0h1"); start("own");
  await new Promise((ok) => setTimeout(ok, 60));
  const who = (by) => desk.serverRows({ folder: "/f", by }).map((s) => s.serverId + " " + s.startedBy);
  assert.deepEqual(who("chat:c"), ["web coder", "api coder", "own owner"]);
  assert.deepEqual(who("chat:c\0h1"), ["web another chat or helper", "api coder", "own owner"]);
  assert.deepEqual(who("chat:d"), ["web another chat or helper", "api another chat or helper", "own owner"]);
  assert.deepEqual(desk.serverRows({ folder: "/other", by: "chat:c" }), []);
  assert.deepEqual(desk.serverStop({ folder: "/f", name: "own", by: "chat:c" }), { found: true, stopped: false, startedBy: "owner" });
  assert.equal(desk.serverStop({ folder: "/f", name: "web", by: "chat:d" }).stopped, false);
  assert.deepEqual(desk.serverStop({ folder: "/f", name: "nope", by: "chat:c" }), { found: false });
  kids[0].stdout.emit("data", "ready on 41"); kids[0].stderr.emit("data", "Error: bad\n"); kids[0].stdout.emit("data", "00\r\nGET /\nhalf");
  assert.deepEqual(desk.serverLines({ folder: "/f", name: "web" }), { found: true, cut: false, lines: [{ err: true, text: "Error: bad" }, { err: false, text: "ready on 4100" }, { err: false, text: "GET /" }, { err: false, text: "half" }] });
  kids[0].stdout.emit("data", "\n" + Array.from({ length: 6000 }, (_, i) => "line " + i).join("\n") + "\n");
  const l = desk.serverLines({ folder: "/f", name: "web" }); assert.equal(l.cut, true); assert.equal(l.lines.length, 5000); assert.equal(l.lines.at(-1).text, "line 5999");
  assert.deepEqual(desk.serverStop({ folder: "/f", name: "web", by: "chat:c" }), { found: true, stopped: true });
  assert.deepEqual(who("chat:c"), ["api coder", "own owner"]);
  assert.equal(kids[2].killed, 0);
  for (const name of ["api", "own"]) desk.previewStop({ folder: "/f", name });
});

test("HT6 a frozen page left for another one: the new page is opened after the old process has ended, however long that takes", async () => {
  const x = pane();
  await open(x, "https://busy.test/");
  const wc = x.made[0].webContents, order = [];
  wc.debugger.sendCommand = () => new Promise(() => {}); wc.executeJavaScript = () => new Promise(() => {});
  wc.forcefullyCrashRenderer = () => { order.push("end"); setTimeout(() => { order.push("ended"); wc.debugger.sendCommand = async () => ({}); wc.emit("render-process-gone", {}, { reason: "killed" }); }, 900); };
  const load = wc.loadURL; wc.loadURL = function (u) { order.push("open"); return load.call(this, u); };
  await open(x, "https://next.test/").catch(() => {});
  assert.deepEqual(order, ["end", "ended", "open"]);
});
