// A small window's look as the browser drew it, to hold one window against another (team-windows-1231, windows-same-1231). `p`: a page or a frame.
/** Everything of its look that must be the same whatever is in it. */
export const look = (p, sel) => p.evaluate((q) => {
  const box = [...document.querySelectorAll(q)].pop(), s = getComputedStyle(box), r = box.getBoundingClientRect(), h = box.querySelector("h2"), hs = getComputedStyle(h), x = box.querySelector(".mks-r[data-x]"), xr = x && x.getBoundingClientRect(), veil = getComputedStyle(box.parentNode).backgroundColor;
  const b = [...box.querySelectorAll(".mks-end > button:not(.mks-af)")], btn = (e) => { const c = getComputedStyle(e); return [c.height, c.borderRadius, c.fontSize, c.fontWeight, c.backgroundColor, c.color, c.borderTopColor].join(" "); }, f = box.querySelector("input:not([type=file], [type=checkbox], [data-n], [data-f=x])"), fs = f && getComputedStyle(f), l = box.querySelector(".mks-fd > label"), ls = l && getComputedStyle(l);
  return { box: [r.width, s.padding, s.borderRadius, s.backgroundColor, s.boxShadow, s.color, s.fontSize, veil].join(" "), foot: Math.round(innerHeight - r.bottom), title: [hs.fontSize, hs.fontWeight, hs.letterSpacing, hs.wordSpacing, hs.lineHeight, hs.color].join(" "), x: x ? [xr.width, xr.height, r.right - xr.right, Math.round(xr.top - r.top)].join(" ") : "", main: btn(b.at(-1)), other: b.length > 1 ? btn(b[0]) : "", gap: b.length > 1 ? Math.round(b.at(-1).getBoundingClientRect().left - b.at(-2).getBoundingClientRect().right) : 0, end: Math.round(r.bottom - b.at(-1).getBoundingClientRect().bottom), right: Math.round(r.right - b.at(-1).getBoundingClientRect().right),
    field: f ? [fs.minHeight, fs.padding, fs.borderRadius, fs.backgroundColor, fs.color, fs.fontSize, fs.borderTopWidth].join(" ") : "", label: l ? [ls.fontSize, ls.fontWeight, ls.color, ls.marginBottom].join(" ") : "" };
}, sel);
export const still = (p) => p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect.getComputedTiming().iterations === Infinity));
/** The two looks, but only what both have. */
export const both = (a, b, but = []) => { const k = Object.keys(b).filter((n) => a[n] && b[n] && !but.includes(n)), pick = (o) => Object.fromEntries(k.map((n) => [n, o[n]])); return [pick(a), pick(b)]; };
/** What is outside the window or the screen, and the button that is alone on a row under another. */
export const outside = (p, sel) => p.evaluate((q) => {
  const w = [...document.querySelectorAll(q)].pop(), r = w.getBoundingClientRect(), shut = (e) => { for (let n = e.parentElement; n && n !== w; n = n.parentElement) if (getComputedStyle(n).overflowY !== "visible") return true; return false; };
  const out = [...w.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < r.left - 1 || b.right > r.right + 1 || (!shut(e) && b.bottom > r.bottom + 1)); }).map((e) => e.className || e.tagName), b = [...w.querySelectorAll(".mks-end > button")].map((e) => e.getBoundingClientRect()), rows = new Set(b.map((x) => Math.round(x.top))).size;
  if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight + 1) out.push("the window"); if (rows > 1 && (rows !== b.length || new Set(b.map((x) => Math.round(x.width))).size > 1)) out.push("a button alone"); return out;
}, sel);
