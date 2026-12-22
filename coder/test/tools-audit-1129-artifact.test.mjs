// TOOLS AUDIT 2026-11-29, ARTIFACT, against Claude Code's artifacts doc (code.claude.com/docs/en/artifacts.md): the page's
// Content Security Policy (scripts from cdnjs, unpkg, the Tailwind and jQuery CDNs and jsDelivr's /npm/; no external
// images; styles and fonts only from Google Fonts; fetch only to the page's own origin and Google Fonts), the tool's host
// list, and the downloads capability ("Claude declares the downloads capability as part of publishing"). No model is called.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const PG = await import("../src/gloopy-pages.mjs");
const ART = await import("../src/coder-artifacts.mjs");
const R = await import("../container/coder-resources.mjs");

const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); } }; };
const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
const dir = (csp, name) => (csp.split("; ").find((d) => d.startsWith(name + " ")) || "").split(" ").slice(1);

test("AR-1 the artifacts' CSP matches the doc", () => {
  const c = PG.ARTIFACT_CSP;
  assert.deepEqual(dir(c, "script-src"), ["'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://unpkg.com", "https://cdn.tailwindcss.com", "https://code.jquery.com", "https://cdn.plot.ly", "https://cdn.jsdelivr.net/npm/"]);
  assert.deepEqual(dir(c, "style-src"), ["'unsafe-inline'", "https://fonts.googleapis.com"]);
  assert.deepEqual(dir(c, "font-src"), ["https://fonts.gstatic.com", "data:"]);
  assert.ok(!dir(c, "img-src").some((x) => x.startsWith("http")), "no external images");
  assert.ok(!dir(c, "media-src").some((x) => x.startsWith("http")));
  assert.deepEqual(dir(c, "connect-src"), ["'self'", "https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
  assert.match(c, /default-src 'none'/);
  assert.doesNotMatch(c, /allow-downloads|allow-same-origin|allow-forms/);
  // Gloopy's pages keep their own rules.
  assert.match(PG.PAGE_CSP, /connect-src 'none'/);
});

test("AR-2 a served artifact gets ARTIFACT_CSP (db adds Coder's server); the description lists the doc's hosts", async () => {
  const b = memBucket(), meta = { kind: "coder" };
  const plain = await ART.artifactNow(KEY, b, "u1", meta, { html: "<p>a</p>", title: "A" }, { chat: "c1" });
  assert.equal((await PG.withCapabilities(KEY, b, "u1", plain.id, "<p>a</p>")).csp, PG.ARTIFACT_CSP);
  const d = await ART.artifactNow(KEY, b, "u1", meta, { html: "<p>a</p>", title: "B", capabilities: { db: {} } }, { chat: "c1" });
  assert.deepEqual(dir((await PG.withCapabilities(KEY, b, "u1", d.id, "<p>a</p>")).csp, "connect-src"), ["'self'", "https://gofarther.dev", "https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
  for (const h of ["cdnjs.cloudflare.com", "cdn.jsdelivr.net/npm/", "unpkg.com", "cdn.tailwindcss.com", "code.jquery.com"]) assert.ok(R.ARTIFACT_DESCRIPTION.includes(h), h);
});

test("AR-3 downloads: declared and checked, the page gets window.claude.download, the viewer gets a Save button", async () => {
  assert.deepEqual([...R.ARTIFACT_CAPABILITY_NAMES], ["db", "downloads", "user", "state", "artifact", "sample", "assets", "mcp", "device"]);
  assert.match(R.ARTIFACT_DESCRIPTION, /window\.claude\.download\(filename, data, mimeType\)/);
  assert.equal(R.artifactInputProblem({ action: "publish", file_path: "a.html", capabilities: { downloads: {} } }), "");
  assert.match(R.artifactInputProblem({ action: "publish", file_path: "a.html", capabilities: { downloads: 1 } }), /downloads capability takes an empty config/);
  const b = memBucket(), meta = { kind: "coder" };
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { html: "<p>a</p>", title: "A", capabilities: { downloads: { x: 1 } } })).error, /downloads capability takes an empty config/);
  const a = await ART.artifactNow(KEY, b, "u1", meta, { html: "<html><head></head><body>t</body></html>", title: "Table", capabilities: { downloads: {} } }, { chat: "c1" });
  assert.equal(a.ok, true);
  assert.deepEqual(a.capabilities, { downloads: {} });
  const s = await PG.withCapabilities(KEY, b, "u1", a.id, "<html><head></head><body>t</body></html>");
  assert.ok(s.html.includes(PG.DOWNLOAD_SCRIPT));
  assert.equal(s.csp, PG.ARTIFACT_CSP, "downloads needs no network");
  // The open answer tells the viewer the page may offer files.
  const r = await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: a.id }) }), KEY, b, "u1");
  assert.equal((await r.json()).page.downloads, true);
  const p2 = await ART.artifactNow(KEY, b, "u1", meta, { html: "<p>n</p>", title: "None" }, { chat: "c1" });
  assert.equal((await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: p2.id }) }), KEY, b, "u1")).json()).page.downloads, undefined);
  // The script hands a Blob to the parent frame; the viewer only takes it from that frame and only when declared.
  let posted = null;
  const win = { parent: { postMessage: (m) => { posted = m; } } };
  new Function("window", "Blob", PG.DOWNLOAD_SCRIPT.replace(/^<script>|<\/script>$/g, ""))(win, Blob);
  const out = await win.claude.download("t.csv", "a,b\n1,2", "text/csv");
  assert.deepEqual(out, { offered: true, name: "t.csv" });
  assert.equal(posted.claudeDownload.name, "t.csv");
  assert.equal(await posted.claudeDownload.data.text(), "a,b\n1,2");
  const top = {}; top.parent = top;
  new Function("window", "Blob", PG.DOWNLOAD_SCRIPT.replace(/^<script>|<\/script>$/g, ""))(top, Blob);
  await assert.rejects(top.claude.download("x", "y"), /Open this page from gofarther\.dev/);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /e\.source !== f\.contentWindow/);
  assert.match(js, /if \(r\.data\.page\.downloads\)/);
  assert.match(js, /'Save ' \+ name/);
});
