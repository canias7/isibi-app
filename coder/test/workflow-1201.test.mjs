// WORKFLOWS, FULL PARITY PASS, 2026-12-01, against the reference workflows docs (https://code.claude.com/docs/en/workflows):
// the ultracode keyword and /effort ultracode, /workflows, saved and plugin workflows as /<name> commands, saving a run's
// script as a command (the /workflows "s" key), the agent filter by status ("f"), Workflow and Workflow(<name>) rules, and
// no "Large workflow" warning while ultracode is on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync, symlinkSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import {
  ultracodeAsked, ULTRACODE_NOTE, ULTRACODE_ON_NOTE, savedWorkflowNames, workflowSlash, workflowSlashNote, saveWorkflowScript,
  WORKFLOW_FILTERS, workflowFilterNext, workflowFilterPass, pluginWorkflowNames, workflowRuleFor, isLargeWorkflow,
} from "../container/coder-agents.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const VENDOR = /(?<!\.)claude|anthropic/i;

test("WF1201-1 the ultracode keyword: a plain word asks for a workflow; in backticks or inside another word it doesn't", () => {
  assert.equal(ultracodeAsked("ultracode: audit every API endpoint under src/routes/"), true);
  assert.equal(ultracodeAsked("please ULTRACODE this migration"), true);
  assert.equal(ultracodeAsked("find every file that mentions `ultracode`"), false, "backticks dismiss it");
  assert.equal(ultracodeAsked("```\nultracode\n```"), false);
  assert.equal(ultracodeAsked("the ultracoder package"), false);
  assert.equal(ultracodeAsked("rename my-ultracode-flag"), false);
  assert.equal(ultracodeAsked(""), false);
  for (const n of [ULTRACODE_NOTE, ULTRACODE_ON_NOTE]) { assert.doesNotMatch(n, VENDOR); assert.match(n, /workflow tool/); }
});

test("WF1201-2 /<workflow>: built-in, saved and plugin names; the rest is the input; unknown names don't count", () => {
  assert.deepEqual(workflowSlash("/deep-research What changed in Node 22?"), { name: "deep-research", args: "What changed in Node 22?", lead: true });
  assert.deepEqual(workflowSlash("/audit-routes", ["audit-routes"]), { name: "audit-routes", args: "", lead: true });
  assert.deepEqual(workflowSlash("/acme-tools:release-audit v2", ["acme-tools:release-audit"]), { name: "acme-tools:release-audit", args: "v2", lead: true });
  const mid = workflowSlash("Run /triage-issues on issues 1024, 1025, and 1030", ["triage-issues"]);
  assert.equal(mid.name, "triage-issues"); assert.equal(mid.lead, false);
  assert.equal(workflowSlash("/nope x", ["audit"]), null);
  assert.equal(workflowSlash("see src/deep-research/x.js"), null, "a path is not a command");
  const note = workflowSlashNote({ name: "triage-issues", args: "1024, 1025", lead: true });
  assert.match(note, /^<command-name>\/triage-issues<\/command-name>/);
  assert.match(note, /structured data/);
  assert.doesNotMatch(note, VENDOR);
  assert.equal(workflowSlashNote(null), "");
});

test("WF1201-3 saved names come from .claude/workflows/*.js; plugin ones are <plugin>:<meta.name>", () => {
  assert.deepEqual(savedWorkflowNames(() => ["b.js", "a.js", "notes.md", "../x.js", "bad name.js"]), ["a", "b"]);
  assert.deepEqual(savedWorkflowNames(() => { throw new Error("no dir"); }), []);
  const files = { "/opt/coder-plugins/acme/workflows/r.js": "export const meta = { name: 'release-audit', description: 'x' }\nreturn 1", "/opt/coder-plugins/acme/workflows/s.js": "no meta" };
  const fsx = { list: (d) => Object.keys(files).filter((f) => f.startsWith(d + "/")).map((f) => f.slice(d.length + 1)), read: (f) => files[f] };
  assert.deepEqual(pluginWorkflowNames([{ plugin: "acme", root: "/opt/coder-plugins/acme" }, { plugin: "evil", root: "/etc" }], fsx), ["acme:release-audit", "acme:s"]);
});

