// TOOLS ARE TOOLS, SKILLS ARE SKILLS (the owner, 2026-12-06: "in tool page only put tools, and on skills only skills"). As in
// the reference CLI: a TOOL is an action the model can call (Read, Bash, Agent, Skill, the tool that loads a skill ...); a SKILL
// is a SKILL.md recipe the model follows, run as /name (/batch, /simplify, /run, /verify ...). Pinned here from the audit:
//   - every row the Tools page shows is a tool a local chat's agent really offers (coder-agent.mjs CODER_TOOLS, less
//     LOCAL_OFF_TOOLS); no GitHub row, no plugin or skill-saving row, no connector row; the Skill row says it is the tool that
//     loads a skill and points to the Skills page; a short line under the title says what the page is;
//   - the Skills page lists skills only: never one of Coder's own commands (/sandbox, /memory, /mcp ...), never a tool; a short
//     line under its title says what a skill is and how to run one.
// Both pages are opened in a local chat in the desktop app (its bridge stubbed); no model calls. TS_SHOTS=<dir> writes the
// owner's screenshots (TS_SHOT_TAG names them, e.g. "before" or "after").
// (Changed 2026-12-19: only the voice uses the screen. A chat has no screen tools, so none are left out below.)
const CU_NAMES = Object.freeze([]);
import { openAllFolds } from "./pm-open-all.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, TOOL_ROWS, GITHUB_ROWS, changeToolChoice, cleanToolChoices, applyToolChoices } from "../container/coder-toolchoices.mjs";
import { CODER_TOOLS, LOCAL_OFF_TOOLS } from "../container/coder-agent.mjs";
import { SKILL_TOOL } from "../container/coder-skills.mjs";
import { ccTool as ccName } from "../container/coder-hooks.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.TS_SHOTS || "";
const TAG = process.env.TS_SHOT_TAG || "shot";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// THE AUDIT: each row the Tools page shows, and the local agent's tool it stands for.
const ROW_TOOL = {
  // (2026-12-15, the Permissions page: Grep and Glob are automatic, Bash and PowerShell have their own command rows, and
  // plan approval has no row, so those are not tool rows.)
  read: "read", write: "write", edit: "edit", notebookedit: "notebook_edit", lsp: "lsp",
  monitor: "monitor", taskstop: "stop_job",
  webfetch: "web_fetch", websearch: "web_search", browser: "navigate",
  workflow: "workflow", sendmessage: "send_message",
  artifact: "artifact", pushnotification: "notify", enterworktree: "enter_worktree", exitworktree: "exit_worktree",
  skill: "skill", "task-list": "task_create",
  reportfindings: "report_findings", sendfeedback: "send_feedback",
  // (Added 2026-12-06, the owner: every tool a local chat really offers gets its own row.)
  "browser-read": "get_page_text", "browser-plan": "update_plan", "browser-gif": "gif_creator", listagents: "list_agents",
  "page-comments": "page_comments", "page-data": "page_data", listskills: "list_skills", searchskills: "search_skills",
  suggestskills: "suggest_skills", listplugins: "list_plugins", searchplugins: "search_plugins", rolepicker: "show_onboarding_role_picker",
  // (Added 2026-12-07: a local chat's session-scoped scheduling tools, local-cron-1207.)
  croncreate: "cron_create", cronlist: "cron_list", crondelete: "cron_delete", schedulewakeup: "schedule_wakeup",
  // (Added 2026-12-22: sharing ONBOARDING.md, a local chat's since FO1.)
  shareguide: "share_onboarding_guide",
  suggestconnectors: "suggest_connectors", renamechat: "rename_chat",
  // (Added 2026-12-14, the owner: read, rename and stop another chat, each with its own row.)
  readchat: "read_chat", renamepeerchat: "rename_peer_chat", stopchat: "stop_chat", opensplitview: "open_in_split_view",
  // (Added 2026-12-15: the Schedule page's tasks from a chat, sched-1215.)
  listscheduledtasks: "list_scheduled_tasks", createscheduledtask: "create_scheduled_task", updatescheduledtask: "update_scheduled_task",
  "connector-files": "list_mcp_resources",
  // (Added 2026-12-09: REPL, offered in a local chat only when Code Mode is on.)
  repl: "repl",
  "connector-files": "list_mcp_resources",
};
const LOCAL_TOOLS = new Set([...CODER_TOOLS.map((t) => t.function.name).filter((n) => !LOCAL_OFF_TOOLS.includes(n)), "powershell", SKILL_TOOL.function.name,
  // (list_mcp_resources: offered in a local chat only when a connector shares files, so not in CODER_TOOLS; 2026-12-09.)
  "list_mcp_resources", "repl"]);
