// A TEAM'S SECURITY, ATTACKED (2026-12-25; src/team-secure.mjs, team-sso.mjs, team-domains.mjs, team-secure-routes.mjs). Through the
// real Worker, with a pretend Supabase, company and name service (secure-fakes.mjs). No network, no account, no AI call.
import { readPush } from "../src/coder-push.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { world, metadata, SERVICE, APP } from "./secure-fakes.mjs";
import { cleanDomain, isPublicMail, privateIp } from "../src/team-domains.mjs";
import { gate, SSO_MS, WORK_MS, RESET_MS } from "../src/team-secure.mjs";
import { freshTeam, make, applyBill } from "../src/team-ledger.mjs";
import { SECURE_OPS } from "../src/team-secure.mjs";

const HOUR = 3600000;
const run = (name, fn) => test(name, async (t) => { const w = world(); t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 25, 9) }); try { await fn(w, t, (ms) => t.mock.timers.setTime(Date.now() + ms)); } finally { w.close(); } });
const inTeam = (w, who, id, path = "/api/coder/projects") => w.call(path, { who, team: id });
const why = async (p) => { const r = await p; return r.status === 200 ? "ok" : r.d.place || r.d.why || r.status; };
const events = async (w, t) => (await w.sec(t.owner, t.id)).d.events.map((e) => e.k);

run("a domain: proved by its own settings, one team each, never public mail", async (w) => {
  const a = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), b = await w.makeTeam("mallory@evil-corp.com", "Evil");
  for (const d of ["gmail.com", "mail.yahoo.co.uk", "outlook.com", "icloud.com"]) assert.equal((await w.sec(b.owner, b.id, "domain", { name: d })).status, 400, d);
  for (const d of ["localhost", "10.0.0.1", "a b.com", "x", "corp.internal", "sunny-shop.com:8080@x"]) assert.equal((await w.sec(b.owner, b.id, "domain", { name: d })).status, 400, d);
  // Asked for, not proved: nothing is theirs.
  const ask = await w.sec(b.owner, b.id, "domain", { name: "sunny-shop.com" });
  assert.equal(ask.d.domains[0].ok, 0);
  assert.equal(await why(w.sec(b.owner, b.id, "domain/check", { name: "sunny-shop.com" })), "notyet");
  // Another team's line, a line under another name, and a name service that is down prove nothing.
  w.txt.set("sunny-shop.com", ["gofarther-domain-verification=" + "0".repeat(40), { name: "elsewhere.test", type: 16, data: '"gofarther-domain-verification=' + ask.d.domains[0].token + '"' }]);
  assert.equal(await why(w.sec(b.owner, b.id, "domain/check", { name: "sunny-shop.com" })), "notyet");
  w.sb.dnsDown = true; assert.equal((await w.sec(b.owner, b.id, "domain/check", { name: "sunny-shop.com" })).status, 502); w.sb.dnsDown = false;
  assert.equal(await why(w.sec(b.owner, b.id, "connect", { xml: metadata("https://idp.evil-corp.com") })), "domain", "no connection before a proved domain");
  assert.equal((await w.prove(a.owner, a.id, "sunny-shop.com")).d.domains[0].ok > 0, true);
  assert.equal(await why(w.prove(b.owner, b.id, "sunny-shop.com")), "taken", "even with a right line of their own");
  await w.sec(a.owner, a.id, "domain/drop", { name: "sunny-shop.com" });
  assert.equal(await why(w.prove(b.owner, b.id, "sunny-shop.com")), "ok", "given up: free for whoever proves it");
});
test("domain names and addresses", () => {
  assert.equal(cleanDomain(" https://Bücher.de/x "), "xn--bcher-kva.de"); assert.equal(cleanDomain("@Sunny-Shop.com."), "sunny-shop.com");
  assert.equal(isPublicMail("gmail.com") && isPublicMail("x.gmail.com") && !isPublicMail("notgmail.com"), true);
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1"]) assert.equal(privateIp(ip), true, ip);
  for (const ip of ["1.1.1.1", "172.32.0.1", "2606:4700::1111", "2001:4860:4860::8888"]) assert.equal(privateIp(ip), false, ip);
});
run("the metadata link never reaches inside, and has a size", async (w) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"); await w.prove(t.owner, t.id, "sunny-shop.com");
  const put = (link) => w.sec(t.owner, t.id, "connect", { link });
  w.hosts.set("inside.sunny-shop.com", ["10.0.0.5"]); w.hosts.set("both.sunny-shop.com", ["93.184.216.34", "169.254.169.254"]); w.hosts.set("v6.sunny-shop.com", ["fd00::1"]); w.hosts.set("good.sunny-shop.com", ["93.184.216.34"]);
  for (const u of ["https://inside.sunny-shop.com/m", "https://both.sunny-shop.com/m", "https://v6.sunny-shop.com/m", "https://good.sunny-shop.com/hop"]) w.files.set(u, { xml: metadata("https://x") });
  w.files.set("https://good.sunny-shop.com/hop", { to: "https://inside.sunny-shop.com/m" });
  const before = w.sb.calls.length;
  for (const l of ["http://good.sunny-shop.com/m", "https://127.0.0.1/m", "https://2130706433/m", "https://0x7f.1/m", "https://[::1]/m", "https://localhost/m", "https://metadata.google.internal/m", "https://good.sunny-shop.com:8443/m", "https://u:p@good.sunny-shop.com/m", "file:///etc/passwd", "", "https://inside.sunny-shop.com/m", "https://both.sunny-shop.com/m", "https://v6.sunny-shop.com/m", "https://good.sunny-shop.com/hop"]) assert.equal((await put(l)).status, 400, l);
  const asked = w.sb.calls.slice(before).filter((c) => !/dns/.test(c.host) && c.path !== "/auth/v1/user");
  assert.deepEqual(asked.map((c) => c.host + c.path), ["good.sunny-shop.com/hop"], "nothing private was ever asked, and Supabase was told nothing");
  w.files.set("https://good.sunny-shop.com/big", { xml: metadata("https://x") + " ".repeat(600 * 1024) }); assert.match((await put("https://good.sunny-shop.com/big")).d.error, /too big/);
  assert.equal((await w.sec(t.owner, t.id, "connect", { xml: metadata("https://x") + " ".repeat(600 * 1024) })).status, 413);
  for (const x of ["<html/>", metadata("https://x", '<!DOCTYPE a [<!ENTITY b SYSTEM "file:///etc/passwd">]>')]) assert.equal((await w.sec(t.owner, t.id, "connect", { xml: x })).status, 400);
  w.files.set("https://good.sunny-shop.com/m", { xml: metadata("https://idp.sunny-shop.com") });
  assert.equal((await put("https://good.sunny-shop.com/m")).d.sso.host, "idp.sunny-shop.com");
});

