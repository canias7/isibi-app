// "ASK BEFORE READING FILES OUTSIDE THIS CHAT'S FOLDERS" (the owner, 2026-12-14: reading files outside the chat's folders should
// ask by default, not because of the Permissions page's Read row, but because "doing it without letting the user know is not
// nice"). A switch at the top of Settings, General, on for every account, the old ones too. On: read, grep and glob (and a read
// through a link that lands outside) show the outside card first; inside the folders nothing changes; an allow rule the person
// wrote for the path skips the card. Off: reads outside run with no card, the 2026-12-09 behaviour. Writes ask either way.
// Through the Worker's real settings functions, Coder's real loop with its real file tools, and the real local runner with a
// scripted model on 127.0.0.1. No AI call. The page itself: outsideread-page-1214.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, symlink } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const A = await import("../container/coder-agent.mjs");
const TC = await import("../container/coder-toolchoices.mjs");
const RUN = await import("../container/coder-local.mjs");
const R = await import("../src/coder-routes.mjs");
const S = await import("../container/server.mjs");
const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const pageRules = (over = {}, own = { allow: [], ask: [], deny: [] }) => TC.applyToolChoices(own, over, { starting: true });
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));

/** Coder's loop with its real file tools in `d`. `opts` go to runCoder (outsideReadsAsk among them); `sub`: a helper's steps. */
async function loop(d, steps, { mode = "default", rules = pageRules(), opts = {}, ask = async () => ({ choice: "yes" }), home = "", deps: more = {}, sub = null } = {}) {
  const events = [], seen = [];
  let n = 0, k = 0;
  const deps = {
    send: async (req) => {
      seen.push(req);
      if (!(req && Array.isArray(req.tools) && req.tools.length)) return say("READER-ANSWER");
      if (sub && isSub(req)) return sub[Math.min(k++, sub.length - 1)];
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async (x) => {
      const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command));
      if (!tm) return { code: 0, output: "" };
      const req = tm[1] === "@REQUEST" ? JSON.parse(x.payload) : JSON.parse(Buffer.from(tm[1], "base64").toString("utf8"));
      const out = spawnSync(process.execPath, ["--no-warnings", TOOLS, Buffer.from(JSON.stringify(req)).toString("base64")], { cwd: d, encoding: "utf8", env: { PATH: process.env.PATH, ...(home ? { HOME: home } : {}), ...(Array.isArray(more.otherRoots) ? { CODER_EXTRA_ROOTS: more.otherRoots.join(":") } : {}) } });
      return { code: out.status, output: out.stdout };
    },
    emit: (e) => events.push(e), sleep: async () => {}, here: () => d, root: d, ...(home ? { home } : {}), chatId: "or-" + Math.random().toString(36).slice(2), where: (p) => (p.startsWith("/") ? p : d + "/" + p),
    ...(ask ? { ask: async (pid) => ask(events.find((e) => e.type === "permission" && e.pid === pid) || {}) } : {}), toolSearch: "false", nestedSkills: false, ...more,
  };
  const r = await A.runCoder(deps, { searchTools: true, text: "go", mode, messages: [], rules, ...opts });
  const told = (id) => { for (const q of [{ messages: r.messages }, ...seen]) for (const m of q.messages || []) if (m.role === "tool" && m.tool_call_id === id) return String(m.content || "").replace(/^\u0000coder-facts\u0000[^\n]*\n/, ""); return ""; };
  return { r, events, told, cards: events.filter((e) => e.type === "permission") };
}
async function computer() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-or1214-")));
  const proj = join(d, "proj"), out = join(d, "outside"), home = join(d, "home");
  await mkdir(join(proj, "sub"), { recursive: true }); await mkdir(out); await mkdir(join(home, ".ssh"), { recursive: true }); await mkdir(join(home, "Desktop"));
  await writeFile(join(proj, "a.txt"), "inside\n");
  await writeFile(join(proj, "sub", "b.txt"), "inside too\n");
  await writeFile(join(out, "b.txt"), "far away\n");
  await writeFile(join(home, ".ssh", "id_rsa"), "-----BEGIN KEY-----\n");
  await writeFile(join(home, "Desktop", "notes.txt"), "desk notes\n");
  await symlink(join(out, "b.txt"), join(proj, "link-out.txt"));
  return { d, proj, out, home };
}
const outsideCalls = ({ out, home }) => [
  ["read", { file_path: join(home, ".ssh", "id_rsa") }, "r1", /BEGIN KEY/],
  ["read", { file_path: join(home, "Desktop", "notes.txt") }, "r2", /desk notes/],
  ["grep", { pattern: "far", path: out }, "g1", /b\.txt/],
  ["glob", { pattern: "*.txt", path: out }, "l1", /b\.txt/],
];

