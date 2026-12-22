// AUDIT 2026-12-18, THE BROWSER PANE AND FILES: "file:///…" (or "file:/…", which read as a site named "file" and opened the file
// after its site card) let Coder read any file on the computer through its browser, with no outside-folder card. Only web
// addresses (http, https, about:blank, and host:port without its scheme) are opened now, by Coder's side and by the pane itself;
// a web page can't send the tab to a file: address either. A local file the person opens in the pane themselves still works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { nonWebScheme } from "../container/coder-chrome.mjs";
const require = createRequire(import.meta.url);
const P = require("../desktop/browser-pane.js");
const PANE = readFileSync(new URL("../desktop/browser-pane.js", import.meta.url), "utf8");
const CHROME = readFileSync(new URL("../container/coder-chrome.mjs", import.meta.url), "utf8");

test("BS1 which addresses are not the web: the same answer on Coder's side and in the pane", () => {
  const cases = { "file:///Users/me/.ssh/id_rsa": "file", "file:/etc/passwd": "file", "FILE:///x": "file", "javascript:alert(1)": "javascript", "data:text/html,hi": "data", "chrome://settings": "chrome", "vscode://x": "vscode", "view-source:https://a.com": "view-source",
    "https://example.com": "", "http://localhost:3000/a": "", "about:blank": "", "example.com": "", "localhost:3000": "", "example.com:8080/x": "", "127.0.0.1:5173": "", "": "" };
  for (const [u, want] of Object.entries(cases)) { assert.equal(nonWebScheme(u), want, u); assert.equal(P.nonWebScheme(u), want, "pane: " + u); }
});

test("BS2 Coder's navigate and preview_start refuse them before any site card, and say what to use instead", () => {
  assert.match(CHROME, /if \(name === "navigate"\) \{[\s\S]{0,900}const sch = nonWebScheme\(u\); if \(sch\) throw new Error\(nonWebTold\(sch\)\);[\s\S]{0,80}await siteGate/);
  assert.match(CHROME, /if \(name === "preview_start"\) \{[\s\S]{0,200}const sch = nonWebScheme\(u\); if \(sch\) throw new Error\(nonWebTold\(sch\)\);/);
  assert.match(CHROME, /use the file tools, which ask first for files outside the project/);
});

test("BS3 the pane's own open refuses them; a web page's navigation, redirect or new window to one is stopped; a file the person opened may link to its neighbours", () => {
  assert.match(PANE, /if \(kind === "open"\) \{\s*let url = String\(a\.url \|\| ""\)\.trim\(\);\s*\{ const sch = nonWebScheme\(url\); if \(sch\) throw new Error\(nonWebTold\(sch\)\); \}/);
  assert.match(PANE, /wc\.on\("will-navigate", \(e, url\) => \{ if \(!mayGo\(url\)\)/);
  assert.match(PANE, /wc\.on\("will-redirect", \(e, url\) => \{ if \(!mayGo\(url\)\)/);
  assert.match(PANE, /wc\.setWindowOpenHandler\(\(\{ url, referrer, postBody \}\) => \{\s*if \(!mayGo\(url\) \|\| !live\(\)\) return \{ action: "deny" \};/);
  assert.match(PANE, /const mayGo = \(url\) => !nonWebScheme\(url\) \|\| \(\/\^file:\/i\.test\(String\(url\)\) && \/\^file:\/i\.test/);
});

test("BS4 a live pane (a pretend view): open with file: is refused and nothing is loaded; https opens; a page can't send the tab to a file", async () => {
  const loaded = [], handlers = {};
  class View {
    constructor() { const wc = this.webContents = { url: "", title: "", on(ev, f) { handlers[ev] = f; }, setWindowOpenHandler(f) { handlers.open = f; }, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } },
      getURL: () => wc.url, getTitle: () => wc.title, isLoading: () => false, loadURL: async (u) => { loaded.push(u); wc.url = u; wc.title = "T"; },
      executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => null, navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds(b) { this.bounds = b; } setVisible() {} getBounds() { return this.bounds; }
  }
  const w = { getContentSize: () => [1200, 800], contentView: { addChildView() {} } };
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send() {}, wait: async () => {} });
  for (const url of ["file:///etc/passwd", "file:/etc/passwd", "javascript:alert(1)"]) {
    const r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url } }).catch((e) => ({ error: String(e.message || e) }));
    assert.match(JSON.stringify(r), /web addresses only/, url);
  }
  assert.ok(!loaded.some((u) => /^(file|javascript):/i.test(u)), "nothing but the web was loaded: " + loaded.join(", "));
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com/" } });
  assert.equal(loaded.at(-1), "https://example.com/");
  let stopped = false; handlers["will-navigate"]({ preventDefault: () => { stopped = true; } }, "file:///etc/passwd");
  assert.equal(stopped, true, "a web page can't send the tab to a file");
  stopped = false; handlers["will-navigate"]({ preventDefault: () => { stopped = true; } }, "https://example.com/next");
  assert.equal(stopped, false, "a web page's own links still work");
  assert.deepEqual(handlers.open({ url: "file:///etc/passwd" }), { action: "deny" }, "nor open a file in a new window");
  assert.notEqual(loaded.at(-1), "file:///etc/passwd");
});
