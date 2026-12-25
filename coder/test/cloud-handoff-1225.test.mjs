// CONTINUE IN CLOUD (2026-12-25): what a local chat's folder sends and what stays (desktop/cloud-handoff.js), the pack put in the cloud
// chat's folder (container/coder-handoff.mjs), and the whole way through the Worker and the host to a chat that answers.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import path from "node:path";
import { rig } from "./fixtures/cloud-rig.mjs";
import { makeHandoff as makePut } from "../container/coder-handoff.mjs";
import * as keys from "../container/coder-keyfiles.mjs";
import * as scan from "../container/coder-secretscan.mjs";
import { wordsOf, WORDS_MAX } from "../src/coder-handoff.mjs";
const { makeHandoff, TOTAL_MAX } = createRequire(import.meta.url)("../desktop/cloud-handoff.js");

const KEY = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const box = (t) => { const d = mkdtempSync(path.join(tmpdir(), "ho-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const put = (d, f, b = "x\n") => { mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), b); };
const G = (d, ...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", "-c", "commit.gpgsign=false", ...a], { cwd: d, stdio: ["ignore", "pipe", "ignore"] }).toString();
const maker = (o = {}) => makeHandoff({ trusted: (f) => { if (o.no) throw new Error("Only a trusted folder can be used."); return f; }, tools: async () => ({ ...keys, ...scan }) });
const parts = (h, token, k) => Array.from({ length: k.parts }, (_, n) => h.part({ token, n }).data);

test("a plain folder: its files go; keys, links, packages and build output stay, and those a person may miss are named", async (t) => {
  const d = box(t); for (const f of ["index.html", "src/app.js", "node_modules/x/i.js", "dist/out.js", ".env", ".env.local", "certs/site.pem", ".ssh/id_ed25519"]) put(d, f);
  put(d, ".env.example", "KEY=\n"); put(d, "notes.txt", "token " + KEY); put(d, "big.bin", Buffer.alloc(11 * 1048576)); symlinkSync("/etc/passwd", path.join(d, "pw")); 
  const L = await maker().look({ folder: d }); assert.equal(L.ok, true);
  assert.deepEqual(L.files.map((f) => f.p).sort(), [".env.example", "index.html", "src/app.js"]);
  const left = Object.fromEntries(L.left.map((f) => [f.p, f.why])); for (const f of [".env", ".env.local", "certs/site.pem", ".ssh/id_ed25519"]) assert.equal(left[f], "may hold keys", f);
  assert.equal(left["notes.txt"], "looks like it has a key in it"); assert.match(left["big.bin"], /over 10 MB/); assert.equal(JSON.stringify(L).includes(KEY), false);
  await assert.rejects(maker({ no: true }).look({ folder: d }), /trusted/);
});

test("only what the screen showed is packed; a folder changed since is looked at again; too much is refused", async (t) => {
  const d = box(t), h = maker(); put(d, "a.txt"); let L = await h.look({ folder: d }); assert.equal((await h.pack({ token: L.token })).ok, true); assert.equal((await h.pack({ token: "nope" })).again, true);
  L = await h.look({ folder: d }); put(d, "b.txt"); put(d, "a.txt", "token " + KEY); assert.deepEqual(await h.pack({ token: L.token }), { ok: false, again: true }); assert.equal(h.part({ token: L.token, n: 0 }).ok, false);
  for (let i = 0; i < 5; i++) put(d, "m" + i, Buffer.alloc(9 * 1048576)); L = await h.look({ folder: d }); assert.equal(L.big, true); assert.ok(L.size > TOTAL_MAX); assert.equal((await h.pack({ token: L.token })).ok, false);
});

test("a repository on GitHub: only what GitHub's copy hasn't, and what was deleted; what git ignores stays", async (t) => {
  const d = box(t); G(d, "init", "-q", "-b", "main"); for (const f of ["keep.js", "old.js", "edit.js"]) put(d, f); put(d, ".gitignore", "tmp/\n.env\nsecret.txt\n"); G(d, "add", "-A"); G(d, "commit", "-qm", "one");
  G(d, "remote", "add", "origin", "git@github.com:ana/shop.git"); G(d, "update-ref", "refs/remotes/origin/main", "HEAD");
  put(d, "edit.js", "new\n"); rmSync(path.join(d, "old.js")); put(d, "committed.js"); G(d, "add", "committed.js"); G(d, "commit", "-qm", "two"); put(d, "fresh.js"); put(d, ".env"); put(d, "tmp/x"); put(d, "secret.txt");
  const h = maker(), all = await h.look({ folder: d }), L = await h.look({ folder: d, github: true });
  assert.deepEqual([all.repo, all.base], ["ana/shop", "main"]); assert.equal(all.files.some((f) => f.p === "keep.js"), true); assert.equal(all.files.some((f) => /secret|tmp/.test(f.p)), false);
  assert.deepEqual(L.files.map((f) => f.p).sort(), ["committed.js", "edit.js", "fresh.js"]); assert.equal(L.gone, 1); assert.deepEqual(L.left, [{ p: ".env", why: "may hold keys" }]);
});

test("the pack is put in the folder once: never out of it, never in .git, never through a link", async (t) => {
  const at = box(t), dir = box(t), out = box(t), root = process.getuid && process.getuid() === 0, m = makePut({ at, ...(root ? { owner: { uid: 1001, gid: 1001 } } : {}) }); put(out, "x", "mine"); put(dir, "old.js"); symlinkSync(out, path.join(dir, "link")); symlinkSync(path.join(out, "x"), path.join(dir, "leaf"));
  const pack = (files, gone = []) => gzipSync(Buffer.concat([Buffer.from(JSON.stringify({ v: 1, files: files.map(([p, b, x]) => ({ p, n: Buffer.byteLength(b), x })), gone }) + "\n"), ...files.map(([, b]) => Buffer.from(b))]));
  const send = async (id, b) => { const cut = Math.ceil(b.length / 2); assert.equal((await m.part({ id, n: 1, of: 2, data: "" })).ok, false); for (const n of [0, 0, 1, 1]) assert.equal((await m.part({ id, n, of: 2, data: b.subarray(n * cut, (n + 1) * cut).toString("base64") })).ok, true); };
  for (const [i, bad] of ["../x", "/x", ".git/config", "a/.GIT/hooks/x", "a//b", "a\\b"].entries()) { const n = "a" + i, j = n.repeat(6); await send(j, pack([[bad, "1"]])); assert.match((await m.put(j, dir)).why, /can’t be used/, bad); }
  const id = "cd".repeat(6); assert.deepEqual(await m.put(id, dir), { lost: true });
  await send(id, pack([["a/b/c.txt", "one"], ["run.sh", "two", 1], ["link/x", "bad"], ["leaf", "three"]], ["old.js", "link/x"])); const r = await m.put(id, dir);
  assert.deepEqual(r, { files: 3, missed: ["link/x"] }); assert.equal(readFileSync(path.join(dir, "a/b/c.txt"), "utf8"), "one"); assert.equal(lstatSync(path.join(dir, "run.sh")).mode & 0o111, 0o111); assert.equal(existsSync(path.join(dir, "old.js")), false);
  assert.equal(readFileSync(path.join(out, "x"), "utf8"), "mine"); assert.equal(lstatSync(path.join(dir, "leaf")).isSymbolicLink(), false);
  if (root) for (const f of ["a", "a/b", "a/b/c.txt", "run.sh"]) assert.equal(lstatSync(path.join(dir, f)).uid, 1001, f + " is the chat's user's");
  writeFileSync(path.join(dir, "run.sh"), "changed"); assert.deepEqual(await m.put(id, dir), { already: true }); assert.equal(readFileSync(path.join(dir, "run.sh"), "utf8"), "changed");
});

test("the words: only the person's and Coder's, keys hidden, the newest when there are many", () => {
  const w = wordsOf([{ who: "you", text: "use " + KEY, at: 5 }, { who: "tool", text: "ls" }, { who: "coder", text: "Done." }, { who: "you", text: " " }]);
  assert.equal(w.length, 2); assert.equal(JSON.stringify(w).includes(KEY), false);
  const many = wordsOf(Array.from({ length: 100 }, (_, i) => ({ who: "you", text: i + " " + "y".repeat(15000) }))); assert.ok(many.reduce((n, x) => n + x.text.length, 0) <= WORDS_MAX); assert.match(many.at(-1).text, /^99 /);
});

test("the whole way: sent to a new cloud chat, there for its first message, only by its owner and only before it began", async (t) => {
  const r = await rig(); t.after(() => r.stop()); const d = box(t), h = maker(); put(d, "shop/index.html", "<h1>Bread</h1>"); const L = await h.look({ folder: d }), k = await h.pack({ token: L.token }), id = await r.scratch(), P = "projects/" + id + "/continue";
  const ask = (body, user) => r.json(P, { method: "POST", body, user }); assert.equal((await ask({ words: [] }, "u2")).status, 404);
  for (const [n, data] of parts(h, L.token, k).entries()) assert.equal((await ask({ part: { id: L.token, n, of: k.parts, data } })).ok, true);
  assert.equal((await ask({ words: [{ who: "you", text: "Make a bread shop", at: 1 }, { who: "coder", text: "Made it.", at: 2 }], title: "Bread shop", pack: L.token, files: 1 })).ok, true);
  assert.equal(r.meta(id).title, "Bread shop"); await r.send(id, "now add cakes"); await r.until(id);
  const seen = JSON.stringify(r.seen.filter((x) => x.chat === id)[0].messages); assert.match(seen, /Make a bread shop/); assert.match(seen, /Made it\./); assert.match(seen, /continues one the owner had/);
  const got = await r.json("projects/" + id), said = got.events.map((e) => e.type + ":" + (e.text || "")); assert.ok(said.includes("user:Make a bread shop")); assert.ok(said.some((x) => /1 file from your computer put/.test(x)), said.join("\n"));
  await r.json("projects/" + id + "/term/open", { method: "POST", body: { id: "term-look1" } }); await r.json("projects/" + id + "/term/input", { method: "POST", body: { id: "term-look1", data: "cat shop/index.html\r" } });
  const res = await r.go("projects/" + id + "/term/stream"), rd = res.body.getReader(); let s = ""; for (const e = Date.now() + 8000; Date.now() < e && !/Bread<\/h1>/.test(s);) { const x = await rd.read(); if (x.done) break; s += new TextDecoder().decode(x.value); } await rd.cancel(); assert.match(s, /<h1>Bread<\/h1>/);
  assert.equal((await ask({ words: [] })).status, 409, "it has begun");
  // The files never came: the first message says so and Coder does not begin.
  const b = await r.scratch(); await r.json("projects/" + b + "/continue", { method: "POST", body: { words: [], pack: "ef".repeat(6), files: 2 } }); const sent = await r.send(b, "go on"); await r.until(b).catch(() => {}); assert.match(JSON.stringify([sent, (await r.json("projects/" + b)).events]), /are not on the cloud computer/);
});
