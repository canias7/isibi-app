// LOCAL MATE USED LIKE A PERSON (2026-12-25; mate-local-1225.test): what each run of gloopy-app-electron.js does with `GLOOPY_FLOW=p-…`,
// in the real app, at its limits. The AI's steps are by a word in the message (`GLOOPY_BYWORDS`).
"use strict";
const path = require("path"), fs = require("fs");

/** Several Mates at once, a line of messages waiting, and one deleted while it works: each message has its own answer. */
exports.many = async (c) => {
  const { out, js, until, look, make, wait, HOME } = c, ids = [c.money];
  for (const [n, s] of [["Café Zoë", "bunny"], ["Inbox & <b>bold</b>", "cat"], ["Fourth", "robot"]]) ids.push(await make(n, "Job of " + n, s));
  out.names = await c.names();
  const post = (id, t) => js("window.gfLocalGloopys.api('/projects/" + id + "/message', { method: 'POST', body: " + JSON.stringify(JSON.stringify({ text: t })) + " }).then((r) => r.status)");
  // All four at the same moment, while each works.
  out.posted = await Promise.all(ids.map((id, i) => post(id, "together-" + (i + 1))));
  const chat = (id) => js("window.gfLocalGloopys.api('/projects/" + id + "').then((r) => ({ at: r.data.project.status, q: (r.data.queue || []).length, talk: (r.data.events || []).filter((e) => (e.type === 'user' || e.type === 'text' || e.type === 'done') && e.text && !e.hello).map((e) => (e.type === 'user' ? 'me: ' : 'it: ') + e.text) }))");
  const rest = (id, w) => until(async () => { const x = await chat(id); return x.at === "idle" && !x.q && x.talk.some((t) => t.startsWith("it: ") && t.includes(w)) ? x.talk : null; }, "the answer " + w, 90000 * c.SLOW);
  out.most = await js("window.CoderView._state && (window.GloopyView._state.gloopys || []).length");
  out.together = []; for (const [i, id] of ids.entries()) out.together.push(await rest(id, "answer-together-" + (i + 1)));
  // One after another: the answer to N is N's.
  out.row = []; for (let i = 1; i <= 8; i++) { await post(ids[1], "row-" + i + "-"); const t = await rest(ids[1], "answer-row-" + i + "-"); out.row.push(t.slice(-2)); }
  // Many while it works: none lost, none twice, in order.
  await post(ids[2], "busy-start"); await wait(700); for (let i = 1; i <= 6; i++) await post(ids[2], "waiting-" + i + "-"); out.line = await rest(ids[2], "answer-waiting-6-");
  // What each shows when it is opened is its own.
  for (const [i, id] of ids.entries()) { await js("window.GloopyView.show('" + id + "'), true"); await until(() => js("window.GloopyView._state.project && window.GloopyView._state.project.id === '" + id + "' && document.querySelector('#gfGloopyApp').innerText.includes('answer-together-" + (i + 1) + "')"), "chat " + i); (out.shown = out.shown || []).push([...new Set((await look()).text.match(/answer-together-\d/g))]); }
  await c.shot("many");
  // Deleted while it works.
  await post(ids[3], "long-one"); await until(async () => (await chat(ids[3])).at === "running", "it works"); await wait(1500);
  out.gone = await js("window.gfLocalGloopys.remove('" + ids[3] + "')"); await js('window.GloopyView.heard(), true'); await wait(1500); const root = path.join(HOME, ".coder", "projects");
  out.left = fs.readdirSync(root).flatMap((d) => fs.readdirSync(path.join(root, d))).filter((f) => f.includes(ids[3])); out.names2 = await c.names(); out.wrote = fs.existsSync(path.join(HOME, "Documents", "Mate", "late.txt"));
};

