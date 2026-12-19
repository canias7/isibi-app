// THE WORDS THE VOICE HEARS RIGHT, AND THE PERSON'S OWN WORDS TO CODER (owner, 2026-12-19). Live tests heard "chat" as "cat",
// "cherries" as "carries" and "Go Farther" as "Godfather": a base list plus terms learned per person (voice-terms.js), sent as
// xAI's keyterms on each connection and chat switch. And what the voice sends a chat carries the person's own words, marked.
// No network, no paid call: fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, utimesSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const T = require("../voice-terms.js");
const L = require("../voice-logic.js");
const VT = require("../voice-tools.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const tmp = () => mkdtempSync(join(tmpdir(), "vterms-"));
const DAY = 86400000;

test("KT-base the base list is always sent, first, with the app's names and the common coding words", () => {
  for (const w of ["Go Farther", "Coder", "chat", "voice", "Screen control", "commit", "branch", "repo", "repository", "pull request", "deploy", "npm", "API", "TypeScript", "JavaScript", "React", "Python", "terminal", "localhost", "GitHub", "README", "JSON"]) assert.ok(T.BASE_TERMS.includes(w), w);
  assert.ok(T.BASE_TERMS.length <= 25, "kept short");
  const s = T.makeTermStore(join(tmp(), "voice-terms.json"));
  const got = L.keyterms(s.pick());
  for (const w of T.BASE_TERMS) assert.ok(got.includes(w), w);
  assert.equal(got[0], "Coder");
  assert.equal(got[1], "Go Farther");
});

test("KT-score learned terms are picked by how often and how recently, capped at 100 × 50 characters, deduped whatever the case", () => {
  let t = 1_000_000_000_000;
  const s = T.makeTermStore(join(tmp(), "voice-terms.json"), { now: () => t });
  // 150 old titles, then a recent one and a frequent one.
  s.seen(Array.from({ length: 150 }, (_, i) => "Old title " + i), "chat");
  t += 60 * DAY;
  s.seen(["Fresh Mango"], "chat");
  for (let i = 0; i < 5; i++) { t += DAY + 1; s.seen(["Daily Cherry"], "chat"); }
  s.seen(["DAILY CHERRY", "fresh mango", "x".repeat(80)], "chat");
  const got = s.pick();
  assert.equal(got.length, 100, "100 at most");
  assert.ok(got.every((x) => x.length <= 50), "50 characters each at most");
  const low = got.map((x) => x.toLowerCase());
  assert.equal(new Set(low).size, low.length, "no repeats, whatever the case");
  const base = T.BASE_TERMS.length;
  assert.deepEqual(got.slice(0, base), [...T.BASE_TERMS], "the base list first");
  assert.ok(got.indexOf("Daily Cherry") >= base && got.indexOf("Daily Cherry") < got.indexOf("Fresh Mango"), "seen more often and lately ranks first");
  assert.ok(got.indexOf("Fresh Mango") < got.findIndex((x) => x.startsWith("Old title")), "recent ranks above old");
  // (A title seen at every connection counts once a day, not each time.)
  const n = s.all().terms["daily cherry"].n;
  s.seen(["Daily Cherry"], "chat"); s.seen(["Daily Cherry"], "chat");
  assert.equal(s.all().terms["daily cherry"].n, n);
  // (`extra` — the chat talked in, its folder — goes right after the base list.)
  assert.equal(s.pick(["Old title 3"])[base], "Old title 3");
  // keyterms keeps the xAI limits on whatever it is given.
  assert.equal(L.keyterms(Array.from({ length: 300 }, (_, i) => "t" + i)).length, L.KEYTERMS_MAX);
});

test("KT-fix a correction (\"no, I said X\", \"not Y, X\", \"I said X, not Y\") adds X, boosted", () => {
  assert.deepEqual(T.corrections("No, I said cherries."), ["cherries"]);
  assert.deepEqual(T.corrections("Not carries, cherries."), ["cherries"]);
  assert.deepEqual(T.corrections("I said chat, not cat"), ["chat"]);
  assert.deepEqual(T.corrections("no I said Go Farther not Godfather"), ["Go Farther"]);
  assert.deepEqual(T.corrections("open the cat file"), []);
  let t = 1_000_000_000_000;
  const s = T.makeTermStore(join(tmp(), "voice-terms.json"), { now: () => t });
  s.seen(Array.from({ length: 120 }, (_, i) => "Title " + i), "chat");
  t += 1000;
  s.message("No, I said cherries.");
  const e = s.all().terms.cherries;
  assert.ok(e && e.src === "fix" && e.boost === T.FIX_BOOST, "learned from the correction, with a boost");
  assert.equal(s.pick()[T.BASE_TERMS.length], "cherries", "the top learned term");
});

test("KT-said a name or identifier the person says in 2 messages is learned; once is not enough; common words never", () => {
  assert.deepEqual(T.notableWords("Please open voice-overlay.js and the VoiceLogic module with Mango and API_KEY. Then Excel."), ["voice-overlay.js", "VoiceLogic", "Mango", "API_KEY", "Excel"]);
  assert.deepEqual(T.notableWords("Okay. Thanks. Please run it."), []);
  const s = T.makeTermStore(join(tmp(), "voice-terms.json"));
  s.message("open the Pomelo page");
  assert.ok(!s.all().terms.pomelo, "once: only a candidate");
  s.message("and the Pomelo tests too");
  assert.ok(s.all().terms.pomelo, "twice: learned");
  // (From the voice's transcript: only the person's lines, each read once.)
  const s2 = T.makeTermStore(join(tmp(), "voice-terms.json"));
  const h = [{ who: "person", text: "Fix FooBar now", at: 10 }, { who: "ai", text: "FooBar fixed", at: 11 }, { who: "person", text: "Check FooBar again", at: 12 }];
  s2.scan(h); s2.scan(h);
  assert.equal(s2.all().terms.foobar.n, 2, "two messages, each counted once though scanned twice");
});

test("KT-file the learned terms are kept in a file on this computer, and read back", () => {
  const f = join(tmp(), "sub", "voice-terms.json");
  const s = T.makeTermStore(f);
  s.seen(["Mango shop"], "chat");
  s.message("No, I said cherries.");
  assert.ok(existsSync(f));
  const d = JSON.parse(readFileSync(f, "utf8"));
  assert.ok(d.terms["mango shop"] && d.terms.cherries);
  assert.equal(typeof d.terms.cherries.n, "number");
  assert.equal(typeof d.terms.cherries.at, "number");
  const again = T.makeTermStore(f).pick();
  assert.ok(again.includes("Mango shop") && again.includes("cherries"));
  // (A broken file starts empty, and the base list still goes.)
  const g = join(tmp(), "voice-terms.json"); writeFileSync(g, "{nope");
  assert.deepEqual(T.makeTermStore(g).pick(), [...T.BASE_TERMS]);
});

test("KT-files the open chat's folder gives its top-level names and recently changed files, capped, not the whole tree", () => {
  const d = tmp();
  writeFileSync(join(d, "README.md"), "x"); writeFileSync(join(d, ".env"), "x");
  mkdirSync(join(d, "node_modules", "dep"), { recursive: true }); writeFileSync(join(d, "node_modules", "dep", "index.js"), "x");
  mkdirSync(join(d, "src", "deep"), { recursive: true }); writeFileSync(join(d, "src", "deep", "hidden.js"), "x");
  for (let i = 0; i < 60; i++) { const f = join(d, "src", "file" + i + ".js"); writeFileSync(f, "x"); utimesSync(f, 1000 + i, 1000 + i); }
  const got = T.folderFiles(d);
  assert.ok(got.length <= T.FILES_MAX);
  assert.ok(got.includes("README.md") && got.includes("src"));
  assert.ok(got.includes("file59.js") && !got.includes("file0.js"), "the newest files, not all");
  assert.ok(!got.includes(".env") && !got.includes("node_modules") && !got.includes("index.js") && !got.includes("hidden.js"));
  assert.deepEqual(T.folderFiles(join(d, "nope")), []);
});

test("KT-main the app learns titles, folders, files, computer control's apps and the transcript, and sends them on connect and switch", () => {
  const m = read("main.js");
  assert.match(m, /VTR\.makeTermStore\(path\.join\(app\.getPath\("userData"\), "voice-terms\.json"\)\)/);
  assert.match(m, /st\.seen\(voiceChats\.map\(\(c\) => c\.title\), "chat"\)/);
  assert.match(m, /st\.seen\(compSet\(\)\.get\(\)\.apps, "app"\)/);
  assert.match(m, /st\.seen\(VTR\.folderFiles\(here\), "file"\)/);
  assert.match(m, /st\.scan\(voiceTx\(\)\.get\(\)\)/);
  assert.match(m, /return VL\.keyterms\(st\.pick\(now\)\)/);
  // On each connection (state, token) and each switch.
  assert.match(m, /alert: voiceAlert\(\), terms: voiceTerms\(\), note: voiceNote/);
  assert.match(m, /resume: o\.resume === true \}\), terms: voiceTerms\(\) \}/);
  assert.match(m, /VL\.switchUpdate\(\{ target: voiceTarget, pick, context: voiceContext\(null, \{ resume: true \}\), terms: voiceTerms\(\) \}\)/);
  // Apps computer control opened, by the voice and by a chat.
  assert.match(m, /voiceHeardAt = Number\(o && o\.heardAt\) \|\| 0; voiceAppUsed\(String\(o\.name \|\| ""\), voiceArgs\(o\.args\)\);/);
  // (Changed 2026-12-19: only the voice uses the screen. A chat's step is refused in main.js computerForChat, so an app is
  //  learned only from the voice's own steps, above.)
  assert.doesNotMatch(m, /if \(op === "act"\) voiceAppUsed\(a\.name, a\.args\);/);
  assert.ok(JSON.parse(read("package.json")).build.files.includes("voice-terms.js"), "packaged");
  // The keyterms reach xAI in the session.update and the switch update.
  const terms = T.makeTermStore(join(tmp(), "v.json")); terms.message("No, I said cherries.");
  const k = L.keyterms(terms.pick());
  assert.ok(L.sessionUpdate({ terms: k }).session.audio.input.transcription.keyterms.includes("cherries"));
  assert.ok(L.switchUpdate({ terms: k }).session.audio.input.transcription.keyterms.includes("Go Farther"));
});

