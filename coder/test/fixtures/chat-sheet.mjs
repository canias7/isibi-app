// "CHAT SETTINGS" ON A PHONE, FOR TESTS (2026-12-30; public/chat-box.js): what was a row of buttons under Coder's box is lines of one sheet.
/** Opens it, and one of its lines when `to` is given ("mode", "repo", "branch", "env", …). */
export async function sheet(p, to) { await p.click("#gfApp :is(#cdIn, #cdNlIn)"); await p.click("[data-cb-open]"); await p.waitForSelector(".cs"); if (to) { await p.click('.cs [data-to="' + to + '"]'); await p.waitForFunction((t) => !document.querySelector('.cs [data-to="' + t + '"]'), to); } await p.waitForTimeout(250); }
export async function shutSheet(p) { while (await p.$(".cs")) { await p.click(".cs-back"); await p.waitForTimeout(250); } }
/** What a line says at its right (one that only tells, like an open chat's branch, is no button). */
export async function line(p, to) { await sheet(p); const t = await p.evaluate((n) => { const l = [...document.querySelectorAll(".cs .cs-o")].find((e) => e.querySelector(".cs-n") && e.querySelector(".cs-n").firstChild.textContent.toLowerCase() === n); return l ? l.querySelector(".cs-v").textContent.trim() : null; }, to); await shutSheet(p); return t; }
