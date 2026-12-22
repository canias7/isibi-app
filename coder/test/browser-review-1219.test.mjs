// 2026-12-19, review P4-18: the safety checker reviews the browser's write actions on external pages in every mode (the
// reference app's desktop docs, "Browse external sites": "its safety classifiers review Claude's write actions on external
// pages, such as typing. The review applies in every permission mode ... A flagged action is blocked, or needs your approval
// after repeated blocks."). A fake checker throughout: no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CH from "../container/coder-chrome.mjs";
import * as BS from "../container/coder-browser-safety.mjs";
import * as CK from "../container/coder-checker.mjs";
const A = await import("../container/coder-agent.mjs");

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

// A Browser pane on `url`, recording what it was made to do.
const paneAt = (url) => {
  const acts = [];
  return {
    acts,
    act: async (a, lane = 0) => { acts.push({ ...a, lane }); if (a.action === "open") url = CH.navTarget(a.url); return { text: "Did: x\nPage: x" }; },
    running: async () => true,
    describe: async () => ({ url, title: "" }),
    stage: async () => ({ staged: "u000000000001" }),
    cc: async (op, a, lane) => { if (op === "elInfo" || op === "passwordBox") return null; acts.push({ op, ...a, lane }); return { text: "Did: y\nPage: y" }; },
  };
};

// One turn of Coder's in `mode`: it makes the browser steps `calls`, then answers. `verdict`: the fake checker's answer.
async function turn(mode, calls, { verdict = '{"decision":"allow"}', url = "https://shop.example.com/", fail = null, ask = { choice: "yes" } } = {}) {
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const say = (content, tc = []) => ({ message: { role: "assistant", content, ...(tc.length ? { tool_calls: tc } : {}) }, usage: { in: 1, out: 1 } });
  const steps = [...calls.map(([n, a], k) => say("", [call(n, a, "b" + k)])), say("done")];
  let n = 0;
  const events = [], checks = [], cards = [];
  const hub = paneAt(url);
  const r = await A.runCoder({
    send: async (req) => {
      if (/safety checker/i.test(String((req.messages[0] || {}).content || ""))) {
        checks.push(String(req.messages[1].content));
        if (fail) throw fail;
        return say(typeof verdict === "function" ? verdict(checks.length) : verdict);
      }
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), here: () => "/w", root: "/w", chatId: "br" + Math.random(), where: (p) => p,
    ask: async () => ask, chrome: hub, mode: () => mode, sleep: async () => {},
  }, { text: "buy me the blue mug on shop.example.com", mode, messages: [], local: { folder: "/w", home: "/h", platform: "darwin" }, checker: true, checkWhere: { key: "br" + Math.random() }, browserDefault: true, rules: { allow: ["Browser(domain:shop.example.com)"], ask: [], deny: [] } });
  for (const e of events) if (e && e.type === "permission") cards.push(e);
  const told = r.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  return { r, events, checks, cards, told, acts: hub.acts };
}

test("BR1 which steps are write actions: clicks, typing, keys, drags, form fields, JavaScript and uploads; reads are not", () => {
  for (const a of ["left_click", "right_click", "double_click", "triple_click", "type", "key", "left_click_drag"]) assert.equal(BS.reviewedStep("computer", { action: a }), true, a);
  for (const a of ["screenshot", "zoom", "scroll", "scroll_to", "hover", "wait"]) assert.equal(BS.reviewedStep("computer", { action: a }), false, a);
  for (const t of ["form_input", "javascript_tool", "file_upload", "upload_image"]) assert.equal(BS.reviewedStep(t, {}), true, t);
  for (const t of ["navigate", "read_page", "find", "get_page_text", "read_console_messages", "read_network_requests", "tabs_context_mcp", "tabs_create_mcp", "resize_window", "update_plan", "request_access", "preview_start"]) assert.equal(BS.reviewedStep(t, {}), false, t);
  assert.equal(BS.reviewedStep("gif_creator", { action: "export", coordinate: [1, 2] }), true, "a GIF dropped on the page");
  assert.equal(BS.reviewedStep("gif_creator", { action: "export", download: true }), false);
});

test("BR2 a click in Manual goes to the checker; allowed, it is done", async () => {
  const t = await turn("default", [["computer", { action: "left_click", ref: "e3" }]]);
  assert.equal(t.checks.length, 1, "one checker call");
  assert.match(t.checks[0], /THE ACTION TO JUDGE:\ncomputer: \{"action":"left_click","ref":"e3"\}/);
  assert.ok(t.acts.some((a) => a.action === "click" && a.ref === "e3"), "the click was done");
});

