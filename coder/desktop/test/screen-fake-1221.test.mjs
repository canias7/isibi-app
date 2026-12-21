// THE STAND-IN SCREEN, FOR TESTS ONLY (2026-12-21, owner: "before u fix those, first, test it on ur side"): screen-fake.js lets
// the voice's screen tasks be tried live on a Linux test machine. It must never be on in an app people use.
//   SF-off     off by default: only GOFARTHER_FAKE_SCREEN=1 in an app run from source turns it on; never a packaged app
//   SF-pack    screen-fake.js isn't in the packaged app's files, and main.js loads it only behind that switch
//   SF-run     with the real screen-agent.js and computer-run.js: "Allow?" for Claude first, then it opens Claude, clicks the
//              message box, types the text and finishes "not sent"; nothing is sent
//   SF-ask     a task with no text to type asks the person what to type; their answer is typed
//   SF-pause   a click while it works pauses the task (the person took over)
//   SF-words   the text and the app read from a task's words
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const SF = require("../screen-fake.js");
const SA = require("../screen-agent.js");
const R = require("../computer-run.js");
const { makeVoiceComputer } = require("../computer-tools.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("SF-off: off unless GOFARTHER_FAKE_SCREEN=1 in an app run from source", () => {
  assert.equal(SF.fakeScreenOn({ packaged: false, env: {} }), false);
  assert.equal(SF.fakeScreenOn({ packaged: false, env: { GOFARTHER_FAKE_SCREEN: "0" } }), false);
  assert.equal(SF.fakeScreenOn({ packaged: true, env: { GOFARTHER_FAKE_SCREEN: "1" } }), false);
  assert.equal(SF.fakeScreenOn({ packaged: undefined, env: { GOFARTHER_FAKE_SCREEN: "1" } }), false);
  assert.equal(SF.fakeScreenOn({}), false);
  assert.equal(SF.fakeScreenOn({ packaged: false, env: { GOFARTHER_FAKE_SCREEN: "1" } }), true);
});

test("SF-pack: not packaged; main.js loads it only behind the switch", () => {
  const pkg = JSON.parse(src("package.json"));
  assert.ok(!pkg.build.files.some((f) => /screen-fake/.test(f)), "screen-fake.js is not in the packaged files");
  const main = src("main.js");
  const loads = main.split("\n").filter((l) => l.includes("screen-fake"));
  assert.ok(loads.length >= 1);
  for (const l of loads.filter((x) => x.includes("require("))) assert.match(l, /!app\.isPackaged && process\.env\.GOFARTHER_FAKE_SCREEN === "1"|FAKE_SCREEN \?/);
  assert.match(main, /const FAKE_SCREEN = !app\.isPackaged && process\.env\.GOFARTHER_FAKE_SCREEN === "1"/);
  assert.match(main, /native: fakeNative \|\| compNative/);
  assert.match(main, /callModel: SF \? SF\.makeFakeModel/);
});

const quick = async () => {};
function rig({ mode = "limited" } = {}) {
  const native = SF.makeFakeNative({ stepMs: 0, sleep: quick });
  const comp = R.makeComputer({ settings: () => ({ mode, apps: [] }), native, capture: SF.makeFakeCapture(), platform: "darwin", sleep: quick, settleMs: 0, riskyMs: 0 });
  const voice = makeVoiceComputer(comp);
  const reports = [];
  let before = null;
  const callModel0 = SF.makeFakeModel({ thinkMs: 0, sleep: quick });
  const callModel = async (o) => { if (before) await before(); return callModel0(o); };
  const agent = SA.makeScreenAgent({ comp, voice, callModel, report: (r) => reports.push(r), progressGapMs: 0 });
  return { native, comp, voice, agent, reports, setBefore: (f) => { before = f; } };
}

test("SF-run: Allow? for Claude, then it types into the message box and doesn't send", async () => {
  const { native, agent } = rig();
  let r = await agent.runTask({ task: "Type 'hello from the voice' into Claude" });
  assert.equal(r.state, "waiting");
  assert.equal(r.needs, "allow");
  assert.equal(r.question, "Go Farther wants to use Claude. Allow?");
  const spoke = Date.now() + 5;
  await new Promise((ok) => setTimeout(ok, 10));
  const out = JSON.parse(await agent.tool("answer_screen_task", { allow: "once" }, { personSpokeAt: spoke }));
  assert.equal(out.ok, true);
  for (let i = 0; i < 50 && agent.busy(); i++) await new Promise((ok) => setTimeout(ok, 5));
  const st = agent.status();
  assert.equal(st.state, "done");
  assert.equal(st.result, "Typed 'hello from the voice' into Claude's message box; not sent.");
  const claude = native.state().apps.find((a) => a.name === "Claude");
  assert.equal(claude.box, "hello from the voice");
  assert.deepEqual(claude.sent, []);
});

test("SF-ask: no text in the task: it asks what to type, and types the answer", async () => {
  const { native, agent } = rig({ mode: "full" });
  const r = await agent.runTask({ task: "Type into Claude something I'm gonna tell you" });
  assert.equal(r.state, "waiting");
  assert.equal(r.needs, "answer");
  assert.equal(r.question, "What should I type into Claude?");
  await new Promise((ok) => setTimeout(ok, 5));
  const out = JSON.parse(await agent.tool("answer_screen_task", { answer: "flights to Miami" }, { personSpokeAt: Date.now() }));
  assert.equal(out.ok, true);
  for (let i = 0; i < 50 && agent.busy(); i++) await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(native.state().apps.find((a) => a.name === "Claude").box, "flights to Miami");
});

test("SF-pause: a click while it works pauses the task", async () => {
  const { comp, agent, setBefore } = rig({ mode: "full" });
  let n = 0;
  setBefore(async () => { if (++n === 3) comp.mouse(NaN, NaN, Date.now() + 10_000, true); });
  const r = await agent.runTask({ task: "Type 'hi' into Claude" });
  assert.equal(r.state, "waiting");
  assert.equal(r.needs, "resume");
  assert.ok(comp.paused("voice"));
});

test("SF-words: the text and the app from a task's words", () => {
  assert.equal(SF.appIn("Type hello into Claude"), "Claude");
  assert.equal(SF.textIn("Type 'hello there' into Claude"), "hello there");
  assert.equal(SF.textIn("Type hello there into Claude"), "hello there");
  assert.equal(SF.textIn("Type something into Claude"), "");
  assert.equal(SF.textIn("type into Claude something that I'm gonna tell you"), "");
  assert.equal(SF.wantsSend("Type hi into Claude and send it"), true);
  assert.equal(SF.wantsSend("Type hi into Claude"), false);
});

test("SF-words: an apostrophe isn't a quote; 'don't send' isn't a send", () => {
  assert.equal(SF.textIn("Open the Claude app (or switch to it if it's already open), click into its text input field, and type \"hello from the voice\" into it."), "hello from the voice");
  assert.equal(SF.textIn("Clear the box and type exactly: hello from the voice. Do not send it."), "hello from the voice");
  assert.equal(SF.textIn("Type 'hi there' into Claude"), "hi there");
  assert.equal(SF.wantsSend("Type hi into Claude. Do not send it."), false);
  assert.equal(SF.wantsSend("Type hi into Claude, don't send it"), false);
});

test("SF-words: no text named when the task only names the app, or says none was given", () => {
  assert.equal(SF.textIn("Type into Claude right now. The person did not specify what text to type, so open the Claude app."), "");
  assert.equal(SF.textIn("Type into Claude right now"), "");
});
