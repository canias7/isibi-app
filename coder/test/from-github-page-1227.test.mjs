// THE PLUGINS PAGE'S FROM GITHUB (2026-12-27; public/from-github.js): the real page over the Worker's real routes and a pretend GitHub, on a
// computer and a phone: Yours, Discover, a plugin's page and what is inside it, updates, removing, the Add window, /plugin, and the limits.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, misfits } from "./phone-site.mjs";
import { fromGithub, done, plugin, skill, sha, FULL, bucketOf } from "./fixtures/from-github-page.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 120000 }, f);
after(done);
const sel = { row: ".fg-row", win: ".fg-w" };
const names = (p) => p.$$eval(".fg-row .fg-tx > b", (l) => l.map((e) => e.textContent));
const word = (p) => p.$eval(".cd-page-back", (e) => e.textContent.trim());
const path_ = (p) => new URL(p.url()).pathname;
const gone = (p, s) => p.waitForSelector(s, { state: "detached" });
const inside = (p) => p.waitForSelector(".fg-in");
const h1 = (p, t) => p.waitForFunction((x) => { const h = document.querySelector(".fg h1"); return h && h.textContent === x; }, t);
const ok = async (x) => { assert.deepEqual(x.errors, []); await x.end(); };
const fits = async (p) => { const m = await misfits(p); assert.deepEqual([m.wide, m.out, m.small], [0, [], []]); };
const add = async (x, link) => { await x.p.click('[data-fg="add"]'); await x.p.fill("#fgLink", link); await x.p.click(sel.win + " [type=submit]"); };

