// THE HELPERS VIEW, THE @ LIST, THE MEMORY PAGE AND /output-style OVER REAL FILES (2026-12-22; docs/features/instructions-helpers.md):
// the real page in Chromium, with the code that reads the files on the person's computer behind it. IH_SHOT=<dir> saves
// pictures; IH_PUB: another copy of the page (to see a check fail on the old one).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { agentsView } from "../container/coder-agents.mjs";
import { readAgentFiles } from "../container/coder-ownfiles.mjs";
import { readOutputStyles } from "../container/coder-output-styles.mjs";

const { makeMemory } = createRequire(import.meta.url)("../desktop/memory.js");
let chromium = null;
for (const from of [import.meta.url, "/opt/node-tools/"]) { if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { /* not there */ } }
const skip = { skip: !chromium && "playwright not installed", timeout: 240_000 };
const PUB = process.env.IH_PUB || new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}), resend: async () => ({}), sendReset: async () => ({}), handleUrl: () => {}, needsProof: () => false };";
const CID = "0123456789abcdef0123456789abcdef", ID = "local-ih1";
const put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); };
const utf16 = (s) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, "utf16le")]);
const helper = (n, fm, body = "Do it.") => "---\nname: " + n + "\n" + fm + "\n---\n" + body + "\n";

async function open(browser, { dark = false, W = 1200, H = 900, old = false } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ih-page-"))), home = join(top, "home"), folder = join(top, "calc");
  mkdirSync(home); mkdirSync(folder);
  const s = { top, home, folder, old, down: false, asks: 0, sent: 0 }, mem = makeMemory({ home, isTrusted: (f) => f === folder });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) { /* none */ } });
  await ctx.exposeFunction("__run", async (method, path) => {
    if (s.down) return null;
    if (/helpers=1/.test(path)) { s.asks++; return s.old ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true, ...agentsView(readAgentFiles({ cwd: folder, home })) } }; }
    if (/files=1/.test(path)) return { status: 200, body: { files: ["src/a.js"] } };
    if (/styles=1/.test(path)) return { status: 200, body: { ok: true, current: "Default", styles: readOutputStyles({ folder, home }).map(({ name, description, source }) => ({ name, description, source })) } };
    if (method === "POST" && /^\/turn/.test(path)) s.sent++;
    return { status: 200, body: { running: false, events: [], next: 0 } };
  });
  await ctx.exposeFunction("__mem", async (op, o) => (op === "ins" ? mem.instructions((o && o.folder) || "") : op === "write" ? mem.write(o) : op === "del" ? mem.remove(o) : mem.list(o.folder)));
  await ctx.addInitScript(`window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: ${JSON.stringify(folder)}, label: 'calc', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    memory: (o) => window.__mem('list', o), instructions: (o) => window.__mem('ins', o), memWrite: (o) => window.__mem('write', o), memDelete: (o) => window.__mem('del', o),
    call: async (q) => window.__run(q.method, q.path) } };`);
  const P = { id: ID, name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const at = u.pathname.slice("/api/coder".length);
      if (at === "/projects/" + ID) return j({ project: P, events: [{ type: "user", text: "Calc" }, { type: "agents", list: [{ name: "gone", description: "An old one", from: "repo", file: ".coder/agents/gone.md" }] }, { type: "done", text: "Looked." }], messages: [], queue: [] });
      if (at === "/projects") return j({ projects: [P] });
      if (at === "/github") return j({ connected: false });
      if (at === "/settings") return j({ prefs: {} });
      return j({ ok: true, project: P, rules: { allow: [] }, mode: "default" });
    }
    const file = join(PUB, !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 20_000 });
  await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID);
  await p.waitForFunction(() => /Looked\./.test(document.body.innerText), null, { timeout: 20_000 });
  const say = async (t) => { await p.fill("#cdIn", t); await p.keyboard.press("Escape"); await p.press("#cdIn", "Enter"); };
  return { s, p, say, errors, ...s, done: async () => { await ctx.close(); rmSync(top, { recursive: true, force: true }); } };
}
const shot = async (p, n) => { if (process.env.IH_SHOT) await p.screenshot({ path: join(process.env.IH_SHOT, n) }); };
const text = async (p, sel) => (await p.locator(sel).allInnerTexts()).join("\n").replace(/[ \t]+/g, " ");
const until = async (f, why, ms = 15_000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f(); if (v) return v; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail("waited for: " + why + "; last: " + String(v).slice(0, 300)); };
/** The view's rows by whose they are: { "Yours": ["mine"], "": [Coder's own], … }, each by the name its file gives it. */
const groups = (p) => p.evaluate(() => { const o = {}; for (const x of document.querySelectorAll(".cd-agv .cd-agv-row")) { const k = (x.querySelector("i") || {}).textContent || ""; (o[k] = o[k] || []).push(x.dataset.agvRow || x.querySelector("b").textContent); } return o; });
const HELPERS = (x) => {
  put(join(x.home, ".coder", "agents", "mine.md"), utf16(helper("mine", "description: Checks my writing\ncolor: purple\nmodel: some-model")));
  put(join(x.home, ".coder", "agents", "both.md"), helper("both", "description: The one at home"));
  put(join(x.folder, ".coder", "agents", "both.md"), helper("both", "description: The project's\ntools: Read, Grep"));
  put(join(x.folder, ".coder", "agents", "Explore.md"), helper("Explore", "description: My own Explore"));
  put(join(x.folder, ".coder", "agents", "notes.md"), "Just notes.\n"); put(join(x.folder, ".coder", "agents", "<b>odd</b>.md".replace(/[<>/]/g, "_")), helper("odd", ""));
};