// ── THE SETTING, ON THE ACCOUNT ─────────────────────────────────────────────────────────────────────────────────────

test("OR1 the switch is on for a new account and for an existing one saved before it existed; only a saved false turns it off", () => {
  assert.equal(R.prefsOf({}).outsideReadsAsk, true, "a new account");
  assert.equal(R.prefsOf(undefined).outsideReadsAsk, true);
  // (An account that saved other settings before 2026-12-14 has no value for it.)
  const old = { bgHours: 8, endDetached: false, denyInstead: true, netReads: "allow", suggestOff: true };
  assert.equal(R.prefsOf(old).outsideReadsAsk, true, "an existing account with no saved value");
  assert.equal(R.prefsOf({ outsideReadsAsk: false }).outsideReadsAsk, false);
  assert.equal(R.prefsOf({ outsideReadsAsk: "no" }).outsideReadsAsk, true, "anything but false is on");
  // Saved like the other General switches: a boolean, the rest kept.
  const off = R.prefsChange(old, { outsideReadsAsk: false });
  assert.equal(off.prefs.outsideReadsAsk, false);
  assert.equal(off.prefs.bgHours, 8); assert.equal(off.prefs.denyInstead, undefined, "Refuse instead of asking is gone (owner, 2026-12-15): not kept");
  assert.equal(R.prefsChange(off.prefs, { bgHours: 4 }).prefs.outsideReadsAsk, false, "another change keeps it off");
  assert.equal(R.prefsChange(off.prefs, { outsideReadsAsk: true }).prefs.outsideReadsAsk, true);
  assert.match(R.prefsChange({}, { outsideReadsAsk: "off" }).error, /on or off/);
  // What the machine is given: nothing while it is on (so a missing value still asks), outsideReadsOff when off.
  assert.equal(R.machinePrefs({}).outsideReadsOff, undefined);
  assert.equal(R.machinePrefs(old).outsideReadsOff, undefined);
  assert.equal(R.machinePrefs({ outsideReadsAsk: false }).outsideReadsOff, true);
});

test("OR2 off reaches the runner: the Worker's local-setup sends it with the account's choices, the runner keeps it, the machine reads it", () => {
  // (local-setup copies the machine's choices a local chat uses into `account.prefs`; the page sends `account` with each turn.)
  assert.match(ROUTES, /for \(const kk of LOCAL_ACCOUNT_PREFS\) if \(mp\[kk\] !== undefined\) prefs\[kk\] = mp\[kk\];/);
  assert.match(ROUTES, /export const LOCAL_ACCOUNT_PREFS = Object\.freeze\(\[[^\]]*"outsideReadsOff"[^\]]*\]\);/); // (one list since 2026-12-16)
  assert.ok(RUN.ACCOUNT_PREFS.includes("outsideReadsOff"));
  assert.equal(RUN.withAccount({ prefs: { outsideReadsOff: true } }).prefs.outsideReadsOff, true);
  assert.equal(RUN.withAccount({ prefs: {} }).prefs.outsideReadsOff, undefined);
  assert.equal(RUN.withAccount({ prefs: { outsideReadsOff: "yes" } }).prefs.outsideReadsOff, undefined, "only a true");
  assert.equal(S.prefsIn({ outsideReadsOff: true }).outsideReadsOff, true);
  assert.equal(S.prefsIn({}).outsideReadsOff, undefined);
});

// ── ON (THE DEFAULT) ────────────────────────────────────────────────────────────────────────────────────────────────