T("FGP1 nothing yet; Discover is our own list, A to Z, by its makers; a search in each; no place for marketplaces or groups", async () => {
  const x = await fromGithub(), { p } = x;
  assert.match(await p.textContent(".fg-t"), /No plugins yet.*Get one from Discover, or add a GitHub link\./s); assert.equal(await word(p), "Back to chat");
  await x.tab("discover"); const n = await names(p); assert.equal(n.length, 274); assert.deepEqual(n, [...n].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  assert.equal(await x.row("Notion").locator(".fg-by").textContent(), "By Notion"); assert.equal(await x.row("Notion").locator("[data-fg=get]").textContent(), "Install");
  await p.fill(".fg .cx-search input", "NOTION pages"); assert.deepEqual(await names(p), ["Notion"]); await p.fill(".fg .cx-search input", "zz<b>q"); assert.match(await p.textContent(".fg-t"), /No plugin in Discover matches “zz<b>q”/);
  await p.focus(".fg .cx-search input"); await p.keyboard.press("Escape"); assert.equal((await names(p)).length, 274);
  await p.focus('[data-fg-tab="discover"]'); await p.keyboard.press("ArrowLeft"); assert.equal(await p.$eval('[data-fg-tab="yours"]', (e) => e === document.activeElement && e.getAttribute("aria-selected")), "true");
  assert.equal(await p.locator(".pgx-body").getByText(/marketplace/i).count(), 0); await ok(x);
});

T("FGP2 a plugin's page and everything inside it, one step back at a time, by the arrow, the browser and a reload", async () => {
  const x = await fromGithub({ have: ["acme/kit"] }), { p } = x;
  await x.row("release-notes").locator(".fg-n").click(); await inside(p); assert.equal(await word(p), "Plugins"); assert.equal(await p.textContent(".fg-p"), "By acme");
  const rows = await p.$$eval(".fg-in li", (l) => l.map((e) => [e.querySelector(".fg-k").textContent, e.querySelector("b").firstChild.textContent, !!e.querySelector(".fg-tag")]));
  assert.deepEqual(rows, [["Skill", "Write release notes", false], ["Command", "/check-notes", false], ["Connector", "Acme docs", false], ["Connector", "Local", true], ["Automatic", "Check links", true], ["Helper", "Note reader", false], ["Code checker", "Gopls", true]]);
  assert.equal(await p.getAttribute(".fg-see", "href"), "https://github.com/acme/kit"); assert.equal(await p.locator(".fg-m >> text=/can run code/").count(), 0, "said before installing, not after");
  for (let n = 0; n < rows.length; n++) {
    await p.click('[data-fg="item"][data-n="' + n + '"]'); await h1(p, rows[n][1]); assert.equal(await word(p), "release-notes"); const t = await p.textContent(".fg-m");
    assert.match(t, new RegExp(rows[n][0] + " · From release-notes")); assert.equal(/When it runs/.test(t), rows[n][2]); assert.equal(/The code it runs/.test(t), rows[n][2]); assert.equal(/This runs on your computer\. Go Farther doesn’t check it\./.test(t), rows[n][2]); assert.equal(await p.locator(".fg-m :is(textarea, input)").count(), 0);
    if (n === 0) { assert.match(t, /When to use it.*When you ask for release notes.*Instructions.*Read the commits/s); await p.click('[data-fg="file"]'); assert.match(await p.textContent(".fg-files"), /example-notes\.md.*# 1\.2/s); await p.click('[data-fg="file"]'); assert.doesNotMatch(await p.textContent(".fg-files"), /# 1\.2/); }
    if (n === 4) assert.match(t, /every time Coder changes a file.*check-links\.sh.*echo ok/s);
    if (n % 2) await p.click(".cd-page-back"); else await p.goBack(); await h1(p, "release-notes"); assert.equal(await p.evaluate(() => document.activeElement.dataset.n), String(n));
  }
  await p.goForward(); await h1(p, "Gopls"); await p.reload(); await h1(p, "Gopls"); assert.equal(await word(p), "release-notes"); await p.goBack(); await h1(p, "release-notes"); await p.goBack(); await p.waitForSelector(".fg-row"); assert.equal(await word(p), "Back to chat"); assert.equal(path_(p), "/plugins"); await ok(x);
});

T("FGP3 on and off, in the list and on the page: saved in order however fast; off greys all but the switch, Remove and GitHub; not saved is said", async () => {
  const x = await fromGithub({ have: ["acme/kit"], slow: 60 }), { p } = x, on = async () => (await x.get("/plugins/from-github")).installed[0].enabled;
  const s = x.row("release-notes").locator(".mks-sw"); await s.click(); await s.click(); await s.click(); assert.equal(await s.getAttribute("aria-checked"), "false"); assert.ok(await p.$(".fg-row.is-off"));
  await p.waitForTimeout(600); assert.equal(await on(), false); assert.equal(await s.getAttribute("aria-checked"), "false");
  await x.row("release-notes").locator(".fg-n").click(); await inside(p); assert.ok(await p.$(".fg-m.is-off .mcx-dim[inert]")); assert.equal(await p.$(".fg-m [data-fg=connect]"), null); assert.ok(await p.$(".fg-m > .fg-foot a")); assert.ok(await p.isEnabled('[data-fg="remove"]'));
  await p.click(".fg-m .mks-sw"); await gone(p, ".fg-m.is-off"); await p.waitForTimeout(300); assert.equal(await on(), true);
  x.answer = (k) => (k.endsWith("/enabled") ? [500, { error: "It could not be saved." }] : null); await p.click(".fg-m .mks-sw"); await p.waitForSelector(".cx-note:not([hidden])"); assert.equal(await p.textContent(".cx-note"), "It could not be saved."); assert.equal(await p.getAttribute(".fg-m .mks-sw", "aria-checked"), "true");
  // (No internet: the list can't be read again either, and the switch is still back where it was.)
  x.answer = () => [503, {}]; await p.click(".fg-m .mks-sw"); await p.waitForFunction(() => document.querySelector(".cx-note").textContent === "Not saved. Try again."); assert.equal(await p.getAttribute(".fg-m .mks-sw", "aria-checked"), "true"); assert.equal(await p.$(".fg-m.is-off"), null); await ok(x);
});

T("FGP4 Remove asks first; Cancel and Escape keep it; removed elsewhere, it is said", async () => {
  const b = bucketOf(), x = await fromGithub({ have: ["acme/three"], bucket: b }), { p } = x;
  await x.row("api-docs").locator(".fg-n").click(); await inside(p); await p.click('[data-fg="remove"]'); assert.match(await p.textContent(".is-ask"), /Remove api-docs\?Coder won’t be able to use it anymore, and everything it brought goes with it\. You can install it again later\.CancelRemove/);
  await p.keyboard.press("Escape"); await gone(p, ".is-ask"); assert.ok(await p.$(".fg-m")); await p.click('[data-fg="remove"]'); await p.click(".is-ask [data-no]"); assert.equal((await x.get("/plugins/from-github")).installed.length, 3);
  await p.click('[data-fg="remove"]'); await p.dblclick(".is-ask [data-yes]").catch(() => {}); await p.waitForSelector(".fg-row"); assert.deepEqual(await names(p), ["release-notes", "test-data"]); assert.equal(await word(p), "Back to chat"); assert.equal((await x.get("/plugins/from-github")).installed.length, 2);
  await x.raw("DELETE", "/plugins/" + encodeURIComponent((await x.get("/plugins/from-github")).installed[0].id)); await x.row("release-notes").locator(".fg-n").click(); await p.waitForSelector(".cx-note:not([hidden])"); assert.match(await p.textContent(".cx-note"), /isn’t installed any more/); assert.deepEqual(await names(p), ["test-data"]); await ok(x);
});

T("FGP5 a new version: a dot in the list and a bar on the page only when there is one, put in by a press only, with the switch left as it was", async () => {
  const x = await fromGithub({ have: ["acme/kit"], before: async (y) => { await y.ours("notion"); } }), { p } = x;
  await p.waitForTimeout(300); assert.equal(await p.locator(".fg-dot").count(), 0); await x.row("release-notes").locator(".fg-n").click(); await inside(p); assert.equal(await p.$(".fg-up"), null);
  x.g.repo("acme/kit", { files: { ...FULL, "commands/new-one.md": "New" }, sha: sha("e") }); await x.bucket.delete("coder/u1/plugins-newer.json"); await p.reload(); await p.waitForSelector(".fg-up"); assert.match(await p.textContent(".fg-up"), /A new version is ready\.Update/);
  await p.goBack(); await p.waitForSelector(".fg-dot"); assert.equal(await p.locator(".fg-dot").count(), 1); assert.equal((await x.get("/plugins/from-github/inside?id=" + encodeURIComponent((await x.get("/plugins/from-github")).installed.find((q) => q.name === "release-notes").id))).plugin.inside.length, 7, "not put in by itself");
  await x.row("release-notes").locator(".fg-n").click(); await p.waitForSelector(".fg-up button"); x.slow = 100; await p.dblclick(".fg-up button"); await p.waitForFunction(() => /new-one/.test(document.querySelector(".fg-in")?.textContent || "") && !document.querySelector(".fg-up")); assert.equal(x.asked.filter((k) => /\/update$/.test(k)).length, 1); assert.equal(await p.getAttribute(".fg-m .mks-sw", "aria-checked"), "true");
  x.g.repo("acme/kit", { files: FULL, sha: sha("f") }); x.slow = 0; await x.bucket.delete("coder/u1/plugins-newer.json"); await p.reload(); await p.waitForSelector(".fg-up"); x.g.down = true; await p.click(".fg-up button"); await p.waitForSelector(".cx-note:not([hidden])"); assert.ok(await p.$(".fg-up button:not([disabled])")); await ok(x);
});

T("FGP6 installing from Discover: what can run code says so first; what can't goes straight in; a page before it is installed; two of one name", async () => {
  const x = await fromGithub({ at: "/plugins" }), { p } = x; x.g.ours = (r) => (/notion/i.test(r) ? { "skills/a/SKILL.md": skill("a", "When asked") } : null);
  await x.tab("discover"); await x.row("Notion").locator("[data-fg=get]").click(); await x.row("Notion").locator(".fg-ok").waitFor(); assert.equal(await p.locator(".is-ask").count(), 0); assert.equal(await x.row("Notion").locator(".fg-ok").textContent(), "Installed");
  const T2 = (await names(p)).find((n) => n === "Playwright" || n === "Stripe" || n === "Linear"), r = x.row(T2); await r.locator("[data-fg=get]").click(); await p.waitForSelector(".is-ask"); assert.match(await p.textContent(".is-ask"), /This plugin can run code on your computer\. Go Farther doesn’t check it\./); await p.keyboard.press("Escape"); await gone(p, ".is-ask"); assert.equal(await r.locator("[data-fg=get]").textContent(), "Install");
  await r.locator(".fg-n").click(); await inside(p); assert.equal(await p.textContent(".fg-warn"), "This plugin can run code on your computer. Go Farther doesn’t check it."); assert.equal(await p.locator(".fg-m .mks-sw, [data-fg=remove], [data-fg=connect]").count(), 0);
  await p.click('[data-fg="item"][data-n="4"]'); await h1(p, "Check links"); assert.match(await p.textContent(".fg-m"), /The code it runs/); await p.click(".cd-page-back"); await inside(p);
  x.slow = 60; await p.dblclick('[data-fg="install"]'); await p.waitForSelector(".fg-m .mks-sw"); assert.equal(x.asked.filter((k) => /from-github\/install$/.test(k)).length, 2); assert.equal(await p.$(".fg-warn"), null); await p.waitForSelector('[data-fg="connect"]'); await p.click(".cd-page-back"); await x.tab("yours"); assert.deepEqual((await names(p)).sort(), ["Notion", T2].sort());
  x.slow = 0; x.answer = (k) => (/from-github\/install$/.test(k) ? [400, { error: "You have 100 plugins, the most there can be. Remove one first." }] : null); await x.tab("discover"); await x.row("Zapier").locator(".fg-n").click(); await inside(p); await p.click('[data-fg="install"]'); await p.waitForSelector(".cx-note:not([hidden])"); assert.match(await p.textContent(".cx-note"), /the most there can be/); assert.ok(await p.isEnabled('[data-fg="install"]')); await ok(x);
});

T("FGP7 the Add window: grey until something is chosen, and each wrong link in its own words, with what was typed kept", async () => {
  const x = await fromGithub(), { p } = x; await p.click('[data-fg="add"]'); await p.waitForSelector(".fg-cgh");
  assert.match(await p.textContent(sel.win), /Add from GitHub.*Paste a link, or choose one of your own repositories\..*GitHub link.*Your repositories.*Connect GitHub.*Plugins can run code on your computer\. Only add ones from people you trust\. Go Farther doesn’t check them\.CancelAdd/s);
  assert.ok(await p.isDisabled(sel.win + " [type=submit]")); assert.equal(await p.evaluate(() => document.activeElement.id), "fgLink");
  x.g.repo("acme/nothing", { files: { "README.md": "hi" }, sha: sha("9") });
  for (const [l, t] of [["hello", "This isn't a GitHub link."], ["https://gitlab.com/a/b", "This isn't a GitHub link."], ["acme/nothing", "No plugins found at this link. Check the link, or try another one."], ["acme/missing", "We can't open this repository. It may be private, or the link may be wrong."]]) { await p.fill("#fgLink", l); assert.equal(await p.locator(".mcx-e").count(), 0); await p.press("#fgLink", "Enter"); await p.waitForSelector(".mcx-e"); assert.equal(await p.textContent(".mcx-e"), t); assert.equal(await p.inputValue("#fgLink"), l); assert.equal(await p.getAttribute("#fgLink", "aria-invalid"), "true"); }
  x.g.down = true; await p.fill("#fgLink", "acme/kit"); await p.press("#fgLink", "Enter"); await p.waitForSelector(".mcx-e"); assert.equal(await p.textContent(".mcx-e"), "GitHub isn't answering right now. Try again in a minute."); x.g.down = false;
  for (const how of ["Escape", "back", "cancel"]) { if (!(await p.$(sel.win))) await p.click('[data-fg="add"]'); await p.waitForSelector(sel.win); if (how === "Escape") await p.keyboard.press("Escape"); else if (how === "back") await p.goBack(); else await p.click('[data-w="done"]'); await gone(p, sel.win); assert.ok(await p.$(".fg-t")); assert.equal(path_(p), "/plugins"); }
  await ok(x);
});

T("FGP8 one plugin at a link: its inside first, then Install; everything stays in the window, and back goes one step", async () => {
  const x = await fromGithub(), { p } = x; await add(x, "https://github.com/acme/kit"); await p.waitForSelector(sel.win + " .fg-in"); assert.match(await p.textContent(sel.win), /release-notes.*By acme.*What’s inside.*Skill · When you ask.*This plugin can run code on your computer.*See it on GitHubInstall$/s); assert.equal((await x.get("/plugins/from-github")).installed.length, 0, "looking installs nothing");
  await p.click(sel.win + ' [data-fg="item"][data-n="4"]'); await p.waitForSelector(".fg-w .fg-code"); assert.match(await p.textContent(sel.win), /Check links.*When it runs.*The code it runs/s); assert.ok(await p.$(".fg-t"), "the page behind stays the list");
  await p.goBack(); await p.waitForSelector(sel.win + " .fg-in"); await p.click(sel.win + ' [data-fg="item"][data-n="0"]'); await p.click(sel.win + ' [data-fg="file"]'); assert.match(await p.textContent(sel.win), /# 1\.2/); await p.keyboard.press("Escape"); await p.waitForSelector(sel.win + " .fg-in"); await p.keyboard.press("Escape"); await p.waitForSelector("#fgLink"); assert.equal(await p.inputValue("#fgLink"), "https://github.com/acme/kit");
  await p.press("#fgLink", "Enter"); await p.waitForSelector(sel.win + ' [data-w="put"]'); x.slow = 80; await p.dblclick('[data-w="put"]'); await p.waitForSelector(sel.win + " .fg-ok"); assert.equal(x.asked.filter((k) => /from-github\/install$/.test(k)).length, 1); await p.click('[data-w="done"]'); await gone(p, sel.win); assert.deepEqual(await names(p), ["release-notes"]);
  x.slow = 0; await add(x, "acme/kit"); await p.waitForSelector(sel.win + " .fg-ok"); assert.equal(await p.locator('[data-w="put"]').count(), 0, "one they have says Installed"); await ok(x);
});

T("FGP9 several at a link: each with Install, a green Installed after it, a name opens it in the window, Done", async () => {
  const x = await fromGithub(), { p } = x; await add(x, "acme/three"); await p.waitForSelector('.fg-w [data-w="open"]'); assert.match(await p.textContent(sel.win), /^3 plugins foundMade by acme\. Install the ones you want\..*Press a name to see what’s inside before you install it\.Done$/s);
  await p.click('[data-w="put"][data-n="0"]'); await p.waitForSelector(".fg-w .fg-ok"); await p.click('[data-w="open"][data-n="1"]'); await p.waitForSelector('[data-w="back"]'); assert.match(await p.textContent(sel.win), /api-docs.*Keep your API docs.*Install$/s); await p.click('[data-w="back"]'); await p.waitForSelector('[data-w="open"]'); assert.equal(await p.evaluate(() => document.activeElement.dataset.n), "1");
  await p.click('[data-w="open"][data-n="1"]'); await p.click('.fg-w .mks-end [data-w="put"]'); await p.waitForSelector(".fg-w .fg-ok"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".fg-w .fg-ok").count(), 2); await p.click('[data-w="done"]'); await gone(p, sel.win); assert.deepEqual(await names(p), ["api-docs", "release-notes"]); await ok(x);
});

T("FGP10 your repositories: private and public, their own search, one chosen or a link, not both; a lone skill; the sign-in never reaches the page", async () => {
  const x = await fromGithub({ repos: [["ana/one-skill", true], ["ana/website", true], ["ana/open-page", false], ["team-co/kit-" + "long".repeat(15), true]] }), { p } = x, seen = []; p.on("response", async (r) => { if (/\/api\//.test(r.url())) seen.push(await r.text().catch(() => "")); });
  await p.click('[data-fg="add"]'); await p.waitForSelector(".fg-r"); assert.deepEqual((await p.$$eval(".fg-r", (l) => l.map((e) => e.querySelector("b").textContent + " " + e.querySelector("span").textContent))).slice(0, 3).sort(), ["one-skill Private", "open-page Public", "website Private"]);
  await p.fill(".fg-rq input", "web"); assert.equal(await p.locator(".fg-r").count(), 1); await p.press(".fg-rq input", "Enter"); assert.ok(await p.$("#fgLink"), "Enter in the search adds nothing"); await p.fill(".fg-rq input", "nope"); assert.match(await p.textContent(".fg-rl"), /No repository matches “nope”/); await p.fill(".fg-rq input", "");
  await p.click('.fg-r[data-id="ana/website"]'); assert.ok(await p.isEnabled(".fg-w [type=submit]")); await p.click(".fg-w [type=submit]"); await p.waitForSelector(".mcx-e"); assert.match(await p.textContent(".mcx-e"), /No plugins found/);
  await p.fill("#fgLink", "x"); assert.equal(await p.locator('.fg-r[aria-checked="true"]').count(), 0); await p.click('.fg-r[data-id="ana/one-skill"]'); assert.equal(await p.inputValue("#fgLink"), ""); await p.click(".fg-w [type=submit]"); await p.waitForSelector(".fg-w .fg-in"); assert.match(await p.textContent(sel.win), /good-writing.*Skill · Write well/is); assert.doesNotMatch(await p.textContent(sel.win), /can run code/);
  await p.click('[data-w="put"]'); await p.waitForSelector(".fg-w .fg-ok"); await p.click('[data-w="done"]'); assert.deepEqual(await names(p), ["good-writing"]); assert.ok(!seen.join().includes(x.g.token) && !(await p.content()).includes(x.g.token)); await ok(x);
});

T("FGP11 not connected: Connect GitHub goes to GitHub and comes back to the window, with the link that was typed", async () => {
  const x = await fromGithub(), { p } = x; await x.ctx.route("https://github.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Sign in to GitHub</h1>" }));
  await p.click('[data-fg="add"]'); await p.waitForSelector(".fg-cgh"); await p.fill("#fgLink", "acme/three"); await p.click(".fg-cgh"); await p.waitForURL(/^https:\/\/github\.com\/login\/oauth/); await p.goto("https://gofarther.test/?github=connected"); await p.waitForSelector("#fgLink"); assert.equal(await p.inputValue("#fgLink"), "acme/three"); assert.equal(path_(p), "/plugins");
  await p.goto("https://gofarther.test/?github=connected"); await p.waitForTimeout(700); assert.equal(await p.$(sel.win), null, "only once");
  // (GitHub said no: the window is back, and says so.)
  await p.goto("https://gofarther.test/plugins"); await p.click('[data-fg="add"]'); await p.waitForSelector(".fg-cgh"); await p.click(".fg-cgh"); await p.waitForURL(/^https:\/\/github\.com\/login\/oauth/); await p.goto("https://gofarther.test/?github=failed"); await p.waitForSelector(".fg-w .mcx-e"); assert.equal(await p.textContent(".fg-w .mcx-e"), "GitHub did not connect. Try again."); await ok(x);
});

T("FGP12 a plugin's settings: open by themselves when it can't work without them, else behind a word; a secret is never shown", async () => {
  const M = { version: "1", userConfig: { TOKEN: { type: "string", title: "Access key", sensitive: true, required: true }, REGION: { type: "string", title: "Region", description: "Where it runs", default: "eu" }, LOUD: { type: "boolean", title: "Say more" } } };
  const x = await fromGithub({ before: async (y) => { y.g.repo("acme/set", { files: plugin("ticket-sync", M, { "commands/a.md": "A" }), sha: sha("7") }); await y.link("acme/set"); } }), { p } = x;
  await x.row("ticket-sync").locator(".fg-n").click(); await p.waitForSelector(".fg-cfg form"); assert.match(await p.textContent(".fg-cfg"), /needs these before it can work.*Access key.*Region.*Optional.*Where it runs.*Say more/s);
  await p.fill('[data-key="TOKEN"]', "sk-very-secret"); await p.fill('[data-key="REGION"]', "us"); await p.check('[data-key="LOUD"]', { force: true }); await p.click(".fg-m .mks-sw"); await p.click(".fg-m .mks-sw"); await p.waitForSelector(".fg-cfg form"); await p.click(".fg-cfg [type=submit]"); await p.waitForSelector(".mks-toast"); await p.waitForFunction(() => { const e = document.querySelector('[data-key="TOKEN"]'); return e && /Saved/.test(e.placeholder); });
  assert.deepEqual(await p.$$eval(".fg-cfg [data-key]", (l) => l.map((e) => (e.type === "checkbox" ? e.checked : e.value))), ["", "us", true]); assert.ok(!(await p.content()).includes("sk-very-secret")); assert.ok(![...x.bucket.m.values()].some((v) => String(v.v).includes("sk-very-secret")));
  await p.reload(); await p.waitForSelector(".fg-cfg button"); assert.equal(await p.locator(".fg-cfg form").count(), 0); await p.click('[data-fg="cfg"]'); assert.ok(await p.$(".fg-cfg form")); await ok(x);
});

T("FGP13 a connector that came with one: Connect starts its sign-in, and nothing is said of it before the plugin is in", async () => {
  const x = await fromGithub({ have: ["acme/kit"] }), { p } = x; let sent = null; x.answer = (k, b) => (/^POST \/connectors/.test(k) ? ((sent = [k, b]), [200, { connector: { id: "c1", name: "Acme docs", status: "auth" }, signIn: "https://auth.example.com/authorize?x=1" }]) : null);
  // (Nor one whose address is filled in on the computer.)
  const was = x.answer, inside = await x.get("/plugins/from-github/inside?id=" + encodeURIComponent((await x.get("/plugins/from-github")).installed[0].id)); inside.plugin.inside.push({ kind: "connector", name: "Rooms", key: "rooms", about: "", address: "https://mcp.acme.dev/${ROOM}" });
  x.answer = (k, b) => (/^GET \/plugins\/from-github\/inside/.test(k) ? [200, inside] : was(k, b));
  await x.ctx.route("https://auth.example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Sign in</h1>" })); await x.row("release-notes").locator(".fg-n").click(); await p.waitForSelector('[data-fg="connect"]'); assert.match(await p.textContent(".fg-in"), /Rooms/); assert.equal(await p.locator('[data-fg="connect"]').count(), 1, "not on the one that runs on the computer"); await p.click('[data-fg="connect"]'); await p.waitForURL(/auth\.example\.com/); assert.ok(sent); await ok(x);
});

T("FGP14 /plugin in a chat: alone, with a GitHub link, a name from Discover, name@marketplace, another address, and a wrong one", async () => {
  const x = await fromGithub({ have: ["acme/three"] }), { p } = x, cmd = async (a) => { await p.evaluate((t) => { window.__said = []; return window.CoderPluginsUI.command(t, (s) => window.__said.push(s)); }, a); return p.evaluate(() => window.__said); };
  await p.waitForFunction(() => window.CoderPluginsUI && window.CoderPluginsUI._state && document.querySelector("#gfApp")); await p.waitForTimeout(1200);
  await cmd(""); await p.waitForSelector(".fg-row"); assert.equal(path_(p), "/plugins"); await cmd("install https://github.com/acme/kit"); await p.waitForSelector(".fg-w .fg-in"); assert.match(await p.textContent(sel.win), /release-notes/); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await gone(p, sel.win);
  await cmd("install notion"); await h1(p, "Notion"); assert.ok(await p.$('[data-fg="install"]')); assert.equal(await p.$(sel.win), null);
  // (One of Discover's that is called like a plugin of ours was, before: its page too. One of ours that Discover doesn't have: its skill is on.)
  await cmd("install code-review"); await h1(p, "Code Review"); assert.ok(await p.$('[data-fg="install"]')); assert.match((await cmd("install testing")).join(), /\/testing .*It is on/);
  const id = (await x.get("/plugins/from-github")).installed[0]; await cmd("install " + id.id); await h1(p, id.title); assert.ok(await p.$('[data-fg="remove"]'));
  assert.match((await cmd("install no-such-plugin")).join(), /no-such-plugin/); assert.match((await cmd("banana")).join(), /\/plugin install with a GitHub link/);
  await cmd("install acme/kit#main"); await p.waitForSelector(".fg-w .fg-in"); await ok(x);
});

T("FGP15 what people have from a marketplace they added stays, works and is reachable; one not installed yet opens by its name", async () => {
  const x = await fromGithub({ before: async (y) => { y.g.repo("team/tools", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "team-tools", owner: { name: "Team Co" }, plugins: [{ name: "one", source: "./one", description: "First" }, { name: "two", source: "./two", description: "Second" }] }), "one/commands/a.md": "A", "two/commands/b.md": "B", "one/.claude-plugin/plugin.json": "{\"name\":\"one\"}", "two/.claude-plugin/plugin.json": "{\"name\":\"two\"}" }, sha: sha("5") }); assert.ok((await y.post("/plugins/marketplaces", { source: "team/tools" })).marketplace); assert.ok((await y.post("/plugins", { name: "one", marketplace: "team-tools", accepted: true })).ok); } }), { p } = x;
  await p.waitForFunction(() => window.CoderPluginsUI); await p.waitForTimeout(1200); await p.evaluate(() => window.CoderPluginsUI.command("", () => {})); await p.waitForSelector(".fg-row"); assert.deepEqual(await names(p), ["one"]); assert.equal(await x.row("one").locator(".fg-by").textContent(), "By Team Co"); await x.row("one").locator(".mks-sw").click(); await p.waitForSelector(".fg-row.is-off");
  await p.evaluate(() => window.CoderPluginsUI.command("install two@team-tools", () => {})); await h1(p, "two"); await inside(p); assert.match(await p.textContent(".fg-in"), /\/b/); await p.click('[data-fg="install"]'); await p.waitForSelector('[data-fg="remove"]'); await p.click(".cd-page-back"); await p.waitForSelector(".fg-row"); assert.deepEqual(await names(p), ["one", "two"]); assert.equal((await x.get("/plugins")).marketplaces.length, 1); await ok(x);
});