run("a company speaks only for its own domain", async (w) => {
  const t = await w.withSso("mallory@evil-corp.com", "evil-corp.com", "Evil"), victim = await w.byCode("vic@sunny-shop.com");
  await w.sec(t.owner, t.id, "sso", { join: true });
  // Evil's own company side says "this is vic@sunny-shop.com".
  assert.equal((await w.byCompany("mallory@evil-corp.com", { email: "vic@sunny-shop.com" })).why, "domain");
  assert.equal((await w.byCompany("mallory@evil-corp.com", { email: "vic@sunny-shop.com.evil-corp.com" })).why, "domain", "a longer name is another domain");
  assert.equal([...w.sb.tokens.values()].filter((x) => w.sb.users.get(x.uid).app_metadata.provider !== "email").length, 0, "the refused sessions were ended");
  // First sent with the victim's address, then the same company person with one of their own: their account's address stays the victim's.
  const c = await w.byCompany("mallory@evil-corp.com", { email: "eve@evil-corp.com", id: "id-vic@sunny-shop.com" });
  assert.equal(w.sb.users.get(c.uid).email, "vic@sunny-shop.com");
  const s = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), secret = await w.invite(s.owner, s.id, "vic@sunny-shop.com");
  assert.equal((await w.call("/api/coder/team/join", { who: c, body: { team: s.id, secret } })).status, 403, "that address opens no invite");
  assert.equal((await w.call("/api/coder/team/invite", { who: c, body: { team: s.id, secret } })).status, 403);
  assert.equal((await inTeam(w, c, s.id)).status, 403);
  assert.equal(await why(w.call("/api/coder/team/" + s.id, { who: c })), "personal");
  assert.equal((await inTeam(w, victim, "")).status, 200, "the victim's own place is untouched");
  assert.ok((await events(w, t)).includes("no_domain"));
});

