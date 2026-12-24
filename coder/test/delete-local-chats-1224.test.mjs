// THE OLD LOCAL CHATS' DATA DELETED (2026-12-24, delete-local-chats.mjs), on made-up buckets only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plan, run, isOldLocalChat } from "../delete-local-chats.mjs";

const PC = "a".repeat(32);
const made = () => new Map(Object.entries({
  "coder/u1/local-old00001/meta.json": { id: "local-old00001", where: "local", title: "Secret words" },
  "coder/u1/local-old00001/events.json": [1], "coder/u1/local-old00001/messages.json": [2], "coder/u1/local-old00001/btw.json": [3], "coder/u1/local-old00001/live/1.json": {},
  "coder/u1/local-new00001/meta.json": { id: "local-new00001", where: "local", kept: "computer" },
  "coder/u1/local-new00001/shared.json": {}, "coder/u1/local-new00001/page-lines.json": [],
  "coder/u1/repo-cloud001/meta.json": { id: "repo-cloud001", repo: "o/r" }, "coder/u1/repo-cloud001/events.json": [],
  "coder/u1/gloopy-main/meta.json": { id: "gloopy-main", kind: "gloopy", where: "local" },
  "coder/u1/local-bad00001/meta.json": "BROKEN", "coder/u1/local-bad00001/events.json": [],
  "coder/u1/settings.json": {}, "coder/u1/memory/meta.json": { id: "memory", where: "local" }, "coder/u1/rules/x.json": {}, "coder/u1/schedules.json": [], "coder/u1/artifacts/p1/meta.json": { id: "p1", where: "local" },
  "coder/u1/connectors/a.json": {}, "coder/u1/plugins/a.json": {}, "coder/u1/remote/x/computer.json": {},
  ["coder/u1/remote/" + PC + "/computer.json"]: {}, ["coder/u1/remote/" + PC + "/chat/local-old00001.json"]: {}, ["coder/u1/remote/" + PC + "/chat/local-new00001.json"]: {},
  // (Another account's chat of the same id is that account's.)
  "coder/u2/local-new00001/meta.json": { id: "local-new00001", where: "local" }, "coder/u2/local-new00001/events.json": [],
  "coder/push/local-old00001/meta.json": { id: "local-old00001", where: "local" },
  "coder-shared/local-old00001.json": { uid: "u1", id: "local-old00001" }, "coder-shared/local-new00001.json": { uid: "u1", id: "local-new00001" },
  "sites/local-old00001/meta.json": { id: "local-old00001", where: "local" },
}));
const client = (m, bad = () => false) => ({ keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)), readJson: async (k) => { if (m.get(k) === "BROKEN") throw new Error("read failed"); return m.get(k); }, remove: async (k) => { if (bad(k)) return false; m.delete(k); return true; } });
const OLD = ["coder-shared/local-old00001.json", "coder/u1/local-old00001/btw.json", "coder/u1/local-old00001/events.json", "coder/u1/local-old00001/live/1.json", "coder/u1/local-old00001/messages.json", "coder/u1/local-old00001/meta.json", "coder/u1/remote/" + PC + "/chat/local-old00001.json", "coder/u2/local-new00001/events.json", "coder/u2/local-new00001/meta.json"];

test("DL1 only old local chats, their share links and phone copies; never a kept chat's record, a cloud chat, Gloopy or account files", async () => {
  const m = made(), p = await plan([...m.keys()], client(m).readJson);
  assert.deepEqual([...p.all].sort(), [...OLD].sort());
  assert.equal(p.kept, 1); assert.equal(p.unread, 1);
  assert.equal(isOldLocalChat({ id: "local-x", where: "local", kept: "" }, "local-x"), false);
  assert.equal(isOldLocalChat({ id: "other", where: "local" }, "local-x"), false);
});
test("DL2 lists by default, and without the word DELETE nothing goes; the log names no chat, account or title", async () => {
  const m = made(), n = m.size, log = [];
  await run(client(m), "list", "", (t) => log.push(t));
  assert.equal(m.size, n);
  assert.equal((await run(client(m), "delete", "delete", (t) => log.push(t))).refused, true);
  assert.equal(m.size, n);
  assert.doesNotMatch(log.join("\n"), /local-old00001|Secret words/);
});
test("DL3 DELETE deletes those keys and nothing else; a second press finds nothing", async () => {
  const m = made(), was = [...m.keys()];
  const r = await run(client(m), "delete", "DELETE", () => {});
  assert.equal(r.failed, 0); assert.equal(r.deleted, OLD.length);
  assert.deepEqual([...m.keys()].sort(), was.filter((k) => !OLD.includes(k)).sort());
  assert.equal((await run(client(m), "delete", "DELETE", () => {})).deleted, 0);
});
test("DL4 a file that could not be deleted keeps its chat's record, so the next press finds it", async () => {
  const m = made();
  const r = await run(client(m, (k) => k.endsWith("old00001/events.json")), "delete", "DELETE", () => {});
  assert.equal(r.failed, 2);
  assert.ok(m.has("coder/u1/local-old00001/meta.json"));
  await run(client(m), "delete", "DELETE", () => {});
  assert.ok(![...m.keys()].some((k) => k.startsWith("coder/u1/local-old00001/")));
});
test("DL5 the workflow: list first, delete only from main with the box, and its files are fetched", () => {
  const y = readFileSync(new URL("../../.github/workflows/delete-local-chats.yml", import.meta.url), "utf8");
  assert.match(y, /default: list/); assert.match(y, /inputs\.confirm == 'DELETE' && github\.ref == 'refs\/heads\/main'/);
  for (const f of ["delete-local-chats.mjs", "delete-cloud-chats.mjs", "delete-accounts.mjs"]) assert.ok(y.includes("            coder/" + f + "\n"), f);
  assert.doesNotMatch(y, /node coder\/delete-cloud/);
});

test("DL each delete button takes every file its script needs (the first real press stopped at a missing one)", () => {
  const root = new URL("../../", import.meta.url);
  for (const name of ["accounts", "cloud-chats", "cloud-memory", "local-chats"]) {
    const y = readFileSync(new URL(".github/workflows/delete-" + name + ".yml", root), "utf8"), seen = new Set(), go = ["coder/delete-" + name + ".mjs"];
    while (go.length) {
      const f = go.pop(); if (seen.has(f)) continue; seen.add(f);
      assert.ok(y.includes("            " + f + "\n"), name + " needs " + f);
      const at = new URL(f, root);
      for (const m of readFileSync(at, "utf8").matchAll(/^import [^;]*?from "(\.[^"]+)"/gm)) go.push(new URL(m[1], at).pathname.slice(root.pathname.length));
    }
    assert.ok(name !== "local-chats" || seen.has("coder/src/coder-account-scope.mjs"));
  }
});
