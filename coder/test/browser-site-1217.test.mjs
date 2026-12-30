// 2026-12-17, from the live full test of Coder's browser tools in the desktop app (Manual mode, Grok): every new site showed
// two cards (the Permissions page's "Coder asks navigate" and then the site's own), both again at the next page of the same
// site, the first even for the project's own localhost preview; form_input on a checkbox typed "true" into another field;
// file_upload put one file at a time; gif_creator had nowhere to keep its frames in the Browser pane. No model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import * as CH from "../container/coder-chrome.mjs";
import { applyToolChoices, toolChoiceSets, TOOL_ROWS } from "../container/coder-toolchoices.mjs";
import { makePaneHub } from "../container/coder-local.mjs";
import { gifRecorder } from "../container/coder-gif.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const hubAt = (where = { url: "about:blank" }, el = null) => {
  const seen = [];
  return {
    seen, where,
    act: async (a, lane = 0) => { seen.push({ ...a, lane }); if (a.action === "open") where.url = CH.navTarget(a.url); return { text: "Did: x\nPage: x" }; },
    running: async () => true,
    describe: async (ref) => ({ url: where.url, title: "", ...(ref && el ? { element: el } : {}) }),
    stage: async (x) => { seen.push({ stage: x.name }); return { staged: "u" + String(seen.length).padStart(12, "0") }; },
    cc: async (op, a, lane) => { seen.push({ op, ...a, lane }); if (op === "elInfo") return el; return { text: "Did: y\nPage: y" }; },
  };
};
const run = async (hub, name, args, { answers = [], ctx = {}, st } = {}) => {
  const out = [], cards = [], events = [];
  await CH.chromeTool(name, { args, id: "c" + Math.random(), deps: { chrome: hub }, emit: (e) => events.push(e), reply: (t) => out.push(t), canAsk: () => true,
    askOwner: async (card) => { cards.push(card); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.choice === "stop" ? "stop" : a.choice === "no" ? (a.comment ? "said" : "no") : "go"), siteRule: () => ({ verdict: "", rule: "" }), ...ctx });
  return { out: out[0] || "", cards, events };
};

