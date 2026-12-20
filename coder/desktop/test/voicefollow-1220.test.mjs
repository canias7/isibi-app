// FOUR FIXES FROM A LIVE VOICE → CODER TEST (owner-approved, 2026-12-20):
//   VF-title   a voice chat's title comes from the request only, never the "(The person's own words, as heard: …)" footnote,
//              with a typed chat's short-title rule; titles that already have the fragment are shown clean (list, chip, head)
//   VF-follow  when the voice starts a chat or "Talking in" changes, Coder's page goes to that chat; a minimized Coder stays
//              minimized; while Coder is off nothing opens, and it opens on that chat the next time
//   VF-tag     the "using your computer" tag and blue edge go when a step ends, every way: done, failed, thrown, refused, asked,
//              stopped (Esc), the line closing, the app quitting
//   VF-now     a one-line "what Coder is doing now" from the chat's events, no model call, first in read_chat2; never said unasked
// No network, no paid call, no Electron: the page's functions are taken from coder.js and run with stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const CW = require("../coder-window.js");
const L = require("../voice-logic.js");
const R = require("../computer-run.js");
const TT = require("../computer-tools.js");
const SA = require("../screen-agent.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const PAGE = readFileSync(new URL("../../public/coder.js", import.meta.url), "utf8");
const MAIN = src("main.js");

globalThis.fetch = async () => { throw new Error("a real network call was made in a test"); };

/** One declaration's whole text from coder.js: from `head` to its closing brace (the next "}" at its own two-space indent). */
function grab(head) {
  const i = PAGE.indexOf(head);
  assert.ok(i >= 0, "coder.js has " + head);
  if (/\{ [^\n]*\}$/.test(PAGE.slice(i, PAGE.indexOf("\n", i)))) return PAGE.slice(i, PAGE.indexOf("\n", i));
  const end = PAGE.indexOf("\n  }", i);
  return PAGE.slice(i, end + 4) + (head.startsWith("const") ? ";" : "");
}
const PAGE_FNS = new Function([
  grab("const firstTitle = (text) => {"), grab("function noHeard(text) {"), grab("function cleanTitle(t) {"),
  "const VM_NOW_MAX = 160;", grab("function vmNow(evs, running, cards) {"), grab("function vmStepLine(s) {"),
  grab("function vmAsked(x) {"), grab("function vmSaid(x) {"), grab("function vmTurnAnswer(evs, voiceText) {"), grab("function vmTurnDid(turn) {"),
  "return { firstTitle, noHeard, cleanTitle, vmNow };",
].join("\n"))();

const REQ = "Create a file called notes.txt that contains the text \"buy milk\".";
const SENT = L.addPersonWords(REQ, "make a notes file that says buy milk");

// ── VF-title ──
test("VF-title1 the title comes from the request only, with a typed chat's short-title rule", () => {
  assert.match(SENT, /\(The person's own words, as heard: /, "the voice's request carries the footnote");
  const t = PAGE_FNS.firstTitle(SENT);
  assert.equal(t, PAGE_FNS.firstTitle(REQ), "the same title as the request alone");
  assert.doesNotMatch(t, /person|heard|\(/);
  assert.ok(t.length <= 41, t);
  // (No full stop before the footnote: the footnote still never gets in.)
  const t2 = PAGE_FNS.firstTitle(L.addPersonWords("Start a todo app", "start a to-do app in react"));
  assert.equal(t2, "Start a todo app");
  // (vmStart titles the chat that way, never the request cut at 80 characters.)
  assert.match(PAGE, /const title = cleanTitle\(p\.title\) \|\| firstTitle\(text\) \|\| 'Untitled chat';/);
  assert.doesNotMatch(PAGE, /title: p\.title \|\| text\.slice\(0, 80\)/);
});

test("VF-title2 old titles with the footnote's fragment are shown clean: the list, the head, the voice's chip and menu", () => {
  const old = (REQ + "\n\n(The person's own words, as heard: make a notes file").slice(0, 80).replace(/\s+/g, " ");
  assert.match(old, /\(The person's$/);
  const page = PAGE_FNS.cleanTitle(old);
  assert.doesNotMatch(page, /person|\(/);
  assert.equal(page, PAGE_FNS.firstTitle(REQ));
  assert.equal(PAGE_FNS.cleanTitle("Fix the (login) page"), "Fix the (login) page", "other titles are left as they are");
  assert.match(PAGE, /const entryOf = \(m\) => \(\{ id: m\.id, repo: m\.repo, title: cleanTitle\(m\.title \|\| ''\),/);
  assert.match(PAGE, /const title = p \? \(cleanTitle\(p\.title\) \|\| 'New chat'\) : '';/);
  assert.match(PAGE, /title: String\(cleanTitle\(p\.title\) \|\| p\.name \|\| 'Untitled chat'\)/);
  // The voice's side.
  assert.equal(L.cleanTitle(old), "Create a file called notes.txt that contains the text \"buy milk\"");
  assert.equal(L.pillTitle({ chat: "c1", title: old }), "Create a file called notes.txt that contains the text \"buy milk\"");
  assert.equal(L.pickerRows([{ chat: "c1", title: old, status: "idle" }], "c1")[1].title, L.cleanTitle(old));
  assert.match(L.targetText({ chat: "c1", title: old }, null), /^You are talking in the chat "Create a file called notes\.txt that contains the text "buy milk"" \[c1\]/);
  assert.match(MAIN, /title: VL\.cleanTitle\(row\.title\) \|\| "Untitled chat"/);
  assert.match(MAIN, /title: VL\.cleanTitle\(c\.title \|\| ""\)/);
});

// ── VF-follow ──
/** Coder's window as a stand-in: open, minimized (hidden, Coder working) or off (gone). */
function fakeCoder(state = "open") {
  const w = { state, shown: [], pageChat: "", raised: 0 };
  const follow = CW.makeChatFollow({
    live: () => w.state !== "off",
    // (What the page's "show" op does: it changes chat; the window itself is never touched.)
    show: async (chat) => { w.shown.push(chat); w.pageChat = chat; return { ok: true }; },
  });
  return { w, follow };
}
test("VF-follow1 the voice starts a chat or switches Talking in: Coder's page goes to it", async () => {
  const { w, follow } = fakeCoder("open");
  assert.equal(await follow.follow("chatA"), true);
  assert.equal(w.pageChat, "chatA");
  assert.equal(await follow.follow("chatB"), true);
  assert.deepEqual(w.shown, ["chatA", "chatB"]);
  assert.equal(await follow.follow(""), false, "New chat: nothing to show");
  assert.equal(follow.pending(), "");
  // The wiring: a start (started) and a switch (another chat) both follow; the page op changes chat only.
  assert.match(MAIN, /if \(voiceTarget\.chat && \(was !== voiceTarget\.chat \|\| started\)\) voiceFollow\.follow\(voiceTarget\.chat\)/);
  assert.match(MAIN, /const voiceFollow = CW\.makeChatFollow\(\{ live: pageReady, show: \(chat\) => voicePage\.ask\("show", \{ chat \}\) \}\);/);
  assert.match(PAGE, /if \(op === 'show'\) \{ if \(!open\) await openProject\(id\); return \{ ok: true, \.\.\.\(open \? \{ already: true \} : \{\}\) \}; \}/);
});
test("VF-follow2 a minimized Coder switches behind the scenes and stays minimized", async () => {
  const { w, follow } = fakeCoder("min");
  assert.equal(await follow.follow("chatA"), true);
  assert.equal(w.pageChat, "chatA");
  assert.equal(w.state, "min", "still minimized");
  assert.equal(w.raised, 0);
  // (The page's show op never brings the window up, as the open_chat op's DESKTOP_VOICE.show does.)
  const showOp = PAGE.slice(PAGE.indexOf("if (op === 'show')"), PAGE.indexOf("if (op === 'open')"));
  assert.doesNotMatch(showOp, /DESKTOP_VOICE\.show|showWin|focus/);
  const fn = MAIN.slice(MAIN.indexOf("const voiceFollow"), MAIN.indexOf("\n", MAIN.indexOf("const voiceFollow")));
  assert.doesNotMatch(fn, /coderOpen|showWin|\.show\(\)|restore/);
});
test("VF-follow3 Coder off (✕): nothing opens; the logo's click opens it on that chat", async () => {
  const { w, follow } = fakeCoder("off");
  assert.equal(await follow.follow("chatA"), false);
  assert.deepEqual(w.shown, [], "nothing pops open");
  assert.equal(follow.pending(), "chatA");
  assert.equal(await follow.follow("chatB"), false);
  assert.equal(follow.pending(), "chatB", "the newest chat is kept");
  assert.equal(await follow.ready(), false, "still off");
  // The logo is clicked: the window is made, the page comes up and sends its news.
  w.state = "open";
  assert.equal(await follow.ready(), true);
  assert.deepEqual(w.shown, ["chatB"]);
  assert.equal(follow.pending(), "");
  assert.equal(await follow.ready(), false, "shown once");
  assert.match(MAIN, /ipcMain\.handle\("voice:event", allowed\(\(o\) => \{\n  if \(!o \|\| typeof o !== "object"\) return false;\n[^\n]*\n  voiceFollow\.ready\(\)/);
});
test("VF-follow4 a page that isn't ready yet (its chats not loaded) is tried again on its next news, a few times at most", async () => {
  let ok = false, asks = 0;
  const f = CW.makeChatFollow({ live: () => true, show: async () => { asks++; return ok ? { ok: true } : { error: "That chat isn’t on this computer." }; } });
  assert.equal(await f.follow("chatA"), false);
  assert.equal(f.pending(), "chatA");
  ok = true;
  assert.equal(await f.ready(), true);
  assert.equal(f.pending(), "");
  ok = false;
  await f.follow("gone");
  for (let i = 0; i < CW.FOLLOW_TRIES + 3; i++) await f.ready();
  assert.equal(f.pending(), "", "given up");
  assert.ok(asks <= CW.FOLLOW_TRIES + 3);
  assert.match(MAIN, /function pageReady\(\) \{ return !!win && !win\.isDestroyed\(\) && isAppRoute\(win\.webContents\.getURL\(\)\); \}/);
});

// ── VF-tag ──
function rig({ mode = "full", front = { name: "Notes", pid: 7 }, native: more = {} } = {}) {
  const seen = [];
  let t = 100_000;
  const native = {
    frontApp: async () => front, appAt: async () => front, windows: async () => [],
    click: async () => {}, type: async () => ({}), key: async () => {}, scroll: async () => {}, drag: async () => {}, openApp: async () => {},
    elements: async () => ({ elements: [] }), ...more,
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } });
  const overlay = { on: false, show() { this.on = true; seen.push("show"); }, hide() { this.on = false; seen.push("hide"); }, countdown: async () => true, cancelCountdown() {}, draw() {} };
  const comp = R.makeComputer({ settings: () => ({ mode, apps: mode === "limited" ? [] : [] }), native, capture, overlay, isSelf: (a) => /go farther/i.test(a && a.name), now: () => t, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  const voice = TT.makeVoiceComputer(comp, { now: () => t });
  return { comp, voice, overlay, seen, tick: (ms) => { t += ms; return t; }, now: () => t };
}
test("VF-tag1 a voice step that fails (not on Mac or Windows) lets go: the tag and the edge go", async () => {
  const none = () => Promise.reject(new Error("computer control works on Mac and Windows only"));
  const r = rig({ native: { click: none } });
  assert.equal(JSON.parse(await r.voice("look2", {})).ok, true);
  assert.equal(r.overlay.on, false);
  const out = JSON.parse(await r.voice("click2", { x: 10, y: 10 }));
  assert.equal(out.ok, false);
  assert.match(out.error, /Mac and Windows only/);
  assert.equal(r.comp.holder(), null);
  assert.equal(r.overlay.on, false);
  assert.ok(r.seen.includes("show"), "it showed while the step ran");
  assert.equal(r.seen.at(-1), "hide");
});
test("VF-tag2 every ending: done, thrown, refused, asked, and Esc (stop)", async () => {
  // Done.
  let r = rig();
  assert.equal(JSON.parse(await r.voice("look2", {})).ok, true);
  assert.equal(r.overlay.on, false, "done");
  // Thrown by the helper itself (not caught as a failed step).
  r = rig({ native: { frontApp: async () => { throw new Error("helper crashed"); } } });
  r.comp.act = ((act) => async (...a) => { await act(...a); throw new Error("boom"); })(r.comp.act.bind(r.comp));
  await assert.rejects(r.voice("look2", {}), /boom/);
  assert.equal(r.comp.holder(), null, "thrown");
  assert.equal(r.overlay.on, false);
  // Refused: Go Farther's own window.
  r = rig({ front: { name: "Go Farther", pid: 1 } });
  assert.equal(JSON.parse(await r.voice("type2", { text: "x" })).ok, false);
  assert.equal(r.overlay.on, false, "refused");
  // Asked: Limited, an app not on the list.
  r = rig({ mode: "limited", front: { name: "Microsoft Excel", pid: 5 } });
  assert.match(JSON.parse(await r.voice("type2", { text: "x" })).ask, /Allow\?/);
  assert.equal(r.overlay.on, false, "asked");
  // Esc twice while a step holds the computer (the screen helper's way).
  r = rig();
  await r.comp.act("voice", "look", {});
  assert.equal(r.overlay.on, true);
  r.comp.escape(r.tick(10)); r.comp.escape(r.tick(100));
  assert.equal(r.overlay.on, false, "Esc");
  // A pause (the person took the mouse) is kept after the step lets go: the next step is still refused.
  r = rig();
  await r.comp.act("voice", "look", {});
  r.tick(400); r.comp.mouse(10, 10, r.now()); assert.equal(r.comp.mouse(80, 80, r.tick(50)), true);
  assert.equal(r.comp.letGo("voice"), true);
  assert.equal(r.overlay.on, false);
  assert.ok(r.comp.paused("voice"), "still paused");
  assert.match(JSON.parse(await r.voice("look2", {})).error, /Paused/);
  assert.equal(r.overlay.on, false);
});
test("VF-tag3 the screen helper lets go when it waits for the person or ends, stopped included", async () => {
  const r = rig({ mode: "limited", front: { name: "Notes", pid: 7 } });
  let n = 0;
  const callModel = async () => (++n === 1 ? { output: [{ type: "function_call", call_id: "c1", name: "type", arguments: "{\"text\":\"hi\"}" }] } : { output: [{ type: "message", content: [{ type: "output_text", text: "done" }] }] });
  const a = SA.makeScreenAgent({ comp: r.comp, voice: r.voice, callModel, settings: () => ({ model: "grok-4.7", effort: "high" }), report: () => {}, now: r.now });
  const w = await a.runTask({ task: "type hi in Notes" });
  assert.equal(w.state, "waiting", "asked to use Notes");
  assert.equal(r.overlay.on, false, "waiting for the person: no tag");
  assert.equal(a.stop(), true);
  assert.equal(r.overlay.on, false);
  // A task that ends after holding the computer (stopped by stop_screen_task mid-run).
  const r2 = rig();
  let a2 = null;
  const cm2 = async () => { if (r2.comp.holder()) a2.stop(); return { output: [{ type: "function_call", call_id: "c" + Math.random(), name: "wait", arguments: "{\"seconds\":1}" }] }; };
  a2 = SA.makeScreenAgent({ comp: r2.comp, voice: r2.voice, callModel: cm2, settings: () => ({ model: "grok-4.7", effort: "high" }), report: () => {}, now: r2.now });
  const e2 = await a2.runTask({ task: "wait" });
  assert.equal(e2.state, "stopped");
  assert.equal(r2.comp.holder(), null);
  assert.equal(r2.overlay.on, false, "stopped by stop_screen_task: the tag goes too");
});
test("VF-tag4 the line closing and the app quitting let go; the voice's steps let go unless the screen helper runs", () => {
  assert.match(MAIN, /ipcMain\.on\("voice:lineClosed", \(e\) => \{ if \(fromVoice\(e\)\) voiceLetGo\(\); \}\);/);
  assert.match(MAIN, /function voiceLetGo\(\) \{ if \(compCtl && !screenRunning\(\)\) \{ try \{ compCtl\.letGo\("voice"\);/);
  assert.match(MAIN, /app\.on\("before-quit", \(\) => \{\n  if \(screenAgentCtl\) screenAgentCtl\.stop\(\);\n[^\n]*\n  try \{ if \(compCtl\) \{ compCtl\.letGo\("voice"\);[^\n]*compOverlay\.hide\(\);/);
  assert.match(src("voice-preload.js"), /lineClosed: \(\) => ipcRenderer\.send\("voice:lineClosed"\),/);
  const ov = src("voice-overlay.js");
  assert.match(ov, /function lineClosed\(\) \{ try \{ if \(app && typeof app\.lineClosed === "function"\) app\.lineClosed\(\);/);
  assert.match(ov, /ws\.onclose = \(\) => \{ if \(W\.ws === ws\) \{[^\n]*W\.line\.dropped\(\);[^\n]*lineClosed\(\); \} \};/, "dropped");
  assert.match(ov, /function hangUp\(\) \{[^\n]*if \(ws\) lineClosed\(\); \}/, "hung up");
  assert.match(ov, /W\.line\.lost\(\); S\.aiBusy = false;\n    try \{ if \(ws\) ws\.close\(\); \} catch \(e\) \{ \/\* gone \*\/ \}\n    lineClosed\(\);/, "lost");
  // (While the screen helper's task runs, a voice step doesn't take its hold away.)
  let gone = 0;
  const comp = { act: async () => ({ ok: true, text: "ok" }), letGo: () => { gone++; return true; } };
  return (async () => {
    await TT.makeVoiceComputer(comp, { helperRunning: () => true })("look2", {});
    assert.equal(gone, 0);
    await TT.makeVoiceComputer(comp)("look2", {});
    assert.equal(gone, 1);
  })();
});

// ── VF-now ──
test("VF-now1 the status line follows the chat's events, no model call, at most 160 characters", () => {
  const { vmNow } = PAGE_FNS;
  const asked = { type: "chatmsg", kind: "voice", text: "run the tests" };
  assert.equal(vmNow([], false, []), "Nothing has been asked in this chat yet");
  assert.equal(vmNow([asked], true, []), "Coder is now: thinking");
  const evs = [asked, { type: "bash", tool: "read", verb: "Read", command: "/repo/src/app.js" }, { type: "bash", tool: "bash", command: "npm test" }];
  assert.equal(vmNow(evs, true, []), "Coder is now: running `npm test` (step 2)");
  assert.equal(vmNow([...evs, { type: "bash", tool: "edit", verb: "Edited", path: "/repo/src/app.js" }], true, []), "Coder is now: editing app.js (step 3)");
  assert.equal(vmNow(evs, true, [{ kind: "permission", what: "Create notes.txt", pid: "p1" }]), "Coder is waiting for your OK: Create notes.txt");
  assert.equal(vmNow(evs, true, [{ kind: "plan", pid: "p2" }]), "Coder is waiting for your OK on its plan");
  assert.equal(vmNow([...evs, { type: "done", text: "Done: all 12 tests pass. Nothing else changed." }], false, []), "Coder finished: Done: all 12 tests pass.");
  assert.equal(vmNow([...evs, { type: "stopped" }], false, []), "Coder was stopped");
  assert.match(vmNow([...evs, { type: "error", text: "The model could not be reached." }], false, []), /^Coder stopped with an error: The model could not be reached\.$/);
  // (Only the latest turn: an older turn's steps don't count.)
  assert.equal(vmNow([...evs, { type: "done", text: "ok" }, { type: "user", text: "again" }, { type: "bash", tool: "bash", command: "ls" }], true, []), "Coder is now: running `ls` (step 1)");
  const long = vmNow([asked, { type: "bash", tool: "bash", command: "x".repeat(500) }], true, [{ kind: "permission", what: "y".repeat(500) }]);
  assert.ok(long.length <= 160, long.length);
  assert.ok(vmNow([asked, { type: "done", text: "z".repeat(900) }], false, []).length <= 160);
  // (Built here, from events: no call in it.)
  const body = grab("function vmNow(evs, running, cards) {") + grab("function vmStepLine(s) {");
  assert.doesNotMatch(body, /\bcall\(|\bfetch\(|ltCall|localCall|DESKTOP_VOICE|await /);
});
test("VF-now2 read_chat2 gives it first; every chat's state carries it; the voice uses it only when asked", () => {
  assert.match(PAGE, /return \{ now: st\.now, chat: id, title: st\.title, status: st\.status,/);
  assert.match(PAGE, /title: String\(cleanTitle\(p\.title\) \|\| p\.name \|\| 'Untitled chat'\)\.slice\(0, 120\), now: vmNow\(evs, running, cards\), status,/);
  const read = JSON.parse(JSON.stringify({ now: "Coder is now: running `npm test` (step 12)", chat: "c1", title: "t", status: "working" }));
  assert.equal(Object.keys(read)[0], "now");
  assert.match(L.INSTRUCTIONS, /When the person asks what Coder is doing \("what's it doing\?", "where is it at\?"\), call read_chat2 and answer at once from its now line, in your own short words; never bring it up unasked\./);
  // (No response.create for it: the page's watch still sends a chat only when its state or card changes, never its now line.)
  assert.match(PAGE, /const h = st\.status \+ '\|' \+ \(st\.card \? st\.card\.pid : ''\);/);
  assert.doesNotMatch(MAIN, /\.now\b[^\n]*response\.create|response\.create[^\n]*\.now\b/);
  assert.doesNotMatch(src("voice-overlay.js"), /\bnow line\b|\.now\)[^\n]*response\.create/);
});
