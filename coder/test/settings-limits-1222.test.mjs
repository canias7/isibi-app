// SETTINGS AND SIGN-IN AT THEIR LIMITS (2026-12-22; docs/features/settings-accounts-updates.md): two devices and fast switches, odd stored
// values, odd requests, the real settings page over a slow and failing server, a second person in the same browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, skip, site } from "./changes-terminal-harness.mjs";
import { sweepOldChats, DAY_MS } from "../src/coder-retention.mjs";
import { handleSignin } from "../src/coder-signin.mjs";
import { makeTicket } from "../src/coder-auth.mjs";
const R = await import("../src/coder-routes.mjs");

/** A bucket with versions and conditional writes, as R2; `slow`: a pause before each answer. */
function r2(seed = {}, slow = 0) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, { v, e: "e0" }])); let n = 0;
  const nap = () => new Promise((r) => setTimeout(r, slow ? Math.random() * slow : 0));
  return { m, puts: 0, async get(k) { await nap(); const x = m.get(k); return x ? { etag: x.e, httpEtag: '"' + x.e + '"', text: async () => x.v, json: async () => JSON.parse(x.v) } : null; },
    async put(k, v, o = {}) { await nap(); const x = m.get(k), h = o.onlyIf; if (h) { const im = h.get("if-match"), nm = h.get("if-none-match"); if ((im && (!x || im !== '"' + x.e + '"')) || (nm === "*" && x)) return null; } this.puts++; m.set(k, { v: String(v), e: "e" + ++n }); return {}; },
    async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } };
}
const UID = "user-1234567890abcdef", KEY = "coder/" + UID + "/settings.json";
const ENV = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://gofarther.dev", APP_ORIGIN: "https://gofarther.dev" };
const deps = { authUser: async () => ({ id: UID, email: "me@x.y" }), container: () => null };
const go = async (bucket, body) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/settings", body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }), { ...ENV, CODER_BUCKET: bucket }, {}, deps); return { status: r.status, data: await r.json() }; };

test("SL1 two devices, or several switches at once: every change is kept", async () => {
  for (let k = 0; k < 5; k++) {
    const b = r2({}, 4);
    const all = await Promise.all([{ codeMode: true }, { bgHours: 8 }, { suggestOff: true }, { secReview: true }, { keepChats: 90 }, { checkinMin: 30 }].map((prefs) => go(b, { prefs })).concat(go(b, { model: "grok-4.7", effort: "high", pickV: 2 })));
    assert.deepEqual(all.map((x) => x.status), Array(7).fill(200));
    const { prefs: p, pick } = (await go(b)).data;
    assert.deepEqual([p.codeMode, p.bgHours, p.suggestOff, p.secReview, p.keepChats, p.checkinMin, pick.effort], [true, 8, true, true, 90, 30, "high"]);
  }
});

test("SL2 every setting: each value it takes is kept; one past, another kind, empty and huge are refused, and nothing changes", async () => {
  const b = r2();
  const good = { bgHours: R.BG_HOURS, endDetached: [true, false], diskWarnGib: R.DISK_GIB, memWarnGib: R.MEM_GIB, checkinMin: [...R.CHECKIN_MIN], netReads: [...R.NET_READS_VALUES], hookScriptCheck: [false, true], autoOff: [true, false], chatSendMax: [1, 100, 100000], suggestOff: [true, false], codeMode: [true, false],
    showClearContextOnPlanAccept: [true, false], useAutoModeDuringPlan: [false, true], bashEditDiffEnabled: [true, false], secReview: [true, false], browserDefault: [true, false], autoMemoryEnabled: [false, true], pagesWriteApps: [...R.PAGES_WRITE_VALUES], skillListingMaxDescChars: [1, 1536, 100000], mcpOutputTokens: [1000, 1000000], instructionFiles: [...R.INSTRUCTION_FILE_VALUES], keepChats: [7, 30, 90, 365, "forever"] };
  for (const [k, vs] of Object.entries(good)) for (const v of vs) { const x = await go(b, { prefs: { [k]: v } }); assert.equal(x.status, 200, k + " " + v); assert.equal((await go(b)).data.prefs[k], v, k); }
  const before = b.m.get(KEY).v, huge = "x".repeat(200000);
  const bad = { bgHours: [0, 3, 25, -2, null], diskWarnGib: [3, 21], memWarnGib: [3, 9], checkinMin: [0, 4, 61], netReads: ["", "no", null], chatSendMax: [0, 100001, 1.5, "100", null], skillListingMaxDescChars: [0, 100001, "5"], mcpOutputTokens: [999, 1000001, "2000"], keepChats: [0, 8, 366, "7", "Forever", null], instructionFiles: ["", "none"], pagesWriteApps: ["all"], codeMode: ["true", 1, null], secReview: [0], keepChatsAsked: [false] };
  for (const [k, vs] of Object.entries(bad)) for (const v of [...vs, huge, {}, []]) { if (k.endsWith("WarnGib") && Array.isArray(v)) continue; const x = await go(b, { prefs: { [k]: v } }); assert.equal(x.status, 400, k + " " + JSON.stringify(v).slice(0, 40)); assert.ok(x.data.error.length < 300); }
  assert.equal(b.m.get(KEY).v, before);
});

