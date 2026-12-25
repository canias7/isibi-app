// PUSHNOTIFICATION, HONEST (2026-12-09, docs/owner-notes.md): Coder's notify reports what really happened, as Claude Code's
// PushNotificationOutput does: localSent only when the page showed it, else disabledReason config_off, user_present or
// no_transport. The page tells the local runner through /answer, choice "notified". The description says only what is true
// in a local chat (no phone, no 3-a-job limit).
//   PN1  the facts and the reply for each case
//   PN2  the description: local only, nothing of the cloud
//   PN3  the real local runner: the page's word reaches the tool's reply; no word in time is no_transport
//   PN4  the page: config_off, then user_present, then no_transport, else shown; the notify step is answered once
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as A from "../container/coder-agent.mjs";
import * as RUN from "../container/coder-local.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("PN1 the facts and the reply: localSent only when shown, a reason otherwise", () => {
  const shown = A.notifyFacts("hi", { localSent: true });
  assert.equal(shown.localSent, true); assert.equal(shown.pushSent, false); assert.ok(shown.sentAt); assert.equal(shown.disabledReason, undefined);
  assert.match(A.notifyReply(shown), /^ok: shown as a desktop notification/);
  for (const why of ["config_off", "user_present", "no_transport"]) {
    const f = A.notifyFacts("hi", { localSent: false, disabledReason: why });
    assert.deepEqual(f, { message: "hi", pushSent: false, localSent: false, disabledReason: why });
    assert.match(A.notifyReply(f), /^not shown as a desktop notification: /);
  }
  assert.equal(A.notifyFacts("hi", null).disabledReason, "no_transport", "no page answered");
  assert.equal(A.notifyFacts("hi", { localSent: false, disabledReason: "bogus" }).disabledReason, "no_transport");
  assert.equal(A.notifyFacts("hi", null, { acking: false }).disabledReason, "no_transport");
  assert.match(A.notifyReply(A.notifyFacts("x", { localSent: false, disabledReason: "user_present" })), /looking at this chat/);
  assert.match(A.notifyReply(A.notifyFacts("x", { localSent: false, disabledReason: "config_off" })), /turned off/);
});

test("PN2 the description says only what is true locally", () => {
  const d = A.STOCK_TOOLS.get("notify").function.description;
  assert.doesNotMatch(d, /phone|at most 3|a job;/i);
  assert.match(d, /desktop notification on this computer/);
  assert.match(d, /under 200 characters/);
  assert.doesNotMatch(AGENT, /at most 3 notifications a job/);
  assert.doesNotMatch(d, /Claude|Anthropic/);
});

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });

async function oneNotify(answer) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pn1209-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(home); mkdirSync(proj);
  const sent = [];
  let i = 0;
  const steps = [callTool("notify", { message: "Tests done", status: "proactive" }, "nt1"), say("Done.")];
  const send = async (req) => { sent.push(req); return steps[Math.min(i++, steps.length - 1)]; };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: { PATH: process.env.PATH }, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  const project = "local-pn1209";
  try {
    assert.equal((await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, text: "go", mode: "default" })).status, 200);
    let st = null, ev = null;
    for (let k = 0; k < 400 && !ev; k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; ev = (st.events || []).find((e) => e.type === "notify"); if (!ev) await sleep(20); }
    assert.ok(ev && /^n[0-9a-z]{4,30}$/.test(ev.nid), "the notify step carries its id");
    assert.equal(ev.text, "Tests done");
    if (answer) assert.deepEqual((await r.call("POST", "/answer", { project, pid: ev.nid, choice: "notified", ...answer })).body, { ok: true });
    for (let k = 0; k < 600 && !(st && st.result); k++) { await sleep(20); st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; }
    assert.ok(st.result, "the turn ends");
    const msgs = sent[sent.length - 1].messages || [];
    return String((msgs.find((m) => m.role === "tool" && m.tool_call_id === "nt1") || {}).content || "");
  } finally { try { await r.close?.(); } catch { /* gone */ } rmSync(top, { recursive: true, force: true }); }
}