run("a company account opens its team, never a Personal place or another team", async (w) => {
  const t = await w.withSso(), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com"), other = await w.makeTeam("mallory@evil-corp.com", "Evil");
  const c = await w.byCompany("leo@sunny-shop.com");
  assert.notEqual(c.uid, leo.uid); assert.equal(c.team.id, t.id); assert.deepEqual(c.place, { id: t.id, uid: Object.values(w.kept(t.id).people).find((p) => p.email === "leo@sunny-shop.com").place }, "its one place comes with it");
  assert.equal((await w.call("/api/coder/projects", { who: c })).status, 200);
  assert.equal(await why(inTeam(w, c, t.id)), "ok");
  const place = (p) => w.call("/api/coder/team/" + t.id, { who: p }).then((r) => r.d.me);
  assert.deepEqual(await place(c), await place(leo), "the same person, with the same work, either way in");
  for (const p of ["/api/coder/projects", "/api/coder/plan", "/api/coder/me", "/api/coder/desktop", "/api/coder/github"]) assert.equal((await w.call(p, { who: c, team: null, ...(p.endsWith("desktop") ? { body: {} } : {}) })).d.place, "personal", p);
  assert.equal(await why(inTeam(w, c, other.id)), "gone");
  assert.equal((await w.call("/api/coder/team", { who: c, body: { name: "Mine" } })).status, 403);
  // What a person can change about themselves changes nothing here.
  Object.assign(w.sb.users.get(c.uid).user_metadata, { provider: "email", email: "ana@sunny-shop.com", role: "owner" });
  assert.equal((await w.call("/api/coder/projects", { who: c, team: null })).d.place, "personal");
  // Told by the session alone, were the account's record silent.
  w.sb.users.get(c.uid).app_metadata = {}; w.sb.users.get(c.uid).identities = [];
  assert.equal((await w.call("/api/coder/projects", { who: c, team: null })).d.place, "personal");
  // A company's own session, had straight from Supabase, has no proof of ours.
  assert.equal((await w.call("/api/coder/projects", { who: { session: c.session, proof: "x" } })).status, 401);
  assert.equal((await w.call("/api/coder/projects", { who: { session: c.session, proof: leo.proof } })).status, 401, "another session's proof");
});

run("another person at the same address is not them", async (w) => {
  const t = await w.withSso(), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com");
  assert.ok((await w.byCompany("leo@sunny-shop.com")).session);
  assert.equal((await w.byCompany("leo@sunny-shop.com", { email: "leo@sunny-shop.com", id: "a-new-leo" })).why, "other");
  // Nor can somebody already signed in come in as somebody else.
  assert.equal(await w.pass(leo, t.id, { email: "ana@sunny-shop.com" }), "other");
  const mia = await w.join(t.owner, t.id, "mia@sunny-shop.com");
  assert.equal(await w.pass(mia, t.id, { email: "leo@sunny-shop.com" }), "other");
  assert.equal(await w.pass(mia, t.id, { email: "mia@sunny-shop.com" }), "ok");
  // Let in by hand: the Owner says the new one is them.
  const uid = (await w.sec(t.owner, t.id)).d.people.find((p) => p.email === "leo@sunny-shop.com").uid;
  assert.equal((await w.sec(mia, t.id, "unlink", { uid })).status, 403);
  await w.sec(t.owner, t.id, "unlink", { uid });
  assert.ok((await w.byCompany("leo@sunny-shop.com", { email: "leo@sunny-shop.com", id: "a-new-leo" })).session);
});

run("company sign-in needed: every call, by the session, for a while", async (w, _t, later) => {
  const t = await w.withSso(), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com");
  assert.equal(await why(inTeam(w, leo, t.id)), "ok");
  const r = await w.sec(t.owner, t.id, "sso", { need: true }); assert.equal(r.d.sso.need, true);
  assert.equal(await why(inTeam(w, leo, t.id)), "sso", "a session from before is refused, reading too");
  assert.equal(await why(w.call("/api/coder/team/" + t.id, { who: leo })), "sso", "and on the team's own pages");
  assert.equal((await inTeam(w, leo, "")).status, 200, "Personal stays open");
  assert.equal((await w.call("/api/coder/team", { who: leo })).d.teams[0].stop, "sso");
  assert.equal(await w.pass(leo, t.id, { email: "leo@sunny-shop.com" }), "ok");
  assert.equal(await why(inTeam(w, leo, t.id)), "ok");
  const again = await w.byCode("leo@sunny-shop.com");
  assert.equal(await why(inTeam(w, again, t.id)), "sso", "one session's pass is no other's");
  const c = await w.byCompany("leo@sunny-shop.com");
  later(SSO_MS + 1);
  assert.equal(await why(inTeam(w, leo, t.id)), "sso"); assert.equal(await why(inTeam(w, c, t.id)), "sso", "a company session too");
  assert.equal(await w.pass(c, t.id, { email: "leo@sunny-shop.com" }), "ok"); assert.equal(await why(inTeam(w, c, t.id)), "ok");
  // The way back in: the Owner, with a second step.
  assert.equal(await why(inTeam(w, t.owner, t.id)), "ok");
  await w.call("/api/auth/mfa/off", { who: t.owner, body: { code: "654321" } }).then((x) => Object.assign(t.owner, { session: x.d.session, proof: x.d.proof }));
  assert.equal(await why(inTeam(w, t.owner, t.id)), "mfa");
  assert.equal(await w.pass(t.owner, t.id, { email: "ana@sunny-shop.com" }), "ok"); assert.equal(await why(inTeam(w, t.owner, t.id)), "ok", "or the company");
});

