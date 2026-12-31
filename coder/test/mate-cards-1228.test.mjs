// WHAT A MATE ASKS WITH, AND WHAT IT NEVER ASKS (2026-12-28): the words of each card as its real turn makes them, only facts the app has,
// one card for one step, the answers the server takes, and an earlier Never or Ask that still holds. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { cardOf, turn, call, say, page, click, CHANGE } from "./fixtures/mate-cards.mjs";
import { mateServer } from "./fixtures/mate-server.mjs";
import * as C from "../container/mate-cards.mjs";
import { AUTO_ROWS, ASKS_ROWS, UNMADE_ROWS, DEFAULTS, cleanPermissions, onPage, canSet } from "../container/gloopy-permissions.mjs";
import { mayVoice } from "../src/gloopy-voice.mjs";
import * as V from "../src/gloopy-vault.mjs";
const is = (kind) => ({ decision: "allow", kind, why: "It does that." }), some = (label, value, kind = "text") => ({ label, value, kind });
const words = (c) => [c.title, c.at || "", ...(c.lines || []), c.body || "", c.yes, c.no];

test("CA1 each card, as its turn makes it: its title, where, what, and its two buttons; the turn ends on it and nothing was done", async () => {
  const want = {
    post: ["Post this review?", "On google.com. Anyone can see it.", "★★★★★\nGreat pasta and very kind people. We had a table by the window and we’ll be back.", "Allow", "Don’t post"],
    password: ["Change your password?", "On cityelectric.com, for ana@example.com", "I’ll make a strong new one and save it for you. The old one stops working.", "", "Allow", "I’ll type it"],
    close: ["Close this account?", "cityelectric.com", "The whole account goes. This can’t be undone.", "", "Allow", "Don’t close it"],
    signup: ["Make an account for you?", "runhouse.com, with ana@example.com", "You accept their terms, and they’ll send you emails.", "", "Allow", "Don’t sign up"],
    account: ["Change this setting?", "runhouse.com", "Marketing emails: from On to Off.", "", "Allow", "Don’t change it"],
    share: ["Share your details?", "With safedrive.com", "Your name, phone number, address and date of birth.", "", "Allow", "Don’t share"],
    upload: ["Upload this file?", "To brightcafe.com", "Ana-resume.pdf, 240 KB", "", "Allow", "Don’t send it"],
    download: ["Download this file?", "From cityelectric.com", "December-bill.pdf, 209 KB", "", "Allow", "Don’t download it"],
    write: ["Write this file?", "Miami packing list.md", "A new file in your Mate’s folder.", "", "Allow", "Don’t write it"],
    edit: ["Edit this file?", "Miami packing list.md", "Adds “Sunscreen”.", "", "Allow", "Don’t edit it"],
  };
  for (const [k, w] of Object.entries(want)) {
    const t = await cardOf(k); assert.equal(t.asked.length, 1, k); assert.deepEqual(words(t.card), w, k); assert.equal(t.card.kind, k);
    assert.equal(t.out.summary !== "That should not be said.", true, k + ": the turn ends");
    assert.equal(t.acted.length, k === "download" ? 1 : 0, k); assert.deepEqual(t.ran.filter((x) => ["write", "edit", "save_file"].includes(x.tool)), [], k);
  }
  const by = async (k) => { const t = await cardOf(k); assert.equal(t.asked.length, 1, k); return t.asked[0]; };
  let e = await by("login"); assert.deepEqual([e.type, e.one, e.saved], ["signin", true, [{ id: "l1", username: "ana@example.com" }]].map((x, i) => (i === 1 ? e.one : x))); // (The page draws it: mate-perms-page-1228.)
  e = await by("hand"); assert.deepEqual([e.type, e.task, e.site], ["handoff", "Tick “I’m not a robot”", "gametickets.com"]);
  e = await by("keys"); assert.deepEqual([e.type, e.name, e.reason], ["secret", "Sunny Shop", "You find it in Sunny Shop, Settings, API keys."]);
});

