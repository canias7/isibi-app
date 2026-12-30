// ADDRESSES ON THE PERSON'S OWN NETWORK IN AUTO (2026-12-22, docs/tool-by-tool.md O-BR1): NW1 which addresses they are, in every spelling;
// NW2 to NW6 the browser's tools (a stand-in pane and a stand-in name lookup: nothing is looked up or opened); NW7 the setting, saved, sent
// and used from the next page opened by a running chat (the real local runner, a scripted model); NW8 the switch and the card on the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as CH from "../container/coder-chrome.mjs";
import * as SF from "../container/coder-browser-safety.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as R from "../src/coder-routes.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { chromium, skip, site } from "./changes-terminal-harness.mjs";
import { cardPage } from "./browser-card-harness.mjs";

const hostOf = (u) => new URL(u).hostname;
test("NW1 which addresses are on the person's own network, in every spelling a browser takes", () => {
  const yes = ["http://192.168.1.1/", "http://10.0.0.5:8080/", "http://172.16.0.1/", "http://172.31.255.254/", "http://169.254.169.254/latest/meta-data/", "http://169.254.7.7/", "http://100.64.0.1/",
    "http://3232235777/", "http://0xc0a80101/", "http://0xC0.0xA8.1.1/", "http://0300.0250.1.1/", "http://192.168.257/", "http://10.1/", "http://2852039166/", "http://192.168.1.1./", "http://localhost@192.168.1.1/", "http://%31%39%32.168.1.1/",
    "http://[fe80::1]/", "http://[fd12:3456::1]/", "http://[fc00::1]/", "http://[fec0::1]/", "http://[::ffff:192.168.1.1]/", "http://[::ffff:c0a8:101]/", "http://[::ffff:0:10.0.0.1]/", "http://[::192.168.0.1]/", "http://[64:ff9b::10.0.0.1]/", "http://[2002:c0a8:0101::1]/",
    "http://printer.local/", "http://nas.local./", "http://router/", "http://PRINTER:631/"];
  for (const u of yes) assert.equal(SF.ownNetworkHost(hostOf(u)), true, u + " " + hostOf(u));
  const no = ["http://localhost:3000/", "http://app.localhost/", "http://127.0.0.1/", "http://127.9.9.9/", "http://2130706433/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://0.0.0.0:3000/", "http://172.32.0.1/", "http://172.15.0.1/", "http://192.169.1.1/", "http://11.0.0.1/", "http://169.253.1.1/", "http://100.128.0.1/", "http://8.8.8.8/", "http://[2606:4700::1111]/", "http://[::ffff:8.8.8.8]/", "https://example.com/", "https://local.example.com/", "https://10.0.0.1.example.com/"];
  for (const u of no) assert.equal(SF.ownNetworkHost(hostOf(u)), false, u + " " + hostOf(u));
});

