// A CHAT FOLLOWED WHILE ANOTHER MESSAGE'S JOB TOOK OVER (2026-12-30): the phone was asleep, or the connection was away, when the job it
// followed ended and the next message's began. The page asked for what came after the last step it had, of the wrong job, and the new
// job's first steps stayed out of the chat until it ended.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 60000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

/** What the server does: a running job's own steps by their place in it, and the chat as it was saved before. */
function world(id, mate) {
  const at = Date.now() - 60e3, step = (n, word) => [{ at: at + n * 10, type: "bash", id: "w" + n, tool: "bash", command: "echo " + word, desc: word }, { at: at + n * 10 + 1, type: "result", id: "w" + n, code: 0, output: word }];
  const w = { turn: 1, running: true, saved: [], job: [{ at, type: "user", text: "The first job" }, ...step(1, "alpha"), ...step(2, "bravo")], asked: [] };
  w.next = () => { w.saved = [...w.job, { at: at + 90, type: "done", text: "The first is done." }]; w.turn = 2; w.job = [{ at: at + 100, type: "user", text: "The second job" }, { at: at + 101, type: "text", text: "Starting on charlie." }, ...step(12, "charlie"), ...step(13, "delta"), ...step(14, "echo")]; };
  const project = () => ({ id, title: "Two jobs", name: "Two jobs", ...(mate ? { kind: "gloopy", agent: "gloopy", look: { shape: "drip" } } : { repo: "ana/shop", branch: "main", base: "main", mode: "default" }), status: w.running ? "running" : "idle", turn: w.turn, at });
  w.api = (k, body, u) => {
    if (k === "GET /projects/" + id) return { project: project(), events: w.saved, messages: [], queue: [] };
    if (k === "GET /projects/" + id + "/stream") return [503, {}];
    if (k === "GET /projects/" + id + "/state") { const since = Number(u.searchParams.get("since")) || 0; w.asked.push(since); return { ok: true, running: w.running, events: w.job.slice(since), next: w.job.length, project: project(), queue: [] }; }
    return undefined;
  };
  return w;
}
const away = (p, ms) => p.evaluate(async (ms) => {
  const set = (v) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
  const real = Date.now; set("hidden"); Date.now = () => real() + ms; set("visible"); Date.now = real;
}, ms);

for (const [who, id, start] of [["Coder", "c1", "/?chat=c1"], ["Mate", "gloopy-rosa", "/gloopy?chat=gloopy-rosa"]]) for (const phone of [true, false]) test(who + (phone ? " on a phone" : " on a computer") + ": back in a chat whose next job began meanwhile, every step of both jobs is there, once and in order", skip, async () => {
  const w = world(id, who === "Mate"), g = phoneApi({ answer: w.api });
  const s = await site(await browser(), { start, ready: false, api: async (k, b, u) => g.api(k, b, u), ...(phone ? {} : { width: 1280, height: 900, touch: false }) }), p = s.page;
  await p.waitForFunction(() => /The first job/.test(document.body.innerText), null, { timeout: 20000 });
  for (let i = 0; i < 100 && !w.asked.some((n) => n >= 5); i++) await p.waitForTimeout(100);
  assert.ok(w.asked.some((n) => n >= 5), "it follows the first job from where it is");
  w.next(); await away(p, 20000);
  await p.waitForFunction(() => /The second job/.test(document.body.innerText) && /Starting on charlie/.test(document.body.innerText), null, { timeout: 8000 });
  // (Without the line that says what a Mate does now, which repeats its last words.)
  const t = await p.evaluate(() => { const c = document.querySelector("#cdLog").cloneNode(true); for (const x of c.querySelectorAll(".cd-status")) x.remove(); return c.textContent; }), once = (x) => assert.equal(t.split(x).length - 1, 1, x + "\n" + t.slice(-1500));
  once("The first job"); once("The first is done."); once("The second job"); once("Starting on charlie.");
  assert.ok(t.indexOf("The first is done.") < t.indexOf("The second job"));
  assert.deepEqual(s.errors, []); await s.ctx.close();
});
