// A PICTURE OR A VIDEO MATE MADE, IN ITS CHAT (2026-12-25; container/gloopy-media.mjs): it floats under Mate's words, with its
// name and Download. A click on a picture opens it whole; a video plays in place. The file comes from a signed address of this site,
// asked for once and again only when it has run out. window.gfMade.html(event, api) → the chat's own html (coder.js).
(function () {
  'use strict';
  const got = new Map(); // (file id → { url, until } | { wait } | { gone })
  const LIVES = 9 * 60 * 1000;
  function look(id, api, again) {
    const x = got.get(id);
    if (x && !again && (x.wait || x.gone || x.url)) return x;
    const w = { wait: true }; got.set(id, w);
    queueMicrotask(async () => {
      let r = null;
      try { r = await api.call('/projects/' + encodeURIComponent(api.chat) + '/files/' + encodeURIComponent(id) + '/view'); } catch { r = null; }
      got.set(id, r && r.status === 200 && r.data && r.data.url ? { url: r.data.url, until: Date.now() + LIVES } : { gone: r && r.status === 404 ? 'file' : 'net' });
      api.draw();
    });
    return w;
  }
  function html(e, api) {
    const esc = api.esc, id = String(e.id || ''), name = String(e.name || (e.made === 'video' ? 'video.mp4' : 'picture')), video = e.made === 'video';
    const x = look(id, api, false), says = esc(String(e.prompt || name).slice(0, 300));
    const inner = x.wait ? '<span class="cd-made-ph' + (video ? ' is-video' : '') + '" role="status" aria-label="Loading"></span>'
      : x.gone ? '<span class="cd-made-gone">' + (x.gone === 'file' ? 'This ' + (video ? 'video' : 'picture') + ' is no longer kept.' : 'This ' + (video ? 'video' : 'picture') + ' could not be loaded. <button type="button" class="cd-made-b" data-made-again="' + esc(id) + '">Try again</button>') + '</span>'
      : video ? '<video class="cd-made-v" controls playsinline preload="metadata" src="' + esc(x.url) + '" aria-label="' + says + '" data-made="' + esc(id) + '"></video>'
      : '<button type="button" class="cd-made-p" data-file-view="' + esc(id) + '" data-file-name="' + esc(name) + '" aria-label="See it full size"><img src="' + esc(x.url) + '" alt="' + says + '" data-made="' + esc(id) + '"></button>';
    return '<div class="cd-made" id="cdMade-' + esc(id) + '">' + inner + (x.gone === 'file' ? '' : '<div class="cd-made-l"><span>' + esc(name) + '</span><button type="button" class="cd-made-b" data-file-get="' + esc(id) + '" data-file-name="' + esc(name) + '">Download</button></div>') + '</div>';
  }
  let last = null;
  // (A signed address that ran out while the chat stayed open: a new one, once.)
  document.addEventListener('error', (ev) => {
    const id = ev.target && ev.target.dataset && ev.target.dataset.made, x = id && got.get(id);
    if (!x || !last) return;
    if (x.url && x.until < Date.now()) look(id, last, true); else got.set(id, { gone: 'net' });
    last.draw();
  }, true);
  document.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest && ev.target.closest('[data-made-again]');
    if (b && last) { look(b.dataset.madeAgain, last, true); last.draw(); }
  });
  window.gfMade = { html: (e, api) => { last = api; return html(e, api); } };
})();
