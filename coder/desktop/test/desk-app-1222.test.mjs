// THE DESKTOP APP AT ITS LIMITS (2026-12-22; docs/features/desktop-app.md): its menu and shortcuts, a second start, links, the page
// in trouble, the voice view crashing, sleep, another account, the window's place, right-click menus. The app's own main.js in a real
// Electron, in both looks (fixtures/desk-app-cases.js); nothing on the network. DA1 is plain code.
// On real Windows: DESK_APP_LIVE=1 node --test --test-concurrency=1 test/desk-app-1222.test.mjs (test-windows.yml, suite "places").
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url)), WIN = process.platform === "win32", LIVE = process.env.DESK_APP_LIVE === "1";
const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const has = (...c) => c.every((x) => spawnSync("sh", ["-c", "command -v " + x]).status === 0);
const runnable = electron && (LIVE || (process.platform === "linux" && has("xvfb-run", "openbox", "xdotool")));
const skip = !runnable && "no Electron, or no desktop to run it on";
function run(name, one, { env = {}, args = [], state = null, look = null } = {}) {
  const ud = mkdtempSync(join(tmpdir(), "desk-app-"));
  if (state !== null) writeFileSync(join(ud, one ? "window.json" : "coder-window.json"), state);
  if (look) writeFileSync(join(ud, "look.json"), JSON.stringify(look));
  const a = [...(WIN ? [] : ["--no-sandbox"]), "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--user-data-dir=" + ud, ...args, join(here, "fixtures", "one-view-electron.js")];
  const e = { ...process.env, GOFARTHER_ONE_VIEW: one ? "1" : "0", DESK_APP_CASE: name, ...env }; delete e.ELECTRON_RUN_AS_NODE;
  const r = process.platform === "linux" ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1440x900x24", "sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh", electron, ...a], { encoding: "utf8", timeout: 170000, env: e }) : spawnSync(electron, a, { encoding: "utf8", timeout: 160000, env: e });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice(11)); if (LIVE) console.log(name + (one ? " new " : " old ") + JSON.stringify(o).slice(0, 3000));
  assert.equal(o.error, undefined, o.error + " " + (o.at || ""));
  return o;
}
const T = { skip, timeout: 200000 }, LOOKS = [["the new layout", true], ["the look of today", false]];

test("DA1 the right-click menu: spelling, the usual four in a text box, a link's address, words picked; nothing where there is nothing", () => {
  const { contextItems } = require("../context-menu.js"), did = [], f = { canCut: true, canCopy: true, canPaste: true, canSelectAll: true };
  const of = (p) => contextItems(p, (n, v) => did.push([n, v])), names = (p) => of(p).map((i) => i.label || "-");
  assert.deepEqual(names({}), []); assert.deepEqual(names(null), []); assert.deepEqual(names({ selectionText: "  \n " }), []);
  assert.deepEqual(names({ isEditable: true, editFlags: f }), ["Cut", "Copy", "Paste", "Select all"]);
  assert.deepEqual(of({ isEditable: true, editFlags: { canPaste: true } }).map((i) => i.enabled), [false, false, true, false]);
  const many = of({ isEditable: true, editFlags: f, misspelledWord: "helo", dictionarySuggestions: ["hello", "help", "held", "hero", "halo", "hole", "hells"] });
  assert.deepEqual(many.map((i) => i.label || "-"), ["hello", "help", "held", "hero", "halo", "-", "Add to dictionary", "-", "Cut", "Copy", "Paste", "Select all"]);
  many[0].click(); many[6].click(); assert.deepEqual(did, [["spell", "hello"], ["learn", "helo"]]);
  assert.deepEqual(names({ isEditable: true, editFlags: f, misspelledWord: "qzx", dictionarySuggestions: [] }).slice(0, 3), ["No suggestions", "-", "Add to dictionary"]);
  assert.deepEqual(names({ linkURL: "https://example.com/", selectionText: "a" }), ["Copy link", "-", "Copy"]);
  assert.deepEqual(names({ linkURL: "javascript:alert(1)" }), []);
  did.length = 0; of({ linkURL: "mailto:ana@example.com?subject=x" })[0].click(); assert.deepEqual(did, [["link", "ana@example.com"]]);
  assert.deepEqual(names({ mediaType: "image", hasImageContents: true, x: 1, y: 2 }), ["Copy image"]);
  assert.match(readFileSync(join(here, "..", "package.json"), "utf8"), /"context-menu\.js"/, "it is in the installed app");
});

