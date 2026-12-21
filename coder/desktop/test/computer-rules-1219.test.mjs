// COMPUTER CONTROL'S SAFETY RULES (2026-12-19). Each was tried on GitHub's real Mac and Windows too
// (test/computer-rules-live.mjs, the test buttons' suite "rules"); here with a stand-in helper, no real mouse, no network.
//   CR-term    a terminal's Allow covers a typed text only when the question was about that typed text
//   CR-voice   the voice's allow_app and resume_computer count only when the person spoke after the question or the pause
//   CR-win     the Windows key isn't pressed; Explorer (the Run box, the address bar) and Search ask for each typed text
//   CR-title   a window's title never makes an app count as another for the Limited list or an answer
//   CR-back    Go Farther in front: the app brought back is the running app a step last acted in, by its pid, checked again
//   CR-open    open_app takes an installed app's name only: no path, file, script or web address
//   CR-count   after the countdown the app is looked at again; Return sends, so it gets the countdown
//   CR-stop    after a stop no one gets the computer until the person says to go on
//   CR-idle    an idle holder is let go by a timer; the move that hands the line over doesn't pause the new holder
//   CR-cover   no frame when the window list can't be read
//   CR-mac     the Mac helper names the menu bar, the Dock and menu bar icons; they ask first
//   CR-docs    the numbers are written down for people and for the code
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const R = require("../computer-run.js");
const C = require("../computer.js");
const TT = require("../computer-tools.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function rig({ mode = "full", apps = [], blocked, front = { name: "Notes", pid: 10 }, platform = "darwin", overlay = null, at = null, windows = null, idleMs = 1000 } = {}) {
  let t = 100_000;
  const did = [];
  const native = {
    frontApp: async () => front, appAt: async (x, y) => (at ? at(x, y) : front), windows: windows || (async () => []),
    click: async (...a) => { did.push(["click", ...a]); }, scroll: async () => {}, drag: async () => {},
    key: async (...a) => { did.push(["key", ...a]); }, type: async (x) => { did.push(["type", x, front && front.name]); return {}; },
    openApp: async (n) => { did.push(["open", n]); }, hideApp: async () => {},
    activate: async (pid) => { did.push(["activate", pid]); },
    elements: async () => ({ elements: [] }),
  };
  const capture = async ({ mask } = {}) => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 }, mask });
  const comp = R.makeComputer({ settings: () => ({ mode, apps, ...(blocked ? { blocked } : {}) }), native, capture, overlay, platform, isSelf: (a) => !!a && /^go farther$/i.test(String(a.name)), now: () => t, idleMs, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did, native, tick: (ms) => { t += ms; return t; }, now: () => t, setFront: (f) => { front = f; } };
}

// ── CR-term ──
test("CR-term1 an Allow asked by open_app or a click in a terminal doesn't let the next typed text run", async () => {
  const r = rig({ front: { name: "Terminal", pid: 5 } });
  const o = await r.comp.act("c", "open_app", { name: "Terminal" });
  assert.equal(o.ask.app, "Terminal"); assert.equal(o.ask.step, "open_app");
  r.comp.grant("c", "Terminal", "once");
  assert.equal((await r.comp.act("c", "open_app", { name: "Terminal" })).ok, true, "the open itself was allowed");
  const t1 = await r.comp.act("c", "type", { text: "echo hi" });
  assert.ok(t1.ask, "the typed text asks for itself"); assert.equal(t1.ask.step, "type");
  assert.ok(!r.did.some((d) => d[0] === "type"));
  r.comp.grant("c", "Terminal", "once");
  assert.equal((await r.comp.act("c", "type", { text: "echo hi" })).ok, true, "answered for that typed text");
  assert.ok((await r.comp.act("c", "type", { text: "rm x" })).ask, "the next one asks again");
  assert.ok((await r.comp.act("c", "key", { keys: "Return" })).ask, "a key press too");
});
test("CR-term2 the step that asked is the app's own record, never the caller's word; a click's Allow covers clicks only", async () => {
  const r = rig({ front: { name: "Windows Terminal", pid: 5 } });
  await r.comp.act("c", "look", {});
  const c = await r.comp.act("c", "click", { x: 10, y: 10 });
  assert.equal(c.ask.step, "click");
  r.comp.grant("c", "Windows Terminal", "chat");
  assert.equal((await r.comp.act("c", "click", { x: 10, y: 10 })).ok, true);
  assert.ok((await r.comp.act("c", "type", { text: "dir" })).ask);
  // A grant with no question asked: never a typed text.
  const n = rig({ front: { name: "Windows Terminal", pid: 5 } });
  n.comp.grant("c", "Windows Terminal", "once");
  assert.ok((await n.comp.act("c", "type", { text: "dir" })).ask);
});

