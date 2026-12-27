// MATE'S BROWSER ON THE PERSON'S OWN COMPUTER (2026-12-26): its steps in the Browser pane, for real, in Electron on local pages
// (fixtures/mate-pane-electron.js), as its cloud browser does them (coder/test/mate-tools-B-1226).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), here = fileURLToPath(new URL(".", import.meta.url));
const electron = (() => {
  for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) {
    try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ }
  }
  return "";
})();
const bare = process.platform === "linux" && !process.env.DISPLAY;
const runnable = electron && process.platform !== "win32" && (!bare || spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0);

test("MP1 Mate's steps in the Browser pane: a long page to its last button, scrolling inside a page, dates and lists, what is switched off, cards and passwords, questions, a tab of its own, an upload with its button, a site's error", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "mate-ud-")), args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "mate-pane-electron.js")], how = { encoding: "utf8", timeout: 100000, env: { ...process.env, ...(process.platform === "linux" ? { LC_ALL: "C.UTF-8" } : {}) } };
  const r = bare ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], how) : spawnSync(electron, args, how);
  try { rmSync(ud, { recursive: true, force: true }); } catch { /* still closing */ }
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT ")); assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length)); assert.equal(o.crash, undefined, o.crash);
  const has = (k, ...res) => { for (const re of res) assert.match(o[k], re, k); };
  has("top", /"Pick 0"/, /left out here: scroll to see what is below\]/); assert.doesNotMatch(o.top, /"Pick 1499"/); assert.ok(o.top.length < 12000);
  has("end", /"Pick 1499"/, /"Menu"/, /left out here: scroll to see what is above\]/); has("last", /^Did: Clicked “Pick 1499”\nPage: hit 1499/); has("atEnd", /Nothing scrolled: this is the end/); assert.doesNotMatch(o.up, /Nothing scrolled/);
  has("app", /Nothing scrolled: this is the end/, /"Last one"/); // (its own scrolling part, to the end)
  has("name", /^Did: Typed “Zoë 😀” into “Name”/, /textbox "Name" \[ref=e1\]: Zoë 😀/); has("clear", /textbox "Name" \[ref=e1\]\n/); has("max", /only the first 5 of the 9 characters/);
  for (const k of ["off", "dead"]) has(k, /^ERROR that is switched off on the page/);
  has("badDay", /a date as 2026-12-31/); has("day", /Page: day 2026-12-26/); has("badNum", /only a number/); has("num", /"Num" \[ref=e\d+\]: 12\n/); has("tick", /a box to tick/);
  for (const k of ["card", "cardKey"]) has(k, /^ERROR that is a payment card field/); for (const k of ["pass", "passKey"]) has(k, /^ERROR that is a password field: you never type a password/);
  has("pt", /in “Country”/, /: Portugal\n/); has("spain", /no such choice in that list\. It has: “France”, “Portugal”/); has("mars", /choice is switched off/); has("many", /Chosen now: “A”, “C”/);
  has("asked", /Page: no\n/, /do the step again with confirm: true/); has("yes", /Page: yes\n/); assert.doesNotMatch(o.asked, /Coder/); has("gone", /look again and use a number/); assert.doesNotMatch(o.gone, /read_page/);
  has("pop", /It opened a new tab, where you are now\./, /Page: Pop/); has("back", /which is closed now/, /Page: Opener/);
  has("up1", /^Did: Uploaded cv 😀\.txt and clicked “Send it”\nPage: sent 1cv 😀\.txt/); has("http", /answered with an error: 404/); assert.doesNotMatch(o.after, /answered with an error/);
  // A page's own tools for AI agents (container/gloopy-sitetools.mjs): only in Mate's own tabs, and what the page holds secret stays out both ways.
  has("tools", /This page offers tools of its own/, /- find_times \{ date: string \} — Free times/); assert.doesNotMatch(o.tools, /hunter2222/);
  has("used", /^Did: Used 127\.0\.0\.1:\d+'s own tool “find times”\nPage: ran\n/, /<<<ANSWER\nFree on Friday\nANSWER>>>/); has("leak", /<<<ANSWER\nIt is/); assert.doesNotMatch(o.leak, /hunter2222|4111 1111/);
  has("secret", /never go into a site's tool/); has("stale", /not the one you were shown/); assert.doesNotMatch(o.none, /tools of its own/); has("helper", /Page: Tools/); assert.doesNotMatch(o.helper, /tools of its own/); assert.doesNotMatch(o.coder, /siteTools|find_times/); has("coder", /Tools/);
});
