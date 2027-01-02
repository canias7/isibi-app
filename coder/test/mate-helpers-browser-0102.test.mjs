// The browser of a Mate's helpers, for real where Chromium is installed (2027-01-02): a tab of its own for each, as many as Coder's helpers have together, each
// helper's closed when it ends and no other; a site's new tabs stay within its three. (gloopy-browser.mjs lanes; the steps themselves: mate-helpers-0102.)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { makeBrowserHub, hasBrowser, LANES_MAX, LANE_PAGES_MAX, HELPER_PAGES_MAX } from "../container/gloopy-browser.mjs";

const refOf = (text, name) => (new RegExp("\"" + name + "\"[^\\n]*?\\[ref=([a-z0-9]+)\\]").exec(text) || [])[1];

for (const screen of [false, true]) test("MHB1 " + (screen ? "on a screen, as a Mate's computer has one: " : "") + "nine helpers browse side by side, each in its own tab; one that ends closes its own and no other; a site's new tabs stay within three each and nine in all", async (t) => {
  const coders = /const HELPER_TABS_MAX = (\d+), HELPERS_TABS_MAX = (\d+);/.exec(await readFile(new URL("../desktop/browser-pane.js", import.meta.url), "utf8")); // (Coder's own)
  assert.deepEqual([LANE_PAGES_MAX, HELPER_PAGES_MAX, LANES_MAX], [Number(coders[1]), Number(coders[2]), Number(coders[2])]);
  if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine"); if (screen && !existsSync("/usr/bin/Xvfb")) return t.skip("no Xvfb on this machine");
  const site = http.createServer((q, r) => { const n = new URL(q.url, "http://x").pathname.slice(1); r.writeHead(200, { "content-type": "text/html" }); r.end("<title>" + n + "</title><h1>" + n + "</h1><a href=\"/" + n + "-more\" target=\"_blank\">Open another</a><form><input aria-label=\"City\" name=\"c\"><select aria-label=\"Guests\"><option>1</option><option>2</option></select></form>"); });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok)); const S = "http://127.0.0.1:" + site.address().port + "/";
  const base = await mkdtemp(join(tmpdir(), "mhb-")), dir = join(base, "browser"), hub = makeBrowserHub({ dir }), D = ":" + (200 + process.pid % 700), X = screen ? spawn("/usr/bin/Xvfb", [D, "-screen", "0", "1600x1000x24"], { stdio: "ignore" }) : null;
  if (X) { hub.setScreen({ ensure: async () => {}, env: { DISPLAY: D, GLOOPY_HEADED: "1" } }); await new Promise((ok) => setTimeout(ok, 1500)); }
  t.after(async () => { spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]); if (X) X.kill(); site.closeAllConnections(); site.close();
    // (The browser writes its profile until it has gone.)
    for (let i = 0; i < 50 && spawnSync("pgrep", ["-f", dir]).status === 0; i++) await new Promise((ok) => setTimeout(ok, 100));
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); });
  await hub.act({ action: "open", url: S + "mate" });
  const all = await Promise.all(Array.from({ length: 9 }, (_, i) => hub.act({ action: "open", url: S + "h" + (i + 1) }, i + 1)));
  // (On its screen the Mate's own page stays in front, as the person may be typing there.)
  const front = () => (X ? spawnSync("/usr/bin/xdotool", ["getwindowfocus", "getwindowname"], { env: { ...process.env, DISPLAY: D } }).stdout.toString().trim() || spawnSync("/usr/bin/xdotool", ["search", "--onlyvisible", "--class", "chrom", "getwindowname", "%@"], { env: { ...process.env, DISPLAY: D } }).stdout.toString().trim() : "mate"), inFront = async (w) => { if (X && !existsSync("/usr/bin/xdotool")) return; await new Promise((ok) => setTimeout(ok, 300)); assert.match(front(), /^mate\b/, w + ": " + front()); };
  await inFront("nine opened");
  all.forEach((x, i) => assert.match(x.text, new RegExp("^Page: h" + (i + 1) + "$", "m")));
  const lanes = async () => ((await hub.screen({})).lanes || []).map((l) => l.title).sort();
  assert.deepEqual(await lanes(), ["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8", "h9"]);
  // It fills in a form and picks from a list there.
  let p = await hub.act({ action: "type", ref: refOf(all[0].text, "City"), text: "Lisbon" }, 1); assert.match(p.text, /Lisbon/);
  p = await hub.act({ action: "select", ref: refOf(p.text, "Guests"), option: "2" }, 1); assert.match(p.text, /Did: |2/);
  // One ends: its tab only.
  await hub.closeLane(4); assert.deepEqual(await lanes(), ["h1", "h2", "h3", "h5", "h6", "h7", "h8", "h9"]);
  assert.match((await hub.act({ action: "look" })).text, /^Page: mate$/m, "the Mate's own page is as it was");
  // A site that opens tab after tab in one helper's: never over three, and it works in the newest.
  for (let i = 0; i < 4; i++) { const at = await hub.act({ action: "look" }, 2); await hub.act({ action: "click", ref: refOf(at.text, "Open another") }, 2); }
  await inFront("a site opened tabs in a helper's"); const now = await hub.act({ action: "look" }, 2); assert.match(now.text, /^Page: h2-more-more-more-more$/m);
  // A new helper still finds room: another's spare tab goes, never the page one works in.
  assert.match((await hub.act({ action: "open", url: S + "h4b" }, 4)).text, /^Page: h4b$/m);
  assert.deepEqual(await lanes(), ["h1", "h2-more-more-more-more", "h3", "h4b", "h5", "h6", "h7", "h8", "h9"]);
  for (let k = 1; k <= 9; k++) await hub.closeLane(k);
  assert.deepEqual(await lanes(), []); assert.match((await hub.act({ action: "look" })).text, /^Page: mate$/m);
});