test("SL3 odd stored settings and odd requests never break the page: defaults, not an error", async () => {
  for (const v of ["null", "[]", "5", '"x"', "{}", '{"bgHours":"lots","keepChats":{},"computer":[],"hooks":7,"chatSendMax":-4,"model":9}']) {
    const b = r2({ [KEY]: v }), x = await go(b); assert.equal(x.status, 200, v); assert.equal(x.data.prefs.bgHours, 2); assert.equal(x.data.prefs.keepChats, 30); assert.equal(x.data.prefs.chatSendMax, 100);
    assert.equal((await go(b, { prefs: { codeMode: true } })).status, 200, v); assert.equal((await go(b)).data.prefs.codeMode, true, v);
  }
  for (const body of ["null", "[]", "5", "", "{", '{"prefs":null}', '{"prefs":[]}', '{"prefs":"x"}', '{"model":null}']) assert.equal((await go(r2(), body)).status, 200, body);
});

test("SL4 Keep chats for: a saved time this version doesn't know deletes nothing; a known one works at its edge", async () => {
  const now = Date.now(), chat = (id, days) => ({ id, where: "local", at: now - days * DAY_MS, status: "idle" });
  const list = [chat("old-one", 400), chat("edge-in", 29.9), chat("edge-out", 30.1)], drop = async () => {};
  for (const keepChats of ["7", 5, null, {}, "weekly"]) { const r = await sweepOldChats(r2(), UID, list, { saved: { keepChats, keepChatsAsked: true }, now, drop }); assert.deepEqual([r.deleted, r.keep], [[], "forever"], String(keepChats)); }
  assert.deepEqual((await sweepOldChats(r2(), UID, list, { saved: { keepChats: 30, keepChatsAsked: true }, now, drop })).deleted, ["old-one", "edge-out"]);
  assert.deepEqual((await sweepOldChats(r2(), UID, list, { saved: { keepChatsAsked: true }, now, drop })).deleted, ["old-one", "edge-out"], "none chosen: 30 days");
});

test("SL5 sign-in: an empty request is refused plainly; a code copied with a space or a dash works", async () => {
  const env = { ...ENV, CODER_USERS: "me@test.dev", CODER_BUCKET: r2(), SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "a" }, asked = [];
  const tok = "h." + Buffer.from(JSON.stringify({ session_id: "s1" })).toString("base64url") + ".s";
  const fetchFn = async (u, o) => { asked.push(JSON.parse(o.body)); return new Response(JSON.stringify({ access_token: tok, refresh_token: "r", expires_in: 3600, user: { id: UID, email: "me@test.dev" } })); };
  const post = async (a, body) => { const r = await handleSignin(new Request("https://gofarther.dev/api/auth/" + a, { method: "POST", body }), env, { fetchFn }); return [r.status, await r.json()]; };
  for (const a of ["signin", "verify", "refresh"]) for (const b of ["null", "5", "[]", "{"]) assert.equal((await post(a, b))[0], 400, a + " " + b);
  for (const code of ["123 456", "123-456", " 123456 "]) { const [s, d] = await post("verify", JSON.stringify({ email: "me@test.dev", code, type: "email", ticket: await makeTicket(env, "me@test.dev", "email") })); assert.equal(s, 200, code + JSON.stringify(d)); assert.equal(asked.at(-1).token, "123456"); }
});

