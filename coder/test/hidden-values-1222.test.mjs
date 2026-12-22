// THE SECRET VALUES OF A LOCAL CHAT'S ENVIRONMENT (2026-12-22): a command, a file, a hook or a helper that gives one never shows it in the
// chat, sends it to the model or has it saved; and a file Coder changes keeps the real value. The real local runner, a scripted
// model: no AI call. The Background window's: features-aeb-1222.test.mjs AEB6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as C from "../container/coder-checks.mjs";
import * as A from "../container/coder-agent.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
let n = 0;
const callTool = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "c" + ++n, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const bash = (command, more = {}) => callTool("bash", { command, description: "Run", ...more });
const PW = "plainword-horse", QUOTED = 'pa"ss\\word9', LONG = "correct.horse.battery.staple.correct.horse";
const VARS = { DB_PASSWORD: PW, QUOTED_SECRET: QUOTED, LONG_TOKEN: LONG, NODE_ENV: "production", PORT: "3000", AUTH: "basic", PIN_TOKEN: "7", SESSION_TIMEOUT: "3600" };
const VALUES = [PW, QUOTED, JSON.stringify(QUOTED).slice(1, -1), JSON.stringify(JSON.stringify(QUOTED)).slice(3, -3), LONG];
const leak = (x) => { const t = typeof x === "string" ? x : JSON.stringify(x); return VALUES.filter((v) => t.includes(v)); };

async function chat(vars = VARS) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "hv-"))), home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), proj]) mkdirSync(d, { recursive: true });
  const box = { queue: [], sent: [] };
  const send = async (req) => {
    box.sent.push(JSON.parse(JSON.stringify(req)));
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
    if (!(req.tools || []).length) return say("ok");
    const s = box.queue.shift(); return typeof s === "function" ? s(req) : s || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, vars, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  S.setLocalSandbox(null);
  const c = { top, home, proj, box, r, project: "local-hv1222", states: [] };
  c.state = async () => (await r.call("GET", "/state?project=" + c.project + "&since=0")).body;
  c.turn = async (steps, { text = "go", messages = [], ...more } = {}) => {
    box.queue = [...steps]; box.sent = []; c.states = [];
    const t = await r.call("POST", "/turn", { project: c.project, text, messages, mode: "auto", rules: { allow: [], toolsPage: { ...startingChoices() } }, ...more }); assert.equal(t.status, 200, JSON.stringify(t.body));
    for (let k = 0; k < 1500; k++) { const st = await c.state(); c.states.push(st); if (st && st.result) return st; await sleep(20); } throw new Error("the turn did not end");
  };
  c.done = async () => { try { await r.close(); } catch { /* closed */ } S.setLocalEnv(null); rmSync(top, { recursive: true, force: true }); };
  return c;
}
const results = (req) => req.messages.filter((m) => m.role === "tool").map((m) => String(m.content));

test("HV1 a normal command that prints the environment: the value is not in the chat, the model's messages or what is saved; plain values are", async () => {
  const c = await chat();
  try {
    const st = await c.turn([bash('echo "DB_PASSWORD=$DB_PASSWORD"; echo "$NODE_ENV on $PORT, $AUTH, 7 tests, 3600"; echo "err $LONG_TOKEN" >&2'), bash('printf "%s" "$QUOTED_SECRET"; exit 3'), say("The password is " + PW + ".")]);
    assert.deepEqual(leak(c.states), [], "the chat, live and at its end, and the conversation saved with it");
    assert.deepEqual(leak(c.box.sent), [], "what the model was sent");
    const out = results(c.box.sent.at(-1));
    assert.match(out[0], /DB_PASSWORD=\[hidden:DB_PASSWORD\]\nproduction on 3000, basic, 7 tests, 3600/); assert.match(out[0], /err \[hidden:LONG_TOKEN\]/); assert.match(out[1], /Exit code 3[^]*\[hidden:QUOTED_SECRET\]/);
    const shown = st.events.filter((e) => e.type === "result").map((e) => e.output);
    assert.match(shown[0], /DB_PASSWORD=\[hidden\]\nproduction on 3000, basic, 7 tests, 3600/);
    assert.match(st.events.find((e) => e.type === "done").text, /The password is \[hidden\]\./);
  } finally { await c.done(); }
});

