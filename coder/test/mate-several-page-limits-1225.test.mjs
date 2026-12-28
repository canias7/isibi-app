// SEVERAL MATES AT THEIR LIMITS, ON THE PAGE (2026-12-25): the real page in a real browser over the whole real Worker (fixtures/joined.mjs):
// texts too long, names in any letters, the 51st Mate, a full Schedule, a group message at its most, two devices at once; and what the page
// does for a Mate on this computer. Sign-in and the AI are stand-ins. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, joined, sleep } from "./fixtures/joined.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import * as M from "../container/mate-core.mjs";

const skip = chromium ? false : "no browser here", ASTRO = "👩‍🚀", SHOTS = process.env.LIMITS_SHOTS || "";
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: SHOTS + "/" + name + ".png" }); } };
const as = "ana@limits.example";
/** Another device of the same person: straight to the Worker, signed in. */
const api = async (J, path, body) => { const p = J.person(as), r = await J.w.fetch(new Request("https://coder.test/api/coder" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + p.token, "x-coder-proof": await proofFor(J.w.env, "sid-" + p.name), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: r.status, ...(await r.json()) }; };
const names = (p) => p.$$eval("#gfRecents .gls-who b", (l) => l.map((e) => e.textContent));

test("SP1 New Mate: a job over 2,000 characters is kept in the box and said; a name with a joined emoji stays whole in the list, the head and the server; the 51st is refused in the window", { skip, timeout: 110_000 }, async () => {
  const J = await joined(), b = await J.browser();
  try {
    const x = await J.open(b, { as }), { p } = x; p.setDefaultTimeout(15_000); await p.click('.gf-tab[data-agent="gloopy"]');
    const fresh = async () => { await p.click("#glsNew"); await p.click('[data-new="mate"]'); await p.waitForSelector("#glsName"); };
    await fresh(); await p.fill("#glsName", "Rosa " + ASTRO); await p.fill("#glsJob", "x".repeat(2003)); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => document.querySelector(".gls-err").textContent); assert.equal(await p.innerText(".gls-err"), "That is too long: it can be 2,000 characters, and it has 2,003."); assert.equal((await p.inputValue("#glsJob")).length, 2003, "nothing cut"); await shot(p, "1-too-long");
    await p.fill("#glsJob", "Find flights"); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((n) => document.querySelector(".gls-me b")?.textContent === n, "Rosa " + ASTRO); assert.deepEqual(await names(p), ["Rosa " + ASTRO]); await x.see("I'm Rosa " + ASTRO); await shot(p, "2-named");
    const id = J.w.bucket.keys("coder/").map((k) => J.w.bucket.json(k)).find((m) => m && m.kind === "gloopy" && m.name === "Rosa " + ASTRO).id; assert.ok(id);
    // 48 more, made on another device; then two in this window: the last one is one too many.
    const uid = J.person(as).id, one = J.w.bucket.json("coder/" + uid + "/" + id + "/meta.json"); for (let i = 0; i < 48; i++) { const n = "gloopy-chat-" + String(i).padStart(12, "0"); await J.w.bucket.put("coder/" + uid + "/" + n + "/meta.json", JSON.stringify({ ...one, id: n, name: "M" + i, title: "M" + i, at: 1000 + i })); }
    await fresh(); await p.fill("#glsName", "Last"); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => /50 Mates already: delete one first/.test(document.querySelector(".gls-err")?.textContent || "")); assert.equal(await p.inputValue("#glsName"), "Last"); await shot(p, "3-fifty"); await p.keyboard.press("Escape");
    await p.reload(); await p.waitForFunction(() => document.querySelectorAll("#gfRecents .gls-who b").length >= 49); await shot(p, "4-list"); assert.deepEqual(x.errors, []);
  } finally { await b.close(); await J.end(); }
});

