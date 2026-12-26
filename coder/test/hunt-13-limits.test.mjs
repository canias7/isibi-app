// CODER'S CHAT PAGE AT ITS LIMITS, on the real page (2026-12-26): what goes over one is said, and nothing written is lost or cut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, openChat, say, seesText, sleep, waitFor, withChat } from "./chat-harness.mjs";
import { commentsText } from "../src/coder-routes.mjs";

const opt = { skip: chromium ? false : "no browser here", timeout: 150000 };
const row = (id) => `.gf-item[data-chat="${id}"]`;
const run = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); await sleep(350); };
/** One cloud chat, `ev` its steps, `over` its other answers. */
async function cloud({ p, state }, ev, over, extra) {
  const meta = { id: "p-cloud1", name: "c", repo: "ana/shop", title: "Cloud one", base: "main", branch: "coder/one", where: "cloud", mode: "auto", turn: 1, at: Date.now(), status: "idle", ...extra };
  state.onApi = async (m, u, body) => {
    const k = m + " " + u.pathname.replace("/api/coder/projects", ""), o = over && (await over(k, body));
    if (o) return o;
    if (k === "GET ") return { body: { cloud: true, projects: [meta] } };
    if (k === "GET /p-cloud1") return { body: { ok: true, project: meta, events: ev, queue: [] } };
    return k.includes("p-cloud1") ? { body: { ok: true, running: false, events: [], project: meta } } : null;
  };
  await sleep(300); await p.reload(); await p.waitForSelector(row("p-cloud1")); await p.click(row("p-cloud1")); await seesText(p, "First cloud");
}
const done = [{ at: 5, type: "user", text: "hello" }, { at: 6, type: "done", text: "First cloud" }];

test("H13-40 a goal of 4,000 characters is set; one more is said and is back in the box, whole; so is one the server did not take", opt, async () => {
  await withChat(() => say("ok"), async ({ p, asked, state, errors }) => {
    await openChat(p, "shop", "Fixed");
    await run(p, "/goal " + "g".repeat(4001)); await seesText(p, "up to 4,000 characters (this one has 4,001)"); assert.equal((await p.inputValue("#cdIn")).length, 4007);
    state.onApi = async (m, u) => (/\/goal$/.test(u.pathname) ? { status: 500, body: { error: "The goal could not be saved." } } : null);
    await run(p, "/goal " + "h".repeat(4000)); await seesText(p, "The goal could not be saved."); assert.equal((await p.inputValue("#cdIn")).length, 4006); assert.deepEqual(errors, []);
  });
});

test("H13-41 deleting the open chat never opens an archived one: a new chat instead", opt, async () => {
  await withChat(() => say("ok"), async ({ p, SHOP, BLOG, chats, errors }) => {
    chats.get(BLOG).meta.archived = Date.now(); await p.reload(); await openChat(p, "shop", "Fixed");
    await p.hover(row(SHOP)); await p.click(`[data-rowmenu="${SHOP}"]`); await p.locator(".gf-rowmenu [role=menuitem]", { hasText: "Delete" }).click(); await p.locator(".cd-sure button, [role=dialog] button", { hasText: "Delete" }).last().click();
    await p.locator("#cdNlIn").waitFor(); assert.deepEqual(errors, []);
  });
});

test("H13-42 comments on the changes: 20 go with one message; the 21st is refused with its words still there, as the server reads 20", opt, async () => {
  const c = (n) => Array.from({ length: n }, (_, i) => ({ file: "a.js", line: 1, quote: "x", text: "note " + i })); assert.equal(commentsText(c(21)).split("\n").length, 21, "a heading and 20");
  await withChat(() => say("ok"), async (x) => {
    const { p, errors } = x;
    await cloud(x, done, (k) => (k === "GET /p-cloud1/changes" ? { body: { ok: true, files: [{ path: "a.js", add: 1, del: 0, patch: "@@ -0,0 +1 @@\n+one" }], add: 1, del: 0 } } : null));
    await p.evaluate(() => { for (const b of document.querySelectorAll("#cdDiff, #cdChanges, [data-changes]")) { b.click(); break; } }); if (!(await p.locator(".cd-file").count())) await run(p, "/diff");
    await p.locator(".cd-file").first().waitFor(); await p.evaluate(() => { document.querySelector(".cd-file").open = true; });
    for (let i = 1; i <= 21; i++) { await p.locator(".cd-dl[data-line]").first().click(); await p.fill("#cdCommentIn", "note " + i); await p.press("#cdCommentIn", "Enter"); }
    await seesText(p, "At most 20 comments with one message."); assert.equal(await p.locator("[data-uncomment]").count(), 20); assert.equal(await p.locator("#cdCommentIn").inputValue(), "note 21"); assert.deepEqual(errors, []);
  });
});