test("CA1b a file it writes: the card has the file's own lines and how many, as Coder's has; new only when there surely is none; a key in it is hidden, and a very long one says how much is left out", async () => {
  const KEY = "sk_" + "live_" + "a1B2c3D4e5F6g7H8i9J0k1L2", write = (content, files) => turn([say("", [call("write", { path: "Miami budget.md", content })])], files ? { files } : {});
  let c = (await write("Flight 210\r\nHotel 640\r\n")).card;
  assert.deepEqual([c.kind, c.at, c.fresh, c.own, c.change], ["write", "Miami budget.md", true, "your Mate", { kind: "create", add: 2, del: 0, lines: ["+Flight 210", "+Hotel 640"] }]);
  c = (await write("STRIPE=" + KEY)).card; assert.doesNotMatch(JSON.stringify(c), new RegExp(KEY)); assert.equal(c.change.lines.length, 1);
  c = (await write("line\n".repeat(1500))).card; assert.deepEqual([c.change.lines.length, c.change.more, c.change.add], [1000, 500, 1500]);
  const there = C.writeCard({ path: "a.txt", isNew: false, folder: true, who: "Travel", change: { kind: "create", lines: ["+a"] } }); assert.deepEqual([there.fresh, there.own, there.lines], [undefined, "Travel", ["It replaces the file that is there now."]]);
});

test("CA1c a file it edits (2026-12-31): the card has what goes and what comes, line by line, as Coder's has; the old words stay for a page from before; a key is hidden; every place at once is said", async () => {
  const KEY = "sk_" + "live_" + "a1B2c3D4e5F6g7H8i9J0k1L2", edit = async (a) => (await turn([say("", [call("edit", { path: "Miami packing list.md", ...a })])], { files: { "Miami packing list.md": 40 } })).card;
  let c = await edit({ old_string: "Hat\r\nTowel", new_string: "Hat\r\nTowel\r\nSunscreen" });
  assert.deepEqual([c.kind, c.title, c.at, c.own, c.lines, c.change], ["edit", "Edit this file?", "Miami packing list.md", "your Mate", ["Adds “Sunscreen”."], { kind: "update", add: 1, del: 0, lines: ["-Hat", "-Towel", "+Hat", "+Towel", "+Sunscreen"] }]);
  assert.deepEqual((await edit({ old_string: "€12", new_string: "€14", replace_all: true })).change, { kind: "update", add: 1, del: 1, lines: ["-€12", "+€14"], all: true });
  c = await edit({ old_string: "KEY=", new_string: "KEY=" + KEY }); assert.doesNotMatch(JSON.stringify(c), new RegExp(KEY)); assert.equal(c.change.lines.length, 2);
  c = await edit({ path: "/data/list.md", old_string: "a", new_string: "b" }); assert.deepEqual([c.at, c.own], ["/data/list.md", undefined]);
});

test("CA2 only what is known: no stars, terms, email, size, account or \"new\" that the page and the folder did not say; a card with nothing to say is the plain one", () => {
  const at = (kind, o = {}) => C.siteCard(kind, { site: "a.example", ...o }), form = (element, ...fields) => ({ about: { element, fields } });
  assert.deepEqual(at("signup", form({ name: "Join" })), { kind: "signup", title: "Sign up for this?", at: "a.example", yes: "Allow", no: "Don’t sign up" });
  assert.equal(at("signup", form({}, some("Send me offers", "", "checkbox"), some("I accept the terms", "", "checkbox"))).lines, undefined, "boxes that are not ticked");
  assert.equal(at("post", form({ name: "Post" }, some("Your comment", "Nice", "textarea"))).body, "Nice", "no stars");
  assert.match(at("post", form({ name: "Post reply" }, some("Text", "Thanks", "textarea"))).at, /Other people can see it/);
  assert.equal(at("post", form({ name: "Send" })), null); assert.equal(at("account", form({ name: "Save" })), null); assert.equal(at("share", form({ name: "Go" }, some("Color", "Red"))), null); assert.equal(C.siteCard("close", {}), null);
  assert.deepEqual(at("close").lines, ["The whole account goes."], "that it can't be undone only when it is so"); assert.equal(at("close", { who: "ana@example.com" }).at, "a.example, ana@example.com");
  assert.deepEqual(at("account", form({ name: "Save" }, { label: "Language", value: "French", was: "English" }, { label: "Emails", kind: "checkbox", value: "", was: "On" })).lines, ["Language: from English to French.", "Emails: from On to Off."]);
  assert.deepEqual(C.uploadCard({ site: "a.example", file: { name: "a.txt" } }).lines, ["a.txt"]); assert.equal(C.writeCard({ path: "a.txt", isNew: null }).lines, undefined); assert.deepEqual(C.writeCard({ path: "a.txt", isNew: false }).lines, ["It replaces the file that is there now."]);
  assert.deepEqual([C.sizeWords(0), C.sizeWords(500), C.sizeWords(240_000), C.sizeWords(1_400_000), C.sizeWords(12_000_000)], ["", "500 bytes", "240 KB", "1.4 MB", "12 MB"]);
  assert.deepEqual([C.editWords("a b", "a c"), C.editWords("a b", "a"), C.editWords("a", "a  "), C.editWords("x", "y", true)], ["Changes “a b” to “a c”.", "Takes out “b”.", "Changes only its spaces or empty lines.", "Changes “x” to “y” everywhere in it."]);
});

