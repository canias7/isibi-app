// TEAM MESSAGES ON THE REAL RUNTIME, on this machine: the whole Worker (entry.js) in workerd, its rooms on real SQLite, real WebSockets, the
// team's payments and the sign-in scripted. No network. It needs a folder with `miniflare` and `esbuild` in it (wrangler brings both), which
// this repository does not have; without one it is skipped:
//   MINIFLARE_FROM=/path/to/node_modules node --test test/messages-runtime-1231.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripe, PRICE_LINE } from "./team-fakes.mjs";
import { proofFor } from "../src/coder-auth.mjs";

const FROM = process.env.MINIFLARE_FROM || "", skip = FROM && existsSync(join(FROM, "miniflare")) && existsSync(join(FROM, "esbuild")) ? false : "set MINIFLARE_FROM to a node_modules folder with miniflare and esbuild";
const HERE = new URL("..", import.meta.url).pathname, SB = "https://sb.example", wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(15)) { const v = await f(); if (v) return v; } return null; };

test("a team's messages in workerd: written, brought over open lines, kept through a restart, and read only by those in the chat", { skip, timeout: 110_000 }, async () => {
  const need = createRequire(join(FROM, "x.js")), { Miniflare, Response: Answer } = need("miniflare"), dir = mkdtempSync(join(tmpdir(), "room-")), S = stripe({ now: Date.now }), people = new Map();
  const made = await need("esbuild").build({ entryPoints: [HERE + "entry.js"], bundle: true, format: "esm", target: "es2024", conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"], write: false, logLevel: "error" });
  const env = { CODER_ON: "on", CODER_USERS: "everyone", CODER_FREE_USERS: "", CODER_PLANS: "on", CODER_TEAMS: "on", CODER_MESSAGES: "on", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), SUPABASE_URL: SB, SUPABASE_ANON_KEY: "anon", XAI_API_KEY: "k", STRIPE_SECRET_KEY: "sk_test_fake", STRIPE_WEBHOOK_SECRET: "whsec_fake", STRIPE_PRICES: PRICE_LINE, APP_ORIGIN: "https://gofarther.dev" };
  const j = (o, status = 200) => new Answer(JSON.stringify(o), { status, headers: { "content-type": "application/json" } }), lines = [];
  const begin = () => new Miniflare({ modules: [{ type: "ESModule", path: "entry.mjs", contents: made.outputFiles[0].text }], compatibilityDate: "2026-07-02", compatibilityFlags: ["enable_request_signal"], bindings: env, r2Buckets: ["CODER_BUCKET"], cf: false, durableObjectsPersist: dir + "/do", r2Persist: dir + "/r2",
    durableObjects: { PLAN_ACCOUNT: { className: "PlanAccount", useSQLite: true }, TEAM: { className: "Team", useSQLite: true }, TEAM_ROOM: { className: "TeamRoom", useSQLite: true } },
    async outboundService(q) {
      if (q.url.startsWith("https://api.stripe.com")) { const r = await S.fetch(q.url, { method: q.method, headers: Object.fromEntries(q.headers), body: q.method === "POST" ? await q.text() : undefined }); return j(await r.json(), r.status); }
      const p = q.url.startsWith(SB) && people.get(String(q.headers.get("authorization")).slice(7)); return p ? j(p) : j({}, q.url.startsWith(SB) ? 401 : 599);
    } });
  let mf = begin(), url = await mf.ready;
  const as = (name, n) => { const id = "0000000" + n + "-0000-4aaa-8aaa-000000000000", sid = "sid-" + name, token = "h." + Buffer.from(JSON.stringify({ session_id: sid, sub: id })).toString("base64url") + ".s"; people.set(token, { id, email: name + "@shop.test" });
    const p = { id, email: name + "@shop.test", raw: async (path, init = {}) => fetch(new URL("/api/coder" + path, url), { ...init, headers: { authorization: "Bearer " + token, "x-coder-proof": await proofFor(env, sid), "content-type": "application/json", ...init.headers } }) };
    p.ask = async (path, body) => { const r = await p.raw(path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; }; return p; };
  const ana = as("ana", 1), leo = as("leo", 2), mia = as("mia", 3);
  try {
    const t = (S.pay((await ana.ask("/team", { name: "Shop", every: "month" })).url), (await ana.ask("/team?paid=1")).made), at = "/messages/" + t.id;
    for (const p of [leo, mia]) { const r = await ana.ask("/team/" + t.id + "/invite", { emails: [p.email], kind: "standard", pay: true }); assert.equal((await p.ask("/team/join", { team: t.id, secret: r.sent[0].link.split(".").at(-1), agree: "admin" })).status, 200); }
    const line = async (p, hello = {}) => { const { ticket } = await p.ask(at + "/ticket", {}), ws = new WebSocket(new URL("/api/coder" + at + "/live", url).href.replace("http", "ws"), ["gf-messages", ticket]); lines.push(ws); ws.got = []; ws.of = (x) => ws.got.filter((y) => y.t === x); ws.onmessage = (e) => ws.got.push(e.data === "pong" ? "pong" : JSON.parse(e.data)); ws.onclose = (e) => { ws.code = e.code; };
      assert.ok(await until(() => ws.readyState === 1)); ws.send(JSON.stringify({ t: "hello", since: 0, vis: true, chat: "", ...hello })); assert.ok(await until(() => ws.of("hello").length)); return ws; };
    let n = 0; const say = (p, chat, text, more = {}) => p.ask(at + "/send", { chat, text, nonce: "nonce-000" + ++n, ...more }), read = async (p, chat) => (await p.ask(at + "/chat?id=" + chat)).msgs;
    // One chat between two, asked for by both at once; what is written comes over an open line, once, and a line lets itself be asked for a sign of life.
    const [a, b] = await Promise.all([ana.ask(at + "/dm", { uid: leo.id }), leo.ask(at + "/dm", { uid: ana.id })]); assert.equal(a.id, b.id); const d = a.id, l = await line(leo), first = await say(ana, d, "Hello 🎂"); assert.equal(first.status, 200);
    assert.ok(await until(() => l.of("msg").some((m) => m.m.text === "Hello 🎂"))); l.send("ping"); assert.ok(await until(() => l.got.includes("pong"))); await Promise.all(Array.from({ length: 12 }, (_, i) => say(i % 2 ? ana : leo, d, "m" + i))); const all = await read(leo, d); assert.equal(all.length, 13); assert.ok(all.every((m, i) => !i || m.n > all[i - 1].n));
    // A file over a megabyte, and a stretch of it; not for somebody outside the chat.
    const name = Buffer.from("a.bin"), bytes = Buffer.alloc(2_300_000, 5), f = await (await ana.raw(at + "/files?chat=" + d, { method: "POST", body: Buffer.concat([Buffer.from([0, name.length]), name, bytes]), headers: { "content-type": "application/octet-stream" } })).json(); await say(ana, d, "", { files: [f.file.id] });
    const part = await leo.raw(at + "/files/" + f.file.id, { headers: { range: "bytes=1048570-1048589" } }); assert.deepEqual([part.status, (await part.arrayBuffer()).byteLength], [206, 20]); assert.ok(Buffer.from(await (await leo.raw(at + "/files/" + f.file.id)).arrayBuffer()).equals(bytes)); assert.equal((await mia.raw(at + "/files/" + f.file.id)).status, 404); assert.equal((await mia.ask(at + "/chat?id=" + d)).status, 404);
    // Somebody taken out of the team: their line ends.
    const m = await line(mia); await ana.ask("/team/" + t.id + "/remove", { uid: mia.id }); assert.ok(await until(() => m.readyState === 3)); assert.equal(m.code, 4403); assert.equal((await mia.ask(at + "/start")).status, 403);
    // Another machine, the same storage: everything as it was, and a line that was gone has what it missed.
    const was = JSON.stringify(await read(leo, d)), rev = l.of("hello")[0].rev; await mf.dispose(); mf = begin(); url = await mf.ready; assert.equal(JSON.stringify(await read(leo, d)), was); await say(leo, d, "after"); const back = await line(ana, { since: rev }); assert.equal(back.of("hello")[0].msgs.at(-1).text, "after");
  } finally { for (const x of lines) x.close(); await mf.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