test("BS1 the Permissions page's Browser row on Ask adds no card of its own (one per new site, the site's); Never still takes the tools out", () => {
  const row = TOOL_ROWS.find((r) => r.id === "browser");
  assert.equal(row.perSite, true);
  assert.equal(row.def, "ask");
  assert.match(row.tip, /With Ask, Coder asks before it uses a site you haven't allowed: Yes opens that page, No stops it\. Always allow, or a Browser\(domain:\.\.\.\) rule on your Permission rules page, stops the asking\. Your local dev servers and project files never ask\./);
  const manual = applyToolChoices({ allow: [], ask: [], deny: [] }, {}, { starting: true });
  const picked = toolChoiceSets(manual);
  for (const n of ["navigate", "computer", "form_input", "javascript_tool", "preview_start", "browser_batch"]) {
    assert.ok(!picked.ask.has(n), n + " gets no Ask of its own");
    assert.ok(!(manual.ask || []).includes(n), n + " no ask rule");
  }
  const never = toolChoiceSets(applyToolChoices({}, { browser: "deny" }));
  assert.ok(never.deny.has("navigate") || (applyToolChoices({}, { browser: "deny" }).deny || []).includes("navigate"), "Never refuses");
  // (A site rule its card saves, Browser(domain:…), does not set the row aside.)
  const kept = toolChoiceSets(applyToolChoices({ allow: ["Browser(domain:example.com)"] }, { browser: "deny" }));
  assert.ok(kept.deny.has("navigate") || (applyToolChoices({ allow: ["Browser(domain:example.com)"] }, { browser: "deny" }).deny || []).includes("navigate"));
});

test("BS2 one card for a site not allowed, Yes or No only (the owner, 2026-12-17); Yes is that site in this chat since 2026-12-30 (ask-site-1230), that page before; localhost never asks; Always allow on the Permissions page or a site rule stops the asking", async () => {
  const hub = hubAt();
  let x = await run(hub, "navigate", { url: "http://localhost:8765/page2.html" });
  assert.equal(x.cards.length, 0, "the project's own preview");
  x = await run(hub, "navigate", { url: "https://example.com" }, { answers: [{ choice: "yes" }] });
  assert.deepEqual(x.cards.map((c) => c.tool), ["browser_site"], "one card");
  assert.equal(x.cards[0].site, "example.com");
  x = await run(hub, "read_page", {});
  assert.equal(x.cards.length, 0, "read-only steps on the page allowed don't ask");
  x = await run(hub, "computer", { action: "left_click", ref: "e1" });
  assert.equal(x.cards.length, 0, "nor acting steps");
  x = await run(hub, "navigate", { url: "https://example.com/more" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 0, "another page of it");
  x = await run(hub, "navigate", { url: "https://www.example.com/" }, { answers: [{ choice: "no" }] });
  assert.equal(x.cards.length, 1, "another name is another site");
  // (Even an answer of "always" from an old card is that page only.)
  x = await run(hub, "navigate", { url: "https://old.test" }, { answers: [{ choice: "always" }] });
  x = await run(hub, "navigate", { url: "https://old.test/2" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 1);
  // (The Permissions page's Browser row on Always allow: no card; a financial site still asks; a rule's deny still refuses.)
  x = await run(hub, "navigate", { url: "https://any.test" }, { ctx: { allowAll: true } });
  assert.equal(x.cards.length, 0);
  x = await run(hub, "read_page", {}, { ctx: { allowAll: true } });
  assert.equal(x.cards.length, 0);
  x = await run(hub, "navigate", { url: "https://www.paypal.com" }, { ctx: { allowAll: true }, answers: [{ choice: "no" }] });
  assert.equal(x.cards.length, 1, "financial sites still ask");
  x = await run(hub, "navigate", { url: "https://bad.test" }, { ctx: { allowAll: true, siteRule: () => ({ verdict: "deny", rule: "Browser(domain:bad.test)" }) } });
  assert.match(x.out, /blocks bad\.test/);
  // (A Browser(domain:…) allow rule: no card.)
  x = await run(hub, "navigate", { url: "https://ruled.test" }, { ctx: { siteRule: () => ({ verdict: "allow", rule: "Browser(domain:ruled.test)" }) } });
  assert.equal(x.cards.length, 0);
  const JS = read("public/coder.js");
  assert.doesNotMatch(JS, /Allow for this chat'\]/);
  assert.match(read("container/coder-agent.mjs"), /allowAll: pickedFor\(picked\.allow, "navigate"\),/);
});

test("BS3 Allow covers the site Coder opened, its other pages too; a click that led to a site not allowed asks before the next step", async () => {
  const hub = hubAt();
  let x = await run(hub, "navigate", { url: "https://once.test/a" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 1);
  for (const [n, a] of [["read_page", {}], ["find", { query: "x" }], ["computer", { action: "screenshot" }], ["javascript_tool", { text: "1" }]]) {
    x = await run(hub, n, a);
    assert.equal(x.cards.length, 0, n + " on the page allowed");
  }
  x = await run(hub, "navigate", { url: "https://once.test/b" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 0, "another page of the site, in this chat");
  // (A click took the page to a site not allowed: the next step asks, saying so; No stops the step.)
  hub.where.url = "https://elsewhere.test/x";
  x = await run(hub, "get_page_text", {}, { answers: [{ choice: "no" }] });
  assert.equal(x.cards.length, 1);
  assert.equal(x.cards[0].onPage, true);
  assert.equal(x.cards[0].site, "elsewhere.test");
  assert.match(x.cards[0].why, /now on elsewhere\.test, which you haven't allowed in this chat/);
  assert.ok(!hub.seen.some((s) => s.op === "text"), "the page was not read");
  // (Auto: no card, as before.)
  hub.where.url = "https://auto.test/";
  x = await run(hub, "read_page", {}, { ctx: { auto: true } });
  assert.equal(x.cards.length, 0);
  // (Local pages and files never ask.)
  for (const u of ["http://127.0.0.1:3000/", "file:///tmp/a.html", "about:blank"]) { hub.where.url = u; x = await run(hub, "read_page", {}); assert.equal(x.cards.length, 0, u); }
  const JS = read("public/coder.js");
  assert.match(JS, /ask: \(e\.onPage \? 'Let Coder use ' : 'Let Coder open '\)/);
});

test("BS4 form_input: a checkbox is set by the browser's formInput with true, never typed; the cloud browser's fallback", async () => {
  let hub = hubAt({ url: "http://localhost:1/" }, { tag: "input", type: "checkbox", role: "", name: "I agree" });
  let x = await run(hub, "form_input", { ref: "e5", value: true });
  assert.deepEqual(hub.seen.filter((s) => s.op === "formInput"), [{ op: "formInput", ref: "e5", value: true, lane: 0 }]);
  assert.ok(!hub.seen.some((s) => s.action === "type"), "never typed");
  // (The cloud's browser has no formInput step: a select is chosen, text typed, a checkbox refused with what to do.)
  hub = hubAt({ url: "http://localhost:1/" }, { tag: "input", type: "checkbox" });
  hub.cc = async (op) => { if (op === "formInput") throw new Error("no such step: formInput"); return null; };
  x = await run(hub, "form_input", { ref: "e5", value: true });
  assert.match(x.out, /can't tick boxes with form_input: click e5 with computer left_click/);
  hub = hubAt({ url: "http://localhost:1/" }, { tag: "select" });
  hub.cc = async (op) => { if (op === "formInput") throw new Error("no such step: formInput"); return null; };
  await run(hub, "form_input", { ref: "e6", value: "Green" });
  assert.deepEqual(hub.seen.at(-1), { action: "select", ref: "e6", option: "Green", lane: 0 });
  const t = CH.CHROME_TOOLS.find((f) => f.function.name === "form_input").function.description;
  assert.match(t, /a checkbox or radio button true \(ticked\) or false/);
});

test("BS5 file_upload sends every file in one step (stagedAll)", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = mkdtempSync(join(tmpdir(), "bs5-"));
  writeFileSync(join(root, "a.txt"), "a"); writeFileSync(join(root, "b.txt"), "b");
  const hub = hubAt({ url: "http://localhost:1/" });
  await run(hub, "file_upload", { paths: ["a.txt", "b.txt"], ref: "e9" }, { ctx: { root } });
  const ups = hub.seen.filter((s) => s.action === "upload");
  assert.equal(ups.length, 1);
  assert.equal(ups[0].stagedAll.length, 2);
  assert.equal(ups[0].staged, ups[0].stagedAll[1]);
});

// A real PNG of one colour (w × h, RGB), for the recorder.
const png = (w, h, rgb) => {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "latin1"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};

test("BS6 GIF recording for the Browser pane: kept by the agent (gifRecorder), frames from the pane's gifShot; gifPoint and the rest go to the pane", async () => {
  const asked = [];
  let n = 0;
  const colours = [[255, 0, 0], [0, 0, 255], [0, 160, 0]];
  const hub = makePaneHub(async (op, args, lane) => { asked.push({ op, o: args.op, lane }); if (args.op === "gifShot") return { png: png(40, 30, colours[n++ % 3]).toString("base64") }; return { x: 1, y: 2 }; }, { gifTick: 0 });
  let r = await hub.cc("gifStart", {}, 0);
  assert.deepEqual(r, { recording: true, frames: 1, dropped: 0 });
  await new Promise((ok) => setTimeout(ok, 120));
  r = await hub.cc("gifFrame", { label: "Clicked", click: { x: 10, y: 10 } }, 0);
  assert.equal(r.frames, 2);
  assert.deepEqual(await hub.cc("gifPoint", { ref: "e1" }, 0), { x: 1, y: 2 }, "asked of the pane");
  await new Promise((ok) => setTimeout(ok, 120));
  r = await hub.cc("gifStop", {}, 0);
  assert.equal(r.recording, false);
  const e = await hub.cc("gifExport", { options: {} }, 0);
  assert.equal(Buffer.from(e.data, "base64").subarray(0, 6).toString("latin1"), "GIF89a");
  assert.equal(e.frames, 3); assert.equal(e.width, 40);
  assert.deepEqual(asked.map((a) => a.o), ["gifShot", "gifShot", "gifPoint", "gifShot"], "only pictures and points cross to the pane");
  assert.deepEqual(await hub.cc("gifClear", {}, 0), { cleared: 3 });
  await assert.rejects(hub.cc("gifExport", {}, 0), /no recording in this tab/);
  // (Another tab's recording is its own; closing the chat's browser ends them all.)
  const g = gifRecorder(() => png(4, 4, [1, 2, 3]), { tick: 0 });
  await g("gifStart", {}, 1);
  assert.equal((await g("gifStatus", {}, 0)).recording, false);
  assert.equal((await g("gifStatus", {}, 1)).recording, true);
  assert.equal(await g("console", {}, 0), null);
});