test("HV2 live output with the value half printed, and one broken over lines", async () => {
  const c = await chat();
  try {
    await c.turn([bash('printf "a line\\npw is plainword"; sleep 2.5; printf -- "-horse\\n"; sleep 1.5; echo "$LONG_TOKEN" | fold -w 9'), say("ok")]);
    const live = c.states.filter((s) => s.progress).map((s) => s.progress.lines.join("\n"));
    assert.ok(live.some((t) => /pw is \[hidden/.test(t)), "it was seen live: " + JSON.stringify(live.slice(0, 3)));
    assert.ok(!live.some((t) => /plainw/.test(t)), "not a piece of it either");
    const flat = (x) => x.replace(/\\n|\n/g, "");
    for (const t of [...results(c.box.sent.at(-1)), ...c.states.at(-1).events.filter((e) => e.type === "result").map((e) => e.output), JSON.stringify(c.states.at(-1).result.messages.filter((m) => m.role === "tool"))]) assert.deepEqual(leak(flat(t)), [], t);
  } finally { await c.done(); }
});

test("HV3 a long output saved to a file, at its start, its end and read back: hidden everywhere", async () => {
  const c = await chat();
  try {
    let file = "";
    await c.turn([bash('echo "$DB_PASSWORD first"; for i in $(seq 1 6000); do echo "line $i of the log"; done; echo "last $DB_PASSWORD"'),
      (req) => { file = (/saved to: (\S+)/.exec(results(req).at(-1)) || [])[1]; return callTool("read", { file_path: file, limit: 3 }); }, (req) => { assert.match(results(req).at(-1), /\[hidden:DB_PASSWORD\] first/); return bash('grep last "' + file + '"'); }, say("ok")]);
    assert.ok(file); assert.deepEqual(leak(c.states), []); assert.deepEqual(leak(c.box.sent), []);
    assert.match(results(c.box.sent.at(-1)).at(-1), /last \[hidden:DB_PASSWORD\]/);
  } finally { await c.done(); }
});

test("HV4 a file read, changed and written again: the real value stays in the file, never the mark; JSON text as well", async () => {
  const c = await chat();
  try {
    const env = join(c.proj, ".env.local"), json = join(c.proj, "conf.json"), put = (f, t) => writeFileSync(f, t);
    put(env, "NODE_ENV=production\nDB_PASSWORD=" + PW + "\n"); put(json, JSON.stringify({ secret: QUOTED, port: 1 }, null, 2) + "\n");
    await c.turn([callTool("read", { file_path: env }), callTool("read", { file_path: json }),
      callTool("edit", { file_path: env, old_string: "DB_PASSWORD=[hidden:DB_PASSWORD]", new_string: "DB_USER=ana\nDB_PASSWORD=[hidden:DB_PASSWORD]" }),
      callTool("edit", { file_path: json, old_string: '"secret": "[hidden:QUOTED_SECRET:json]",\n  "port": 1', new_string: '"secret": "[hidden:QUOTED_SECRET:json]",\n  "port": 2' }),
      callTool("write", { file_path: join(c.proj, "copy.env"), content: "A=1\nP=[hidden:DB_PASSWORD]\n" }), say("ok")]);
    assert.equal(readFileSync(env, "utf8"), "NODE_ENV=production\nDB_USER=ana\nDB_PASSWORD=" + PW + "\n");
    assert.deepEqual(JSON.parse(readFileSync(json, "utf8")), { secret: QUOTED, port: 2 });
    assert.equal(readFileSync(join(c.proj, "copy.env"), "utf8"), "A=1\nP=" + PW + "\n");
    assert.deepEqual(leak(c.states), [], "the change's own lines in the chat"); assert.deepEqual(leak(c.box.sent), []);
    assert.match(c.box.sent[0].messages[0].content, /HIDDEN VALUES/);
  } finally { await c.done(); }
});

test("HV5 the next message, from the conversation as it was saved: the marks still give the real value; an old conversation that has the value is hidden too", async () => {
  const c = await chat();
  try {
    const f = join(c.proj, "a.env"); writeFileSync(f, "P=" + PW + "\n");
    const st = await c.turn([callTool("read", { file_path: f }), say("read")]);
    await c.turn([callTool("write", { file_path: f, content: "P=[hidden:DB_PASSWORD]\nQ=1\n" }), say("ok")], { messages: st.result.messages });
    assert.equal(readFileSync(f, "utf8"), "P=" + PW + "\nQ=1\n");
    await c.turn([say("ok")], { messages: [{ role: "user", content: "x" }, { role: "assistant", content: "it is " + PW }] });
    assert.deepEqual(leak(c.box.sent), []);
  } finally { await c.done(); }
});

test("HV6 a command with the mark in it is not run, and says to use the variable", async () => {
  const c = await chat();
  try {
    await c.turn([bash("printf 'P=[hidden:DB_PASSWORD]' > out.env"), bash("printf 'P=[hidden]' > other.txt"), say("ok")]);
    assert.equal(existsSync(join(c.proj, "out.env")), false);
    assert.match(results(c.box.sent.at(-1))[0], /not run: [^]*\$DB_PASSWORD/);
    assert.equal(readFileSync(join(c.proj, "other.txt"), "utf8"), "P=[hidden]", "the plain word is an ordinary word");
    assert.match(A.hiddenMarkRefusal("powershell", { command: "echo [hidden:DB_PASSWORD]" }), /\$env:DB_PASSWORD/);
  } finally { await c.done(); }
});

test("HV7 a hook's words, a helper's result and what another chat reads", async () => {
  const c = await chat();
  try {
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: 'echo "hook says $DB_PASSWORD"' }] }] } }));
    await c.turn([callTool("agent", { description: "Look", prompt: "print it", subagent_type: "general-purpose", run_in_background: false }), bash('echo "in the helper: $DB_PASSWORD"'), say("The helper found " + PW + "."), say("ok")]);
    const all = JSON.stringify(c.box.sent);
    assert.match(all, /hook says \[hidden:DB_PASSWORD\]/); assert.match(all, /in the helper: \[hidden:DB_PASSWORD\]/); assert.match(all, /The helper found \[hidden:DB_PASSWORD\]/);
    assert.deepEqual(leak(c.box.sent), []); assert.deepEqual(leak(c.states), []);
    assert.deepEqual(leak((await c.r.call("GET", "/peerread?project=" + c.project)).body || {}), []);
  } finally { await c.done(); }
});

