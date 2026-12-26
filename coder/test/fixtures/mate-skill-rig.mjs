// A Mate on the person's own computer with skills of its own: the real local runner, real files and real commands in a made-up home folder,
// a scripted model, and a stand-in for the Worker's skill calls (POST /api/coder/mcp).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, chmodSync, readdirSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../../container/coder-local.mjs";

export const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
export const call = (name, args, id = "c" + Math.random().toString(36).slice(2, 8)) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const sha = (b) => createHash("sha256").update(b).digest("hex");
/** Whether the real box runs on this machine. */
export const REAL = process.platform === "linux" && spawnSync("bwrap", ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--unshare-net", "--unshare-pid", "true"]).status === 0;

export function skill(id, name, files = {}, more = {}) {
  const bytes = {}, list = Object.entries(files).map(([n, b], i) => { const buf = Buffer.from(b), fid = id + "-f" + i; bytes[fid] = buf; return { id: fid, name: n, size: buf.length, sha256: sha(buf) }; });
  return { row: { id, name, when: "When asked about " + name, text: "Instructions of " + name, by: "Ana", reviewed: false, files: list, ...more }, bytes };
}
/** The Worker's part. `w.skills`: the list; `w.asks`: what was asked; `w.fail(body)`: a Response instead. */
export function worker(skills = []) {
  const w = { skills, asks: [], used: [], fail: null };
  w.fetch = async (url, o) => {
    let b = {}; try { b = JSON.parse(o && o.body); } catch { b = {}; }
    w.asks.push({ url: String(url), body: b });
    const f = w.fail ? await w.fail(b, String(url)) : null; if (f) return f;
    if (b.mateSkills === true) return Response.json({ ok: true, mateSkills: w.skills.map((s) => s.row) });
    if (b.mateSkillFile) { const s = w.skills.find((x) => x.row.id === b.mateSkillFile.skill), y = s && s.bytes[b.mateSkillFile.file]; return y ? new Response(y) : Response.json({ error: "gone" }, { status: 404 }); }
    if (b.mateSkillUsed) { w.used.push(b.mateSkillUsed); return Response.json({ ok: true }); }
    if (b.skills === true) return Response.json({ ok: true, skills: [{ name: "coders-own", description: "Coder's", body: "CODERS-SKILL" }] });
    return Response.json({ ok: true });
  };
  w.fetched = () => w.asks.filter((a) => a.body.mateSkillFile).length;
  return w;
}
const openAll = (d) => { let st; try { st = lstatSync(d); } catch { return; } if (!st.isDirectory()) return; try { chmodSync(d, 0o755); } catch { /* not ours */ } for (const n of readdirSync(d)) openAll(join(d, n)); };
export function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "mskill-"))), home = join(top, "home"), dir = join(home, "Documents", "Mate"), other = join(home, "Documents", "Taxes");
  for (const d of [dir, other, join(home, ".ssh"), join(home, "app-data")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".ssh", "id_ed25519"), "KEY-MATERIAL\n");
  writeFileSync(join(other, "2025.txt"), "total 41\n");
  return { top, home, dir, other, root: join(home, ".coder", "mate-skills"), done: () => { openAll(top); rmSync(top, { recursive: true, force: true }); } };
}
/** A runner to send turns to: turn(steps, { answers, gloopy, body, onState }) → { tools, events, cards, … }. */
export async function mate(c, w, { dirs = [], env = {}, platform = "linux", readOnly = false, noAsk = false } = {}) {
  let steps = [], i = 0, sent = [];
  const send = async (req) => { if (!(req.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); sent.push(JSON.parse(JSON.stringify(req))); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong", SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env }, platform, readOnly, gloopy: { dirs, guard: [join(c.home, "app-data")] }, chat: "gloopy-here1", model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat: "gloopy-here1" }, fetchFn: w.fetch });
  const project = "gloopy-here1"; let messages = [];
  return {
    r,
    async turn(st0, { answers = () => ({ choice: "yes" }), gloopy = {}, body = {}, onState = null, text = "do it" } = {}) {
      steps = st0; i = 0; sent = [];
      const was = messages.filter((x) => x.role === "tool").length, cards = [], seen = new Set(); let st = null;
      const t = await r.call("POST", "/turn", { project, text, messages, mode: "auto", gloopy, ownerZone: "Europe/Madrid", rules: { trust: true }, ...body });
      assert.equal(t.status, 200, JSON.stringify(t.body));
      for (let k = 0; k < 3000; k++) {
        st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
        for (const e of st.events || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); const a = await answers(e, cards.length); if (a) await r.call("POST", "/answer", { project, pid: e.pid, ...a }); }
        if (onState) await onState(st, r);
        if (st.result) break;
        await sleep(20);
      }
      assert.ok(st && st.result, "the turn ended: " + JSON.stringify((st && st.events) || []).slice(-1500));
      const last = sent.length ? sent[sent.length - 1].messages : []; messages = st.result.messages || messages;
      return { st, cards, events: st.events, names: sent.length ? (sent[0].tools || []).map((x) => x.function.name) : [], said: JSON.stringify(sent[0] || {}), tools: last.filter((m) => m.role === "tool").map((m) => String(m.content)).slice(was) };
    },
    close: () => r.close(),
  };
}
