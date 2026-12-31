// What a Mate brings into a team's chat besides its words: what Coder made of the work it handed on, once that is done, and the files it gives.
// The Mates and Coder scripted, their records and the hand-over (src/gloopy-coder.mjs) real. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk, PNG } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const ROSA = "gloopy-chat-aaaaaaaaaaa1";
/** Ana (the admin) has the Mate Rosa; a chat with Leo and Mia in it. `ask`: Ana asks Rosa, which takes it. `rows`: what `x` sees of the Mate's answers. */
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo); await w.join(t, ana, mia);
  const who = w.env.TEAM.of(t.id).people[ana.id].place, A = w.at(ana, t), L = w.at(leo, t), I = w.at(mia, t), g = await A.group("Website", leo, mia); await w.ai.mate(who, ROSA, "Rosa");
  const o = { t, who, ana, leo, mia, A, L, I, g, ask: async (text = "@Rosa build a site", chat = g) => { const m = (await A.say(chat, text)).d.m; await w.pass(t, 1000); return m; }, look: () => w.pass(t, 31_000),
    ais: async (x = L, chat = g) => (await x.msgs(chat)).filter((m) => m.kind === "ai" && !m.deleted), rows: async (x, chat) => (await o.ais(x, chat)).map((m) => [m.ai.state, m.text || m.ai.error || "", m.ai.coder || ""]),
    end: (how, text, more) => w.ai.turn(who, ROSA, how, text, more), hand: (args) => w.ai.hand(who, ROSA, args), done: (chat, text, more, how = "done") => w.ai.turn(who, chat, how, text, more), own: (id, text) => w.ai.own(who, id, text), meta: (id, set) => { const k = "coder/" + who + "/" + id + "/meta.json"; return w.bucket.put(k, JSON.stringify({ ...w.bucket.json(k), ...set })); } };
  return o;
}
/** Asked, handed to Coder, and the first answer is here. → { m, x: Coder's chat } */
const begun = async (o, title = "Bakery") => { const m = await o.ask(), x = await o.hand({ op: "start", title, task: "a site" }); await o.end("done", "Coder is on it."); await o.look(); return { m, x }; };
const PAGE = (n, shared) => ({ type: "page", id: "page" + n, title: "Bakery " + n, version: 1, pageLink: "https://gofarther.dev/page/" + String(n).repeat(22), shared });

