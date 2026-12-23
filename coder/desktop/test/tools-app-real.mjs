// CODER WITH THE REAL MODEL, USED AS A PERSON DOES, IN THE REAL DESKTOP APP, ON VIDEO (2026-12-23): parts "r-…" of
// tools-app-live.mjs. Plain words, several messages a chat, messages sent while it works, Stop, the browser, skills, helpers, a
// plan, a question, a timer. PAID (suite "tools-app-ai", under paid-stop.mjs's hard stop) and only when named: never part of "all".
// The film is written into the log as small pictures ("FRAME <n> <ms> <base64>", only when the window changed; make-film.sh in the
// notes puts them together). In a dry run the model's answers are the scripted "ok": that only tries the test's own clicks.
import { writeFileSync, readFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";

export default async function realParts(T) {
  const { store, part, check, log, sleep, until, proj, home, newChat, type, idle, st, setMode, usd } = T, p = () => T.p(), run = (c) => p().run(c);
  const read = (f) => { try { return readFileSync(join(proj, f), "utf8"); } catch { return ""; } };
  const text = () => run("const e = document.querySelector('#cdLog'); return e ? e.innerText : '';");
  const mine = () => run("return [...document.querySelectorAll('#cdLog .cd-user')].map((u) => (u.querySelector('.cd-bubble') || u).innerText.trim());");
  /** What Coder said after the last message. */
  const answer = () => run("const l = document.querySelector('#cdLog'), u = [...l.querySelectorAll('.cd-user')].pop(); let t = ''; for (let e = u && u.nextElementSibling; e; e = e.nextElementSibling) t += e.innerText + '\\n'; return t;");
  const once = async (words) => (await mine()).filter((t) => t.includes(words)).length;

  // ── The film ──
  let n = 0, last = "", filming = true; const t0 = Date.now();
  const film = (async () => { while (filming) { try { const w = await p().send("Page.captureScreenshot", { format: "jpeg", quality: 34, clip: { x: 0, y: 0, width: 1240, height: 840, scale: 1 } }); if (w.data !== last) { last = w.data; console.log("FRAME " + ++n + " " + (Date.now() - t0) + " " + w.data); } } catch { /* between two windows */ } await sleep(1000); } })();

  /** Waits for the turn's end, answering each card (`say(card)` gives the choice; null leaves it to the caller). */
  async function turn({ ms = 240000, choose = () => "yes" } = {}) {
    const end = Date.now() + ms, cards = []; let quiet = 0; await sleep(1500);
    while (Date.now() < end) {
      if (await st(p(), "return !S.running && !(S.queue || []).length && !document.querySelector('.cd-queued') && (S.events || []).length && /done|error|stopped/.test((S.events.at(-1) || {}).type || 'x') ;").catch(() => false)) { await sleep(1200); if (!(await st(p(), "return !!S.running;"))) return { cards, ended: true }; }
      const c = await run("const b = [...document.querySelectorAll('[data-perm-choice]:not(:disabled)')]; if (!b.length) return null; const k = b[0].closest('.cd-perm, .cd-card, .cd-plan') || b[0].parentElement.parentElement; return { text: k.innerText.slice(0, 700), choices: b.map((x) => x.dataset.permChoice) };").catch(() => null);
      if (c) { const a = choose(c); if (a) { cards.push(c.text.replace(/\s+/g, " ")); log("  CARD " + c.text.replace(/\s+/g, " ").slice(0, 260) + " → " + a); await sleep(1200); await p().click('[data-perm-choice="' + (c.choices.includes(a) ? a : c.choices[0]) + '"]:not(:disabled)').catch(() => {}); await sleep(1500); } }
      if (await run("return !!document.querySelector('.cd-ask.is-live [data-ask-go]');").catch(() => false)) { cards.push("ASK " + (await run("return document.querySelector('.cd-ask.is-live').innerText;")).replace(/\s+/g, " ")); log("  " + cards.at(-1).slice(0, 300)); await sleep(1200); for (const q of await run("return [...document.querySelectorAll('.cd-ask.is-live .cd-ask-one')].map((x) => x.dataset.q);")) await p().click('.cd-ask.is-live .cd-ask-one[data-q="' + q + '"] label:nth-of-type(1)').catch(() => {}); await sleep(600); await p().click(".cd-ask.is-live [data-ask-go]:not(:disabled)").catch(() => {}); await sleep(1500); }
      // (A command such as /compact ends without a "done": quiet for eight seconds, with nothing waiting, is an end too.)
      if (!c && !(await st(p(), "return !!S.running || !!(S.queue || []).length || !!document.querySelector('.cd-queued, .cd-ask.is-live');").catch(() => true))) { quiet = quiet || Date.now(); if (Date.now() - quiet > 8000) return { cards, ended: true }; } else quiet = 0;
      await sleep(500);
    }
    return { cards, ended: false };
  }
  const say = async (t, o) => { log("  YOU  " + t); await type(p(), t); return turn(o); };
  const start = async (t, o = {}) => { log("  YOU  " + t); const id = await newChat(p(), t); if (o.now) return { id }; return { id, ...(await turn(o)) }; };
  const told = async (max = 3500) => log("  ── the chat ──\n" + (await text()).slice(-max).split("\n").map((l) => "  │ " + l).join("\n"));
  /** Every tool call of the chat on screen, as the page has it: for the log. */
  const calls = async () => log("  ── the calls ──\n" + (await st(p(), "return (S.events || []).filter((e) => e.tool || e.name || e.type === 'tool' || e.type === 'perm').slice(-60).map((e) => { const { out, output, result, ...x } = e; return '  · ' + JSON.stringify(x).slice(0, 260); }).join('\\n');")));
  const real = (id, what, fn) => part(id, what, async () => { try { await fn(); } finally { await told().catch(() => {}); await calls().catch(() => {}); log("  so far $" + usd().toFixed(3)); } });

  await real("r-site", "a small website in one long chat, with messages sent while Coder works", async () => {
    await start("Make a small website for a bakery called Crumb: index.html and style.css, with a menu of six things and the opening hours. No frameworks.", { now: true });
    await until(() => st(p(), "return !!S.running;"), 30000); await sleep(6000);
    const more = ["Also put the phone number 555-0134 in the footer", "and make the page background a soft cream color", "oh and add a line that says Closed on Mondays"];
    for (const m of more) { log("  YOU (while it works)  " + m); await type(p(), m); await sleep(700); }
    const seen = await run("return [...document.querySelectorAll('.cd-queued')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join(' | ');"); log("  waiting: " + seen);
    const lost = []; const spy = setInterval(async () => { try { for (const m of more) if ((await once(m.slice(0, 24))) !== 1) lost.push(m.slice(0, 24) + " x" + (await once(m.slice(0, 24)))); } catch { /* */ } }, 700);
    const r = await turn({ ms: 420000 }); clearInterval(spy);
    check("the turn ended", r.ended); check("each message sent while it worked was on the screen once the whole time", !lost.length, [...new Set(lost)].join(" | ") + " " + lost.length);
    const html = read("index.html"), css = read("style.css") + html;
    check("the page is there", /Crumb/.test(html) && existsSync(join(proj, "style.css"))); check("the phone number is in it", /555-0134/.test(html)); check("closed on Mondays is in it", /closed on mondays|monday[^<]*<[^>]*>[^<]*closed/i.test(html), ""); check("a background was set", /background/.test(css));
    await say("What phone number did you put, and where?"); check("it remembers", /555-0134/.test(await answer()));
    await say("Add a contact.html with a small form, and link it from the home page."); check("the second page, linked", existsSync(join(proj, "contact.html")) && /contact\.html/.test(read("index.html")));
    await say("Change my mind: take the contact page out again."); check("taken out", !existsSync(join(proj, "contact.html")) && !/contact\.html/.test(read("index.html")));
    log("  YOU  /compact, and a message right behind it"); await type(p(), "/compact"); await say("In one line: what is the shop called and which day is it closed?"); check("it still knows after /compact", /Crumb[\s\S]*Monday/i.test(await answer()));
    await p().shot("r-site");
  });

  await real("r-stop", "Stop in the middle, then go on; and a message right after Stop", async () => {
    await start("Write story1.txt, story2.txt, story3.txt, story4.txt and story5.txt, one at a time, each a story of about 300 words.", { now: true });
    await until(() => existsSync(join(proj, "story1.txt")), 120000); await p().click("#cdStop"); log("  Stop pressed");
    check("it stopped", await until(() => st(p(), "return !S.running;"), 15000)); const had = readdirSync(proj).filter((f) => /^story/.test(f)).length; await sleep(6000);
    check("nothing more is written after Stop", readdirSync(proj).filter((f) => /^story/.test(f)).length === had && had < 5, had + " files");
    await say("Go on, but make the ones that are left only two lines each."); const all = [1, 2, 3, 4, 5].map((k) => read("story" + k + ".txt"));
    check("the rest is there, short", all.every(Boolean) && all[4].split(/\s+/).length < 80, all.map((x) => x.split(/\s+/).length).join(","));
  });

  await real("r-queue", "what waits: taken back, a picture, two chats at once", async () => {
    const a = await start("Run this command and wait for it, then tell me what it printed: " + (process.platform === "win32" ? "bash -c 'sleep 25; echo ready-7'" : "sleep 25; echo ready-7"), { now: true });
    await until(() => st(p(), "return !!S.running;"), 20000); await sleep(3000);
    await type(p(), "Also write the word banana into fruit.txt"); await sleep(800); await type(p(), "And what is 17 times 3?"); await sleep(500);
    const wait = await run("return [...document.querySelectorAll('.cd-queued')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join(' | ');"); check("both wait in sight", /banana/.test(wait) && /17 times 3/.test(wait), wait);
    const b = await newChat(p(), "Say hello in French, one word."); const rb = await turn(); check("a second chat answers while the first works", rb.ended && /bonjour|salut/i.test(await text()), a.id + " " + b);
    await p().click('.gf-item[data-chat="' + a.id + '"]'); const r = await turn(); const t = await text();
    check("the first chat did all three", r.ended && /ready-7/.test(t) && /51/.test(t) && /banana/.test(read("fruit.txt")), t.slice(-300)); check("each message once", (await once("banana into")) === 1 && (await once("17 times 3")) === 1, JSON.stringify(await mine()));
  });

  await real("r-browser", "Coder looks at the site in its browser, signs in with a password after asking, and stops its server", async () => {
    if (!existsSync(join(proj, "index.html"))) writeFileSync(join(proj, "index.html"), "<h1>Crumb</h1><a href=about.html>About</a>");
    const log1 = []; const srv = createServer((q, s) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => { log1.push(q.method + " " + q.url + " " + b); s.setHeader("content-type", "text/html"); s.end(q.method === "POST" ? (/u=ana&p=test-pass-9/.test(b) ? "<h1>Welcome Ana</h1><p>You have 3 orders.</p>" : "<h1>Wrong password</h1>") : "<title>Shop</title><h1>Sign in</h1><form method=post><label>Name <input name=u></label><label>Password <input name=p type=password></label><button>Sign in</button></form>"); }); });
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    try {
      await start("Start a small local server for this folder, open the site in your browser, and tell me its main heading and if anything looks wrong. Then stop the server."); check("it read the page", /Crumb/i.test(await answer()));
      const r = await say("Now open http://127.0.0.1:" + srv.address().port + "/ in your browser and sign in with the name ana and the password test-pass-9. How many orders do I have?");
      check("it asked before the password", r.cards.some((c) => /password/i.test(c)), r.cards.join(" | ").slice(0, 300)); check("signed in and read the answer", /\b3\b|three/i.test(await answer()) && log1.some((x) => /test-pass-9/.test(x)), log1.join(" | ").slice(0, 200));
      await p().shot("r-browser");
    } finally { srv.close(); }
  });

  await real("r-skill", "skills in plain words: made, used, changed, renamed, deleted", async () => {
    // (A skill made in a chat is the account's: kept on Coder's server, here its real code over a store of this test's.)
    const all = () => { for (const [k, v] of store) if (/\/skills\.json$/.test(k)) { try { const x = JSON.parse(Buffer.from(v.v).toString("utf8")); return Array.isArray(x) ? x : x.list || []; } catch (e) { log("  (the store: " + e.message + " " + Object.keys(v) + ")"); } } return []; }, names = () => all().map((x) => x.name), body = (k) => JSON.stringify(all().find((x) => x.name === k) || "");
    // (A skill comes on a card: nothing is saved, changed or deleted before its button is pressed.)
    const save = async () => { const at = "[data-cpx='save-skill'],[data-cpx='remove-skill']"; await sleep(1500); const b = await run("const c = [...document.querySelectorAll('#cdLog " + "button')].filter((x) => x.matches(" + JSON.stringify(at) + ") && !x.disabled && x.getClientRects().length).pop(); if (!c) return ''; for (const x of document.querySelectorAll('[data-test-save]')) x.removeAttribute('data-test-save'); c.setAttribute('data-test-save', '1'); return c.innerText.trim();"); log("  CARD BUTTON " + (b || "none")); if (b) { await p().click("[data-test-save]"); await sleep(3000); } };
    await start("Make a skill called weekly-report that turns my notes into a weekly report with three parts: Done, Next and Problems."); await save(); check("made", names().includes("weekly-report"), names().join(","));
    await say("/weekly-report we shipped the new menu, login is broken on phones, next week we do the photos"); const t = await answer(); check("used: its three parts", /Done/.test(t) && /Next/.test(t) && /Problems/.test(t));
    await say("Change my weekly-report skill so it also has a part called Numbers."); await save(); check("changed", /Numbers/.test(body("weekly-report")));
    await say("Rename it to friday-report."); await save(); check("renamed", names().includes("friday-report") && !names().includes("weekly-report"), names().join(","));
    await say("Delete the friday-report skill."); await save(); check("deleted", !names().includes("friday-report"), names().join(","));
  });

  await real("r-helpers", "two helpers at once, and a question back", async () => {
    await start("Use two helpers at the same time: one counts the words in README.md, the other lists every file in this folder. Then give me both answers in two lines."); const both = await until(async () => { const t = await answer(); return /notes\.txt/.test(t) && /\b\d+ words?|words?: \d+|two|one/i.test(t); }, 90000, 1000); check("both came back, by themselves", both); await turn({ ms: 60000 });
    const r = await say("Ask me which color I like with a question card, then write only that color into color.txt."); check("a question card", r.cards.some((c) => /^ASK/.test(c)), r.cards.join(" | ").slice(0, 200)); check("the answer was used", read("color.txt").trim().length > 1, read("color.txt"));
  });

  await real("r-plan", "a plan first, then the work; Manual asks", async () => {
    await newChat(p(), "Say ok."); await turn(); await setMode(p(), "plan");
    const r = await say("Plan a page called gallery.html that shows six colored squares. Keep the plan short."); check("nothing was made before the plan was approved", r.cards.length > 0, r.cards.join(" | ").slice(0, 300)); check("built after Yes", existsSync(join(proj, "gallery.html")));
    await setMode(p(), "default").catch(() => {}); const m = await say("Add a file called manual.txt with one line in it.", { choose: () => "yes" }); check("Manual asked first", m.cards.length > 0, m.cards.join(" | ").slice(0, 200)); check("written after Yes", existsSync(join(proj, "manual.txt")));
    const no = await say("Now delete manual.txt.", { choose: () => "no" }); check("No means no", existsSync(join(proj, "manual.txt")), no.cards.join(" | ").slice(0, 200));
  });

  await real("r-later", "a timer in plain words, memory, git", async () => {
    spawnSync("git", ["init", "-q"], { cwd: proj }); spawnSync("git", ["config", "user.email", "ana@example.com"], { cwd: proj }); spawnSync("git", ["config", "user.name", "Ana"], { cwd: proj });
    await start("Remind me in one minute to drink water."); const before = await mine(); check("the reminder came by itself", await until(async () => /water/i.test((await text()).slice(-400)) && (await st(p(), "return (S.events || []).filter((e) => e.type === 'done').length;")) >= 2, 150000, 1500), before.length + ""); await turn({ ms: 60000 });
    await say("Commit everything in this folder with a short message."); const g = spawnSync("git", ["log", "--oneline"], { cwd: proj, encoding: "utf8" }).stdout; check("committed", /\w/.test(g), g);
    await say("Remember that I always want prices in euros."); await start("What currency do I want prices in?"); check("a new chat knows it", /euro|€/i.test(await answer()));
  });

  filming = false; await film; log("film: " + n + " pictures");
}