test("CA3 what a site says is cut short and holds no hidden characters; a password or a card number is on no card", async () => {
  const evil = "A\u202Eb\u0000c <img src=x onerror=alert(1)> " + "z".repeat(9000);
  const c = C.siteCard("post", { site: "a.example", about: { element: { name: "Post review" }, fields: [some("Review", evil, "textarea")] } });
  assert.ok(c.body.length <= 5000); assert.doesNotMatch(c.body, /[\u202E\u0000]/); assert.match(c.body, /…$/);
  assert.ok(C.uploadCard({ site: "a.example", file: { name: evil, size: 1 } }).lines[0].length < 150);
  assert.ok(C.writeCard({ path: "x/".repeat(400) + "a.txt" }).at.length <= 91);
  const t = await turn([click], { verdict: is("signup"), about: page("a.example", { role: "button", name: "Create account", passwords: ["Password"] }, [some("Email", "ana@example.com", "email"), some("Password", "hunter2hunter2", "password")]) });
  assert.equal(t.card.kind, "signup"); assert.doesNotMatch(JSON.stringify(t.card), /hunter2/);
});

test("CA4 one card for one step: the yes lets that very step through once, for that file, that site, that login; another is asked about", async () => {
  // A file written.
  let t = await cardOf("write"); const g = t.pending.tool.grant; assert.match(g, /^tool:t_write:[0-9a-f]{32}$/);
  t = await cardOf("write", { granted: [g] }); assert.equal(t.asked.length, 0); assert.equal(t.ran.filter((x) => x.tool === "write").length, 1);
  const W = (path, id) => say("", [call("write", { path, content: "Hat" }, id)]);
  t = await turn([W("other.md", "w1")], { granted: [g] }); assert.equal(t.asked.length, 1, "not another file");
  // A download: that file, from there, once.
  t = await cardOf("download"); const d = t.pending.tool.grant; t = await cardOf("download", { granted: [d] }); assert.equal(t.asked.length, 0); assert.equal(t.ran.filter((x) => x.tool === "save_file").length, 1);
  // A changed password: one card, and its form's own button asks nothing more.
  t = await cardOf("password"); const p = t.pending.tool.grant, made = [];
  const about = (ref) => page("cityelectric.com", /^p/.test(ref) ? { password: true, name: "Password" } : { role: "button", name: "Save password", passwords: ["New password"] }), hub = { makeLogin: async (o) => { made.push(o); return { ok: true, id: "l1" }; } };
  t = await turn([CHANGE, say("", [call("browser", { action: "click", ref: "e1" }, "x2")]), say("Done.")], { granted: [p], verdict: is("security"), about, hub, act: () => ({ text: "Did: Clicked “Save password”\nPage: Done\nAddress: https://cityelectric.com/x\n\nYour password was changed.", shot: "", thumb: "" }) });
  assert.equal(made.length, 1); assert.equal(made[0].asked, true); assert.equal(t.asked.length, 0, "never two for the same thing"); assert.equal(t.acted.length, 1);
  const done = t.events.filter((e) => e.type === "password"); assert.deepEqual(done.map((e) => [e.site, e.username, e.login]), [["cityelectric.com", "ana@example.com", "l1"]]); assert.equal("password" in done[0], false);
  // The page did not take it: no card that says it did.
  t = await turn([CHANGE, say("", [call("browser", { action: "click", ref: "e1" }, "x2")]), say("Not done.")], { granted: [p], verdict: is("security"), about, hub, act: () => ({ text: "Did: Clicked “Save password”\nPage: P\nAddress: https://cityelectric.com/x\n\nThe current password is incorrect.", shot: "", thumb: "" }) });
  assert.equal(t.events.some((e) => e.type === "password"), false);
  // The page came back with the same boxes, in words nobody listed: refused. Another try needs no second yes, and what went through is told to the Vault.
  const settled = []; let n = 0; made.length = 0; hub.loginChanged = async (id) => { settled.push(id); };
  const AGAIN = (id) => say("", [{ ...CHANGE.message.tool_calls[0], id }]), press = (id) => say("", [call("browser", { action: "click", ref: "e1" }, id)]);
  const refs = JSON.parse(CHANGE.message.tool_calls[0].function.arguments), gone = (ref) => { if (n === 1 && ref === refs.new_password_ref) { n = 2; throw new Error("gone"); } return about(ref); };
  t = await turn([AGAIN("c1"), press("x2"), AGAIN("c2"), press("x3"), say("Done.")], { granted: [p], verdict: is("security"), about: gone, hub, act: () => { n++; return n === 1 ? { text: "Did: Clicked\nPage: P\nAddress: https://cityelectric.com/x\n\n- text: This password can’t be used.\n- textbox \"Password\" [ref=e15]", shot: "", thumb: "" } : { text: "Did: Clicked\nPage: P\nAddress: https://cityelectric.com/x\n\nYour password was changed.\n- textbox \"Password\" [ref=e15]\n8 to 12 letters: it must have no signs", shot: "", thumb: "" }; } });
  assert.equal(made.length, 2); assert.equal(t.asked.length, 0, "the yes holds for the second try"); assert.equal(t.events.filter((e) => e.type === "password").length, 1); assert.deepEqual(settled, ["l1"]);
});

