// THE BROWSER PANE, THE FILES PANE AND HEAVY USE IN THE REAL DESKTOP APP (docs/features/heavy-server-browser.md, 2026-12-22): parts
// "pane", "files", "many" and "long" of tools-app-live.mjs, which gives them its app, page and scripted model. Free: dry runs only.
import { createServer } from "node:http";
import { writeFileSync, mkdirSync, readFileSync, readdirSync, readlinkSync, existsSync, rmSync, copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { createServer as tcpServer } from "node:net";

export default async function heavyParts(T) {
  const allowAll = () => { mkdirSync(join(T.proj, ".coder"), { recursive: true }); writeFileSync(join(T.proj, ".coder", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(sleep *)", "Bash(while *)", "Bash(echo *)", "Bash(for *)"] } })); };
  const { part, check, log, sleep, until, proj, SCRIPT, newChat, type, idle, st, box, task, outsOf, tabOf, targets, realFetch, kids, Tab } = T;
  const p = () => T.p();
  const html = (t, b) => "<!doctype html><meta charset=utf-8><title>" + t + "</title><body style=\"background:#fff;color:#111\"><h1>" + t + "</h1>" + b;
  const serve = async (fn, port = 0) => { const s = createServer(fn); await new Promise((ok, no) => { s.on("error", no); s.listen(port, "127.0.0.1", ok); }); return { port: s.address().port, close: () => new Promise((ok) => { s.closeAllConnections(); s.close(ok); }) }; };
  const fetchQuiet = (u) => realFetch(u).then((r) => r.text()).catch(() => "");
  const freePort = () => new Promise((ok) => { const s = tcpServer(); s.listen(0, "127.0.0.1", () => { const n = s.address().port; s.close(() => ok(n)); }); });
  /** What the pane shows: its address, its status word, its own words over the page area (none while a page is drawn), its tabs. */
  const paneNow = () => p().run("const q = (s) => document.querySelector(s), t = (s) => { const e = q(s); return e && e.getClientRects().length ? e.innerText.trim() : ''; }; return { url: (q('#cdBrwUrl') || {}).value || '', st: t('#cdBrwSt'), empty: t('#cdBrwEmpty'), menu: t('#cdBrwMenu'), tabs: [...document.querySelectorAll('.cd-brw-tab')].map((x) => x.innerText.replace('×', '').trim()) };");
  const go = async (url) => { await p().click("#cdBrwUrl"); await p().run("document.querySelector('#cdBrwUrl').select();"); await p().send("Input.insertText", { text: url }); await p().key("Enter", "Enter", 13); await sleep(300); await p().run("document.activeElement.blur();"); };
  const viewOf = (re) => until(async () => (await targets()).find((x) => re.test(x.url)), 10000, 200);

  /** A picture in both looks. */
  const both = async (name) => { const look = (d) => p().run("document.documentElement.dataset.theme = " + JSON.stringify(d ? "dark" : "light") + "; document.getElementById('gfDarkCss').media = " + JSON.stringify(d ? "all" : "not all") + ";"); await p().shot(name); await look(true); await sleep(400); await p().shot(name + "-dark"); await look(false); };

  await part("pane", "the Browser pane as a person uses it: addresses, a server that is slow, dies or moves, pop-ups, a crash, its data", async () => {
    await newChat(p(), task("SETUP-PANE", [])); await idle(p());
    await p().run("window.__press = []; if (!window.__pressOn) { window.__pressOn = 1; document.addEventListener('click', (e) => { window.__press.push([Math.round(e.clientX), Math.round(e.clientY), (e.target.closest('[id]') || {}).id].join(' ')); }, true); }");
    if (!(await p().run("const b = document.querySelector('#cdBrowser'); return !!b && !b.hidden;"))) await p().click("#cdBrBtn");
    let hits = [];
    const menuOpen = async () => { if (!(await p().run("return !!document.querySelector('[data-desk=\"pv-clear\"]');"))) await p().click("#cdBrwMore"); };
    const page = (q, s) => {
      hits.push(q.url);
      if (q.url === "/slow") return void setTimeout(() => { s.setHeader("content-type", "text/html"); s.end(html("Slow page", "")); }, 4000);
      if (q.url === "/file.zip") { s.setHeader("content-type", "application/zip"); s.setHeader("content-disposition", "attachment; filename=file.zip"); return void s.end("PK"); }
      s.setHeader("content-type", "text/html"); s.setHeader("set-cookie", "who=ana; Max-Age=86400");
      s.end(html(q.url === "/" ? "Shop" : q.url === "/pop" ? "Pop-up" : "Page " + q.url, "<p>cookie: " + (q.headers.cookie || "none") + "</p><button id=w onclick=\"window.open('/pop')\">Open</button>"));
    };
    let s = await serve(page);
    const at = "localhost:" + s.port;
    await go(at);
    let v = await until(async () => { const x = await paneNow(); return x.url === "http://" + at + "/" && x.tabs.join() === "Shop" ? x : null; }, 10000) || await paneNow();
    check("an address typed as localhost:port opens over http", v.url === "http://" + at + "/" && v.tabs.join() === "Shop", JSON.stringify(v));
    check("the list of dev servers is shut: nobody opened it", v.menu === "", v.menu + " | presses: " + (await p().run("return window.__press.join(', ');")));
    await go("127.0.0.1:" + s.port + "/a?b=c"); v = await until(async () => { const x = await paneNow(); return /^http.*\/a\?b=c$/.test(x.url) ? x : null; }, 6000) || await paneNow();
    check("127.0.0.1:port/path too", v.url === "http://127.0.0.1:" + s.port + "/a?b=c", JSON.stringify(v));
    await go("http://" + at + "/slow"); v = await until(async () => { const x = await paneNow(); return x.tabs.join() === "Slow page" ? x : null; }, 12000) || await paneNow();
    check("a page that takes 4 s to answer opens", v.tabs.join() === "Slow page", JSON.stringify(v));
    // The server dies: a reload says so, in the pane; it is back: a reload shows the page.
    await go("http://" + at + "/"); await until(async () => (await paneNow()).tabs.join() === "Shop", 6000);
    await s.close();
    await p().click('[data-bn="reload"]');
    v = await until(async () => { const x = await paneNow(); return /nothing is answering/i.test(x.empty) ? x : null; }, 8000) || await paneNow();
    check("the server stopped: a reload says nothing answers there, not a blank page called Live", /nothing is answering/i.test(v.empty) && v.st !== "Live", JSON.stringify(v));
    await both("pane-server-gone");
    s = await serve(page, s.port);
    await p().click('[data-bn="reload"]');
    v = await until(async () => { const x = await paneNow(); return !x.empty && x.st === "Live" && x.tabs.join() === "Shop" ? x : null; }, 8000) || await paneNow();
    check("it runs again: a reload shows the page", !v.empty && v.st === "Live" && v.tabs.join() === "Shop", JSON.stringify(v));
    // Back and Forward, by the pane's buttons and by the keys in the page (browser-history-1222.test.mjs has the rest).
    const ways = () => p().run("return [...document.querySelectorAll('[data-bway]')].map((b) => (b.hidden ? 'hidden' : b.disabled ? 'grey' : 'on')).join(' ');");
    const urlIs = (u) => until(async () => (await paneNow()).url === u, 6000);
    await go(at + "/two"); await urlIs("http://" + at + "/two");
    const w0 = await ways(); await p().click('[data-bway="back"]'); await urlIs("http://" + at + "/"); await until(async () => (await ways()).endsWith("on"), 3000);
    const w1 = await ways(), u1 = (await paneNow()).url; await p().click('[data-bway="forward"]'); await urlIs("http://" + at + "/two"); const w2 = await ways(), u2 = (await paneNow()).url;
    check("Back and Forward go where they say, and turn grey with nowhere to go", w0 === "on grey" && w1.endsWith("on") && u1 === "http://" + at + "/" && w2 === "on grey" && u2 === "http://" + at + "/two", JSON.stringify([w0, w1, u1, w2, u2]));
    await go(at + "/"); await until(async () => (await paneNow()).tabs.join() === "Shop", 6000);
    // An address nothing answers at.
    const none = await freePort();
    await go("localhost:" + none);
    v = await until(async () => { const x = await paneNow(); return /nothing is answering/i.test(x.empty) ? x : null; }, 8000) || await paneNow();
    check("an address nothing answers at: said, with the address kept", /nothing is answering/i.test(v.empty) && v.url.includes(String(none)), JSON.stringify(v));
    // A page that crashes.
    await go(at); await until(async () => (await paneNow()).st === "Live", 6000);
    const t = await viewOf(new RegExp("localhost:" + s.port + "/$"));
    if (t) { const c = await Tab.open(t.webSocketDebuggerUrl); c.send("Page.crash").catch(() => {}); }
    v = await until(async () => { const x = await paneNow(); return /stopped working/i.test(x.empty) ? x : null; }, 8000) || await paneNow();
    check("a page that crashes: said, not left blank", /stopped working/i.test(v.empty), JSON.stringify(v));
    await p().click('[data-bn="reload"]');
    v = await until(async () => { const x = await paneNow(); return !x.empty && x.st === "Live" ? x : null; }, 8000) || await paneNow();
    check("a reload brings it back", !v.empty && v.st === "Live", JSON.stringify(v));
    // Ten tabs, and one more.
    for (let i = 0; i < 9; i++) { await p().click("[data-btabnew]"); await until(async () => (await paneNow()).tabs.length === i + 2, 3000, 50); }
    v = await until(async () => { const x = await paneNow(); return x.tabs.length === 10 ? x : null; }, 5000) || await paneNow();
    await p().click("[data-btabnew]"); await sleep(500);
    const w = await paneNow();
    check("ten tabs; an eleventh is refused in words", v.tabs.length === 10 && w.tabs.length === 10 && /10 tabs/.test(w.menu), v.tabs.length + " " + w.menu.slice(0, 200));
    for (let i = 0; i < 9; i++) { await p().run("const x = [...document.querySelectorAll('[data-btabx]')].at(-1); x.click();"); await sleep(150); }
    v = await until(async () => { const x = await paneNow(); return x.tabs.length === 1 && x.st === "Live" ? x : null; }, 5000) || await paneNow();
    check("closed again, the first page is back", v.tabs.join() === "Shop" && v.st === "Live", JSON.stringify(v));
    // Clear browsing data (with no tab open yet: heavy-pane-1222.test.mjs).
    await menuOpen(); await p().click('[data-desk="pv-clear"]'); await sleep(800);
    hits = []; await go(at + "/after"); const t2 = await viewOf(/\/after$/);
    const words = t2 ? await (await Tab.open(t2.webSocketDebuggerUrl)).run("return document.body.innerText;") : "";
    check("Clear browsing data: the site has no cookie any more", /cookie: none/.test(words), words);
    // A dev server started from the pane: it takes 3 s to answer; its port is taken; it dies.
    const want = await freePort(), old = await serve((_q, r) => r.end("not it"), want);
    mkdirSync(join(proj, ".coder"), { recursive: true });
    writeFileSync(join(proj, "dev.js"), "const p = process.env.PORT; setTimeout(() => require('http').createServer((q, s) => { if (q.url === '/die') process.exit(3); s.setHeader('content-type', 'text/html'); s.end('<title>Dev on ' + p + '</title>dev'); }).listen(p), 3000);\n");
    writeFileSync(join(proj, ".coder", "launch.json"), JSON.stringify({ version: "0.0.1", configurations: [{ name: "dev", runtimeExecutable: "node", runtimeArgs: ["dev.js"], port: want, autoPort: true }, { name: "broken", runtimeExecutable: "node", runtimeArgs: ["-e", "console.error('no such module: shop'); process.exit(1)"], port: want + 1 }] }));
    await menuOpen(); await p().click('[data-desk="pv-start"][data-desk-name="dev"]');
    v = await until(async () => { const x = await paneNow(); return /^Dev on/.test(x.tabs[0] || "") ? x : null; }, 25000) || await paneNow();
    const port2 = Number((/Dev on (\d+)/.exec(v.tabs[0] || "") || [])[1]);
    check("a dev server that takes 3 s, its port taken: waited for, on the next free port, and opened there", port2 > want && v.url === "http://localhost:" + port2 + "/", JSON.stringify(v));
    await fetchQuiet("http://127.0.0.1:" + port2 + "/die"); await sleep(1000); await menuOpen();
    check("it dies: the list offers Start again", await until(() => p().run("return !!document.querySelector('[data-desk=\"pv-start\"][data-desk-name=\"dev\"]');"), 6000));
    await sleep(500); await menuOpen(); // (the first start's late answer closes the menu)
    await p().click('[data-desk="pv-start"][data-desk-name="broken"]');
    v = await until(async () => { const x = await paneNow(); return /no such module: shop/.test(x.menu) ? x : null; }, 15000) || await paneNow();
    check("one that cannot start says why", /no such module: shop/.test(v.menu), JSON.stringify(v).slice(0, 400));
    if (process.platform === "win32") {
      // A .cmd script (what npm and the rest are) in a folder with a space, given words with spaces and marks.
      mkdirSync(join(proj, "my tools"), { recursive: true });
      writeFileSync(join(proj, "my tools", "say.js"), "console.error('GOT ' + process.argv.slice(2).join('|')); process.exit(1);\n");
      writeFileSync(join(proj, "my tools", "say.cmd"), '@node "%~dp0say.js" %*\r\n');
      writeFileSync(join(proj, ".coder", "launch.json"), JSON.stringify({ version: "0.0.1", configurations: [{ name: "script", runtimeExecutable: join(proj, "my tools", "say.cmd"), runtimeArgs: ["two words", "a & b", "--x=1"], port: want + 2 }] }));
      await p().click("#cdBrwMore"); if (!(await p().run("return !!document.querySelector('[data-desk=\"pv-start\"][data-desk-name=\"script\"]');"))) await p().click("#cdBrwMore");
      await until(() => p().run("return !!document.querySelector('[data-desk=\"pv-start\"][data-desk-name=\"script\"]');"), 6000);
      await p().click('[data-desk="pv-start"][data-desk-name="script"]');
      v = await until(async () => { const x = await paneNow(); return /GOT /.test(x.menu) ? x : null; }, 15000) || await paneNow();
      check("a .cmd script in a folder with a space gets each word whole", /GOT two words\|a & b\|--x=1/.test(v.menu), v.menu.slice(0, 400));
    }
    await old.close(); await go(at); await sleep(800);
    // Closing the pane while Coder works in it.
    SCRIPT.push({ mark: "PANE-USE", steps: [["navigate", { url: "http://" + at + "/slow" }], ["read_page", {}]], end: "PANE-END" });
    await type(p(), "PANE-USE"); await sleep(1500); await p().click("#cdBrwClose"); await idle(p(), 40000);
    await until(() => p().run("return /PANE-END/.test(document.body.innerText);"), 40000);
    check("the pane closed while Coder used it: its step still reads the page, and the pane stays closed", /Slow page/.test(outsOf("PANE-USE").join(" ")) && (await p().run("return document.querySelector('#cdBrowser').hidden;")), outsOf("PANE-USE").join(" | ").slice(0, 300));
    await s.close();
  });

  await part("files", "the Files pane: every kind of file, big ones, odd text, a file that changes or goes while open", async () => {
    const F = (n, b) => writeFileSync(join(proj, "kinds", n), b);
    mkdirSync(join(proj, "kinds"), { recursive: true });
    const ODD = process.platform === "win32" ? "Ünï & 'b'.txt" : "Ünï & <b>.txt"; // (Windows has no < in a name)
    const words = "naïve café – 東京 🦊\nsecond line\n";
    F("utf8.txt", words); F("bom.txt", "\ufeff" + words); F("utf16le.txt", Buffer.from("\ufeff" + words, "utf16le")); F("utf16be.txt", Buffer.from("\ufeff" + words, "utf16le").swap16());
    F("latin1.txt", Buffer.from("caf\xe9 na\xefve\n", "latin1")); F("empty.txt", ""); F("oneline.json", JSON.stringify({ a: "x".repeat(300000) }));
    F("long.log", Array.from({ length: 6000 }, (_, i) => "line " + (i + 1)).join("\n") + "\n");
    F("wide.csv", ("y".repeat(99999) + "\n").repeat(60)); // 6 MB in 60 lines
    F("pic.png", readFileSync(join(proj, "dot.png"))); F(ODD, "odd name\n");
    F("live.txt", "before\n");
    await newChat(p(), task("SETUP-FILES", [])); await idle(p());
    await p().run("const o = document.querySelector('#cdSidePane'); if (!o || o.hidden || o.dataset.mode !== 'files') window.CoderView._state.desk && document.querySelector('[data-desk=\"files\"]').click();");
    const open = async (n) => {
      if (!(await p().run("return !!document.querySelector('[data-dk=\"file\"][data-dk-f=\"kinds/live.txt\"]');"))) await p().click('[data-dk="dir"][data-dk-f="kinds"]');
      const t0 = Date.now();
      await p().run("[...document.querySelectorAll('[data-dk=\"file\"]')].find((x) => x.dataset.dkF === " + JSON.stringify("kinds/" + n) + ").click();");
      return until(async () => { const x = await p().run("const v = document.querySelector('.cd-fv'); if (!v || !v.querySelector('.cd-fv-head b') || v.querySelector('.cd-fv-head b').innerText !== " + JSON.stringify(n) + ") return null; const ta = v.querySelector('.cd-fe-ta'), t = v.innerText; if (/Loading/.test(t)) return null; return { edit: !!ta, text: (ta ? ta.value : [...v.querySelectorAll('.cd-fv-l span')].map((x) => x.innerText).join('\\n')).slice(0, 400), head: v.querySelector('.cd-fv-head').innerText.replace(/\\s+/g, ' '), said: [...v.querySelectorAll('.cd-sp-empty, .cd-fv-cut, .cd-fe-warn')].map((x) => x.innerText).join(' ') };"); return x ? { ...x, ms: Date.now() - t0 } : null; }, 15000);
    };
    let v = await open("utf8.txt"); check("UTF-8 text: shown and editable", v && v.edit && v.text.startsWith("naïve café – 東京 🦊"), JSON.stringify(v));
    v = await open("bom.txt"); check("UTF-8 with a mark at its start", v && v.edit && /naïve café – 東京 🦊/.test(v.text), JSON.stringify(v));
    v = await open("utf16le.txt"); check("UTF-16, as Windows PowerShell's > writes: shown as text, View only", v && !v.edit && /naïve café – 東京 🦊/.test(v.text) && /View only/.test(v.head), JSON.stringify(v));
    v = await open("utf16be.txt"); check("UTF-16, the other byte order", v && !v.edit && /naïve café – 東京 🦊/.test(v.text), JSON.stringify(v));
    v = await open("latin1.txt"); check("an old Windows encoding: shown, View only", v && !v.edit && /View only/.test(v.head), JSON.stringify(v));
    v = await open("empty.txt"); check("an empty file", v && v.edit && v.text === "", JSON.stringify(v));
    // PICTURES (2026-12-22): the app's own reading and the page's own rules, in the real app.
    F("not.png", "words"); F("logo.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><script>top.__hit = 1</script><rect width="200" height="200" fill="#e8590c"/></svg>');
    for (const [k, b] of Object.entries(JSON.parse(readFileSync(new URL("./fixtures/tiny-pictures.json", import.meta.url), "utf8")))) F("tiny." + k, Buffer.from(b, "base64"));
    await newChat(p(), task("SETUP-PICS", [])); await idle(p()); await p().run("const o = document.querySelector('#cdSidePane'); if (!o || o.hidden || o.dataset.mode !== 'files') document.querySelector('[data-desk=\"files\"]').click();"); await sleep(800);
    const pic = async (n) => { await open(n); return until(() => p().run("const v = document.querySelector('.cd-fv'), i = v.querySelector('.cd-fv-pic img'); return i && i.complete && i.naturalWidth && /pixels/.test(v.innerText) ? { w: i.clientWidth, real: i.naturalWidth, info: v.querySelector('.cd-fv-info span').textContent, name: i.parentNode.getAttribute('aria-label'), back: getComputedStyle(i).backgroundColor } : null;"), 6000); };
    for (const k of ["png", "jpeg", "gif", "webp", "avif", "bmp", "ico"]) { v = await pic("tiny." + k); check("a " + k + " picture is shown with its pixels", v && v.w === v.real && /^(12 × 7|16 × 16) pixels · \d+ bytes$/.test(v.info), JSON.stringify(v)); }
    v = await pic("logo.svg"); check("an SVG is shown as a picture, and its script doesn't run", v && v.w > 100 && /^400 × 200/.test(v.info) && !(await p().run("return !!window.__hit;")), JSON.stringify(v));
    await both("files-picture");
    await p().click('[data-dk="pic-text"]'); check("its text is one press away", await until(() => p().run("const t = document.querySelector('.cd-fe-ta'); return !!t && /viewBox/.test(t.value);"), 4000));
    v = await open("not.png"); check("a file that only has a picture's name: said", v && /isn’t a picture/.test(v.said), JSON.stringify(v));
    v = await pic("tiny.bmp"); F("tiny.bmp", Buffer.from(JSON.parse(readFileSync(new URL("./fixtures/tiny-pictures.json", import.meta.url), "utf8")).png, "base64")); await p().run("window.dispatchEvent(new Event('focus'));");
    check("a picture changed on disk: the new one, and that it is a PNG now", await until(() => p().run("return /A PNG picture, though its name ends in .bmp/.test(document.querySelector('.cd-fv').innerText);"), 5000));
    v = await open(ODD); check("a name with other letters and marks", v && /odd name/.test(v.text), JSON.stringify(v));
    v = await open("oneline.json"); check("300,000 letters on one line", v && v.text.length > 100 && v.ms < 6000, v && v.ms + " ms");
    v = await open("long.log"); check("6,000 lines: the first 5,000 and said so", v && /Showing the first 5,?000 of 6,?000 lines/.test(v.said), JSON.stringify(v && { ...v, text: "" }));
    v = await open("wide.csv"); check("6 MB in 60 lines: what is said is true", v && !/first 5000 of/.test(v.said) && /first 4 MB/.test(v.said), JSON.stringify(v && { ...v, text: "" }));
    await both("files-cut");
    v = await open("live.txt"); writeFileSync(join(proj, "kinds", "live.txt"), "after\n");
    await p().run("window.dispatchEvent(new Event('focus'));");
    check("changed by another program: back in the window, the new text is there", await until(() => p().run("const e = document.querySelector('.cd-fe-ta'); return !!e && e.value.startsWith('after');"), 5000), v && v.text);
    await p().click(".cd-fe-ta"); await p().send("Input.insertText", { text: "mine " }); writeFileSync(join(proj, "kinds", "live.txt"), "theirs\n"); await p().run("window.dispatchEvent(new Event('focus'));"); await sleep(1500);
    const x = await p().run("const e = document.querySelector('.cd-fe-ta'), w = document.querySelector('.cd-fe-warn'); return { t: e && e.value, w: w ? w.innerText : '' };");
    check("changed while you type: your words stay, and theirs are not written over", /mine/.test(x.t || "") && /theirs/.test(readFileSync(join(proj, "kinds", "live.txt"), "utf8")), JSON.stringify(x));
    await both("files-changed");
    if (x.w) await p().click('[data-dk="fe-discard"]');
    rmSync(join(proj, "kinds", "live.txt")); await p().run("window.dispatchEvent(new Event('focus'));");
    check("deleted while open: said", await until(async () => /There is no file/.test(await box(p(), ".cd-fv")) || null, 6000), await box(p(), ".cd-fv"));
  });

  /** What this computer keeps of a chat's steps, as text (its files, written by the app's chat-store.js); "" while there are none. */
  const chatText = async (id) => { const c = T.keptChat(id); return c ? JSON.stringify(c.steps) : ""; };

  // ── HEAVY USE ── (what the app and everything it started hold: programs, memory, open files. Linux only, from /proc.)
  const PROC = existsSync("/proc/self/status");
  function held() {
    if (!PROC) return null;
    const rows = new Map();
    for (const d of readdirSync("/proc")) if (/^\d+$/.test(d)) try { const st = readFileSync("/proc/" + d + "/status", "utf8"), g = (k) => Number((new RegExp("^" + k + ":\\s*(\\d+)", "m").exec(st) || [])[1] || 0); rows.set(Number(d), { ppid: g("PPid"), kb: g("RssAnon"), cmd: readFileSync("/proc/" + d + "/cmdline", "utf8").replace(/\0/g, " ") }); } catch { /* ended */ }
    const mine = new Set([T.app().pid]); for (let more = true; more;) { more = false; for (const [id, r] of rows) if (!mine.has(id) && mine.has(r.ppid)) { mine.add(id); more = true; } }
    let mb = 0, run = 0, runMb = 0, fds = 0;
    for (const id of mine) { const r = rows.get(id); if (!r) continue; mb += r.kb / 1024; if (/coder-local\.mjs/.test(r.cmd)) { run++; runMb += r.kb / 1024; } }
    try { fds = readdirSync("/proc/" + T.app().pid + "/fd").length; } catch { /* gone */ }
    held.each = new Map([...mine].filter((id) => rows.get(id)).map((id) => { const r = rows.get(id); return [id, { mb: Math.round(r.kb / 1024), what: (/coder-local\.mjs/.test(r.cmd) ? "a chat's agent" : (/--type=[\w-]+/.exec(r.cmd) || ["the app"])[0]) }]; }));
    return { programs: mine.size, mb: Math.round(mb), runners: run, runnerMb: run ? Math.round(runMb / run) : 0, fds };
  }
  const page = () => p().run("return { heap: Math.round((performance.memory ? performance.memory.usedJSHeapSize : 0) / 1048576), nodes: document.getElementsByTagName('*').length };");
  const lag = () => p().run("let worst = 0, last = performance.now(); const end = last + 3000; while (performance.now() < end) { await new Promise((r) => setTimeout(r, 20)); const n = performance.now(); worst = Math.max(worst, n - last - 20); last = n; } return Math.round(worst);");
  const doneN = (mark, n, ms) => until(() => T.asked.filter((a) => a.users.length && a.users.at(-1).includes(mark) && a.outs.length >= 4).length >= n, ms);

  await part("many", "5, 10 and 20 chats working at once", async () => {
    allowAll();
    log("  before: " + JSON.stringify(held()));
    for (const n of (process.env.TOOLSAPP_MANY || "5,10,20").split(",").map(Number)) {
      const mark = "MANY-" + n + "-";
      SCRIPT.push({ mark, steps: Array.from({ length: 4 }, (_, i) => ["bash", (all) => ({ command: (i ? "sleep 3; echo " : "while [ ! -f go-" + n + " ]; do sleep 0.3; done; echo ") + (/MANY-\d+-(\d+)-END/g.exec(all) || [])[1] + " step " + i, description: "Work" })]), end: "ALL-DONE" });
      const ids = [], t0 = Date.now();
      for (let i = 0; i < n; i++) { ids.push(await newChat(p(), mark + i + "-END work")); }
      const busy = await p().run("return window.CoderView.split.held().length;");
      const l = await lag(), h = held(), pg = await page();
      // (Each chat's first step waits for this file, so all of them work at the same time.)
      await until(() => T.asked.filter((a) => a.users.some((u) => u.startsWith(mark))).length >= n, 20000); writeFileSync(join(proj, "go-" + n), "");
      await p().shot("many-" + n);
      const all = await until(async () => { const r = await Promise.all(ids.map((id) => chatText(id))); return r.every((x) => /ALL-DONE/.test(x)) ? r : null; }, 180000, 1000);
      check(n + " chats at once: every one finishes", !!all, Math.round((Date.now() - t0) / 1000) + " s, at the busiest " + JSON.stringify(h) + " page " + JSON.stringify(pg) + " worst wait of the page " + l + " ms, turns the page follows " + busy);
      if (all) check(n + " chats at once: each has its own four results, none another's", all.every((t, i) => [0, 1, 2, 3].every((k) => t.includes(i + " step " + k)) && !ids.some((_, j) => j !== i && new RegExp("\\b" + j + " step 0").test(t))));
      check(n + " chats at once: not a word of them on Coder's server", !T.onServer(mark).length, T.onServer(mark).join(" "));
      check(n + " chats at once: the page never stops answering for a second", l < 1000, l + " ms");
      log("  after: " + JSON.stringify(held()) + " " + JSON.stringify(await page()));
    }
  });
  const metaKey = (id) => [...T.store.keys()].find((k) => k.endsWith("/" + id + "/meta.json"));
  const put = (k, v) => T.store.set(k, { v: new TextEncoder().encode(JSON.stringify(v)), e: "seed" + Math.random(), at: new Date() });
  const openChat = async (id) => { const t0 = Date.now(); await p().run("window.CoderView.split.open(" + JSON.stringify(id) + ");"); const ok = await until(() => st(p(), "return !!S.project && S.project.id === " + JSON.stringify(id) + " && (S.events || []).length > 0;"), 30000, 50); return ok ? Date.now() - t0 : null; };
  const said = (re, ms = 30000) => until(() => p().run("return " + re + ".test(document.body.innerText);"), ms);

  await part("long", "a chat of 4,000 steps: opened, typed in, scrolled, gone on with; then many turns, with what is held counted", async () => {
    allowAll();
    const id = await newChat(p(), task("SETUP-LONG", [])); await idle(p()); await sleep(1500);
    const evs = [];
    for (let i = 0; evs.length < 4000; i++) evs.push({ at: 1e12 + i * 10, type: "user", text: "Question " + i }, { at: 1e12 + i * 10 + 1, type: "bash", id: "b" + i, tool: "bash", command: "echo " + i }, { at: 1e12 + i * 10 + 2, type: "result", id: "b" + i, output: "out " + i + "\n".repeat(3), code: 0 }, { at: 1e12 + i * 10 + 4, type: "done", text: "Answer " + i + " with **bold** and `code`.\n\n- one\n- two" });
    // (Written by the app's own store, as a long chat's saves would leave it: the most steps it keeps, and just under the 6,000 parts of conversation.)
    const talk = evs.filter((e) => e.type === "user" || e.type === "done").map((e) => ({ role: e.type === "user" ? "user" : "assistant", content: e.text })), early = Array.from({ length: 3998 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "Early " + i }));
    const put0 = await p().run("const r = await window.gofartherDesktop.local.chats(" + JSON.stringify({ op: "save", id, body: { replace: true, events: evs, messages: [...early, ...talk] } }) + "); return r.ok ? '' : r.error;"), had = T.keptChat(id);
    check("the store takes 4,000 steps and 5,998 parts of conversation whole", put0 === "" && had.steps.length === 4000 && had.steps[0].text === "Question 0" && had.messages.length === 5998, put0 + " " + had.steps.length + " " + had.messages.length);
    await p().run("location.reload();").catch(() => {}); await sleep(3000);
    await until(() => p().run("return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));"), 60000);
    if (!(await st(p(), "return !!S.project && S.project.id === " + JSON.stringify(id) + ";"))) await openChat(id);
    const n = await until(() => st(p(), "return (S.events || []).length > 3900 ? S.events.length : 0;"), 30000);
    check("a chat of 4,000 steps opens", n > 3900 && (await said(/Answer 999 with bold/)), n + " " + JSON.stringify(await page()));
    const other = await st(p(), "return (S.projects.find((x) => x.id !== " + JSON.stringify(id) + " && x.where === 'local') || {}).id || '';"), away = other ? await openChat(other) : null, back = away === null ? null : await openChat(id);
    if (other) check("opened from another chat: there within 5 seconds", back !== null && back < 5000 && (await said(/Answer 999 with bold/)), back + " ms");
    const slow = await p().run("const i = document.querySelector('#cdIn'); i.focus(); let worst = 0; for (let k = 0; k < 20; k++) { const t = performance.now(); document.execCommand('insertText', false, 'a'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); worst = Math.max(worst, performance.now() - t); } i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return Math.round(worst);");
    check("typing in it: a letter shows within a third of a second", slow < 350, slow + " ms the slowest");
    SCRIPT.push({ mark: "LONG-GO", steps: [["bash", { command: "echo going on", description: "Go" }]], end: "LONG-END" });
    await type(p(), "LONG-GO"); check("it goes on", await said(/LONG-END/, 60000)); await idle(p()); await sleep(3000);
    const now = T.keptChat(id), kept = now.steps;
    check("past 6,000 parts of conversation: the last ones are kept, from a message of yours on", now.messages.length > 5900 && now.messages.length <= 6000 && now.messages[0].role === "user" && now.messages[0].content !== "Early 0" && /LONG-END/.test(JSON.stringify(now.messages.at(-1))), now.messages.length + " " + JSON.stringify(now.messages[0]).slice(0, 100));
    check("past 4,000 steps: the last ones are kept, with a word at the top that the first are gone", kept.length === 4000 && kept.at(-1).type === "done" && kept[0].trimmed === true, kept.length + " " + JSON.stringify(kept[0]).slice(0, 160));
    await p().shot("long");
    // Many short turns in one new chat: what is held must level off.
    const id2 = await newChat(p(), task("SETUP-SOAK", [])); await idle(p());
    SCRIPT.push({ mark: "SOAK-", steps: [["bash", { command: "echo soak; for i in 1 2 3 4 5 6 7 8 9; do echo line $i; done", description: "Soak" }], ["write", (all) => ({ path: "soak.txt", content: "soak " + all.length + "\n" })]], end: "SOAKED" });
    const turns = Number(process.env.TOOLSAPP_TURNS) || 60, quarter = Math.ceil(turns / 4), half = quarter * 2, marks = [], each = [];
    await setModeAuto();
    const soak = async (i) => { await type(p(), "SOAK-" + i); await until(() => st(p(), "return !S.running && (S.events || []).filter((e) => e.type === 'done').length > " + i + ";"), 30000, 100); };
    // (EVERY PROGRAM TIDIES UP FIRST, as the page did already, 2026-12-24: what one has let go of but not tidied up yet comes and goes, by up to
    // 90 MB in one agent, so two readings differed by chance. What is never let go of can't be tidied up, and still counts.)
    const tidyOne = async (pid) => {
      if (await realFetch("http://127.0.0.1:9229/json/list").then(() => true, () => false)) return "the port is taken";
      process.kill(pid, "SIGUSR1");
      const at = await until(() => realFetch("http://127.0.0.1:9229/json/list").then((r) => r.json()).then((l) => l[0].webSocketDebuggerUrl).catch(() => null), 5000, 50); if (!at) return "no answer";
      const t = await Tab.open(at);
      for (let k = 0; k < 2; k++) await t.send("HeapProfiler.collectGarbage");
      await t.send("Runtime.evaluate", { expression: "setTimeout(() => process.getBuiltinModule('inspector').close(), 50), 1" });
      try { t.ws.close(); } catch { /* closed */ }
      return (await until(() => realFetch("http://127.0.0.1:9229/json/list").then(() => false, () => true), 5000, 50)) ? "" : "stayed open";
    };
    const mark = async (i) => {
      await p().send("HeapProfiler.collectGarbage").catch(() => {});
      const not = []; if (PROC) { held(); for (const [id, x] of held.each) if (!/^--/.test(x.what)) { const why = await tidyOne(id).catch((e) => String(e.message || e)); if (why) not.push(x.what + ": " + why); } await sleep(1000); }
      marks.push({ turn: i, ...held(), ...(await page()), ...(not.length ? { not } : {}) }); each.push(held.each); log("  " + JSON.stringify(marks.at(-1)));
    };
    for (let i = 1; i <= turns; i++) {
      const t1 = Date.now(); await soak(i);
      if (i < 4) { log("  turn " + i + ": " + (Date.now() - t1) + " ms"); await p().shot("soak-" + i); }
      if (i % quarter === 0) await mark(i);
    }
    check(turns + " turns in a row are all done and kept", (JSON.parse(await until(async () => { const t = await chatText(id2); return (t.match(/"type":"done"/g) || []).length > turns ? t : null; }, 15000) || "[]")).filter((e) => e.type === "done").length === turns + 1, ((k) => k && k.length + " steps, " + k.filter((e) => e.type === "done").length + " ends" + (k[0].trimmed ? ", the first ones gone" : ""))((T.keptChat(id2) || {}).steps));
    const a = marks.find((x) => x.turn === half), z = marks.at(-1);
    if (a.programs) check("programs and open files stay level from the half to the end", z.programs <= a.programs + 1 && z.fds <= a.fds + 6, JSON.stringify([a, z]));
    if (a.programs) { const was = each[marks.indexOf(a)], grew = [...each.at(-1)].map(([id, x]) => [x.what, x.mb - ((was.get(id) || {}).mb || 0), each.map((e) => (e.get(id) || {}).mb).join(" ")]).sort((x, y) => y[1] - x[1]);
      check("memory stays level (under 60 MB more)", z.mb - a.mb < 60, a.mb + " -> " + z.mb + " MB, most in " + grew.slice(0, 3).map((x) => x[0] + " +" + x[1] + " (" + x[2] + ")").join(", ") + "; page " + a.heap + " -> " + z.heap + " MB"); }
  });
  async function setModeAuto() { await T.setMode(p(), "auto").catch(() => {}); }

  await part("list", "600 chats in the list", async () => {
    const id = await newChat(p(), task("SETUP-LIST", [])); await idle(p()); await sleep(1500);
    const k = metaKey(id), m = JSON.parse(new TextDecoder().decode(T.store.get(k).v)), own = T.keptChat(id), nid = (i) => "local-" + i.toString(36).padStart(8, "0");
    for (let i = 0; i < 600; i++) {
      const at = Date.now() - (i + 1) * 3600e3, f = join(own.dir, nid(i));
      put(k.replace(id, nid(i)), { ...m, id: nid(i), at }); // (the server's small record: no name)
      for (const w of [".steps.jsonl", ".messages.jsonl"]) copyFileSync(join(own.dir, id + w), f + w);
      writeFileSync(f + ".chat.json", JSON.stringify({ ...own.record, project: { ...own.record.project, id: nid(i), title: "Old chat " + i, at } }) + "\n");
    }
    const t0 = Date.now(); await p().run("location.reload();").catch(() => {}); await sleep(1000);
    const shown = await until(() => p().run("return /Old chat 0/.test(document.body.innerText);"), 30000), t1 = Date.now() - t0, count = await st(p(), "return (S.projects || []).length;");
    check("601 chats: the list comes, and knows them all", shown && count >= 601, count + " in " + t1 + " ms, " + JSON.stringify(await page()));
    const l = await lag(); check("the page answers all the while", l < 500, l + " ms");
    await p().shot("list-600");
    const search = await p().run("return [...document.querySelectorAll('input')].filter((x) => x.getClientRects().length).map((x) => x.id + ':' + x.placeholder).join(', ') + ' | ' + [...document.querySelectorAll('.cd-side button')].filter((x) => /all|more|search/i.test(x.innerText + x.getAttribute('aria-label'))).map((x) => (x.id || x.className) + ':' + (x.innerText || x.getAttribute('aria-label'))).join(', ');"); log("  " + search);
  });

  await part("network", "a slow network and one that comes and goes, in the middle of a turn", async () => {
    allowAll(); const ids = {}; let mid = "";
    for (const [name, steps, act] of [
      ["GONE", 5, async (id) => { await sleep(2500); T.NET.down = true; await sleep(8000); mid = await chatText(id); T.NET.down = false; }],
      ["FLAP", 6, async () => { for (let i = 0; i < 8; i++) { T.NET.down = !T.NET.down; await sleep(1300); } T.NET.down = false; }],
      ["SLOW", 3, async () => { T.NET.slow = 1500; await sleep(12000); T.NET.slow = 0; }]]) {
      const mark = "NET-" + name; SCRIPT.push({ mark, steps: Array.from({ length: steps }, (_, i) => ["bash", { command: "sleep 1; echo " + name + "-step-" + i, description: "Step" }]), end: name + "-ALLDONE" });
      const id = ids[name] = await newChat(p(), mark + " go"); await act(id);
      const ok = await said(new RegExp(name + "-ALLDONE"), 120000), err = ok ? "" : (await p().run("return document.body.innerText.slice(-600);"));
      check("network " + name.toLowerCase() + ": the turn ends well", ok, err);
      if (name === "GONE") check("network gone: what was done so far is on this computer while it is gone", /NET-GONE go/.test(mid) && /GONE-step-0/.test(mid), mid.slice(0, 200));
      const kept = await until(async () => { const t = await chatText(id); return t.includes(name + "-ALLDONE") ? JSON.parse(t) : null; }, 40000) || [];
      const outs = kept.filter((e) => e.type === "result").map((e) => String(e.output || "").trim());
      check("network " + name.toLowerCase() + ": every step is kept, each once, your message once", outs.filter((x) => x.includes(name + "-step-")).length === steps && kept.filter((e) => e.type === "user").length === 1 && kept.filter((e) => e.type === "done").length === 1, outs.join(" ").replace(/\s+/g, " ") + " | " + kept.map((e) => e.type).join(","));
      await p().shot("network-" + name.toLowerCase());
    }
    // (No server at all: the chats are this computer's, so another one opens whole.)
    T.NET.down = true;
    try { const ms = await openChat(ids.GONE); check("no network: another chat opens with its history", ms !== null && await said(/GONE-ALLDONE/, 10000) && await said(/NET-GONE go/, 1000), ms + " ms"); await p().shot("network-none"); } finally { T.NET.down = false; }
  });

  await part("kills", "the agent, then the app, ended in the middle of a turn", async () => {
    allowAll(); if (!PROC) return log("  (Linux only: it looks for the agent's program in /proc)");
    const runners = () => { const out = []; for (const d of readdirSync("/proc")) if (/^\d+$/.test(d)) try { if (/coder-local\.mjs/.test(readFileSync("/proc/" + d + "/cmdline", "utf8")) && readFileSync("/proc/" + d + "/environ", "utf8").includes("HOME=" + T.home + "\0")) out.push(Number(d)); } catch { /* ended */ } return out; };
    const was = new Set(runners());
    SCRIPT.push({ mark: "KILL-A", steps: [["bash", { command: "echo KILLA-ONE", description: "One" }], ["bash", { command: "sleep 20; echo KILLA-TWO", description: "Two" }]], end: "KILLA-END" }, { mark: "AFTER-A", steps: [["bash", { command: "echo AFTERA-ONE", description: "One" }]], end: "AFTERA-END" });
    const id = await newChat(p(), "KILL-A go"); await until(async () => (await chatText(id)).includes("KILLA-ONE"), 20000); await sleep(1500);
    const mine = runners().filter((x) => !was.has(x)); for (const x of mine) process.kill(x, "SIGKILL");
    check("the agent's program killed: the chat says it stopped", mine.length >= 1 && await until(() => st(p(), "return !S.running && (S.events || []).some((e) => e.type === 'error');"), 20000), mine.join() + " " + (await st(p(), "return (S.events || []).filter((e) => e.type === 'error').map((e) => e.text).join(' | ');")));
    await p().shot("kill-agent"); await type(p(), "AFTER-A go"); check("the next message works, and what was done before is still in the chat", await said(/AFTERA-END/, 40000) && await said(/KILL-A go/, 100));
    const all = T.asked.at(-1); check("Coder still knows the first message", !!T.asked.findLast((a) => a.users.some((u) => u.includes("AFTER-A")) && a.users.some((u) => u.includes("KILL-A"))), all && all.users.map((u) => u.slice(-60)).join(" | "));
    SCRIPT.push({ mark: "KILL-B", steps: [["bash", { command: "echo KILLB-ONE", description: "One" }], ["bash", { command: "sleep 25; echo KILLB-TWO > killb.txt", description: "Two" }]], end: "KILLB-END" }, { mark: "AFTER-B", steps: [["bash", { command: "echo AFTERB-ONE", description: "One" }]], end: "AFTERB-END" });
    const id2 = await newChat(p(), "KILL-B go"); await until(async () => (await chatText(id2)).includes("KILLB-ONE"), 20000); await sleep(2500);
    const a = T.app(); process.kill(a.pid, "SIGKILL"); await until(() => a.ended, 10000); await sleep(4000);
    const left = runners(); check("the app killed: no agent of its own is left running", left.length === 0, left.join());
    check("nor the command it ran", !spawnSync("pgrep", ["-f", "sleep 25; echo KILLB"], { encoding: "utf8" }).stdout.trim());
    T.setP((await T.openApp()).p); if (!(await st(p(), "return !!S.project && S.project.id === " + JSON.stringify(id2) + ";"))) await openChat(id2);
    const txt = await until(async () => { const t = await p().run("return document.body.innerText;"); return /KILL-B go/.test(t) ? t : null; }, 20000) || "";
    await sleep(3000); const evs = await st(p(), "return (S.events || []).map((e) => e.type + ':' + String(e.text || e.output || '').slice(0, 80));");
    check("opened again: the message and the finished step are there, and the turn is said to be cut off", /KILL-B go/.test(txt) && evs.some((e) => /KILLB-ONE/.test(e)) && !(await st(p(), "return !!S.running;")) && evs.some((e) => /^(note|error|stopped)/.test(e)), evs.join(" / "));
    await p().shot("kill-app"); await type(p(), "AFTER-B go"); check("and it goes on", await said(/AFTERB-END/, 40000));
    const b = T.asked.findLast((a) => a.users.some((u) => u.includes("AFTER-B"))); check("Coder still knows that chat's first message too, and what it had done", !!b && b.users.some((u) => u.includes("KILL-B")) && /echo KILLB-ONE \(finished\)/.test(JSON.stringify(b.all)), b && b.users.map((u) => u.slice(-60)).join(" | ") + " // " + b.outs.join(" | ").slice(0, 200));
  });

  await part("disk", "a full disk: the folder's, then the app's own", async () => {
    if (!PROC || process.getuid() !== 0) return log("  (needs a small disk of its own: Linux, as root)");
    allowAll(); const full = join(proj, "full"); mkdirSync(full, { recursive: true });
    if (spawnSync("mount", ["-t", "tmpfs", "-o", "size=256k", "tmpfs", full]).status !== 0) return log("  (no small disk could be made here)");
    try {
      writeFileSync(join(full, "old.txt"), "old words\n"); writeFileSync(join(full, "fill"), Buffer.alloc(200 * 1024));
      SCRIPT.push({ mark: "DISK-", steps: [["write", { path: "full/big.txt", content: "z".repeat(150000) }], ["read", { path: "full/old.txt" }], ["edit", { path: "full/old.txt", old_string: "old words", new_string: "n".repeat(150000) }], ["bash", { command: "echo still here", description: "Echo" }]], end: "DISK-END" });
      await newChat(p(), "DISK-1 go"); await setModeAuto(); await answerIfAsked(); check("the turn ends", await said(/DISK-END/, 60000));
      const o = outsOf("DISK-1"); check("a write that doesn't fit: Coder is told the disk is full, no half file is left", /full|space|ENOSPC/i.test(o[0] || "") && !existsSync(join(full, "big.txt")), (o[0] || "").slice(0, 200));
      check("an edit that doesn't fit: the old file is whole", readFileSync(join(full, "old.txt"), "utf8") === "old words\n" && /full|space|ENOSPC/i.test(o[2] || ""), (o[2] || "").slice(0, 200));
    } finally { spawnSync("umount", ["-l", full]); }
    const dot = join(T.home, ".coder");
    if (spawnSync("mount", ["-t", "tmpfs", "-o", "size=64k", "tmpfs", dot]).status !== 0) return;
    try {
      writeFileSync(join(dot, "fill"), Buffer.alloc(60 * 1024)); try { writeFileSync(join(dot, "fill2"), Buffer.alloc(8 * 1024)); } catch { /* full */ }
      SCRIPT.push({ mark: "DISKHOME-", steps: [["bash", { command: "echo home is full", description: "Echo" }], ["write", { path: "ok.txt", content: "ok\n" }]], end: "DISKHOME-END" });
      const id = await newChat(p(), "DISKHOME-1 go"); await answerIfAsked(); check("Coder's own folder full: a chat still works", await said(/DISKHOME-END/, 60000), (await chatText(id)).slice(-300));
      await p().shot("disk-home");
    } finally { spawnSync("umount", ["-l", dot]); }
  });
  async function answerIfAsked() { await T.answerCards(p(), "yes", 40000); }
}