test("SP2 Schedule: a task too long is said and kept; the 51st is refused in the window; a switch and a new one from another device at the same moment are both there; a phone fits it", { skip, timeout: 110_000 }, async () => {
  const J = await joined(), b = await J.browser();
  try {
    const x = await J.open(b, { as }), { p } = x; p.setDefaultTimeout(15_000); await p.click('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector("#glsSched"); const uid = J.person(as).id, key = "coder/" + uid + "/gloopy/schedules.json", list = () => J.w.bucket.json(key).items;
    await p.click("#glsSched"); await p.click("#mtsNew"); await p.fill("#glsTask", "y".repeat(2001)); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => /2,000 characters, and it has 2,001/.test(document.querySelector(".gls-dlg .gls-err").textContent)); assert.equal((await p.inputValue("#glsTask")).length, 2001); await shot(p, "5-task");
    await p.fill("#glsTask", "Read me the news " + ASTRO); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".mts-it"); assert.match(list()[0].task, new RegExp("news " + ASTRO));
    const AT = "/projects/gloopy-main/schedules", add = (n) => ({ add: { chat: "gloopy-main", task: "Task " + n, every: "day", time: "09:00", time_zone: "UTC" } });
    await p.click(".mts-it"); await Promise.all([p.click(".mts-open .mts-sw"), ...[1, 2, 3].map((n) => api(J, AT, add(n)))]); for (let i = 0; i < 100 && !(list().length === 4 && list().some((s) => s.paused)); i++) await sleep(50); assert.deepEqual([list().length, list().filter((s) => s.paused).length], [4, 1], "none lost");
    for (let n = 4; n < 50; n++) { const r = await api(J, AT, add(n)); assert.equal(r.status, 200, r.error); }
    await p.keyboard.press("Escape"); await p.click("#mtsNew"); await p.fill("#glsTask", "One more"); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => /50 schedules already/.test(document.querySelector(".gls-dlg .gls-err")?.textContent || "")); await shot(p, "6-full"); await p.keyboard.press("Escape");
    const ph = await J.open(b, { as, size: [390, 844], phone: true, at: "/gloopy" }); await ph.p.waitForSelector("#gfGloopyApp", { state: "attached" }); await ph.p.evaluate(() => { const e = document.querySelector("#glsSched"); e.click(); }); await ph.p.waitForSelector("#mtsNext", { state: "attached" }); await ph.p.waitForSelector(".mts-list li", { state: "attached" }); await ph.p.evaluate(() => document.querySelector("#mtsNext").click()); await ph.p.waitForFunction(() => document.querySelectorAll(".mts-list li").length === 50); assert.ok(await ph.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(ph.p, "7-phone");
  } finally { await b.close(); await J.end(); }
});

test("SP3 a group: a message of 20,000 characters is answered; one past it is refused and stays in the box", { skip, timeout: 110_000 }, async () => {
  const J = await joined(), b = await J.browser(); J.beat();
  try {
    const x = await J.open(b, { as, at: "/gloopy" }), { p } = x; p.setDefaultTimeout(20_000); await p.waitForSelector("#gfGloopyApp .gls-start"); J.ai.answer = (a) => (/STARTww/.test(a.all) && /wEND/.test(a.all) ? "I read all of it." : "Hello.");
    const ids = []; for (const n of ["Ana", "Ben"]) ids.push((await api(J, "/gloopy/chats", { name: n })).project.id); const g = (await api(J, "/gloopy/groups", { name: "😀".repeat(40), members: ids })).group; assert.ok(g.id); await p.reload(); await p.waitForSelector('[data-gl="' + g.id + '"]'); await p.click('[data-gl="' + g.id + '"]'); await p.waitForSelector("#mgIn"); assert.ok((await p.innerText(".mg")).includes("😀".repeat(40))); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const big = "START" + "w".repeat(M.SAY_MAX - 8) + "END", box = "#mgIn"; await p.fill(box, big + "x"); await p.press(box, "Enter"); await p.waitForFunction(() => /over 20,000 characters/.test(document.querySelector(".mg").innerText)); assert.equal((await p.inputValue(box)).length, M.SAY_MAX + 1, "kept in the box"); await shot(p, "8-group-long");
    await p.fill(box, big); await p.press(box, "Enter"); await p.waitForFunction(() => /I read all of it\./.test(document.querySelector(".mg").innerText), null, { timeout: 60_000 }); await shot(p, "9-group");
  } finally { await b.close(); await J.end(); }
});

test("SP4 a Mate on this computer: deleted, what it watched and the link that shared it go too, and nothing of another Mate's", async () => {
  // gloopy-here.js, deleting one.
  const w = { document: { addEventListener() {} }, addEventListener() {}, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, localStorage: { getItem: () => null, setItem() {} } }; w.window = w; vm.createContext(w); vm.runInContext(readFileSync(new URL("../public/gloopy-here.js", import.meta.url), "utf8"), w);
  const calls = []; let S = null; w.gfWatch = { AT: "/projects/gloopy-main/watches" }; S = { projects: [{ id: "local-a", where: "local", folder: "/g", gloopy: { name: "Money", made: 1 } }], localQ: [] };
  const H = w.makeGloopyHere({ S, LT: new Map(), ENDING: new Map(), GH: { on: true, may: true, folder: "/g", allowed: [] }, SCHED: { list: async () => [] }, reattach: async () => {}, saving: () => false, load: async () => {}, isHere: () => true, asking: () => false, goingOut: () => false, known: () => {}, end: async () => {}, gone: () => {}, info: async () => ({}), signin: async () => ({ ok: true }),
    call: async (path, i) => { calls.push([(i && i.method) || "GET", path, i && i.body ? JSON.parse(i.body) : null]); return { status: 200, data: path.endsWith("/watches") && !i ? { ok: true, watches: [{ id: "w1", chat: "local-a" }, { id: "w2", chat: "gloopy-main" }] } : {} }; } });
  assert.deepEqual(JSON.parse(JSON.stringify(await H.remove("local-a"))), { ok: true }); assert.deepEqual(JSON.parse(JSON.stringify(calls.filter((c) => c[2]))), [["POST", "/projects/gloopy-main/watches", { action: "remove", id: "w1" }]]); assert.ok(calls.some((c) => c[0] === "DELETE" && c[1] === "/gloopy/share?chat=local-a"));
});
