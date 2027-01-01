// THE LIVE TEST OF 2026-11-30 (docs/screens/live-1130b-*.png): its bugs, each reproduced here, then fixed. No paid call:
// the model is stubbed.
// 1. A background helper's steps stay in its transcript; it always delivers a notification; the wake still fires when it
//    ends while the chat is saving.
// 2. The Background tasks panel's Finished section: finished shells and monitors (newest 50), failed or stopped helpers.
// 3. A site card's "Always allow" is taken as an answer (it was read as none, so the site was refused).
// 4. Open in chat and Copy link: the link is waited for and tried again, and a click lost to a redraw still acts.
import { test } from "node:test";
import { appsSaid } from "../container/coder-mcperr.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const A = await import("../container/coder-agent.mjs");
const AG = await import("../container/coder-agents.mjs");
const S = await import("../container/server.mjs");
const R = await import("../src/coder-routes.mjs");
const P = await import("../container/coder-park.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/live1130b";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "live1130b", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const agentSrc = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");

test("LF1 a background helper's refused command stays in its transcript, not the main chat; its notification still comes", async () => {
  let subN = 0, mainN = 0;
  const send = async (req) => {
    if (isSub(req)) { subN++; return subN === 1 ? say("", [call("bash", { command: "dd if=x of=/dev/sda" }, "s1")]) : say(""); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { subagent_type: "general-purpose", description: "Wait a minute", prompt: "Run sleep 60, then say done." }, "a1")]) : say("Started a helper.");
  };
  const events = [];
  let handed = null;
  const r = await A.runCoder(base(send, { emit: (e) => events.push(e), helpersAfter: (l) => { handed = l; } }), opts("start a helper"));
  assert.equal(r.status, "done");
  assert.ok(handed && handed.length === 1);
  const rows = S.helpersAdd("p-lf1", handed, Date.now, events);
  await handed[0].b.promise;
  await new Promise((ok) => setTimeout(ok, 5));
  // Not in the main chat: no step of the helper's ("<its id>-…"), nor its refusal. (A refused command; until 2026-12-20 a long sleep, which now runs: Claude Code 2.1.349.)
  assert.match(handed[0].id, /^a[0-9a-f]{16}$/);
  assert.ok(handed[0].b.entry.steps.every((e) => e.id.startsWith(handed[0].id + "-")), "its steps carry its id");
  assert.equal(events.filter((e) => typeof e.id === "string" && e.id.startsWith(handed[0].id + "-")).length, 0, "no helper step in the chat");
  assert.ok(!JSON.stringify(events).includes("writes straight to a device"));
  // In its transcript.
  const tr = S.helperTranscript(rows[0]);
  assert.ok(tr.count >= 1);
  assert.match(tr.steps[0].arg, /dd if=x/);
  assert.ok(handed[0].b.entry.steps.some((e) => e.type === "result" && /writes straight to a device/.test(String(e.output))));
  // Its notification, though it wrote no final answer: what happened and its last step's result.
  const news = S.takeHelperNews("p-lf1");
  assert.equal(news.length, 1);
  assert.ok(news[0].text.includes("<task-id>" + handed[0].id + "</task-id>"));
  assert.match(news[0].text, /ended without a final answer/);
  assert.match(news[0].text, /writes straight to a device/);
  assert.ok(!news[0].text.includes("(no report)"));
});

test("LF1b taggedEmit: a background agent's steps go to its own list (capped); cards still reach the owner; a foreground's show", () => {
  const out = [], own = { background: () => true, steps: [] };
  const em = AG.taggedEmit((e) => out.push(e), "agent-1-", "Look", own);
  em({ type: "bash", id: "c1", command: "ls" });
  em({ type: "result", id: "c1", code: 0, output: "x" });
  em({ type: "permission", id: "c2", why: "w" });
  assert.equal(own.steps.length, 2);
  assert.equal(own.steps[0].id, "agent-1-c1");
  assert.deepEqual(out.map((e) => e.type), ["permission"]);
  for (let i = 0; i < AG.STEPS_KEPT + 5; i++) em({ type: "bash", id: "n" + i, command: "x" });
  assert.equal(own.steps.length, AG.STEPS_KEPT);
  // (What it did in the person's apps is kept all the same, 2026-12-30: a run stopped after many steps must still say what was sent.)
  em({ type: "bash", id: "m1", tool: "connector", verb: "Used", command: "Mail: send" }); em({ type: "result", id: "m1", code: 0, output: "sent" });
  for (let i = 0; i < AG.STEPS_KEPT + 5; i++) em({ type: "bash", id: "o" + i, command: "x" });
  assert.equal(own.steps.length, AG.STEPS_KEPT); assert.match(appsSaid(own.steps).join(), /not undone: “Look” · Mail: send/);
  const fg = [];
  AG.taggedEmit((e) => fg.push(e), "agent-2-", "Fg", { background: () => false, steps: [] })({ type: "bash", id: "c1", command: "ls" });
  assert.equal(fg.length, 1);
  assert.match(AG.noAnswerReport({ status: "stopped", messages: [] }), /status: stopped/);
});

