// THE MATES' MORE MENU, THE VAULT AND STORAGE (2026-12-28), in a real browser over a stand-in server: mate-more.js, mate-storage.js, and the menu in
// gloopys.js. The server's side is mate-storage-1228.test.mjs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { open, done, FILES, VAULT } from "./fixtures/mate-more-open.mjs";
import { misfits } from "./phone-site.mjs";

after(done);
const OK = { out: [], small: [], wide: 0 };
const V = "/gloopy/vault", S = "/gloopy/storage", rows = (p) => p.waitForSelector(".mks-row");
const path = (p) => p.evaluate(() => location.pathname), text = (p, s) => p.locator(s).first().innerText();

test("More: opens under Permissions with Vault and Storage; keys, Escape and a press outside close it; it is marked while one of its pages is open", async () => {
  const x = await open(), { p } = x, more = p.locator("#glsMore");
  try {
    assert.deepEqual(await p.$$eval(".gls-nv button", (l) => l.map((b) => b.textContent.trim())), ["Schedule", "Plugins", "Permissions", "More"]);
    assert.equal(await more.getAttribute("aria-haspopup"), "menu"); await more.focus(); await p.keyboard.press("Enter");
    assert.equal(await more.getAttribute("aria-expanded"), "true"); assert.deepEqual(await p.$$eval("[role=menu] [role=menuitem]", (l) => l.map((b) => b.textContent)), ["Vault", "Storage"]);
    const now = () => p.evaluate(() => document.activeElement.textContent.trim());
    assert.equal(await now(), "Vault"); await p.keyboard.press("ArrowDown"); assert.equal(await now(), "Storage"); await p.keyboard.press("Escape");
    assert.equal(await p.locator("[role=menu]").count(), 0); assert.equal(await now(), "More"); assert.equal(await more.getAttribute("aria-expanded"), "false");
    await more.click(); await p.mouse.click(900, 500); assert.equal(await p.locator(".gf-moremenu").count(), 0); assert.equal(await more.getAttribute("aria-expanded"), "false");
    await more.click(); await more.click(); assert.equal(await p.locator(".gf-moremenu").count(), 0, "a second press closes it");
    await more.click(); await p.click('[role=menuitem]:has-text("Storage")'); await rows(p); assert.equal(await path(p), S); assert.equal(await more.getAttribute("aria-current"), "page");
    await more.click(); await p.click('[role=menuitem]:has-text("Vault")'); await p.waitForSelector(".mm-vault .mks-row"); assert.equal(await path(p), V); assert.equal(await more.getAttribute("aria-current"), "page");
    await p.click("#glsPerm"); await p.waitForSelector(".gfp-page"); assert.equal(await more.getAttribute("aria-current"), null);
    assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("in the desktop app Vault and Storage have their address only when that version answers there: one from before keeps the chat's, or nothing on the page would reach it", async () => {
  for (const [addresses, at] of [[undefined, "/gloopy"], [["/vault", "/storage"], S]]) {
    const x = await open(), { p } = x;
    try {
      await p.evaluate((l) => { window.gofartherDesktop = l ? { addresses: l } : {}; }, addresses);
      await p.click("#glsMore"); await p.click('[role=menuitem]:has-text("Storage")'); await rows(p); assert.equal(await path(p), at);
      // A window over it closed, by its button or by Back: the page stays. It went too in a version from before.
      await p.click("#glsMore"); await p.click('[role=menuitem]:has-text("Vault")'); await p.waitForSelector(".mm-vault .mks-row");
      for (const shut of [() => p.click(".mks-dlg [data-x], .mks-veil [data-x]"), () => p.evaluate(() => history.back())]) { await p.locator(".mm-vault button", { hasText: "New" }).first().click(); const two = p.locator("[role=menuitem]:visible", { hasText: "Login" }); if (await two.count()) await two.first().click(); await p.waitForSelector(".mks-veil"); await shut(); await p.waitForSelector(".mks-veil", { state: "detached" }); await p.waitForTimeout(150); assert.equal(await p.locator(".mm-vault .mks-row").count() > 0, true); }
      await p.evaluate(() => window.CoderPage.close()); assert.equal(await path(p), "/gloopy"); assert.deepEqual(x.errors, []);
    } finally { await x.end(); }
  }
});
test("on a phone the two are in the list's menu, and open the pages", async () => {
  const x = await open({ phone: true }), { p } = x;
  try {
    for (const [name, at] of [["Vault", V], ["Storage", S]]) {
      await p.evaluate(() => { if (window.CoderPage.cur) window.CoderPage.close(); if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await p.waitForTimeout(400); await p.click("#gfSideBtn"); await p.locator('[role=menuitem]:visible, .ph-menu button:visible', { hasText: name }).first().click(); await rows(p);
      assert.equal(await path(p), at); assert.deepEqual(await misfits(p), OK); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("the Vault has left Mate settings", async () => {
  const x = await open(), { p } = x;
  try {
    const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"); assert.doesNotMatch(src, /\['vault', 'Vault', GSET_ICON|vaultHTML/);
    await p.goto("https://gofarther.test/gloopy/mate-settings").catch(() => {}); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("the Vault: tabs, one line each with its site's logo or an icon, search, and nothing secret on the page", async () => {
  const x = await open({ at: V }), { p, g } = x;
  try {
    await rows(p); assert.deepEqual(await p.$$eval(".mks-body [role=tab]", (l) => l.map((b) => b.textContent)), ["Logins", "Cards", "Addresses", "Keys", "Purchases"]);
    assert.deepEqual(await x.names(), ["bluebirdtravel.com", "notion.so", "Work GitHub", "cityelectric.com"]);
    const pic = (n) => p.locator(".mks-row", { hasText: n }).locator(".mks-ic").innerHTML();
    assert.match(await pic("notion.so"), /\/logos\/notion\.svg/); assert.match(await pic("Work GitHub"), /viewBox="0 0 16 16"/); assert.doesNotMatch(await pic("cityelectric.com"), /<img/);
    await p.fill(".mks-q input", "github"); assert.deepEqual(await x.names(), ["Work GitHub"]); await p.fill(".mks-q input", "zzz"); assert.match(await text(p, ".mks-rows"), /Nothing found for “\u2068zzz\u2069”/);
    await p.click('[data-tab="cards"]'); assert.deepEqual(await x.names(), ["Work card", "Visa ending 4242"]); assert.equal(await p.inputValue(".mks-q input"), "", "each tab its own search");
    await p.click('[data-tab="contacts"]'); assert.match(await text(p, ".mks-row"), /12 Oak Street/); await p.click('[data-tab="keys"]'); assert.match(await text(p, ".mks-row"), /Weather key[\s\S]*api\.weather\.example/); assert.equal(await p.locator('[data-do="edit"]').count(), 0);
    await p.click('[data-tab="purchases"]'); await p.waitForSelector(".msp-purchases >> text=Desk lamp");
    await p.focus('[data-tab="purchases"]'); await p.keyboard.press("ArrowRight"); assert.equal(await p.evaluate(() => document.activeElement.dataset.tab), "logins");
    assert.ok(g.gets.every((q) => !/favicon/.test(q))); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("logos by address: only our own files are named, and all of them", () => {
  const src = readFileSync(new URL("../public/mate-more.js", import.meta.url), "utf8"), [, svg, png] = /const SVG = '([^']*)'\.split\(' '\), PNG = '([^']*)'/.exec(src);
  const have = readdirSync(new URL("../public/logos/", import.meta.url)).filter((f) => f !== "LICENSE.txt").sort();
  assert.deepEqual([...svg.split(" ").map((n) => n + ".svg"), ...png.split(" ").map((n) => n + ".png")].sort(), have);
});
test("New: a login, a card and an address are saved and listed; a refused save keeps what was typed; closing with something typed asks", async () => {
  let refuse = false; const x = await open({ at: V, on: (k) => (refuse && k.startsWith("POST ") && k.includes("/logins") ? [500, { error: "It could not be saved." }] : undefined) }), { p, g } = x, last = () => g.posts.at(-1);
  try {
    await rows(p); await p.click("[data-new]"); await p.click("[data-save]"); assert.ok(await p.locator("[aria-invalid]").count(), "no address: said"); assert.equal(g.posts.length, 0);
    await p.fill("#mv-site", "shop.example"); await p.fill("#mv-user", "ana@example.com"); await p.fill("#mv-pass", "s3cret-words"); refuse = true; await p.click("[data-save]"); await p.waitForSelector('.mks-box .mks-err:has-text("It could not be saved.")');
    assert.equal(await p.inputValue("#mv-pass"), "s3cret-words"); await p.keyboard.press("Escape"); await p.waitForSelector("text=Leave without saving?"); await p.click('button:has-text("Stay")').catch(() => p.keyboard.press("Escape"));
    refuse = false; await p.click("[data-save]"); await p.waitForSelector('.mks-row:has-text("shop.example")'); assert.deepEqual(last()[1].add.password, "s3cret-words"); assert.equal(await p.locator(".mks-box").count(), 0); assert.ok(!(await p.content()).includes("s3cret-words"));
    await p.click('[data-tab="cards"]'); await p.click("[data-new]"); await p.fill("#mv-num", "4242 4242 4242 4242"); await p.fill("#mv-exp", "08 / 29"); await p.fill("#mv-cvc", "123"); assert.equal(await p.locator('.mks-box input[type=checkbox]:not([role="switch"])').count(), 0, "switches only"); await p.click("[data-save]");
    await p.waitForFunction(() => document.querySelectorAll(".mks-row").length === 3); assert.ok(!/4242 4242|\b123\b/.test(await p.innerText(".mks-rows")));
    await p.click("[data-new]"); await p.click('[data-kind="contacts"]'); await p.fill("#mv-a-name", "Ben Example"); await p.fill("#mv-a-city", "Austin"); await p.click("[data-save]"); await p.waitForSelector('.mks-row:has-text("Ben Example")'); assert.equal(await p.locator('[data-tab="contacts"]').getAttribute("aria-selected"), "true", "its own tab opens");
    assert.ok(g.posts.every(([q]) => /^\/projects\/gloopy-\w+\/(logins|cards|contacts)$/.test(q))); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("Edit keeps the saved password and code when they are left empty; Delete asks first; a key can only be deleted", async () => {
  const x = await open({ at: V }), { p, g } = x;
  try {
    await rows(p); await p.click('[data-row="l1"] .mks-r[data-do="edit"]'); assert.equal(await p.inputValue("#mv-pass"), ""); assert.match(await text(p, ".mks-box"), /Leave it empty to keep the saved one/); await p.fill("#mv-lnick", "Electric bill"); await p.click("[data-save]"); await p.waitForSelector('.mks-row:has-text("Electric bill")');
    assert.ok(!("password" in g.posts[0][1].edit)); assert.equal(g.posts[0][1].edit.id, "l1");
    await p.click('[data-row="l3"] .is-bin'); await p.waitForSelector(".mks-box:has-text('notion.so')"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".mks-box")); assert.equal(g.posts.length, 1, "Escape deletes nothing");
    await p.click('[data-row="l3"] .is-bin'); await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForFunction(() => !document.querySelector('[data-row="l3"]')); assert.deepEqual(g.posts[1][1], { remove: "l3" });
    await p.click('[data-tab="keys"]'); await p.click('[data-row="k1"] .is-bin'); await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForSelector(".mks-none"); assert.match(g.posts[2][0], /^\/projects\/gloopy-\w+\/secret\?id=k1$/); assert.equal(g.posts[2][2], "DELETE");
    assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("a card from a photo fills the form and is checked by the person; an edited card says nothing of its number, code or postal code unless they are typed", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const x = await open({ at: V, on: (k, b) => (k.includes("/cards") && b && b.scan ? { ok: true, number: "4000 0566 5566 5556", expiry: "07 / 31", name: "ANA EXAMPLE" } : undefined) }), { p, g } = x;
  try {
    await rows(p); await p.click('[data-tab="cards"]'); await p.click("[data-new]"); await p.setInputFiles("[data-photo] input", { name: "card.png", mimeType: "image/png", buffer: png }); await p.waitForFunction(() => document.querySelector("#mv-num").value === "4000 0566 5566 5556");
    assert.equal(await p.inputValue("#mv-exp"), "07 / 31"); assert.equal(await p.inputValue("#mv-cname"), "ANA EXAMPLE"); assert.equal(await p.evaluate(() => document.activeElement.id), "mv-cvc"); assert.ok(!g.posts.some(([, b]) => b.add), "nothing saved yet"); await p.fill("#mv-cvc", "321"); await p.click("[data-save]"); await p.waitForFunction(() => document.querySelectorAll(".mks-row").length === 3 && !document.querySelector(".mks-box"));
    const add = g.posts.find(([, b]) => b.add)[1].add; assert.deepEqual([add.number, add.cvc, add.expiry], ["4000 0566 5566 5556", "321", "07 / 31"]); assert.ok(!/4000 0566|5566 5556/.test(await p.content()));
    await p.click('.mks-row:has-text("Visa ending 4242") .mks-r[data-do="edit"]'); assert.equal(await p.locator("#mv-num").count(), 0); await p.click("[data-save]"); await p.waitForFunction(() => !document.querySelector(".mks-box")); const e = g.posts.at(-1)[1].edit; assert.ok(e.id && !("number" in e) && !("cvc" in e) && !("postal" in e)); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("Import: a password manager's file is read here, checked, and only the new ones are sent", async () => {
  const x = await open({ at: V }), { p, g } = x;
  try {
    await rows(p); await p.click("[data-new]"); await p.click("[data-csv]");
    await p.setInputFiles('.mks-box input[type=file]', { name: "logins.csv", mimeType: "text/csv", buffer: Buffer.from("url,username,password\nhttps://new.example,ana,pw-one\nhttps://cityelectric.com,ana@example.com,pw-two\n") });
    await p.waitForSelector('[data-go]:has-text("Import 1 login")'); assert.match(await text(p, ".mm-csv"), /Already in your Vault/); assert.ok(!(await p.innerText(".mks-box")).includes("pw-one")); await p.click("[data-go]"); await p.waitForSelector('.mks-row:has-text("new.example")');
    assert.deepEqual(g.posts[0][1].import.map((l) => l.site), ["https://new.example".replace("https://", "")]); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("a Vault that could not be loaded says so and tries again; an empty one says one sentence", async () => {
  let down = true; const x = await open({ at: V, vault: { logins: [], cards: [], contacts: [], secrets: [] }, on: (k) => (down && k.includes("/signins") ? [500, { error: "Try again in a minute." }] : undefined) }), { p } = x;
  try { await p.waitForSelector("text=Try again in a minute."); down = false; await p.click('.mks-none button'); await p.waitForFunction(() => { const e = document.querySelector(".mks-none p"); return e && /^[^.]+\.$/.test(e.textContent.trim()) && !/minute|Loading/.test(e.textContent); }); } finally { await x.end(); }
});
test("Mates kept from saving in the Vault (Never) stay so, and the page says it with the way to allow it; its row is not on Permissions", async () => {
  let mode = "deny"; const perms = () => ({ ok: true, permissions: { buy: "ask", t_vault: mode, t_write: "ask" }, list: [{ key: "buy", label: "Buy or pay", hint: "" }], tools: [{ key: "t_write", label: "Write", hint: "" }], plugins: [], on: {}, limits: {} });
  const sent = [], x = await open({ at: V, on: (k, body) => { if (!k.includes("/permissions")) return undefined; if (k.startsWith("POST")) { sent.push(body); mode = body.set.t_vault; } return perms(); } }), { p } = x;
  try {
    await p.waitForSelector(".mm-never"); assert.deepEqual(sent, []); await p.click("#glsPerm"); await p.waitForSelector('.gls-perm:has-text("Write")'); assert.equal(await p.locator('.gls-perm:has-text("Vault")').count(), 0); assert.equal(await p.locator('.gfp-page h2:text-is("Other")').count(), 0);
    await p.goBack(); await p.waitForSelector(".mm-never button"); await p.click(".mm-never button"); await p.waitForFunction(() => !document.querySelector(".mm-never")); assert.deepEqual(sent, [{ set: { t_vault: "allow" } }]); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});

const GB = 1024 ** 3;
test("Storage: the bar and its words, each file with its size, date and Mate, the word switch, search, and the ⋯ menu", async () => {
  const x = await open({ at: S }), { p, g } = x;
  try {
    await rows(p); assert.match(await text(p, ".mm-space"), /12\.4 GB\s*of 50 GB used/); assert.equal(await p.getAttribute("[role=meter]", "aria-valuenow"), "25"); assert.doesNotMatch(await text(p, ".mm-space"), /chats/);
    assert.equal((await x.names())[0], "Beach hotel.png"); assert.match(await text(p, '[data-row="f1"] small'), /1\.8 MB · .+ · Travel/); assert.ok(await p.locator('[data-row="f1"] .mm-who svg').count()); assert.match(await p.locator(".mks-row", { hasText: "Spending" }).innerText(), /On the cloud computer/); assert.ok(await p.locator('[data-row="f1"] img').count()); assert.equal(await p.locator('[data-row="f5"] img').count(), 0);
    await p.click('[data-tab="videos"]'); await p.waitForFunction(() => document.querySelectorAll(".mks-row").length === 1); await p.click('[data-tab="all"]'); await p.fill(".mks-q input", "bill"); await p.waitForFunction(() => document.querySelectorAll(".mks-row").length === 1); assert.deepEqual(await x.names(), ["Electric bill.pdf"]); await p.fill(".mks-q input", ""); await p.waitForSelector('[data-row="f1"]');
    await p.focus('[data-row="f1"] [data-do="menu"]'); await p.keyboard.press("Enter"); assert.deepEqual(await p.$$eval(".mm-menu button", (l) => l.map((b) => b.textContent)), ["Open", "Download", "Go to chat", "Delete"]); await p.keyboard.press("Escape"); assert.equal(await p.evaluate(() => document.activeElement.dataset.do), "menu");
    await p.click('[data-row="f6"] [data-do="menu"]'); assert.deepEqual(await p.$$eval(".mm-menu button", (l) => l.map((b) => b.textContent)), ["Open", "Download", "Delete"], "no chat known"); await p.keyboard.press("Escape");
    await p.click('[data-row="f1"] .mks-n'); await p.waitForSelector(".mm-see img"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".mm-see")); assert.equal(await path(p), S);
    const got = p.waitForEvent("download"); await p.click('[data-row="f5"] .mks-n'); assert.equal((await got).suggestedFilename(), "Packing list.docx"); assert.ok(g.gets.includes("/projects/gloopy-main/files/f5"));
    const pc = p.waitForEvent("download"); await p.locator(".mks-row", { hasText: "Spending" }).locator(".mks-n").click(); await pc; assert.ok(g.gets.some((q) => q.startsWith("/projects/gloopy-main/storage/file?id=c%3Areports%2FSpending")));
    await p.click('[data-row="f1"] [data-do="menu"]'); await p.click('.mm-menu >> text="Go to chat"'); await p.waitForFunction(() => !document.querySelector(".mks-body") && /flights to Miami/.test(document.body.innerText)); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("Storage: Delete asks, then takes it off the list; one that is gone already says so", async () => {
  const x = await open({ at: S }), { p, g } = x, bin = async (id) => { await p.click('[data-row="' + id + '"] [data-do="menu"]'); await p.click(".mm-menu .is-bad"); await p.waitForSelector(".mks-box"); };
  try {
    await rows(p); await bin("f1"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".mks-box")); assert.equal(g.posts.length, 0);
    await bin("f1"); await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForFunction(() => !document.querySelector('[data-row="f1"]')); assert.deepEqual(g.posts[0].slice(0, 2), ["/projects/gloopy-main/storage", { remove: "f1" }]);
    g.files = g.files.filter((f) => f.id !== "f2"); await bin("f2"); await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForSelector(".mks-err:has-text('not there any more')"); assert.ok(await p.locator('[data-row="f2"]').count()); assert.deepEqual(x.errors, []);
  } finally { await x.end(); }
});
test("Storage: no number that isn't known; an old reading has its day; nearly full is red; the chat files' limit is said only near it", async () => {
  for (const [o, want, not, full] of [[{ space: null }, /will show here once it can be read/, /GB|MB/, 0], [{ space: { used: 3 * GB, total: 50 * GB, at: Date.now() - 864e5 } }, /3 GB\s*of 50 GB used[\s\S]*Yesterday/, /chats/, 0], [{ space: { used: 47 * GB, total: 50 * GB, at: Date.now() } }, /47 GB/, /Today/, 1], [{ space: { used: 0, total: 50 * GB, at: Date.now() }, chats: { used: 1, max: 2, near: true } }, /0 GB\s*of 50 GB used[\s\S]*almost at their limit/, /300/, 0]]) {
    const x = await open({ at: S, ...o }); try { await rows(x.p); const t = await text(x.p, ".mm-space"); assert.match(t, want); assert.doesNotMatch(t, not); assert.equal(await x.p.locator(".mm-meter.is-full").count(), full); } finally { await x.end(); }
  }
});
test("Storage: thousands of files come a page at a time, and Show more goes on where it was", async () => {
  const files = Array.from({ length: 3000 }, (_, i) => ({ id: "c:n" + i + ".txt", name: "n" + i + ".txt", size: 10, at: Date.now() - i * 1000, kind: "documents", on: "computer" })), x = await open({ at: S, files }), { p } = x;
  try { await rows(p); assert.equal((await x.names()).length, 60); await p.click('[data-do="more"]'); await p.waitForFunction(() => document.querySelectorAll(".mks-row").length === 120); assert.equal(await p.evaluate(() => document.activeElement.closest(".mks-row").dataset.row), "c:n60.txt"); assert.equal((await x.names())[119], "n119.txt"); } finally { await x.end(); }
});
test("dark and small: both pages fit at 320 wide, with nothing cut off sideways", async () => {
  for (const at of [V, S]) { const x = await open({ at, phone: true, width: 320, height: 640, dark: true }); try { await rows(x.p); assert.equal(await x.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(await misfits(x.p), OK); assert.deepEqual(x.errors, []); } finally { await x.end(); } }
});

test("a changed file's counts stay on one line beside a long path (+1 −2 stood on top of each other)", async () => {
  const css = (await import("node:fs")).readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.match(css, /^\.cd-wcount \{[^}]*flex: none; white-space: nowrap;/m);
});
