// THE BRIDGE ANSWERS ONLY THE APP'S OWN PAGES, BY NAME (the safety audit, 2026-12-13, finding 1). gofarther.dev also serves
// pages the AI wrote (/api/coder/artifact-page/..., /artifact-files/..., /artifact/..., /gloopy-page/..., /page/<link>/content).
// Before, such a page could call window.open(location.href): the app loaded it in its own window, the preload gave it the
// bridge (terminal, file write, start chats) and main.js answered it, since it was "on gofarther.dev".
//   BR1  links.js: an AI page's address is not an app page; it is never loaded in the window (open, link, redirect).
//   BR2  fromAppFrame: the window's top document at such an address gets every call refused.
//   BR3  preload.js, run for real with a made-up electron: no bridge at those addresses; the bridge at the app's own.
//   BR4  the lists are the same in the Worker, links.js and preload.js, and cover every address the page itself opens.
//   BR5  main.js is wired to these rules; every handler goes through them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const L = require("../links.js");
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ID = "AbCdEfGhIjKlMnOpQrStUv";
const AI_PAGES = [
  "https://gofarther.dev/api/coder/artifact-page/" + ID + "?exp=1&sig=abc",
  "https://gofarther.dev/api/coder/artifact-files/" + ID + "/index.html",
  "https://gofarther.dev/api/coder/artifact/someone/" + ID,
  "https://gofarther.dev/api/coder/gloopy-page/abc?exp=1&sig=abc",
  "https://gofarther.dev/api/coder/artifact-asset/" + ID + "/a.js",
  "https://gofarther.dev/page/" + ID + "/content",
  "https://gofarther.dev/page/" + ID,
  "https://gofarther.dev/api/coder/projects",
  "https://gofarther.dev/api/auth/oauth/start?provider=github",
  "https://gofarther.dev/api/",
  "https://gofarther.dev/anything-else",
  "https://gofarther.dev/settings/../api/coder/artifact-page/" + ID,
  "https://gofarther.dev//api/coder/artifact-page/" + ID,
  "https://www.gofarther.dev/api/coder/artifact-page/" + ID,
];
const APP_PAGES = ["https://gofarther.dev/", "https://gofarther.dev", "https://gofarther.dev/?github=connected", "https://gofarther.dev/#gf_oauth=abc", "https://gofarther.dev/gloopy", "https://gofarther.dev/settings/general",
  "https://gofarther.dev/plugins/skills/", "https://gofarther.dev/gloopy/settings", "https://gofarther.dev/schedule?x=1", "https://www.gofarther.dev/memory", "https://gofarther.dev/remote", "https://gofarther.dev/feedback-write"];

test("BR1 an AI-written page's address is not an app page and never loads in the app's window", () => {
  for (const u of AI_PAGES) {
    assert.equal(L.isAppRoute(u), false, "not an app page: " + u);
    assert.equal(L.isInsideApp(u), false, "not loaded in the window: " + u);
    assert.equal(L.whereTo(u, "open"), "outside", "window.open: " + u);
    assert.equal(L.whereTo(u, "navigate"), "outside", "a link or location change: " + u);
    assert.equal(L.whereTo(u, "redirect", true), "outside", "a redirect of the window: " + u);
  }
  for (const u of APP_PAGES) {
    assert.equal(L.isAppRoute(u), true, u);
    for (const how of ["open", "navigate", "redirect"]) assert.equal(L.whereTo(u, how, true), "inside", how + " " + u);
  }
  // (An invite's own small page shows in the window, with no bridge; the sign-in returns pass through, with no bridge.)
  for (const u of ["https://gofarther.dev/invite/" + ID, "https://gofarther.dev/api/coder/github/callback?code=1&state=2", "https://coder.gofarther.dev/api/coder/connectors/callback?code=1"]) {
    assert.equal(L.whereTo(u, "navigate"), "inside", u);
    assert.equal(L.isAppRoute(u), false, u);
  }
  // (A frame INSIDE the page, where the AI's pages are meant to run sandboxed, may still be redirected on the app's host.)
  assert.equal(L.whereTo(AI_PAGES[0], "redirect", false), "inside");
  assert.equal(L.whereTo("https://evil.example/x", "redirect", false), "outside");
  assert.equal(L.whereTo("https://evil.example/x", "open"), "outside");
  for (const u of ["javascript:alert(1)", "about:blank", "file:///etc/passwd", "data:text/html,<script>1</script>", ""]) assert.equal(L.whereTo(u, "open"), "outside", u);
});

