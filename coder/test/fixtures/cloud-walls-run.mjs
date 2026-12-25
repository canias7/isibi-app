// Two cloud chats' terminals and previews behind the real walls (coder-hub.mjs), run by cloud-walls-1225.test.mjs in a room of its own
// (/data, /run and /mnt are memory there, gone when it ends). Prints one line of JSON: what was seen.
import http from "node:http";
import { chownSync, cpSync, mkdirSync, writeFileSync } from "node:fs";
// (Each chat has a /tmp and a /run of its own, so code that is in /tmp is not there for its service, and the chat's computer never started:
// a test copy kept in /tmp runs it from this room's own /mnt instead. 2026-12-25.)
let code = new URL("../../container/", import.meta.url).pathname;
if (code.startsWith("/tmp/")) { cpSync(code, "/mnt/coder-code", { recursive: true }); code = "/mnt/coder-code/"; }
const { makeHub, canWall, canBox } = await import(code + "coder-hub.mjs");
const out = (o) => { console.log("SEEN " + JSON.stringify(o)); process.exit(0); };
const env = { PATH: process.env.PATH, CODER_DATA: "/data", CODER_RUN_UID: "1001", CODER_RUN_GID: "1001" }, key = "k".repeat(20);
if (!canWall()) out({ skip: "no walls here" });
const box = canBox({ env, at: "/data/.check" }), h = makeHub({ key, walls: true, box: box.ok, env, firstPort: 19300, log: () => {} }), s = http.createServer(h.handle); await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
const at = "http://127.0.0.1:" + s.address().port + "/c/", H = { "x-coder-key": key, "content-type": "application/json" }, ask = (c, p, b) => fetch(at + c + p, b ? { method: "POST", headers: H, body: JSON.stringify({ project: c, ...b }) } : { headers: H }).then((r) => r.json());
const heard = async (c) => { const r = await fetch(at + c + "/term/stream?project=" + c + "&ms=700", { headers: H }); return (await r.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)).data || "").join(""); };
const seen = {};
for (const c of ["chat-aaa", "chat-bbb"]) { await ask(c, "/warm", {}); const p = "/data/chats/" + c + "/data/work/" + c; mkdirSync(p, { recursive: true }); chownSync(p, 1001, 1001); writeFileSync(p + "/a.txt", "file-of-" + c); seen[c] = await ask(c, "/term/open", { id: "term-" + c, cols: 160, rows: 40, setup: { vars: { SHOP: "var-of-" + c }, network: { mode: "none" } } }); }
const a = "chat-aaa"; await ask(a, "/term/input", { id: "term-" + a, data: "id -un; cat a.txt; echo; echo $SHOP; ls /data/chats; ls /data/work; cat /data/chats/chat-bbb/data/work/chat-bbb/a.txt; (python3 -m http.server 3000 --bind 127.0.0.1 >/dev/null 2>&1 &); curl -sS -m 5 https://example.com; echo end-$((40+2))\r" });
for (const t = Date.now(); Date.now() - t < 40000;) { seen.said = await heard(a); if (/end-42/.test(seen.said)) break; }
for (const t = Date.now(); Date.now() - t < 20000;) { seen.mine = (await ask(a, "/preview?project=" + a)).ports; if (seen.mine && seen.mine.length) break; await new Promise((ok) => setTimeout(ok, 500)); }
seen.theirs = (await ask("chat-bbb", "/preview?project=chat-bbb")).ports;
const pass = async (c) => (await fetch(at + c + "/preview", { method: "POST", headers: H, body: JSON.stringify({ project: c, port: 3000, path: "/a.txt", method: "GET", headers: [] }) })).text(); seen.got = await pass(a); seen.not = await pass("chat-bbb");
await h.stop(); out(seen);
