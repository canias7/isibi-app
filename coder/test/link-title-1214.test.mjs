// A WRITE THROUGH A LINK THAT LANDS OUTSIDE: THE CARD'S QUESTION SAYS OUTSIDE (owner-approved 2026-12-14). The write and
// edit ask said "Make this file in this chat's folder?" over a reason saying the file "resolves through a symlink to …,
// which is outside the allowed working directories". Now the agent sends where it lands (`out`, `lands`) and the page asks
// "Make this file outside this chat's folder (~/Desktop/notes.txt)?", the home folder as ~. A link that lands inside keeps
// today's question. Claude Code treats a symlink as the file it points to, so the card names the real place.
//  LT1: the real local runner with a scripted model and real links (no AI call). LT2: the path shortening.
//  LT3: the page, in a real browser. LINKTITLE_SHOT=<file.png> saves the outside card, light theme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import { createRequire } from "node:module";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import * as RUN from "../container/coder-local.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const SRC = readFileSync(join(PUB, "coder.js"), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("LT1 a write and an edit through a link that lands outside send out and lands; outside by its own path too; reads do not", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lt1214-")));
  const home = join(top, "home"), proj = join(top, "proj"), outside = join(top, "outside");
  for (const d of [join(home, ".coder"), join(proj, "sub"), join(outside, "dir")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(outside, "dir", "f.txt"), "outfile\n");
  symlinkSync(join(outside, "dir"), join(proj, "linkdir-out"));
  symlinkSync("sub", join(proj, "linkdir-in"));
  const box = { queue: [] };
  const send = async (req) => (!(req.tools || []).length ? say("ok") : box.queue.shift() || say("Done."));
  const r = await RUN.makeLocalRunner({ folder: proj, extra: [], send, home, login: {}, env: { PATH: process.env.PATH, HOME: home } });
  let n = 0;
  const step = async (calls) => {
    const project = "local-lt" + (++n);
    box.queue = [...calls.map(([name, args], i) => callTool(name, args, "c" + (i + 1))), say("Done.")];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode: "default", rules: { allow: [], toolsPage: { ...startingChoices(), write: "allow", edit: "allow", "folder:outsideRead": "allow" } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const seen = [];
    for (let k = 0; k < 1600 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !seen.includes(pid)) { seen.push(pid); await r.call("POST", "/answer", { project, choice: "no", pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    return (st.events || []).filter((e) => e.type === "permission");
  };
  try {
    const w = await step([["write", { path: "linkdir-out/new.txt", content: "NEW\n" }]]);
    assert.equal(w.length, 1);
    assert.equal(w[0].out, true);
    assert.equal(w[0].lands, join(outside, "dir", "new.txt"), "the place the write really lands");
    assert.equal(w[0].path, join(proj, "linkdir-out", "new.txt"), "the path as typed stays the card's path");
    const e = await step([["read", { path: "linkdir-out/f.txt" }], ["edit", { path: "linkdir-out/f.txt", old_string: "outfile", new_string: "X" }]]);
    assert.equal(e.length, 1, "the read shows no card with the switch off: " + JSON.stringify(e));
    assert.equal(e[0].tool, "edit");
    assert.equal(e[0].lands, join(outside, "dir", "f.txt"));
    // (Outside by its own path: the same question, naming that path.)
    const o = await step([["write", { path: join(outside, "plain.txt"), content: "NEW\n" }]]);
    assert.equal(o.length, 1);
    assert.equal(o[0].out, true);
    assert.equal(o[0].lands, join(outside, "plain.txt"));
    // (A link that lands inside: no outside card at all, the write goes ahead on Always allow.)
    assert.deepEqual(await step([["write", { path: "linkdir-in/in.txt", content: "IN\n" }]]), []);
    assert.equal(readFileSync(join(proj, "sub", "in.txt"), "utf8"), "IN\n");
  } finally { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); }
});

test("LT2 the path on the card: the home folder as ~ on Mac, Linux and Windows; anything else as it is", () => {
  const m = /function permHome\(f\) \{[^\n]*\}/.exec(SRC);
  assert.ok(m, "permHome is in coder.js");
  const permHome = new Function(m[0] + "; return permHome;")();
  assert.equal(permHome("/Users/ana/Desktop/notes.txt"), "~/Desktop/notes.txt");
  assert.equal(permHome("/home/ana/notes.txt"), "~/notes.txt");
  assert.equal(permHome("C:\\Users\\ana\\Desktop\\notes.txt"), "~\\Desktop\\notes.txt");
  assert.equal(permHome("/Users/ana"), "~");
  assert.equal(permHome("/tmp/x/notes.txt"), "/tmp/x/notes.txt");
  assert.equal(permHome("/Users"), "/Users");
});

async function openPage(browser, card) {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = () => ({ id: "c1", title: "Notes", repo: "isibi/app", base: "main", branch: "fix/notes", status: "running", mode: "default", turn: 1, at });
  const api = (method, p) => {
    if (p === "/api/coder/projects/c1/state") return [200, { running: true, events: [], next: 1, project: { ...project(), now: Date.now() } }];
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Save my notes.", at }, { ...card, at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.cd-pl.is-live[data-perm="' + card.pid + '"]', { timeout: 15000 });
  return { page, errors, ctx };
}

test("LT3 the page: outside says outside and names the landing place; inside asks the reference app's one question", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  const typed = "/Users/ana/work/notes/desk/notes.txt", lands = "/Users/ana/Desktop/notes.txt";
  const why = typed + " resolves through a symlink to " + lands + ", which is outside the allowed working directories";
  const cases = [
    [{ type: "permission", pid: "pw1", tool: "write", path: typed, why, out: true, lands }, "Do you want to create notes.txt outside this chat's folder (~/Desktop/notes.txt)?"],
    [{ type: "permission", pid: "pe1", tool: "edit", path: typed, why, out: true, lands }, "Do you want to make this edit to notes.txt outside this chat's folder (~/Desktop/notes.txt)?"],
    [{ type: "permission", pid: "pn1", tool: "notebook_edit", path: typed, why, out: true, lands: "C:\\Users\\ana\\Desktop\\a.ipynb" }, "Do you want to make this edit to notes.txt outside this chat's folder (~\\Desktop\\a.ipynb)?"],
    [{ type: "permission", pid: "pw2", tool: "write", path: typed, why, out: true, lands: "/opt/shared/notes.txt" }, "Do you want to create notes.txt outside this chat's folder (/opt/shared/notes.txt)?"],
    [{ type: "permission", pid: "pw3", tool: "write", path: typed, why: typed + " is a link that can't be followed", out: true }, "Do you want to create notes.txt outside this chat's folder?"],
    [{ type: "permission", pid: "pi1", tool: "write", path: "notes.txt", why: "Do you want to create notes.txt?" }, "Do you want to create notes.txt?"],
    [{ type: "permission", pid: "pi2", tool: "edit", path: "notes.txt", why: "Do you want to make this edit to notes.txt?", change: { kind: "update", lines: ["@@ -1 +1 @@", "-a", "+b"] } }, "Do you want to make this edit to notes.txt?"],
  ];
  try {
    for (const [card, q] of cases) {
      const { page, errors, ctx } = await openPage(browser, card);
      const l = page.locator('.cd-pl.is-live[data-perm="' + card.pid + '"]');
      assert.equal(await l.locator(".cd-pl-q").innerText(), q, card.pid);
      // (One question on the card, 2026-12-15 permfix-1215: the runner's same question is not repeated under it.)
      assert.equal((await l.innerText()).split("Do you want").length - 1, 1, card.pid);
      if (card.pid === "pw1") {
        assert.match(await l.locator(".cd-pl-t").innerText(), /^Create notes\.txt/);
        assert.match(await l.innerText(), /resolves through a symlink to \/Users\/ana\/Desktop\/notes\.txt/);
        if (process.env.LINKTITLE_SHOT) await page.screenshot({ path: process.env.LINKTITLE_SHOT });
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});