test("IHP1 /agents shows the files as they are: whose each is, what is not used and why; Edit and Delete name the real file; made, changed and deleted ones show at the next opening", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [name, o] of [["light", {}], ["dark", { dark: true }], ["phone", { W: 390, H: 800 }]]) {
      const x = await open(b, o), { p } = x;
      try {
        HELPERS(x);
        await x.say("/agents");
        const g = await until(async () => { const v = await groups(p); return v["Yours"] && v; }, "the person's own group");
        assert.deepEqual(g["Yours"], ["mine"]);
        assert.deepEqual(g["This project"].sort(), ["Explore", "both"].sort());
        assert.ok(!g[""].includes("Explore") && g[""].includes("Plan"));
        assert.equal(g["Not used"].length, 3, JSON.stringify(g));
        assert.doesNotMatch(await text(p, ".cd-agv"), /Tools: |some-model/, "tools, model and file stay out of the first view"); await p.click("[data-panel-more]");
        const all = await text(p, ".cd-agv");
        assert.match(all, /some-model \(not a model Coder has, so the chat's\)/);
        assert.match(all, /It does not start with ---/); assert.match(all, /It has no description\./); assert.match(all, /Another helper is named both too, and \.coder\/agents\/both\.md is the one used\./);
        assert.ok(!all.includes("An old one"), "one deleted since the last message is gone");
        assert.ok(await p.evaluate(() => { const v = document.querySelector(".cd-agv"), r = v.getBoundingClientRect(); return v.scrollWidth <= v.clientWidth + 1 && r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), "nothing runs off the side");
        await p.evaluate(() => { const v = document.querySelector(".cd-agv .cd-btw-in"); v.scrollTop = document.querySelector('.cd-agv [data-agv-row="mine"]').offsetTop - v.offsetTop - 8; });
        await shot(p, "instructions-helpers-agents-" + name + ".png");
        await p.click('[data-agv-edit="mine"]');
        assert.ok((await p.inputValue("#cdIn")).includes('"mine" in ' + join(x.home, ".coder", "agents", "mine.md")), await p.inputValue("#cdIn"));
        put(join(x.folder, ".coder", "agents", "new.md"), helper("newest", "description: Just made")); unlinkSync(join(x.home, ".coder", "agents", "mine.md"));
        await x.say("/agents");
        const g2 = await until(async () => { const v = await groups(p); return (v["This project"] || []).includes("newest") && v; }, "the new one");
        assert.deepEqual(g2["Yours"] || [], []);
        await p.click('[data-agv-del="newest"]');
        assert.ok((await p.inputValue("#cdIn")).includes(", .coder/agents/new.md."));
        assert.equal(x.s.sent, 0, "nothing was sent to the AI"); assert.deepEqual(x.errors, []);
      } finally { await x.done(); }
    }
  } finally { await b.close(); }
});

