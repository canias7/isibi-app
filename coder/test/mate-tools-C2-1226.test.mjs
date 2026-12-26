// MATE'S TOOLS ON THE PERSON'S OWN COMPUTER AND OVER THE WORKER, FOR REAL (2026-12-26): the real local runner with real files, and the
// real Worker, host and machine service, with a scripted model. Pictures and connected apps are stand-ins: no network, nothing bought.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { rig } from "./fixtures/mate-rig.mjs";
import { MEDIA_API } from "../src/gloopy-media.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const use = (name, args, id = "t1") => say("", [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** One turn of Mate's on this computer. `server(body)`: Coder's server, pretended. `stopWhen(state)`: the person presses Stop then. */
async function here(dir, home, steps, { server = () => ({}), stopWhen = null, body = {} } = {}) {
  const sent = [], asked = []; let i = 0, st = null, stopped = false;
  const r = await RUN.makeLocalRunner({ folder: dir, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", gloopy: { dirs: [], guard: [] }, gloopyAllow: () => {}, chat: "gloopy-here1", model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat: "gloopy-here1" },
    send: async (req) => { if (!(req.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); sent.push(req); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s(req) : s; },
    fetchFn: async (u, init) => { const b = init && init.body ? JSON.parse(init.body) : {}; asked.push({ u: String(u), ...b }); const a = await server(b, init); return a instanceof Response ? a : Response.json(b.list ? { connectors: [] } : { ok: true, skills: [], ...a }); } });
  try {
    const t = await r.call("POST", "/turn", { project: "gloopy-here1", text: "do it", messages: [], mode: "auto", gloopy: {}, ownerZone: "Europe/Madrid", rules: { allow: ["Bash(*)"], trust: true }, checker: true, ...body }); assert.equal(t.status, 200, JSON.stringify(t.body));
    for (let k = 0; k < 600; k++) { st = (await r.call("GET", "/state?project=gloopy-here1&since=0")).body; if (st.result) break; if (stopWhen && !stopped && stopWhen(st, asked)) { stopped = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } await sleep(20); }
    assert.ok(st && st.result, JSON.stringify((st && st.events) || []).slice(-800));
    return { st, asked, events: st.events, tools: st.result.messages.filter((m) => m.role === "tool").map((m) => String(m.content)), step: st.events.filter((e) => e.type === "result").at(-1) };
  } finally { await r.close(); }
}
function computer(t) { const top = realpathSync(mkdtempSync(join(tmpdir(), "mtc-"))), dir = join(top, "home", "Documents", "Mate"); mkdirSync(dir, { recursive: true }); t.after(() => rmSync(top, { recursive: true, force: true })); return { dir, home: join(top, "home") }; }

test("TC20 pictures on this computer: made twice with one name, both kept; a joined name; changed from its own path; a server that fails is said", async (t) => {
  const c = computer(t), word = "می\u200cخواهم", media = [], server = (b) => { if (b.action !== "mate_media") return {}; media.push(b.ask); return media.length > 3 ? new Response("<html>502</html>", { status: 502 }) : { ok: true, name: b.ask.name + ".png", bytes: PNG.length, cost: 5, data: PNG.toString("base64") }; };
  const load = use("tool_search", { query: "select:create_image,create_video" }, "s0");
  const r = await here(c.dir, c.home, [load, use("create_image", { prompt: "A fox 🦊", name: "fox", shape: null, pictures: null }, "a"), use("create_image", { prompt: "A fox", name: "fox" }, "b"), use("create_image", { prompt: "Blue", pictures: "files/fox.png", name: word }, "c"), use("create_image", { prompt: "Again" }, "d"), use("create_image", { prompt: "x", pictures: ["files/none.png"] }, "e"), say("ok")], { server });
  const got = readdirSync(join(c.dir, "files")).sort(); assert.equal(got.length, 3, got.join()); assert.deepEqual(readFileSync(join(c.dir, "files", got[0])), PNG);
  assert.equal(media[2].pictures[0], "data:image/png;base64," + PNG.toString("base64")); const files = r.events.filter((e) => e.type === "sent_files"); assert.equal(files.length, 3); assert.ok(files.every((e) => existsSync(e.files[0].path)));
  assert.match(r.tools.at(-2), /could not be reached/); assert.match(r.tools.at(-1), /^error: files\/none\.png/); assert.equal(media.length, 4, "nothing made for a picture that isn't there");
});

const CONNECTED = [{ name: "mcp__c1__find", label: "Crm: find", readOnly: true, perm: "allow", server: "c1", connector: "Crm", tool: "find", description: "Find", parameters: { type: "object", properties: { q: { type: "string" } } } }];
/** Coder's server with one connected app, `answer(ask)` what it says. */
const app = (answer) => async (b, init) => (b.list ? Response.json({ connectors: CONNECTED }) : b.tool ? Response.json(await answer(b, init)) : {});

test("TC21 a connected app on this computer: a huge answer is kept in a file, an app's error and a server that is down are said", async (t) => {
  const c = computer(t), big = "row,1\n".repeat(20_000), said = { big: { text: big, isError: false }, bad: { text: "No such client", isError: true }, "": { text: "", isError: false } };
  const r = await here(c.dir, c.home, [use("mcp__c1__find", { q: "big" }, "a"), use("mcp__c1__find", { q: "bad" }, "b"), use("mcp__c1__find", { q: null, extra: [1] }, "c"), use("mcp__c1__gone", {}, "d"), say("ok")], { server: app((b) => said[(b.args && b.args.q) || ""]) });
  const file = (/is saved in (\S+?)[:;]/.exec(r.tools[0]) || [])[1]; assert.ok(file && existsSync(file), r.tools[0].slice(-300)); assert.equal(readFileSync(file, "utf8").length, big.length); assert.ok(r.tools[0].length < 60_000);
  assert.match(r.tools[1], /No such client/); assert.equal(r.events.find((e) => e.type === "result" && e.id === "b").code, 1); assert.match(r.tools[3], /no such tool/);
  const down = await here(c.dir, c.home, [use("mcp__c1__find", { q: "x" }), say("ok")], { server: async (b) => { if (b.tool) throw new Error("down"); return app(() => ({}))(b); } }); assert.match(down.tools[0], /could not be reached/);
});

test("TC22 Stop while a connected app works, on this computer: the turn ends at once, and the next message can go on", async (t) => {
  const c = computer(t), from = Date.now(), r = await here(c.dir, c.home, [use("mcp__c1__find", { q: "slow" }), say("never")], { server: app(() => new Promise((ok) => setTimeout(() => ok({ text: "late" }), 15_000).unref())), stopWhen: (st, asked) => asked.some((x) => x.tool) });
  assert.ok(Date.now() - from < 12_000, String(Date.now() - from)); assert.equal(r.st.result.status, "stopped"); assert.match(r.tools[0], /stopped by the owner while it ran/);
});

test("TC23 in the cloud: a picture with every other field null, and ones the service fails or answers with something else", async () => {
  const r = await rig(); let mode = "ok"; r.env.XAI_API_KEY = "test"; const asked = [];
  r.world = async (u, o) => { if (!u.startsWith(MEDIA_API)) return null; asked.push(JSON.parse(o.body)); return mode === "ok" ? Response.json({ data: [{ b64_json: PNG.toString("base64") }] }) : mode === "html" ? new Response("<html>", { status: 502 }) : Response.json({ data: [{ b64_json: Buffer.from("<svg>").toString("base64") }] }); };
  const steps = [use("tool_search", { query: "select:create_image" }, "s0"), use("create_image", { prompt: "狐 🦊", shape: null, pictures: null, name: "狐 🦊" }), say("ok"), use("create_image", { prompt: "x" }), say("ok"), use("create_image", { prompt: "x" }), say("ok")], seen = []; r.answer = (q) => { seen.push(q); return steps.shift() || say("ok"); };
  const last = () => String(seen.at(-1).messages.findLast((m) => m.role === "tool").content), G = "gloopy-main";
  try {
    await r.json("gloopy"); await r.send(G, "Draw"); await r.until(G); assert.match(last(), /^made: “狐\.png”/); assert.equal(asked[0].aspect_ratio, "1:1");
    mode = "html"; await r.send(G, "Again"); await r.until(G); assert.match(last(), /busy right now/); mode = "odd"; await r.send(G, "Again"); await r.until(G); assert.match(last(), /could not make it/);
    assert.equal(r.events(G).filter((e) => e.type === "file").length, 1);
  } finally { r.stop(); }
});
