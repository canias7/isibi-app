// EVERY BROWSER TOOL'S PARAMETERS AT THEIR LIMITS (bug hunt, 2026-12-26), read from the tools' own schemas: at the smallest and largest
// each is taken; one below, one over, far over and a wrong type are refused in words that name the parameter; and what Coder's own
// limits say in the descriptions is what the code applies.
import { test } from "node:test";
import assert from "node:assert/strict";
const CH = await import("../container/coder-chrome.mjs");

const base = {
  tabs_close_mcp: { tabId: 1 }, navigate: { url: "https://a.example" }, find: { query: "x" }, computer: { action: "screenshot" }, form_input: { ref: "e1", value: "x" },
  javascript_tool: { text: "1" }, resize_window: { width: 800, height: 600 }, file_upload: { paths: ["a"], ref: "e1" }, upload_image: { imageId: "s" }, update_plan: { domains: ["a.example"], approach: ["x"] },
  gif_creator: { action: "clear" }, preview_stop: { serverId: "w" }, preview_logs: { serverId: "w" }, request_access: { url: "https://a.example" }, browser_handoff: { task: "Sign in" }, browser_batch: { actions: [{ tool: "find", input: { query: "x" } }] },
};
const check = (n, more) => CH.checkBrowserInput(n, { ...(base[n] || {}), ...more });

test("H8-12 numbers, lists and choices: at the limit taken, past it refused by name, nothing cut or left out in silence", () => {
  const rows = [];
  for (const t of CH.CHROME_TOOLS) {
    const n = t.function.name;
    assert.equal(check(n, {}).error, undefined, n + " with its ordinary input");
    const props = { ...t.function.parameters.properties };
    const q = n === "gif_creator" ? props.options.properties.quality : null;
    const each = [...Object.entries(props).map(([k, p]) => [k, p, (v) => ({ [k]: v })]), ...(q ? [["options.quality", q, (v) => ({ options: { quality: v } })]] : [])];
    for (const [k, p, put] of each) {
      if (k === "tabId") { assert.match(check(n, { tabId: 1.5 }).error, /tabId/); assert.match(check(n, { tabId: "one" }).error, /tabId/); continue; }
      const ok = (v) => assert.equal(check(n, put(v)).error, undefined, n + "." + k + " = " + JSON.stringify(v).slice(0, 60));
      const no = (v) => { const e = check(n, put(v)).error; assert.ok(e && e.includes(k.split(".").pop()) && /Nothing was done/.test(e), n + "." + k + " = " + JSON.stringify(v).slice(0, 60) + " → " + e); rows.push(e); };
      if (p.type === "integer" || p.type === "number") {
        if (Number.isFinite(p.minimum)) { ok(p.minimum); no(p.minimum - 1); }
        if (Number.isFinite(p.maximum)) { ok(p.maximum); no(p.maximum + 1); no(1e12); }
        no("many"); no({}); if (p.type === "integer") no((p.minimum || 400) + 0.5);
      } else if (p.type === "array" && p.items.type === "string") {
        ok(Array(p.minItems).fill("a.example")); ok(Array.from({ length: p.maxItems }, (_, i) => "a" + i)); no(Array.from({ length: p.maxItems + 1 }, (_, i) => "a" + i)); no([1]); no({});
      } else if (p.type === "array" && p.items.type === "number") {
        ok(Array(p.minItems).fill(1)); no(Array(p.minItems - 1).fill(1)); no(Array(p.maxItems + 1).fill(1)); no(Array(p.minItems).fill("x"));
      } else if (p.enum && k !== "action") { for (const v of p.enum) ok(v); no("other"); no(3); }
      else if (p.type === "boolean") { ok(true); ok("false"); no("maybe"); no(1); }
      else if (p.type === "string" && k !== "action") { no(7); no({}); }
    }
    assert.match(check(n, { surprise: 1 }).error, /surprise/, n + ": a stray parameter is named");
    for (const r of t.function.parameters.required) if (!["action", "actions"].includes(r)) { const a = { ...base[n] }; delete a[r]; const e = CH.checkBrowserInput(n, a).error; if (e) assert.ok(e.includes(r), n + " without " + r + " → " + e); }
  }
  assert.ok(rows.length > 60);
});

