// 2026-12-15, the owner approved five things, each built the way Claude Code does it (docs: output-styles, interactive-mode,
// sub-agents, commands, settings):
//   OS  output styles: /output-style (picker and by name), the outputStyle setting, built-in Explanatory and Learning, style
//       files in .coder/output-styles/ and ~/.coder/output-styles/ (keep-coding-instructions), plugin styles. Default is Coder's
//       behaviour exactly: the system prompt unchanged. A change mid-chat is a note in the conversation, so the prompt (and its
//       cache) stays.
//   BF  /btw's Fork: a button and the f key turn the side question and its answer into a background helper.
//   BH  /btw about a helper: with a helper's transcript open, /btw answers from it, in that helper's own thread.
//   HN  a finished helper's name can be given to a new one; the name reaches the newest; a send meant for the old one is refused.
//   NC  new commands: /fewer-permission-prompts, /update-config, /debug, /dataviz (bundled skills) and /list-agents (/peers).
// The model is stubbed everywhere: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { screensDir } from "./shots.mjs";

const OS = await import("../container/coder-output-styles.mjs");
const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const MS = await import("../container/coder-more-skills.mjs");
const SV = await import("../container/server.mjs");
const RUN = await import("../container/coder-local.mjs");
const SUM = await import("../src/coder-summary.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const DOCKER = readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8");
const DOCS = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.SHOTS_1215 || screensDir();

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const ROOT = "/work/shop";
const deps = (seen) => ({ send: async (req) => { seen.push(req); return say("ok"); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, where: (p) => p, ask: async () => ({ choice: "yes" }) });
const tmp = (p) => mkdtempSync(join(tmpdir(), "s1215-" + p + "-"));

// ── OS: output styles ──

test("OS1 the list: Default, then the built-in Explanatory and Learning; Default adds nothing", () => {
  const list = OS.readOutputStyles({});
  assert.deepEqual(list.map((s) => s.name), ["Default", "Explanatory", "Learning"]);
  assert.equal(list[0].text, "");
  const ex = list.find((s) => s.name === "Explanatory"), le = list.find((s) => s.name === "Learning");
  assert.equal(ex.keepCoding, true);
  assert.equal(le.keepCoding, true);
  assert.match(ex.text, /Insight/);
  assert.match(le.text, /TODO\(human\)/);
  for (const s of list) assert.doesNotMatch(s.name + s.description + s.text, /Claude|Anthropic/);
  assert.equal(OS.styleForTurn(OS.activeOutputStyle({})), null, "no setting: Default, nothing sent");
});

test("OS2 style files: the project's (nearest folder) over the owner's over a built-in; frontmatter as the reference's; plugin styles are named plugin:name", () => {
  const home = tmp("home"), repo = join(home, "shop");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(join(repo, "web", ".coder", "output-styles"), { recursive: true });
  mkdirSync(join(repo, ".coder", "output-styles"), { recursive: true });
  mkdirSync(join(home, ".coder", "output-styles"), { recursive: true });
  try {
    writeFileSync(join(home, ".coder", "output-styles", "terse.md"), "---\nname: Terse\ndescription: Short answers\n---\nANSWER IN ONE LINE (USER).\n");
    writeFileSync(join(repo, ".coder", "output-styles", "terse.md"), "---\nname: Terse\ndescription: The project's\nkeep-coding-instructions: true\n---\nANSWER IN ONE LINE (PROJECT ROOT).\n");
    writeFileSync(join(repo, "web", ".coder", "output-styles", "terse.md"), "---\nname: Terse\n---\nANSWER IN ONE LINE (NEAREST).\n");
    writeFileSync(join(repo, ".coder", "output-styles", "Explanatory.md"), "---\nname: Explanatory\ndescription: Ours\n---\nOUR EXPLANATORY.\n");
    writeFileSync(join(repo, ".coder", "output-styles", "nameless.md"), "---\ndescription: no name here\n---\nNAMELESS BODY.\n");
    const plug = join(home, "plug");
    mkdirSync(join(plug, "output-styles"), { recursive: true });
    writeFileSync(join(plug, "output-styles", "pirate.md"), "---\nname: pirate\ndescription: Arr\n---\nTALK LIKE A PIRATE.\n");
    const list = OS.readOutputStyles({ folder: join(repo, "web"), home, plugins: [{ id: "fun@m", root: plug, enabled: true }] });
    const by = Object.fromEntries(list.map((s) => [s.name, s]));
    assert.match(by.Terse.text, /NEAREST/, "the nearest folder wins");
    assert.equal(by.Terse.keepCoding, false, "no keep-coding-instructions: false, as the reference's default");
    assert.match(by.Explanatory.text, /OUR EXPLANATORY/, "a project style replaces a built-in one of the same name");
    assert.ok(by.nameless, "no name in the frontmatter: named after the file");
    assert.equal(by["fun:pirate"].source, "plugin");
    assert.equal(list.filter((s) => s.name.toLowerCase() === "terse").length, 1);
    // A plugin that forces its style wins over the setting.
    writeFileSync(join(plug, "output-styles", "pirate.md"), "---\nname: pirate\nforce-for-plugin: true\n---\nTALK LIKE A PIRATE.\n");
    const act = OS.activeOutputStyle({ folder: repo, home, plugins: [{ id: "fun@m", root: plug, enabled: true }] });
    assert.equal(act.style.name, "fun:pirate");
    assert.equal(act.forced, true);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("OS3 the setting: .coder/settings.local.json over .coder/settings.json over ~/.coder/settings.json; saving keeps the file's other settings; a name not found is Default", () => {
  const home = tmp("home"), repo = join(home, "shop");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(join(repo, ".coder"), { recursive: true });
  mkdirSync(join(home, ".coder"), { recursive: true });
  try {
    writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ outputStyle: "Learning" }));
    assert.equal(OS.activeOutputStyle({ folder: repo, home }).style.name, "Learning");
    writeFileSync(join(repo, ".coder", "settings.json"), JSON.stringify({ outputStyle: "Explanatory" }));
    assert.equal(OS.activeOutputStyle({ folder: repo, home }).style.name, "Explanatory");
    writeFileSync(join(repo, ".coder", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(npm test)"] } }));
    const r = OS.saveOutputStyle({ folder: repo, name: "default" });
    assert.equal(r.ok, true);
    const j = JSON.parse(readFileSync(join(repo, ".coder", "settings.local.json"), "utf8"));
    assert.deepEqual(j, { permissions: { allow: ["Bash(npm test)"] }, outputStyle: "default" }, "the other settings stay");
    assert.equal(OS.activeOutputStyle({ folder: repo, home }).style.name, "Default", "the saved Default holds over the project's style");
    OS.saveOutputStyle({ folder: repo, name: "No Such" });
    const miss = OS.activeOutputStyle({ folder: repo, home });
    assert.equal(miss.style.name, "Default");
    assert.equal(miss.missing, "No Such");
    writeFileSync(join(repo, ".coder", "settings.local.json"), "{ not json");
    assert.equal(OS.saveOutputStyle({ folder: repo, name: "Learning" }).ok, false, "a broken file is never overwritten");
    assert.equal(readFileSync(join(repo, ".coder", "settings.local.json"), "utf8"), "{ not json");
    assert.equal(OS.findStyle(OS.readOutputStyles({}), "explanatory").name, "Explanatory", "by name, any case");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("OS4 Default leaves Coder's system prompt exactly as it is; a style without keep-coding-instructions drops the coding lines", async () => {
  assert.equal(OS.styledSystem(A.CODER_SYSTEM, null), A.CODER_SYSTEM);
  const plain = [], dflt = [];
  await A.runCoder(deps(plain), { text: "hi", mode: "acceptEdits", noBg: true });
  await A.runCoder(deps(dflt), { text: "hi", mode: "acceptEdits", noBg: true, outputStyle: null });
  assert.equal(dflt[0].messages[0].content, plain[0].messages[0].content, "Default: the same bytes");
  assert.doesNotMatch(plain[0].messages[0].content, /OUTPUT STYLE/);
  for (const start of OS.CODING_LINE_STARTS) assert.ok(A.CODER_SYSTEM.split("\n").some((l) => l.startsWith(start)), "a coding line Coder has: " + start);
  const custom = OS.styledSystem(A.CODER_SYSTEM, { name: "Terse", text: "ONE LINE.", keepCoding: false });
  for (const start of OS.CODING_LINE_STARTS) assert.ok(!custom.split("\n").some((l) => l.startsWith(start)), start);
  assert.match(custom, /OUTPUT STYLE: Terse\n[\s\S]*ONE LINE\.$/);
  const kept = OS.styledSystem(A.CODER_SYSTEM, { name: "Explanatory", text: "X", keepCoding: true });
  assert.ok(kept.startsWith(A.CODER_SYSTEM));
});

test("OS5 the prompt cache: the style is in the prompt a chat starts with; a switch mid-chat is a note from the next message, and the recorded prompt stays", async () => {
  const ex = OS.styleForTurn({ style: OS.readOutputStyles({}).find((s) => s.name === "Explanatory") });
  const le = OS.styleForTurn({ style: OS.readOutputStyles({}).find((s) => s.name === "Learning") });
  const seen = [];
  const r1 = await A.runCoder(deps(seen), { text: "hi", mode: "acceptEdits", noBg: true, outputStyle: ex });
  const sys1 = seen[0].messages[0].content;
  assert.match(sys1, /OUTPUT STYLE: Explanatory/);
  assert.equal(OS.conversationStyle(r1.messages), "Explanatory");
  // Same style next message: nothing added.
  const r2 = await A.runCoder(deps(seen), { text: "again", mode: "acceptEdits", noBg: true, outputStyle: ex, messages: r1.messages });
  assert.equal(seen.at(-1).messages[0].content, sys1);
  assert.equal(r2.messages.filter((m) => m.styleNow !== undefined).length, 0);
  // Switched to Learning: the system prompt is the recorded one; a note says so, before the owner's words.
  const r3 = await A.runCoder(deps(seen), { text: "teach me", mode: "acceptEdits", noBg: true, outputStyle: le, messages: r2.messages });
  const sent = seen.at(-1).messages;
  assert.equal(sent[0].content, sys1, "the start of the chat is the same bytes: the cache holds");
  const noteAt = sent.findIndex((m) => m.role === "user" && /switched the output style to Learning/.test(String(m.content)));
  const ownerAt = sent.findIndex((m) => m.role === "user" && m.content === "teach me");
  assert.ok(noteAt > 0 && noteAt < ownerAt, "the note comes before the owner's message");
  assert.match(sent[noteAt].content, /TODO\(human\)/);
  assert.equal(OS.conversationStyle(r3.messages), "Learning");
  // Back to Default: a note that stops the style; the prompt still the recorded one.
  const r4 = await A.runCoder(deps(seen), { text: "plain now", mode: "acceptEdits", noBg: true, outputStyle: null, messages: r3.messages });
  assert.equal(seen.at(-1).messages[0].content, sys1);
  assert.ok(seen.at(-1).messages.some((m) => /switched the output style to Default/.test(String(m.content))));
  assert.equal(OS.conversationStyle(r4.messages), "");
  // A chat saved before styles (no styleSent) counts as Default: a Default turn adds nothing.
  const old = [{ role: "user", content: "a" }, { role: "assistant", content: "b", systemSent: "OLD" }];
  const r5 = await A.runCoder(deps(seen), { text: "c", mode: "acceptEdits", noBg: true, messages: old });
  assert.equal(r5.messages.filter((m) => m.styleNow !== undefined).length, 0);
});

test("OS6 helpers, GitHub jobs and Mate are not styled (the reference: the style is the main conversation's)", async () => {
  const ex = OS.styleForTurn({ style: OS.readOutputStyles({}).find((s) => s.name === "Explanatory") });
  const seen = [];
  await A.runCoder(deps(seen), { text: "hi", mode: "acceptEdits", noBg: true, outputStyle: ex, github: true });
  assert.doesNotMatch(seen[0].messages[0].content, /OUTPUT STYLE/);
  assert.match(SERVER, /outputStyle: gloopy \|\| body\.github === true \? null : cleanTurnStyle\(body\.outputStyle\)/);
  assert.equal(OS.cleanTurnStyle({ name: "x" }), null);
  assert.equal(OS.cleanTurnStyle("Explanatory"), null);
});

// The runner: the picker's list, the save, and the style sent with a turn.
async function runner(folder, home, sent) {
  process.env.CODER_LOCAL_TEST = "1";
  const roots = [0, 1, 2].map(() => tmp("r"));
  const fetchFn = async () => { throw new TypeError("fetch failed"); };
  const r = await RUN.makeLocalRunner({ folder, home, chat: "local-s15", model: { url: "https://gofarther.test/api/coder/model", token: "t", desktop: "d", chat: "local-s15" },
    send: async (req) => { sent.push(req); return say("Done."); }, fetchFn, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2],
    env: { ...process.env, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  return { r, roots };
}
async function turn(r, text) {
  const t = await r.call("POST", "/turn", { project: "local-s15", messages: [], mode: "default", rules: { allow: [] }, text });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null; const evs = [];
  for (let i = 0; i < 3000 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-s15&since=" + evs.length)).body; evs.push(...(st.events || [])); if (!st.result) await new Promise((ok) => setTimeout(ok, 2)); }
  return evs;
}

test("OS7 runner: /state?styles=1 lists the styles and the current one; styles=save writes .coder/settings.local.json; the next turn is sent the style", async () => {
  const home = tmp("home"), folder = join(home, "shop");
  mkdirSync(join(folder, ".coder", "output-styles"), { recursive: true });
  writeFileSync(join(folder, ".coder", "output-styles", "terse.md"), "---\nname: Terse\ndescription: One line\n---\nTERSE-MARK-15.\n");
  writeFileSync(join(folder, "index.js"), "1\n");
  const sent = [];
  const { r, roots } = await runner(folder, home, sent);
  try {
    const v = await r.call("GET", "/state?styles=1&project=local-s15");
    assert.equal(v.status, 200);
    assert.deepEqual(v.body.styles.map((s) => s.name), ["Default", "Explanatory", "Learning", "Terse"]);
    assert.equal(v.body.current, "Default");
    assert.equal(v.body.styles.find((s) => s.name === "Terse").source, "project");
    const bad = await r.call("POST", "/state?styles=save&project=local-s15", { style: "nope" });
    assert.equal(bad.body.ok, false);
    assert.match(bad.body.why, /No output style is called nope/);
    const ok = await r.call("POST", "/state?styles=save&project=local-s15", { style: "terse" });
    assert.equal(ok.body.ok, true);
    assert.equal(ok.body.saved, "Terse");
    assert.equal(ok.body.current, "Terse");
    assert.equal(JSON.parse(readFileSync(join(folder, ".coder", "settings.local.json"), "utf8")).outputStyle, "Terse");
    await turn(r, "hi");
    assert.match(sent[0].messages[0].content, /OUTPUT STYLE: Terse[\s\S]*TERSE-MARK-15/);
    const back = await r.call("POST", "/state?styles=save&project=local-s15", { style: "Default" });
    assert.equal(back.body.current, "Default");
    assert.equal(JSON.parse(readFileSync(join(folder, ".coder", "settings.local.json"), "utf8")).outputStyle, "default");
  } finally { await r.close(); for (const x of [...roots, home]) rmSync(x, { recursive: true, force: true }); }
});

test("OS8 the page: /output-style in the / list, the picker, Settings > General's choice; styles in the guide; the files ship", () => {
  assert.ok(PAGE.includes("['/output-style', 'See the ways Coder can write its answers, or switch to one: /output-style explanatory']"));
  assert.match(PAGE, /function outputStyleCmd\(arg\)/);
  assert.match(PAGE, /'\/state\?styles=1&project='/);
  assert.match(PAGE, /'\/state\?styles=save&project='/);
  assert.match(PAGE, /id="cdSetStyle"/);
  assert.match(PAGE, /Output style, for this chat’s folder/);
  assert.match(CSS, /#gfApp \.cd-osv-row/);
  assert.match(DOCS, /<section id="styles">/);
  assert.match(DOCS, /\.coder\/output-styles\//);
  assert.match(DOCKER, /coder-output-styles\.mjs/);
  assert.match(DOCKER, /coder-more-skills\.mjs/);
});

// ── BF and BH: /btw ──

test("BF1 the page: the /btw box has Copy and Let a helper work on it (f), which sends /subtask with the question and answer; while Coder works it starts at once (/forknow), queued only when the runner can't", () => {
  assert.match(PAGE, /data-btw-fork="1"[^']*>Let a helper work on it</);
  assert.match(PAGE, /const task = btwForkTask\(b\), text = '\/subtask ' \+ task;/);
  assert.match(PAGE, /await localCall\('POST', '\/forknow', \{ text: task \}, p\.id\)/);
  assert.match(PAGE, /S\.running\) \{ S\.localQ = \[\.\.\.\(S\.localQ \|\| \[\]\), \{ id: p\.id, qid: '', text, solo: true \}\]/);
  assert.match(PAGE, /const cut = left\.findIndex\(\(q\) => q\.shell \|\| q\.solo \|\| q\.cmd \|\| q\.wait \|\| q\.pics \|\| q\.nobody\);/);
  assert.match(PAGE, /if \(e\.key === 'f' \|\| e\.key === 'F'\) \{ if \(b\.err \|\| !b\.a \|\| b\.scope\) return;/);
  assert.match(CSS, /#gfApp \.cd-btw-acts/);
});

test("BH1 the Worker: /btw with a helper's transcript is answered from it, in that helper's own thread; the chat's messages are not read", async () => {
  const R = await import("../src/coder-routes.mjs");
  const m = new Map();
  const bucket = { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const uid = "user-1234567890abcdef", id = "shop-s15";
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  m.set("coder/" + uid + "/" + id + "/meta.json", JSON.stringify({ id, repo: "ana/shop", base: "main", branch: "coder/" + id, turn: 1, saved: 0, status: "idle", at: Date.now(), title: "x" }));
  m.set("coder/" + uid + "/" + id + "/messages.json", JSON.stringify([{ role: "user", content: "fix the cart" }, { role: "assistant", content: "Fixed cart.js." }]));
  const asked = [];
  const deps2 = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: uid, email: "me@x.y" }), sideAnswer: async (msgs, thread, q, opt) => { asked.push({ msgs, thread, q, opt }); return "ANSWER " + asked.length; } };
  const go = (p, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, deps2);
  const helper = { key: "ev:h1", name: "scout", prompt: "find the bug", steps: [{ tool: "read", arg: "cart.js" }], report: "It is line 4." };
  await go("projects/" + id + "/btw", { method: "POST", body: JSON.stringify({ question: "main one?" }) });
  const r = await go("projects/" + id + "/btw", { method: "POST", body: JSON.stringify({ question: "what did it read?", helper }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.answer, "ANSWER 2");
  assert.deepEqual(asked[1].msgs, [], "the chat's messages are not read");
  assert.equal(asked[1].opt.helper.name, "scout");
  assert.deepEqual(asked[1].thread, [], "a helper's /btw sees only its own earlier side questions");
  assert.deepEqual(j.thread.map((x) => x.q), ["what did it read?"]);
  await go("projects/" + id + "/btw", { method: "POST", body: JSON.stringify({ question: "and then?", helper }) });
  assert.deepEqual(asked[2].thread.map((x) => x.q), ["what did it read?"]);
  const main = await (await go("projects/" + id + "/btw")).json();
  assert.deepEqual(main.thread.map((x) => x.q), ["main one?"]);
  const h = await (await go("projects/" + id + "/btw?helper=ev:h1")).json();
  assert.deepEqual(h.thread.map((x) => x.q), ["what did it read?", "and then?"]);
  // The request the model gets: the helper's transcript, no tools.
  const req = SUM.btwHelperRequest(helper, [], "what did it read?");
  assert.equal(req.tools, undefined);
  assert.match(req.messages[0].content, /helper agents did/);
  assert.match(JSON.stringify(req.messages), /find the bug[\s\S]*read cart\.js[\s\S]*It is line 4\./);
  assert.equal(req.messages.at(-1).content, "/btw what did it read?");
});

test("BH2 the page: with a helper's transcript open, /btw goes with that helper and says so; it has no Fork", () => {
  assert.match(PAGE, /const hp = btwHelper\(\);/);
  assert.match(PAGE, /\.\.\.\(hp \? \{ helper: hp \} : \{\}\)/);
  assert.match(PAGE, /'About the helper' \+ \(b\.helperName \? ' ' \+ b\.helperName : ''\)/);
  assert.match(PAGE, /const fork = b\.scope \? '' :/);
});

// ── HN: helper names ──
const kOf = (startSub, extra = {}) => {
  const replies = [];
  return { replies, k: { reply: (t) => replies.push(t), emit: () => {}, runs: new Map(), agents: new Map(), bg: new Map(), isSub: false, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub, stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};
const doneRun = (text) => ({ status: "done", messages: [{ role: "user", content: "task" }, { role: "assistant", content: text }], usage: [{ in: 1, out: 1 }] });

test("HN1 a finished helper's name goes to a new helper; the name reaches the newest; a send meant for the old one is refused with both ids", async () => {
  const prompts = [];
  const { k, replies } = kOf(async (o) => { prompts.push(o.prompt); return doneRun("report " + prompts.length); });
  const one = await G.startAgent({ id: "c1", name: "agent", args: { description: "a task", prompt: "first job", name: "scout" } }, k);
  await one.entry.promise;
  await G.agentToolCall({ id: "s1", name: "send_message", args: { to: "scout", message: "MORE FOR ONE" } }, k);
  assert.match(prompts.at(-1), /MORE FOR ONE/);
  const two = await G.startAgent({ id: "c2", name: "agent", args: { description: "a task", prompt: "second job", name: "scout" } }, k);
  assert.ok(two.entry, "the name of a finished helper is free again");
  await two.entry.promise;
  assert.equal(G.newestNamed(k.agents, "scout").id, two.entry.id);
  // The chat reached the first scout by name before: by name now is refused, naming the newer one.
  const n = prompts.length;
  await G.agentToolCall({ id: "s2", name: "send_message", args: { to: "scout", message: "WHICH ONE" } }, k);
  assert.equal(prompts.length, n, "not delivered");
  const said = replies.at(-1);
  assert.match(said, /^error: not sent\. The name “scout” now reaches a newer agent, /);
  assert.ok(said.includes(two.entry.id) && said.includes(one.entry.id));
  // By id it goes; after that the name works again (it means the newer one for this caller).
  await G.agentToolCall({ id: "s3", name: "send_message", args: { to: two.entry.id, message: "TO THE NEW ONE" } }, k);
  assert.match(prompts.at(-1), /TO THE NEW ONE/);
  await G.agentToolCall({ id: "s4", name: "send_message", args: { to: "scout", message: "BY NAME AGAIN" } }, k);
  assert.match(prompts.at(-1), /BY NAME AGAIN/);
  // The earlier one is still reached by its id.
  await G.agentToolCall({ id: "s5", name: "send_message", args: { to: one.entry.id, message: "OLD BY ID" } }, k);
  assert.match(prompts.at(-1), /OLD BY ID/);
});

test("HN2 a running helper's name goes to a new helper too (2026-12-15); the older one is reached by its id; main stays refused", async () => {
  let free;
  const hold = new Promise((ok) => { free = ok; });
  const prompts = [];
  const { k } = kOf(async (o) => { prompts.push(o.prompt); await hold; return doneRun("late"); });
  const one = await G.startAgent({ id: "c1", name: "agent", args: { description: "a task", prompt: "long job", name: "scout", run_in_background: true } }, k);
  const two = await G.startAgent({ id: "c2", name: "agent", args: { description: "a task", prompt: "another", name: "scout", run_in_background: true } }, k);
  assert.ok(two.entry, "the name of a running helper is given again");
  assert.equal(G.newestNamed(k.agents, "scout").id, two.entry.id);
  const main = await G.startAgent({ id: "c3", name: "agent", args: { description: "a task", prompt: "x", name: "main" } }, k);
  assert.match(main.error, /“main” is the name of the chat itself/);
  free();
  await one.entry.promise; await two.entry.promise;
});

test("HN3 a new chat message: a kept helper's name given to a new one reaches the new one without a refusal (nothing was reached by it in this message)", async () => {
  const prompts = [];
  const { k } = kOf(async (o) => { prompts.push(o.prompt); return doneRun("r"); });
  G.seedEarlier(k.agents, [{ id: "earlier-1", agentId: "a0123456789abcdef", name: "scout", type: "general-purpose", description: "old", status: "completed", messages: [{ role: "user", content: "t" }, { role: "assistant", content: "r" }] }]);
  const made = await G.startAgent({ id: "c1", name: "agent", args: { description: "a task", prompt: "new scout", name: "scout" } }, k);
  await made.entry.promise;
  await G.agentToolCall({ id: "s1", name: "send_message", args: { to: "scout", message: "HELLO NEW" } }, k);
  assert.match(prompts.at(-1), /HELLO NEW/);
  assert.equal(prompts.length, 2);
});

// ── NC: new commands ──

test("NC1 the four bundled skills: names, argument hints, /debug only by the owner; on by default and turned off with the bundled skills", () => {
  assert.deepEqual(MS.MORE_SKILLS.map((s) => s.name), ["fewer-permission-prompts", "update-config", "debug", "dataviz"]);
  const by = Object.fromEntries(MS.MORE_SKILLS.map((s) => [s.name, s]));
  for (const s of MS.MORE_SKILLS) { assert.equal(s.builtin, true); assert.ok(s.description.length > 20 && s.description.length <= 1024, s.name); }
  assert.match(MS.MORE_SKILL_TEXTS["fewer-permission-prompts"], /\.coder\/settings\.json/);
  assert.match(MS.MORE_SKILL_TEXTS["update-config"], /\.coder\/settings\.local\.json/);
  assert.match(MS.MORE_SKILL_TEXTS["update-config"], /~\/\.coder\/settings\.json/);
  assert.match(MS.MORE_SKILL_TEXTS.debug, /disable-model-invocation: true/);
  assert.match(MS.MORE_SKILL_TEXTS.dataviz, /color/i);
  for (const t of Object.values(MS.MORE_SKILL_TEXTS)) { assert.doesNotMatch(t, /Claude|Anthropic|\.claude\//); }
  void by;
  const on = SV.withSkillSettings([{ name: "mine", description: "m", body: "b" }], {}, {});
  for (const n of ["fewer-permission-prompts", "update-config", "debug", "dataviz"]) assert.ok(on.some((s) => s.name === n), n);
  assert.deepEqual(SV.withSkillSettings([{ name: "mine", description: "m", body: "b" }], {}, { CODER_DISABLE_BUNDLED_SKILLS: "1" }).map((s) => s.name), ["mine"]);
  // A skill of the owner's with the same name wins.
  const own = MS.withMoreSkills([{ name: "debug", description: "MINE", body: "x" }]);
  assert.equal(own.filter((s) => s.name === "debug").length, 1);
  assert.equal(own.find((s) => s.name === "debug").description, "MINE");
});

test("NC2 the page: the bundled skills and /list-agents (/peers) are in the / list; /list-agents asks the runner, no AI call", () => {
  for (const n of ["fewer-permission-prompts", "update-config", "debug", "dataviz"]) assert.ok(new RegExp("\\[?'?" + n).test(PAGE.slice(PAGE.indexOf("const BUILTIN_SKILLS = ["), PAGE.indexOf("const BUILTIN_SKILLS = [") + 6000)), n);
  assert.ok(PAGE.includes("['/list-agents', 'List the helpers and your other chats on this computer that Coder can message, with the name to use for each', ['peers']]"));
  assert.match(PAGE, /'\/state\?agents=1/);
  assert.match(SERVER, /url\.pathname === "\/state" && url\.searchParams\.get\("agents"\) === "1"/);
  assert.match(DOCS, /<code>\/list-agents<\/code> \(or <code>\/peers<\/code>\)/);
  assert.doesNotMatch(PAGE, /Claude|Anthropic/);
});

// ── The page in Chromium: the picker and the /btw box, with light-theme pictures ──
const CID = "comp-s15", FOLDER = "/home/ana/shop15";
const bridge = () => `(() => { window.__calls = []; window.__style = 'Default';
  const view = () => ({ ok: true, current: window.__style, styles: [
    { name: 'Default', description: "Coder's standard behaviour, with no style instructions added", source: 'built-in' },
    { name: 'Explanatory', description: 'Explains its choices and the codebase as it works', source: 'built-in' },
    { name: 'Learning', description: 'Works with you: asks you to write small pieces yourself', source: 'built-in' },
    { name: 'Terse', description: 'One line answers', source: 'project' }] });
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop15', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0]; window.__calls.push([q.method, q.path, q.body]);
        if (p === '/state' && /[?&]styles=1/.test(q.path)) return { status: 200, body: view() };
        if (p === '/state' && /[?&]styles=save/.test(q.path)) { const s = view().styles.find((x) => x.name.toLowerCase() === String(q.body.style).toLowerCase()); if (!s) return { status: 200, body: { ok: false, why: 'No output style is called ' + q.body.style } }; window.__style = s.name; return { status: 200, body: { ...view(), saved: s.name } }; }
        if (p === '/state' && /[?&]agents=1/.test(q.path)) return { status: 200, body: { ok: true, self: 'Shop work (you)', chats: ['- Docs work · chat on this computer · idle'], peersOn: true } };
        if (p === '/state' && /[?&]skills=1/.test(q.path)) return { status: 200, body: { ok: true, skills: [] } };
        if (p === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function openChat(browser) {
  const project = () => ({ id: "local-shop15", name: "shop15", repo: "", title: "Shop work", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
  const events = [{ type: "user", text: "Fix the cart total" }, { type: "done", text: "Fixed the rounding in cart.js line 4." }];
  const api = (m, p) => {
    if (p === "/api/coder/projects/local-shop15/btw" && m === "POST") return [200, { ok: true, answer: "It was **cart.js**, line 4: the total was rounded before tax.", thread: [{ q: "which file was it?", a: "It was **cart.js**, line 4: the total was rounded before tax." }] }];
    return [200, { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/local-shop15": { project: project(), events, queue: [], messages: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", colorScheme: "light" });
  await ctx.addInitScript(bridge());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, data] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdIn");
  await page.locator(".cd-ai", { hasText: "Fixed the rounding" }).waitFor({ timeout: 15000 });
  return { page, errors };
}
const send = async (page, text) => { await page.fill("#cdIn", text); await page.press("#cdIn", "Enter"); };

test("PG1 page in Chromium: /output-style opens the picker, a pick saves it and marks it current; /output-style learning switches by name", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await send(page, "/output-style");
    const box = page.locator(".cd-osv");
    await box.waitFor({ timeout: 10000 });
    assert.deepEqual(await box.locator(".cd-osv-row b").allInnerTexts(), ["Default", "Explanatory", "Learning", "Terse"]);
    assert.equal(await box.locator(".cd-osv-row.is-on b").innerText(), "Default");
    await box.screenshot({ path: SHOTS + "output-style-picker.png" });
    await page.screenshot({ path: SHOTS + "output-style-picker-page.png" });
    await box.locator('[data-osv-pick="Explanatory"]').click();
    await page.waitForFunction(() => window.__style === "Explanatory");
    await page.waitForFunction(() => /Output style set to Explanatory\. Coder uses it from your next message/.test(document.body.textContent || ""));
    assert.equal(await page.locator(".cd-osv").count(), 0, "a pick closes the picker, as the reference's menu");
    await send(page, "/output-style");
    await page.locator(".cd-osv .cd-osv-row.is-on", { hasText: "Explanatory" }).waitFor({ timeout: 10000 });
    await page.locator("[data-osv-close]").click();
    await send(page, "/output-style learning");
    await page.waitForFunction(() => window.__style === "Learning");
    await page.waitForFunction(() => /Output style set to Learning/.test(document.body.textContent || ""));
    assert.ok(!(await page.evaluate(() => window.__calls)).some((c) => c[1] === "/turn"), "no turn, no AI call");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PG2 page in Chromium: the /btw box shows Let a helper work on it; f starts the helper with the question and answer", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await send(page, "/btw which file was it?");
    const box = page.locator(".cd-btw[data-btw-box]");
    await box.locator(".cd-btw-a", { hasText: "cart.js" }).waitFor({ timeout: 10000 });
    const fork = box.locator("[data-btw-fork]");
    assert.equal(await fork.innerText(), "Let a helper work on it");
    assert.equal(await box.locator("[data-btw-copy]").count(), 1);
    await box.screenshot({ path: SHOTS + "btw-fork-button.png" });
    await page.screenshot({ path: SHOTS + "btw-fork-button-page.png" });
    await page.keyboard.press("f");
    await page.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && /\/subtask which file was it\?/.test(JSON.stringify(c[2]))));
    const body = (await page.evaluate(() => window.__calls)).find((c) => c[1] === "/turn")[2];
    assert.match(JSON.stringify(body), /It was \*\*cart\.js\*\*, line 4/);
    assert.equal(await page.locator(".cd-btw[data-btw-box]").count(), 0, "the box closes");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PG3 page in Chromium: /list-agents and /peers list this chat and the other chats, without a turn", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await send(page, "/peers");
    await page.waitForFunction(() => /Your other chats on this computer:/.test(document.body.textContent || "") && /Docs work/.test(document.body.textContent || ""));
    assert.ok((await page.evaluate(() => window.__calls)).some((c) => /agents=1/.test(c[1] || "")));
    assert.ok(!(await page.evaluate(() => window.__calls)).some((c) => c[1] === "/turn"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
