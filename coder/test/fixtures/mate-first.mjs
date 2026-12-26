// THE STARTING MATE'S OWN EMPTY CHAT (2026-12-26): with no Mates yet the tab shows "Create your first Mate" (public/gloopys.js,
// `first`; mates-shell-1226.test.mjs), so a test about that empty chat opens it by name, as a link to it does.

/** Mates is open (its first screen or a chat): the chat `id` is then open in it. */
export async function openFirst(p, id = "gloopy-main") {
  await p.waitForSelector("#gfGloopyApp.gls :is(#cdForm, .gls-start)", { state: "attached" });
  await p.evaluate((i) => { const S = window.GloopyView._state; if (!S.project || S.project.id !== i) window.GloopyView.show(i); }, id);
  await p.waitForFunction((i) => (window.GloopyView._state.project || {}).id === i, id); await p.waitForSelector("#gfGloopyApp.gls #cdForm");
}
