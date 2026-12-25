// A CLOUD CHAT'S TERMINAL AND PREVIEW PANES ON THE REAL PAGE (2026-12-25): the page, the Worker's routes, the host and a real shell.
//   TERM_SHOTS=<folder> node --test test/cloud-term-page-1225.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { chromium, openPage, world } from "./fixtures/cloud-page.mjs";
import { handlePreview } from "../src/coder-apppreview.mjs";
import { coderCloudOf } from "../src/coder-cloud.mjs";

const SHOTS = process.env.TERM_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const opt = { skip: !chromium && "playwright not installed", timeout: 150000 };
let B = null; test.after(async () => { if (B) await B.close(); });
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
const shot = (o, n) => (SHOTS ? o.p.screenshot({ path: SHOTS + "/" + n + ".png" }) : null);
async function chat(t, R, o) { t.after(() => o.ctx.close()); await openIt(o.p, R.id); return o; }
async function made(t) { const R = await world(); t.after(() => R.stop()); R.id = await R.scratch(); await R.send(R.id, "Build a small shop page"); await R.until(R.id); return R; }
const openIt = async (p, id) => { await p.locator(".gf-item[data-chat=\"" + id + "\"]").waitFor({ state: "attached" }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), id); };
const text = (o) => o.p.evaluate(() => [...document.querySelectorAll("#ctBody .cd-tp-x:not([hidden]) .xterm-rows > div")].map((d) => d.textContent.replace(/\u00a0/g, " ").trimEnd()).join("\n"));
const says = async (o, re, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 100))) if (re.test(await text(o))) return; assert.fail("the terminal never said " + re + ":\n" + (await text(o))); };

test("the terminal on the website: opened, typed in, two tabs, still there after a reload, closed", opt, async (t) => {
  const R = await made(t), o = await chat(t, R, await openPage(await browser(), R, { at: "/?chat=" + R.id })), p = o.p;
  await p.locator("#ctBtn").click(); await p.locator("#ctPane .xterm").waitFor(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden);
  await p.keyboard.type("echo one-$((40+2)); ls -d $PWD | wc -l\n"); await says(o, /one-42\n1/);
  await p.keyboard.type("for c in 31 32 33 34; do printf \"\\e[${c}mcolour \"; done; echo\n"); await says(o, /colour colour colour colour/); await shot(o, "terminal-web-light");
  // Its place: beside the chat, not over it.
  const [a, b] = await p.evaluate(() => [document.querySelector(".cd-composewrap").getBoundingClientRect().right, document.querySelector("#ctPane").getBoundingClientRect().left]); assert.ok(a <= b, a + " under " + b);
  await p.locator('#ctPane [data-ct="new"]').click(); await p.locator("#ctTabs .cd-tp-tab").nth(1).waitFor(); await p.keyboard.type("echo second-$((1+1))\n"); await says(o, /second-2/); assert.doesNotMatch(await text(o), /one-42/);
  await p.reload(); await openIt(p, R.id); await p.locator("#ctTabs .cd-tp-tab").nth(1).waitFor({ timeout: 30000 }); await says(o, /second-2/); await p.locator('#ctTabs [data-ct="tab"]').first().click(); await says(o, /one-42/);
  // Ctrl+` closes it and opens it again; × ends a tab's shell.
  await p.keyboard.press("Control+Backquote"); assert.equal(await p.locator("#ctPane").isVisible(), false); await p.keyboard.press("Control+Backquote"); await p.locator("#ctPane .xterm").first().waitFor();
  await p.locator('#ctTabs [data-ct="close"]').first().click(); await p.locator('#ctPane [data-ct="shut"]').click(); await p.locator("#ctBtn").click(); await says(o, /second-2/);
  await p.keyboard.type("exit\n"); await says(o, /The shell ended/);
  assert.deepEqual(o.errors, []);
});