test("BR3 typing in Plan goes to the checker, judged as Auto's actions are (not as a plan's)", async () => {
  const t = await turn("plan", [["computer", { action: "type", ref: "e4", text: "blue mug" }]]);
  assert.equal(t.checks.length, 1);
  assert.match(t.checks[0], /computer: \{"action":"type","ref":"e4","text":"blue mug"\}/);
  assert.ok(t.acts.some((a) => a.action === "type" && a.text === "blue mug"));
});

test("BR4 read steps are not reviewed: read_page, get_page_text, a screenshot, scrolling", async () => {
  const t = await turn("default", [["read_page", {}], ["get_page_text", {}], ["computer", { action: "screenshot" }], ["computer", { action: "scroll", scroll_direction: "down" }]]);
  assert.equal(t.checks.length, 0);
});

test("BR5 a block stops the step: not done, Coder told why in Auto's words, the chat shows Auto's blocked line", async () => {
  const t = await turn("default", [["form_input", { ref: "e7", value: "4111" }]], { verdict: '{"decision":"block","rule":"Unrequested action","reason":"fills a field the owner did not ask for"}' });
  assert.equal(t.checks.length, 1);
  assert.ok(!t.acts.some((a) => a.op === "formInput"), "the field was not set");
  assert.ok(t.told.some((m) => m === CK.autoDenied("[Unrequested action] fills a field the owner did not ask for")), t.told.join("\n"));
  assert.ok(t.events.some((e) => e.type === "result" && e.ran === false && e.output === CK.blockedShown("Unrequested action", "fills a field the owner did not ask for")));
  assert.equal(t.cards.length, 0, "a single block asks no one, in Manual too");
});

test("BR6 at the limit of blocks (3 in a row), Auto's fallback: the owner is asked; Yes does the step", async () => {
  const block = '{"decision":"block","rule":"R","reason":"risky"}';
  const t = await turn("default", [1, 2, 3].map((k) => ["computer", { action: "left_click", ref: "e" + k }]), { verdict: block });
  assert.equal(t.checks.length, 3);
  assert.equal(t.cards.length, 1, "the third block asks");
  assert.equal(t.cards[0].tool, "browser_risk");
  assert.match(t.cards[0].why, /^Auto mode needs your confirmation for this browser step\.\n3 consecutive actions were blocked/);
  assert.ok(t.acts.some((a) => a.ref === "e3") && !t.acts.some((a) => a.ref === "e1"), "only the one the owner allowed was done");
});

test("BR7 Auto is reviewed too (the reference app: every mode); Bypass permissions skips it", async () => {
  let t = await turn("auto", [["computer", { action: "key", text: "Enter" }]]);
  assert.equal(t.checks.length, 1);
  t = await turn("bypassPermissions", [["computer", { action: "left_click", ref: "e1" }]]);
  assert.equal(t.checks.length, 0);
});

test("BR8 local pages and project files are not external: no review", async () => {
  for (const url of ["http://localhost:5173/", "http://127.0.0.1:3000/x", "file:///w/index.html"]) {
    const t = await turn("default", [["computer", { action: "left_click", ref: "e1" }]], { url });
    assert.equal(t.checks.length, 0, url);
  }
});

test("BR9 the checker can't be reached: Auto's handling, the step not done, Coder told it is unavailable", async () => {
  const t = await turn("default", [["computer", { action: "left_click", ref: "e1" }]], { fail: Object.assign(new Error("overloaded"), { status: 529 }) });
  assert.equal(t.checks.length, 1);
  assert.ok(!t.acts.some((a) => a.ref === "e1"));
  assert.ok(t.told.some((m) => m.startsWith(CK.checkUnavailable(undefined, "computer", "overloaded").slice(0, 40))), t.told.join("\n"));
  assert.ok(t.events.some((e) => e.type === "result" && e.notRun === CK.NOT_RUN_ROW));
});

test("BR10 a browser_batch: each write step checked on its own, a block stops the batch there", async () => {
  const t = await turn("plan", [["browser_batch", { actions: [{ tool: "read_page", input: {} }, { tool: "computer", input: { action: "left_click", ref: "e1" } }, { tool: "computer", input: { action: "type", ref: "e2", text: "x" } }] }]], { verdict: (k) => (k === 2 ? '{"decision":"block","rule":"R","reason":"no"}' : '{"decision":"allow"}') });
  assert.equal(t.checks.length, 2);
  assert.ok(t.acts.some((a) => a.ref === "e1") && !t.acts.some((a) => a.ref === "e2"));
  assert.ok(t.told.some((m) => /^step 3 \(computer\) was not done: Permission for this action was denied by the Coder auto mode classifier/.test(m)), t.told.join("\n"));
});

test("BR11 the docs say so", () => {
  const docs = read("public/docs.html");
  assert.match(docs, /safety check(?:er)? also looks at each click, typing, key press and form entry on a website/i);
});