run("only the Owner sets any of it, whatever the seat; and nobody can lock the team", async (w) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), pro = await w.twoStep(await w.join(t.owner, t.id, "pro@sunny-shop.com", "premium")), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com"), evil = await w.makeTeam("mallory@evil-corp.com", "Evil");
  const ASKS = [["", undefined], ["go", { test: true }], ["mfa", { on: true }], ["mfa", { on: false }], ["sso", { on: true }], ["sso", { on: false }], ["sso", { need: true }], ["sso", { join: true }], ["disconnect", { sure: "DISCONNECT" }], ["domain", { name: "evil-corp.com" }], ["domain/check", { name: "sunny-shop.com" }], ["domain/drop", { name: "sunny-shop.com" }], ["connect", { xml: metadata("https://idp.evil.com") }], ["reset", { uid: leo.uid }], ["reset", { uid: leo.uid, stop: true }], ["unlink", { uid: leo.uid }]];
  const closed = async (when) => { for (const [who, name] of [[pro, "a Premium seat"], [{ ...leo }, "a Standard seat"]]) for (const [what, b] of ASKS) if (!(who.uid === leo.uid && b && b.stop)) assert.equal((await w.sec(who, t.id, what, b)).status, 403, name + ", " + when + ": " + (what || "view")); for (const [what, b] of [...ASKS, ["mine", undefined]]) { const x = (await w.sec(evil.owner, t.id, what, b)); assert.equal(x.d.place, "gone", "another team's Owner: " + (what || "view")); } };
  const same = JSON.stringify(w.kept(t.id).sec || null); await closed("nothing set"); assert.equal(JSON.stringify(w.kept(t.id).sec || null), same);
  // (A person whose record says "admin", from an older idea of teams, is nobody special here.)
  Object.values(w.kept(t.id).people).find((p) => p.uid === pro.uid).role = "admin"; await closed("an old admin"); Object.values(w.kept(t.id).people).find((p) => p.uid === pro.uid).role = "member";
  await w.prove(t.owner, t.id, "sunny-shop.com");
  assert.equal(await why(w.sec(t.owner, t.id, "sso", { on: true })), "test");
  await w.sec(t.owner, t.id, "connect", { xml: metadata("https://idp.sunny-shop.com") });
  assert.equal(await why(w.sec(t.owner, t.id, "sso", { on: true })), "test", "connected, not tried");
  assert.equal(await w.pass(t.owner, t.id, { email: "ana@elsewhere.com" }, true), "testdomain"); assert.equal(await why(w.sec(t.owner, t.id, "sso", { on: true })), "test");
  assert.equal(await w.pass(t.owner, t.id, { email: "ana@sunny-shop.com" }, true), "ok");
  await w.sec(t.owner, t.id, "connect", { xml: metadata("https://idp.sunny-shop.com") });
  assert.equal(await why(w.sec(t.owner, t.id, "sso", { on: true })), "test", "changed since the test: tried again first");
  await w.pass(t.owner, t.id, { email: "ana@sunny-shop.com" }, true); assert.equal((await w.sec(t.owner, t.id, "sso", { on: true, need: true })).d.sso.need, true);
  assert.equal((await w.sec(t.owner, t.id, "connect", { xml: metadata("https://other.example") })).status, 409, "no other company while it is on");
  assert.equal(await why(w.sec(t.owner, t.id, "domain/drop", { name: "sunny-shop.com" })), "lastdomain");
  // The company's side broken: the Owner still gets in, with an email code and the second step, and puts it right.
  w.sb.samlOff = true; const back = await w.byCode("ana@sunny-shop.com"); assert.equal((await inTeam(w, back, t.id)).d.mfa, true, "not with the code alone");
  const v = await w.call("/api/auth/mfa/verify", { who: back, body: { code: "654321" } }); Object.assign(back, { session: v.d.session, proof: v.d.proof });
  assert.equal(await why(inTeam(w, back, t.id)), "ok"); assert.equal((await w.sec(back, t.id, "sso", { need: false })).d.sso.need, false); w.sb.samlOff = false;
  await w.pass(leo, t.id, { email: "leo@sunny-shop.com" }); await closed("on"); assert.equal(w.kept(t.id).sec.sso.on, true);
  assert.equal((await w.call("/api/coder/team/" + t.id + "/security/mfa", { who: t.owner, body: { on: true }, headers: { origin: "https://evil.example" } })).status, 403);
  // Two teams can't have one company sign-in.
  await w.prove(evil.owner, evil.id, "evil-corp.com");
  assert.match((await w.sec(evil.owner, evil.id, "connect", { xml: metadata("https://idp.sunny-shop.com") })).d.error, /another team/);
});

