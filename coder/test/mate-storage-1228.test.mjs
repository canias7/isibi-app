// MATES' STORAGE, THE SERVER'S SIDE (2026-12-28; src/mate-storage.mjs): what is listed and for whom, how full the computer is (from the host, and from the
// computer itself when it is on), and deleting. Coder's Worker, the real host door and pool, and the real machine service. The page: mate-more-page-1228.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, linkSync, existsSync, utimesSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { spaceFrom, kindOf, STORAGE_PAGE } from "../src/mate-storage.mjs";
import { keepFile, readFiles, filesForTurn, FILES_TOTAL_MAX } from "../src/gloopy-files.mjs";
import { pagesForTurn } from "../src/gloopy-pages.mjs";
import { matePages as readPages } from "../src/mate-pages.mjs";
import { keepPages } from "./fixtures/mate-pages.mjs";
import { storedWork, removeWork } from "../container/coder-cloudfiles.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { signAsk, TO_HOST } from "../src/gloopy-link.mjs";

const GB = 1024 ** 3, AT = "projects/gloopy-main/storage", tmp = () => mkdtempSync(join(tmpdir(), "mst-")), b = (n) => new Uint8Array(n).fill(65);
const start = async (o) => { const r = await rig(o); await r.go("gloopy"); await r.go("gloopy", { user: "u2" }); r.list = (q = "", user) => r.json(AT + q, { user }); r.names = async (q, user) => ((await r.list(q, user)).items || []).map((x) => x.name); r.remove = (id, user) => r.json(AT, { method: "POST", body: { remove: id }, user }); return r; };
const html = (id, title) => ({ id, title, html: "<p>Hello</p>" });

