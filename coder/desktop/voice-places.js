// THE THREE PLACES' ICONS IN THE VOICE VIEW (2026-12-22; the new layout, on since 2026-12-23: one-view.js). The same three squares, in
// the same place on the screen, as in the window (coder/public/one-view.js, which has the same list: a test keeps them the same).
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.VoicePlaces = make(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LIST = [
    // (The Assistant's icon is a placeholder until it has its own.)
    { id: "assistant", name: "Assistant", icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/><path d="M19 16v4M17 18h4"/></svg>' },
    { id: "screen", name: "Screen control", icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' },
    { id: "coder", name: "Coder", icon: '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M30 34L14 50l16 16"/><path d="M42 70l16-40"/><path d="M66 70h20"/></svg>' },
  ];
  const html = (now) => LIST.map((p) => '<button type="button" class="plc" data-place="' + p.id + '"' + (p.id === now ? ' aria-current="page"' : "") + ' aria-label="' + p.name + '" data-tip="' + p.name + '">' + p.icon + "</button>").join("");
  return { LIST, html };
});
