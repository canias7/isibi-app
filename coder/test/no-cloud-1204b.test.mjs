// THE SECOND CLOUD SWEEP (owner, 2026-12-04: "go through everything and see whats left from the cloud stuff"): Coder is
// local only. What the owner sees no longer talks about Coder's cloud machine, and the cloud chats' browser window is gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_ROWS } from "../container/coder-toolchoices.mjs";

const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const docs = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");

test("NC1 the cloud chats' browser window is removed: no openBrowserWin, no Wake, no asleep machine text", () => {
  assert.ok(!js.includes("function openBrowserWin("));
  assert.ok(!js.includes("function closeBrowserWin("));
  assert.ok(!js.includes("data-br=\"wake\""));
  assert.ok(!js.includes("This chat’s machine is asleep"));
  assert.ok(!js.includes("This chat’s machine has no browser"));
  assert.ok(!js.includes("Coder’s machine could not be reached"));
  // The bubble shows only for a local chat in the desktop app.
  assert.match(js, /if \(!localBr\) \{ if \(BB && BB\.isConnected\) BB\.remove\(\); return; \}/);
});

test("NC2 Settings, Connectors and the errors no longer name Coder's machine", () => {
  assert.ok(!js.includes("hook runs on Coder’s machine"));
  assert.ok(js.includes("hook runs on this computer like Coder’s commands"));
  assert.ok(!js.includes("never on Coder’s machine"));
  assert.ok(!js.includes("Coder's machine is not answering"));
});

test("NC3 the Tools page's Bash row says it runs on your computer", () => {
  const bash = TOOL_ROWS.find((r) => r.id === "bash");
  assert.match(bash.tip, /on your computer/);
  assert.doesNotMatch(bash.tip, /machine/);
});

test("NC4 the / menu: /review no longer promises pull request comments", () => {
  assert.ok(js.includes("['/review', 'Review the changes on this branch', ['code-review']]"));
});

test("NC5 the Docs page: commands run on your own computer; no cloud computer, environment or sleep", () => {
  assert.ok(!docs.includes("Each chat has its own computer"));
  assert.ok(!docs.includes("It sleeps when it's quiet"));
  assert.ok(!docs.includes("set by the chat's environment"));
  assert.ok(!docs.includes("A job started from GitHub gets no connectors"));
  assert.ok(docs.includes("On your own computer, in the chat's folder, through the desktop app"));
});

test("NC7 sign-in tagline, PowerShell row and permission rules help use local wording", () => {
  const idx = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const man = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  assert.ok(!(idx + man).includes("in your own GitHub"));
  // (The card's tagline became "New here? Signing in makes your account." with the new sign-in card, 2026-12-11.)
  assert.ok(idx.includes("New here? Signing in makes your account."));
  assert.match(TOOL_ROWS.find((r) => r.id === "powershell").note, /on your computer/);
  // (Design 1 of the rules page, 2026-12-13: its plain hint says "~/ for your home folder".)
  assert.ok(!js.includes("machine\\'s root") && js.includes("<code>~/</code> for your home folder"));
});

test("NC8 Settings' 'Show files commands change' names the local modes, not Auto", () => {
  assert.ok(!js.includes("Off, only in Auto and Bypass permissions"));
  // (2026-12-05: the bypass mode left the page with its Settings switch, so the line names Manual and Plan only.)
  assert.ok(!js.includes("only in Bypass permissions"));
  assert.ok(js.includes("show under its step, in Auto and in Plan. Off, they are not shown."));
});

test("NC6 nothing names the AI company in the page", () => {
  assert.doesNotMatch(js + docs, /Claude|Anthropic/);
});
