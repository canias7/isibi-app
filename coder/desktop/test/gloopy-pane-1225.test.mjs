// A PASSWORD CHANGED IN MATE'S BROWSER IN THE APP (2026-12-25; gloopy-pane.js): what is asked of the Vault, what is typed where, and
// what happens when it goes wrong. The page and the Vault are stand-ins: no window, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { makeGloopyPane } = createRequire(import.meta.url)("../gloopy-pane.js");

const SITE = "shop.example", URL0 = "https://shop.example/account/password";
/** A page with password boxes `boxes` (ref → { host }), a Vault that answers `vault(body)`, and a record of everything, in order. */
function room({ boxes = { cur: {}, new1: {}, new2: {} }, vault = () => ({ ok: true }), secure = true, works = () => true, gone = [] } = {}) {
  const log = [], known = [], v = { wc: { getURL: () => (v.at || URL0), getTitle: () => "Account" } };
  const has = (ref) => boxes[ref] && !gone.includes(ref);
  const P = {
    hostOf: (u) => { try { return new URL(String(u)).hostname; } catch { return ""; } },
    frameOfRef: async (_, ref) => ({ host: (boxes[ref] && boxes[ref].host) || SITE }),
    inRef: async (_, ref, js) => (!has(ref) ? { missing: true } : js.includes("getBoundingClientRect") ? { password: true } : { password: boxes[ref].text !== true, secure, tag: "input", name: ref }),
    passwordBox: async (_, { ref }) => (has(ref) ? { password: true, key: "k:" + ref, site: "https://" + ((boxes[ref] && boxes[ref].host) || SITE) + "/" } : null),
    passwordType: async (_, { key, text }) => { log.push(["type", key.slice(2), text]); room.last = text; },
    remember: (_, texts) => known.push(...texts), click: async () => { log.push(["click"]); if (works(room.last)) v.at = "https://shop.example/home"; }, press: async () => { log.push(["enter"]); if (works(room.last)) v.at = "https://shop.example/home"; }, settle: async () => {},
  };
  const pane = makeGloopyPane(P, { secretFields: "[data-x]", vault: async (b) => { log.push(["vault", b]); return vault(b); } });
  return { log, known, go: (what, a) => pane.vault(v, { what, site: SITE, ...a }), typed: () => log.filter((x) => x[0] === "type").map((x) => x.slice(1)), asks: () => log.filter((x) => x[0] === "vault").map((x) => x[1]) };
}
const CHANGE = { passRef: "new1", confirmRef: "new2", currentRef: "cur", username: "ana" };

