// WHAT A MATE DOES WITH ITS OWN TOOLS, AT THEIR LIMITS (2026-12-25): files, pages, the Vault, saved names, its browser, and cards
// answered late, twice and after a restart. The real Worker, host and machine service (fixtures/mate-rig.mjs) and the real browser
// (where Chromium is installed), with a scripted model. No network, no paid call.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rig, say, bucketOf } from "./fixtures/mate-rig.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { fitName, NAME_BYTES } from "../container/coder-text.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { checkAsk, fileNameOf, makeBrowserHub, hasBrowser, SITE_TABS_MAX, TYPE_MAX, PASSWORD_REFUSED, CARD_REFUSED } from "../container/gloopy-browser.mjs";
import { keepFile, readFiles, removeFile, cleanName, fileDownload, FILES_MAX, FILE_OUT_MAX, FILE_IN_MAX, ATTACH_MAX } from "../src/gloopy-files.mjs";
import { matePages } from "../src/mate-pages.mjs";
import { artifactPages, findLink, ARTIFACT_MAX } from "../src/coder-artifacts.mjs";
import { turn as pageTurn, mate as aMate, fakeBucket, keepPages, ENV as PAGE_ENV } from "./fixtures/mate-pages.mjs";
import * as V from "../src/gloopy-vault.mjs";
import { mediaAsk, PROMPT_MAX, PICS_FOR_IMAGE, PICS_FOR_VIDEO, SHAPES, VIDEO_SIZES } from "../container/gloopy-media.mjs";
import { phoneAsk } from "../container/gloopy-phonetools.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { vaultAnswer } from "../src/gloopy-desktop.mjs";
import { cleanPermissions } from "../container/gloopy-permissions.mjs";

const G = "gloopy-main", enc = new TextEncoder(), size = (s) => enc.encode(s).length;
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
async function turn(steps, extra = {}, deps = {}) {
  const events = [], cmds = []; let i = 0;
  const out = await runCoder({ send: async () => steps[Math.min(i++, steps.length - 1)], exec: async (x) => { cmds.push(x.command); return { code: 0, output: "ran" }; }, emit: (e) => events.push(e), ...deps },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
  return { out, events, cmds, reply: (id) => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content) };
}
const bytes = (n) => new Uint8Array(n).fill(7);