for (const [look, one] of LOOKS) {
  test("DA2 the menu, " + look + ": New chat keeps the page (from a chat, from Settings, with the window away); zoom stops at half and double; full screen never brings a hidden window up; the tray", T, () => {
    const o = run("menu", one);
    assert.deepEqual([o.same, o.fromSettings], [true, [false, true]], "New chat: the same page, on the new chat's screen");
    assert.deepEqual([o.reloaded, o.full, o.unfull], [true, true, true]); assert.deepEqual(o.zoom.slice(1, 3), [2, 0.5]); assert.equal(o.zoom[3], o.zoom[0]);
    assert.deepEqual(o.awayFull, [false, false], "Toggle Full Screen with the window hidden does nothing"); assert.deepEqual(o.awayNew, [true, true, !one], "New chat brings Coder back");
    assert.deepEqual(o.tray, ["Open Go Farther", "Open Coder", "Quit Go Farther"]); assert.deepEqual(o.trayOpen, [true, false]);
    const keys = o.items.filter((i) => i[2]).map((i) => i[2]); assert.equal(new Set(keys).size, keys.length, "no key does two things");
  });
  test("DA3 the shortcuts with real keys, " + look, T, () => {
    const o = run("keys", one); assert.deepEqual([o.newChat, o.full, o.unfull, o.reloaded], [true, true, true, true]); assert.deepEqual(o.zoom, [true, true, true]);
    if (one || WIN) assert.equal(o.quit, true); // (the small window under Linux's test desktop loses the keys after a reload)
  });
  test("DA4 opened again while it is open, " + look + ": the second ends at once and touches no file, the first comes up (minimized or hidden), a sign-in link gets there; three at once", T, () => {
    const o = run("second", one); assert.deepEqual([o.first.code, o.first.out.trim(), o.untouched, o.up, o.shown, o.link, o.windows, o.three], [0, "", true, [true, false], true, 1, one ? 1 : 2, [0, 0, 0]]);
  });
  test("DA5 links and downloads, " + look, T, () => {
    const o = run("links", one), opens = (u) => o.out[u].length;
    for (const u of ["https://example.com/a?b=c#d", "http://localhost:3000/", "mailto:ana@example.com"]) assert.deepEqual(o.out[u], [u]);
    for (const u of ["javascript:alert(1)", "file:///etc/passwd", "ms-settings:privacy", "smb://host/share", "gofarther://signin?id=x", "data:text/html,hi", "about:blank"]) assert.equal(opens(u), 0, u);
    assert.deepEqual([o.stayed, o.clicked.length, o.windows], [true, 3, one ? 1 : 2]);
    assert.ok(o.badLinks.every((u) => u === "https://gofarther.dev/"), "only the exact sign-in link is read"); assert.deepEqual(o.goodLink, ["https://gofarther.dev/#gf_oauth=" + "a".repeat(43)]);
    assert.equal(o.downloads.length, 4); assert.ok(o.downloads.every((d) => d[1] === "completed" && d[2] === "hello")); assert.doesNotMatch(String(o.downloads[1][0]), /[\/*?]/);
  });
  test("DA6 the page in trouble, " + look + ": it crashes and comes back; not answering, the person is asked once; crashing again and again, it says so", T, () => {
    const o = run("page", one); assert.equal(o.crashed, "came back"); assert.deepEqual(o.hung, [["Coder isn't answering.", "Wait,Load again"]]); assert.equal(o.reloaded, true); assert.match(o.often, /^Coder's window stopped working/); assert.equal(o.again, true);
  });
  for (let i = 1; i <= (Number(process.env.DESK_APP_TIMES) || 1); i++) test("DA7 the voice view crashes, " + look + ": nothing dead is left over the screen, its microphone is off, and it opens again", T, () => {
    const o = run("voicecrash", one); assert.notEqual(o.crashed, true); assert.deepEqual(o.after, { window: true, voice: !one }); assert.equal(o.again, true); if (one) assert.equal(o.coderVoice, false, "Coder's voice is off in the message box too");
  });
  test("DA8 the window's place, " + look + ": kept; started hidden it stays hidden, and fills the screen again when it is opened; a place on no screen, a tiny size or a broken file: the usual place", T, () => {
    const big = JSON.stringify({ x: 60, y: 40, width: 960, height: 600, maximized: true });
    const a = run("state", one, { state: big, args: ["--hidden"] }); assert.deepEqual([a.start.shown, a.start.max, a.opened.shown, a.opened.max], [false, false, true, true]);
    const b = run("state", one, { state: big.replace("true", "false") }); assert.equal(b.start.max, false); assert.equal(b.start.b.width, 960); assert.equal(b.start.b.x, 60);
    for (const s of [JSON.stringify({ x: 9000, y: -5000, width: 10, height: 99999 }), "not json"]) { const c = run("state", one, { state: s }), r = c.start.b, w = c.area; assert.ok(c.start.shown && r.x >= w.x && r.x + r.width <= w.x + w.width + 1 && r.width >= 380, JSON.stringify(r)); }
  });
}
test("DA9 no internet, and a server that fails: a page that says which, in the person's look, and Try again", T, () => {
  const a = run("page", true, { env: { DESK_APP_SERVER: "off" } }); assert.match(a.said, /^Can't reach Go Farther/); assert.match(a.still[1], /Still can't reach it/); assert.equal(a.back, true);
  const b = run("page", false, { env: { DESK_APP_SERVER: "500" }, look: { theme: "dark", language: "en" } }); assert.match(b.said, /^Go Farther has a problem/); assert.equal(b.dark, "rgb(27, 27, 27)"); assert.equal(b.still[0], true); assert.equal(b.back, true);
});
test("DA10 the computer sleeps or is locked, in the new layout: Screen control is left and no microphone stays on, also after it wakes", T, () => {
  const o = run("sleep", true); for (const k of ["suspend", "lock-screen"]) assert.deepEqual(o[k], { mics: 0, voice: false, window: true, place: "coder", woke: [0, false] }, k); assert.deepEqual(o.coderVoice, [0, false]);
});
test("DA11 signing out and in as somebody else, in the new layout: the app stays open, and Coder comes up without Screen control's voice", T, () => {
  const o = run("account", true); assert.deepEqual(o.after, [{ window: true, voice: false, mics: 0 }, { window: true, voice: false, mics: 0 }]);
});
test("DA13 signing in and out in the new layout: the card is in the window, never the voice view; after it, Coder; every way out comes back to it", T, () => {
  const o = run("signin", true), card = { card: true, title: "Sign in to meet your Mates", coder: false, icons: false, window: true, voice: false, path: "/" }, inn = { card: false, coder: true, icons: true, window: true, voice: false, place: "coder" };
  const is = (k, want) => { for (const [f, v] of Object.entries(want)) assert.equal(o[k][f], v, k + "." + f + " " + JSON.stringify(o[k])); };
  assert.deepEqual(o.providers, process.platform === "darwin" ? ["Continue with Apple", "Continue with Google", "Continue with GitHub"] : ["Continue with Google", "Continue with GitHub"]);
  for (const k of ["first", "pushed", "out", "outScreen", "badBack", "ended", "deleted"]) is(k, card);
  for (const k of ["mfa", "googleMfa"]) is(k, { ...card, title: "Two-factor authentication" });
  for (const k of ["in", "mfaIn", "google"]) is(k, inn);
  assert.deepEqual(o.boxEmpty.map((b) => b[0]), ["cdMic", "cdVoiceMode"], "an empty box: the mic and the voice button");
  assert.deepEqual(o.boxWords.map((b) => b[0]), ["cdMic", "cdVoiceMode", "send"]); assert.deepEqual(o.boxEmpty[1].slice(1), o.boxWords[2].slice(1), "one place");
  for (const r of [o.boxEmpty, o.boxWords]) for (let i = 1; i < r.length; i++) assert.ok(r[i - 1][2] === r[i][2] && r[i - 1][1] - r[i][1] >= 34, "side by side, not touching: " + JSON.stringify(r));
  assert.match(o.browser, /^https:\/\/gofarther\.dev\/api\/auth\/oauth\/start\?provider=google&h=&from=desktop$/);
  assert.ok(!/gf-skip/.test(o.skip[0]) && o.skip[1] <= 1, "\"Go to the message box\" isn't over the icons: " + o.skip);
});
test("DA13b a page from before that card (the site not updated yet, or put back): nobody is left without a way to sign in; the earlier card comes, and Coder after it", T, () => {
  assert.deepEqual(run("signin-old", true).rounds, [[true, false], [true, false]]);
});
test("DA12 right-click in the real page: the box, a link, picked words; not on empty places, not over the page's own menus", T, () => {
  const o = run("context", true); assert.deepEqual(o.box[0].map((x) => x.replace("-", "")), ["Cut", "Copy", "Paste", "Select all"]); assert.deepEqual([o.link, o.words, o.nothing, o.own], [[process.platform === "darwin" ? ["Copy link", "Copy"] : ["Copy link"]], [["Copy"]], [], []]); /* (a Mac picks the word that is right-clicked) */ assert.equal(o.copied, "https://example.com/x");
});

// PERSONAL AND A TEAM (2026-12-25; account.js setPlace): the runners are made up, as below.
for (const [look, one] of LOOKS) test("DA17 a switch while chats work, " + look + ": asked first; Stay changes nothing; Switch ends them and only then goes; nothing working, it goes at once; the page that is left is refused", T, () => {
  const o = run("signin-place", one), team = "a1b2c3d4-e5f6-8aaa-8aaa-aaaaaaaaaaaa";
  assert.equal(o.asked, "Switch to Sunny Shop? 2 jobs are still working on this computer. Switching stops them. Stay Switch");
  assert.deepEqual(o.stay, ["You stayed where you were. Your work goes on.", "u1", ["local-aa", "local-bb", "local-cc"]]);
  assert.deepEqual(o.went, [team, []]); assert.deepEqual(o.idle, { ok: true }); assert.deepEqual(o.leftPage, ["refused", "refused"]); assert.deepEqual(o.back, ["u1", []]);
});

// QUITTING WHILE CODER WORKS (2026-12-22; quit-ask.js): the app asks first. The chats' runners are made up (fixtures/quit-runner.js).
const ASK = "Coder is still working. Quit anyway?";
for (const [look, one] of LOOKS) {
  test("DA13 quitting while a chat works, " + look + ": every way asks, once; Keep working changes nothing; more than one chat is counted; with the window away too; Quit quits", T, () => {
    const o = run("quit", one);
    for (const [k, w] of Object.entries(o.ways)) assert.deepEqual(w, [1, ASK, "Keep working,Quit", 0, 0, true, 1, true], k);
    assert.ok(Object.keys(o.ways).length >= (one ? 4 : 7), Object.keys(o.ways).join());
    assert.equal(o.two, "2 chats are still working. Quit anyway?"); assert.equal(o.hidden[0], 1); if (process.platform !== "darwin") assert.deepEqual(o.hidden.slice(1), [one ? "alone" : "voice view", false]);
    assert.deepEqual(o.min[0], 1); if (process.platform !== "darwin") assert.equal(o.min[1], false, "not held by a window nobody sees");
    assert.deepEqual([o.quit, o.boxes], [true, 1]);
  });
  test("DA14 nothing is working, " + look + ": no question (no chat open; an idle chat and one that doesn't answer, by Quit and by closing)", T, () => {
    for (const how of ["none", "quit", ...(one && process.platform !== "darwin" ? ["close"] : [])]) { const o = run("quitidle", one, { env: { QUIT_HOW: how } }); assert.deepEqual([o.quit, o.boxes], [true, 0], how); assert.ok(o.ms < 6000, how + " " + o.ms); }
  });
}
test("DA15 the question open: the work ends, and it goes and the app quits; the chat and the page answer nobody, it is still asked and Quit quits; the computer shuts down or ends the app, and nothing holds it", T, () => {
  const of = (how) => run("quitopen", true, { env: { QUIT_HOW: how } });
  const e = of("ends"); assert.deepEqual([e.still, e.taken, e.quit, e.boxes], [true, true, true, 1]);
  const h = of("hang"); assert.deepEqual([h.taken, h.quit, h.boxes], [undefined, true, 1]); assert.ok(h.asked < 3000, "asked after " + h.asked);
  if (!WIN) for (const how of ["shutdown", "end"]) { const s = of(how); assert.deepEqual([s.taken, s.quit, s.boxes], [true, true, 1], how); assert.ok(s.ms < 3500, how + " " + s.ms); }
  if (!WIN) { const n = of("none"); assert.deepEqual([n.quit, n.boxes], [true, 0]); }
});
if (process.platform !== "darwin") for (const [look, one] of LOOKS) test("DA16 the real question with real keys, " + look + ": Escape and Enter keep working; with the window away; Windows may shut down; it goes when the work ends", T, async () => {
  const out = process.env.PLACES_OUT, o = run("quitreal", one, { env: out ? { QUIT_SHOT: out } : {} });
  // (PLACES_PRINT=1: the pictures as text in the log too, as one-view-live.mjs does.)
  if (WIN && out && process.env.PLACES_PRINT === "1") for (const f of ["quit-question-two", "quit-question-away"].map((x) => x + (one ? "" : "-today"))) for (const l of (await require("./fixtures/win-desk.js").jpeg(join(out, f + ".png"), 1000)).match(/.{1,4000}/g) || []) console.log("PICTURE " + f + " " + l);
  assert.deepEqual([o.esc, o.enter, o.away, o.quit], [[true, 2], [true, 2], false, true]); if (WIN) assert.match(o.end, /^[1-9]\d* 0$/, "every window says yes to a shutdown");
});
