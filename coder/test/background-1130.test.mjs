// BACKGROUND TASKS, AS CLAUDE CODE SHOWS THEM (2026-11-30). The chat's list above the message box gives one count for
// background commands and monitors together, and marks a monitor's row "monitor" (Claude Code's changelog: "Changed the
// /tasks header and the footer's background count to one number covering shells, monitors, …" and "list a Monitor's
// script as `monitor`, not `shell`"; its docs call them "background tasks").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

test("BG1130a the machine's list marks a monitor", () => {
  assert.match(server, /export const jobsOf = [^\n]*deadline: j\.deadline, \.\.\.\(j\.monitor \? \{ monitor: true \} : \{\}\), \.\.\.\(j\.by \? \{ by: j\.by \} : \{\}\) \}\)\);/);
});

test("BG1130b the Worker keeps the monitor mark, and only a real true", async () => {
  const { bgListOf } = await import("../src/coder-routes.mjs");
  const out = bgListOf([{ id: "job1", desc: "dev server", command: "npm run dev", at: 1, deadline: 2 }, { id: "job2", desc: "watch log", command: "tail -f x", at: 1, deadline: 2, monitor: true }, { id: "job3", desc: "x", monitor: "yes" }]);
  assert.equal(out[0].monitor, undefined);
  assert.equal(out[1].monitor, true);
  assert.equal(out[2].monitor, undefined);
});

/** The page's bgHTML, run on its own with a small stand-in for the page. */
function bgHTMLWith(list, wfs = [], extra = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  assert.ok(start > 0 && end > start);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // eslint-disable-next-line no-new-func
  const f = new Function("S", "esc", "bgOutHTML", "WFS", "const UI_X = '<svg></svg>', GLS = () => false, wfLatest = () => ({ view: new Map(WFS.map((v) => [v.runId, v])) });\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();");
  return f({ project: { id: "p1" }, background: list, ...extra }, esc, () => "", wfs);
}

// (The list above the message box became the owner's design on 2026-11-30, "N running tasks" and its panel:
// background-helpers-1130 tests it. Here: still one count for commands and monitors.)
test("BG1130c one count for commands and monitors", () => {
  assert.match(bgHTMLWith([{ id: "job1", desc: "dev server", at: Date.now() }, { id: "job2", desc: "watch log", at: Date.now(), monitor: true }]), />2 running tasks<\/button>/);
  assert.match(bgHTMLWith([{ id: "job1", desc: "a", at: Date.now() }]), />1 running task<\/button>/);
  // (Since 2026-12-15 the link is always there in a chat: "0 running tasks". bgwin-1215.)
  assert.match(bgHTMLWith([]), />0 running tasks<\/button>/);
});

// (The chat's running workflows are in the same count and listed in the panel, with a Stop that stops the run. 2026-11-30.)
test("BG1130d workflows are counted and listed in the panel", () => {
  const wf = { runId: "wf-3", name: "audit-routes", status: "running", agents: [{ status: "running" }, { status: "done" }] };
  // (While the chat's turn runs; once it is over, only while the machine still runs it: live-bugs-1202b.)
  assert.match(bgHTMLWith([{ id: "job1", desc: "dev server", at: Date.now() }], [wf], { running: true }), />2 running tasks<\/button>/);
  assert.match(bgHTMLWith([], [wf], { running: true }), />1 running task<\/button>/);
  assert.match(bgHTMLWith([], [wf]), />0 running tasks</, "turn over and the machine has no such run: it ended");
  assert.match(bgHTMLWith([], [{ ...wf, status: "done" }], { running: true }), />0 running tasks</);
  const open = bgHTMLWith([], [wf], { bgPanel: {}, running: true });
  assert.match(open, /audit-routes<[\s\S]*Team of helpers/);
  assert.match(open, /data-wf-stop="wf-3"/);
  assert.match(open, /1 helper running/);
  assert.match(open, /cd-bgw-kind on" data-bg-kind="workflows"/, "the Background window opens on the helper teams");
});
