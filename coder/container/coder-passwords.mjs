/**
 * A PASSWORD CODER TYPES IS SHOWN AND KEPT NOWHERE (2026-12-22, tool-by-tool O-BR2). A browser call that types something carries the text in
 * its input, and that input goes many ways: the chat's record, its steps, Activity, the person's hooks, the safety checker, a
 * recording's labels. Whether it is a password is known only when its turn comes, by the box it would go into. So every such text is
 * taken out of the call as soon as the model gave it, and only this module holds it:
 *   - its box is no password box: the text is put back, and the call goes on as it always did;
 *   - it is one: the input keeps PASSWORD_MARK for good, and the text goes to the browser alone, after the person's Yes
 *     (coder-chrome.mjs passwordGate);
 *   - a later step of a browser_batch that never ran: it keeps UNUSED_MARK, as nobody can say what its box was.
 */
import { typedTexts, typesPassword, PASSWORD_MARK } from "./coder-chrome.mjs";

export { PASSWORD_MARK };
export const UNUSED_MARK = "[typed text, not used]";

const toolAt = (c, n) => { const s = n ? c.args.actions[n - 1] : null; return n ? String((s && (s.tool || s.name)) || "") : c.name; };

export function typedHold(hubOf) {
  const held = new Map(); // call id → { items: [{ o, k, text, real, step, state }], rec }
  const write = (h) => {
    if (!h.rec) return;
    const raw = h.raw(), ats = typedTexts(h.name, raw);
    if (ats.length !== h.items.length) return;
    for (const [i, x] of ats.entries()) x.o[x.k] = h.items[i].state === "plain" ? h.items[i].real : h.items[i].state === "password" ? PASSWORD_MARK : UNUSED_MARK;
    h.rec.arguments = h.items.every((x) => x.state === "plain") ? h.was : h.asObject ? raw : JSON.stringify(raw);
  };
  const put = (h, x, state) => { x.state = state; x.o[x.k] = state === "plain" ? x.real : PASSWORD_MARK; write(h); };
  return {
    /** The texts of these calls taken out of them, and out of the model's message as the chat keeps it. */
    hold(calls, msg) {
      const hub = hubOf();
      if (!hub || typeof hub.cc !== "function") return;
      const recs = Array.isArray(msg && msg.tool_calls) ? msg.tool_calls : [];
      for (const [i, c] of (Array.isArray(calls) ? calls : []).entries()) {
        if (!c || !c.args || typeof c.args !== "object" || Array.isArray(c.args)) continue;
        const items = typedTexts(c.name, c.args).map((x) => ({ ...x, real: x.o[x.k], text: String(x.o[x.k]), state: "", ref: String(x.o.ref || ""), tool: toolAt(c, x.step) }));
        if (!items.length) continue;
        const rec = recs[i] && recs[i].function && typeof recs[i].function === "object" ? recs[i].function : null, was = rec ? rec.arguments : null, asObject = !!was && typeof was === "object";
        // (The input given as an object may be the very one the call holds: the chat's record gets one of its own.)
        const text = asObject ? JSON.stringify(was) : String(was || "{}");
        const h = { name: c.name, items, rec, was: asObject ? JSON.parse(text) : was, asObject, raw: () => JSON.parse(text) };
        for (const x of items) x.o[x.k] = PASSWORD_MARK;
        write(h);
        held.set(c.id, h);
      }
    },
    /** A call's turn has come: its box is looked at, and a text that is no password goes back in. (A batch's: step by step, below.) */
    async settle(c) {
      const h = held.get(c.id);
      if (!h || c.name === "browser_batch") return;
      const is = await typesPassword(c.name, c.args, hubOf());
      if (is === false) { put(h, h.items[0], "plain"); held.delete(c.id); } else if (is === true) put(h, h.items[0], "password");
    },
    /** The text a call was given, for the browser alone; undefined when its input still holds it. */
    text: (c) => { const h = held.get(c.id); return h && c.name !== "browser_batch" ? h.items[0].text : undefined; },
    /** The same for one step of a batch, as it is about to run → its text, or undefined (put back into `input`). */
    async step(c, n, name, input) {
      const h = held.get(c.id), x = h && h.items.find((y) => y.step === n);
      // (A hook that put the steps in another order: no step gets another's text.)
      if (!x || x.tool !== name || x.ref !== String(input.ref || "") || input[x.k] !== PASSWORD_MARK) return undefined;
      const is = await typesPassword(name, input, hubOf());
      if (is === false) { put(h, x, "plain"); input[x.k] = x.real; return undefined; }
      if (is === true) put(h, x, "password");
      return x.text;
    },
    /** What the box turned out to be, when it could not be told before. */
    was(c, n, password) { const h = held.get(c.id), x = h && (c.name === "browser_batch" ? h.items.find((y) => y.step === n) : h.items[0]); if (x && !x.state) put(h, x, password ? "password" : "plain"); },
    /** The call is over: nothing of it is held any longer. */
    done(c) { held.delete(c.id); },
  };
}
