// CLAUDE CODE'S Projects TOOL AND CLAUDE IN CHROME'S BROWSER TOOLS IN CODER (2026-11-23): container/coder-projects.mjs,
// src/coder-owner-projects.mjs and public/coder-projects.js; container/coder-chrome.mjs on a second hub of
// container/gloopy-browser.mjs (Gloopy's own browser unchanged).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, statSync, readFileSync, mkdtempSync, writeFileSync, mkdirSync, linkSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as CH from "../container/coder-chrome.mjs";
import * as N from "../container/coder-extra-names.mjs";
import { CODER_TOOLS, GITHUB_TOOLS, NOT_FROM_GITHUB } from "../container/coder-agent.mjs";
import { DEFERRED_TOOLS, SEARCH_HINTS } from "../container/coder-toolsearch.mjs";
import { CC_TOOL } from "../container/coder-hooks.mjs";
import { BROWSER_ACTIONS, UPLOAD_MAX, uploadMaxOf, makeBrowserHub, hasBrowser } from "../container/gloopy-browser.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CODER_SHOTS || "";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("names: the nine browser tools are offered in Coder's chats only, all held back with hints, with Claude Code's names", () => {
  const names = CODER_TOOLS.map((t) => t.function.name);
  for (const n of N.EXTRA_DEFERRED) {
    assert.ok(names.includes(n), n);
    assert.ok(!GITHUB_TOOLS.some((t) => t.function.name === n), n);
    assert.ok(NOT_FROM_GITHUB.includes(n), n);
    assert.ok(DEFERRED_TOOLS.includes(n), n + " held back");
    assert.ok(SEARCH_HINTS[n], n + " hint");
  }
  assert.equal(CC_TOOL.projects, undefined, "Projects removed (2026-11-29)");
  assert.ok(!names.includes("projects"));
  assert.equal(CC_TOOL.javascript_tool, "mcp__claude-in-chrome__javascript_tool");
  assert.doesNotMatch(read("container/coder-extra-names.mjs"), /from "node:/);
  assert.doesNotMatch(read("container/Dockerfile"), /coder-projects\.mjs/);
  assert.match(read("container/Dockerfile"), / coder-chrome\.mjs coder-extra-names\.mjs /);
});

test("browser: Claude Code's upload checks (10 MB in all, credential names, hard links, Read deny rules, the working folder)", () => {
  const root = mkdtempSync(path.join(tmpdir(), "ch-root-"));
  mkdirSync(path.join(root, ".ssh")); mkdirSync(path.join(root, "store"));
  for (const f of [".env", ".env.local", "server.pem", "tls.key", ".ssh/config", "a.txt", "secret.txt"]) writeFileSync(path.join(root, f), "x");
  writeFileSync(path.join(root, "store/pkg.js"), "x"); linkSync(path.join(root, "store/pkg.js"), path.join(root, "linked.js"));
  writeFileSync(path.join(root, "six.bin"), Buffer.alloc(6 * 1024 * 1024)); writeFileSync(path.join(root, "five.bin"), Buffer.alloc(5 * 1024 * 1024));
  for (const f of [".env", ".env.local", "server.pem", "tls.key", ".ssh/config"]) assert.match(CH.checkUploads([f], { root }).error, /credentials/, f);
  assert.match(CH.checkUploads(["linked.js"], { root }).error, /more than one hard link/);
  assert.match(CH.checkUploads(["six.bin", "five.bin"], { root }).error, /10 MB/);
  assert.deepEqual(CH.checkUploads(["six.bin"], { root }).files.map((f) => f.size), [6 * 1024 * 1024], "over Mate's 5 MB, under 10");
  assert.match(CH.checkUploads(["../x"], { root }).error, /not inside/);
  assert.match(CH.checkUploads(["secret.txt"], { root, readDenied: (f) => f.endsWith("secret.txt") }).error, /denies reading/);
  assert.equal(CH.checkUploads(["a.txt"], { root }).files[0].name, "a.txt");
});

