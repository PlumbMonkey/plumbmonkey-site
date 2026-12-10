/* ============================================================
   The Luminarium, alive.
   The room is about turning music into light, but it was a still picture.
   This brings it to life in two layers:

   1. Idle: the nebula in the twelve windows and the dome drifts, a slow wave
      of light travels round the ring of windows, the armillary chandelier
      turns and the floor inlay breathes. Nothing moves under
      prefers-reduced-motion.
   2. Listening: "Play the demo" (a groove synthesised right here, no file)
      or "Use my track" (a local audio file; it never leaves the device) runs
      through an analyser, and the room answers: bass swells the windows,
      the kick flashes the inlay, the mids light the dome, the level drives
      the chandelier core and its spin. A taste of what the Visualiser does.
   3. "Use my mic" listens to the room the visitor is in (a speaker, a guitar,
      a voice). The sound goes to the analyser only, never to the speakers,
      so there is no feedback, and nothing is recorded or sent anywhere.
   With sound, the windows take their colour from it (dark, bass-heavy music
   leans violet, bright music blue and cyan) and every kick throws a burst of
   sparks up from the floor rings.
   ============================================================ */

export function createRoomLife({ THREE, root, lights, ui }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- What moves ----------
  const windows = [];
  root.traverse((o) => {
    if (!o.isMesh || !/^LUM_Glass_\d+$/.test(o.name)) return;
    // Each window gets its own material and texture handle (the image is
    // shared) so it can glow and drift on its own phase.
    const mat = o.material.clone();
    if (mat.emissiveMap) { mat.emissiveMap = mat.emissiveMap.clone(); mat.emissiveMap.needsUpdate = true; }
    o.material = mat;
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    windows.push({ mat, base: mat.emissiveIntensity, angle: Math.atan2(c.z, c.x) });
  });
  const byName = (n) => root.getObjectByName(n);
  const dome = byName('LUM_DomeWebs');
  const domeMat = dome && dome.material;
  const domeBase = domeMat ? domeMat.emissiveIntensity : 0;
  const spinners = ['LUM_ChandelierFrame', 'LUM_ChandelierCrystals'].map(byName).filter(Boolean);
  const inlays = ['LUM_FloorInlay', 'LUM_FloorInlayCool', 'LUM_DaisNosing']
    .map(byName).filter(Boolean).map((o) => ({ mat: o.material, base: o.material.emissiveIntensity }));
  // Inlay and dais nosing share one material; only drive each material once.
  const inlayMats = [...new Map(inlays.map((x) => [x.mat.uuid, x])).values()];
  const coreBase = lights.core.intensity, eyeBase = lights.eye.intensity, kickBase = lights.kick.intensity;
  windows.forEach((w) => { w.color = w.mat.emissive.clone(); w.peak = Math.max(w.color.r, w.color.g, w.color.b) * 1.15; });
  const tint = new THREE.Color(), mixed = new THREE.Color();
  let bright = 0.5;   // spectral centroid, eased: 0 dark .. 1 bright

  // ---------- Sparks ----------
  // A pool of points that a kick throws up from the floor rings. Additive, so
  // fading the vertex colour to black fades the spark.
  const ring = byName('LUM_FloorInlay');
  const ringBox = ring ? new THREE.Box3().setFromObject(ring) : null;
  const ringR = ringBox ? Math.min(ringBox.max.x - ringBox.min.x, ringBox.max.z - ringBox.min.z) / 2 : 6;
  const floorY = ringBox ? ringBox.max.y + 0.05 : 0.1;
  const SN = 360;
  const sPos = new Float32Array(SN * 3), sCol = new Float32Array(SN * 3);
  const sparks = Array.from({ length: SN }, () => ({ life: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 }));
  for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -100;
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dg = dot.getContext('2d'), rg = dg.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, '#fff'); rg.addColorStop(0.35, 'rgba(255,255,255,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = rg; dg.fillRect(0, 0, 32, 32);
  const sparkPts = new THREE.Points(sGeo, new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(dot), size: 0.34, vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sparkPts.name = 'LumSparks';
  sparkPts.frustumCulled = false;
  sparkPts.raycast = () => {};
  root.add(sparkPts);
  let nextSpark = 0;
  function burst(n, strength) {
    for (let k = 0; k < n; k++) {
      const sp = sparks[nextSpark]; const i = nextSpark;
      nextSpark = (nextSpark + 1) % SN;
      const a = Math.random() * Math.PI * 2, r = ringR * (0.35 + Math.random() * 0.65);
      sPos[i * 3] = Math.cos(a) * r; sPos[i * 3 + 1] = floorY; sPos[i * 3 + 2] = Math.sin(a) * r;
      sp.vx = Math.cos(a) * 0.3 * (Math.random() - 0.3); sp.vz = Math.sin(a) * 0.3 * (Math.random() - 0.3);
      sp.vy = (1.6 + Math.random() * 2.4) * strength;
      sp.life = 1;
      mixed.setHSL(hueFor(bright) + (Math.random() - 0.5) * 0.12, 0.9, 0.62);
      sp.r = mixed.r; sp.g = mixed.g; sp.b = mixed.b;
    }
  }
  // Dark music violet, brighter music through blue toward cyan: the room's own palette.
  function hueFor(b) { return 0.80 - b * 0.32; }

  // ---------- Sound ----------
  let ctx = null, analyser = null, bins = null, out = null;
  let source = null, demo = null, mic = null;
  const level = { bass: 0, mid: 0, high: 0, all: 0, kick: 0 };
  let lastBass = 0;

  function ensureAudio() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createGain();
    out.gain.value = 0.8;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    bins = new Uint8Array(analyser.frequencyBinCount);
    out.connect(analyser);
    analyser.connect(ctx.destination);
  }

  function band(lo, hi) {
    const hz = ctx.sampleRate / analyser.fftSize;
    const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(bins.length - 1, Math.ceil(hi / hz));
    let s = 0;
    for (let i = a; i <= b; i++) s += bins[i];
    return s / ((b - a + 1) * 255);
  }

  // A four-bar groove, synthesised: kick, hats, a bass line and pad chords
  // (Am – F – C – G). A lookahead scheduler keeps it tight.
  function startDemo() {
    const bpm = 104, step = 60 / bpm / 4;
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const roots = [45, 41, 48, 43];
    const f = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(out);
    let n = 0, next = ctx.currentTime + 0.08, timer = null;

    const kick = (t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.connect(g).connect(bus); o.start(t); o.stop(t + 0.34);
    };
    let noise = null;
    const hat = (t, v) => {
      if (!noise) {
        noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      s.connect(hp).connect(g).connect(bus); s.start(t); s.stop(t + 0.06);
    };
    const tone = (t, midi, dur, type, vol, cutoff) => {
      const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = type; o.frequency.value = f(midi);
      lp.type = 'lowpass'; lp.frequency.value = cutoff;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + Math.min(0.08, dur / 3));
      g.gain.setTargetAtTime(0.0001, t + dur * 0.7, dur * 0.15);
      o.connect(lp).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.4);
    };

    const tick = () => {
      while (next < ctx.currentTime + 0.12) {
        const s = n % 16, bar = Math.floor(n / 16) % 4;
        if (s % 4 === 0) kick(next);
        if (s % 2 === 1) hat(next, s % 4 === 3 ? 0.16 : 0.09);
        if (s === 0 || s === 6 || s === 10) tone(next, roots[bar], step * 3, 'sawtooth', 0.22, 420);
        if (s === 0) chords[bar].forEach((m) => tone(next, m + 12, step * 15, 'triangle', 0.07, 2400));
        if (s === 8 || s === 14) tone(next, chords[bar][(s / 2) % 3] + 24, step * 2, 'sine', 0.06, 5000);
        n++; next += step;
      }
    };
    tick();
    timer = setInterval(tick, 25);
    return { stop: () => { clearInterval(timer); bus.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => bus.disconnect(), 400); } };
  }

  function stopAll() {
    if (demo) { demo.stop(); demo = null; }
    if (source) { try { source.stop(); } catch (e) {} source.disconnect(); source = null; }
    if (mic) { mic.node.disconnect(); mic.stream.getTracks().forEach((t) => t.stop()); mic = null; }
    ui.setState('idle');
  }

  async function playDemo() {
    if (demo) { stopAll(); return; }
    stopAll();
    ensureAudio();
    demo = startDemo();
    ui.setState('demo');
  }

  async function playFile(file) {
    stopAll();
    ensureAudio();
    ui.setState('loading', file.name);
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.connect(out);
      s.onended = () => { if (source === s) { source = null; ui.setState('idle'); } };
      s.start();
      source = s;
      ui.setState('track', file.name);
    } catch (e) {
      ui.setState('error', file.name);
    }
  }

  async function playMic() {
    if (mic) { stopAll(); return; }
    stopAll();
    ensureAudio();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { ui.setState('nomic'); return; }
    ui.setState('asking');
    try {
      // Raw signal: the voice-call clean-up would gate out quiet music.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const node = ctx.createMediaStreamSource(stream);
      node.connect(analyser);            // the analyser only: never to the speakers
      mic = { stream, node };
      ui.setState('mic');
    } catch (e) {
      ui.setState('nomic');
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
  addEventListener('pagehide', stopAll);

  // ---------- Per frame ----------
  let t = 0;
  function update(dt) {
    t += dt;
    const listening = !!(demo || source || mic);
    if (listening) {
      analyser.getByteFrequencyData(bins);
      let sw = 0, sm = 0;
      for (let i = 2; i < bins.length; i++) { sw += bins[i] * i; sm += bins[i]; }
      if (sm > 0) bright += (Math.min(1, (sw / sm) / (bins.length * 0.22)) - bright) * 0.04;
      const ease = (k, v, up, down) => { level[k] += (v - level[k]) * (v > level[k] ? up : down); };
      const bass = band(30, 150), mid = band(250, 2000), high = band(4000, 12000);
      ease('bass', bass, 0.5, 0.12); ease('mid', mid, 0.35, 0.08); ease('high', high, 0.5, 0.15);
      ease('all', (bass + mid + high) / 3, 0.3, 0.06);
      // A kick is a sudden rise in the bass, not loud bass.
      if (bass - lastBass > 0.08) {
        if (level.kick < 0.5 && !reduced) burst(14 + Math.round(bass * 26), 0.7 + bass);
        level.kick = 1;
      }
      lastBass = bass;
    } else {
      for (const k in level) level[k] *= 0.92;
    }
    level.kick *= 0.88;

    // Sparks: rise, slow, fade.
    let live = false;
    for (let i = 0; i < SN; i++) {
      const sp = sparks[i];
      if (sp.life <= 0) continue;
      live = true;
      sp.life -= dt * 0.75;
      sp.vy -= dt * 1.2;
      sPos[i * 3] += sp.vx * dt; sPos[i * 3 + 1] += sp.vy * dt; sPos[i * 3 + 2] += sp.vz * dt;
      const f = Math.max(0, sp.life);
      sCol[i * 3] = sp.r * f; sCol[i * 3 + 1] = sp.g * f; sCol[i * 3 + 2] = sp.b * f;
      if (sp.life <= 0) sPos[i * 3 + 1] = -100;
    }
    if (live) { sGeo.attributes.position.needsUpdate = true; sGeo.attributes.color.needsUpdate = true; }

    // Window colour: the authored colour, pulled toward the music's own by
    // how loud it is. With silence it settles back.
    const pull = Math.min(0.5, level.all * 1.6);
    for (const w of windows) {
      if (pull < 0.01) { w.mat.emissive.copy(w.color); continue; }
      tint.setHSL(hueFor(bright) + Math.sin(w.angle) * 0.06, 0.8, 0.72);
      w.mat.emissive.copy(w.color).lerp(mixed.copy(tint).multiplyScalar(w.peak), pull);
    }
    if (reduced && !listening) return;

    const m = reduced ? 0 : 1;          // idle motion (off for reduced motion)
    // A wave of light travelling round the ring; with music it runs faster
    // and the bass swells every window.
    const speed = 0.35 + level.all * 2.5;
    for (const w of windows) {
      const wave = 0.5 + 0.5 * Math.sin(w.angle * 2 - t * speed);
      w.mat.emissiveIntensity = w.base * (0.82 + 0.3 * wave * m + level.bass * 1.1 + level.kick * 0.25);
      if (w.mat.emissiveMap && m) w.mat.emissiveMap.offset.y = (t * 0.006 + w.angle * 0.05) % 1;
    }
    if (domeMat) {
      domeMat.emissiveIntensity = domeBase * (0.9 + 0.1 * Math.sin(t * 0.4) * m + level.mid * 1.3);
      if (domeMat.emissiveMap && m) domeMat.emissiveMap.offset.x = (t * 0.0025) % 1;
    }
    const spin = (0.04 * m + level.all * 0.6) * dt;
    for (const s of spinners) s.rotation.y += spin;
    for (const x of inlayMats) x.mat.emissiveIntensity = x.base * (0.85 + 0.15 * Math.sin(t * 0.8) * m + level.kick * 1.6);
    lights.core.intensity = coreBase * (1 + level.all * 1.8 + level.kick * 0.5);
    lights.eye.intensity = eyeBase * (1 + level.high * 2);
    lights.kick.intensity = kickBase * (1 + level.kick * 3);
  }

  return { update, playDemo, playFile, playMic, stop: stopAll, level, burst };
}
