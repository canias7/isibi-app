// BACKGROUND HELPERS AS CLAUDE CODE RUNS THEM (2026-11-30). The model is stubbed: no paid call is made.
// 1. A background helper doesn't hold the reply open (sub-agents docs: "Background subagents run concurrently while you
//    continue working"; "A background subagent's results reach Claude as a completion notification in a later turn").
// 2. Helpers are rows of the chat's background list, with Output and Stop; a finished one leaves at once, a failed or
//    stopped one stays 30 seconds ("Claude Code removes its row immediately"; "keeps its row for 30 seconds").
// 3. CODER_AUTO_BACKGROUND_TASKS (env-vars docs: "a subagent moves to the background after running for approximately two
//    minutes"), and a background helper's command moved after 3 minutes (tools reference: "Command was moved to the
//    background (ID: <id>) after running for 180s").
import { test } from "node:test";
import assert from "node:assert/strict";
import { outputIdOk, stopIdOk } from "../src/coder-helperchat.mjs";
import { readFileSync } from "node:fs";

const A = await import("../container/coder-agent.mjs");
const S = await import("../container/server.mjs");
const R = await import("../src/coder-routes.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/helpers-t";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "helpers-t", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("BH1 the turn ends while a background helper runs; the machine keeps it; its notification comes in a later turn", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  let mainN = 0;
  const send = async (req) => {
    if (isSub(req)) { await gate; return say("The config is in src/config.js."); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { description: "Find the config", prompt: "Where is the config?", subagent_type: "Explore" }, "a1")]) : say("I started a helper; I'll report when it finishes.");
  };
  let handed = null;
  const r = await A.runCoder(base(send, { helpersAfter: (list) => { handed = list; } }), opts("find the config"));
  assert.equal(r.status, "done");
  assert.equal(mainN, 2, "the reply did not wait for the helper");
  assert.ok(Array.isArray(handed) && handed.length === 1 && /^a[0-9a-f]{16}$/.test(handed[0].id));
  // The machine keeps it as a row of the chat's background list.
  const rows = S.helpersAdd("p-bh1", handed);
  assert.equal(S.helpersRunning("p-bh1"), 1);
  assert.deepEqual(S.helpersOf("p-bh1").map((b) => [b.helper, b.desc, !!b.ended]), [["agent", "Find the config", false]]);
  assert.equal(S.helperNewsOf("p-bh1").length, 0);
  release();
  await handed[0].b.promise;
  await new Promise((ok) => setTimeout(ok, 5));
  // Finished: its row leaves at once (Claude Code "removes its row immediately"), and its notification waits for a turn.
  assert.equal(S.helpersOf("p-bh1").length, 0);
  assert.equal(S.helperNewsOf("p-bh1").length, 1);
  const news = S.takeHelperNews("p-bh1");
  assert.equal(news.length, 1);
  assert.ok(news[0].text.includes("<task-id>" + handed[0].id + "</task-id>"));
  assert.match(news[0].text, /<status>completed<\/status>/);
  assert.equal(S.takeHelperNews("p-bh1").length, 0, "told once");
  assert.equal(rows[0].key.startsWith("h"), true);
  // The later turn: Coder gets it as a note, the same words as a round's.
  let seen = "";
  const r2 = await A.runCoder(base(async (req) => { seen = JSON.stringify(req.messages); return say("The helper found it in src/config.js."); }), opts("", { helperNotes: news, messages: r.messages }));
  assert.equal(r2.status, "done");
  assert.match(seen, /a background agent finished/);
  assert.match(seen, /src\/config\.js/);
});

test("BH2 without a machine that keeps them (deps.helpersAfter), the turn still waits, as before", async () => {
  let mainN = 0;
  const send = async (req) => {
    if (isSub(req)) return say("Found.");
    mainN++;
    return mainN === 1 ? say("", [call("agent", { description: "Look", prompt: "Look", subagent_type: "Explore" }, "a1")]) : say("ok");
  };
  const r = await A.runCoder(base(send), opts("look"));
  assert.equal(r.status, "done");
  assert.match(JSON.stringify(r.messages), /a background agent finished/);
});

