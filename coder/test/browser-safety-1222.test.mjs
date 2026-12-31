// THE BUILT-IN BROWSER'S SAFETY, EACH FIX TRIED THE WAYS ROUND IT (2026-12-22; docs/tool-by-tool.md section 20: BR1, BR2, BR12 to BR17,
// BR19, BR23, BR29, BR34). The same attacks through the real runner and the real pane are browser-ai-live.mjs's "attack-…" scenarios
// (Linux here, Mac and Windows on the test buttons); these are the parts by themselves, Windows paths among them.
import { test } from "node:test";
import assert from "node:assert/strict";
import nodePath from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, linkSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isKeyPath, vetFile, readVetted } from "../container/coder-keyfiles.mjs";
import * as CH from "../container/coder-chrome.mjs";
import { keyFolderOf } from "../container/coder-toolchoices.mjs";
import { gifRecorder } from "../container/coder-gif.mjs";
import { makePaneHub } from "../container/coder-local.mjs";

const require = createRequire(import.meta.url);
const CARDS = 'input[autocomplete~="cc-number" i], input[name*="cvc" i]';
const SEC = require("../desktop/browser-secrets.js")({ cardFields: CARDS });

test("SF1 a key's name or folder, however the path is written: / and \\, mixed, any case, a dot or space at the end, a stream, a backup copy, a device path", () => {
  for (const p of [".env", ".env.local", ".ENV", "a/b/.Env", "C:\\app\\.env", "C:\\app\\.env.local", "C:/app\\sub/.env", "C:\\app\\\\.env", "C:\\app\\.env.", "C:\\app\\.env ", "C:\\app\\.env::$DATA", "\\\\?\\C:\\app\\.env", "\\\\srv\\share\\.env", ".env~", ".envrc",
    "id_rsa", "C:\\Users\\me\\id_rsa", "id_ed25519.bak", "id_rsa.old", "id_ecdsa_sk", "server.pem", "k\\server.KEY", "server.pem.bak", "x.p12", ".netrc", "_netrc", ".npmrc", ".git-credentials", "credentials.json", "C:\\Users\\me\\.ssh\\config", "C:\\Users\\me\\.SSH\\known_hosts", "C:\\Users\\me\\.ssh.\\x", "/home/me/.ssh/any/thing.txt", "/home/me/.aws/x", "/h/.config/gcloud/a.db", "/h/.config/gh/hosts.yml", "/h/.docker/config.json", "/h/.kube/config"])
    assert.equal(isKeyPath(p), true, p);
  for (const p of ["notes.txt", "C:\\app\\src\\env.js", "environment.md", "id_rsa.pub", "keys.md", "monkey.txt", "gh/readme.md", "docker/config.json", "C:\\app\\ssh\\a.txt", "key", "my.keynote", "C:\\", ""]) assert.equal(isKeyPath(p), false, p);
  assert.equal(keyFolderOf("C:/Users/Me/.SSH/id", "C:\\Users\\me"), "~/.ssh", "send_user_file's own check too: Windows reads any case");
  assert.equal(keyFolderOf("C:/Users/Me/docs/id", "C:\\Users\\me"), "");
});

test("SF2 a file on Windows, by its path and by where it really is: a link, a link to a link, a junction, a short name, a stream", () => {
  const root = "C:\\proj", real = { "C:\\proj": "C:\\proj", "C:\\proj\\a.txt": "C:\\proj\\a.txt", "C:\\proj\\ENV~1": "C:\\proj\\.env", "C:\\proj\\link.txt": "D:\\away\\secret.txt", "C:\\proj\\two.txt": "D:\\away\\secret.txt", "C:\\proj\\pics\\x.txt": "C:\\Users\\me\\.ssh\\x.txt", "C:\\proj\\plain.txt": "C:\\proj\\k\\id_rsa", "C:\\proj\\no.txt": "C:\\proj\\private\\p.txt" };
  const fs = { real: (p) => { const k = Object.keys(real).find((x) => x.toLowerCase() === p.toLowerCase()); if (!k) throw Object.assign(new Error("gone"), { code: "ENOENT" }); return real[k]; }, stat: () => ({ isFile: () => true, nlink: 1n, size: 3n, dev: 1n, ino: 2n }) };
  const vet = (p) => vetFile(p, { root, P: nodePath.win32, fs, readDenied: (f) => /private/.test(f) });
  assert.deepEqual(vet("a.txt"), { name: "a.txt", full: "C:\\proj\\a.txt", size: 3, id: "1:2" });
  assert.equal(vet("C:/PROJ/A.TXT").full, "C:\\proj\\a.txt", "another case and other slashes");
  for (const p of [".env", "sub/.env", "sub\\..\\.env", "sub/..\\.ENV", "C:\\proj\\.env", "ENV~1", ".env::$DATA", ".env."]) assert.match(vet(p).error || "", /credentials/, p);
  assert.match(vet("a.txt:.env").error, /stream/);
  for (const p of ["link.txt", "two.txt", "pics\\x.txt"]) assert.match(vet(p).error || "", /leads outside/, p);
  assert.match(vet("plain.txt").error, /leads to a file whose name or folder is where credentials/);
  assert.match(vet("no.txt").error, /permission rule denies reading the file it leads to/);
  for (const p of ["..\\x.txt", "D:\\x.txt", "\\\\srv\\share\\x.txt", "\\\\?\\C:\\proj\\a.txt", "C:\\project2\\a.txt", "."]) assert.match(vet(p).error || "", /not inside/, p);
});