test("H13-43 a reply to a waiting card: 2,000 characters go whole, 2,001 are refused and stay in the box", opt, async () => {
  await withChat(() => say("ok"), async (x) => {
    const { p, asked, errors } = x, said = [];
    await cloud(x, [...done, { at: 7, type: "permission", pid: "pq1", tool: "bash", command: "ls", desc: "List" }], (k, b) => { if (/\/answer$/.test(k)) { said.push(b); return { body: { ok: true } }; } return null; }, { status: "waiting", parked: { kind: "permission", pid: "pq1" } });
    await run(p, "n".repeat(2001)); await seesText(p, "up to 2,000 characters. This one has 2,001."); assert.equal((await p.inputValue("#cdIn")).length, 2001); assert.equal(said.length, 0);
    await run(p, "n".repeat(2000)); await waitFor(() => said.length === 1); assert.equal(said[0].comment.length, 2000); assert.deepEqual(errors, []);
  });
});

test("H13-44 a cloud message the server finds too long is said as a sentence, and is back in the box whole", opt, async () => {
  await withChat(() => say("ok"), async (x) => {
    const { p, errors } = x;
    await cloud(x, done, (k) => (k === "POST /p-cloud1/message" ? { status: 413, body: { error: "The message is over 20,000 characters. Send it in parts, or attach it as a file." } } : null));
    await run(p, "m".repeat(20001)); await seesText(p, "The message is over 20,000 characters. Send it in parts, or attach it as a file. Your message is back in the box."); assert.equal((await p.inputValue("#cdIn")).length, 20001); assert.deepEqual(errors, []);
  });
});

test("H13-45 at the limits of the box: 4 pictures, 20 files, 25 MB a file, 1,000 characters and 20 lines pasted, an 80-character name", opt, async () => {
  await withChat(() => say("ok"), async ({ p, SHOP, chats, errors }) => {
    await openChat(p, "shop", "Fixed");
    const add = (n, pic, size) => p.evaluate(async ([n, pic, size]) => { const dt = new DataTransfer(), c = document.createElement("canvas"); c.width = c.height = 9; const b = pic ? await new Promise((r) => c.toBlob(r)) : new Uint8Array(size); for (let i = 0; i < n; i++) dt.items.add(new File([b], "f" + i + (pic ? ".png" : ".bin"), { type: pic ? "image/png" : "application/octet-stream" })); const f = document.querySelector("#cdFile"); f.files = dt.files; f.dispatchEvent(new Event("change", { bubbles: true })); }, [n, pic, size]);
    const has = (s, n) => p.waitForFunction(([s, n]) => document.querySelectorAll(s).length === n, [s, n]);
    await add(1, false, 25 * 1024 * 1024 + 1); await seesText(p, "f0.bin is over 25 MB."); await has(".cd-file-chip", 0);
    await add(1, false, 25 * 1024 * 1024); await has(".cd-file-chip", 1); await add(19, false, 3); await has(".cd-file-chip", 20); await add(1, false, 3); await seesText(p, "At most 20 files with one message."); await has(".cd-file-chip", 20);
    await add(4, true); await has(".cd-pic img", 4); await add(1, true); await seesText(p, "At most 4 pictures a message."); await has(".cd-pic img", 4);
    let chips = 0;
    for (const [t, chip] of [["a".repeat(1000), 0], ["a".repeat(1001), 1], ["a\n".repeat(19) + "a", 0], ["a\n".repeat(20) + "a", 1]]) { await p.evaluate((t) => { const dt = new DataTransfer(); dt.setData("text/plain", t); const i = document.querySelector("#cdIn"); i.focus(); i.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, t); chips += chip; await has("[data-unpaste]", chips); }
    await run(p, "/rename " + "長".repeat(81)); await waitFor(() => [...chats.get(SHOP).meta.title].length === 80); assert.deepEqual(errors, []);
  });
});
