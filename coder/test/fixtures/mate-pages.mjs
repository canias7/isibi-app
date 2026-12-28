// A Mate's pages in tests: an account's bucket with pages from before they were Coder's (`oldPages`), and a Mate's or Coder's turn whose page
// tools reach the real server code (`turn`). No network, no model.
import { runCoder } from "../../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, GLOOPY_HELD_BACK } from "../../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../../container/gloopy-permissions.mjs";
import { artifactNow } from "../../src/coder-artifacts.mjs";
import { keepTurnPages } from "../../src/mate-pages.mjs";
import { commentsNow } from "../../src/coder-artifact-live.mjs";

export const T0 = Date.UTC(2026, 11, 28, 10, 0, 0);
export const ENV = { CODER_ON: "on", CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), APP_ORIGIN: "https://gofarther.dev" };
export function fakeBucket() {
  const m = new Map(), bytes = (v) => (typeof v === "string" ? Buffer.from(v) : v instanceof ArrayBuffer ? Buffer.from(v) : ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : Buffer.from(String(v)));
  let n = 0;
  const has = (k) => { const o = m.get(k); return { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.b.length, body: o.b, text: async () => o.b.toString("utf8"), json: async () => JSON.parse(o.b.toString("utf8")), arrayBuffer: async () => o.b.buffer.slice(o.b.byteOffset, o.b.byteOffset + o.b.byteLength), httpMetadata: o.meta || {} }; };
  return {
    m, json: (k) => (m.has(k) ? JSON.parse(m.get(k).b.toString("utf8")) : undefined), set: (k, v) => m.set(k, { b: bytes(typeof v === "string" ? v : JSON.stringify(v)), etag: "e" + ++n }), keys: (p = "") => [...m.keys()].filter((k) => k.startsWith(p)).sort(),
    async get(k) { return m.has(k) ? has(k) : null; }, async head(k) { return m.has(k) ? has(k) : null; },
    async put(k, v, o = {}) { const was = m.get(k), c = o.onlyIf || {}; if (c.etagMatches && (!was || was.etag !== c.etagMatches)) return null; if (c.etagDoesNotMatch === "*" && was) return null; m.set(k, { b: bytes(v), etag: "e" + ++n, meta: o.httpMetadata }); return has(k); },
    async delete(k) { for (const x of [k].flat()) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, size: m.get(key).b.length })), truncated: false, delimitedPrefixes: [] }; },
  };
}
/** Pages as a Mate's were kept until 2026-12-28. */
export function oldPages(bucket, uid, list) {
  bucket.set("coder/" + uid + "/gloopy/pages.json", list.map(({ html, ...p }) => ({ version: 1, at: T0, updated: T0, size: (html || "").length, ...p })));
  for (const p of list) { bucket.set("coder/" + uid + "/gloopy/pages/" + p.id + ".html", p.html || "<h1>" + p.title + "</h1>"); if (p.link) bucket.set("coder/page-links/" + p.link + ".json", { uid, id: p.id, ns: "gloopy" }); if (p.live) bucket.set("coder/" + uid + "/gloopy/live/" + p.id + ".json", p.live); }
}
export const mate = (bucket, uid, id = "gloopy-main", name = "") => { const m = { id, kind: "gloopy", name, title: name || "Gloopy", status: "done", turn: 1, at: T0 }; if (bucket.set) bucket.set(["coder", uid, id, "meta.json"].join("/"), m); else bucket.put(["coder", uid, id, "meta.json"].join("/"), JSON.stringify(m)); return m; };
export const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"]));
export const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
export const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
/** One message: the calls of each step in turn, then an answer. `files`: its folder, changed by what it saves. */
export async function turn(bucket, uid, meta, steps, { files = {}, env = ENV, now = T0 + 1000, user = null, ...input } = {}) {
  const events = [], sent = []; let i = 0;
  const all = [...steps.map((s) => say("", [s].flat())), say("Done.")];
  const exec = async (x) => {
    let p = {}; try { p = JSON.parse(x.payload || Buffer.from(String(x.command).split(" ").pop(), "base64").toString("utf8")); } catch { /* a plain command */ }
    const a = p.args || {}, d = files[a.path];
    if (p.tool === "send_file") return d === undefined ? { code: 1, output: /^\/(?!work)/.test(String(a.path)) ? "error: that path is outside the project" : "error: there is no file at " + a.path } : { code: 0, output: JSON.stringify({ name: String(a.path).split("/").pop(), size: d.length, data: Buffer.from(d).toString("base64") }) };
    if (p.tool === "write" || p.tool === "save_at") { files[a.path] = p.tool === "write" ? a.content : Buffer.from(a.data, "base64").toString("utf8"); return { code: 0, output: "ok" }; }
    return { code: 0, output: "ran" };
  };
  const envApi = async (b) => { sent.push(b); return b.action === "artifact" ? artifactNow(env, bucket, uid, meta, b, { now, chat: meta.id }) : b.action === "artifact_comments" ? commentsNow(env, bucket, uid, meta, b, { now, chat: meta.id }) : { error: "error: no such action" }; };
  const isMate = meta.kind === "gloopy";
  const out = await runCoder({ send: async (q) => { sent.push({ tools: (q.tools || []).map((t) => t.function && t.function.name), messages: q.messages }); return all[Math.min(i++, all.length - 1)]; }, exec, envApi, emit: (e) => events.push(e), chatId: meta.id, mcp: async () => ({ text: "" }) }, { text: "Make it", nudges: false, github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...(isMate ? { system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, holdBack: GLOOPY_HELD_BACK, who: "Mate", permissions: ALLOW } : {}), ...input });
  const told = (id = "x1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content);
  return { out, events, sent, files, told, card: events.find((e) => e.type === "approval"), pages: events.filter((e) => e.type === "page") };
}
/** Pages a Mate has made, each published through the real code: [{ id, title, html }]. */
export async function keepPages(bucket, uid, list, now = Date.now(), _ns = "", chat = "gloopy-main") { return keepTurnPages(ENV, bucket, uid, { id: chat, kind: "gloopy" }, list, chat, now); }