// ── The page ──
const DEF = { bgHours: 2, endDetached: true, codeMode: false, secReview: false, suggestOff: false, keepChats: 30, chatSendMax: 100, mcpOutputTokens: 25000, skillListingMaxDescChars: 1536 };
const pageRun = async (o, f) => { const b = await chromium.launch(); try { const s = await site(b, o); await s.p.click("#gfGear"); await s.p.click('.cd-set-item[data-set="settings"]'); await s.p.waitForSelector("#cdSetCodeMode", { state: "attached", timeout: 15000 }); await f(s); assert.deepEqual(s.errors, []); } finally { await b.close(); } };
test("SL6 the page: switches flicked fast over a slow server all stay as flicked and are all saved", skip, async () => {
  const saved = { ...DEF }, got = [];
  await pageRun({ api: async (m, path, body) => { if (path !== "/api/coder/settings") return undefined; if (m === "POST") { await new Promise((r) => setTimeout(r, 250)); got.push(body.prefs); Object.assign(saved, body.prefs); } return { ok: true, prefs: { ...saved } }; } }, async ({ p }) => {
    await p.evaluate(() => { for (const id of ["cdSetCodeMode", "cdSetSecReview", "cdSetSuggest"]) document.getElementById(id).click(); });
    const look = () => p.evaluate(() => ["cdSetCodeMode", "cdSetSecReview", "cdSetSuggest"].map((i) => document.getElementById(i).checked));
    for (let i = 0; i < 8; i++) { await p.waitForTimeout(110); assert.deepEqual(await look(), [true, true, false], "after " + (i + 1) * 110 + " ms"); }
    assert.deepEqual(got, [{ codeMode: true }, { secReview: true }, { suggestOff: true }]);
  });
});
test("SL7 the page: a setting that can't be saved goes back and says so, though another one was saved; what you are typing stays", skip, async () => {
  const saved = { ...DEF };
  await pageRun({ api: async (m, path, body) => { if (path !== "/api/coder/settings") return undefined; if (m === "POST") { await new Promise((r) => setTimeout(r, 200)); if ("codeMode" in body.prefs) return { status: 503, body: { error: "Coder's storage is having trouble. Try again in a minute." } }; Object.assign(saved, body.prefs); } return { ok: true, prefs: { ...saved } }; } }, async ({ p }) => {
    await p.evaluate(() => { document.getElementById("cdSetCodeMode").click(); document.getElementById("cdSetSecReview").click(); });
    await p.focus("#cdSetChatSend"); await p.keyboard.press("ControlOrMeta+A"); await p.keyboard.type("25");
    await p.waitForFunction(() => /storage is having trouble/.test(document.querySelector(".cd-settings").textContent)); await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(() => [document.getElementById("cdSetCodeMode").checked, document.getElementById("cdSetSecReview").checked, document.activeElement.id, document.activeElement.value]), [false, true, "cdSetChatSend", "25"]);
    assert.match(await p.textContent(".cd-settings"), /storage is having trouble/);
    await p.keyboard.press("Tab"); await p.waitForTimeout(500); assert.equal(saved.chatSendMax, 25, "saved when you leave the field");
    await p.focus("#cdSetMcpTokens"); await p.keyboard.press("ControlOrMeta+A"); await p.keyboard.type("5"); await p.keyboard.press("Enter"); await p.waitForTimeout(500);
    assert.equal(await p.inputValue("#cdSetMcpTokens"), "25000", "below the least: the default, shown at once");
    // (A number marked to be typed over, then an answer draws the page again before a key is pressed: it is still typed over.)
    await p.evaluate(() => document.getElementById("cdSetSecReview").click()); await p.focus("#cdSetChatSend"); await p.keyboard.press("ControlOrMeta+A"); await p.evaluate(() => { window.__drawn = document.getElementById("cdSetChatSend"); });
    await p.waitForFunction(() => document.getElementById("cdSetChatSend") !== window.__drawn); await p.keyboard.type("31"); assert.equal(await p.inputValue("#cdSetChatSend"), "31");
    if (process.env.SAC_SHOTS) await p.screenshot({ path: join(process.env.SAC_SHOTS, "settings.png") });
  });
});
test("SL8 the same browser, another person: what the first one had typed when their session ended is not in the second one's box", skip, async () => {
  for (const [me, want] of [["u1", "my private words"], ["u2", ""]]) {
    const b = await chromium.launch(); try {
      const { ctx, errors } = await site(b, {}); const p = await ctx.newPage();
      await p.addInitScript((me) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); sessionStorage.setItem("gf_ask", "my private words"); sessionStorage.setItem("gf_ask_who", "u1"); } let A; Object.defineProperty(window, "Auth", { get: () => A, set: (v) => { A = { ...v, userId: () => me }; } }); }, me);
      await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdSideNew:not([disabled])");
      assert.equal(await p.evaluate(() => window.CoderView._state.draft), want, me); assert.equal(await p.evaluate(() => sessionStorage.getItem("gf_ask_who")), null); assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});
test("SL9 the Memory page: another folder picked before the first one was read: its files never show under the wrong folder", skip, async () => {
  const b = await chromium.launch(); try {
    const { p, errors } = await site(b, {});
    await p.evaluate(() => { const L = window.gofartherDesktop.local, wait = (f) => new Promise((r) => setTimeout(r, f.endsWith("one") ? 900 : 30)); L.memory = async ({ folder }) => { if (window.__slow) await wait(folder); return { ok: true, files: { [folder.endsWith("one") ? "one-note.md" : "two-note.md"]: "x" } }; }; L.instructions = async () => ({ ok: true, personal: null, rules: {}, project: {}, projectRules: {}, links: {} }); });
    await p.evaluate(() => { history.pushState(null, "", "/memory"); window.dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForSelector(".cd-mempage"); await p.waitForTimeout(300);
    await p.click('.cd-mempage [data-tab]:nth-of-type(2)'); await p.waitForTimeout(100); await p.evaluate(() => { window.__slow = true; });
    const pick = async (n) => { await p.click("#cdMemRepo"); await p.waitForSelector('.cd-mempage [data-folder$="/' + n + '"]'); await p.click('.cd-mempage [data-folder$="/' + n + '"]'); };
    await pick("one"); await pick("two"); await p.waitForTimeout(1300);
    const t = await p.textContent(".cd-mempage"); assert.match(t, /Two note/); assert.doesNotMatch(t, /One note/); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