T("FGP16 slow and failing answers: the page draws first, says what went wrong, and Try again works; the look for new versions holds nothing up", async () => {
  const b = bucketOf(), y = await fromGithub({ have: ["acme/kit"], bucket: b }); await y.end();
  const x = await fromGithub({ bucket: b }), { p } = x; let hold = true; x.answer = (k) => (/from-github\/check/.test(k) ? new Promise((r) => { const t = setInterval(() => { if (!hold) { clearInterval(t); r([500, {}]); } }, 50); }) : /inside/.test(k) ? [502, { error: "GitHub isn't answering right now. Try again in a minute." }] : null);
  await p.reload(); await p.waitForSelector(".fg-row"); await x.row("release-notes").locator(".fg-n").click(); await p.waitForSelector('[data-fg="reread"]'); assert.match(await p.textContent(".fg-m"), /isn't answering/); assert.ok(await p.$(".fg-m .mks-sw")); x.answer = null; hold = false; await p.click('[data-fg="reread"]'); await inside(p);
  x.answer = (k) => (/^GET .*from-github$/.test(k) ? [500, { error: "Something went wrong." }] : null); await p.goBack(); await p.reload(); await p.waitForSelector('[data-fg="again"]'); assert.match(await p.textContent(".fg-t"), /Something went wrong/); x.answer = null; await p.click('[data-fg="again"]'); await p.waitForSelector(".fg-row");
  // (Closed while it looks: its late answer opens nothing.)
  x.slow = 400; await add(x, "acme/three"); await p.waitForTimeout(100); await p.keyboard.press("Escape"); await gone(p, sel.win); await p.waitForTimeout(900); assert.equal(await p.$(sel.win), null); await ok(x);
});

T("FGP17 two windows: a change made in one is in the other when it comes to the front", async () => {
  const b = bucketOf(), x = await fromGithub({ have: ["acme/three"], bucket: b }), { p } = x; const l = (await x.get("/plugins/from-github")).installed; await x.raw("DELETE", "/plugins/" + encodeURIComponent(l[0].id)); await x.post("/plugins/" + encodeURIComponent(l[1].id) + "/enabled", { enabled: false });
  await p.evaluate(() => { const r = Date.now; Date.now = () => r() + 60000; window.dispatchEvent(new Event("focus")); }); await p.waitForFunction(() => document.querySelectorAll(".fg-row").length === 2 && document.querySelectorAll(".fg-row.is-off").length === 1); await ok(x);
});

T("FGP18 on a phone, small ones too, light and dark, with many plugins, long names and markup in them: nothing is cut or out of the page", async () => {
  const long = "W".repeat(60), many = {}; for (let i = 0; i < 60; i++) Object.assign(many, { ["p" + i + "/.claude-plugin/plugin.json"]: JSON.stringify({ name: "p" + i, displayName: i ? "Plugin <b>" + i + "</b> " + "word ".repeat(9) : long, description: i ? "About " + "x".repeat(200) : "<img src=x onerror=window.__bad=1>" }), ["p" + i + "/commands/" + "c".repeat(50) + ".md"]: "---\ndescription: <script>window.__bad=1</script> " + "y".repeat(180) + "\n---\nDo " + "z".repeat(400) }); many[".claude-plugin/marketplace.json"] = JSON.stringify({ name: "big", owner: { name: "Big" }, plugins: Array.from({ length: 60 }, (_, i) => ({ name: "p" + i, source: "./p" + i })) });
  for (const [width, dark] of [[393, false], [320, true]]) {
    const x = await fromGithub({ phone: true, width, dark, have: ["acme/kit"], repos: [["ana/" + "r".repeat(80), true], ["ana/website", false]] }), { p } = x; await fits(p); assert.equal(await x.row("release-notes").locator(".fg-by2").isVisible(), true); assert.equal(await x.row("release-notes").locator(".fg-d").isVisible(), false);
    await x.tab("discover"); await fits(p); await x.tab("yours"); x.g.repo("acme/big", { files: many, sha: sha("8") });
    await p.click('[data-fg="add"]'); await p.waitForSelector(".fg-r"); await fits(p); await p.fill("#fgLink", "acme/big"); await p.click(".fg-w [type=submit]"); await p.waitForSelector('[data-w="open"]'); assert.equal(await p.locator('[data-w="open"]').count(), 60); await fits(p); await p.click('[data-w="open"][data-n="0"]'); await p.waitForSelector('[data-w="back"]'); await fits(p); await p.click('.fg-w [data-fg="item"]'); await fits(p); await p.click('[data-w="back"]'); await p.click('.fg-w .mks-end [data-w="put"]'); await p.waitForSelector(".fg-w .fg-ok"); await p.click('[data-w="done"]'); await gone(p, sel.win);
    await p.locator(".fg-n").first().waitFor(); await p.locator('.fg-row:has-text("WWW") .fg-n').click(); await inside(p); await fits(p); await p.click('[data-fg="item"]'); await fits(p); await p.goBack(); await p.goBack(); await x.row("release-notes").locator(".fg-n").click(); await inside(p); await fits(p); assert.match(await p.textContent(".fg-in small"), /^Skill · /); assert.equal(await p.evaluate(() => window.__bad), undefined);
    const c = await p.$eval(".fg-m", (e) => getComputedStyle(e).color.match(/\d+/g).slice(0, 3).map(Number)); assert.ok(dark ? c[0] > 200 : c[0] < 60); await ok(x);
  }
});

T("FGP19 the keyboard alone: a plugin opened, a thing inside read, and back; Tab stays in the window; the Mates' page has none of this", async () => {
  const x = await fromGithub({ have: ["acme/kit"] }), { p } = x; await p.focus(".fg-row .fg-n"); await p.keyboard.press("Enter"); await inside(p); assert.equal(await p.evaluate(() => document.activeElement.tagName), "H1"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.getAttribute("role")), "switch"); await p.focus('[data-fg="item"]'); await p.keyboard.press("Enter"); await h1(p, "Write release notes"); await p.goBack(); await p.goBack(); await p.waitForSelector('[data-fg="add"]');
  await p.focus('[data-fg="add"]'); await p.keyboard.press("Enter"); await p.waitForSelector("#fgLink"); for (let i = 0; i < 9; i++) { await p.keyboard.press("Tab"); assert.ok(await p.evaluate(() => !!document.activeElement.closest(".fg-w"))); } await p.keyboard.press("Escape"); await gone(p, sel.win); assert.equal(await p.evaluate(() => document.activeElement.dataset.fg), "add"); await ok(x);
  const m = await fromGithub({ at: "/gloopy/plugins/skills" }); await m.p.waitForSelector(".mks-top"); assert.doesNotMatch(await m.p.textContent(".mks-top"), /GitHub/); await m.end();
});