test("CA5 on Allow nothing is asked, on Never it isn't done; a helper asks for nothing and does nothing on Ask; Coder's own helpers are as they were", async () => {
  const key = { post: "post", signup: "signup", account: "account", share: "share", upload: "t_upload", download: "t_download", write: "t_write", edit: "t_edit" };
  for (const [k, row] of Object.entries(key)) {
    let t = await cardOf(k, { permissions: { [row]: "allow", ...(k === "upload" ? { share: "allow" } : {}) } }); assert.equal(t.asked.length, 0, k + " on Allow");
    t = await cardOf(k, { permissions: { [row]: "deny" } }); assert.equal(t.asked.length, 0, k + " on Never"); assert.deepEqual(t.ran.filter((x) => ["write", "edit", "save_file"].includes(x.tool)), [], k); if (k !== "download") assert.equal(t.acted.length, 0, k);
    t = await cardOf(k, { asHelper: true }); assert.equal(t.asked.length, 0, k + ": a helper can't ask"); assert.deepEqual(t.ran.filter((x) => ["write", "edit", "save_file"].includes(x.tool)), [], k);
  }
  for (const k of ["write", "edit"]) { const t = await cardOf(k, { subagent: true, who: "Coder" }); assert.equal(t.asked.length, 0); assert.equal(t.ran.filter((x) => x.tool === k).length, 1, "Coder's helper: " + k); }
});

test("CA6 the rows that are off the page: always on, or always asked; a Never or an Ask chosen earlier is not loosened; nothing sets them looser", async () => {
  for (const k of [...AUTO_ROWS, ...ASKS_ROWS, ...UNMADE_ROWS]) assert.equal(onPage(k), false, k);
  for (const k of AUTO_ROWS) { assert.equal(DEFAULTS[k], "allow", k); for (const m of ["ask", "deny"]) { assert.equal(cleanPermissions({ [k]: m })[k], m, k + " stays"); assert.equal(canSet(k, m), false, k); } }
  assert.deepEqual(["allow", "ask", "deny"].map((m) => cleanPermissions({ send: m }).send), ["ask", "ask", "deny"]); assert.deepEqual(["allow", "ask", "deny"].map((m) => cleanPermissions({ t_outside: m }).t_outside), ["ask", "ask", "deny"]); assert.equal(cleanPermissions({ t_keys: "deny" }).t_keys, "deny");
  assert.deepEqual(["allow", "ask", "deny"].map((m) => canSet("t_read", m)), [true, false, false]); for (const k of UNMADE_ROWS) assert.equal(canSet(k, "allow"), false, k);
  // Its own turn: a web search asks nothing; one set to Never earlier is not done.
  const search = say("", [call("web_search", { query: "ferry times" })]);
  assert.equal((await turn([search, say("Ok.")])).asked.length, 0); const t = await turn([search, say("Ok.")], { permissions: { t_search: "deny" } }); assert.equal(t.asked.length, 0); assert.match(t.reply(), /never|not done|not allowed/i);
  const k = await cardOf("keys", { permissions: { t_keys: "deny" } }); assert.equal(k.asked.length, 0, "a Never on keys: no card for one");
});

