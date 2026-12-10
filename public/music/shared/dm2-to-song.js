/* ============================================================
   DM-2 → Song view.

   The DM-2 is a compiled Stave bundle with no export of any kind, so
   song-bridge.js (which catches WAV/MIDI downloads) never fires on it and a
   DM-2 beat had no way into the Song view. This adds a "→ Song" button beside
   the DM-2's transport. It reads the pattern straight off the grid (each step
   button is labelled "KICK step 1" and carries aria-pressed) and saves it as a
   real drum clip, the same kind the DM-1's own → Song button makes: it lands
   in the Drums lane and can be edited step by step there.

   DM-2 voices map onto the shared drum engine's rows; ride and crash are rows
   8 and 9 (DrumEngine.ALL_TRACKS), which the Song view now plays.

   Load after song-store.js, on the DM-2 page only.
   ============================================================ */
(function () {
  "use strict";
  if (!window.SongStore) return;

  // DM-2 label -> row in the shared drum engine (see drum-engine.js).
  var ROW = {
    "KICK": 0, "SNARE": 1, "CLAP": 2, "CLOSED HAT": 3, "OPEN HAT": 4,
    "LOW TOM": 5, "HIGH TOM": 6, "HI TOM": 6, "COWBELL": 7, "RIDE": 8, "CRASH": 9
  };
  var ROWS = 10, STEPS = 16;

  function readPattern() {
    var pattern = [];
    for (var r = 0; r < ROWS; r++) pattern.push(new Array(STEPS).fill(0));
    var seen = 0, unknown = {};
    document.querySelectorAll(".dm-step[aria-label]").forEach(function (b) {
      var m = /^(.+?) step (\d+)$/i.exec(b.getAttribute("aria-label") || "");
      if (!m) return;
      var row = ROW[m[1].trim().toUpperCase()];
      var step = parseInt(m[2], 10) - 1;
      if (row === undefined) { unknown[m[1]] = 1; return; }
      if (step < 0 || step >= STEPS) return;
      seen++;
      if (b.getAttribute("aria-pressed") === "true") pattern[row][step] = 1;
    });
    if (Object.keys(unknown).length) console.warn("dm2-to-song: no drum row for", Object.keys(unknown));
    return seen ? pattern : null;
  }

  var toast = null, toastTimer = 0;
  function say(html) {
    if (!toast) {
      toast = document.createElement("div");
      toast.setAttribute("role", "status");
      toast.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;" +
        "max-width:min(440px,calc(100vw - 32px));padding:11px 16px;border-radius:12px;background:rgba(14,11,24,.96);" +
        "border:1px solid rgba(167,139,250,.55);box-shadow:0 10px 34px rgba(0,0,0,.55);color:#efe9fb;" +
        "font:500 13px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center";
      document.body.appendChild(toast);
    }
    toast.innerHTML = html;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 6000);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  function send() {
    var pattern = readPattern();
    if (!pattern) { say("Couldn't read the DM-2 grid. Try again once it has loaded."); return; }
    if (!pattern.some(function (row) { return row.some(Boolean); })) {
      say("Add some steps before sending the beat to the Song view.");
      return;
    }
    var name = (window.prompt("Name this beat for the Song view:", SongStore.nextName("drum")) || "").trim();
    if (!name) return;                                      // cancelled
    var clip = SongStore.addClip("drum", name.slice(0, 40), { pattern: pattern, swing: 0 });
    if (!clip) { say("Couldn't save: the browser's storage is full."); return; }
    // Inside /music/dm1 the link must move the whole page, not the frame.
    var target = window.top !== window.self ? ' target="_top"' : "";
    say('"' + esc(clip.name) + '" is in the Song view\'s Beats. ' +
        '<a href="/music/song/index.html"' + target + ' style="color:#c4b5fd;font-weight:700">Open Song View →</a>');
  }

  function mount() {
    if (document.getElementById("dm2-to-song")) return true;
    var play = Array.prototype.find.call(document.querySelectorAll("button"), function (b) {
      return b.textContent.trim() === "PLAY";
    });
    if (!play || !play.parentElement) return false;
    var b = document.createElement("button");
    b.type = "button";
    b.id = "dm2-to-song";
    b.className = play.className;            // same look as the DM-2's own transport keys
    b.textContent = "→ SONG";
    b.title = "Send this beat to the Song view's Drums lane";
    b.addEventListener("click", send);
    play.parentElement.appendChild(b);
    return true;
  }

  // The bundle renders after this script runs, and may re-render: keep the
  // button present without polling forever.
  function start() {
    if (mount()) { /* keep watching in case React replaces the transport */ }
    new MutationObserver(function () { mount(); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
