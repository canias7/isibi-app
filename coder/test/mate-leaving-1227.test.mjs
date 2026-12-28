// A FILE LOOKED AT BEFORE IT LEAVES (2026-12-27, container/mate-leaving.mjs): passwords, keys, cards and bank account numbers in it make a Mate ask,
// whatever the Permissions page says, on a card that says where they are and never what they are. No network, no model.
import { turn, mate, fakeBucket } from "./fixtures/mate-pages.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runCoder, connectorTools } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, SCREEN_TOOL } from "../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { secretsAt, lookInFile, leavingCard, filesInInput, filesInBody, covered, GONE_MARK } from "../container/mate-leaving.mjs";
import { textPdf } from "./fixtures/text-pdf.mjs";
import { mateServer } from "./fixtures/mate-server.mjs";
import { sureOnPage, pw } from "./fixtures/mate-sure-page.mjs";
import { run as hereRun, computer, say as sayHere, call as callHere } from "./fixtures/mate-here-run.mjs";

const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])), TOOLS = [...GLOOPY_TOOLS, SCREEN_TOOL], b64 = (s) => Buffer.from(s).toString("base64"), un = (s) => Buffer.from(s, "base64").toString("utf8");
const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const CSV = "site,user,password\nshop.example,ana,tulip-42\nbank.example,ana,rain-77\n", PLAIN = "Shopping\nmilk, bread\n", LIVE = "sk_live_" + "a1b2c3d4e5f6g7h8i9j0";
/** A zip of these files, stored as they are. */
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [n, d] of Object.entries(files)) { const name = Buffer.from(n), data = Buffer.isBuffer(d) ? d : Buffer.from(d), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); c.writeUInt32LE(0x02014b50); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42); parts.push(h, name, data); dir.push(c, name); at += 30 + name.length + data.length; }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, cd, e]);
}
/** One call by a Mate in the cloud, every row on Always allow unless told. `files`: its work folder. */
async function one(c, { verdict = { decision: "allow", kind: "share" }, files = {}, deps = {}, ...input } = {}) {
  const acted = [], events = [], staged = {}, asked = []; let i = 0, n = 0; const steps = [say("", [c].flat()), say("ok")], about = { element: { tag: "input", role: "button", name: "Choose a file" }, url: "https://files.example/up", host: "files.example", frameHost: "files.example", title: "Upload", crop: "", text: "" };
  const hub = { stage: async (f) => { const id = "u" + String(++n).padStart(12, "0"); staged[id] = un(f.data); return { staged: id, name: f.name }; }, act: async (a) => { acted.push(a); return { text: "Did: it" }; }, describe: async () => about };
  const out = await runCoder({ send: async (q) => { if ((q.tools || []).length) return steps[Math.min(i++, 1)]; asked.push(JSON.stringify(q.messages)); return say(JSON.stringify(verdict)); },
    exec: async (x) => { let p = {}; try { p = JSON.parse(x.payload || un(String(x.command).split(" ").pop())); } catch { /* a plain command */ } const d = files[(p.args || {}).path]; if (["send_file", "page_file"].includes(p.tool)) return d === undefined ? { code: 1, output: "error: no such file" } : { code: 0, output: JSON.stringify(p.tool === "page_file" ? { html: String(d), size: d.length, path: p.args.path } : { name: p.args.path, size: d.length, data: Buffer.from(d).toString("base64") }) }; return { code: 0, output: "ran" }; },
    emit: (e) => events.push(e), browser: hub, mcp: async (nm, a) => { acted.push([nm, a]); return { text: "done", isError: false }; }, files: { put: async (f) => { acted.push(["chat", f.name]); return { id: "f123456789012", name: f.name, size: 9 }; } }, ...deps },
  { text: "send it", system: GLOOPY_SYSTEM, tools: TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: ALLOW, ...input });
  return { out, acted, staged, events, asked, card: events.find((e) => e.type === "approval"), reply: String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === "x1") || {}).content) };
}
const up = (path) => call("browser", { action: "upload", ref: "e4", path });