const SKILLS = [
  { name: "batch", hint: "<instruction>", description: "Make a large change across the codebase in parallel.", source: "builtin" },
  { name: "simplify", description: "Review the changed code for reuse, simplification and efficiency.", source: "builtin" },
  { name: "run", description: "Launch and drive this project's app to see a change working.", source: "builtin" },
  { name: "verify", description: "Build and run the app to confirm a code change does what it should.", source: "builtin" },
  { name: "deploy", description: "How we deploy the shop", source: "folder", file: ".coder/skills/deploy/SKILL.md", text: "Run npm run build." },
  // (Not skills, as a list could still name them: Coder's own commands. The page must leave them out.)
  { name: "sandbox", description: "Open the sandbox panel" }, { name: "memory", description: "See what Coder remembers" }, { name: "mcp", description: "Manage MCP servers" },
];
const SKILL_NAMES = ["/deploy", "/batch", "/simplify", "/run", "/verify", "/standup"];
const NOT_SKILLS = ["/sandbox", "/memory", "/mcp", "/permissions", "/Read", "/Bash", "/Skill", "/Agent", "/push_branch", "/github"];

test("the Tools page's rows are all tools a local chat's agent really offers (the audit)", () => {
  const shown = SHOWN_TOOL_ROWS.map((r) => r.id);
  assert.deepEqual(shown.sort(), Object.keys(ROW_TOOL).sort(), "the page shows exactly the audited tool rows");
  for (const r of SHOWN_TOOL_ROWS) assert.ok(LOCAL_TOOLS.has(ROW_TOOL[r.id]), r.name + ": " + ROW_TOOL[r.id] + " is a local tool");
  // Not tools, or not a local chat's: never shown (they keep their saved choice and still apply).
  for (const id of ["connector-tools", "install-plugin", "save-skill", "undo", "remotetrigger", "senduserfile", "agent"]) assert.ok(!shown.includes(id), id);
  assert.ok(!SHOWN_TOOL_GROUPS.includes("GitHub") && !SHOWN_TOOL_GROUPS.includes("Plugins and skills")); // ("Connectors" holds only Connector files, 2026-12-09.)
  // The GitHub connector's rows are not on the Tools page, and none of them is a local chat's tool.
  for (const g of GITHUB_ROWS) { assert.ok(!shown.includes(g.id)); assert.ok(LOCAL_OFF_TOOLS.includes(g.tool), g.tool + " is off in a local chat"); }
});

test("the Skill row says it is the tool that loads a skill, and points to the Skills page; its choice still applies", () => {
  const s = SHOWN_TOOL_ROWS.find((r) => r.id === "skill");
  assert.equal(s.name, "Skill");
  assert.match(s.line, /^The tool that loads a skill$/);
  assert.match(s.tip, /tool Coder uses to load a skill/);
  assert.match(s.tip, /Skills page/);
  assert.deepEqual([...s.rules], ["Skill"]);
  assert.equal(s.def, "allow");
  // A saved choice on a hidden or GitHub row is kept as it was (nothing dropped).
  // (Since 2026-12-15 saved choices are moved to the two lists, v 2: the Auto list starts from them, Ask as Always allow.)
  assert.deepEqual(cleanToolChoices({ "github:push_branch": "deny", "save-skill": "deny", skill: "ask" }), { "github:push_branch": "deny", "save-skill": "deny", skill: "ask", "auto:skill": "allow", "auto:save-skill": "deny", v: 2 });
  assert.equal(TOOL_ROWS.length, 61);
  assert.equal(SHOWN_TOOL_ROWS.find((r) => r.id === "skill").group, "Loading skills");
  assert.ok(!SHOWN_TOOL_GROUPS.includes("Skills"));
});

