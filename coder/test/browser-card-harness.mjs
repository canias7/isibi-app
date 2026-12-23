// A CARD OF CODER'S BROWSER ON THE REAL PAGE (2026-12-22): a local chat's turn in Chromium, over the stand-in desktop app of
// changes-terminal-harness.mjs, whose runner asks with the given card and takes the answer. `lang`: the events before the card.
import { chromium, skip, site } from "./changes-terminal-harness.mjs";
export { chromium, skip };

/** → { p, errors, answers(): what the page answered }. `scale`: for pictures. */
export async function cardPage(browser, card, { theme = "", size = { width: 1100, height: 760 }, text = "Go on", before = [], scale = 1 } = {}) {
  const { p, errors } = await site(browser, { theme, size });
  if (scale !== 1) await (await p.context().newCDPSession(p)).send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: scale, mobile: false });
  await p.click('.gf-item[data-chat="local-one"]'); await p.waitForSelector("#cdIn", { timeout: 15000 });
  await p.evaluate(([ev, first]) => {
    const L = window.gofartherDesktop.local, was = L.call, evs = []; window.__answers = []; let on = false;
    L.call = async (q) => {
      const path = q.path.split("?")[0];
      if (path === "/turn") { on = true; evs.push({ type: "user", text: q.body.text, at: Date.now() }, ...first, ev); return { status: 200, body: { ok: true } }; }
      if (path === "/answer") { window.__answers.push(q.body); evs.push({ type: "permanswer", pid: q.body.pid, choice: q.body.choice, ...(q.body.comment ? { comment: q.body.comment } : {}) }); return { status: 200, body: { ok: true } }; }
      if (path === "/state" && on) { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; return { status: 200, body: { running: true, events: evs.slice(since), next: evs.length } }; }
      return was(q);
    };
  }, [{ type: "permission", pid: "p1card", id: "b1", ...card }, before]);
  await p.fill("#cdIn", text); await p.press("#cdIn", "Enter");
  await p.waitForSelector(".cd-pl", { timeout: 15000 });
  return { p, errors, answers: () => p.evaluate(() => window.__answers) };
}