test("BH3 a failed or stopped helper keeps its row 30 seconds, marked, with no Stop; then it leaves", async () => {
  const mk = (out) => { const b = { entry: { id: "agent-1", description: "Check" }, done: false, kind: "agent" }; b.promise = Promise.resolve().then(() => { b.done = true; b.out = out; }); return b; };
  const take = (b) => () => ({ id: "agent-1", kind: "agent", ok: false, usage: [], text: "<task-notification>\n<task-id>agent-1</task-id>\n<status>" + (b.entry.stopReq ? "killed" : "failed") + "</status>\n</task-notification>" });
  const b = mk({ code: 1, text: "boom" });
  let t0 = 1_000_000;
  S.helpersAdd("p-bh3", [{ id: "agent-1", b, note: take(b) }], () => t0);
  await b.promise; await new Promise((ok) => setTimeout(ok, 5));
  S.takeHelperNews("p-bh3");
  const row = S.helpersOf("p-bh3", t0 + 29_000);
  assert.equal(row.length, 1);
  assert.equal(row[0].ended, "failed");
  assert.equal(S.helpersOf("p-bh3", t0 + S.HELPER_KEEP_MS).length, 0);
  assert.equal(S.HELPER_KEEP_MS, 30_000);
  // Stopped from the list.
  const b2 = { entry: { id: "agent-1", description: "Long" }, done: false, kind: "agent" };
  let fin; b2.promise = new Promise((r) => { fin = r; }).then(() => { b2.done = true; });
  const [r2] = S.helpersAdd("p-bh3b", [{ id: "agent-1", b: b2, note: take(b2) }]);
  assert.equal(S.stopHelper("p-bh3b", r2.key), true);
  assert.equal(b2.entry.stopReq, true);
  assert.equal(S.stopHelper("other-chat", r2.key), false, "only the chat's own");
  fin(); await b2.promise; await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(S.helpersOf("p-bh3b")[0].ended, "stopped");
});

