// THE PAGE INSIDE THE IPHONE AND ANDROID APPS (2026-12-25; public/phone-app.js): links, sign-ins and back, files, the camera, the
// back button, the status bar, notifications, and coming back after a while away. The real page in a real browser; the phone
// (test/fixtures/phone-shell.mjs) and Coder's server are stand-ins; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, ORIGIN, misfits } from "./phone-site.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";

const skip = { ...noPw, timeout: 90000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const cloud = { ok: true, cloud: true, projects: [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", status: "idle", mode: "default", turn: 2, at: Date.now() }] };
async function app({ ios = false, phone = {}, api = null, ...o } = {}) {
  const asked = [];
  const x = await site(await browser(), { width: 393, height: 852, ua: ios ? IOS_UA : ANDROID_UA, init: shell(phone), ...o, api: async (k, b, u) => { asked.push([k, b, u.search]); const a = api ? await api(k, b, u) : undefined; return a !== undefined ? a : k === "GET /api/coder/projects" ? cloud : undefined; } });
  const p = x.page; p.setDefaultTimeout(8000);
  return { ...x, p, asked, calls: (n) => p.evaluate((q) => window.__native.of(q), n), fire: (a, b, c) => p.evaluate(([x1, y, z]) => window.__native.fire(x1, y, z), [a, b, c]), posts: (k) => x.posts.filter((q) => q[0] === "POST /api/coder" + k).map((q) => q[1]) };
}
const link = (p, a) => p.evaluate((h) => { const d = document.createElement("a"); for (const [k, v] of Object.entries(h)) d.setAttribute(k, v); document.body.append(d); d.click(); d.remove(); }, a);

test("PA1 links: other sites, Terms and Privacy open in the browser sheet; this site's pages stay in the app, also those meant for a new tab; the first version of the app keeps its own rule", skip, async () => {
  const a = await app();
  for (const h of ["https://example.com/a", "https://github.com/ana/shop/pull/2", "/terms", "/privacy"]) await link(a.p, { href: h, target: "_blank" });
  await a.p.evaluate(() => { const w = window.open("", "_blank"); w.opener = null; w.location.href = "https://example.com/b"; window.open("https://example.com/c", "_blank", "noopener"); });
  assert.deepEqual((await a.calls("Browser.open")).map((x) => x.url), ["https://example.com/a", "https://github.com/ana/shop/pull/2", ORIGIN + "/terms", ORIGIN + "/privacy", "https://example.com/b", "https://example.com/c"]);
  await Promise.all([a.p.waitForURL(ORIGIN + "/page/" + "a".repeat(22)), link(a.p, { href: "/page/" + "a".repeat(22), target: "_blank" })]);
  assert.equal(a.ctx.pages().length, 1); assert.deepEqual(a.errors, []); await a.ctx.close();
  const old = await app({ ua: ANDROID_UA.replace("1.1.0", "0.1.0") });
  assert.equal(await old.p.evaluate(() => typeof window.gfPhone), "undefined"); await link(old.p, { href: "https://example.com/a" });
  assert.equal((await old.calls("Browser.open")).length, 1); await old.ctx.close();
  const web = await site(await browser(), {}); assert.equal(await web.page.evaluate(() => typeof window.gfPhone), "undefined", "nothing of it on the website"); await web.ctx.close();
});

test("PA2 signing in with a provider: its page in the sheet, then the app's link signs in; Apple is offered on the iPhone when it is switched on", skip, async () => {
  const a = await app({ ios: true, signedOut: true, api: (k) => (k === "GET /api/auth/providers" ? { providers: { apple: true, google: true, github: true } } : undefined) }), { p } = a;
  await p.evaluate(() => { window.__claimed = []; window.Auth.oauthStart = async (q, app) => "/api/auth/oauth/start?provider=" + q + "&from=" + (app ? "desktop" : "web"); window.Auth.oauthClaim = async (id) => { window.__claimed.push(id); throw new Error("Stopped here."); }; });
  assert.equal(await p.locator("#gfAsk").isVisible(), false); assert.notEqual(await p.evaluate(() => document.activeElement.id), "gfMail", "no keyboard over it as the app opens"); await p.waitForSelector('[data-provider="apple"]');
  assert.equal(await p.locator('[data-provider="apple"]').count(), 1);
  await p.click('[data-provider="google"]');
  assert.deepEqual((await a.calls("Browser.open")).map((x) => x.url), [ORIGIN + "/api/auth/oauth/start?provider=google&from=desktop"]);
  const id = "A".repeat(43);
  for (const bad of ["https://evil.example/signin?id=" + id, "gofarther://signin?id=short", "gofarther://other"]) await a.fire("App", "appUrlOpen", { url: bad });
  assert.deepEqual(await p.evaluate(() => window.__claimed), []);
  await a.fire("App", "appUrlOpen", { url: "gofarther://signin?id=" + id }); await a.fire("App", "appUrlOpen", { url: "gofarther://signin?id=" + id });
  await p.waitForFunction(() => window.__claimed.length); assert.deepEqual(await p.evaluate(() => window.__claimed), [id], "once");
  assert.ok((await a.calls("Browser.close")).length >= 1); assert.deepEqual(a.errors, []); await a.ctx.close();
  // Opened by the link itself (the phone had closed the app meanwhile).
  const cold = await app({ signedOut: true, phone: { launch: "gofarther://signin?id=" + id } });
  await cold.p.waitForFunction(() => /didn’t finish/.test(document.getElementById("gfMsg").textContent) || document.getElementById("gfGate").classList.contains("signing")); await cold.ctx.close();
});

test("PA3 Connect GitHub and a connector: the sheet, back to the app, finished there; closing the sheet by hand leaves the page usable", skip, async () => {
  let gh = false; const heads = [];
  const a = await app({ api: (k) => (k === "GET /api/coder/github" ? { ok: true, connected: gh, login: gh ? "ana" : "" } : k === "GET /api/coder/github/start" ? { ok: true, url: "https://github.com/login/oauth/authorize?state=s1" } : k === "POST /api/coder/github/finish" ? (gh = true, { ok: true }) : k === "POST /api/coder/connectors/finish" ? { ok: true, for: "coder", id: "c1", name: "Linear" } : undefined) }), { p } = a;
  p.on("request", (r) => { if (/github\/start/.test(r.url())) heads.push(r.headers()["x-gf-app"]); });
  const pick = async () => { await p.waitForSelector("#cdMenu"); if (!(await p.evaluate(() => window.gfPhoneUI.listOpen()))) await p.click("#cdMenu"); await p.click("#phAdd"); await p.waitForSelector("#cdNlGhOff"); };
  await pick(); await p.click("#cdNlGhOff"); await p.waitForFunction(() => window.__native.of("Browser.open").length);
  assert.match((await a.calls("Browser.open"))[0].url, /^https:\/\/github\.com\/login/); assert.deepEqual(heads, ["1"]);
  await a.fire("Browser", "browserFinished"); await p.waitForTimeout(900); await p.waitForSelector("#cdNlGhOff");
  await p.click("#cdNlGhOff"); await p.waitForFunction(() => window.__native.of("Browser.open").length === 2);
  await a.fire("App", "appUrlOpen", { url: "gofarther://back?github=finish&code=c%2B1&state=s1&evil=1" });
  await p.waitForFunction(() => !location.search && document.querySelector("#cdLog, #cdNlIn"));
  await assert.doesNotReject(async () => { for (let i = 0; i < 40 && !a.posts("/github/finish").length; i++) await p.waitForTimeout(50); assert.deepEqual(a.posts("/github/finish"), [{ code: "c+1", state: "s1" }]); });
  // (GitHub's page where repositories are picked is a plain link: closed, the page looks again too.)
  await p.evaluate(() => { window.__closed = 0; addEventListener("gf:signin-closed", () => { window.__closed++; }); }); await link(p, { href: "https://github.com/apps/x/installations/new" });
  await a.fire("Browser", "browserFinished"); await p.waitForFunction(() => window.__closed === 1);
  await a.fire("App", "appUrlOpen", { url: "gofarther://back?connector=finish&code=c2&state=s2&iss=https%3A%2F%2Fauth.example.com" });
  await p.waitForSelector("text=Linear is connected."); assert.deepEqual(a.posts("/connectors/finish"), [{ code: "c2", state: "s2", iss: "https://auth.example.com" }]);
  // (A payment account, the same way.)
  await a.fire("App", "appUrlOpen", { url: "gofarther://back?pay=finish&code=c3&state=s3" }); await p.waitForFunction(() => !location.search && document.querySelector(".msp-toast"));
  assert.deepEqual(a.posts("/projects/gloopy-main/wallets"), [{ finish: { code: "c3", state: "s3" } }]);
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

test("PA3b the app closed by the phone during a connector's sign-in: the link opens it and the sign-in is finished; opened again later from the recent apps, the same link does nothing and says nothing", skip, async () => {
  const link1 = "gofarther://back?connector=finish&code=c9-once&state=s9-once", a = await app({ ready: false, phone: { launch: link1 }, api: (k) => (k === "POST /api/coder/connectors/finish" ? { ok: true, id: "c1", name: "Notion", for: "coder" } : undefined) });
  const sent = () => a.posts("/connectors/finish").length; for (let i = 0; i < 80 && !sent(); i++) await a.p.waitForTimeout(50); assert.deepEqual(a.posts("/connectors/finish"), [{ code: "c9-once", state: "s9-once", iss: "" }]);
  assert.doesNotMatch(await a.p.evaluate(() => JSON.stringify({ ...localStorage })), /[cs]9-once/, "nothing of the link is kept");
  // (A new window of the same phone: what the page kept for one run of the app is gone, what it keeps for good is there.)
  const q = await a.ctx.newPage(); await q.goto(ORIGIN + "/"); await q.waitForFunction(() => window.gfPhone && window.__native.of("App.getLaunchUrl").length); await q.waitForTimeout(1500);
  assert.equal(sent(), 1); assert.equal(new URL(q.url()).search, ""); assert.deepEqual(a.errors, []); await a.ctx.close();
});

test("PA3c a phone with no line for a moment as it comes back from its browser: a connector's sign-in is finished when the line is there; a no from the server is said at once", skip, async () => {
  const a = await app({ api: (k) => (k === "POST /api/coder/connectors/finish" ? { ok: true, for: "coder", id: "c1", name: "Linear" } : undefined) }); let tries = 0;
  await a.ctx.route("**/api/coder/connectors/finish**", (r) => (++tries < 3 ? r.abort("connectionreset") : r.fallback()));
  await a.fire("App", "appUrlOpen", { url: "gofarther://back?connector=finish&code=c2&state=s2" }); await a.p.waitForSelector("text=Linear is connected."); assert.equal(tries, 3); assert.equal(a.posts("/connectors/finish").length, 1, "it arrived once"); await a.ctx.close();
  const b = await app(); let n = 0; await b.ctx.route("**/api/coder/connectors/finish**", (r) => { n++; return r.fulfill({ status: 400, json: { error: "The sign-in did not finish. Try again.", code: "ended" } }); });
  await b.fire("App", "appUrlOpen", { url: "gofarther://back?connector=finish&code=c2&state=s2" }); await b.p.waitForFunction(() => /The sign-in did not finish/.test(document.body.innerText)); await b.p.waitForTimeout(1500); assert.equal(n, 1); await b.ctx.close();
});

test("PA3d the same for GitHub: finished when the line is there; arrived though its answer was lost, it is connected; a no is said at once", skip, async () => {
  const NO = /GitHub did not connect/, back = (a) => a.fire("App", "appUrlOpen", { url: "gofarther://back?github=finish&code=c1&state=s1" }), text = (a) => a.p.evaluate(() => document.body.innerText);
  for (const [what, was] of [["lost on the way", false], ["lost on the way back", true], ["turned down", false]]) {
    let gh = was, n = 0; const a = await app({ api: (k) => (k === "GET /api/coder/github" ? { ok: true, connected: gh, login: gh ? "ana" : "" } : undefined) });
    await a.ctx.route("**/api/coder/github/finish", (r) => (++n < 2 && what !== "turned down" ? r.abort("connectionreset") : what === "lost on the way" ? (gh = true, r.fulfill({ json: { ok: true } })) : r.fulfill({ status: 502, json: { error: "GitHub did not connect. Try again." } })));
    await back(a); for (let i = 0; i < 60 && n < (what === "turned down" ? 1 : 2); i++) await a.p.waitForTimeout(50);
    if (what === "turned down") await a.p.waitForFunction(() => /GitHub did not connect/.test(document.body.innerText)); else { await a.p.waitForTimeout(900); assert.doesNotMatch(await text(a), NO, what); assert.equal(gh, true); }
    assert.equal(n, what === "turned down" ? 1 : 2, what); await a.ctx.close();
  }
});

test("PA4 a file a chat made: into Downloads on Android with Share beside it, the share sheet on an iPhone and an older Android", skip, async () => {
  const csv = "data:text/csv;base64," + Buffer.from("a,b\n1,é\n").toString("base64");
  const a = await app(); await link(a.p, { href: csv, download: "../re:port.csv" });
  await a.p.waitForSelector(".gf-ph-toast"); assert.match(await a.p.innerText(".gf-ph-toast"), /Saved to Downloads/);
  const [s] = await a.calls("GoFarther.save"); assert.equal(s.type, "text/csv"); assert.ok(!/[/\\:]/.test(s.name) && s.name.endsWith("port.csv")); assert.equal(Buffer.from(s.data, "base64").toString(), "a,b\n1,é\n");
  await a.p.click(".gf-ph-toast button"); await a.p.waitForFunction(() => window.__native.of("Share.share").length); await a.ctx.close();
  for (const o of [{ ios: true }, { phone: { save: false } }]) {
    const b = await app(o); await link(b.p, { href: "data:text/plain,h%C3%A9", download: "note.txt" }); await b.p.waitForFunction(() => window.__native.of("Share.share").length);
    const [w] = await b.calls("Filesystem.writeFile"); assert.equal(w.directory, "CACHE"); assert.equal(Buffer.from(w.data, "base64").toString(), "hé"); assert.deepEqual((await b.calls("Share.share"))[0].files, ["file:///cache/shared/note.txt"]);
    assert.deepEqual(b.errors, []); await b.ctx.close();
  }
});

test("PA5 the + on a phone opens Camera, Photos and Files, and the camera's photo lands in the box; no second menu on Android or iPhone", skip, async () => {
  const a = await app(), { p } = a, png = { name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
  await p.waitForSelector("#cdAttach"); await p.click("#cdAttach"); await p.waitForSelector(".plus-menu"); assert.equal(await p.locator(".gf-ph-ask").count(), 0);
  assert.deepEqual((await misfits(p)).out, []);
  await p.evaluate(() => window.gfPhone.back()); assert.equal(await p.locator(".plus-menu").count(), 0, "the back button closes it");
  await p.click("#cdAttach"); const [f] = await Promise.all([p.waitForEvent("filechooser"), p.click('.plus-menu [data-k="camera"]')]);
  assert.equal(f.isMultiple(), false); assert.deepEqual(await f.element().evaluate((i) => [i.getAttribute("capture"), i.accept]), ["environment", "image/*"]);
  await f.setFiles(png); await p.waitForSelector(".cd-pic, .cd-att, .cd-atts"); await p.waitForTimeout(600);
  assert.deepEqual(await p.evaluate(() => { const i = document.querySelector("#cdFile"); return [i.hasAttribute("capture"), i.multiple]; }), [false, true]);
  await p.click("#cdAttach"); const [g] = await Promise.all([p.waitForEvent("filechooser"), p.click('.plus-menu [data-k="files"]')]); assert.equal(g.isMultiple(), true);
  assert.deepEqual(a.errors, []); await a.ctx.close();
  const i = await app({ ios: true }); await i.p.waitForSelector("#cdAttach"); await i.p.click("#cdAttach"); await Promise.all([i.p.waitForEvent("filechooser"), i.p.click('.plus-menu [data-k="files"]')]); assert.equal(await i.p.locator(".gf-ph-ask").count(), 0); await i.ctx.close();
});

test("PA6 Android's back button closes one thing at a time, then leaves the app in the background; it never stops a job", skip, async () => {
  const a = await app(), { p } = a, back = async () => { await a.fire("App", "backButton", {}); await p.waitForTimeout(150); };
  const list = (v) => p.waitForFunction((x) => window.gfPhoneUI.listOpen() === x, v);
  // (A cloud chat's Terminal, Preview and Browser: Back shuts the pane, and the chat is still there.)
  await p.waitForSelector("#cdMenu");
  for (const [id, k] of [["ctPane", "ct"], ["cvPane", "cv"], ["cwPane", "cw"]]) { await p.evaluate(([i, d]) => { const old = document.getElementById(i); if (old) old.remove(); const e = document.createElement("div"); e.id = i; e.style.cssText = "position:fixed;inset:0;z-index:99"; const b = document.createElement("button"); b.dataset[d] = "shut"; b.textContent = "x"; b.onclick = () => e.remove(); e.append(b); document.body.append(e); }, [id, k]); await back(); assert.equal(await p.locator("#" + id).isVisible(), false, id); await list(false); }
  await p.waitForSelector("#cdMenu"); await back(); await list(true); await p.tap("#gfSideBtn"); await p.tap('.ph-pop [data-go="pages"]'); await p.waitForFunction(() => window.CoderPage.cur); await back(); await p.waitForFunction(() => !window.CoderPage.cur); await list(true);
  await p.tap("#phAdd"); await p.tap("#cdNlIn"); await p.tap("[data-cb-open]"); await p.waitForSelector(".cs"); await p.tap('.cs [data-to="env"]'); await p.waitForFunction(() => !document.querySelector('.cs [data-to="env"]')); await back(); await p.waitForSelector('.cs [data-to="env"]'); await p.waitForTimeout(400); await back(); // ("Chat settings", 2026-12-30)
  await p.waitForFunction(() => !document.querySelector(".cs")); assert.deepEqual(await a.calls("App.minimizeApp"), []);
  await list(false); await back(); await list(true); assert.deepEqual(await a.calls("App.minimizeApp"), []); await back(); assert.equal((await a.calls("App.minimizeApp")).length, 1, "the list is the first one"); assert.equal(a.asked.some(([k]) => /\/stop$/.test(k)), false);
  assert.deepEqual(a.errors, []); await a.ctx.close();
});

test("PA7 the status bar's letters follow the look, also when it is changed; a tap leaves no label over what is under it", skip, async () => {
  const a = await app({ dark: true, ios: true }), { p } = a;
  assert.equal((await a.calls("SystemBars.setStyle")).at(-1).style, "DARK");
  await p.evaluate(() => window.gfTheme.set("light")); await p.waitForFunction(() => window.__native.of("SystemBars.setStyle").at(-1).style === "LIGHT");
  await p.tap("#cdMenu"); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); await p.keyboard.press("Escape"); await p.waitForTimeout(1200); assert.equal(await p.locator(".cd-tipbox.show").count(), 0); await a.ctx.close();
});

test("PA8 notifications: no word of them until they can work; on, off and a refused phone in Settings; asked for once, after the first message; a tap opens the chat; signing out stops them", skip, async () => {
  let ready = false, devices = 0; const push = { ok: true, key: "B".repeat(87), decides: true, actions: true };
  const api = (k) => (k === "GET /api/coder/push" ? { ...push, devices, native: { ios: ready, android: ready } } : k === "POST /api/coder/push/subscribe" ? { ok: true, devices: (devices = 1) } : k === "POST /api/coder/push/unsubscribe" ? { ok: true, devices: (devices = 0) } : /POST .*\/message$/.test(k) ? { ok: true } : undefined);
  const settings = async (p) => { await p.goto(ORIGIN + "/settings/notifications"); await p.waitForSelector("#cdPushDecides"); };
  let a = await app({ api }); await settings(a.p); assert.equal(await a.p.locator("#cdNotifyDev").count(), 0);
  await a.p.evaluate(() => window.gfPhone.messageSent()); assert.equal((await a.calls("PushNotifications.requestPermissions")).length, 0); await a.ctx.close();
  ready = true;
  a = await app({ api, phone: { push: false } }); await settings(a.p); assert.equal(await a.p.locator("#cdNotifyDev").count(), 0, "a build without its Firebase settings never registers"); assert.equal((await a.calls("PushNotifications.register")).length, 0); await a.ctx.close();
  a = await app({ api, phone: { allow: "denied" } }); await settings(a.p); await a.p.click("#cdNotifyDev"); await a.p.waitForSelector("#cdNotifyNote"); assert.match(await a.p.innerText("#cdNotifyNote"), /off for Go Farther in this phone’s settings/); assert.equal(await a.p.isChecked("#cdNotifyDev"), false); await a.ctx.close();
  // (A phone that can't get an address, as without Google's services: a plain line, the switch back off, nothing sent.)
  a = await app({ api, phone: { refuse: "java.io.IOException: SERVICE_NOT_AVAILABLE" } }); await settings(a.p); await a.p.click("#cdNotifyDev"); await a.p.waitForSelector("#cdNotifyNote");
  assert.equal((await a.p.innerText("#cdNotifyNote")).trim(), "Notifications can’t be switched on for this phone right now. Everything else works."); assert.equal(await a.p.isChecked("#cdNotifyDev"), false); assert.deepEqual(a.posts("/push/subscribe"), []); assert.deepEqual(a.errors, []); await a.ctx.close();
  for (const ios of [true, false]) {
    a = await app({ api, ios }); const { p } = a; await settings(p);
    assert.match(await p.innerText("#cdNotifyDevRow"), /On for this phone/); await p.click("#cdNotifyDev"); await p.waitForFunction(() => /will notify this phone/.test(document.body.innerText));
    const token = await p.evaluate(() => window.__native.token), native = ios ? "ios" : "android"; assert.deepEqual(a.posts("/push/subscribe"), [{ native, token }]);
    // (A new token from Apple or Google replaces the old one.)
    await p.evaluate(() => { window.__native.token = window.__native.token.slice(0, -2) + "b2"; window.__native.fire("PushNotifications", "registration", { value: window.__native.token }); }); await p.waitForTimeout(200);
    const next = await p.evaluate(() => window.__native.token); assert.deepEqual(a.posts("/push/subscribe")[1], { native, token: next, was: token });
    await p.click("#cdNotifyDev"); await p.waitForFunction(() => /Off for this phone/.test(document.body.innerText)); assert.deepEqual(a.posts("/push/unsubscribe"), [{ endpoint: native + ":" + next }]);
    await p.click("#cdNotifyDev"); await p.waitForFunction(() => /will notify this phone/.test(document.body.innerText));
    for (const url of ["https://evil.example/", "//evil.example/", "/\\evil.example", 5]) await a.fire("PushNotifications", "pushNotificationActionPerformed", { notification: { data: { url } } });
    await p.waitForTimeout(200); assert.match(p.url(), /^https:\/\/gofarther\.test\/settings/);
    await a.fire("PushNotifications", "pushNotificationActionPerformed", { notification: { data: { url: "/?chat=c1" } } }); await p.waitForURL(ORIGIN + "/"); await p.waitForSelector("#cdLog");
    await p.evaluate(() => window.gfPhone.signingOut()); assert.equal(a.posts("/push/unsubscribe").length, 2); assert.deepEqual(a.errors, []); await a.ctx.close();
  }
  a = await app({ api }); await a.p.waitForSelector("#cdIn"); await a.p.fill("#cdIn", "hello"); await a.p.click(".cd-main-send, .cd-send"); await a.p.waitForFunction(() => window.__native.of("PushNotifications.requestPermissions").length === 1);
  await a.p.evaluate(() => window.gfPhone.messageSent()); await a.p.waitForTimeout(200); assert.equal((await a.calls("PushNotifications.requestPermissions")).length, 1, "once"); await a.ctx.close();
});

test("PA9 back after a while without a connection: the open chat's job is looked at at once and its answer shows", skip, async () => {
  let off = false, done = false, looks = 0; const at = Date.now(), c = { ...cloud.projects[0], status: "running" };
  const evs = [{ type: "user", text: "Fix it", at }];
  const a = await app({ api: (k) => { if (off) return "offline"; if (k === "GET /api/coder/projects") return { ...cloud, projects: [c] }; if (k === "GET /api/coder/projects/c1") return { project: c, events: evs, messages: [], queue: [], running: !done }; if (k === "GET /api/coder/projects/c1/stream") return [404, {}]; if (k === "GET /api/coder/projects/c1/state") { looks++; return { running: !done, events: done ? [{ type: "done", text: "The total is right now.", at: at + 9 }] : [], next: done ? 2 : 1, project: { ...c, status: done ? "idle" : "running" } }; } return undefined; } }), { p } = a;
  await p.waitForSelector("#cdLog"); for (let i = 0; i < 60 && !looks; i++) await p.waitForTimeout(100); assert.ok(looks > 0, "followed");
  off = true; await p.waitForTimeout(9000); done = true; off = false; await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForSelector("text=The total is right now.", { timeout: 2500 }); assert.deepEqual(a.errors, []); await a.ctx.close();
});

test("PA10 an answer can be reported without leaving the app, with the answer in the report; the website has no such button", skip, async () => {
  const a = await app({ api: (k) => (k === "POST /api/coder/feedback/write" ? { ok: true, receipt: "r1" } : undefined) }), { p } = a;
  await p.waitForSelector("[data-report]"); await p.locator("[data-report]").last().click(); await p.waitForSelector("[data-fbw-send]"); assert.deepEqual((await misfits(p)).out, []);
  await p.click("[data-fbw-send]"); await p.waitForTimeout(400); const [r] = a.posts("/feedback/write"); assert.match(r.details, /Fixed\. All tests pass\./); assert.equal(r.title, "A reported answer"); assert.deepEqual(a.errors, []); await a.ctx.close();
  const w = await site(await browser(), {}); await w.page.waitForSelector("[data-rate]"); assert.equal(await w.page.locator("[data-report]").count(), 0); await w.ctx.close();
});

test("PA11 Privacy and Terms, and Delete account in Settings, General, on the website and in the app: nothing goes until DELETE is typed; the server's word when it can't; then signed out", skip, async () => {
  let fail = true; const api = (k) => (k === "POST /api/coder/account/delete" ? (fail ? [429, { error: "Too many tries. Try again in an hour." }] : { ok: true, removed: 3, signin: "blocked" }) : undefined);
  for (const o of [{ ua: IOS_UA, init: shell() }, {}]) {
    fail = true; const a = await site(await browser(), { api, start: "/settings/general", ready: false, ...o }), q = a.page, posts = () => a.posts.filter((x) => /account\/delete/.test(x[0])).map((x) => x[1]);
    await q.waitForSelector('.ac-row[data-ac="delete-account"]'); assert.deepEqual(await q.$$eval("a.ac-row", (l) => l.map((x) => x.getAttribute("href"))), ["/privacy", "/terms"], "the stores want both inside the app"); await q.click('.ac-row[data-ac="delete-account"]'); await q.waitForSelector("#cdSetDelOpen"); await q.click("#cdSetDelOpen"); assert.equal(await q.isDisabled("#cdSetDelGo"), true);
    await q.fill("#cdSetDelIn", "delete"); assert.equal(await q.isDisabled("#cdSetDelGo"), true); assert.deepEqual((await misfits(q)).out, []);
    await q.fill("#cdSetDelIn", "DELETE"); await q.click("#cdSetDelGo"); await q.waitForSelector("text=Too many tries"); assert.deepEqual(posts(), [{ confirm: "DELETE" }]);
    fail = false; await q.evaluate(() => { window.Auth.signOut = async () => { sessionStorage.setItem("ended", "1"); return true; }; }); await q.fill("#cdSetDelIn", "DELETE");
    await Promise.all([q.waitForURL(ORIGIN + "/"), q.click("#cdSetDelGo")]); assert.equal(await q.evaluate(() => sessionStorage.getItem("ended")), "1"); assert.deepEqual(a.errors, []); await a.ctx.close();
  }
});

test("PA12 Mate's screen on a phone: once you have control, a row to type into the page, its keys and scrolling (a picture brings no keyboard up); not with a mouse", skip, async () => {
  const { matePage } = await import("./fixtures/mate-page.mjs"), { say } = await import("./fixtures/mate-rig.mjs");
  for (const touch of [true, false]) {
    const x = await matePage(await browser(), { on: false, web: true, width: touch ? 393 : 1280, height: 852, ...(touch ? { ua: IOS_UA, touch, init: shell() } : {}) }), { p } = x, sent = []; let mine = false;
    await p.route(/projects\/gloopy-[^/]*\/screen/, async (q) => {
      const d = q.request().method() === "POST" ? JSON.parse(q.request().postData() || "{}") : null; if (d && "take" in d) mine = d.take; if (d && d.input) sent.push(d.input);
      if (/stream=1/.test(q.request().url())) return q.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return q.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, view: "screen", shot: "/9j/" + "A".repeat(200), hash: "h1", w: 1280, h: 800, control: mine, url: "https://shop.example/", title: "Shop" }) });
    });
    x.r.answer = () => say("Hello."); await p.fill("#gfGloopyApp #cdIn", "hi"); await p.press("#gfGloopyApp #cdIn", "Enter"); await p.waitForFunction(() => /Hello\./.test(document.querySelector("#gfGloopyApp").innerText)); // (its bar comes with the first message)
    if (touch) { await p.tap("#gfGloopyApp #cdPc"); } else await p.click("#cdPc"); await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive");
    if (!touch) assert.equal(await p.locator("#cdWebType").count(), 0);
    else {
      await p.tap("#cdWebType"); await p.fill("#cdWebType", "blue lamp"); await p.tap("#cdWebSend"); await p.tap('[data-web-key="Enter"]'); await p.tap('[data-web-scroll="600"]');
      for (let i = 0; i < 60 && sent.length < 3; i++) await p.waitForTimeout(100);
      assert.deepEqual(sent.map(({ view, ...s }) => s), [{ kind: "type", text: "blue lamp" }, { kind: "key", key: "Enter" }, { kind: "scroll", dy: 600 }]); assert.deepEqual((await misfits(p)).out, []);
      await p.tap("#cdWebGive"); await p.waitForFunction(() => !document.querySelector(".ph-scr")); if (!(await p.locator(".ph-win").count())) await p.tap("#gfGloopyApp #cdPc"); await p.waitForSelector("#cdPcMin");
      await p.evaluate(() => window.gfPhone.back()); await p.waitForFunction(() => !document.querySelector(".ph-win")); assert.equal(await p.locator("#gfGloopyApp #cdIn").isVisible(), true, "the back button hides its window, and stays in the chat");
    }
    assert.deepEqual(x.errors, []); await x.end();
  }
});
