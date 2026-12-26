// THE THREE PLACES' ICONS IN THE VOICE VIEW (2026-12-22; the new layout, on since 2026-12-23: one-view.js). The same three squares, in
// the same place on the screen, as in the window (coder/public/one-view.js, which has the same list: a test keeps them the same).
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.VoicePlaces = make(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LIST = [
    { id: "assistant", name: "Mates", icon: '<svg viewBox="-.5 -.5 13 13" aria-hidden="true"><path class="gg-body" d="M6 0h2v1.03h-2zM5 1h2v1.03h-2zM4 2h4v1.03h-4zM2 3h8v1.03h-8zM1 4h10v1.03h-10zM1 5h10v1.03h-10zM1 6h10v1.03h-10zM1 7h10v1.03h-10zM0 8h12v1.03h-12zM0 9h12v1.03h-12zM0 10h2v1.03h-2zM3 10h4v1.03h-4zM8 10h4v1.03h-4zM4 11h2v1.03h-2zM9 11h2v1.03h-2z"/><path class="gg-white" d="M3 5h2v1.03h-2zM7 5h2v1.03h-2zM3 6h2v1.03h-2zM7 6h2v1.03h-2z"/></svg>' },
    { id: "screen", name: "Screen control", icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/></svg>' },
    { id: "coder", name: "Coder", icon: '<svg viewBox="-.5 -.5 13 13" aria-hidden="true"><path class="gg-body" d="M1 1h10v1.03h-10zM0 2h12v1.03h-12zM0 3h12v1.03h-12zM0 4h12v1.03h-12zM0 5h12v1.03h-12zM0 6h12v1.03h-12zM0 7h12v1.03h-12zM0 8h12v1.03h-12zM0 9h12v1.03h-12zM0 10h12v1.03h-12zM1 11h10v1.03h-10z"/><path class="gg-white" d="M3 3h1v1.03h-1zM7 3h1v1.03h-1zM2 4h1v1.03h-1zM7 4h1v1.03h-1zM1 5h1v1.03h-1zM6 5h1v1.03h-1zM2 6h1v1.03h-1zM5 6h1v1.03h-1zM3 7h1v1.03h-1zM5 7h1v1.03h-1zM8 7h3v1.03h-3z"/></svg>' },
  ];
  const html = (now) => LIST.map((p) => '<button type="button" class="plc" data-place="' + p.id + '"' + (p.id === now ? ' aria-current="page"' : "") + ' aria-label="' + p.name + '" data-tip="' + p.name + '">' + p.icon + "</button>").join("");
  return { LIST, html };
});