run("work a Mate hands to Coder: the first answer comes at once and says that Coder works; what came of it comes when the Mate has written it, once, with its pages", async (w) => {
  const o = await shop(w), { m, x } = await begun(o), line = await o.L.line();
  assert.deepEqual(await o.rows(), [["done", "Coder is on it.", "working"]]); await w.ai.minute(); await o.look(); assert.equal((await o.rows()).length, 1);
  await o.done(x, "Made it. SECRET NOTES", [PAGE(1, true), PAGE(2, false)]); await w.ai.minute(); await o.look(); assert.equal((await o.rows()).length, 1, "the Mate is still writing");
  await o.end("done", "Your site is ready."); await o.look();
  assert.deepEqual(await o.rows(), [["done", "Coder is on it.", ""], ["done", "Your site is ready.", ""]]); const last = (await o.ais()).at(-1), mine = (await o.ais(o.A)).at(-1);
  assert.equal(last.reply.id, m.id, "an answer to the same message"); assert.deepEqual([last.uid, last.ai.name, last.ai.after, last.ai.chat], [o.ana.id, "Rosa", true, undefined]); assert.deepEqual(last.ai.pages.map((p) => p.title), ["Bakery 1"], "a page only its person can open is not shown to the others"); assert.deepEqual(mine.ai.pages.map((p) => p.title).sort(), ["Bakery 1", "Bakery 2"]);
  assert.ok(!JSON.stringify([line.got, await o.L.msgs(o.g)]).includes("SECRET NOTES")); assert.ok(!JSON.stringify(line.got).includes(x));
  for (let i = 0; i < 3; i++) { await w.ai.minute(); await o.look(); } w.room(o.t).sleep(); await o.look(); assert.equal((await o.rows()).length, 2); assert.equal(w.room(o.t).it.one("SELECT count(*) AS k FROM jobs").k, 0);
});
run("a run that is lost after the answer was written down does not bring it twice", async (w) => {
  const o = await shop(w), { x } = await begun(o); await o.done(x, "Made"); await w.ai.minute(); await o.end("done", "Ready.");
  const r = w.room(o.t).it, real = r.out.bind(r); r.out = async () => { throw new Error("lost"); }; await o.look(); r.out = real; await o.look(); await w.pass(o.t, 130_000); assert.deepEqual((await o.rows()).map((y) => y[1]), ["Coder is on it.", "Ready."]);
});
run("only what this ask set going: Coder's news of other work, what its person asks there or writes to Coder themselves, stays in their own chats", async (w) => {
  const o = await shop(w);
  // A private hand-over from before: its news is not this ask's.
  await o.own(ROSA, "my diary app"); const own = await o.hand({ op: "start", title: "Diary", task: "x" }); await o.end("done", "ok"); const { x } = await begun(o);
  await o.done(own, "diary made"); await w.ai.minute(); await o.end("done", "Your diary is ready."); await o.look(); assert.deepEqual(await o.rows(), [["done", "Coder is on it.", "working"]]);
  // They write in the Mate's chat meanwhile: nothing of it comes, and Coder's outcome still does.
  await o.own(ROSA, "My salary?"); await o.end("done", "$5,000"); await o.look(); await o.done(x, "Made"); await w.ai.minute(); await o.end("done", "The bakery is ready."); await o.look(); assert.deepEqual((await o.rows()).at(-1), ["done", "The bakery is ready.", ""]);
  // What they ask for there after that is theirs.
  await o.own(ROSA, "add my bank details"); await o.hand({ op: "send", chat: x, message: "bank details" }); await o.end("done", "Asked."); await o.done(x, "done"); await w.ai.minute(); await o.end("done", "IBAN added"); await o.look();
  assert.equal((await o.rows()).length, 2); assert.ok(!/salary|5,000|diary|IBAN/i.test(JSON.stringify(await o.L.msgs(o.g))));
});
run("mixed with words of its person's own (sent to Coder with it, written to Coder there, or into the Mate's turn), it stays there, and the chat can say so", async (w) => {
  const o = await shop(w), last = async () => (await o.rows()).at(-1);
  // Through the Mate, to the same chat, before Coder was done.
  let { x } = await begun(o, "One"); await o.own(ROSA, "and my salary on it"); await o.hand({ op: "send", chat: x, message: "salary" }); await o.end("done", "ok"); await o.look(); assert.deepEqual(await last(), ["done", "Coder is on it.", "elsewhere"]);
  // In Coder's own chat.
  ({ x } = await begun(o, "Two")); await o.done(x, "made"); await o.own(x, "now my diary"); await o.done(x, "diary added"); await w.ai.minute(); await o.end("done", "The diary is in."); await o.look(); assert.deepEqual(await last(), ["done", "Coder is on it.", "elsewhere"]);
  // While the Mate writes it.
  ({ x } = await begun(o, "Three")); await o.done(x, "made"); await w.ai.minute(); await o.end("done", "Ready, and your salary is $5,000.", [{ type: "user", text: "my salary?", queued: true }]); await o.look(); assert.deepEqual(await last(), ["done", "Coder is on it.", "elsewhere"]);
  assert.ok(!/salary|diary/i.test(JSON.stringify(await o.L.msgs(o.g)))); assert.equal((await o.rows()).length, 3);
});
run("Coder waits for a yes: everybody sees that it waits, only its person what for; then it goes on", async (w) => {
  const o = await shop(w), { x } = await begun(o); await o.meta(x, { status: "idle", waiting: "permission" }); await o.look();
  assert.equal((await o.ais())[0].ai.coder, "waits"); assert.ok(!("coderNeeds" in (await o.ais())[0].ai)); assert.deepEqual([(await o.ais(o.A))[0].ai.coder, (await o.ais(o.A))[0].ai.coderNeeds], ["waits", "permission"]);
  await o.meta(x, { status: "running", waiting: "" }); await o.look(); assert.equal((await o.ais(o.A))[0].ai.coder, "working"); assert.ok(!("coderNeeds" in (await o.ais(o.A))[0].ai));
  // The Mate has a question of its own about it: the same, and picked on its card, the answer still comes.
  await o.done(x, "Made"); await w.ai.minute(); const card = { type: "question", text: "Publish it?", header: "Publish", options: [{ label: "Yes" }, { label: "No" }] }; await w.ai.turn(o.who, ROSA, "note", "", [card]); await o.meta(ROSA, { waiting: "question" }); await o.look(); assert.deepEqual(await o.rows(), [["done", "Coder is on it.", "waits"]]);
  await o.own(ROSA, "Yes"); await o.end("done", "Published."); await o.look(); assert.deepEqual((await o.rows()).at(-1), ["done", "Published.", ""]);
});
run("two pieces of work in one ask, and more asked of Coder by the Mate's own answer: each outcome comes, once", async (w) => {
  const o = await shop(w); await o.ask(); const a = await o.hand({ op: "start", title: "Site", task: "x" }), b = await o.hand({ op: "start", title: "App", task: "y" }); await o.end("done", "Two things."); await o.look();
  await o.done(b, "b"); await w.ai.minute(); await o.end("done", "The app is ready."); await o.look(); assert.deepEqual(await o.rows(), [["done", "Two things.", "working"], ["done", "The app is ready.", ""]]);
  await o.done(a, "a"); await w.ai.minute(); await o.hand({ op: "send", chat: a, message: "fix the menu" }); await o.end("done", "The site is there; Coder fixes the menu."); await o.look(); assert.deepEqual((await o.rows()).map((x) => x[2]), ["working", "", ""]);
  await o.done(a, "a2"); await w.ai.minute(); await o.end("done", "The menu is right now."); await o.look(); await o.look(); assert.deepEqual((await o.rows()).map((x) => x[1]), ["Two things.", "The app is ready.", "The site is there; Coder fixes the menu.", "The menu is right now."]); assert.ok((await o.rows()).every((x) => !x[2]));
});
run("Coder stopped, its chat deleted, the Mate deleted, or a whole day gone: said once, and the first answer stays", async (w) => {
  const o = await shop(w), rows = async () => (await o.rows(o.A)).at(-1);
  let { x } = await begun(o, "One"); await o.done(x, "You stopped it.", [], "stopped"); await w.ai.minute(); await o.end("done", "Coder stopped before it was done."); await o.look(); assert.deepEqual(await rows(), ["done", "Coder stopped before it was done.", ""]);
  ({ x } = await begun(o, "Two")); await o.own(ROSA, "stop it"); await o.hand({ op: "stop", chat: x }).catch(() => {}); await o.end("done", "Stopped, privately."); await o.look(); assert.deepEqual(await rows(), ["failed", "Coder stopped before it was done.", ""]); assert.deepEqual((await o.rows()).at(-1), ["failed", "", ""], "why is for its person");
  ({ x } = await begun(o, "Three")); await w.bucket.delete("coder/" + o.who + "/" + x + "/meta.json"); await w.ai.minute(); await o.look(); assert.deepEqual(await rows(), ["failed", "Its chat with Coder was deleted.", ""]);
  await begun(o, "Four"); await w.pass(o.t, 86_400_000); assert.deepEqual(await rows(), ["failed", "Coder is still not done after a day. Open it to see where it stands.", ""]);
  await begun(o, "Five"); await w.bucket.delete("coder/" + o.who + "/" + ROSA + "/meta.json"); await o.look(); assert.deepEqual(await rows(), ["failed", "That Mate was deleted.", ""]);
  const n = (await o.rows()).length; await w.ai.minute(); await o.look(); assert.equal((await o.rows()).length, n); assert.ok((await o.rows()).every((y) => !y[2]));
});
run("the message deleted, its person out of the chat or out of the team: nothing more comes, the first answer stays, and Coder is not stopped", async (w) => {
  const o = await shop(w), one = await o.A.group("One", o.leo, o.mia), stops = () => w.ai.asked.filter((x) => /\/stop$/.test(x.path)).length;
  const go = async (chat, title, gone) => { const m = await o.ask("@Rosa build", chat), x = await o.hand({ op: "start", title, task: "x" }); await o.end("done", "Coder is on it."); await o.look(); await gone(m); await w.pass(o.t, 0); await o.done(x, "made"); await w.ai.minute(); await o.end("done", "Ready."); await o.look(); assert.deepEqual(await o.rows(o.L, chat), [["done", "Coder is on it.", ""]]); };
  await go(o.g, "One", (m) => o.A.post("/delete", { id: m.id })); await go(one, "Two", () => o.A.post("/out", { chat: one, uid: o.ana.id })); assert.equal(stops(), 0); assert.equal((await o.A.post("/halt", { id: "x" })).status, 404);
});
run("while Coder works, the same Mate takes the next ask; that one's answer is its own", async (w) => {
  const o = await shop(w), { x } = await begun(o); await o.ask("@Rosa the weather?"); await o.end("done", "Sunny."); await o.look(); assert.deepEqual(await o.rows(), [["done", "Coder is on it.", "working"], ["done", "Sunny.", ""]]);
  await o.done(x, "made"); await w.ai.minute(); await o.end("done", "Ready."); await o.look(); assert.deepEqual((await o.rows()).map((y) => y[1]), ["Coder is on it.", "Sunny.", "Ready."]);
});

