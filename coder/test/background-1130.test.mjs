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
  assert.match(server, /export const jobsOf = [^\n]*deadline: j\.deadline, \.\.\.\(j\.monitor \? \{ monitor: true \} : \{\}\) \}\)\);/);
});

test("BG1130b the Worker keeps the monitor mark, and only a real true", async () => {
  const { bgListOf } = await import("../src/coder-routes.mjs");
  const out = bgListOf([{ id: "job1", desc: "dev server", command: "npm run dev", at: 1, deadline: 2 }, { id: "job2", desc: "watch log", command: "tail -f x", at: 1, deadline: 2, monitor: true }, { id: "job3", desc: "x", monitor: "yes" }]);
  assert.equal(out[0].monitor, undefined);
  assert.equal(out[1].monitor, true);
  assert.equal(out[2].monitor, undefined);
});

/** The page's bgHTML, run on its own with a small stand-in for the page. */
function bgHTMLWith(list) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  assert.ok(start > 0 && end > start);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // eslint-disable-next-line no-new-func
  const f = new Function("S", "esc", "bgOutHTML", "const wfLatest = () => ({ view: new Map() });\n" + page.slice(start, end) + "\nreturn bgHTML();");
  return f({ background: list }, esc, () => "");
}

test("BG1130c one count for commands and monitors, in Claude Code's word", () => {
  const html = bgHTMLWith([{ id: "job1", desc: "dev server", at: Date.now() }, { id: "job2", desc: "watch log", at: Date.now(), monitor: true }]);
  assert.match(html, /<div class="cd-bg-head">2 background tasks running<\/div>/);
  assert.match(html, /aria-label="Background tasks"/);
  assert.equal(bgHTMLWith([{ id: "job1", desc: "a", at: Date.now() }]).includes("1 background task running"), true);
  assert.equal(bgHTMLWith([]), "");
});

test("BG1130d a monitor's row says monitor; a command's row does not", () => {
  const html = bgHTMLWith([{ id: "job1", desc: "dev server", at: Date.now() }, { id: "job2", desc: "watch log", at: Date.now(), monitor: true }]);
  const rows = html.split('<div class="cd-bg-row">').slice(1);
  assert.equal(rows.length, 2);
  assert.ok(!rows[0].includes("cd-bg-kind"));
  assert.match(rows[1], /watch log<\/span><span class="cd-bg-time cd-bg-kind">monitor<\/span>/);
  // Each still has its Output and Stop.
  for (const r of rows) { assert.match(r, /data-bg-out="job\d"/); assert.match(r, /data-bg-stop="job\d"/); }
});