test("PN3 the real local runner: the page's word is the tool's reply; a bad answer is refused; no word is no_transport", async () => {
  assert.match(await oneNotify({ localSent: true }), /^ok: shown as a desktop notification/);
  assert.match(await oneNotify({ localSent: false, disabledReason: "user_present" }), /owner is looking at this chat/);
  assert.match(await oneNotify({ localSent: false, disabledReason: "config_off" }), /notifications are turned off/);
  assert.match(await oneNotify(null), /could not show it/, "no page answered in time");
});

test("PN4 the page: the verdict's order, and each notify answered to the runner, not shown twice", () => {
  const src = PAGE.slice(PAGE.indexOf("function notifyVerdict("), PAGE.indexOf("function ltNotifyAck("));
  const notifyVerdict = new Function(src + "; return notifyVerdict;")();
  const ok = { decides: true, localOn: true, viewing: false, desktop: true, canShow: true, permission: "granted" };
  assert.equal(notifyVerdict(ok), "");
  assert.equal(notifyVerdict({ ...ok, decides: false, viewing: true }), "config_off");
  assert.equal(notifyVerdict({ ...ok, localOn: false }), "config_off");
  assert.equal(notifyVerdict({ ...ok, viewing: true, permission: "denied" }), "user_present");
  assert.equal(notifyVerdict({ ...ok, permission: "default" }), "no_transport");
  assert.equal(notifyVerdict({ ...ok, desktop: false }), "no_transport");
  assert.match(PAGE, /for \(const e of fresh\) if \(e && e\.type === 'notify' && e\.nid\) ltNotifyAck\(run, e\);/);
  assert.match(PAGE, /for \(const e of fresh\) if \(!\(e && e\.type === 'notify' && e\.nid\)(?: && !\(run\.quietBefore [^\n]*?\))?\) stepNotify\(e, run\.id, name, info\);/);
  assert.match(PAGE, /ltCall\(run\.id, 'POST', '\/answer', \{ pid: e\.nid, choice: 'notified', localSent: !!shown, \.\.\.\(shown \? \{\} : \{ disabledReason: why \|\| 'no_transport' \}\) \}\)/);
  assert.match(PAGE, /return true;\n    \} catch \(e\) \{ return false; \}/, "showLocal says whether it showed");
});

test("PN9 a chat covered by another screen is not being looked at: New chat, Pages, Schedule, Settings (2026-12-22: its notifications were kept back there, a waiting card's too)", () => {
  const at = PAGE.indexOf("const chatOnScreen = "), src = PAGE.slice(at, PAGE.indexOf("\n", PAGE.indexOf("const ltViewing = ", at)));
  const make = (phase, cur, focus = true, vis = "visible", list = null) => new Function("S", "PAGE", "ltOn", "document", "PHU", "const isGloopyChat = () => false; " + src + "; return { ltViewing, chatOnScreen };")({ phase, project: { id: "a", where: "local" } }, { cur }, (id) => id === "a", { visibilityState: vis, hasFocus: () => focus }, () => (list === null ? null : { listOpen: () => list }));
  assert.equal(make("chat", null).ltViewing("a"), true, "the chat itself, in front");
  assert.equal(make("chat", null).ltViewing("b"), false, "another chat");
  assert.equal(make("pick", null).ltViewing("a"), false, "New chat is open");
  assert.equal(make("chat", {}).ltViewing("a"), false, "Pages, Schedule or Settings is open over it");
  assert.equal(make("chat", null, false).ltViewing("a"), false, "the window is not in front");
  // (On a phone the list covers the chat, 2026-12-25.)
  assert.equal(make("chat", null, true, "visible", true).ltViewing("a"), false, "a phone, on its list");
  assert.equal(make("chat", null, true, "visible", false).ltViewing("a"), true, "a phone, in the chat");
  assert.equal(make("pick", null).chatOnScreen(), "", "the chat list's own look uses the same");
  assert.match(PAGE, /openId: chatOnScreen\(\), focused: document\.hasFocus\(\)/);
});