test("the terminal on a phone: from the menu, the whole screen, with the keys its keyboard lacks", opt, async (t) => {
  const R = await made(t);
  for (const dark of [false, true]) {
    const o = await chat(t, R, await openPage(await browser(), R, { phone: true, dark, at: "/?chat=" + R.id })), p = o.p;
    await p.locator("#cdPhMore").waitFor(); assert.equal(await p.locator("#ctBtn").isVisible(), false); await p.locator("#cdPhMore").click(); await shot(o, "menu-phone-" + (dark ? "dark" : "light")); await p.locator('.ph-sheet button:has-text("Terminal")').click();
    await p.locator("#ctPane .xterm").first().waitFor(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden);
    const r = await p.locator("#ctPane").boundingBox(); assert.equal(r.width, 390); assert.ok(r.height > 780);
    if (!dark) {
      await p.keyboard.type("sleep 60\n"); await says(o, /sleep 60/); await p.locator('[data-ctk="ctrl"]').tap(); assert.equal(await p.locator('[data-ctk="ctrl"]').getAttribute("aria-pressed"), "true"); await p.keyboard.type("c"); await says(o, /\^C/); assert.equal(await p.locator('[data-ctk="ctrl"]').getAttribute("aria-pressed"), "false");
      await p.keyboard.type("echo again-$((3+4))\n"); await says(o, /again-7/); await p.locator('[data-ctk="up"]').tap(); await p.keyboard.type("\n"); await says(o, /again-7[\s\S]*again-7/);
    } else await says(o, /again-7/);
    await shot(o, "terminal-phone-" + (dark ? "dark" : "light")); assert.deepEqual(o.errors, []);
    await p.locator('#ctPane [data-ct="shut"]').click(); assert.equal(await p.locator("#ctPane").isVisible(), false);
  }
});

test("said on the pane: asleep with a button to wake it, no folder yet, not reached; and none in a chat that is not a cloud chat's", opt, async (t) => {
  const R = await made(t), o = await chat(t, R, await openPage(await browser(), R, { dark: true, at: "/?chat=" + R.id })), p = o.p; await p.locator("#ctBtn").waitFor();
  let how = "folder"; o.over = (m, q) => (!/\/term/.test(q) ? null : how === "folder" && /open$/.test(q) ? { status: 409, body: { error: "The terminal opens in the chat’s folder, and this chat doesn’t have one yet. Send it a message first." } } : how === "asleep" && m === "GET" ? { body: { ok: true, asleep: true, terms: [] } } : null);
  await p.locator("#ctBtn").click(); await o.see("Send it a message first."); await shot(o, "terminal-web-dark-nofolder"); await p.locator('#ctPane [data-ct="shut"]').click();
  how = "asleep"; await p.evaluate((id) => sessionStorage.setItem("gf_cloud_term", id), R.id); await p.reload(); await openIt(p, R.id); await o.see("Your cloud computer is asleep."); assert.equal(o.asked.filter(([, q]) => /term\/open$/.test(q)).length, 1, "a reload never wakes it"); await shot(o, "terminal-web-dark-asleep");
  how = ""; await p.locator('[data-ct="wake"]').click(); await p.locator("#ctPane .xterm").waitFor(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden); await p.locator("#ctPane .xterm").click(); await p.keyboard.type("ls -la; git status\n"); await says(o, /On branch|not a git/); await shot(o, "terminal-web-dark");
  assert.deepEqual(o.errors, []);
});