test("BR2 the window's own top document at an AI page's address gets every bridge call refused", () => {
  const at = (url) => { const main = { url }; const win = { webContents: { mainFrame: main } }; return L.fromAppFrame({ senderFrame: main, sender: win.webContents }, win); };
  for (const u of AI_PAGES) assert.equal(at(u), false, u);
  for (const u of APP_PAGES) assert.equal(at(u), true, u);
  assert.equal(at("https://gofarther.dev/invite/" + ID), false, "an invite's page");
  assert.equal(at("https://coder.gofarther.dev/"), false);
  assert.equal(at("file:///app/offline.html"), false);
  // (A frame inside the app's page never, whatever its address.)
  const main = { url: "https://gofarther.dev/" }, win = { webContents: { mainFrame: main } };
  assert.equal(L.fromAppFrame({ senderFrame: { url: "https://gofarther.dev/" }, sender: win.webContents }, win), false);
  // (The microphone follows the same list.)
  const wc = (u) => ({ getURL: () => u });
  assert.equal(L.mayAllow("media", { mediaTypes: ["audio"] }, wc(AI_PAGES[0]), AI_PAGES[0]), false);
  assert.equal(L.mayAllow("media", { mediaTypes: ["audio"] }, wc("https://gofarther.dev/"), AI_PAGES[0]), false);
  assert.equal(L.mayAllow("media", { mediaTypes: ["audio"] }, wc("https://gofarther.dev/settings/general"), "https://gofarther.dev/settings/general"), true);
});

// preload.js run as Electron runs it, with a made-up electron and the document's address.
function preloadAt(url, { isMainFrame = true } = {}) {
  const exposed = {};
  const u = new URL(url);
  const electron = { contextBridge: { exposeInMainWorld: (k, v) => { exposed[k] = v; } }, ipcRenderer: { invoke: async () => null, on: () => {}, removeListener: () => {}, send: () => {} } };
  const ctx = vm.createContext({ require: (m) => { if (m === "electron") return electron; throw new Error("a sandboxed preload cannot load " + m); }, process: { isMainFrame }, location: u, console, JSON, String, Array, Object });
  vm.runInContext(read("../preload.js"), ctx);
  return exposed;
}

test("BR3 preload.js gives no bridge at an AI page's address, even as the window's top document", () => {
  for (const u of AI_PAGES) assert.deepEqual(Object.keys(preloadAt(u)), [], u);
  for (const u of ["https://gofarther.dev/invite/" + ID, "https://evil.example/", "https://gofarther.dev.evil.example/", "http://gofarther.dev/", "https://gofarther.dev:8443/", "file:///app/offline.html"]) assert.deepEqual(Object.keys(preloadAt(u)), [], u);
  for (const u of [...APP_PAGES, "https://test.gofarther.dev/", "https://jessica.gofarther.dev/settings/general"]) {
    const b = preloadAt(u).gofartherDesktop;
    assert.ok(b && b.local && b.desk && typeof b.desk.termStart === "function", "the bridge at " + u);
  }
  assert.deepEqual(Object.keys(preloadAt("https://gofarther.dev/", { isMainFrame: false })), [], "never a frame inside the page");
});

