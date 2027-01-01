// A CONNECTOR'S SIGN-IN COMES BACK TO THE APP (2026-12-26; links.js connectorBackOf, main.js signinBack, preload.js connectorBack): only what the page
// needs of the app's own link, and nothing else that looks like it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("../links.js"), read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("CB1 the link: its known parts only; anything else is nothing", () => {
  assert.deepEqual(L.connectorBackOf("gofarther://back?connector=finish&for=mates&code=c%2B1&state=s1&iss=https%3A%2F%2Fa.example.com&evil=1"), { connector: "finish", for: "mates", code: "c+1", state: "s1", iss: "https://a.example.com" });
  assert.deepEqual(L.connectorBackOf("gofarther://back/?connector=failed&for=x"), { connector: "failed" });
  // (Why not, in a short code and nothing else; only of one that failed. 2027-01-01.)
  assert.deepEqual(L.connectorBackOf("gofarther://back?connector=failed&for=mates&why=AADSTS7000215"), { connector: "failed", for: "mates", why: "AADSTS7000215" }); for (const w of ["a%20b", "%3Cb%3E", "", "x".repeat(41)]) assert.deepEqual(L.connectorBackOf("gofarther://back?connector=failed&why=" + w), { connector: "failed" }); assert.equal(L.connectorBackOf("gofarther://back?connector=finish&code=a&state=b&why=ended").why, undefined);
  for (const u of ["", null, "gofarther://back", "gofarther://back?connector=finish", "gofarther://back?connector=finish&code=a", "gofarther://back?connector=connected&for=mates", "gofarther://back?github=finish&code=a&state=b", "gofarther://signin?connector=failed", "https://gofarther.dev/?connector=failed", "xgofarther://back?connector=failed", "gofarther://back?connector=finish&state=s&code=" + "a".repeat(9000)]) assert.equal(L.connectorBackOf(u), null, String(u));
  assert.equal(L.signinIdOf("gofarther://back?connector=failed"), L.signinIdOf("gofarther://back"), "it signs nobody in");
});
test("CB2 the app hands it to its own page only: by the page's channel, or in the address of the app's page again when a sign-in page is in the window", () => {
  const m = read("main.js"), f = m.slice(m.indexOf("function signinBack("), m.indexOf("const id = signinIdOf(raw);")), run = (url) => { const did = []; const win = { isDestroyed: () => false, webContents: { getURL: () => url, isLoadingMainFrame: () => false, loadURL: (u) => did.push(["load", u]) } }; new Function("connectorBackOf", "win", "coderOpen", "isAppRoute", "sendPage", "HOME", f + "}; signinBack('gofarther://back?connector=finish&for=mates&code=a&state=b');")(L.connectorBackOf, win, () => did.push(["show"]), L.isAppRoute, (c, v) => did.push([c, v]), L.HOME); return did; };
  assert.deepEqual(run(L.HOME + "gloopy/plugins/connectors"), [["show"], ["connector:back", { connector: "finish", for: "mates", code: "a", state: "b" }]]);
  for (const u of ["https://github.com/login", L.HOME + "api/coder/connectors/callback?code=a"]) assert.deepEqual(run(u), [["show"], ["load", L.HOME + "?connector=finish&for=mates&code=a&state=b"]], u);
  assert.match(m, /for \(const ev of \["will-navigate", "will-redirect"\]\) w\.webContents\.on\(ev, \(e, url, _inPlace, isMain\) => \{ if \(isMain !== false && connectorBackOf\(url\)\) \{ e\.preventDefault\(\); signinBack\(url\); \} \}\);/); assert.equal(L.isSafeOutside("gofarther://back?connector=failed"), false, "never opened outside as well");
});
test("CB3 the bridge gives the page a copy, and only a function hears it; one that came while the page was still starting waits for it", () => {
  const start = () => { let shown = null, on = null; const r = (n) => (assert.equal(n, "electron"), { contextBridge: { exposeInMainWorld: (_k, v) => { shown = v; } }, ipcRenderer: { invoke: async () => null, on: (c, g) => { if (c === "connector:back") { assert.equal(on, null, "heard once"); on = g; } }, removeListener: () => {}, send: () => {}, sendSync: () => null } }); new Function("require", "process", "location", "window", "document", read("preload.js"))(r, { isMainFrame: true, platform: "win32", argv: [] }, new URL(L.HOME), {}, {}); return { back: shown.connectorBack, say: (q) => on({}, q) }; };
  const x = start(), got = [], sent = { connector: "failed" }; x.back("x"); x.back((q) => got.push(q)); x.say(sent); x.say(null); assert.deepEqual(got, [{ connector: "failed" }, {}]); assert.notEqual(got[0], sent);
  const y = start(), late = []; y.say({ connector: "finish", code: "a", state: "b" }); y.back((q) => late.push(q)); assert.deepEqual(late, [{ connector: "finish", code: "a", state: "b" }]); y.back((q) => late.push(q)); assert.equal(late.length, 1, "given once");
});
// (2026-12-30: the person closed the app, or restarted the computer, while the service's page was open. The link starts the app, and the sign-in was lost without a word.)
test("CB4 the app was closed while the browser was at the sign-in: its link starts it, and its window opens with what came back, once", () => {
  const m = read("main.js"), LINK = "gofarther://back?connector=finish&for=mates&code=a&state=b", WITH = L.HOME + "?connector=finish&for=mates&code=a&state=b";
  const part = (a, b) => { const i = m.indexOf(a), j = m.indexOf(b, i); assert.ok(i > 0 && j > i, a); return m.slice(i, j); };
  /** The app's own lines: what a link does, and the address its window is made with. */
  const app = ({ argv = [], ready = true, url = null, loading = false }) => {
    const did = [], heard = {}, w = url === null ? null : { isDestroyed: () => false, webContents: { getURL: () => url, isLoadingMainFrame: () => loading, loadURL: (u) => did.push(u) } };
    const run = new Function("connectorBackOf", "signinIdOf", "isAppRoute", "sendPage", "HOME", "process", "app", "account", "signinShow", "accountClaim", "oneFront", "made",
      "let win = made.win;\nfunction createWindow() { const w = win = { isDestroyed: () => false, loadURL: made.load };\n" + part("  w.loadURL(HOME + (pendingSignin", "  return w;\n}") + "}\nfunction coderOpen() { if (!win) createWindow(); }\n" + part("let pendingSignin = ", "// (Only while quitting") + "\nreturn { open: createWindow, coderOpen };");
    return { did, heard, ...run(L.connectorBackOf, L.signinIdOf, L.isAppRoute, (c, v) => did.push([c, v]), L.HOME, { argv, platform: "win32" }, { isReady: () => ready, on: (e, f) => { heard[e] = f; } }, () => ({ oauthWaiting: () => false, signedIn: () => true }), () => {}, () => {}, () => {}, { win: w, load: (u) => did.push(u) }) };
  };
  const win = app({ argv: ["app.exe", LINK], ready: false }); win.open(); assert.deepEqual(win.did, [WITH], "Windows: the link is among what started it"); win.open(); assert.equal(win.did[1], L.HOME, "only once");
  const mac = app({ ready: false }); mac.heard["open-url"]({ preventDefault() {} }, LINK); assert.deepEqual(mac.did, []); mac.open(); assert.deepEqual(mac.did, [WITH], "a Mac: told before the app is ready");
  const gone = app({}); gone.heard["second-instance"]({}, ["app.exe", LINK]); assert.deepEqual(gone.did, [WITH], "no window: it is opened");
  const slow = app({ url: L.HOME, loading: true }); slow.heard["open-url"]({ preventDefault() {} }, LINK); assert.deepEqual(slow.did, [WITH], "a page still loading hears nothing: it opens with it");
  const plain = app({ argv: ["app.exe", "gofarther://open"] }); plain.open(); assert.deepEqual(plain.did, [L.HOME]);
});
