// WHAT IS ASKED OF A MACHINE ONLY TO LOOK, OR THAT MEANS NOTHING WHEN IT IS NOT RUNNING (2026-12-24): the answer given in its
// place, so a look never wakes a sleeping computer (host/server.mjs) nor starts a chat's service (coder-hub.mjs).
export const QUIET = Object.freeze({
  "GET /state": (u) => ({ running: false, events: [], next: Math.max(0, Number(u.searchParams.get("since")) || 0), asleep: true }),
  "GET /busy": () => ({ busy: false, working: 0, unsaved: 0, asleep: true }),
  "GET /bgstate": () => ({ running: false, background: [], asleep: true }),
  "GET /gloopy/screen": () => ({ asleep: true }),
  "POST /stop": () => ({ ok: true, running: false, asleep: true }),
  "POST /claim": () => ({ ok: false, asleep: true }),
  "POST /queue": () => ({ ok: false, asleep: true }),
  "POST /network": () => ({ ok: true, applied: false, asleep: true }),
  "POST /gloopy/route": () => ({ ok: true, route: false, asleep: true }),
});
/** A chat on a Coder machine: /c/<chat>/<path>. */
export const CHAT_PATH = /^\/c\/([a-z0-9][a-z0-9-]{2,40})(\/.*)$/;
/**
 * The quiet answer to `method path`, or null when the machine itself must answer. A Coder machine's own two: /drop (its files
 * go when it is next awake) and /disk.
 */
export function quietOf(method, path) {
  const chat = CHAT_PATH.exec(path);
  if (chat) return QUIET[method + " " + chat[2]] || null;
  if (method + " " + path === "POST /drop") return () => ({ ok: false, asleep: true });
  if (method + " " + path === "GET /disk") return () => ({ asleep: true });
  return QUIET[method + " " + path] || null;
}
