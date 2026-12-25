// CLOUD CHATS AT THEIR LIMITS (2026-12-25): the most chats, waiting messages, files and words; several things at the same moment, the same
// thing twice, and what is set while the cloud computer still wakes. The real Worker, host and machine services; no AI, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { rig, sleep, put } from "./fixtures/cloud-rig.mjs";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { setMeanwhile } from "../src/coder-routes.mjs";
import { attachName, keepAttach, readAttach, ATTACH_KEPT_MAX, ATTACH_TOTAL_MAX, ATTACH_FILE_MAX } from "../src/coder-attach.mjs";

const start = async (t, o) => { const r = await rig(o); t.after(() => r.stop()); r.at = (id, what, body, user) => r.json("projects/" + id + (what ? "/" + what : ""), { method: "POST", body, user }); return r; };
const asked = (r, id) => r.seen.filter((x) => !id || x.chat === id).map((x) => JSON.stringify(x.messages.filter((m) => m.role === "user")));
/** A machine that takes its time to wake: what the page asks meanwhile gets in between. */
const slowly = (r, ms) => { const was = r.deps.fetchFn, s = { on: true, asked: 0 }; r.deps.fetchFn = async (u, o) => { if (s.on && String(u).startsWith(r.url)) { s.asked++; await sleep(ms); } return was(u, o); }; return s; };

test("22 messages at the same moment while Coder works: 20 wait, 2 are told so, each of the 20 goes out once; the same one twice waits once", { timeout: 90000 }, async (t) => {
  const r = await start(t), id = await r.scratch(); r.hold = () => true; await r.send(id, "first"); await r.gate();
  const l = await Promise.all(Array.from({ length: 22 }, (_, i) => r.send(id, "word-" + i + "-", { body: { mid: "mid-0000" + i } })));
  const ok = l.map((x, i) => [x, i]).filter(([x]) => x.status === 200).map(([, i]) => i); assert.equal(ok.length, 20); assert.equal(r.queue(id).length, 20);
  for (const x of l.filter((y) => y.status !== 200)) { assert.equal(x.status, 429); assert.match(x.error, /^20 messages are already waiting/); }
  const again = await Promise.all([1, 2, 3].map(() => r.send(id, "word-" + ok[0] + "-", { body: { mid: "mid-0000" + ok[0] } }))); assert.deepEqual(again.map((x) => x.status), [200, 200, 200]); assert.equal(r.queue(id).length, 20);
  r.open(); await r.until(id); await r.settle(); const all = asked(r, id).join("\n") + r.events(id).filter((e) => e.kind === "user").map((e) => e.text).join("\n"); for (const i of ok) assert.ok(all.includes("word-" + i + "-"), "word " + i); assert.equal(r.queue(id).length, 0);
});

test("two messages at once in a quiet chat: one starts, the other waits and goes next, neither is lost", async (t) => {
  const r = await start(t), id = await r.scratch(), l = await Promise.all([r.send(id, "one-of-two"), r.send(id, "two-of-two")]);
  assert.deepEqual(l.map((x) => x.status), [200, 200]); await r.until(id); await r.settle(); const s = asked(r, id).join("\n"); assert.ok(s.includes("one-of-two") && s.includes("two-of-two"));
});

test("what is set while the cloud computer wakes stays set: name, mode, archive; and while the job ends", async (t) => {
  const r = await start(t), id = await r.scratch(), slow = slowly(r, 400), sent = r.send(id, "hello"); while (!slow.asked) await sleep(5);
  assert.equal((await r.at(id, "", { title: "Mine" })).status, 200); assert.equal((await r.at(id, "mode", { mode: "plan" })).status, 200); slow.on = false; assert.equal((await sent).status, 200);
  assert.deepEqual([r.meta(id).title, r.meta(id).mode], ["Mine", "plan"]); await r.until(id); assert.deepEqual([r.meta(id).title, r.meta(id).mode, r.meta(id).status], ["Mine", "plan", "idle"]);
  // A job's end is written over the record as it is by then, and never over what the job itself changed.
  const base = { title: "a", mode: "auto", modeAt: 1, turn: 1 }, now = { ...base, title: "b", titleCustom: true, archived: true, mode: "plan", modeAt: 2 };
  assert.deepEqual(setMeanwhile(base, now, { ...base, turn: 2 }), { title: "b", titleCustom: true, archived: true, mode: "plan", modeAt: 2, modeBefore: undefined }); assert.deepEqual(setMeanwhile(base, base), {});
});

test("a new chat asked for three times at the same moment, or again later, is one chat; another account's with the same name is its own", async (t) => {
  const r = await start(t), make = (user) => r.json("projects", { method: "POST", body: { scratch: true, cid: "same-cid-01" }, user });
  const ids = (await Promise.all([make(), make(), make()])).map((x) => x.project.id); assert.equal(new Set(ids).size, 1); assert.equal((await make()).project.id, ids[0]); assert.notEqual((await make("u2")).project.id, ids[0]);
  assert.equal((await r.json("projects")).projects.length, 1);
});