// ── CR-voice ──
test("CR-voice1 allow_app counts only when the person spoke after the question", async () => {
  let t = 1000;
  const r = rig({ mode: "limited", front: { name: "TextEdit", pid: 3 } });
  const v = TT.makeVoiceComputer(r.comp, { now: () => t });
  // (2026-12-20: the question is the screen Model's step; the voice is handed it with expectAllow.)
  const q = await r.comp.act("voice", "type", { text: "hi" });
  assert.ok(q.ask); v.expectAllow(q.ask.app, { then: "continue_screen_task" });
  assert.equal(JSON.parse(await v("allow_app", { app: "TextEdit", answer: "once" })).error, TT.SPOKE_TEXT, "no word from the person");
  assert.equal(JSON.parse(await v("allow_app", { app: "TextEdit", answer: "once", _personSpokeAt: t + 5 })).error, TT.SPOKE_TEXT, "the model can't say when the person spoke");
  assert.equal(JSON.parse(await v("allow_app", { app: "TextEdit", answer: "once" }, { personSpokeAt: t - 5 })).error, TT.SPOKE_TEXT, "spoke before the question");
  assert.equal(JSON.parse(await v("allow_app", { app: "TextEdit", answer: "once" }, { personSpokeAt: t + 60_000 })).error, TT.SPOKE_TEXT, "a time in the future");
  t += 2000;
  assert.equal(JSON.parse(await v("allow_app", { app: "TextEdit", answer: "once" }, { personSpokeAt: t - 500 })).ok, true);
  assert.equal((await r.comp.act("voice", "type", { text: "hi" })).ok, true);
});
test("CR-voice2 resume_computer counts only when the person spoke after the pause", async () => {
  let t = 100_000;
  const r = rig();
  const v = TT.makeVoiceComputer(r.comp, { now: () => r.now() });
  // (2026-12-20: the voice's own step lets go when it ends; the person takes over during a step that holds the computer, as the
  //  screen helper's steps do.)
  assert.equal((await r.comp.act("voice", "look", {})).ok, true);
  r.tick(400);
  r.comp.mouse(10, 10, r.now()); assert.equal(r.comp.mouse(NaN, NaN, r.tick(50), true), true);
  assert.equal(JSON.parse(await v("resume_computer", {})).error, TT.SPOKE_TEXT);
  assert.equal((await r.comp.act("voice", "look", {})).ok, false, "still paused");
  t = r.tick(1000);
  assert.equal(JSON.parse(await v("resume_computer", {}, { personSpokeAt: t - 10 })).ok, true);
  assert.equal((await r.comp.act("voice", "look", {})).ok, true);
});
test("CR-voice3 the voice's stop ends when the person speaks to it again, or with Resume on the tag", async () => {
  const r = rig();
  const v = TT.makeVoiceComputer(r.comp, { now: () => r.now() });
  // (2026-12-20: Stop works while a step holds the computer. The voice has no steps of its own: its screen calls wake it
  //  (v.wake, as do_on_screen and answer_screen_task do), and the screen Model's steps act as the caller "voice".)
  const look = async (meta) => { if (meta) v.wake(meta); return r.comp.act("voice", "look", {}); };
  assert.equal((await r.comp.act("voice", "look", {})).ok, true);
  assert.equal(r.comp.stop(), true);
  const stopAt = r.now();
  assert.equal((await look()).ok, false);
  assert.equal((await look({ personSpokeAt: stopAt - 1 })).ok, false, "words from before the stop don't count");
  r.tick(500);
  assert.equal((await look({ personSpokeAt: r.now() })).ok, true, "the person spoke after the stop");
  r.comp.letGo("voice");
  assert.equal(r.comp.stop(), false, "nothing to stop between steps: the tag is gone");
  assert.equal((await r.comp.act("voice", "look", {})).ok, true);
  assert.equal(r.comp.stop(), true);
  assert.equal((await look()).ok, false);
  assert.equal(r.comp.resume(), true, "Resume on the tag");
  assert.equal((await look()).ok, true);
  // (2026-12-20: the person's answers go through answer_screen_task: the screen helper calls the voice's computer answers with the same proof.)
  assert.match(src("main.js"), /screen: \(name, args\) => screenAgent\(\)\.tool\(name, args, \{ personSpokeAt: voiceHeardAt \}\)/);
  assert.match(src("main.js"), /voice: voiceComputer\(\),/);
});

