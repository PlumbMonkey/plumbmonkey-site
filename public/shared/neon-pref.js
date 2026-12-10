/* ============================================================
   The neon cursor, as a visitor's choice.

   /neon-cursor.js (the ribbon-and-orb trail) used to switch itself on for
   two pages only. It is now an option, off by default, switched from the home
   page and remembered on this device. When it is on it replaces the pointer:
   the arrow is hidden on mouse and trackpad screens, and the orb is the
   pointer. It runs on every page that loads this file: the site's own pages
   (through the root layout) and the 3D rooms and instruments (through
   room-menu.js and studio-nav.js).

   It stays off, and the arrow stays, for anyone with reduced motion set:
   NeonCursor.init() declines then, and an invisible pointer with no trail
   would leave nothing to aim with.

   window.PMNeon = { on(), set(bool) }; a change fires "pm-neon-change" and is
   picked up by other open tabs through the storage event.
   ============================================================ */
(function () {
  if (window.PMNeon) return;
  var KEY = 'pm.neonCursor';
  var STYLE_ID = 'pm-neon-style';

  function read() { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } }

  /* A <style> of its own, added and removed whole. Not a class on <html>:
     React owns that element's attributes on the site's pages, and a class
     added before it hydrates is a mismatch it reports. */
  function hideArrow(hide) {
    var el = document.getElementById(STYLE_ID);
    if (hide && !el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      // Fine pointers only: a phone has no arrow to hide.
      el.textContent = '@media (pointer: fine) { *, *::before, *::after { cursor: none !important; } }';
      document.head.appendChild(el);
    } else if (!hide && el) {
      el.remove();
    }
  }

  var loading = null;
  function load() {
    if (window.NeonCursor) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = '/neon-cursor.js';
      s.async = true;
      s.dataset.neonCursor = 'true';
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
    return loading;
  }

  function apply(on) {
    if (!on) {
      if (window.NeonCursor) window.NeonCursor.destroy();
      hideArrow(false);
      return;
    }
    load().then(function () {
      if (!read()) return;                       // switched off while loading
      window.NeonCursor.init();
      // Only hide the arrow once the trail really exists.
      hideArrow(!!document.getElementById('neonCursorCanvas'));
    }).catch(function () { hideArrow(false); });
  }

  window.PMNeon = {
    on: read,
    set: function (on) {
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
      apply(on);
      window.dispatchEvent(new CustomEvent('pm-neon-change', { detail: { on: !!on } }));
    },
  };

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) {
      apply(read());
      window.dispatchEvent(new CustomEvent('pm-neon-change', { detail: { on: read() } }));
    }
  });

  function start() { if (read()) apply(true); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
