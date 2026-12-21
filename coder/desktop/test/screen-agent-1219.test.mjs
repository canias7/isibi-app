// THE VOICE'S SCREEN HELPER (owner, 2026-12-19; screen-agent.js): a model that sees the screen does the voice's screen tasks
// through the same computer control as the voice (caller "voice"). Its loop, its stops for the person (Allow?, its own
// questions, the mouse taken), its limits, the stop, its reports to the voice, its effort, its settings and the app's wiring.
// No network: the model and the system helper are fakes, and any real fetch fails the test (no paid call).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../computer-run.js");
const TT = require("../computer-tools.js");
const SA = require("../screen-agent.js");
const VT = require("../voice-tools.js");
const VL = require("../voice-logic.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// (No paid call: a real fetch anywhere in these tests fails.)
globalThis.fetch = async () => { throw new Error("a real network call was made in a test"); };

function rig({ mode = "limited", apps = ["Notes"], blocked, front = { name: "Notes", pid: 7 } } = {}) {
  const did = [];
  let fr = front;
  const native = {
    frontApp: async () => fr,
    appAt: async () => fr,
    windows: async () => [],
    click: async (...a) => { did.push(["click", ...a]); },
    type: async (t) => { did.push(["type", t]); },
    key: async (...a) => { did.push(["key", ...a]); },
    scroll: async (...a) => { did.push(["scroll", ...a]); },
    drag: async (...a) => { did.push(["drag", ...a]); },
    openApp: async (n) => { did.push(["open", n]); fr = { name: n, pid: 9 }; },
    elements: async () => ({ elements: [{ name: "Export", role: "button", x: 100, y: 100, width: 40, height: 20 }] }),
  };
  const capture = async () => ({ type: "jpeg", data: "PIXELS", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1372, height: 887 } });
  const overlay = { show() {}, hide() {}, countdown: async () => true, cancelCountdown() {}, draw() {} };
  const comp = R.makeComputer({ settings: () => ({ mode, apps, ...(blocked ? { blocked } : {}) }), native, capture, overlay, isSelf: (a) => /go farther/i.test(a && a.name), sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  let clock = Date.now();
  const now = () => clock;
  const voice = TT.makeVoiceComputer(comp, { now });
  return { comp, did, voice, now, tick: (ms) => { clock += ms; }, front: (f) => { fr = f; } };
}
/** A scripted model: each answer a list of tool calls [name, args] (or a string for words); records each request. */
function model(script, hooks = {}) {
  const asks = [];
  let n = 0;
  const callModel = async (req) => {
    asks.push(JSON.parse(JSON.stringify({ ...req, signal: undefined })));
    if (hooks.before) await hooks.before(asks.length, req);
    const step = script[Math.min(n++, script.length - 1)];
    if (typeof step === "string") return { output: [{ type: "message", content: [{ type: "output_text", text: step }] }] };
    return { output: step.map(([name, args], i) => ({ type: "function_call", call_id: "c" + n + "_" + i, name, arguments: JSON.stringify(args || {}) })) };
  };
  return { callModel, asks };
}
const agentOf = (r, m, more = {}) => {
  const reports = [];
  const a = SA.makeScreenAgent({ comp: r.comp, voice: r.voice, callModel: m.callModel, settings: () => ({ model: "grok-4.7", effort: "high" }), report: (x) => reports.push(x), now: r.now, ...more });
  return { a, reports };
};

test("SH1 the loop does its steps through computer control as the voice, sees the screen's picture, and reports progress and its result", async () => {
  const r = rig();
  const m = model([[["look"]], [["list_elements"]], [["click", { element: "Export" }]], [["finish", { summary: "Exported it." }]]]);
  const { a, reports } = agentOf(r, m);
  const out = await a.runTask({ task: "Click Export in Notes" });
  assert.equal(out.state, "done"); assert.equal(out.text, "Exported it.");
  assert.deepEqual(r.did.map((d) => d[0]), ["click"], "the click went through computer control");
  assert.equal(r.comp.holder(), null, "the computer is let go at the end");
  // (The picture of the screen goes to the model after the look, as an image.)
  const pic = m.asks[1].input.find((x) => x.role === "user" && Array.isArray(x.content));
  assert.equal(pic.content[1].type, "input_image");
  assert.equal(pic.content[1].image_url, "data:image/jpeg;base64,PIXELS");
  assert.ok(m.asks.every((q) => q.effort === "high" && q.model === "grok-4.7"), "the setting's effort goes with each call");
  assert.match(m.asks[0].instructions, /never type a password|Never type a password/i);
  assert.deepEqual(m.asks[0].tools.map((t) => t.name), SA.HELPER_TOOLS.map((t) => t.name));
  assert.deepEqual(reports.map((x) => [x.kind, x.screen, x.chat]), [["screen", "progress", ""], ["screen", "done", ""]]);
  assert.equal(reports[0].text, "Clicking Export…");
});

test("SH2 an Allow? question stops it; the person's spoken answer, one answer_screen_task call (2026-12-20), does the same step", async () => {
  const r = rig({ apps: ["Notes"] });
  const m = model([[["open_app", { name: "Excel" }]], [["finish", { summary: "Excel is open." }]]]);
  const { a, reports } = agentOf(r, m);
  const w = await a.runTask({ task: "Open Excel" });
  assert.equal(w.state, "waiting"); assert.equal(w.needs, "allow"); assert.equal(w.app, "Excel");
  assert.deepEqual(r.did, [], "nothing done before the answer");
  const q = reports.find((x) => x.screen === "needs");
  assert.equal(q.need, "allow"); assert.match(q.text, /Excel/);
  // (Without the person's answer it is refused.)
  assert.match(JSON.parse(await a.tool("answer_screen_task", {}, {})).error, /answer_screen_task with allow: once, always or deny/);
  // (The voice model's word alone, with no speech after the question, is refused; so is another app.)
  assert.equal(JSON.parse(await a.tool("answer_screen_task", { allow: "once" }, { personSpokeAt: r.now() - 5 })).ok, false);
  r.tick(2000);
  assert.match(JSON.parse(await a.tool("answer_screen_task", { allow: "once", app: "Word" }, { personSpokeAt: r.now() })).error, /not Word/);
  assert.equal(a.status().state, "waiting");
  assert.deepEqual(r.did, []);
  const ok = JSON.parse(await a.tool("answer_screen_task", { allow: "once", app: "Excel" }, { personSpokeAt: r.now() }));
  assert.equal(ok.ok, true); assert.match(ok.note, /^Allowed\. The screen helper carries on/);
  await new Promise((d) => setTimeout(d, 10));
  assert.equal(a.status().state, "done");
  assert.deepEqual(r.did, [["open", "Excel"]]);
  // (The answer the model got for its open_app is the step's own result.)
  const o = m.asks[1].input.find((x) => x.type === "function_call_output");
  assert.match(o.output, /Done: open app in Excel/);
});

test("SH2b a no to the Allow? question: the app isn't used and the helper is told", async () => {
  const r = rig({ apps: ["Notes"] });
  const m = model([[["open_app", { name: "Excel" }]], [["finish", { summary: "Didn't open Excel." }]]]);
  const { a } = agentOf(r, m);
  await a.runTask({ task: "Open Excel" });
  r.tick(1000);
  // (One call, 2026-12-20: the no, without the app's name, is for the app asked about.)
  const c = JSON.parse(await a.tool("answer_screen_task", { allow: "deny" }, { personSpokeAt: r.now() }));
  assert.equal(c.ok, true); assert.match(c.note, /won't use Excel/);
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(a.status().state, "done");
  assert.deepEqual(r.did, []);
  assert.match(m.asks[1].input.find((x) => x.type === "function_call_output").output, /said no to using Excel/);
});

test("SH3 it stops by itself after the step limit and after the time limit, and says so", async () => {
  const r = rig();
  const m = model([[["look"]]]);
  const { a, reports } = agentOf(r, m, { stepMax: 3 });
  const out = await a.runTask({ task: "Keep looking" });
  assert.equal(out.state, "limit"); assert.match(out.text, /3 steps/);
  assert.equal(m.asks.length, 3);
  assert.equal(reports.at(-1).screen, "limit");
  const r2 = rig();
  const m2 = model([[["look"]]], { before: () => r2.tick(4 * 60_000) });
  const { a: a2 } = agentOf(r2, m2, { timeMaxMs: 10 * 60_000 });
  const out2 = await a2.runTask({ task: "Keep looking" });
  assert.equal(out2.state, "limit"); assert.match(out2.text, /10 minutes/);
  assert.equal(m2.asks.length, 3);
});

test("SH4 a blocked app is refused by computer control: never opened, and the model is told", async () => {
  const r = rig({ mode: "full" });
  const m = model([[["open_app", { name: "1Password" }]], [["finish", { summary: "Can't use 1Password." }]]]);
  const { a } = agentOf(r, m);
  const out = await a.runTask({ task: "Open 1Password" });
  assert.equal(out.state, "done");
  assert.deepEqual(r.did, []);
  assert.match(m.asks[1].input.find((x) => x.type === "function_call_output").output, /^error: /);
});

test("SH5 stop works mid-task: the model call is cut off and nothing more is done; Esc twice (computer control's stop) stops it too", async () => {
  const r = rig();
  let release;
  const m = model([[["look"]], [["click", { x: 5, y: 5 }]]], { before: (n, req) => n === 2 ? new Promise((ok, no) => { release = ok; req.signal.addEventListener("abort", () => no(new Error("aborted"))); }) : null });
  const { a, reports } = agentOf(r, m);
  const p = a.runTask({ task: "Click" });
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(a.status().state, "running");
  assert.equal(JSON.parse(await a.tool("stop_screen_task")).note, "Stopped.");
  const out = await p;
  assert.equal(out.state, "stopped"); assert.deepEqual(r.did, []);
  assert.equal(reports.at(-1).screen, "stopped");
  assert.ok(typeof release === "function");
  // (Esc twice: computer control's own stop ends the task at its next step.)
  const r2 = rig();
  const m2 = model([[["look"]], [["click", { x: 5, y: 5 }]], [["finish", { summary: "x" }]]], { before: (n) => { if (n === 2) r2.comp.stop(); } });
  const { a: a2 } = agentOf(r2, m2);
  const out2 = await a2.runTask({ task: "Click" });
  assert.equal(out2.state, "stopped"); assert.deepEqual(r2.did, []);
});

test("SH6 the person taking the mouse pauses it; their \"go on\", one answer_screen_task call, carries on", async () => {
  const r = rig();
  const m = model([[["look"]], [["click", { x: 5, y: 5 }]], [["finish", { summary: "Clicked." }]]], { before: (n) => { if (n === 2) { r.comp.mouse(NaN, NaN, r.now() + 6000, true); } } });
  const { a } = agentOf(r, m);
  const w = await a.runTask({ task: "Click" });
  assert.equal(w.state, "waiting"); assert.equal(w.needs, "resume");
  // (Words from before the pause don't count, as resume_computer's didn't.)
  assert.equal(JSON.parse(await a.tool("answer_screen_task", {}, { personSpokeAt: r.now() - 10 })).ok, false);
  assert.equal(a.status().state, "waiting");
  r.tick(7000);
  assert.equal(JSON.parse(await a.tool("answer_screen_task", {}, { personSpokeAt: r.now() })).ok, true);
  await new Promise((d) => setTimeout(d, 10));
  assert.equal(a.status().state, "done");
});

test("SH7 its own question: asked out loud, answered only with what the person said after it", async () => {
  const r = rig();
  const m = model([[["ask_person", { question: "Which file, the red or the blue?" }]], [["finish", { summary: "Opened the blue one." }]]]);
  const { a, reports } = agentOf(r, m);
  const w = await a.runTask({ task: "Open the file" });
  assert.equal(w.needs, "answer");
  assert.equal(reports.at(-1).need, "answer");
  assert.match(JSON.parse(await a.tool("answer_screen_task", { answer: "blue" }, { personSpokeAt: r.now() - 10 })).error, /Ask the person/);
  r.tick(500);
  assert.equal(JSON.parse(await a.tool("answer_screen_task", { answer: "blue" }, { personSpokeAt: r.now() })).ok, true);
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(a.status().state, "done");
  assert.match(m.asks[1].input.find((x) => x.type === "function_call_output").output, /The person answered: blue/);
});

test("SH8 one task at a time; do_on_screen answers at once; an empty task is refused; plain words end a task", async () => {
  const r = rig();
  let release;
  const m = model(["All done, nothing to click."], { before: () => new Promise((ok) => { release = ok; }) });
  const { a, reports } = agentOf(r, m);
  const s = JSON.parse(await a.tool("do_on_screen", { task: "Look at Notes" }));
  assert.equal(s.started, true);
  assert.match(JSON.parse(await a.tool("do_on_screen", { task: "Another" })).error, /already on a task/);
  assert.equal(JSON.parse(await a.tool("do_on_screen", { task: "  " })).ok, false);
  release();
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(a.status().state, "done");
  assert.equal(reports.at(-1).text, "All done, nothing to click.");
});

test("SH9 the model and effort setting: Grok 4.7 at Medium by default, the four efforts, kept in a file, a wrong one refused", () => {
  const f = join(mkdtempSync(join(tmpdir(), "sh-")), "sub", "screen-helper.json");
  const s = SA.makeScreenSettings(f);
  assert.deepEqual(s.get(), { model: "grok-4.7", effort: "medium" });
  assert.deepEqual(s.set({ effort: "xhigh" }), { model: "grok-4.7", effort: "xhigh" });
  assert.deepEqual(SA.makeScreenSettings(f).get(), { model: "grok-4.7", effort: "xhigh" });
  assert.match(s.set({ effort: "ultra" }).error, /Effort/);
  assert.match(s.set({ model: "gpt" }).error, /no model/);
  assert.equal(s.get().effort, "xhigh");
  const v = SA.screenSettingsView(s.get());
  assert.deepEqual(v.models[0].efforts.map((e) => e.name), ["Low", "Medium", "High", "Extra high"]);
  assert.equal(v.models[0].name, "Grok 4.7");
});

test("SH10 its model calls go to Coder's Worker (the local route, as voice-screen) with the effort; retried once on 503; no key here", async () => {
  const sent = [];
  let creds = "";
  const fetchFn = async (url, init) => { sent.push({ url, init }); return sent.length === 1 ? new Response("{}", { status: 503 }) : new Response(JSON.stringify({ output: [] }), { status: 200 }); };
  const call = SA.makeWorkerCall({ server: "https://gofarther.dev/", auth: async () => ({ token: "tok", proof: "pr" }), credential: () => creds, signin: async () => { creds = "cred"; }, fetchFn, wait: async () => {} });
  const j = await call({ model: "grok-4.7", effort: "xhigh", instructions: "i", input: [], tools: SA.HELPER_TOOLS });
  assert.deepEqual(j, { output: [] });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].url, "https://gofarther.dev/api/coder/model");
  const h = sent[1].init.headers;
  assert.equal(h["x-coder-local-chat"], SA.SCREEN_CHAT); assert.equal(h["x-coder-desktop"], "cred"); assert.equal(h.authorization, "Bearer tok");
  const b = JSON.parse(sent[1].init.body);
  assert.deepEqual(b.reasoning, { effort: "xhigh" }); assert.equal(b.store, false); assert.equal(b.model, "grok-4.7");
  const none = SA.makeWorkerCall({ server: "https://x", auth: async () => ({}), credential: () => "c", fetchFn });
  await assert.rejects(() => none({ model: "grok-4.7", effort: "low", input: [] }), /sign in/);
});

test("SH11 the voice's tools: names that clash with nothing; routed by voice-tools; retold as screen news", async () => {
  assert.deepEqual(SA.SCREEN_TOOL_NAMES, ["do_on_screen", "answer_screen_task", "stop_screen_task"]);
  for (const n of SA.SCREEN_TOOL_NAMES) { assert.ok(!VT.toolNames().includes(n), n); assert.ok(!TT.VOICE_COMPUTER_OPS.includes(n), n); }
  let got = null;
  const vt = VT.makeVoiceTools({ page: async () => null, screen: async (n, a) => { got = [n, a]; return JSON.stringify({ ok: true }); } });
  assert.equal(JSON.parse(await vt.run("do_on_screen", '{"task":"Open Figma"}')).ok, true);
  assert.deepEqual(got, ["do_on_screen", { task: "Open Figma" }]);
  const off = VT.makeVoiceTools({ page: async () => null });
  assert.match(JSON.parse(await off.run("do_on_screen", "{}")).error, /App access is set to None/);
  assert.match(VL.retell({ kind: "screen", screen: "progress", text: "Opening Figma…" }), /Never say it is done/);
  assert.match(VL.retell({ kind: "screen", screen: "needs", need: "allow", text: "Coder wants to use Figma. Allow?" }), /answer_screen_task with allow: once, always or deny/);
  assert.match(VL.retell({ kind: "screen", screen: "done", text: "Exported." }), /finished/);
  assert.match(VL.retell({ kind: "answer", answer: "x" }), /CODER'S REPORT/, "Coder's own reports unchanged");
  assert.match(VL.INSTRUCTIONS, /do_on_screen/);
  assert.match(VL.SCREEN_ON, /do_on_screen/);
});

test("SH12 the app's wiring: the tools only while computer control is on, the settings guarded to the voice window, stopped when the app quits", () => {
  const main = read("main.js"), pre = read("voice-preload.js");
  // (2026-12-20: with App access None, or on a computer screen control doesn't run on, do_on_screen stays and refuses; the voice has no open_app2 since that day.)
  assert.match(main, /tools: VT\.voiceToolDefs\(screenWhy\(\)\),/);
  assert.match(main, /const screenWhy = \(\) => VT\.screenRefusal\(\{ mode: compSet\(\)\.get\(\)\.mode, supported: screenSupported\(\) \}\);/);
  // (2026-12-21: or the test-only stand-in screen, screen-fake.js, never in a packaged app.)
  assert.match(main, /const screenSupported = \(\) => !!FAKE_SCREEN \|\| process\.platform === "darwin" \|\| process\.platform === "win32";/);
  assert.match(main, /ipcMain\.handle\("voice:screenHelper", voiceOnly\(/);
  assert.match(main, /ipcMain\.handle\("voice:setScreenHelper", voiceOnly\(/);
  assert.match(main, /app\.on\("before-quit", \(\) => \{\n  if \(screenAgentCtl\) screenAgentCtl\.stop\(\);/);
  assert.match(main, /screenGate: \(\) => screenWhy\(\),/);
  // (Stage 2, 2026-12-19: its sign-in is the app's own, account.js, so it works while Coder is closed.)
  assert.match(main, /auth: accountAuth,/);
  assert.match(main, /const accountAuth = async \(\) => \{ const token = await account\(\)\.accessToken\(\); const ps = account\(\)\.pageSession\(\); return token && ps \? \{ token, proof: ps\.proof \} : null; \};/);
  assert.match(pre, /screenHelper: \(\) => ipcRenderer\.invoke\("voice:screenHelper"\)/);
  assert.match(pre, /setScreenHelper: /);
});