test("LF1c the wake: a 409 while the chat saves is tried again (not given up after 12); a helper's times hold the machine", async () => {
  const project = "p-lf1c";
  S.noteWake(project, { url: "https://gofarther.test", chat: "u/c", turn: "3", pass: "pp" });
  const b = { entry: { id: "agent-1", description: "x" }, done: false, kind: "agent" };
  b.promise = Promise.resolve().then(() => { b.done = true; b.out = { code: 0, text: "ok" }; });
  S.helpersAdd(project, [{ id: "agent-1", b, note: () => ({ id: "agent-1", kind: "agent", ok: true, usage: [], text: "<task-notification>\n<status>completed</status>\n</task-notification>" }) }]);
  await b.promise; await new Promise((ok) => setTimeout(ok, 5));
  let status = 409, calls = 0;
  const fetchFn = async () => { calls++; return { status }; };
  const turnsOf = new Map();
  let now = 1e13;
  for (let i = 0; i < 20; i++) { await Promise.all(S.wakeIdle(fetchFn, { now: (now += 6000), turnsOf })); }
  assert.ok(calls >= 20, "still tried while saving: " + calls);
  status = 200;
  await Promise.all(S.wakeIdle(fetchFn, { now: (now += 6000), turnsOf }));
  const n = calls;
  await Promise.all(S.wakeIdle(fetchFn, { now: (now += 6000), turnsOf }));
  assert.equal(calls, n, "once woken, not again for the same news");
  assert.equal(S.WAKE_SAVING_TRIES, 120);
  // The machine's busy state counts the untold helper's time; the turn's result says it, and the Worker watches the chat then.
  const st = S.busyState(new Map(), Date.now() + 10_000, new Map());
  assert.ok(st.untold >= 1 && st.untoldMs >= 9_000);
  assert.match(server, /hooksRunning: rewakeHooksOf\(project\), untold: untoldOf\(project\)\.length \+ helperNewsOf\(project\)\.length,/);
  assert.match(routes, /Number\(s\.result\.hooksRunning\) > 0 \|\| Number\(s\.result\.untold\) > 0\) await watchBackground\(/);
  S.takeHelperNews(project);
});

/** The page's bgHTML, run on its own. */
function bgHTMLWith(list, st = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // eslint-disable-next-line no-new-func
  return new Function("S", "esc", "bgOutHTML", "call", "draw", "BG_OUT_POLL_MS", "const UI_X = '<svg></svg>', GLS = () => false, wfLatest = () => ({ view: new Map() });\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();")({ background: list, ...st }, esc, () => "", async () => ({}), () => {}, 3000);
}

