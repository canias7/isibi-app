// ONE CHAT LOOK ON PHONES (2026-12-30; chat-look.css): Coder's chat and the Mates' look the same at a phone's width.
//   window.gfChatLook.say(html, writing)   an answer's words in bubbles; code, tables and pictures between them keep the chat's whole width.
//                                          `writing`: it is still coming, so there is a bubble before its first word too.
(function () {
  'use strict';
  const KEPT = new Map(), WORDS = /^(P|UL|OL|LI|DL|H[1-6]|BLOCKQUOTE|HR|A|B|I|EM|STRONG|CODE|SPAN|BR|DEL|SUB|SUP)$/;
  /** Only a picture in it: it is shown as one, not as words. */
  const pic = (n) => !!n.querySelector('img') && !n.textContent.trim();
  function split(html) {
    const t = document.createElement('template'), out = document.createElement('template'); let say = null; t.innerHTML = html;
    for (const n of [...t.content.childNodes]) {
      if (n.nodeType !== 1 && !String(n.nodeValue || '').trim()) continue;
      if (n.nodeType === 1 && (!WORDS.test(n.tagName) || pic(n))) { say = null; out.content.append(n); continue; }
      if (!say) { say = document.createElement('div'); say.className = 'cl-say'; out.content.append(say); }
      say.append(n);
    }
    return out.innerHTML;
  }
  function say(html, writing) {
    if (writing) return split(html) || '<div class="cl-say"></div>'; // (its words change all the time: not kept)
    let h = KEPT.get(html); if (h === undefined) { h = split(html); if (KEPT.size > 400) KEPT.clear(); KEPT.set(html, h); } return h;
  }
  window.gfChatLook = { say };
})();
