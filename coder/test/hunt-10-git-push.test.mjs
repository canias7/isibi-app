// Bug hunt, area 10: a cloud chat's pushes through the Worker (coder-git.mjs), at their sizes. Real git; "GitHub" is git's own web server program.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const G = await import("../src/coder-git.mjs");
const KEY = Buffer.alloc(32, 7).toString("base64");
const UID = "user-1234567890abcdef", ID = "shop-g1", TOKEN = "ghu_REALLOGIN_0123456789";
const BASIC = "Basic " + Buffer.from("x-access-token:" + TOKEN).toString("base64");

function fakeBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
async function workerEnv(meta = {}) {
  const bucket = fakeBucket();
  const env = { CODER_TOKEN_KEY: KEY, CODER_PUBLIC_URL: "https://coder.gofarther.dev", GITHUB_APP_CLIENT_ID: "Iv1.abc", GITHUB_APP_CLIENT_SECRET: "shh", CODER_BUCKET: bucket };
  const { saveConnection } = await import("../src/coder-github.mjs");
  await saveConnection(env, bucket, UID, { access: TOKEN }, "ana");
  await bucket.put("coder/" + UID + "/" + ID + "/meta.json", JSON.stringify({ id: ID, repo: "ana/shop", base: "main", branch: "coder/" + ID, turn: 3, repos: [{ repo: "ana/empty", base: "main" }], ...meta }));
  return { env, bucket };
}

/** A stand-in for GitHub: git's own web server program over bare repositories; only the owner's login is let in. */
async function standInGitHub(top) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    seen.push(req.headers.authorization || "");
    if (req.headers.authorization !== BASIC) { res.writeHead(401); return res.end("who are you"); }
    const u = new URL(req.url, "http://x");
    const p = spawn("/usr/lib/git-core/git-http-backend", [], { env: { PATH: process.env.PATH, GIT_PROJECT_ROOT: top, GIT_HTTP_EXPORT_ALL: "1", PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: req.method, CONTENT_TYPE: req.headers["content-type"] || "", HTTP_CONTENT_ENCODING: req.headers["content-encoding"] || "", GIT_PROTOCOL: req.headers["git-protocol"] || "", REMOTE_USER: "ana", REMOTE_ADDR: "127.0.0.1" } });
    req.pipe(p.stdin);
    const out = [];
    p.stdout.on("data", (c) => out.push(c));
    p.on("close", () => {
      const all = Buffer.concat(out); const at = all.indexOf("\r\n\r\n");
      const head = all.subarray(0, at).toString(), body = all.subarray(at + 4);
      const headers = {}; let status = 200;
      for (const line of head.split("\r\n")) { const i = line.indexOf(":"); const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim(); if (k === "status") status = parseInt(v, 10); else headers[k] = v; }
      res.writeHead(status, headers); res.end(body);
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { seen, port: srv.address().port, close: () => new Promise((ok) => srv.close(ok)) };
}
/** Coder's Worker, as far as its git address goes, sending GitHub's requests to the stand-in. */
async function standInWorker(env, ghPort, max = Infinity) {
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    if (body.length > max) { res.writeHead(413, { "content-type": "text/plain" }); return res.end("that push is too large\n"); } // (handleGit's own answer over GIT_BODY_MAX, at a small size)
    const r = await G.handleGit(new Request("https://coder.gofarther.dev" + req.url, { method: req.method, headers: req.headers, ...(req.method === "POST" ? { body } : {}) }), env, {
      fetchFn: async (url, init) => fetch(String(url).replace("https://github.com/", "http://127.0.0.1:" + ghPort + "/"), init),
    });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { port: srv.address().port, close: () => new Promise((ok) => srv.close(ok)) };
}
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: { ...process.env, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "safe.directory", GIT_CONFIG_VALUE_0: "*" } }).toString();


async function world(max) {
  const { prepareRepo, pushRepo } = await import("../container/server.mjs");
  const all = await mkdtemp(join(tmpdir(), "hunt10-")), at = (n) => join(all, n);
  for (const n of ["hub", "hub/ana", "seed", "w", "g"]) await mkdir(at(n));
  git(at("seed"), "init", "-q", "-b", "main"); await writeFile(at("seed/README.md"), "# shop\n");
  git(at("seed"), "add", "-A"); git(at("seed"), "-c", "user.name=a", "-c", "user.email=a@b", "commit", "-qm", "first");
  execFileSync("git", ["clone", "-q", "--bare", at("seed"), at("hub/ana/shop.git")]);
  const gh = await standInGitHub(at("hub")), { env } = await workerEnv({ turn: 1 }), wk = await standInWorker(env, gh.port, max);
  const acc = await G.gitAccess(env, UID, ID, 1), dir = join(at("w"), ID);
  const o = { dir, repo: "ana/shop", branch: "coder/" + ID, token: "", headers: acc.headers, remote: "http://127.0.0.1:" + wk.port + "/api/coder/git/", gitRoot: at("g"), root: at("w"), netWaits: [] };
  const p = await prepareRepo({ ...o, base: "main" }); assert.equal(p.ok, true, p.why);
  return { dir, hub: at("hub/ana/shop.git"), push: () => pushRepo({ ...o, message: "Work" }), end: async () => { await wk.close(); await gh.close(); await rm(all, { recursive: true, force: true }); } };
}

test("a push just under, over and far over 1 MB all arrive (git asks first, with an empty request, before a large one)", async () => {
  const w = await world();
  try {
    for (const [name, size] of [["a.bin", 900_000], ["b.bin", 1_100_000], ["c.bin", 6_000_000]]) {
      await writeFile(join(w.dir, name), randomBytes(size));
      const p = await w.push(); assert.equal(p.ok, true, name + ": " + p.why); assert.equal(p.pushed, true);
      assert.equal(git(w.hub, "cat-file", "-s", "coder/" + ID + ":" + name).trim(), String(size));
    }
  } finally { await w.end(); }
});

test("an empty request changes nothing on GitHub; one with anything after it is still refused", async () => {
  const { env } = await workerEnv(), acc = await G.gitAccess(env, UID, ID, 3), asked = [];
  const headers = Object.fromEntries(acc.headers.map((h) => [h.slice(0, h.indexOf(": ")), h.slice(h.indexOf(": ") + 2)]));
  const ask = async (body, repo = "shop") => (await G.handleGit(new Request("https://coder.gofarther.dev/api/coder/git/ana/" + repo + ".git/git-receive-pack", { method: "POST", headers, body }), env, { fetchFn: async (u) => { asked.push(String(u)); return new Response(""); } })).status;
  assert.equal(await ask("0000"), 200); assert.equal(asked.length, 1);
  for (const b of ["", "000", "0000PACK", "00000000", "garbage"]) assert.equal(await ask(b), 400, JSON.stringify(b));
  assert.equal(await ask("0000", "other"), 403); assert.equal(asked.length, 1);
});

test("a push over the most one push can carry says so, and the work is kept", async () => {
  const w = await world(3_000_000);
  try {
    await writeFile(join(w.dir, "big.bin"), randomBytes(4_000_000));
    const p = await w.push();
    assert.equal(p.ok, false); assert.equal(p.changed, true); assert.equal(p.unpushed, 1);
    assert.match(p.why, /over 95 MB, the most one push can carry/); assert.doesNotMatch(p.why, /RPC|curl/);
  } finally { await w.end(); }
});
