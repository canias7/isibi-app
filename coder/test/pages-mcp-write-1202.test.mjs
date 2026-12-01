// A page calling a connector tool that isn't read-only, without write: true, is refused at publish with the fix named
// (live test 12, 2026-12-01: DeepWiki's read_wiki_structure). The guidance no longer says viewers are asked to allow it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { artifactNow, mcpToolsProblem } from "../src/coder-artifacts.mjs";
import { listKey } from "../src/coder-mcp.mjs";
import { readFileSync } from "node:fs";

const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const env = (b) => ({ CODER_ON: "on", CODER_BUCKET: b, CODER_TOKEN_KEY: "k".repeat(40), APP_ORIGIN: "https://gofarther.dev" });
const page = (js = "") => "<!doctype html><html><head><title>Wiki</title></head><body>hi<script>" + js + "</script></body></html>";
async function withDeepWiki() { const b = memBucket(); await b.put(listKey("u1"), JSON.stringify([{ id: "c1", name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", tools: [{ name: "read_wiki_structure", readOnly: false }, { name: "ask_question", readOnly: true }] }])); return b; }
const caps = (tools, write) => ({ mcp: { servers: [{ server: "DeepWiki", tools, ...(write === undefined ? {} : { write }) }] } });

test("MW1 a declared tool that isn't read-only without write: true is refused, naming the fix; nothing is published", async () => {
  const b = await withDeepWiki();
  const r = await artifactNow(env(b), b, "u1", {}, { html: page(), title: "Wiki", capabilities: caps(["read_wiki_structure"]) }, { chat: "c" });
  assert.ok(r.error, JSON.stringify(r));
  assert.match(r.error, /DeepWiki\/read_wiki_structure/);
  assert.match(r.error, /capabilities\.mcp\.servers\[\]\.write = true/);
  assert.match(r.error, /Viewers are not asked/);
  assert.match(r.error, /Nothing was published/);
});

test("MW2 with write: true, or read-only tools only, it publishes", async () => {
  const b = await withDeepWiki();
  const ok = await artifactNow(env(b), b, "u1", {}, { html: page(), title: "Wiki", capabilities: caps(["read_wiki_structure"], true) }, { chat: "c" });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(await mcpToolsProblem(b, "u1", caps(["ask_question"])), { warnings: [] });
});

test("MW3 a tool the page's code calls is checked too; an unconnected connector is not judged", async () => {
  const b = await withDeepWiki();
  const r = await mcpToolsProblem(b, "u1", caps(["ask_question"]), page("claude.use('mcp').then(m=>m.callTool('deepwiki', \"read_wiki_structure\", {}))"));
  assert.match(r.error, /read_wiki_structure/);
  assert.deepEqual(await mcpToolsProblem(b, "u1", { mcp: { servers: [{ server: "Notion", tools: ["x"] }] } }, page("callTool('Notion','x')")), { warnings: [] });
});

test("MW4 the guidance no longer says a tool that isn't read-only gets an ask", () => {
  const skills = readFileSync(new URL("../container/coder-page-skills.mjs", import.meta.url), "utf8");
  const res = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.match(skills, /without it every call fails \(no one is asked\)/);
  assert.match(res, /never unlocks a tool that isn't read-only/);
});
