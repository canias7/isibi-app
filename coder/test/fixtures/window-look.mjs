// A small window's look as the browser drew it, to hold one window against another (team-windows-1231, windows-same-1231, windows-mates-1231). `p`: a page or a frame.
/** Everything of its look that must be the same whatever is in it. */
export const look = (p, sel) => p.evaluate((q) => {
  const box = [...document.querySelectorAll(q)].pop(), s = getComputedStyle(box), r = box.getBoundingClientRect(), h = box.querySelector("h2"), hs = getComputedStyle(h), x = box.querySelector(".mks-r[data-x]"), xr = x && x.getBoundingClientRect(), veil = getComputedStyle(box.parentNode).backgroundColor;
  const b = [...box.querySelectorAll(".mks-end > button:not(.mks-af)")], btn = (e) => { const c = getComputedStyle(e); return [c.height, c.borderRadius, c.fontSize, c.fontWeight, c.backgroundColor, c.color, c.borderTopColor].join(" "); }, f = box.querySelector("input:not([type=file], [type=checkbox], [type=radio], [data-n], [data-f=x])"), fs = f && getComputedStyle(f), l = box.querySelector(".mks-fd > label, .gls-l"), ls = l && getComputedStyle(l);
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

/** A computer and a phone, light and dark. */
export const LOOKS = [[false, false], [false, true], [true, false], [true, true]], named = (phone, dark) => (phone ? "phone" : "web") + (dark ? "-dark" : "");
const kept = {};
/** New skill as it is, with "Are you sure"'s white button (New skill has one button on the right). `open`: mate-skills-open.mjs's. `.ask`: "Are you sure" itself. */
export async function newSkill(open, phone, dark) {
  const n = named(phone, dark); if (kept[n]) return kept[n]; const { p, end } = await open({ phone, dark });
  await p.click(".mks-new"); await p.waitForSelector(".mks-veil.is-new .mks-box"); await still(p); const full = await look(p, ".mks-box"); await p.keyboard.press("Escape"); await p.waitForSelector(".mks-veil", { state: "detached" });
  await p.evaluate(() => { void window.MateSkills.ui.ask("Delete this?", "It goes away for good.", "Yes", "Cancel"); }); await p.waitForSelector(".mks-veil.is-ask"); await still(p); const ask = await look(p, ".mks-box"); await end();
  full.other = ask.other; full.gap = ask.gap; if (!phone) delete full.foot; return (kept[n] = Object.assign(full, { ask }));
}
/** The window `sel` is drawn as New skill's (`ref`), and all of it is inside. */
export const same = async (assert, p, sel, ref, tag, but) => { await still(p); const l = await look(p, sel), [a, b] = both(l, { ...ref, ask: undefined }, but); assert.deepEqual(a, b, tag); assert.ok(l.x, tag + ": the X"); assert.deepEqual(await outside(p, sel), [], tag + ": inside"); };
