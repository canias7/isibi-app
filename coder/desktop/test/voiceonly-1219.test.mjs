// ONLY THE VOICE USES THE SCREEN, AND APP ACCESS (owner, 2026-12-19: "Computer use (the screen) belongs to the voice only";
// App access: None, Limited or Full, one at a time; the never-these apps filled in with password managers, banking, payment,
// investing and crypto apps; the computer's apps with their real icons). No network, no real screen: the file system and the
// icons are fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../computer.js");
const A = require("../computer-apps.js");
const VL = require("../voice-logic.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// ── A CHAT IS REFUSED ──
/** main.js's computerForChat, run on its own with a fake computer control. */
function chatSide() {
  const main = read("main.js");
  const from = main.indexOf("const CHAT_SCREEN_REFUSED"), to = main.indexOf("const fromCompWin");
  assert.ok(from > 0 && to > from, "computerForChat is in main.js");
  const did = [];
  const compCtl = { forget: (c) => did.push(["forget", c]), endTurn: (c) => did.push(["endTurn", c]), act: () => did.push(["act"]), grant: () => did.push(["grant"]), resume: () => did.push(["resume"]), watch: () => did.push(["watch"]) };
  // eslint-disable-next-line no-new-func
  const fn = new Function("compCtl", "process", main.slice(from, to) + "\nreturn computerForChat;")(compCtl, { platform: "darwin" });
  return { fn, did };
}
test("VO-chat1 a chat's step, answer, watch or resume is refused: \"Screen control is only for the voice.\"", () => {
  const { fn, did } = chatSide();
  for (const op of ["act", "grant", "watch", "resume", "anything"]) assert.throws(() => fn({ chat: "c1", op, args: { name: "click", args: { x: 1, y: 1 }, app: "Excel", scope: "chat" } }), /Screen control is only for the voice\./, op);
  assert.deepEqual(did, [], "computer control was never asked");
  // (An older agent asks first whether it is on: it is told it isn't here, so it offers no screen tools.)
  const st = fn({ chat: "c1", op: "state" });
  assert.equal(st.supported, false); assert.equal(st.mode, "none");
  // (Letting go still works: anything it held from before ends.)
  assert.equal(fn({ chat: "c1", op: "endTurn" }), true); assert.equal(fn({ chat: "c1", op: "forget" }), true); assert.equal(fn({ chat: "c1", op: "unwatch" }), true);
  assert.deepEqual(did, [["endTurn", "c1"], ["forget", "c1"]]);
});
test("VO-chat2 the voice's answers for the screen are wired as before; screen work goes to the screen Model, never to Coder's chats", () => {
  const main = read("main.js");
  // (2026-12-20: the person's answers are answer_screen_task, a screen tool: the screen helper gets the proof and calls the voice's computer answers.)
  assert.match(main, /screen: \(name, args\) => screenAgent\(\)\.tool\(name, args, \{ personSpokeAt: voiceHeardAt \}\)/);
  assert.match(main, /voice: voiceComputer\(\),/);
  // (2026-12-20: the voice has no steps of its own, so nothing for it to let go of while the screen Model runs.)
  assert.match(main, /const voiceComputer = \(\) => voiceComp \|\| \(voiceComp = makeVoiceComputer\(comp\(\)\)\);/);
  assert.match(VL.INSTRUCTIONS, /Anything on the screen or in an app \(open it, click, type, read what it shows\) goes to do_on_screen/);
  assert.match(VL.INSTRUCTIONS, /never ask Coder, a command or open_coder to open or use an app/);
  assert.doesNotMatch(read("voice-logic.js"), /hand work to the chat first; use them for an app/);
});

// ── APP ACCESS: EXACTLY ONE MODE ──
test("VO-mode1 exactly one mode is always set: Limited by default, anything else is Limited", () => {
  assert.equal(C.DEFAULT_MODE, "limited");
  for (const m of [undefined, null, "", "everything", "Full", 3, ["full"], { full: true }]) assert.equal(C.cleanSettings({ mode: m }).mode, "limited", String(m));
  for (const m of C.MODES) assert.equal(C.cleanSettings({ mode: m }).mode, m);
  assert.equal(C.cleanSettings(null).mode, "limited");
  assert.equal(C.cleanSettings("full").mode, "limited");
  // Limited uses the apps list; Full any app but the blocked ones.
  const lim = { mode: "limited", apps: ["TextEdit"], blocked: ["1Password"], v: 2 };
  assert.equal(C.decide({ settings: lim, app: { name: "TextEdit" } }).verdict, "allow");
  assert.equal(C.decide({ settings: lim, app: { name: "Notes" } }).verdict, "ask");
  const full = { mode: "full", apps: [], blocked: ["1Password"], v: 2 };
  assert.equal(C.decide({ settings: full, app: { name: "Notes" } }).verdict, "allow");
  assert.equal(C.decide({ settings: full, app: { name: "1Password 8" } }).verdict, "blocked");
  assert.equal(C.decide({ settings: { mode: "none" }, app: { name: "Notes" } }).verdict, "off");
  // A new person's settings file: Limited, with the whole default blocked list.
  const f = join(mkdtempSync(join(tmpdir(), "vo-")), "computer.json");
  assert.deepEqual(C.makeSettingsStore(f).get(), { mode: "limited", apps: [], blocked: [...C.DEFAULT_BLOCKED], v: C.DEFAULTS_VERSION });
});
test("VO-mode2 the Worker keeps the same rules: Limited by default, the same blocked list, the same migration", async () => {
  const W = await import("../../src/coder-routes.mjs");
  assert.equal(W.computerPref(undefined).mode, "limited");
  assert.equal(W.computerPref({ mode: "bogus" }).mode, "limited");
  assert.deepEqual([...W.COMPUTER_BLOCKED], [...C.DEFAULT_BLOCKED]);
  assert.deepEqual([...W.COMPUTER_BLOCKED_V2], [...C.BLOCKED_ADDED_V2]);
  assert.equal(W.COMPUTER_DEFAULTS_VERSION, C.DEFAULTS_VERSION);
  const old = { mode: "full", apps: ["Excel"], blocked: ["1Password", "Robinhood"] };
  assert.deepEqual(W.computerPref(old), C.migrateSettings(old));
  assert.deepEqual(W.prefsOf({}).computer, C.cleanSettings({}));
});

// ── THE NEW DEFAULTS, ADDED ONCE ──
test("VO-blocked1 investing, trading and crypto apps are blocked by default, with the password managers and banks", () => {
  for (const b of ["Robinhood", "Coinbase", "Kraken", "Binance", "eToro", "Webull", "Interactive Brokers", "IBKR", "Fidelity", "Schwab", "E*TRADE", "TD Ameritrade", "thinkorswim", "Ledger Live", "Exodus", "MetaMask", "1Password", "Chase", "PayPal", "Keychain Access"]) assert.ok(C.DEFAULT_BLOCKED.includes(b), b);
  const s = C.cleanSettings({ mode: "full" });
  for (const [name, verdict] of [["Robinhood", "blocked"], ["Coinbase Wallet", "blocked"], ["Charles Schwab", "blocked"], ["Ledger Live", "blocked"], ["MetaMask", "blocked"], ["Trader Workstation", "blocked"], ["Notes", "allow"]]) assert.equal(C.decide({ settings: s, app: { name } }).verdict, verdict, name);
});
test("VO-blocked2 a saved list from before gets the new defaults once; one removed later isn't added back", () => {
  const dir = mkdtempSync(join(tmpdir(), "vo-"));
  const f = join(dir, "computer.json");
  // An older app's file: no `v`, the person had removed Chase and added Steam.
  writeFileSync(f, JSON.stringify({ mode: "full", apps: [], blocked: ["1Password", "Steam", "robinhood"] }));
  const s1 = C.makeSettingsStore(f).get();
  assert.equal(s1.mode, "full");
  assert.ok(!s1.blocked.includes("Chase"), "one they removed before stays removed");
  assert.ok(s1.blocked.includes("Steam"));
  for (const b of C.BLOCKED_ADDED_V2) assert.ok(s1.blocked.some((x) => x.toLowerCase() === b.toLowerCase()), b);
  assert.equal(s1.blocked.filter((x) => x.toLowerCase() === "robinhood").length, 1, "no repeat");
  // Written back once, with v.
  const onDisk = JSON.parse(readFileSync(f, "utf8"));
  assert.equal(onDisk.v, C.DEFAULTS_VERSION); assert.deepEqual(onDisk.blocked, s1.blocked);
  // The person removes Coinbase now: it stays removed, read again and after a change.
  const st = C.makeSettingsStore(f);
  st.set({ ...st.get(), blocked: st.get().blocked.filter((b) => b !== "Coinbase") });
  assert.ok(!C.makeSettingsStore(f).get().blocked.includes("Coinbase"));
  const st2 = C.makeSettingsStore(f); st2.set({ ...st2.get(), mode: "limited" });
  assert.ok(!C.makeSettingsStore(f).get().blocked.includes("Coinbase"));
  // An emptied list with v stays empty.
  st2.set({ mode: "full", apps: [], blocked: [], v: 2 });
  assert.deepEqual(C.makeSettingsStore(f).get().blocked, []);
  // The account's copy from an older page (no v) is migrated the same way when it is handed over.
  assert.ok(C.makeSettingsStore(join(dir, "x.json")).set({ mode: "full", blocked: ["1Password"] }).blocked.includes("Binance"));
});

// ── THE COMPUTER'S APPS ──
/** A fake file system: { "/dir": ["a.app", "sub/"] } (a trailing / is a folder). */
function fakeFs(tree) {
  return { readdirSync(dir) { const l = tree[dir]; if (!l) { const e = new Error("ENOENT"); e.code = "ENOENT"; throw e; } return l.map((n) => ({ name: n.replace(/\/$/, ""), isDirectory: () => n.endsWith("/") })); } };
}
test("VO-apps1 Mac: the .app bundles of the usual folders, one folder deep, named, de-duplicated and sorted", () => {
  const roots = A.appRoots({ platform: "darwin", home: "/Users/sam" });
  assert.deepEqual(roots, ["/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities", "/Users/sam/Applications"]);
  const fsx = fakeFs({
    "/Applications": ["Safari.app/", "Microsoft Excel.app/", "Utilities/", "Adobe Photoshop 2025/", ".hidden.app/", "readme.txt"],
    "/Applications/Adobe Photoshop 2025": ["Adobe Photoshop 2025.app/", "Uninstall.txt"],
    "/Applications/Utilities": ["Terminal.app/"],
    "/System/Applications": ["Notes.app/", "Safari.app/"],
    "/System/Applications/Utilities": ["Activity Monitor.app/"],
    "/Users/sam/Applications": ["Chrome Apps.app/"],
  });
  const apps = A.readApps({ platform: "darwin", fsx, home: "/Users/sam" });
  assert.deepEqual(apps.map((a) => a.name), ["Activity Monitor", "Adobe Photoshop 2025", "Chrome Apps", "Microsoft Excel", "Notes", "Safari", "Terminal"]);
  assert.equal(apps.find((a) => a.name === "Safari").path, "/Applications/Safari.app", "the first found wins");
  assert.equal(apps.find((a) => a.name === "Adobe Photoshop 2025").path, "/Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app");
  // A missing folder is passed over.
  assert.deepEqual(A.readApps({ platform: "darwin", fsx: fakeFs({}), home: "/x" }), []);
});
test("VO-apps2 Windows: the Start menu's shortcuts for everyone and for this person, a few folders deep; no uninstallers or help", () => {
  const env = { ProgramData: "C:\\ProgramData", APPDATA: "C:\\Users\\sam\\AppData\\Roaming" };
  const roots = A.appRoots({ platform: "win32", env });
  assert.deepEqual(roots, ["C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs", "C:\\Users\\sam\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs"]);
  const [all, mine] = roots;
  const fsx = fakeFs({
    [all]: ["Excel.lnk", "Word.lnk", "Accessories/", "7-Zip/", "desktop.ini"],
    [all + "\\Accessories"]: ["Notepad.lnk", "Paint.lnk", "Deep/"],
    [all + "\\Accessories\\Deep"]: ["Deeper/", "Level3.lnk"],
    [all + "\\Accessories\\Deep\\Deeper"]: ["TooDeep.lnk"],
    [all + "\\7-Zip"]: ["7-Zip File Manager.lnk", "7-Zip Help.lnk", "Uninstall 7-Zip.lnk"],
    [mine]: ["Spotify.lnk", "excel.lnk", "Visit our Website.url", "Discord Inc/"],
    [mine + "\\Discord Inc"]: ["Discord.lnk", "Discord Website.lnk"],
  });
  const apps = A.readApps({ platform: "win32", fsx, env });
  assert.deepEqual(apps.map((a) => a.name), ["7-Zip File Manager", "Discord", "Excel", "Level3", "Notepad", "Paint", "Spotify", "Word"]);
  assert.equal(apps.find((a) => a.name === "Notepad").path, all + "\\Accessories\\Notepad.lnk");
  assert.deepEqual(A.readApps({ platform: "linux", fsx }), [], "no list elsewhere");
});
test("VO-apps3 icons: a data: URL, asked once per app and kept; none for an unknown app; running apps marked (Windows: Electron's file icon)", async () => {
  const fsx = fakeFs({ "C:\\Start": ["Microsoft Excel.lnk", "Notes.lnk", "Broken.lnk"] });
  const asked = [];
  const getFileIcon = async (p, o) => { asked.push([p, o.size]); if (/Broken/.test(p)) throw new Error("no icon"); return { isEmpty: () => false, toDataURL: () => "data:image/png;base64,QUJD" + p.length }; };
  let t = 0, reads = 0;
  const counting = { readdirSync(d, o) { reads++; return fsx.readdirSync(d, o); } };
  const L = A.makeAppList({ platform: "win32", roots: ["C:\\Start"], fsx: counting, getFileIcon, now: () => t, running: async () => ["Microsoft Excel", "Finder"] });
  const list = await L.list();
  assert.deepEqual(list, [{ name: "Broken" }, { name: "Microsoft Excel", running: true }, { name: "Notes" }]);
  const i1 = await L.icon("Excel");
  assert.match(i1, /^data:image\/png;base64,/);
  assert.equal(await L.icon("microsoft excel"), i1);
  assert.equal(asked.length, 1, "kept after the first time");
  assert.deepEqual(asked[0], ["C:\\Start\\Microsoft Excel.lnk", "large"]);
  assert.equal(await L.icon("Broken"), ""); assert.equal(await L.icon("Broken"), ""); assert.equal(asked.length, 2, "a failure is kept too");
  assert.equal(await L.icon("Nothing Like It"), ""); assert.equal(await L.icon(""), "");
  // The folders are read again only after a minute.
  const r0 = reads; await L.list(); assert.equal(reads, r0);
  t += A.LIST_MS + 1; await L.list(); assert.ok(reads > r0);
  // No getFileIcon: no icon. A running list that never answers doesn't hold the list.
  const slow = A.makeAppList({ platform: "win32", roots: ["C:\\Start"], fsx, running: () => new Promise(() => {}), runningMs: 20 });
  assert.equal(await slow.icon("Notes"), "");
  assert.deepEqual((await slow.list()).map((a) => a.name), ["Broken", "Microsoft Excel", "Notes"]);
  // An empty picture or something that isn't an image is no icon.
  const odd = A.makeAppList({ platform: "win32", roots: ["C:\\Start"], fsx, getFileIcon: async (p) => (/Notes/.test(p) ? { isEmpty: () => true, toDataURL: () => "data:image/png;base64," } : { toDataURL: () => "javascript:alert(1)" }) });
  assert.equal(await odd.icon("Notes"), ""); assert.equal(await odd.icon("Broken"), "");
});
test("VO-apps4 on a real folder: a temp Applications folder read through the real file system", () => {
  const dir = mkdtempSync(join(tmpdir(), "vo-apps-"));
  mkdirSync(join(dir, "Calculator.app")); mkdirSync(join(dir, "Suite")); mkdirSync(join(dir, "Suite", "Writer.app"));
  writeFileSync(join(dir, "notes.txt"), "x");
  assert.deepEqual(A.readApps({ platform: "darwin", roots: [dir] }).map((a) => a.name), ["Calculator", "Writer"]);
});

// ── THE VOICE OVERLAY ONLY ──
test("VO-ipc1 the apps, icons and App access are asked only by the voice overlay (voiceOnly); the page is told of a change", () => {
  const main = read("main.js"), vp = read("voice-preload.js"), pre = read("preload.js"), page = readFileSync(new URL("../../public/coder.js", import.meta.url), "utf8");
  for (const ch of ["voice:computerSettings", "voice:computerSave", "voice:computerApps", "voice:computerIcon", "voice:computerAskAccess"]) {
    assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", voiceOnly\\('), ch);
    assert.match(vp, new RegExp('ipcRenderer\\.invoke\\("' + ch + '"'), ch);
    assert.doesNotMatch(pre, new RegExp(ch), "not the page's: " + ch);
  }
  assert.match(main, /const voiceOnly = \(f\) => \(e, arg\) => \{ if \(!fromVoice\(e\)\) throw new Error\("not allowed"\); return f\(arg \|\| \{\}\); \};/);
  for (const k of ["computerSettings", "computerSave", "computerApps", "computerIcon"]) assert.match(vp, new RegExp(k + ": "), k);
  // A change is a patch on what is set, through the same save as the page's (None stops computer control at once).
  assert.match(main, /const v = compSave\(\{ \.\.\.compSet\(\)\.get\(\), \.\.\.patch \}\);/);
  assert.match(main, /const compSave = \(o\) => \{ const s = compSet\(\)\.set\(o \|\| \{\}\); if \(s\.mode === "none" && screenAgentCtl\) screenAgentCtl\.stop\(\); if \(s\.mode === "none" && compCtl\)/);
  assert.match(main, /win\.webContents\.send\("computer:changed"/);
  assert.match(pre, /onChanged: \(fn\) => \{[^\n]*"computer:changed"/);
  assert.match(page, /DESKTOP_COMPUTER\.onChanged\(\(v\) => \{/);
  assert.match(page, /call\('\/settings', \{ method: 'POST', body: JSON\.stringify\(\{ prefs: \{ computer: \{ mode: v\.mode/);
  assert.match(main, /getFileIcon: \(p, o\) => app\.getFileIcon\(p, o\)/, "Windows' icons");
  assert.ok(JSON.parse(read("package.json")).build.files.includes("computer-apps.js"));
});
test("VO-ipc2 the guard: only the voice window's own web contents pass", () => {
  const main = read("main.js");
  const line = main.split("\n").find((l) => l.startsWith("const fromVoice = "));
  // eslint-disable-next-line no-new-func
  const make = (voiceWin) => new Function("voiceWin", line.replace("const fromVoice = ", "return ") )(voiceWin);
  const wc = {}, voiceWin = { isDestroyed: () => false, webContents: wc };
  const fromVoice = make(voiceWin);
  assert.equal(fromVoice({ sender: wc }), true);
  assert.equal(fromVoice({ sender: {} }), false, "the page, or any other window");
  assert.equal(make(null)({ sender: wc }), false, "no voice window");
});