test("everything an account's Mates have, newest first, with its Mate, by kind and by name, a page at a time; nothing of another account's", async () => {
  const r = await start();
  try {
    await keepFile(r.bucket, "u1", { name: "Hotel.png", bytes: b(10), dir: "out", chat: "gloopy-main" }, 1000); await keepFile(r.bucket, "u1", { name: "Bill.pdf", bytes: b(20), dir: "in" }, 3000); await keepFile(r.bucket, "u1", { name: "Clip.mp4", bytes: b(30), dir: "out", chat: "not a chat" }, 2000);
    await keepPages(r.bucket, "u1", [html("pabcdefghij", "Trip plan")], 4000, "gloopy", "gloopy-main"); await keepFile(r.bucket, "u2", { name: "Private.txt", bytes: b(5), dir: "in" }, 9000);
    const l = await r.list(); assert.deepEqual(l.items.map((x) => [x.name, x.kind, x.size, x.at, x.chat]), [["Trip plan", "pages", 12, 4000, "gloopy-main"], ["Bill.pdf", "documents", 20, 3000, undefined], ["Clip.mp4", "videos", 30, 2000, undefined], ["Hotel.png", "pictures", 10, 1000, "gloopy-main"]]);
    assert.equal(l.next, 0); assert.equal(l.space, null, "nothing read yet: no number"); assert.equal(l.chats.near, false); assert.match(l.items[3].view, /^\/api\/coder\/gloopy-view\/u1\//); assert.ok(!l.items[0].view);
    assert.equal((await r.go(l.items[3].view.replace("/api/coder/", ""))).status, 200); assert.equal((await r.go(l.items[3].view.replace("/api/coder/", "").replace("/u1/", "/u2/"))).status, 404);
    assert.deepEqual(await r.names("?kind=pictures"), ["Hotel.png"]); assert.deepEqual(await r.names("?kind=documents"), ["Bill.pdf"]); assert.deepEqual(await r.names("?q=BILL"), ["Bill.pdf"]); assert.deepEqual(await r.names("?kind=pages&q=bill"), []);
    assert.deepEqual(await r.names("", "u2"), ["Private.txt"]); const theirs = (await r.list("", "u2")).items[0].id; assert.equal((await r.remove(theirs)).status, 404); assert.deepEqual(await r.names("", "u2"), ["Private.txt"]);
    for (const id of ["", "x", null, "../u2/files/x", "pzzzzzzzzzz"]) assert.equal((await r.remove(id)).status, 404);
    assert.equal((await r.remove(l.items[0].id)).status, 200); assert.equal((await r.remove(l.items[1].id)).status, 200); assert.deepEqual(await r.names(), ["Clip.mp4", "Hotel.png"]); assert.ok(![...r.bucket.m.keys()].some((k) => k.endsWith(l.items[1].id)), "the file itself goes too");
    // (What the machine is told of them is as it was.)
    assert.deepEqual(Object.keys(filesForTurn(await readFiles(r.bucket, "u1"))[0]), ["id", "name", "size", "dir", "at"]); assert.deepEqual(pagesForTurn(await readPages(r.bucket, "u1")), []);
    assert.deepEqual(r.calls, [], "looking at the list asks nothing of the computer");
  } finally { r.stop(); }
});
test("a file in a chat is kept with that chat; the limit on chat files is near at 90%", async () => {
  const r = await start();
  try {
    const up = await handleCoder(new Request("https://gofarther.dev/api/coder/projects/gloopy-main/files", { method: "PUT", headers: { Authorization: "Bearer ok", "x-user": "u1", "x-file-name": "a.txt" }, body: b(3) }), r.env, {}, r.deps); assert.equal(up.status, 200);
    const k = "coder/u1/gloopy/files.json", l = r.bucket.read(k); assert.equal(l[0].chat, "gloopy-main"); l[0].size = FILES_TOTAL_MAX * 0.95; await r.bucket.put(k, JSON.stringify(l));
    const x = await r.list(); assert.equal(x.chats.near, true); assert.equal(x.items[0].chat, "gloopy-main");
  } finally { r.stop(); }
});
test("how full: asked of the host without waking the computer, and remembered with its time; asleep, away, an older host", async () => {
  const r = await start();
  try {
    let gb = 12.4; r.driver.usedGb = () => gb; r.answer = () => say("Hi.");
    const none = await r.list("?look=1"); assert.deepEqual([none.space.used, none.space.total], [0, 50 * GB], "no computer yet: nothing used"); assert.deepEqual(r.driverLog, []);
    await r.send("gloopy-main", "hello"); await r.until("gloopy-main"); await r.pool.alone("u1", () => {}, { force: true, off: "close" }).catch(() => {});
    const n = r.driverLog.filter((l) => l.startsWith("start")).length, asleep = await r.list("?look=1"); assert.equal(asleep.space.total, 50 * GB); assert.ok(Math.abs(asleep.space.used - 12.4 * GB) < 2 ** 21); assert.ok(Date.now() - asleep.space.at < 5000);
    assert.equal(r.driverLog.filter((l) => l.startsWith("start")).length, n, "not woken");
    // Another account's host answer is its own.
    assert.equal((await r.json("gloopy", { user: "u2" })).status, 200); assert.equal((await r.list("?look=1", "u2")).space.used, 0);
    // The host away, or an older one that says no space: what was known stays, with its time.
    r.up = false; gb = 30; const off = await r.list("?look=1"); assert.deepEqual(off.space, asleep.space); assert.deepEqual((await r.list()).space, asleep.space); r.up = true;
    const look = r.pool.look; r.pool.look = (id) => { const { space, ...old } = look(id); return old; }; assert.deepEqual((await r.list("?look=1")).space, asleep.space); await r.bucket.delete("coder/u1/gloopy/space.json"); assert.equal((await r.list("?look=1")).space, null, "never made up"); r.pool.look = look;
    assert.ok(Math.abs((await r.list("?look=1")).space.used - 30 * GB) < 2 ** 21);
  } finally { r.stop(); }
});
test("the host's answer needs the Worker's signature, for that account", async () => {
  const r = await start();
  try {
    const path = "/v1/gloopy/status", go = (h) => fetch(r.url + path, { headers: h }), ask = (secret, account = "u1") => signAsk(secret, TO_HOST, { method: "GET", path, account, body: null }, { now: Date.now() });
    assert.equal((await go({})).status, 401); assert.equal((await go(await ask("another-secret-".repeat(4)))).status, 401); const h = await ask((await import("./fixtures/mate-rig.mjs")).SECRET); assert.equal((await go({ ...h, "x-gl-account": "u2" })).status, 401);
    const ok = await go(await ask((await import("./fixtures/mate-rig.mjs")).SECRET)); assert.equal(ok.status, 200); assert.equal((await ok.json()).space.diskGb, 50);
  } finally { r.stop(); }
});
test("what is known of the disk: the computer's own count when it is that disk, else the host's, else nothing", () => {
  const host = { state: "awake", space: { diskGb: 50, usedGb: 20 } }, now = 5;
  assert.deepEqual(spaceFrom(host, { used: 3 * GB, total: 49 * GB }, now), { used: 3 * GB, total: 50 * GB, at: 5, inside: true });
  assert.equal(spaceFrom(host, { used: 300 * GB, total: 900 * GB }, now).used, 20 * GB, "another disk's count is not used"); assert.equal(spaceFrom(host, null, now).used, 20 * GB); assert.equal(spaceFrom({ state: "away", space: { diskGb: 50 } }, null, now), null); assert.equal(spaceFrom({ state: "awake" }, { used: 1, total: 49 * GB }, now), null); assert.equal(spaceFrom(null, null, now), null); assert.equal(spaceFrom({ space: { diskGb: 50, usedGb: 51 } }, null, now).used, 50 * GB);
  assert.deepEqual(["a.PNG", "b.mov", "c.html", "d", "e.mp3"].map(kindOf), ["pictures", "videos", "documents", "documents", "documents"]);
});
test("the files on the cloud computer: listed while it is on, remembered while it is off; downloaded and deleted there, only by a press", async () => {
  const r = await start();
  try {
    r.answer = () => say("Hi."); await r.send("gloopy-main", "hello"); await r.until("gloopy-main");
    const name = Object.values((await r.machine([...new Set(r.driverLog)].length && r.pool.status().computers[0].name)).m.dirs)[0], work = join(name, "gloopy-main"); mkdirSync(join(work, "reports"), { recursive: true }); mkdirSync(join(work, "files"), { recursive: true });
    writeFileSync(join(work, "reports", "Spending.xlsx"), "numbers"); writeFileSync(join(work, ".env"), "KEY=1"); await keepFile(r.bucket, "u1", { name: "Bill.pdf", bytes: b(20), dir: "in" }, 1000); writeFileSync(join(work, "files", "Bill.pdf"), b(20));
    assert.deepEqual(await r.names(), ["Bill.pdf"]); const looked = await r.list("?look=1"); assert.equal(looked.changed, true); const all = await r.list(); assert.deepEqual(all.items.filter((x) => /Spending|Bill|env/.test(x.name)).map((x) => [x.name, x.on]), [["Spending.xlsx", "computer"], ["Bill.pdf", undefined]], "an attached file's copy there is not listed twice, nor what holds keys");
    assert.equal((await r.list("?look=1")).changed, false); assert.ok(!(await r.names("", "u2")).length);
    const id = "c:reports/Spending.xlsx", got = await r.go(AT + "/file?id=" + encodeURIComponent(id)); assert.equal(await got.text(), "numbers"); assert.equal(got.headers.get("x-content-type-options"), "nosniff");
    for (const bad of ["c:../../x", "c:.env", "c:/etc/passwd", "x"]) assert.ok([404, 409].includes((await r.go(AT + "/file?id=" + encodeURIComponent(bad))).status), bad);
    assert.equal((await r.remove("c:../x")).status, 409); assert.equal((await r.remove(id)).status, 200); assert.equal(existsSync(join(work, "reports", "Spending.xlsx")), false); assert.ok(!(await r.names()).includes("Spending.xlsx"));
    // Off: the list is what it was, nothing wakes it, and a host that is away is said.
    writeFileSync(join(work, "Later.txt"), "x"); r.up = false; assert.equal((await r.list("?look=1")).ok, true); assert.ok(!(await r.names()).includes("Later.txt")); const no = await r.remove("c:Later.txt"); assert.equal(no.status, 503); assert.match(no.error, /can’t be reached/); assert.ok(existsSync(join(work, "Later.txt")));
  } finally { r.stop(); }
});
test("thousands of files: a page at a time, nothing twice", async () => {
  const r = await start();
  try {
    await r.bucket.put("coder/u1/gloopy/computer-files.json", JSON.stringify({ at: 1, cut: true, files: Array.from({ length: 3000 }, (_, i) => ["d/n" + i + ".txt", 1, 1e6 - i]) }));
    const seen = []; let after = 0; do { const l = await r.list("?after=" + after); assert.ok(l.items.length <= STORAGE_PAGE); assert.equal(l.computer.cut, true); seen.push(...l.items.map((x) => x.id)); after = l.next; } while (after); assert.equal(new Set(seen).size, 3000); assert.equal(seen[0], "c:d/n0.txt");
    await r.bucket.put("coder/u1/gloopy/computer-files.json", "{broken"); assert.equal((await r.list()).status, 200); await r.bucket.put("coder/u1/gloopy/space.json", '{"used":"x"}'); assert.equal((await r.list()).space, null);
  } finally { r.stop(); }
});
test("on the computer: the newest first, no links, hidden or key files; a delete never leaves the folder", async () => {
  const dir = tmp(), out = tmp(); writeFileSync(join(out, "theirs.txt"), "keep"); mkdirSync(join(dir, "a")); mkdirSync(join(dir, "node_modules")); for (const [f, t] of [["old.txt", 100], ["a/new.txt", 200], [".hidden", 300], ["node_modules/x.js", 400], ["id_rsa", 500]]) { writeFileSync(join(dir, f), "12345"); utimesSync(join(dir, f), t, t); }
  symlinkSync(join(out, "theirs.txt"), join(dir, "link.txt")); symlinkSync(out, join(dir, "way")); writeFileSync(join(dir, "two"), "x"); linkSync(join(dir, "two"), join(out, "two"));
  const s = await storedWork(dir); assert.deepEqual(s.stored, [["a/new.txt", 5, 200000], ["old.txt", 5, 100000]]); assert.equal(s.cut, false); assert.ok(s.disk.total > 0 && s.disk.used <= s.disk.total); assert.equal((await storedWork(dir, { max: 1 })).cut, true); assert.equal((await storedWork(dir, { look: 2 })).cut, true);
  for (const f of ["way/theirs.txt", "../" + out.split("/").pop() + "/theirs.txt", "/etc/hosts", "", ".hidden", "id_rsa", "a", "link.txt", null]) assert.equal((await removeWork(dir, f)).ok, false, String(f));
  assert.deepEqual(readdirSync(out).sort(), ["theirs.txt", "two"]); assert.deepEqual(await removeWork(dir, "a/new.txt"), { ok: true }); assert.equal((await removeWork(dir, "a/new.txt")).gone, true); assert.equal(existsSync(join(dir, "a/new.txt")), false);
});
