// THE TERMINAL, THE CHANGES VIEW AND TWO ACCOUNTS IN THE REAL DESKTOP APP (2026-12-22; docs/features/settings-accounts-updates.md):
// parts "terminal", "changes" and "two" of gap-app-live.mjs. Real shells and real git on each system; no AI call.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, renameSync, readdirSync } from "node:fs";
import { join } from "node:path";
const T = "const T = window.CoderView._state.desk.term; ";
/** The text on a tab's screen (its whole scroll), one string. */
const screen = (p, i = 0) => p.run(T + "const b = T.tabs[" + i + "].xt.buffer.active; return Array.from({ length: b.length }, (_, k) => b.getLine(k)).map((l, k) => (k && !l.isWrapped ? '\\n' : '') + l.translateToString(true)).join('');");
const typeIn = (p, text, i = 0) => p.run(T + "T.tabs[" + i + "].xt.input(" + JSON.stringify(text) + ", true);");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

export async function terminal({ p, proj, home, WIN, OUT, check, log, sleep, until, st, newChat, idle, targets, tabOf }) {
  await newChat(p, "Say hello"); await idle(p);
  await p.click("#cdTermBtn");
  const up = await until(async () => /\S/.test(await screen(p)), 60000);
  check("the terminal opens with a shell in the folder", up);
  // The shell says who and where it is; `$$`/$PID is its process.
  const ask = WIN ? "echo \"AT:$(Get-Location) PID:$PID V:$($PSVersionTable.PSVersion.Major).\"\r" : "echo \"AT:$(pwd) PID:$$ V:$0.\"\r";
  const who = async (i) => { await typeIn(p, ask, i); const s = await until(async () => { const m = /AT:(\S.*?) PID:(\d+) V:([^."\n]*)/.exec(await screen(p, i)); return m; }, 60000); return s ? { at: s[1], pid: Number(s[2]), v: s[3] } : null; };
  const one = await who(0);
  check("it is the system's own shell, in the chat's folder", one && one.at.toLowerCase().replace(/^\/private/, "") === proj.toLowerCase().replace(/^\/private/, ""), JSON.stringify(one));
  // Long output: 20,000 lines, the end on the screen, the page still answers.
  await typeIn(p, WIN ? "1..20000 | % { \"line $_\" }; echo (\"LONG\" + \"DONE\")\r" : "seq -f 'line %.0f' 20000; echo LONG''DONE\r");
  check("20,000 lines come through to the last", await until(async () => { const s = await screen(p); return /line 20000/.test(s) && /LONGDONE/.test(s); }, 180000));
  // Unicode and colours.
  await typeIn(p, WIN ? "[Console]::OutputEncoding = [Text.Encoding]::UTF8; echo (\"caf\" + [char]0xe9 + \" \" + [char]0x4f60)\r" : "printf 'caf\\303\\251 \\344\\275\\240\\n'\r");
  check("accents and Chinese characters", await until(async () => /café 你/.test(await screen(p)), 30000));
  // A long paste, whole: into a file, counted.
  const n = WIN ? 60000 : 300000, f = join(home, "pasted.txt");
  if (WIN) { const rows = Array.from({ length: n / 100 }, () => "$s += '" + "x".repeat(91) + "'").join("\r"); await typeIn(p, "$s = ''\r" + rows + "\r[IO.File]::WriteAllText('" + f + "', \"$($s.Length)\")\r"); }
  else await typeIn(p, "stty -echo; cat > '" + f + "'\r"), await sleep(800), await typeIn(p, ("x".repeat(99) + "\r").repeat(n / 100)), await sleep(500), await typeIn(p, "\u0004"), await sleep(300), await typeIn(p, "stty echo\r");
  const want = WIN ? n / 100 * 91 : n; let got = 0;
  await until(() => { got = existsSync(f) ? (WIN ? Number(readFileSync(f, "utf8")) : readFileSync(f).length) : 0; return got === want; }, 180000);
  check("a long paste arrives whole", got === want, got + " of " + want);
  // Resizing: the window made narrow, the shell knows its new width.
  const cols = () => p.run(T + "return T.tabs[0].xt.cols;"), before = await cols();
  const wide = WIN ? "echo \"W:$($Host.UI.RawUI.WindowSize.Width).\"\r" : "echo \"W:$(tput cols).\"\r";
  // (Wider instead where the screen is small, so the window is about 1000 already: some of GitHub's Windows machines.)
  const w0 = await p.run("return innerWidth;"), w1 = w0 > 1150 ? 1000 : 1500;
  await p.send("Emulation.setDeviceMetricsOverride", { width: w1, height: 700, deviceScaleFactor: 1, mobile: false });
  let now = before; await until(async () => (now = await cols()) !== before, 10000);
  // (A pane at its widest already keeps its width: made wider with its own button then.)
  if (now === before) { await p.click("#cdTermBig"); await until(async () => (now = await cols()) !== before, 10000); } await typeIn(p, wide);
  check("the shell follows a new size", now !== before && await until(async () => (await screen(p)).includes("W:" + now + "."), 30000), before + " → " + now + " (window " + w0 + " → " + w1 + ", now " + await p.run("const t = document.getElementById('cdTerm'), a = document.getElementById('gfApp'); return [innerWidth, a && Math.round(a.getBoundingClientRect().width), t && Math.round(t.getBoundingClientRect().width), t && t.className].join(' ');") + ")");
  await p.shot("terminal");
  await p.send("Emulation.clearDeviceMetricsOverride"); await sleep(800);
  // Ctrl+C stops a running command, not the shell.
  await typeIn(p, WIN ? "Start-Sleep 600\r" : "sleep 600\r"); await sleep(1500); await typeIn(p, "\u0003"); await sleep(500);
  await typeIn(p, WIN ? "echo (\"AFTER\" + \"C\")\r" : "echo AFTER''C\r");
  check("Ctrl+C stops the command and the shell goes on", await until(async () => /AFTERC/.test(await screen(p)), 30000));
  // Eight tabs, each its own shell; the middle one closed in the middle of a command: its shell is gone, the others stay.
  for (let i = 1; i < 8; i++) { await p.click("#cdTermAdd"); await sleep(400); }
  const all = []; for (let i = 0; i < 8; i++) { const m = i ? await who(i) : one; all.push(m && m.pid); }
  check("eight tabs, eight shells", new Set(all.filter(Boolean)).size === 8, all.join(" "));
  await typeIn(p, WIN ? "Start-Sleep 600\r" : "sleep 600\r", 4); await sleep(800);
  await p.run(T + "document.querySelector('[data-ttx=\"' + T.tabs[4].id + '\"]').click();");
  check("a tab closed midway takes its shell with it", all[4] && await until(() => !alive(all[4]), 20000), String(all[4]));
  check("the other shells go on", all.filter((x, i) => i !== 4 && alive(x)).length === 7);
  // `exit`: the tab says so.
  await typeIn(p, "exit\r", 6);
  check("a shell that ends says so in its tab", await until(async () => /shell ended/i.test(await screen(p, 6)), 30000));
  // Popped out into its own window, typed in there, docked back with its text.
  await p.run(T + "document.querySelector('[data-tt=\"' + T.tabs[0].id + '\"]').click(); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#cdTermPop').click();");
  const w = await tabOf((x) => /term\.html/.test(x.url), 30000); await sleep(1500);
  await w.click("#t"); await w.send("Input.insertText", { text: "echo POPPED" }); await w.key("Enter", "Enter", 13); await sleep(1500); await w.shot("terminal-popped");
  await w.run("setTimeout(() => window.close(), 50);").catch(() => null);
  check("popped out, typed in, docked back with its text", await until(async () => /POPPED/.test(await screen(p)) && !(await targets()).some((x) => /term\.html/.test(x.url)), 30000));
  // The page read again: no shell is left behind running unseen.
  const left = all.filter((x, i) => i !== 4 && i !== 6);
  await p.run("setTimeout(() => location.reload(), 50);"); 
  check("the page read again: its shells are stopped, none is left running unseen", await until(() => left.every((x) => !alive(x)), 30000), left.filter(alive).join(" ") || "none left");
  await until(() => p.run("return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));"), 60000);
}

export async function changes({ p, proj, home, WIN, check, sleep, until, st, newChat, idle }) {
  const git = (...a) => { const r = spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "core.autocrlf=false", ...a], { cwd: proj, encoding: "utf8" }); if (r.status) throw new Error("git " + a.join(" ") + ": " + r.stderr); };
  const W = (n, t) => { mkdirSync(join(proj, n, ".."), { recursive: true }); writeFileSync(join(proj, n), t); };
  git("init", "-q", "-b", "main");
  W("src/old name.js", "a\nb\nc\nd\ne\nf\n"); W("gone.txt", "bye\n"); W("crlf.txt", "one\r\ntwo\r\n"); W("pic.bin", Buffer.from([0, 1, 2, 255])); W("huge.txt", "x\n".repeat(60000)); W("end.txt", "a"); W("[odd] $name.txt", "1\n");
  git("add", "-A"); git("commit", "-qm", "first");
  renameSync(join(proj, "src/old name.js"), join(proj, "src/new name.js")); git("add", "-A"); rmSync(join(proj, "gone.txt")); W("crlf.txt", "one\r\n2\r\n"); W("pic.bin", Buffer.from([0, 9])); W("huge.txt", "y\n".repeat(60000)); W("end.txt", "b"); W("[odd] $name.txt", "2\n"); W("new café.txt", "hi\n"); W("empty.txt", "");
  for (let i = 0; i < 300; i++) W("many/f" + i + ".txt", "n" + i + "\n");
  const r = await st(p, "return await window.gofartherDesktop.desk.changes({ folder: " + JSON.stringify(proj) + " });");
  const by = Object.fromEntries((r.files || []).map((f) => [f.path, f]));
  check("every changed file is listed", r.files && r.files.length === 309, String(r.files && r.files.length));
  check("renamed, deleted, new, empty and not text are told apart", by["src/new name.js"] && by["src/new name.js"].from === "src/old name.js" && by["gone.txt"].status === "D" && by["new café.txt"].status === "A" && by["empty.txt"].status === "A" && by["pic.bin"].binary === true, JSON.stringify(["src/new name.js", "gone.txt", "new café.txt", "empty.txt", "pic.bin"].map((k) => by[k] && { ...by[k], patch: undefined })));
  check("a file with Windows line endings shows one line changed", by["crlf.txt"].add === 1 && by["crlf.txt"].del === 1);
  check("odd names and no last line ending", by["[odd] $name.txt"].add === 1 && by["end.txt"].add === 1);
  const w = await st(p, "const D = window.gofartherDesktop.desk, folder = " + JSON.stringify(proj) + "; const a = await D.fileRead({ folder, file: 'crlf.txt' }); const b = await D.fileWrite({ folder, file: 'crlf.txt', text: a.text.replace('2', 'two'), mtime: a.mtime, base: a.text }); return { a, b };");
  check("a file saved in Files keeps its Windows line endings", readFileSync(join(proj, "crlf.txt"), "utf8") === "one\r\ntwo\r\n", JSON.stringify(w.b));
  await newChat(p, "Say hello again"); await idle(p); await p.click("#cdChgBtn");
  check("the pane draws them all", await until(() => p.run("return document.querySelectorAll('.cd-chg-tog').length === 308;"), 30000), String(await p.run("return document.querySelectorAll('.cd-chg-tog').length;")));
  for (const n of ["new name", "gone", "pic"]) { await p.run("[...document.querySelectorAll('.cd-chg-tog')].find((b) => b.textContent.includes(" + JSON.stringify(n) + ")).click();"); await sleep(300); }
  const text = await p.run("return document.querySelector('.cd-sp').innerText;");
  check("each says what it is", /Renamed from src\/old name\.js/.test(text) && /This file was deleted/.test(text) && /isn’t text/.test(text), text.slice(0, 250));
  await p.shot("changes");
}

export async function two({ p, ud, proj, EMAIL2, EMAIL, check, sleep, until, st, newChat, idle, tabOf, targets }) {
  const isCoder = (x) => /^https:\/\/gofarther\.dev\//.test(x.url) && x.type !== "iframe" && !/\/page\//.test(x.url);
  const list = (pg) => st(pg, "const r = await fetch('/api/coder/projects', { headers: { authorization: 'Bearer ' + (await window.Auth.accessToken()), 'x-gf-proof': window.Auth.proof ? window.Auth.proof() : '' } }).catch(() => null); return (S.projects || []).map((x) => x.title || x.name);");
  await newChat(p, "Ana's private plan"); await idle(p);
  const made = await st(p, "return await window.gofartherDesktop.scheduled.create({ name: 'Ana task', prompt: 'Ana only', folder: " + JSON.stringify(proj) + ", schedule: { kind: 'manual' } });").catch((e) => ({ error: String(e) }));
  writeFileSync(join(ud, "voice-terms.json"), JSON.stringify({ ana: 1 }));
  const was = await list(p); check("the first account has its chats", was.length > 0, was.join(" | "));
  const isVoice = (x) => /voice\.html/.test(x.url), out = (pg) => pg.run("setTimeout(() => window.Auth.signOut(), 0);");
  await out(p); // (as Settings' Sign out does; the voice view then comes with the sign-in card)
  check("signed out: Coder's window goes", await until(async () => !(await targets()).some(isCoder), 20000));
  const v = await tabOf(isVoice), s = await v.run("const a = await voiceApp.account.sendCode(" + JSON.stringify(EMAIL2) + "); const b = a.ok ? await voiceApp.account.verify('123456') : null; return { a, b };");
  check("another account signs in", s.b && s.b.ok, JSON.stringify(s).slice(0, 200));
  const q = await tabOf(isCoder), ready = (pg) => until(() => pg.run("return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));"), 60000);
  await ready(q); await sleep(2500);
  check("it sees none of the first one's chats", (await list(q)).length === 0 && !/Ana/.test(await q.run("return document.body.innerText;")), (await list(q)).join(" | "));
  const tasks = await st(q, "return await window.gofartherDesktop.scheduled.list();").catch(() => null);
  check("nor its scheduled tasks", !JSON.stringify(tasks).includes("Ana"), JSON.stringify(tasks).slice(0, 200) + " (made: " + JSON.stringify(made).slice(0, 100) + ")");
  check("the first one's files are put aside, not lost", !(existsSync(join(ud, "voice-terms.json")) && readFileSync(join(ud, "voice-terms.json"), "utf8").includes("ana")) && readdirSync(join(ud, "accounts"), { recursive: true }).some((x) => String(x).endsWith("voice-terms.json")), JSON.stringify([existsSync(join(ud, "voice-terms.json")), readdirSync(join(ud, "accounts"), { recursive: true })]));
  await newChat(q, "Ben's own chat"); check("its own chat runs", await idle(q));
  await out(q); await until(async () => !(await targets()).some(isCoder), 20000);
  await (await tabOf(isVoice)).run("const a = await voiceApp.account.sendCode(" + JSON.stringify(EMAIL) + "); await voiceApp.account.verify('123456');");
  const back = await tabOf(isCoder); await ready(back); await sleep(2500);
  const has = await list(back); check("the first account back: its chats, and not the second one's", has.length === was.length && !/Ben/.test(has.join()), has.join(" | "));
  check("and its files are back", existsSync(join(ud, "scheduled-tasks.json")) && JSON.stringify(await st(back, "return await window.gofartherDesktop.scheduled.list();")).includes("Ana only"));
  return back;
}
