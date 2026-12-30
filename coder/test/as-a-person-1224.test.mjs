// CODER USED AS A PERSON USES IT, IN THE CLOUD (2026-12-24): the bugs found by using the real page over the real server, host and machine
// (fixtures/cloud-page.mjs), each kept here. No AI, no network.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, world, openPage } from "./fixtures/cloud-page.mjs";
import { say, run } from "./fixtures/cloud-rig.mjs";
import { handleCoder, slashTurn } from "../src/coder-routes.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
let B = null; const browser = async () => (B = B || (await chromium.launch({ args: ["--no-sandbox"] })));
after(async () => { if (B) await B.close(); });
const words = (q) => JSON.stringify(q.messages.filter((m) => m.role === "user").at(-1).content);

test("AP1 the first message of a new cloud chat, sent while the cloud can't be reached, shows once and goes out by itself", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello back.");
    const o = await openPage(await browser(), R), { p } = o;
    R.up = false;
    await o.send("add a gift card page");
    await o.see("Not sent yet");
    for (let i = 0; i < 12; i++) {
      const t = await p.evaluate(() => document.querySelector("#gfApp").innerText);
      assert.equal(t.split("Not sent yet").length - 1, 1); assert.doesNotMatch(t, /add a gift card page\n+✓/, "the message was drawn a second time, as sent");
      await p.waitForTimeout(250);
    }
    R.up = true; await R.tick?.(); await R.settle?.();
    await o.see("Hello back.", 60000);
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { R.stop(); }
});

