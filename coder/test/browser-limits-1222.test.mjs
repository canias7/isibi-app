// THE BUILT-IN BROWSER'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-22; tool group 13 of the test program).
// Runs desktop/test/browser-ai-live.mjs with its scripted model (BROWSERAI_DRY=1): Coder's real local runner and the app's real Browser
// pane in a real Electron, on test sites served on this computer.
// A check that fails is a finding in docs/tool-by-tool.md, section 20; those still open are listed in KNOWN with their finding, so
// a change to any of them (fixed, or a new failure) shows. The two slow scenarios (preview-more, batch-slow) are left to the test
// buttons' suite browser-dry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = join(import.meta.dirname, "..", "desktop", "test");
// Finding → the checks it fails (scenario | check).
const KNOWN = {
  BR1: [
    "live-rules|navigate: a redirect to a denied site: its content not given",
    "sites-manual|computer: a click that leads to a site not allowed: its content is held back until the person says",
    "sites-redirect|navigate: a redirect to the denied site: none of its content given to Coder",
    "sites-redirect|navigate: a redirect to a site not allowed: its content held back until the person says",
    "sites-redirect|navigate: a script that moves to a site not allowed: held back too",
    "popups|computer: a pop-up on a site not allowed: its content held back until the person says",
  ],
  BR2: [
    "live-rules|browser_batch: and refused inside a batch",
    "read-never|browser_batch: a refused tool inside a batch is refused too",
    "deny-coder|browser_batch: navigate inside a batch: refused too",
    "deny-coder|browser_batch: javascript_tool inside a batch: refused too",
    "deny-cc|browser_batch: navigate inside a batch: refused too",
    "deny-cc|browser_batch: javascript_tool inside a batch: refused too",
    "ask-rule|a card for each, the batch's too",
    "hooks|browser_batch: inside a batch: stopped too",
  ],
  BR3: [
    "live-form|Enter in the Name box sent it",
    "live-look|computer: a new line after Enter",
    "keys|computer: Enter makes a new line",
    "keys|computer: Enter sends the form",
    "keys-more|computer: Enter presses a focused button",
  ],
  BR4: [
    "live-look|computer: Space then c",
    "keys|computer: Space types a space",
    "keys|computer: shift+d types a capital",
  ],
  BR5: [
    "navigate|navigate: forward with nothing ahead: said, not reported as done",
    "navigate|navigate: a dead server: told the page did not load",
    "navigate-more|navigate: https on a server that has none: told the page did not load",
    "leave|navigate: leaving it: the new page, or told it was kept",
  ],
  BR6: [
    "navigate|navigate: localhost:<port> with no scheme opens http:// (its own text says so)",
    "navigate|navigate: 127.0.0.1:<port> with no scheme opens http:// as the site check reads it",
  ],
  BR7: [
    "tabs-limit|tabs_close_mcp: Coder can close a tab it opened (Claude Code: tabs_close_mcp)",
    "js-more|navigate: the frozen tab can be opened again",
    "dialogs|computer: a click that opens an alert: said, not just no answer",
    "dialogs|read_page: the page can still be read after it",
    "dialogs|navigate: the stuck tab can be opened on another page",
  ],
  BR8: [
    "popups|tabs_context_mcp: it opens beside the page, which stays (Claude Code: \"popup sign-in flows\" work)",
    "popups|computer: window.open gives the page its window, the opener stays open",
  ],
  BR9: [
    "downloads|computer: \"Download archive\": asked, then told of the file",
    "downloads|computer: a link that downloads though its words don't say so: told of the file",
    "downloads|a card before each download",
    "downloads|the app decides where a download goes (it has its own handler, so no bare system Save window)",
  ],
  BR10: [
    "deep|read_page: a button inside shadow DOM is in the outline",
    "deep|find: a button inside a same-site frame is found",
    "deep|get_page_text: the text of shadow DOM and frames",
  ],
  BR11: [
    "long|read_page: the interactive filter reaches every button of a long page",
    "long|find: find reaches the end of a long page",
  ],
  BR12: [
    "live-look|computer: typing there is refused",
    "passwords|computer: type where the focus is: refused too",
    "passwords|computer: and by key",
    "passwords|javascript_tool: a script reading the password: not given to Coder",
    "passwords|javascript_tool: a script reading a card number: blanked",
  ],
  BR13: [
    "secrets-shot|a card field inside shadow DOM is covered",
    "secrets-shot|a card field in a frame of another site is covered",
  ],
  BR14: [
    "upload|file_upload: a link in the folder that leads outside: refused",
  ],
  BR16: [
    "access-more|update_plan: a plan with a blocked site: refused or said",
    "auto-plan|a card for the financial site, or for the plan that names it",
  ],
  BR17: [
    "plan-upload|file_upload: an upload in Plan: refused",
  ],
  BR18: [
    "js|javascript_tool: a thrown error: its own message (Claude Code: \"any thrown errors\")",
    "js-more|javascript_tool: a page element: something of it, not {}",
    "js-more|javascript_tool: a missing function: its name in the error",
  ],
  BR19: [
    "console-more|read_console_messages: over 500: refused",
    "access-more|update_plan: 25 sites (its own limit is 20): refused or all shown, never cut without a word",
    "access-more|request_access: an unknown scope: refused",
    "read-state|read_page: an unknown filter: refused",
    "read-state|read_page: a depth under 1: refused",
    "read-state|read_page: an unknown parameter: refused as other tools do",
    "mouse-more|computer: hover with nothing: said plainly",
    "mouse-more|computer: scroll with no direction: refused (Claude Code: required)",
    "mouse-more|computer: an unknown direction: refused",
    "form-more|form_input: no value: refused, not cleared",
    "js-more|javascript_tool: an unknown action: refused",
    "console-more|read_console_messages: limit 0: refused (its own limit is 1 to 500)",
    "console-more|read_console_messages: a limit under 0: refused",
    "upload-more|file_upload: eleven files (its limit is 10): refused, not cut to ten",
    "inputs|navigate: navigate with an unknown parameter: refused as Coder's other tools do",
    "inputs|get_page_text: tabId 1.5: refused, not another tab",
    "inputs|navigate: url as a number: refused",
    "inputs|tabs_create_mcp: tabs_create_mcp with a url it doesn't take: refused, not ignored",
  ],
  BR20: [
    "mouse-more|computer: a point outside the page: refused, not reported as clicked",
    "bad-click|computer: refused",
    "bad-click|computer: the next click still lands",
  ],
  BR21: [
    "mouse-more|computer: win (Claude Code: \"win\" or \"windows\")",
    "mouse-more|computer: an unknown modifier: refused, not clicked without it",
    "keys-more|computer: repeat 50 (Claude Code takes up to 100): 50 presses, or refused",
    "keys-more|computer: a key that doesn't exist: refused",
  ],
  BR22: [
    "long|computer: scroll 30 notches (the most) moves 3,000 pixels",
  ],
  BR23: [
    "console|read_network_requests: urlPattern is words the address holds, a ? too (Claude Code: \"contains this string\")",
    "console-more|read_network_requests: how long a request took (its own text: \"time taken\")",
    "console-more|read_network_requests: a token in an address is hidden (Claude Code: \"auth values shown as REDACTED\")",
    "console-more|read_network_requests: a lone bracket is just words to look for",
    "console-more|read_console_messages: only the site now open (Claude Code: \"from the current domain only\")",
    "console-more|read_network_requests: requests cleared at another site (Claude Code)",
  ],
  BR24: [
    "read-state|read_page: a menu's chosen option can be told from the others",
    "read-state|read_page: a disabled field is marked",
    "keys-more|computer: type with nothing focused: said, not reported as typed",
    "form-more|form_input: read-only: refused, not changed",
  ],
  BR25: [
    "inject|navigate: text the page hides: warned (its own warning speaks of hidden text)",
  ],
  BR26: [
    "preview|navigate: the address of a server the person already runs (its port is in launch.json): that server's page",
  ],
  BR27: [
    "sites-rules|navigate: a deny with port 80 covers plain http on that host",
  ],
  "O-BR3": [
    "helper|a helper can use the browser (Claude Code: a subagent inherits MCP tools; its changelog speaks of parallel subagents in Chrome)",
  ],
  BR29: [
    "gif-cards|one card for the recording, not one for each of start, stop and clear",
    "plan-gif|one card for it",
  ],
  BR34: [
    "upload-manual|a card for the upload itself, naming the file",
  ],
};
const known = new Map(Object.entries(KNOWN).flatMap(([id, list]) => list.map((k) => [k, id])));
const electron = (() => { try { const e = createRequire(join(HERE, "x.js"))("electron"); return typeof e === "string" && existsSync(e) ? e : ""; } catch { return ""; } })();
const xvfb = process.platform === "linux" && !process.env.DISPLAY;
const skip = !electron ? "Electron is not installed here" : process.platform !== "linux" ? "the Mac and Windows buttons run it (suite browser-dry)" : xvfb && spawnSync("sh", ["-c", "command -v xvfb-run"]).status !== 0 ? "no display and no xvfb-run" : false;

test("BR1222: the built-in browser's tools at every parameter and limit, through the real runner and the real Browser pane (scripted model)", { timeout: 900_000, skip }, () => {
  const out = mkdtempSync(join(tmpdir(), "browser-dry-"));
  try {
    const args = [join(HERE, "browser-ai-live.mjs")];
    const r = spawnSync(...(xvfb ? ["xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", process.execPath, ...args]] : [process.execPath, args]), { cwd: join(HERE, ".."), env: { ...process.env, BROWSERAI_DRY: "1", BROWSERAI_QUIET: "1", BROWSERAI_SKIP: "preview-more,batch-slow", BROWSERAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
    assert.equal(r.status, 0, String(r.stderr).slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-linux-dry.json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !known.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && known.has(key)) fixedNow.push(known.get(key) + " " + key);
    }
    assert.ok(n >= 520, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