// ── CR-win ──
test("CR-win1 the Windows key isn't pressed on Windows; cmd+space isn't pressed on a Mac", async () => {
  const w = rig({ platform: "win32", front: { name: "Notepad", pid: 4 } });
  for (const k of ["win+r", "win+x", "super+e", "cmd+r", "win+shift+s"]) assert.match((await w.comp.act("c", "key", { keys: k })).error, /Windows key/, k);
  assert.equal((await w.comp.act("c", "key", { keys: "ctrl+s" })).ok, true);
  assert.ok(!w.did.some((d) => d[0] === "key" && d[1].includes("cmd")));
  const m = rig({ platform: "darwin", front: { name: "TextEdit", pid: 4 } });
  assert.match((await m.comp.act("c", "key", { keys: "cmd+space" })).error, /Spotlight/);
  assert.equal((await m.comp.act("c", "key", { keys: "cmd+s" })).ok, true, "cmd is a Mac's usual key");
});
test("CR-win2 the Run box, Explorer's address bar and Search ask for each typed text; clicks there follow the setting", async () => {
  const r = rig({ platform: "win32", front: { name: "Windows Explorer", process: "explorer", title: "Run", pid: 664 } });
  const t = await r.comp.act("c", "type", { text: "notepad" });
  assert.ok(t.ask && t.ask.shell, "asked, as in a terminal");
  r.comp.grant("c", t.ask.app, "chat");
  assert.equal((await r.comp.act("c", "type", { text: "notepad" })).ok, true, "that one text");
  assert.ok((await r.comp.act("c", "key", { keys: "Return" })).ask, "the next key asks again");
  await r.comp.act("c", "look", {});
  assert.equal((await r.comp.act("c", "click", { x: 5, y: 5 })).ok, true, "a click follows Full");
  r.setFront({ name: "Search", process: "SearchHost", pid: 77 });
  assert.ok((await r.comp.act("c", "type", { text: "cmd" })).ask);
  for (const n of ["WSL", "bash", "wt", "Ubuntu", "Shortcuts", "Console Window Host"]) assert.equal(C.isShell({ name: n }), true, n);
  assert.equal(C.isShell({ name: "Visual Studio Code" }), false, "an editor isn't (its terminal can't be told apart)");
});

// ── CR-title ──
test("CR-title1 a window titled like an allowed app is not that app; the title still counts for the blocked list", () => {
  const s = { mode: "limited", apps: ["Excel"] };
  assert.equal(C.decide({ settings: s, app: { name: "Notepad", process: "notepad", title: "Excel.txt - Notepad" } }).verdict, "ask");
  assert.equal(C.decide({ settings: s, app: { name: "Microsoft Excel", title: "Book1" } }).verdict, "allow");
  const g = C.makeGrants(); g.give("Excel", "chat");
  assert.equal(C.decide({ settings: { mode: "limited", apps: [] }, app: { name: "Notepad", title: "Excel" }, grants: g }).verdict, "ask", "an answer for Excel isn't one for Notepad");
  assert.equal(C.decide({ settings: { mode: "full" }, app: { name: "Windows Explorer", process: "explorer", title: "Credential Manager" } }).verdict, "blocked");
  assert.equal(C.shownName({ name: "Notepad", title: "Excel" }), "Notepad");
});