/** The Permissions page and the cards: Not now, Allow, Always allow (a folder, a row), Never, and the never list. */
exports.asks = async (c) => {
  const { out, js, until, send, card, choose, idle, look, shot } = c;
  const nocard = () => js("!document.querySelector('#gfGloopyApp .gf-askc, #gfGloopyApp .gls-ok:not(.is-done)')");
  await send("ask-no"); out.c1 = await card(); await choose("no"); await idle("After no.");
  await send("ask-once"); out.c2 = await card(); await choose("yes"); await idle("After once.");
  await send("ask-again"); out.c3 = await card(); await choose("allowFolder"); await idle("After again.");
  await send("ask-same"); await idle("After same."); out.c4 = await nocard(); out.allowed = (await js("window.gofartherDesktop.local.gloopy()")).allowed.map((x) => x.label);
  // A row on Ask: its card, and Always allow on it changes the page's row.
  await c.setPerms({ t_bash: "ask" }); await send("cmd-ask"); out.c5 = await card(); await shot("card-command"); await choose("always"); await idle("After cmd."); out.row = await js("fetch('/api/coder/projects/gloopy-main/permissions').then((r) => r.json()).then((d) => d.permissions.t_bash)");
  await send("cmd-free"); await idle("After free."); out.c6 = await nocard();
  // Files outside its folder on Never: also the folder allowed before; Always allow kept from before: it asks still (2026-12-28), and the never list never.
  await c.setPerms({ t_outside: "deny" }); await send("out-never"); await idle("After never."); out.c7 = await nocard();
  await c.setPerms({ t_outside: "allow" }); await send("out-allow"); out.c8 = await card(); await choose("yes"); await idle("After allow.");
  await send("key-tries"); await idle("After keys."); out.c9 = await nocard();
  out.chat = await look();
  // The page itself, with the row and its sign.
  await js("document.querySelector('#glsPerm').click(), true"); await until(() => js("document.querySelectorAll('.gls-perm').length > 5"), "the Permissions page"); out.perms = await js("[...document.querySelectorAll('.gls-perm')].map((r) => [r.closest('li').innerText.replace(/\\s+/g, ' ').trim(), (r.querySelector('input:checked') || {}).value])"); await shot("permissions");
  
};

