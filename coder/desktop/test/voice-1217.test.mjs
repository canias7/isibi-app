// VOICE MODE FROM ANYWHERE ON THE COMPUTER (owner, 2026-12-17): the key, the paid line's rules, the tools and their names, the
// read-only looks, memory, the status board, which chat is meant, the reports, the transcript, and the app's wiring.
// No network: nothing here calls xAI.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");
const K = require("../voice-key.js");
const T = require("../voice-tools.js");
const V = require("../voice.js");
const B = require("../voice-board.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// ── THE KEY ──
test("V-key1 a clean double tap of Shift fires; typing capitals never does", () => {
  const d = K.makeDoubleTap();
  const tap = (t0) => { d.down(42, t0); return d.up(42, t0 + 60); };
  assert.equal(tap(0), false);
  assert.equal(tap(200), true, "second tap within 350 ms");
  // Shift held for a capital: another key comes between.
  const c = K.makeDoubleTap();
  c.down(42, 0); c.down(30, 20); c.up(42, 80); c.down(42, 150); c.down(48, 170); assert.equal(c.up(42, 220), false);
  // ALL CAPS: Shift held over many letters.
  const a = K.makeDoubleTap();
  a.down(42, 0); for (let i = 0; i < 5; i++) a.down(30 + i, 10 + i * 10); assert.equal(a.up(42, 80), false); a.down(42, 120); assert.equal(a.up(42, 170), false);
  // A letter between two taps.
  const b = K.makeDoubleTap();
  b.down(42, 0); b.up(42, 50); b.down(30, 100); b.down(42, 150); assert.equal(b.up(42, 200), false);
  // Too slow.
  const s = K.makeDoubleTap();
  s.down(42, 0); s.up(42, 50); s.down(42, 500); assert.equal(s.up(42, 550), false);
  // Held too long.
  const h = K.makeDoubleTap();
  h.down(42, 0); h.up(42, 50); h.down(42, 100); assert.equal(h.up(42, 600), false);
  // Key repeat while held is ignored; right Shift counts.
  const r = K.makeDoubleTap();
  r.down(54, 0); r.down(54, 30); r.up(54, 60); r.down(54, 150); assert.equal(r.up(54, 200), true);
});

test("V-key2 the shortcuts: Double Shift through the hook, the fallback when it can't start, a recorded one", () => {
  const fakeShortcut = () => { const reg = new Map(); return { reg, register: (a, f) => { if (a === "Control+Alt+T") return false; reg.set(a, f); return true; }, unregister: (a) => reg.delete(a) }; };
  const hook = () => { const h = { on: {}, started: 0, on2: null }; return { uIOhook: { on: (n, f) => { h.on[n] = f; }, removeListener: (n) => { delete h.on[n]; }, start: () => { h.started++; }, stop: () => { h.started--; } }, h }; };
  let toggled = 0, fell = "";
  const hk = hook(), gs = fakeShortcut();
  let now = 0;
  const k = K.makeVoiceKey({ loadHook: () => hk, globalShortcut: gs, platform: "win32", onToggle: () => toggled++, onFallback: (w) => { fell = w; }, now: () => now });
  assert.deepEqual(k.apply({ choice: "doubleShift" }), { using: "doubleShift", why: "" });
  for (const t of [0, 200]) { now = t; hk.h.on.keydown({ keycode: 42 }); now = t + 50; hk.h.on.keyup({ keycode: 42 }); }
  assert.equal(toggled, 1);
  // Esc closes only while asked for.
  let escs = 0;
  let et = 10_000;
  const k2 = K.makeVoiceKey({ loadHook: () => hk, globalShortcut: gs, platform: "win32", onToggle: () => {}, onEscape: () => escs++, now: () => et });
  k2.apply({ choice: "doubleShift" }); hk.h.on.keydown({ keycode: 1 }); assert.equal(escs, 0); k2.escape(true);
  // (Esc twice, 2026-12-18: one Esc does nothing; a second within ESC_TWICE_MS closes; a slow second is a first again.)
  hk.h.on.keydown({ keycode: 1 }); assert.equal(escs, 0, "one Esc: nothing");
  et += 500; hk.h.on.keydown({ keycode: 1 }); assert.equal(escs, 1, "Esc twice: closes");
  et += 5000; hk.h.on.keydown({ keycode: 1 }); et += K.ESC_TWICE_MS + 100; hk.h.on.keydown({ keycode: 1 }); assert.equal(escs, 1, "too slow: not twice");
  // Mac without the Accessibility permission: Option+Space, told once.
  const gs2 = fakeShortcut();
  const m = K.makeVoiceKey({ loadHook: () => { throw new Error("no"); }, globalShortcut: gs2, platform: "darwin", trusted: () => false, onToggle: () => {}, onFallback: (w) => { fell = w; } });
  const r = m.apply({ choice: "doubleShift" });
  assert.equal(r.using, "combo"); assert.ok(gs2.reg.has("Alt+Space")); assert.match(fell, /Accessibility/);
  // The hook failing on Windows: Ctrl+Space.
  const gs3 = fakeShortcut();
  const w = K.makeVoiceKey({ loadHook: () => { throw new Error("no binary"); }, globalShortcut: gs3, platform: "win32", onToggle: () => {} });
  assert.equal(w.apply({ choice: "doubleShift" }).using, "combo"); assert.ok(gs3.reg.has("Control+Space"));
  // A recorded shortcut; one that's taken; off.
  const gs4 = fakeShortcut();
  const c = K.makeVoiceKey({ loadHook: () => { throw new Error("x"); }, globalShortcut: gs4, platform: "win32", onToggle: () => {} });
  assert.equal(c.apply({ choice: "custom", custom: "Alt+Shift+V" }).using, "custom"); assert.ok(gs4.reg.has("Alt+Shift+V"));
  assert.match(c.apply({ choice: "custom", custom: "Control+Alt+T" }).why, /taken/);
  assert.deepEqual(c.apply({ enabled: false }), { using: "", why: "" }); assert.equal(gs4.reg.size, 0);
  // A double Shift doesn't fire a recorded shortcut's setting.
  let t2 = 0; const hk5 = hook();
  const c5 = K.makeVoiceKey({ loadHook: () => hk5, globalShortcut: fakeShortcut(), platform: "win32", onToggle: () => t2++ });
  c5.apply({ choice: "custom", custom: "Alt+Shift+V" });
  for (const t of [0, 200]) { hk5.h.on.keydown({ keycode: 42 }); hk5.h.on.keyup({ keycode: 42 }); }
  assert.equal(t2, 0);
});

test("V-key3 recorded shortcuts must be modifiers and one key", () => {
  for (const ok of ["Alt+Space", "Control+Shift+V", "Command+Alt+K", "Alt+F5"]) assert.equal(K.validAccelerator(ok), true, ok);
  for (const no of ["", "V", "Shift", "Alt+Shift", "Alt+Shift+Ctrl+Cmd+V", "Alt+Ü", "Foo+V"]) assert.equal(K.validAccelerator(no), false, no);
  // Nothing about keys is kept: the key file never writes or sends.
  const src = read("voice-key.js");
  assert.doesNotMatch(src, /writeFile|fetch\(|ipcRenderer|webContents/);
});

// ── THE PAID LINE ──
test("V-line1 connects when the person talks, hangs up after the quiet time, the wave stays", () => {
  assert.equal(L.QUIET_MS, 10_000);
  const l = L.makeLine();
  assert.equal(l.step({ now: 0 }), null, "open and quiet: nothing paid");
  assert.equal(l.step({ now: 100, talking: true }), "connect");
  assert.equal(l.step({ now: 5000 }), null);
  assert.equal(l.step({ now: 9000, aiBusy: true }), null, "the AI speaking keeps it");
  assert.equal(l.step({ now: 18000 }), null);
  assert.equal(l.step({ now: 19001 }), "disconnect");
  assert.equal(l.step({ now: 20000, talking: true }), "connect");
  assert.equal(l.step({ now: 20100, open: false }), "disconnect", "closing the bubble hangs up");
});
test("V-line2 muted: talking never connects, a report still does; Always connected stays up", () => {
  const l = L.makeLine();
  assert.equal(l.step({ now: 0, talking: true, muted: true }), null);
  assert.equal(l.step({ now: 10, report: true, muted: true }), "connect");
  const a = L.makeLine({ alwaysConnected: true });
  assert.equal(a.step({ now: 0 }), "connect");
  assert.equal(a.step({ now: 60_000 }), null);
  a.setAlways(false);
  assert.equal(a.step({ now: 120_000 }), "disconnect");
  const d = L.makeLine(); d.step({ now: 0, talking: true }); d.dropped(); assert.equal(d.step({ now: 1, talking: true }), "connect");
});
test("V-line3 the loudness check hears talking over the room and ignores quiet noise; the first words are kept", () => {
  const v = L.makeVad();
  let t = 0, ev = [];
  for (let i = 0; i < 50; i++) { const e = v.feed(0.004, (t += 40)); if (e) ev.push(e); }
  assert.deepEqual(ev, [], "room noise only");
  for (let i = 0; i < 10; i++) { const e = v.feed(0.08, (t += 40)); if (e) ev.push(e); }
  assert.deepEqual(ev, ["start"]);
  for (let i = 0; i < 30; i++) { const e = v.feed(0.003, (t += 40)); if (e) ev.push(e); }
  assert.deepEqual(ev, ["start", "stop"]);
  const p = L.makePreroll(600);
  for (let i = 0; i < 40; i++) p.push("c" + i, i * 40);
  const kept = p.take();
  assert.ok(kept.length >= 14 && kept.length <= 16); assert.equal(kept.at(-1), "c39"); assert.equal(p.size(), 0);
});
test("V-line4 the session settings: the voice, speed, server turn detection, 24 kHz PCM, tools, the context", () => {
  const u = L.sessionUpdate({ voice: "rex", speed: 9, tools: [{ type: "web_search" }], context: "BOARD", reports: ["Docs finished"] });
  assert.equal(u.type, "session.update");
  assert.equal(u.session.voice, "rex");
  assert.equal(u.session.audio.output.speed, 1.5);
  assert.deepEqual(u.session.turn_detection, { type: "server_vad" });
  assert.deepEqual(u.session.audio.input.format, { type: "audio/pcm", rate: 24000 });
  assert.match(u.session.instructions, /BOARD/); assert.match(u.session.instructions, /Docs finished/);
  assert.equal(L.sessionUpdate({ voice: "nobody" }).session.voice, "eve");
  assert.doesNotMatch(L.INSTRUCTIONS, /Claude|Anthropic/);
  assert.equal(L.VOICES.length, 26); assert.equal(L.VOICES[0], "Eve"); assert.equal(L.DEFAULT_VOICE, "eve");
  assert.equal(L.clampSpeed(0.1), 0.7); assert.equal(L.clampVolume(150), 100); assert.equal(L.clampVolume("x"), 80);
});
test("V-line5 the wave: bell-shaped, moves with the voice, flat when muted; PCM round trip", () => {
  const idle = L.waveBars({ t: 0 }), loud = L.waveBars({ t: 0, level: 0.3 }), flat = L.waveBars({ flat: true });
  assert.equal(idle.length, 64);
  assert.ok(Math.max(...loud) > Math.max(...idle) * 2);
  assert.ok(loud[32] > loud[0]);
  assert.ok(flat.every((h) => h === 3));
  const f = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const back = L.pcm16ToFloat(L.floatToPcm16(f));
  for (let i = 0; i < f.length; i++) assert.ok(Math.abs(back[i] - f[i]) < 0.001);
  assert.ok(Math.abs(L.rms(new Float32Array([0.5, -0.5])) - 0.5) < 1e-9);
});

// ── THE TRANSCRIPT ──
test("V-tr1 the transcript: the AI's lines on the left under the voice's name, the person's on the right as You, no tool steps", () => {
  const h = [{ who: "ai", text: "Hey, what do you need?" }, { who: "person", text: "Fix the sign-in bug" }, { who: "tool", text: "start_chat {}" }, { who: "ai", text: " On it. " }];
  assert.deepEqual(L.transcriptLines(h, "luna"), [
    { side: "ai", name: "Luna", text: "Hey, what do you need?" },
    { side: "me", name: "You", text: "Fix the sign-in bug" },
    { side: "ai", name: "Luna", text: "On it." },
  ]);
  assert.equal(L.cleanHistory(Array.from({ length: 300 }, (_, i) => ({ who: "person", text: "x" + i }))).length, 200);
  const html = read("voice.html"), js = read("voice-overlay.js");
  // The owner's look: the higher darkness, the white wave, the white pill, no box behind the lines.
  assert.match(html, /rgba\(0,0,0,\.97\) 0,rgba\(0,0,0,\.92\) 25%,rgba\(0,0,0,\.75\) 45%,rgba\(0,0,0,\.35\) 60%,rgba\(0,0,0,0\) 72%/);
  assert.match(html, /body\.tr \.wave i\{background:#e9e9e9/);
  assert.match(html, /\.pill\.is-white\{background:rgba\(255,255,255,\.9\);color:#111/);
  assert.doesNotMatch(html.match(/\.tx\{[^}]*\}/)[0], /background/);
  assert.match(js, /data-transcript title="Transcript"/); assert.match(js, /S\.transcript = false/, "closed by default each time");
  // Kept after the bubble closes, on this computer.
  const d = mkdtempSync(join(tmpdir(), "vt-"));
  const st = V.makeTranscriptStore(join(d, "t.json"));
  st.save(h); assert.equal(V.makeTranscriptStore(join(d, "t.json")).get().length, 4);
});

// ── THE TOOLS AND THEIR NAMES ──
/** Every tool name Coder's own agent has (coder/container), read from its code. */
function coderToolNames() {
  const dir = new URL("../../container/", import.meta.url);
  const names = new Set();
  for (const f of readdirSync(dir)) {
    if (!/\.mjs$/.test(f)) continue;
    const src = readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/\bname:\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g)) names.add(m[1]);
    for (const m of src.matchAll(/["'](Read|Write|Edit|Grep|Glob|web_fetch|web_search)["']/g)) names.add(m[1]);
  }
  return names;
}
test("V-tools1 the naming rule: a voice tool never has the name of one of Coder's tools", () => {
  const coder = coderToolNames();
  for (const n of ["stop_chat", "read_chat", "rename_chat", "Read", "Grep", "Glob"]) assert.ok(coder.has(n), "Coder has " + n);
  for (const n of T.toolNames()) assert.ok(!coder.has(n), n + " clashes with a Coder tool");
  // (One chat at a time, 2026-12-17: switch_chat and mute_chat added; the acting tools take no chat. voicechat-1217.test.mjs.)
  assert.deepEqual(T.toolNames(), ["start_chat", "send_to_chat", "switch_chat", "mute_chat", "stop_updates", "stop_chat2", "rename_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan", "open_chat", "change_settings", "memory_read", "memory_save", "Read2", "Grep2", "Glob2", "git_info"]);
  assert.deepEqual(T.XAI_TOOLS, [{ type: "web_search" }, { type: "x_search" }]);
  for (const t of T.TOOL_DEFS) { assert.equal(t.type, "function"); assert.equal(t.parameters.type, "object"); assert.ok(t.description.length > 10); }
  // Nothing that edits, writes, runs commands or pushes.
  assert.ok(!T.toolNames().some((n) => /write|edit|bash|powershell|push|run_command|delete/i.test(n)));
});

function folderWith() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "vtools-")));
  const proj = join(root, "proj"), other = join(root, "other");
  mkdirSync(join(proj, "src"), { recursive: true }); mkdirSync(join(proj, ".coder")); mkdirSync(join(proj, "node_modules", "x"), { recursive: true }); mkdirSync(other);
  writeFileSync(join(proj, "src", "a.js"), "const x = 1;\nfunction signIn() {}\n");
  writeFileSync(join(proj, "src", "b.ts"), "signIn();\n");
  writeFileSync(join(proj, ".env"), "TOKEN=nope\n");
  writeFileSync(join(proj, "private.txt"), "hidden\n");
  writeFileSync(join(proj, "node_modules", "x", "i.js"), "signIn\n");
  writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify({ permissions: { deny: ["Read(private.txt)"] } }));
  writeFileSync(join(other, "x.txt"), "outside\n");
  return { root, proj, other };
}
test("V-tools2 the read-only looks stay in trusted folders and the folder's rules", () => {
  const { proj, other } = folderWith();
  const calls = [];
  const looks = T.makeLooks({ trusted: () => [proj], lastFolder: () => proj, git: (args, cwd) => { calls.push([args, cwd]); return { status: 0, stdout: "## main\n M src/a.js\n" }; } });
  assert.match(looks.Read2({ path: "src/a.js" }).text, /signIn/);
  assert.equal(looks.Read2({ path: "src/a.js", offset: 2, limit: 1 }).text, "function signIn() {}");
  assert.match(looks.Read2({ path: join(other, "x.txt") }).error, /outside your trusted folders/);
  assert.match(looks.Read2({ path: ".env" }).error, /secrets/);
  assert.match(looks.Read2({ path: "private.txt" }).error, /permission rules/);
  assert.match(looks.Read2({ path: "../other/x.txt" }).error, /outside/);
  const g = looks.Grep2({ pattern: "signIn" });
  assert.equal(g.matches, 2, "node_modules and .env skipped");
  assert.equal(looks.Grep2({ pattern: "signIn", glob: "*.ts" }).matches, 1);
  assert.match(looks.Grep2({ pattern: "(" }).error, /valid/);
  assert.deepEqual(looks.Glob2({ pattern: "**/*.js" }).files, ["src/a.js"]);
  assert.ok(!looks.Glob2({ pattern: "**/*" }).files.some((f) => f.includes(".env") || f.includes("private")));
  const gi = looks.git_info({ what: "status" });
  assert.match(gi.text, /main/);
  assert.deepEqual(calls[0][0].slice(-3), ["status", "--short", "--branch"]);
  looks.git_info({ what: "push" }); assert.deepEqual(calls[1][0].slice(-3), ["status", "--short", "--branch"], "only fixed read-only commands");
  assert.match(T.makeLooks({ trusted: () => [] }).Read2({ path: "a" }).error, /No folder is trusted/);
});
test("V-tools3 memory: reads Coder's notes, saves a note the Memory page shows, listed in MEMORY.md", () => {
  const files = { "MEMORY.md": "- [user](user.md) - who\n" };
  const memo = { list: (f) => (f === "/p/app" ? { ok: true, files: { ...files } } : { ok: false, why: "no" }), save: (f, n, t) => { files[n] = t; return { ok: true }; } };
  const m = T.makeMemoryTools({ memo, trusted: () => ["/p/app"], lastFolder: () => "/p/app", now: () => new Date("2026-12-17T10:00:00Z") });
  assert.deepEqual(m.memory_read({}).notes, ["MEMORY.md"]);
  assert.match(m.memory_read({ folder: "app" })["MEMORY.md"], /user/);
  assert.match(m.memory_read({ folder: "nope" }).error, /No trusted folder/);
  assert.equal(m.memory_save({ text: "Prefers short answers" }).ok, true);
  assert.match(files["voice-notes.md"], /^---\nname: voice-notes/); assert.match(files["voice-notes.md"], /2026-12-17: Prefers short answers/);
  assert.match(files["MEMORY.md"], /\[voice-notes\]\(voice-notes\.md\)/);
  m.memory_save({ text: "Second" }); assert.equal((files["MEMORY.md"].match(/voice-notes\.md/g) || []).length, 1);
  assert.match(m.memory_save({ text: "x", name: "MEMORY.md" }).error, /its own note/);
  assert.match(T.memoryText(memo, "/p/app"), /MEMORY\.md/);
});
test("V-tools4 the tool calls: the page's ops on the picked chat, looks matched on titles, bad arguments said plainly", async () => {
  const asked = [];
  const chats = [{ chat: "c-aaa", title: "Fix sign-in bug" }, { chat: "c-bbb", title: "Tabs test" }, { chat: "c-ccc", title: "Tabs layout" }];
  let target = "c-bbb";
  const tools = T.makeVoiceTools({
    page: async (op, a) => { asked.push([op, a]); return { ok: true }; },
    looks: { Read2: () => ({ text: "x" }) },
    match: async (q) => B.matchChat(chats, q, target),
    target: () => target,
  });
  assert.equal(JSON.parse(await tools.run("stop_chat2", '{"chat":"sign-in"}')).ok, true);
  assert.deepEqual(asked.at(-1), ["stop", { chat: "c-bbb" }], "always the picked chat, never one the voice names");
  assert.match(JSON.parse(await tools.run("read_chat2", '{"chat":"tabs"}')).ask, /Tabs test; Tabs layout/);
  await tools.run("read_chat2", '{"chat":"sign-in"}'); assert.deepEqual(asked.at(-1), ["read", { chat: "c-aaa" }], "a look may name any chat");
  await tools.run("send_to_chat", { text: "go" }); assert.deepEqual(asked.at(-1), ["send", { text: "go", chat: "c-bbb" }]);
  assert.match(JSON.parse(await tools.run("start_chat", '{"request":"fix it"}')).error, /talking in a chat already/);
  target = "";
  await tools.run("start_chat", '{"request":"fix it"}'); assert.equal(asked.at(-1)[0], "start");
  assert.match(JSON.parse(await tools.run("send_to_chat", '{"text":"x"}')).error, /New chat: start it with start_chat/);
  assert.match(JSON.parse(await tools.run("list_chats", "{bad")).error, /valid JSON/);
  assert.match(JSON.parse(await tools.run("bash", "{}")).error, /no tool named/);
  const none = T.makeVoiceTools({ page: async () => null, looks: {} });
  assert.match(JSON.parse(await none.run("list_chats", "{}")).error, /window didn't answer/);
});

// ── THE STATUS BOARD, WHICH CHAT, WHAT IT SAYS ──
test("V-board1 the board: needs you first, then just finished or failed, then working, done earlier only when asked", () => {
  const now = 1_000_000;
  const chats = [
    { chat: "d", title: "Old docs", status: "idle", unseen: false, endedAt: 1 },
    { chat: "w2", title: "Long build", status: "working", since: now - 30 * 60000 },
    { chat: "f", title: "Lint", status: "failed", unseen: true, endedAt: now - 1000 },
    { chat: "n", title: "Tabs test", status: "waiting", card: { kind: "permission", what: "npm test" } },
    { chat: "w1", title: "Sign-in fix", status: "working", since: now - 2 * 60000 },
    { chat: "j", title: "Readme", status: "idle", unseen: true, endedAt: now - 500 },
  ];
  assert.deepEqual(B.statusBoard(chats, { now }).map((r) => r.chat), ["n", "j", "f", "w2", "w1"]);
  assert.deepEqual(B.statusBoard(chats, { now, withDone: true }).map((r) => r.chat), ["n", "j", "f", "w2", "w1", "d"]);
  const t = B.boardText(chats, { now });
  assert.match(t.split("\n")[0], /Tabs test.*NEEDS YOU \(npm test\)/);
  assert.match(t, /Long build.*working for 30 minutes/);
  assert.doesNotMatch(t, /Old docs/);
  assert.equal(B.boardText([]), "No chats are running or waiting.");
});
test("V-board2 which chat: this chat is the open one, names match titles, two matches are asked about", () => {
  const chats = [{ chat: "c1", title: "Fix sign-in bug" }, { chat: "c2", title: "Tabs test" }, { chat: "c3", title: "Tabs layout" }, { chat: "c4", title: "Docs" }];
  assert.deepEqual(B.matchChat(chats, "this chat", "c4"), { chat: "c4", title: "Docs" });
  assert.deepEqual(B.matchChat(chats, "this one", ""), { noOpen: true });
  assert.deepEqual(B.matchChat(chats, "c2"), { chat: "c2", title: "Tabs test" });
  assert.deepEqual(B.matchChat(chats, "the sign-in fix"), { chat: "c1", title: "Fix sign-in bug" });
  assert.deepEqual(B.matchChat(chats, "Tabs Test"), { chat: "c2", title: "Tabs test" });
  assert.deepEqual(B.matchChat(chats, "the tabs chat"), { ambiguous: ["Tabs test", "Tabs layout"] });
  assert.deepEqual(B.matchChat(chats, "docs chat"), { chat: "c4", title: "Docs" });
  assert.deepEqual(B.matchChat(chats, "payments"), { none: true });
  assert.deepEqual(B.matchChat(chats, ""), { none: true });
});
test("V-board3 unasked news: the picked chat's approvals, answers and failures; another chat only when it needs you; bundled in one sentence", () => {
  assert.equal(B.bundleReports([{ kind: "finished", text: "Readme finished" }]), "Readme finished.");
  assert.equal(B.bundleReports([{ kind: "finished", text: "Readme finished" }, { kind: "needs", text: "Tabs test needs you: npm test" }, { kind: "failed", text: "Lint failed." }]), "Tabs test needs you: npm test, Lint failed and Readme finished.");
  assert.equal(B.bundleReports([]), "");
  let t = 0;
  const r = V.makeReports({ now: () => t });
  r.setTarget("a");
  assert.equal(r.note({ chat: "a", title: "Sign-in fix", status: "working" }), null, "never progress");
  t = 5;
  assert.equal(r.note({ chat: "a", status: "idle" }).kind, "answer", "the picked chat's answer is read back");
  r.note({ chat: "b", title: "Not picked", status: "working" });
  assert.equal(r.note({ chat: "b", status: "idle" }), null, "another chat finishing stays quiet");
  assert.equal(r.note({ chat: "b", status: "failed", why: "x" }), null, "another chat failing stays quiet");
  assert.equal(r.board().find((x) => x.chat === "b").unseen, true, "but it is on the board");
  assert.equal(r.note({ chat: "c", title: "Tabs", status: "waiting", card: { kind: "plan" } }).kind, "alert");
  r.note({ chat: "a", status: "working" });
  assert.match(r.note({ chat: "a", status: "failed", why: "exit 1" }).text, /Sign-in fix failed: exit 1/);
  assert.deepEqual(r.take().map((x) => x.kind), ["answer", "alert", "failed"]);
  assert.equal(r.size(), 0);
});
test("V-board4 context: older talk squeezed, the last exchanges kept, a past talk's summary kept short", () => {
  const h = Array.from({ length: 40 }, (_, i) => ({ who: i % 2 ? "ai" : "person", text: "line " + i + " " + "word ".repeat(30) }));
  const c = B.compactHistory(h, { keep: 6 });
  assert.match(c.summary, /^\(Earlier, in short\)/); assert.ok(c.summary.length < 1000);
  assert.match(c.recent, /line 39/); assert.doesNotMatch(c.recent, /line 30 /);
  assert.deepEqual(B.compactHistory([{ who: "person", text: "hi" }]).summary, "");
  const p = B.pastSummary([{ who: "person", text: "Fix the sign-in bug" }, { who: "tool", text: "start_chat" }, { who: "ai", text: "Started Fix sign-in bug." }], 7);
  assert.equal(p.at, 7); assert.match(p.text, /Asked: Fix the sign-in bug\. Answered: Started Fix sign-in bug\./);
  assert.equal(B.pastSummary([]), null);
  const d = mkdtempSync(join(tmpdir(), "vp-"));
  const past = V.makePastTalks(join(d, "p.json"));
  for (let i = 0; i < 35; i++) past.add({ at: i, text: "talk " + i });
  assert.equal(V.makePastTalks(join(d, "p.json")).get().length, 30);
  assert.match(B.pastText(past.get(), 2), /talk 34[\s\S]*talk 33/);
});

// ── THE APP'S SIDE ──
test("V-app1 settings: defaults, only known values, a bad shortcut refused", () => {
  const d = mkdtempSync(join(tmpdir(), "vs-"));
  const s = V.makeSettings(join(d, "v.json"));
  assert.deepEqual(s.get(), { enabled: true, key: "doubleShift", custom: "", voice: "eve", voiceModel: "grok-voice-3.0", speed: 1, volume: 80, alwaysConnected: false, toldFallback: false, askedAccess: false });
  s.set({ voice: "luna", speed: 3, volume: -4, alwaysConnected: true, evil: 1 });
  const again = V.makeSettings(join(d, "v.json")).get();
  assert.equal(again.voice, "luna"); assert.equal(again.speed, 1.5); assert.equal(again.volume, 0); assert.equal(again.alwaysConnected, true); assert.ok(!("evil" in again));
  assert.match(s.set({ custom: "V" }).error, /can't be used/);
  assert.equal(s.set({ key: "custom" }).key, "doubleShift", "custom with no shortcut falls back");
});
test("V-app2 the page bridge: answers, no page, no answer", async () => {
  let posted = null;
  const b = V.makePageBridge({ post: (m) => { posted = m; return true; }, ms: 50, unref: false });
  const p = b.ask("list", { x: 1 });
  assert.equal(posted.op, "list");
  b.reply(posted.id, { chats: [] });
  assert.deepEqual(await p, { chats: [] });
  assert.equal(await b.ask("list"), null, "no answer in time");
  assert.equal(await V.makePageBridge({ post: () => false }).ask("list"), null);
  assert.equal(b.reply("nope", 1), false);
});
test("V-app3 main.js: the overlay, the key, the tray, the page's routes; preloads; packaging of the key hook", () => {
  const main = read("main.js"), pre = read("preload.js"), vpre = read("voice-preload.js"), pkg = JSON.parse(read("package.json"));
  assert.ok(main.includes("quitting }) || (!quitting && voiceKeeps())"), "closing hides while voice mode is on");
  assert.match(main, /Voice mode \(" \+ voiceKeyLabel\(\)/);
  assert.match(main, /showInactive\(\)/, "never takes the focus");
  assert.match(main, /setIgnoreMouseEvents\(true, \{ forward: true \}\)/, "clicks go through");
  assert.match(main, /permission === "media" && w === wc/, "the overlay's microphone only");
  for (const ch of ["voice:state", "voice:token", "voice:tool", "voice:tts", "voice:sample", "voice:history", "voice:saveHistory"]) assert.match(main, new RegExp('"' + ch + '", voiceOnly|"' + ch + '", \\(e'), ch);
  for (const ch of ["voice:settings", "voice:setSettings", "voice:reply", "voice:event", "voice:toggle"]) assert.match(main, new RegExp('"' + ch + '", allowed'), ch);
  assert.match(pre, /voice: \{[\s\S]*onCmd/);
  assert.match(vpre, /exposeInMainWorld\("voiceApp"/);
  assert.equal(pkg.dependencies["uiohook-napi"], "1.5.5");
  assert.ok(pkg.build.asarUnpack.includes("node_modules/uiohook-napi/**"));
  assert.match(pkg.build.mac.x64ArchFiles, /uiohook-napi\/prebuilds/);
  for (const f of ["voice.js", "voice-key.js", "voice-tools.js", "voice-board.js", "voice-logic.js", "voice-preload.js", "voice.html", "voice-overlay.js", "voice-worklet.js"]) assert.ok(pkg.build.files.includes(f), f);
  assert.match(pkg.build.mac.extendInfo.NSMicrophoneUsageDescription, /voice mode/);
  // The overlay connects only to xAI's voice line and loads only its own scripts.
  assert.match(read("voice.html"), /connect-src wss:\/\/api\.x\.ai; /);
  for (const f of ["voice.html", "voice-overlay.js", "voice-logic.js", "voice-tools.js", "voice-board.js"]) assert.doesNotMatch(read(f), /Claude|Anthropic/, f);
});

test("V-notes the next version's release notes tell of voice mode, with no assistant names or emojis", () => {
  const { checkNotes, loadNotes, NOTES_DIR } = require("../whats-new.js");
  assert.equal(checkNotes(NOTES_DIR, "0.1.66"), null);
  const n = loadNotes(NOTES_DIR).find((x) => x.version === "0.1.66");
  assert.ok(n.new.some((t) => /Voice mode/.test(t)));
  for (const t of [...n.new, ...n.fixed]) assert.doesNotMatch(t, /Claude|Anthropic|\p{Extended_Pictographic}/u);
});

test("V-card approvals in voice are spoken, never shown: Yes (once), No, or No with what to do instead; no always-allow (owner, 2026-12-17)", () => {
  const def = T.TOOL_DEFS.find((t) => t.name === "answer_approval");
  assert.deepEqual(def.parameters.properties.choice.enum, ["allow_once", "deny", "deny_with_instruction"]);
  assert.ok(def.parameters.properties.instruction, "the words for deny_with_instruction");
  // Said briefly in the voice's own words, the command only when asked.
  assert.match(L.INSTRUCTIONS, /nothing is shown on screen/);
  assert.match(L.INSTRUCTIONS, /never the request word for word/);
  assert.match(L.INSTRUCTIONS, /give the exact command or path only if the person asks/);
  assert.match(L.INSTRUCTIONS, /yes is allow_once, no is deny, and anything else they say about it is deny_with_instruction/);
  assert.match(L.INSTRUCTIONS, /There is no always-allow by voice/);
  // No card on the overlay, and no way for it to answer one by click.
  const ov = read("voice-overlay.js"), html = read("voice.html"), pre = read("voice-preload.js"), main = read("main.js");
  assert.doesNotMatch(ov, /data-card|drawCards|onCards|answerCard/);
  assert.doesNotMatch(html, /id="cards"|\.card\{/);
  assert.doesNotMatch(pre, /answerCard|voice:cards/);
  assert.doesNotMatch(main, /voice:answerCard|voice:cards|voiceCards/);
  // (Since the natural-talk change, 2026-12-17: the approval goes to the voice as Coder's report to retell, VC-11.)
  assert.match(ov, /instructions: L\.retell\(r\)/);
  assert.match(L.retell({ kind: "needs", card: { kind: "permission", what: "npm test" } }), /A NEW STEP after anything said before, and nothing of it has been done: Coder is stopped and waiting for the person's yes or no\. Your whole answer is one short question asking whether Coder may do it, such as: "It wants to do this: npm test\. Okay\?"/);
});
