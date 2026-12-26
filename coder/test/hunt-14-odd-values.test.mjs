// EVERY PARAMETER OF EVERY TOOL MATE HAS, WITH WHAT NOBODY MEANT: left out, empty, the wrong type, far too big, odd characters. Whatever
// it is given, a tool answers in words (never with the program's own fault, never by ending the turn), and the turn goes on.
// The real Worker, host and machine service with a scripted model; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { phoneAsk, PHONE_TOOLS } from "../container/gloopy-phonetools.mjs";
import { lineAsk, LINE_TOOLS } from "../container/gloopy-lines.mjs";
import { mediaAsk, MEDIA_TOOLS } from "../container/gloopy-media.mjs";
import { checkScreenAsk } from "../container/gloopy-screen.mjs";
import { SCREEN_TOOL } from "../container/gloopy-agent.mjs";

const G = "gloopy-main";
const FAULT = /Cannot (?:read|set|convert|destructure)|is not (?:a function|iterable|defined|a constructor)|\[object Object\]|Unexpected token|Invalid regular|Maximum call stack|(?<![\w"“])undefined(?![\w"”])|(?<![\w"“])NaN(?![\w"”])|Converting circular/;
const ODD = [undefined, null, "", "   ", 0, -1, 1e9, 1.5, true, [], [null], {}, { a: 1 }, "x".repeat(20_000), "👩\u200d🚀 \u0000\u202e <b>\"'`$(x)"];
/** A usual value for a parameter, so that only one is odd at a time. */
const usual = (p, k) => (p.enum ? p.enum[0] : p.type === "string" ? ({ url: "https://a.example/", link: "https://meet.google.com/abc-defg-hij", time_zone: "UTC", number: "+14155550132", task: "Look.", site: "a.example" }[k] || "a") : p.type === "integer" || p.type === "number" ? 5 : p.type === "boolean" ? false : p.type === "array" ? [p.items && p.items.type === "object" ? Object.fromEntries(Object.entries(p.items.properties || {}).filter(([n]) => (p.items.required || []).includes(n)).map(([n, q]) => [n, usual(q, n)])) : "a"] : {});
// (Reading, writing, commands and the web are Coder's own tools, tried in its tests.)
const SKIP = new Set(["read", "edit", "write", "grep", "glob", "web_fetch", "web_search", "todo", "bash", "powershell", "monitor", "bash_output", "kill_shell", "tool_search"]);

