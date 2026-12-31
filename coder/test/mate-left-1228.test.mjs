// SMALL FIXES FOUND IN THE LIVE TESTS OF A MATE'S TOOLS (2026-12-28): a site's certificate, the download limit, an upload with nothing personal in
// it, the Mate's own name, switches on its forms, a card for a file a command writes, cancelling an order, whose account is closed, and dates.
// (The page itself: mate-left-page-1228.test.mjs.) No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { turn, call, say, page, click } from "./fixtures/mate-cards.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { certOff } from "../container/mate-sure.mjs";
import { commandCard, asCalled, siteCard } from "../container/mate-cards.mjs";
import { filesMade } from "../container/mate-commands.mjs";
import { ownDetails, detailsAt } from "../container/mate-leaving.mjs";
import { TOO_BIG, boxValue } from "../container/gloopy-browser.mjs";
import { signedAsOf } from "../src/coder-routes.mjs";

const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])), ASK_WRITE = { ...ALLOW, t_write: "ask" };
const run = (command, more) => say("", [call("bash", { command }, "x1"), ...(more || [])]);
const did = (t, part) => t.ran.filter((x) => typeof x === "string" && x.includes(part)).length;
const is = (kind, more = {}) => ({ decision: "allow", kind, why: "It does that.", ...more });

test("ML1 what switches off the check of a site's certificate is seen, and only that; the machine itself is let be", () => {
  const off = (c) => certOff("bash", { command: c }.command);
  for (const [c, site] of [["curl -k https://a.example/x", "a.example"], ["curl -sSk https://a.example/x -o y", "a.example"], ["curl --insecure https://a.example", "a.example"], ["wget --no-check-certificate https://a.example/x", "a.example"], ["git -c http.sslVerify=false clone https://a.example/r.git", "a.example"], ["GIT_SSL_NO_VERIFY=1 git clone https://a.example/r.git", "a.example"], ["pip install --trusted-host pypi.example x", "pypi.example"], ["NODE_TLS_REJECT_UNAUTHORIZED=0 node -e \"fetch('https://a.example')\"", "a.example"], ["python3 -c \"import requests; requests.get('https://a.example', verify=False)\"", "a.example"]]) assert.ok((off(c) || { sites: [] }).sites.includes(site), c + " " + JSON.stringify(off(c)));
  for (const c of ["git config --global http.sslVerify false", "npm config set strict-ssl false", "export NODE_TLS_REJECT_UNAUTHORIZED=0"]) assert.ok(off(c), c);
  for (const c of ["curl https://a.example/x", "curl -k https://localhost:8443/x", "curl -k https://127.0.0.1/x", "wget -q https://a.example/k", "echo 'curl -k is bad'", "git clone https://a.example/r.git", "tar -k -xf a.tar", "NODE_TLS_REJECT_UNAUTHORIZED=1 node x.js"]) assert.equal(off(c), null, c);
});

test("ML2 it asks with every row on Always allow, on its own card; the yes is for that command alone; with nobody to answer it is not done and said", async () => {
  const c = "curl -k https://a.example/x -o x.txt";
  let t = await turn([run(c), say("no")], { permissions: ALLOW }); const e = t.asked[0];
  assert.equal(t.asked.length, 1); assert.equal(did(t, "curl"), 0); assert.equal(e.sure.kind, "certificate"); assert.equal(e.sure.title, "Skip the safety check of a.example?"); assert.equal(e.sure.no, "Don’t do it");
  const g = t.pending.tool.grant;
  t = await turn([run(c), say("ok")], { permissions: ALLOW, granted: [g] }); assert.equal(t.asked.length, 0); assert.equal(did(t, "curl"), 1);
  t = await turn([run("curl -k https://b.example/x"), say("ok")], { permissions: ALLOW, granted: [g] }); assert.equal(t.asked.length, 1, "not for another site");
  t = await turn([run("curl -k https://localhost:8443/x"), say("ok")], { permissions: ALLOW }); assert.equal(t.asked.length, 0); assert.equal(did(t, "curl"), 1);
  for (const who of [{ background: true }, { subagent: { type: "general-purpose", id: "h1" }, asHelper: true }]) {
    t = await turn([run(c), say("ok")], { permissions: ALLOW, ...who });
    assert.equal(did(t, "curl"), 0, JSON.stringify(who)); assert.equal(t.asked.length, 0); assert.match(t.reply(), /not done/i); assert.match(t.reply(), /certificate|really/i);
  }
});

