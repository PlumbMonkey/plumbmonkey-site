// ============================================================
// GHOST CIRCUIT — Song bridge for the compiled instruments
// SY-1, SY-2 and DM-2 are prebuilt apps with their own WAV/MIDI export but no
// link to the Song view. This script watches for those exports: when one of
// them saves a .wav or .mid, a small card offers "Send to Song", which adds it
// to the shared clip library (audio → Vocals & audio lane, MIDI → a riff).
// The download itself still happens as normal. Needs song-store.js first.
// ============================================================

(function () {
  if (!window.SongStore) return;
  const blobs = new Map();          // object URL -> Blob, so revoking doesn't lose it
  const origCreate = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    const url = origCreate(obj);
    if (obj instanceof Blob) {
      blobs.set(url, obj);
      if (blobs.size > 40) blobs.delete(blobs.keys().next().value);
    }
    return url;
  };

  const SENDABLE = /\.(wav|mid|midi|mp3|ogg|flac|m4a)$/i;
  function caught(a) {
    const name = a.getAttribute('download');
    const blob = blobs.get(a.href);
    if (name && blob && SENDABLE.test(name)) setTimeout(() => offer(blob, name), 0);
  }
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { caught(this); return origClick.apply(this, arguments); };
  const origDispatch = HTMLAnchorElement.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (ev) {
    if (ev && ev.type === 'click') caught(this);
    return origDispatch.apply(this, arguments);
  };

  // ---------- The offer card ----------
  let card = null, hideTimer = null;
  function style() {
    const css = document.createElement('style');
    css.textContent = `
      .gc-bridge{position:fixed;right:16px;bottom:16px;z-index:2147483000;max-width:320px;
        background:#14121f;color:#ede9fe;border:1px solid #7c3aed;border-radius:12px;
        box-shadow:0 10px 30px rgba(0,0,0,.5);padding:12px 14px;font:13px/1.4 system-ui,sans-serif}
      .gc-bridge b{color:#c4b5fd}
      .gc-bridge .row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
      .gc-bridge button,.gc-bridge a{font:inherit;border-radius:8px;padding:6px 10px;cursor:pointer;
        border:1px solid #7c3aed;background:#7c3aed;color:#fff;text-decoration:none}
      .gc-bridge button.ghost{background:transparent;color:#c4b5fd}
      .gc-bridge a{background:transparent;color:#c4b5fd}`;
    document.head.appendChild(css);
  }
  function show(html, buttons, ms) {
    if (!card) { style(); card = document.createElement('div'); card.className = 'gc-bridge'; card.setAttribute('role', 'status'); document.body.appendChild(card); }
    card.innerHTML = html + '<div class="row"></div>';
    const row = card.querySelector('.row');
    buttons.forEach(b => row.appendChild(b));
    card.style.display = '';
    clearTimeout(hideTimer);
    if (ms) hideTimer = setTimeout(close, ms);
  }
  function close() { if (card) card.style.display = 'none'; }
  function button(label, fn, ghost) {
    const b = document.createElement('button');
    b.textContent = label;
    if (ghost) b.className = 'ghost';
    b.addEventListener('click', fn);
    return b;
  }
  function songLink() {
    const a = document.createElement('a');
    a.href = '/music/song/index.html';
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Open Song view ↗';
    return a;
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function offer(blob, name) {
    const midi = /\.midi?$/i.test(name);
    show(`Saved <b>${esc(name)}</b>. Add it to the Song view as ${midi ? 'a beat or riff' : 'an audio clip'}?`, [
      button('→ Send to Song', async () => {
        show('Sending…', [], 0);
        try {
          const clip = await SongStore.importFile(blob, name);
          show(`<b>${esc(clip.name)}</b> is in the Song view's clip library.`, [songLink(), button('Close', close, true)], 9000);
        } catch (err) {
          const why = String(err && err.message);
          show(why === 'no-notes' ? 'That MIDI file has no notes to send.'
            : why === 'storage-full' ? 'Browser storage is full — delete some clips in the Song view.'
            : 'Could not read that file.', [button('Close', close, true)], 7000);
        }
      }),
      button('Not now', close, true)
    ], 20000);
  }
})();
