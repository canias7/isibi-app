// THE PROFILE, ONE SOURCE (owner, 2026-12-12: "Change photo" and "Edit name" on Settings > Profile; the real picture
// shows wherever the account's avatar does). The sidebar footer, the Profile page and anything else that shows the
// account's avatar or name read it from here, and repaint on the window event 'gf-profile'.
//
//   window.gfProfile.get()            → { name, photoUrl, letter, email }   (now; photoUrl is a data: URL or '')
//   window.gfProfile.realName()       → the name they gave or signed in with, '' when there is only an email address
//   window.gfProfile.load()           → Promise of get(), after asking the account (once; again with load(true))
//   window.gfProfile.setName(s)       → Promise of { ok, error? }   ('' goes back to the sign-in name)
//   window.gfProfile.setPhoto(file)   → Promise of { ok, error? }   (cropped and resized to 256×256 here first)
//   window.gfProfile.removePhoto()    → Promise of { ok, error? }
//   window.gfProfile.avatarHTML(cls)  → '<span class="gf-pav …">' holding the photo, or the letter
//   window.gfProfile.paint(el)        → fills el (any element) with the photo or the letter
//   window 'gf-profile' event, detail = get(), after every change (optimistic ones and their undoing too)
//
// The photo is kept on this device too (localStorage, per email), so a local chat offline still shows it; a photo that
// can't load falls back to the letter.
(() => {
  const API = '/api/coder/profile';
  // (A team's place has its own: public/team-place.js.)
  const KEY = 'gf_profile_v1' + (window.Auth && window.Auth.team && window.Auth.team() ? '.' + window.Auth.team() : '');
  const SIZE = 256, MAX_BYTES = 60 * 1024;
  const A = () => window.Auth || {};
  const email = () => { try { return (A().email && A().email()) || ''; } catch (e) { return ''; } };
  const signinName = () => { try { return (A().name && A().name()) || ''; } catch (e) { return ''; } };
  let me = { name: '', photo: '', photoAt: 0 };
  let loaded = null;

  const readCache = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.email === email() ? c : null; } catch (e) { return null; } };
  const writeCache = () => { try { localStorage.setItem(KEY, JSON.stringify({ email: email(), name: me.name, photo: me.photo, photoAt: me.photoAt })); } catch (e) { /* full or private: the server keeps it */ } };
  { const c = readCache(); if (c) me = { name: String(c.name || ''), photo: String(c.photo || ''), photoAt: Number(c.photoAt) || 0 }; }

  function get() {
    const mail = email();
    const name = me.name || signinName() || mail.split('@')[0] || mail;
    return { name, photoUrl: /^data:image\/(jpeg|png|webp);base64,/.test(me.photo) ? me.photo : '', letter: ((name || mail)[0] || '?').toUpperCase(), email: mail };
  }
  const tell = () => { writeCache(); window.dispatchEvent(new CustomEvent('gf-profile', { detail: get() })); };

  async function ask(path, init) {
    const token = A().accessToken ? await A().accessToken() : null;
    if (!token) return { status: 401, data: { error: 'Sign in first.' } };
    let r;
    try { r = await fetch(API + path, { ...(init || {}), headers: { Authorization: 'Bearer ' + token, 'x-coder-proof': A().proof ? A().proof() : '', ...((init && init.headers) || {}) } }); }
    catch (e) { return { status: 0, data: { error: 'Coder could not be reached. Check your connection.' } }; }
    if (init && init.blob && r.ok) return { status: r.status, blob: await r.blob() };
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }
  const asDataUrl = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });

  function load(again) {
    if (loaded && !again) return loaded;
    loaded = (async () => {
      const r = await ask('');
      if (r.status !== 200 || !r.data || !r.data.ok) return get();
      me.name = String(r.data.name || '');
      if (!r.data.photo) { me.photo = ''; me.photoAt = 0; }
      else if (r.data.photoAt !== me.photoAt || !me.photo) {
        const p = await ask('/photo', { blob: true });
        if (p.status === 200 && p.blob) { try { me.photo = await asDataUrl(p.blob); me.photoAt = r.data.photoAt; } catch (e) { /* keeps the letter */ } }
      }
      tell();
      return get();
    })().catch(() => get());
    return loaded;
  }

  async function setName(s) {
    const name = String(s == null ? '' : s).trim();
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name)) return { ok: false, error: "The name can't have line breaks or control characters." };
    if ([...name].length > 40) return { ok: false, error: 'The name can be 40 characters at most.' };
    const was = me.name;
    me.name = name; tell();
    const r = await ask('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
    if (r.status === 200 && r.data && r.data.ok) { me.name = String(r.data.name || ''); tell(); return { ok: true }; }
    me.name = was; tell();
    return { ok: false, error: (r.data && r.data.error) || 'The name could not be saved.' };
  }

  // THE PICTURE, MADE SMALL HERE: the middle square, 256×256, as JPEG, kept under 60 KB.
  async function decode(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) { /* tries an <img> */ } }
    const url = await asDataUrl(file);
    return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('decode')); i.src = url; });
  }
  async function shrink(file) {
    const img = await decode(file);
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
    if (!w || !h) throw new Error('decode');
    const side = Math.min(w, h);
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
    for (const q of [0.86, 0.76, 0.64, 0.5, 0.36]) {
      const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
      if (b && b.size <= MAX_BYTES) return b;
    }
    throw new Error('big');
  }
  async function setPhoto(file) {
    if (!file || !/^image\//.test(file.type || '')) return { ok: false, error: 'Pick a picture (JPEG, PNG or WebP).' };
    let small;
    try { small = await shrink(file); } catch (e) { return { ok: false, error: "That picture couldn't be read. Try a JPEG or PNG." }; }
    const was = { photo: me.photo, photoAt: me.photoAt };
    me.photo = await asDataUrl(small); tell();
    const r = await ask('/photo', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: small });
    if (r.status === 200 && r.data && r.data.ok) { me.photoAt = r.data.photoAt; tell(); return { ok: true }; }
    me.photo = was.photo; me.photoAt = was.photoAt; tell();
    return { ok: false, error: (r.data && r.data.error) || 'The photo could not be saved.' };
  }
  async function removePhoto() {
    const was = { photo: me.photo, photoAt: me.photoAt };
    me.photo = ''; me.photoAt = 0; tell();
    const r = await ask('/photo', { method: 'DELETE' });
    if (r.status === 200 && r.data && r.data.ok) return { ok: true };
    me.photo = was.photo; me.photoAt = was.photoAt; tell();
    return { ok: false, error: (r.data && r.data.error) || 'The photo could not be removed.' };
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function avatarHTML(cls) {
    const p = get();
    return '<span class="gf-pav' + (cls ? ' ' + esc(cls) : '') + (p.photoUrl ? ' gf-pav-has' : '') + '" data-gf-letter="' + esc(p.letter) + '" aria-hidden="true">' +
      (p.photoUrl ? '<img class="gf-pav-img" src="' + esc(p.photoUrl) + '" alt="">' : esc(p.letter)) + '</span>';
  }
  function paint(el) {
    if (!el) return;
    const p = get();
    el.dataset.gfLetter = p.letter;
    el.classList.toggle('gf-pav-has', !!p.photoUrl);
    if (p.photoUrl) { const i = document.createElement('img'); i.className = 'gf-pav-img'; i.alt = ''; i.src = p.photoUrl; el.replaceChildren(i); }
    else el.textContent = p.letter;
  }
  // A PHOTO THAT CAN'T LOAD shows the letter instead (wherever it was drawn).
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.classList.contains('gf-pav-img')) return;
    const box = t.parentElement;
    if (box) { box.classList.remove('gf-pav-has'); box.textContent = box.dataset.gfLetter || get().letter; }
  }, true);

  window.gfProfile = { realName: () => me.name || signinName(), get, load, setName, setPhoto, /** A picture made small and square, as a data: address (a team's logo). */ square: async (f) => asDataUrl(await shrink(f)), removePhoto, avatarHTML, paint };
})();
