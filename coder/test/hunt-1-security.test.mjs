// COMPANY SIGN-IN, TWO-STEP AND THEIR LIMITS, HUNTED (2026-12-26): through the real Worker with secure-fakes.mjs. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world, metadata } from "./secure-fakes.mjs";
import { RESET_MS, DOMAINS_MAX, SECURE_OPS } from "../src/team-secure.mjs";
import { METADATA_MAX, readMetadata } from "../src/team-domains.mjs";
import { START_TRIES } from "../src/team-sso.mjs";
import { CODE_WINDOW_MS, MFA_TRIES, TRUST_MS, makeTrust, readTrust } from "../src/coder-auth.mjs";
import { TEAM } from "../src/team-config.mjs";

const HOUR = 3600000;
const run = (name, fn) => test(name, async (t) => { const w = world(); t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 26, 9) }); try { await fn(w, t, (ms) => t.mock.timers.setTime(Date.now() + ms)); } finally { w.close(); } });
const mfa = (w, who, what, body = {}) => w.call("/api/auth/mfa/" + what, { who, body });

run("a second step turned off, or made anew, while a reset waits: the new one stays on", async (w, _t, later) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), leo = await w.twoStep(await w.join(t.owner, t.id, "leo@sunny-shop.com"));
  await w.call("/api/coder/projects", { who: leo, team: t.id });
  assert.equal((await w.sec(t.owner, t.id, "reset", { uid: leo.uid })).status, 200);
  later(HOUR);
  const off = await mfa(w, leo, "off", { code: "654321" }); assert.equal(off.status, 200); Object.assign(leo, { session: off.d.session, proof: off.d.proof });
  await w.twoStep(leo); // (a new phone)
  later(RESET_MS + HOUR);
  const again = await w.byCode("leo@sunny-shop.com"), st = await mfa(w, again, "status");
  assert.equal(st.d.needed, true, "the new authenticator is asked for");
  assert.equal(w.sb.users.get(leo.uid).factors.length, 1);
});

run("a second step made while the team still thought the old one was on: a reset asked then doesn't take it", async (w, _t, later) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), leo = await w.twoStep(await w.join(t.owner, t.id, "leo@sunny-shop.com"));
  await w.call("/api/coder/projects", { who: leo, team: t.id });
  const off = await mfa(w, leo, "off", { code: "654321" }); Object.assign(leo, { session: off.d.session, proof: off.d.proof });
  assert.equal((await w.sec(t.owner, t.id, "reset", { uid: leo.uid })).status, 200);
  await w.twoStep(leo); later(RESET_MS + HOUR);
  assert.equal((await mfa(w, await w.byCode("leo@sunny-shop.com"), "status")).d.needed, true);
});

run("a company that sends no address: said as that, and on the Owner's list", async (w) => {
  const t = await w.withSso(); await w.join(t.owner, t.id, "leo@sunny-shop.com");
  assert.equal((await w.byCompany("leo@sunny-shop.com", { email: "", id: "leo" })).why, "domain");
  assert.ok((await w.sec(t.owner, t.id)).d.events.some((e) => e.k === "no_domain"));
});

run("no seat for somebody the company let in: on the Owner's list, once an hour", async (w) => {
  const t = await w.withSso(); await w.sec(t.owner, t.id, "sso", { join: true });
  const s = w.kept(t.id); s.free = false; s.bill.sub = { id: "sub", status: "active", start: Date.now() - HOUR, end: Date.now() + 20 * 24 * HOUR, every: "month", seats: { standard: 0, premium: 1 }, paid: { standard: 0, premium: 1 } };
  for (let i = 0; i < 2; i++) assert.equal((await w.byCompany("new@sunny-shop.com")).why, "seat");
  const e = w.kept(t.id).sec.events.filter((x) => x.k === "no_seat"); assert.equal(e.length, 1); assert.equal(e[0].n, 2); assert.equal(e[0].d, "new@sunny-shop.com");
});