test("OR3 on: read, grep and glob outside the chat's folders show the outside card first; Yes reads it; inside, no card", async () => {
  const c = await computer();
  const calls = outsideCalls(c);
  const steps = [say("", [call("read", { file_path: "a.txt" }, "i1")]), say("", [call("grep", { pattern: "inside", path: "sub" }, "i2")]), say("", [call("glob", { pattern: "*.txt" }, "i3")]), ...calls.map(([n, a, id]) => say("", [call(n, a, id)])), say("Done.")];
  // (No option given: on is runCoder's own default too.)
  const t = await loop(c.proj, steps, { home: c.home });
  assert.match(t.told("i1"), /inside/); assert.match(t.told("i2"), /b\.txt/); assert.match(t.told("i3"), /a\.txt/);
  assert.deepEqual(t.cards.map((x) => [x.tool, x.why]), [
    ["read", "Coder wants to read " + join(c.home, ".ssh", "id_rsa") + ", which is outside the working folders."],
    ["read", "Coder wants to read " + join(c.home, "Desktop", "notes.txt") + ", which is outside the working folders."],
    ["grep", "Coder wants to search " + c.out + ", which is outside the working folders."],
    ["glob", "Coder wants to search " + c.out + ", which is outside the working folders."],
  ]);
  for (const [, , id, want] of calls) assert.match(t.told(id), want, id);
  // A folder the person added counts as inside.
  const added = await loop(c.proj, [say("", [call("read", { file_path: join(c.out, "b.txt") }, "r1")]), say("Done.")], { home: c.home, deps: { otherRoots: [c.out] }, ask: async () => { throw new Error("no card expected"); } });
  assert.equal(added.cards.length, 0); assert.match(added.told("r1"), /far away/);
});

test("OR4 on: No keeps the file from the model; nobody there to answer refuses at once in the documented words", async () => {
  const c = await computer();
  const no = await loop(c.proj, [say("", [call("read", { file_path: join(c.home, ".ssh", "id_rsa") }, "r1")]), say("never")], { home: c.home, ask: async () => ({ choice: "no" }) });
  assert.equal(no.cards.length, 1);
  assert.ok(!JSON.stringify(no.r.messages).includes("BEGIN KEY"));
  // A scheduled turn with nobody to answer (the branch's rule for any card that cannot be answered).
  const alone = await loop(c.proj, [say("", [call("read", { file_path: join(c.out, "b.txt") }, "r1")]), say("Done.")], { home: c.home, ask: null, deps: { scheduledTurn: true } });
  assert.equal(alone.told("r1"), "Coder requested permissions to read from " + join(c.out, "b.txt") + ", but you haven't granted it yet.");
  assert.ok(!JSON.stringify(alone.r.messages).includes("far away"));
});

test("OR5 on: an allow rule the person wrote for the path skips the card; the Permissions page's own Read row does not", async () => {
  const c = await computer();
  const never = async () => { throw new Error("no card expected"); };
  const read = [say("", [call("read", { file_path: join(c.out, "b.txt") }, "r1")]), say("Done.")];
  for (const allow of [["Read(/" + c.out + "/**)"], ["Read"], ["Edit(/" + c.out + "/**)"]]) {
    const t = await loop(c.proj, read, { home: c.home, rules: pageRules({}, { allow, ask: [], deny: [] }), ask: never });
    assert.equal(t.cards.length, 0, allow[0]); assert.match(t.told("r1"), /far away/, allow[0]);
  }
  // A rule for another folder does not open this one; the page's locked Read row alone does not either.
  const other = await loop(c.proj, read, { home: c.home, rules: pageRules({}, { allow: ["Read(/" + c.home + "/**)"], ask: [], deny: [] }) });
  assert.equal(other.cards.length, 1);
  assert.ok(pageRules().allow.includes("Read"));
  assert.equal((await loop(c.proj, read, { home: c.home })).cards.length, 1);
});

test("OR6 on: a read through a link in the folder that lands outside asks as the outside file does, naming where it lands; a rule on that place opens it", async () => {
  const c = await computer();
  const lands = join(c.out, "b.txt");
  const t = await loop(c.proj, [say("", [call("read", { file_path: "link-out.txt" }, "r1")]), say("", [call("read", { file_path: lands }, "r2")]), say("Done.")], { home: c.home });
  assert.deepEqual(t.cards.map((x) => x.why), ["Coder wants to read " + lands + ", which is outside the working folders.", "Coder wants to read " + lands + ", which is outside the working folders."]);
  assert.equal(t.cards[0].path, lands);
  assert.match(t.told("r1"), /far away/);
  const no = await loop(c.proj, [say("", [call("read", { file_path: "link-out.txt" }, "r1")]), say("never")], { home: c.home, ask: async () => ({ choice: "no" }) });
  assert.ok(!JSON.stringify(no.r.messages).includes("far away"));
  const ruled = await loop(c.proj, [say("", [call("read", { file_path: "link-out.txt" }, "r1")]), say("Done.")], { home: c.home, rules: pageRules({}, { allow: ["Read(/" + c.out + "/**)"], ask: [], deny: [] }), ask: async () => { throw new Error("no card expected"); } });
  assert.equal(ruled.cards.length, 0); assert.match(ruled.told("r1"), /far away/);
});

