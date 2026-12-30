// HOW LEVEL A CHAT'S LOGOS ARE (2026-12-30), measured in the page: for each logo beside a message, what comes first there and how many px the
// logo's middle is from the middle of its first line of words (or, for a block with no such line of its own, the logo's top from its top).
export const level = (p, A) => p.evaluate((A) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const line = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (!n.data.trim() || !vis(n.parentElement) || getComputedStyle(n.parentElement).position === "absolute") continue; const g = document.createRange(), i = n.data.search(/\S/); g.setStart(n, i); g.setEnd(n, i + 1); const r = g.getBoundingClientRect(); if (r.height > 1) return r; } return null; };
  const out = [];
  for (const l of document.querySelectorAll(A + ".cd-thread :is(.cd-uav, .cd-peer-av, .cd-aav, .mg-face)")) {
    const face = l.matches(".cd-aav, .mg-face, .cd-peer-av") ? l.querySelector(".cl-tile") || l.querySelector(".gls-g") || l.querySelector("svg") : l; if (!face || !vis(face) || getComputedStyle(face).visibility === "hidden") continue; const f = face.getBoundingClientRect(), mine = l.matches(".cd-uav, .cd-peer-av");
    let b = mine ? l.parentElement.querySelector(".cd-bubble") || l.parentElement.firstElementChild : l.matches(".mg-face") ? l.nextElementSibling.querySelector(".cd-ai") || l.nextElementSibling : l.nextElementSibling; if (!b) continue;
    let k = b; if (b.matches(".cd-ai")) { k = [...b.children].find(vis) || b; if (k.matches(".cl-say")) k = [...k.children].find(vis) || k; }
    const block = !mine && (k.matches(".cd-pre, .cd-table, .cd-filecard-inline, img") || !!(b.matches(".cd-secret, .cd-ask, .cd-todo, .cd-paused, .cd-perm:not(.gf-askc)"))), t = block ? null : line(k.querySelector(".gf-askc-q") || k) || (k.querySelector(".mg-dotsb") || { getBoundingClientRect: () => null }).getBoundingClientRect(), r = (block ? k : b).getBoundingClientRect();
    out.push({ who: mine ? "you" : "it", first: (k.className || k.tagName).toString().split(" ")[0] || k.tagName, off: +(t ? f.top + f.height / 2 - (t.top + t.height / 2) : f.top - r.top).toFixed(2), block, one: t && b.matches(".cd-bubble") && r.height < 50 ? +(f.top + f.height / 2 - (r.top + r.height / 2)).toFixed(2) : null });
  }
  return out;
}, A);