test("GP1 a password is changed: kept in the Vault first, then the current one and the new one twice are typed, and both are hidden from Mate", async () => {
  const r = room({ vault: (b) => (b.change ? { ok: true, current: "old-one" } : { ok: true }) }), got = await r.go("make", CHANGE);
  assert.deepEqual(got, { ok: true }, "nothing of the passwords in the answer");
  assert.equal(r.log[0][0], "vault"); const b = r.asks()[0]; assert.equal(r.asks().length, 1);
  assert.deepEqual([b.save, b.change, b.site, b.username], [true, true, SITE, "ana"]); assert.ok(b.password.length >= 12);
  assert.deepEqual(r.typed(), [["cur", "old-one"], ["new1", b.password], ["new2", b.password]]);
  assert.ok(r.known.includes("old-one") && r.known.includes(b.password)); assert.equal(r.log.some((x) => x[0] === "click" || x[0] === "enter"), false, "the button is Mate's own step");
});
test("GP2 a new account's password is no change: no current one is asked for", async () => {
  const r = room(); assert.equal((await r.go("make", { ...CHANGE, currentRef: "" })).ok, true); assert.equal("change" in r.asks()[0], false); assert.deepEqual(r.typed().map((x) => x[0]), ["new1", "new2"]);
});
test("GP3 nothing is asked of the Vault, and nothing typed, when a box is not right: the same box twice, another site's, no password box, or a page that is not secure", async () => {
  const boxes = { cur: {}, new1: {}, new2: {} };
  for (const [o, a] of [[{}, { currentRef: "new1" }], [{ boxes: { ...boxes, cur: { host: "other.example" } } }, {}], [{ boxes: { ...boxes, cur: { text: true } } }, {}], [{ secure: false }, {}], [{ gone: ["cur"] }, {}]]) {
    const r = room(o), got = await r.go("make", { ...CHANGE, ...a }); assert.equal(got.ok, false); assert.deepEqual(r.log, [], JSON.stringify([o, a]));
  }
});
test("GP4 the Vault says no: nothing is typed; a box gone after it was kept says so, that the new one is kept", async () => {
  let r = room({ vault: () => ({ ok: false, error: "no saved login" }) }), got = await r.go("make", CHANGE);
  assert.deepEqual([got.ok, got.why, got.kept, r.typed().length], [false, "no saved login", undefined, 0]);
  const gone = []; r = room({ gone, vault: () => { gone.push("cur"); return { ok: true, current: "old-one" }; } }); got = await r.go("make", CHANGE);
  assert.deepEqual([got.ok, got.kept, r.typed().length], [false, true, 0]); assert.doesNotMatch(JSON.stringify(got), /old-one/);
});
test("GP5 signing in after a change that never went through: the new one, then the one before, once; the Vault keeps that one again", async () => {
  const vault = (b) => (b.restore ? { ok: true } : { ok: true, id: "L1", username: "ana", password: "new-one", before: "old-one" });
  let r = room({ vault, works: (t) => t === "old-one" }), got = await r.go("signin", { passRef: "cur", submitRef: "go" });
  assert.deepEqual([got.ok, got.still], [true, false]); assert.deepEqual(r.typed(), [["cur", "new-one"], ["cur", "old-one"]]); assert.deepEqual(r.asks()[1], { restore: "L1", password: "old-one" });
  r = room({ vault }); got = await r.go("signin", { passRef: "cur" }); assert.equal(got.still, false); assert.deepEqual(r.typed(), [["cur", "new-one"]], "the new one worked: the old one is never tried"); assert.equal(r.asks().length, 1);
  r = room({ vault, works: () => false }); got = await r.go("signin", { passRef: "cur" }); assert.equal(got.still, true); assert.equal(r.typed().length, 2); assert.equal(r.asks().length, 1, "neither worked: nothing is put back");
});
test("GP6 a code the site emailed: hidden from Mate before it is typed, one character a box when it is split, then sent; nothing on another site or a page that is not secure", async () => {
  const code = (o, a, inRef) => { const log = [], v = { wc: { getURL: () => o.url || URL0, getTitle: () => "Account" } }; const P = { hostOf: (u) => new URL(u).hostname, frameOfRef: async () => ({ host: o.host || SITE }), inRef: async (_, ref, js) => (js.includes("getBoundingClientRect") || js.includes("return about") ? { tag: "input", type: "text", card: o.card || "", secure: o.secure !== false } : js.includes("n: all.length") ? { n: o.boxes || 1 } : (log.push("box " + /all\[(\d+)\]/.exec(js)[1]), { ok: true })), remember: (_, t) => log.push("hide " + t), insert: async (_, t) => log.push("type " + t), click: async () => log.push("click"), press: async (_, k) => log.push(k), settle: async () => {} };
    return makeGloopyPane(P, { secretFields: "[data-x]", vault: async () => ({}) }).vault(v, { what: "code", site: SITE, codeRef: "e4", code: "482913", ...a }).then((got) => ({ got, log })); };
  let r = await code({}, { submitRef: "e5" }); assert.equal(r.got.ok, true); assert.doesNotMatch(JSON.stringify(r.got), /482913/); assert.deepEqual(r.log, ["hide 482913", "box 0", "type 482913", "click"]);
  r = await code({ boxes: 6 }, {}); assert.deepEqual(r.log.slice(1), ["box 0", "type 4", "box 1", "type 8", "box 2", "type 2", "box 3", "type 9", "box 4", "type 1", "box 5", "type 3", "Enter"]);
  for (const [o, a] of [[{ host: "other.example" }, {}], [{ secure: false }, {}], [{ url: "http://shop.example/" }, {}], [{ card: "cvc" }, {}], [{}, { code: "no code" + "!" }]]) { r = await code(o, a); assert.equal(r.got.ok, false); assert.deepEqual(r.log, []); }
});