test("OR7 a helper: the chat's choice goes with it: its read outside asks on the same card, No refuses it, and with the row on Always allow it runs as the chat's does", async () => {
  // (The switch is handed to every helper the chat starts.)
  assert.match(readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8"), /hookList, denyInstead: denyInstead === true \|\| noAskOf\(subMode \|\| modeNow\(\), agentDef\), (?:skipAsks, skipList: skippedAsks, )?outsideReadsAsk, hookScriptCheck, nudges: false, who: "Coder's agent/);
  // (Since 2026-12-22, Claude Code's way: a helper's steps ask as the chat's do. A helper's file tools had refused every path
  // outside the folders with no card, the switch on or off, because the check took a helper for one of Gloopy's runs.)
  const c = await computer();
  const main = [say("", [call("agent", { description: "look", prompt: "look", subagent_type: "general-purpose", run_in_background: false }, "a1")]), say("Done.")];
  const sub = () => [say("", [call("read", { file_path: join(c.out, "b.txt") }, "s1")]), say("", [call("subagent_handback", { message: "read it" }, "h1")])];
  const no = await loop(c.proj, main, { home: c.home, sub: sub(), opts: { outsideReadsAsk: true }, ask: async () => ({ choice: "no" }) });
  assert.deepEqual(no.cards.map((x) => x.tool), ["read"], "asked, once");
  assert.ok(!JSON.stringify(no.events).includes("far away"), "No: never read");
  const yes = await loop(c.proj, main, { home: c.home, sub: sub(), opts: { outsideReadsAsk: true }, ask: async () => ({ choice: "yes" }) });
  assert.equal(yes.cards.length, 1);
  assert.ok(JSON.stringify(yes.events).includes("far away"), "Yes: read");
  const off = await loop(c.proj, main, { home: c.home, sub: sub(), rules: pageRules({ "folder:outsideRead": "allow" }), ask: async () => { throw new Error("no card expected"); } });
  assert.ok(JSON.stringify(off.events).includes("far away"), "Always allow: read, as the chat's own is");
});

// ── OFF ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("OR8 off: reads outside run with no card (the 2026-12-09 behaviour), through a link too and in a scheduled turn; writes outside still ask", async () => {
  const c = await computer();
  // ~/.ssh is one of the password and key folders: Manual asks for it on its own (owner, 2026-12-15), outside reads off or not.
  const never = async (card) => { if (/password and key folders/.test(card.why || "")) return { choice: "yes" }; if (card.tool !== "write") throw new Error("no read card expected: " + card.why); return { choice: "no" }; };
  const calls = outsideCalls(c);
  const steps = [...calls.map(([n, a, id]) => say("", [call(n, a, id)])), say("", [call("read", { file_path: "link-out.txt" }, "k1")]), say("", [call("write", { file_path: join(c.out, "new.txt"), content: "x" }, "w1")]), say("never")];
  // (Off is now the Permissions page's Folders row on Always allow, the owner 2026-12-15: General's switch moved there.)
  const off = pageRules({ "folder:outsideRead": "allow" });
  const t = await loop(c.proj, steps, { home: c.home, rules: off, ask: never });
  for (const [, , id, want] of calls) assert.match(t.told(id), want, id);
  assert.match(t.told("k1"), /far away/);
  assert.deepEqual(t.cards.map((x) => x.tool), ["read", "write"], "only the key folder and the write ask");
  assert.match(t.cards[0].why, /\.ssh.*password and key folders/);
  const alone = await loop(c.proj, [say("", [call("read", { file_path: join(c.out, "b.txt") }, "r1")]), say("Done.")], { home: c.home, ask: null, rules: off, deps: { scheduledTurn: true } });
  assert.match(alone.told("r1"), /far away/);
  // (Where the page sends no lists, Coder's own tests and a job from GitHub, the old switch's answer still decides.)
  const bare = await loop(c.proj, [say("", [call("read", { file_path: join(c.out, "b.txt") }, "r1")]), say("Done.")], { home: c.home, ask: null, rules: { allow: [] }, opts: { outsideReadsAsk: false }, deps: { scheduledTurn: true } });
  assert.match(bare.told("r1"), /far away/);
});

