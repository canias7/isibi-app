// THE FEEDBACK AND ONBOARDING FIXES OF 2026-12-22 (docs/tool-by-tool.md, section 19: FO1, FO3, FO9, FO11, FO13 to FO15, FO17 to
// FO19), piece by piece. Their whole paths are in feedback-ai-live.mjs (run by feedback-limits-1222.test.mjs) and the page's in
// feedback-page-1222.test.mjs. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { hideKeys } from "../container/coder-hidekeys.mjs";
import { ROLE_OPTIONS, roleTyped } from "../container/coder-plugins.mjs";
import { inputCheckFor } from "../container/coder-inputs.mjs";
import { SUBAGENT_AVAILABLE, taggedEmit } from "../container/coder-agents.mjs";
import { LOCAL_OFF_TOOLS, NO_REPO_OFF, PROMPT_TOOLS, CODER_TOOLS } from "../container/coder-agent.mjs";
import * as W from "../src/coder-plugins.mjs";
import { PRIVATE_ENV_REFUSED } from "../src/coder-envapi.mjs";

const GH = "ghp_" + "Z9".repeat(18), HF = "hf_" + "a".repeat(34), PEM = ("QUJD".repeat(16) + "\n").repeat(5);
const bucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); return {}; }, async delete(k) { m.delete(k); } }; };
const CASES = [
  ["a " + GH + "\n" + GH + ", x", "a [hidden]\n[hidden], x", 2],
  ['{"k":"' + HF + '"}', '{"k":"[hidden]"}', 1],
  [HF + "\n" + HF + "\n" + HF, "[hidden]\n[hidden]\n[hidden]", 3],
  ["Bearer " + "abc123".repeat(5), "[hidden]", 1],
  [GH.slice(0, 10) + "\u200b" + GH.slice(10), "[hidden]", 1],
  ["-----BEGIN RSA PRIVATE KEY-----\n" + PEM + "-----END RSA PRIVATE KEY-----\nafter", "[hidden]\nafter", 1],
  ["-----BEGIN PRIVATE KEY-----\n" + PEM + "(cut)", "[hidden]\n(cut)", 1],
  ["Put -----BEGIN PRIVATE KEY----- first, then the rest of the words of the guide.", null, 0],
  ["Olá 👩‍👧, sk-learn and task-list-with-a-long-name are fine", null, 0],
];

test("FO9 the key hider: every shape Coder knows, only the key itself replaced, words around it kept", () => {
  for (const [given, want, count] of CASES) assert.deepEqual(hideKeys(given), { text: want === null ? given : want, count });
  assert.deepEqual(hideKeys(undefined), { text: "", count: 0 });
});

