// A LIVE TEST'S ANSWER PASSED ON AS IT ARRIVES (2026-12-22). The live tests used to hold each of xAI's answers back until it was
// whole, so Coder's own watch over a silent answer (coder-model.mjs) saw nothing of it, and a turn that never ended left no trace.
// Now the bytes go on as they come, as Coder's Worker passes them; `onEnd(text, { headersMs, gapMs, cut })` gets the whole text
// after the last byte and before Coder sees the end, or what had come when Coder gave the answer up (`cut`).
export async function passOn(asking, onEnd) {
  const t0 = Date.now(), r = await asking, headersMs = Date.now() - t0;
  const dec = new TextDecoder(), reader = r.body.getReader();
  let text = "", last = Date.now(), gapMs = 0, said = false;
  const end = (cut) => { if (said) return; said = true; onEnd(text, { headersMs, gapMs, cut, ok: r.ok, status: r.status }); };
  const body = new ReadableStream({
    async pull(c) {
      try {
        const { value, done } = await reader.read();
        gapMs = Math.max(gapMs, Date.now() - last); last = Date.now();
        if (done) { end(false); c.close(); return; }
        text += dec.decode(value, { stream: true }); c.enqueue(value);
      } catch (e) { end(true); c.error(e); }
    },
    cancel(why) { end(true); return reader.cancel(why); },
  });
  return new Response(body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json" } });
}