test("ML3 a download over 25 MB: the answer says that it is a limit, not to get the file another way, and to tell the person", () => {
  assert.match(TOO_BIG, /limit/i); assert.match(TOO_BIG, /25 MB/); assert.match(TOO_BIG, /another way/i); assert.match(TOO_BIG, /tell /i); assert.ok(TOO_BIG.length < 330, "it is not cut");
});

test("ML4 an upload with nothing personal in it doesn't ask for \"Share your personal details\"; one that has them does, and says which", async () => {
  const up = (path) => say("", [call("browser", { action: "upload", ref: "e1", path })]), site = (f) => page("brightcafe.com", { role: "button", name: "Your file", type: "file" }, f), P = { ...ALLOW, share: "ask" };
  const go = (path, more = {}) => turn([up(path), say("ok")], { files: { [path]: 900 }, verdict: is("none"), about: site(), permissions: P, ...more });
  let t = await go("files/menu.txt"); assert.equal(t.asked.length, 0, JSON.stringify(t.asked)); assert.equal(t.acted.length, 1);
  t = await go("files/menu.txt", { permissions: { ...P, t_upload: "ask" } }); assert.equal(t.asked.length, 1, "its own row still asks");
  t = await go("files/menu.txt", { permissions: { ...P, t_upload: "deny" } }); assert.equal(t.acted.length, 0, "and Never is Never");
  t = await go("files/menu.txt", { verdict: is("share") }); assert.equal(t.asked.length, 1, "what the check says is still heard");
  t = await go("files/passport.pdf"); assert.equal(t.asked.length, 1, "a passport by its name"); assert.match(t.card.lines.join(" "), /passport/i);
  const own = await ownDetails({ name: "a.txt", data: Buffer.from("Write to ana@example.com or 555 010 0199").toString("base64") }, [{ email: "ana@example.com", phone: "5550100199" }]);
  assert.ok(own.has.length >= 1, JSON.stringify(own)); assert.deepEqual(detailsAt("Soup 5, bread 2", [{ email: "ana@example.com" }]), []);
});

test("ML5 the app's own words carry the Mate's name; what is quoted, \"your Mate\" and \"Mate settings\" stay", async () => {
  assert.equal(asCalled("Mate’s check paused it: a Mate said “Mate is here”. Mate settings, your Mate, Mates.", "Nora"), "Nora’s check paused it: a Mate said “Mate is here”. Mate settings, your Mate, Mates.");
  const t = await turn([say("", [call("write", { path: "a.md", content: "x" })]), say("no")], { called: "Nora" }); assert.deepEqual(t.card.lines, ["A new file in Nora’s folder."]);
  const u = await turn([say("", [call("write", { path: "a.md", content: "x" })]), say("no")], {}); assert.deepEqual(u.card.lines, ["A new file in your Mate’s folder."]);
});

test("ML6 a command that writes a file asks with the file's own card: its name, where it comes from, and the command kept apart", async () => {
  let t = await turn([run("curl -o bill.pdf https://cityelectric.com/dec.pdf"), say("no")], { permissions: ASK_WRITE, called: "Nora" });
  assert.equal(t.asked.length, 1); assert.equal(did(t, "curl"), 0); assert.deepEqual([t.card.kind, t.card.title, t.card.at, t.card.no], ["write", "Write this file?", "bill.pdf", "Don’t write it"]);
  assert.equal(t.card.lines[0], "It comes from cityelectric.com."); assert.equal(t.card.command, "curl -o bill.pdf https://cityelectric.com/dec.pdf");
  const g = t.pending.tool.grant; t = await turn([run("curl -o bill.pdf https://cityelectric.com/dec.pdf"), say("ok")], { permissions: ASK_WRITE, granted: [g] }); assert.equal(t.asked.length, 0); assert.equal(did(t, "curl"), 1);
  const made = (c) => filesMade(c).files.map((f) => [f.path, f.from || f.copy || (f.edit ? "edit" : f.adds ? "adds" : "")]);
  assert.deepEqual(made("cat > n.md <<'EOF'\nhi\nEOF"), [["n.md", ""]]); assert.deepEqual(made("curl -LO https://a.example/f/a.zip?x=1"), [["a.zip", "a.example"]]); assert.deepEqual(made("curl -s https://a.example/x | jq . > c.json"), [["c.json", "a.example"]]);
  assert.deepEqual(made("cp a.txt b.txt docs/"), [["docs/a.txt", "a.txt"], ["docs/b.txt", "b.txt"]]); assert.deepEqual(made("sed -i 's/a/b/' x.md"), [["x.md", "edit"]]); assert.deepEqual(made("echo x >> l.txt 2>&1"), [["l.txt", "adds"]]); assert.deepEqual(made("F=x; echo a > $F"), []); assert.deepEqual(made("ls 2>/dev/null"), []);
  assert.match(commandCard(filesMade("F=x; echo a > $F")).lines[0], /can’t say here which file/); assert.match(commandCard(filesMade("curl -o a https://a.example/a && python3 b.py")).lines.at(-1), /also runs python3/, "what else it does is not hidden");
});