run("two-step sign-in for everyone can't be walked around", async (w) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com");
  const bare = await w.byCode("bea@bare-shop.com"); w.env.CODER_USERS += ",bea@bare-shop.com"; const own = (await w.call("/api/coder/team", { who: bare, body: { name: "Bare", emails: [] } })).d.made; assert.equal(await why(w.sec(bare, own.id, "mfa", { on: true })), "two", "the Owner has it first");
  await inTeam(w, leo, t.id);
  const v = (await w.sec(t.owner, t.id, "mfa", { on: true })).d; assert.equal(v.mfa.on, true); assert.equal(v.people.find((p) => p.name === "leo").two, false);
  assert.equal(await why(inTeam(w, leo, t.id)), "mfa", "an old session"); assert.equal(await why(w.call("/api/coder/team/" + t.id, { who: leo })), "mfa");
  for (const p of ["/api/coder/me", "/api/coder/desktop", "/api/coder/local/model"]) assert.equal((await inTeam(w, leo, t.id, p)).status >= 400, true, p);
  assert.equal((await inTeam(w, leo, "")).status, 200, "Personal stays open");
  // An authenticator begun and never finished is none.
  await w.call("/api/auth/mfa/enroll", { who: leo, body: {} }); assert.equal(await why(inTeam(w, leo, t.id)), "mfa");
  const old = { session: leo.session, proof: leo.proof }; await w.twoStep(leo);
  assert.equal(await why(inTeam(w, leo, t.id)), "ok"); assert.equal((await inTeam(w, old, t.id)).d.mfa, true, "the session from before its code");
  const off = await w.call("/api/auth/mfa/off", { who: leo, body: { code: "654321" } });
  assert.equal(await why(inTeam(w, { session: off.d.session, proof: off.d.proof }, t.id)), "mfa", "turned off again");
});
run("two steps, or the company's own; or both", async (w) => {
  const t = await w.withSso(); await w.join(t.owner, t.id, "leo@sunny-shop.com");
  await w.sec(t.owner, t.id, "mfa", { on: true });
  const c = await w.byCompany("leo@sunny-shop.com"); assert.equal(await why(inTeam(w, c, t.id)), "ok");
  await w.sec(t.owner, t.id, "mfa", { also: true }); assert.equal(await why(inTeam(w, c, t.id)), "mfa");
  await w.twoStep(c); assert.equal(await why(inTeam(w, c, t.id)), "ok");
});

run("gone from the team, or the company switched off: over at once", async (w) => {
  const t = await w.withSso(); await w.sec(t.owner, t.id, "sso", { join: true });
  const c = await w.byCompany("new@sunny-shop.com"); assert.equal(await why(inTeam(w, c, t.id)), "ok", "joined by themselves");
  const uid = Object.values(w.kept(t.id).people).find((p) => p.email === "new@sunny-shop.com").uid;
  assert.equal(w.kept(t.id).people[uid].role, "member");
  await w.call("/api/coder/team/" + t.id + "/remove", { who: t.owner, body: { uid } });
  assert.equal(await why(inTeam(w, c, t.id)), "gone");
  assert.equal((await w.byCompany("new@sunny-shop.com")).why, "removed", "and doesn't walk back in");
  await w.sec(t.owner, t.id, "sso", { join: false }); assert.equal((await w.byCompany("else@sunny-shop.com")).why, "invite");
  await w.invite(t.owner, t.id, "new@sunny-shop.com"); const back = await w.byCompany("new@sunny-shop.com"); assert.equal(await why(inTeam(w, back, t.id)), "ok", "invited again");
  await w.sec(t.owner, t.id, "sso", { on: false });
  assert.equal(await why(inTeam(w, back, t.id)), "ssooff"); assert.match((await w.byCompany("new@sunny-shop.com")).why, /switched off/);
  // Their company account is shut: with a code sent to the same address they are who they were.
  const mail = await w.byCode("new@sunny-shop.com"); assert.equal(await why(inTeam(w, mail, t.id)), "ok");
  assert.equal(w.kept(t.id).people[uid] ? Object.values(w.kept(t.id).people).filter((p) => !p.removed && p.email === "new@sunny-shop.com").length : 1, 1);
  assert.equal((await inTeam(w, mail, "")).status, 200, "with a Personal place of their own");
  await w.sec(t.owner, t.id, "sso", { on: true });
  assert.equal((await w.sec(t.owner, t.id, "disconnect", { sure: "yes" })).status, 400); assert.equal((await w.sec(t.owner, t.id, "disconnect", { sure: "DISCONNECT" })).d.sso.set, false);
  assert.equal(w.sb.providers.size, 0); assert.equal((await inTeam(w, back, t.id)).status, 401, "its sessions ended at the sign-in service too");
});
run("an email session of somebody else can't take a company person's place", async (w) => {
  const t = await w.withSso(); await w.sec(t.owner, t.id, "sso", { join: true });
  await w.byCompany("new@sunny-shop.com");
  const same = await w.byCode("new@sunny-shop.com"); assert.equal(await why(inTeam(w, same, t.id)), "gone", "while the company signs people in, it is what says who they are");
  const other = await w.byCode("x@sunny-shop.com"); assert.match(await w.pass(other, t.id, { email: "new@sunny-shop.com" }), /^no:/);
});

