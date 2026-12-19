// AUDIT 2026-12-18, COMPUTER CONTROL AND TERMINALS: typing into a terminal runs commands, and Manual's cards, Auto's checker and
// the deny rules never see keystrokes. So a terminal or script runner is asked about for every typed text and key press, even on
// Full and on the Limited list, with the text shown; looking and clicking there need this turn's answer; never "always".
// Desktop side held here too (it has no browser or Mac needed). No model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as CC from "../container/coder-computer.mjs";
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
  //  or clicking in it never lets the next typed text through.)
  assert.match(run, /if \(C\.isShell\(app\)\) \{ const ok = grantsOf\(who\)\.give\(app, "once"\); return typing \? grantsOf\(who\)\.give\(app, "step"\) : ok; \}/);
  assert.match(run, /C\.decide\(\{ settings: s, app, grants: grantsOf\(who\), self: !!isSelf\(app\), step: name \}\)/);
  assert.match(run, /ask: \{ app: d\.app, question: d\.why, step: name, \.\.\.\(d\.shell \? \{ shell: true \} : \{\}\) \}/, "the ask names its step (2026-12-19)");
});

test("CS5 the card shows what would be typed, offers only 'Allow this step' or Deny, and the grant given is once even if 'always' was said", async () => {
  const card = CC.computerCard("c1", "Terminal", { shell: true, step: "type", args: { text: "rm -rf ~/old" } });
  assert.equal(card.shell, true); assert.match(card.what, /type \u201crm -rf ~\/old\u201d in Terminal\. Allow\?/); assert.match(card.why, /nothing can check/);
  assert.match(CC.computerCard("c2", "iTerm2", { shell: true, step: "key", args: { key: "cmd+q" } }).what, /press cmd\+q in iTerm2/);
  assert.equal(CC.computerCard("c3", "Excel").what, "Coder wants to use Excel. Allow?", "an ordinary app's card is as before");
  assert.match(read("../public/coder.js"), /e\.shell \? \[\['yes', 'Allow this step'\], \['no', 'Deny'\]\] : \[\['yes', 'Allow once'\], \['always', 'Always in this chat'\], \['no', 'Deny'\]\]/);
  const grants = [], asked = [];
  let n = 0;
  const hub = { act: async () => (++n === 1 ? { ok: false, ask: { app: "Terminal", question: "q", shell: true } } : { ok: true, text: "typed" }), grant: async (app, scope) => { grants.push([app, scope]); } };
  const r = await CC.computerCall("type", { text: "ls" }, { hub, ask: async (app, more) => { asked.push(more); return { choice: "always" }; } });
  assert.equal(r.failed, false); assert.deepEqual(grants, [["Terminal", "once"]], "'always' is not passed on for a terminal");
  assert.deepEqual(asked[0], { shell: true, step: "type", args: { text: "ls" } });
  grants.length = 0; n = 0;
  const hub2 = { ...hub, act: async () => (++n === 1 ? { ok: false, ask: { app: "Excel", question: "q" } } : { ok: true, text: "ok" }) };
  await CC.computerCall("click", {}, { hub: hub2, ask: async () => ({ choice: "always" }) });
  assert.deepEqual(grants, [["Excel", "chat"]], "an ordinary app's 'always' is as before");
});