test("every tool a local chat offers has a row, except the helper-only hand-off; Install plugin and Save skill stay hidden", () => {
  const covered = new Set(TOOL_ROWS.flatMap((r) => r.rules));
  // (Computer control's tools have no row: Settings, General, Computer control decides them, the owner's call of 2026-12-17
  // "instead of it being in the permissions, just an on and off switch"; computer-1217.test.mjs.)
  const left = [...LOCAL_TOOLS].filter((n) => n !== "powershell" && n !== "skill" && !CU_NAMES.includes(n) && !covered.has(n) && !covered.has(ccName(n)));
  assert.deepEqual(left.filter((n) => !["resize_window", "exit_plan_mode"].includes(n)), ["subagent_handback"]);
  for (const id of ["install-plugin", "save-skill"]) assert.ok(TOOL_ROWS.find((r) => r.id === id).hidden, id);
});

test("no vendor name in the two pages' new lines", () => {
  const a = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const b = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  // (The Permissions page of 2026-12-15: each list says what its choices do.)
  assert.ok(a.includes("Your Manual list. Always allow: runs with no card. Ask: Coder asks you first. Never: Coder can’t use it."));
  assert.ok(b.includes("Recipes Coder follows. Type / and a skill’s name to run one."));
  const s = SHOWN_TOOL_ROWS.find((r) => r.id === "skill");
  assert.doesNotMatch(s.line + s.tip, /claude|anthropic/i);
});

