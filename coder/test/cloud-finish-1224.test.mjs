// WHAT CLOUD CHATS STILL MISSED (2026-12-24): their files to look at, everything a chat from scratch made in one zip, Edit on the Memory
// page, the memory of chats with no repository, Activity for cloud chats, two-factor on the website and the phone, cards that say the
// same as a local chat's, and a push that says which repository stayed behind. The real page over the real server, host and machine
// (fixtures/cloud-page.mjs). No AI, no network.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, world, openPage } from "./fixtures/cloud-page.mjs";
import { rig, say, run, put } from "./fixtures/cloud-rig.mjs";
import { listWork, readWork, bytesOf, zipWork, madeWork, crc32 } from "../container/coder-cloudfiles.mjs";
import { cloudActivity, chatLines } from "../src/coder-cloudactivity.mjs";
import { repoMemoryFile } from "../container/server.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 240000 };
let B = null; const browser = async () => (B = B || (await chromium.launch({ args: ["--no-sandbox"] })));
after(async () => { if (B) await B.close(); });
const tooled = (q) => q.messages.some((m) => m.role === "tool"), said = (q, re) => re.test(JSON.stringify(q.messages));
const click = (p, t) => p.locator("button:visible", { hasText: t }).first().click();

test("CF1 the machine lists, reads and packs a chat's folder: no links out of it, no key files, bounded", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-")), out = mkdtempSync(join(tmpdir(), "cfo-")); try {
    mkdirSync(join(dir, "src/deep"), { recursive: true }); mkdirSync(join(dir, "node_modules/x"), { recursive: true }); mkdirSync(join(dir, ".git"));
    writeFileSync(join(dir, "src/a.js"), "one\ntwo\n"); writeFileSync(join(dir, "src/deep/é.txt"), "x".repeat(5000)); writeFileSync(join(dir, "pic.bin"), Buffer.from([1, 0, 2]));
    writeFileSync(join(dir, ".env"), "KEY=secret-value"); writeFileSync(join(dir, "node_modules/x/i.js"), "1"); writeFileSync(join(dir, ".git/config"), "x");
    writeFileSync(join(out, "outside.txt"), "outside"); symlinkSync(join(out, "outside.txt"), join(dir, "link.txt")); symlinkSync(out, join(dir, "linkdir")); linkSync(join(out, "outside.txt"), join(dir, "hard.txt"));
    const l = await listWork(dir);
    assert.deepEqual([l.files, l.cut, l.hidden], [["hard.txt", "pic.bin", "src/a.js", "src/deep/é.txt"], false, 1]);
    assert.equal((await listWork(dir, { max: 2 })).cut, true);
    assert.deepEqual(await readWork(dir, "src/a.js"), { ok: true, file: "src/a.js", size: 8, text: "one\ntwo", lines: 2, cut: false });
    assert.equal((await readWork(dir, "pic.bin")).binary, true);
    for (const f of [".env", "link.txt", "linkdir/outside.txt", "hard.txt", "../" + out.split("/").pop() + "/outside.txt", "/etc/passwd", ".git/config", "src", "", "src//a.js", "nope.txt"]) {
      const r = await readWork(dir, f), b = await bytesOf(dir, f); assert.equal(r.ok, false, f); assert.equal(b.ok, false, f); assert.doesNotMatch(JSON.stringify([r, b]), /secret-value|outside"/);
    }
    const z = await zipWork(dir); assert.equal(z.count, 3); writeFileSync(join(out, "z.zip"), z.bytes);
    const py = spawnSync("python3", ["-I", "-c", "import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([z.testzip(),{n:len(z.read(n)) for n in z.namelist()}]))", join(out, "z.zip")]);
    if (!py.error) assert.deepEqual(JSON.parse(String(py.stdout)), [null, { "pic.bin": 3, "src/a.js": 8, "src/deep/é.txt": 5000 }]);
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
    const big = await zipWork(dir, { max: 1000 }); assert.equal(big.ok, false); assert.match(big.why, /too many for one download/);
    const m = await madeWork(dir), a = m.files.find((f) => f.path === "src/a.js"); assert.deepEqual([a.add, a.patch], [2, "@@ -0,0 +1,2 @@\n+one\n+two"]);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); }
});