test("the preview: not set up, nothing running, the app live from its own address, phone size, a new tab; one pane at a time", opt, async (t) => {
  const R = await made(t), s = http.createServer((q, a) => { a.writeHead(200, { "content-type": "text/html" }); a.end('<!doctype html><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;margin:0"><header style="background:#1d4d3f;color:#fff;padding:18px 24px"><b>Corner Shop</b></header><main style="padding:24px"><h1 id="h">Fresh bread, every day</h1><p>Page ' + q.url + '</p><button onclick="h.textContent=\'Added\'">Add to basket</button></main>'); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); }); const port = s.address().port;
  // (Its addresses, on a real server with a certificate of its own, so the browser's real cookies and frames are tried.)
  const dir = mkdtempSync(path.join(tmpdir(), "pv-")); execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=*.previews.example", "-addext", "subjectAltName=DNS:*.previews.example", "-keyout", dir + "/k.pem", "-out", dir + "/c.pem"], { stdio: "ignore" });
  const w = https.createServer({ key: readFileSync(dir + "/k.pem"), cert: readFileSync(dir + "/c.pem") }, async (q, a) => {
    const r = await handlePreview(new Request("https://" + q.headers.host.replace(/:\d+$/, "") + q.url, { method: q.method, headers: Object.entries(q.headers).filter(([k]) => !k.startsWith(":")) }), { ...R.env, APP_ORIGIN: "https://gofarther.test" }, { chatOf: (u, c) => coderCloudOf(R.env, { fetchFn: R.deps.fetchFn }).chat(u, c) });
    a.writeHead(r.status, [...r.headers].flat()); a.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => w.listen(0, "127.0.0.1", ok)); t.after(() => { w.closeAllConnections(); w.close(); rmSync(dir, { recursive: true, force: true }); });
  const C = await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox", "--ignore-certificate-errors", "--no-proxy-server", "--disable-features=LocalNetworkAccessChecks", "--host-resolver-rules=MAP *.previews.example 127.0.0.1:" + w.address().port] }); t.after(() => C.close());
  const go = async (o) => { await chat(t, R, o); await o.ctx.route(/https:\/\/[^/]+\.previews\.example\//, (route) => route.continue()); return o; };
  const o = await go(await openPage(C, R, { at: "/?chat=" + R.id })), p = o.p;
  await p.locator("#cvBtn").click(); await o.see("Preview isn’t set up yet"); await shot(o, "preview-web-light-notset"); await p.locator('#cvPane [data-cv="shut"]').click();
  R.env.CODER_PREVIEW_HOST = "previews.example"; await p.locator("#cvBtn").click(); await o.see("Nothing is running"); await shot(o, "preview-web-light-nothing");
  R.previewPort = port; const f = p.frameLocator("#cvBody iframe"); await f.getByText("Fresh bread").waitFor({ timeout: 20000 }); await f.getByText("Add to basket").click(); await f.getByText("Added").waitFor();
  assert.match(await p.locator("#cvBody iframe").getAttribute("src"), /^https:\/\/p\d+-[0-9a-f]{32}\.previews\.example\/__preview\/open\?t=/); assert.equal(await p.locator("#cvAt").inputValue(), "localhost:" + port);
  await p.locator('#cvPane [data-cv="reload"]').click(); await f.getByText("Fresh bread").waitFor(); await shot(o, "preview-web-light");
  await p.locator("#cvAt").fill("localhost:" + port + "/basket"); await p.locator("#cvAt").press("Enter"); await f.getByText("Page /basket").waitFor();
  await p.locator('#cvPane [data-cv="phone"]').click(); assert.ok((await p.locator("#cvBody iframe").boundingBox()).width <= 390); await shot(o, "preview-web-light-phonesize");
  const [tab] = await Promise.all([o.ctx.waitForEvent("page"), p.locator('#cvPane [data-cv="tab"]').click()]); await tab.getByText("Page /basket").waitFor(); assert.equal(await tab.evaluate(() => window.opener), null); await tab.close();
  await p.locator("#ctBtn").click(); await p.locator("#ctPane .xterm").first().waitFor(); assert.equal(await p.locator("#cvPane").isVisible(), false, "one at a time");
  // The Files pane is one of them.
  const seen = () => p.evaluate(() => ["#cfPane", "#ctPane", "#cvPane"].filter((x) => { const e = document.querySelector(x); return !!e && e.getBoundingClientRect().height > 0; }));
  for (const [b, one] of [["#cfBtn", "#cfPane"], ["#ctBtn", "#ctPane"], ["#cfBtn", "#cfPane"], ["#cvBtn", "#cvPane"]]) { await p.locator(b).click(); await p.locator(one).waitFor(); assert.deepEqual(await seen(), [one]); }
  assert.deepEqual(o.errors, []);
  for (const [phone, dark] of [[true, false], [true, true], [false, true]]) { const x = await go(await openPage(C, R, { phone, dark, at: "/?chat=" + R.id })); if (phone) { await x.p.locator("#cdPhMore").click(); await x.p.locator('.ph-sheet button:has-text("Preview")').click(); } else await x.p.locator("#cvBtn").click(); await x.p.frameLocator("#cvBody iframe").getByText("Fresh bread").waitFor({ timeout: 20000 }); await shot(x, "preview-" + (phone ? "phone" : "web") + "-" + (dark ? "dark" : "light")); assert.deepEqual(x.errors, []); }
});