// THE PAGES, a local chat in the desktop app.
const CID = "comp-tvs";
const FOLDER = "/home/ana/shop4";
const bridge = `(() => {
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop4', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0];
        if (p === '/state' && /[?&]skills=1/.test(q.path)) return { status: 200, body: { ok: true, skills: ${JSON.stringify(SKILLS)} } };
        if (p === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function openChat(browser) {
  const project = () => ({ id: "local-shop4", name: "shop4", repo: "", title: "Shop work", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
  const events = [{ type: "user", text: "hi" }, { type: "skills", list: SKILLS }, { type: "done", text: "Hello." }];
  const store = { choices: {} };
  const api = (m, p, body) => {
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value); if (!r.error) store.choices = r.choices; }
      return [200, { ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: GITHUB_ROWS, choices: store.choices }];
    }
    if (p === "/api/coder/owner-skills") return [200, { ok: true, saved: [{ name: "standup", description: "Write my daily standup." }], plugin: [], catalog: [{ name: "commit-messages", description: "Write clear commit messages from the staged changes." }, { name: "explain-code", description: "Explain how a part of the code works, in plain words." }] }];
    return [200, { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/local-shop4": { project: project(), events, queue: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(bridge);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [status, data] = api(route.request().method(), u.pathname, b); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, TAG + "-" + name) }); };

test("Tools page in Chromium, a local chat: a line under the title, only tool rows, and the Skill row pointing to the Skills page", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    // (The page's groups fold since 2026-12-17: all opened here.)
    await page.waitForSelector(".cd-tools .cd-pm-fold");
    await openAllFolds(page);
    await page.waitForSelector(".cd-tools .cd-tl-row[data-tool='sendfeedback']");
    await shot(page, "tools-top.png");
    await page.evaluate(() => { const r = document.querySelector(".cd-tools [data-tool='skill']"); r.scrollIntoView({ block: "center" }); });
    await shot(page, "tools-skill-row.png");
    for (const [id, name] of [["browser-read", "tools-new-web.png"], ["page-comments", "tools-new-helpers-sharing.png"], ["suggestconnectors", "tools-new-skills-plugins.png"], ["renamechat", "tools-new-other.png"]]) {
      await page.evaluate((x) => document.querySelector(".cd-tools [data-tool='" + x + "']").scrollIntoView({ block: "center" }), id);
      await shot(page, name);
    }
    // (2026-12-15: the list's line at the top of the Permissions page. Since 2026-12-17 the tool rows are in the groups of the
    // server's rows ("g:<group>"), sorted by subject; the line is under the Manual | Auto switch.)
    assert.match(await page.textContent(".cd-pm-hint"), /Your Manual list\. Always allow: runs with no card\. Ask: Coder asks you first\. Never: Coder can’t use it\.$/);
    const G = '.cd-pm-fold[data-pm-fold^="g:"]';
    const ids = await page.$$eval(G + " .cd-tl-row", (x) => x.map((y) => y.dataset.tool));
    assert.deepEqual(ids.slice().sort(), Object.keys(ROW_TOOL).sort());
    const text = (await page.$$eval(G, (x) => x.map((y) => y.textContent))).join(" ");
    for (const w of ["Push branch", "pull request", "Auto-fix", "Install plugin", "Save skill", "Connector tools", "/batch", "/simplify"]) assert.ok(!text.includes(w), "not on the Tools page: " + w);
    assert.equal(await page.textContent("[data-tool='skill'] small"), "The tool that loads a skill");
    await page.hover("[data-tool='skill'] .cd-ti");
    assert.match(await page.textContent("[data-tool='skill'] .cd-ti-tip"), /Skills page/);
    assert.equal(await page.$eval("[data-tool='skill'] select", (s) => s.value), "allow");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("Skills page in Chromium, a local chat: a line under the title, only skills in both tabs, no command or tool", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await page.click("#cdSidePlugins");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".sk [data-sk-open='standup']");
    await page.waitForSelector(".sk [data-sk-open='deploy'] .sk-tag");
    await shot(page, "skills-yours.png");
    const sub = await page.textContent(".sk .cx-sub");
    const names = await page.$$eval(".sk [data-sk-open] .sk-n", (x) => x.map((y) => y.textContent));
    assert.deepEqual(names.slice().sort(), SKILL_NAMES.slice().sort());
    for (const n of NOT_SKILLS) assert.ok(!names.includes(n), "not a skill: " + n);
    await page.click(".sk [data-tab='discover']");
    await page.waitForSelector(".sk [data-sk-row='commit-messages']");
    await shot(page, "skills-discover.png");
    assert.equal(await page.textContent(".sk .cx-h"), "Plugins"); // (the Plugins page, Skills tab: 2026-12-12)
    assert.match(sub, /Skills are recipes Coder follows: type \/ and a name/);
    const disc = await page.$$eval(".sk [data-sk-row] .sk-n", (x) => x.map((y) => y.textContent));
    assert.deepEqual(disc, ["/commit-messages", "/explain-code"]);
    await page.click(".sk [data-tab='yours']");
    await page.click(".sk [data-sk-open='batch']");
    await page.waitForSelector(".sk .sk-how");
    assert.match(await page.textContent(".sk .sk-how"), /Type \/batch in the message box/);
    await shot(page, "skills-detail.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// THE NEW ROWS TAKE EFFECT: on Coder's own loop with a stub model (no model calls), Ask shows a card, Always allow runs with
// none, Never refuses, through the same permission path as every other row.
const EMPTY = { allow: [], ask: [], deny: [] };
async function once(c, rules) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const cards = [];
  let n = 0;
  const steps = [{ message: { role: "assistant", content: "", tool_calls: [c] }, usage: { in: 1, out: 1 } }, { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }];
  const r = await runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: () => {}, here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(pid); return { choice: "yes" }; },
  }, { text: "go", mode: "default", rules, checkWhere: { key: "tvs-" + Math.random() } });
  const told = String((r.messages.find((m) => m.role === "tool") || {}).content || "");
  return { card: cards.length > 0, denied: /has been denied|Never on (your|the) Tools page|set to Never/i.test(told), told };
}
const fn = (name, args) => ({ id: "x1", type: "function", function: { name, arguments: JSON.stringify(args) } });
// (Rename chat has no Ask since 2026-12-20, the owner: "for rename, skip the approval"; rename-noask-1220.test.mjs.)
for (const [row, name, args] of [["listskills", "list_skills", {}], ["listagents", "list_agents", {}], ["searchplugins", "search_plugins", { keywords: ["lint"] }]]) {
  test("new row " + row + ": Ask asks, Always allow doesn't, Never refuses", async () => {
    const a = await once(fn(name, args), applyToolChoices(EMPTY, { [row]: "ask" }));
    assert.deepEqual([a.card, a.denied], [true, false], "Ask: " + a.told);
    const b = await once(fn(name, args), applyToolChoices(EMPTY, { [row]: "allow" }));
    assert.deepEqual([b.card, b.denied], [false, false], "Always allow: " + b.told);
    const c = await once(fn(name, args), applyToolChoices(EMPTY, { [row]: "deny" }));
    assert.deepEqual([c.card, c.denied], [false, true], "Never: " + c.told);
  });
}