T("FGP20 one that needs another: both go in, the other can't be switched off alone, and switching one on says it switched on the other", async () => {
  const x = await fromGithub({ before: async (y) => { y.g.repo("team/tools", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "team-tools", owner: { name: "Team Co" }, plugins: [{ name: "kit", source: "./kit", dependencies: ["base"] }, { name: "base", source: "./base" }] }), "kit/.claude-plugin/plugin.json": JSON.stringify({ name: "kit", dependencies: ["base"] }), "kit/commands/a.md": "A", "base/.claude-plugin/plugin.json": "{\"name\":\"base\"}", "base/commands/b.md": "B" }, sha: sha("5") }); await y.post("/plugins/marketplaces", { source: "team/tools" }); const r = await y.post("/plugins", { name: "kit", marketplace: "team-tools", accepted: true }); assert.ok(r.ok, r.error); } }), { p } = x;
  assert.deepEqual(await names(p), ["base", "kit"]); const s = (n) => x.row(n).locator(".mks-sw"); await s("base").click(); await p.waitForSelector(".cx-note:not([hidden])"); assert.match(await p.textContent(".cx-note"), /needs base@team-tools\. Turn it off first/); assert.equal(await s("base").getAttribute("aria-checked"), "true");
  await s("kit").click(); await s("base").click(); await p.waitForFunction(() => document.querySelectorAll(".fg-row.is-off").length === 2); await p.waitForTimeout(300); await s("kit").click(); await p.waitForSelector(".cx-note:not([hidden])"); assert.equal(await p.textContent(".cx-note"), "Also on, because kit needs it: base."); assert.equal(await p.locator(".fg-row.is-off").count(), 0); await ok(x);
});