/** (A phone opens on the list of chats, 2026-12-25: on to the new chat.) */
const toChat = (p) => p.evaluate(() => window.gfPhoneUI && window.gfPhoneUI.listOpen() && window.dispatchEvent(new CustomEvent("gf:side", { detail: false })));
for (const phone of [false, true]) test("CF2 Files in a cloud chat" + (phone ? " on a phone" : "") + ": the tree, one file, Copy, Download, and a sleeping computer said to be waking", skip, async () => {
  const R = await world(); try {
    R.answer = async (q) => (said(q, /make it/) && !tooled(q) ? run("mkdir -p src && printf 'export const a = 1;\\n' > src/cart.js && printf 'K=1' > .env") : say("All done."));
    const o = await openPage(await browser(), R, { phone }), { p } = o; await toChat(p);
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("make it"); await o.see("All done."); await o.idle(); await p.waitForTimeout(800);
    const open = async () => { if (phone) { await p.click("#cdPhMore"); await p.click('.ph-sheet button:has-text("Files")'); } else await p.click("#cfBtn"); };
    // (On a phone Files is in the chat's menu: a folder button in the header too pushed the menu onto a second row.)
    if (phone) { assert.equal(await p.locator("#cfBtn:visible").count(), 0); }
    await open(); await p.click('#cfPane [data-cf="dir"][data-f="src"]'); await p.click('#cfPane [data-f="src/cart.js"]');
    await p.waitForFunction(() => /export const a = 1;/.test(document.querySelector("#cfPane .cd-fv-code")?.innerText || ""));
    const t = await p.innerText("#cfPane"); assert.match(t, /View only/); assert.match(t, /1 line/); if (!phone) assert.match(t, /1 file that holds keys isn’t shown/); assert.doesNotMatch(t, /\.env/);
    await p.click("#cfPane [data-cf=copy]"); await o.see("Copied"); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "export const a = 1;");
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#cfPane [data-cf=save]")]); assert.equal(d.suggestedFilename(), "cart.js"); assert.equal(readFileSync(await d.path(), "utf8"), "export const a = 1;\n");
    await p.waitForFunction(() => /^Download$/.test(document.querySelector("#cfPane [data-cf=save]").innerText));
    // (Redrawing the chat keeps the pane; closing it gives the chat its room back.)
    await p.evaluate(() => window.CoderView.draw?.()); assert.equal(await p.locator("#cfPane").count(), 1);
    await p.click("#cfPane [data-cf=shut]"); assert.equal(await p.locator("#cfPane").count(), 0);
    await R.sleepAll(); assert.equal(!!R.pool.status().awake, false);
    const f0 = R.deps.fetchFn; R.deps.fetchFn = async (u, i) => { if (/\/files$/.test(String(u))) await new Promise((r) => setTimeout(r, 1500)); return f0(u, i); };
    await open(); await o.see("Waking your cloud computer"); await p.waitForSelector('#cfPane [data-f="src"]');
    assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});

test("CF3 a cloud computer with no room yet: Files says why and tries again by itself; only the owner's chat is shown", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello."); let n = 0;
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("hi"); await o.see("Hello."); await o.idle();
    o.over = async (m, path) => (/workfiles$/.test(path) && ++n === 1 ? { status: 503, body: { waiting: true, error: "The cloud is full right now." } } : null);
    await p.click("#cfBtn"); await o.see("The cloud is full right now."); await o.see("Trying again in a moment"); await p.waitForSelector("#cfPane .cd-ft-row"); assert.equal(n, 2);
    const id = await p.evaluate(() => window.CoderView._state.project.id);
    for (const q of ["", "?file=a.txt", "?zip=1"]) assert.equal((await R.json("projects/" + id + "/workfiles" + q, { user: "u2" })).status, 404);
    await o.ctx.close();
  } finally { R.stop(); }
});

