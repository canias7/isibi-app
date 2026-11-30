// Live check 2026-12-01: the Pages cards' previews and the Open in chat window were blank because a page's own link
// (/page/<link>) refused every frame. It may now sit in a frame on gofarther.dev itself, never on another site;
// the app's own page still refuses every frame.
import test from "node:test";
import assert from "node:assert/strict";
import { servePageWrapper, withPageHeaders } from "../src/coder-page.mjs";
test("PF1 a page's own link may be framed by gofarther.dev only; the app page by nobody", () => {
  const w = servePageWrapper();
  assert.match(w.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  assert.equal(w.headers.get("x-frame-options"), "SAMEORIGIN");
  const a = withPageHeaders(new Response("x"));
  assert.match(a.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(a.headers.get("x-frame-options"), "DENY");
});
import { readFileSync } from "node:fs";
test("PF2 inside the app the page's own bar is hidden; in its own tab it stays", () => {
  const js = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.match(js, /window\.self !== window\.top/);
  assert.match(js, /querySelector\('\.pv-bar'\)[^;]*;\s*if \(bar\) bar\.style\.display = 'none'/);
});