test("WF1201-4 save a run's script: .claude/workflows/<meta.name>.js, never through a symlink, no built-in names", () => {
  const dir = mkdtempSync(join(tmpdir(), "wf1201-"));
  try {
    const fsx = { lstat: (f) => { try { return { symlink: lstatSync(f).isSymbolicLink() }; } catch { return null; } }, mkdir: (f) => mkdirSync(f, { recursive: true }), write: (f, t) => writeFileSync(f, t) };
    const script = "export const meta = { name: 'audit-routes', description: 'Audit every route' }\nreturn await agent('x')";
    assert.deepEqual(saveWorkflowScript(dir, script, fsx), { name: "audit-routes", path: ".claude/workflows/audit-routes.js" });
    assert.equal(readFileSync(join(dir, ".claude/workflows/audit-routes.js"), "utf8"), script + "\n");
    assert.match(saveWorkflowScript(dir, "export const meta = { name: 'deep-research', description: 'x' }\n", fsx).error, /built-in/);
    assert.match(saveWorkflowScript(dir, "return 1", fsx).error, /can't be saved/);
    assert.match(saveWorkflowScript(dir, "export const meta = { name: 'a b', description: 'x' }\n", fsx).error, /command name/);
    assert.match(saveWorkflowScript("relative", script, fsx).error, /no repository folder/);
    const d2 = mkdtempSync(join(tmpdir(), "wf1201b-"));
    try {
      mkdirSync(join(d2, "real"));
      symlinkSync(join(d2, "real"), join(d2, ".claude"));
      assert.match(saveWorkflowScript(d2, script, fsx).error, /\.claude is a symlink/);
    } finally { rmSync(d2, { recursive: true, force: true }); }
    mkdirSync(join(dir, "other"));
    writeFileSync(join(dir, "other/t.js"), "");
    symlinkSync(join(dir, "other/t.js"), join(dir, ".claude/workflows/linked.js"));
    assert.match(saveWorkflowScript(dir, "export const meta = { name: 'linked', description: 'x' }\n", fsx).error, /linked\.js is a symlink/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("WF1201-5 the agent filter cycles All, Running, Done, Failed; Failed holds skipped and stopped too", () => {
  assert.deepEqual([...WORKFLOW_FILTERS], ["all", "running", "done", "failed"]);
  assert.equal(workflowFilterNext("all"), "running");
  assert.equal(workflowFilterNext("failed"), "all");
  assert.equal(workflowFilterPass("all", "failed"), true);
  assert.equal(workflowFilterPass("done", "cached"), true);
  assert.equal(workflowFilterPass("failed", "skipped"), true);
  assert.equal(workflowFilterPass("running", "done"), false);
});

test("WF1201-6 Workflow and Workflow(<name>) rules; Large workflow never shows while ultracode is on", () => {
  assert.equal(workflowRuleFor({ allow: ["Workflow"] }, "allow", { script: "x" }), "Workflow");
  assert.equal(workflowRuleFor({ allow: ["Workflow(audit)"] }, "allow", { name: "audit" }), "Workflow(audit)");
  assert.equal(workflowRuleFor({ allow: ["Workflow(audit)"] }, "allow", { name: "other" }), "");
  assert.equal(workflowRuleFor({ allow: ["Workflow(audit)"] }, "allow", { script: "x" }), "", "a script Coder wrote isn't a saved workflow by name");
  assert.equal(workflowRuleFor({ deny: ["Workflow( audit )"] }, "deny", { name: "/audit" }), "Workflow( audit )");
  assert.equal(isLargeWorkflow(26, 0, ""), true);
  assert.equal(isLargeWorkflow(500, 9e9, "ultracode"), false);
  assert.match(agent, /workflowSize: ultracode === true \? "ultracode" : workflowSize/);
  assert.match(agent, /c\.name === "workflow" && !!workflowRuleFor\(ownRules, "allow", c\.args\)/);
  assert.match(agent, /wfRule\("ask"\)/);
});

test("WF1201-7 the wiring: notes only for the owner's typed message; the / list; /wfsave; the Worker's /ultracode", () => {
  assert.match(agent, /if \(!subagent && !workflowsOff && opening !== "note" && !github && !toolDenied\("workflow"\)\)/);
  assert.match(agent, /emit\(\{ type: "workflows", list: \["deep-research"/);
  assert.match(server, /ultracode: !gloopy && body\.ultracode === true, personalWorkflows: [^\n]*?savedWorkflows:/);
  assert.match(server, /url\.pathname === "\/wfsave"/);
  assert.match(routes, /if \(body\.save === true\) \{\n[\s\S]{0,1200}?\n\s+const sv = await post\("\/wfsave"/);
  assert.match(routes, /action === "ultracode" && request\.method === "POST"/);
  assert.match(routes, /if \(meta\.ultracode === true && !review && body\.fromGithub !== true\) clearOn\.ultracode = true;/);
  assert.match(page, /\['\/workflows', /);
  assert.match(page, /\/\^\\\/effort\\s\+ultracode/);
});

// ── THE PAGE IN A BROWSER (screenshots: WF_SHOTS, else docs/screens/workflow-1201-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.WF_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("WF1201-8 the page: / lists the workflows, /workflows opens the run, Filter cycles, Save as command, /effort ultracode", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const view = { runId: "wf-3", name: "audit-routes", description: "Audit every route handler", status: "done", phases: [{ title: "Audit" }], agents: [
    { n: 1, label: "src/routes/a.ts", status: "done", phase: "Audit", tokens: 1200, ms: 4000 },
    { n: 2, label: "src/routes/b.ts", status: "failed", phase: "Audit", tokens: 800, ms: 3000 },
    { n: 3, label: "src/routes/c.ts", status: "done", phase: "Audit", tokens: 900, ms: 5000 },
  ], result: "2 findings" };
  const posts = [];
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/projects/c1/background") { const b = JSON.parse(body); if (b.save) return { ok: true, name: "audit-routes", path: ".claude/workflows/audit-routes.js" }; return { ok: true }; }
    if (m === "POST" && p === "/api/coder/projects/c1/ultracode") { const b = JSON.parse(body); project.ultracode = b.on || undefined; return { ok: true, project }; }
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "ultracode: audit the routes", at }, { type: "workflows", list: ["deep-research", "audit-routes", "acme:release-audit"] }, { type: "note", text: "Workflow", wfView: view, at }, { type: "text", text: "Done: 2 findings.", at }], queue: [] },
      "GET /api/coder/projects/c1/background": { background: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[m + " " + p] || {});
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { const b = route.request().postData() || ""; if (m !== "GET") posts.push(m + " " + u.pathname + " " + b); return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname, b)) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "workflow-1201-" + n + ".png") });
    await pg.waitForFunction(() => /Done: 2 findings/.test(document.body.textContent), null, { timeout: 15000 });
    // The / list: the built-in, the saved and the plugin workflow.
    await pg.fill("#cdIn", "/");
    await pg.fill("#cdIn", "/a");
    await pg.waitForFunction(() => /audit-routes/.test(document.body.textContent));
    const menu = await pg.textContent("body");
    assert.ok(menu.includes("Workflow · .claude/workflows/audit-routes.js"));
    await pg.fill("#cdIn", "/de");
    await pg.waitForFunction(() => /deep-research/.test(document.body.textContent));
    await shot("slash");
    // /workflows: one run, so its progress opens.
    await pg.fill("#cdIn", "/workflows");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector("[data-wf-filter]");
    assert.equal(await pg.locator(".cd-bgp-step").count(), 3);
    await shot("run");
    await pg.click("[data-wf-filter]");
    assert.match(await pg.textContent("[data-wf-filter]"), /Filter: Running/);
    assert.equal(await pg.locator(".cd-bgp-step").count(), 0);
    await pg.click("[data-wf-filter]");
    assert.equal(await pg.locator(".cd-bgp-step").count(), 2, "Done");
    await pg.click("[data-wf-filter]");
    assert.equal(await pg.locator(".cd-bgp-step").count(), 1, "Failed");
    await shot("filter-failed");
    await pg.click(".cd-bgp [data-wf-save]");
    await pg.waitForFunction(() => /Saved to \.claude\/workflows\/audit-routes\.js/.test(document.body.textContent));
    assert.ok(posts.some((x) => x.includes('"workflow":"wf-3"') && x.includes('"save":true')));
    await shot("saved");
    const panelText = await pg.textContent(".cd-bgp");
    assert.doesNotMatch(panelText, VENDOR);
    await pg.click("[data-bg-back]");
    await pg.click("button[data-bg-close]");
    // /effort ultracode, then off.
    await pg.fill("#cdIn", "/effort ultracode");
    await pg.press("#cdIn", "Enter");
    await pg.waitForFunction(() => /Ultracode on:/.test(document.body.textContent));
    assert.ok(posts.some((x) => x.includes("/ultracode") && x.includes('"on":true')));
    await shot("ultracode");
    await pg.fill("#cdIn", "/effort ultracode off");
    await pg.press("#cdIn", "Enter");
    await pg.waitForFunction(() => /Ultracode off\./.test(document.body.textContent));
    assert.ok(posts.some((x) => x.includes("/ultracode") && x.includes('"on":false')));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
