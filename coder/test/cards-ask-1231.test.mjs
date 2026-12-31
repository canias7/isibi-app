// THE CARDS THAT ASK, THE SAME IN CODER AND WITH A MATE (2026-12-31): editing a file, uploading one, signing in to a connector again, a key, and paying with
// Link. Each drawn in both places and compared row by row: its words, its place in the card, its size, its letters and its colours; on a computer, a phone and
// in the dark. In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { CODER, MATE, chatOf } from "./fixtures/ask-cards.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), WHERE = [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })], ["small", { width: 320, height: 568 }]];
const of = (l, n) => structuredClone(l.find((x) => x[0] === n));
/** Each thing in the live card: [what it is, its words, where it starts in the card, how high, its letters, colours and corners]. `skipW`: words as wide as they are. */
const rows = (c, sel = ".gf-askc.is-live", inner = ".gf-askc-ic, .gf-askc-q, .gf-askc-l, [data-ask-in], [data-ask-in] > div, input, button:not([hidden])") => c.p.evaluate(([sel, inner]) => {
  const k = [...document.querySelectorAll(sel)].pop(), o = k.getBoundingClientRect(), th = k.closest(".cd-thread").getBoundingClientRect();
  return [k, ...k.querySelectorAll(inner)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { cls: e.className.toString().replace(/\bcd-\S+\s*|\bmsp\S*\s*/g, "").trim(), says: e === k ? "" : (e.innerText || e.placeholder || "").trim(), x: Math.round(e === k ? r.left - th.left : r.left - o.left), y: e === k ? 0 : Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height), look: [s.font, s.color, s.backgroundColor, s.borderRadius, s.padding, s.borderTopWidth, s.boxShadow].join(" | "), in: r.right <= innerWidth && r.left >= 0 && (e.tagName === "BUTTON" || e.scrollWidth <= e.clientWidth + 1) }; });
}, [c.A + sel, inner]);
const show = async (who, says, e, site) => { const c0 = chatOf(who, says, e); return openChat(b, who, c0.events, { ...c0.o, site }); };
const line = (l, but = []) => l.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !but.includes(k))));

test("CS1 number 3, editing a file: a Mate's card is Coder's: its name, whose file, how many lines, and what goes in red and comes in green", { skip, timeout: 240e3 }, async () => {
  const C = of(CODER, "edit"), M = of(MATE, "edit"), change = { kind: "update", add: 1, del: 1, lines: ["-Hat", "+Hat and towel"] };
  Object.assign(C[2], { path: "/work/trips/Miami packing list.md", why: "Do you want to make this edit to Miami packing list.md?", change }); Object.assign(M[2].card, { change, lines: ["Adds “and towel”."] });
  for (const [at, site] of WHERE) {
    const got = []; for (const [who, x] of [["coder", C], ["mate", M]]) { const c = await show(who, M[1], structuredClone(x[2]), site); got.push(await rows(c)); await c.end(); }
    const [a, m] = got; assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual([a, m].map((l) => l.filter((r) => /gf-askc-q|gf-askc-l/.test(r.cls)).map((r) => r.says)), [["Edit Miami packing list.md?", "/work/trips/Miami packing list.md", "1 line changed"], ["Edit Miami packing list.md?", "In Travel’s folder", "1 line changed"]], at);
    const same = (l) => l.map((r) => (r.says.startsWith("/work/") || r.says.startsWith("In Travel") ? { ...r, says: "" } : r)); assert.deepEqual(line(same(m), ["x"]).slice(0, 1), line(same(a), ["x"]).slice(0, 1), at); assert.deepEqual(same(m).slice(1), same(a).slice(1), at + ": every row in its place, in its size and its colours");
  }
  const say = async (who, card) => { const x = of(who === "mate" ? MATE : CODER, "edit"), e = x[2]; if (who === "mate") e.card = { ...e.card, ...card }; else Object.assign(e, card); const c = await show(who, x[1], e, SITE()), r = await rows(c); await c.end(); return [r.filter((y) => /gf-askc-[ql]/.test(y.cls)).map((y) => y.says), r.find((y) => /gf-askc-in/.test(y.cls)).says]; };
  const all = { kind: "update", add: 1, del: 1, lines: ["-€12", "+€14"], all: true };
  assert.deepEqual([(await say("mate", { change: all }))[0].at(-1), (await say("coder", { change: all }))[0].at(-1)], ["1 line changed, everywhere in the file", "1 line changed, everywhere in the file"]);
  assert.deepEqual(await say("mate", { own: undefined, at: "/data/list.md", change: { kind: "update", add: 0, del: 2, lines: ["-a", "-b"] } }), [["Edit list.md?", "/data/list.md", "2 lines taken out"], "- a\n- b"]);
  assert.deepEqual(await say("mate", { change: undefined, own: undefined }), [["Edit Miami packing list.md?"], "Adds “Sunscreen”"], "a machine with older code sends no lines: as before");
});

test("CS2 number 8, uploading a file: Coder's card is a Mate's: “Upload this file?”, the site, the file's name and its size", { skip, timeout: 240e3 }, async () => {
  const says = "The page asks for the picture.", C = of(CODER, "browser-step")[2], M = of(MATE, "upload")[2]; Object.assign(M, { site: "shop.example.com" }); Object.assign(M.card, { at: "To shop.example.com", lines: ["mug.png, 240 KB"] });
  for (const [at, site] of WHERE) {
    const got = []; for (const [who, e] of [["coder", C], ["mate", M]]) { const c = await show(who, says, structuredClone(e), site); got.push(await rows(c)); await c.end(); }
    const [a, m] = got; assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(a.map((r) => r.says).filter(Boolean), ["Upload this file?", "To shop.example.com", "mug.png, 240 KB", "mug.png, 240 KB", "Decline", "Allow", "Add a note instead"], at); // (the box, and its row)
    assert.deepEqual(line(a, ["x"])[0], line(m, ["x"])[0], at); assert.deepEqual(a.slice(1), m.slice(1), at + ": every row in its place, in its size and its colours");
  }
  const say = async (o) => { const c = await show("coder", says, { ...structuredClone(C), ...o }, SITE()), r = await rows(c); await c.end(); return [r.filter((y) => /gf-askc-[ql]/.test(y.cls)).map((y) => y.says), r.find((y) => /gf-askc-in/.test(y.cls)).says]; };
  assert.deepEqual(await say({ files: ["a (1).png (1.2 MB)", "b.txt (1 byte)", "c.gif"], why: "Coder wants to put 3 files from this chat on the page." }), [["Upload these files?", "To shop.example.com"], "a (1).png, 1.2 MB\nb.txt, 1 byte\nc.gif"]);
  assert.deepEqual(await say({ site: "", files: ["a.png (3 KB)"] }), [["Upload this file?", "To the page in Coder’s browser"], "a.png, 3 KB"]);
  assert.deepEqual(await say({ files: undefined, what: "Upload a.png to shop.example.com" }), [["Upload this file?", "To shop.example.com"], "Upload a.png to shop.example.com"], "one of an older version, without its list");
});