test("MT1 a long name keeps its ending, cuts no emoji in half and fits on a disk", async (t) => {
  assert.equal(fitName("a.pdf"), "a.pdf"); assert.equal(fitName("a".repeat(116) + ".pdf").length, 120); assert.equal(fitName("a".repeat(117) + ".pdf"), "a".repeat(116) + ".pdf");
  for (const n of ["😀".repeat(200) + ".pdf", "报".repeat(120) + ".pdf", "x".repeat(115) + "😀.pdf", "é".repeat(500) + ".csv"]) {
    for (const f of [fitName, cleanName, (v) => fileNameOf(v)]) { const s = f(n); assert.ok(s.isWellFormed() && s.length <= 120 && size(s) <= NAME_BYTES, s); assert.match(s, /\.(pdf|csv)$/); assert.doesNotThrow(() => encodeURIComponent(s)); }
  }
  assert.equal(cleanName("a\ud83d.pdf").isWellFormed(), true);
  assert.doesNotThrow(() => fileDownload({ name: cleanName("x".repeat(113) + "😀😀.pdf"), size: 1, type: "application/pdf" }, bytes(1)));
  const dir = mkdtempSync(join(tmpdir(), "mt1-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  // (A phone names every picture "image.jpg": the hundredth and the ones after it are saved too.)
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", "const { toolSaveFile: f, toolSaveUpload: u } = await import(" + JSON.stringify(new URL("../container/coder-tools.mjs", import.meta.url).href) + "); const data = 'aGk='; for (const s of [f, u]) { for (let i = 0; i < 3; i++) await s({ name: '报'.repeat(116) + '.pdf', data }); for (let i = 0; i < 101; i++) { await s({ name: 'image.jpg', data }); if (i > 98) await new Promise((r) => setTimeout(r, 5)); } } process.exit(0);"], { cwd: dir, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  for (const d of ["files", ".coder-files"]) { const got = await readdir(join(dir, d)), pdf = got.filter((x) => x.endsWith(".pdf")); assert.deepEqual([pdf.length, got.length], [3, 104], d); assert.ok(pdf.every((x) => size(x) <= 255), String(pdf)); }
});

test("MT2 files kept: sizes at, under and over the most; ten at the same moment all stay; the 101st lets the oldest go; every one is listed", async () => {
  const b = bucketOf();
  assert.equal((await keepFile(b, "u", { name: "a.txt", bytes: bytes(0), dir: "in" })).error, "That file is empty.");
  for (const [dir, most] of [["in", FILE_IN_MAX], ["out", FILE_OUT_MAX]]) {
    assert.ok((await keepFile(b, "s", { name: "a.txt", bytes: bytes(most), dir })).id); assert.match((await keepFile(b, "s", { name: "a.txt", bytes: bytes(most + 1), dir })).error, /^That file is over \d+ MB\.$/);
  }
  for (const n of ["", null, "a", "a.exe", "../..", "...", "x.sh.bin"]) assert.match((await keepFile(b, "u", { name: n, bytes: bytes(1), dir: "in" })).error, /can't be attached/, String(n));
  const kept = await Promise.all(Array.from({ length: 10 }, (_, i) => keepFile(b, "u", { name: "f" + i + ".txt", bytes: bytes(1), dir: i % 2 ? "in" : "out" })));
  assert.deepEqual((await readFiles(b, "u")).map((x) => x.id).sort(), kept.map((x) => x.id).sort(), "none pushed another off the list");
  // Two taken away at once: both gone, the others stay. The same one twice: once.
  assert.deepEqual(await Promise.all([removeFile(b, "u", kept[0].id), removeFile(b, "u", kept[1].id)]), [true, true]); assert.equal(await removeFile(b, "u", kept[0].id), false);
  assert.equal((await readFiles(b, "u")).length, 8);
  while ((await readFiles(b, "u")).length < FILES_MAX) await keepFile(b, "u", { name: "more.txt", bytes: bytes(1), dir: "in" });
  const oldest = (await readFiles(b, "u")).at(-1).id, last = await keepFile(b, "u", { name: "last.txt", bytes: bytes(1), dir: "in" }), now = await readFiles(b, "u");
  assert.deepEqual([now.length, now[0].id, now.some((x) => x.id === oldest)], [FILES_MAX, last.id, false]);
});

describe("over the real Worker and machine", () => {
  const open = []; after(() => { for (const r of open) r.stop(); });
  const on = async (o) => { const r = await rig(o); open.push(r); await r.json("gloopy"); return r; };
  const put = (r, name, n = 3, user = "u1") => handleCoder(new Request("https://gofarther.dev/api/coder/projects/" + G + "/files", { method: "PUT", headers: { Authorization: "Bearer ok", "x-user": user, "x-file-name": encodeURIComponent(name) }, body: bytes(n) }), r.env, {}, r.deps).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  const steps = (r, l) => { let i = 0; r.asks = []; r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); r.asks.push(q); return l[Math.min(i++, l.length - 1)]; }; };
  const told = (r) => r.asks.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content));

  test("MT3 twenty files with one message all reach a cloud Mate, whatever their names; the 21st is refused; another account and a stranger get none", async () => {
    const r = await on(), names = Array.from({ length: ATTACH_MAX }, (_, i) => (i === 3 ? "报".repeat(116) : i === 4 ? "my file (1) ü 😀" : "doc " + i) + ".txt");
    const up = await Promise.all(names.map((n) => put(r, n))); assert.ok(up.every((x) => x.status === 200), JSON.stringify(up.find((x) => x.status !== 200)));
    steps(r, [say("Got them.")]);
    const s = await r.send(G, "Read these", { body: { files: up.map((x) => x.file.id) } }); assert.equal(s.status, 200, JSON.stringify(s)); await r.until(G);
    const words = r.asks[0].messages.filter((m) => m.role === "user").map((m) => String(m.content)).join("\n");
    for (let i = 0; i < ATTACH_MAX; i++) if (i !== 3) assert.ok(words.includes(names[i].replace(".txt", "")), "told of " + names[i]);
    assert.equal(new Set(words.match(/files\/[^\n"“”·]+?\.txt/g) || []).size, ATTACH_MAX, words.slice(-2500));
    const many = await r.send(G, "And these", { body: { files: [...up.map((x) => x.file.id), "f000000000000"] } }); assert.notEqual(many.status, 200);
    // The Files page gives all of them (it stopped at 30).
    for (let i = 0; i < 15; i++) await put(r, "extra " + i + ".txt");
    assert.equal((await r.json("projects/" + G + "/files")).files.length, 35);
    // Somebody else's, and nobody's.
    assert.equal((await r.go("projects/" + G + "/files/" + up[0].file.id, { user: "u2" })).status, 404); assert.notEqual((await r.go("projects/" + G + "/files", { user: "u3" })).status, 200);
    assert.equal((await r.json("projects/" + G + "/files", { user: "u2", method: "POST", body: { remove: up[0].file.id } })).status, 404); assert.equal((await r.go("projects/" + G + "/files/" + up[0].file.id)).status, 200);
  });

  test("MT4 a card: answered twice at the same moment runs it once; a No runs nothing; an OK after the machine restarted still runs it, one after its time does not; another account can't answer", async () => {
    const r = await on(), cmd = (n) => ({ command: "echo " + n + " >> did.txt" });
    await r.perms({ t_bash: "ask" });
    const ask = async (n) => { steps(r, [say("", [call("bash", cmd(n), n + "1")]), say("Finished " + n + ".")]); await r.send(G, "Do " + n); await r.until(G); const m = r.meta(G); assert.equal(m.waiting, "approval", JSON.stringify([m.status, m.waiting])); steps(r, [say("", [call("bash", cmd(n), n + "2")]), say("Finished " + n + ".")]); return m.pending.id; };
    // (As the page does: the answer, then its words sent on, which starts the work again.)
    const answer = (id, decision, user) => r.json("projects/" + G + "/approve", { user, method: "POST", body: { id, decision } });
    const go = async (list) => { const yes = list.filter((x) => x.status === 200); assert.equal(yes.length, 1, JSON.stringify(list).slice(0, 600)); await r.send(G, yes[0].said, { body: { card: true } }); await r.until(G); };
    const ran = (n) => r.events(G).filter((e) => e.type === "result" && e.id === n + "2" && e.code === 0 && !/OK/.test(e.output)).length;
    let id = await ask("one"); const two = await Promise.all([answer(id, "once"), answer(id, "once")]); await go(two); assert.deepEqual(two.map((x) => x.status).sort(), [200, 409]);
    assert.equal(ran("one"), 1, JSON.stringify(r.events(G)).slice(-1500)); assert.equal((await answer(id, "once")).status, 409, "a third press, later");
    id = await ask("two"); await go([await answer(id, "deny")]); assert.equal(ran("two"), 0); assert.match(told(r).join("\n"), /said no/);
    id = await ask("three"); await r.crash(); await go([await answer(id, "once")]); assert.equal(ran("three"), 1);
    // Somebody else's answer, a card that is not there, words that are no answer.
    id = await ask("four"); assert.notEqual((await answer(id, "once", "u2")).status, 200); assert.notEqual((await answer("nope", "once")).status, 200);
    assert.notEqual((await answer(id, "once", "u3")).status, 200); await go([await answer(id, "sure")]); assert.equal(ran("four"), 0, "anything but a yes is a no");
    // Late: one from its own run (they wait 30 minutes), a moment before its time and a moment after.
    const until = async (ms) => { const key = "coder/u1/" + G + "/meta.json", m = r.bucket.read(key); m.pending.expires = Date.now() + ms; await r.bucket.put(key, JSON.stringify(m)); };
    id = await ask("five"); await until(60_000); await go([await answer(id, "once")]); assert.equal(ran("five"), 1);
    id = await ask("six"); await until(-1); const late = await answer(id, "once"); assert.equal(late.status, 409); assert.match(late.error, /This card has expired/); assert.equal(r.meta(G).pending, null); assert.equal(ran("six"), 0);
    assert.ok(r.events(G).some((e) => e.type === "expired" && e.id === id), "said on the card");
  });
});

test("MT5 pages: a big one, two at once, the same one twice in a message, its link asked for twice", async () => {
  const b = bucketOf(), id = (i) => "p" + String(i).padStart(10, "0").replace(/\d/g, (d) => "abcdefghij"[d]);
  await Promise.all(Array.from({ length: 8 }, (_, i) => keepPages(b, "u", [{ id: id(i), title: "Page " + i, html: "<p>" + i }]))); assert.equal((await matePages(b, "u")).length, 8, "published at once, all kept");
  const post = async (body) => (await artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), PAGE_ENV, b, "u", { side: "mates" })).json();
  const [l1, l2] = await Promise.all([post({ link: id(0) }), post({ link: id(0) })]); assert.ok(l1.link); assert.equal(l1.link, l2.link); assert.equal((await findLink(b, l1.link.split("/").pop())).page.id, id(0));
  await Promise.all([post({ remove: id(1) }), post({ remove: id(2) })]); assert.equal((await matePages(b, "u")).length, 6);
  // As big as Coder's, and as many: more than the hundred there was room for before.
  const big = fakeBucket(), m = aMate(big, "u"), page = (args, i) => call("page", { title: "T", file_path: "a.html", ...args }, i);
  let t = await pageTurn(big, "u", m, [page({}, "p1")], { files: { "a.html": "<p>" + "x".repeat(600 * 1024) } }); assert.match(t.told("p1"), /^Published the page/); assert.equal(ARTIFACT_MAX, 32 * 1024 * 1024);
  const url = t.pages[0].id; t = await pageTurn(big, "u", m, [[page({ url }, "p1"), page({ url }, "p2")]], { files: { "a.html": "<p>hi" } }); assert.deepEqual(t.pages.map((x) => x.version), [2, 3], t.told("p1") + t.told("p2"));
});

test("MT6 the Vault full: a login or a card to save pushes none out, by the form, by a password Mate made or by hand, and it is said", async () => {
  const b = bucketOf(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b };
  const nums = ["4242424242424242", "5555555555554444", "4000056655665556", "4111111111111111", "4012888888881881", "5105105105105100", "2223003122003222", "4000002500003155", "4000000000009995", "4000000000000077", "4000000000000341"];
  await V.importLogins(env, b, "u1", Array.from({ length: V.LOGINS_MAX }, (_, i) => ({ site: "s" + i + ".example", username: "u", password: "p" + i })));
  for (const number of nums.slice(0, V.CARDS_MAX)) assert.ok(await V.saveCard(env, b, "u1", { number, month: 12, year: 2030, cvc: "123" }));
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async () => Response.json({ ok: true, still: false, title: "T", url: "https://shop.example/x" }) }) };
  const go = (path, body) => handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps);
  await go("gloopy"); const key = "coder/u1/" + G + "/meta.json", wait = (pending, waiting) => b.put(key, JSON.stringify({ ...b.read(key), status: "idle", waiting, pending }));
  await wait({ kind: "signin", id: "si1", site: "shop.example" }, "signin");
  let r = await go("projects/" + G + "/signin", { id: "si1", username: "ana", password: "not-a-real-one", save: true }); assert.equal(r.status, 200);
  assert.match(b.read(key).note, /asked to save the login too, but it could not be saved/); let all = await V.readLogins(env, b, "u1"); assert.deepEqual([all.length, !!V.loginFor(all, "s0.example"), !!V.loginFor(all, "shop.example")], [V.LOGINS_MAX, true, false]);
  // One it has already is changed, full or not.
  await wait({ kind: "signin", id: "si2", site: "s0.example" }, "signin"); await go("projects/" + G + "/signin", { id: "si2", username: "u", password: "newer", save: true });
  assert.match(b.read(key).note, /They saved this login/); assert.equal(V.loginFor(await V.readLogins(env, b, "u1"), "s0.example").password, "newer");
  await wait({ kind: "card", id: "pc1", site: "shop.example", total: "€1.00", fields: ["number", "exp", "cvc"] }, "pay");
  r = await go("projects/" + G + "/card", { id: "pc1", number: nums[V.CARDS_MAX], expiry: "12/30", cvc: "123", save: true }); assert.equal(r.status, 200, await r.clone().text());
  assert.match(b.read(key).note, /asked to save the card too, but it could not be saved/); assert.deepEqual((await V.readCards(env, b, "u1")).map((x) => x.number).sort(), nums.slice(0, V.CARDS_MAX).sort());
  const made = await vaultAnswer(env, b, "u1", { save: true, site: "new.example", username: "a", password: "Made-Pass-123456789" }, { perms: cleanPermissions({}) }); assert.equal(made.status, 409); assert.match(made.body.error, /Vault is full/);
});