run("the way back is used once, by whoever began it", async (w) => {
  const t = await w.withSso(); await w.join(t.owner, t.id, "leo@sunny-shop.com");
  const mine = w.secret(), a = await w.call("/api/auth/sso/start", { body: { email: "leo@sunny-shop.com", h: await mine.h() } }), at = w.company(a.d.url, { email: "leo@sunny-shop.com" });
  const s = new URL(APP + at).searchParams.get("s");
  // A victim made to finish a sign-in an attacker began: the attacker's secret doesn't open the victim's id, and the id is once only.
  const b = await w.call(at), id = /gf_oauth=([\w-]{43})/.exec(b.to)[1];
  assert.equal((await w.call(at)).to, "/#gf_sso=failed", "again: nothing");
  assert.equal((await w.call("/api/auth/oauth/claim", { body: { id, k: w.secret().k } })).status, 401);
  assert.equal((await w.call("/api/auth/oauth/claim", { body: { id, k: mine.k } })).status, 200); assert.equal((await w.call("/api/auth/oauth/claim", { body: { id, k: mine.k } })).status, 401);
  assert.equal((await w.call("/api/auth/sso/callback?s=" + s + "&code=x")).to, "/#gf_sso=failed"); assert.equal((await w.call("/api/auth/sso/callback?s=../../x&code=x")).to, "/#gf_sso=failed");
  // A flow of this kind can't be finished at the other providers' address, where no team is asked.
  const c = await w.call("/api/auth/sso/start", { body: { email: "leo@sunny-shop.com", h: await mine.h() } }), there = w.company(c.d.url, { email: "leo@sunny-shop.com" });
  assert.equal((await w.call(there.replace("/sso/", "/oauth/"))).to, "/#gf_oauth_error=1");
  // The phone app's: a page with a button for the app; and a renewed session is still the team's alone.
  const f = await w.call("/api/auth/sso/start", { body: { email: "leo@sunny-shop.com", h: await mine.h(), from: "phone" } }), page = await w.call(w.company(f.d.url, { email: "leo@sunny-shop.com" })); assert.equal(page.status, 200);
  const got = (await w.call("/api/auth/oauth/claim", { body: { id: /signin\?id=([\w-]{43})/.exec(page.raw)[1], k: mine.k } })).d, r2 = (await w.call("/api/auth/refresh", { body: { refresh_token: got.session.refresh_token, proof: got.proof } })).d;
  assert.equal(got.place.id, t.id); assert.equal((await w.call("/api/coder/projects", { who: { session: r2.session, proof: r2.proof }, team: t.id })).status, 200); assert.equal((await w.call("/api/coder/projects", { who: { session: r2.session, proof: r2.proof }, team: null })).d.place, "personal");
  // The desktop app's: back through the app's own link.
  const d = await w.call("/api/auth/sso/start", { body: { email: "leo@sunny-shop.com", h: await mine.h(), from: "desktop" } });
  assert.match((await w.call(w.company(d.d.url, { email: "leo@sunny-shop.com" }))).to, /^gofarther:\/\/signin\?id=[\w-]{43}$/);
});