test("BR4 one list of the app's addresses: the Worker's, links.js's and preload.js's are the same, and hold every address the page opens", async () => {
  const worker = await import("../../src/coder-page.mjs");
  assert.deepEqual(L.APP_PATHS, worker.APP_PATHS);
  const pre = /const APP_PATHS = (\[[^\]]+\]);/.exec(read("../preload.js"));
  assert.deepEqual(JSON.parse(pre[1]), worker.APP_PATHS);
  const more = /const MORE_PATHS = (\[[^\]]+\]);/.exec(read("../preload.js"));
  assert.deepEqual(JSON.parse(more[1]), L.MORE_PATHS);
  for (const p of ["/", "/gloopy", "/gloopy/", ...worker.APP_PATHS, ...worker.APP_PATHS.map((x) => "/gloopy" + x), "/api/coder/artifact-page/x", "/page/" + ID, "/nope", "/settings/nope", "/gloopy/api"]) assert.equal(L.isAppPath(p), worker.isAppPath(p), p);
  // (EVERY ADDRESS THE PAGE ITSELF PUTS IN THE ADDRESS BAR must be one the bridge answers, or the desktop app would stop
  // working on that page: public/coder.js gives each page the address PATHS[key], or '/' + key. The keys are read from the
  // page's own code here, so a page added later without its address on the list fails this test.)
  const page = read("../../public/coder.js");
  const paths = new Set(["/plans", "/pages", "/schedule", "/plugins", "/memory", "/permissions", "/vault", "/storage", "/plugins/connectors", "/plugins/github"]);
  for (const k of ["skills", "commands", "helpers", "hooks"]) paths.add("/plugins/" + k);
  assert.match(page, /\['skills', 'commands', 'helpers', 'hooks'\]\.forEach\(\(k\) => \{ PATHS\[k\] = '\/plugins\/' \+ k; \}\);/);
  // (Every address on the page's own first list, whatever is added to it: Permissions in the sidebar, 2026-12-17; Vault and Storage, 2026-12-28.)
  const own = /const PATHS = \{ ((?:'?[a-z-]+'?: '\/[a-z/-]+'(?:, )?)+) \};/.exec(page); assert.ok(own, "the page's list of addresses");
  const first = [...own[1].matchAll(/: '(\/[a-z/-]+)'/g)].map((m) => m[1]); assert.ok(first.length >= 9 && ["/plans", "/vault", "/storage"].every((p) => first.includes(p)), first.join(" ")); for (const p of first) paths.add(p);
  // (A team's pages, 2026-12-25.)
  const tm = /\n    \[((?:'[^']*'(?:, )?)+)\]\.forEach\(\(k\) => \{ PATHS\['team' \+ k\.replace\('\/', '-'\)\] = '\/team' \+ k; \}\);/.exec(page); assert.ok(tm);
  for (const m of tm[1].matchAll(/'([^']*)'/g)) paths.add("/team" + m[1]);
  assert.match(page, /\n    PATHS\.messages = '\/messages';/); paths.add("/messages"); // (Messages, 2026-12-25.)
  const menu = /const SETS = \{([\s\S]*?)\n    \};/.exec(page)[1]; // (Settings' pages: key, title, address, the one above. 2026-12-26)
  // (A Settings section mounts under its own key and lives at /settings/<slug>: Activity, 2026-12-19.)
  const setKeys = new Set();
  for (const m of menu.matchAll(/'?([a-z-]+)'?: \['[^']+', '([a-z-]*)', '[a-z-]*'\]/g)) { paths.add("/settings" + (m[2] && "/" + m[2])); setKeys.add(m[1]); }
  assert.ok(setKeys.size >= 14, [...setKeys].join(" "));
  // (A team's three pages with addresses of their own words.)
  for (const m of /Object\.assign\(PATHS, \{([^}]*)\}\);/.exec(page)[1].matchAll(/'(\/team\/[a-z]+)'/g)) paths.add(m[1]);
  for (const m of page.matchAll(/'(\/[a-z/-]+)': '[a-z-]+'/g)) if (/^\/(team|settings)\//.test(m[1])) paths.add(m[1]); // (the old addresses)
  const inPaths = new Set(["pages", "schedule", "plugins", "memory", "permissions", "vault", "storage", "skills", "commands", "helpers", "hooks", "pconnectors"]);
  const keys = new Set();
  for (const m of page.matchAll(/PAGE\.mount\(\w+, '([a-z-]+)'/g)) keys.add(m[1]);
  for (const m of page.matchAll(/PAGE\.mount\(\w+, \w+ \? '([a-z-]+)' : '([a-z-]+)'/g)) { keys.add(m[1]); keys.add(m[2]); }
  for (const m of page.matchAll(/\blistPage\('([a-z-]+)'/g)) keys.add(m[1]);
  for (const m of page.matchAll(/\bfbDialog\((?:page \|\| )?'([a-z-]+)'/g)) keys.add(m[1]);
  for (const m of page.matchAll(/\bsideList\('([A-Za-z-]+)'/g)) keys.add(m[1].toLowerCase());
  for (const k of ["remote", "feedback-write", "permissions", "memory", "pages", "schedule", "skills"]) assert.ok(keys.has(k), "found in the page: " + k);
  // (Connectors and From GitHub are parts of the Plugins page, 2026-12-27: their addresses are in the list above.)
  // (Every PAGE.mount in the page is one of the shapes read above: a new shape must be added here.)
  for (const k of ["settings", "profile", "report"]) assert.ok(setKeys.has(k), k);
  const mounts = [...page.matchAll(/PAGE\.mount\(([^)]*)\)/g)].map((m) => m[1]);
  for (const a of mounts) assert.match(a, /^(x\.)?\w+, ('[a-z-]+'|at, (\(|x\.close$)|\w+ \? '[a-z-]+' : '[a-z-]+'|hash, \(|name, \(|String\(title$)/, "PAGE.mount(" + a + ")");
  for (const k of keys) if (!inPaths.has(k) && !setKeys.has(k)) paths.add("/" + k);
  assert.ok(paths.has("/plugins/skills") && paths.has("/settings/general") && paths.has("/remote"), [...paths].join(" "));
  for (const p of paths) { assert.equal(L.isAppPath(p), true, p); assert.equal(L.isAppPath("/gloopy" + p), true, "/gloopy" + p); assert.ok(preloadAt("https://gofarther.dev" + p).gofartherDesktop, "the bridge at " + p); }
  // (And the page can ask which ones this version answers at, 2026-12-28.)
  assert.deepEqual([...preloadAt("https://gofarther.dev/storage").gofartherDesktop.addresses], worker.APP_PATHS);
  // (Nothing on the lists is under /api/ or /page/.)
  for (const p of [...L.APP_PATHS, ...L.MORE_PATHS]) assert.doesNotMatch(p, /^\/(api|page|invite)(\/|$)/, p);
});

test("BR5 main.js follows these rules: the window's links, every handler, and what it sends to the page", () => {
  const main = read("../main.js");
  assert.match(main, /setWindowOpenHandler\(\(\{ url \}\) => \{ if \(whereTo\(url, "open"\) === "inside"\) win\.loadURL\(url\); else openOutside\(url\); return \{ action: "deny" \}; \}\);/);
  assert.match(main, /on\("will-navigate", \(e, url\) => \{ if \(whereTo\(url, "navigate"\) !== "inside"\) \{ e\.preventDefault\(\); openOutside\(url\); \} \}\);/);
  assert.match(main, /on\("will-redirect", \(e, url, _inPlace, isMainFrame\) => \{ if \(whereTo\(url, "redirect", [^)]+\) !== "inside"\) \{ e\.preventDefault\(\); openOutside\(url\); \} \}\);/);
  // (The window is loaded only from the app's start address, the offline page, or an address whereTo let in.)
  const loads = [...main.matchAll(/win\.loadURL\(([^)]*)\)/g)].map((m) => m[1]);
  for (const a of loads) assert.ok(a === "url" || /^(HOME|pendingSignin \? HOME \+ "#gf_oauth=" \+ pendingSignin : HOME)/.test(a), "win.loadURL(" + a + ")");
  assert.doesNotMatch(main, /isAppPage\(/, "being on gofarther.dev is not enough anywhere in main.js");
  assert.doesNotMatch(main, /nodeIntegrationInSubFrames|webviewTag: true/);
  // (Every handler the page can call is behind the check, or behind another window's own check.)
  for (const line of main.split("\n")) {
    if (!/^\s*ipcMain\.(handle|on)\(/.test(line)) continue;
    assert.match(line, /allowed\(|plugCall\(|fromTermWin\(|fromApp\(e\)|voiceOnly\(|fromVoice\(e\)|fromCompWin\(e\)|fromBar\(e\)|accountOnly\(|oneOnly\(/, line.slice(0, 120)); // (accountOnly: the voice view's sign-in card, voiceOnly inside, 2026-12-19: signin-1219.test.mjs) // (changed 2026-12-19: the voice view is the app) fromBar: Coder's own bar, coder-bar.html // (voiceOnly, fromVoice: the voice overlay's own window, 2026-12-17: voice-1217.test.mjs) // (fromCompWin: computer control's border and tag, 2026-12-17: computer-1217.test.mjs)
  }
  assert.match(main, /const plugCall = \(fn\) => allowed\(/);
  assert.match(main, /const fromVoice = \(e\) => !!voiceWin && !voiceWin\.isDestroyed\(\) && e\.sender === voiceWin\.webContents;/);
  assert.match(main, /const allowed = \(f\) => guardIpc\(fromApp, f\);/);
});