test("MT7 what is given to a tool: words must be words; typing at, under and over its most; more files downloaded than are kept are named", async () => {
  const t = await turn([say("", [call("monitor", { command: { a: 1 }, description: "x" }, "m1"), call("notify", { message: ["a"] }, "n1"), call("bash", { command: { x: 1 } }, "b1")]), say("ok")]);
  for (const [id, k] of [["m1", "command"], ["n1", "message"], ["b1", "command"]]) assert.equal(t.reply(id), "error: " + k + " must be text"); assert.deepEqual(t.cmds, []);
  for (const n of [TYPE_MAX - 1, TYPE_MAX]) assert.equal(checkAsk({ action: "type", ref: "e1", text: "x".repeat(n) }).text.length, n);
  assert.throws(() => checkAsk({ action: "type", ref: "e1", text: "x".repeat(TYPE_MAX + 1) }), /over 50,000 characters: nothing was typed/);
  const downloads = Array.from({ length: 12 }, (_, i) => ({ name: "f" + i + ".csv", data: "aGk=", size: 2 }));
  const d = await turn([say("", [call("browser", { action: "look" }, "d1")]), say("ok")], { permissions: { t_download: "allow" } }, { browser: { act: async () => ({ text: "Did: Looked\nPage: P\nAddress: https://a.example/\n", shot: "", thumb: "", downloads }), describe: async () => ({}) } });
  assert.match(d.reply("d1"), /Not kept, as at most 10 files are taken from one step: “f10\.csv”, “f11\.csv”/);
});

