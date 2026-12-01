// LIVE TEST 10, 2026-12-01: four fixes.
// 1. Auto mode's checker on a publish: a checker that gives no verdict is said in the chat, an allow is said too.
// 2. A connector page calling a tool that isn't read-only without write: true: the tool says so, the page shows a notice.
// 3. The 60-an-hour comment cap: an idle watching chat gets "Comments are waiting on Page: …" as a line at once.
// 4. The safe-area band: /docs' sticky header sits below the inset with a fixed band; the /page viewer bar pads for it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson } from "../src/coder-artifact-share.mjs";
import { takeAuto, AUTO_MAX, WAITING } from "../src/coder-artifact-comments.mjs";
import { BRIDGE_SCRIPT } from "../src/coder-artifact-caps.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("LT10-1 the publish checker: no verdict and allow are both said in the chat", () => {
  const src = read("../container/coder-agent.mjs");
  assert.match(src, /export const PUBLISH_NO_VERDICT = "Auto mode's checker gave no verdict on this publish/);
  const line = src.split("\n").find((l) => l.includes("autoReview: checker && autoMode !== false"));
  assert.ok(line, "the Artifact tool gets the checker");
  assert.match(line, /if \(!v \|\| v\.error\) \{ emit\(\{ type: "note", text: PUBLISH_NO_VERDICT/);
  assert.match(line, /checker allowed this publish/);
});

test("LT10-2 the publish guidance names write: true, and the page bridge shows a refused connector call", () => {
  const src = read("../container/coder-resources.mjs");
  assert.match(src, /a tool its connector doesn't mark read-only is refused unless that server's entry has write: true/);
  const posted = [], logged = [];
  const body = { children: [], appendChild(n) { this.children.push(n); } };
  const doc = { body, documentElement: body, getElementById: (id) => body.children.find((n) => n.id === id) || null, createElement: () => ({ style: {}, setAttribute() {}, id: "", textContent: "" }) };
  let onMsg = null;
  const parent = { postMessage: (m) => posted.push(m) };
  const win = { parent, addEventListener: (t, f) => { if (t === "message") onMsg = f; }, dispatchEvent() {} };
  win.claude = undefined;
  new Function("window", "document", "console", "CustomEvent", BRIDGE_SCRIPT.replace(/<\/?script>/g, ""))(win, doc, { error: (m) => logged.push(m) }, function () {});
  const p = win.claude._cap("mcp", "call", { server: "wiki", tool: "edit", input: {} });
  const id = posted.find((m) => m.gfCap).gfCap.id;
  onMsg({ source: parent, data: { gfCapReply: { id, ok: false, code: "blocked_by_policy", message: "Pages call read-only connector tools unless the page declares write: true." } } });
  return p.then(() => assert.fail("refused"), (e) => {
    assert.equal(e.code, "blocked_by_policy");
    assert.match(logged[0], /^\[connector\] Pages call read-only/);
    assert.equal(body.children.length, 1);
    assert.match(body.children[0].textContent, /A connector call was refused: Pages call read-only/);
  });
});

test("LT10-3 hitting the cap puts one line in an idle watching chat", async () => {
  const m = new Map();
  const bucket = { m, async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => v, arrayBuffer: async () => new TextEncoder().encode(v).buffer }; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev", APP_ORIGIN: "https://gofarther.dev" };
  await rememberPerson(bucket, { id: "u1", email: "ana@test.dev" });
  await bucket.put("coder/u1/chat-one/meta.json", JSON.stringify({ status: "done" }));
  const r = await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>Plan</title><h1>Plan</h1>", title: "Plan" }, { chat: "chat-one" });
  assert.equal(r.ok, true);
  const now = Date.now();
  for (let i = 0; i < AUTO_MAX; i++) await takeAuto(bucket, "u1", now, r.id, "Plan");
  assert.equal(await takeAuto(bucket, "u1", now, r.id, "Plan"), false);
  assert.equal(await takeAuto(bucket, "u1", now + 5, r.id, "Plan"), false);
  const ev = JSON.parse(m.get("coder/u1/chat-one/events.json") || "[]").filter((e) => e.type === "note" && String(e.text).startsWith(WAITING));
  assert.equal(ev.length, 1, "shown once");
  assert.match(ev[0].text, /Comments are waiting on Page: “Plan”/);
  assert.ok(JSON.parse(m.get("coder/u1/chat-one/meta.json")).noteAt, "the open chat is told to look");
});

test("LT10-4 the safe-area band on /docs and the /page viewer bar", async () => {
  const css = read("../public/docs.css");
  assert.match(css, /\.dc-top \{ position: sticky; top: env\(safe-area-inset-top, 0px\)/);
  assert.match(css, /body::before \{[^}]*position: fixed; top: 0;[^}]*height: env\(safe-area-inset-top, 0px\); background: #fff/);
  const page = read("../src/coder-page.mjs");
  assert.match(page, /\.pv-bar\{[^}]*padding:calc\(8px \+ env\(safe-area-inset-top,0px\)\)/);
  assert.match(page, /max-width:560px\)\{\.pv-bar\{[^}]*padding:calc\(8px \+ env\(safe-area-inset-top,0px\)\)/, "the phone rule keeps it");
  assert.match(page, /viewport-fit=cover"><meta name="referrer"/);
});