test("EW-logic the person's words since the last send, cut at 2000 characters; left out when they say the same", () => {
  const h = [
    { who: "person", text: "old words", at: 5, chat: "c1" },
    { who: "person", text: "add the cherries file", at: 20, chat: "c1" },
    { who: "ai", text: "On it", at: 21, chat: "c1" },
    { who: "person", text: "other chat's words", at: 22, chat: "c2" },
    { who: "person", text: "no, I said cherries", at: 23, chat: "c1" },
  ];
  assert.equal(L.personWords(h, { chat: "c1", since: 10 }), "add the cherries file no, I said cherries");
  const long = L.personWords([{ who: "person", text: "a".repeat(5000), at: 1, chat: "" }], { chat: "", since: 0 });
  assert.equal(long.length, L.WORDS_MAX);
  const msg = L.addPersonWords("Add a file called cherries.txt", "add the cherries file no, I said cherries");
  assert.equal(msg, "Add a file called cherries.txt\n\n(The person's own words, as heard: add the cherries file no, I said cherries)");
  assert.deepEqual(L.splitHeard(msg), { text: "Add a file called cherries.txt", heard: "add the cherries file no, I said cherries" });
  assert.equal(L.addPersonWords("Run the tests.", "run the tests"), "Run the tests.", "identical: not added");
  assert.equal(L.addPersonWords("Run the tests now please", "run the tests"), "Run the tests now please", "already in the message: not added");
  assert.equal(L.addPersonWords("Run the tests.", ""), "Run the tests.");
  assert.deepEqual(L.splitHeard("plain"), { text: "plain", heard: "" });
});