run("domains: ten, not eleven; the same one twice is one; sixty looks an hour", async (w, _t, later) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"), add = (name) => w.sec(t.owner, t.id, "domain", { name });
  for (const name of [undefined, null, 7, {}, [], "", "a".repeat(64) + ".com", "x.c", ("a".repeat(60) + ".").repeat(5) + "com"]) assert.equal((await add(name)).status, 400, String(name));
  for (let i = 0; i < DOMAINS_MAX; i++) assert.equal((await add("shop" + i + ".com")).status, 200, i);
  const one = (await add("shop3.com")).d; assert.equal(one.domains.length, DOMAINS_MAX);
  const over = await add("shop10.com"); assert.equal(over.status, 409); assert.match(over.d.error, /most domains/);
  for (let i = 0; i < 60; i++) assert.equal((await w.sec(t.owner, t.id, "domain/check", { name: "shop1.com" })).status, 409, i);
  assert.equal((await w.sec(t.owner, t.id, "domain/check", { name: "shop1.com" })).status, 429); later(HOUR);
  assert.equal((await w.sec(t.owner, t.id, "domain/check", { name: "shop1.com" })).status, 409);
  await w.sec(t.owner, t.id, "domain/drop", { name: "shop0.com" }); assert.equal((await add("shop10.com")).status, 200, "one gone, one more fits");
});

run("the metadata file: 512 KB to the byte, by link and by file; three steps of a link, not four", async (w) => {
  const t = await w.makeTeam("ana@sunny-shop.com", "Sunny Shop"); await w.prove(t.owner, t.id, "sunny-shop.com");
  const xml = metadata("https://idp.sunny-shop.com"), fit = (n) => xml + " ".repeat(n - xml.length), put = (b) => w.sec(t.owner, t.id, "connect", b);
  assert.equal((await put({ xml: fit(METADATA_MAX) })).status, 200); assert.equal((await put({ xml: fit(METADATA_MAX + 1) })).status, 413);
  // (Full of lines and quotes, twice as long once it is sent.)
  assert.equal((await put({ xml: xml + "\n".repeat(METADATA_MAX - xml.length) })).status, 200);
  for (const b of [{}, { xml: 7 }, { xml: "" }, { link: 7 }, { link: null }, { link: {} }, { link: "https://a.sunny-shop.com/" + "x".repeat(2000) }]) assert.equal((await put(b)).status, 400, JSON.stringify(b).slice(0, 40));
  w.hosts.set("good.sunny-shop.com", ["93.184.216.34"]); const at = (x) => "https://good.sunny-shop.com/" + x;
  w.files.set(at("fit"), { xml: fit(METADATA_MAX) }); w.files.set(at("over"), { xml: fit(METADATA_MAX + 1) });
  assert.equal((await readMetadata(at("fit"))).why, undefined); assert.equal((await readMetadata(at("over"))).why, "big");
  for (let i = 0; i < 5; i++) w.files.set(at("h" + i), i ? { to: at("h" + (i - 1)) } : { xml });
  assert.equal((await readMetadata(at("h3"))).url, at("h0")); assert.equal((await readMetadata(at("h4"))).why, "link");
});

run("starting at a company: every parameter, and how often from one place", async (w, _t, later) => {
  await w.withSso(); const h = "h".repeat(43), go = (body, ip) => w.call("/api/auth/sso/start", { body, headers: ip ? { "cf-connecting-ip": ip } : {} });
  for (const b of [null, 7, "x", [], {}, { h }, { email: "", h }, { email: 7, h }, { email: "a@b", h }, { domain: "", h }, { domain: "x y", h }, { email: "leo@sunny-shop.com" }, { email: "leo@sunny-shop.com", h: "h".repeat(42) }, { email: "leo@sunny-shop.com", h: h + "h" }, { email: "leo@sunny-shop.com", h: {} }]) assert.equal((await go(b)).status, 400, JSON.stringify(b));
  assert.equal((await go({ domain: "Sunny-Shop.com", h, from: "nowhere" })).status, 200); assert.equal((await w.call("/api/auth/sso/start")).status, 405);
  for (let i = 0; i < START_TRIES; i++) await go({ email: "x@else.com", h }, "9.9.9.9");
  assert.equal((await go({ email: "leo@sunny-shop.com", h }, "9.9.9.9")).status, 429); assert.equal((await go({ email: "leo@sunny-shop.com", h }, "9.9.9.8")).status, 200); later(HOUR); assert.equal((await go({ email: "leo@sunny-shop.com", h }, "9.9.9.9")).status, 200);
});