/** Its folder deleted, moved and full of things; odd names; big files. */
exports.files = async (c) => {
  const { out, js, send, idle, HOME, until, shot, wait } = c, dir = () => js("window.gofartherDesktop.local.gloopy().then((g) => g.folder)");
  const mate = await dir();
  await send("make-odd"); await idle("Odd made."); out.odd = fs.readdirSync(mate).filter((x) => !x.startsWith(".")).sort();
  fs.writeFileSync(path.join(mate, "huge.log"), Buffer.alloc(60 * 1024 * 1024, "line of a log\n")); await send("read-huge"); await idle("Huge read.");
  fs.mkdirSync(path.join(mate, "many")); for (let i = 0; i < 3000; i++) fs.writeFileSync(path.join(mate, "many", "f" + i + ".txt"), "x"); await send("list-many"); await idle("Many listed.");
  await js("window.dispatchEvent(new CustomEvent('gf:route', { detail: 'mate-settings' })), true"); await until(() => js("!!document.querySelector('.cd-gset-nav')"), "Settings"); await js("[...document.querySelectorAll('.cd-gset-nav button')].find((b) => b.innerText.trim() === 'Files').click(), true"); await until(() => js("/Show in folder/.test((document.querySelector('.gls-set') || {}).innerText || '')"), "Files"); out.page = (await js("document.querySelector('.gls-set').innerText")).slice(0, 400); await shot("files-many"); await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true"); await wait(400);
  // Deleted by the person.
  // (Windows keeps a folder a running program works in, whatever deletes it, and what holds it: all in it goes, the folder itself stays. 2026-12-25.)
  const held = (f) => { try { f(); return false; } catch (e) { if (process.platform !== "win32" || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e; return true; } };
  held(() => fs.rmSync(mate, { recursive: true, force: true })); out.left = fs.existsSync(mate) ? fs.readdirSync(mate).filter((x) => !x.startsWith(".")) : []; await send("after-delete"); await idle("Still here."); out.again = [fs.existsSync(path.join(mate, "back.txt")), await dir() === mate];
  // Moved away with Documents: a new one is made and the chat goes on.
  out.held = held(() => fs.renameSync(path.join(HOME, "Documents"), path.join(HOME, "Old papers"))); await send("after-move"); await idle("Moved on."); const now = await dir(); out.moved = [now !== "" && fs.existsSync(path.join(now, "moved.txt")), path.relative(HOME, now)];
};

/** The window closed: the app goes on, a job finishes, a schedule runs, and all of it is there when the window opens. Then the AI out of reach. */
exports.shut = async (c) => {
  const { out, js, send, idle, until, wait, money, look, shot, aiDown } = c, win = () => c.BaseWindow.getAllWindows().find((w) => w.isVisible());
  await send("slow-job"); await until(() => js("window.GloopyView._state.running"), "it works"); const w = win(); out.before = !!w; w.close(); await wait(2500); out.hidden = [w.isDestroyed(), w.isDestroyed() ? null : w.isVisible()];
  await until(() => js("window.GloopyView._state.events.some((e) => /Slow done/.test(e.text || ''))"), "the job done with the window closed");
  const api = (b) => js("window.gfLocalGloopys.schedules('/projects/gloopy-main/schedules', { method: 'POST', body: " + JSON.stringify(JSON.stringify(b)) + " }, async () => ({ status: 503, data: {} })).then((r) => r.data)");
  out.job = (await api({ add: { chat: money, task: "tick-task: look at my totals", every: "day", time: "08:00" } })).schedules.map((s) => s.when); out.tasks = await js("window.gofartherDesktop.scheduled.list().then((l) => (l.tasks || l).map((t) => t.name))"); await js("window.gofartherDesktop.scheduled.runNow('" + out.tasks[0] + "'), true").catch(() => {});
  await until(() => js("window.GloopyView._state.events.some((e) => /Ticked/.test(e.text || ''))"), "the schedule with the window closed"); out.stillHidden = !w.isVisible();
  require("electron").app.emit("activate"); await wait(800); if (!w.isVisible()) w.show(); out.back = await look(); await shot("after-closed");
  // Nothing to reach: said in plain words, the message kept, and the next one works.
  aiDown(true); await send("down-now"); await until(() => js("!window.GloopyView._state.running && !window.GloopyView._state.sending && !!document.querySelector('#gfGloopyApp .cd-err')"), "the error", 120000 * c.SLOW); out.down = await look(); await shot("error-ai"); aiDown(false); await send("up-now"); await idle("Up again."); out.up = await look();
};

/** Settings: where its browser here is signed in, signing it out of one, and what it remembers. */
exports.kept = async (c) => {
  const { out, js, until, press, send, idle, shot, wait } = c, { session, app } = require("electron"), S = require("../../gloopy-signins.js");
  await send("remember-tea"); out.card = await c.card(); await c.choose("yes"); await idle("Noted.");
  // (Its browser's profile, as the app names it: the one the list on this computer is kept for.)
  const part = "persist:gloopy-" + require("../../account-data.js").nameOf(c.USER.id);
  const ses = session.fromPartition(part), list = S.makeSignins({ file: path.join(app.getPath("userData"), "gloopy-signins.json"), session: () => ses });
  for (const h of ["shop.example", "mail.example"]) { await ses.cookies.set({ url: "https://" + h + "/", name: "sid", value: "x", expirationDate: Date.now() / 1000 + 9999 }); list.note(part, h, h === "shop.example" ? "saved" : "form"); }
  const page = async (name) => { await js("[...document.querySelectorAll('.cd-gset-nav button')].find((b) => b.innerText.trim() === '" + name + "').click(), true"); await wait(600); return js("document.querySelector('.cd-gset-body').innerText"); };
  await js("window.dispatchEvent(new CustomEvent('gf:route', { detail: 'mate-settings' })), true"); await until(() => js("!!document.querySelector('.cd-gset-nav')"), "Settings");
  out.tabs = await js("[...document.querySelectorAll('.cd-gset-nav button')].map((b) => b.innerText.trim())");
  out.browser = await page("This computer"); await js("(() => { document.querySelector('[data-here-out]').scrollIntoView({ block: 'center' }); return true; })()"); await wait(300); await shot("browser-signed-in");
  await press('[data-here-out="shop.example"]'); await until(() => js("!document.querySelector('[data-here-out=\"shop.example\"]') && /Signed Mate out/.test(document.body.innerText)"), "signed out");
  out.jar = (await ses.cookies.get({})).map((x) => x.domain); out.after = await js("[...document.querySelectorAll('[data-here-out]')].map((b) => b.dataset.hereOut)");
  await page("Memory"); await until(() => js("document.querySelectorAll('.gls-set textarea').length === 2"), "its memory"); out.memory = await js("[...document.querySelectorAll('.gls-set textarea')].map((t) => [t.closest('form').querySelector('label').innerText, t.value])"); await shot("memory-page");
  await js("(() => { const t = document.querySelectorAll('.gls-set textarea')[1]; t.value = '- likes green tea'; t.closest('form').requestSubmit(); return true; })()"); await until(() => js("[...document.querySelectorAll('.gls-set form [role=status]')].some((x) => x.innerText === 'Saved')"), "saved");
};

/** Two Mates in a group, work handed on inside it and outside, a reaction, a reply and a suggested routine: all on this computer. */
exports.together = async (c) => {
  const { out, js, until, press, send, idle, look, make, shot, wait, money } = c, rosa = await make("Rosa", "Flights and trips", "cat"), T = JSON.stringify;
  const group = () => js("(document.querySelector('#gfGloopyApp .mg') || {}).innerText || ''"), chat = (id) => js("window.gfLocalGloopys.api('/projects/" + id + "').then((r) => r.data.events.map((e) => ({ type: e.type, text: e.text, react: e.react, reply: e.reply, at: e.at, did: e.did })))");
  const say = (t) => js("(() => { const i = document.querySelector('#mgIn'); i.value = " + T(t) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.mg-box').requestSubmit(); return true; })()");
  await press("#glsNew"); await press('[data-new="group"]'); await until(() => js("document.querySelectorAll('.mg-pick input').length === 2"), "both to pick"); await js("document.querySelectorAll('.mg-pick input').forEach((i) => i.click()), true");
  await js("(() => { const i = document.querySelector('#mgName'); i.value = 'Miami trip'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()"); await press('.mg-form [type="submit"]'); await until(() => js("!!document.querySelector('#mgIn')"), "the group");
  await say("trip-plan: flights to Miami"); await until(async () => (await group()).includes("Fits the budget"), "both answered").catch(async (e) => { await shot("group-stuck"); throw new Error(e.message.slice(0, 40) + (await group()) + (await js("JSON.stringify([Object.entries(localStorage).filter(([k]) => /gf_mates_here/.test(k)), window.CoderView._state.localQ, document.querySelector('#gfGloopyApp').innerText.slice(0,400)])")) + JSON.stringify(await chat(rosa))); }); await wait(1500); out.group = await group(); out.busy = await js("!!document.querySelector('.mg .mg-dotsy, .mg [data-typing]')"); await shot("group-local");
  // (In each one's own chat it is a line, not a bubble of the person's.)
  out.rosaChat = await chat(rosa); out.moneyChat = await chat(money);
  // Outside the group: Money hands it on, and Rosa answers in her own chat.
  await js("window.GloopyView.show(" + T(money) + "), true"); await until(() => js("window.GloopyView._state.project && window.GloopyView._state.project.id === " + T(money) + " && !document.querySelector('.mg')"), "Money's chat");
  await send("pass-on please"); await idle("Rosa has it."); out.handed = await until(async () => { const l = await chat(rosa); return l.some((e) => /Seats looked up/.test(e.text || "")) ? l.slice(-4) : null; }, "Rosa's answer");
  // A reaction and a reply go with the next message.
  const at = (await chat(money)).filter((e) => e.type === "done" || e.type === "text").pop().at; out.reacted = await js("window.gfLocalGloopys.api('/projects/" + money + "/react', { method: 'POST', body: " + T(JSON.stringify({ at, emoji: "\u{1F44D}" })) + " }).then((r) => r.status)");
  await send("again-please"); await idle("Sent again."); await until(() => js("!!document.querySelector('#gfGloopyApp .mg-routine')"), "the suggestion"); await shot("routine-local"); out.offer = await js("document.querySelector('#gfGloopyApp .mg-routine').innerText");
  await press('[data-mg-routine="add"]'); await until(() => js("(document.querySelector('#gfGloopyApp .mg-routine') || {}).innerText.includes('Added to Schedule')"), "added"); out.jobs = await js("window.gfLocalGloopys.schedules('/projects/gloopy-main/schedules', undefined, async () => ({ status: 200, data: { ok: true, schedules: [] } })).then((r) => r.data.schedules.map((s) => s.task))");
  out.last = await chat(money);
};

/** Stop in the middle of its work: the command it waits for ends, what it runs in the background goes on, and the next message is answered. */
exports.stopped = async (c) => {
  const { out, js, until, send, idle, wait, HOME, setPerms } = c, dir = path.join(HOME, "Documents", "Mate");
  const pid = (n) => until(() => { try { return Number(fs.readFileSync(path.join(dir, n), "utf8")) || null; } catch { return null; } }, "it began: " + n), alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
  await setPerms({ t_bg: "allow", t_bash: "allow" });
  await send("start-server"); const server = await pid("server.txt"); await idle("Server is up.");
  await send("long-check"); const check = await pid("check.txt");
  await js("document.querySelector('#gfGloopyApp #cdStop').click(), true"); await until(() => !alive(check), "its command ended"); await wait(5000);
  out.server = alive(server); out.said = await js("(document.querySelector('#gfGloopyApp').innerText.match(/^\\s*Stopped\\.?\\s*$/gm) || []).length");
  await send("still-there"); await idle("Yes, here."); out.after = alive(server);
  out.gone = await js("window.gfLocalGloopys.remove('" + c.money + "')"); await until(() => !alive(server), "deleted, it ended"); out.end = alive(server);
};
