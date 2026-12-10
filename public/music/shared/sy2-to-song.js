/* ============================================================
   SY-2 → Song view.

   The SY-2 is a compiled Stave bundle with no recorder and no export, so a
   riff played on it could not reach the Song view. This adds two keys beside
   its keyboard:

     ● REC    starts capturing what you play; press again to stop.
     → SONG   names the take and saves it as a synth clip (a "riff"), which
              the Song view places in Bass, Chords or Melody.

   What is captured:
     · notes from the on-screen keys, whether clicked, tapped or played from
       the computer keyboard (keyboard-performance.js presses the same keys),
       read from the key's "pressed" class, transposed by the Octave knob;
     · notes from a MIDI keyboard, if SY-2 already has MIDI access, read by
       listening to the same device (the bundle's own handler is untouched);
     · the sound: waveform, filter, envelope and effects, read from SY-2's
       controls when the take is sent.

   The Song view's synth is simpler than the SY-2 (one oscillator, filter,
   envelope and the main effects), so the notes and timing are exact and the
   tone is the nearest it can make. The take starts on its first note.

   Load after song-store.js, on the SY-2 page only.
   ============================================================ */
(function () {
  "use strict";
  if (!window.SongStore) return;

  // SY-2's keyboard: one octave and a top C, C4 (60) to C5 (72), in order.
  var KEY_MIDI = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72];
  var WAVES = ["sine", "sawtooth", "square", "triangle"];   // SY-2's Shape order

  var recording = false, t0 = 0, held = {}, take = [], lastOctave = 0;
  var midiInputs = [], tick = 0;
  var recBtn, sendBtn, status;

  function now() { return performance.now() / 1000; }

  function octave() {
    var k = document.querySelector('[role=slider][aria-label="Octave"]');
    if (k) lastOctave = Math.round(Number(k.getAttribute("aria-valuenow")) || 0);
    return lastOctave;
  }

  function noteOn(id, midi) {
    if (!recording || held[id]) return;
    held[id] = { midi: Math.min(127, Math.max(0, midi)), on: now() };
  }
  function noteOff(id) {
    var h = held[id];
    if (!h) return;
    delete held[id];
    take.push({ midi: h.midi, on: h.on, off: Math.max(now(), h.on + 0.05) });
    paint();
  }

  // On-screen keys: watch their class for "pressed".
  function watchKeys() {
    var kb = document.querySelector(".keyboard");
    if (!kb || kb.dataset.sy2Watched) return !!kb;
    kb.dataset.sy2Watched = "1";
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.attributeName !== "class") return;
        var keys = Array.prototype.slice.call(kb.querySelectorAll("button"));
        var i = keys.indexOf(m.target);
        if (i < 0 || KEY_MIDI[i] === undefined) return;
        var id = "key-" + i;
        if (m.target.classList.contains("pressed")) noteOn(id, KEY_MIDI[i] + octave() * 12);
        else noteOff(id);
      });
    }).observe(kb, { attributes: true, attributeFilter: ["class"], subtree: true });
    return true;
  }

  // A MIDI keyboard: only if the visitor already granted SY-2 MIDI access,
  // so recording never raises a permission prompt of its own.
  function onMidi(e) {
    var s = e.data[0] & 0xf0, n = e.data[1], v = e.data[2];
    if (s === 0x90 && v > 0) noteOn("midi-" + n, n + octave() * 12);
    else if (s === 0x80 || (s === 0x90 && v === 0)) noteOff("midi-" + n);
  }
  function listenMidi() {
    if (!navigator.requestMIDIAccess || !navigator.permissions) return;
    navigator.permissions.query({ name: "midi" }).then(function (p) {
      if (p.state !== "granted" || !recording) return;
      return navigator.requestMIDIAccess().then(function (access) {
        access.inputs.forEach(function (input) {
          input.addEventListener("midimessage", onMidi);
          midiInputs.push(input);
        });
      });
    }).catch(function () { /* no MIDI here: keys still record */ });
  }
  function stopMidi() {
    midiInputs.forEach(function (i) { i.removeEventListener("midimessage", onMidi); });
    midiInputs = [];
  }

  /* SY-2 shows one panel of controls at a time (OSC, FILTER, ENV, FX), so
     the values are read by stepping through the panels and back. React
     re-renders after each switch in a microtask, before the next paint. */
  function tick2() { return new Promise(function (r) { setTimeout(r, 0); }); }
  async function readSettings() {
    var tabs = Array.prototype.filter.call(document.querySelectorAll("button"), function (b) {
      return /^(OSC|FILTER|ENV|FX|MOD)$/.test(b.textContent.trim());
    });
    var back = tabs.find(function (b) { return b.classList.contains("active"); });
    var v = {};
    var read = function () {
      document.querySelectorAll('[role=slider][aria-label]').forEach(function (k) {
        v[k.getAttribute("aria-label")] = Number(k.getAttribute("aria-valuenow"));
      });
    };
    read();
    for (var i = 0; i < tabs.length; i++) {
      if (!/^(OSC|FILTER|ENV|FX)$/.test(tabs[i].textContent.trim())) continue;
      tabs[i].click();
      await tick2();
      read();
    }
    if (back) { back.click(); await tick2(); }
    return v;
  }

  function pick(v, k, d) { return Number.isFinite(v[k]) ? v[k] : d; }
  function toSnap(v) {
    return {
      wave: WAVES[Math.round(pick(v, "Shape", 1))] || "sawtooth",
      cutoff: Math.max(60, pick(v, "Cutoff", 2400)),
      resonance: pick(v, "Resonance", 26) / 100 * 13,       // SY-2 maps % to Q 0–13
      attack: Math.max(0.001, pick(v, "Attack", 18) / 1000),
      decay: Math.max(0.01, pick(v, "Decay", 360) / 1000),
      sustain: Math.min(1, Math.max(0, pick(v, "Sustain", 72) / 100)),
      release: Math.max(0.01, pick(v, "Release", 620) / 1000),
      vibDepth: 0, vibRate: 5,
    };
  }
  function toFx(v) {
    return {
      drive: pick(v, "Drive", 0) / 100,
      chorus: pick(v, "Chorus", 0) / 100,
      delayTime: pick(v, "Time", 280) / 1000,
      delayFeedback: Math.min(0.9, pick(v, "Feedback", 0) / 100),
      delayWet: pick(v, "Delay", 0) / 100,
      reverbSize: 2,
      reverbWet: pick(v, "Reverb", 0) / 100,
    };
  }

  function paint() {
    if (!recBtn) return;
    recBtn.textContent = recording ? "■ STOP" : "● REC";
    recBtn.classList.toggle("on", recording);
    sendBtn.disabled = recording || !take.length;
    var n = take.length + (recording ? Object.keys(held).length : 0);
    status.textContent = recording
      ? "Recording · " + Math.floor(now() - t0) + "s · " + n + " note" + (n === 1 ? "" : "s")
      : take.length ? take.length + " note" + (take.length === 1 ? "" : "s") + " ready to send"
      : "Press ● REC, play a riff, then send it to the Song view";
  }

  function toggle() {
    if (!recording) {
      recording = true; take = []; held = {}; t0 = now();
      octave();
      listenMidi();
      tick = setInterval(paint, 500);
    } else {
      Object.keys(held).forEach(noteOff);    // close anything still held
      recording = false;
      stopMidi();
      clearInterval(tick);
    }
    paint();
  }

  async function send() {
    if (!take.length) return;
    var name = (window.prompt("Name this riff for the Song view:", SongStore.nextName("synth")) || "").trim();
    if (!name) return;
    var v = await readSettings();
    var snap = toSnap(v);
    var start = take.reduce(function (m, n) { return Math.min(m, n.on); }, Infinity);
    var events = take.slice().sort(function (a, b) { return a.on - b.on; }).map(function (n) {
      return { midi: n.midi, onT: n.on - start, offT: n.off - start, snap: Object.assign({}, snap) };
    });
    var clip = SongStore.addClip("synth", name.slice(0, 40), { events: events, fx: toFx(v), volume: 0.25 });
    if (!clip) { status.textContent = "Couldn't save: the browser's storage is full."; return; }
    take = [];
    paint();
    var target = window.top !== window.self ? ' target="_top"' : "";
    status.innerHTML = "";
    status.appendChild(document.createTextNode('"' + clip.name + '" is in the Song view’s Riffs. '));
    var a = document.createElement("a");
    a.href = "/music/song/index.html";
    if (target) a.target = "_top";
    a.textContent = "Open Song View →";
    status.appendChild(a);
  }

  var css =
    "#sy2-song{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin:12px auto 0;" +
      "font:700 11px/1.2 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase}" +
    "#sy2-song button{cursor:pointer;padding:9px 14px;border-radius:6px;border:1px solid rgba(240,200,140,.45);" +
      "background:rgba(20,16,24,.9);color:#f2e3c6;font:inherit;letter-spacing:inherit}" +
    "#sy2-song button:hover:not(:disabled){border-color:#f0c88c;color:#fff}" +
    "#sy2-song button:disabled{opacity:.45;cursor:not-allowed}" +
    "#sy2-song button.on{background:#b3261e;border-color:#ff7a6e;color:#fff}" +
    "#sy2-song span{flex-basis:100%;text-align:center;color:#a99f90;font-weight:600;letter-spacing:.06em;text-transform:none;font-size:12px}" +
    "#sy2-song span a{color:#f0c88c}";

  function mount() {
    if (document.getElementById("sy2-song")) return true;
    var kb = document.querySelector(".keyboard");
    if (!kb || !kb.parentElement) return false;
    var style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    var bar = document.createElement("div");
    bar.id = "sy2-song";
    recBtn = document.createElement("button");
    recBtn.type = "button";
    recBtn.title = "Record what you play on the SY-2";
    recBtn.addEventListener("click", toggle);
    sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.textContent = "→ SONG";
    sendBtn.title = "Send the recorded riff to the Song view";
    sendBtn.addEventListener("click", send);
    status = document.createElement("span");
    status.setAttribute("role", "status");
    bar.appendChild(recBtn); bar.appendChild(sendBtn); bar.appendChild(status);
    kb.parentElement.insertBefore(bar, kb.nextSibling);
    paint();
    return true;
  }

  function start() {
    var go = function () { mount(); watchKeys(); };
    go();
    new MutationObserver(go).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);

  window.__sy2song = { readSettings: readSettings, take: function () { return take.slice(); } };
})();
