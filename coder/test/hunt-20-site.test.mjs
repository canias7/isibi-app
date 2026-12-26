// THE SITE'S OPEN PAGES (2026-12-26): an address with a slash at its end, and the first page and the guide with the phone's text made large.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import worker from "../worker.js";
import { chromium, skip as noPw, misfits } from "./phone-site.mjs";

const PUB = new URL("../public/", import.meta.url).pathname, TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
const ASSETS = { async fetch(q) { const at = new URL(q.url).pathname, f = path.join(PUB, at === "/" ? "index.html" : at === "/docs" ? "docs.html" : at); return existsSync(f) && statSync(f).isFile() ? new Response(readFileSync(f), { headers: { "content-type": TYPE[path.extname(f)] || "application/octet-stream" } }) : new Response("", { status: 404 }); } };
const ask = (at, method = "GET") => worker.fetch(new Request("https://gofarther.dev" + at, { method }), { CODER_ON: "on", APP_ORIGIN: "https://gofarther.dev", ASSETS }, { waitUntil() {} });

test("H20-11 a slash at the end of the open pages' addresses leads to the page, not to the first page; other addresses are as they were", async () => {
  for (const at of ["/privacy", "/terms", "/docs", "/download"]) for (const m of ["GET", "HEAD"]) {
    const r = await ask(at + "/?a=1", m); assert.deepEqual([r.status, r.headers.get("location")], [301, at + "?a=1"], m + at); assert.equal((await ask(at, m)).status, 200);
  }
  assert.equal((await ask("/privacy//example.com")).headers.get("location"), null); assert.equal((await ask("/settings/")).status, 200); assert.equal((await ask("/")).status, 200); assert.equal((await ask("/privacy", "POST")).status, 405);
});
test("H20-12 with the phone's text larger, the first page and the guide do not go past the screen's sides", { ...noPw, timeout: 60000 }, async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    for (const [at, w, k] of [["/", 320, 1.3], ["/", 412, 2], ["/docs", 360, 2], ["/", 320, 1], ["/docs", 320, 1]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 700 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
      await ctx.route("**/*", async (r) => { const u = new URL(r.request().url()); if (u.host !== "gofarther.dev") return r.abort(); const x = await ask(u.pathname + u.search); return r.fulfill({ status: x.status, headers: Object.fromEntries(x.headers), body: Buffer.from(await x.arrayBuffer()) }); });
      const p = await ctx.newPage(); await p.goto("https://gofarther.dev" + at); await p.waitForTimeout(300);
      await p.evaluate((n) => { const l = [...document.body.querySelectorAll("*")].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, s] of l) e.style.setProperty("font-size", s * n + "px", "important"); }, k);
      const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []], at + " at " + w + ", " + k + " times"); await ctx.close();
    }
  } finally { await b.close(); }
});