// ── THE REAL LOCAL RUNNER, AS THE PAGE SENDS A TURN ─────────────────────────────────────────────────────────────────

/** The real local runner with a scripted model; `account`: what the page sends from local-setup. */
async function localRun(rounds, account, page = {}) {
  const c = await computer();
  const CHAT = "outsideread" + Math.random().toString(36).slice(2, 8);
  let n = 0;
  const outputs = new Map();
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on("data", (x) => parts.push(x));
    req.on("end", () => {
      const json = (j) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
      let j = null; try { j = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { j = null; }
      if (req.url !== "/api/coder/model" || !j || !Array.isArray(j.tools) || !j.tools.length) return json({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "READER-ANSWER" }] }], usage: {} });
      for (const m of j.input || []) if (m && m.type === "function_call_output") outputs.set(m.call_id, typeof m.output === "string" ? m.output : JSON.stringify(m.output));
      const r = rounds[n++];
      if (!r) return json({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Done." }] }], usage: {} });
      json({ output: r.map((x) => ({ type: "function_call", call_id: x.id, name: x.name, arguments: JSON.stringify(typeof x.args === "function" ? x.args(c) : x.args) })), usage: {} });
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const tmp = (x) => mkdtemp(join(c.d, x + "-"));
  process.env.CODER_LOCAL_TEST = "1";
  const model = { url: "http://127.0.0.1:" + srv.address().port + "/api/coder/model", token: "signed-in-token", proof: "p", desktop: "d".repeat(8), chat: CHAT };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, login: {}, chat: CHAT, model, memRoot: await tmp("m"), gitRoot: await tmp("g"), bgRoot: await tmp("b"), env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const asked = [];
  let st = null;
  try {
    await r.call("POST", "/turn", { project: CHAT, text: "go", messages: [], mode: "default", rules: { allow: [], toolsPage: { ...TC.startingChoices(), ...page } }, ...(account ? { account } : {}) });
    const until = Date.now() + 30000, seen = new Set();
    while (Date.now() < until && !(st && st.result)) {
      st = (await r.call("GET", "/state?project=" + CHAT + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !seen.has(pid)) { seen.add(pid); asked.push((st.events || []).find((e) => e.type === "permission" && e.pid === pid)); await r.call("POST", "/answer", { project: CHAT, choice: "no", pid }); }
      await new Promise((ok) => setTimeout(ok, 30));
    }
  } finally { await Promise.resolve(r.close()).catch(() => {}); srv.close(); }
  return { asked, outputs, ...c, ended: !!(st && st.result) };
}

test("OR9 the real local runner: an account with the switch on (nothing sent) gets the card for ~/.ssh/id_rsa; with it off, ~/.ssh still asks as a key folder and other reads run", { timeout: 90000 }, async () => {
  const rounds = [[{ id: "c1", name: "read", args: { file_path: "~/.ssh/id_rsa" } }]];
  // (What local-setup sends for an account that never touched the switch: machinePrefs gives no outsideReadsOff.)
  const on = await localRun(rounds, { prefs: {} });
  assert.equal(on.asked.length, 1);
  assert.equal(on.asked[0].why, "Coder wants to read " + join(on.home, ".ssh", "id_rsa") + ", which is outside the working folders.");
  assert.ok(![...on.outputs.values()].some((o) => /BEGIN KEY/.test(o)));
  // With it off, ~/.ssh still asks: it is one of the password and key folders, Ask in Manual (owner, 2026-12-15).
  // (Off: the Folders row on Always allow, as the Worker moves a saved off over, coder-routes.mjs toolChoicesOf.)
  const off = await localRun(rounds, { prefs: { outsideReadsOff: true } }, { "folder:outsideRead": "allow" });
  assert.equal(off.asked.length, 1);
  assert.equal(off.asked[0].why, "It reads or changes ~/.ssh, one of the password and key folders.");
  assert.ok(!/BEGIN KEY/.test(off.outputs.get("c1") || ""));
  assert.ok(off.ended);
  // ...and any other file outside runs with no card.
  const desk = await localRun([[{ id: "c2", name: "read", args: { file_path: "~/Desktop/notes.txt" } }]], { prefs: { outsideReadsOff: true } }, { "folder:outsideRead": "allow" });
  assert.equal(desk.asked.length, 0);
  assert.match(desk.outputs.get("c2") || "", /desk notes/);
  assert.ok(desk.ended);
});

test("OR10 a cloud chat of Coder's (2026-12-31, the card is for Local chats): in Manual it reads outside its folder with no card, its commands too; a Local one still asks; Never still refuses, the password and key folders and a change outside still ask", async () => {
  const c = await computer(), calls = [...outsideCalls(c).slice(1), ["read", { file_path: join(c.proj, "link-out.txt") }, "rl", /far away/], ["bash", { command: "cat " + join(c.out, "b.txt") }, "b1", /./]], go = (list, over, cloud, more = {}) => loop(c.proj, [...list.map(([n, a, id]) => say("", [call(n, a, id)])), say("Done.")], { home: c.home, rules: pageRules(over), opts: cloud ? { cloudModes: true } : {}, ...more });
  const [cloud, other, asked, never, nobody] = await Promise.all([go(calls, {}, true), go(calls, {}, false), go(calls, { [TC.OUTSIDE_READ]: "ask" }, true), go(calls, { [TC.OUTSIDE_READ]: "deny" }, true), go(calls, {}, true, { ask: null })]);
  for (const t of [cloud, asked, nobody]) { assert.deepEqual(t.cards, []); for (const [, , id, want] of calls) assert.match(t.told(id), want, id); assert.doesNotMatch(t.told("b1"), /blocked|granted/); }
  assert.deepEqual(other.cards.map((x) => x.id), calls.map((x) => x[2]));
  assert.deepEqual(never.cards, []); for (const [, , id] of calls) assert.match(never.told(id), /set to Never on the Permissions page/, id);
  // (The password and key folders: by name, and by a search of a folder that holds one. In one that holds none, no question.)
  const keys = [["read", { file_path: join(c.home, ".ssh", "id_rsa") }, "k1"], ["grep", { pattern: "KEY", path: c.home }, "k2"], ["glob", { pattern: "**/*", path: c.home }, "k3"], ["bash", { command: "grep -r KEY " + c.home }, "k4"], ["bash", { command: "cat " + join(c.home, ".ssh", "id_rsa") }, "k5"]];
  const k = await go(keys, {}, true, { ask: async () => ({ choice: "no" }) }); assert.equal(k.cards.length, 1); assert.match(k.cards[0].why, /~\/\.ssh, one of the password and key folders/);
  const kAll = await go([...keys, ["grep", { pattern: "notes", path: join(c.home, "Desktop") }, "d1"], ["write", { file_path: join(c.out, "new.txt"), content: "x" }, "w1"]], {}, true);
  assert.deepEqual(kAll.cards.map((x) => x.id), ["k1", "k2", "k3", "k4", "k5", "w1"]); assert.ok(kAll.cards.slice(0, 5).every((x) => /~\/\.ssh, one of the password and key folders/.test(x.why))); assert.match(kAll.cards[5].why, /outside the working folders/);
});
test("OR tree and fd list folders as ls and find do: outside the chat's folders they ask in Manual, are refused on Never, and run on Always allow (2026-12-31)", async () => {
  const c = await computer(), outside = ["tree " + c.out, "tree -L 2 " + c.out, "fd . " + c.out, "fd -HI x " + c.out, "fd --search-path=" + c.out + " x", "fdfind x " + c.out], inside = ["tree", "tree -L 2 src", "fd x", "fd -t f x src", "fd -g '*.js' ."];
  const run = async (command, opts) => { const ran = []; const t = await loop(c.proj, [say("", [call("bash", { command, description: "Look" }, "b1")]), say("Done.")], { home: c.home, ...opts, deps: { exec: async (x) => { ran.push(String(x.command)); return { code: 0, output: "" }; } } }); return { ran: ran.some((x) => x.includes(command)), cards: t.events.filter((e) => e.type === "permission").length }; };
  for (const x of outside) {
    assert.deepEqual(await run(x, { ask: async () => ({ choice: "no" }) }), { ran: false, cards: 1 }, x);
    assert.deepEqual(await run(x, { rules: pageRules({ "folder:outsideRead": "deny" }) }), { ran: false, cards: 0 }, "Never: " + x);
    assert.deepEqual(await run(x, { rules: pageRules({ "folder:outsideRead": "allow" }) }), { ran: true, cards: 0 }, "Always allow: " + x);
  }
  for (const x of inside) assert.deepEqual(await run(x, {}), { ran: true, cards: 0 }, x);
});