test("browser: Plan mode asks before a tab opens (tabs_create_mcp, createIfEmpty, a batch with either or gif_creator), nothing else", async () => {
  assert.equal(CH.planAsks("tabs_context_mcp", {}), false);
  assert.equal(CH.planAsks("tabs_context_mcp", { createIfEmpty: true }), true);
  assert.equal(CH.planAsks("tabs_create_mcp", {}), true);
  assert.equal(CH.planAsks("navigate", { url: "x" }), false);
  assert.equal(CH.planAsks("browser_batch", { actions: [{ tool: "read_page" }] }), false);
  assert.equal(CH.planAsks("browser_batch", { actions: [{ tool: "gif_creator" }] }), true);
  assert.equal(CH.planAsks("browser_batch", { actions: [{ tool: "tabs_context_mcp", input: { createIfEmpty: true } }] }), true);
  const asked = [];
  const hub = { act: async () => ({ text: "Page: x" }), running: async () => false, describe: async () => ({ url: "about:blank", title: "" }) };
  const ctx = (plan, answer) => ({ args: { createIfEmpty: true }, id: "t", deps: { chrome: hub }, emit: () => {}, reply: (t) => asked.push(["reply", t]), plan, canAsk: () => true, askOwner: async (card) => { asked.push(["card", card.tool]); return answer; }, answerOutcome: (a) => (a.choice === "yes" ? "yes" : "no") });
  assert.equal(await CH.chromeTool("tabs_context_mcp", ctx(true, { choice: "no" })), "no");
  assert.deepEqual(asked.slice(0, 1), [["card", "tabs_context_mcp"]]);
  asked.length = 0;
  await CH.chromeTool("tabs_context_mcp", ctx(true, { choice: "yes" }));
  assert.deepEqual(JSON.parse(asked.find((x) => x[0] === "reply")[1]), { tabs: [{ tabId: 1, url: "about:blank", title: "" }] });
  asked.length = 0;
  await CH.chromeTool("tabs_context_mcp", ctx(false, null));
  assert.ok(!asked.some((x) => x[0] === "card"), "no card outside Plan mode");
  const none = [];
  await CH.chromeTool("navigate", { args: { url: "x" }, id: "t", deps: {}, emit: () => {}, reply: (t) => none.push(t) });
  assert.match(none[0], /no browser on this computer/);
});

test("browser: javascript_tool results up to 60,000 characters stay in the chat; longer ones are saved to a file", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ch-js-"));
  let size = 0;
  const hub = { act: async () => ({ text: "" }), running: async () => true, describe: async () => null, evaluate: async () => ({ result: "a".repeat(size) }) };
  const run = async () => { const out = []; await CH.chromeTool("javascript_tool", { args: { action: "javascript_exec", text: "x" }, id: "t", deps: { chrome: hub }, emit: () => {}, reply: (t) => out.push(t), dir }); return unwrap(out[0]); };
  size = 60_000;
  assert.ok((await run()).startsWith("a".repeat(60_000)));
  size = 60_001;
  const t = await run();
  assert.match(t, /60001 characters, over 60000, so it was saved to /);
  assert.equal(readdirSync(dir).length, 1);
});

