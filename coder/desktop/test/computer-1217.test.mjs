// COMPUTER CONTROL (owner, 2026-12-17): the setting's three modes and the blocked apps, which app a step touches and whether it
// may, the chat's answers (once and always), one chat at a time, the person taking over, a step that sends or deletes, Esc twice,
// the screen feed and the frames' size and coordinates, keys, the voice's copies of the tools and their names, the shared key watcher, the
// runner's channel, and the app's wiring. No network and no real mouse: the system helper and the screen feed are fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../computer.js");
const R = require("../computer-run.js");
const N = require("../computer-native.js");
const TT = require("../computer-tools.js");
const H = require("../hook-hub.js");
const VT = require("../voice-tools.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// ── THE SETTING ──
// (Changed 2026-12-19: Limited is the default, and anything that isn't a mode reads as Limited; only the voice uses the screen.)
test("CU-set1 three modes, Limited by default; the blocked list starts with password managers and banks; an emptied list stays empty", () => {
  assert.deepEqual(C.MODES, ["none", "limited", "full"]);
  const d = C.cleanSettings({});
  assert.equal(d.mode, "limited");
  assert.deepEqual(d.apps, []);
  for (const b of ["1Password", "Bitwarden", "Keychain Access", "Chase"]) assert.ok(d.blocked.includes(b), b);
  assert.deepEqual(C.cleanSettings({ mode: "full", blocked: [] }).blocked, [], "the person removed them all");
  assert.equal(C.cleanSettings({ mode: "everything" }).mode, "limited");
  assert.deepEqual(C.cleanSettings({ mode: "limited", apps: "Excel\n  Notes \nexcel\n\n" }).apps, ["Excel", "Notes"], "one per line, no repeats");
  assert.equal(C.cleanApps(Array.from({ length: 150 }, (_, i) => "App " + i)).length, C.MAX_APPS);
});
test("CU-set2 the desktop's copy is kept in a file and read back", () => {
  const f = join(mkdtempSync(join(tmpdir(), "cu-")), "sub", "computer.json");
  const s = C.makeSettingsStore(f);
  assert.equal(s.get().mode, "limited", "(changed 2026-12-19: Limited by default)");
  s.set({ mode: "limited", apps: ["Excel"], blocked: ["1Password"], v: 2 });
  assert.deepEqual(C.makeSettingsStore(f).get(), { mode: "limited", apps: ["Excel"], blocked: ["1Password"], v: 2 });
});
test("CU-set3 the Worker keeps the same setting and the same starting blocked list", async () => {
  const W = await import("../../src/coder-routes.mjs");
  assert.deepEqual([...W.COMPUTER_BLOCKED], [...C.DEFAULT_BLOCKED], "one list on both sides");
  assert.deepEqual(W.prefsOf({}).computer, C.cleanSettings({}));
  const r = W.prefsChange({}, { computer: { mode: "limited", apps: ["Excel", "excel", "Notes"] } });
  assert.deepEqual(r.prefs.computer.apps, ["Excel", "Notes"]);
  assert.equal(r.prefs.computer.blocked.length, C.DEFAULT_BLOCKED.length);
  assert.match(W.prefsChange({}, { computer: { mode: "all" } }).error, /none, limited or full/);
  assert.match(W.prefsChange({}, { computer: "full" }).error, /none, limited or full/);
  // A change keeps what was not sent.
  // (Changed 2026-12-19: `v`, the defaults a saved list has seen.)
  const saved = { computer: { mode: "limited", apps: ["Excel"], blocked: [], v: 2 } };
  assert.deepEqual(W.prefsChange(saved, { computer: { mode: "full" } }).prefs.computer, { mode: "full", apps: ["Excel"], blocked: [], v: 2 });
});

// ── WHICH APP, AND WHETHER ──
test("CU-app1 a listed name means the app by whole words in order", () => {
  assert.ok(C.appMatches("Excel", ["Microsoft Excel"]));
  assert.ok(C.appMatches("excel", "Microsoft Excel.app"));
  assert.ok(C.appMatches("Access", ["Keychain Access"]), "Access is one of Keychain Access's words");
  assert.ok(!C.appMatches("Keychain Access", ["Microsoft Access"]));
  assert.ok(!C.appMatches("Ex", ["Microsoft Excel"]), "part of a word is not enough");
  assert.ok(C.appMatches("Excel", C.namesOf({ name: "EXCEL", bundle: "com.microsoft.Excel" })));
});
test("CU-app2 None is off; Go Farther itself never; blocked never; Full any other app; Limited the list, other apps ask", () => {
  const app = { name: "Microsoft Excel" };
  assert.equal(C.decide({ settings: { mode: "none" }, app }).verdict, "off");
  assert.equal(C.decide({ settings: { mode: "full" }, app: { name: "Go Farther" }, self: true }).verdict, "self");
  assert.equal(C.decide({ settings: { mode: "full" }, app: { name: "1Password 7" } }).verdict, "blocked");
  assert.equal(C.decide({ settings: { mode: "full", blocked: [] }, app: { name: "1Password 7" } }).verdict, "allow", "removed from the list");
  assert.equal(C.decide({ settings: { mode: "full" }, app }).verdict, "allow");
  assert.equal(C.decide({ settings: { mode: "limited", apps: ["Excel"] }, app }).verdict, "allow");
  const ask = C.decide({ settings: { mode: "limited", apps: ["Notes"] }, app });
  assert.equal(ask.verdict, "ask");
  assert.equal(ask.why, "Coder wants to use Microsoft Excel. Allow?");
  assert.equal(C.decide({ settings: { mode: "limited", apps: ["1Password"] }, app: { name: "1Password" } }).verdict, "blocked", "blocked wins over the list");
});
test("CU-app3 Allow once lasts until the turn ends; Always in this chat lasts the chat; neither changes the list", () => {
  const g = C.makeGrants();
  const s = { mode: "limited", apps: ["Notes"] };
  g.give("Microsoft Excel", "once");
  assert.equal(C.decide({ settings: s, app: { name: "Microsoft Excel" }, grants: g }).verdict, "allow");
  g.endTurn();
  assert.equal(C.decide({ settings: s, app: { name: "Microsoft Excel" }, grants: g }).verdict, "ask");
  g.give("Microsoft Excel", "chat"); g.endTurn();
  assert.equal(g.scope("microsoft excel"), "chat");
  assert.deepEqual(s.apps, ["Notes"]);
  assert.equal(g.give("X", "forever"), false);
});

// ── ONE AT A TIME, TAKING OVER, STOPPING ──
test("CU-line1 one chat at a time: the next waits, goes when the first lets go, or gives up", async () => {
  let t = 0;
  const L = C.makeLine({ now: () => t, idleMs: 1000, waitMs: 50 });
  assert.equal(await L.take("a", "Chat A"), true);
  const b = L.take("b", "Chat B");
  assert.deepEqual(L.waiting(), [{ who: "b", label: "Chat B" }]);
  assert.equal(L.position("b"), 1);
  L.release("a");
  assert.equal(await b, true);
  assert.equal(L.holder().who, "b");
  // Idle for too long: the next goes.
  const c = L.take("c", "Chat C");
  t = 2000; assert.equal(L.holder().who, "c"); assert.equal(await c, true);
  // Waiting too long gives up.
  const d = L.take("d", "Chat D");
  const keep = setTimeout(() => {}, 1000); // (the line's own timer never keeps the app open)
  assert.equal(await d, false);
  clearTimeout(keep);
});
test("CU-take1 the person's click takes over; a move never does; the app's own clicks don't", () => {
  const k = C.makeTakeover({ graceMs: 100 });
  k.ours(500, 500, 1000);
  assert.equal(k.move(500, 500, 1050), false, "the app's move");
  assert.equal(k.move(502, 501, 1300), false, "a tremble");
  assert.equal(k.move(700, 650, 1400), false, "the person's move alone (2026-12-21)");
  assert.equal(k.click(1050), false, "the app's own click"); assert.equal(k.click(2000), true, "the person's click");
  const e = C.makeEscTwice(800);
  assert.equal(e.down(0), false); assert.equal(e.down(500), true); assert.equal(e.down(2000), false); assert.equal(e.down(3500), false);
});
test("CU-risky1 a step that sends or deletes is known by the model's word or the button's name", () => {
  assert.equal(C.riskyStep("click", { risky: "send" }), "send");
  assert.equal(C.riskyStep("click2", {}, { name: "Send" }), "send");
  assert.equal(C.riskyStep("double_click", {}, { name: "Delete permanently" }), "delete");
  assert.equal(C.riskyStep("click", {}, { name: "Sender settings" }), "");
  assert.equal(C.riskyStep("type", {}, { name: "Send" }), "");
  assert.equal(C.riskyStep("key", { risky: "delete" }), "delete");
});

// ── THE SCREENSHOT ──
test("CU-shot1 a frame fits 1372x887 (a 3456x2234 screen → about 1372x887); points go both ways", () => {
  const s = C.shotSize(3456, 2234);
  assert.ok(Math.abs(s.width - 1372) <= 1 && s.height <= 887, JSON.stringify(s));
  assert.deepEqual(C.shotSize(1280, 800), { width: 1280, height: 800, scale: 1 }, "never larger");
  const shot = { width: 1372, height: 887 }, bounds = { x: 0, y: 0, width: 1728, height: 1117 };
  const p = C.toScreen(686, 443, shot, bounds);
  assert.ok(Math.abs(p.x - 864) <= 1 && Math.abs(p.y - 558) <= 1);
  assert.deepEqual(C.toScreen(99999, -5, shot, bounds), { x: 1727, y: 0 }, "kept on the screen");
  const q = C.toShot(p.x, p.y, shot, bounds);
  assert.ok(Math.abs(q.x - 686) <= 1 && Math.abs(q.y - 443) <= 1);
  assert.equal(C.toShot(-1, 0, shot, bounds), null);
  assert.equal(C.rectToShot({ x: 2000, y: 0, width: 10, height: 10 }, shot, bounds), null);
});
test("CU-keys1 keys and shortcuts", () => {
  assert.deepEqual(C.parseKeys("cmd+shift+s"), { mods: ["cmd", "shift"], key: "s" });
  assert.deepEqual(C.parseKeys("Return"), { mods: [], key: "return" });
  assert.deepEqual(C.parseKeys("ctrl+Page_Down"), { mods: ["ctrl"], key: "pagedown" });
  assert.deepEqual(C.parseKeys("F12"), { mods: [], key: "f12" });
  assert.match(C.parseKeys("hyper+x").error, /not a modifier/);
  assert.match(C.parseKeys("").error, /Give one key/);
});

// ── THE STEPS, WITH FAKES ──
function rig({ mode = "limited", apps = ["Notes"], blocked, front = { name: "Notes" }, at = null, elements = [], platform = "darwin" } = {}) {
  const did = [], shows = [];
  let settings = { mode, apps, ...(blocked ? { blocked } : {}) };
  let countdownGo = true;
  const native = {
    frontApp: async () => front,
    appAt: async () => at || front,
    windows: async () => [{ name: "1Password", x: 10, y: 10, width: 100, height: 100 }, { name: "Notes", x: 200, y: 0, width: 400, height: 300 }],
    click: async (...a) => { did.push(["click", ...a]); },
    type: async (t) => { did.push(["type", t]); },
    key: async (...a) => { did.push(["key", ...a]); },
    scroll: async (...a) => { did.push(["scroll", ...a]); },
    drag: async (...a) => { did.push(["drag", ...a]); },
    openApp: async (n) => { did.push(["open", n]); },
    elements: async () => ({ elements }),
  };
  const masks = [];
  const capture = async ({ mask }) => { masks.push(mask); return { type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } }; };
  const overlay = { show: (o) => shows.push(o), hide: () => shows.push(null), countdown: async () => countdownGo, cancelCountdown: () => {}, draw: (o) => did.push(["draw", o]) };
  const comp = R.makeComputer({ settings: () => settings, native, capture, overlay, isSelf: (a) => /go farther/i.test(a && a.name), selfRects: () => [{ x: 0, y: 900, width: 50, height: 50 }], sleep: async () => {}, settleMs: 0, riskyMs: 0, platform });
  return { comp, did, shows, masks, set: (s) => { settings = s; }, stopCountdown: () => { countdownGo = false; } };
}
test("CU-run1 off by default: no step is done", async () => {
  const { comp, did } = rig({ mode: "none" });
  const r = await comp.act("chat1", "click", { x: 1, y: 1 });
  assert.equal(r.ok, false); assert.match(r.error, /^App access is set to None\. You can change it in Screen control → App access\.$/); assert.deepEqual(did, []);
});
test("CU-run2 the first look covers Go Farther and the blocked apps; a click needs one first and lands where it said", async () => {
  const { comp, did, masks } = rig();
  assert.match((await comp.act("c", "click", { x: 10, y: 10 })).error, /Look at the screen first/);
  const s = await comp.act("c", "look", {});
  assert.equal(s.ok, true); assert.equal(s.image.width, 1372);
  assert.match(s.text, /The screen now, 1372x887[\s\S]*The app in front: Notes/);
  assert.deepEqual(masks[0], [{ x: 0, y: 900, width: 50, height: 50 }, { x: 10, y: 10, width: 100, height: 100 }], "Go Farther and 1Password covered");
  const c = await comp.act("c", "click", { x: 686, y: 443 }, { label: "Budget chat" });
  assert.equal(c.ok, true); assert.ok(c.image, "the new view, to check it");
  const [, x, y, button, count] = did.find((d) => d[0] === "click");
  assert.ok(Math.abs(x - 864) <= 1 && Math.abs(y - 558) <= 1); assert.equal(button, "left"); assert.equal(count, 1);
  assert.equal(comp.holder().label, "Budget chat");
});
test("CU-run3 Limited: another app asks; Allow once until the turn ends; Always in this chat after it", async () => {
  const { comp, did } = rig({ front: { name: "Microsoft Excel" } });
  const r = await comp.act("c", "type", { text: "hi" });
  assert.equal(r.ok, false); assert.equal(r.ask.app, "Microsoft Excel"); assert.equal(r.ask.question, "Coder wants to use Microsoft Excel. Allow?");
  assert.equal(did.length, 0);
  comp.grant("c", "Microsoft Excel", "once");
  assert.equal((await comp.act("c", "type", { text: "hi" })).ok, true);
  assert.deepEqual(did.at(-1), ["type", "hi"]);
  comp.endTurn("c");
  assert.ok((await comp.act("c", "type", { text: "x" })).ask, "asks again next turn");
  comp.grant("c", "Microsoft Excel", "chat"); comp.endTurn("c");
  assert.equal((await comp.act("c", "type", { text: "x" })).ok, true, "always in this chat");
  comp.endTurn("c");
  assert.ok((await comp.act("other", "type", { text: "x" })).ask, "another chat asks for itself");
});
test("CU-run4 blocked and Go Farther's own window are refused, in Full too", async () => {
  const a = rig({ mode: "full", front: { name: "1Password 7" } });
  assert.match((await a.comp.act("c", "key", { keys: "cmd+c" })).error, /never-these list/);
  const b = rig({ mode: "full", front: { name: "Go Farther" } });
  assert.match((await b.comp.act("c", "type", { text: "yes" })).error, /Go Farther's own window/);
  assert.equal(a.did.length + b.did.length, 0);
});
test("CU-run5 one chat at a time: the second waits for the first's turn to end", async () => {
  const { comp, shows } = rig({ mode: "full" });
  await comp.act("a", "look", {}, { label: "Chat A" });
  let told = "";
  const second = comp.act("b", "look", {}, { label: "Chat B", waiting: (who) => { told = who; } });
  await new Promise((r) => setImmediate(r));
  assert.equal(told, "Chat A");
  assert.deepEqual(comp.waiting(), [{ who: "b", label: "Chat B" }]);
  assert.ok(shows.some((s) => s && s.label === "Chat A" && s.waiting.includes("Chat B")), "the tag says who waits");
  comp.endTurn("a");
  assert.equal((await second).ok, true);
  assert.equal(comp.holder().who, "b");
  comp.forget("b"); assert.equal(comp.holder(), null);
  assert.equal(shows.at(-1), null, "the border goes");
});
test("CU-run6 the person clicks: paused until they say to go on", async () => {
  const { comp } = rig({ mode: "full" });
  await comp.act("c", "look", {});
  assert.equal(comp.mouse(100, 100, Date.now() + 5000), false, "a move");
  assert.equal(comp.mouse(400, 400, Date.now() + 6000), false, "a move far away: still not taking over");
  assert.equal(comp.mouse(NaN, NaN, Date.now() + 6000, true), true, "a click");
  const r = await comp.act("c", "click", { x: 5, y: 5 });
  assert.match(r.error, /took over the mouse/);
  assert.equal(comp.resume("c"), true);
  assert.equal((await comp.act("c", "click", { x: 5, y: 5 })).ok, true);
});
test("CU-run7 a send waits with a Stop; stopping refuses the rest of the turn; Esc twice stops", async () => {
  const x = rig({ mode: "full", elements: [{ name: "Send", role: "button", x: 100, y: 100, width: 40, height: 20 }] });
  await x.comp.act("c", "look", {});
  const list = await x.comp.act("c", "list_elements", {});
  assert.match(list.text, /1\. button "Send" at \d+,\d+/);
  x.stopCountdown();
  const r = await x.comp.act("c", "click", { element: 1 });
  assert.match(r.error, /stopped this step/);
  assert.ok(!x.did.some((d) => d[0] === "click"), "not clicked");
  assert.match((await x.comp.act("c", "look", {})).error, /stopped/);
  x.comp.endTurn("c");
  assert.equal((await x.comp.act("c", "look", {})).ok, true, "the next turn may");
  assert.equal(x.comp.escape(1000), false); assert.equal(x.comp.escape(1300), true);
  assert.equal(x.comp.stopped(), "c");
});
test("CU-run8 keys, scroll, drag, open_app, wait and show_on_screen", async () => {
  const { comp, did } = rig({ mode: "full" });
  await comp.act("c", "look", {});
  assert.equal((await comp.act("c", "key", { keys: "cmd+s" })).ok, true);
  assert.deepEqual(did.at(-1), ["key", ["cmd"], "s", 1]);
  assert.match((await comp.act("c", "key", { keys: "nope+s" })).error, /modifier/);
  assert.equal((await comp.act("c", "scroll", { direction: "up" })).ok, true);
  assert.deepEqual(did.at(-1).slice(3), [0, -5]);
  assert.equal((await comp.act("c", "drag", { x: 0, y: 0, to_x: 100, to_y: 100 })).ok, true);
  assert.equal(did.at(-1)[0], "drag");
  assert.equal((await comp.act("c", "open_app", { name: "Calculator" })).ok, true);
  assert.deepEqual(did.at(-1), ["open", "Calculator"]);
  assert.match((await comp.act("c", "wait", { seconds: 1 })).error, /no computer tool/, "no wait tool: look waits");
  assert.equal((await comp.act("c", "show_on_screen", { x: 10, y: 10, label: "here" })).ok, true);
  assert.equal(did.at(-1)[0], "draw");
  assert.match((await comp.act("c", "type", { text: "x".repeat(5000) })).error, /too much/);
  assert.match((await comp.act("c", "rm_rf", {})).error, /no computer tool/);
});

// ── THE SYSTEM HELPER ──
test("CU-native1 Mac and Windows have a helper; other systems say so; the scripts are unpacked from the app", async () => {
  const calls = [];
  const n = N.makeNative({ platform: "darwin", dir: "/x", run: async (op, args) => { calls.push([op, args]); return op === "frontApp" ? { name: "Notes" } : {}; } });
  assert.deepEqual(await n.frontApp(), { name: "Notes" });
  await n.click(1, 2, "left", 2, ["cmd"]);
  assert.equal(calls.at(-1)[0], "click");
  const l = N.makeNative({ platform: "linux", dir: "/x" });
  await assert.rejects(() => l.frontApp(), /Mac and Windows/);
  assert.equal(N.scriptPath("/A/resources/app.asar", "computer-mac.jxa").replace(/\\/g, "/"), "/A/resources/app.asar.unpacked/computer-mac.jxa");
  const jxa = read("computer-mac.jxa"), ps = read("computer-win.ps1");
  for (const op of ["frontApp", "windows", "appAt", "click", "drag", "scroll", "key", "type", "openApp", "elements"]) { assert.match(jxa, new RegExp('"' + op + '"|' + op + ":"), "mac " + op); assert.match(ps, new RegExp("'" + op + "'|\"" + op + "\""), "win " + op); }
  assert.match(ps, /IsPassword/, "Windows skips password fields");
});

// ── THE VOICE ──
// (Changed 2026-12-19: only the voice uses the screen. The chats' copies are gone from container/, so their names are free there.
//  Changed 2026-12-20: the voice is the middleman; the screen Model does the steps, and the voice keeps only the person's
//  answers for it: allow_app and resume_computer.)
test("CU-voice1 the person's two answers for computer control (allow_app, resume_computer) are computer-tools.js's ops, reached through answer_screen_task; no steps", () => {
  const chat = C.CHAT_TOOL_NAMES;
  // (2026-12-20: no longer the voice's tools; answer_screen_task calls them, screen-agent.js.)
  assert.deepEqual(TT.VOICE_COMPUTER_OPS, ["allow_app", "resume_computer"]);
  assert.equal(TT.VOICE_COMPUTER_DEFS, undefined);
  // Never the name of one of Coder's own tools (container/*.mjs), nor of the voice's other tools.
  const dir = new URL("../../container/", import.meta.url), coder = new Set();
  for (const f of readdirSync(dir)) if (/\.mjs$/.test(f)) for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/\bname:\s*["']([A-Za-z_][A-Za-z0-9_]*)["']|fn\(\s*"([a-z_0-9]+)"/g)) coder.add(m[1] || m[2]);
  for (const n of chat) assert.ok(!coder.has(n), "Coder's chats no longer have " + n);
  for (const n of TT.VOICE_COMPUTER_OPS) { assert.ok(!coder.has(n), n + " clashes"); assert.ok(!VT.voiceToolNames().includes(n), n); }
  for (const n of chat) assert.ok(!VT.voiceToolNames().includes(n + "2"), n + "2 is not the voice's");
});
test("CU-voice2 the screen Model's question is asked out loud, then the allow answer; the resume answer; a step name is no tool", async () => {
  const { comp, did } = rig({ front: { name: "Microsoft Excel" } });
  const v0 = TT.makeVoiceComputer(comp);
  // (2026-12-19: the person's answer counts when they spoke after the question: the overlay's heardAt, handed in by main.js.)
  const v = async (n, a) => { await new Promise((r) => setTimeout(r, 2)); return v0(n, a, { personSpokeAt: Date.now() }); };
  const a = await comp.act("voice", "type", { text: "hi" });
  assert.equal(a.ask.question, "Go Farther wants to use Microsoft Excel. Allow?");
  v0.expectAllow(a.ask.app, { then: "continue_screen_task" });
  assert.match(JSON.parse(await v("allow_app", { app: "Microsoft Excel", answer: "deny" })).note, /won't use/);
  // (A deny answers that question: it is asked again before an allow counts. Audit 2026-12-18.)
  assert.match(JSON.parse(await v("allow_app", { app: "Microsoft Excel", answer: "once" })).error, /No app is waiting/);
  v0.expectAllow("Microsoft Excel", { then: "continue_screen_task" });
  JSON.parse(await v("allow_app", { app: "Microsoft Excel", answer: "once" }));
  assert.equal((await comp.act("voice", "type", { text: "hi" })).ok, true);
  assert.deepEqual(did.at(-1), ["type", "hi"]);
  assert.equal(JSON.parse(await v("resume_computer", {})).ok, true, "nothing paused: an ok (2026-12-18, the owner's Mac: a failure made the voice give up)");
  assert.match(JSON.parse(await v("click2", { x: 1, y: 1 })).error, /no tool named click2/);
  // Through voice-tools.js (2026-12-20): the old answer names are no tools; answer_screen_task goes to the screen helper.
  const t = VT.makeVoiceTools({});
  for (const n of ["allow_app", "resume_computer", "continue_screen_task"]) assert.match(String(await t.run(n, { app: "x", answer: "once" })), /no tool named/, n);
  assert.match(String(await t.run("answer_screen_task", { allow: "once" })), /App access is set to None/);
  assert.match(String(await t.run("click2", { x: 1, y: 1 })), /no tool named click2/);
  let got = null;
  const t2 = VT.makeVoiceTools({ screen: async (n, x) => { got = [n, x]; return "{\"ok\":true}"; } });
  assert.equal(await t2.run("answer_screen_task", {}), "{\"ok\":true}");
  assert.deepEqual(got, ["answer_screen_task", {}]);
  assert.match(String(await t2.run("look2", {})), /no tool named look2/);
});

// ── THE KEY WATCHER, SHARED ──
test("CU-hook1 voice mode and computer control share one watcher; it stops when neither needs it", () => {
  let starts = 0, stops = 0;
  const fake = { on() {}, removeListener() {}, start() { starts++; }, stop() { stops++; } };
  const hub = H.makeHookHub(() => ({ uIOhook: fake }));
  hub.uIOhook.start(); hub.uIOhook.start();
  assert.equal(starts, 1); assert.equal(hub.users(), 2);
  hub.uIOhook.stop(); assert.equal(stops, 0);
  hub.uIOhook.stop(); assert.equal(stops, 1); assert.equal(hub.running(), false);
});

// ── THE RUNNER'S CHANNEL AND THE APP ──
test("CU-wire1 a chat's computer steps go through the app, never the network; the app is wired", () => {
  const local = read("local.js"), main = read("main.js"), pre = read("preload.js"), pkg = JSON.parse(read("package.json"));
  assert.match(local, /m\.type === "computer"/);
  assert.match(local, /type: "computerReply"/);
  assert.match(main, /onComputer: \(o\) => computerForChat\(o\)/, "(2026-12-19: still wired, to refuse a chat's step)");
  assert.match(main, /setContentProtection\(true\)/, "the border and tag stay out of the screen feed");
  assert.match(main, /setIgnoreMouseEvents\(true, \{ forward: true \}\)/);
  for (const ch of ["computer:settings", "computer:save", "computer:askAccess", "computer:openSettings"]) assert.match(main, new RegExp('"' + ch + '", allowed'), ch);
  for (const ch of ["computer:stop", "computer:resume", "computer:countdownDone"]) assert.match(main, new RegExp('"' + ch + '", \\(e'), ch);
  assert.match(pre, /computer: \{[\s\S]*askAccess/);
  for (const f of ["computer.js", "computer-run.js", "computer-native.js", "computer-shot.js", "computer-feed.js", "computer-tools.js", "computer-overlay.html", "computer-overlay.js", "computer-preload.js", "computer-mac.jxa", "computer-win.ps1", "hook-hub.js"]) assert.ok(pkg.build.files.includes(f), f);
  for (const f of ["computer-mac.jxa", "computer-win.ps1"]) assert.ok(pkg.build.asarUnpack.includes(f), f);
  assert.match(pkg.build.mac.extendInfo.NSAppleEventsUsageDescription, /computer control/);
  for (const f of ["computer.js", "computer-run.js", "computer-tools.js", "computer-overlay.html", "computer-overlay.js"]) assert.doesNotMatch(read(f), /Claude|Anthropic|\p{Extended_Pictographic}/u, f);
  assert.match(read("computer-overlay.html"), /Esc to stop/);
});
test("CU-notes the release notes tell of computer control", () => {
  const { loadNotes, NOTES_DIR } = require("../whats-new.js");
  const n = loadNotes(NOTES_DIR).find((x) => x.version === "0.1.66");
  assert.ok(n.new.some((t) => /Computer control/.test(t)));
});

// ── THE SCREEN FEED (owner, 2026-12-17: "add it with the video only, not the screenshots") ──
const FD = require("../computer-feed.js");
/** A screen whose tiny picture the test changes, and the frames made from it. */
function screenRig() {
  let px = 10, made = 0;
  const probe = async () => new Uint8Array(64).fill(px);
  const frame = async ({ grid } = {}) => ({ type: "jpeg", data: "F" + (++made), width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, grid: !!grid });
  return { probe, frame, paint: (v) => { px = v; }, made: () => made };
}
test("CU-feed1 the cheap diff: a real change counts, a flicker doesn't; the model's flag picks frames or live video", () => {
  assert.equal(FD.probeDiff(Uint8Array.of(0, 0, 0, 0), Uint8Array.of(0, 0, 0, 4)), 1);
  assert.equal(FD.probeDiff(Uint8Array.of(1), null), Infinity);
  assert.equal(FD.probeDiff(Uint8Array.of(1, 2), Uint8Array.of(1)), Infinity);
  assert.ok(FD.CHANGE_MIN > 1);
  assert.equal(FD.feedMode({ id: "grok-4.7" }), "frames");
  assert.equal(FD.feedMode(null), "frames");
  assert.equal(FD.feedMode({ liveVideo: true }), "live-video");
  assert.deepEqual(FD.FEED_MODES, ["frames", "live-video"]);
});
test("CU-feed2 frames mode: a caller gets the newest frame only when the screen changed since its last one", async () => {
  const r = screenRig();
  const f = FD.makeFeed({ probe: r.probe, frame: r.frame });
  const a = await f.view("chat1");
  assert.equal(a.frame.data, "F1");
  assert.deepEqual(await f.view("chat1"), { same: true, seq: a.seq }, "unchanged: no frame made");
  assert.equal(r.made(), 1);
  assert.equal((await f.view("chat2")).frame.data, "F2", "another caller gets its own first frame");
  r.paint(200);
  const b = await f.view("chat1");
  assert.equal(b.frame.data, "F3"); assert.ok(b.seq > a.seq);
  r.paint(201); // (a flicker)
  assert.equal((await f.view("chat1")).same, true);
  assert.equal((await f.view("chat1", { grid: true })).frame.grid, true, "a grid is always drawn fresh");
});
test("CU-feed3 it watches only while someone holds the computer; look can wait for a change", async () => {
  const r = screenRig();
  const ticks = [];
  const f = FD.makeFeed({ probe: r.probe, frame: r.frame, setI: (fn, ms) => { ticks.push(ms); return { fn }; }, clearI: () => ticks.push("stop") });
  assert.equal(f.running(), false);
  f.hold(true); assert.equal(f.running(), true); assert.equal(ticks[0], Math.round(1000 / FD.FPS));
  f.hold(false); assert.equal(f.running(), false); assert.equal(ticks.at(-1), "stop");
  await f.view("c");
  const w = f.waitChange("c", 5000);
  r.paint(90); await f.tick();
  assert.equal(await w, true);
  const keep = setTimeout(() => {}, 1000);
  assert.equal(await f.waitChange("c", 30), true, "already changed since c's last frame");
  await f.view("c");
  assert.equal(await f.waitChange("c", 30), false, "nothing changed");
  clearTimeout(keep);
  f.stop();
});
test("CU-feed4 live-video mode: a viewer gets every changed frame as it comes, and stopping it stops the feed", async () => {
  const r = screenRig();
  const f = FD.makeFeed({ probe: r.probe, frame: r.frame, setI: () => ({}), clearI: () => {} });
  const got = [];
  const stop = f.stream((x) => got.push(x));
  assert.equal(f.running(), true);
  await f.tick(); // (the first look: a frame)
  await f.tick(); // (nothing changed: none)
  r.paint(150); await f.tick();
  assert.deepEqual(got.map((x) => x.data), ["F1", "F2"]);
  assert.ok(got[1].seq > got[0].seq);
  stop();
  assert.equal(f.running(), false); assert.equal(f.viewers(), 0);
});
test("CU-feed5 the steps use the feed: no screenshot tool, look shows the screen or says it didn't change, a step's view comes back only when changed", async () => {
  const r = screenRig();
  const native = { frontApp: async () => ({ name: "Notes" }), appAt: async () => ({ name: "Notes" }), windows: async () => [], click: async () => { r.paint(222); }, type: async () => {} };
  const comp = R.makeComputer({ settings: () => ({ mode: "full" }), native, capture: async (o) => r.frame(o), probe: r.probe, sleep: async () => {}, settleMs: 0, feedOpts: { setI: () => ({}), clearI: () => {} } });
  assert.match((await comp.act("c", "screenshot", {})).error, /no computer tool/);
  const a = await comp.act("c", "look", {});
  assert.ok(a.image); assert.match(a.text, /The screen now/);
  const b = await comp.act("c", "look", {});
  assert.equal(b.image, undefined); assert.match(b.text, /hasn't changed since your last view/);
  const c = await comp.act("c", "click", { x: 10, y: 10 });
  assert.ok(c.image, "the click changed the screen: its new view"); assert.match(c.text, /Check in the view that it worked/);
  const d = await comp.act("c", "type", { text: "x" });
  assert.equal(d.image, undefined, "typing changed nothing on this fake screen: no frame");
  // Look with seconds waits for the change.
  setTimeout(() => { r.paint(5); comp.feed.tick(); }, 20);
  const e = await comp.act("c", "look", { seconds: 2 });
  assert.match(e.text, /The screen changed/); assert.ok(e.image);
  // The feed runs while the chat holds the computer.
  assert.equal(comp.feed.running(), true);
  comp.endTurn("c"); assert.equal(comp.feed.running(), false);
  // Live video through the same feed.
  const seen = [];
  const stop = comp.watch((x) => seen.push(x));
  assert.equal(comp.feed.running(), true);
  r.paint(77); await comp.feed.tick();
  assert.ok(seen.length >= 1); stop();
  assert.equal(comp.feed.running(), false);
});
// (Changed 2026-12-19: only the voice uses the screen. A chat's runner gets no live video: its "watch" is refused, CU-chat1.)
test("CU-feed6 the app wires the feed: the probe, and the frame's sizes; no live video to a chat's runner", () => {
  const main = read("main.js"), local = read("local.js"), shot = read("computer-shot.js"), pkg = JSON.parse(read("package.json"));
  assert.match(main, /probe: SF \? null : makeProbe\(/); // (SF: the test-only stand-in screen, screen-fake.js, 2026-12-21)
  assert.doesNotMatch(main, /if \(op === "watch"\)/); assert.match(main, /if \(op === "unwatch"\) return true;/);
  assert.match(local, /push: \(frame\) => \{ try \{ child\.send\(\{ type: "computerFrame", frame \}\)/);
  assert.match(shot, /PROBE_W = 64, PROBE_H = 40/);
  assert.ok(pkg.build.files.includes("computer-feed.js"));
  assert.doesNotMatch(read("computer-feed.js"), /Claude|Anthropic/);
  assert.ok(!C.CHAT_TOOL_NAMES.includes("screenshot") && !C.CHAT_TOOL_NAMES.includes("wait"));
});
