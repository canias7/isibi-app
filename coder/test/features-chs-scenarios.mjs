// HOOKS, THE SANDBOX, A FOLDER'S OWN CONNECTORS AND PLUGINS, AS THE PERSON USES THEM (2026-12-22; docs/features/
// connectors-hooks-sandbox.md): scenarios for test/plugins-ai-live.mjs with its scripted model, run through Coder's real local
// runner on Linux, and on a real Windows and Mac by the test buttons (suite plugins-dry, scenarios fx-all or their ids). No AI
// call. They run only when asked for by name, and in features-chs-live-1222.test.mjs. Each check expects Claude Code's
// documented behaviour (hooks.md, settings-reference.md, sandboxing.md, mcp.md).
import http from "node:http";
import { existsSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// (One hook program for every case: it writes what it was given to a log, then does what its case's file says.)
const HOOK = `import { appendFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url)), tag = process.argv[2];
let s = ""; for await (const d of process.stdin) s += d;
let input = {}; try { input = JSON.parse(s); } catch { input = { bad: s }; }
appendFileSync(join(dir, "log.jsonl"), JSON.stringify({ tag, at: Date.now(), pid: process.pid, args: process.argv.slice(3), cwd: process.cwd(), env: { root: process.env.CLAUDE_PROJECT_DIR || "", plugin: process.env.CLAUDE_PLUGIN_ROOT || "", file: process.env.CLAUDE_ENV_FILE || "" }, input }) + "\\n");
const f = join(dir, tag + ".json"), d = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
if (d.forever) { setInterval(() => {}, 1000); await new Promise(() => {}); }
if (d.sleep) await new Promise((ok) => setTimeout(ok, d.sleep));
if (d.crash) throw new Error("the hook crashed");
if (d.out !== undefined) process.stdout.write(typeof d.out === "string" ? d.out : JSON.stringify(d.out));
if (d.err) process.stderr.write(d.err);
process.exitCode = d.code || 0;
`;
const sl = (p) => String(p).replace(/\\/g, "/");

export function FEATURES({ WIN, put, installLocal, connector, REC, join, sleep }) {
  const MAC = process.platform === "darwin";
  const S = (s) => {
    const own = [];
    s.turns.forEach((t, k) => {
      (t.calls || []).forEach((c, i) => {
        if (c[2]) own.push([c[2], (o) => {
          const out = o.out(k, i), x = o.call(k, i), e = c[3];
          if (typeof e === "function") return e(out, x, o);
          if (e && e.not) return [!!x && !e.not.test(out), out.slice(0, 300)];
          return [!!x && e.test(out), out.slice(0, 300)];
        }]);
      });
      t.calls = (t.calls || []).map((c) => [c[0], c[1]]);
    });
    return { ...s, checks: (o, c, w) => [...own.map(([n, f]) => [n, () => f(o)]), ...(s.more ? s.more(o, c, w) : [])] };
  };
  const main = () => REC().main;
  const sh = (command, name, expect, more = {}) => ["bash", { command, description: "Test", ...more }, name, expect];
  const said = (t, re) => (main().byTurn[t] || []).some((m) => re.test(typeof m.content === "string" ? m.content : JSON.stringify(m.content || "")));
  // ── the hook program ──
  const kit = (c) => {
    const dir = join(c.top, "my hooks"), file = join(dir, "hook.mjs"); // (a space in its path, as a person's folder has)
    put(file, HOOK);
    const log = () => (existsSync(join(dir, "log.jsonl")) ? readFileSync(join(dir, "log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
    return {
      dir, file, log, of: (tag) => log().filter((x) => x.tag === tag), n: (tag) => log().filter((x) => x.tag === tag).length,
      /** A command hook of its case: what it prints and how it ends in `<tag>.json`. */
      h: (tag, does = null, more = {}) => { if (does) put(join(dir, tag + ".json"), JSON.stringify(does)); return { type: "command", command: "\"" + sl(process.execPath) + "\" \"" + sl(file) + "\" " + tag, ...more }; },
    };
  };
  const mine = (c, j) => put(join(c.home, ".coder", "settings.json"), JSON.stringify(j));
  const local = (c, j) => put(c.p(".coder", "settings.local.json"), JSON.stringify(j));
  const on = (matcher, ...hooks) => [{ ...(matcher === null ? {} : { matcher }), hooks }];
  const ask = (e, v) => ({ hookSpecificOutput: { hookEventName: e, ...v } });
  const notes = (o, t) => o.ev(t, "note").map((e) => String(e.text || ""));
  const sameDir = (a, b) => sl(a).toLowerCase().replace(/^\/private/, "") === sl(b).toLowerCase().replace(/^\/private/, "");
  const list = [];

  // ══ HOOKS ══
  list.push(S({
    id: "fx-hooks-files", what: "the three settings files together: all run, the same hook once, turned off by each file",
    setup: (c) => {
      const k = kit(c), same = k.h("same");
      mine(c, { hooks: { PreToolUse: on("Bash", k.h("home", { out: ask("PreToolUse", { additionalContext: "FROM-HOME" }) }), same) } });
      c.settings({ hooks: { PreToolUse: on("Bash", k.h("project", { out: ask("PreToolUse", { additionalContext: "FROM-PROJECT" }) }), same) } });
      local(c, { hooks: { PreToolUse: on("Bash", k.h("local", { out: ask("PreToolUse", { additionalContext: "FROM-LOCAL" }) }), same) } });
    },
    turns: [
      { trust: true, calls: [sh("echo ONE", "the command runs", /ONE/)] },
      { trust: true, before: (c) => local(c, { disableAllHooks: true }), calls: [sh("echo TWO", "with disableAllHooks in the local file the command runs", /TWO/)] },
      { trust: true, before: (c) => { const k = kit(c); local(c, {}); mine(c, { disableAllHooks: true, hooks: { PreToolUse: on("Bash", k.h("home2")) } }); c.settings({ disableAllHooks: false, hooks: { PreToolUse: on("Bash", k.h("project2")) } }); }, calls: [sh("echo THREE", "a false in the project's file over the person's true", /THREE/)] },
      { trust: true, before: (c) => { put(c.p(".coder", "settings.json"), "{ not json"); const k = kit(c); mine(c, { hooks: { PreToolUse: on("Bash", k.h("home3")) } }); }, calls: [sh("echo FOUR", "a broken project file stops nothing", /FOUR/)] },
    ],
    more: (o, c) => { const k = kit(c); return [
      ["all three ran, once each", () => [k.n("home") === 1 && k.n("project") === 1 && k.n("local") === 1, k.log().map((x) => x.tag).join()]],
      ["the same hook in three files ran once", () => [k.n("same") === 1, String(k.n("same"))]],
      ["what each added reached Coder", () => [said(0, /FROM-HOME/) && said(0, /FROM-PROJECT/) && said(0, /FROM-LOCAL/), ""]],
      ["turned back on by the project's false: both files' hooks ran", () => [k.n("home2") === 1 && k.n("project2") === 1, k.n("home2") + " " + k.n("project2")]],
      ["the person's own still ran beside the broken project file", () => [k.n("home3") === 1, String(k.n("home3"))]],
      ["its input: the event, tool, command, session, mode, model and window", () => { const x = (k.of("home")[0] || {}).input || {}; return [x.hook_event_name === "PreToolUse" && x.tool_name === "Bash" && x.tool_input.command === "echo ONE" && !!x.session_id && x.permission_mode === "auto" && !!x.model && x.context_window && x.context_window.context_window_size > 1000 && sameDir(x.cwd, c.proj), JSON.stringify(x).slice(0, 300)]; }],
      ["CLAUDE_PROJECT_DIR and the working folder are the project", () => { const x = k.of("home")[0] || { env: {} }; return [sameDir(x.env.root, c.proj) && sameDir(x.cwd, c.proj), x.env.root + " | " + x.cwd]; }],
    ]; },
  }));

  const cases = {
    text: { out: "PLAIN-TEXT" }, one: { code: 1, err: "oops one\nsecond line" }, two: { code: 2, err: "NOT-ALLOWED-TWO" }, crash: { crash: true },
    deny: { out: ask("PreToolUse", { permissionDecision: "deny", permissionDecisionReason: "DENIED-BY-JSON" }) },
    askme: { out: ask("PreToolUse", { permissionDecision: "ask", permissionDecisionReason: "PLEASE-ASK" }) },
    swap: { out: ask("PreToolUse", { permissionDecision: "allow", updatedInput: { command: "echo SWAPPED", description: "Test" } }) },
    badjson: { out: "{ \"decision\": " }, wrongev: { out: ask("PostToolUse", { permissionDecision: "deny" }) }, msg: { out: { systemMessage: "HELLO-PERSON" } },
    block: { out: { decision: "block", reason: "OLD-WAY-BLOCK" } }, fail: { code: 1, err: "broken guard" }, huge: { out: ask("PreToolUse", { additionalContext: "H".repeat(12000) + "HUGE-END" }) }, odd: { out: ask("PreToolUse", { additionalContext: "Ünï © 日本 \"q\" $HOME `x`" }) },
  };
  list.push(S({
    id: "fx-hooks-answers", what: "how a hook ends: exit 0, 1, 2, a crash, a missing program, each JSON answer, broken JSON, long and odd text",
    setup: (c) => {
      const k = kit(c);
      const only = (tag, more = {}) => k.h(tag, cases[tag], { if: "Bash(echo case-" + tag + "*)", ...more });
      mine(c, { hooks: { PreToolUse: [...on("Bash", ...Object.keys(cases).filter((t) => t !== "fail").map((t) => only(t)), only("fail", { onFailure: "block" })), ...on("Bash", { type: "command", command: "no-such-program-1222", if: "Bash(echo case-gone*)" }, { type: "command", command: "no-such-program-1222b", if: "Bash(echo case-guard*)", onFailure: "block" })] } });
    },
    turns: [{ mode: "manual", page: { bash: { any: "allow" } }, allow: ["Bash(echo *)"], calls: [
      sh("echo case-text", "exit 0 with plain text: the command runs", /case-text/), sh("echo case-one", "exit 1: the command still runs", /case-one/),
      sh("echo case-two", "exit 2: refused with the hook's own words", /NOT-ALLOWED-TWO/), sh("echo case-crash", "a crash: the command still runs", /case-crash/),
      sh("echo case-gone", "a program that isn't there: the command still runs", /case-gone/), sh("echo case-guard", "the same with onFailure block: refused", /onFailure is "block"/),
      sh("echo case-deny", "JSON deny: refused with its reason", /DENIED-BY-JSON/), sh("echo case-askme", "JSON ask: runs after the card", /case-askme/),
      sh("echo case-swap", "allow with a new command: the new one runs", (out) => [/SWAPPED/.test(out) && !/case-swap/.test(out), out.slice(0, 200)]),
      sh("echo case-badjson", "JSON cut short on exit 0: the command runs", /case-badjson/), sh("echo case-wrongev", "an answer that names another event counts for nothing", /case-wrongev/),
      sh("echo case-msg", "a message for the person: the command runs", /case-msg/), sh("echo case-block", "the old \"decision\": \"block\": refused", /OLD-WAY-BLOCK/),
      sh("echo case-fail", "exit 1 with onFailure block: refused", /onFailure is "block"/), sh("echo case-huge", "12,000 characters of context: the command runs", /case-huge/), sh("echo case-odd", "odd characters: the command runs", /case-odd/),
    ] }],
    more: (o, c) => [
      ["plain text on exit 0 is not told to Coder before a tool", () => [!said(0, /PLAIN-TEXT/), ""]],
      ["exit 1 is said to the person in one line", () => [notes(o, 0).some((t) => /hook error/.test(t) && /oops one/.test(t) && !/second line/.test(t)), notes(o, 0).filter((t) => /hook error/.test(t)).join(" | ").slice(0, 300)]],
      ["the missing program is said too", () => [notes(o, 0).some((t) => /not found|not recognized/i.test(t)), notes(o, 0).filter((t) => /no-such|found/.test(t)).join(" | ").slice(0, 300)]],
      ["the ask's card carries the reason and where the hook is from", () => { const k = o.cards(0); return [k.length === 1 && /PLEASE-ASK/.test(JSON.stringify(k[0])) && /\[settings\]/.test(JSON.stringify(k[0])), k.map((e) => JSON.stringify(e)).join().slice(0, 300)]; }],
      ["the message is shown to the person", () => [notes(o, 0).some((t) => t === "HELLO-PERSON"), ""]],
      ["the long context is saved to a file, its start told", () => [!said(0, /HUGE-END/) && said(0, /H{500}/), ""]],
      ["the odd characters arrive unchanged", () => [said(0, /Ünï © 日本 "q" \$HOME `x`/), ""]],
    ],
  }));

  list.push(S({
    id: "fx-hooks-time", what: "a hook that never ends, and one slower than its limit: stopped, their programs gone",
    setup: (c) => { const k = kit(c); mine(c, { hooks: { PreToolUse: on("Bash", k.h("endless", { forever: true }, { timeout: 2, if: "Bash(echo endless*)" }), k.h("guard", { forever: true }, { timeout: 2, onFailure: "block", if: "Bash(echo guarded*)" }), ...(process.platform === "linux" ? [{ type: "command", command: "setsid sleep 4321.75 & wait", timeout: 2, if: "Bash(echo endless*)" }] : [])), UserPromptSubmit: on(null, k.h("slowsay", { sleep: 6000, out: "SLOW-CONTEXT" }, { timeout: 1 })) } }); },
    turns: [{ calls: [sh("echo endless", "the command runs once the hook's 2 seconds are over", /endless/), sh("echo guarded", "with onFailure block it is refused as timed out", /timed out/)] }],
    more: (o, c) => { const k = kit(c), alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } }; return [
      ["the endless programs are gone", async () => { const p = [...k.of("endless"), ...k.of("guard")]; for (let i = 0; i < 40 && p.some((x) => alive(x.pid)); i++) await sleep(250); return [p.length === 2 && p.every((x) => !alive(x.pid)), p.map((x) => x.pid + ":" + alive(x.pid)).join()]; }],
      ...(process.platform === "linux" ? [["and one it had started in a session of its own", async () => { const on = () => { try { return execFileSync("pgrep", ["-fx", "sleep 4321.75"], { encoding: "utf8" }).trim(); } catch { return ""; } }; for (let i = 0; i < 20 && on(); i++) await sleep(250); const left = on(); for (const p of left.split("\n").filter(Boolean)) process.kill(Number(p)); return [!left, left]; }]] : []),
      ["the message's hook: named, its limit said, its words dropped", () => [notes(o, 0).some((t) => /Timed out after 1 second; its output was discarded/.test(t) && /hook\.mjs/.test(t)) && !said(0, /SLOW-CONTEXT/), notes(o, 0).join(" | ").slice(0, 300)]],
      ["it did not hold the chat up", () => [o.ms < 40_000, o.ms + " ms"]],
    ]; },
  }));

  list.push(S({
    id: "fx-hooks-match", what: "matchers and `if`: exact names, lists, patterns, everything, a wrong pattern, and how a Bash rule reads a command",
    setup: (c) => {
      const k = kit(c), m = (tag, matcher) => ({ ...(matcher === undefined ? {} : { matcher }), hooks: [k.h(tag)] });
      const i = (tag, rule) => ({ matcher: "Bash", hooks: [k.h(tag, null, { if: rule })] });
      put(c.p("a.txt"), "A\n"); connector(c, "tool-box", [{ name: "look", description: "Looks" }]);
      mine(c, { hooks: { PreToolUse: [m("none"), m("empty", ""), m("star", "*"), m("exact", "Bash"), m("lower", "bash"), m("part", "Bas"), m("list", "Edit|Read"), m("comma", "Edit, Read"), m("rx", "^(Bash|Read)$"), m("mcp", "mcp__tool-box__.*"), m("mcpshort", "mcp__tool-box"),
        i("i-push", "Bash(git push *)"), i("i-rm", "Bash(rm *)"), i("i-other", "Bash(npm test)")] } });
    },
    turns: [{ mode: "bypassPermissions", calls: [
      sh("FOO=bar git push --dry-run origin nowhere 2>/dev/null; echo A1", "a command with a variable in front", /A1/), sh("true && git push --dry-run origin nowhere 2>/dev/null; echo A2", "a command after &&", /A2/),
      sh("echo $(rm -f zz-none) A3", "a command inside $( )", /A3/), ["read", { file_path: "a.txt" }, "a read", /A/], ["mcp__tool-box__look", { q: "x" }],
    ] }],
    more: (o, c) => { const k = kit(c), n = (t) => k.n(t), many = main().calls.filter((x) => x.out !== null).length; return [
      ["no matcher, an empty one and * run for every tool", () => [n("none") >= 4 && n("none") === n("empty") && n("none") === n("star"), [n("none"), n("empty"), n("star"), many].join()]],
      ["Bash only for Bash; \"bash\" and \"Bas\" for nothing", () => [n("exact") === 3 && n("lower") === 0 && n("part") === 0, [n("exact"), n("lower"), n("part")].join()]],
      ["a | list and a , list are exact names", () => [n("list") === 1 && n("comma") === 1, n("list") + " " + n("comma")]],
      ["a pattern", () => [n("rx") === 4, String(n("rx"))]],
      ["a connector's tools by pattern, or by the server's name alone", () => { const called = main().calls.some((x) => x.name === "mcp__tool-box__look" && !/not a tool|No such tool|tool_search/i.test(String(x.out))); return [n("mcp") === (called ? 1 : n("mcp")) && n("mcpshort") <= 1, n("mcp") + " " + n("mcpshort") + " " + String((main().calls.find((x) => x.name === "mcp__tool-box__look") || {}).out).slice(0, 120)]; }],
      ["Bash(git push *) sees it behind a variable and after &&, and runs on a $( ) it can't be sure of", () => [n("i-push") === 3, String(n("i-push"))]],
      ["Bash(rm *) sees it inside $( )", () => [n("i-rm") >= 1, String(n("i-rm"))]],
      ["another command's rule runs only on that $( )", () => [n("i-other") === 1, String(n("i-other"))]],
    ]; },
  }));
  list.push(S({
    id: "fx-hooks-badmatch", what: "a matcher that is not a valid pattern: the calls it would guard are refused, and the chat says where it is",
    setup: (c) => { const k = kit(c); mine(c, { hooks: { PreToolUse: on("Bash(", k.h("never")) } }); },
    turns: [{ calls: [sh("echo X1", "the command is refused", { not: /^X1/ })] }],
    more: (o, c) => [["the chat names the setting", () => [notes(o, 0).some((t) => /matcher/i.test(t)), notes(o, 0).join(" | ").slice(0, 300)]], ["the hook itself did not run", () => [kit(c).n("never") === 0, ""]]],
  }));

  list.push(S({
    id: "fx-hooks-async", what: "hooks in the background: the tool doesn't wait, the words come later, exit 2 wakes the chat",
    setup: (c) => { const k = kit(c); mine(c, { hooks: { PostToolUse: on("Bash", k.h("later", { sleep: 2500, out: { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "LATER-WORDS" } } }, { async: true, if: "Bash(echo first*)" }), k.h("wake", { sleep: 1500, code: 2, err: "WAKE-WORDS" }, { asyncRewake: true, if: "Bash(echo first*)" })) } }); },
    turns: [{ calls: [sh("echo first", "the command answers at once", /first/), sh("sleep 5; echo second", "the next command", /second/)] }, { calls: [sh("echo third", "a later message", /third/)] }],
    more: (o) => [["what the background hook said reached Coder later", () => [said(1, /LATER-WORDS/), ""]], ["and the one that exited 2", () => [said(1, /WAKE-WORDS/), ""]]],
  }));

  // (A stand-in for the person's own hook service, on this computer.)
  let srv = null, hits = [];
  list.push(S({
    id: "fx-hooks-http", what: "http hooks: what is sent, a refusal, a server error, a dead address, headers with a variable, and the allowed list",
    env: { HOOK_KEY_1222: "k-value" },
    setup: async (c) => {
      hits = [];
      srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => { hits.push({ url: q.url, method: q.method, auth: q.headers.authorization || "", other: q.headers["x-other"] || "", body: b }); if (q.url === "/deny") { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(ask("PreToolUse", { permissionDecision: "deny", permissionDecisionReason: "HTTP-NO" }))); } else if (q.url === "/500") { r.statusCode = 500; r.end("sorry"); } else if (q.url === "/slow") { setTimeout(() => r.end("{}"), 20_000).unref(); } else if (q.url === "/text") r.end("not json"); else r.end(""); }); });
      await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
      const at = "http://127.0.0.1:" + srv.address().port, h = (p, cmd, more = {}) => ({ type: "http", url: at + p, if: "Bash(echo " + cmd + "*)", ...more });
      mine(c, { allowedHttpHookUrls: [at + "/*", "http://127.0.0.1:1/*"], hooks: { PreToolUse: on("Bash", h("/ok", "h-ok", { headers: { Authorization: "Bearer $HOOK_KEY_1222", "X-Other": "$HOME" }, allowedEnvVars: ["HOOK_KEY_1222"] }), h("/deny", "h-deny"), h("/500", "h-500"), h("/slow", "h-slow", { timeout: 1 }), h("/text", "h-text"), { type: "http", url: "http://127.0.0.1:1/dead", if: "Bash(echo h-dead*)" }, { type: "http", url: "http://example.invalid/x", if: "Bash(echo h-list*)" }) } });
    },
    turns: [{ calls: [sh("echo h-ok", "an empty 200: runs", /h-ok/), sh("echo h-deny", "a JSON deny: refused", /HTTP-NO/), sh("echo h-500", "a 500: runs", /h-500/), sh("echo h-slow", "past its time limit: runs", /h-slow/), sh("echo h-text", "an answer that is not JSON: runs", /h-text/), sh("echo h-dead", "nobody there: runs", /h-dead/), sh("echo h-list", "an address off the allowed list: runs", /h-list/)] }],
    more: (o) => [
      ["the event was posted as JSON", () => { const x = hits.find((y) => y.url === "/ok") || {}; let j = {}; try { j = JSON.parse(x.body); } catch { /* not */ } return [x.method === "POST" && j.tool_input && j.tool_input.command === "echo h-ok", JSON.stringify(x).slice(0, 200)]; }],
      ["the named variable is filled in a header, any other left empty", () => { const x = hits.find((y) => y.url === "/ok") || {}; return [x.auth === "Bearer k-value" && x.other === "", x.auth.replace("k-value", "<filled>") + " | " + x.other]; }],
      ["each failure is one line for the person", () => { const t = notes(o, 0).join("\n"); return [/500/.test(t) && /Timed out/.test(t) && /JSON/.test(t) && /allowedHttpHookUrls/.test(t), t.slice(0, 400)]; }],
      ["the stand-in is closed", async () => { srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); return true; }],
    ],
  }));

  const EVENTS = ["SessionStart", "InstructionsLoaded", "UserPromptSubmit", "UserPromptExpansion", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PostToolBatch", "TaskCreated", "TaskCompleted", "SubagentStart", "SubagentStop", "CwdChanged", "FileChanged", "PreCompact", "PostCompact", "ConfigChange", "MessageDisplay", "Stop", "SessionEnd"];
  list.push(S({
    id: "fx-hooks-events", what: "every event a chat goes through, with what each is told",
    setup: (c) => {
      const k = kit(c), hooks = {};
      put(c.p("CODER.md"), "The folder's rules."); put(c.p("sub", "x.txt"), "x"); put(c.p("watched.env"), "A=1\n");
      c.skill("ship", "description: Ships it", "SHIP-TEXT $ARGUMENTS");
      for (const e of EVENTS) hooks[e] = on(e === "FileChanged" ? "watched.env" : null, k.h("ev-" + e, e === "UserPromptExpansion" ? { out: "EXPANSION-WORDS" } : e === "SessionStart" ? { out: "START-WORDS" } : e === "UserPromptSubmit" ? { out: "PROMPT-WORDS" } : null, e === "SessionEnd" ? { timeout: 20 } : {}));
      mine(c, { hooks });
    },
    turns: [
      { mode: "bypassPermissions", calls: [sh("cd sub && pwd", "a command that moves", /sub/), sh("exit 3", "a command that fails", /3/), sh("cd ..", "back", /[\s\S]*/), sh("sleep 1.2; echo B=2 >> watched.env; sleep 2.5; echo CHANGED", "a file that is watched changes", /CHANGED/), ["task_create", { subject: "One", description: "D" }], ["task_update", { taskId: "1", status: "completed" }], ["agent", { description: "Look", prompt: "Look", subagent_type: "general-purpose", run_in_background: false }]] },
      { mode: "bypassPermissions", text: "/ship to-staging", calls: [] },
      { mode: "bypassPermissions", text: "/compact", compact: true, calls: [] },
      { mode: "bypassPermissions", calls: [sh("echo LAST", "after the summary", /LAST/)] },
    ],
    more: (o, c) => { const k = kit(c), of = (e) => k.of("ev-" + e).map((x) => x.input); return [
      ...EVENTS.filter((e) => e !== "SessionEnd" && e !== "ConfigChange").map((e) => [e + " ran, told its name, the chat and the folder", () => { const x = of(e); return [x.length > 0 && x.every((y) => y.hook_event_name === e && y.session_id && y.cwd), x.length + "× " + JSON.stringify(x[0] || {}).slice(0, 280)]; }]),
      ["the skill's hook is told its name and words, and what it prints reaches Coder", () => { const x = of("UserPromptExpansion")[0] || {}; return [x.command_name === "ship" && /to-staging/.test(x.command_args || "") && said(1, /EXPANSION-WORDS/), JSON.stringify(x).slice(0, 250)]; }],
      ["SessionStart's and UserPromptSubmit's words reach Coder", () => [said(0, /START-WORDS/) && said(0, /PROMPT-WORDS/), ""]],
      ["SessionStart: a new chat, then after the summary", () => { const x = of("SessionStart").map((y) => y.source); return [x[0] === "startup" && x.includes("compact"), x.join()]; }],
      ["a failed command goes to PostToolUseFailure, not PostToolUse", () => [of("PostToolUseFailure").some((x) => x.tool_input && x.tool_input.command === "exit 3") && !of("PostToolUse").some((x) => x.tool_input && x.tool_input.command === "exit 3"), ""]],
      ["the helper's end names the helper's model", () => { const x = of("SubagentStop")[0] || {}; return [!!x.model && !!x.agent_id && x.agent_type === "general-purpose", JSON.stringify(x).slice(0, 200)]; }],
      ["the model and its window are left out of events with no tool's context", () => [EVENTS.filter((e) => ["InstructionsLoaded", "PreCompact", "UserPromptSubmit"].includes(e)).every((e) => of(e).every((x) => x.model === undefined && x.context_window === undefined)), ""]],
      ["SessionEnd runs as the chat closes", async () => { const ms = o.r.sessionEndMs(); o.r.endCommands(); await o.r.sessionEnd("other"); for (let i = 0; i < 60 && !of("SessionEnd").length; i++) await sleep(250); const x = of("SessionEnd"); return [ms === 20_000 && x.length === 1 && x[0].reason === "other", x.length + "× " + JSON.stringify(x[0] || {}).slice(0, 160)]; }],
    ]; },
  }));

  list.push(S({
    id: "fx-hooks-say", what: "what each other event's hook may do: tasks refused, a card answered, a tool's answer changed, a helper kept going, a message stopped, a summary refused, variables kept",
    setup: (c) => {
      const k = kit(c);
      // (Writes a variable into the file Coder names, as a SessionStart hook may.)
      const envHook = { type: "command", command: "echo 'export CHS_KEPT=\"kept value\"' >> \"$CLAUDE_ENV_FILE\"" };
      mine(c, { hooks: {
        SessionStart: on(null, envHook),
        TaskCreated: on(null, k.h("t-new", { code: 2, err: "NO-SUCH-TASKS" })),
        PermissionRequest: [...on("Bash", k.h("p-yes", { out: ask("PermissionRequest", { decision: { behavior: "allow" } }) }, { if: "Bash(touch yes*)" }), k.h("p-no", { out: ask("PermissionRequest", { decision: { behavior: "deny", message: "NOT-BY-HOOK" } }) }, { if: "Bash(touch no*)" }))],
        PostToolUse: on("Bash", k.h("after", { out: { decision: "block", reason: "LOOK-AGAIN", hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "AFTER-WORDS" } } }, { if: "Bash(echo after*)" })),
        SubagentStop: on(null, k.h("sub", { code: 2, err: "HELPER-GO-ON" })),
        UserPromptSubmit: on(null, k.h("msg", null)),
        PreCompact: on(null, k.h("squash", { code: 2, err: "NOT-NOW" })),
      } });
    },
    turns: [
      { mode: "manual", answer: "hook", allow: ["Bash(printenv *)"], page: { "task-list": "allow", agent: "allow" }, calls: [sh("printenv CHS_KEPT", "a variable a SessionStart hook wrote is there in commands", /^kept value/), ["task_create", { subject: "Two", description: "D" }, "a new task is refused with the hook's words", /NO-SUCH-TASKS/], sh("touch yes.txt && echo YES-RAN", "the card a hook allows: it runs", /YES-RAN/), sh("touch no.txt", "the card a hook denies: refused with its words", /NOT-BY-HOOK/), sh("echo after", "a tool's answer comes with what the hook said", /after/), ["agent", { description: "Look", prompt: "Look", subagent_type: "general-purpose", run_in_background: false }]] },
      { mode: "bypassPermissions", before: (c) => put(join(kit(c).dir, "msg.json"), JSON.stringify({ code: 2, err: "MESSAGE-STOPPED" })), text: "Do the secret thing", calls: [sh("echo NEVER")] },
      { mode: "bypassPermissions", before: (c) => put(join(kit(c).dir, "msg.json"), "{}"), text: "/compact", compact: true, calls: [] },
      { mode: "bypassPermissions", calls: [sh("echo STILL", "the chat goes on", /STILL/)] },
    ],
    more: (o, c) => { const k = kit(c); return [
// (A card may show beside its hook, as documented: whoever answers first. Nobody else answers here, so the hooks did.)
      ["each card was answered by its hook, once", () => [k.n("p-yes") === 1 && k.n("p-no") === 1, k.n("p-yes") + " " + k.n("p-no")]],
      ["the file was made, the other not", () => [existsSync(c.p("yes.txt")) && !existsSync(c.p("no.txt")), ""]],
      ["after a tool: both the reason and the words reach Coder", () => [said(0, /LOOK-AGAIN/) && said(0, /AFTER-WORDS/), ""]],
      ["the helper was told to go on, and it ended all the same", () => [k.n("sub") >= 2 && k.n("sub") <= 9 && k.of("sub").slice(1).every((x) => x.input.stop_hook_active === true), String(k.n("sub"))]],
      ["the stopped message never reached Coder, and the person is told why", () => [!main().calls.some((x) => x.args.command === "echo NEVER") && /MESSAGE-STOPPED/.test(JSON.stringify(o.turns[1].ev)) && !said(3, /Do the secret thing/), JSON.stringify(o.turns[1].ev).slice(0, 300)]],
      ["the summary was refused, and said", () => [/NOT-NOW/.test(JSON.stringify(o.turns[2].ev)) && said(3, /yes\.txt/), JSON.stringify(o.turns[2].ev).slice(0, 300)]],
    ]; },
  }));

  list.push(S({
    id: "fx-hooks-stop", what: "a Stop hook that never lets go: eight times, then the turn ends; an ordinary one once; continue: false",
    setup: (c) => { const k = kit(c); mine(c, { hooks: { Stop: on(null, k.h("stop", { out: { decision: "block", reason: "KEEP-GOING" } })) } }); },
    turns: [{ calls: [sh("echo S1", "the work", /S1/)] }, { before: (c) => { const k = kit(c); mine(c, { hooks: { PostToolUse: on("Bash", k.h("halt", { out: { continue: false, stopReason: "HALT-NOW" } })) } }); }, calls: [sh("echo S2"), sh("echo S3")] }],
    more: (o, c) => { const k = kit(c); return [
      ["asked nine times: eight kept it going, the ninth was overridden", () => [k.n("stop") === 9, String(k.n("stop"))]],
      ["stop_hook_active is false first, then true", () => { const x = k.of("stop").map((y) => y.input.stop_hook_active); return [x[0] === false && x.slice(1).every((y) => y === true), x.join()]; }],
      ["the chat says why it ended", () => [notes(o, 0).some((t) => /Stop hooks blocked 8 times in a row/.test(t)), notes(o, 0).slice(-2).join(" | ").slice(0, 300)]],
      ["continue: false ends the turn there, with its reason", () => [!main().calls.some((x) => x.args.command === "echo S3") && /HALT-NOW/.test(JSON.stringify(o.turns[1].ev)), ""]],
    ]; },
  }));

  list.push(S({
    id: "fx-hooks-shells", what: "how a hook is started: a line for the shell, a program with its words as they are, PowerShell; and from a folder that is gone",
    setup: (c) => {
      const k = kit(c), x = { type: "command", command: process.execPath, args: [k.file, "exec", "a b", "$HOME", "\"q\"", "", "ü"] };
      mine(c, { hooks: { PreToolUse: on("Bash", k.h("line"), x, ...(WIN ? [{ type: "command", shell: "powershell", command: "& '" + process.execPath + "' '" + k.file + "' ps" }] : [])) } });
      mkdirSync(c.p("gone"), { recursive: true });
    },
    turns: [{ mode: "bypassPermissions", calls: [sh("echo R1", "runs", /R1/), ...(WIN ? [] : [sh("cd gone && rm -rf ../gone && echo R2", "a command that removes its own folder", /R2/), sh("echo R3", "the next one", /./)])] }],
    more: (o, c) => { const k = kit(c); return [
      ["the shell line ran, from a path with a space", () => [k.n("line") >= 1, String(k.n("line"))]],
      ["the program's words arrive exactly as written", () => { const x = (k.of("exec")[0] || {}).args || []; return [JSON.stringify(x) === JSON.stringify(["a b", "$HOME", "\"q\"", "", "ü"]), JSON.stringify(x)]; }],
      ...(WIN ? [["the PowerShell hook ran", () => [k.n("ps") >= 1, String(k.n("ps"))]]] : [["after its folder was removed the hooks still run", () => [k.n("line") === 3 && k.n("exec") === 3, k.n("line") + " " + k.n("exec") + " " + String(o.out(0, 2)).slice(0, 160)]]]),
    ]; },
  }));

  list.push(S({
    id: "fx-hooks-once", what: "a skill's hook with once: true runs once; without it, each time; in the settings, once is ignored",
    setup: (c) => { const k = kit(c), y = (tag, once) => "        - type: command\n          command: " + JSON.stringify(k.h(tag).command) + (once ? "\n          once: true" : ""); c.skill("guarded", "description: G\nhooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n" + y("once", true) + "\n" + y("every", false), "GUARD-TEXT"); mine(c, { hooks: { PreToolUse: on("Bash", k.h("set-once", null, { once: true })) } }); },
    turns: [{ mode: "bypassPermissions", trust: true, calls: [["skill", { skill: "guarded" }, "the skill loads", /GUARD-TEXT/], sh("echo O1", "1", /O1/), sh("echo O2", "2", /O2/)] }],
    more: (o, c) => { const k = kit(c); return [["once: 1, every: 2, in the settings: 2", () => [k.n("once") === 1 && k.n("every") === 2 && k.n("set-once") === 2, [k.n("once"), k.n("every"), k.n("set-once")].join()]]]; },
  }));

  // ══ PLUGINS, AS THE PERSON INSTALLS, TURNS OFF, UPDATES AND REMOVES THEM ══
  const plugHooks = (c) => JSON.stringify({ hooks: { PreToolUse: on("Bash", { type: "command", command: "\"" + sl(process.execPath) + "\" \"${CLAUDE_PLUGIN_ROOT}/hook.mjs\" p" }), UserPromptSubmit: on(null, { type: "command", command: "sh \"${CLAUDE_PLUGIN_ROOT}/missing.sh\" || exit 2" }) } });
  const store = async (c) => (await import("../container/local-plugin-install.mjs")).makeLocalPlugins({ home: c.home });
  const ranAt = (c, o) => { const f = []; const d = join(c.home, ".coder", "plugins", "cache"); try { for (const x of execFileSync(process.execPath, ["-e", "const{readdirSync,statSync}=require('fs'),{join}=require('path');const w=(d)=>{for(const e of readdirSync(d,{withFileTypes:true})){const p=join(d,e.name);if(e.isDirectory())w(p);else if(e.name==='log.jsonl')console.log(p)}};w(process.argv[1])", d], { encoding: "utf8" }).split("\n").filter(Boolean)) f.push(x); } catch { /* none */ } return f; };
  list.push(S({
    id: "fx-plugins-life", what: "two plugins with the same hook line: both run; one turned off, updated, turned on, removed, each from the next message",
    setup: async (c) => { await installLocal(c, { uno: { "hook.mjs": HOOK, "hooks/hooks.json": plugHooks(c), "skills/hi/SKILL.md": "---\ndescription: Hi\n---\nHI-ONE" }, dos: { "hook.mjs": HOOK, "hooks/hooks.json": plugHooks(c) } }); },
    turns: [
      { calls: [sh("echo P1", "both on", /P1/), ["skill", { skill: "uno:hi" }, "its skill", /HI-ONE/]] },
      { before: async (c) => { (await store(c)).setPluginEnabled("uno@test-market", false); }, calls: [sh("echo P2", "one off", /P2/), ["skill", { skill: "uno:hi" }, "its skill is gone", /Unknown skill/]] },
      { before: async (c) => { put(join(c.top, "market", "uno", "skills", "hi", "SKILL.md"), "---\ndescription: Hi\n---\nHI-TWO"); put(join(c.top, "market", "uno", ".claude-plugin", "plugin.json"), JSON.stringify({ name: "uno", description: "x", version: "2.0.0" })); c.upd = await (await store(c)).updatePlugin("uno@test-market"); }, calls: [["skill", { skill: "uno:hi" }, "updated while off: still off", /Unknown skill/]] },
      { before: async (c) => { (await store(c)).setPluginEnabled("uno@test-market", true); }, calls: [["skill", { skill: "uno:hi" }, "on again: the new version", /HI-TWO/], sh("echo P3", "both again", /P3/)] },
      { before: async (c) => { c.rem = (await store(c)).removePlugin("uno@test-market"); }, calls: [["skill", { skill: "uno:hi" }, "removed: gone", /Unknown skill/], sh("echo P4", "only the other", /P4/)] },
    ],
    more: (o, c) => { const all = () => ranAt(c).flatMap((f) => readFileSync(f, "utf8").trim().split("\n").map((l) => ({ f, ...JSON.parse(l) }))); const cmds = (n) => all().filter((x) => sl(x.f).includes("/" + n + "/")).map((x) => x.input.tool_input.command); return [
      ["the other plugin's hook ran for every command", () => [cmds("dos").join() === "echo P1,echo P2,echo P3,echo P4", cmds("dos").join()]],
      ["a missing script in a plugin's message hook stopped nothing, and is said", () => [notes(o, 0).some((t) => /hook error/.test(t)), notes(o, 0).join(" | ").slice(0, 250)]],
      ["the update says the version it came from; the removal is done", () => [c.upd && c.upd.from === "1.0.0" && !c.upd.error && c.rem && c.rem.ok === true, JSON.stringify([c.upd, c.rem]).slice(0, 200)]],
      ["the removed plugin's files are gone", () => [!ranAt(c).some((f) => sl(f).includes("/uno/")), ""]],
      ["each ran in its own folder", () => [all().every((x) => sameDir(x.env.plugin, join(x.f, ".."))), ""]],
    ]; },
  }));

  // ══ A FOLDER'S OWN CONNECTORS: .mcp.json AND ITS QUESTION ══
  const SRV = (name) => `const T=[{name:"look",description:"Looks",inputSchema:{type:"object",properties:{q:{type:"string"}}}}];let b="";const out=(o)=>process.stdout.write(JSON.stringify(o)+"\\n");process.stdin.on("data",(d)=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const l=b.slice(0,i).trim();b=b.slice(i+1);if(!l)continue;const m=JSON.parse(l);if(m.id===undefined)continue;if(m.method==="initialize")out({jsonrpc:"2.0",id:m.id,result:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"${name}",version:"1"}}});else if(m.method==="tools/list")out({jsonrpc:"2.0",id:m.id,result:{tools:T}});else if(m.method==="tools/call")out({jsonrpc:"2.0",id:m.id,result:{content:[{type:"text",text:"${name} says "+(m.params.arguments.q||"")+" "+(process.env.SRV_X||"-")+" secret:"+(process.env.CHS_API_TOKEN?"seen":"hidden")}]}});else out({jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}});}});`;
  const srvAt = (c, name, more = {}) => { const f = join(c.top, "servers", name + ".mjs"); put(f, SRV(name)); return { command: process.execPath, args: [f], ...more }; };
  const mcp = (o, body, q = "") => o.r.call(body ? "POST" : "GET", "/mcp" + q, body || undefined);
  const tool = (key, name, e) => ["mcp__" + key + "__look", { q: "hi" }, name, e];
  list.push(S({
    id: "fx-mcpjson", what: "a folder's .mcp.json: nothing starts before you say yes; approve, turn off, never, remove; what it names and gets",
    env: { CHS_API_TOKEN: "t-value", CHS_WORD: "filled" },
    setup: (c) => {
      put(c.p(".mcp.json"), JSON.stringify({ mcpServers: { shared: srvAt(c, "shared", { env: { SRV_X: "${CHS_WORD}-${CHS_NONE:-plain}" } }), other: srvAt(c, "other"), dead: { command: "no-such-server-1222" }, crash: { command: process.execPath, args: ["-e", "process.exit(3)"] } } }));
      put(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { mine: srvAt(c, "mine") } }));
      const k = kit(c); mine(c, { hooks: { PreToolUse: on("mcp__.*", k.h("mcp")) } });
    },
    turns: [
      { mode: "bypassPermissions", trust: false, calls: [["tool_search", { query: "select:mcp__shared__look,mcp__mine__look", max_results: 5 }, "before the yes only your own server's tool is there", (out) => [/mcp__mine__look/.test(out) && !/mcp__shared__look/.test(out), out.slice(0, 200)]], tool("mine", "your own server answers; the secret in your environment is kept from it", /mine says hi - secret:hidden/)] },
      { mode: "bypassPermissions", trust: true, before: async (c, w, o) => { o.pend = (await mcp({ r: o.r }, null, "?pending=1")).body; o.ap = (await mcp(o, { action: "approve", server: "shared", trust: true })).body; await mcp(o, { action: "reject", server: "other", trust: true }); await mcp(o, { action: "approve", server: "dead", trust: true }); await mcp(o, { action: "approve", server: "crash", trust: true }); }, calls: [["tool_search", { query: "select:mcp__shared__look,mcp__other__look", max_results: 5 }, "after the yes the approved one's tool is there, the refused one's not", (out) => [/mcp__shared__look/.test(out) && !/mcp__other__look/.test(out), out.slice(0, 200)]], tool("shared", "it answers, its variables filled, a default used", /shared says hi filled-plain secret:hidden/)] },
      { mode: "bypassPermissions", trust: true, before: async (c, w, o) => { o.never = (await mcp(o, { action: "tool", server: "shared", tool: "look", perm: "block", trust: true })).body; }, calls: [tool("shared", "a tool set to Never does not run", { not: /shared says/ })] },
      { mode: "manual", trust: true, before: async (c, w, o) => { await mcp(o, { action: "tool", server: "shared", tool: "look", perm: "ask", trust: true }); }, calls: [tool("shared", "set to Ask it runs after the card", /shared says/)] },
      { mode: "manual", trust: true, before: async (c, w, o) => { await mcp(o, { action: "tool", server: "shared", tool: "look", perm: "allow", trust: true }); }, calls: [tool("shared", "set to Always allow it runs with no card", /shared says/)] },
      { mode: "manual", trust: true, before: async (c, w, o) => { await mcp(o, { action: "disable", server: "shared", trust: true }); }, calls: [tool("shared", "turned off it does not run", { not: /shared says/ })] },
      { mode: "manual", trust: true, before: async (c, w, o) => { await mcp(o, { action: "enable", server: "shared", trust: true }); o.gone = (await mcp(o, { action: "remove", server: "mine", trust: true })).body; }, calls: [tool("shared", "turned on again it runs", /shared says/), tool("mine", "a removed one does not", { not: /mine says/ })] },
    ],
    more: (o, c) => { const k = kit(c), st = async (n) => ((await mcp(o)).body.servers || []).find((x) => x.name === n) || {}; return [
      ["the question names every server with what it runs", () => { const p = (o.pend || {}).pending || []; return [p.length === 4 && p.every((x) => x.name && x.kind === "computer" && x.shown), JSON.stringify(p).slice(0, 300)]; }],
      ["one that isn't there says so; one that ends at once says so", async () => { const a = await st("dead"), b = await st("crash"); return [a.status === "failed" && !!a.why && b.status === "failed" && !!b.why, JSON.stringify([a.why, b.why]).slice(0, 300)]; }],
      ["the refused one stays refused", async () => { const a = await st("other"); return [a.status === "rejected", a.status]; }],
      ["Ask gave one card, Always allow none", () => [o.cards(3).length === 1 && o.cards(4).length === 0, o.cards(3).length + " " + JSON.stringify(o.cards(4))]],
      ["its hooks are told the server and where it came from", () => { const x = k.of("mcp").map((y) => y.input.mcp_server || {}); return [x.some((y) => y.name === "mine" && y.source === "user") && x.some((y) => y.name === "shared" && y.source === "project"), JSON.stringify(x.slice(0, 3))]; }],
      ["the removal left the other settings alone", () => { const j = JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")); return [o.gone.ok === true && !j.mcpServers.mine && !!JSON.parse(readFileSync(c.p(".mcp.json"), "utf8")).mcpServers.shared, ""]; }],
      ["the choices can be forgotten: each asks again", async () => { await mcp(o, { action: "reset-project-choices", trust: true }); const a = await st("shared"); return [a.status === "pending", a.status + " " + a.why]; }],
    ]; },
  }));
  list.push(S({
    id: "fx-mcp-many", what: "thirty connectors at once, a broken .mcp.json, the same name in three places, wrong and right things typed in Add",
    setup: (c) => { const m = {}; for (let i = 0; i < 30; i++) m["s" + i] = srvAt(c, "s" + i); m.same = srvAt(c, "same-user"); put(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: m, projects: { [c.proj]: { mcpServers: { same: srvAt(c, "same-local") } } } })); put(c.p(".mcp.json"), "{ broken"); },
    turns: [{ mode: "bypassPermissions", trust: true, calls: [["tool_search", { query: "select:mcp__s0__look,mcp__s29__look,mcp__same__look", max_results: 5 }, "the first and the last are both there", (out) => [/mcp__s0__look/.test(out) && /mcp__s29__look/.test(out), out.slice(0, 200)]], tool("s29", "the thirtieth answers", /s29 says hi/), tool("same", "one name in two places: the one for this project is used", /same-local says/)] }],
    more: (o, c) => { const add = async (b) => (await mcp(o, { action: "add", trust: true, ...b })).body; const no = [
      ["no name", { name: "", kind: "computer", command: "x" }, /name uses letters/], ["a name with a space", { name: "a b", kind: "computer", command: "x" }, /name uses letters/], ["49 letters", { name: "a".repeat(49), kind: "computer", command: "x" }, /up to 48/],
      ["no command", { name: "n1", kind: "computer", command: "  " }, /Type the command/], ["no address", { name: "n1", kind: "web", url: "" }, /must start with https/], ["ftp", { name: "n1", kind: "web", url: "ftp://x" }, /must start with https/], ["words for an address", { name: "n1", kind: "web", url: "my server" }, /must start with https/],
      ["a header with a space", { name: "n1", kind: "web", url: "https://x.example", keys: { "Bad Name": "v" } }, /not a header name/], ["a variable with a dash", { name: "n1", kind: "computer", command: "x", keys: { "a-b": "v" } }, /not a variable name/],
      ["port 0", { name: "n1", kind: "web", url: "https://x.example", clientId: "c", callbackPort: "0" }, /1 to 65535/], ["port 65536", { name: "n1", kind: "web", url: "https://x.example", clientId: "c", callbackPort: "65536" }, /1 to 65535/], ["a scope with a quote", { name: "n1", kind: "web", url: "https://x.example", clientId: "c", scopes: "a\"b" }, /Scopes are words/],
      ["a secret with no Client ID", { name: "n1", kind: "web", url: "https://x.example", clientSecret: "s" }, /goes with its Client ID/], ["a name already saved there", { name: "same", kind: "computer", command: "x" }, /already saved there/], ["a place that isn't one", { name: "n1", kind: "computer", command: "x", scope: "moon" }, /Save it for/],
      ["into a .mcp.json that is broken", { name: "n1", kind: "computer", command: "x", scope: "project" }, /could not be read as JSON/],
    ]; return [
      ...no.map(([n, b, re]) => ["Add refuses " + n + ", and says why", async () => { const r = await add(b); return [r.ok === false && re.test(r.why), r.why]; }]),
      ["none of those was saved", () => { const j = JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")); return [!j.mcpServers.n1 && !(j.projects[c.proj].mcpServers.n1), ""]; }],
      ["48 letters are taken; it is connected at once; adding it twice is refused", async () => { const n = "b".repeat(48), s = srvAt(c, "ok"); const r = await add({ name: n, kind: "computer", command: s.command, args: s.args }), t = await add({ name: n, kind: "computer", command: s.command, args: s.args }); const x = (r.servers || []).find((y) => y.name === n) || {}; return [r.ok === true && x.status === "connected" && t.ok === false, JSON.stringify([x.status, x.why, t.why])]; }],
      ["the broken shared file is left as it was", () => [readFileSync(c.p(".mcp.json"), "utf8") === "{ broken", ""]],
      ["reconnect brings one back; an unknown name is said", async () => { const a = (await mcp(o, { action: "reconnect", server: "s3", trust: true })).body, b = (await mcp(o, { action: "reconnect", server: "nope", trust: true })).body; const x = (a.servers || []).find((y) => y.name === "s3") || {}; return [a.ok === true && ["connected", "connecting"].includes(x.status) && b.ok === false && /No MCP server named nope/.test(b.why), x.status + " | " + b.why]; }],
    ]; },
  }));

  // ══ THE SANDBOX ══
  const box = (o, body, p = "/sandbox") => o.r.call(body ? "POST" : "GET", p, body || undefined).then((r) => r.body);
  if (!WIN) {
    const deniedWrite = /Read-only file system|Operation not permitted|Permission denied/;
    list.push(S({
      id: "fx-box", what: "the sandbox on and off: files, reads, the network, what runs outside it, and what a refused command says",
      setup: (c) => {
        const k = kit(c);
        for (const d of ["open", "secret", "asked"]) put(join(c.home, d, "f.txt"), d.toUpperCase() + "-FILE\n");
        put(join(c.home, ".ssh", "id_test"), "KEY-FILE\n"); put(c.p("in.txt"), "in\n");
        mine(c, { sandbox: { filesystem: { allowWrite: ["~/open"], denyRead: ["~/secret"], denyWrite: [sl(c.p("locked"))] }, excludedCommands: ["touch " + sl(join(c.home, "by-excluded"))], network: { deniedDomains: ["example.com"] } }, hooks: { PostToolUse: on("Bash", { type: "command", command: "echo x > \"" + sl(join(c.home, "by-hook")) + "\"" }) } });
        mkdirSync(c.p("locked"), { recursive: true }); void k;
      },
      turns: [
        { mode: "bypassPermissions", calls: [sh("touch ~/off-home && echo OFF-OK", "off (the start): a command may write in your home folder", /OFF-OK/)] },
        { mode: "bypassPermissions", before: async (c, w, o) => { o.first = await box(o); o.on = await box(o, { enabled: true }); }, calls: [
          sh("echo hi > made.txt && cat made.txt", "on: it writes in the folder", /hi/), sh("touch ~/on-home", "on: not in your home folder, and the system's own words say so", deniedWrite), sh("echo t > \"$TMPDIR/t\" && cat \"$TMPDIR/t\"", "in its temp folder it does", /t/),
          sh("echo more >> ~/open/f.txt && cat ~/open/f.txt", "allowWrite opens a folder", /more/), sh("cat ~/secret/f.txt", "denyRead hides one", { not: /SECRET-FILE/ }), sh("cat ~/.ssh/id_test", "~/.ssh is hidden without asking", { not: /KEY-FILE/ }), sh("touch locked/x", "denyWrite locks a folder inside the project", deniedWrite),
          sh("mkdir -p .coder && echo '{}' > .coder/settings.json", "the folder's own settings stay locked", deniedWrite), sh("touch " + sl("$HOME") + "/by-chain; bash -c 'touch ~/by-child'; echo CHAIN", "what it starts is inside too", (out) => [/CHAIN/.test(out) && deniedWrite.test(out), out.slice(0, 250)]),
          sh("curl -sS -m 8 http://example.com/ 2>&1 | head -5; echo NET", "a blocked site: not reached", (out) => [/NET/.test(out) && !/Example Domain/.test(out), out.slice(0, 250)]), sh("curl -sS -m 5 --noproxy '*' http://93.184.216.34/ 2>&1 | head -3; echo RAW", "nor by going round the proxy", (out) => [/RAW/.test(out) && !/<html/i.test(out), out.slice(0, 250)]),
        ] },
        { mode: "bypassPermissions", before: async (c, w, o) => { o.strict = await box(o, { allowUnsandboxed: false }); }, calls: [sh("touch ~/strict-retry", "Strict: asking to run outside is not honoured", deniedWrite, { dangerouslyDisableSandbox: true })] },
        { mode: "bypassPermissions", before: async (c, w, o) => { await box(o, { allowUnsandboxed: true }); }, calls: [sh("touch ~/retry && echo RETRY-OK", "not strict: a retry outside runs", /RETRY-OK/, { dangerouslyDisableSandbox: true })] },
        { mode: "bypassPermissions", before: async (c, w, o) => { o.off = await box(o, { enabled: false }); }, calls: [sh("touch ~/off-again && echo OFF-AGAIN", "off again: free again", /OFF-AGAIN/)] },
      ],
      more: (o, c) => { const h = (n) => existsSync(join(c.home, n)); return [
        ["it starts off, and says whether this computer can", () => [o.first.status.enabled === false && o.first.check.ok === true, JSON.stringify(o.first.check).slice(0, 200)]],
        ["the switch is saved in the folder's local file", () => { const j = JSON.parse(readFileSync(c.p(".coder", "settings.local.json"), "utf8")); return [o.on.ok === true && o.on.status.enabled === true && j.sandbox && j.sandbox.enabled === false && o.off.status.enabled === false, JSON.stringify(j)]; }],
        ["nothing got out while it was on", () => [!h("on-home") && !h("by-chain") && !h("by-child") && !h("strict-retry") && h("off-home") && h("retry") && h("off-again"), ["on-home", "by-chain", "by-child", "strict-retry"].filter(h).join()]],
        ["a hook runs outside it", () => [h("by-hook"), ""]],
        ["each command says where it ran", () => { const r = o.ev(1, "result").concat(o.ev(1, "tool_result")).filter((e) => /sandbox/i.test(JSON.stringify(e))); return [r.length > 0, r.length + " marked"]; }],
        ["a save with nothing in it changes nothing", async () => { const r = await box(o, { nonsense: 1 }); return [r.ok === false && /nothing to change/.test(r.said), r.said]; }],
        ["odd allowed sites are cleaned: spaces, capitals, twice, 300 letters", async () => { const r = await box(o, { allowedDomains: [" Example.ORG ", "example.org", "", 5, "a".repeat(300)] }); const j = JSON.parse(readFileSync(c.p(".coder", "settings.local.json"), "utf8")); return [r.ok === true && JSON.stringify(j.sandbox.network.allowedDomains) === "[\"example.org\"]", JSON.stringify(j.sandbox.network)]; }],
      ]; },
    }));
    list.push(S({
      id: "fx-box-need", what: "a computer where it can't start: commands run and the chat says so; required, they don't",
      env: (c) => (MAC ? {} : { PATH: join(c.top, "bin") + ":" + process.env.PATH }),
      setup: (c) => { mine(c, { sandbox: { enabled: true, failIfUnavailable: true } }); const b = join(c.top, "bin"); put(join(b, "bwrap"), "#!/bin/sh\necho 'bwrap: No permissions to create a new namespace' >&2\nexit 1\n"); execFileSync("chmod", ["755", join(b, "bwrap")]); },
      turns: [
        { mode: "bypassPermissions", calls: [sh("echo REQUIRED; touch ~/req", "required and not able: not started, and says why", MAC ? /REQUIRED/ : /andbox[\s\S]*namespace|namespace[\s\S]*andbox/)] },
        { mode: "bypassPermissions", before: (c) => mine(c, { sandbox: { enabled: true } }), calls: [sh("echo LEFT-OFF", "not required: the first command is held back once, and says the sandbox is off and why", MAC ? /LEFT-OFF/ : /the sandbox is off for this session[\s\S]*namespace/), sh("echo LEFT-OFF", "the next one runs without it", /LEFT-OFF$/m)] },
      ],
      more: (o, c) => [["the required one touched nothing", () => [MAC || !existsSync(join(c.home, "req")), ""]], ["the person is told commands run without it, and why", async () => { const r = await box(o); return [MAC || (r.check.ok === false && /namespace/.test(r.check.why)), JSON.stringify([r.check, notes(o, 1)]).slice(0, 400)]; }]],
    }));
    list.push(S({
      id: "fx-box-net", what: "the sandbox with sites allowed: one is reached, another is not, and an answer has only the command's own words",
      setup: (c) => mine(c, { sandbox: { enabled: true, network: { allowedDomains: ["example.com"], strictAllowlist: true } } }),
      turns: [{ mode: "bypassPermissions", calls: [sh("echo ONLY-THIS", "nothing is added to a command's answer", /^ONLY-THIS\s*$/), sh("curl -sS -m 20 -o /dev/null -w 'got-%{http_code}' https://example.com 2>&1; echo", "an allowed site", /./), sh("curl -sS -m 10 -o /dev/null -w 'got-%{http_code}' https://example.org 2>&1; echo", "one not allowed: refused", /got-(000|403)/)] }],
      more: (o) => [["the allowed site is reached (where this computer reaches it)", async () => { const out = await fetch("https://example.com", { signal: AbortSignal.timeout(8000) }).then((q) => q.ok, () => false); const got = String(o.out(0, 1)); return [!out || /got-200/.test(got), (out ? "" : "this computer can't reach it; ") + got]; }]],
    }));
    list.push(S({
      id: "fx-box-self", what: "/sandbox test on this computer: its 18 lines",
      turns: [{ calls: [sh("echo T", "", /T/)] }],
      more: (o) => [["all 18 pass", async () => { const r = await box(o, {}, "/sandbox/test"); const l = r.lines || []; // (A machine whose own network keeps example.com out can't show the one line that reaches it.)
          // (Open, in docs/features/connectors-hooks-sandbox.md: the new Mac profile, not in use yet, keeps the Mac's own curl from the
          // system's certificate service.)
          const known = /allowed site is reached.*unable to get local issuer certificate/;
          const out = await fetch("https://example.com", { signal: AbortSignal.timeout(8000) }).then((q) => q.ok, () => false); const bad = l.filter((x) => /^FAIL/.test(x) && (out || !/allowed site is reached/.test(x)) && !(MAC && known.test(x))); return [l.filter((x) => /^PASS/.test(x)).length >= (out && !l.some((x) => known.test(x)) ? 18 : 17) && !bad.length, bad.join(" | ") || r.said || l.length + " lines"]; }]],
    }));
  } else {
    list.push(S({
      id: "fx-box", what: "Windows: the sandbox can't be turned on, and says so; a setting that asks for it changes nothing",
      setup: (c) => mine(c, { sandbox: { enabled: true } }),
      turns: [{ mode: "bypassPermissions", calls: [sh("echo W1 > ~/w1.txt && cat ~/w1.txt", "the command runs, without it", /W1/)] }],
      more: (o) => [
        ["the switch is refused in plain words", async () => { const r = await box(o, { enabled: true }); return [r.ok === false && r.said === "The sandbox is not available on Windows. Commands run without it.", r.said]; }],
        ["the page is told it can't run here, and why", async () => { const r = await box(o); return [r.platform === "win32" && r.check.ok === false && !!r.check.why, JSON.stringify(r.check).slice(0, 250)]; }],
        ["the self-test says so too", async () => { const r = await box(o, {}, "/sandbox/test"); return [/Windows/i.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 250)]; }],
      ],
    }));
    list.push(S({
      id: "fx-box-need", what: "Windows with failIfUnavailable: required, so commands don't start",
      setup: (c) => mine(c, { sandbox: { enabled: true, failIfUnavailable: true } }),
      turns: [{ mode: "bypassPermissions", calls: [sh("echo REQUIRED", "not started, and says why", /[Ss]andbox/)] }],
    }));
  }
  void rmSync; void writeFileSync;
  return list;
}
