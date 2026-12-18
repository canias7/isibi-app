// DELETE THE OLD CLOUD MEMORY (owner, 2026-12-16: "Yes delete it, the stuff in the cloud").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plan, run, classify, shortUid } from "../delete-cloud-memory.mjs";

const SECRET = "TOP-SECRET-CONTENTS-1216";
const STORE = {
  "coder/u1abcdefghij/memory/o-r.md": SECRET,
  "coder/u1abcdefghij/memory/o-r.files.json": SECRET,
  "coder/u1abcdefghij/instructions/CODER.md": SECRET,
  "coder/u1abcdefghij/instructions/rules.json": SECRET,
  "coder/u1abcdefghij/instructions/edited.json": "{}",
  "coder/u1abcdefghij/rules/o__r.json": "{}",
  "coder/u1abcdefghij/rules/local-abc__def.json": "{}",
  "coder/u2/memory/x-y.md": "m",
  // kept:
  "coder/u1abcdefghij/settings.json": "{}",
  "coder/u1abcdefghij/index.json": "[]",
  "coder/u1abcdefghij/repo-aaaa1111/meta.json": "{}",
  "coder/u1abcdefghij/repo-aaaa1111/memory/x.md": "chat file",
  "coder/u1abcdefghij/local-bbbb2222/events.json": "[]",
  "coder/u1abcdefghij/gloopy/gloopy-main.md": "gloopy notes",
  "coder/u1abcdefghij/gloopy/rules.json": "[]",
  "coder/u1abcdefghij/workflows/personal.json": "{}",
  "coder/u1abcdefghij/environments/env1.json": "{}",
  "coder/u1abcdefghij/github.json": "{}",
  "coder/u1abcdefghij/plugins/p.json": "{}",
  "coder/u1abcdefghij/artifacts/a/index.html": "x",
  "coder/u1abcdefghij/memory": "loose",
  "coder/review/memory/x.md": "x",
  "coder/people/memory/x.md": "x",
  "coder/oauth/memory/x.md": "x",
  "coder/push/vapid.json": "{}",
  "coder-shared/repo-aaaa1111.json": "{}",
  "coder-feedback/x.json": "{}",
  "sites/u1/memory/x.md": "x",
};
const GONE = [
  "coder/u1abcdefghij/instructions/CODER.md",
  "coder/u1abcdefghij/instructions/edited.json",
  "coder/u1abcdefghij/instructions/rules.json",
  "coder/u1abcdefghij/memory/o-r.files.json",
  "coder/u1abcdefghij/memory/o-r.md",
  "coder/u2/memory/x-y.md",
];

function fakeBucket() {
  const m = new Map(Object.entries(STORE));
  const removed = [];
  return {
    m, removed,
    async list(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key).length })); },
    async remove(k) { removed.push(k); m.delete(k); return true; },
  };
}

test("DM1 the plan: each account's memory/ and instructions/ go; rules/ is listed and kept; nothing else", () => {
  const p = plan(Object.keys(STORE), Object.fromEntries(Object.entries(STORE).map(([k, v]) => [k, v.length])));
  assert.deepEqual(p.all, GONE);
  assert.deepEqual(p.shown.sort(), ["coder/u1abcdefghij/rules/local-abc__def.json", "coder/u1abcdefghij/rules/o__r.json"]);
  assert.equal(p.people.u1abcdefghij.memory.keys, 2);
  assert.equal(p.people.u1abcdefghij.instructions.keys, 3);
  assert.equal(p.people.u1abcdefghij.rules.keys, 2);
  assert.equal(p.people.u2.memory.keys, 1);
  assert.equal(p.bytes, GONE.reduce((n, k) => n + STORE[k].length, 0));
  for (const k of ["coder/review/memory/x.md", "coder/people/memory/x.md", "coder/oauth/memory/x.md", "coder/u1abcdefghij/memory", "coder/u1abcdefghij/repo-aaaa1111/memory/x.md", "sites/u1/memory/x.md"]) assert.equal(classify(k), null, k);
});

test("DM2 list prints counts, bytes and key names per account, shortened uids, never an object's contents; deletes nothing", async () => {
  const b = fakeBucket(), out = [];
  const r = await run(b, "list", "", (s) => out.push(s));
  const text = out.join("\n");
  assert.equal(r.deleted, 0);
  assert.equal(b.removed.length, 0);
  assert.doesNotMatch(text, new RegExp(SECRET));
  assert.doesNotMatch(text, /u1abcdefghij/);
  assert.match(text, new RegExp(shortUid("u1abcdefghij").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(text, /memory\/: 2 keys/);
  assert.match(text, /instructions\/: 3 keys/);
  assert.match(text, /rules\/: 2 keys.*kept/);
  assert.match(text, /o-r\.files\.json/);
  assert.match(text, /In all: 6 keys/);
  assert.match(text, /List only: nothing was deleted/);
});

test("DM3 delete is refused without DELETE; with it, only the planned keys go", async () => {
  const b = fakeBucket(), out = [];
  const no = await run(b, "delete", "delete", (s) => out.push(s));
  assert.equal(no.refused, true);
  assert.equal(b.removed.length, 0);
  const yes = await run(b, "delete", "DELETE", () => {});
  assert.equal(yes.deleted, GONE.length);
  assert.deepEqual(b.removed.sort(), GONE);
  for (const k of Object.keys(STORE)) if (!GONE.includes(k)) assert.ok(b.m.has(k), "kept " + k);
});

test("DM4 the workflow lists by default and deletes only on DELETE, with the Cloudflare secrets", () => {
  const y = readFileSync(new URL("../../.github/workflows/delete-cloud-memory.yml", import.meta.url), "utf8");
  assert.match(y, /default: list/);
  assert.match(y, /mode == 'delete' && github\.event\.inputs\.confirm == 'DELETE' && github\.ref == 'refs\/heads\/main'\n\s+env:\n\s+CONFIRM: \$\{\{ github\.event\.inputs\.confirm \}\}\n\s+run: node coder\/delete-cloud-memory\.mjs delete/);
  assert.match(y, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(y, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  for (const f of ["delete-cloud-memory.mjs", "delete-cloud-chats.mjs", "delete-accounts.mjs"]) assert.match(y, new RegExp("coder/" + f.replace(".", "\\.")));
});