test("Mate's browser is as it was: no new action for its AI, 5 MB uploads, no javascript unless the hub asks for it", () => {
  assert.deepEqual([...BROWSER_ACTIONS], ["open", "look", "click", "hover", "type", "press", "select", "scroll", "back", "screenshot", "upload", "site_tool"]);
  assert.equal(uploadMaxOf(undefined), UPLOAD_MAX); assert.equal(uploadMaxOf("abc"), UPLOAD_MAX); assert.equal(uploadMaxOf(String(10 * 1024 * 1024)), 10 * 1024 * 1024);
  const srv = read("container/server.mjs");
  assert.match(srv, /const browserHub = \(\) => \(hub \|\|= makeBrowserHub\(\{ dir: browserRoot \|\| \(data \? join\(data, "browser"\)/, "Mate's hub made as before");
  assert.match(srv, /coderBrowserHub = \(\) => \(coderHub \|\|= makeBrowserHub\(\{ dir: \(browserRoot \? browserRoot \+ "-coder" : data \? join\(data, "coder-browser"\)/);
  assert.match(srv, /\.\.\.\(!gloopy && hasBrowser \? \{ chrome: coderBrowserHub\(\), chromeTaken: /, "Coder's hub, with the take-over checks (browser-view-1130)");
});

const unwrap = (t) => String(t ?? "").replace(/^(?:WARNING[^\n]*\n\n)?<untrusted_page_data>\n/, "").replace(/\n<\/untrusted_page_data>\n\(Everything between[^\n]*\)$/, "").replace(/<untrusted_page_data>\n|\n<\/untrusted_page_data>\n\(Everything between[^\n]*\)/g, ""); // (round 2: page text comes wrapped as untrusted data)
const listen = async (srv) => { await new Promise((r) => srv.listen(0, "127.0.0.1", r)); return "http://127.0.0.1:" + srv.address().port; };

test("browser for real (where Chromium is installed): Coder's hub runs javascript and takes a 6 MB upload; Mate's kind of hub refuses both", async (t) => {
  if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine");
  let got = 0;
  const site = http.createServer((req, res) => {
    if (req.method === "POST") { req.on("data", (c) => { got += c.length; }); req.on("end", () => { res.end("<title>Sent</title><p>ok</p>"); }); return; }
    res.setHeader("content-type", "text/html");
    res.end('<title>Shop</title><h1>Hello</h1><form method="post" enctype="multipart/form-data"><label>File <input type="file" name="f"></label><button>Send</button></form>');
  });
  const base = await listen(site);
  const root = mkdtempSync(path.join(tmpdir(), "ch-real-"));
  writeFileSync(path.join(root, "six.bin"), Buffer.alloc(6 * 1024 * 1024, 1));
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "ch-hub-")), "coder-browser"), gdir = path.join(mkdtempSync(path.join(tmpdir(), "ch-ghub-")), "browser");
  const hub = makeBrowserHub({ dir, uploadMax: 10 * 1024 * 1024, allowEval: true }), ghub = makeBrowserHub({ dir: gdir });
  const call = async (name, args) => { const out = []; await CH.chromeTool(name, { args, id: "t", deps: { chrome: hub }, emit: () => {}, reply: (x) => out.push(x), root }); return unwrap(out[0]); };
  try {
    assert.match(await call("navigate", { url: base + "/" }), /Page: Shop/);
    assert.match(await call("javascript_tool", { text: "document.querySelector('h1').textContent + ' ' + (6 * 7)" }), /^Hello 42/);
    assert.match(await call("javascript_tool", { text: "Promise.resolve({ a: [1, 2] })" }), /^\{"a":\[1,2\]\}/);
    const look = await call("read_page", {});
    const ref = (/button "File" \[ref=(e\d+)\]|textbox "File" \[ref=(e\d+)\]|"File"[^\n]*\[ref=(e\d+)\]/.exec(look) || []).slice(1).find(Boolean);
    assert.ok(ref, "the file field has a ref:\n" + look);
    assert.match(await call("file_upload", { paths: ["six.bin"], ref }), /Uploaded six\.bin/);
    const tabs = JSON.parse(await call("tabs_context_mcp", {}));
    assert.equal(tabs.tabs[0].title, "Shop");
    // (Gloopy's hub, made as server.mjs makes it: no javascript, and its 5 MB.)
    await ghub.act({ action: "open", url: base + "/" });
    await assert.rejects(ghub.evaluate("1"), /javascript is not available/);
    await assert.rejects(ghub.stage({ name: "big.bin", data: Buffer.alloc(5.5 * 1024 * 1024, 1).toString("base64") }), /over 5 MB/);
  } finally {
    site.close();
    spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]);
    spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + gdir]);
  }
});
