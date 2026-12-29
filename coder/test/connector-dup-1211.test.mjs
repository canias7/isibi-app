// ONE CONNECTOR, TWO PLACES (2026-12-11). Claude Code's MCP docs: "A server you've added in Claude Code takes precedence over
// a claude.ai connector that points at the same URL. When this happens, /mcp lists the connector as hidden and shows how to
// remove the duplicate if you'd rather use the connector." Coder: a connector on this computer wins over a web connector at
// the same URL; the Connectors page shows the web one as hidden, with a way to switch.
//  CD1 the URL rule: scheme/host case, default port and a trailing slash ignored; another path, query or port differs
//  CD2 which wins: the web one at the same URL is hidden; ours (GitHub) never is
//  CD3 the runner sends this computer's web servers that are on, and /mcp lists the web one as hidden
//  CD4 the Worker leaves the hidden one out of the chat's tools and names it
//  CD5 the page: its label, the switch, and the same URL rule as the runner's
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { urlKey, sameEndpoint, hiddenByLocal } from "../container/mcp-endpoint.mjs";
import * as L from "../container/local-mcp.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("CD1 the URL rule", () => {
  assert.ok(sameEndpoint("HTTPS://Mcp.Notion.COM/mcp", "https://mcp.notion.com/mcp"));
  assert.ok(sameEndpoint("https://mcp.notion.com:443/mcp/", "https://mcp.notion.com/mcp"));
  assert.ok(sameEndpoint("http://a.dev:80/x", "http://a.dev/x"));
  assert.ok(!sameEndpoint("https://a.dev/mcp", "https://a.dev/sse"));
  assert.ok(!sameEndpoint("https://a.dev/mcp?x=1", "https://a.dev/mcp"));
  assert.ok(!sameEndpoint("https://a.dev:8443/mcp", "https://a.dev/mcp"));
  assert.ok(!sameEndpoint("https://a.dev/MCP", "https://a.dev/mcp"));
  assert.ok(!sameEndpoint("", ""));
  assert.equal(urlKey("not a url"), "");
  assert.equal(L.endpointOf({ type: "http", url: "https://A.dev:443/mcp/" }), "url:https://a.dev/mcp");
});

test("CD2 which wins", () => {
  const web = [{ id: "n", name: "Notion", url: "https://mcp.notion.com/mcp" }, { id: "s", name: "Sentry", url: "https://mcp.sentry.dev/mcp" }, { id: "github", name: "GitHub", url: "https://api.githubcopilot.com/mcp/" }];
  assert.deepEqual(hiddenByLocal(web, ["https://MCP.notion.com/mcp/"]).map((c) => c.id), ["n"]);
  assert.deepEqual(hiddenByLocal(web, ["https://api.githubcopilot.com/mcp"]), []);
  assert.deepEqual(hiddenByLocal(web, []), []);
});

test("CD3 the runner sends this computer's web servers that are on, and lists the web one as hidden", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cd1211-")));
  const home = join(top, "home"), folder = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(folder);
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { notion: { type: "http", url: "https://mcp.notion.com/mcp" }, tool: { command: "node", args: ["x.js"] } } }));
  const asked = [];
  const account = { async list(o) { asked.push(o); return { connectors: [], connectorsHidden: [{ name: "Notion", url: "https://mcp.notion.com/mcp" }] }; } };
  // (The one on this computer works: only then is the web one left out, 2026-12-29; connector-jobs-1229.test.mjs CJ9 has one that doesn't.)
  const fetchFn = async (_u, init = {}) => { if (init.method !== "POST") return new Response("", { status: 405 }); const m = JSON.parse(init.body); return m.id === undefined ? new Response(null, { status: 202 }) : new Response(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" } } } : m.method === "tools/list" ? { result: { tools: [] } } : { error: { code: -32601, message: "no" } }) }), { headers: { "content-type": "application/json" } }); };
  const spawn = () => { throw new Error("no spawn"); };
  const mcp = L.makeLocalMcp({ home, folder, choicesFile: join(top, "c.json"), fetchFn, spawn, account, trusted: true });
  try {
    await mcp.sync();
    assert.deepEqual(asked[0], { hideUrls: ["https://mcp.notion.com/mcp"] });
    const h = mcp.status().find((x) => x.scope === "account" && x.name === "Notion");
    assert.equal(h.status, "hidden");
    assert.match(h.why, /Hidden: using the one on this computer/);
  } finally { await mcp.close?.(); rmSync(top, { recursive: true, force: true }); }
});

