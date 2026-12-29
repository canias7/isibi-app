import { settled } from "../phone-site.mjs";

/** A phone opens on New chat (2026-12-25): from there to a chat of Coder's menu, as a person goes (`id`: which; none: the newest). Does nothing on a computer. */
export async function openChat(p, id = "") {
  if (!(await p.evaluate(() => innerWidth <= 760))) return;
  await p.waitForSelector("#gfApp #cdMenu", { timeout: 15000 }); await p.click("#gfApp #cdMenu");
  await p.click("#gfRecents " + (id ? '.gf-item[data-chat="' + id + '"]' : ".gf-item[data-chat]"));
  await p.waitForFunction(() => !window.gfPhoneUI.listOpen()); await settled(p); // (it has slid in: phone-motion.js)
}