test("SF3 the same on this computer's own disk; a file put in its place after the check is not sent; eleven files are refused", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sf3-"))), root = join(top, "proj");
  try {
    mkdirSync(join(root, "k"), { recursive: true }); mkdirSync(join(top, "away"));
    writeFileSync(join(top, "away", "s.txt"), "away"); writeFileSync(join(root, "a.txt"), "one"); writeFileSync(join(root, "k", ".env"), "K=1"); writeFileSync(join(root, "h.txt"), "h"); linkSync(join(root, "h.txt"), join(root, "h2.txt"));
    const up = (...p) => CH.checkUploads(p, { root });
    if (process.platform !== "win32") {
      symlinkSync(join(top, "away", "s.txt"), join(root, "l1")); symlinkSync("l1", join(root, "l2")); symlinkSync("l2", join(root, "l3")); symlinkSync(join(root, "k", ".env"), join(root, "ok.txt")); symlinkSync("a.txt", join(root, "same.txt")); symlinkSync("loop", join(root, "loop")); symlinkSync(join(top, "away"), join(root, "dir"));
      for (const p of ["l1", "l2", "l3", "dir/s.txt"]) assert.match(up(p).error || "", /leads outside/, p);
      assert.match(up("ok.txt").error, /credentials/);
      assert.match(up("loop").error, /no file at/);
      assert.equal(readVetted(up("same.txt").files[0]).toString(), "one", "a link inside the folder still works");
      symlinkSync(root, join(top, "rootlink"));
      assert.equal(CH.checkUploads(["a.txt"], { root: join(top, "rootlink") }).files.length, 1, "a folder opened through a link itself");
    }
    assert.match(up("h.txt").error, /hard link/);
    assert.match(up("k").error, /not a file/);
    assert.match(up("a.txt", "k/.env").error, /credentials/);
    assert.match(up(...Array(11).fill("a.txt")).error, /at most 10 files \(these are 11\)/);
    const f = up("a.txt").files[0];
    rmSync(join(root, "a.txt")); writeFileSync(join(root, "b.tmp"), "new"); writeFileSync(join(root, "a.txt"), "two!");
    assert.throws(() => readVetted(f), /changed while it was being uploaded/);
    if (process.platform !== "win32") { const g = up("a.txt").files[0]; rmSync(join(root, "a.txt")); symlinkSync(join(top, "away", "s.txt"), join(root, "a.txt")); assert.throws(() => readVetted(g), /ELOOP|changed/); }
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("SF4 a page's files (artifact): a key is refused by its path and through a linked folder; an ordinary file goes; asked without the check, as before", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sf4-")));
  try {
    mkdirSync(join(top, ".ssh")); writeFileSync(join(top, ".ssh", "notes.txt"), "k"); writeFileSync(join(top, ".env"), "K=1"); writeFileSync(join(top, "a.txt"), "hello"); symlinkSync(join(top, ".ssh"), join(top, "pub"), "junction");
    const send = (path, more = { noKeys: true }) => { const r = spawnSync(process.execPath, [new URL("../container/coder-tools.mjs", import.meta.url).pathname, Buffer.from(JSON.stringify({ tool: "send_file", args: { path, ...more } })).toString("base64")], { cwd: top, encoding: "utf8", env: { ...process.env, CODER_PROJECT: top, CODER_ROOT: top, PWD: top } }); return String(r.stdout) + String(r.stderr); };
    assert.match(send("a.txt"), /"name":"a\.txt"/);
    for (const p of [".env", ".ssh/notes.txt", "pub/notes.txt"]) assert.match(send(p), /is refused: its name or folder is where credentials are kept/, p);
    assert.match(send(".env", {}), /"name":"\.env"/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// A browser whose tab is wherever each answer says it was (`urls`), as the app notes it.
const DENY = (h0) => (h0.replace(/:\d+$/, "") === "blocked.test" ? { verdict: "deny", rule: "Browser(domain:blocked.test)" } : {});
const hubAt = (o = {}) => {
  const seen = [], ans = (extra) => ({ text: "Did: Did it\nPage: SECRET\nAddress: " + (o.now || "http://a.test/") + "\n\n- button \"SECRET Go\" [ref=e1]", shot: "AAAA", title: "SECRET", url: o.now || "http://a.test/", items: [{ type: "log", text: "SECRET", method: "GET", url: "http://x/SECRET", status: 200 }], total: 1, picture: { type: "png", data: "AAAA" }, ...(o.urls ? { urls: o.urls } : {}), ...extra });
  return { seen, act: async (a) => { seen.push(a); return ans(); }, cc: async (op, a) => { seen.push({ op, ...a }); return op === "hidden" ? { hidden: [] } : op === "elInfo" ? o.el || null : ans(); }, evaluate: async () => ({ result: "SECRET", ...(o.urls ? { urls: o.urls } : {}) }), describe: async () => ({ url: o.at || "http://a.test/" }), running: async () => true, stage: async (x) => { seen.push({ op: "stage", ...x }); return { staged: "u1" }; }, ...(o.tabs ? { tabs: async () => o.tabs } : {}) };
};
const run = async (hub, name, args, { answers = [], ...more } = {}) => {
  const out = [], cards = [], events = [];
  const r = await CH.chromeTool(name, Object.defineProperties({ args, id: "c1", deps: { chrome: hub }, emit: (e) => events.push(e), reply: (t) => out.push(t), canAsk: () => true, siteRule: DENY, askOwner: async (c) => { cards.push(c); return answers.shift() || { choice: "no", comment: "no" }; }, answerOutcome: (a) => (a.choice === "stop" ? "stop" : a.choice === "no" ? (a.comment ? "said" : "no") : "go"), pic: () => events.push({ type: "pic" }) }, Object.getOwnPropertyDescriptors(more)));
  return { r, out: out[0] || "", cards, events };
};
const READS = [["navigate", { url: "http://a.test/" }], ["read_page", {}], ["read_page", { filter: "interactive" }], ["find", { query: "Go" }], ["get_page_text", {}], ["read_console_messages", {}], ["read_network_requests", {}], ["javascript_tool", { text: "1" }], ["computer", { action: "screenshot" }], ["computer", { action: "zoom", region: [0, 0, 9, 9] }], ["computer", { action: "scroll", scroll_direction: "down" }], ["computer", { action: "wait", duration: 0 }], ["form_input", { ref: "e1", value: "x" }], ["preview_start", { url: "http://a.test/" }], ["browser_batch", { actions: [{ tool: "read_page", input: {} }] }]];

test("SF5 nothing of a page is given before its site is allowed: every tool that shows one, a denied site, one not asked about yet, a blocked kind, a financial one in Auto, and one only passed through", async () => {
  for (const [name, args] of READS) for (const [to, auto, why] of [["http://blocked.test/x", true, /rule Browser\(domain:blocked\.test\) blocks/], ["http://new.test/", false, /has not allowed in this chat/], ["http://xnxx.com/", true, /adult content/], ["http://chase.com/", true, /financial site/], ["blob:http://blocked.test/1", true, /blocks/], ["http://blocked.test./", true, /blocks/]]) {
    // (The tab was on a.test when the step began; what it read may hold something of another.)
    const x = await run(hubAt({ urls: ["http://a.test/", to] }), name, args, { auto, answers: [{ choice: "yes" }] });
    assert.doesNotMatch(x.out, /SECRET/, name + " " + to);
    assert.match(x.out, why, name + " " + to);
    assert.ok(!x.events.some((e) => e.type === "pic"), name + ": no picture");
    assert.doesNotMatch(JSON.stringify(x.events), /SECRET/, name + ": nor in the chat's rows");
  }
  // Passed through on the way to an allowed one: still held (its words may be in what was read).
  assert.doesNotMatch((await run(hubAt({ urls: ["http://a.test/", "http://blocked.test/", "http://a.test/"] }), "read_page", {}, { auto: true })).out, /SECRET/);
  // An allowed one: given.
  assert.match((await run(hubAt({ urls: ["http://a.test/"] }), "read_page", {}, { auto: true })).out, /SECRET/);
  // An older desktop app doesn't say where it was: the tab is asked, and the page's own address read.
  assert.doesNotMatch((await run(hubAt({ now: "http://blocked.test/" }), "computer", { action: "left_click", coordinate: [1, 1] }, { auto: true })).out, /SECRET/);
});

test("SF6 the tabs' list: a tab on a site not allowed shows neither its title nor its whole address", async () => {
  const tabs = { tabs: [{ id: 1, url: "http://localhost:3000/", title: "Mine" }, { id: 2, url: "http://blocked.test/SECRET", title: "SECRET" }], sel: 1, max: 10 };
  const x = await run(hubAt({ tabs }), "tabs_context_mcp", {}, { auto: true });
  assert.match(x.out, /Mine/);
  assert.doesNotMatch(x.out, /SECRET/);
  assert.match(x.out, /http:\/\/blocked\.test\//);
});

test("SF6b frames of sites that may not be used: no click, typing, key or file goes into one, and nothing in it is named; an open one is", async () => {
  const el = (o) => ({ tag: "button", type: "", role: "", name: "Delete account SECRET", href: "", form: "", ...o });
  const steps = [["computer", { action: "left_click", coordinate: [5, 5] }], ["computer", { action: "right_click", coordinate: [5, 5] }], ["computer", { action: "hover", coordinate: [5, 5] }], ["computer", { action: "left_click_drag", start_coordinate: [1, 1], coordinate: [5, 5] }], ["computer", { action: "type", text: "x" }], ["computer", { action: "key", text: "Enter" }], ["form_input", { ref: "e1", value: "x" }]];
  for (const [name, args] of steps) for (const [where, why] of [[{ site: "blocked.test" }, /blocks that site/], [{ site: "blocked.test:8080" }, /blocks that site/], [{ sites: ["a.test", "blocked.test"] }, /blocks that site/], [{ site: "xnxx.com" }, /adult content/]]) {
    const hub = hubAt({ el: el(where), urls: ["http://a.test/"] }), x = await run(hub, name, args, { auto: true });
    assert.match(x.out, why, JSON.stringify([args, where])); assert.doesNotMatch(x.out, /SECRET/); assert.equal(x.cards.length, 0);
    assert.ok(!hub.seen.some((s) => /^(?:click|type|press|hover|mouse|move|drag|typeHere|formInput)$/.test(s.op || s.action)), "nothing done: " + JSON.stringify(hub.seen));
  }
  // (Manual: a site nobody was asked about yet is not used through a frame either; the way to ask is said.)
  const m = await run(hubAt({ el: el({ site: "new.test" }), at: "http://localhost/", urls: ["http://localhost/"] }), "computer", { action: "left_click", coordinate: [5, 5] });
  assert.match(m.out, /new\.test, and that site is not allowed yet \(request_access/);
  const ok = hubAt({ el: el({ name: "Next", site: "b.test" }), urls: ["http://a.test/"] });
  assert.doesNotMatch((await run(ok, "computer", { action: "left_click", coordinate: [5, 5] }, { auto: true })).out, /^error/);
  assert.ok(ok.seen.some((s) => s.op === "mouse"));
  // Tab may walk into a frame: looked at again before the next key.
  const tab = hubAt({ urls: ["http://a.test/"] }); let n = 0; const cc = tab.cc;
  tab.cc = async (op, a) => (op === "elInfo" ? (n++ ? el({ site: "blocked.test" }) : null) : cc(op, a));
  assert.match((await run(tab, "computer", { action: "key", text: "Tab q" }, { auto: true })).out, /blocks that site/);
  assert.deepEqual(tab.seen.filter((s) => s.action === "press").map((s) => s.key), ["Tab"]);
});

test("SF6c an upload into another site's frame names that site and asks, on a local page too; a denied page's file is neither named nor kept; pictures cover blocked frames, or are not given", async () => {
  const hub = hubAt({ at: "http://localhost/", urls: ["http://localhost/"], el: { tag: "div", name: "", site: "b.test" } });
  await run(hub, "request_access", { url: "http://b.test/" }, { answers: [{ choice: "always" }] });
  const shot = await run(hub, "computer", { action: "screenshot" }, {}), id = /ss_\d+/.exec(shot.out)[0];
  const up = await run(hub, "upload_image", { imageId: id, coordinate: [5, 5] }, {});
  assert.equal(up.cards.length, 1); assert.equal(up.cards[0].site, "b.test"); assert.match(up.cards[0].what, /to b\.test$/);
  assert.ok(!hub.seen.some((s) => s.op === "stage"));
  const d = hubAt({ urls: ["http://a.test/", "http://blocked.test/"] }), act = d.act;
  d.act = async (a) => ({ ...await act(a), downloads: [{ id: "d1", file: "SECRET.zip", url: "http://cdn.test/f", size: 5 }] });
  const x = await run(d, "read_page", {}, { auto: true });
  assert.doesNotMatch(x.out, /SECRET/); assert.match(x.out, /also offered a file\. It was not downloaded/); assert.equal(x.cards.length, 0);
  assert.ok(d.seen.some((s) => s.op === "downloadNo" && s.id === "d1"));
  for (const late of [false, true]) {
    const h = hubAt({ urls: ["http://a.test/"] }), cc = h.cc, a0 = h.act; let given = 0;
    h.cc = async (op, a) => (op === "frameSites" ? { sites: ["http://blocked.test/", "http://b.test/"] } : { ...await cc(op, a), ...(late ? { pics: ["http://blocked.test/"] } : {}) });
    h.act = async (a) => ({ ...await a0(a), pics: late ? ["http://b.test/", "http://blocked.test/"] : ["http://b.test/"] });
    for (const args of [{ action: "screenshot" }, { action: "zoom", region: [0, 0, 9, 9] }]) {
      const r = await run(h, "computer", args, { auto: true });
      given += r.events.filter((e) => e.type === "pic").length;
      if (late) assert.match(r.out, /^error: a frame of a blocked site came into the page/);
    }
    assert.equal(given, late ? 0 : 2);
    assert.deepEqual(h.seen.filter((s) => s.action === "screenshot" || s.op === "zoom").map((s) => s.cover), [["http://blocked.test/"], ["http://blocked.test/"]]);
  }
  // A recording's frames the same way.
  const asked = [], g = makePaneHub(async (_k, a) => { asked.push(a); return a.op === "frameSites" ? { sites: ["http://blocked.test/"] } : { png: "AAAA", urls: [], pics: [] }; }, { gifTick: 0 });
  g.holdFrames(() => false, (s) => (s || []).filter((u) => /blocked/.test(u)));
  await g.cc("gifStart", {}, 0).catch(() => {});
  assert.deepEqual(asked.find((a) => a.op === "gifShot").cover, ["http://blocked.test/"]);
});

test("SF7 a recording takes no frame of a page that may not be used", async () => {
  const ask = async () => ({ png: "AAAA", urls: ["http://blocked.test/"] });
  const hub = makePaneHub(ask, { gifTick: 0 });
  const kept = [];
  hub.holdFrames((urls) => { kept.push(urls); return true; });
  const r = await hub.cc("gifStart", {}, 0).catch((e) => ({ error: String(e.message) }));
  assert.ok(kept.length >= 1, "asked before the frame is kept");
  assert.ok(!r.frames, JSON.stringify(r));
  assert.equal(typeof gifRecorder, "function");
});

test("SF8 a batch: each step goes to stepCheck with its own name and input before it runs; refused, stopped or a No ends it there; a changed input is checked again", async () => {
  const hub = hubAt({ urls: ["http://localhost/"], at: "http://localhost/" });
  const asked = [];
  const check = async (n, a) => { asked.push([n, a]); return n === "javascript_tool" ? { refuse: "Permission to use it has been denied." } : n === "find" ? { args: { query: "Go", banana: 1 } } : n === "get_page_text" ? { stop: true } : { asked: true, done: async (t) => t + "\nHOOKED" }; };
  let x = await run(hub, "browser_batch", { actions: [{ tool: "read_page", input: {} }, { name: "javascript_tool", args: { text: "42" } }, { tool: "read_page", input: {} }] }, { auto: true, stepCheck: check });
  assert.deepEqual(asked, [["read_page", {}], ["javascript_tool", { text: "42" }]]);
  assert.match(x.out, /step 2 \(javascript_tool\) was not done: Permission to use it has been denied\.\n\nDone before it:\n\[1\] read_page:[\s\S]*HOOKED/);
  x = await run(hub, "browser_batch", { actions: [{ tool: "find", input: { query: "x" } }] }, { auto: true, stepCheck: check });
  assert.match(x.out, /unexpected parameter `banana`/i, "a hook's new input is held to the same rules");
  x = await run(hub, "browser_batch", { actions: [{ tool: "get_page_text", input: {} }] }, { auto: true, stepCheck: check });
  assert.equal(x.r, "stop");
  for (const n of ["browser_batch", "mcp__claude-in-chrome__javascript_tool", "file_upload", "BROWSER_BATCH", "constructor"]) assert.match((await run(hub, "browser_batch", { actions: [{ tool: n, input: { actions: [{ tool: "javascript_tool", input: { text: "42" } }] } }] }, { auto: true, stepCheck: check })).out, /tool is one of/, n);
});

test("SF9 uploads: none in Plan, however they come; in Manual a card that names the file and the site; the page must still be there when it is answered; none in Auto, on a local page or where a rule allows the tool", async () => {
  const root = mkdtempSync(join(tmpdir(), "sf9-"));
  try {
    writeFileSync(join(root, "a.txt"), "abc");
    const up = ["file_upload", { paths: ["a.txt"], ref: "e1" }];
    for (const [n, a] of [up, ["upload_image", { imageId: "ss_1", ref: "e1" }], ["gif_creator", { action: "export", coordinate: [1, 1] }], ["browser_batch", { actions: [{ tool: "read_page", input: {} }, { tool: "upload_image", input: { imageId: "ss_1", ref: "e1" } }] }], ["browser_batch", { actions: [{ name: "gif_creator", args: { action: "export", coordinate: [1, 1] } }] }]]) {
      const hub = hubAt(), x = await run(hub, n, a, { plan: true, root, answers: [{ choice: "yes" }, { choice: "yes" }] });
      assert.match(x.out, /Uploads don't run in plan mode/, n);
      assert.equal(x.cards.length, 0, n); assert.equal(hub.seen.length, 0, n);
    }
    const allowed = { siteRule: () => ({ verdict: "allow", rule: "Browser(domain:a.test)" }), root };
    let hub = hubAt({ urls: ["http://a.test/"] }), x = await run(hub, ...up, { ...allowed, answers: [{ choice: "yes" }] });
    assert.deepEqual([x.cards.length, x.cards[0].tool, x.cards[0].risk, x.cards[0].site], [1, "browser_risk", "upload", "a.test"]);
    assert.match(x.cards[0].what, /^Upload a\.txt \(3 bytes\) to a\.test$/);
    assert.equal(hub.seen.find((s) => s.action === "upload").at, "a.test", "the app puts it there only while the page is on that site");
    hub = hubAt(); x = await run(hub, ...up, allowed);
    assert.ok(!hub.seen.some((s) => s.op === "stage" || s.action === "upload"), "a No: nothing left the folder");
    for (const [more, name] of [[{ auto: true }, "Auto"], [{ uploadFree: () => true }, "an allow rule"], [{ asked: true }, "a rule asked already"]]) assert.equal((await run(hubAt({ urls: ["http://a.test/"] }), ...up, { ...allowed, ...more })).cards.length, 0, name);
    assert.equal((await run(hubAt({ at: "http://localhost:3000/", urls: ["http://localhost:3000/"] }), ...up, { ...allowed, siteRule: () => ({}) })).cards.length, 0, "a local page");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("SF10 a plan never opens what its sites could not: a blocked or denied one refuses it, in Auto too; a financial one, and one a rule asks about, ask", async () => {
  const plan = (domains, more) => run(hubAt(), "update_plan", { domains, approach: ["look"] }, more);
  for (const auto of [true, false]) {
    let x = await plan(["ok.test", "xnxx.com"], { auto }); assert.match(x.out, /^error: .*adult/); assert.equal(x.cards.length, 0);
    x = await plan(["ok.test", "blocked.test."], { auto }); assert.match(x.out, /rules block blocked\.test/);
  }
  let x = await plan(["ok.test", "chase.com"], { auto: true, answers: [{ choice: "always" }] });
  assert.equal(x.cards.length, 1); assert.equal(x.cards[0].financial, true); assert.match(x.cards[0].why, /chase\.com looks like a financial site/);
  x = await plan(["www.chase.com", "CHASE.com"], { auto: true }); assert.equal(x.cards.length, 1); assert.match(x.out, /owner said no/);
  x = await plan(["ask.test"], { auto: true, siteRule: () => ({ verdict: "ask", rule: "Browser(domain:ask.test)" }) }); assert.equal(x.cards.length, 1);
  x = await plan(["new.test"], { auto: true, browserDefault: true }); assert.equal(x.cards.length, 0, "\"Use the browser by default\" adds no card in Auto");
  x = await plan(["ok.test"], { auto: true }); assert.equal(x.cards.length, 0); assert.match(x.out, /approved \(Auto mode\)/);
});

test("SF11 a password box in a browser that has no question for it (an older app) is refused at every way of typing, with no card first; a card's number typed as keys too", async () => {
  const local = { at: "http://localhost/", urls: ["http://localhost/"] };
  for (const el of [{ type: "password", tag: "input", name: "x" }, { password: true, tag: "input", name: "x" }]) for (const [n, a] of [["computer", { action: "type", text: "a" }], ["computer", { action: "type", ref: "e1", text: "a" }], ["computer", { action: "key", text: "a" }], ["computer", { action: "key", text: "Tab shift+h" }], ["computer", { action: "key", text: "Space" }], ["form_input", { ref: "e1", value: "a" }]]) {
    const hub = hubAt({ ...local, el }), x = await run(hub, n, a, { answers: [{ choice: "yes" }] });
    assert.match(x.out, /that is a password field, and this browser can't ask/, JSON.stringify(a)); assert.equal(x.cards.length, 0);
    assert.ok(!hub.seen.some((s) => ["type", "press"].includes(s.action) || ["typeHere", "formInput"].includes(s.op)));
  }
  assert.match((await run(hubAt({ ...local, el: { tag: "input", autocomplete: "cc-number", name: "n" } }), "computer", { action: "key", text: "4 1 1 1" })).out, /credit card/);
  assert.match((await run(hubAt({ ...local, el: { type: "password" } }), "computer", { action: "key", text: "Tab" })).out, /Did it/, "moving on is no typing");
});

test("SF12 what a password box held is taken out of any text, in the shapes a script gives it; a short code only when it is the whole text", () => {
  const t = {}, s = "hunter2secret", B = "••••••", red = (x) => SEC.redact(t, x, B);
  SEC.remember(t, { secretValues: [s, "123", "p&ss<w>rd \"q\""] });
  for (const x of [s, s.toUpperCase(), [...s].reverse().join(""), Buffer.from(s).toString("base64"), Buffer.from("x" + s + "y").toString("base64"), Buffer.from("ab" + s + "zz").toString("base64"), Buffer.from(s).toString("hex"), JSON.stringify([...s]), [...s].join(" "), [...s].join("-"), [...s].map((c) => c.charCodeAt(0)).join(","), "0x" + [...Buffer.from(s)].map((b) => b.toString(16)).join(", 0x"), "a " + s + " b"]) {
    const y = red(x);
    assert.match(y, /••••••/, x); assert.doesNotMatch(y, /hunter|retnuh|dW50ZXI|68756e/i, x);
  }
  assert.equal(red("123"), B); assert.equal(red('"123"'), B); assert.equal(red("room 123 b"), "room 123 b");
  assert.doesNotMatch(red("p&amp;ss&lt;w&gt;rd &quot;q&quot;"), /ss&lt;w/);
  assert.deepEqual(SEC.clean(t, { text: s, shot: s, n: 4, items: [{ url: "http://x/?p=" + s }], staged: "u1" }, B), { text: B, shot: s, n: 4, items: [{ url: "http://x/?p=" + B }], staged: "u1" });
  assert.equal(SEC.redact({}, s, B), s);
});

test("SF13 card forms in another site's frame: covered where the frame says; a frame that doesn't answer, or can't be told apart, is covered whole", () => {
  const { farBoxes } = require("../desktop/browser-pane.js");
  const far = [{ path: "0", x: 100, y: 200, w: 300, h: 100, kx: 1, ky: 1, bx: 2, by: 2 }], box = { x: 10, y: 10, w: 50, h: 20 };
  assert.deepEqual(farBoxes(far, [{ path: [0], mask: { boxes: [box], far: [] } }]), [{ x: 112, y: 212, w: 50, h: 20 }]);
  assert.deepEqual(farBoxes(far, [{ path: [0], mask: { boxes: [], far: [] } }]), [], "an advert's frame with nothing secret: not covered");
  const whole = [{ x: 100, y: 200, w: 300, h: 100 }];
  assert.deepEqual(farBoxes(far, [null]), whole); assert.deepEqual(farBoxes(far, []), whole);
  assert.deepEqual(farBoxes(far, [{ path: [0], mask: { boxes: [{ x: 290, y: 90, w: 500, h: 500 }], far: [] } }]), [{ x: 392, y: 292, w: 8, h: 8 }], "never past the frame's edge");
  assert.deepEqual(farBoxes(far, [{ path: [0], mask: { boxes: [], far: [{ path: "1", x: 5, y: 5, w: 100, h: 50, kx: 1, ky: 1, bx: 0, by: 0 }] } }, { path: [0, 1], mask: { boxes: [box], far: [] } }]), [{ x: 117, y: 217, w: 50, h: 20 }], "a frame in that frame");
  const loose = [{ ...far[0], path: "-1" }, { ...far[0], path: "-1", y: 400 }];
  assert.equal(farBoxes(loose, [{ path: [-1], mask: { boxes: [box], far: [] } }, { path: [-1], mask: { boxes: [], far: [] } }]).length, 2, "inside shadow DOM: which one can't be told, so both");
  assert.equal(farBoxes(loose, [{ path: [-1], mask: { boxes: [], far: [] } }, { path: [-1], mask: { boxes: [], far: [] } }]).length, 0);
});

test("SF14 wrong inputs are refused in words, never cut or ignored; a number written as text is taken; the old spare names still work", () => {
  const bad = (n, a, re) => assert.match((CH.checkBrowserInput(n, a).error || "(taken)"), re, n + " " + JSON.stringify(a));
  bad("navigate", { url: "x", banana: 1 }, /unexpected parameter `banana`/i); bad("navigate", { url: 42 }, /url/); bad("tabs_create_mcp", { url: "x" }, /`url`.*takes none/);
  bad("read_page", { filter: "banana" }, /filter is one of interactive, all/); bad("read_page", { depth: 0 }, /depth is 1 to 50/); bad("read_page", { depth: 51 }, /1 to 50/);
  bad("read_console_messages", { limit: 0 }, /limit is 1 to 500/); bad("read_console_messages", { limit: 501 }, /1 to 500/); bad("get_page_text", { tabId: 1.5 }, /tabId is a whole number/);
  bad("computer", { action: "scroll", scroll_direction: "sideways" }, /scroll_direction is one of/); bad("computer", { action: "left_click", coordinate: ["a", 2] }, /give coordinate: \[x, y\], in numbers/); bad("computer", { action: "left_click", coordinate: [1] }, /give coordinate: \[x, y\], in numbers/); bad("computer", { action: "wait", duration: 31 }, /0 to 30 seconds/);
  bad("request_access", { url: "x", scope: "forever" }, /scope is one of once, site/); bad("update_plan", { domains: Array(21).fill("a.test"), approach: ["x"] }, /domains takes 1 to 20 \(this has 21\)/); bad("javascript_tool", { action: "banana", text: "1" }, /action is one of javascript_exec/); bad("gif_creator", { action: "export", options: { quality: 99 } }, /quality/);
  assert.deepEqual(CH.checkBrowserInput("get_page_text", { tabId: "1" }).args, { tabId: 1 });
  assert.deepEqual(CH.checkBrowserInput("computer", { action: "key", key: "Enter" }).args, { action: "key", text: "Enter" });
  assert.deepEqual(CH.checkBrowserInput("javascript_tool", { code: "1" }).args, { text: "1" });
  assert.deepEqual(CH.checkBrowserInput("get_page_text", { tabId: 7 }).args, { tabId: 7 }, "a tab's own range is the browser's to say");
  // (Not find: with nothing to find it searched for "undefined", so that is said here. TI3, 2026-12-22.)
  for (const t of CH.CHROME_TOOLS.filter((x) => x.function.name !== "find")) assert.ok(CH.checkBrowserInput(t.function.name, {}).args, t.function.name + ": what is missing is said by the tool");
});

test("SF15 sign-in values in addresses and the console are hidden; the rest of the address stays; words are looked for in what is shown", async () => {
  const H = CH.hideTokens;
  assert.equal(H("http://x/api/items?token=SECRET&q=1"), "http://x/api/items?token=REDACTED&q=1");
  for (const u of ["http://x/?access_token=SECRETV", "http://x/#id_token=SECRETV&a=1", "http://x/?api-key=SECRETV", "http://x/?X-Amz-Signature=SECRETV", "http://x/cb?code=SECRETV", "http://me:SECRETV@x/", "Bearer SECRETVALUE", "http://x/a?b=1&client_secret=SECRETV", "http://x/?password=SECRETV", "eyJhbGciOiJI.eyJzdWIiOiIx.SECRETV", "ghp_SECRETVSECRETVSECRETVSECRETV"]) assert.doesNotMatch(H(u), /SECRETV/, u);
  assert.equal(H("http://x/items?page=2&sort=name&keyboard=1"), "http://x/items?page=2&sort=name&keyboard=1");
  const hub = hubAt({ at: "http://localhost/", urls: ["http://localhost/"] });
  hub.cc = async () => ({ items: [{ method: "GET", url: "http://localhost/items?token=SECRETV", status: 200, type: "xhr", ms: 5 }, { method: "GET", url: "http://localhost/b", status: null, type: "xhr" }], total: 2, urls: ["http://localhost/"] });
  assert.match((await run(hub, "read_network_requests", { urlPattern: "items?token" })).out, /GET 200 http:\/\/localhost\/items\?token=REDACTED \(xhr, 5 ms\)/);
  assert.match((await run(hub, "read_network_requests", { urlPattern: "SECRETV" })).out, /No network requests match/, "the real value can't be guessed at");
  assert.match((await run(hub, "read_network_requests", {})).out, /GET pending http:\/\/localhost\/b/);
});

// ── The upload's card, on the real page ──
let chromium = null; try { chromium = require("playwright").chromium; } catch { chromium = null; }
test("SF16 page: the upload's card names the site and each file, with Allow and Decline", { skip: !chromium && "playwright not installed" }, async () => {
  const src = readFileSync(new URL("./browserask-1211.test.mjs", import.meta.url), "utf8");
  // (The page's own test site, with this card in the place of its site card.)
  const kit = src.slice(src.indexOf("const PUB ="), src.indexOf("const sendText")).replace(/tool: 'browser_site', site: 'example\.com', url: 'https:\/\/example\.com\/', what: 'Coder wants to use example\.com', why: 'x', keep: true/, "tool: 'browser_risk', risk: 'upload', site: 'example.com', files: ['report.pdf (48 KB)', 'photo.png (1.2 MB)'], what: 'Upload report.pdf (48 KB), photo.png (1.2 MB) to example.com', why: 'x'").replace("new URL(\"../public/\", import.meta.url).pathname", JSON.stringify(new URL("../public/", import.meta.url).pathname));
  const { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } = await import("../container/coder-toolchoices.mjs");
  const site = new Function("readFileSync", "existsSync", "join", "SHOWN_TOOL_ROWS", "SHOWN_TOOL_GROUPS", kit + "; return site;")(readFileSync, existsSync, join, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS);
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await p.fill("#cdIn", "Send my report to example.com"); await p.press("#cdIn", "Enter");
    await p.waitForSelector('[data-perm-choice="yes"]', { timeout: 15000 });
    const words = (await p.locator("body").innerText()).replace(/\s+/g, " ");
    assert.match(words, /Upload these files\? To example\.com/); assert.match(words, /report\.pdf, 48 KB/); assert.match(words, /photo\.png, 1\.2 MB/); assert.match(words, /Decline Allow Add a note instead/); assert.doesNotMatch(words, /this site in this chat/);
    if (process.env.BR_SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: join(process.env.BR_SHOT, "browser-1222-upload-card.png") }); }
    await p.locator('[data-perm-choice="yes"]').click();
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "yes");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