test("IHP2 with an app that can't read them, or one that doesn't answer, /agents still opens with what the chat's last message said; a new prompt asks whose it is", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, { old: true }), { p } = x;
    try {
      for (const down of [false, true]) {
        x.s.down = down;
        await x.say("/agents"); await p.waitForSelector(".cd-agv"); await p.waitForTimeout(300);
        const g = await groups(p);
        assert.deepEqual(g["This project"], ["gone"]); assert.equal(g[""].length, 6);
        await p.click("[data-agv-close]");
      }
      await x.say("/agents"); await p.click("[data-agv-new]");
      assert.match(await p.inputValue("#cdIn"), /for this project or for all my projects.*~\/\.coder\/agents\//);
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("IHP3 the @ list offers the person's own helpers, each under where it is from, before the chat's first message told of them", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b), { p } = x;
    try {
      HELPERS(x);
      await p.click("#cdIn"); await p.keyboard.type("@mi");
      const t = await until(async () => { const v = await text(p, ".cd-mention-ag"); return /mine/.test(v) && v; }, "mine in the @ list");
      assert.match(t, /mine \(agent\)[\s\S]*Checks my writing/);
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("IHP4 the Memory page: files saved as UTF-16, with Windows line endings, or with a space or an accent in the name are shown and saved right; a picture says it is no text", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, {}), { p } = x;
    try {
      const mine = join(x.home, ".coder", "CODER.md"), rule = join(x.home, ".coder", "rules", "my règle.md");
      put(mine, utf16("Écris court.\r\nTwo.\r\n")); put(rule, "One.\r\nTwo.\r\n"); put(join(x.home, ".coder", "rules", "pic.md"), Buffer.from([0x89, 0x50, 0, 1, 2, 0]));
      await p.evaluate(() => { history.pushState(null, "", "/memory"); dispatchEvent(new PopStateEvent("popstate")); });
      await p.waitForSelector("[data-tab=ins]"); await p.click("[data-tab=ins]");
      await until(async () => /Écris court\./.test(await text(p, "#cdMemText")), "the UTF-16 file's words");
      const pick = (t) => p.evaluate((t) => { const e = [...document.querySelectorAll("[data-mem]")].find((x) => x.dataset.mem === t); if (!e) return [...document.querySelectorAll("[data-mem]")].map((x) => x.dataset.mem).join(); e.click(); return ""; }, t);
      const edit = async (t) => { await p.click("#cdMemEditBtn"); await p.fill("#cdMemEdit", t); await p.click("#cdMemSave"); await p.waitForSelector(".cd-mem-saved"); };
      await edit("Écris court.\nThree.\n");
      assert.equal(readFileSync(mine, "utf8"), "Écris court.\r\nThree.\r\n", "saved as plain text, its line endings kept");
      assert.equal(await pick("rule:my règle.md"), "");
      await until(async () => /One\.\s+Two\./.test(await text(p, "#cdMemText")), "the rule");
      await edit("One.\nThree.\n"); assert.equal(readFileSync(rule, "utf8"), "One.\r\nThree.\r\n");
      assert.equal(await pick("rule:pic.md"), "");
      await until(async () => /It is not a text file, so chats don't load it\./.test(await text(p, "#cdMemText")), "the picture");
      put(join(x.home, ".coder", "rules", "lists.md"), "---\npaths: [\n  'src/**', # code\n  'lib/*.{js,ts}'\n]\n---\nList rule.\n");
      await p.click('[data-tab="mem"], [data-tab]:not([data-tab=ins])'); await p.evaluate(() => { history.pushState(null, "", "/"); dispatchEvent(new PopStateEvent("popstate")); history.pushState(null, "", "/memory"); dispatchEvent(new PopStateEvent("popstate")); });
      await p.waitForSelector("[data-tab=ins]"); await p.click("[data-tab=ins]");
      await until(async () => /src\/\*\*, lib\/\*\.\{js,ts\}/.test(await text(p, '[data-mem="rule:lists.md"]')), "the list rule's paths");
      await p.click("[data-new=rule]"); await p.fill("#cdMemName", "équipe/tests à faire"); await p.fill("#cdMemEdit", "New.\n"); await p.click("#cdMemSave"); await p.waitForSelector(".cd-mem-saved");
      assert.equal(readFileSync(join(x.home, ".coder", "rules", "équipe", "tests-à-faire.md"), "utf8"), "New.\n");
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("IHP5 /output-style lists the person's own styles, one saved as UTF-16 and one of 100 KB among them", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, {}), { p } = x;
    try {
      put(join(x.home, ".coder", "output-styles", "a.md"), utf16("---\r\nname: Pirate\r\ndescription: Talks like one\r\n---\r\nArr.\r\n")); put(join(x.folder, ".coder", "output-styles", "Long.md"), "---\ndescription: A long one\n---\n" + "word ".repeat(20_000));
      await x.say("/output-style");
      const t = await until(async () => { const v = await text(p, ".cd-osv"); return /Pirate/.test(v) && v; }, "the style");
      assert.match(t, /Talks like one/); assert.match(t, /A long one/); assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});