run("the security page's switches: only true and false change anything, and anything else is no fault of ours", async (w) => {
  const t = await w.withSso(), s = () => JSON.stringify([w.kept(t.id).sec.mfa, w.kept(t.id).sec.sso]), was = s();
  for (const what of ["mfa", "sso"]) for (const v of ["true", 1, 0, null, {}, []]) { const r = await w.sec(t.owner, t.id, what, { on: v, also: v, need: v, join: v }); assert.equal(r.status, 200); assert.equal(s(), was, what + " " + JSON.stringify(v)); }
  for (const what of ["reset", "unlink"]) for (const uid of [undefined, null, 7, "nobody", "__proto__", {}]) assert.equal((await w.sec(t.owner, t.id, what, { uid })).status, 403, what);
  for (const sure of [undefined, "disconnect", "DISCONNECT ", true]) assert.equal((await w.sec(t.owner, t.id, "disconnect", { sure })).status, 400);
  assert.equal((await w.sec(t.owner, t.id, "nothing", {})).status, 404); assert.equal((await w.sec(t.owner, t.id, "mfa")).status, 405);
  for (const raw of ["", "{", "null", "7", "[]"]) assert.ok((await w.raw("/api/coder/team/" + t.id + "/security/mfa", { method: "POST", body: raw, headers: { authorization: "Bearer " + t.owner.session.access_token, "x-coder-proof": t.owner.proof } })).status === 200, raw);
  assert.equal(s(), was);
});

run("a hundred people in a team, not one more, through the company too; and the list keeps the last 500, shows 200", async (w) => {
  const t = await w.withSso(); await w.sec(t.owner, t.id, "sso", { join: true }); const s = w.kept(t.id), now = Date.now();
  for (let i = 1; i < TEAM.max - 1; i++) s.people["p" + i] = { uid: "p" + i, email: "p" + i + "@sunny-shop.com", name: "", role: "member", kind: "standard", place: "x" + i, joined: now, removed: 0, chats: [] };
  assert.ok((await w.byCompany("last@sunny-shop.com")).session, "the hundredth"); assert.equal((await w.byCompany("over@sunny-shop.com")).why, "full");
  const by = t.owner.uid; for (let i = 0; i < 600; i++) SECURE_OPS["sec.mfa"](w.kept(t.id), { by, also: i % 2 === 0 }, now + i);
  assert.equal(w.kept(t.id).sec.events.length, 500); assert.equal((await w.sec(t.owner, t.id)).d.events.length, 200);
});

run("two-step's codes: every shape, five tries not six, fifteen minutes to the millisecond", async (w, _t, later) => {
  const leo = await w.twoStep(await w.byCode("leo@sunny-shop.com")), p = await w.byCode("leo@sunny-shop.com");
  for (const code of [undefined, null, "", "12345", "1234567", "abcdef", 654321, {}, "６５４３２１"]) assert.equal((await mfa(w, p, "verify", { code })).status, 400, String(code));
  for (let i = 0; i < MFA_TRIES; i++) { const r = await mfa(w, p, "verify", { code: "000000" }); assert.equal(r.status, 400); assert.equal(r.d.wrong, true, "the badly shaped ones were not counted"); }
  assert.match((await mfa(w, p, "verify", { code: "654321" })).d.error, /Wait 15 minutes/); later(CODE_WINDOW_MS - 1); assert.equal((await mfa(w, p, "verify", { code: "654321" })).status, 429); later(1);
  for (const key of [undefined, "", 7, "k".repeat(39), "k".repeat(401), "k k".repeat(20)]) { const r = await mfa(w, p, "verify", { code: "654 321", trust: { key } }); assert.equal(r.status, 200); assert.equal(r.d.trust, undefined); }
  for (const key of ["k".repeat(40), "k".repeat(400)]) assert.ok((await mfa(w, p, "verify", { code: "654321", trust: { key } })).d.trust);
  for (const b of [{}, { trust: 7, key: {}, at: "x", sig: null }, null]) assert.equal((await mfa(w, p, "trust", b)).status, 403);
  assert.equal((await mfa(w, leo, "enroll")).status, 409); assert.equal((await mfa(w, leo, "enable", { factorId: "x", code: "654321" })).status, 409);
  const now = Date.now(), tr = await makeTrust(w.env, { uid: "u", factor: "f", keyHash: "k" }, now); assert.ok(await readTrust(w.env, tr, now + TRUST_MS - 1)); assert.equal(await readTrust(w.env, tr, now + TRUST_MS), null);
});
