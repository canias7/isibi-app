// CODER'S CHAT PAGE, A MESSAGE THAT DOES NOT GO (2026-12-26): a cloud chat's message that fails gives everything back, and keeps what was typed since.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, openChat, say, seesText, sleep, withChat } from "./chat-harness.mjs";

const opt = { skip: chromium ? false : "no browser here", timeout: 120000 };
const row = (id) => `.gf-item[data-chat="${id}"]`;
const meta = (id, title) => ({ id, name: "c", repo: "", scratch: true, title, branch: "", where: "cloud", mode: "auto", turn: 1, at: Date.now(), status: "idle" });
/** Two cloud chats; a message to the first waits, then answers `status`. */
async function cloud({ p, state }, status = 500, error = "x") {
  const one = meta("p-cloud1", "Cloud one"), two = meta("p-cloud2", "Cloud two");
  state.onApi = async (m, u) => {
    const k = m + " " + u.pathname.replace("/api/coder", "");
    if (k === "GET /projects") return { body: { cloud: true, projects: [one, two] } };
    if (k === "GET /projects/p-cloud1") return { body: { ok: true, project: one, events: [{ at: 5, type: "user", text: "hello" }, { at: 6, type: "done", text: "First cloud" }], queue: [] } };
    if (k === "GET /projects/p-cloud2") return { body: { ok: true, project: two, events: [{ at: 5, type: "done", text: "Second cloud" }], queue: [] } };
    if (k === "PUT /projects/p-cloud1/files") return { body: { ok: true, file: { id: "f1", name: "a.txt", size: 1 } } };
    if (k === "POST /projects/p-cloud1/message") { await sleep(1200); return { status, body: { error } }; }
    if (u.pathname.includes("p-cloud")) return { body: { ok: true, running: false, events: [], project: u.pathname.includes("cloud1") ? one : two } };
    return null;
  };
  await sleep(300); await p.reload(); await p.waitForSelector(row("p-cloud1")); await p.click(row("p-cloud1")); await seesText(p, "First cloud");
  await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(["x"], "a.txt", { type: "text/plain" })); const f = document.querySelector("#cdFile"); f.files = dt.files; f.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.waitForSelector(".cd-file-chip:not(.is-up)");
}

test("H13-30 a cloud message that fails is back in the box with its file, and the words typed meanwhile stay under it", opt, async () => {
  await withChat(() => say("ok"), async (x) => {
    const { p, errors } = x; await cloud(x);
    await p.fill("#cdIn", "first words"); await p.press("#cdIn", "Enter"); await sleep(200); await p.fill("#cdIn", "typed since");
    await seesText(p, "Your message is back in the box"); assert.equal(await p.inputValue("#cdIn"), "first words\n\ntyped since"); assert.equal(await p.locator(".cd-file-chip").count(), 1); assert.deepEqual(errors, []);
  });
});

test("H13-31 the same when another chat was opened before the answer came: that chat's box is not touched", opt, async () => {
  await withChat(() => say("ok"), async (x) => {
    const { p, errors } = x; await cloud(x);
    await p.fill("#cdIn", "first words"); await p.press("#cdIn", "Enter"); await sleep(150); await p.fill("#cdIn", "typed since");
    await p.click(row("p-cloud2")); await seesText(p, "Second cloud"); await sleep(1600); assert.equal(await p.inputValue("#cdIn"), "");
    await p.click(row("p-cloud1")); await seesText(p, "First cloud"); await sleep(200);
    assert.equal(await p.inputValue("#cdIn"), "first words\n\ntyped since"); assert.equal(await p.locator(".cd-file-chip").count(), 1); assert.deepEqual(errors, []);
  });
});

test("H13-32 a reload keeps all of a long draft, and a long pasted text with nothing typed beside it", opt, async () => {
  await withChat(() => say("ok"), async ({ p, errors }) => {
    await openChat(p, "shop", "Fixed"); const long = "word ".repeat(6000).trim();
    await p.fill("#cdIn", long); await p.reload(); await p.waitForFunction((n) => (document.querySelector("#cdIn") || {}).value?.length === n, long.length);
    await p.fill("#cdIn", "");
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "line of text\n".repeat(40)); const i = document.querySelector("#cdIn"); i.focus(); i.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.locator("[data-unpaste]").waitFor(); await p.reload(); await p.locator("[data-unpaste]").waitFor(); assert.deepEqual(errors, []);
  });
});

test("H13-33 signed out while a long message waits: all of it is kept for after sign-in, not its first 4,000 characters", opt, async () => {
  await withChat(() => say("ok"), async ({ p }) => {
    await openChat(p, "shop", "Fixed"); const long = "a".repeat(9000); await p.fill("#cdIn", long);
    const kept = await p.evaluate(async () => { window.Auth.end = () => {}; window.Auth.accessToken = async () => null; window.dispatchEvent(new Event("focus")); document.querySelector("#cdTitleBar").click(); const t = document.querySelector("#cdTitleIn"); t.value = "Other"; t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await new Promise((r) => setTimeout(r, 500)); return (sessionStorage.getItem("gf_ask") || "").length; });
    assert.equal(kept, 9000);
  });
});
