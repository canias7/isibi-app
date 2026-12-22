// A HELPER'S OWN BROWSER TABS (2026-12-22, docs/tool-by-tool.md O-BR3), the parts that need no real browser: HT1 to HT3. The rest runs in a
// real Electron: browser-ai-live.mjs (suite browser-dry).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const require = createRequire(import.meta.url);
const P = require("../browser-pane.js");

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

test("HT1 each helper has tabs of its own: none sees or uses the chat's or another's; the page hears nothing of them", async () => {
  const x = pane();
  await open(x, "https://chat.test/");
  const before = x.told.length;
  await Promise.all([open(x, "https://one.test/", 0, "h1"), open(x, "https://two.test/", 0, "h2")]);
  assert.deepEqual([await urls(x, ""), await urls(x, "h1"), await urls(x, "h2")], [["https://chat.test/"], ["https://one.test/"], ["https://two.test/"]]);
  const t = await x.ask("tabs", {}, 0, "h1"); assert.equal(t.helper, "h1"); assert.equal(t.max, 3);
  await assert.rejects(x.ask("act", { action: "look" }, 1, "h1"), /there is no tab 2/);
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
