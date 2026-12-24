// EVERY TOOL'S CHOICE ON MATE'S PERMISSIONS PAGE (2026-12-24): Always allow runs it, Ask shows a card before anything runs, Never
// refuses it; the card's answer (coder-routes.mjs) and the page itself (public/gloopys.js). No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, SCREEN_TOOL, NEW_GLOOPY_TOOL } from "../container/gloopy-agent.mjs";
import { TOOL_PERMISSIONS, PERMISSIONS, ALL_KEYS, PERMISSION_KEYS, cleanPermissions, permissionLines, toolPermission } from "../container/gloopy-permissions.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function turn(steps, extra = {}) {
  const events = [], cmds = []; let i = 0;
  const out = await runCoder({ send: async () => steps[Math.min(i++, steps.length - 1)], exec: async (x) => { cmds.push(x.command); return { code: 0, output: "ran" }; }, emit: (e) => events.push(e) },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
  return { out, events, cmds, reply: (id) => (out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content };
}
const LS = say("", [call("bash", { command: "ls -la" }, "b1"), call("bash", { command: "date" }, "b2")]);

test("MP1 every tool that does something is on the list, once: by its own choice or by one of the kinds of step", () => {
  const byKind = ["sign_in", "pay", "schedule", "webhook"], free = ["ask_user", "todo", "handoff", "stop_job"];
  const names = [...GLOOPY_TOOLS, SCREEN_TOOL, NEW_GLOOPY_TOOL].map((t) => t.function.name);
  assert.deepEqual(names.filter((n) => !toolPermission(n) && !byKind.includes(n) && !free.includes(n)), []);
  const covered = TOOL_PERMISSIONS.flatMap((t) => t.tools); assert.equal(new Set(covered).size, covered.length);
  assert.deepEqual(ALL_KEYS, [...PERMISSIONS, ...TOOL_PERMISSIONS].map((x) => x.key)); assert.equal(PERMISSION_KEYS.some((k) => k.startsWith("t_")), false, "the check's own kinds stay as they were");
  assert.equal(cleanPermissions({ t_bash: "deny", t_read: "x" }).t_bash, "deny"); assert.equal(cleanPermissions({ t_read: "x" }).t_read, "allow");
  assert.match(permissionLines({ t_bash: "deny" }), /The tool bash, monitor \(Commands\): never/); assert.doesNotMatch(permissionLines({}), /The tool/);
});
test("MP2 Always allow runs it; Never refuses it and nothing runs", async () => {
  assert.equal((await turn([LS, say("ok")])).cmds.length, 2);
  const t = await turn([LS, say("ok")], { permissions: { t_bash: "deny" } });
  assert.deepEqual(t.cmds, []); assert.match(t.reply("b1"), /^not done: the owner's Permissions page never allows this tool \(Commands\)/); assert.equal(t.out.approvalRequest, undefined);
});
test("MP3 Ask: a card before anything runs and the turn ends; the OK is for that very command, once; a No is not asked again", async () => {
  const permissions = { t_bash: "ask" }, t = await turn([LS, say("never")], { permissions });
  assert.deepEqual(t.cmds, [], "nothing ran, not even ahead of its turn"); const a = t.out.approvalRequest, card = t.events.find((e) => e.type === "approval");
  assert.equal(a.kind, "tool"); assert.equal(a.tool.key, "t_bash"); assert.equal(card.step, "Run a command: ls -la"); assert.equal(t.reply("b2"), "not run: you asked the owner first");
  const again = await turn([say("", [call("bash", { command: "ls -la" }, "b3")]), say("", [call("bash", { command: "ls -la /" }, "b4")]), say("ok")], { permissions, granted: [a.tool.grant] });
  assert.equal(again.cmds.length, 1); assert.equal(again.out.approvalRequest.step, "Run a command: ls -la /");
  const no = await turn([say("", [call("bash", { command: "ls -la" }, "b5")]), say("ok")], { permissions, denied: [card.step] });
  assert.deepEqual(no.cmds, []); assert.match(no.reply("b5"), /the owner said no to this just now/); assert.equal(no.out.approvalRequest, undefined);
});
test("MP4 a tool asked for by the job (files): its OK holds until the job ends; a helper can't ask", async () => {
  const read = (id, path) => say("", [call("glob", { pattern: path }, id)]), permissions = { t_read: "ask" };
  const a = (await turn([read("g1", "*.md"), say("x")], { permissions })).out.approvalRequest; assert.equal(a.tool.grant, "tool:t_read");
  const t = await turn([read("g2", "*.md"), read("g3", "*.txt"), say("ok")], { permissions, granted: [a.tool.grant] }); assert.equal(t.out.approvalRequest, undefined); assert.doesNotMatch(t.reply("g3"), /waiting|not done/);
  const h = await turn([read("g4", "*.md"), say("ok")], { permissions, asHelper: true }); assert.match(h.reply("g4"), /a helper can't ask/); assert.equal(h.out.approvalRequest, undefined);
});
test("MP5 the server: the list with its tools, a choice kept, an unknown one refused; the card's Allow carries its OK to the next run, Always allow sets the tool, Deny does neither", async () => {
  const m = new Map(), etag = (v) => String(v.length);
  const bucket = { m, get: async (k) => (m.has(k) ? { etag: etag(m.get(k)), json: async () => JSON.parse(m.get(k)), text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); return { etag: etag(String(v)) }; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }), head: async (k) => (m.has(k) ? { etag: etag(m.get(k)) } : null) };
  const env = ENV(bucket), asked = [];
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async (r) => { asked.push(new URL(r.url).pathname); return Response.json({ ok: true }); } }) };
  const go = async (path, body) => { const r = await handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps); return { status: r.status, d: await r.json() }; };
  await go("gloopy"); const P = "projects/gloopy-main/";
  let r = await go(P + "permissions"); assert.deepEqual(r.d.tools.map((t) => t.key), TOOL_PERMISSIONS.map((t) => t.key)); assert.deepEqual(Object.keys(r.d.tools[0]), ["key", "label", "hint"]);
  r = await go(P + "permissions", { set: { t_bash: "ask" } }); assert.equal(r.d.permissions.t_bash, "ask"); assert.equal((await go(P + "permissions", { set: { t_nope: "ask" } })).status, 400);
  const key = "coder/u1/gloopy-main/meta.json", wait = () => m.set(key, JSON.stringify({ ...JSON.parse(m.get(key)), status: "idle", waiting: "approval", pending: { kind: "approval", id: "ap1", step: "Run a command: ls", site: "", tool: { key: "t_bash", grant: "tool:t_bash:" + "a".repeat(32) } } }));
  const n = asked.length; wait(); r = await go(P + "approve", { id: "ap1", decision: "deny" }); assert.equal(r.d.project.grant, ""); assert.deepEqual(r.d.project.denied, ["Run a command: ls"]);
  wait(); r = await go(P + "approve", { id: "ap1", decision: "once" }); assert.equal(r.d.project.grant, "tool:t_bash:" + "a".repeat(32)); assert.match(r.d.project.note, /this once: Run a command: ls\. It has not run yet/); assert.equal((await go(P + "permissions")).d.permissions.t_bash, "ask");
  wait(); r = await go(P + "approve", { id: "ap1", decision: "always" }); assert.equal(r.d.said, "Always allow: Run a command: ls"); assert.equal((await go(P + "permissions")).d.permissions.t_bash, "allow");
  assert.equal(asked.slice(n).includes("/gloopy/approve"), false, "no browser step is made for it");
});
const ENV = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", XAI_API_KEY: "k", CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket, GLOOPY_ON: "on", GLOOPY_USERS: "everyone", CODER_CONTAINER: {} });

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
test("MP6 the page: Permissions under Plugins in the sidebar; every tool with three choices; a press is kept; one that failed goes back and says so; it fits a phone", { skip: pw ? false : "no browser here" }, async () => {
  const browser = await require(pw).chromium.launch();
  try {
    const { p, errors } = await oneSite(browser, { dark: false, gloopy: {} }), g = gloopys(); p.setDefaultTimeout(10_000);
    await g.route(p); await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]'); await p.waitForSelector("#gfGloopyApp.gls #cdForm");
    assert.deepEqual(await p.$$eval(".gls-nv button", (l) => l.map((b) => b.textContent)), ["Schedule", "Plugins", "Permissions"]);
    await p.click("#glsPerm"); await p.waitForSelector(".gls-perm"); assert.equal(await p.locator(".gls-perm").count(), ALL_KEYS.length); assert.match(p.url(), /\/permissions$/); assert.equal(await p.locator(".cd-set-nav").count(), 0, "not inside Coder's Settings"); assert.equal(await p.isVisible("#glsQ"), true, "the sidebar stays"); assert.deepEqual(await p.$$eval("#gfGloopyApp h1", (l) => l.filter((h) => h.getClientRects().length).map((h) => h.textContent)), ["Permissions"]);
    assert.equal(await p.locator('.gls-perm input[value="allow"]:checked').count(), ALL_KEYS.length); assert.doesNotMatch(await p.innerText(".gls-page"), /Manual|Plan\b|Auto\b/);
    await p.click('.gls-perm label:has([name="t_bash"][value="ask"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_bash"][value="ask"]'); return i.checked && !i.closest("fieldset").disabled; });
    assert.deepEqual(g.posts.at(-1)[2], { set: { t_bash: "ask" } }); assert.equal(g.perms.t_bash, "ask");
    g.answer = (m, path) => (m === "POST" && path.endsWith("/permissions") ? { status: 500, body: { error: "Not now." } } : null);
    await p.click('.gls-perm label:has([name="buy"][value="deny"])'); await p.waitForFunction(() => document.querySelector('[name="buy"][value="allow"]').checked && !document.querySelector(".gls-page .gls-err").hidden); assert.equal(await p.innerText(".gls-page .gls-err"), "Not now.");
    await p.setViewportSize({ width: 390, height: 800 }); assert.equal(await p.evaluate(() => { const w = document.querySelector(".gls-page"); return w.scrollWidth <= w.clientWidth; }), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
