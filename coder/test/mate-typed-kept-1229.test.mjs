// WHAT IS TYPED INTO A PAGE IS NOT LEFT IN THE BROWSER'S FILES (2026-12-29): Mate's browser with its window, as in the cloud: a card, its
// code and words typed into a real page, then no file of the browser's holds them, while it runs and once it is stopped.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasBrowser, makeBrowserHub, noTabRecord } from "../container/gloopy-browser.mjs";

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.isFile() ? [join(d, e.name)] : []));
const holds = (d, word) => files(d).filter((f) => { let b; try { b = readFileSync(f); } catch { return false; } return b.includes(word) || b.includes(Buffer.from(word, "utf16le")); });

test("what an older version left in the browser's record of its tabs is taken away, and no new one can be made there", async () => {
  const d = mkdtempSync(join(tmpdir(), "mate-tabs-"));
  try {
    mkdirSync(join(d, "Default", "Sessions"), { recursive: true }); writeFileSync(join(d, "Default", "Sessions", "Tabs_1"), "4242424242424242"); writeFileSync(join(d, "Default", "Cookies"), "kept");
    await noTabRecord(d); await noTabRecord(d);
    assert.deepEqual(holds(d, "4242424242424242"), []); assert.equal(holds(d, "kept").length, 1); assert.throws(() => mkdirSync(join(d, "Default", "Sessions", "x"), { recursive: true }));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("a card, its code and words typed in the browser's window are in none of its files", { timeout: 100_000 }, async (t) => {
  if (!hasBrowser() || process.platform !== "linux" || !existsSync("/usr/bin/Xvfb")) return t.skip("needs Chromium and a virtual screen");
  const D = ":" + (60 + (process.pid % 900)), x = spawn("/usr/bin/Xvfb", [D, "-screen", "0", "1280x900x24", "-nolisten", "tcp"], { stdio: "ignore" });
  const site = http.createServer((q, s) => { q.resume(); s.setHeader("content-type", "text/html"); s.end('<title>Pay</title><form><label>Card number <input name="cardnumber" autocomplete="cc-number"></label><label>Security code <input name="cvc" autocomplete="cc-csc"></label><label>Your word <input name="word"></label><button>Pay</button></form>'); });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
  const top = mkdtempSync(join(tmpdir(), "mate-typed-")), hub = makeBrowserHub({ dir: join(top, "browser") }).setScreen({ ensure: async () => {}, env: { DISPLAY: D, GLOOPY_HEADED: "1" } }), host = "localhost:" + site.address().port;
  try {
    for (let i = 0; i < 100 && !existsSync("/tmp/.X11-unix/X" + D.slice(1)); i++) await new Promise((ok) => setTimeout(ok, 50));
    const text = (await hub.act({ action: "open", url: "http://" + host + "/" })).text, ref = (name) => (new RegExp(name + '[^\\n]*\\[ref=([a-z0-9]+)\\]').exec(text) || [])[1];
    await hub.fillCard({ site: host, card: { number: "4242424242424242", month: 12, year: 2031, cvc: "8317" }, numberRef: ref("Card number"), cvcRef: ref("Security code") });
    await hub.act({ action: "type", ref: ref("Your word"), text: "typed-word-77" });
    await new Promise((ok) => setTimeout(ok, 4000)); // (its record of the tabs is written a moment after a change)
    for (const when of ["running", "stopped"]) {
      if (when === "stopped") await hub.quit();
      for (const w of ["4242424242424242", "typed-word-77"]) assert.deepEqual(holds(join(top, "browser", "profile"), w), [], w + ", " + when);
    }
    assert.match((await hub.act({ action: "open", url: "http://" + host + "/" })).text, /Card number/, "and it starts again as before");
  } finally { await hub.quit(); x.kill(); site.closeAllConnections(); site.close(); rmSync(top, { recursive: true, force: true }); }
});