test("LF2 finished shells and monitors are kept (newest 50) and listed under Finished N, with failed or stopped helpers", () => {
  for (let i = 1; i <= 55; i++) S.finishedAdd("p-lf2", { id: "job" + i, desc: "cmd " + i, command: "cmd " + i, at: i, ended: "completed" });
  const f = S.finishedOf("p-lf2");
  assert.equal(S.FINISHED_MAX, 50);
  assert.equal(f.length, 50);
  assert.equal(f[0].id, "job55", "newest first");
  // A background command that ends is recorded.
  S.JOBS.set(999001, { project: "p-lf2b", id: "job7", pid: 999001, desc: "sleep 120", command: "sleep 120", at: 1, monitor: false, stopping: "" });
  S.jobEnded(999001, null, "stopped by the owner");
  S.JOBS.delete(999001);
  assert.deepEqual(S.finishedOf("p-lf2b").map((x) => [x.id, x.ended]), [["job7", "stopped"]]);
  // The Worker passes them on, checked.
  assert.deepEqual(R.finishedListOf([{ id: "job1", desc: "npm test", ended: "completed", monitor: true }, { id: "evil", ended: "completed" }, { id: "job2", ended: "weird" }]).map((x) => [x.id, x.ended, !!x.monitor]), [["job1", "completed", true]]);
  assert.match(routes, /finishedMerge\(st\.finished, now\.finished\)/);
  assert.match(server, /background: bgRowsOf\(project\), untold: untoldOf\(project\)\.length \+ helperNewsOf\(project\)\.length, finished: finishedOf\(project\),/);
  // The panel: nothing running, but finished ones: "Finished 3" and no "No background tasks".
  // (Since 2026-12-15: the Background window's Show: Finished, each under its kind. bgwin-1215.)
  const st = { project: { id: "p1" }, bgPanel: {}, bgShow: "finished", bgFinished: [{ id: "job1", desc: "sleep 120", ended: "stopped" }, { id: "job2", desc: "tail -f log", monitor: true, ended: "completed" }] };
  const one = (kind) => bgHTMLWith([{ id: "h2", helper: "agent", desc: "Find the cart", ended: "failed" }], { ...st, bgKind: kind });
  let html = one("helpers");
  assert.match(html, /Find the cart/);
  assert.match(html, /cd-bgw-n some">1<\/span><\/button><button type="button" class="cd-bgw-kind" data-bg-kind="workflows"/);
  html = one("commands") + one("monitors");
  assert.match(html, /sleep 120[\s\S]*cd-bgp-type">Command<\/span><span class="cd-bgp-when">Stopped</);
  assert.match(html, /tail -f log[\s\S]*cd-bgp-type">Watching<\/span><span class="cd-bgp-when">Completed</);
  assert.ok(!/data-bg-stop="job1"/.test(html), "no Stop on a finished one");
});

test("LF3 a site card's Always allow is an answer (it was read as none, refusing the site); a parked one keeps it", () => {
  assert.match(agentSrc, /\|\| \(a\.choice === "forever" && card && card\.keep === true\)(?: \|\| \(a\.choice === "clean" [^?]*\))?\) \? a\.choice : "none"/);
  assert.deepEqual(P.parkAnswer("permission", { choice: "forever" }), { choice: "forever", comment: "" });
  // The live caller passes addRule, so the card offers it, and its answer saves Browser(domain:…).
  assert.match(agentSrc, /siteRule: \(host\) => browserSiteDecision\(host, ownRules\), addRule,/);
  const chrome = readFileSync(new URL("../container/coder-chrome.mjs", import.meta.url), "utf8");
  assert.match(chrome, /if \(got === "forever" && typeof ctx\.addRule === "function"\) ctx\.addRule\("Browser\(domain:" \+ host \+ "\)"\);/);
});

test("LF4 Open in chat: the link is tried again before an error, and a click lost to a redraw still acts", async () => {
  const start = page.indexOf("  const PAGE_LINK_TRIES");
  const end = page.indexOf("  // OPEN IN CHAT AND COPY LINK, ALWAYS");
  let n = 0;
  const S0 = { project: { id: "c1" } };
  const callFn = async () => (++n < 3 ? { status: 409, data: { error: "saving" } } : { status: 200, data: { link: "https://gofarther.dev/page/abcdefghijklmnopqrstuv" } });
  // eslint-disable-next-line no-new-func
  const pageLinkOf = new Function("S", "call", "draw", "GLOOPY", "pageLinkOk", page.slice(start, end) + "\nreturn pageLinkOf;")(S0, callFn, () => {}, false, (u) => /^https:\/\/[^/]+\/page\/[A-Za-z0-9]{22}$/.test(String(u)));
  const u = await pageLinkOf("pg1", { waitMs: 1 });
  assert.equal(u, "https://gofarther.dev/page/abcdefghijklmnopqrstuv");
  assert.equal(n, 3);
  assert.equal(await pageLinkOf("pg1"), u, "kept");
  assert.equal(n, 3);
  // One document listener: a press remembered, its release acts when the button was drawn again meanwhile.
  assert.match(page, /document\.addEventListener\('pointerup', \(\) => \{ const a = pageArm; if \(a && !a\.el\.isConnected/);
  assert.ok(!page.includes("on('[data-page-winid]', 'click'"), "no per-draw listener left to lose the click");
});
