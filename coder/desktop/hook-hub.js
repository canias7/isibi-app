// ONE LOW-LEVEL KEY AND MOUSE WATCHER, SHARED (2026-12-17): voice mode's key (voice-key.js) and computer control (the person
// moving the mouse takes over; Esc twice stops) both listen to uiohook-napi, which runs once per app. Each user starts and stops
// it; it really stops only when no one needs it. Nothing is kept or sent: the events are looked at and dropped.
"use strict";

function makeHookHub(load) {
  let hook = null, users = 0, running = false;
  const get = () => hook || (hook = load().uIOhook);
  return {
    uIOhook: {
      on(ev, fn) { get().on(ev, fn); },
      removeListener(ev, fn) { if (hook) hook.removeListener(ev, fn); },
      start() { const h = get(); users++; if (!running) { try { h.start(); running = true; } catch (e) { users--; throw e; } } },
      stop() { users = Math.max(0, users - 1); if (!users && running && hook) { try { hook.stop(); } catch { /* gone */ } running = false; } },
    },
    running: () => running,
    users: () => users,
  };
}

module.exports = { makeHookHub };
