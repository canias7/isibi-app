// CLOUD CHATS PAUSED, NO CLOUD MACHINES (owner, 2026-12-03: "just dont use cloudfare for the vm … live the worker there").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleCoder, CLOUD_PAUSED, GLOOPY_PAUSED } from "../src/coder-routes.mjs";
import { plan, r2 } from "../delete-cloud-chats.mjs";
import { stripJsonc } from "../test-copy.mjs";
import { machinesFor } from "../worker.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function memBucket(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const t = m.get(k); return { text: async () => t, json: async () => JSON.parse(t), etag: "e", httpEtag: '"e"' }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); return { etag: "e" }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ENV = (bucket) => ({ CODER_ON: "on", CODER_USERS: "a@b.c", CODER_BUCKET: bucket, GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", CODER_TOKEN_KEY: "k".repeat(44) });
const who = { id: "u1", email: "a@b.c" };
const machineCalls = [];
const deps = { authUser: async () => who, cloudPaused: true, container: () => ({ fetch: async (r) => { machineCalls.push(r.url); return new Response("{}"); } }), dropMachine: async () => {} };
const req = (path, method = "GET", body) => new Request("https://gofarther.dev/api/coder" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer t" }, ...(body ? { body: JSON.stringify(body) } : {}) });

test("CP1 starting a cloud chat says cloud chats are not on yet, and to use the desktop app", async () => {
  const b = memBucket();
  const r = await handleCoder(req("/projects", "POST", { repo: "o/r" }), ENV(b), null, deps);
  assert.equal(r.status, 503);
  const j = await r.json();
  assert.equal(j.paused, true);
  assert.equal(j.error, CLOUD_PAUSED);
  assert.match(CLOUD_PAUSED, /Cloud chats are not on yet/);
  assert.match(CLOUD_PAUSED, /Use Coder in the desktop app/);
  assert.equal(machineCalls.length, 0);
});

test("CP2 continuing a cloud chat is paused; reading it and archiving it still work; no machine is called", async () => {
  const meta = { id: "repo-abcd1234", repo: "o/r", title: "t", status: "idle", turn: 1, at: 1 };
  const b = memBucket({ "coder/u1/repo-abcd1234/meta.json": meta, "coder/u1/index.json": [meta] });
  for (const a of ["message", "queue", "answer", "warm", "stop", "undo"]) {
    const r = await handleCoder(req("/projects/repo-abcd1234/" + a, "POST", { text: "hi" }), ENV(b), null, deps);
    assert.equal(r.status, 503, a);
    assert.equal((await r.json()).error, CLOUD_PAUSED, a);
  }
  const s = await handleCoder(req("/projects/repo-abcd1234/state"), ENV(b), null, deps);
  assert.equal(s.status, 503);
  const g = await handleCoder(req("/projects/repo-abcd1234"), ENV(b), null, deps);
  assert.equal(g.status, 200);
  const l = await handleCoder(req("/projects"), ENV(b), null, deps);
  assert.equal((await l.json()).cloudPaused, true);
  assert.equal(machineCalls.length, 0);
});

test("CP3 a local chat still starts and saves its turns while cloud chats are paused", async () => {
  const b = memBucket();
  const r = await handleCoder(req("/projects", "POST", { where: "local", folder: "/home/me/app", computer: "Mac", computerId: "c".repeat(32) }), ENV(b), null, deps);
  assert.equal(r.status, 200);
  const p = (await r.json()).project;
  assert.equal(p.where, "local");
  const s = await handleCoder(req("/projects/" + p.id + "/local-setup"), ENV(b), null, deps);
  assert.equal(s.status, 200);
  const l = await handleCoder(req("/projects"), ENV(b), null, deps);
  assert.ok((await l.json()).projects.some((x) => x.id === p.id && x.where === "local"), "in Recents");
});

test("CP4 Mate's tab says it is paused", async () => {
  const b = memBucket();
  const r = await handleCoder(req("/gloopy"), ENV(b), null, deps);
  assert.equal(r.status, 503);
  const j = await r.json();
  assert.equal(j.paused, true);
  assert.equal(j.error, GLOOPY_PAUSED);
  assert.match(read("public/coder.js"), /g\.data && g\.data\.paused/);
});

test("CP5 the page shows the paused note on the cloud start screen; no vendor names in it", () => {
  const js = read("public/coder.js");
  assert.match(js, /S\.cloudPaused = d\.cloud !== true/);
  // 2026-12-03 (owner: "dont show anything from cloud"): the start screen says to open the desktop app instead.
  assert.match(js, /id="cdNeedDesktop"/);
  assert.match(read("public/coder.css"), /\.cd-cloud-paused \{/);
});

test("CP6 the Worker has no container: no Durable Object binding for one, the class deleted by a migration, no image", async () => {
  const c = JSON.parse(stripJsonc(read("wrangler.jsonc")));
  assert.equal(c.containers, undefined);
  // (The three there are since 2026-12-25 keep small records, no machine: an account's use, a team, a team's Messages. A new one is
  // added here on purpose, and the first two migrations never change.)
  const KEPT = ["PlanAccount", "Team", "TeamRoom"];
  assert.deepEqual(c.durable_objects.bindings.map((b) => b.class_name).sort(), KEPT);
  assert.deepEqual(c.migrations, [{ tag: "v1", new_sqlite_classes: ["CoderContainer"] }, { tag: "v2", deleted_classes: ["CoderContainer"] }, { tag: "v3", new_sqlite_classes: ["PlanAccount"] }, { tag: "v4", new_sqlite_classes: ["Team"] }, { tag: "v5", new_sqlite_classes: ["TeamRoom"] }]);
  const w = read("worker.js");
  assert.doesNotMatch(w, /class CoderContainer|@cloudflare\/containers|getContainer/);
  assert.match(w, /cloudPaused: true/);
  assert.doesNotMatch(read("package.json"), /@cloudflare\/containers/);
  const m = machinesFor();
  const r = await m.container("x").fetch(new Request("http://coder/turn"));
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, CLOUD_PAUSED);
});

test("DC1 the delete plan: cloud chats and their files, share links and watches, Fly records; never local chats or account files", async () => {
  const store = {
    "coder/u1/repo-aaaa1111/meta.json": { id: "repo-aaaa1111", repo: "o/r" },
    "coder/u1/repo-aaaa1111/events.json": [],
    "coder/u1/repo-aaaa1111/live/1.json": {},
    "coder/u1/repo-aaaa1111/pics/abc": "x",
    "coder/u1/gloopy-main/meta.json": { id: "gloopy-main", kind: "gloopy" },
    "coder/u1/gloopy-main/events.json": [],
    "coder/u1/local-bbbb2222/meta.json": { id: "local-bbbb2222", where: "local" },
    "coder/u1/local-bbbb2222/events.json": [],
    "coder/u1/instructions/CODER.md": "x",
    "coder/u1/memory/o-r.md": "x",
    "coder/u1/rules/o-r.json": [],
    "coder/u1/workflows/personal.json": {},
    "coder/u1/environments.json": [],
    "coder/u1/environments/env1.json": {},
    "coder/u1/environments/env1.cache.json": {},
    "coder/u1/github.json": {},
    "coder/u1/gloopy/vault.json": {},
    "coder/u1/gloopy/meta.json": { id: "gloopy" },
    "coder/u1/broken-cccc3333/meta.json": "{not json",
    "coder/u1/broken-cccc3333/events.json": [],
    "coder/review/jobs/x/meta.json": { id: "jobs" },
    "coder-shared/repo-aaaa1111.json": { uid: "u1", id: "repo-aaaa1111" },
    "coder-shared/local-bbbb2222.json": { uid: "u1", id: "local-bbbb2222" },
    "coder/running-jobs/u1__repo-aaaa1111__3.json": {},
    "coder/running-jobs/u1__local-bbbb2222__3.json": {},
    "coder/background-watch/u1__repo-aaaa1111.json": {},
    "coder/fly-machines/0123456789abcdef0123.json": {},
    "coder/fly-machines/0123456789abcdef0123.json.making": {},
    "coder/fly-spares/0123456789abcdef.json": {},
    "coder/fly-spares/claimed/0123456789abcdef.json": {},
  };
  const readJson = async (k) => { const v = store[k]; if (v === undefined) throw new Error("no"); return typeof v === "string" ? JSON.parse(v) : v; };
  const p = await plan(Object.keys(store), readJson);
  assert.deepEqual(p.chats.map((c) => c.chat).sort(), ["gloopy-main", "repo-aaaa1111"]);
  assert.deepEqual(p.all.sort(), [
    "coder-shared/repo-aaaa1111.json",
    "coder/background-watch/u1__repo-aaaa1111.json",
    "coder/fly-machines/0123456789abcdef0123.json",
    "coder/fly-machines/0123456789abcdef0123.json.making",
    "coder/fly-spares/0123456789abcdef.json",
    "coder/fly-spares/claimed/0123456789abcdef.json",
    "coder/running-jobs/u1__repo-aaaa1111__3.json",
    "coder/u1/environments/env1.cache.json",
    "coder/u1/gloopy-main/events.json",
    "coder/u1/gloopy-main/meta.json",
    "coder/u1/repo-aaaa1111/events.json",
    "coder/u1/repo-aaaa1111/live/1.json",
    "coder/u1/repo-aaaa1111/meta.json",
    "coder/u1/repo-aaaa1111/pics/abc",
  ].sort());
});

test("DC2 the R2 REST client pages through the list and deletes by key; the workflow lists by default and deletes only on DELETE", async () => {
  const seen = [];
  const fetchFn = async (u, init = {}) => {
    seen.push((init.method || "GET") + " " + u);
    if (String(u).includes("?")) { const c = new URL(u).searchParams.get("cursor"); return Response.json({ success: true, result: c ? [{ key: "coder/b" }] : [{ key: "coder/a" }], result_info: c ? { is_truncated: false } : { is_truncated: true, cursor: "n1" } }); }
    return new Response(null, { status: 200 });
  };
  const b = r2("acc", "tok", "gofarther-coder", fetchFn);
  assert.deepEqual(await b.keys("coder/"), ["coder/a", "coder/b"]);
  assert.equal(await b.remove("coder/u1/x y/meta.json"), true);
  assert.equal(seen.at(-1), "DELETE https://api.cloudflare.com/client/v4/accounts/acc/r2/buckets/gofarther-coder/objects/coder/u1/x%20y/meta.json");
  const y = readFileSync(new URL("../../.github/workflows/delete-cloud-chats.yml", import.meta.url), "utf8");
  assert.match(y, /default: list/);
  assert.match(y, /mode == 'delete' && github\.event\.inputs\.confirm == 'DELETE' && github\.ref == 'refs\/heads\/main'\n\s+env:\n\s+CONFIRM: \$\{\{ github\.event\.inputs\.confirm \}\}\n\s+run: node coder\/delete-cloud-chats\.mjs delete/);
  assert.match(y, /coder\/delete-accounts\.mjs/, "its masking helper is checked out too");
  assert.match(y, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(y, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
});

test("DC3 (2026-12-18) delete needs CONFIRM=DELETE as delete-accounts does, and the public log has no full uid or chat id", async () => {
  const { run } = await import("../delete-cloud-chats.mjs");
  const uid = "user0123456789abcdef";
  const store = {
    ["coder/" + uid + "/repo-aaaa1111bbbb/meta.json"]: { id: "repo-aaaa1111bbbb" },
    ["coder/" + uid + "/repo-aaaa1111bbbb/events.json"]: [],
    ["coder-shared/repo-aaaa1111bbbb.json"]: { uid, id: "repo-aaaa1111bbbb" },
    ["coder/background-watch/" + uid + "__repo-aaaa1111bbbb.json"]: {},
  };
  const removed = [];
  const b = {
    async keys(prefix) { return Object.keys(store).filter((k) => k.startsWith(prefix)); },
    async readJson(k) { if (!(k in store)) throw new Error("no"); return store[k]; },
    async remove(k) { removed.push(k); return true; },
  };
  for (const c of [undefined, "", "delete", "yes"]) { const r = await run(b, "delete", c, () => {}); assert.equal(r.refused, true); }
  assert.equal(removed.length, 0, "nothing deleted without DELETE");
  const out = [];
  const l = await run(b, "list", "", (s) => out.push(s));
  assert.equal(l.deleted, 0);
  const text = out.join("\n");
  assert.doesNotMatch(text, new RegExp(uid), "no full uid");
  assert.doesNotMatch(text, /repo-aaaa1111bbbb/, "no full chat id");
  assert.match(text, /Cloud chats: 1 \(0 of them Mate's\) in 1 accounts/);
  const y = await run(b, "delete", "DELETE", () => {});
  assert.equal(y.deleted, 4);
  assert.equal(removed.length, 4);
});
