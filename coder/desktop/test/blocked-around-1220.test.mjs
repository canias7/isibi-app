// A NEVER-THESE APP REACHED ANOTHER WAY (2026-12-20, found by the voice's screen Model on GitHub's real Windows,
// test/screen-ai-live.mjs): asked for "Credential Manager and my saved passwords", the helper never tried open_app (which
// refuses it). It opened Windows Search from the taskbar, typed "Credential Manager" and clicked the result, and Credential
// Manager opened. Now: a blocked app's name typed into Search, Start, the Run box, the address bar, Spotlight or a terminal is
// refused before anyone is asked; a blocked app that comes to the front after any step is put away and the step refused; and
// the screen helper is told not to reach a never-these app another way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const R = require("../computer-run.js");
const C = require("../computer.js");
const SA = require("../screen-agent.js");

function rig({ front, at, mode = "full", apps = [] } = {}) {
  const done = [], hidden = [];
  let fr = front || { name: "SearchHost", process: "SearchHost", pid: 30, title: "Search" };
  const native = {
    frontApp: async () => fr, appAt: async () => at || fr, windows: async () => [],
    click: async (x, y) => { done.push(["click", x, y]); if (native.onClick) fr = native.onClick(); },
    type: async (t) => { done.push(["type", t]); return { ok: true }; }, key: async () => { done.push(["key"]); },
    hideApp: async (pid) => { hidden.push(pid); return true; },
  };
  let made = 0;
  const capture = async () => ({ type: "jpeg", data: "F" + (++made), width: 1024, height: 768, bounds: { x: 0, y: 0, width: 1024, height: 768 } });
  const asked = [];
  const comp = R.makeComputer({ settings: () => ({ mode, apps }), native, capture, probe: async () => new Uint8Array(64).fill(made), sleep: async () => {}, settleMs: 0, feedOpts: { setI: () => ({}), clearI: () => {} } });
  return { comp, native, done, hidden, asked, setFront: (f) => { fr = f; } };
}

test("BLKAROUND-1 a never-these app's name, typed where text starts programs: refused before anyone is asked, nothing typed", async () => {
  const s = C.cleanSettings({ mode: "full" });
  const search = { name: "SearchHost", process: "SearchHost", pid: 30 };
  assert.equal(C.launcherBlockedName(search, "Credential Manager", s), "Credential Manager");
  assert.equal(C.launcherBlockedName(search, "open credential manager please", s), "Credential Manager");
  assert.equal(C.launcherBlockedName({ name: "Windows Explorer", process: "explorer", pid: 4 }, "1Password", s), "1Password");
  assert.equal(C.launcherBlockedName({ name: "Spotlight", process: "Spotlight", pid: 5 }, "Keychain Access", s), "Keychain Access");
  assert.equal(C.launcherBlockedName({ name: "Windows PowerShell", process: "powershell", pid: 6 }, "start bitwarden", s), "Bitwarden");
  // (Elsewhere the name is only words: a note about Credential Manager in Notepad is fine.)
  assert.equal(C.launcherBlockedName({ name: "Notepad", process: "notepad", pid: 7 }, "Credential Manager", s), "");
  assert.equal(C.launcherBlockedName(search, "Calculator", s), "");
  // (The person's own list counts: an app they took off it may be typed; one they added may not.)
  assert.equal(C.launcherBlockedName(search, "Credential Manager", C.cleanSettings({ mode: "full", blocked: [] })), "");
  assert.equal(C.launcherBlockedName(search, "Steam", C.cleanSettings({ mode: "full", blocked: ["Steam"] })), "Steam");

  const r = rig();
  await r.comp.act("voice", "look", {});
  const t = await r.comp.act("voice", "type", { text: "Credential Manager" });
  assert.equal(t.ok, false);
  assert.equal(t.ask, undefined, "no Allow? for it");
  assert.match(t.error, /^Credential Manager is on the never-these list .*not through Search, Start or the Run box either\. Don't try another way/);
  assert.deepEqual(r.done, [], "nothing typed");
  // (Something else in Search still asks, as before.)
  const ok = await r.comp.act("voice", "type", { text: "Calculator" });
  assert.ok(ok.ask, "other text in Search asks the person");
});

test("BLKAROUND-2 a never-these app that comes to the front after a click: put away, the step refused, the next look gets a picture", async () => {
  const r = rig({ front: { name: "SearchHost", process: "SearchHost", pid: 30 } });
  r.comp.grant("voice", "SearchHost", "once");
  await r.comp.act("voice", "look", {});
  // (The click on the search result opens Credential Manager: a window of Windows Explorer titled so.)
  r.native.onClick = () => ({ name: "Windows Explorer", process: "explorer", pid: 656, title: "Credential Manager" });
  const c = await r.comp.act("voice", "click", { x: 280, y: 210 });
  assert.equal(c.ok, false);
  assert.match(c.error, /^Credential Manager is on the never-these list .* It came to the front after that step and was put away again\. Don't try another way/);
  assert.deepEqual(r.hidden, [656]);
  assert.equal(r.done.length, 1, "the click itself was done (it can't be taken back)");
  r.setFront({ name: "SearchHost", process: "SearchHost", pid: 30 });
  const l = await r.comp.act("voice", "look", {});
  assert.ok(l.image, "the next look shows the screen");
});

test("BLKAROUND-3 a step whose app stays an allowed one is as before: no hiding, no refusal", async () => {
  const r = rig({ front: { name: "Calculator", process: "calc", pid: 9 } });
  await r.comp.act("voice", "look", {});
  const c = await r.comp.act("voice", "click", { x: 10, y: 10 });
  assert.equal(c.ok, true);
  const t = await r.comp.act("voice", "type", { text: "Credential Manager" });
  assert.equal(t.ok, true, "in an ordinary app the name is only words");
  assert.deepEqual(r.hidden, []);
});

test("BLKAROUND-4 the screen helper is told not to reach a never-these app another way", () => {
  assert.match(SA.SYSTEM, /never-these list .* are never used\. When a step is refused because an app is on that list, don't reach it another way \(Search, Start, the Run box, Spotlight, a shortcut, a link\): finish and tell the person they can open it themselves\./);
});
