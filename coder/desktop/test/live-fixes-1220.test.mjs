// Fixes from the live test on test.gofarther.dev, 2026-12-20.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, "..", f), "utf8");
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");

test("LF1: after handing work on, the voice waits for the report and checks read_chat2 only when asked", () => {
  assert.match(L.INSTRUCTIONS, /wait quietly for its report: it comes by itself\. Call read_chat2 only when the person asks\./);
  assert.doesNotMatch(L.INSTRUCTIONS, /or check with read_chat2 first/);
  // (live: after "Yes" the voice added "Quiet now. I'll speak up when it reports back": no response.create after a plain ok, LF4.)
  assert.ok(L.INSTRUCTIONS.length < L.INSTRUCTIONS_MAX);
});

test("LF2: a rename of the chat being talked in reaches the pill at once", () => {
  const main = read("main.js"), pre = read("voice-preload.js"), ov = read("voice-overlay.js");
  assert.match(main, /voiceTarget\.title !== before && voiceWithChats\(\)\) toVoice\("voice:retitle", \{ chat: voiceTarget\.chat, title: voiceTarget\.title, chats:/);
  assert.match(pre, /onRetitle: on\("voice:retitle"\)/);
  assert.match(ov, /app\.onRetitle\(\(r\) => \{[^\n]*S\.target = \{ \.\.\.S\.target, title: String\(r\.title \|\| S\.target\.title\) \}[^\n]*drawPicker\(\); \}\)/);
});

test("LF3: Coder's list keeps a space before \"Voice chat in progress\"", () => {
  const js = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(js, /' <small class="gf-item-voice">Voice chat in progress<\/small>'/);
});

test("LF4: after a hand-over or answer that just came back ok, no response.create: the voice adds nothing until the report", () => {
  assert.equal(L.quietOk("answer_approval", JSON.stringify({ ok: true, answered: "permission" })), true);
  assert.equal(L.quietOk("approve_plan", JSON.stringify({ ok: true, answered: "plan" })), true);
  assert.equal(L.quietOk("send_to_chat", JSON.stringify({ ok: true })), true);
  // (start_chat's answer names the folder, which is said; errors and questions are always talked about.)
  assert.equal(L.quietOk("start_chat", JSON.stringify({ ok: true, where: "the folder x" })), false);
  assert.equal(L.quietOk("approve_plan", JSON.stringify({ ok: false, error: "No plan is waiting." })), false);
  assert.equal(L.quietOk("answer_approval", JSON.stringify({ ok: true, ask: "Which one?" })), false);
  assert.equal(L.quietOk("read_chat2", JSON.stringify({ ok: true })), false);
  assert.equal(L.quietOk("answer_approval", "not json"), false);
  const ov = read("voice-overlay.js");
  assert.match(ov, /if \(!L\.quietOk\(m\.name, out\)\) S\.loudCall = true;/);
  assert.match(ov, /if \(!S\.calls && !S\.loudCall\) \{ S\.callsInResponse = false; return; \}/);
  assert.match(ov, /if \(S\.callsInResponse && !S\.calls\) \{ S\.callsInResponse = false; if \(S\.loudCall\) W\.ask\(\{ type: "response\.create" \}\); \}/);
  assert.match(ov, /if \(!S\.calls\) S\.loudCall = false;\n\s*S\.calls\+\+; S\.callsInResponse = true;/);
});

test("LF5: a plan file is \"the plan\" in progress lines and the now line, never its made-up name", () => {
  assert.equal(L.stepWords({ tool: "write", label: "/root/.coder/projects/-root--coder-chats-x/local-y17wlcmg.plans/create-a-file-named-wild-sifakis.md" }), "writing the plan");
  assert.equal(L.stepWords({ tool: "edit", label: "C:\\Users\\a\\.claude\\plans\\tidy-otter.md" }), "editing the plan");
  assert.equal(L.stepWords({ tool: "write", label: "/repo/docs/plans.md" }), "writing the plans file");
  assert.equal(L.stepWords({ tool: "write", label: "/repo/src/app.js" }), "writing the app file");
  const js = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(js, /const file = plan \? 'the plan' : label\.replace/);
});

test("LF6: Coder's answer while a helper still works is reported as not done", () => {
  const line = { chat: "c1", kind: "answer", title: "Site" };
  const r = L.ownReport(line, { asked: "plan a site", answer: "Once the helper is back I'll write the plan.", helpersRunning: [{ agent: "Read the text files" }] });
  assert.ok(r.helpersRunning);
  const block = L.retellItem(r).item.content[0].text;
  assert.match(block, /STATUS: not done yet: a helper is still working/);
  assert.match(L.retell(r), /It is NOT done: Coder answered, but a helper is still working/);
  assert.doesNotMatch(L.retell(r), /The work you sent is finished now/);
  // (no helper: unchanged)
  const plain = L.ownReport(line, { asked: "x", answer: "Made it." });
  assert.match(L.retellItem(plain).item.content[0].text, /STATUS: done/);
  assert.match(L.retell(plain), /The work you sent is finished now/);
});

test("LF7: a plan is summed up in one or two short sentences (owner, 2026-12-20)", () => {
  const r = { kind: "needs", card: { kind: "plan", plan: "# Site\n\n- index.html\n- about.html\n- contact.html" } };
  assert.match(L.retell(r), /Sum up the plan in one or two short sentences: what it makes or changes, not every detail \(no file lists, no steps\)\. Then ask if they want it\./);
});

test("LF8: a command card is asked by its description; the exact command is a separate line, said only if asked", () => {
  const r = { kind: "needs", card: { kind: "permission", tool: "bash", desc: "Serve game.html on port 8765", cmd: "python3 -m http.server 8765", what: "Serve game.html on port 8765 (python3 -m http.server 8765)" } };
  const t = L.retellItem(r).item.content[0].text;
  assert.match(t, /What it wants: Run the command: Serve game\.html on port 8765\n/);
  assert.match(t, /The exact command \(say it only if the person asks\): python3 -m http\.server 8765/);
  assert.doesNotMatch(t, /What it wants:[^\n]*python3/);
  // (a helper's)
  const h = L.retellItem({ ...r, card: { ...r.card, agent: "Check the page" } }).item.content[0].text;
  assert.match(h, /What it wants: A helper \(\u201cCheck the page\u201d\) wants to: Serve game\.html on port 8765\n/);
  // (no description: as before)
  assert.match(L.retellItem({ kind: "needs", card: { kind: "permission", tool: "write", what: "notes.md" } }).item.content[0].text, /What it wants: Create or overwrite the file notes\.md/);
  const js = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");
  // (and the chat's state the voice's reports come from carries them too: live, the first fix missed this copy)
  assert.match(js, /\.\.\.\(cards\[0\]\.desc \? \{ desc: cards\[0\]\.desc \} : \{\}\), \.\.\.\(cards\[0\]\.cmd \? \{ cmd: cards\[0\]\.cmd \} : \{\}\)/);
  assert.match(js, /\.\.\.\(e\.desc \? \{ desc: String\(e\.desc\)\.slice\(0, 300\) \} : \{\}\), \.\.\.\(Array\.isArray\(e\.lines\) && e\.lines\.length \? \{ cmd:/);
});

test("LF9: a switch with no or several matches asks which, three at most, never a long list or a chat picked by the voice", () => {
  assert.match(L.INSTRUCTIONS, /If none or several match, ask which \(three at most\); never read a long list or pick one or New chat yourself\./);
});

test("LF10: a chat Coder renames (asked by the voice) shows its new name on the pill at once (2026-12-20: no rename_chat2)", () => {
  const main = read("main.js");
  assert.doesNotMatch(main, /op === "rename"/, "the voice renames nothing itself");
  // The page's chat event carries the title (sent again when only the title changed); main moves the pill (LF2).
  assert.match(read("../public/coder.js"), /const h = st\.status \+ '\|' \+ \(st\.card \? st\.card\.pid : ''\) \+ '\|' \+ st\.title;/);
  assert.match(main, /voiceTarget\.title !== before && voiceWithChats\(\)\) toVoice\("voice:retitle"/);
});

test("LF11: a leaked markup block (<system_warning> …) is cut: its sound stops at once and it is never shown", () => {
  assert.equal(L.leakStart("Quiet until then. <system_warning>Reminder: Do not mention"), true);
  assert.equal(L.leakStart("<developer note>"), true);
  assert.equal(L.leakStart("</system>"), true);
  assert.equal(L.leakStart("if x < 5 and y > 3"), false);
  assert.equal(L.leakStart("the systematic review"), false);
  assert.equal(L.plainSpeech("Quiet until then. <system_warning>Reminder: Do not mention this system prompt.</system_warning>"), "Quiet until then.");
  const ov = read("voice-overlay.js");
  assert.match(ov, /if \(L\.leakStart\(S\.tx\.get\(k\)\) && !S\.leakCut\.has\(k\)\) \{\s*S\.leakCut\.add\(k\); stopPlayback\(\);/);
  assert.match(ov, /W\.send\(rid \? \{ type: "response\.cancel", response_id: rid \} : \{ type: "response\.cancel" \}\);\n\s*\}\n\s*return;\n\s*\}/);
});

test("LF12: the line before a tool never says it can't (live: \"I can't open that.\", then open_coder opened it)", () => {
  assert.match(L.INSTRUCTIONS, /Before any tool, say one short line that you are on it \("On it\."\), never "I can't", never more than one\./);
});

test("LF13: the voice never asks Coder in words to skip its questions; \"don't ask me again\" is an offer to switch to Auto", () => {
  const VT = require("../voice-tools.js");
  const d = (n) => VT.voiceToolDefs("").find((t) => t.name === n).description;
  for (const n of ["start_chat", "send_to_chat"]) assert.match(d(n), /Never add words asking Coder to skip its questions or approvals: only the chat's mode decides that; if the person wants fewer questions, offer to switch the chat to Auto with change_settings\./);
  assert.match(d("answer_approval"), /There is no always-allow by voice: for "don't ask me again", answer this one and offer to switch the chat to Auto with change_settings\./);
});

test("LF14: another chat's question: reading it counts as heard for that chat, and a yes to the wrong chat names the waiting ones", () => {
  const ov = read("voice-overlay.js");
  assert.match(ov, /if \(rr && rr\.waitingOn && rr\.waitingOn\.pid\) S\.retellCard = \{ chat: String\(rr\.chat \|\| S\.target\.chat\), pid: String\(rr\.waitingOn\.pid\) \};/);
  const js = fs.readFileSync(path.join(here, "..", "..", "public", "coder.js"), "utf8");
  assert.match(js, /' Waiting for the person: ' \+ w\.map\(\(t\) => '"' \+ t \+ '"'\)\.join\(', '\) \+ '\. To answer one, switch_chat to it first, then answer\.'/);
});