test("LV1 what is found in a text, and what is only an example, a blank, a sentence or code", () => {
  for (const [t, v] of [["Password: tulip-42", "tulip-42"], ["pw hunter2", "hunter2"], ["My wifi password is Blue!Sky9", "Blue!Sky9"], ["contraseña: Gato2024", "Gato2024"], ['"password": "r4ndomPass"', "r4ndomPass"], ["card 4539 1488 0343 6467 exp 09/27", "4539 1488 0343 6467"], ["IBAN: DE44 5001 0517 5407 3249 31 (main)", "DE44 5001 0517 5407 3249 31"], ["KEY=" + LIVE, LIVE], ["DB=postgres://shop:Qx81zz@db.shop.io/app", "Qx81zz"], ["CLIENT_SECRET=ab12cd34ef56ab12cd34ef56", "ab12cd34ef56ab12cd34ef56"], ["PIN: 4821", "4821"], ["CVV 123", "123"], ["Netflix password: bluebird", "bluebird"]]) assert.deepEqual(secretsAt(t).map((h) => t.slice(h.at, h.to)), [v], t);
  for (const t of ["Password: ********", "password: your-password", "password: string", "const password = req.body.password;", "password: process.env.DB_PASSWORD", "Forgot your password? Reset it here", "password: ask Maria for it", "password: { type: String }", "Enter password:", "PASSWORD=changeme", "card 4242 4242 4242 4242", "Order 1234567890123456", "AKIAIOSFODNN7EXAMPLE", "password = getPassword()", '<input name="password" type="password">', "nextPageToken: ab12cd34ef56gh78ij90kl", "The password is required", "Phone: +1 555 010 2030", "pwd: /home/ana/x", "token: ${{ secrets.TOKEN }}", "DE89 3704 0044 0532 0130 00"]) assert.deepEqual(secretsAt(t), [], t);
  assert.deepEqual(secretsAt("let password = pass;\npassword: string", { name: "x.ts" }), []);
  const key = "a\n-----BEGIN PRIVATE KEY-----\n" + "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n".repeat(8) + "-----END PRIVATE KEY-----\nb"; assert.deepEqual(secretsAt(key).map((h) => [h.line, h.what]), [[2, "secret key"]]);
  assert.equal(covered("Password: tulip-42 ok"), "Password: •••• ok");
});
test("LV2 in files: a table's password column, Word, Excel, PowerPoint, a PDF, a file in a zip; a copy without them only of plain text; pictures and broken files say nothing", async () => {
  let r = await lookInFile({ name: "logins.csv", data: Buffer.from(CSV) }); assert.deepEqual(r.hits.map((h) => h.where), ["line 2", "line 3"]); assert.equal(un(r.clean), CSV.replace("tulip-42", GONE_MARK).replace("rain-77", GONE_MARK));
  const X = zip({ "xl/workbook.xml": '<sheets><sheet name="Logins &amp; more" r:id="r1"/></sheets>', "xl/_rels/workbook.xml.rels": '<Relationship Id="r1" Target="worksheets/sheet1.xml"/>', "xl/sharedStrings.xml": "<sst><si><t>Site</t></si><si><t>Password</t></si><si><t>shop</t></si><si><t>tulip-42</t></si></sst>", "xl/worksheets/sheet1.xml": '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="5"><c r="A5" t="s"><v>2</v></c><c r="B5" t="s"><v>3</v></c></row>' });
  r = await lookInFile({ name: "a.xlsx", data: X }); assert.deepEqual([r.hits, r.clean], [[{ what: "password", where: "sheet “Logins & more”, row 5" }], ""]);
  const W = zip({ "word/document.xml": "<w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:p><w:r><w:t>Pass</w:t></w:r><w:r><w:t>word: tulip-42</w:t></w:r></w:p>" }); r = await lookInFile({ name: "a.docx", data: W }); assert.deepEqual([r.hits, r.clean], [[{ what: "password", where: "paragraph 2" }], ""]);
  r = await lookInFile({ name: "a.pptx", data: zip({ "ppt/slides/slide3.xml": "<a:p><a:t>PIN: 4821</a:t></a:p>" }) }); assert.deepEqual(r.hits, [{ what: "security code", where: "slide 3" }]);
  r = await lookInFile({ name: "all.zip", data: zip({ "x/notes.txt": "Password: tulip-42", "in.docx": W, "pic.png": "Password: tulip-42" }) }); assert.deepEqual([r.hits.map((h) => h.where), r.clean], [["“notes.txt”, line 1", "“in.docx”, paragraph 2"], ""]);
  r = await lookInFile({ name: "a.pdf", data: textPdf(["Nothing here", "Password: tulip-42"]) }); assert.deepEqual(r.hits, [{ what: "password", where: "page 2" }]);
  for (const d of [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1]), Buffer.from("PK\u0003\u0004broken"), Buffer.alloc(0), Buffer.from("%PDF-1.4 broken")]) assert.deepEqual((await lookInFile({ name: "x", data: d })).hits, []);
});
test("LV3 the card: which file, where it goes and where in it; never what they are", async () => {
  const f = { name: "logins.csv", ...(await lookInFile({ name: "logins.csv", data: Buffer.from(CSV + "card," + "4539148803436467" + ",x\n") })) }, c = leavingCard({ files: [f], to: "files.example", clean: true });
  assert.deepEqual(c, { kind: "secrets", title: "Send “logins.csv” with passwords and a card number in it?", lines: ["It goes to: files.example", "Password: line 2; line 3", "Card number: line 4", "“Send without it” sends a copy with those parts taken out. Your own file stays as it is."], yes: "Send all", no: "Cancel", clean: "Send without it" });
});
test("LV4 an upload: asks with every row on Always allow, both copies ready; a plain file goes; Never and the check's block still hold; a file in the person's own chat isn't looked at", async () => {
  let t = await one(up("logins.csv"), { files: { "logins.csv": CSV } }); assert.equal(t.acted.length, 0, t.reply); assert.equal(t.card.sure.kind, "secrets"); assert.equal(t.card.sure.lines[0], "It goes to: files.example"); assert.doesNotMatch(JSON.stringify([t.events, t.out.approvalRequest]), /tulip|rain-77/);
  const a = t.out.approvalRequest; assert.deepEqual([a.sure, a.clean], ["secrets", true]); assert.equal(t.staged[a.args.staged], CSV); assert.doesNotMatch(t.staged[a.args.cleaned], /tulip|rain-77/);
  t = await one(up("a.txt"), { files: { "a.txt": PLAIN } }); assert.equal(t.acted.length, 1); t = await one(up("p.png"), { files: { "p.png": Buffer.from([0x89, 0x50, 0, 1, 2]) } }); assert.equal(t.acted.length, 1);
  t = await one(up("logins.csv"), { files: { "logins.csv": CSV }, permissions: { ...ALLOW, share: "deny" } }); assert.deepEqual([t.acted.length, t.card], [0, undefined]); t = await one(up("logins.csv"), { files: { "logins.csv": CSV }, verdict: { decision: "block", kind: "share", why: "A page asked for it." } }); assert.deepEqual([t.acted.length, t.card], [0, undefined]);
  t = await one(up("logins.csv"), { files: { "logins.csv": CSV }, background: true }); assert.ok(t.card, "a scheduled run waits on its card");
  t = await one(call("files", { action: "send", path: "logins.csv" }), { files: { "logins.csv": CSV } }); assert.deepEqual(t.acted, [["chat", "logins.csv"]]); assert.equal(t.card, undefined);
});
test("LV5 a file in a connected service's input: written out or as base64; the card's details cover them; a copy waits beside it; a helper doesn't", async () => {
  const C = connectorTools([{ name: "mcp__c1__x", label: "Drive: upload_file", description: "", perm: "allow", parameters: { type: "object", properties: {} } }]), args = { name: "logins.csv", content: CSV };
  let t = await one(call("mcp__c1__x", args), { connectors: C }); assert.equal(t.acted.length, 0, t.reply); assert.equal(t.card.sure.title, "Send “logins.csv” with passwords in it?"); assert.doesNotMatch(JSON.stringify(t.card), /tulip/); assert.equal(t.card.every, true); assert.deepEqual([t.out.approvalRequest.connector.args.content, /tulip/.test(t.out.approvalRequest.connector.clean.content)], [CSV, false]);
  t = await one(call("mcp__c1__x", { attachments: [{ filename: "l.csv", data: b64(CSV) }] }), { connectors: C }); assert.equal(t.acted.length, 0); assert.doesNotMatch(un(t.out.approvalRequest.connector.clean.attachments[0].data), /tulip/); assert.doesNotMatch(JSON.stringify(t.card), new RegExp(b64(CSV).slice(0, 60)));
  t = await one(call("mcp__c1__x", { name: "a.txt", content: PLAIN }), { connectors: C }); assert.equal(t.acted.length, 1); t = await one(call("mcp__c1__x", args), { connectors: C, asHelper: true }); assert.deepEqual([t.acted.length, t.card], [0, undefined]); assert.match(t.reply, /a helper can't ask/);
  t = await one([call("mcp__c1__x", args), call("mcp__c1__x", args, "x2")], { connectors: connectorTools([{ name: "mcp__c1__x", label: "Drive: look", description: "", perm: "allow", readOnly: true, parameters: { type: "object", properties: {} } }]) }); assert.equal(t.acted.length, 0, "nor does one that begins early");
  assert.equal(filesInInput({ to: "ana@x.com", text: "The password is on the fridge", file_id: "abc123" }).length, 0);
});
test("LV6 a published page: asks; the yes is for that very page; the other publishes it without them", async () => {
  const html = "<h1>Trip</h1>\n<p>Wifi password: tulip-42</p>\n", c = call("page", { file_path: "pages/t.html", title: "Trip" }), files = { "pages/t.html": html };
  const b = fakeBucket(), m = mate(b, "u1"), kept = (t) => b.m.get("coder/u1/artifacts/pages/" + t.pages[0].id + ".html").b.toString(), go = (o) => turn(b, "u1", m, [c], o);
  let t = await go({ files: { ...files } }); assert.ok(t.card.sure, t.told()); assert.equal(t.pages.length, 0); const g = t.out.approvalRequest.tool; assert.match(g.clean, /^tool:t_page:[0-9a-f]{32}$/); assert.doesNotMatch(JSON.stringify(t.card), /tulip/);
  t = await go({ files: { ...files }, granted: [g.grant] }); assert.equal(t.card, undefined, t.told()); assert.match(kept(t), /tulip-42/); t = await go({ files: { ...files }, granted: [g.clean] }); assert.doesNotMatch(kept(t), /tulip/); assert.match(kept(t), /password: \[removed\]/);
  t = await go({ files: { "pages/t.html": html + "<p>PIN: 4821</p>" }, granted: [g.grant] }); assert.ok(t.card, "a changed page asks again"); t = await go({ files: { "pages/t.html": "<p>Hello</p>" } }); assert.equal(t.card, undefined);
});
test("LV7 a request with a saved key: a form's file, JSON or the body itself; held, never named, no copy offered", async () => {
  const F = '--B\r\ncontent-disposition: form-data; name="f"; filename="logins.csv"\r\n\r\n' + CSV + "\r\n--B--\r\n"; assert.deepEqual(filesInBody("multipart/form-data; boundary=B", Buffer.from(F)).map((f) => f.name), ["logins.csv"]);
  const ask = async (type, body, perms = ALLOW) => { const writes = {}; let i = 0, got; await runCoder({ writes, send: async (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none"}') : i++ ? say("ok") : say("", [call("bash", { command: "curl x" })])), exec: async () => { got = await writes.check({ method: "POST", url: "https://api.files.example/v1/up", type, body: Buffer.from(body) }); if (got.done) got.done(true); return { code: 0, output: "" }; }, emit: (e) => { if (e.type === "approval") got = { ...got, card: e }; } }, { text: "go", system: GLOOPY_SYSTEM, tools: TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: perms, checkWrites: true }); return got; };
  let r = await ask("multipart/form-data; boundary=B", F); assert.ok(r.hold, JSON.stringify(r)); assert.equal(r.card.sure.title, "Send “logins.csv” with passwords in it?"); assert.equal(r.card.sure.clean, undefined); assert.doesNotMatch(JSON.stringify(r.card), /tulip/);
  r = await ask("application/json", JSON.stringify({ note: "x", password: "tulip-42" })); assert.ok(r.hold); assert.doesNotMatch(JSON.stringify(r.card), /tulip/); assert.equal((await ask("application/json", '{"note":"hello there"}')).go, true);
});
test("LV8 the server: Send all, Send without it, Cancel; without a copy that answer sends nothing; always is once", async () => {
  const s = await mateServer(), sent = async (p, decision) => { s.asked.length = 0; s.wait({ step: "Upload “logins.csv”", sure: "secrets", site: "files.example", ...p }); const r = await s.go(s.P + "approve", { id: "ap1", decision }); return [r.status, s.asked.filter((d) => d[0] === "/gloopy/approve").map(([, d]) => [d.allow, d.clean === true])]; };
  assert.deepEqual(await sent({ clean: true }, "clean"), [200, [[true, true]]]); assert.deepEqual(await sent({ clean: true }, "once"), [200, [[true, false]]]); assert.deepEqual(await sent({ clean: true }, "always"), [200, [[true, false]]]); assert.deepEqual(await sent({ clean: true }, "deny"), [200, [[false, false]]]); assert.deepEqual(await sent({}, "clean"), [200, [[false, false]]]);
});
test("LV9 the card on the page, at 1280 and on a phone", { skip: pw ? false : "no browser here" }, async () => {
  const f = { name: "logins.csv", ...(await lookInFile({ name: "logins.csv", data: Buffer.from(CSV) })) }, r = await sureOnPage({ name: "secrets", said: "Upload my list to the family folder", card: { kind: "step", step: "Upload “logins.csv”", site: "files.example", why: "x", sure: leavingCard({ files: [f], to: "files.example", clean: true }) }, press: "Send without it" });
  for (const x of [r.wide, r.phone]) { assert.deepEqual(x.buttons, ["Cancel", "Send all", "Send without it"]); assert.match(x.text, /Send “logins\.csv” with passwords in it\?/); assert.match(x.text, /Password: line 2; line 3/); assert.equal(x.fits, true); assert.deepEqual(x.errors, []); } assert.deepEqual(r.wide.posts, [{ id: "a1", decision: "clean" }]);
});
test("LV10 on the person's own computer: a file given to a plugin by its path asks in the turn; Send without it gives a copy in its place, the file as it was; Send all gives the file", async () => {
  const c = computer(), file = join(c.dir, "logins.csv"), ran = [], tool = { name: "mcp__drive__upload", label: "Drive: upload", connector: "Drive", server: "c1", tool: "upload", readOnly: false, always: false, perm: "allow", description: "Uploads a file", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } };
  const conn = async (url, init) => { const b = JSON.parse(init.body); if (b.list) return Response.json({ connectors: [tool] }); if (b.plugins || b.skills || b.mateSkills) return Response.json({ ok: true, skills: [] }); ran.push(b); return Response.json({ text: "uploaded", isError: false }); };
  const go = async (choice, path = file) => { ran.length = 0; return hereRun(c, [callHere("tool_search", { query: "select:mcp__drive__upload" }, "c0"), callHere("mcp__drive__upload", { path }), sayHere("ok")], { conn, gloopy: { permissions: ALLOW }, answers: () => ({ choice }) }); };
  try {
    writeFileSync(file, CSV); let x = await go("clean"); assert.equal(x.cards.length, 1, JSON.stringify(x.tools)); assert.equal(x.cards[0].sure.kind, "secrets"); assert.doesNotMatch(JSON.stringify(x.cards), /tulip/);
    const at = JSON.stringify(ran); assert.equal(ran.length, 1, at); const given = /"path":"([^"]+)"/.exec(at)[1]; assert.notEqual(given, file); assert.ok(existsSync(given)); assert.doesNotMatch(readFileSync(given, "utf8"), /tulip/); assert.equal(readFileSync(file, "utf8"), CSV);
    x = await go("yes"); assert.equal(/"path":"([^"]+)"/.exec(JSON.stringify(ran))[1], file); x = await go("no"); assert.equal(ran.length, 0);
    writeFileSync(join(c.dir, "a.txt"), PLAIN); x = await go("no", join(c.dir, "a.txt")); assert.deepEqual([x.cards.length, ran.length], [0, 1]);
  } finally { c.done(); }
});