test("EW-tools send_to_chat and start_chat carry the person's words to the page; not when the same; other tools never", async () => {
  const got = [];
  const tools = VT.makeVoiceTools({ page: async (op, a) => { got.push([op, a]); return op === "start" ? { ok: true, chat: "c9" } : { ok: true }; }, looks: {}, target: () => "c1" });
  await tools.run("send_to_chat", JSON.stringify({ text: "Make the header blue" }), { words: "make the top bar blue like the logo" });
  assert.equal(got[0][0], "send");
  assert.equal(got[0][1].text, "Make the header blue\n\n(The person's own words, as heard: make the top bar blue like the logo)");
  assert.equal(got[0][1].chat, "c1");
  await tools.run("send_to_chat", JSON.stringify({ text: "Make the header blue" }), { words: "make the header blue" });
  assert.equal(got[1][1].text, "Make the header blue", "identical words: not attached");
  await tools.run("send_to_chat", JSON.stringify({ text: "Make the header blue" }));
  assert.equal(got[2][1].text, "Make the header blue");
  await tools.run("rename_chat2", JSON.stringify({ title: "Blue" }), { words: "call it blue" });
  assert.equal(got[3][1].title, "Blue"); assert.ok(!("text" in got[3][1]));
  const t2 = VT.makeVoiceTools({ page: async (op, a) => { got.push([op, a]); return { ok: true, chat: "c9" }; }, looks: {}, target: () => "" });
  await t2.run("start_chat", JSON.stringify({ request: "Start a todo app" }), { words: "start a to-do app in React" });
  assert.match(got.at(-1)[1].request, /^Start a todo app\n\n\(The person's own words, as heard: start a to-do app in React\)$/);
  // main passes the overlay's words on; the preload carries them; the overlay sends them with these two tools only.
  assert.match(read("main.js"), /voiceTools\.run\(String\(o\.name \|\| ""\), String\(o\.args \|\| "\{\}"\), \{ words: String\(\(o && o\.words\) \|\| ""\)/);
  assert.match(read("voice-preload.js"), /tool: \(name, args, heardAt, words\) =>/);
  const o = read("voice-overlay.js");
  assert.match(o, /const SENDS = new Set\(\["send_to_chat", "start_chat"\]\)/);
  assert.match(o, /L\.personWords\(S\.history, \{ chat: sendsTo, since: Math\.max\(S\.sentAt\[sendsTo\] \|\| 0, S\.openedAt \|\| 0\) \}\)/);
});

test("EW-page the chat shows the voice's message, with the person's words folded under it; the plain message unchanged", () => {
  const c = read("../public/coder.js");
  assert.match(c, /const VOICE_HEARD = "\\n\\n\(The person's own words, as heard: ";/);
  assert.match(c, /<details class="cd-peer-heard"><summary>Your words, as heard<\/summary>' \+ esc\(vh\.heard\) \+ '<\/details>'/);
  assert.match(c, /const vh = e\.kind === 'voice' \? voiceHeardOf\(e\.text\) : \{ text: String\(e\.text \|\| ''\), heard: '' \};/);
  // The page's split matches the app's mark.
  const src = c.slice(c.indexOf("const VOICE_HEARD"), c.indexOf("function voiceHeardOf"));
  const mark = Function(src + "; return VOICE_HEARD;")();
  assert.equal(mark, L.HEARD_MARK);
  assert.match(read("../public/coder.css"), /\.cd-peer \.cd-peer-heard \{/);
});

const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
test("EW-overlay the overlay hands the person's words since the last send with send_to_chat, and only new ones the next time", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await p.addInitScript(() => {
      const log = { tools: [], sent: [] }; window.__log = log; const noop = () => {};
      window.voiceApp = {
        state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: false }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Fruit" } }),
        set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
        token: async () => ({ token: "fake", url: "wss://api.x.ai/v1/realtime?model=x", context: "" }),
        tool: async (name, args, heardAt, words) => { log.tools.push([name, args, words]); return JSON.stringify({ ok: true }); },
        tts: async () => null, sample: async () => null, history: async () => [], saveHistory: async () => true, reports: async () => [],
        onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__closing = f; }, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
        chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
      };
      class FakeWS { constructor() { this.readyState = 0; window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); } send(s) { log.sent.push(JSON.parse(s)); } close() { this.readyState = 3; } }
      window.WebSocket = FakeWS;
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic"); };
    });
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => window.VoiceOverlay && window.__open);
    await p.evaluate(() => window.__open());
    await p.waitForFunction(() => window.VoiceOverlay.S.open && window.VoiceOverlay.S.target.chat === "c1");
    await p.evaluate(async () => { const f = new Float32Array(960); for (let i = 0; i < f.length; i++) f[i] = Math.sin(i / 3) * 0.4; for (let i = 0; i < 25; i++) { window.VoiceOverlay.hear(f); await new Promise((r) => setTimeout(r, 40)); } });
    await p.waitForFunction(() => window.__log.sent.length > 0, null, { timeout: 4000 });
    const ev = (m) => p.evaluate((x) => window.__ws.onmessage({ data: JSON.stringify(x) }), m);
    await ev({ type: "conversation.item.input_audio_transcription.completed", transcript: "add the carries file" });
    await ev({ type: "conversation.item.input_audio_transcription.completed", transcript: "no, I said cherries" });
    await ev({ type: "response.created" });
    await ev({ type: "response.function_call_arguments.done", name: "send_to_chat", call_id: "c_1", arguments: JSON.stringify({ text: "Add a cherries file" }) });
    await p.waitForFunction(() => window.__log.tools.length === 1);
    await ev({ type: "response.done" });
    await ev({ type: "conversation.item.input_audio_transcription.completed", transcript: "make it red" });
    await ev({ type: "response.created" });
    await ev({ type: "response.function_call_arguments.done", name: "send_to_chat", call_id: "c_2", arguments: JSON.stringify({ text: "Make the cherries file red" }) });
    await ev({ type: "response.function_call_arguments.done", name: "list_chats", call_id: "c_3", arguments: "{}" });
    await p.waitForFunction(() => window.__log.tools.length === 3);
    const tools = await p.evaluate(() => window.__log.tools);
    assert.equal(tools[0][0], "send_to_chat");
    assert.equal(tools[0][2], "add the carries file no, I said cherries");
    assert.equal(tools[1][2], "make it red", "only the words since the last send");
    assert.equal(tools[2][0], "list_chats"); assert.equal(tools[2][2], "", "other tools carry no words");
  } finally { await b.close(); }
});