test("HV8 which values: plain words, numbers, paths and addresses are left; a short one only as a word; the person's own message as they wrote it", () => {
  const PEM = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkq\nhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----";
  try {
    S.setLocalEnv({ PWD: "/work/app1/abc", OLDPWD: "/zz9", DESKTOP_SESSION: "ubuntu", AUTH: "Bearer", POSTGRES_PASSWORD: "postgres", SSL_KEY_FILE: "/zz/key.pem", SSH_KEY: "/Users/ana/.ssh/id", COOKIE_DOMAIN: "example.com:80", AUTH_URL: "https://login.example.com/x", APPDATA: "C:\\Users\\ana1\\AppData\\Roaming", SESSION_TTL: "86400", API_KEY: "hunter", KEY_PEM: PEM, DATABASE_URL: "postgres://ana:pw12@db/x", HOOK_SECRET_URL: "https://hooks.example.com/a?key=zz1" });
    const plain = "ubuntu Bearer postgres /work/app1/abc /zz9 /zz/key.pem /Users/ana/.ssh/id example.com:80 https://login.example.com/x C:\\Users\\ana1\\AppData\\Roaming 86400 hunters API_KEY";
    assert.equal(C.hideValues(plain), plain);
    assert.equal(C.hideForPage("hunter, postgres://ana:pw12@db/x https://hooks.example.com/a?key=zz1"), "[hidden], [hidden] [hidden]");
    assert.equal(C.realValues(C.hideValues(PEM)), PEM); assert.doesNotMatch(C.hideValues("     2\tMIIEvQIBADANBgkq\n     3\thkiG9w0BAQEFAASC"), /MII|hki/);
    assert.equal(C.hideForPage("[hidden:OTHER] stays"), "[hidden:OTHER] stays");
    const st = S.shownState("/state?x", { events: [{ type: "user", text: "use hunter" }, { type: "note", text: "hunter" }] });
    assert.deepEqual(st.events.map((e) => e.text), ["use hunter", "[hidden]"]);
    const o = { text: "hunter" }; assert.equal(S.shownState("/git/changes", o), o);
    assert.equal(C.capText("x".repeat(56) + "postgres://ana:pw12@db/x" + "y".repeat(80), 100).includes("postgres://"), false, "a cut leaves no piece");
    const img = { url: "data:image/png;base64,hunter" }; assert.equal(C.mapStrings(img, C.hideValues), img);
    // (A paused job's record keeps the marks, so what it takes up again writes the real value.)
    assert.equal(S.shownState("/state", { result: { messages: [], parked: { call: { args: { content: "hunter" } } } } }).result.parked.call.args.content, "[hidden:API_KEY]");
  } finally { S.setLocalEnv(null); }
  assert.equal(C.hideValues("hunter"), "hunter"); assert.equal(C.scrub("hunter"), "hunter");
});
