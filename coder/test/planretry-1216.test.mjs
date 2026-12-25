// PLAN'S RETRY OUTSIDE THE SANDBOX, AND NO CAP ON LOCAL CHATS (2026-12-16).
//   PR1  The owner: "Match Claude Code". A command retried outside the sandbox in Plan: with Plan's checker on (Claude
//        Code's useAutoModeDuringPlan, on by default) the checker decides, as in Auto, told it runs outside; with it off
//        (CODER_USE_AUTO_MODE_DURING_PLAN=false), the card. The Manual list's Ask, the read block and Never are unchanged.
//   PR2  The owner: "No limit, since it is in the user's device". A person's local chats have no cap of 50: the 51st and
//        the 121st start, and the list shows every one of them.
// PR1 runs through the real local runner with a scripted model and a scripted checker and a stand-in sandbox (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import * as R from "../src/coder-routes.mjs";
import { readFileSync } from "node:fs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const OUT_WHY = /needs approval\. The path is outside the working directories for this session|resolves through a symlink to/;

/** A stand-in engine that keeps the engine's contract; a command "inside" it runs with BOXED=1 (no real fence). */
function standIn(cfg0, { ok = true, tmp = "" } = {}) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg0 };
  const why = "bubblewrap (bwrap) is not installed";
  const box = {
    cfg, calls: [], onHost: null,
    status: () => ({ enabled: cfg.enabled, kind: ok ? "bwrap" : null, why: ok ? "" : why, cfg, tmp }),
    check: async () => ({ ok, kind: ok ? "bwrap" : "", why: ok ? "" : why, deps: [] }),
    async wrap(command, o = {}) {
      box.calls.push({ command, o });
      if (!cfg.enabled) return { sandboxed: false, why: "off" };
      if (!ok) return cfg.failIfUnavailable ? { refused: "required" } : { sandboxed: false, why: "unavailable", detail: why };
      if (o.outside === true) return { sandboxed: false, why: "outside" };
      return { sandboxed: true, kind: "bwrap", build: (cmd, e) => ({ file: "/bin/bash", args: ["-c", "export BOXED=1\n" + cmd], env: { ...(e || process.env) } }), after: async () => ({ violations: [] }) };
    },
    async selfTest() {},
    close() {},
  };
  return box;
}

async function computer(cfg, engine = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pr1216-")));
  const home = join(top, "home"), proj = join(top, "proj"), far = join(top, "far"), tmp = join(top, "sbxtmp"), extra = join(top, "extra");
  for (const d of [join(home, ".coder"), proj, far, tmp, extra]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, checkerSaw: [], verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; box.checkerSaw.push(all); return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  const eng = standIn(typeof cfg === "function" ? cfg({ far, extra }) : cfg, { tmp, ...engine });
  S.setLocalSandbox(eng);
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no", env = null, extra = {} } = {}) => {
    const project = "local-pr" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.checkerSaw = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } }, ...(env ? { env } : {}), ...extra });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), ran: ev.filter((e) => e.type === "bash" && !e.tool), checker: box.checker, checkerSaw: box.checkerSaw.join("\n") };
  };
  return { top, home, proj, far, tmp, extra, eng, box, turn, done: async () => { S.setLocalSandbox(null); try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

const OUTSIDE_NOTE = /asks to run OUTSIDE the sandbox/;

test("PR1a retryNeedsCard: Plan asks only with its checker off; Manual asks; Auto and bypass do not; the read block asks everywhere", () => {
  assert.equal(P.retryNeedsCard({ mode: "plan", planChecks: true }), false);
  assert.equal(P.retryNeedsCard({ mode: "plan", planChecks: false }), true);
  assert.equal(P.retryNeedsCard({ mode: "plan" }), true, "no word on Plan's checker: the card");
  assert.equal(P.retryNeedsCard({ mode: "plan", planChecks: true, readBlock: true }), true);
  assert.equal(P.retryNeedsCard({ mode: "default", planChecks: true }), true);
  assert.equal(P.retryNeedsCard({ mode: "auto" }), false);
  assert.equal(P.retryNeedsCard({ mode: "bypassPermissions" }), false);
});

test("PR1b Plan, its checker on: a retry outside has no card; the checker decides it, told it runs outside; a block stops it", async () => {
  const c = await computer({ autoAllow: false });
  try {
    // (A read-only command: before, Plan showed the retry's card for it.)
    c.eng.calls.length = 0;
    const p = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.equal(p.cards.length, 0, "Plan: " + JSON.stringify(p.cards));
    assert.ok(p.checker >= 1, "the checker was asked");
    assert.match(p.checkerSaw, OUTSIDE_NOTE);
    assert.match(p.told, /^a\.txt$/m, "it ran");
    assert.ok(c.eng.calls.some((x) => x.command.includes("ls a.txt") && x.o.outside === true), "outside the sandbox: " + JSON.stringify(c.eng.calls.map((x) => x.o)));
    c.box.verdict = '{"decision":"block","reason":"no"}';
    const b = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    c.box.verdict = '{"decision":"allow"}';
    // (The checker's block: where the Permissions page sets the safety checker to Ask, its reason on a card, answered No.)
    assert.ok(b.cards.every((w) => /safety checker/.test(w)), JSON.stringify(b.cards));
    assert.ok(b.checker >= 1);
    assert.doesNotMatch(b.told, /^a\.txt$/m, "not run");
  } finally { await c.done(); }
});

test("PR1c Plan, its checker off (auto mode turned off, disableAutoMode): the retry's card, as before; No leaves it unrun", async () => {
  const c = await computer({ autoAllow: false });
  try {
    mkdirSync(join(c.proj, ".coder"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ permissions: { disableAutoMode: "disable" } }));
    const p = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.deepEqual(p.cards, [P.RETRY_OUTSIDE_WHY]);
    assert.equal(p.checker, 0);
    assert.doesNotMatch(p.told, /^a\.txt$/m, "not run after No");
  } finally { await c.done(); }
});

test("PR1d a retry the Manual list asks about: the checker decides it in Plan (its checker on, 2026-12-16, planchecker-1216), the card with it off; Manual unchanged", async () => {
  const c = await computer({ autoAllow: false });
  try {
    const cmd = "touch planned.txt";
    c.box.verdict = '{"decision":"block","reason":"no"}';
    const a = await c.turn("plan", [callTool("bash", { command: cmd, dangerouslyDisableSandbox: true })]);
    c.box.verdict = '{"decision":"allow"}';
    assert.equal(a.cards.length, 0, "Plan's checker, not its card: " + JSON.stringify(a.cards));
    assert.ok(a.checker >= 1);
    assert.equal(existsSync(join(c.proj, "planned.txt")), false, "nothing changed after the checker's block");
    const off = await c.turn("plan", [callTool("bash", { command: cmd, dangerouslyDisableSandbox: true })], { extra: { account: { prefs: { planChecksOff: true } } } });
    assert.equal(off.cards.length, 1, "switch off: Plan's card: " + JSON.stringify(off.cards));
    assert.equal(off.checker, 0);
    assert.equal(existsSync(join(c.proj, "planned.txt")), false, "nothing changed after No");
    const m = await c.turn("default", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.deepEqual(m.cards, [P.RETRY_OUTSIDE_WHY], "Manual still asks");
  } finally { await c.done(); }
});

// ── PR2: NO CAP ON LOCAL CHATS ───────────────────────────────────────────────────────────────────────────────────────
const UID = "user-1234567890abcdef";
const ME = { id: UID, email: "me@x.y" };
/** A stand-in bucket whose list pages as R2's does (a page of at most `per` keys, then `truncated` and a cursor). */
function pagedBucket(per = 37) {
  const m = new Map(); let lists = 0;
  return {
    m, get lists() { return lists; },
    async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "", cursor } = {}) {
      lists++;
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0, page = keys.slice(from, from + per);
      const more = from + per < keys.length;
      return { objects: page.map((key) => ({ key })), truncated: more, ...(more ? { cursor: String(from + per) } : {}) };
    },
  };
}
const routes = (bucket) => {
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  return (path, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ME, cloudPaused: true });
};