// ── CR-back ──
test("CR-back1 the app brought back is the one really in front after a step that acted, by its pid", async () => {
  const r = rig({ front: { name: "TextEdit", pid: 31 } });
  r.native.activate = async (pid) => { r.did.push(["activate", pid]); r.setFront({ name: "TextEdit", pid }); };
  assert.equal((await r.comp.act("c", "type", { text: "a" })).ok, true);
  r.setFront({ name: "Go Farther", pid: 1 });
  assert.equal((await r.comp.act("c", "type", { text: "b" })).ok, true);
  assert.deepEqual(r.did.filter((d) => d[0] !== "type"), [["activate", 31]]);
  assert.ok(!r.did.some((d) => d[0] === "open"), "never opened by a name");
});
test("CR-back2 nothing to bring back after a held, refused or asked step, nor after the turn ended", async () => {
  // Held at the manual gate: nothing remembered, nothing opened.
  const r = rig({ front: { name: "Go Farther", pid: 1 } });
  const g = await r.comp.act("c", "open_app", { name: "Calculator" }, { gate: "manual" });
  assert.ok(g.gate);
  assert.match((await r.comp.act("c", "type", { text: "x" }, { gate: "manual" })).error, /Go Farther's own window/);
  assert.ok(!r.did.some((d) => d[0] === "open" || d[0] === "activate"));
  // Limited, not on the list (asked): never brought back.
  const l = rig({ mode: "limited", apps: [], front: { name: "Excel", pid: 9 } });
  assert.ok((await l.comp.act("c", "type", { text: "x" })).ask);
  l.setFront({ name: "Go Farther", pid: 1 });
  assert.match((await l.comp.act("c", "type", { text: "x" })).error, /Go Farther's own window/);
  assert.ok(!l.did.some((d) => d[0] === "activate"));
  // Allowed once, then the turn ended: the answer and the app to bring back are gone.
  const e = rig({ mode: "limited", apps: [], front: { name: "Excel", pid: 9 } });
  e.native.activate = async (pid) => { e.did.push(["activate", pid]); e.setFront({ name: "Excel", pid }); };
  await e.comp.act("c", "type", { text: "x" }); e.comp.grant("c", "Excel", "once");
  assert.equal((await e.comp.act("c", "type", { text: "x" })).ok, true);
  e.comp.endTurn("c");
  e.setFront({ name: "Go Farther", pid: 1 });
  assert.match((await e.comp.act("c", "type", { text: "y" })).error, /Go Farther's own window/);
  assert.ok(!e.did.some((d) => d[0] === "activate"));
});
test("CR-back3 the app is checked again before it is brought back, and refused when it didn't come", async () => {
  let blocked = [];
  const did = [];
  let front = { name: "Notes", pid: 12 };
  const native = { frontApp: async () => front, appAt: async () => front, windows: async () => [], click: async () => {}, scroll: async () => {}, drag: async () => {}, key: async () => {}, type: async (x) => { did.push(["type", x]); return {}; }, openApp: async () => {}, activate: async (pid) => { did.push(["activate", pid]); }, elements: async () => ({ elements: [] }) };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } });
  const comp = R.makeComputer({ settings: () => ({ mode: "full", blocked }), native, capture, isSelf: (a) => /go farther/i.test(a.name), sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  assert.equal((await comp.act("c", "type", { text: "a" })).ok, true);
  front = { name: "Go Farther", pid: 1 };
  // The app didn't come to the front: refused, nothing typed into Go Farther.
  assert.match((await comp.act("c", "type", { text: "b" })).error, /couldn't be brought back/);
  assert.deepEqual(did.filter((d) => d[0] === "type").length, 1);
  // Blocked since: not brought back at all.
  blocked = ["Notes"];
  const before = did.filter((d) => d[0] === "activate").length;
  assert.match((await comp.act("c", "type", { text: "c" })).error, /Go Farther's own window/);
  assert.equal(did.filter((d) => d[0] === "activate").length, before);
  // The helpers activate by pid on both systems.
  assert.match(src("computer-mac.jxa"), /function activate\(o\)[\s\S]*runningApplicationWithProcessIdentifier/);
  assert.match(src("computer-win.ps1"), /'activate' \{[\s\S]*SetForegroundWindow/);
  assert.doesNotMatch(src("computer-run.js"), /native\.openApp\(back/);
});

// ── CR-open ──
test("CR-open1 open_app refuses paths, files, scripts and web addresses before anything opens", async () => {
  const r = rig();
  for (const n of ["/Users/me/run.app", "C:\\Users\\me\\run.bat", "run.bat", "M5.app", "x.command", "deploy.ps1", "a.lnk", "https://example.com", "file:///tmp/x", "ms-settings:", "%COMSPEC%", "~/x", "..\\x", "a|b"]) {
    assert.match((await r.comp.act("c", "open_app", { name: n })).error, /installed app's name/, n);
  }
  assert.deepEqual(r.did.filter((d) => d[0] === "open"), []);
  for (const n of ["Excel", "Microsoft Word", "Notepad++", "Visual Studio Code", "TextEdit"]) assert.equal(C.appNameRefused(n), "", n);
  assert.match(src("computer-win.ps1"), /'openApp' \{\s*\$name = \[string\]\$q\.name\s*#[^\n]*\n\s*if \(\$name -match '\[\\\\\/:\]'/);
  assert.match(src("computer-mac.jxa"), /if \(\/\[\\\\\\\/:\]\/\.test\(name\)\) throw/);
});

// ── CR-count ──
test("CR-count1 after the countdown the app is looked at again: changed, nothing is sent", async () => {
  let r;
  const overlay = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async () => { r.setFront({ name: "Other", pid: 99 }); return true; } };
  r = rig({ mode: "limited", apps: ["TextEdit"], front: { name: "TextEdit", pid: 3 }, overlay });
  const out = await r.comp.act("c", "type", { text: "GF-SENT", risky: "send" });
  assert.equal(out.error, "The app in front changed during the countdown; nothing was sent. Look at the screen again.");
  assert.ok(!r.did.some((d) => d[0] === "type"));
  // The same app after the countdown: sent.
  const ok = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async () => true };
  const r2 = rig({ front: { name: "TextEdit", pid: 3 }, overlay: ok });
  assert.equal((await r2.comp.act("c", "type", { text: "GF-SENT", risky: "send" })).ok, true);
  // A click: the app at the point, looked at again.
  let atApp = { name: "Mail", pid: 7 };
  const ov3 = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async () => { atApp = { name: "Slack", pid: 8 }; return true; } };
  const r3 = rig({ front: { name: "Mail", pid: 7 }, overlay: ov3, at: () => atApp });
  await r3.comp.act("c", "look", {});
  assert.match((await r3.comp.act("c", "click", { x: 5, y: 5, risky: "send" })).error, /changed during the countdown/);
  assert.ok(!r3.did.some((d) => d[0] === "click"));
});
test("CR-count2 Return (and cmd/ctrl+Return, and a typed text ending in a newline) gets the countdown; not in a terminal", async () => {
  const counts = [];
  const overlay = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async (ms, what) => { counts.push(what); return true; } };
  const r = rig({ front: { name: "Slack", pid: 3 }, overlay });
  for (const k of ["Return", "Enter", "cmd+Return", "ctrl+Enter"]) assert.equal((await r.comp.act("c", "key", { keys: k })).ok, true, k);
  assert.equal((await r.comp.act("c", "type", { text: "hello\n" })).ok, true);
  assert.deepEqual(counts, ["Sending", "Sending", "Sending", "Sending", "Sending"]);
  for (const k of ["shift+Return", "Tab", "cmd+s"]) await r.comp.act("c", "key", { keys: k });
  await r.comp.act("c", "type", { text: "a\nb" });
  assert.equal(counts.length, 5, "other keys and a newline inside a text: no countdown");
  const t = rig({ front: { name: "Terminal", pid: 4 }, overlay });
  await t.comp.act("c", "key", { keys: "Return" }); t.comp.grant("c", "Terminal", "once");
  assert.equal((await t.comp.act("c", "key", { keys: "Return" })).ok, true);
  assert.equal(counts.length, 5, "a terminal asks for each key instead");
});

test("CR-count3 a click by its place on a Send button from the last list_elements gets the countdown", async () => {
  const counts = [];
  const overlay = { show() {}, hide() {}, draw() {}, cancelCountdown() {}, countdown: async (ms, what) => { counts.push(what); return true; } };
  const r = rig({ front: { name: "Slack", pid: 3 }, overlay });
  r.native.elements = async () => ({ elements: [{ name: "Message", role: "text field", x: 0, y: 0, width: 100, height: 60 }, { name: "Send", role: "button", x: 70, y: 70, width: 20, height: 20 }] });
  await r.comp.act("c", "look", {});
  assert.equal((await r.comp.act("c", "click", { x: 10, y: 10 })).ok, true);
  assert.equal(counts.length, 0, "no list yet");
  await r.comp.act("c", "list_elements", {});
  assert.equal((await r.comp.act("c", "click", { x: 10, y: 10 })).ok, true);
  assert.equal(counts.length, 0, "the message box isn't a Send");
  assert.equal((await r.comp.act("c", "click", { x: 80, y: 80 })).ok, true);
  assert.deepEqual(counts, ["Sending"]);
});

// ── CR-stop ──
test("CR-stop1 after a stop the next chat in line doesn't get the computer until the person says to go on", async () => {
  const r = rig();
  assert.equal((await r.comp.act("A", "look", {})).ok, true);
  const bp = r.comp.act("B", "type", { text: "typed by B" });
  assert.deepEqual(r.comp.waiting().map((w) => w.who), ["B"]);
  assert.equal(r.comp.stop(), true);
  const b = await bp;
  assert.match(b.error, /until they say to go on/);
  assert.ok(!r.did.some((d) => d[0] === "type"));
  assert.equal(r.comp.holder(), null, "B let go again");
  assert.ok(r.comp.halted());
  assert.match((await r.comp.act("C", "look", {})).error, /until they say to go on/, "anyone else too");
  assert.equal(r.comp.resume("B"), true, "the person's new message in B");
  assert.equal(r.comp.halted(), 0);
  assert.equal((await r.comp.act("B", "type", { text: "typed by B" })).ok, true);
  assert.match((await r.comp.act("A", "look", {})).error, /stopped/, "A's own stop lasts until its turn ends");
});

// ── CR-idle ──
test("CR-idle1 an idle holder lets the next in line go by itself (a timer), and that hand-over doesn't pause the new holder", async () => {
  let t = 0;
  const timers = [];
  const setT = (fn, ms) => { const x = { fn, at: t + ms }; timers.push(x); return x; };
  const clearT = (x) => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); };
  const advance = (ms) => { t += ms; for (const x of [...timers].sort((a, b) => a.at - b.at)) if (x.at <= t && timers.includes(x)) { clearT(x); x.fn(); } };
  let changes = 0;
  const line = C.makeLine({ now: () => t, idleMs: 1500, waitMs: 60_000, setT, clearT, onChange: () => { changes++; } });
  assert.equal(await line.take("A"), true);
  let got = null;
  line.take("B").then((v) => { got = v; });
  advance(1000); await null;
  assert.equal(got, null, "A is within its idle time");
  advance(600); await null; await null;
  assert.equal(got, true, "B got the line with nothing asking about it");
  assert.equal(line.holder().who, "B");
  // In the computer: a click right after the hand-over starts watching, it doesn't pause B (and a move never does, 2026-12-21).
  const r = rig({ idleMs: 1000 });
  await r.comp.act("A", "look", {});
  let bDone = null;
  const bp = r.comp.act("B", "look", {}).then((x) => { bDone = x; });
  r.tick(5000);
  assert.equal(r.comp.mouse(NaN, NaN, r.now(), true), false, "the click that comes with the hand-over");
  await bp;
  assert.equal(bDone.ok, true, "B's step went ahead");
  assert.equal(r.comp.paused("B"), null);
  assert.equal(r.comp.mouse(500, 500, r.tick(100)), false, "a later move alone is not taking over");
  assert.equal(r.comp.mouse(NaN, NaN, r.tick(100), true), true, "a later click is the person's");
  assert.match(src("computer.js"), /idleT = setT\(\(\) => \{ idleT = null; idleCheck\(\); arm\(\); \}/);
});

// ── CR-cover ──
test("CR-cover1 the window list can't be read: no frame, a clear error; with no blocked apps the frame goes out", async () => {
  const r = rig({ windows: async () => { throw new Error("window list unavailable"); } });
  const out = await r.comp.act("c", "look", {});
  assert.equal(out.ok, false); assert.equal(out.image, undefined);
  assert.equal(out.error, R.NO_COVERS);
  const after = await r.comp.act("c", "key", { keys: "cmd+s" });
  assert.equal(after.ok, true, "the step itself is done"); assert.equal(after.image, undefined);
  assert.match(after.text, /No view: The list of windows/);
  const none = rig({ blocked: [], windows: async () => { throw new Error("x"); } });
  assert.equal((await none.comp.act("c", "look", {})).ok, true);
  const odd = rig({ windows: async () => null });
  assert.equal((await odd.comp.act("c", "look", {})).ok, false, "no list at all counts the same");
});

// ── CR-mac ──
test("CR-mac1 the menu bar, the Dock and menu bar icons are named and asked about, on Full too", () => {
  const full = { mode: "full" };
  const mb = C.decide({ settings: full, app: { name: "Window Server", pid: 140, layer: 24 }, step: "click" });
  assert.equal(mb.verdict, "ask"); assert.equal(mb.app, "the menu bar");
  assert.equal(C.decide({ settings: full, app: { name: "Dock", pid: 300 } }).verdict, "ask");
  assert.equal(C.decide({ settings: full, app: { name: "Control Center" } }).verdict, "ask");
  const g = C.makeGrants(); g.give("the menu bar", "once");
  assert.equal(C.decide({ settings: full, app: { name: "Window Server" }, grants: g }).verdict, "allow");
  assert.equal(C.decide({ settings: { mode: "limited", apps: ["Dock"] }, app: { name: "Dock" } }).verdict, "allow", "the list can name it");
  const jxa = src("computer-mac.jxa");
  assert.doesNotMatch(jxa, /kCGWindowLayer !== 0 \|\| !w\.kCGWindowBounds/, "every layer is listed");
  assert.match(jxa, /if \(skip && w\.pid === skip && w\.layer !== 0\) continue;/, "Go Farther's overlay passed over");
  assert.match(jxa, /if \(w\.layer !== 0 && sc && w\.width >= sc\.w \* 0\.9 && w\.height >= sc\.h \* 0\.9\) continue;/, "the Dock's clear full-screen window passed over");
  assert.match(jxa, /return \{ name: "Dock", pid: dock, layer: 20 \};/, "the Dock told by the screen's area");
  assert.match(src("computer-native.js"), /appAt: \(x, y\) => r\("appAt", \{ \.\.\.P\(x, y\), skip: Number\(selfPid\) \|\| 0 \}\)/);
});

// ── CR-docs ──
test("CR-docs1 the numbers are written down: the README and the users' guide", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const docs = readFileSync(new URL("../../public/docs.html", import.meta.url), "utf8");
  const lines = readme.split("\n").filter((l) => /computer control/i.test(l));
  for (const re of [/2 minutes/, /10 minutes/, /3 seconds/, /0\.8 s/, /4,000/, /30 seconds/, /\b300\b/, /15 seconds/]) assert.ok(lines.some((l) => re.test(l)), String(re));
  assert.match(docs, /id="computer-control"/);
  assert.match(docs, /Computer control/);
});
