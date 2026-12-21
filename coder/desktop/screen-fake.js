// A STAND-IN SCREEN, FOR TESTS ONLY (2026-12-21, owner: "before u fix those, first, test it on ur side"). Screen control runs
// on Mac and Windows only, and the screen helper's model is a paid call; so to try the voice's screen tasks live (real Grok
// Voice, the real voice view, the real screen-agent.js, computer-run.js and computer-tools.js) on a Linux test machine, this
// gives:
//   - a pretend computer (makeFakeNative): apps that open, a "Claude" app with a message box that can be clicked and typed in,
//     each step taking a moment, as a real one does;
//   - pretend pictures of the screen (makeFakeCapture);
//   - a scripted screen helper's model (makeFakeModel) in place of the Grok 4.7 call: look, open the app, find the message box,
//     click it, type the text, finish with "Typed '<text>' into Claude's message box; not sent." It asks the person when the
//     task names no text to type ("What should I type into Claude?"), and presses Return only when the task says send;
//   - a few test hooks on 127.0.0.1 (startFakeHooks): "the person clicked" (the takeover), the state, App access.
// ONLY WHEN fakeScreenOn: GOFARTHER_FAKE_SCREEN=1 in an app run from source (never a packaged app; this file isn't packaged
// either: it is left out of package.json's build files). Off by default: test/screen-fake-1221.test.mjs.
"use strict";

const http = require("node:http");

/** On only in an app run from source, with GOFARTHER_FAKE_SCREEN=1. */
function fakeScreenOn({ packaged, env } = {}) {
  return packaged === false && !!env && env.GOFARTHER_FAKE_SCREEN === "1";
}

const W = 1440, H = 900;
// (A 1x1 grey PNG: nothing reads the picture, the scripted model doesn't look at it.)
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=";
const KNOWN_APPS = ["Claude", "Safari", "Notes", "TextEdit", "Chrome", "Google Chrome", "Figma", "Calculator", "Mail", "Slack", "Excel"];

/** The pretend computer: computer-native.js's shape. `stepMs`: how long each step takes. `log(line)`: what it did. */
function makeFakeNative({ stepMs = 1200, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} } = {}) {
  let pid = 4000;
  const st = { front: { name: "Finder", pid: 100 }, apps: new Map(), focus: "", events: [] };
  const note = (s) => { st.events.push({ at: Date.now(), what: s }); if (st.events.length > 200) st.events.shift(); try { log(s); } catch { /* quiet */ } };
  const appOf = (name) => { const k = String(name || "").trim(); let a = [...st.apps.values()].find((x) => x.name.toLowerCase() === k.toLowerCase()); if (!a) { a = { name: k, pid: ++pid, box: "", sent: [] }; st.apps.set(a.name, a); } return a; };
  const front = () => ({ name: st.front.name, pid: st.front.pid });
  // (Claude's window: the message box near the bottom, the Send button at its right.)
  const BOX = { name: "Message box", role: "text field", x: 420, y: 760, width: 600, height: 60 };
  const SEND = { name: "Send", role: "button", x: 1030, y: 770, width: 40, height: 40 };
  const inside = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
  const cur = () => st.apps.get(st.front.name) || null;
  return {
    state: () => ({ front: st.front.name, focus: st.focus, apps: [...st.apps.values()].map((a) => ({ name: a.name, box: a.box, sent: [...a.sent] })), events: st.events.slice(-40) }),
    reset() { st.front = { name: "Finder", pid: 100 }; st.apps.clear(); st.focus = ""; st.events.length = 0; },
    async windows() { return []; },
    async frontApp() { return front(); },
    async appAt() { return front(); },
    async openApp(name) { await sleep(stepMs); const a = appOf(name); st.front = { name: a.name, pid: a.pid }; st.focus = ""; note("opened " + a.name); },
    async activate(p) { const a = [...st.apps.values()].find((x) => x.pid === Number(p)); if (a) st.front = { name: a.name, pid: a.pid }; },
    async hideApp() {},
    async elements() { await sleep(Math.round(stepMs / 2)); const a = cur(); return { elements: a && /claude/i.test(a.name) ? [BOX, SEND] : [] }; },
    async click(x, y) {
      await sleep(Math.round(stepMs / 2));
      const a = cur();
      if (a && inside(BOX, x, y)) { st.focus = "box"; note("clicked the message box of " + a.name); }
      else if (a && inside(SEND, x, y)) { if (a.box) { a.sent.push(a.box); note("sent in " + a.name + ": " + a.box); a.box = ""; } }
      else { st.focus = ""; note("clicked at " + x + "," + y); }
    },
    async type(text, { clear = false } = {}) {
      await sleep(stepMs);
      const a = cur();
      if (a && st.focus === "box") { a.box = (clear ? "" : a.box) + String(text); note("typed into " + a.name + ": " + text); return { field: a.box }; }
      note("typed with no field: " + text);
      return {};
    },
    async key(mods, key) {
      await sleep(Math.round(stepMs / 2));
      const a = cur();
      if (a && st.focus === "box" && key === "return" && !(mods || []).length && a.box) { a.sent.push(a.box); note("sent in " + a.name + ": " + a.box); a.box = ""; return; }
      note("pressed " + [...(mods || []), key].join("+"));
    },
    async scroll() { await sleep(300); },
    async drag() { await sleep(600); },
  };
}