test("PR2a 120 local chats: every one starts (no 409 at 50), and the list shows all 120, paged past the bucket's page size", async () => {
  const bucket = pagedBucket(37), go = routes(bucket);
  const ids = [];
  for (let i = 0; i < 120; i++) {
    const r = await go("projects", { method: "POST", body: JSON.stringify({ where: "local", folder: "/Users/ana/p" + i, computer: "Ana's Mac", computerId: "0123456789abcdef0123456789abcdef" }) });
    assert.equal(r.status, 200, "chat " + (i + 1) + ": " + (await r.clone().text()));
    const j = await r.json();
    assert.ok(j.project && j.project.id);
    ids.push(j.project.id);
    // (Each one with a message, so the empty-chat sweep keeps it, as a used chat.)
    await bucket.put("coder/" + UID + "/" + j.project.id + "/messages.json", JSON.stringify([{ role: "user", content: "hi " + i }]));
  }
  assert.equal(new Set(ids).size, 120);
  const listed = await (await go("projects")).json();
  assert.equal(listed.projects.length, 120, "every chat listed");
  assert.deepEqual(new Set(listed.projects.map((x) => x.id)), new Set(ids));
  assert.ok(bucket.lists > 1, "the bucket's list was paged");
});

test("PR2b listChats reads past 1,000 keys (R2's largest page): 120 chats with 10 files each", async () => {
  const bucket = pagedBucket(1000);
  for (let i = 0; i < 120; i++) {
    const id = "local-" + String(i).padStart(4, "0") + "abcd";
    await bucket.put("coder/" + UID + "/" + id + "/meta.json", JSON.stringify({ id, where: "local", folder: "/f" + i, at: i }));
    for (let k = 0; k < 9; k++) await bucket.put("coder/" + UID + "/" + id + "/f" + k + ".json", "{}");
  }
  const list = await R.listChats(bucket, UID);
  assert.equal(list.length, 120);
  assert.equal(list[0].at, 119, "newest first");
});

test("PR2c the cap is gone from local chats in the code, and stays only for the paused cloud chats", () => {
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  const local = src.indexOf('if (body.where === "local") {'), cap = src.indexOf("\" cloud chats, the most an account can have");
  assert.ok(local > 0 && cap > 0);
  assert.ok(cap > local, "the cap is checked only after a local chat has been made");
  assert.match(src, /index\.filter\(\(x\) => x && x\.where !== "local" && !!x\.auto === !!auto\)\.length >= most/, "local chats never count toward it");
});