run("the files a Mate gives with its answer come with it: sealed, for whoever may read that message, gone with it", async (w) => {
  const o = await shop(w); await o.A.say(o.g, "before"); await o.ask("@Rosa make the menu"); const key = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
  await o.end("done", "Here.", [await w.ai.gift(o.who, ROSA, "menu.png", PNG), await w.ai.gift(o.who, ROSA, "notes.txt", "Milk é\nkey " + key + "\n"), await w.ai.gift(o.who, ROSA, "old.csv", Buffer.from("caf\xe9;" + key, "latin1")), await w.ai.gift(o.who, ROSA, "plan.pdf", new Uint8Array(2_500_000).fill(7))]); await o.look();
  const m = (await o.ais()).at(-1); assert.deepEqual(m.files.map((f) => [f.name, f.type, f.size]).slice(0, 1), [["menu.png", "image/png", PNG.length]]); assert.deepEqual(m.files.map((f) => f.name), ["menu.png", "notes.txt", "old.csv", "plan.pdf"]); assert.equal(m.ai.left, undefined);
  const get = async (p, f) => { const r = await w.at(p, o.t).get("/files/" + f.id); return r; }; void get;
  const bytes = async (p, f) => { const { proofFor } = await import("../src/coder-auth.mjs"), r = await w.fetch(new Request("https://coder.test/api/coder/messages/" + o.t.id + "/files/" + f.id, { headers: { authorization: "Bearer " + p.token, "x-coder-proof": await proofFor(w.env, "sid-" + p.name) } })); return r.status === 200 ? Buffer.from(await r.arrayBuffer()) : r.status; };
  assert.deepEqual([...(await bytes(o.leo, m.files[0]))], [...PNG]); assert.equal((await bytes(o.leo, m.files[1])).toString(), "Milk é\nkey [hidden]\n"); assert.equal((await bytes(o.leo, m.files[2])).toString("latin1"), "caf\xe9;[hidden]"); assert.equal((await bytes(o.leo, m.files[3])).length, 2_500_000);
  // Sealed where they are kept, and not for somebody outside that chat.
  const keys = w.bucket.keys("coder/teamroom-" + o.t.id + "/files/"); assert.equal(keys.length, 4); const kim = w.as("kim"); await w.join(o.t, o.ana, kim); assert.equal(await bytes(kim, m.files[0]), 404); await o.A.post("/add", { chat: o.g, people: [kim.id] }); assert.equal(await bytes(kim, m.files[0]), 404, "from before they came");
  await o.A.post("/delete", { id: m.id }); assert.equal(await bytes(o.leo, m.files[0]), 404); assert.equal(w.bucket.keys("coder/teamroom-" + o.t.id + "/files/").length, 0); assert.equal(w.room(o.t).it.one("SELECT count(*) AS k FROM files").k, 0);
});
run("never a file from another turn, one its person sent it, one it only read, or somebody else's; too big, too many or no space left is said in a line, and the rest comes", async (w) => {
  const o = await shop(w), mine = await w.ai.gift(o.who, ROSA, "passport.pdf", PNG, { dir: "in" }), other = await w.ai.gift(o.who, "gloopy-chat-aaaaaaaaaaa2", "diary.txt", "x"), last = async () => (await o.ais()).at(-1);
  await o.own(ROSA, "my bank list"); await o.end("done", "x", [await w.ai.gift(o.who, ROSA, "bank.csv", "1")]); await o.ask("@Rosa one"); await o.end("done", "Here.", [mine, other, { type: "bash", tool: "files", command: "bank.csv" }, await w.ai.gift(o.who, ROSA, "a.txt", "a")]); await o.look();
  assert.deepEqual((await last()).files.map((f) => f.name), ["a.txt"]); assert.equal((await last()).ai.left, "2 files did not come along (could not be read).");
  await o.ask("@Rosa two"); const l = []; for (let i = 0; i < 11; i++) l.push(await w.ai.gift(o.who, ROSA, i + ".txt", "x" + i)); await o.end("done", "Here.", [await w.ai.gift(o.who, ROSA, "film.mp4", new Uint8Array(26 * 1024 * 1024)), ...l]); await o.look(); assert.equal((await last()).files.length, 10); assert.equal((await last()).ai.left, "2 files did not come along (over 25 MB, more than 10 at once).");
  await o.ask("@Rosa long"); await o.end("done", "Here.", [await w.ai.gift(o.who, ROSA, "log.txt", new Uint8Array(5 * 1024 * 1024 + 1).fill(97)), await w.ai.gift(o.who, ROSA, "c.txt", "c")]); await o.look(); assert.deepEqual([(await last()).files.map((f) => f.name), (await last()).ai.left], [["c.txt"], "A file did not come along (a text over 5 MB can’t be checked for keys)."]);
  w.room(o.t).it.sql.exec("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES ('big', 'c', 'u', 'm', '', '', ?, 0, 0, ?)", 20 * 1024 ** 3 - 1, Date.now()); await o.ask("@Rosa three"); await o.end("done", "Here.", [await w.ai.gift(o.who, ROSA, "b.txt", "bb")]); await o.look();
  assert.deepEqual([(await last()).text, (await last()).files, (await last()).ai.left], ["Here.", undefined, "A file did not come along (the team’s space for files is full)."]);
});
run("two asks that end together bring their files one after the other", async (w) => {
  const o = await shop(w), TWO = "gloopy-chat-aaaaaaaaaaa2"; await w.ai.mate(o.who, TWO, "Max"); await o.A.say(o.g, "@Rosa and @Max make a list"); await w.pass(o.t, 1000);
  for (const m of [ROSA, TWO]) await w.ai.turn(o.who, m, "done", "Here.", [await w.ai.gift(o.who, m, m.slice(-1) + "a.txt", "a"), await w.ai.gift(o.who, m, m.slice(-1) + "b.txt", "b")]);
  const get = w.bucket.get, put = w.bucket.put; let on = 0, most = 0; w.bucket.put = async (k, ...a) => { if (!/teamroom-.*\/files\//.test(k)) return put.call(w.bucket, k, ...a); most = Math.max(most, ++on); await new Promise((ok) => setTimeout(ok, 5)); try { return await put.call(w.bucket, k, ...a); } finally { on--; } };
  await o.look(); Object.assign(w.bucket, { get, put }); assert.equal(most, 1); assert.deepEqual((await o.ais()).map((m) => m.files.map((f) => f.name).join()).sort(), ["1a.txt,1b.txt", "2a.txt,2b.txt"]);
});
run("a file that comes with Coder's outcome comes too; the message deleted while files are on their way leaves none behind", async (w) => {
  const o = await shop(w), { x } = await begun(o); await o.done(x, "made"); await w.ai.minute(); await o.end("done", "Ready.", [await w.ai.gift(o.who, ROSA, "site.zip", PNG)]); await o.look(); assert.deepEqual((await o.ais()).at(-1).files.map((f) => f.name), ["site.zip"]);
  const m = await o.ask("@Rosa two"); await o.end("done", "Here.", [await w.ai.gift(o.who, ROSA, "a.txt", "a")]); const put = w.bucket.put; let n = 0; w.bucket.put = async (k, ...a) => { if (/\/files\//.test(k) && !n++) await o.A.post("/delete", { id: m.id }); return put.call(w.bucket, k, ...a); }; await o.look(); w.bucket.put = put;
  assert.equal(w.bucket.keys("coder/teamroom-" + o.t.id + "/files/").length, 1); assert.equal(w.room(o.t).it.one("SELECT count(*) AS k FROM files").k, 1); assert.equal(n, 1);
});
