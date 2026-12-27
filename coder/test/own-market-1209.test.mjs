// CODER'S OWN PLUGIN MARKETPLACE (owner, 2026-12-09): no code addresses the old default marketplace; the Worker serves
// ours at /plugins/marketplace.json and the Plugins page adds it from the page's own origin.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveMarketplace, MARKETPLACE_PATH, MARKETPLACE_NAME, MARKETPLACE } from "../src/gofarther-marketplace.mjs";
import { handlePluginRoutes } from "../src/coder-plugins.mjs";
import { parseSource } from "../src/coder-marketplace.mjs";
import * as I from "../container/local-plugin-install.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OLD = ["anthropics", "claude-plugins-official"].join("/");

function codeFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "test" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...codeFiles(p));
    else if (/\.(m?js|css|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

test("OM1 no page, Worker, runner or desktop code names the old default marketplace's address", () => {
  const hits = codeFiles(ROOT).filter((f) => fs.readFileSync(f, "utf8").includes(OLD));
  assert.deepEqual(hits.map((f) => path.relative(ROOT, f)), []);
});

test("OM2 our marketplace: named gofarther, owned by Go Farther, a real plugin list", () => {
  assert.equal(MARKETPLACE.name, MARKETPLACE_NAME);
  assert.equal(MARKETPLACE.owner.name, "Go Farther");
  assert.ok(Array.isArray(MARKETPLACE.plugins) && MARKETPLACE.plugins.length > 0);
  // (No relative sources: a marketplace added by URL can't use one.)
  assert.ok(MARKETPLACE.plugins.every((p) => p.name && typeof p.source === "object"));
  assert.equal(I.marketplaceNameError(MARKETPLACE_NAME, { source: "url", url: "https://gofarther.dev" + MARKETPLACE_PATH }), null);
});

/** Taken out on 2026-12-27: the licence doesn't allow it or none was found, it only makes sense in another app, Coder can't
 *  run it, or it was in the list twice. One may come back only after its licence has been read again. */
const TAKEN_OUT = ("agent-sdk-dev azure-sql-developer browser-use champion-kit circleback claude-code-setup claude-md-management claude-security clay "
  + "cwc-makers dash0 discord fakechat figma imessage langfuse-observability learn-with-coursera legalzoom logrocket mcp-tunnels mergify pigment "
  + "plugin-dev prisma project-artifact rc receipts remember semgrep sentry-cli servicenow-sdk session-report snowflake-cortex-code sonarqube "
  + "sonatype-guide telegram theme-examples unity vanguard-advisor-tools xcode zocks-advisor zyte-web-data").split(" ");

test("OM2b every plugin has our own short line and its maker's name; none names another assistant or claims a partnership", () => {
  const ps = MARKETPLACE.plugins, names = ps.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, "a plugin is in the list twice");
  assert.equal(TAKEN_OUT.length, 42);
  assert.deepEqual(names.filter((n) => TAKEN_OUT.includes(n)), []);
  for (const p of ps) {
    assert.ok(p.description && p.description.length <= 110, p.name + ": a short line");
    assert.ok(p.author && p.author.name, p.name + ": its maker's name");
    const shown = [p.displayName || p.name, p.description].join(" ");
    assert.doesNotMatch(shown, /claude|cowork/i, p.name);
    assert.doesNotMatch(shown, /partner|official|certified|endorsed|in collaboration/i, p.name);
    assert.match(String(p.source.sha), /^[0-9a-f]{40}$/, p.name + ": locked to one exact version");
    assert.notEqual(p.source.source, "command", p.name + ": Coder can't add one that starts with a command");
  }
});

test("OM3 the Worker serves it as JSON at /plugins/marketplace.json", async () => {
  const r = serveMarketplace(new Request("https://test.gofarther.dev" + MARKETPLACE_PATH));
  assert.match(r.headers.get("content-type"), /application\/json/);
  const j = await r.json();
  assert.equal(j.name, "gofarther");
  const w = fs.readFileSync(path.join(ROOT, "worker.js"), "utf8");
  assert.match(w, /url\.pathname === MARKETPLACE_PATH/);
});

test("OM4 the address is one Coder adds by URL, on the Worker and on a computer", () => {
  assert.deepEqual(parseSource("https://gofarther.dev/plugins/marketplace.json"), { kind: "url", url: "https://gofarther.dev/plugins/marketplace.json" });
  assert.equal(I.parseMarketplaceSource("https://jessica.gofarther.dev/plugins/marketplace.json").source, "url");
});

test("OM5 our list is in From GitHub's Discover without being added, and others' marketplaces are kept", async () => {
  const kept = [{ name: "acme", source: { kind: "github", repo: "acme/tools", ref: "" }, plugins: [] }], m = new Map([["coder/u1/marketplaces.json", JSON.stringify(kept)]]);
  const b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, list: async () => ({ objects: [] }) };
  const r = await (await handlePluginRoutes(new Request("https://gofarther.dev/api/coder/plugins/from-github"), b, "u1", ["plugins", "from-github"], { fetchFn: async () => { throw new Error("nothing is fetched"); } })).json();
  assert.equal(r.list.length, MARKETPLACE.plugins.length); assert.deepEqual(r.installed, []); assert.deepEqual(JSON.parse(m.get("coder/u1/marketplaces.json")), kept);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "public/from-github.js"), "utf8"), /claude-plugins-official/);
});

// (OM6, the old panel's Marketplaces tab, went with it, 2026-12-27: from-github-page-1227.test.mjs FGP1 and FGP6.)