test("BH4 the Worker keeps helper rows (and their marks); the machine's routes know them", () => {
  const out = R.bgListOf([{ id: "job1", desc: "dev", at: 1 }, { id: "h3", desc: "Find", helper: "agent", at: 1 }, { id: "h4", desc: "Run", helper: "workflow", ended: "failed" }, { id: "h5", helper: "evil" }, { id: "agent-1", helper: "agent" }]);
  assert.deepEqual(out.map((b) => b.id), ["job1", "h3", "h4"]);
  assert.equal(out[0].helper, undefined);
  assert.equal(out[1].helper, "agent");
  assert.equal(out[2].ended, "failed");
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /\/bgstate"\) \{ checkJobs\(\); return send\(200, \{ ok: true, background: bgRowsOf\(project\), untold: untoldOf\(project\)\.length \+ helperNewsOf\(project\)\.length,/);
  assert.match(server, /const news = \[\.\.\.untoldOf\(project\), \.\.\.helperNewsOf\(project\)\];/);
  assert.match(server, /helpersAfter: \(list\) => helpersAdd\(project, list, Date\.now, t\.events\)/);
  assert.match(server, /quietly\(helpersRunning\(\) \? \{ midTurn: true \} : \{\}\)/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.ok(routes.includes("if (!outputIdOk(want))") && routes.includes("if (!stopIdOk(job))")); // (coder-helperchat.mjs, since 2026-12-30)
  assert.ok(outputIdOk("h12") && stopIdOk("h12") && outputIdOk("job3") && stopIdOk("job3") && !outputIdOk("h") && !stopIdOk("x1"), "Output and Stop take a helper's id");
});

/** The page's bgHTML, run on its own (`st`: the page's state). */
function bgHTMLWith(list, st = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // eslint-disable-next-line no-new-func
  return new Function("S", "esc", "bgOutHTML", "call", "draw", "BG_OUT_POLL_MS", "const wfLatest = () => ({ view: new Map() });\n" + "const UI_X = '<svg></svg>', GLS = () => false;\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();")({ background: list, ...st }, esc, () => "", async () => ({}), () => {}, 3000);
}
const LIST = () => [{ id: "job1", desc: "npm run dev", at: Date.now() - 396000 }, { id: "job2", desc: "tail -f server.log", at: Date.now(), monitor: true }, { id: "h1", desc: "Check the payment tests", helper: "agent", at: Date.now() - 134000 }, { id: "h2", desc: "Review", helper: "workflow", at: Date.now(), ended: "failed" }];

test("BH5 the status line: only a blue link, \"N running tasks\", counting commands, monitors, helpers and workflows; \"0 running tasks\" too (2026-12-15)", () => {
  const html = bgHTMLWith(LIST(), { project: { id: "p1" } });
  assert.equal(html, '<div class="cd-bgline"><button type="button" class="cd-bglink" data-bg-panel="1">3 running tasks</button></div>');
  assert.match(bgHTMLWith([{ id: "h1", helper: "agent", at: 1 }], { project: { id: "p1" } }), />1 running task</);
  assert.match(bgHTMLWith([], { project: { id: "p1" } }), />0 running tasks</);
  assert.equal(bgHTMLWith([]), "", "no chat open: no link");
  // (Since 2026-12-15 the link always counts what runs; finished ones are under Show: Finished in the window. bgwin-1215.)
  assert.match(bgHTMLWith([{ id: "h2", helper: "agent", ended: "failed" }], { project: { id: "p1" } }), />0 running tasks</);
});

test("BH5b the Background window: each kind's cards with icon, name, type and time or status; Stop while running; View transcript for helpers", () => {
  const html = bgHTMLWith(LIST(), { project: { id: "p1" }, bgPanel: {}, bgShow: "all" });
  assert.match(html, /role="dialog"[^>]*aria-label="Background"/);
  assert.match(html, /<h2 class="cd-bgp-title">Background<\/h2><button type="button" class="mks-r" data-bg-close="1" aria-label="Close">/);
  assert.doesNotMatch(html, /data-bg-sec=/, "no Running or Finished headings: the Show menu instead");
  const cardsOf = (kind) => bgHTMLWith(LIST(), { project: { id: "p1" }, bgPanel: {}, bgShow: "all", bgKind: kind }).split(/<div id="cdbg-[^"]+" class="cd-bgp-card">/).slice(1); // (each card has its task's id: bg-window-1230)
  const cmd = cardsOf("commands"), mon = cardsOf("monitors"), hel = cardsOf("helpers"), wf = cardsOf("workflows");
  assert.match(cmd[0], /cd-bgp-icon" aria-hidden="true"><svg [\s\S]*m5 7 5\.5 5L5 17[\s\S]*npm run dev<\/div><div class="cd-bgp-meta"><span class="cd-bgp-type">Command<\/span><span class="cd-bgp-when"[^>]*>6m 36s<\/span>/);
  assert.match(mon[0], /cd-bgp-type">Watching</);
  assert.match(hel[0], /cd-bgp-icon" aria-hidden="true"><svg [\s\S]*cx="9\.3"[\s\S]*cd-bgp-type">Helper<\/span><span class="cd-bgp-when"[^>]*>2m 14s<\/span>[\s\S]*data-bg-tr="h1">View transcript/);
  for (const c of [cmd[0], mon[0], hel[0]]) assert.match(c, /class="cd-bgp-stop" data-bg-stop="/);
  assert.match(wf[0], /cd-bgp-type">Team of helpers<\/span><span class="cd-bgp-when">Failed</);
  assert.ok(!wf[0].includes("data-bg-stop") && wf[0].includes("View transcript"));
  assert.ok(!cmd[0].includes("View transcript"));
  assert.match(cmd[0], /data-bg-out="job1" aria-expanded="false">View output</);
  assert.equal(bgHTMLWith(LIST(), { project: { id: "p1" }, bgPanel: {}, bgShow: "running", bgKind: "workflows" }).split('<div class="cd-bgp-card">').length - 1, 0, "Show: Running leaves the failed workflow out");
});

test("BH5c the transcript: titled Helper or Helper team; what it was asked with Show more / Show less; Steps (N), a tool and its argument a line", () => {
  const tr = { id: "h1", loaded: true, prompt: "x".repeat(400), steps: [{ tool: "bash", arg: "npm test" }, { tool: "read", arg: "src/a.js" }], count: 2, helper: "agent", more: false };
  let html = bgHTMLWith(LIST(), { bgPanel: { tr: "h1" }, bgTr: tr });
  assert.match(html, /data-bg-back="1" aria-label="Back to Background"><svg [\s\S]*?<\/button><h2 class="cd-bgp-title">Helper<\/h2>/);
  assert.match(html, /<div class="cd-bgp-h">What it was asked<\/div><div class="cd-bgp-white"><div class="cd-bgp-prompt cut">/);
  assert.match(html, /data-bg-more="1">Show more</);
  assert.match(html, /<div class="cd-bgp-h">Steps \(2\)<\/div>/);
  assert.match(html, /<div class="cd-bgp-step"><b>bash<\/b> <code>npm test<\/code><\/div><div class="cd-bgp-step"><b>read<\/b> <code>src\/a\.js<\/code><\/div>/);
  assert.ok(!/claude/i.test(html), "no Claude names in the page");
  html = bgHTMLWith(LIST(), { bgPanel: { tr: "h1" }, bgTr: { ...tr, more: true } });
  assert.match(html, /cd-bgp-prompt">/); assert.match(html, />Show less</);
  assert.match(bgHTMLWith(LIST(), { bgPanel: { tr: "h2" }, bgTr: { ...tr, id: "h2", helper: "workflow" } }), /cd-bgp-title">Helper team</);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.match(css, /\.cd-bgp \{[^}]*width: 760px/, "as wide as Background, which it is a page of");
  assert.match(css, /\.cd-bgp-card \{[^}]*background: var\(--mks-in\)/);
  assert.match(css, /@media \(max-width: 760px\) \{\n  :is\(#gfApp, #gfGloopyApp\) \.cd-bgp \{[^}]*bottom: 0;/);
});

test("BH5d the machine gives a helper's prompt and steps; the Worker passes them on", async () => {
  const b = { entry: { id: "agent-1", description: "Find", prompt: "Find the config" }, done: false, kind: "agent", promise: new Promise(() => {}) };
  const events = [{ type: "bash", id: "agent-1-c1", tool: "bash", command: "“Find” · ls src\nmore" }, { type: "bash", id: "c9", command: "not its" }, { type: "result", id: "agent-1-c1" }];
  const [row] = S.helpersAdd("p-bh5d", [{ id: "agent-1", b, note: () => null }], Date.now, events);
  assert.deepEqual(S.helperTranscript(row), { prompt: "Find the config", steps: [{ tool: "bash", arg: "ls src" }], count: 1 });
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  // (And by agent id, with the helper's kind and its refused calls: live-bugs-1202c B4.)
  // (Of every id but a command's since 2026-12-30: the random ones of 2026-12-14 were left out.)
  // (In a function of its own since 2027-01-02, as a Mate's helpers are read the same way.)
  const part = routes.slice(routes.indexOf("function helperPartOf("), routes.indexOf("\n}\n", routes.indexOf("function helperPartOf("))); assert.match(part, /\(o\.helper \? \{ helper: String\(o\.helper\)\.slice\(0, 20\) \} : \{\}\), prompt:/);
  assert.equal(routes.split("...helperPartOf(o, want)").length, 3);
  const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.equal((agents.match(/entry\.prompt = String\(prompt \|\| ""\)\.slice\(0, 20_000\);/g) || []).length, 2);
});

test("BH6 CODER_AUTO_BACKGROUND_TASKS: a foreground helper still running after the wait goes on in the background; off by default", async () => {
  assert.equal(A.AUTO_BG_AGENT_MS, 120_000);
  const G = await import("../container/coder-agents.mjs");
  const src = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.match(src, /const auto = !k\.later && Number\(k\.autoBgMs\) > 0;\n    if \(!entry\.background && k\.bg instanceof Map && !k\.isSub && \(auto \|\| canMove\)\)/);
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /autoBgMs: autoBg === true && noBg !== true \? AUTO_BG_AGENT_MS : 0, later,/);
  assert.match(agent, /agentKit\(reply, \{ later: i < calls\.length - 1 \}\)/);
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /CLAUDE_AUTO_BACKGROUND_TASKS: "CODER_AUTO_BACKGROUND_TASKS"/);
  assert.match(server, /t\.autoBg = varOn\(raw\.CODER_AUTO_BACKGROUND_TASKS\);/);
  assert.ok(G);
  // Off by default: a foreground helper is waited for.
  let mainN = 0;
  const send = async (req) => {
    if (isSub(req)) { await new Promise((ok) => setTimeout(ok, 30)); return say("Found."); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { run_in_background: false, description: "Look", prompt: "Look", subagent_type: "Explore" }, "a1")]) : say("ok");
  };
  const r = await A.runCoder(base(send), opts("look"));
  const ans = r.messages.find((m) => m.role === "tool" && m.tool_call_id === "a1");
  assert.ok(ans && !/Async agent launched/.test(String(ans.content)), "waited for in the foreground");
});

test("BH7 a background helper's command moves after 180s, in Claude Code's words; only one that would move at its timeout", async () => {
  assert.equal(A.BG_AGENT_MOVE_S, 180);
  const bgSub = { id: "agent-1", type: "Explore", background: true };
  assert.equal(A.moveEarlyS(bgSub, { timeoutS: 600 }), true);
  assert.equal(A.moveEarlyS(bgSub, { timeoutS: 120 }), false, "its timeout comes first");
  assert.equal(A.moveEarlyS(bgSub, { timeoutS: 600, inBg: true }), false);
  assert.equal(A.moveEarlyS(bgSub, { timeoutS: 600, monitor: true }), false);
  assert.equal(A.moveEarlyS(bgSub, { timeoutS: 600, sleep: true }), false);
  assert.equal(A.moveEarlyS({ id: "agent-1", type: "Explore" }, { timeoutS: 600 }), false, "a foreground helper's");
  assert.equal(A.moveEarlyS(null, { timeoutS: 600 }), false, "the chat's own");
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /"Command was moved to the background \(ID: " \+ \(job \|\| "\?"\) \+ "\) after running for " \+ Number\(r\.movedAfterS\) \+ "s\. Output is being written to: "/);
  // The machine: a command given moveAfterS goes to the background then, not at its timeout.
  const r = await S.execIn("/tmp", "sleep 3; echo done", 30, { uid: null, gid: null, bgDir: "/tmp/coder-bh7", moveAfterS: 1 });
  assert.equal(r.background, true);
  assert.equal(r.movedAfterS, 1);
  assert.equal(r.timedOut, false);
});