test("no tool falls over a value of the wrong kind, and no turn ends for one", { timeout: 400_000 }, async () => {
  const r = await rig();
  try {
    await r.go("gloopy");
    await r.json("projects/" + G + "/permissions", { method: "POST", body: { set: Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])) } });
    let tools = null; const answers = new Map();
    r.answer = (q) => { if ((q.tools || []).length && !tools) tools = q.tools; return say("Done."); };
    await r.send(G, "hello"); await r.until(G);
    // (Those it finds with tool_search first: all of them, a few at a time.)
    const later = ["browser", "screen", "sign_in", "vault", "pay", "options", "find_offers", "handoff", "schedule", "webhook", "watch", "coder", "new_gloopy", "hand_over", "meeting_notes", "phone_calendar", "phone_contacts", "phone_reminders", "phone_alarm", "phone_location", "phone_photo", "phone_open", "phone_call", "meeting", "create_image", "create_video", "request_secret", "skill", "powershell", "bash_output", "kill_shell", "connector_search", "notebook_edit"];
    for (let i = 0; i < later.length; i += 5) {
      let asked = false;
      r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); tools = q.tools.length >= tools.length ? q.tools : tools; if (asked) return say("Done."); asked = true; return say("", [{ id: "load" + i, type: "function", function: { name: "tool_search", arguments: JSON.stringify({ query: "select:" + later.slice(i, i + 5).join(","), max_results: 10 }) } }]); };
      await r.send(G, "load " + i); await r.until(G);
    }
    const cases = [];
    for (const t of tools) {
      const f = t.function, ps = Object.entries((f.parameters && f.parameters.properties) || {}); if (SKIP.has(f.name)) continue;
      const need = (f.parameters && f.parameters.required) || [], base = () => Object.fromEntries(ps.filter(([k]) => need.includes(k)).map(([k, p]) => [k, usual(p, k)]));
      for (const raw of ["", "null", "[]", "5", "{", '"a"']) cases.push([f.name, raw, "whole"]);
      const op = ps.find(([k]) => ["action", "op", "what"].includes(k)), ops = op && op[1].enum ? op[1].enum : [null];
      // (Each value with one of what the tool does, in turn; EVERY_ACTION=1 tries each with all of them, about 4 minutes.)
      let n = 0; for (const [k] of ps) for (const v of ODD) for (const o of process.env.EVERY_ACTION ? ops : [ops[n++ % ops.length]]) { const a = { ...base(), ...(o ? { [op[0]]: o } : {}), [k]: v }; cases.push([f.name, JSON.stringify(a), k + (o ? " (" + o + ")" : "")]); }
    }
    let left = cases.map((c, i) => ({ id: "k" + i, name: c[0], args: c[1], about: c[2] })), turns = 0;
    while (left.length && turns++ < 4000) {
      const part = left.slice(0, 40); let sent = false; const from = r.seen.length;
      r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); if (sent) return say("Done."); sent = true; return say("", part.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args } }))); };
      await r.send(G, "go on " + turns); let s = await r.until(G); for (let i = 0; i < 5 && s.project.status === "running"; i++) s = await r.until(G); assert.notEqual(s.project.status, "running", "a turn hung on " + JSON.stringify(part.map((c) => c.name + " " + c.about)));
      await r.send(G, "and"); await r.until(G); // (the answers are read in the next call's messages: a card may have ended the turn)
      const got = new Map(r.seen.slice(from).flatMap((q) => q.messages || []).filter((m) => m.role === "tool").map((m) => [m.tool_call_id, String(m.content)]));
      const before = left.length;
      left = left.filter((c) => { const a = got.get(c.id); if (a === undefined || /^not run: you asked the owner/.test(a)) return !!a || !part.includes(c) ? true : (answers.set(c.id, "(no answer)"), false); answers.set(c.id, a); c.said = a; return false; });
      assert.ok(left.length < before, "nothing was answered: " + part[0].name + " " + part[0].args.slice(0, 200));
    }
    const bad = cases.map((c, i) => [c, answers.get("k" + i) || ""]).filter(([, a]) => FAULT.test(a)).map(([c, a]) => c[0] + " " + c[2] + " " + c[1].slice(0, 120) + " → " + a.slice(0, 200));
    assert.deepEqual(bad, []);
  } finally { r.stop(); }
});

test("the phone, calls, meetings, pictures and the screen: what is asked is taken or refused in words", () => {
  for (const [tools, ask] of [[Object.values(PHONE_TOOLS), phoneAsk], [LINE_TOOLS, lineAsk], [MEDIA_TOOLS, mediaAsk], [[SCREEN_TOOL], (_n, a) => { try { return checkScreenAsk(a); } catch (e) { assert.ok(!(e instanceof TypeError), e.stack); return { error: e.message }; } }]]) for (const { function: f } of tools) {
    const ps = Object.entries(f.parameters.properties), op = ps.find(([k]) => k === "op" || k === "action");
    for (const raw of [undefined, null, [], 5, "a"]) { const r = ask(f.name, raw); assert.ok(r && typeof r === "object", f.name); assert.doesNotMatch(String(r.error || ""), FAULT); }
    for (const o of op ? op[1].enum : [undefined]) for (const [k] of ps) for (const v of ODD) { const r = ask(f.name, { ...Object.fromEntries(ps.map(([n, p]) => [n, usual(p, n)])), ...(op ? { [op[0]]: o } : {}), [k]: v }); assert.ok(r && typeof r === "object", f.name + " " + k); assert.doesNotMatch(String(r.error || ""), FAULT, f.name + " " + o + " " + k + " " + JSON.stringify(v)); }
  }
});
