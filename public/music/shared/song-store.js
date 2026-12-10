// ============================================================
// GHOST CIRCUIT — song store
// The bridge between the three pages. The Drum Machine and the Synth push
// finished loops/takes into a shared clip library; the Song view arranges
// those clips on a bar timeline. Everything lives in one versioned
// localStorage document — no backend, survives a refresh.
//
//   doc = {
//     v: 1,
//     tempo, swing, bars,
//     clips: [ { id, kind:'drum'|'synth'|'vocal', name, created, data } ],
//     blocks: [ { id, clipId, lane:'drum'|'synth', startBar, bars } ]
//   }
//
// A drum clip's data is { pattern, swing }; a synth clip's data is
// { events, fx } — the recorded note list plus the FX settings it was
// played through, so the Song view can reproduce it exactly. A 'vocal'
// (audio) clip's data is { recordingId, duration, mimeType }; its sound is in
// AudioStore. song-bridge.js lets the compiled instruments (SY-1, SY-2, DM-2)
// add clips by catching their WAV/MIDI exports.
// ============================================================

(function () {
  const KEY = 'ghostCircuit.song.v1';
  const VERSION = 1;

  function blank() {
    return { v: VERSION, tempo: 120, swing: 0, bars: 8, clips: [], blocks: [] };
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const doc = JSON.parse(raw);
      if (!doc || doc.v !== VERSION) return blank();
      // Defensive: an older or hand-edited doc shouldn't crash the arranger.
      doc.clips = Array.isArray(doc.clips) ? doc.clips : [];
      doc.blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
      doc.tempo = doc.tempo || 120;
      doc.swing = doc.swing || 0;
      doc.bars = doc.bars || 8;
      return doc;
    } catch (e) { return blank(); }
  }

  function save(doc) {
    try { localStorage.setItem(KEY, JSON.stringify(doc)); return true; }
    catch (e) { return false; }
  }

  // Push a clip into the library from an instrument page. Returns the clip,
  // or null if it couldn't be stored.
  function addClip(kind, name, data) {
    const doc = load();
    const clip = { id: newId(), kind, name, created: Date.now(), data };
    doc.clips.push(clip);
    return save(doc) ? clip : null;
  }

  function clipsOfKind(kind) {
    return load().clips.filter(c => c.kind === kind);
  }

  // Auto-name clips so a user who never types a name still gets a usable
  // library: "Beat 1", "Beat 2", "Riff 1"…
  function nextName(kind) {
    const stem = kind === 'drum' ? 'Beat' : 'Riff';
    const used = clipsOfKind(kind).length;
    return stem + ' ' + (used + 1);
  }

  // Audio clips (mic takes, imported or bridged WAVs) keep their sound in
  // IndexedDB — too big for localStorage — keyed by data.recordingId.
  const AudioStore = (() => {
    const open = () => new Promise((resolve, reject) => {
      const request = indexedDB.open('ghost-circuit-song-audio', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('recordings');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const access = async (mode, action) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('recordings', mode);
        const req = action(tx.objectStore('recordings'));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      });
    };
    return {
      put: (id, blob) => access('readwrite', store => store.put(blob, id)),
      get: id => access('readonly', store => store.get(id)),
      remove: id => access('readwrite', store => store.delete(id))
    };
  })();

  const DRY_FX = { drive: 0, chorus: 0, delayTime: 0.25, delayFeedback: 0, delayWet: 0, reverbSize: 1.5, reverbWet: 0 };
  const DEFAULT_SNAP = { wave: 'sawtooth', cutoff: 1800, resonance: 2, attack: .01, decay: .18, sustain: .55, release: .3 };

  // Standard MIDI file -> synth-clip note events, in seconds, honouring tempo
  // changes. All tracks and channels are merged except drums (channel 10).
  function midiToEvents(buffer) {
    const d = new DataView(buffer);
    let p = 0;
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
    const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    if (str(4) !== 'MThd') throw new Error('not-midi');
    const hlen = u32(); u16(); const ntrk = u16(); const div = u16(); p += hlen - 6;
    if (div & 0x8000) throw new Error('smpte-midi');
    const tempos = [{ tick: 0, us: 500000 }];
    const notes = [];
    const drumHits = [];      // channel-10 note-ons, by tick
    for (let t = 0; t < ntrk && p < d.byteLength; t++) {
      if (str(4) !== 'MTrk') break;
      const end = u32() + p;
      let tick = 0, status = 0;
      const open = {};
      while (p < end) {
        tick += vlq();
        let b = d.getUint8(p);
        if (b & 0x80) { status = b; p++; } else b = status;
        const type = status & 0xf0, ch = status & 0x0f;
        if (status === 0xff) {
          const meta = d.getUint8(p++); const len = vlq();
          if (meta === 0x51 && len === 3) tempos.push({ tick, us: (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2) });
          p += len;
        } else if (status === 0xf0 || status === 0xf7) {
          p += vlq();
        } else if (type === 0x90 || type === 0x80) {
          const midi = d.getUint8(p++), vel = d.getUint8(p++);
          const key = ch + ':' + midi;
          if (type === 0x90 && vel > 0 && ch === 9) drumHits.push({ midi, tick });
          if (type === 0x90 && vel > 0) (open[key] = open[key] || []).push(tick);
          else if (open[key] && open[key].length && ch !== 9) notes.push({ midi, on: open[key].shift(), off: tick });
          else if (open[key]) open[key].shift();
        } else if (type === 0xc0 || type === 0xd0) p += 1;
        else p += 2;
      }
      p = end;
    }
    tempos.sort((a, b) => a.tick - b.tick);
    const sec = tick => {
      let s = 0, last = 0, us = 500000;
      for (const tc of tempos) { if (tc.tick >= tick) break; s += (tc.tick - last) * us / div / 1e6; last = tc.tick; us = tc.us; }
      return s + (tick - last) * us / div / 1e6;
    };
    const events = notes.sort((a, b) => a.on - b.on).map(n => ({
      midi: Math.min(Math.max(n.midi, 0), 127), onT: sec(n.on), offT: Math.max(sec(n.off), sec(n.on) + .05), snap: { ...DEFAULT_SNAP }
    }));
    const t0 = events.length ? events[0].onT : 0;
    // Start the clip at its first bar line, not wherever the file's silence ends.
    const bar = 4 * tempos[0].us / 1e6;
    const shift = Math.floor(t0 / bar) * bar;
    events.forEach(e => { e.onT -= shift; e.offT -= shift; });
    return { events, drumHits, div, bpm: Math.round(60e6 / tempos[tempos.length > 1 && tempos[0].tick === tempos[1].tick ? 1 : 0].us) };
  }

  /* Channel-10 hits -> one-bar drum patterns on the shared engine's rows
     (DrumEngine.ALL_TRACKS order: kick, snare, clap, closed hat, open hat,
     low tom, hi tom, cowbell, ride, crash). Hits are snapped to 16ths; each
     distinct bar becomes its own pattern, repeats of a bar are dropped. */
  const GM_ROW = {
    35: 0, 36: 0, 37: 1, 38: 1, 40: 1, 39: 2, 42: 3, 44: 3, 46: 4,
    41: 5, 43: 5, 45: 5, 47: 6, 48: 6, 50: 6, 56: 7,
    51: 8, 53: 8, 59: 8, 49: 9, 52: 9, 55: 9, 57: 9,
  };
  function drumPatterns(drumHits, div) {
    const perStep = div / 4;                 // ticks per 16th
    const bars = new Map();
    drumHits.forEach(h => {
      const row = GM_ROW[h.midi];
      if (row === undefined) return;
      const step = Math.round(h.tick / perStep);
      const bar = Math.floor(step / 16);
      if (!bars.has(bar)) bars.set(bar, Array.from({ length: 10 }, () => new Array(16).fill(0)));
      bars.get(bar)[row][step % 16] = 1;
    });
    const seen = new Set(), out = [];
    [...bars.keys()].sort((a, b) => a - b).forEach(b => {
      const key = JSON.stringify(bars.get(b));
      if (seen.has(key)) return;
      seen.add(key);
      out.push(bars.get(b));
    });
    return out;
  }

  async function decodeDuration(blob) {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(1, 1, 44100);
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    return buf.duration;
  }

  // Turn a WAV/MP3/… or MIDI file into a Song-view clip and store it.
  // Returns the clip (already saved), or throws with a short reason.
  async function importFile(blob, name) {
    const base = String(name || 'Import').replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Import';
    const isMidi = /\.midi?$/i.test(name || '') || /midi/.test(blob.type || '');
    if (isMidi) {
      const { events, drumHits, div } = midiToEvents(await blob.arrayBuffer());
      // Drums (channel 10) become drum clips for the Drums lane, so a beat
      // plays with drum sounds rather than as pitched synth notes.
      const beats = drumPatterns(drumHits, div);
      let first = null;
      beats.forEach((pattern, i) => {
        const c = addClip('drum', beats.length > 1 ? `${base} ${i + 1}` : base, { pattern, swing: 0 });
        if (!c) throw new Error('storage-full');
        first = first || c;
      });
      if (events.length) {
        const clip = addClip('synth', base, { events, fx: { ...DRY_FX }, volume: 0.25 });
        if (!clip) throw new Error('storage-full');
        first = first || clip;
      }
      if (!first) throw new Error('no-notes');
      return first;
    }
    const duration = await decodeDuration(blob);
    const recordingId = newId();
    await AudioStore.put(recordingId, blob);
    const clip = addClip('vocal', base, { recordingId, duration, mimeType: blob.type || 'audio/wav' });
    if (!clip) { AudioStore.remove(recordingId); throw new Error('storage-full'); }
    return clip;
  }

  window.SongStore = { KEY, blank, newId, load, save, addClip, clipsOfKind, nextName, AudioStore, midiToEvents, importFile };
})();
console.log('Ghost Circuit song store ready');