run("a second step comes off slowly, and its owner can stop it", async (w, _t, later) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), pro = await w.join(t.owner, t.id, "pro@sunny-shop.com", "premium"), leo = await w.twoStep(await w.join(t.owner, t.id, "leo@sunny-shop.com"));
  await inTeam(w, leo, t.id); await inTeam(w, t.owner, t.id);
  const uid = leo.uid, ask = (who, u = uid) => w.sec(who, t.id, "reset", { uid: u });
  const told = async () => (await readPush(w.env, w.env.CODER_BUCKET, uid)).subs.length, b64 = (n, x) => Buffer.alloc(n, x).toString("base64url");
  assert.equal((await w.call("/api/coder/push/subscribe", { who: leo, team: "", body: { endpoint: "https://fcm.googleapis.com/fcm/send/lost", keys: { p256dh: b64(65, 4), auth: b64(16, 5) } } })).status, 200);
  assert.equal((await ask(pro)).status, 403); assert.equal((await ask(leo, t.owner.uid)).status, 403); assert.equal((await ask(t.owner, t.owner.uid)).status, 403);
  assert.equal((await ask(t.owner)).status, 200);
  const needs = async () => { const p = await w.byCode("leo@sunny-shop.com"); return { p, d: (await w.call("/api/auth/mfa/status", { who: p, body: {} })).d }; };
  assert.equal((await needs()).d.needed, true, "not yet"); assert.equal((await needs()).d.needed, true);
  assert.equal((await w.sec(leo, t.id, "mine")).d.reset.by, "ana", "they are told");
  // Stopped by them.
  assert.equal((await w.sec(leo, t.id, "reset", { stop: true })).status, 200); later(RESET_MS + HOUR); assert.equal((await needs()).d.needed, true);
  // Stopped by using it: whoever has it has not lost it.
  await ask(t.owner); const { p } = await needs(); await w.call("/api/auth/mfa/verify", { who: p, body: { code: "654321" } }); later(RESET_MS + HOUR); assert.equal((await needs()).d.needed, true);
  // Removed from the team meanwhile: nothing comes off.
  await ask(t.owner); later(RESET_MS - HOUR); assert.equal((await needs()).d.needed, true); later(2 * HOUR);
  assert.equal(await told(), 1);
  const now = await needs(); assert.equal(await told(), 0, "and no device of theirs is told anything until notifications are turned on there again"); assert.equal(now.d.needed, false); assert.equal(now.d.on, false);
  assert.equal(await why(inTeam(w, now.p, "")), "ok"); assert.equal((await inTeam(w, leo, "")).status, 401, "every other session is over");
  assert.ok((await events(w, t)).includes("reset_done"));
});
run("a second step asked for by a team that let the person go stays on", async (w, _t, later) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), leo = await w.twoStep(await w.join(t.owner, t.id, "leo@sunny-shop.com")); await inTeam(w, leo, t.id);
  await w.sec(t.owner, t.id, "reset", { uid: leo.uid }); await w.call("/api/coder/team/" + t.id + "/remove", { who: t.owner, body: { uid: leo.uid } }); later(RESET_MS + HOUR);
  const p = await w.byCode("leo@sunny-shop.com"); assert.equal((await w.call("/api/auth/mfa/status", { who: p, body: {} })).d.needed, true);
  assert.equal(w.sb.users.get(leo.uid).factors.length, 1);
});
run("a deleted team lets go of its company and its domain", async (w) => {
  const t = await w.withSso(), c = await w.byCompany("ana@sunny-shop.com"), n = await w.makeTeam("mia@sunny-shop.com", "Again"); assert.equal(w.sb.providers.size, 1);
  assert.match((await w.prove(n.owner, n.id, "sunny-shop.com")).d.error, /Another team/);
  assert.equal((await w.call("/api/coder/team/" + t.id + "/delete", { who: t.owner, body: { confirm: "Sunny Shop" } })).d.deleted, true);
  assert.equal(w.sb.providers.size, 0); assert.notEqual((await inTeam(w, c, t.id)).status, 200); assert.equal(await why(w.prove(n.owner, n.id, "sunny-shop.com")), "ok"); assert.ok(w.kept(n.id).sec.domains[0].ok);
});

test("work that comes back by itself goes by what its person did last", () => {
  const now = 1e12, s = freshTeam(), p = { uid: "a", role: "member", email: "a@x.com" }; s.people.a = p;
  const S = (sso, mfa) => { s.sec = { mfa: { on: false, also: false, ...mfa }, sso: { on: false, need: false, ...sso }, domains: [], events: [], resets: {} }; };
  S({}, {}); assert.equal(gate(s, p, null, now), "");
  S({ on: true, need: true }, {}); assert.equal(gate(s, p, null, now), "sso"); p.ssoAt = now - WORK_MS + 1; assert.equal(gate(s, p, null, now), ""); p.ssoAt = now - WORK_MS; assert.equal(gate(s, p, null, now), "sso");
  S({}, { on: true }); assert.equal(gate(s, p, null, now), "mfa"); p.two = { mail: true }; assert.equal(gate(s, p, null, now), "");
  // A session nothing is known of passed nothing.
  assert.equal(gate(s, p, { uid: "a", sid: "", two: false, sso: null }, now), "mfa");
});
test("joining by themselves takes a free seat, or one to pay for first", () => {
  const now = 1e12, s = freshTeam(), day = 864e5; make(s, { id: "aaaaaaaaaaaa", uid: "own", email: "o@x.com", name: "o", team: "T", place: "p0", free: false }, now);
  s.bill.customer = "c"; applyBill(s, { seq: 1, customer: "c", sub: { id: "sub", status: "active", start: now - day, end: now + 20 * day, every: "month", seats: { standard: 0, premium: 1 }, paid: { standard: 0, premium: 1 } } }, now);
  s.sec = { mfa: {}, sso: { on: true, join: true, provider: "P" }, domains: [{ name: "x.com", ok: 1 }], events: [], resets: {} };
  const go = () => SECURE_OPS["sso.in"](s, { provider: "P", uid: "b", sub: "b", email: "b@x.com", sid: "h", place: "p1" }, now);
  const r = go(); assert.equal(r.why, "seat"); assert.deepEqual([r.need.standard, r.need.premium], [1, 1]); assert.equal(Object.keys(s.people).length, 1, "nobody sits before it is paid");
  applyBill(s, { seq: 2, customer: "c", sub: { id: "sub", status: "active", start: now - day, end: now + 20 * day, every: "month", seats: r.need, paid: r.need } }, now);
  assert.equal(go().ok, true); assert.equal(s.people.b.kind, "standard"); assert.ok(s.people.b.part.list.length); assert.equal(s.people.b.ver, 1, "and is asked to agree to who reads"); assert.ok(!s.people.b.yes);
});

