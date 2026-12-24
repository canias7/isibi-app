// GLOOPY'S CHATS (2026-12-24): an account has several, as Coder does, and they all share its one computer: one work folder,
// one memory, one browser with its sign-ins. Each chat has a record, a conversation and cards of its own.
//
// ONE AT A TIME: the browser has one screen and the work folder is shared, so one chat works at a time; a message sent in
// another waits its turn and goes out by itself, in the order asked. (The reference gives each of its agents a screen, and
// one task at a time on each screen.)

/** The first chat, there from the start; also the name of what the chats share (the work folder, the memory). */
export const GLOOPY_ID = "gloopy-main";
/** (Coder's own chats end in 8 letters and digits, so none ever looks like one.) */
export const GLOOPY_CHAT_ID = /^gloopy-(?:main|chat-[0-9a-f]{12})$/;
export const newGloopyChatId = () => "gloopy-chat-" + crypto.randomUUID().replace(/-/g, "").slice(-12);
/** Where a chat's files and memory are: Gloopy's chats share one place. */
export const placeOf = (project) => (GLOOPY_CHAT_ID.test(String(project)) ? GLOOPY_ID : project);
/** What a card says when the browser it was about has been used by another chat since. */
export const BROWSER_MOVED = "Gloopy used its browser in another chat after this card, so its page is not open any more";
