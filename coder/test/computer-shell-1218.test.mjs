// AUDIT 2026-12-18, COMPUTER CONTROL AND TERMINALS: typing into a terminal runs commands, and Manual's cards, Auto's checker and
// the deny rules never see keystrokes. So a terminal or script runner is asked about for every typed text and key press, even on
// Full and on the Limited list, with the text shown; looking and clicking there need this turn's answer; never "always".
// Desktop side held here too (it has no browser or Mac needed). No model calls.
// (Changed 2026-12-19: only the voice uses the screen. The chat's card and call (container/coder-computer.mjs) are gone; CS5
//  now checks the voice's side: its "always" for a terminal is still one step only.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../desktop/computer.js");
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const full = { mode: "full", apps: [], blocked: [] };
const limited = { mode: "limited", apps: ["Terminal", "Excel"], blocked: [] };

test("CS1 a terminal asks for every typed text and key press, on Full and on a Limited list that has it; other apps are unchanged", () => {
  for (const settings of [full, limited]) {
    for (const app of [{ name: "Terminal" }, { name: "iTerm2" }, { name: "Windows Terminal" }, "PowerShell", { name: "cmd", process: "cmd.exe" }, { name: "Warp" }]) {
      for (const step of ["type", "key"]) {
        const d = C.decide({ settings, app, step });
        assert.equal(d.verdict, "ask", JSON.stringify(app) + " " + step + " " + settings.mode);
        assert.equal(d.shell, true); assert.match(d.why, /runs commands/);
      }
    }
  }
  assert.equal(C.decide({ settings: full, app: { name: "Safari" }, step: "type" }).verdict, "allow");
  assert.equal(C.decide({ settings: limited, app: { name: "Excel" }, step: "type" }).verdict, "allow");
  assert.equal(C.decide({ settings: limited, app: { name: "Safari" }, step: "type" }).verdict, "ask", "Limited still asks about an unlisted app, as before");
  assert.equal(C.decide({ settings: { mode: "none" }, app: { name: "Terminal" }, step: "type" }).verdict, "off");
  assert.equal(C.decide({ settings: { mode: "full", blocked: ["Terminal"] }, app: { name: "Terminal" }, step: "type" }).verdict, "blocked", "blocking it still wins");
});

test("CS2 a web page about a terminal is not one (the window title is not looked at)", () => {
  assert.equal(C.isShell({ name: "Google Chrome", title: "Terminal commands - Stack Overflow" }), false);
  assert.equal(C.isShell({ name: "Terminal" }), true); assert.equal(C.isShell({ name: "Cloud Console" }), false);
});

test("CS3 an answer covers looking and clicking for the turn and ONE typed step; the step is used up; 'always' (a chat grant) never allows typing", () => {
  const g = C.makeGrants();
  const t = (step) => C.decide({ settings: full, app: { name: "Terminal" }, grants: g, step }).verdict;
  assert.equal(t("click"), "ask"); assert.equal(t("look"), "ask");
  g.give("Terminal", "once"); assert.equal(t("click"), "allow"); assert.equal(t("type"), "ask", "a turn's answer does not allow typing");
  g.give("Terminal", "step"); assert.equal(t("type"), "allow"); assert.equal(t("type"), "ask", "used up by the one step");
  g.give("Terminal", "chat"); assert.equal(t("key"), "ask", "'always in this chat' never allows typing in a terminal");
  g.give("Terminal", "step"); g.endTurn(); assert.equal(t("type"), "ask", "the turn's end forgets an unused step answer");
});

test("CS4 the desktop's grant for a terminal is 'this turn' plus one step, never longer; the step name goes to the decision; the ask says it is a terminal", () => {
  const run = read("../desktop/computer-run.js");
  // (Changed 2026-12-19: one step only when the question was about typing or a key in the terminal; an Allow asked for opening
  // (Changed 2026-12-20: the decision also gets `who`, so the voiceʼs asks say Go Farther.)
  //  or clicking in it never lets the next typed text through.)
  assert.match(run, /if \(C\.isShell\(app\)\) \{ const ok = grantsOf\(who\)\.give\(app, "once"\); return typing \? grantsOf\(who\)\.give\(app, "step"\) : ok; \}/);
  assert.match(run, /C\.decide\(\{ settings: s, app, grants: grantsOf\(who\), self: !!isSelf\(app\), step: name, who \}\)/);
  assert.match(run, /ask: \{ app: d\.app, question: d\.why, step: name, \.\.\.\(d\.shell \? \{ shell: true \} : \{\}\) \}/, "the ask names its step (2026-12-19)");
});

test("CS5 the voice's answer for a terminal: \"always\" still allows one typed step only; the page still reads an older chat's card", async () => {
  const R = require("../desktop/computer-run.js"), TT = require("../desktop/computer-tools.js");
  const native = { supported: true, frontApp: async () => ({ name: "Terminal", pid: 7 }), appAt: async () => ({ name: "Terminal", pid: 7 }), windows: async () => [{ name: "Terminal", pid: 7, x: 0, y: 0, width: 800, height: 600 }],
    type: async () => ({ method: "paste", field: null }), key: async () => {}, click: async () => {}, scroll: async () => {}, drag: async () => {}, openApp: async () => {}, activate: async () => {}, hideApp: async () => {}, elements: async () => ({ elements: [] }), stop() {} };
  const frame = { type: "jpeg", data: "AA==", width: 100, height: 60, seq: 1 };
  const comp = R.makeComputer({ settings: () => full, native, capture: async () => frame, probe: async () => null, overlay: { show() {}, hide() {}, countdown: async () => true, cancelCountdown() {}, draw() {} }, isSelf: () => false, selfRects: () => [], screen: () => ({ bounds: { x: 0, y: 0, width: 800, height: 600 } }) });
  let t = 0;
  const v0 = TT.makeVoiceComputer(comp);
  const v = async (n, a) => { t = Date.now() + 5; await new Promise((r) => setTimeout(r, 10)); return JSON.parse(await v0(n, a, { personSpokeAt: t })); };
  // (2026-12-20: the voice types nothing itself; the screen Model's step asks, as the caller "voice", and the voice answers.)
  const a = await comp.act("voice", "type", { text: "ls" });
  assert.match(String((a.ask && a.ask.question) || ""), /Terminal/, "asked first");
  v0.expectAllow(a.ask.app, { then: "continue_screen_task" });
  assert.equal((await v("allow_app", { app: "Terminal", answer: "always" })).ok, true);
  const one = await comp.act("voice", "type", { text: "ls" });
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.ok((await comp.act("voice", "type", { text: "rm -rf ~" })).ask, "the next typed text asks again: 'always' is one step in a terminal");
  assert.match(read("../public/coder.js"), /e\.shell \? \[\['yes', 'Allow this step'\], \['no', 'Deny'\]\] : \[\['yes', 'Allow once'\], \['always', 'Always in this chat'\], \['no', 'Deny'\]\]/);
});
