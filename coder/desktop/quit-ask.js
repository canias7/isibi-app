// QUITTING WHILE CODER WORKS (2026-12-22): "Coder is still working. Quit anyway?", before anything is stopped. main.js asks here for
// every way that ends the work; this file knows when to ask, what to say, and when the question goes away by itself.
//   may()      → whether anything could be working, known at once (nothing: no question and no wait)
//   working()  → how many chats are working now; it always answers, within a moment (local.js working)
//   show(o)    → the message box, { response }; o.signal takes it away
//   front()    → a second try to quit while the question is open brings it to the front, never a second one
"use strict";

const KEEP = 0, QUIT = 1, EVERY = 1000;
const quitWords = (n) => ({ message: (n > 1 ? n + " chats are still working." : "Coder is still working.") + " Quit anyway?", buttons: ["Keep working", "Quit"], defaultId: KEEP, cancelId: KEEP });

function makeQuitAsk({ may, working, show, front = () => {}, every = EVERY }) {
  let open = null;
  const count = async () => { try { return Number(await working()) || 0; } catch { return 0; } };
  async function run(me) {
    const n = await count();
    if (!n || me.gone.signal.aborted) return true;
    // (The work ended while the question was open: it goes, and the app quits, as asked. Seen twice, so not between two turns.)
    let none = 0, timer = null, over = false;
    const look = async () => { none = (await count()) ? 0 : none + 1; if (over) return; if (none >= 2) me.gone.abort(); else timer = setTimeout(look, every); };
    timer = setTimeout(look, every);
    me.shown = true;
    let r = null;
    // (No question could be shown: the app still quits.)
    try { r = await show({ type: "warning", ...quitWords(n), signal: me.gone.signal }); } catch { r = null; }
    over = true; clearTimeout(timer);
    return !r || me.gone.signal.aborted || r.response === QUIT;
  }
  return {
    may: () => { try { return !!may(); } catch { return false; } },
    /** → true: go on and quit; false: keep working. Asked again while it is open: the same answer for both. */
    ask() {
      if (open) { if (open.shown) front(); return open.said; }
      if (!this.may()) return Promise.resolve(true);
      const me = open = { gone: new AbortController(), shown: false };
      me.said = run(me).finally(() => { if (open === me) open = null; });
      return me.said;
    },
    isOpen: () => !!open,
    /** The computer shuts down, or the system ends the app: the question goes and the app quits. */
    end() { if (open) open.gone.abort(); },
  };
}

module.exports = { makeQuitAsk, quitWords, KEEP, QUIT };
