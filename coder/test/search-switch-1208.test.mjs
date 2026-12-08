// The Tools page's Glob and Grep switch (the owner, 2026-12-08): off = the chat has neither (a terminal command instead), on =
// Ask or Always allow; not set, on for Windows and off on Mac/Linux; it replaced the allow-rule way back. A deny rule removing
// Bash still brings them back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, cleanToolChoices, changeToolChoice, applyToolChoices, searchSwitchOn } from "../container/coder-toolchoices.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;

test("SS1 the Glob and Grep rows carry the switch and offer only Ask and Always allow", () => {
  for (const id of ["glob", "grep"]) {
    const r = SHOWN_TOOL_ROWS.find((x) => x.id === id);
    assert.equal(r.switch, "search");
    assert.deepEqual(r.choices, ["ask", "allow"]);
  }
  assert.equal(cleanToolChoices({ glob: "deny" }).glob, "ask", "an old Never reads as Ask");
  assert.match(changeToolChoice({}, "grep", "deny").error, /only be Ask or Always allow/);
});

test("SS2 the switch is stored as search on/off, can be reset, and reaches the machine's rules", () => {
  assert.deepEqual(changeToolChoice({}, "search", "on").choices, { search: "on" });
  assert.deepEqual(changeToolChoice({ search: "on" }, "search", "default").choices, {});
  assert.ok(changeToolChoice({}, "search", "maybe").error);
  assert.deepEqual(cleanToolChoices({ search: "off", other: 1 }), { search: "off" });
  assert.equal(cleanToolChoices({ search: "yes" }).search, undefined);
  assert.equal(applyToolChoices({ allow: [], ask: [], deny: [] }, { search: "on" }).toolChoices.search, "on");
  assert.equal(applyToolChoices({ allow: [], ask: [], deny: [] }, { glob: "allow" }).toolChoices.search, undefined);
  assert.equal(searchSwitchOn("", "win32"), true);
  assert.equal(searchSwitchOn("", "darwin"), false);
  assert.equal(searchSwitchOn("", "linux"), false);
  assert.equal(searchSwitchOn("off", "win32"), false);
  assert.equal(searchSwitchOn("on", "linux"), true);
});

const names = async ({ rules, platform = "linux" }) => {
  const A = await import("../container/coder-agent.mjs");
  const ROOT = "/work/shop", seen = [];
  await A.runCoder({ send: async (req) => { seen.push(req); return { message: { role: "assistant", content: "done" }, usage: { in: 1, out: 1 } }; }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p) }, { text: "hi", mode: "acceptEdits", rules, local: { folder: ROOT, home: "/home/me", platform, os: platform, shell: "bash" } });
  return seen[0].tools.map((t) => t.function.name);
};
const R = (extra = {}, page = null) => applyToolChoices({ allow: [], ask: [], deny: [], ...extra }, page);

test("SS3 a chat: off by default on Mac/Linux, on with the switch; on by default on Windows, off with the switch", async () => {
  const has = (n) => n.includes("grep") && n.includes("glob");
  const none = (n) => !n.includes("grep") && !n.includes("glob");
  assert.ok(none(await names({ rules: R() })), "Linux default off");
  assert.ok(none(await names({ rules: R(), platform: "darwin" })), "Mac default off");
  assert.ok(has(await names({ rules: R({}, { search: "on" }) })), "switched on");
  assert.ok(has(await names({ rules: R(), platform: "win32" })), "Windows default on");
  assert.ok(none(await names({ rules: R({}, { search: "off" }), platform: "win32" })), "Windows switched off");
});

test("SS4 an allow rule naming Glob or Grep no longer brings them back; a deny rule removing Bash still does", async () => {
  const A = await import("../container/coder-agent.mjs");
  assert.equal(A.searchAllowed, undefined, "the allow-rule way is gone");
  const allowed = await names({ rules: R({ allow: ["Glob", "Grep"] }) });
  assert.ok(!allowed.includes("glob") && !allowed.includes("grep"), allowed.join(","));
  const denied = await names({ rules: R({ deny: ["Bash"] }) });
  assert.ok(denied.includes("glob") && denied.includes("grep"));
});

test("SS5 in the browser: the switch on both rows, off hides the picker, on shows Ask and Always allow; picture", { skip: !chromium && "playwright not installed" }, async () => {
  let choices = {};
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname === "/api/coder/tool-choices") {
        if (m === "POST") { const b = JSON.parse(route.request().postData() || "{}"); choices = changeToolChoice(choices, b.id, b.value).choices; }
        return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, choices }) });
      }
      const API = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/tools", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('.cd-tools .cd-tl-row[data-tool="glob"]', { timeout: 15000 });
    const files = page.locator(".cd-tl-sec", { hasText: /^Files$/ }).locator("xpath=following-sibling::div[1]");
    await files.evaluate((r) => r.scrollIntoView({ block: "start" }));
    for (const id of ["glob", "grep"]) {
      assert.equal(await page.$eval('.cd-tl-row[data-tool="' + id + '"] [data-search-sw]', (x) => x.checked), false, "Mac default off");
      assert.equal(await page.$$eval('.cd-tl-row[data-tool="' + id + '"] select', (x) => x.length), 0, "no picker while off");
    }
    const shots = new URL("../../docs/screens/", import.meta.url).pathname;
    mkdirSync(shots, { recursive: true });
    const off = await files.screenshot();
    await page.click('.cd-tl-row[data-tool="glob"] .cd-tl-sw');
    await page.waitForSelector('.cd-tl-row[data-tool="grep"] select');
    assert.deepEqual(choices, { search: "on" });
    for (const id of ["glob", "grep"]) {
      assert.equal(await page.$eval('.cd-tl-row[data-tool="' + id + '"] [data-search-sw]', (x) => x.checked), true, "linked");
      assert.deepEqual(await page.$$eval('.cd-tl-row[data-tool="' + id + '"] select option', (o) => o.map((x) => x.textContent)), ["Ask", "Always allow"]);
    }
    assert.deepEqual(await page.$$eval('.cd-tl-row[data-tool="read"] select option', (o) => o.map((x) => x.value)), ["ask", "allow", "deny"], "other rows keep Never");
    const on = await files.screenshot();
    // (Both states side by side in one picture.)
    const both = await ctx.newPage();
    await both.setContent('<body style="margin:0;background:#fff;display:flex;gap:24px;padding:16px;font:14px sans-serif"><div><p>Off (Mac/Linux default)</p><img src="data:image/png;base64,' + off.toString("base64") + '" style="width:600px"></div><div><p>On</p><img src="data:image/png;base64,' + on.toString("base64") + '" style="width:600px"></div></body>');
    await both.screenshot({ path: path.join(shots, "search-switch-1208.png"), fullPage: true });
    assert.deepEqual(errors, []);
    const text = await page.textContent(".cd-tools");
    assert.doesNotMatch(text, /Claude|Anthropic/);
  } finally { await browser.close(); }
});