T("FGP21 settings that could not be saved: said beside them, and what was typed stays", async () => {
  const x = await fromGithub({ before: async (y) => { y.g.repo("acme/set", { files: plugin("ticket-sync", { version: "1", userConfig: { PROJECT: { type: "string", title: "Project" }, N: { type: "number", title: "Number", min: 1, max: 5 } } }, { "commands/a.md": "A" }), sha: sha("7") }); await y.link("acme/set"); } }), { p } = x;
  await x.row("ticket-sync").locator(".fg-n").click(); await p.click('[data-fg="cfg"]'); await p.fill('[data-key="PROJECT"]', "SHOP"); await p.fill('[data-key="N"]', "9"); await p.click(".fg-cfg [type=submit]"); await p.waitForSelector(".fg-cfg .mcx-e:not([hidden])"); assert.equal(await p.inputValue('[data-key="PROJECT"]'), "SHOP"); assert.equal(await p.inputValue('[data-key="N"]'), "9");
  await p.fill('[data-key="N"]', "3"); await p.click(".fg-cfg [type=submit]"); await p.waitForSelector(".mks-toast"); assert.equal(await p.inputValue('[data-key="PROJECT"]'), "SHOP"); await ok(x);
});

T("FGP22 in the desktop app: a plugin's Settings has Use it on this computer, kept on the computer; off, the page says so", async () => {
  const init = "window.gofartherDesktop = { local: { pluginSync: async () => ({ all: true, off: window.__off || [] }), setPluginSync: async (o) => { window.__sent = o; window.__off = o.on ? [] : [o.name]; return { all: true, off: window.__off }; } } };";
  const x = await fromGithub({ have: ["acme/kit"], init }), { p } = x; await x.row("release-notes").locator(".fg-n").click(); await inside(p); await p.click('[data-fg="cfg"]'); assert.equal(await p.isChecked("#fgHere"), true); await p.click("#fgHere"); await p.waitForFunction(() => /It is off on this computer/.test(document.querySelector(".fg-m").textContent));
  assert.deepEqual(await p.evaluate(() => window.__sent), { name: "release-notes", on: false }); await p.click("#fgHere"); await p.waitForFunction(() => !/It is off on this computer/.test(document.querySelector(".fg-m").textContent)); assert.equal((await x.get("/plugins/from-github")).installed[0].enabled, true, "the account's own switch is another"); await x.end();
});