test("MT8 a site set to Never: a page that lands there by itself is not shown; other sites are", async () => {
  const at = (url) => ({ browser: { act: async () => ({ text: "Did: Went back\nPage: Private things\nAddress: " + url + "\n\n- text: balance 123", shot: "AAAA", thumb: "data:image/jpeg;base64,BBBB" }), describe: async () => ({}) } });
  const sites = [{ host: "bank.example", mode: "deny" }], go = (url) => turn([say("", [call("browser", { action: "back" }, "k1")]), say("ok")], { sites }, at(url));
  for (const u of ["https://bank.example/a", "https://www.bank.example/", "https://bank.example"]) { const t = await go(u); assert.match(t.reply("k1"), /never to use/); assert.doesNotMatch(JSON.stringify(t.out.messages), /balance 123|AAAA/); }
  for (const u of ["https://other.example/?to=bank.example", "about:blank"]) assert.match((await go(u)).reply("k1"), /balance 123/);
});

test("MT9 its real browser: a password or a card is not pressed in key by key either; Back with nothing before says so; a checkout's total can be read; long typing arrives whole; downloads at the same moment", { skip: !hasBrowser() && "no Playwright Chromium on this machine" }, async () => {
  const srv = http.createServer((q, s) => { if (q.url.startsWith("/f")) { s.writeHead(200, { "content-type": "text/csv", "content-disposition": "attachment; filename=\"" + q.url.slice(1) + ".csv\"" }); return s.end("a,b"); }
    s.writeHead(200, { "content-type": "text/html; charset=utf-8" }); s.end("<title>Form</title><p>Pay €72.00</p><input type=password aria-label=Secret><input autocomplete=cc-number aria-label=Card><textarea aria-label=Notes oninput=\"document.title = String(this.value.length)\"></textarea><button onclick=\"for (const n of ['f1','f2','f3']) { const a = document.createElement('a'); a.href = '/' + n; a.download = ''; document.body.append(a); a.click(); }\">Get all</button><iframe srcdoc='<input type=password aria-label=Inner>'></iframe>"); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const base = "http://127.0.0.1:" + srv.address().port, root = mkdtempSync(join(tmpdir(), "mt9-")), dir = join(root, "browser"), hub = makeBrowserHub({ dir });
  try {
    const first = await hub.act({ action: "open", url: base + "/" }), ref = (n, t = first.text) => (new RegExp('"' + n + '"[^\\n]*\\[ref=([a-z0-9]+)\\]').exec(t) || [])[1];
    for (const [n, why] of [["Secret", PASSWORD_REFUSED], ["Inner", PASSWORD_REFUSED], ["Card", CARD_REFUSED]]) {
      await hub.act({ action: "click", ref: ref(n) }); for (const key of ["a", "5", "Shift+A", "Space", "Backspace"]) await assert.rejects(hub.act({ action: "press", key }), (e) => e.message === why, n + " " + key);
      await hub.act({ action: "press", key: "Tab" }); // (moving on is fine)
    }
    await hub.act({ action: "click", ref: ref("Notes") }); await hub.act({ action: "press", key: "h" });
    const long = "é😀 ".repeat(TYPE_MAX / 4); assert.equal(long.length, TYPE_MAX); const typed = await hub.act({ action: "type", ref: ref("Notes"), text: long }); assert.match(typed.text, new RegExp("Page: " + TYPE_MAX + "\\n"));
    // (A checkout's total is read from the page's own words, frames too; nothing else of Coder's browser is open to it.)
    assert.match((await hub.cc("words")).words, /Pay €72\.00/); for (const op of ["console", "network", "text"]) await assert.rejects(hub.cc(op), /not available in this browser/);
    let got = [], last = await hub.act({ action: "click", ref: ref("Get all") }); got.push(...(last.downloads || [])); for (let i = 0; i < 20 && got.length < 3; i++) { last = await hub.act({ action: "look" }); got.push(...(last.downloads || [])); }
    assert.deepEqual(got.map((x) => x.name).sort(), ["f1.csv", "f2.csv", "f3.csv"]);
    let err = null; for (let i = 0; i < 4 && !err; i++) await hub.act({ action: "back" }).catch((e) => { err = e; }); assert.match(String(err && err.message), /there is no page to go back to/);
  } finally { srv.closeAllConnections(); srv.close(); spawnSync("pkill", ["-f", dir]); try { rmSync(root, { recursive: true, force: true }); } catch { /* the browser is still closing: a temp folder */ } }
});

test("MT9b a site that opens 60 tabs by itself: no more than the most stay open, and the browser still answers", { skip: !hasBrowser() && "no Playwright Chromium on this machine" }, async () => {
  const seen = new Map(), srv = http.createServer((q, s) => { const n = /^\/on\/(\d+)/.exec(q.url); if (n) seen.set(n[1], Date.now()); s.setHeader("content-type", "text/html"); const p = /^\/p(\d+)/.exec(q.url);
    s.end(q.url === "/" ? "<h1>Start</h1><script>setTimeout(() => { for (let i = 0; i < 60; i++) open('/p' + i, '_blank'); }, 200)</script>" : p ? "<p>One</p><script>setInterval(() => fetch('/on/" + p[1] + "'), 400)</script>" : "ok"); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const root = mkdtempSync(join(tmpdir(), "mt9b-")), hub = makeBrowserHub({ dir: join(root, "browser") });
  try {
    await hub.act({ action: "open", url: "http://127.0.0.1:" + srv.address().port + "/" }); await new Promise((ok) => setTimeout(ok, 5000)); seen.clear(); await new Promise((ok) => setTimeout(ok, 4000));
    assert.ok(seen.size >= 1 && seen.size <= SITE_TABS_MAX, "open: " + seen.size); assert.ok((await hub.act({ action: "look" })).text);
  } finally { await hub.quit(); srv.closeAllConnections(); srv.close(); try { rmSync(root, { recursive: true, force: true }); } catch { /* the browser is still closing */ } }
});

test("MT10 pictures, videos, the phone and a saved login: each limit exactly, one under and one over, and every choice", async () => {
  const ok = (n, a) => !mediaAsk(n, { prompt: "a fox", ...a }).error, at = (f, most) => assert.deepEqual([most - 1, most, most + 1].map(f), [true, true, false], String(f));
  for (const n of ["create_image", "create_video"]) { at((k) => ok(n, { prompt: "x".repeat(k) }), PROMPT_MAX); for (const shape of SHAPES) assert.ok(ok(n, { shape })); for (const shape of ["9:21", 7]) assert.equal(ok(n, { shape }), false); for (const prompt of ["", "  ", null]) assert.equal(ok(n, { prompt }), false); }
  at((k) => ok("create_image", { pictures: Array(k).fill("sent:1") }), PICS_FOR_IMAGE); at((k) => ok("create_video", { pictures: Array(k).fill("a.png") }), PICS_FOR_VIDEO);
  assert.deepEqual([0, 1, 2, 14, 15, 16].map((seconds) => ok("create_video", { seconds })), [false, true, true, true, true, false]); for (const size of VIDEO_SIZES) assert.ok(ok("create_video", { size }));
  const cal = (to) => !phoneAsk("phone_calendar", { op: "see", from: "2026-01-01", to }).error; assert.deepEqual(["2026-01-01", "2026-03-03", "2026-03-04", "2026-03-05", "2025-12-31"].map(cal), [true, true, true, false, false], "62 days");
  const ring = (alert) => !phoneAsk("phone_calendar", { op: "add", title: "T", start: "2026-01-01T09:00", alert }).error; assert.deepEqual([-1, 0, 40319, 40320, 40321].map(ring), [false, true, true, true, false]);
  const b = bucketOf(), env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b }, save = async (k) => !!(await V.saveLogin(env, b, "u", { site: "a.example", username: "é😀", password: "x".repeat(k) }));
  assert.deepEqual([await save(0), await save(1), await save(V.PASSWORD_MAX), await save(V.PASSWORD_MAX + 1)], [false, true, true, false]); assert.equal((await V.readLogins(env, b, "u")).length, 1, "the same login, kept once");
  // Two saved at the same moment: both there.
  await Promise.all(["b", "c"].map((x) => V.saveLogin(env, b, "u", { site: x + ".example", username: "u", password: "p" }))); assert.equal((await V.readLogins(env, b, "u")).length, 3);
});
