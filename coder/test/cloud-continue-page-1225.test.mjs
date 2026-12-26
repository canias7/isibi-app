// CONTINUE IN CLOUD ON THE REAL PAGE (2026-12-25): the desktop app's page with the app's real chat store and packer behind it, the Worker's
// routes, the host and a machine.   CONT_SHOTS=<folder> node --test test/cloud-continue-page-1225.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, openPage, world } from "./fixtures/cloud-page.mjs";
import * as keys from "../container/coder-keyfiles.mjs";
import * as scan from "../container/coder-secretscan.mjs";
import { localChatMeta } from "../src/coder-local.mjs";
const require = createRequire(import.meta.url), { makeChatStore } = require("../desktop/chat-store.js"), { makeHandoff } = require("../desktop/cloud-handoff.js");

const SHOTS = process.env.CONT_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (o, n) => (SHOTS ? o.p.screenshot({ path: SHOTS + "/" + n + ".png" }) : null);
let B = null; test.after(async () => { if (B) await B.close(); });
const PC = "0123456789abcdef0123456789abcdef", ID = "local-shop0001";

async function app(t, { dark = false } = {}) {
  B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] });
  const R = await world(); t.after(() => R.stop()); const top = mkdtempSync(path.join(tmpdir(), "cp-")); t.after(() => rmSync(top, { recursive: true, force: true }));
  const dir = path.join(top, "shop"); mkdirSync(dir + "/src", { recursive: true }); mkdirSync(dir + "/node_modules/x", { recursive: true }); for (const [f, b] of [["index.html", "<h1>Bread</h1>"], ["src/app.js", "let a = 1;\n"], ["src/style.css", "h1 { color: brown }\n"], [".env", "K=1"], ["node_modules/x/i.js", "1"]]) writeFileSync(path.join(dir, f), b);
  const store = makeChatStore({ home: path.join(top, "home"), owner: () => "0123456789abcdef01234567" }), H = makeHandoff({ trusted: (f) => f, tools: async () => ({ ...keys, ...scan }) });
  const p0 = localChatMeta(ID, { computer: "Studio", computerId: PC, folder: dir, name: "shop" }), made = await store.run({ op: "create", id: ID, project: { ...p0, kept: "computer" } }); assert.equal(made.ok, true, JSON.stringify(made));
  const at = Date.now() - 60000; assert.equal((await store.run({ op: "save", id: ID, body: { title: "Bread shop", events: [{ type: "user", at, text: "Make a bread shop" }, { type: "bash", at, command: "cat secret-plan.txt", output: "PRINTED" }, { type: "done", at: at + 1, text: "The shop page is ready." }], messages: [{ role: "user", content: "Make a bread shop" }, { role: "assistant", content: "The shop page is ready." }] } })).ok, true);
  const o = await openPage(B, R, { dark }); t.after(() => o.ctx.close());
  await o.ctx.exposeFunction("__chats", (x) => store.run(x)); await o.ctx.exposeFunction("__hand", async (k, x) => H[k](x));
  await o.ctx.addInitScript(([pc]) => {
    const no = async () => ({ ok: true });
    window.gofartherDesktop = { local: { info: async () => ({ computer: "Studio", computerId: pc, platform: "darwin", signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, start: no, stop: no, onWake: () => {}, call: async () => ({ status: 200, body: {} }), chats: (x) => window.__chats(JSON.parse(JSON.stringify(x))) },
      desk: new Proxy({ apps: async () => [], onTerm: () => () => {}, previewList: async () => ({ ok: true, servers: [] }), handoffLook: (x) => window.__hand("look", x), handoffPack: (x) => window.__hand("pack", x), handoffPart: (x) => window.__hand("part", x), handoffDone: (x) => window.__hand("done", x) }, { get: (o, k) => o[k] || (/^on/.test(String(k)) ? () => () => {} : async () => ({ ok: true })) }) };
  }, [PC]);
  await o.p.reload({ waitUntil: "domcontentloaded" }); await o.p.locator('.gf-item[data-chat="' + ID + '"]').waitFor({ state: "attached" });
  o.start = async () => { const x = o.p.locator('.gf-item[data-chat="' + ID + '"]'); await x.hover(); await o.p.locator('[data-rowmenu="' + ID + '"]').click(); await o.p.locator('[data-cc="' + ID + '"]').click(); await o.p.locator(".cc-box .cc-list, .cc-box .cc-err").first().waitFor({ state: "attached" }); };
  return Object.assign(o, { R, dir, store });
}
const opt = { skip: !chromium && "playwright not installed", timeout: 150000 };

test("the screen says what goes and what stays; nothing is sent until its button; the chat goes on in the cloud, and the local one stays with a link", opt, async (t) => {
  const o = await app(t), { p, R } = o; await o.start(); const say = await p.locator(".cc-box").innerText();
  for (const w of ["3 files", "This chat’s words: 2 messages", "1 file left out", ".env", "may hold keys", "Installed packages", "kept only on this computer"]) assert.ok(say.includes(w), w + "\n" + say);
  await p.locator(".cc-box summary").first().click(); assert.match(await p.locator(".cc-box").innerText(), /src\/app\.js/); await shot(o, "continue-screen-light");
  // (local-record: the small record without words that every local chat has.)
  const posts = () => o.asked.filter(([m, q]) => m === "POST" && /^projects/.test(q) && !/local-record$/.test(q)).map((x) => x[1]); assert.deepEqual(posts(), []); await p.keyboard.press("Escape"); await p.locator(".cc-box").waitFor({ state: "detached" }); assert.deepEqual(posts(), []);
  // A file changed while the screen is open: the person sees the folder as it is now, and nothing was sent.
  await o.start(); writeFileSync(path.join(o.dir, "index.html"), "<h1>New bread</h1>"); await p.locator('.cc-box [data-c="yes"]').click(); await o.see("The folder changed while you were looking"); assert.deepEqual(posts(), []);
  await p.locator('.cc-box [data-c="yes"]').click(); await o.see("Continued from a chat on your computer"); assert.match(await p.locator("#cdLog").innerText(), /Make a bread shop[\s\S]*The shop page is ready\./); await p.waitForFunction(() => document.querySelectorAll(".gf-item[data-chat]").length === 2, null, { timeout: 5000 }); await shot(o, "continue-cloud-chat-light");
  const sent = o.asked.filter(([m]) => m === "POST").map((x) => x[2]).join("\n"); assert.equal(/PRINTED|secret-plan/.test(sent), false, "nothing a command printed is sent");
  const id = JSON.parse([...R.bucket.m].find(([k]) => /^coder\/u1\/chat-[^/]+\/meta\.json$/.test(k))[1].text).id; await o.send("add cakes"); await o.see("3 files from your computer put in this chat's folder.", 40000);
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), ID); await o.see("Continued in the cloud."); assert.equal((await o.store.run({ op: "read", id: ID })).messages.length, 2); await shot(o, "continue-local-link-light"); await p.locator(".cc-link").click(); await o.see("Continued from a chat on your computer"); assert.match(id, /^chat-/);
  assert.deepEqual(o.errors, []);
});

test("it breaks off: said, with nothing left behind in the cloud, and again works; dark", opt, async (t) => {
  const o = await app(t, { dark: true }), { p, R } = o; await o.start(); await shot(o, "continue-screen-dark");
  o.over = (m, q) => (/\/continue$/.test(q) ? { status: 502, body: { error: "The files didn’t reach your cloud computer. Try again." } } : null); await p.locator('.cc-box [data-c="yes"]').click(); await o.see("The files didn’t reach your cloud computer", 20000).catch(async () => assert.fail(await p.evaluate(() => document.body.innerText) + JSON.stringify(o.asked.slice(-8)).slice(0, 1500))); await shot(o, "continue-error-dark");
  assert.equal([...R.bucket.m.keys()].some((k) => /u1\/chat-.*meta/.test(k)), false); o.over = null; await p.locator('.cc-box [data-c="yes"]').click(); await o.see("Continued from a chat on your computer"); assert.deepEqual(o.errors, []);
});
