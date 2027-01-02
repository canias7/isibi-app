// THE WAYS ROUND A ROW OF THE PERMISSIONS PAGE (2026-12-26): a command that does another row's work, a helper, a schedule with nobody there,
// a group, a plugin, a card answered after the row was set to Never, a restart while a card waits. The real Worker and machine
// service, a scripted model (test/fixtures/mate-rows.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { commandRows } from "../container/mate-commands.mjs";
import { askedFor, toolPermission } from "../container/gloopy-permissions.mjs";
import { writeSchedules, readSchedules } from "../src/gloopy-schedules.mjs";
import { G, tool, mate } from "./fixtures/mate-rows.mjs";
import { LINKED, say, sleep } from "./fixtures/mate-rig.mjs";
import { runCoder, connectorTools } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { cleanPermissions } from "../container/gloopy-permissions.mjs";
import { sharedKeyOf } from "../src/team-shared.mjs";
import { keepPages } from "./fixtures/mate-pages.mjs";
import { keepLive } from "../src/mate-live.mjs";
import { world } from "./team-fakes.mjs";

const J = JSON.stringify;

test("MW1 what a command does that another row is for: read, made, changed, looked for, fetched, left running, stopped; and nothing said of one that does none of it", () => {
  const ROWS = { "cat a.txt": "t_read", "head -n 5 a.txt": "t_read", "sudo cat a": "t_read", "bash -c 'cat a'": "t_read", "wc -l < a": "t_read", "echo hi > a": "t_write", "echo hi | tee a": "t_write", "cat <<E > a\nx\nE": "t_write", "sed -i s/a/b/ f": "t_edit", "grep -r x .": "t_find", "find . -name x": "t_find", "curl -s https://a.example": "t_fetch", "curl -o f https://a.example": "t_fetch t_write", "wget -qO- https://a.example": "t_fetch", "sleep 9 &": "t_bg", "nohup node x.js": "t_bg", "kill 12": "t_stop",
    "ls -la": "", "echo hi": "", "date | head -n 5": "", "echo a | grep a": "", "echo a | sed s/a/b/": "", "npm test 2>&1": "", "make >/dev/null 2>&1": "", "curl http://localhost:3000": "", "git status && npm test": "", "": "" };
  for (const [c, want] of Object.entries(ROWS)) assert.equal(commandRows("bash", c).sort().join(" "), want, c);
  for (const [c, want] of Object.entries({ "Get-Content a.txt": "t_read", "'x' > a.txt": "t_write", "iwr https://a.example": "t_fetch", "Start-Process x": "t_bg", "if ($a -gt 1) {2}": "", "Get-Date 2>$null": "" })) assert.equal(commandRows("powershell", c).join(" "), want, c);
  assert.equal(toolPermission("edit", { path: "n.txt", old_string: "", new_string: "x" }).key, "t_write"); assert.equal(toolPermission("edit", { path: "n.txt", old_string: "a", new_string: "x" }).key, "t_edit");
  assert.match(askedFor("page", { action: "list" }), /only the list/);
});