/** Pretend pictures of the screen (computer-shot.js makeCapture's shape). */
function makeFakeCapture() {
  return async () => ({ data: PIXEL, type: "png", width: W, height: H, bounds: { x: 0, y: 0, width: W, height: H } });
}

// ── THE SCRIPTED SCREEN HELPER'S MODEL ──
/** The app the task names (the first known one), or "". */
function appIn(task) {
  const t = String(task || "");
  const hit = KNOWN_APPS.map((a) => ({ a, i: t.search(new RegExp("\\b" + a.replace(/ /g, "\\s+") + "\\b", "i")) })).filter((x) => x.i >= 0).sort((p, q) => p.i - q.i)[0];
  if (hit) return hit.a;
  const m = t.match(/\b(?:into|in|open)\s+(?:the\s+)?([A-Z][\w]+)/);
  return m ? m[1] : "";
}
/** The text the task says to type, or "" when it names none ("something", "what I tell you"). */
function textIn(task) {
  const t = String(task || "");
  // (Double or curly quotes first; a single quote only when it isn't an apostrophe, like the one in "it's".)
  const q = t.match(/"([^"]{1,400})"/) || t.match(/[“]([^”]{1,400})[”]/) || t.match(/(?:^|[\s:(])[‘']([^‘’']{1,400})[’'](?=$|[\s.,;:!?)])/);
  if (q) return q[1].trim();
  const m = t.match(/\b(?:type|write)\s+exactly\s*:?\s+(.+?)(?:\.\s|\.?$)/i) || t.match(/\btype\s+(?:in\s+)?(.+?)\s+(?:into|in|to)\s+(?:the\s+)?\w+/i) || t.match(/\b(?:saying|that says|the text|the message)\s*:?\s+(.+)$/i);
  const x = m ? m[1].trim().replace(/[.!]+$/, "") : "";
  // (No text named: a vague word, the app's own name, or the voice's note that none was given.)
  if (/\b(did not|didn't|does not|doesn't) (say|specify|give)|not specified|no text\b/i.test(t)) return "";
  return /^(into|in|to)\b|^(something|anything|it|this|that|text|some text|a message|what(ever)? i (tell|say).*|.*i'?m (gonna|going to) tell you.*)$/i.test(x) ? "" : x;
}
const wantsSend = (task) => { const t = String(task || ""); return !/\b(don't|do not|not|never|without)\s+(send|submit|press)/i.test(t) && /\b(send it|and send|then send|press (enter|return)|hit (enter|return))\b/i.test(t); };

/**
 * The model's answer to screen-agent.js's call: one step at a time, from what is in the talk so far. `thinkMs`: how long each
 * answer takes. `log(line)`: what it decided.
 */
function makeFakeModel({ thinkMs = 1500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} } = {}) {
  let n = 0;
  const call = (name, args) => ({ output: [{ type: "function_call", call_id: "fake" + (++n), name, arguments: JSON.stringify(args || {}) }] });
  return async function callModel({ input, signal }) {
    await sleep(thinkMs);
    if (signal && signal.aborted) throw new Error("aborted");
    const items = Array.isArray(input) ? input : [];
    const first = items.find((m) => m && m.role === "user" && typeof m.content === "string" && m.content.startsWith("The task: "));
    const task = first ? first.content.slice("The task: ".length) : "";
    const outs = new Map(items.filter((m) => m && m.type === "function_call_output").map((m) => [m.call_id, String(m.output || "")]));
    const calls = items.filter((m) => m && m.type === "function_call");
    const ok = (name) => calls.some((c) => c.name === name && /^(Done|The screen|Buttons|Nothing changed|The screen changed)/.test(outs.get(c.call_id) || ""));
    // (The person's answers to its questions: the newest is the text to type.)
    const answers = calls.filter((c) => c.name === "ask_person").map((c) => (outs.get(c.call_id) || "").replace(/^The person answered:\s*/, "")).filter(Boolean);
    const app = appIn(task) || appIn(answers.join(" "));
    const text = textIn(task) || (answers.length ? answers[answers.length - 1].replace(/^(type|write)\s+/i, "").replace(/^["“']|["”']$/g, "").trim() : "");
    const last = calls[calls.length - 1];
    const lastOut = last ? outs.get(last.call_id) || "" : "";
    let r;
    if (last && last.name === "open_app" && /^error:/.test(lastOut)) r = call("finish", { summary: "I couldn't open " + app + ": " + lastOut.replace(/^error:\s*/, "") });
    else if (!app) r = calls.some((c) => c.name === "ask_person") ? call("finish", { summary: "I couldn't tell which app to use." }) : call("ask_person", { question: "Which app should I use?" });
    else if (!ok("look")) r = call("look", {});
    else if (!ok("open_app")) r = call("open_app", { name: app });
    else if (!text) r = call("ask_person", { question: "What should I type into " + app + "?" });
    else if (!ok("list_elements")) r = call("list_elements", {});
    else if (!ok("click")) r = call("click", { element: "Message box" });
    else if (!ok("type")) r = call("type", { text, ...(/\b(clear|replace)\b/i.test(task) ? { clear: true } : {}) });
    else if (wantsSend(task) && !ok("key")) r = call("key", { keys: "Return", risky: "send" });
    else r = call("finish", { summary: "Typed '" + text + "' into " + app + "'s message box; " + (wantsSend(task) ? "sent." : "not sent.") });
    try { log("model: " + r.output[0].name + " " + r.output[0].arguments); } catch { /* quiet */ }
    return r;
  };
}

/**
 * The test hooks, on 127.0.0.1:`port`: GET /click (the person clicks: computer control's takeover), /state (the pretend
 * computer, the helper's task, computer control's pause), /reset (stops the task, clears the pause and the answers, empties the
 * pretend computer), /access?mode=limited|full|none.
 */
function startFakeHooks({ port = 9401, comp, agent, native, save }) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    let out = { ok: true };
    try {
      if (u.pathname === "/click") { const c = comp(); out = { ok: true, paused: c ? c.mouse(NaN, NaN, Date.now(), true) : false, holder: c && c.holder() ? c.holder().who : null }; }
      else if (u.pathname === "/state") { const c = comp(), a = agent(); out = { native: native.state(), task: a ? a.status() : null, paused: c ? c.paused("voice") : null, holder: c && c.holder() ? c.holder().who : null }; }
      else if (u.pathname === "/reset") { const a = agent(), c = comp(); if (a) a.stop(); if (c) { c.resume(); c.endTurn("voice"); } native.reset(); }
      else if (u.pathname === "/access") { out = save({ mode: String(u.searchParams.get("mode") || "limited") }); }
      else out = { ok: false, error: "no such hook" };
    } catch (e) { out = { ok: false, error: String((e && e.message) || e) }; }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  });
  srv.on("error", () => { /* the port is taken: no hooks */ });
  srv.listen(port, "127.0.0.1");
  return srv;
}

module.exports = { fakeScreenOn, makeFakeNative, makeFakeCapture, makeFakeModel, startFakeHooks, appIn, textIn, wantsSend, KNOWN_APPS };