test("50 cloud chats, archived ones counted, and not one more, said with what to do; deleting one makes room", { timeout: 90000 }, async (t) => {
  const r = await start(t), ids = []; for (let i = 0; i < 50; i++) { const id = await r.scratch(); ids.push(id); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), title: "Chat " + i, titleCustom: true, archived: i % 2 === 0 }); }
  const no = await r.json("projects", { method: "POST", body: { scratch: true } }); assert.ok(no.status >= 400); assert.equal(no.error, "You have 50 cloud chats, the most an account can have. Delete one you no longer need (archived ones count too).");
  assert.equal((await r.json("projects", { method: "POST", body: { scratch: true }, user: "u2" })).status, 200, "another account's are its own");
  assert.equal((await r.json("projects/" + ids[0], { method: "DELETE" })).status, 200); assert.equal((await r.json("projects", { method: "POST", body: { scratch: true } })).status, 200);
});

test("a name of 1 and of 80 characters, emoji counted as one; a message of 20,000; one more of either is refused in words", async (t) => {
  const r = await start(t), id = await r.scratch(), T = async (title) => (await r.at(id, "", { title })).status;
  for (const x of ["x", "🚀".repeat(80), "محادثة", "a/b\\c \"d\""]) { assert.equal(await T(x), 200, x); assert.equal(r.meta(id).title, x); } const was = r.meta(id).title;
  for (const x of ["", "   ", "🚀".repeat(81)]) assert.equal(await T(x), 400); assert.equal(r.meta(id).title, was);
  const big = await r.send(id, "m".repeat(20001)); assert.ok([400, 413].includes(big.status)); assert.match(big.error, /20,?000/); assert.equal((await r.send(id, "m".repeat(20000))).status, 200); await r.until(id); assert.ok(asked(r, id).join("").includes("m".repeat(20000)));
  for (const text of ["", "   ", null]) assert.equal((await r.send(id, text)).status, 400, String(text));
});

test("another account reaches nothing of a chat; a deleted one is gone for its own person too", async (t) => {
  const r = await start(t), id = await r.scratch(); await r.send(id, "hello"); await r.until(id); const calls = r.calls.length;
  for (const [what, body] of [["message", { text: "x" }], ["title", { title: "x" }], ["mode", { mode: "auto" }], ["stop", {}], ["archive", { on: true }], ["queue", { flush: true }], ["", { title: "x" }]]) assert.equal((await r.at(id, what, body, "u2")).status, 404, what);
  for (const what of ["state?since=0", "workfiles", "changes", "files"]) assert.equal((await r.json("projects/" + id + "/" + what, { user: "u2" })).status, 404, what); assert.equal((await r.json("projects/" + id, { method: "DELETE", user: "u2" })).status, 404); assert.equal(r.calls.length, calls, "no computer was asked");
  assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200); assert.equal((await r.send(id, "again")).status, 404); assert.equal((await r.json("projects")).projects.length, 0);
});