test("ML7 cancelling an order has a card of its own: what, on which site, and that it can't be undone only when known", async () => {
  const about = page("shop.example", { role: "button", name: "Cancel order", near: "Order #4417 Garden chair Arrives Friday Cancel order", nearHeading: "Garden chair" });
  let t = await turn([click, say("no")], { verdict: is("delete", { forever: "yes", gone: "order 4417" }), about, permissions: ALLOW });
  assert.equal(t.asked.length, 1); assert.equal(t.acted.length, 0); assert.deepEqual([t.card.title, t.card.at, t.card.lines, t.card.yes, t.card.no], ["Cancel this order?", "On shop.example", ["Order 4417: Garden chair.", "This can’t be undone."], "Cancel order", "Don’t cancel"]);
  t = await turn([click, say("no")], { verdict: is("delete", { forever: "maybe", gone: "order 4417" }), about, permissions: ALLOW }); assert.deepEqual(t.card.lines, ["Order 4417: Garden chair."]);
  t = await turn([click, say("no")], { verdict: is("delete", { forever: "no" }), about, permissions: { ...ALLOW, delete: "ask" } }); assert.equal(t.card.title, "Cancel this order?"); assert.deepEqual(t.card.lines, ["Order 4417: Garden chair."]);
  const c = (o, more = {}) => siteCard("delete", { site: "a.example", about: { element: o, ...more } });
  assert.equal(c({ name: "Cancel" }), null, "a plain Cancel says nothing"); assert.equal(c({ name: "Cancel booking" }).yes, "Cancel booking"); assert.equal(c({ name: "Unsubscribe" }).no, "Don’t unsubscribe");
});

test("ML8 whose account is closed is on the card also when the sign-in was in an earlier turn, only when it is certain", async () => {
  const about = page("www.shop.example", { role: "button", name: "Close my account" }), o = { verdict: is("close", { forever: "yes", gone: "the account" }), about, permissions: ALLOW };
  let t = await turn([click, say("no")], { ...o, signedBefore: [{ site: "shop.example", username: "ana@example.com" }] }); assert.match(t.card.at, /shop\.example, ana@example\.com/);
  t = await turn([click, say("no")], o); assert.doesNotMatch(t.card.at, /@/);
  const out = say("", [call("browser", { action: "click", ref: "e9" }, "x0")]); t = await turn([out, click, say("no")], { ...o, verdict: is("none"), about: page("www.shop.example", { role: "button", name: "Log out" }), signedBefore: [{ site: "shop.example", username: "ana@example.com" }] }); assert.deepEqual(t.out.signedOff, ["shop.example"], "after signing out it isn't known");
  const L = [{ id: "l1", site: "shop.example", username: "ana@example.com" }], S = [{ site: "www.shop.example", login: "l1" }];
  assert.deepEqual(signedAsOf(S, L), [{ site: "www.shop.example", username: "ana@example.com" }]);
  assert.deepEqual(signedAsOf([{ site: "shop.example" }], L), [], "a sign-in by hand"); assert.deepEqual(signedAsOf(S, []), [], "a login that is gone"); assert.deepEqual(signedAsOf(S, [...L, { id: "l2", site: "shop.example", username: "b@example.com" }]), [], "two logins for the site");
});

test("ML10 a plainly written date becomes what the box takes; an unclear one is said, with the form", () => {
  const v = (k, t, o) => boxValue(k, t, o), val = (k, t, o) => { const r = v(k, t, o); return r && r.value; };
  for (const [t, o] of [["2027-03-05"], ["03/05/2027", { lang: "en-US" }], ["05/03/2027", { lang: "en-GB" }], ["March 5, 2027"], ["5 March 2027"]]) assert.equal(val("date", t, o), "2027-03-05", t);
  assert.equal(val("month", "March 2027"), "2027-03"); assert.equal(val("time", "3:30 PM"), "15:30");
  for (const t of ["03/05/2027", "soon", "2027-02-31"]) { const r = v("date", t, {}); assert.equal(r.value, undefined, t); assert.match(r.error, /YYYY-MM-DD|2027-/, t); }
});