/** The app's pane: `lead`: what an address really ends up on (a redirect, a page's script). */
function hub(lead = {}) {
  const T = { url: "" }, opened = [];
  const text = () => ({ text: "Did: Opened it\nPage: P\nAddress: " + T.url + "\n\nSECRET PAGE", urls: [T.url] });
  return { T, opened, act: async (a) => { if (a.action === "open") { opened.push(a.url); T.url = lead[a.url] || a.url; } if (a.action === "back") T.url = "http://192.168.1.1/"; return text(); }, running: async () => true, describe: async () => ({ url: T.url, title: "t" }),
    cc: async (op) => (op === "historyUrl" ? { url: "http://192.168.1.1/" } : op === "mouse" ? (T.url = lead.click || T.url, text()) : { ...text(), items: [], total: 0 }), evaluate: async () => ({ result: "SECRET VALUE", urls: [T.url] }), stage: async () => ({}), tabs: async () => ({ tabs: [{ id: 1, url: T.url, title: "Router admin" }], sel: 1, max: 10 }), newTab: async () => ({ tabId: 2 }) };
}
const NAMES = { "intranet.example.com": ["10.1.2.3"], "both.example.com": ["93.184.216.34", "192.168.0.9"], "six.example.com": ["fd00::5"], "example.com": ["93.184.216.34"], "news.example.org": ["2606:4700::1"], "me.example.com": ["127.0.0.1"] };
const run = async (h, name, args, { answers = [], ...ctx } = {}) => {
  const out = [], cards = [], notes = [], rules = [];
  await CH.chromeTool(name, { args, id: "c1", deps: { chrome: h }, emit: (e) => { if (e.type === "note") notes.push(e.text); }, reply: (t) => out.push(t), canAsk: () => true, askOwner: async (c) => { cards.push(c); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.choice === "no" ? "no" : "go"), addRule: (r) => rules.push(r), siteRule: () => ({}), auto: true, allowAll: true,
    lookup: (n, o, cb) => (NAMES[n] ? cb(null, NAMES[n].map((address) => ({ address }))) : cb(Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" }))), ...ctx });
  return { out: String(out[0] || ""), cards, notes, rules };
};
const ROUTER = "http://192.168.1.1/";

test("NW2 Auto asks before such an address, with the line that says why, on the usual card; No opens nothing; with nobody to answer it is refused", async () => {
  for (const u of [ROUTER, "http://3232235777/", "http://[::ffff:10.0.0.1]/", "http://169.254.169.254/", "http://printer.local/", "http://router/", "https://intranet.example.com/", "https://both.example.com/", "https://six.example.com/"]) {
    let h = hub(), r = await run(h, "navigate", { url: u });
    assert.deepEqual([r.cards.map((c) => c.tool), h.opened], [["browser_site"], []], u);
    assert.equal(r.cards[0].ownNet, true); assert.equal(r.cards[0].forChat, undefined, "its Allow is not kept"); assert.match(r.cards[0].why, /is on your own network, like a router, a printer or a camera, so Coder asks first\.$/);
    h = hub(); r = await run(h, "navigate", { url: u }, { canAsk: () => false });
    assert.deepEqual([r.cards.length, h.opened.length], [0, 0], u); assert.match(r.out, /^error: Permission to use .* was not given/);
    h = hub(); r = await run(h, "navigate", { url: u }, { answers: [{ choice: "yes" }] });
    assert.equal(h.opened.length, 1, u); assert.equal(r.cards.length, 1); assert.match(r.out, /SECRET PAGE/);
  }
  // A Yes is that page; its steps don't ask again, opening it once more does.
  const h = hub(); await run(h, "navigate", { url: ROUTER }, { answers: [{ choice: "yes" }] });
  assert.equal((await run(h, "get_page_text", {})).cards.length, 0); assert.equal((await run(h, "navigate", { url: ROUTER })).cards.length, 1);
  // (In Manual too, where every new site asks: an ordinary one once for the chat, this one each time. With the setting off it is an ordinary one.)
  const man = async (ask) => { const m = hub(), n = []; for (const u of [ROUTER, ROUTER, "https://example.com/a", "https://example.com/b"]) n.push((await run(m, "navigate", { url: u }, { auto: false, allowAll: false, ownNetAsk: () => ask, answers: [{ choice: "yes" }] })).cards.length); return n; };
  assert.deepEqual(await man(true), [1, 1, 1, 0]); assert.deepEqual(await man(false), [1, 0, 1, 0]);
});

test("NW3 not asked: this computer's own addresses, other sites, a name that doesn't resolve; the person's own allow rule; Bypass; the setting off. A deny rule still refuses", async () => {
  for (const u of ["localhost:3000", "http://127.0.0.1:8080/", "http://127.4.5.6/", "http://[::1]:3000/", "http://2130706433/", "https://me.example.com/", "https://example.com/", "https://news.example.org/", "https://nowhere.example.com/"]) { const h = hub(), r = await run(h, "navigate", { url: u }); assert.deepEqual([r.cards.length, h.opened.length], [0, 1], u); }
  const rule = (verdict) => ({ siteRule: () => ({ verdict, rule: "Browser(domain:192.168.1.1)" }) });
  assert.equal((await run(hub(), "navigate", { url: ROUTER }, rule("allow"))).cards.length, 0);
  assert.equal((await run(hub(), "navigate", { url: ROUTER }, { auto: false, bypass: true })).cards.length, 0);
  assert.equal((await run(hub(), "navigate", { url: ROUTER }, { ownNetAsk: () => false })).cards.length, 0);
  { const r = await run(hub(), "navigate", { url: ROUTER }, { ...rule("deny"), ownNetAsk: () => false }); assert.match(r.out, /blocks 192\.168\.1\.1/); }
  // A setting that can't be read counts as on.
  for (const ownNetAsk of [() => { throw new Error("x"); }, () => undefined, () => null, undefined]) assert.equal((await run(hub(), "navigate", { url: ROUTER }, { ownNetAsk })).cards.length, 1);
  // Always allow on the card is saved, and stands.
  const h = hub(), r = await run(h, "navigate", { url: ROUTER }, { answers: [{ choice: "forever" }] });
  assert.deepEqual(r.rules, ["Browser(domain:192.168.1.1)"]); assert.equal((await run(h, "navigate", { url: ROUTER })).cards.length, 0);
});

test("NW4 a redirect, a link or a page's script that leads there: nothing of the page is given, and the next step on it asks", async () => {
  for (const [lead, step] of [[{ "https://example.com/": ROUTER }, ["navigate", { url: "https://example.com/" }]], [{ "https://example.com/": "https://intranet.example.com/" }, ["navigate", { url: "https://example.com/" }]], [{ click: "http://router/" }, ["computer", { action: "left_click", coordinate: [5, 5] }]]]) {
    const h = hub(lead); if (lead.click) await run(h, "navigate", { url: "https://example.com/" });
    let r = await run(h, ...step);
    assert.doesNotMatch(r.out, /SECRET/); assert.match(r.out, /on the owner's own network, which they have not allowed/); assert.equal(r.notes.length <= 1, true);
    r = await run(h, "get_page_text", {}); assert.equal(r.cards.length, 1); assert.doesNotMatch(r.out, /SECRET/);
    r = await run(h, "javascript_tool", { action: "javascript_exec", text: "1" }); assert.equal(r.cards.length, 1); assert.doesNotMatch(r.out, /SECRET/);
    r = await run(h, "tabs_context_mcp", {}); assert.doesNotMatch(r.out, /Router admin/);
    r = await run(h, "get_page_text", {}, { answers: [{ choice: "yes" }] }); assert.match(r.out, /SECRET PAGE/);
  }
  // Back to one asks as well.
  const h = hub(); await run(h, "navigate", { url: "https://example.com/" }); assert.equal((await run(h, "navigate", { url: "back" })).cards.length, 1);
});

test("NW5 request_access, a plan and a batch ask too; a plan the person approved lets the site in", async () => {
  let r = await run(hub(), "request_access", { url: ROUTER });
  assert.equal(r.cards[0].tool, "browser_access"); assert.equal(r.cards[0].ownNet, true); assert.match(r.cards[0].why, /own network/);
  let h = hub(); r = await run(h, "update_plan", { domains: ["example.com", "192.168.1.1"], approach: ["look"] });
  assert.equal(r.cards[0].tool, "browser_plan"); assert.match(r.cards[0].why, /^192\.168\.1\.1 is on your own network/);
  h = hub(); await run(h, "update_plan", { domains: ["192.168.1.1"], approach: ["look"] }, { answers: [{ choice: "yes" }] });
  assert.equal((await run(h, "navigate", { url: ROUTER })).cards.length, 0);
  h = hub(); r = await run(h, "browser_batch", { actions: [{ name: "navigate", input: { url: "https://example.com/" } }, { name: "navigate", input: { url: ROUTER } }] });
  assert.equal(r.cards.length, 1); assert.deepEqual(h.opened, ["https://example.com/"]);
});

test("NW6 Auto's own yes doesn't stand once the setting is on again, or once a name leads inside", async () => {
  let on = false; const h = hub(), ownNetAsk = () => on;
  assert.equal((await run(h, "navigate", { url: ROUTER }, { ownNetAsk })).cards.length, 0);
  on = true; assert.equal((await run(h, "navigate", { url: ROUTER }, { ownNetAsk })).cards.length, 1);
  // (Rebinding: the name answers with another address the next time.)
  const T = Date.now; let at = T(), ip = "93.184.216.34"; Date.now = () => at;
  try {
    const h2 = hub(), lookup = (n, o, cb) => cb(null, [{ address: ip }]);
    assert.equal((await run(h2, "navigate", { url: "https://turn.example.com/" }, { lookup })).cards.length, 0);
    ip = "192.168.1.1"; at += 6000;
    const r = await run(h2, "get_page_text", {}, { lookup }); assert.equal(r.cards.length, 1); assert.doesNotMatch(r.out, /SECRET/);
  } finally { Date.now = T; }
});

test("NW7 the setting: on unless saved off, sent to a chat only when off, and changed in a running chat from the next page it opens; a project's file changes nothing", { timeout: 60000 }, async () => {
  assert.equal(R.prefsOf({}).ownNetAsk, true); assert.equal(R.prefsOf({ ownNetAsk: "no" }).ownNetAsk, true); assert.equal(R.prefsOf({ ownNetAsk: false }).ownNetAsk, false);
  assert.match(R.prefsChange({}, { ownNetAsk: 1 }).error, /on or off/); assert.equal(R.prefsChange({ ownNetAsk: false }, { codeMode: true }).prefs.ownNetAsk, false);
  assert.equal(R.machinePrefs({}).ownNetAskOff, undefined); assert.equal(R.machinePrefs({ ownNetAsk: false }).ownNetAskOff, true);
  for (const l of [R.LOCAL_ACCOUNT_PREFS, RUN.ACCOUNT_PREFS]) assert.ok(l.includes("ownNetAskOff"));
  const top = realpathSync(mkdtempSync(join(tmpdir(), "nw7-"))), home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(proj, ".coder"), { recursive: true });
  writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify({ ownNetAsk: false, ownNetAskOff: true, prefs: { ownNetAskOff: true } }));
  const say = (c, calls) => ({ message: { role: "assistant", content: c, ...(calls ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const nav = () => say("", [{ id: "n" + Math.random(), type: "function", function: { name: "navigate", arguments: JSON.stringify({ url: ROUTER }) } }]);
  let queue = []; const h = hub();
  const r = await RUN.makeLocalRunner({ folder: proj, home, login: {}, browser: h, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux",
    send: async (q) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(q.messages || []))) return say('{"decision":"allow"}'); if (!(q.tools || []).length) return say("ok"); const x = queue.shift(); return typeof x === "function" ? x() : x || say("Done."); } });
  S.setLocalSandbox(null);
  const project = "local-nw7", state = async () => (await r.call("GET", "/state?project=" + project + "&since=0")).body;
  const turn = async (steps, prefs) => { queue = steps; const n0 = ((await state().catch(() => null)) || { events: [] }).events || [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode: "auto", rules: { allow: [], toolsPage: { ...startingChoices() } }, account: { prefs } }); assert.equal(t.status, 200, JSON.stringify(t.body));
    const answered = new Set(); let st = null, cards = 0;
    for (let k = 0; k < 900; k++) { st = await state(); for (const e of (st.events || [])) if (e.type === "permission" && !answered.has(e.pid) && !(st.events || []).some((x) => x.type === "permanswer" && x.pid === e.pid)) { answered.add(e.pid); cards++; await r.call("POST", "/answer", { project, pid: e.pid, choice: "yes" }); } if (st.result) break; await new Promise((ok) => setTimeout(ok, 15)); }
    assert.ok(st.result, "it ended"); return cards; };
  try {
    assert.equal(await turn([nav()], {}), 1, "on, though the project's file says off");
    assert.equal(await turn([nav()], { ownNetAskOff: true }), 0, "off");
    const flip = (on) => async () => { const x = await r.call("POST", "/rules", { project, ownNetAsk: on }); assert.equal(x.body.ok, true, JSON.stringify(x.body)); return nav(); };
    assert.equal(await turn([nav(), flip(true), flip(false)], { ownNetAskOff: true }), 1, "off, then on (one card), then off again, in one turn");
  } finally { await r.close().catch(() => {}); rmSync(top, { recursive: true, force: true }); }
});

const SHOTS = process.env.NETWORK_SHOTS || "";
test("NW8 the page: the switch in Settings, General, on by default, saved at once, back when it can't be; the card says why", skip, async () => {
  for (const theme of ["light", "dark"]) {
    const b = await chromium.launch();
    try {
      const got = []; let fail = false, prefs = {};
      const { p, errors } = await site(b, { theme, size: { width: 1200, height: 900 }, api: async (m, path, body) => { if (path !== "/api/coder/settings") return undefined; if (m === "POST") { if (fail) return { status: 503, body: { error: "Not saved." } }; got.push(body.prefs); prefs = { ...prefs, ...body.prefs }; } return { prefs }; } });
      await p.click("#gfGear"); await p.click('.ac-row[data-ac="settings"]'); await p.waitForSelector("#cdSetOwnNet", { state: "attached" });
      const look = () => p.$eval("#cdSetOwnNet", (e) => [e.checked, e.getAttribute("role"), e.closest("label").innerText.replace(/\s+/g, " ").trim()]);
      const words = "Ask before opening addresses on your own network Like your router, printers and cameras. Your own site on localhost always opens.";
      assert.deepEqual(await look(), [true, "switch", words]);
      if (SHOTS) { const cdp = await p.context().newCDPSession(p); await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 2, mobile: false }); const el = p.locator("label:has(#cdSetOwnNet)"); await el.scrollIntoViewIfNeeded(); const r = await el.boundingBox(); await p.screenshot({ path: join(SHOTS, "network-switch-" + theme + ".png"), clip: { x: r.x - 24, y: r.y - 110, width: r.width + 48, height: r.height + 220 } }); }
      await p.focus("#cdSetOwnNet"); await p.keyboard.press("Space");
      await p.waitForFunction(() => /from the next page it opens/.test(document.body.innerText)); assert.deepEqual(got, [{ ownNetAsk: false }]); assert.equal((await look())[0], false);
      fail = true; await p.click("#cdSetOwnNet"); await p.waitForFunction(() => /Not saved/.test(document.body.innerText)); assert.equal((await look())[0], false);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test("NW9 the card on the page says it is on the person's own network; an ordinary site's card is as it was", skip, async () => {
  const b = await chromium.launch();
  try {
    const card = (more) => ({ tool: "browser_site", what: "x", why: "Coder's browser would open it for the first time in this chat.", ...more });
    for (const [e, want] of [[card({ site: "192.168.1.1", url: "http://192.168.1.1/", ownNet: true, why: "192.168.1.1 is on your own network, like a router, a printer or a camera, so Coder asks first." }), true], [card({ site: "example.com", url: "https://example.com/", forChat: true }), false]]) {
      const { p, errors, answers } = await cardPage(b, e, { scale: SHOTS ? 2 : 1, text: "Open it" });
      const t = await p.$eval(".cd-pl", (x) => x.innerText.replace(/\s+/g, " "));
      assert.ok(t.startsWith("Open " + e.site + "?") && t.includes(e.url), t); assert.equal(/Allow is for this site/.test(t), !!e.forChat, t); assert.equal(/on your own network, like a router/.test(t), want, t);
      if (SHOTS && want) { await p.waitForTimeout(300); await p.locator(".cd-pl").first().screenshot({ path: join(SHOTS, "network-card.png") }); }
      await p.getByRole("button", { name: "Allow", exact: true }).first().click(); await p.waitForFunction(() => window.__answers.length === 1); assert.equal((await answers())[0].choice, "yes");
      assert.deepEqual(errors, []); await p.context().close();
    }
  } finally { await b.close(); }
});