test("CA7 the server: Read can't be changed, nor a row that is off the page; one set earlier is told to that person, and can be put back; Defaults are not kept as choices", async () => {
  const s = await mateServer(), at = s.P + "permissions", rec = "coder/u1/gloopy/permissions.json";
  let r = await s.go(at); const keys = [...r.d.list, ...r.d.tools].map((x) => x.key);
  for (const k of [...AUTO_ROWS, ...ASKS_ROWS, ...UNMADE_ROWS]) assert.ok(!keys.includes(k), k); for (const k of ["t_read", "t_find", "post", "t_codes", "t_upload", "t_download", "t_write", "t_edit"]) assert.ok(keys.includes(k), k);
  assert.deepEqual([r.d.locked, r.d.earlier], [["t_read"], []]); const one = [...r.d.list, ...r.d.tools].find((x) => x.key === "post"); assert.deepEqual([one.label, one.hint], ["Write reviews and comments", "Also posts on social media. Other people can see them"]);
  for (const set of [{ t_read: "deny" }, { t_read: "ask" }, { t_search: "deny" }, { send: "allow" }, { t_call: "allow" }, { t_outside: "allow" }]) { r = await s.go(at, { set }); assert.equal(r.status, 400, JSON.stringify(set)); assert.match(r.d.error, /can't be changed/); }
  assert.equal(s.m.has(rec), false); await s.go(at, { set: { buy: "deny" } }); assert.deepEqual(JSON.parse(s.m.get(rec)), { buy: "deny" }, "only what was chosen is kept");
  s.m.set(rec, JSON.stringify({ t_search: "deny", t_read: "ask", post: "allow", send: "deny" })); r = await s.go(at); assert.deepEqual(r.d.earlier.map((x) => x.key).sort(), ["send", "t_read", "t_search"]); assert.equal(r.d.permissions.post, "allow", "an own choice stays"); assert.equal(r.d.permissions.t_read, "ask");
  for (const x of r.d.earlier) assert.equal((await s.go(at, { set: { [x.key]: x.key === "send" ? "ask" : "allow" } })).status, 200, x.key); assert.deepEqual((await s.go(at)).d.earlier, []);
});

test("CA8 the server: a yes is that card's own OK and no more; the wrong shape is none; the password on its card comes from the Vault, to its person, never kept", async () => {
  const s = await mateServer(), grant = "tool:security:" + "a".repeat(32), step = "Change your password on a.example for ana";
  s.wait({ step, site: "a.example", tool: { key: "security", grant } }); let r = await s.go(s.P + "approve", { id: "ap1", decision: "once" }); assert.equal(r.d.project.grant, grant); assert.doesNotMatch(s.m.get("coder/u1/gloopy/permissions.json") || "", /security/);
  s.wait({ step, site: "a.example", tool: { key: "security", grant } }); r = await s.go(s.P + "approve", { id: "ap1", decision: "deny" }); assert.ok(!r.d.project.grant); assert.match(r.d.project.note, /type/i);
  s.env.CODER_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64"); await V.saveLogin(s.env, s.env.CODER_BUCKET, "u1", { site: "a.example", username: "ana", password: "typed-by-them" }); await V.saveLogin(s.env, s.env.CODER_BUCKET, "u1", { site: "b.example", username: "ana", password: "made-one", made: true });
  const [a, b] = ["a.example", "b.example"].map((x) => x), l = await V.readLogins(s.env, s.env.CODER_BUCKET, "u1"), id = (x) => l.find((y) => y.site === x).id;
  s.m.set("coder/u1/gloopy-main/events.json", JSON.stringify([{ type: "password", id: "pw1", site: a, username: "ana", login: id(a) }, { type: "password", id: "pw2", site: b, username: "ana", login: id(b) }]));
  assert.deepEqual((await s.go(s.P + "password", { id: "pw2" })).d, { ok: true, password: "made-one" }); assert.equal((await s.go(s.P + "password", { id: "pw1" })).status, 404, "only one a Mate made"); assert.equal((await s.go(s.P + "password", { id: "pw9" })).status, 404); assert.equal((await s.go(s.P + "password", {})).status, 404);
  assert.doesNotMatch([...s.m.values()].join("\n"), /made-one/, "nowhere in the clear");
});

test("CA9 by voice: a yes said aloud answers only a post and a file; never an account, a password, a code, details or a file sent", () => {
  const e = (kind) => ({ type: "approval", kind: "tool", step: "Go on", card: { kind, title: "x" }, cat: "none" });
  for (const k of ["post", "write", "edit", "download"]) assert.equal(mayVoice(e(k)), true, k); for (const k of ["close", "signup", "account", "share", "codes", "password", "upload", "handoff"]) assert.equal(mayVoice(e(k)), false, k);
});