T("FGP23 a plugin that needs another one: what that one runs is said before, and what came along is said after", async () => {
  const one = (n, more = {}) => Object.fromEntries(Object.entries({ ...plugin(n, more), ["skills/" + n + "/SKILL.md"]: skill(n, "Does it") }).map(([k, v]) => [n + "/" + k, v])), files = { ".claude-plugin/marketplace.json": JSON.stringify({ name: "set", owner: { name: "Acme" }, plugins: ["pages", "rules"].map((n) => ({ name: n, source: "./" + n })) }), ...one("pages", { dependencies: ["rules"] }), ...one("rules"), "rules/hooks/hooks.json": JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo hi" }] }] } }) };
  const x = await fromGithub(), { p } = x; x.g.repo("acme/set", { files, sha: sha("7") }); await add(x, "acme/set"); await p.click('[data-w="open"][data-n="0"]'); await p.waitForSelector('.fg-w .fg-in'); assert.match(await p.textContent(sel.win), /This plugin can run code on your computer/);
  await p.click('.fg-w .mks-end [data-w="put"]'); await p.waitForSelector(".fg-w .fg-ok"); assert.match(await p.textContent(sel.win), /pages is installed\. Also installed, because pages needs it: rules\./); await p.keyboard.press("Escape"); await p.click('[data-w="done"]'); await gone(p, sel.win); assert.deepEqual(await names(p), ["pages", "rules"]);
  // (And a chat that is open offers their skills at once, and not those of one that is switched off.)
  const has = (more, left) => p.waitForFunction((w) => { const a = window.CoderPluginsUI.accountSkills(); return a && [a.more.map((s) => s.name).sort().join(), [...a.left.keys()].join()].join("|") === w; }, more + "|" + left);
  await has("pages:pages,rules:rules", ""); await x.row("pages").locator(".mks-sw").click(); await has("rules:rules", "pages:pages"); await x.row("pages").locator(".mks-sw").click(); await has("pages:pages,rules:rules", ""); await ok(x);
});
