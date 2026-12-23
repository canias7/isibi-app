// The rest of tools-app-queue.mjs's parts: cards, Stop, Enter twice, many and long, commands, taking back, new chats, switching, two
// chats at once, pictures, the scroll, reloads, an agent that dies, a bad network, news that arrives, private chats.
import { spawnSync } from "node:child_process";
import { rmSync, existsSync } from "node:fs";
import { join } from "node:path";

export default async function more(Q) {
  const { p, run, check, log, sleep, until, between, rnd, calls, gate, watch, frames, faults, brief, enter, typeIn, send, focus, boxNow, quiet, settled, tally, marksOf, chatFor, rounds, TIMES, st, proj, NET, idle, setMode, newChat, part, scenes, T, MARK, textOf } = Q;
  const bash = (command) => ({ call: ["bash", { command, description: "Work" }] });
  const inModel = (k, ms = 10000) => until(() => calls.some((c) => c.items.some((x) => textOf(x.content).includes(k))), ms, 10);
  const open = async (id) => { await p().click('.gf-item[data-chat="' + id + '"]'); await until(() => st(p(), "return !!S.project && S.project.id === " + JSON.stringify(id) + ";"), 15000, 50); };
  const esc = () => p().key("Escape", "Escape", 27);
  const working = (ms = 8000) => until(() => st(p(), "return !!S.running;"), ms, 20);

  await part("q-cards", "messages while a permission card, a question card or a plan waits", async () => {
    const c = await chatFor("cards", { mode: "default" });
    tally("while a permission card waits", await rounds(Math.max(2, TIMES / 2), async (i) => {
      const k = marksOf(4), f = "card" + i + Date.now() + ".txt"; c.sc.steps = [bash("touch " + f)]; await frames(); await send(k[0] + " start");
      if (rnd() < 0.5) await send(k[1] + " before the card"); else { await until(() => run("return !!document.querySelector('[data-perm-choice=\"yes\"]:not(:disabled)');"), 15000); await send(k[1] + " at the card"); }
      const has = await until(() => run("return !!document.querySelector('[data-perm-choice=\"yes\"]:not(:disabled)');"), 15000), bad = [];
      if (!has) bad.push("no card");
      await focus(); await send(k[2] + " more"); await sleep(between(0, 500));
      if (existsSync(join(proj, f))) bad.push("a message answered the card");
      if (i === 0) await p().shot("q-card-waits");
      if (has) await p().click('[data-perm-choice="yes"]:not(:disabled)'); await send(k[3] + " just after");
      return [...bad, ...(await settled("card", c.tag, c.id, k))];
    }));
    await setMode(p(), "auto");
    tally("a question card comes while the person types: the words stay in the box", await rounds(2, async () => {
      const k = marksOf(3); c.sc.steps = [{ wait: 900, call: ["ask_user", { questions: [{ question: "Which color?", header: "Color", options: [{ label: "Red", description: "r" }, { label: "Blue", description: "b" }], multiSelect: false }] }] }]; await frames(); await send(k[0] + " start"); await sleep(120); await send(k[1] + " before"); await typeIn(k[2] + " half");
      await until(() => run("return !!document.querySelector('.cd-ask.is-live');"), 15000); await sleep(400); await p().shot("q-question-waits"); const bad = [];
      await p().click('.cd-ask.is-live .cd-ask-one[data-q="0"] label:nth-of-type(1)').catch((e) => bad.push(String(e.message))); await p().click(".cd-ask.is-live [data-ask-go]:not(:disabled)").catch((e) => bad.push(String(e.message)));
      await until(async () => !(await run("return !!document.querySelector('.cd-ask.is-live');")), 5000); if ((await boxNow()) !== k[2] + " half") bad.push("the box lost the words: " + (await boxNow())); await focus(); await enter();
      return [...bad, ...(await settled("question", c.tag, c.id, k))];
    }));
    await setMode(p(), "plan");
    tally("while a plan waits", await rounds(2, async () => {
      const k = marksOf(3), named = (items) => { const m = [...JSON.stringify(items).matchAll(/create your plan at (.+?) using the write tool|plan file (?:already )?exists at (.+?)\. /g)].at(-1); let v = m ? m[1] || m[2] : ""; for (let k = 0; v && k < 2; k++) { try { v = JSON.parse('"' + v + '"'); } catch { break; } } return v || join(proj, "p.md"); };
      await setMode(p(), "plan"); c.sc.steps = [{ call: ["write", (it) => ({ file_path: named(it), content: "# Plan " + k[0].slice(0, 2) + "\n\n1. Say hello\n" })] }, { call: ["exit_plan_mode", {}] }]; await frames(); await send(k[0] + " start");
      const card = await until(() => run("return !!document.querySelector('[data-perm-choice=\"auto\"]:not(:disabled)');"), 20000), bad = card ? [] : ["no plan card"]; if (!card) log("  no plan card: " + JSON.stringify(await st(p(), "return { mode: S.project.mode, chip: (document.querySelector('#cdPlanSw') || {}).innerText, run: S.running, last: S.events.slice(-9).map((e) => [e.type, String(e.command || e.text || e.output || '').slice(0, 160)]) };")).slice(0, 1800));
      await focus(); await send(k[1] + " at the plan"); await sleep(300); await p().shot("q-plan-waits");
      if (card) await p().click('[data-perm-choice="auto"]:not(:disabled)'); await send(k[2] + " after");
      return [...bad, ...(await settled("plan", c.tag, c.id, k))];
    }));
  });

  await part("q-stop", "Stop and Esc with messages waiting, then sending again", async () => {
    const c = await chatFor("stop");
    for (const [name, steps, span] of [["as the turn starts", () => [{ wait: 600 }], [0, 300]], ["while words stream", () => [{ ms: 2500, words: 80 }], [300, 1500]], ["during a command", () => [bash("sleep 5")], [500, 1800]]]) for (const how of ["Stop", "Esc"])
      tally(how + " " + name + ", two waiting, one sent right after", await rounds(Math.max(1, Math.round(TIMES / 2)), async () => {
        const k = marksOf(4); c.sc.steps = steps(); await frames(); await send(k[0] + " start"); await sleep(between(...span));
        await send(k[1] + " one"); await send(k[2] + " two"); await sleep(between(0, 200));
        if (how === "Stop") await p().click("#cdStop"); else { await focus(); await esc(); if (rnd() < 0.5) await esc(); }
        await sleep(between(0, 900)); await send(k[3] + " again");
        const bad = await settled(how + " " + name, c.tag, c.id, k, { noModel: true, noAnswer: true });
        const said = await run("const L = document.querySelector('#cdLog').innerText; return L.slice(L.indexOf(" + JSON.stringify(k[0]) + ")).split('Stopped.').length - 1;"); if (said !== 1) bad.push("Stopped. said " + said + " times");
        const told = calls.filter((x) => x.tag === c.tag).at(-1).items.filter((x) => x.role === "user").map((x) => textOf(x.content)).join("\n").match(MARK) || [];
        for (const m of k.slice(1)) { const n = told.filter((x) => x === m).length; if (n !== 1) bad.push("model has " + m + " " + n + " times"); }
        if (bad.length) log("      its calls: " + JSON.stringify(calls.filter((x) => x.tag === c.tag).slice(-4).map((x) => [x.at, x.items.filter((y) => y.role).slice(-6).map((y) => y.role + ": " + textOf(y.content).slice(0, 200))])) + "\n      " + (await frames()).map(brief).join("\n      "));
        return bad;
      }));
    await p().shot("q-stopped");
  });

  await part("q-twice", "Enter pressed twice or held, the same words twice, typing on at once", async () => {
    const c = await chatFor("twice");
    tally("Enter pressed twice, then typing on", await rounds(TIMES, async (i) => {
      const k = marksOf(3); c.sc.steps = [{ ms: 500, words: 10 }]; await frames();
      if (i % 2) { await send(k[0] + " start"); } else { await typeIn(k[0] + " start"); await Promise.all([enter(), enter()]); }
      await sleep(between(0, 900)); await typeIn(k[1] + " more"); await Promise.all([enter(), enter()]); await typeIn("still " + k[2]); await sleep(between(200, 1500));
      const bad = []; if ((await boxNow()) !== "still " + k[2]) bad.push("the box lost words: " + (await boxNow()));
      await quiet(20000); if ((await boxNow()) !== "still " + k[2]) bad.push("the box lost words after: " + (await boxNow()));
      await enter(); return [...bad, ...(await settled("twice", c.tag, c.id, k))];
    }));
    tally("the same words sent twice are two messages", await rounds(TIMES, async () => {
      const k = marksOf(2), same = "same-" + Math.random().toString(36).slice(2, 8); c.sc.steps = rnd() < 0.5 ? [{ ms: 600, words: 10 }] : [bash("sleep 1")]; await frames(); await send(k[0] + " start"); await sleep(between(50, 900)); await send(same); await send(same); await send(k[1] + " last");
      const bad = await settled("same", c.tag, c.id, k); const n = await run("return [...document.querySelectorAll('#cdLog .cd-user .cd-bubble')].filter((x) => x.textContent.trim() === " + JSON.stringify(same) + ").length;"); if (n !== 2) bad.push("shown " + n + " times");
      const m = calls.filter((x) => x.tag === c.tag).at(-1).items.filter((x) => x.role === "user").map((x) => textOf(x.content)).join("\n").split(same).length - 1; if (m !== 2) bad.push("model has it " + m + " times"); return bad;
    }));
  });

  await part("q-many", "thirty in a row while a command runs; very long and pasted text", async () => {
    const c = await chatFor("many");
    tally("thirty during a command", await rounds(2, async () => { const k = marksOf(31); c.sc.steps = [bash("sleep 3")]; await frames(); await send(k[0] + " start"); await sleep(700); for (const x of k.slice(1)) await send(x); await p().shot("q-thirty"); return settled("thirty", c.tag, c.id, k); }));
    tally("thirty while words stream", await rounds(1, async () => { const k = marksOf(31); c.sc.steps = [{ ms: 3000, words: 60 }]; await frames(); await send(k[0] + " start"); await sleep(300); for (const x of k.slice(1)) await send(x); return settled("thirty", c.tag, c.id, k); }));
    tally("200,000 characters, and 400 pasted lines", await rounds(2, async (i) => {
      const k = marksOf(4), long = "L".repeat(200000); c.sc.steps = i ? [bash("sleep 2")] : [{ ms: 1500, words: 20 }]; await frames(); await send(k[0] + " start"); await sleep(400); await send(k[1] + " " + long); await send(k[2] + " short");
      await focus(); await run("const e = document.querySelector('#cdIn'), d = new DataTransfer(); d.setData('text/plain', Array.from({ length: 400 }, (_, i) => 'pasted ' + i).join('\\n')); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));"); await typeIn(k[3] + " with a paste"); await enter(); await p().shot("q-long");
      const bad = await settled("long", c.tag, c.id, k), got = calls.filter((x) => x.tag === c.tag).at(-1).items.filter((x) => x.role === "user").map((x) => textOf(x.content)).join("\n");
      if (!got.includes(k[1] + " " + long)) bad.push("the long one was cut"); if (!got.includes("pasted 399")) bad.push("the paste is not there"); return bad;
    }));
  });

  await part("q-commands", "commands while Coder works, known and unknown, mixed with messages", async () => {
    const c = await chatFor("cmds");
    tally("message, unknown command, ! command, /compact, message", await rounds(Math.max(2, TIMES / 3), async (i) => {
      const k = marksOf(5); c.sc.sumMs = 300; c.sc.steps = i % 2 ? [bash("sleep 1.5")] : [{ ms: 1500, words: 40 }]; await frames(); await send(k[0] + " start"); await sleep(between(300, 900));
      await send(k[1] + " one"); await send("/nosuchthing " + k[2]); await send("!echo " + k[3]); await send("/compact"); await send(k[4] + " last"); if (!i) await p().shot("q-commands");
      return settled("commands", c.tag, c.id, k, { ms: 45000, noModel: true, noAnswer: true, order: false }); // (A message typed after a command is read by the running turn, ahead of the command: commands wait for its end.)
    }));
    const k = marksOf(2); c.sc.steps = [{ ms: 1200, words: 20 }]; await frames(); await send(k[0] + " start"); await sleep(300); await send("/model"); await send("/status"); await send("/effort low"); await send(k[1] + " more"); await sleep(200);
    const said = await run("return document.querySelector('#cdLog').innerText;");
    check("/model, /status and /effort answer at once while Coder works", /model/i.test(said) && /effort/i.test(said)); tally("and the messages around them are right", [await settled("model", c.tag, c.id, k)]);
    tally("the mode and the effort changed with one waiting", await rounds(2, async (i) => { const k = marksOf(3); c.sc.steps = [bash("sleep 1.2"), { ms: 300, words: 5 }]; await frames(); await send(k[0] + " start"); await sleep(500); await send(k[1] + " waits"); await setMode(p(), i % 2 ? "auto" : "default"); await send("/effort high"); await send(k[2] + " more"); return settled("mode", c.tag, c.id, k); }));
    await setMode(p(), "auto");
  });

  await part("q-back", "taking messages back, by ✕ and by the Up key, at any moment", async () => {
    const c = await chatFor("back");
    tally("the Up key at a random moment", await rounds(TIMES * 2, async () => {
      const k = marksOf(3); c.sc.steps = rnd() < 0.5 ? [{ ms: 700, words: 20 }] : [bash("sleep 0.6")]; await frames(); await send(k[0] + " start"); await sleep(between(200, 1000)); await send(k[1] + " one"); await send(k[2] + " two"); await sleep(between(0, 700));
      await focus(); await p().key("ArrowUp", "ArrowUp", 38); await sleep(600); await quiet(15000); await sleep(300);
      const box = await boxNow(), taken = k.filter((m) => box.includes(m)); const bad = await settled("up", c.tag, c.id, k, { taken });
      await focus(); await run("const e = document.querySelector('#cdIn'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true }));"); return bad;
    }));
    tally("✕ on the first of three", await rounds(TIMES, async () => {
      const k = marksOf(4); c.sc.steps = [{ ms: 900, words: 20 }]; await frames(); await send(k[0] + " start"); await sleep(between(200, 700)); for (const m of k.slice(1)) await send(m + " w"); await typeIn("typed on ");
      await p().click("#cdLog .cd-queued-x").catch(() => {}); await sleep(300); await quiet(15000);
      const box = await boxNow(), taken = k.filter((m) => box.includes(m)); const bad = await settled("x", c.tag, c.id, k, { taken }); if (!box.includes("typed on")) bad.push("the box lost what was typed");
      await run("const e = document.querySelector('#cdIn'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true }));"); return bad;
    }));
  });

  await part("q-new", "messages sent at once in a brand-new chat", async () => {
    tally("a new chat, three more messages at once", await rounds(Math.max(2, TIMES / 2), async () => {
      const k = marksOf(4), tag = "TAG-new" + Math.random().toString(36).slice(2, 7); scenes.set(tag, { steps: [{ ms: 500, words: 10 }] }); await watch();
      const id = await newChat(p(), tag + " " + k[0] + " first"); for (const m of k.slice(1)) { await send(m + " more"); await sleep(between(0, 300)); }
      return settled("new", tag, id, k);
    }));
    await p().shot("q-new");
  });

  await part("q-switch", "another chat opened and back, with messages waiting", async () => {
    const a = await chatFor("sa"), b = await chatFor("sb");
    tally("away and back at random moments", await rounds(TIMES * 2, async () => {
      const k = marksOf(3); a.sc.steps = rnd() < 0.5 ? [{ ms: 900, words: 20 }] : [bash("sleep 1")]; await open(a.id); await sleep(300); await frames(); await send(k[0] + " start"); await sleep(between(0, 900)); await send(k[1] + " one"); await send(k[2] + " two"); await sleep(between(0, 300));
      await open(b.id); const other = await run("return [...document.querySelectorAll('#cdLog .cd-user .cd-bubble')].map((x) => x.textContent).join(' ');"), bad = k.some((m) => other.includes(m)) ? ["shown in the other chat"] : []; await sleep(between(0, 2500)); await open(a.id); await sleep(250);
      return [...bad, ...(await settled("switch", a.tag, a.id, k))];
    }));
  });

  await part("q-two", "two chats working at once, messages waiting in both", async () => {
    const a = await chatFor("ta"), b = await chatFor("tb");
    tally("both queues, going between them", await rounds(TIMES, async () => {
      const ka = marksOf(4), kb = marksOf(4); a.sc.steps = [bash("sleep 1.5"), { ms: 600, words: 10 }]; b.sc.steps = [{ ms: 1500, words: 20 }];
      await open(a.id); await sleep(200); await send(ka[0] + " a"); await sleep(between(0, 300)); await send(ka[1] + " a"); await open(b.id); await sleep(200); await send(kb[0] + " b"); await send(kb[1] + " b"); await open(a.id); await sleep(150); await send(ka[2] + " a"); await open(b.id); await sleep(150); await send(kb[2] + " b"); await send(kb[3] + " b"); await open(a.id); await sleep(150); await send(ka[3] + " a");
      const x = await settled("two a", a.tag, a.id, ka); await open(b.id); await sleep(400); return [...x, ...(await settled("two b", b.tag, b.id, kb))];
    }));
  });

  await part("q-files", "a picture and a file sent while Coder works", async () => {
    const c = await chatFor("files"), PNG = "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
    const paste = (type, name, b64) => run("const e = document.querySelector('#cdIn'), d = new DataTransfer(), b = Uint8Array.from(atob(" + JSON.stringify(b64) + "), (c) => c.charCodeAt(0)); d.items.add(new File([b], " + JSON.stringify(name) + ", { type: " + JSON.stringify(type) + " })); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));");
    tally("words, a picture with words, more words, a file", await rounds(Math.max(2, TIMES / 3), async (i) => {
      const k = marksOf(5); c.sc.steps = i % 2 ? [{ ms: 1500, words: 20 }] : [bash("sleep 1.5")]; await frames(); await send(k[0] + " start"); await sleep(500); await send(k[1] + " one"); await focus(); await paste("image/png", "dot.png", PNG); await until(() => st(p(), "return (S.pics || []).length === 1;"), 5000, 50); await typeIn(k[2] + " a picture"); await enter(); await send(k[3] + " two"); await paste("text/plain", "n.txt", Buffer.from("file words").toString("base64")); await until(() => st(p(), "return (S.attach || []).some((f) => typeof f.data === 'string');"), 5000, 50); await typeIn(k[4] + " a file"); await enter(); await sleep(150); await p().shot("q-files-" + i);
      const n0 = calls.length, bad = await settled("files", c.tag, c.id, k, { ms: 45000 }), sent = JSON.stringify(calls.filter((x) => x.tag === c.tag).map((x) => x.items)); if (!/input_image|image_url/.test(sent)) bad.push("the model got no picture"); if (!/n\.txt/.test(sent)) bad.push("the model got no file");
      const left = await st(p(), "return (S.pics || []).length + (S.attach || []).length;"); if (left) bad.push(left + " left in the box"); return bad;
    }));
  });

  await part("q-scroll", "reading further up while messages wait and go", async () => {
    const c = await chatFor("scroll"); for (let i = 0; i < 6; i++) { c.sc.steps = [{ words: 300 }]; await send(marksOf(1)[0] + " fill"); await quiet(15000); }
    tally("the view stays where the person left it", await rounds(Math.max(2, TIMES / 2), async () => {
      const k = marksOf(3); c.sc.steps = [bash("sleep 1"), { ms: 700, words: 40 }]; await frames(); await send(k[0] + " start"); await sleep(300); await send(k[1] + " one"); await send(k[2] + " two"); await sleep(150);
      await run("document.querySelector('#cdLog').scrollTop = 200;"); await sleep(100); await frames(); const bad = [];
      await quiet(20000); const fr = await run("return window.__rec.log.map((f) => f.top);"); const off = fr.filter((x) => Math.abs(x - 200) > 2); if (off.length) bad.push("the view moved: " + [...new Set(off)].slice(0, 5).join(" "));
      await run("const l = document.querySelector('#cdLog'); l.scrollTop = l.scrollHeight;"); return [...bad, ...(await settled("scroll", c.tag, c.id, k))];
    }));
  });

  const again = async (c) => { await until(() => run("return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));").catch(() => false), 30000, 200); await watch(); if (!(await st(p(), "return !!S.project && S.project.id === " + JSON.stringify(c.id) + ";"))) await open(c.id); };
  await part("q-reload", "the page loaded again, and the app closed and opened, with messages waiting", async () => {
    const c = await chatFor("reload");
    tally("loaded again at a random moment", await rounds(TIMES, async () => {
      const k = marksOf(4); c.sc.steps = rnd() < 0.5 ? [{ ms: 1500, words: 20 }] : [bash("sleep 2")]; await send(k[0] + " start"); await sleep(between(100, 1200)); for (const m of k.slice(1)) await send(m + " w"); await sleep(between(0, 250));
      await run("location.reload();").catch(() => {}); await sleep(1200); await again(c); return settled("reload", c.tag, c.id, k, { ms: 40000 });
    }));
    const look = (w) => run("const S = window.CoderView._state; return JSON.stringify({ kept: localStorage.getItem('gf_localq_left'), run: S.running, at: S.project && S.project.id, q: (S.localQ || []).map((q) => [q.id, q.text, q.left]), box: (document.querySelector('#cdIn') || {}).value, last: (S.events || []).slice(-6).map((e) => [e.type, String(e.text || e.output || '').slice(0, 40), e.queued]) });").then((t) => log("  " + w + ": " + t.slice(0, 900))).catch((e) => log("  " + w + ": " + e.message));
    const k = marksOf(3); c.sc.steps = [bash("sleep 20")]; await send(k[0] + " start"); await sleep(900); await send(k[1] + " one"); await send(k[2] + " two"); await sleep(500);
    await look("before it closes");
    await T.quitApp(p()); T.setP((await T.openApp()).p); await look("open again"); await again(c); await look("in the chat"); await sleep(9500); await look("later");
    const t = await run("return document.querySelector('#cdLog').innerText.replace(/ACK [^\\n]*/g, '') + ' BOX ' + ((document.querySelector('#cdIn') || {}).value || '');"); await p().shot("q-app-again");
    tally("the app closed and opened with two waiting: they are not lost", [k.map((m) => t.split(m).length - 1 === 1 ? "" : m + " is there " + (t.split(m).length - 1) + " times").filter(Boolean)]);
    // (Killed, as a crash or the power going: what waits was on the disk within a second or so.)
    const c2 = await chatFor("killed"); await sleep(2500); // (Its title and the like asked for: the step below is the message's.)
    const x = marksOf(3); c2.sc.steps = [bash("sleep 30")]; await send(x[0] + " start"); await sleep(900); await send(x[1] + " one"); await send(x[2] + " two"); await sleep(2500); await look("before the kill");
    { const a = T.app(); a.kill("SIGKILL"); await until(() => a.ended, 10000); await sleep(1500); }
    T.setP((await T.openApp()).p); await look("open again"); await again(c2); await look("in the chat"); await sleep(9500); await look("later");
    const u = await run("return document.querySelector('#cdLog').innerText.replace(/ACK [^\\n]*/g, '') + ' BOX ' + ((document.querySelector('#cdIn') || {}).value || '');");
    tally("the app killed with two waiting: they are not lost", [x.map((m) => u.split(m).length - 1 === 1 ? "" : m + " is there " + (u.split(m).length - 1) + " times").filter(Boolean)]);
  });

  await part("q-kill", "the agent dies with messages waiting", async () => {
    const c = await chatFor("kill"), kill = () => { if (T.WIN) return spawnSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'coder-local' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"]); const ps = spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean), mine = new Set([String(T.app().pid)]); for (let n = 0; n !== mine.size;) { n = mine.size; for (const x of ps) if (mine.has(x[2])) mine.add(x[1]); } const hit = ps.filter((x) => mine.has(x[1]) && /coder-local/.test(x[3])); for (const x of hit) try { process.kill(Number(x[1]), "SIGKILL"); } catch { /* gone */ } return hit.length; };
    tally("killed at a random moment, two waiting", await rounds(Math.max(2, TIMES / 2), async () => {
      const k = marksOf(3); c.sc.steps = rnd() < 0.5 ? [{ ms: 3000, words: 40 }] : [bash("sleep 4")]; await frames(); await send(k[0] + " start"); await sleep(between(300, 1200)); await send(k[1] + " one"); await send(k[2] + " two"); await sleep(between(0, 300)); const n = kill(); const bad = await settled("kill", c.tag, c.id, k, { ms: 40000, noModel: true, noAnswer: true }); if (n === 0) bad.push("nothing was killed");
      const said = await run("const L = document.querySelector('#cdLog').innerText; return /in the middle of this turn/.test(L.slice(L.indexOf(" + JSON.stringify(k[0]) + ")));"); if (!said) bad.push("the chat does not say it stopped"); return bad;
    }));
    await p().shot("q-killed");
  });

  await part("q-net", "the server unreachable, or the model failing, with messages waiting", async () => {
    const c = await chatFor("net");
    tally("the model refuses the turn, two waiting", await rounds(Math.max(2, TIMES / 3), async () => { const k = marksOf(3); c.sc.steps = [{ wait: 700, fail: 400 }]; await frames(); await send(k[0] + " start"); await sleep(between(100, 500)); await send(k[1] + " one"); await send(k[2] + " two"); return settled("fail", c.tag, c.id, k, { noModel: true, noAnswer: true }); }));
    tally("offline as the turn ends, two waiting, then online", await rounds(2, async (i) => {
      const k = marksOf(4); c.sc.steps = [bash("sleep 1")]; await frames(); await send(k[0] + " start"); await sleep(600); if (i) { await sleep(between(200, 700)); } await send(k[1] + " one"); await send(k[2] + " two"); NET.down = true; await sleep(12000); await p().shot("q-offline-" + i); const bad = [];
      const t = await run("return document.querySelector('#cdLog').innerText.replace(/ACK [^\\n]*/g, '') + ' BOX ' + ((document.querySelector('#cdIn') || {}).value || '');"); for (const m of k.slice(0, 3)) { const n = t.split(m).length - 1; if (n !== 1) bad.push("offline: " + m + " is there " + n + " times"); }
      NET.down = false; await sleep(1500); await until(() => st(p(), "return !S.running;"), 40000);
      await focus(); if (await boxNow()) await enter(); await sleep(300); await send(k[3] + " online again"); return [...bad, ...(await settled("offline", c.tag, c.id, k, { ms: 60000, noModel: true, noAnswer: true, label: false }))];
    }));
  });

  await part("q-wake", "a background command that ends, and a timer that fires, while messages wait", async () => {
    const c = await chatFor("wake");
    tally("the news and the messages, each once", await rounds(Math.max(2, TIMES / 2), async () => { const k = marksOf(4); c.sc.steps = [{ call: ["bash", { command: "sleep " + (0.5 + rnd() * 2).toFixed(1), description: "Behind", run_in_background: true }] }, { ms: 900, words: 20 }]; await frames(); await send(k[0] + " start"); await sleep(between(300, 1000)); await send(k[1] + " one"); await sleep(between(0, 900)); await send(k[2] + " two"); await sleep(between(0, 900)); await send(k[3] + " three"); await sleep(1800); return settled("wake", c.tag, c.id, k); }));
  });

  await part("q-private", "a private chat", async () => {
    const c = await chatFor("priv", { priv: true });
    tally("messages waiting in a private chat", await rounds(2, async (i) => { const k = marksOf(4); c.sc.steps = i ? [bash("sleep 1")] : [{ ms: 900, words: 20 }]; await frames(); await send(k[0] + " start"); await sleep(400); for (const m of k.slice(1)) await send(m + " w"); return settled("private", c.tag, c.id, k, { noSaved: true }); }));
  });

  // The pictures, in both looks: waiting, then sent.
  await part("q-pictures", "the pictures", async () => {
    rmSync(join(proj, ".coder", "settings.local.json"), { force: true });
    const c = await chatFor("pics"), look = (d) => run("document.documentElement.dataset.theme = " + JSON.stringify(d ? "dark" : "light") + "; document.getElementById('gfDarkCss').media = " + JSON.stringify(d ? "all" : "not all") + ";");
    for (const dark of [false, true]) {
      const d = dark ? "-dark" : "", g = gate(); await look(dark); c.sc.steps = [{ gate: g, say: "The cart total adds the prices now." }, { wait: 600, say: "The tests pass, the notes are updated, and prices show two decimals." }];
      await send("Fix the cart total"); await inModel("Fix the cart total"); for (const x of ["Then run the tests", "And update the notes", "Use two decimals"]) await send(x);
      await sleep(300); await p().shot("q-pic-waiting" + d); g.open(); for (let i = 0; i < 12; i++) { await p().shot("q-pic-going" + d + "-" + String(i).padStart(2, "0")); await sleep(60); } await quiet(); await p().shot("q-pic-sent" + d);
    }
    await look(false);
  });
}