test("MW2 round a row: the command, the other tool, a helper and a run with nobody there all go by it; a restart while the card waits loses nothing", async () => {
  const r = await mate(), sh = (command) => tool(["bash", { command }]), NEVER = /never allows/;
  try {
    await r.set({ t_write: "allow" });
    await r.do(sh("echo hello > a.txt; echo '# x' > p.html"));
    // A command does another row's work: not on Never, on Ask only with a Yes, for that very command.
    await r.set({ t_read: "deny", t_write: "deny", t_bg: "deny", t_fetch: "deny" });
    let x = await r.do(sh("cat a.txt"), sh("echo x > b.txt"), sh("sleep 60 & echo on"), sh("curl -s https://a.example/x"), tool(["edit", { path: "c.txt", old_string: "", new_string: "made" }]), sh("ls"));
    for (const [i, row] of ["(Read)", "(Write)", "Commands in the background", "Read web pages", "(Write)"].entries()) { assert.match(x.told[i], NEVER, x.told[i]); assert.ok(x.told[i].includes(row), row); }
    assert.equal(x.card, null); assert.match(x.told[5], /a\.txt/); assert.doesNotMatch(x.told[5], /b\.txt|c\.txt/);
    await r.set({ t_read: "allow", t_write: "ask", t_bg: "allow", t_fetch: "allow" });
    x = await r.do(sh("echo x > b.txt")); assert.match(x.card.step, /^Create a file: echo x > b\.txt$/);
    // THE COMPUTER STOPS while the card waits: the Yes still does it, once.
    await r.crash({ whole: true }); r.asleep = true;
    x = await r.press(x.card, "once", sh("echo x > b.txt"), sh("ls"), sh("echo y > b.txt")); assert.doesNotMatch(x.told[0], /never|waiting/); assert.match(x.told[1], /b\.txt/); assert.match(x.card.step, /echo y/);
    await r.press(x.card, "deny"); await r.set({ t_write: "allow" });
    // A helper: what is on Ask or Never is not done by it either.
    for (const [mode, re] of [["deny", NEVER], ["ask", /a helper can't ask/]]) {
      await r.set({ t_fetch: mode, t_read: mode }); r.helped = []; r.helper = [tool(["web_fetch", { url: "https://a.example/x", prompt: "what" }]), tool(["read", { path: "a.txt" }]), say("looked")];
      x = await r.do(tool(["helpers", { tasks: [{ name: "Ana", task: "look" }] }])); assert.equal(x.card, null);
      // (In the background since 2027-01-02: until it is done and the Mate has heard so.)
      for (let i = 0; i < 300 && !(r.helper.length === 0 && r.g.some((q) => JSON.stringify(q.messages.slice(-2)).includes("a helper is done") && q === r.g.at(-1))); i++) { await r.tick(); await new Promise((ok) => setTimeout(ok, 30)); } await r.settle(); assert.equal(r.meta(G).pending || null, null, "no card of a helper's"); assert.equal(r.helped.length, 2, mode); for (const t of r.helped) assert.match(t, re, mode);
    }
    await r.set({ t_fetch: "allow", t_read: "allow" });
    // A schedule, nobody there: Never is not done; Ask waits on a card.
    for (const [mode, card] of [["deny", false], ["ask", true]]) {
      await r.set({ t_notify: mode }); await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1")] }); r.next = [tool(["notify", { message: "News" }]), say("ok")]; const from = r.g.length;
      await r.tick(); await r.settle(); assert.ok(r.g.length > from, "it ran"); assert.equal(!!r.meta(G).pending, card, mode); if (card) { assert.match(r.meta(G).pending.step, /News/); await r.press(r.meta(G).pending, "deny"); } else assert.ok(r.g.at(-1).messages.some((m) => m.role === "tool" && NEVER.test(String(m.content)))); r.next = [];
    }
  } finally { await r.stop(); }
});

test("MW3 set to Never while something waits: the card's Yes sets nothing up and says so, the phone is not asked any more, a planned meeting is called off", async () => {
  const r = await mate();
  try {
    const add = { action: "add", name: "News", task: "Read the news", every: "day", time: "09:00", time_zone: "UTC" };
    for (const [key, call] of [["schedule", ["schedule", add]], ["wake", ["schedule", { action: "add", name: "Later", task: "x", in_minutes: 60, time_zone: "UTC" }]], ["events", ["webhook", { action: "add", name: "Orders", task: "x" }]]]) {
      await r.set({ [key]: "ask" }); const x = await r.do(tool(call)), n = r.kept(); assert.ok(x.card, key); await r.bucket.put("coder/u1/gloopy/permissions.json", J({ [key]: "deny" }));
      const from = r.g.length; await r.press(x.card, "once"); assert.equal(r.kept(), n, key); assert.ok(r.g.slice(from).some((q) => /set to Never on their Permissions page since/.test(J(q.messages))), key); await r.set({ [key]: "allow" });
    }
    // A schedule changed: by its own row and by the kind it is.
    await r.do(tool(["schedule", add])); const id = (await readSchedules(r.bucket, "u1")).items.at(-1).id;
    for (const never of ["t_resched", "schedule"]) { await r.set({ t_resched: "ask" }); const x = await r.do(tool(["schedule", { action: "edit", id, name: "Other" }])); assert.ok(x.card, J(x.told)); await r.bucket.put("coder/u1/gloopy/permissions.json", J({ t_resched: "allow", [never]: "deny" })); await r.press(x.card, "once"); assert.equal((await readSchedules(r.bucket, "u1")).items.find((s) => s.id === id).name, "News", never); await r.set({ [never]: "allow", t_resched: "allow" }); }
    // The phone: asked, then set to Never before it took it.
    await r.phone("beat"); r.next = [tool(["phone_calendar", { op: "add", title: "Dentist", start: "2026-12-29T09:00", alert: "15" }]), say("ok")]; await r.send(G, "go");
    let a; for (let i = 0; i < 100 && !a; i++) { a = (await r.phone("beat")).asks[0]; await sleep(30); } assert.equal(a.args.alert, 15, "a number sent as words is read as one");
    await r.set({ t_phcaladd: "deny" }); assert.equal((await r.phone("take", { ask: a.id })).status, 409); assert.deepEqual((await r.phone("beat")).asks, []); await r.until(G); assert.ok(r.g.at(-1).messages.some((m) => m.role === "tool" && /never/i.test(String(m.content)))); await r.set({ t_phcaladd: "allow" });
    // A meeting planned for later.
    const at = new Date(Date.now() + 3 * 3600_000).toISOString(); let x = await r.do(tool(["meeting", { op: "join", link: "https://meet.google.com/abc-defg-hij", title: "Weekly", at }])); assert.match(x.told[0], /Weekly/, x.told[0]);
    const k = [...r.bucket.m.keys()].find((q) => /gloopy\/lines\/[^/]+\/m/.test(q) && !/-text/.test(q)); assert.ok(k, J([x.told, [...r.bucket.m.keys()].filter((q) => /lines/.test(q))])); assert.equal(r.bucket.read(k).state, "planned"); await r.set({ t_meet: "deny" });
    await r.bucket.put(k, J({ ...r.bucket.read(k), joinAt: Date.now() + 60_000, lookedAt: 0 })); await r.tick(); await r.settle();
    assert.equal(r.bucket.read(k).state, "failed", J(r.bucket.read(k))); assert.match(J(r.bucket.read(k)), /set to Never/);
  } finally { await r.stop(); }
});

test("MW4 a call that can't be made as written is not asked about; what the model wrote loosely is read as what it plainly is", async () => {
  const r = await mate();
  try {
    await r.phone("beat"); await r.set({ t_phopen: "ask", t_phcaladd: "ask", t_page: "ask", t_call: "ask", t_notify: "ask" });
    let x = await r.do(tool(["phone_open", { op: "map" }]), tool(["phone_calendar", { op: "add", title: "x", start: "tomorrow" }]), tool(["page", { title: "x" }]), tool(["phone_call", { op: "call", number: "+18005550199" }]), tool(["notify", {}])); assert.equal(x.card, null, J(x.card)); assert.equal(x.told.length, 5); for (const t of x.told) assert.match(t, /^error: /);
    x = await r.do(tool(["phone_calendar", { op: "add", title: 2026, start: "2026-12-31T23:00" }])); assert.match(x.card.step, /“2026”/);
  } finally { await r.stop(); }
});

test("MW5 a plugin's tool on Ask of its own: a kind of step set to Never is not asked about, it is not done; in a group a row on Never is not done either", async () => {
  const conn = connectorTools([{ name: "mcp__mail__send_email", label: "Mail: send_email", perm: "ask", description: "Send an email", parameters: { type: "object", properties: { to: { type: "string" } } } }]);
  for (const [perms, card, note] of [[{}, true, ""], [{ send: "ask" }, true, ""], [{ send: "deny" }, false, /never|not done/i]]) {
    const ev = [], ran = []; let i = 0; const steps = [tool(["mcp__mail__send_email", { to: "a@b.c" }]), say("ok")];
    const out = await runCoder({ send: async (q) => ((q.tools || []).length ? steps[Math.min(i++, 1)] : say(J({ decision: "ask", kind: "send", why: "It sends an email." }))), exec: async () => ({ code: 0, output: "" }), emit: (e) => ev.push(e), mcp: async (n) => { ran.push(n); return { text: "sent" }; } }, { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, connectors: conn, permissions: cleanPermissions(perms) });
    assert.equal(ran.length, 0); assert.equal(ev.filter((e) => e.type === "approval").length, card ? 1 : 0, J(perms)); if (note) assert.match(String(out.messages.find((m) => m.role === "tool").content), note);
  }
  const r = await mate();
  try {
    await r.set({ t_notify: "deny" }); const a = (await r.json("gloopy/chats", { method: "POST", body: { name: "Money", job: "Money" } })); const id = (a.gloopy || a.project || a).id; assert.ok(id, J(a));
    const g = (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: [G, id] } })).group; assert.ok(g, "a group");
    r.next = [tool(["notify", { message: "x" }]), say("ok")]; await r.json("gloopy/groups/" + g.id + "/message", { method: "POST", body: { text: "@Money tell me" } }); await r.settle();
    assert.ok(r.g.some((q) => q.messages.some((m) => m.role === "tool" && /never allows this tool \(Notifications\)/.test(String(m.content))))); assert.equal(r.meta(id).pending || null, null);
  } finally { await r.stop(); }
});

test("MW6 a page's buttons go by what the team chose too, not only by the person's own choice", async () => {
  const w = world({ more: { ...LINKED("http://127.0.0.1:1"), GLOOPY_USERS: "everyone" } });
  try {
    const ana = w.as("ana"), t = await w.team(ana), o = { team: t.id }, ask = () => ana.post("/projects/" + G + "/pages", { refresh: "p" + "a".repeat(10) }, o); await ana.post("/team/" + t.id + "/agree", { ver: 1 }); const g = await ana.get("/gloopy", o); assert.equal(g.status, 200, J(g));
    const place = (await ana.get("/team")).d.teams[0].place, P = "p" + "a".repeat(10); await keepPages(w.bucket, place, [{ id: P, title: "Shop", html: "<p>" }]); await keepLive(w.bucket, place, [{ id: P, live: { values: [], buttons: [{ id: "brief", name: "Brief", routine: "s1" }] } }]);
    assert.equal((await ask()).status, 200); await w.bucket.put(sharedKeyOf(t.id), J({ perms: { t_live: "deny" } })); // (off the page since 2026-12-28: as the team set it before)
    const r = await ask(); assert.equal(r.status, 403, J(r)); assert.match(J(r.d), /Never/);
  } finally { w.end(); }
});