test("files with a message: ten sent at once are all kept, 200 a chat, 25 MB each, any name; it comes back with its own name", { timeout: 90000 }, async (t) => {
  const r = await start(t), id = await r.scratch(), { handleCoder } = await import("../src/coder-routes.mjs");
  const go = (path, init = {}) => handleCoder(new Request("https://gofarther.dev/api/coder/projects/" + id + "/files" + path, { ...init, headers: { Authorization: "Bearer ok", "x-user": "u1", ...init.headers } }), r.env, {}, r.deps);
  const up = (name, body) => go("", { method: "PUT", headers: { "x-file-name": encodeURIComponent(name) }, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  const names = Array.from({ length: 10 }, (_, i) => "pic " + i + ".png"), l = await Promise.all(names.map((n) => up(n, "x" + n))); assert.ok(l.every((x) => x.status === 200)); assert.deepEqual((await readAttach(r.bucket, "u1", id)).map((x) => x.name).sort(), names);
  const odd = (await up("خطة 🚀 (v2).txt", "hi")).file, back = await go("/" + odd.id); assert.equal(back.status, 200); assert.equal(decodeURIComponent(back.headers.get("x-file-name")), "خطة 🚀 (v2).txt"); assert.match(back.headers.get("content-disposition"), /^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''%D8/); assert.equal(await back.text(), "hi");
  assert.equal((await up("empty.txt", "")).status, 400); assert.equal((await up("..", "x")).status, 400);
  let gave = 0; const endless = new ReadableStream({ pull(c) { gave++; if (gave > 300) return c.close(); c.enqueue(new Uint8Array(1 << 20)); } }); const over = await up("big", endless); assert.equal(over.status, 413); assert.equal(over.error, "That file is over 25 MB."); assert.ok(gave < 40, "read no further: " + gave);
  assert.equal((await up("just.bin", new Uint8Array(ATTACH_FILE_MAX))).status, 200);
  // The last ones, at the same moment.
  const have = (await readAttach(r.bucket, "u1", id)).length; const list = r.bucket.read("coder/u1/" + id + "/attach.json"); await put(r, "coder/u1/" + id + "/attach.json", [...list, ...Array.from({ length: ATTACH_KEPT_MAX - have - 2 }, (_, i) => ({ id: "a" + String(i).padStart(12, "0"), name: "f" + i, size: 1, at: 1 }))]);
  const last = await Promise.all([1, 2, 3, 4].map((i) => up("last" + i, "x"))); assert.deepEqual(last.map((x) => x.status).sort(), [200, 200, 400, 400]); assert.equal((await readAttach(r.bucket, "u1", id)).length, ATTACH_KEPT_MAX); assert.match(last.find((x) => x.status === 400).error, /as many attached files as it can/);
  assert.equal(r.keys("/attach/").length, 14, "a file that was refused is not left behind");
  await put(r, "coder/u1/full/attach.json", [{ id: "a" + "0".repeat(12), name: "f", size: ATTACH_TOTAL_MAX - 1, at: 1 }]); assert.ok(!(await keepAttach(r.bucket, "u1", "full", { name: "x", bytes: new Uint8Array(1) })).error); assert.ok((await keepAttach(r.bucket, "u1", "full", { name: "x", bytes: new Uint8Array(1) })).error);
});

test("a file's name is cut to 120 characters, never through the middle of one", () => {
  for (const pre of ["", "x"]) { const n = attachName(pre + "🚀".repeat(200) + ".txt"); assert.ok(n.length <= 120 && n.endsWith(".txt")); assert.doesNotThrow(() => encodeURIComponent(n)); }
  assert.equal(attachName("a/b\\c.txt"), "c.txt"); assert.equal(attachName("...x"), "x"); assert.equal(attachName("a\u0000b\u202e.txt"), "ab.txt");
});

test("Continue in cloud that stopped before anything came: its empty chat goes by itself an hour later, one with words stays", async (t) => {
  const r = await start(t), empty = await r.scratch(), words = await r.scratch(); await r.send(words, "hello"); await r.until(words);
  for (const id of [empty, words]) await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), at: Date.now() - 2 * 3600_000 });
  await r.json("projects"); const l = (await r.json("projects")).projects.map((p) => p.id); assert.deepEqual(l, [words]);
});

test("repositories in one chat: its own and three more, also when several are added at the same moment; nine others over its life", { timeout: 60000 }, async (t) => {
  const r = await ghRig(); t.after(() => r.stop()); const f0 = r.deps.fetchFn;
  r.deps.fetchFn = async (u, o) => { const m = /^https:\/\/api\.github\.com\/repos\/(ana\/r\d+)$/.exec(String(u)); return m ? Response.json({ id: 1, full_name: m[1], default_branch: "main", permissions: { push: true } }) : f0(u, o); };
  const more = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ repo: "ana/r" + (from + i) })), make = (repos) => r.json("projects", { method: "POST", body: { repo: "ana/shop", repos } });
  const no = await make(more(4)); assert.equal(no.status, 400); assert.equal(no.error, "at most 3 more repositories in one chat"); assert.equal((await r.json("projects")).projects.length, 0, "no chat was made");
  const three = await make([...more(3), { repo: "ANA/shop" }, { repo: "ana/r1" }]); assert.equal(three.status, 200, JSON.stringify(three)); assert.equal(r.meta(three.project.id).repos.length, 3, "the same one twice counts once"); assert.equal((await make([{ repo: "ana/none" }])).status, 404);
  const id = (await make([])).project.id, add = (repo, method = "POST") => r.json("projects/" + id + "/repos" + (method === "DELETE" ? "?repo=" + encodeURIComponent(repo) : ""), { method, ...(method === "POST" ? { body: { repo } } : {}) });
  const l = await Promise.all(more(5).map((x) => add(x.repo))); assert.deepEqual(l.map((x) => x.status).sort(), [200, 200, 200, 400, 400], JSON.stringify(l.map((x) => x.error))); const has = r.meta(id).repos.map((x) => x.repo); assert.equal(has.length, 3);
  assert.deepEqual(l.map((x, i) => (x.status === 200 ? "ana/r" + (i + 1) : "")).filter(Boolean).sort(), has.sort(), "said added: those that are"); assert.equal((await add(has[0])).status, 400);
  // (One out, one in, until nine have been in it.)
  for (let n = 10; n < 16; n++) { const out = r.meta(id).repos[0].repo, x = await add(out, "DELETE"); assert.equal(x.status, 200, JSON.stringify(x)); const y = await add("ana/r" + n); assert.equal(y.status, 200, n + ": " + JSON.stringify(y)); }
  await add(r.meta(id).repos[0].repo, "DELETE"); const last = await add("ana/r16"); assert.equal(last.status, 409); assert.equal(last.error, "This chat has had 9 other repositories already. Start a new chat for this one.");
});