test("CD4 the Worker leaves the hidden one out and names it", () => {
  const src = readFileSync(join(here, "../src/coder-local.mjs"), "utf8");
  assert.match(src, /hiddenByLocal\(await readConnectors\(bucket, uid, sideOfChat\(meta\)\)/);
  assert.match(src, /connectorsHidden:/);
  assert.match(src, /connectorsOff: \[\.\.\.\(Array\.isArray\(m\.connectorsOff\)/);
});

test("CD5 the page: label, switch, same URL rule", () => {
  const src = readFileSync(join(here, "../public/coder.js"), "utf8");
  const list = readFileSync(join(here, "../public/coder-connectors.js"), "utf8");
  assert.match(list, /Hidden: using the one on this computer/);
  assert.match(list, /data-cx="l-unhide"/);
  assert.match(list, /action: 'disable', server:/);
  const body = /function cxUrlKey\(url\) \{[\s\S]*?\n  \}\n/.exec(src)[0];
  const cxUrlKey = new Function(body + "; return cxUrlKey;")();
  for (const u of ["HTTPS://Mcp.Notion.COM:443/mcp/", "http://a.dev:8080/x?y=1", "https://u:p@a.dev/", "nope", "ftp://a.dev/x"]) assert.equal(cxUrlKey(u), urlKey(u), u);
});

test("CD6 an add answers once saved, without waiting for a slow connection (live: \"Adding…\" then \"no answer\")", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cd1211b-")));
  const home = join(top, "home"), folder = join(top, "chat");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(folder);
  const fetchFn = () => new Promise((_, no) => setTimeout(() => no(new Error("slow server")), 1500));
  const mcp = L.makeLocalMcp({ home, folder, choicesFile: join(top, "c.json"), fetchFn, addWaitMs: 200 });
  try {
    const t = Date.now();
    const r = await mcp.act({ action: "add", name: "deepwiki-local", kind: "web", url: "https://mcp.deepwiki.com/mcp/", scope: "local", keys: {} });
    assert.ok(Date.now() - t < 5000);
    assert.equal(r.ok, true); assert.equal(r.stillConnecting, true);
    const s = mcp.status().find((x) => x.name === "deepwiki-local");
    assert.equal(s.status, "connecting"); assert.equal(s.kind, "web");
    // The page's rule hides the web connector at https://mcp.deepwiki.com/mcp for this one, connecting or failed.
    assert.ok(sameEndpoint(s.shown, "https://mcp.deepwiki.com/mcp"));
    assert.ok(L.ADD_WAIT_MS < 60_000);
  } finally { await new Promise((ok) => setTimeout(ok, 8000)); await mcp.close?.(); rmSync(top, { recursive: true, force: true }); }
  assert.match(readFileSync(join(here, "../public/coder-connectors.js"), "utf8"), /draw\(\); settle\(\); \}\);/);
});

test("CD7 a runner just started answers the Connectors page in time (live: \"no answer\" right after the app starts)", async () => {
  const R = await import("../container/coder-local.mjs");
  assert.ok(R.MCP_PAGE_MS / 2 + L.ADD_WAIT_MS < 60_000, "an add, after the account's plugins, inside the app's 60 s");
  assert.ok(R.MCP_PAGE_MS / 2 + R.MCP_PAGE_MS < 60_000, "the list inside the app's 60 s");
  const t = Date.now();
  assert.equal(await R.withinMs(new Promise(() => {}), 100), undefined);
  assert.ok(Date.now() - t < 1000);
  assert.equal(await R.withinMs(Promise.resolve(7), 100), 7);
  assert.equal(await R.withinMs(Promise.reject(new Error("x")), 100), undefined);
  const src = readFileSync(join(here, "../container/coder-local.mjs"), "utf8");
  assert.match(src, /await withinMs\(readSynced\(\), MCP_PAGE_MS \/ 2\);/);
  assert.match(src, /const all = await withinMs\(mcp\.sync\(\), MCP_PAGE_MS\);/);
  // The page starts the chat's runner when it is not running, then asks again.
  const page = readFileSync(join(here, "../public/coder.js"), "utf8");
  assert.match(page, /async function mcpAsk[\s\S]{0,300}notRunning\) \{ try \{ await localRunner\(p\); r = await ask\(\);/);
});