test("AP2 /copy, /diff, /fork and /security-scan do their own thing in a cloud chat, and nothing goes to the AI as plain words", skip, async () => {
  const R = await world(); try {
    const asked = []; R.answer = async (q) => { asked.push(q); return say("The answer."); };
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("hello"); await o.see("The answer."); await o.idle();
    await p.waitForTimeout(800);
    const n = asked.length;
    await o.send("/copy"); await o.see("Copied the last answer to the clipboard.");
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "The answer.");
    await o.send("/diff"); await o.see("No changes");
    for (const c of ["/output-style", "/list-agents"]) { await o.send(c); await o.see(c + " works in a Local chat, in the desktop app."); }
    assert.equal(asked.length, n, "none of these is the AI's");
    // (What only a folder on your own computer has is not offered in the / list either.)
    await p.fill("#cdIn", "/");
    const list = await p.evaluate(() => document.querySelector(".cd-slash").innerText);
    assert.match(list, /\/copy\b/); assert.match(list, /\/security-scan\b/); assert.doesNotMatch(list, /\/output-style|\/list-agents|\/sandbox/);
    await p.fill("#cdIn", "");
    await o.send("/security-scan"); await p.waitForTimeout(1500); await o.idle();
    const scan = asked.at(-1);
    assert.deepEqual((scan.tools || []).map((t) => t.function.name).sort(), ["glob", "grep", "read"], "the scan can only read");
    await p.waitForTimeout(800);
    await o.send("/fork look at the cart"); await o.see("Ran 1 helper");
    assert.ok(asked.slice(n).every((q) => !/^"\/fork/.test(words(q))));
    await o.idle();
    // (A name nothing fits: Esc closes the line that says so, and what was typed stays.)
    await p.fill("#cdIn", "/zzz"); await o.see('No commands match "/zzz"');
    await p.press("#cdIn", "Escape"); await p.waitForFunction(() => !document.querySelector(".cd-slash"));
    assert.equal(await p.inputValue("#cdIn"), "/zzz");
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { R.stop(); }
});

test("AP3 the server makes /security-scan the read-only scan in a cloud chat as in a local one", () => {
  assert.equal(slashTurn("/security-scan src").secScan, true); assert.match(slashTurn("/security-scan src").text, /src$/);
});

test("AP4 while a permission card waits, the live stream waits too: it asked the machine some 70 times a second until it was answered", skip, async () => {
  const R = await world(); try {
    R.answer = async (q) => (q.messages.at(-1).role === "tool" ? say("All done.") : run("echo hi > made.txt"));
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await p.click("#cdNlPlan"); await p.click('[data-mdd="cdNlPlan"][data-sw="default"]');
    await o.send("make the file"); await o.see("Waiting for your approval");
    const id = await p.evaluate(() => window.CoderView._state.project.id);
    await p.waitForTimeout(1000);
    const res = await handleCoder(new Request("https://gofarther.dev/api/coder/projects/" + id + "/stream?since=999", { headers: { "x-user": "u1" } }), R.env, { waitUntil: () => {} }, R.deps);
    const rd = res.body.getReader(), dec = new TextDecoder(); let got = "";
    const end = Date.now() + 2500;
    while (Date.now() < end) { const x = await Promise.race([rd.read(), new Promise((r) => setTimeout(() => r(null), Math.max(1, end - Date.now())))]); if (!x || x.done) break; got += dec.decode(x.value); }
    rd.cancel().catch(() => {});
    assert.ok(got.split("data: ").length - 1 <= 2, "sent " + (got.split("data: ").length - 1) + " times in 2.5 s");
    await p.locator("button:visible", { hasText: /^\s*Yes/ }).first().click(); await o.see("All done."); await o.idle();
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { R.stop(); }
});

test("AP5 a live stream over a message that is still starting says so once and rests between looks; it asked without a pause", async () => {
  const R = await world(); try {
    const meta = { id: "shop-start1", name: "ana/shop", repo: "ana/shop", title: "x", base: "main", branch: "coder/shop-start1", turn: 1, saved: 1, status: "running", at: Date.now(), mode: "default", envId: "default", starting: { id: "s1", at: Date.now(), text: "hello" } };
    await R.bucket.put("coder/u1/shop-start1/meta.json", JSON.stringify(meta));
    let reads = 0; const get = R.bucket.get.bind(R.bucket); R.bucket.get = async (k) => { if (/shop-start1/.test(k)) reads++; return get(k); };
    const res = await handleCoder(new Request("https://gofarther.dev/api/coder/projects/shop-start1/stream?since=0", { headers: { "x-user": "u1" } }), R.env, { waitUntil: () => {} }, R.deps);
    const rd = res.body.getReader(), dec = new TextDecoder(); let got = "", looks = 0; const end = Date.now() + 2000;
    while (Date.now() < end && looks++ < 200) { const x = await Promise.race([rd.read(), new Promise((r) => setTimeout(() => r(null), Math.max(1, end - Date.now())))]); if (!x || x.done) break; got += dec.decode(x.value); }
    rd.cancel().catch(() => {});
    assert.match(got, /"phase":"container"/); assert.equal(got.split("data: ").length - 1, 1, "the same thing is said once");
    assert.ok(reads < 60, reads + " reads in 2 s");
  } finally { R.stop(); }
});

test("AP6 a card's keys are not shown on a phone, and no dot is left alone at the end of its line", skip, async () => {
  for (const phone of [false, true]) {
    const R = await world(); try {
      R.answer = async (q) => (q.messages.at(-1).role === "tool" ? say("All done.") : run("echo hi > made.txt"));
      const o = await openPage(await browser(), R, { phone }), { p } = o;
      if (phone) await p.waitForTimeout(300); // (a phone opens on New chat)
      await p.click('[data-cl-repo="ana/shop"]'); if (phone) { await p.click("#cdNlIn"); await p.click("[data-cb-open]"); await p.click('.cs [data-to="mode"]'); await p.click('.cs [data-mode="default"]'); await p.click(".cs-back"); } // (on a phone the mode is in "Chat settings", 2026-12-30)
      else { await p.click("#cdNlPlan"); await p.click('[data-mdd="cdNlPlan"][data-sw="default"]'); }
      await o.send("make the file"); await o.see("Waiting for your approval");
      assert.equal(await p.locator(".cd-pl.is-live kbd:visible").count(), phone ? 0 : 2);
      assert.equal(await p.locator(".cd-pl.is-live .cd-pl-d i:visible").count(), 0);
      // (A cloud card says the same as a local one since 2026-12-24, so this one has no such line: another card's is put in it.)
      if (phone) {
        await p.locator(".cd-pl.is-live").evaluate((e) => e.insertAdjacentHTML("beforeend", '<div class="cd-pl-d"><span>One part</span><i>·</i><span>Another part</span></div>'));
        const d = p.locator(".cd-pl.is-live .cd-pl-d").last(); assert.equal(await d.locator("i:visible").count(), 0);
        const tops = await d.locator("span").evaluateAll((xs) => xs.map((x) => Math.round(x.getBoundingClientRect().top)));
        assert.ok(tops[1] > tops[0], "each on a line of its own");
      }
      assert.deepEqual(o.errors, []);
      await o.ctx.close();
    } finally { R.stop(); }
  }
});

test("AP7 Schedule on a phone: a weekly or monthly task says so in words, its time zone once; the page and its window say the day and the time", skip, async () => {
  const { cronWords } = await import("../container/coder-schedule.mjs");
  assert.equal(cronWords("0 9 * * 1", "Europe/Paris"), "every Monday at 09:00 Europe/Paris");
  assert.equal(cronWords("30 8 1 * *"), "every month on day 1 at 08:30 UTC");
  const R = await world(); try {
    const o = await openPage(await browser(), R, { phone: true }), { p } = o;
    await p.tap("#gfApp #cdMenu"); await p.tap("#gfSideBtn"); await p.tap('.ph-pop [data-go="schedule"]'); await p.click("#mtsNew");
    await p.fill("#cdsName", "Weekly look"); await p.fill("#cdsWords", "Look at it"); await p.selectOption("#cdsOften", "weekly"); await p.click(".cds-cons .is-all"); // (It needs no connector.)
    await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" });
    await p.waitForSelector(".cds .mts-list li[data-id]"); assert.match(await p.innerText(".cds .mts-list li[data-id]"), /Weekly look\s+9:00 AM/);
    await p.click(".cds .mts-list [data-open]"); assert.match(await p.innerText(".mts-open"), /Mondays at 9:00 AM/); assert.doesNotMatch(await p.innerText(".mts-open"), /cron|\* \*/);
    assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP8 Memory on the website and the phone shows what cloud chats remember, with the switch; it said only to open the desktop app", skip, async () => {
  const { memoryKey, memoryFilesKey } = await import("../src/coder-routes.mjs"), { personalKey } = await import("../src/coder-memory.mjs");
  const R = await world(); try {
    await R.bucket.put(personalKey("u1"), "# House rules\nAnswer plainly.");
    await R.bucket.put(memoryKey("u1", "ana/shop"), "- [Package manager](package-manager.md): pnpm\n");
    await R.bucket.put(memoryFilesKey("u1", "ana/shop"), JSON.stringify({ "package-manager.md": "---\nname: Package manager\ndescription: the shop uses pnpm\ntype: project\n---\nUse pnpm, never npm." }));
    for (const phone of [false, true]) {
      const o = await openPage(await browser(), R, { phone, at: "/memory" }), { p } = o;
      await o.see("House rules"); assert.match(await p.innerText("#cdMemText"), /Answer plainly/); assert.equal(await o.count("body", "Open the desktop app"), 0);
      await p.click('[data-tab="auto"]');
      await o.see("Package manager"); await p.click('[data-mem="mem:package-manager.md"]'); assert.match(await p.innerText(".cd-mem-pane"), /Use pnpm, never npm/);
      assert.equal(await p.isChecked("#cdMemAuto"), !phone); await p.click("#cdMemAuto"); await p.waitForFunction((was) => document.querySelector("#cdMemAuto").checked !== was, !phone);
      assert.equal(o.asked.filter(([m, u]) => m === "POST" && u === "settings").length, 1);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(o.errors, []); await o.ctx.close();
    }
  } finally { R.stop(); }
});

test("AP9 Settings on a phone: no menu is wider than its card; and beside an open pane, Local shares a line with the folder", skip, async () => {
  const R = await world(); try {
    const o = await openPage(await browser(), R, { phone: true, at: "/settings/coder" }), { p } = o;
    await p.waitForSelector("#cdSetInsFiles"); await o.see("Cloud chats stay until you delete them");
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-set-gcard select, .cd-set-gcard input[type=number]")].filter((e) => e.getBoundingClientRect().right > e.closest(".cd-set-gcard").getBoundingClientRect().right - 10).map((e) => e.id)), []);
    assert.deepEqual(o.errors, []); await o.ctx.close();
    const w = await openPage(await browser(), R, {}); await w.p.waitForSelector("#cdNlIn");
    const [a, b] = await w.p.evaluate(() => { const g = document.querySelector("#gfApp"); g.classList.add("has-pane"); const d = document.createElement("div"); d.className = "cd-composewrap"; d.style.width = "560px"; d.innerHTML = '<div class="cd-picks"><span class="cd-pick cd-pick-ro cd-pick-place"><span>Local</span></span><span class="cd-dir-wrap"><button>shop</button></span><span class="cd-mode-wrap"><button>Auto</button></span></div>'; g.append(d); return [...d.firstChild.children].slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2 }; }); });
    assert.ok(Math.abs(a.y - b.y) < 6 && a.x < b.x, JSON.stringify([a, b]));
  } finally { R.stop(); }
});

test("AP10 the cloud computer's disk is full: the chat says that and what to do, not \"Something went wrong\"; sent again, it goes", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello back.");
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("first"); await o.see("Hello back."); await p.waitForFunction(() => { const S = window.CoderView._state; return !S.running && !S.ending && !S.sending; });
    R.turnSays = [507, { error: "disk", free: 1, total: 2 }]; await o.send("second"); await o.see("disk is full");
    const t = await p.innerText("#gfApp"); assert.doesNotMatch(t, /Something went wrong/); assert.match(t, /disk is full\. Delete a cloud chat you no longer need, then send this again\. Your message is back in the box\./);
    assert.equal(await p.inputValue("#cdIn"), "second");
    R.turnSays = null; await p.press("#cdIn", "Enter"); await p.waitForFunction(() => document.body.innerText.split("Hello back.").length > 2, null, { timeout: 20000 });
    assert.doesNotMatch(await p.innerText("#gfApp"), /disk is full/); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP11 a turn saved in the background leaves the box ready: it went on saying that it was saving to the branch", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello back.");
    const o = await openPage(await browser(), R), { p } = o; let step = 0;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("first"); await o.see("Hello back."); await p.waitForFunction(() => { const S = window.CoderView._state; return !S.running && !S.sending; });
    const project = await p.evaluate(() => window.CoderView._state.project);
    o.over = async (m, u) => (/\/stream\?/.test(u) ? { status: 404, body: {} } : /\/state\?/.test(u) ? (step++ ? { body: { reload: true, project: { ...project, turn: 2, saved: 2 } } } : { body: { ending: true, running: true, events: [], next: 9, project: { ...project, turn: 2 } } }) : null);
    await o.send("second"); await p.waitForFunction(() => window.CoderView._state.ending === true, null, { timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => { const S = window.CoderView._state; return !S.running && !S.sending; }, null, { timeout: 20000 }); assert.ok(step >= 2);
    assert.equal(await p.evaluate(() => !!window.CoderView._state.ending), false); assert.doesNotMatch(await p.getAttribute("#cdIn", "placeholder"), /Saving/); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP11b the box says that work is being saved to a branch only in a chat that has a repository", skip, async () => {
  const R = await world(); try {
    R.answer = async () => say("Hello back.");
    const o = await openPage(await browser(), R), { p } = o; let bare = false;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("first"); await o.see("Hello back."); await p.waitForFunction(() => { const S = window.CoderView._state; return !S.running && !S.sending; });
    const project = await p.evaluate(() => window.CoderView._state.project), says = (w) => p.waitForFunction((x) => (document.querySelector("#cdIn").placeholder || "").startsWith(x), w, { timeout: 15000 });
    o.over = async (m, u) => (/\/stream\?/.test(u) ? { status: 404, body: {} } : /\/state\?/.test(u) ? { body: { ending: true, running: true, events: [], next: 9, project: { ...project, ...(bare ? { repo: "", noRepo: true } : {}), turn: 2 } } } : null);
    await o.send("second"); await says("Saving to the branch…"); bare = true; await says("Saving your work…"); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP12 what is said of a message that had to wait goes when the message goes out; it stayed under the box", skip, async () => {
  const R = await world(); try {
    R.answer = async (q) => (/first/.test(words(q)) && q.messages.at(-1).role !== "tool" ? run("sleep 3; echo slept") : say("Hello back."));
    const o = await openPage(await browser(), R), { p } = o, said = "Coder's job is finishing, so it could not read your message in this turn: it waits and goes out next, by itself.";
    await p.click('[data-cl-repo="ana/shop"]'); await p.click("#cdNlPlan"); await p.click('[data-mdd="cdNlPlan"][data-sw="auto"]').catch(() => {}); await o.send("first");
    await p.waitForFunction(() => window.CoderView._state.running === true, null, { timeout: 20000 });
    let real = null; o.over = async (m, u, t) => { if (m === "POST" && /\/message$/.test(u) && /second/.test(t) && !real) { real = t; const h = new Headers({ "x-user": "u1", "content-type": "application/json" }); const d = await (await handleCoder(new Request("https://gofarther.dev/api/coder/" + u, { method: "POST", headers: h, body: t }), R.env, { waitUntil: () => {} }, R.deps)).json(); return { body: { ...d, notRead: true, error: said } }; } return null; };
    await o.send("second"); await o.see("could not read your message"); 
    await p.waitForFunction(() => { const S = window.CoderView._state; return !S.running && !S.sending && !(S.queue || []).length; }, null, { timeout: 40000 });
    await p.waitForTimeout(300); assert.doesNotMatch(await p.innerText("#gfApp"), /could not read your message/); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

const writes = async (q) => (/make it/.test(JSON.stringify(q.messages)) && !q.messages.some((m) => m.role === "tool") ? run("echo hi > new.txt") : say("Hello back."));
const rested = (p) => p.waitForFunction(() => { const S = window.CoderView._state; return S.project && S.project.turn > 0 && !S.running && !S.ending && !S.sending; }, null, { timeout: 40000 });

test("AP13 a repository you can only read: See changes says where the work is and gives it as a patch file", skip, async () => {
  const R = await world(); try {
    R.answer = writes; const f0 = R.deps.fetchFn;
    R.deps.fetchFn = async (u, o) => { const r = await f0(u, o); if (String(u) !== "https://api.github.com/repos/ana/shop") return r; const d = await r.json(); return new Response(JSON.stringify({ ...d, private: false, permissions: { pull: true, push: false } }), { status: r.status, headers: r.headers }); };
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("make it"); await o.see("Hello back."); await rested(p);
    assert.equal(await p.evaluate(() => window.CoderView._state.project.readOnly), true); assert.equal(await p.locator("#cdCpr, #cdCprLeft").count(), 0);
    await p.setViewportSize({ width: 390, height: 844 }); assert.ok((await p.locator(".cd-gh > svg").last().boundingBox()).width >= 14, "the GitHub sign keeps its size beside long words");
    await p.click("#gfApp #cdPhMore"); await p.locator(".ph-sheet button", { hasText: "See changes" }).click(); await o.see("this work stays on your cloud computer");
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#cdCprPatch")]);
    assert.match(d.suggestedFilename(), /^shop-.*\.patch$/); assert.match(readFileSync(await d.path(), "utf8"), /new\.txt[\s\S]*\+hi/);
    o.over = async (m, u) => (/\/patch$/.test(u) ? { status: 502, body: { error: "Coder's machine could not make the patch" } } : null);
    await p.click("#cdCprPatch"); await o.see("could not make the patch"); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP14 work a failed push left on the cloud computer is counted, with a Push button that sends it", skip, async () => {
  const R = await world(); try {
    R.answer = writes; const hook = join(R.g.bare, "hooks", "pre-receive"); writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    const o = await openPage(await browser(), R), { p } = o;
    await p.click('[data-cl-repo="ana/shop"]'); await o.send("make it"); await o.see("Hello back."); await rested(p);
    await o.see("1 commit isn\u2019t on GitHub yet"); await p.click("#cdCprPush"); await o.see("Not pushed");
    rmSync(hook); await p.click("#cdCprPush"); await p.waitForFunction(() => !document.querySelector("#cdCprLeft"));
    assert.match(R.g.git("--git-dir", R.g.bare, "branch", "--list").toString(), /coder\/shop/); await p.waitForSelector("#cdCprMake"); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
});

test("AP15 Delete account on the phone and the website: DELETE typed first, an error said plainly, then signed out and told so", skip, async () => {
  const R = await world(); try {
    const o = await openPage(await browser(), R, { phone: true, at: "/settings/delete-account" }), { p } = o;
    assert.equal(await p.evaluate(() => { const k = document.querySelector(".gf-search-k"); return k ? getComputedStyle(k).display : "none"; }), "none", "no Ctrl K on a phone's search box");
    await p.waitForSelector("#cdSetDelOpen"); await p.click("#cdSetDelOpen");
    assert.equal(await p.isDisabled("#cdSetDelGo"), true); await p.fill("#cdSetDelIn", "delete"); assert.equal(await p.isDisabled("#cdSetDelGo"), true);
    o.over = async (m, u) => (u === "account/delete" ? { status: 502, body: { error: "Some of your data could not be deleted. Try again in a minute." } } : null);
    await p.fill("#cdSetDelIn", "DELETE"); await p.click("#cdSetDelGo"); await o.see("could not be deleted. Try again in a minute");
    o.over = async (m, u) => (u === "account/delete" ? { status: 200, body: { ok: true } } : null);
    await p.fill("#cdSetDelIn", "DELETE"); await Promise.all([p.waitForURL("https://gofarther.test/"), p.click("#cdSetDelGo")]);
    assert.deepEqual(o.asked.filter((x) => x[1] === "account/delete").map((x) => JSON.parse(x[2])), [{ confirm: "DELETE" }, { confirm: "DELETE" }]); assert.deepEqual(o.errors, []);
  } finally { R.stop(); }
  // (The sign-in card after it: the note is read by the page a signed-out person gets.)
  const b = await (await browser()).newContext({ serviceWorkers: "block" }); const p = await b.newPage(), pub = new URL("../public/", import.meta.url).pathname;
  await b.addInitScript(() => sessionStorage.setItem("gf_out_note", "deleted"));
  await b.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.host !== "gofarther.test") return r.abort(); const f = u.pathname === "/" ? "index.html" : u.pathname.slice(1); try { return r.fulfill({ contentType: /\.js$/.test(f) ? "text/javascript" : /\.css$/.test(f) ? "text/css" : /html$/.test(f) ? "text/html" : "application/octet-stream", body: readFileSync(join(pub, f)) }); } catch { return r.fulfill({ status: 404, body: "" }); } });
  await p.goto("https://gofarther.test/"); await p.waitForFunction(() => document.body.innerText.includes("Your account was deleted."), null, { timeout: 15000 }); await b.close();
});