test("FO9 the page's copy of the hider is up to date, and gives the same answers", () => {
  const r = spawnSync(process.execPath, ["make-hidekeys.mjs", "--check"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const js = readFileSync(new URL("../public/coder-hidekeys.js", import.meta.url), "utf8"), html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf("/coder-hidekeys.js") > 0 && html.indexOf("/coder-hidekeys.js") < html.indexOf('src="/coder.js"'), "loaded before the page's own code");
  assert.doesNotMatch(js, /claude|anthropic/i);
  const window = {}; vm.runInNewContext(js, { window });
  for (const [given, want, count] of CASES) { const o = window.CoderKeys.hide(given); assert.deepEqual([o.text, o.count], [want === null ? given : want, count]); }
});

test("FO9, FO14 a report: keys hidden before a text is cut, in the conversation too; an empty conversation is not called sent", async () => {
  const b = bucket(), rec = async (r) => JSON.parse(b.m.get("coder-feedback/" + r.receipt + ".json"));
  const r = await W.submitReport(b, "u1", { title: "T " + GH, area: GH, details: "d" }, { transcript: true, model: GH, ua: "x " + GH, chats: [{ id: "c1", events: [{ type: "user", text: "u".repeat(3980) + " " + GH }, { type: "done", text: "ok " + GH }] }] });
  assert.equal(r.transcript, true);
  assert.doesNotMatch(JSON.stringify(await rec(r)), /ghp_Z9/);
  for (const opts of [{ transcript: true }, { transcript: true, chats: [{ id: "c1", events: [] }] }, { transcript: true, chats: [{ id: "c1", events: [{ type: "bash", command: "ls" }, { type: "user", text: "  " }] }] }]) {
    const e = await W.submitReport(b, "u1", { title: "t", details: "d" }, opts), v = await rec(e);
    assert.deepEqual([e.transcript, e.transcriptEmpty, v.transcript, v.scope], [false, true, undefined, undefined]);
  }
  const plain = await W.submitReport(b, "u1", { title: "t", details: "d" });
  assert.equal(plain.transcriptEmpty, undefined);
  const big = await W.submitReport(b, "u1", { title: "t", details: "d" }, { transcript: true, maxBytes: 1000, events: [{ type: "user", text: "w ".repeat(2000) }] });
  assert.deepEqual([big.transcriptDropped, big.transcript, (await rec(big)).transcript], [true, false, undefined]);
});

test("FO17 a report names the app that sent it and the code the server runs", async () => {
  const env = { ASSETS: { fetch: async (r) => (new URL(r.url).pathname === "/agent/manifest.json" ? new Response('{"version":"3f2a91bc0d11"}') : new Response("", { status: 404 })) } };
  assert.equal(await W.reportVersion(env, "Mozilla/5.0 Chrome/130 GoFartherDesktop/0.1.86"), "desktop 0.1.86, code 3f2a91bc0d11");
  assert.equal(await W.reportVersion(env, "Mozilla/5.0 (iPhone) GoFartherApp/0.1.0"), "phone 0.1.0, code 3f2a91bc0d11");
  assert.equal(await W.reportVersion({}, "Mozilla/5.0"), "web");
  assert.equal(await W.reportVersion({ ASSETS: { fetch: async () => new Response("<html>") } }, ""), "web");
  const b = bucket(), post = (path) => W.handlePluginRoutes(new Request("https://x.test/api/coder/" + path, { method: "POST", headers: { "user-agent": "GoFartherDesktop/0.1.86" }, body: JSON.stringify({ title: "t", details: "d" }) }), b, "u1", path.split("/"), { env });
  const r = await (await post("feedback/write")).json();
  assert.equal(JSON.parse(b.m.get("coder-feedback/" + r.receipt + ".json")).env.version, "desktop 0.1.86, code 3f2a91bc0d11");
  // (A second, forgotten way in, under /plugins, is gone.)
  assert.equal((await post("plugins/write")).status, 405);
});

test("FO18 one link for each project; taken down by its owner only; a failing storage shares nothing", async () => {
  const b = bucket(), share = (meta, text = "x", uid = "u1") => W.shareGuide({}, b, uid, { name: "ONBOARDING.md", text }, meta);
  const here = { folder: "/w/shop/", computerId: "c1" }, a = await share(here), again = await share({ folder: "/w/shop", computerId: "c1" }, "new");
  assert.deepEqual([again.id, again.updated, a.updated, a.project], [a.id, true, undefined, "shop"]);
  assert.equal((await W.sharedGuide(b, a.id, "u2")).events[0].text, "new");
  const others = [await share({ folder: "/w/shop", computerId: "c2" }), await share({ folder: "C:\\w\\shop", computerId: "c1" }), await share({ repo: "ana/shop" }), await share(here, "x", "u2")];
  assert.equal(new Set([a.id, ...others.map((x) => x.id)]).size, 5);
  assert.deepEqual(others.map((x) => x.project), ["shop", "shop", "ana/shop", "shop"]);
  assert.equal((await share({ repo: "Ana/Shop" })).id, others[2].id);
  assert.match((await W.removeGuide(b, "u2", a.id)).error, /isn't shared/);
  assert.equal((await W.removeGuide(b, "u1", a.id)).ok, true);
  assert.equal(await W.sharedGuide(b, a.id, "u1"), null);
  assert.match((await W.removeGuide(b, "u1", a.id)).error, /isn't shared/);
  assert.notEqual((await share(here)).id, a.id);
  const bad = { ...b, get: async () => { throw new Error("down"); } }, n = b.m.size;
  assert.match((await W.shareGuide({}, bad, "u1", { text: "x" }, here)).error, /^error: .*storage/); assert.equal(b.m.size, n);
  // (A guide kept as written before the fix: its keys are hidden as it is read.)
  b.m.set("coder-shared/guide-0123456789abcdef.json", JSON.stringify({ uid: "u1", id: "guide-0123456789abcdef", guide: { name: "ONBOARDING.md", text: "k " + GH, at: 1 } }));
  assert.equal((await W.sharedGuide(b, "guide-0123456789abcdef", "u2")).events[0].text, "k [hidden]");
  assert.ok(PRIVATE_ENV_REFUSED.includes("guide_share"));
});

test("FO15 a typed role that is a chip's own; each role's connectors are its plugin's in the catalog", () => {
  for (const [t, want] of [["frontend", "Frontend"], [" Front-End ", "Frontend"], ["full stack", "Full-stack"], ["FULLSTACK", "Full-stack"], ["dev ops", "DevOps"], ["Backend", "Backend"]]) assert.equal((roleTyped(t) || {}).label, want, t);
  for (const t of ["", "  ", "--", "Data scientist", "back", undefined]) assert.equal(roleTyped(t), null, String(t));
  for (const r of ROLE_OPTIONS) { const p = W.PLUGIN_CATALOG.find((x) => x.name === r.plugin); assert.deepEqual([...r.connectors], [...(p.connectors || [])], r.plugin); }
  assert.deepEqual(ROLE_OPTIONS.map(({ connectors: _c, ...r }) => r), W.ROLES.map((r) => ({ ...r })));
});

test("FO1, FO3, FO11, FO13 which chats have the two tools, and what they take", () => {
  assert.ok(!LOCAL_OFF_TOOLS.includes("share_onboarding_guide") && NO_REPO_OFF.includes("share_onboarding_guide"));
  assert.ok(PROMPT_TOOLS.includes("show_onboarding_role_picker"));
  assert.ok(!SUBAGENT_AVAILABLE.includes("show_onboarding_role_picker") && SUBAGENT_AVAILABLE.includes("share_onboarding_guide"));
  for (const n of ["share_onboarding_guide", "show_onboarding_role_picker"]) {
    assert.equal(CODER_TOOLS.find((t) => t.function.name === n).function.parameters.additionalProperties, false);
    assert.equal(inputCheckFor(n)({ role: "x" }).error, "error: InputValidationError: " + n + " failed due to the following issue:\nAn unexpected parameter `role` was provided");
    assert.deepEqual(inputCheckFor(n)({}), { args: {} });
  }
  const got = []; taggedEmit((e) => got.push(e), "h1-", "writer")({ type: "guide_shared", id: "c1", url: "u" });
  assert.deepEqual(got, [{ type: "guide_shared", id: "h1-c1", url: "u" }]);
});