test("CF4 a chat started from scratch: See changes shows what it made, and Download everything saves it without its keys", skip, async () => {
  const R = await world({ connected: false }); try {
    R.answer = async (q) => (tooled(q) ? say("Made it.") : run("printf 'roses\\n' > poem.txt && printf 'K=1' > .env"));
    const o = await openPage(await browser(), R), { p } = o;
    await p.click("#cdNlScratch").catch(() => {}); await o.send("A poem"); await o.see("Made it."); await o.idle(); await p.waitForTimeout(800);
    await click(p, "See changes"); await p.waitForSelector('details.cd-file[data-path="poem.txt"]');
    const t = await p.innerText(".cd-changes"); assert.match(t, /1 file/); assert.doesNotMatch(t, /connect GitHub|Compare against|\.env/i);
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#cdZip")]); assert.equal(d.suggestedFilename(), "a-poem.zip");
    const z = readFileSync(await d.path()); assert.ok(z.includes("poem.txt")); assert.ok(!z.includes(".env"));
    o.over = async (m, path) => (/zip=1/.test(path) ? { status: 409, body: { error: "These files are too many for one download." } } : null);
    await p.waitForFunction(() => !document.querySelector("#cdZip").disabled); await p.click("#cdZip"); await o.see("These files are too many for one download.");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});

test("CF5 the server's Edit: only what is there, only over the text it was opened with, within the limits, and only your own", async () => {
  const R = await rig(); try {
    await R.bucket.put("coder/u1/instructions/CODER.md", "Short."); await put(R, "coder/u1/instructions/rules.json", { "a.md": "A" }); await put(R, "coder/u1/memory/ana__shop.files.json", { "m.md": "---\nname: M\n---\nold", "n.md": "N" }); await R.bucket.put("coder/u1/memory/ana__shop.md", "- [M](m.md)");
    const edit = (body, user) => R.json("memory", { method: "POST", body, user }), at = (k) => R.bucket.m.get(k)?.text;
    assert.equal((await edit({ item: "personal", was: "Short.", text: "Shorter." })).status, 200); assert.equal(at("coder/u1/instructions/CODER.md"), "Shorter.");
    let r = await edit({ item: "personal", was: "Short.", text: "Mine" }); assert.deepEqual([r.status, r.changed, r.now], [409, true, "Shorter."]); assert.equal(at("coder/u1/instructions/CODER.md"), "Shorter.");
    assert.equal((await edit({ item: "rule:a.md", was: "A", text: "B" })).status, 200); assert.deepEqual(R.bucket.read("coder/u1/instructions/rules.json"), { "a.md": "B" });
    r = await edit({ item: "rule:gone.md", was: "A", text: "B" }); assert.deepEqual([r.status, r.now], [409, null]);
    const was = "---\nname: M\n---\nold";
    assert.equal((await edit({ item: "mem:m.md", repo: "ana/shop", was, text: was + " and new" })).status, 200);
    const kept = R.bucket.read("coder/u1/memory/ana__shop.files.json"); assert.match(kept["m.md"], /modified: .*\n---\nold and new$/); assert.equal(kept["n.md"], "N", "the other memories stay");
    assert.equal((await edit({ item: "mem:MEMORY.md", repo: "ana/shop", was: "- [M](m.md)", text: "- [M](m.md) x" })).status, 200);
    for (const [b, s] of [[{ item: "mem:m.md", repo: "../u2/x", was: "", text: "x" }, 404], [{ item: "mem:../m.md", repo: "ana/shop", was: "", text: "x" }, 404], [{ item: "mem:m.md", repo: "scratch-chat-nothere", was: "", text: "x" }, 404], [{ item: "rule:../x.md", was: "", text: "x" }, 400], [{ item: "nope", text: "x" }, 400], [{ item: "personal", was: "Shorter.", text: "x".repeat(40001) }, 400], [{ item: "mem:n.md", repo: "ana/shop", was: "N", text: " " }, 400]]) assert.equal((await edit(b)).status, s, JSON.stringify(b).slice(0, 80));
    // (Another account: its own, empty; and never this one's scratch chat.)
    const id = await R.scratch("u1"); await put(R, "coder/u1/memory/scratch-" + id + ".files.json", { "p.md": "P" });
    assert.equal((await edit({ item: "mem:p.md", repo: "scratch-" + id, was: "P", text: "x" }, "u2")).status, 404); assert.equal((await edit({ item: "mem:n.md", repo: "ana/shop", was: "N", text: "x" }, "u2")).status, 409);
    assert.equal((await R.json("memory?repo=scratch-" + id, { user: "u2" })).memoryFiles, undefined);
    r = await R.json("memory?repo=scratch-" + id + "&counts=ana/shop,scratch-" + id); assert.deepEqual([r.memoryFiles, r.counts], [{ "p.md": "P" }, { "ana/shop": 2, ["scratch-" + id]: 1 }]);
    assert.equal((await edit({ item: "mem:p.md", repo: "scratch-" + id, was: "P", text: "P2" })).status, 200);
  } finally { R.stop(); }
});

test("CF6 a repository's instruction file changed meanwhile is not written over", async () => {
  const root = mkdtempSync(join(tmpdir(), "cfr-")), dir = join(root, "chat-1"); mkdirSync(dir); try {
    writeFileSync(join(dir, "CODER.md"), "new"); const o = { root };
    assert.deepEqual(await repoMemoryFile(dir, "write", "CODER.md", "mine", { ...o, was: "old" }), { ok: false, changed: true, now: "new", why: "it was changed meanwhile" }); assert.equal(readFileSync(join(dir, "CODER.md"), "utf8"), "new");
    assert.equal((await repoMemoryFile(dir, "write", "CODER.md", "mine", { ...o, was: null })).changed, true);
    assert.equal((await repoMemoryFile(dir, "write", "CODER.md", "mine", { ...o, was: "new" })).ok, true); assert.equal(readFileSync(join(dir, "CODER.md"), "utf8"), "mine");
    assert.equal((await repoMemoryFile(dir, "write", ".coder/rules/x.md", "rule", { ...o, was: null })).ok, true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

for (const phone of [false, true]) test("CF7 the Memory page" + (phone ? " on a phone" : "") + ": Edit a memory, one changed meanwhile, a repository's CODER.md, and a chat with no repository", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello.");
    const o = await openPage(await browser(), R, { phone }), { p } = o; await toChat(p);
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("hi"); await o.see("Hello."); await o.idle(); await p.waitForTimeout(800);
    const sid = await R.scratch("u1"); await R.send(sid, "A poem"); await R.until(sid);
    await put(R, "coder/u1/memory/ana__shop.files.json", { "m.md": "Use pnpm" }); await put(R, "coder/u1/memory/scratch-" + sid + ".files.json", { "p.md": "No rhyme" });
    await p.goto("https://gofarther.test/memory"); await p.waitForSelector("#cdMemRepo");
    if (!/ana\/shop/.test(await p.innerText("#cdMemRepo"))) { await p.click("#cdMemRepo"); await p.click('[data-repo="ana/shop"]'); }
    // A repository's file, new, saved to the chat's branch.
    await p.click('[data-mem="repo:CODER.md"]'); await p.click("#cdMemEditBtn"); await p.fill("#cdMemEdit", "Run the tests.\n"); await p.click("#cdMemSave"); await o.see("Saved to the chat's branch");
    assert.match(await p.innerText("#cdMemText"), /Run the tests\./);
    await p.click('[data-tab="auto"]'); await p.click('[data-mem="mem:m.md"]'); await p.click("#cdMemEditBtn"); await p.fill("#cdMemEdit", "Use pnpm 9");
    await put(R, "coder/u1/memory/ana__shop.files.json", { "m.md": "Use yarn" });
    await p.click("#cdMemSave"); await o.see("This was changed while you were editing."); assert.equal(await p.inputValue("#cdMemEdit"), "Use pnpm 9", "what was typed stays"); assert.equal(R.bucket.read("coder/u1/memory/ana__shop.files.json")["m.md"], "Use yarn");
    await p.click("#cdMemOver"); await p.waitForSelector(".cd-mem-saved"); assert.equal(R.bucket.read("coder/u1/memory/ana__shop.files.json")["m.md"], "Use pnpm 9");
    await p.click("#cdMemRepo"); assert.match(await p.innerText(".cd-mem-menu"), /no repository\n+A poem\n+1 memory/i); await p.click('[data-repo="scratch-' + sid + '"]');
    await p.click('[data-mem="mem:p.md"]'); assert.match(await p.innerText(".cd-mem-right"), /No rhyme/);
    // (Leaving with something typed: it is there again.)
    await p.click("#cdMemEditBtn"); await p.fill("#cdMemEdit", "No rhyme, short");
    await p.evaluate(() => { history.pushState(null, "", "/schedule"); dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForFunction(() => !document.querySelector(".cd-mempage"));
    await p.evaluate(() => { history.pushState(null, "", "/memory"); dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForSelector("#cdMemEdit"); assert.equal(await p.inputValue("#cdMemEdit"), "No rhyme, short");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});

test("CF8 Activity's cloud lines come from the chats' saved steps, with who decided, keys hidden, newest first", async () => {
  const now = Date.now(), s = (at, e) => ({ at: now - at, ...e });
  const evs = [s(9000, { type: "bash", id: "1", tool: "bash", command: "npm test" }), s(8000, { type: "result", id: "1" }), s(7000, { type: "bash", id: "2", tool: "bash", command: "rm -rf /" }), s(6900, { type: "result", id: "2", ran: false, output: "no", decidedBy: "checker" }),
    s(6000, { type: "bash", id: "3", tool: "bash", command: "curl -H 'Authorization: Bearer abcdefghijklmnop1234567890' x" }), s(5900, { type: "permission", pid: "p", id: "3", tool: "bash", what: "curl" }), s(5000, { type: "permanswer", pid: "p", choice: "yes" }), s(4000, { type: "result", id: "3" }), s(3000, { type: "mode", mode: "auto" })];
  const l = chatLines({ id: "chat-1", title: "Cart" }, evs);
  assert.deepEqual(l.map((x) => [x.kind, x.decision, x.by, x.answer]), [["command", "allowed", "rule", undefined], ["command", "blocked", "checker", undefined], ["command", "asked", "you", "yes"], ["mode", "allowed", "you", undefined]]);
  assert.doesNotMatch(JSON.stringify(l), /abcdefghijklmnop/); assert.ok(l.every((x) => x.chat === "chat-1" && x.title === "Cart"));
  const r = await cloudActivity({ chats: [{ id: "chat-1", title: "Cart", at: now }, { id: "old", at: now - 40 * 86400000 }], events: async (id) => (id === "old" ? assert.fail("too old to read") : evs), keep: 30, now });
  assert.deepEqual([r.days, r.items.length, r.items[0].kind], [30, 4, "mode"]);
});

test("CF9 Activity on the website shows the cloud chats' lines, and a card says the same as a local chat's", skip, async () => {
  const R = await world(); try {
    R.answer = async (q) => (tooled(q) ? say("All done.") : run("touch /tmp/cf9-made && echo hi > made.txt"));
    const o = await openPage(await browser(), R, { init: "localStorage.setItem('cf', '1')" }), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]');
    await p.evaluate(() => { window.CoderView._state.mode = "default"; }); const id0 = o.asked.length;
    o.over = async (m, path, b) => { void id0; return null; };
    await o.send("go"); await p.waitForFunction(() => /All done\./.test(document.body.innerText) || [...document.querySelectorAll("button")].some((b) => /^\s*Allow$/.test(b.innerText)));
    if (!(await p.evaluate(() => /All done\./.test(document.body.innerText)))) { const t = await p.innerText("#gfApp"); assert.match(t, /Run this command\?/); assert.match(t, /Add a note instead/); await click(p, /^\s*Allow$/); }
    await o.see("All done."); await o.idle(); await p.waitForTimeout(800);
    await p.goto("https://gofarther.test/settings/activity"); await p.waitForSelector(".cd-act-row[data-act-chat]");
    const t = await p.innerText(".cd-activity"); assert.match(t, /cloud chats/); assert.match(t, /made\.txt/); assert.doesNotMatch(t, /Open the desktop app/); assert.equal(await p.locator("[data-act-where]").count(), 0);
    assert.equal((await R.json("activity", { user: "u2" })).items.length, 0, "another account sees none of it");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});

for (const phone of [false, true]) test("CF10 two-step sign-in in Settings on the " + (phone ? "phone" : "website") + ": on with a scanned code, off with the current one, and the new sign-in is kept", skip, async () => {
  const R = await world({ connected: false }); try {
    const user = { id: "u1", email: "me@x.y", app_metadata: { provider: "email" }, user_metadata: {} }, ses = (n) => ({ access_token: "a" + n, refresh_token: "r" + n, expires_at: Date.now() + 3600000, user });
    let on = false, n = 1; const seen = [];
    const over = async (m, path, b) => { const x = /^\/api\/auth\/mfa\/(\w+)/.exec(path); if (!x) return /^\/api\/auth/.test(path) ? { body: {} } : null; const body = JSON.parse(b || "{}"); seen.push(x[1]);
      if (x[1] === "status") { await new Promise((r) => setTimeout(r, 700)); return { body: { on } }; }
      if (x[1] === "enroll") return { body: { factorId: "f1", secret: "ABCDEFGHIJKLMNOP", qr: "data:image/svg+xml;utf-8,<svg xmlns='http://www.w3.org/2000/svg'/>" } };
      if (body.code !== "123456") return { status: 400, body: { error: "That code didn't work. Enter the newest code from your authenticator app." } };
      on = x[1] === "enable"; return { body: { session: ses(++n), proof: "p" + n } }; };
    const o = await openPage(await browser(), R, { phone, at: "/settings/two-step", session: { ...ses(1), proof: "p1" }, over }), { p } = o;
    // (Opened before the server has said on or off: the code to scan still comes, asked for once.)
    await p.click("#cdSetTfOpen"); await p.waitForSelector("#cdSetTfKey"); assert.equal(await p.innerText("#cdSetTfKey"), "ABCD EFGH IJKL MNOP"); assert.equal(seen.filter((x) => x === "enroll").length, 1);
    await p.fill("#cdSetTfIn", "12"); await p.click("#cdSetTfGo"); await o.see("Enter the 6-digit code from your authenticator app."); assert.ok(!seen.includes("enable"));
    await p.fill("#cdSetTfIn", "000000"); await p.click("#cdSetTfGo"); await o.see("That code didn't work.");
    await p.fill("#cdSetTfIn", "123456"); await p.click("#cdSetTfGo"); await p.waitForFunction(() => /Two-step sign-in\s*On/.test(document.querySelector("#cdSetTf").innerText));
    const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem("gf_session_v1"))); assert.deepEqual([(await kept()).access_token, (await kept()).proof], ["a2", "p2"]);
    await p.click("#cdSetTfOpen"); await p.fill("#cdSetTfIn", "123456"); await p.click("#cdSetTfGo"); await p.waitForFunction(() => /Two-step sign-in\s*Off/.test(document.querySelector("#cdSetTf").innerText)); assert.equal((await kept()).access_token, "a3");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});

test("CF11 Notifications say \"On for this phone\" on a phone, \"On for this computer\" on a computer", skip, async () => {
  const R = await world({ connected: false }); try {
    for (const phone of [true, false]) {
      const o = await openPage(await browser(), R, { phone, at: "/settings/notifications", init: "Object.defineProperty(window, 'PushManager', { value: function () {} })" });
      await o.p.waitForFunction(() => /for this (phone|computer)/.test(document.body.innerText)); const t = await o.p.evaluate(() => document.body.innerText);
      assert.match(t, phone ? /for this phone/ : /for this computer/); assert.doesNotMatch(t, phone ? /for this computer/ : /for this phone/); await o.ctx.close();
    }
  } finally { R.stop(); }
});

test("CF12 Push with several repositories: one that stayed behind is named, and every repository's line is looked at again", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello.");
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("hi"); await o.see("Hello."); await o.idle(); await p.waitForTimeout(800);
    const look = [];
    o.over = async (m, path) => { if (/\/pr(\?|$)/.test(path) && m === "GET") { look.push(path.split("repo=")[1] || ""); return { body: { ok: true, pr: null } }; }
      return /\/push$/.test(path) ? { body: { ok: true, project: { unpushed: 0 }, left: ["ana/blog"] } } : null; };
    await p.evaluate(() => { const S = window.CoderView._state; Object.assign(S.project, { pushed: true, unpushed: 2, repos: [{ repo: "ana/blog", base: "main", slot: 1 }], repoWork: { "ana/blog": { pushed: true, unpushed: 1 } } }); window.dispatchEvent(new CustomEvent("gf:cloud-files")); });
    const b = p.locator("button:visible", { hasText: /^Send to GitHub/ }).first(); await b.click(); await o.see("Not sent: ana/blog");
    for (let i = 0; i < 40 && !look.some((x) => /blog/.test(x)); i++) await p.waitForTimeout(100);
    assert.ok(look.some((x) => /blog/.test(x))); assert.deepEqual(o.errors, []); await o.ctx.close();
  } finally { R.stop(); }
});