const hub = () => { const did = []; return { did, act: async (a) => { did.push(a); return { text: "- button \"x\" [ref=e1]", url: "http://localhost/" }; }, cc: async (op, a) => { did.push({ op, ...a }); return { text: "", url: "http://localhost/" }; }, describe: async () => ({ url: "http://localhost/", element: { tag: "input", type: "text" } }), running: async () => true }; };
async function run(name, args, h = hub()) { const out = []; await CH.chromeTool(name, { args, id: "l", deps: { chrome: h }, emit() {}, reply: (t) => out.push(String(t)), canAsk: () => false }); return { said: out.join("\n"), did: h.did }; }

test("H8-13 the limits only the step itself knows: repeat, wait, the window, a batch, a missing value", async () => {
  const w = CH.WINDOW_MIN, W = CH.WINDOW_MAX;
  for (const [a, good] of [[{ width: w.width, height: w.height }, true], [{ width: W.width, height: W.height }, true], [{ width: w.width - 1, height: 600 }, false], [{ width: 800, height: W.height + 1 }, false]]) {
    const r = await run("resize_window", a);
    if (good) assert.match(r.said, /is now/, JSON.stringify(a) + r.said); else { assert.match(r.said, /width is 320 to 2560 and height 240 to 1600/); assert.equal(r.did.filter((x) => x.op === "resize").length, 0); }
  }
  for (const [repeat, n] of [[1, 1], [CH.KEY_REPEAT_MAX, CH.KEY_REPEAT_MAX], [CH.KEY_REPEAT_MAX + 1, 0], [0, 0]]) {
    const r = await run("computer", { action: "key", text: "Tab", repeat });
    assert.equal(r.did.filter((x) => x.action === "press").length, n, "repeat " + repeat + ": " + r.said.slice(0, 200));
    if (!n) assert.match(r.said, /repeat is 1 to 100/);
  }
  assert.match((await run("computer", { action: "wait", duration: 0 })).said, /Waited 0 seconds/);
  assert.match((await run("computer", { action: "wait", duration: CH.WAIT_MAX_S + 0.1 })).said, /duration is 0 to 30/);
  assert.match((await run("computer", { action: "wait" })).said, /duration/);
  assert.match((await run("computer", { action: "fly" })).said, /action is one of/);
  const steps = (n) => Array.from({ length: n }, () => ({ tool: "find", input: { query: "x" } }));
  assert.equal((await run("browser_batch", { actions: steps(CH.BATCH_MAX) })).did.filter((x) => x.action === "look").length, CH.BATCH_MAX);
  for (const n of [0, CH.BATCH_MAX + 1]) assert.match((await run("browser_batch", { actions: steps(n) })).said, /actions is 1 to 20 steps/);
  for (const [n, a, w2] of [["navigate", {}, /give url/], ["navigate", { url: "  " }, /give url/], ["javascript_tool", { text: " " }, /give text/], ["form_input", { ref: "e1" }, /value/], ["computer", { action: "scroll" }, /scroll_direction/], ["computer", { action: "left_click" }, /ref or coordinate/], ["upload_image", { imageId: "none", ref: "e1" }, /there is no image/]]) assert.match((await run(n, a)).said, w2, n);
});

test("H8-14 long page text, long outlines and many matches say that they go on", async () => {
  const long = (n) => ({ ...hub(), cc: async (op) => (op === "text" ? { text: "x".repeat(n), title: "t", url: "http://localhost/" } : { hidden: [] }), act: async () => ({ text: Array.from({ length: n }, (_, i) => "- button \"b" + i + "\" [ref=e" + i + "]").join("\n"), url: "http://localhost/" }) });
  assert.doesNotMatch((await run("get_page_text", {}, long(CH.PAGE_TEXT_MAX))).said, /goes on past/);
  assert.match((await run("get_page_text", {}, long(CH.PAGE_TEXT_MAX + 1))).said, /goes on past 50,000 characters/);
  assert.match((await run("find", { query: "b" }, long(CH.FIND_MAX))).said, /20 matches/);
  assert.match((await run("find", { query: "b" }, long(CH.FIND_MAX + 1))).said, /The first 20 of 21 matches/);
  assert.match((await run("read_page", { filter: "interactive" }, long(2000))).said, /the outline goes on/);
  assert.match((await run("find", { query: "/(/" }, long(3))).said, /not a valid regular expression/);
});