run("typed at the sign-in card: the server says whose company it is", async (w) => {
  const t = await w.withSso(), ask = (email, company) => w.call("/api/auth/signin", { body: { email, ...(company ? { company } : {}) } });
  assert.deepEqual((await ask("leo@sunny-shop.com", true)).d, { ok: true, step: "company", domain: "sunny-shop.com" });
  assert.equal((await ask("leo@sunny-shop.com")).d.step, "code", "a code when that is asked for, and for an app from before");
  assert.equal((await ask("leo@else.com", true)).d.step, "code"); assert.equal((await ask("leo@gmail.com", true)).d.step, "code");
  assert.equal((await w.call("/api/auth/sso/start", { body: { email: "leo@else.com", h: "x".repeat(43) } })).status, 409);
  w.sb.samlOff = true; assert.equal((await w.call("/api/auth/sso/start", { body: { email: "leo@sunny-shop.com", h: "x".repeat(43) } })).status, 502); w.sb.samlOff = false;
  await w.sec(t.owner, t.id, "sso", { on: false }); assert.equal((await ask("leo@sunny-shop.com", true)).d.step, "code");
});
run("not set up, or teams off: plain words, and nothing is open", async (w) => {
  const t = await w.withSso(), c = await w.byCompany("ana@sunny-shop.com");
  w.env.SUPABASE_SERVICE_KEY = ""; let r = await w.sec(t.owner, t.id); assert.equal(r.d.ready, false); assert.equal(r.d.side, null);
  assert.equal((await w.sec(t.owner, t.id, "connect", { xml: metadata("https://z") })).d.notReady, true);
  w.env.SUPABASE_SERVICE_KEY = SERVICE; w.env.CODER_TEAMS = "off";
  assert.equal((await w.sec(t.owner, t.id)).status, 404); assert.equal((await w.call("/api/auth/signin", { body: { email: "leo@sunny-shop.com", company: true } })).d.step, "code");
  assert.equal((await w.call("/api/coder/projects", { who: c, team: null })).d.place, "personal"); assert.equal((await inTeam(w, c, t.id)).d.place, "off");
});
run("the manager's key and Supabase's words never leave the server", async (w) => {
  const t = await w.withSso(); await w.byCompany("ana@sunny-shop.com"); w.sb.samlOff = true; await w.sec(t.owner, t.id, "connect", { xml: metadata("https://idp.sunny-shop.com/saml") }); w.sb.samlOff = false;
  await w.sec(t.owner, t.id, "disconnect", { sure: "DISCONNECT" }); await w.sec(t.owner, t.id, "connect", { xml: '<EntityDescriptor x="1"/>' });
  const out = w.sb.answers.join("\n") + w.sb.logs.join("\n") + [...w.env.CODER_BUCKET.m.values()].map((o) => o.v).join("\n") + JSON.stringify(w.kept(t.id));
  assert.equal(out.includes(SERVICE), false); assert.equal(/secret internals|SAML 2\.0 is disabled/.test(out), false);
  assert.ok(w.sb.calls.some((c) => c.service)); assert.equal(w.sb.calls.filter((c) => c.service).every((c) => c.host === "sb.test" && c.path.startsWith("/auth/v1/admin/")), true);
});

run("a team with rules is only handed to somebody those rules let in", async (w) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), pro = await w.join(t.owner, t.id, "pro@sunny-shop.com", "premium"), give = (uid) => w.call("/api/coder/team/" + t.id + "/hand", { who: t.owner, body: { uid } });
  await w.sec(t.owner, t.id, "mfa", { on: true });
  const r = await give(pro.uid); assert.equal(r.status, 409); assert.match(r.d.error, /turn on two-step sign-in first/); assert.equal(w.kept(t.id).people[t.owner.uid].role, "owner");
  await w.twoStep(pro); await inTeam(w, pro, t.id); assert.equal((await give(pro.uid)).status, 200); assert.equal(w.kept(t.id).people[pro.uid].role, "owner");
  assert.equal((await w.sec(t.owner, t.id, "mfa", { on: false })).status, 403, "the Owner before has no say now"); assert.equal((await w.sec(pro, t.id, "mfa", { on: false })).status, 200);
});
