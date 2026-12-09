// ============================================================
// SPECTRAL MANOR ARCADE — shared leaderboard + attract mode
// Loaded by every game (before its game.js) and by the hub.
// Scores go to the global top 10 kept by workers/plumbmonkey-api, reached
// through /shared/track.js (injected below). Every finished run is sent and
// stored; a public board shows each player (initials) once, at their best, so
// one keen player cannot fill all ten places. localStorage holds the last-seen
// global board (so a game-over screen draws instantly) and the player's last
// initials (so signing the board is one keypress).
// ============================================================
(function () {
  const GLOBAL_PREFIX = 'spectralArcade.global.';  // last-seen copy of the global board
  const INITIALS_KEY = 'spectralArcade.initials';  // the player's last initials
  const SHOW = 10;  // shown per game — the public top 10
  const STALE_MS = 10000;

  // Canonical game list (slug + display title) — used by the hub Hall of Fame.
  // Must match GAMES in workers/plumbmonkey-api/src/index.js and
  // app/arcade/ArcadeRoom.tsx; `npm test` fails if they drift.
  const GAMES = [
    { slug: 'spectral-manor-revenger',          title: 'Revenger' },
    { slug: 'spectral-manor-mess-hall',         title: 'Mess Hall' },
    { slug: 'spectral-manor-swarm',             title: 'Swarm' },
    { slug: 'spectral-skyline',                 title: "Luno's Flight" },
    { slug: 'spectral-manor-soul-circuit',      title: 'Soul Circuit' },
    { slug: 'spectral-manor-crystal-dimension', title: 'Crystal Dimension' },
    { slug: 'spectral-manor-infestation',       title: 'Infestation' },
    { slug: 'spectral-manor-cruise',            title: 'Cruise' },
    { slug: 'spectral-manor-beam-me-up',        title: 'Beam Me Up: Live!' },
    { slug: 'spectral-manor-amp-rampage',       title: 'Amp Rampage' },
    { slug: 'spectral-manor-hooded',            title: 'House of the Hooded' },
    { slug: 'spectral-manor-graveyard-shift',   title: 'Graveyard Shift' }
  ];

  // Older builds kept each browser's own top 5 under 'spectralArcade.scores.'
  // and showed them wherever a global board was empty. Nothing reads them now,
  // so clear them out rather than leave a player's stale scores lying around.
  try {
    Object.keys(localStorage)
      .filter(k => k.indexOf('spectralArcade.scores.') === 0)
      .forEach(k => localStorage.removeItem(k));
  } catch (e) {}

  // Derive this game's slug from the URL path (…/arcade/games/<slug>/…)
  function deriveSlug() {
    const m = location.pathname.match(/games\/([^\/]+)/);
    return m ? m[1] : 'unknown';
  }

  const attract = /[?&]attract\b/.test(location.search);

  // ---- Global board (workers/plumbmonkey-api) ----
  const slugs = new Set(GAMES.map(g => g.slug));
  const globalTop = {};   // slug -> [{i, s}], as last seen
  const fetchedAt = {};
  let runToken = null;    // single-use; the Worker times a run from when it was issued

  function readGlobal(slug) {
    if (globalTop[slug]) return globalTop[slug];
    try {
      const cached = JSON.parse(localStorage.getItem(GLOBAL_PREFIX + slug));
      if (Array.isArray(cached)) globalTop[slug] = cached;
    } catch (e) {}
    return globalTop[slug] || null;
  }
  function setGlobal(slug, rows) {
    globalTop[slug] = rows.map(r => ({ i: r.i, s: r.s })).slice(0, SHOW);
    fetchedAt[slug] = Date.now();
    try { localStorage.setItem(GLOBAL_PREFIX + slug, JSON.stringify(globalTop[slug])); } catch (e) {}
    refreshBoards(slug);
  }

  // /shared/track.js is the one API client. The games don't <script> it, so
  // it is injected here on first use and everything waits on this promise.
  let apiPromise = null;
  function api() {
    if (window.PMApi) return Promise.resolve(window.PMApi);
    if (!apiPromise) {
      apiPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = '/shared/track.js';
        s.onload = () => (window.PMApi ? resolve(window.PMApi) : reject(new Error('PMApi missing')));
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return apiPromise;
  }

  function fetchTop(slug) {
    if (!slugs.has(slug)) return Promise.resolve(null);
    fetchedAt[slug] = Date.now();  // counts as fresh while in flight, so boards don't stampede
    return api()
      .then(a => a.get('/scores?game=' + encodeURIComponent(slug)))
      .then(res => { if (res && res.ok) setGlobal(slug, res.top); return res; })
      .catch(() => null);
  }

  function newRun(slug) {
    if (!slugs.has(slug)) return;
    api().then(a => a.post('/run', { game: slug }))
      .then(res => { if (res && res.ok) runToken = res.run; })
      .catch(() => {});
  }

  function submitGlobal(slug, initials, score) {
    if (!slugs.has(slug)) return;
    // Show the new entry straight away; the Worker's answer replaces it. One
    // row per player, at their best, the same way the Worker builds a board.
    const board = (readGlobal(slug) || []).slice();
    const mine = board.findIndex(r => r.i === initials);
    if (mine < 0) board.push({ i: initials, s: score });
    else if (score > board[mine].s) board[mine] = { i: initials, s: score };
    board.sort((x, y) => y.s - x.s);
    globalTop[slug] = board.slice(0, SHOW);
    refreshBoards(slug);

    const run = runToken;
    runToken = null;
    api()
      .then(a => a.post('/scores', { game: slug, initials, score, run }))
      .then(res => {
        if (res && res.ok) setGlobal(slug, res.top);
        else fetchTop(slug);  // refused: put the real board back
      })
      .catch(() => {})        // offline: this browser's copy stands
      .then(() => newRun(slug));
  }

  // The global board as last seen; empty until one has been fetched.
  function get(slug) { return readGlobal(slug) || []; }

  // Whether this score would appear on the public top 10.
  function qualifies(slug, score, initials) {
    if (!score || score <= 0) return false;
    const a = get(slug);
    const mine = initials && a.find(r => r.i === initials);
    if (mine) return score > mine.s;
    if (a.length < SHOW) return true;
    return score > a[a.length - 1].s;
  }
  function lastInitials() {
    try { const v = localStorage.getItem(INITIALS_KEY) || ''; return /^[A-Z]{3}$/.test(v) ? v : ''; } catch (e) { return ''; }
  }

  function add(slug, initials, score) {
    initials = (initials || 'AAA').slice(0, 3).toUpperCase();
    score = Math.round(score);
    if (/^[A-Z]{3}$/.test(initials)) { try { localStorage.setItem(INITIALS_KEY, initials); } catch (e) {} }
    if (!attract) submitGlobal(slug, initials, score);
    return get(slug);
  }

  function top(slug, n) { return get(slug).slice(0, n || SHOW); }

  // This game's top 10 for a game-over overlay, as two columns of five so it
  // takes about the height the old top 3 did. The games insert this string
  // once and never ask again, so it is drawn from the last-seen board and then
  // redrawn in place (found by data-sm-lb) when the live board arrives.
  function boardHTML(slug) {
    if (!attract && Date.now() - (fetchedAt[slug] || 0) > STALE_MS) fetchTop(slug);
    return `<div class="sm-lb-wrap" data-sm-lb="${slug}">${boardInner(slug)}</div>`;
  }
  function boardInner(slug) {
    const t = top(slug, SHOW);
    const column = (from, cls) => {
      let rows = '';
      for (let i = from; i < from + 5; i++) {
        const e = t[i];
        rows += `<tr><td>${i + 1}</td><td>${e ? e.i : '---'}</td><td>${e ? e.s.toLocaleString() : '—'}</td></tr>`;
      }
      return `<table class="sm-lb ${cls}"><thead><tr><th>#</th><th>WHO</th><th>SCORE</th></tr></thead><tbody>${rows}</tbody></table>`;
    };
    return column(0, 'sm-lb-a') + column(5, 'sm-lb-b');
  }
  function refreshBoards(slug) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll(`[data-sm-lb="${slug}"]`).forEach(el => { el.innerHTML = boardInner(slug); });
  }

  // Combined Hall of Fame — the N highest scores across all games
  function hallOfFame(n) {
    const all = [];
    GAMES.forEach(g => get(g.slug).forEach(e => all.push({ i: e.i, s: e.s, game: g.title })));
    all.sort((a, b) => b.s - a.s);
    return all.slice(0, n || 9);
  }

  // ---- Initials entry modal (classic 3-letter arcade prompt) ----
  let styleInjected = false;
  function injectStyle() {
    if (styleInjected) return;
    styleInjected = true;
    const css = `
      .sm-lb-modal{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;
        align-items:center;justify-content:center;background:rgba(5,3,12,0.94);
        font-family:'Segoe UI',system-ui,sans-serif;color:#e0d4ff;text-align:center}
      .sm-lb-modal h2{font-size:1.8rem;color:#c084fc;text-shadow:0 0 20px #c084fc;margin-bottom:.3rem;letter-spacing:2px}
      .sm-lb-modal .sm-sub{color:#a78bfa;margin-bottom:1.4rem;font-size:.95rem}
      .sm-slots{display:flex;gap:1rem;margin-bottom:1.4rem}
      .sm-slot{display:flex;flex-direction:column;align-items:center;gap:.4rem}
      .sm-slot .sm-char{width:56px;height:70px;display:flex;align-items:center;justify-content:center;
        font-size:2.6rem;font-weight:bold;border:2px solid #7c3aed;border-radius:8px;background:#1a1025;
        color:#e9d5ff;text-shadow:0 0 12px #c084fc}
      .sm-slot.active .sm-char{border-color:#e879f9;box-shadow:0 0 22px rgba(232,121,249,.6)}
      .sm-arrow{cursor:pointer;color:#a78bfa;font-size:1.3rem;user-select:none;line-height:1}
      .sm-arrow:hover{color:#e879f9}
      .sm-lb-modal .sm-hint{font-size:.8rem;color:#9ca3af;margin-bottom:1rem}
      .sm-submit{padding:.6rem 2.4rem;font-size:1rem;font-weight:bold;letter-spacing:2px;cursor:pointer;
        background:#7c3aed;color:#fff;border:none;border-radius:8px;box-shadow:0 0 24px rgba(124,58,237,.5)}
      .sm-submit:hover{background:#8b46f0}
      .sm-lb-wrap{display:flex;gap:1.2rem;justify-content:center;align-items:flex-start;margin:.6rem auto}
      .sm-lb{margin:0;border-collapse:collapse;font-size:.88rem}
      .sm-lb th,.sm-lb td{padding:.12rem .6rem}
      .sm-lb th{color:#a78bfa;font-size:.68rem;letter-spacing:1px;font-weight:600}
      .sm-lb td{color:#e9d5ff}
      .sm-lb td:last-child{text-align:right;font-variant-numeric:tabular-nums}
      .sm-lb-a tbody tr:first-child td{color:#f0abfc}
    `;
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  function promptInitials(slug, score, done) {
    injectStyle();
    const remembered = lastInitials();
    const chars = (remembered || 'AAA').split('');
    let cur = 0;
    const top10 = qualifies(slug, score, remembered);
    const modal = document.createElement('div');
    modal.className = 'sm-lb-modal';
    modal.innerHTML = `
      <h2>${top10 ? 'NEW HIGH SCORE!' : 'SIGN THE BOARD'}</h2>
      <div class="sm-sub">Score ${Math.round(score).toLocaleString()} — ${top10
        ? 'you made the global top 10!'
        : 'every run is recorded on the global board.'} ${remembered ? 'Press Enter to sign as ' + remembered + ', or change your initials' : 'Enter your initials'}</div>
      <div class="sm-slots"></div>
      <div class="sm-hint">Type A–Z · ← → move · ↑ ↓ change · Enter to submit<br>Gamepad: stick/D-pad to pick · A to submit · B to clear</div>
      <button class="sm-submit">SUBMIT</button>
    `;
    const slots = modal.querySelector('.sm-slots');
    function render() {
      slots.innerHTML = '';
      chars.forEach((c, i) => {
        const slot = document.createElement('div');
        slot.className = 'sm-slot' + (i === cur ? ' active' : '');
        slot.innerHTML = `<div class="sm-arrow" data-up="${i}">▲</div>
          <div class="sm-char">${c}</div>
          <div class="sm-arrow" data-down="${i}">▼</div>`;
        slots.appendChild(slot);
      });
    }
    render();

    function cycle(i, dir) {
      let code = chars[i].charCodeAt(0) - 65;
      code = (code + dir + 26) % 26;
      chars[i] = String.fromCharCode(65 + code);
      render();
    }
    function submit() {
      window.removeEventListener('keydown', onKey, true);
      padOn = false;
      add(slug, chars.join(''), score);
      modal.remove();
      if (done) done();
    }

    // ---- Gamepad ----
    // This modal is DOM-driven and listens for real keydown events, but
    // arcade-controls.js never dispatches any — it writes keys[code] straight
    // into the game's own object. So a pad is invisible here and a controller
    // player cannot enter their initials in any game. Poll it directly for as
    // long as the modal is up.
    let padOn = true, padPrev = {}, padNext = 0;
    function padPoll() {
      if (!padOn) return;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let pad = null;
      for (let i = 0; i < pads.length; i++) if (pads[i]) { pad = pads[i]; break; }
      if (pad) {
        const held = n => !!(pad.buttons[n] && pad.buttons[n].pressed);
        const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
        const st = {
          left: ax < -0.5 || held(14), right: ax > 0.5 || held(15),
          up: ay < -0.5 || held(12), down: ay > 0.5 || held(13),
          ok: held(0) || held(9), back: held(1)
        };
        const now = Date.now();
        // fire on press, then repeat while held (long delay first, then fast)
        const act = (k, fn) => {
          if (!st[k]) return;
          if (!padPrev[k]) { fn(); padNext = now + 340; }
          else if (now >= padNext) { fn(); padNext = now + 140; }
        };
        act('left', () => { cur = Math.max(0, cur - 1); render(); });
        act('right', () => { cur = Math.min(2, cur + 1); render(); });
        act('up', () => cycle(cur, 1));
        act('down', () => cycle(cur, -1));
        if (st.back && !padPrev.back) { chars[cur] = 'A'; if (cur > 0) cur--; render(); }
        if (st.ok && !padPrev.ok) { submit(); return; }
        padPrev = st;
      }
      requestAnimationFrame(padPoll);
    }
    requestAnimationFrame(padPoll);

    slots.addEventListener('click', e => {
      const up = e.target.getAttribute('data-up');
      const down = e.target.getAttribute('data-down');
      if (up !== null && up !== undefined) { cur = +up; cycle(cur, 1); }
      else if (down !== null && down !== undefined) { cur = +down; cycle(cur, -1); }
    });
    modal.querySelector('.sm-submit').addEventListener('click', submit);

    function onKey(e) {
      // stopImmediatePropagation: the game's own keydown handler is also on
      // window, and plain stopPropagation would not block same-node listeners
      // (Space would restart the game underneath the modal)
      e.stopImmediatePropagation();
      e.preventDefault();
      // Keys still held from gameplay (WASD, arrows, Space, X...) keep firing
      // auto-repeat keydowns, and many are letters — they filled in initials
      // before the player noticed the game had ended. Only fresh presses
      // count, and not in the first moment after the prompt appears.
      if (e.repeat || Date.now() - openedAt < 450) return;
      const k = e.key;
      if (/^[a-zA-Z]$/.test(k)) {
        chars[cur] = k.toUpperCase();
        if (cur < 2) cur++;
        render();
      } else if (k === 'Backspace') {
        chars[cur] = 'A';
        if (cur > 0) cur--;
        render();
      } else if (k === 'ArrowLeft') { cur = Math.max(0, cur - 1); render(); }
      else if (k === 'ArrowRight') { cur = Math.min(2, cur + 1); render(); }
      else if (k === 'ArrowUp') { cycle(cur, 1); }
      else if (k === 'ArrowDown') { cycle(cur, -1); }
      else if (k === 'Enter') { submit(); }
    }
    const openedAt = Date.now();
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(modal);
  }

  // Convenience: if the score qualifies, prompt for initials, then run `done`.
  // In attract mode it skips everything and just runs `done`.
  function submitFlow(score, done) {
    const slug = API.slug;
    // Every game ends through here, so it doubles as the "games finished"
    // count on the private dashboard.
    if (!attract) api().then(a => a.track('finish', slug)).catch(() => {});
    // Initials entry is DOM-only and cannot be seen on the canvas presented
    // inside WebXR. Bank a headset score and continue to the game-over screen.
    if (typeof ArcadeVR !== 'undefined' && ArcadeVR.active) {
      if (!attract && score > 0) add(slug, lastInitials() || 'VRP', score);
      if (done) done();
      return;
    }
    // Every scoring run is recorded, not just top-10 ones, so the global board
    // holds everyone who played; the prompt says which case this is.
    if (attract || !(score > 0)) { if (done) done(); return; }
    promptInitials(slug, score, done);
  }

  // ---- Attract mode: auto-start & auto-restart for hub previews ----
  // Games declare gameRunning/startGame with let/function, so we can't read
  // window.gameRunning reliably. Instead we use the start overlay as the
  // "not playing" signal: whenever it's visible we (re)start the game.
  function startFn() {
    return (typeof window.startGame === 'function' && window.startGame) ||
           (typeof window.startRace === 'function' && window.startRace) || null;
  }
  function injectAttractChrome() {
    // strip page chrome so the iframe preview shows only the game canvas
    const s = document.createElement('style');
    s.textContent = `
      h1, .subtitle, .sub, .hud, .controls, .note { display:none !important; }
      html, body { margin:0 !important; padding:0 !important; overflow:hidden !important;
        height:100% !important; background:#07040f !important; }
      body { display:flex !important; align-items:center !important; justify-content:center !important; }
      #gameCanvas { width:100% !important; height:100% !important; object-fit:cover;
        max-width:100% !important; border:none !important; box-shadow:none !important; border-radius:0 !important; }
      .start-overlay { display:none !important; }
    `;
    document.head.appendChild(s);
  }

  function startAttract() {
    if (!attract) return;
    injectAttractChrome();
    const begin = startFn();
    if (begin) { try { begin(); } catch (e) {} }
    setInterval(() => {
      const ov = document.getElementById('startOverlay');
      const waiting = !ov || !ov.classList.contains('hidden'); // overlay visible = game over / idle
      if (waiting) {
        const s = startFn();
        if (s) { try { s(); } catch (e) {} }
        if (ov) ov.classList.add('hidden');
      }
    }, 500);
  }
  if (attract) window.addEventListener('load', startAttract);

  // ---- Persistent way out (skipped in attract-mode previews) ----
  // Deliberately NOT the full site bar (/shared/site-nav.js). Games are
  // fixed-size canvases, several centred against the viewport, so a 64px bar
  // would mean re-centring ten bespoke layouts and would permanently eat play
  // area. The site runs two tiers of chrome by mode: pages you browse get the
  // full bar, experiences you are inside (games, and the 3D rooms) get minimal
  // chrome plus a clear way out.
  //
  // That minimal chrome is /shared/room-menu.js — the same Exit + room menu the
  // gallery and theatre viewers use. This file used to hand-roll its own
  // two-link `.sm-nav` instead, which looked near-identical but only offered
  // "← Arcade" and "Plumbmonkey Home": leaving a game for the Music Sandbox
  // took three clicks here and one click in the 3D rooms, and the two copies of
  // the styling had already started to drift. Sharing the component also means
  // the games pick up rooms.js, so a room added to the nav appears in-game too.
  //
  // Injected rather than <script>-tagged into fourteen game pages, so the games
  // stay untouched. rooms.js must run before room-menu.js, and dynamically
  // created scripts do not preserve document order, so they are chained on load
  // rather than appended together.
  function injectNav() {
    if (attract || document.querySelector('.pm-room-menu')) return;

    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/shared/room-menu.css';
    document.head.appendChild(css);

    const rooms = document.createElement('script');
    rooms.src = '/shared/rooms.js';
    rooms.onload = () => {
      const menu = document.createElement('script');
      menu.src = '/shared/room-menu.js';
      menu.dataset.exit = '/arcade';    // back to the cabinet the game sits in
      menu.dataset.room = '/arcade';    // highlight Arcade in the room list
      menu.dataset.exitLabel = 'Arcade';
      menu.dataset.side = 'left';       // top-right is the fullscreen button
      menu.dataset.z = '9998';          // the band the games' own overlays use
      document.head.appendChild(menu);
    };
    document.head.appendChild(rooms);
  }
  if (!attract && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', injectNav);
    } else {
      injectNav();
    }
  }

  // ---- Touch controls (phones/tablets) ----
  // Directional & action buttons synthesize KeyboardEvents on window, so every
  // game's existing key handler works untouched. The two aim games also get
  // canvas-touch → mouse translation. Skipped in attract previews & on desktop.
  // ?touch=1 forces controls on (hybrid devices / testing); ?touch=0 forces off
  const forceTouch = /[?&]touch=1\b/.test(location.search);
  const forceNoTouch = /[?&]touch=0\b/.test(location.search);
  const coarse = typeof window !== 'undefined' && window.matchMedia &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const isTouch = !attract && !forceNoTouch && (forceTouch || coarse);

  // per-game layout: pad = 'dpad' (4-way) | 'lr' (steer only); actions = [[label, code]]
  const CONTROL_LAYOUTS = {
    'spectral-manor-revenger':          { pad: 'dpad', actions: [['FIRE', 'Space'], ['BOMB', 'KeyX'], ['WARP', 'KeyC']] },
    'spectral-manor-mess-hall':         { pad: 'dpad', actions: [['THROW', 'Space']], aim: true },
    'spectral-manor-swarm':             { pad: 'dpad', actions: [['FIRE', 'Space'], ['DASH', 'ShiftLeft']], aim: true },
    'spectral-skyline':                 { pad: 'lr',   actions: [['FLAP', 'Space'], ['DIVE', 'ArrowDown']] },
    'spectral-manor-soul-circuit':      { pad: 'dpad', actions: [] },
    'spectral-manor-crystal-dimension': { pad: 'lr',   actions: [['THRUST', 'ArrowUp'], ['FIRE', 'Space'], ['NOVA', 'KeyX']] },
    'spectral-manor-infestation':       { pad: 'dpad', actions: [['FIRE', 'Space']] },
    'spectral-manor-cruise':            { pad: 'lr',   actions: [['GAS', 'ArrowUp'], ['BRAKE', 'ArrowDown'], ['NITRO', 'Space']] },
    // wave 3 (wave3.js host)
    'spectral-manor-beam-me-up':        { pad: 'lr',   actions: [['FIRE', 'Space']] },
    'spectral-manor-amp-rampage':       { pad: 'dpad', actions: [['JUMP', 'Space'], ['FEEDBACK', 'KeyE']] },
    'spectral-manor-graveyard-shift':   { pad: 'lr',   actions: [['JUMP', 'Space'], ['SONIC', 'KeyX'], ['ENTER', 'ArrowDown']] },
    'spectral-manor-hooded':            { pad: 'diag', actions: [] }   // hop game: ↖ ↗ ↙ ↘ are its arrow keys
  };

  function key(code, type) {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code, bubbles: true }));
  }

  function bindHold(el, code) {
    let held = false;
    const down = e => { if (e) { e.preventDefault(); e.stopPropagation(); } if (held) return; held = true; el.classList.add('active'); key(code, 'keydown'); };
    const up = e => { if (e) { e.preventDefault(); e.stopPropagation(); } if (!held) return; held = false; el.classList.remove('active'); key(code, 'keyup'); };
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el.addEventListener('mousedown', down);
    el.addEventListener('mouseup', up);
    el.addEventListener('mouseleave', up);
  }

  function makeBtn(cls, label, code) {
    const b = document.createElement('div');
    b.className = 'sm-tb ' + cls;
    b.textContent = label;
    bindHold(b, code);
    return b;
  }

  function initTouchControls() {
    const layout = CONTROL_LAYOUTS[deriveSlug()];
    if (!layout || document.querySelector('.sm-touch')) return;

    const css = document.createElement('style');
    css.textContent = `
      /* --- reclaim vertical space + keep the WHOLE game on-screen on phones --- */
      body.sm-touch-active { padding: 2px !important; min-height: 0 !important;
        justify-content: flex-start !important; overflow: hidden !important; }
      body.sm-touch-active h1,
      body.sm-touch-active .subtitle,
      body.sm-touch-active .sub,
      body.sm-touch-active .controls,
      body.sm-touch-active .note,
      body.sm-touch-active .hint { display: none !important; }
      body.sm-touch-active .hud { font-size: .68rem !important; gap: .5rem !important; margin: 2px 0 !important; }
      /* fit the canvas inside the viewport (no gameplay off-screen), leaving a
         band at the bottom for the controls so they don't cover the playfield */
      body.sm-touch-active #gameCanvas {
        max-width: 100vw !important;
        max-height: calc(100dvh - 96px) !important;
        height: auto !important; box-shadow: none !important; }

      .sm-touch{position:fixed;left:0;right:0;bottom:0;z-index:9997;display:flex;
        justify-content:space-between;align-items:flex-end;
        padding:8px 10px calc(8px + env(safe-area-inset-bottom));
        pointer-events:none;font-family:'Segoe UI',system-ui,sans-serif;touch-action:none}
      .sm-touch .sm-cluster{pointer-events:auto;display:flex;gap:10px;align-items:flex-end}
      .sm-tb{pointer-events:auto;display:flex;align-items:center;justify-content:center;
        color:#e9d5ff;background:rgba(26,16,37,.66);border:2px solid #7c3aed;border-radius:12px;
        font-weight:700;letter-spacing:1px;user-select:none;-webkit-user-select:none;touch-action:none;
        box-shadow:0 0 14px rgba(124,58,237,.3);backdrop-filter:blur(3px)}
      .sm-tb.active{background:rgba(124,58,237,.85);border-color:#e879f9;box-shadow:0 0 22px rgba(232,121,249,.7)}
      .sm-dir{width:52px;height:52px;font-size:1.4rem}
      .sm-lr{width:64px;height:60px;font-size:1.7rem}
      .sm-act{width:64px;height:64px;border-radius:50%;font-size:.72rem}
      .sm-dpad{display:grid;grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,52px);gap:5px}
      .sm-dpad .sm-up{grid-area:1/2} .sm-dpad .sm-left{grid-area:2/1}
      .sm-dpad .sm-right{grid-area:2/3} .sm-dpad .sm-down{grid-area:3/2}
      .sm-diag{display:grid;grid-template-columns:repeat(2,60px);grid-template-rows:repeat(2,60px);gap:8px}
      .sm-diag .sm-dir{width:60px;height:60px;font-size:1.6rem}
      .sm-actions{flex-direction:row}
      /* These games are 16:9, so in portrait the canvas is capped by screen
         width and a lot of height goes unused — nudge the player to rotate,
         where the side-gutter layout gives a much bigger play area. */
      .sm-rotate-hint{position:fixed;left:0;right:0;top:52%;z-index:9995;text-align:center;
        pointer-events:none;font:600 .78rem system-ui,sans-serif;color:#a78bfa;opacity:.75}
      @media (min-height:461px){ .sm-rotate-hint{display:block} }
      @media (max-height:460px){ .sm-rotate-hint{display:none} }
      /* narrow phones — shrink so 2-action layouts never clip the right edge */
      @media (max-width:380px){
        .sm-dir{width:46px;height:46px} .sm-dpad{grid-template-columns:repeat(3,46px);grid-template-rows:repeat(3,46px)}
        .sm-lr{width:56px;height:54px} .sm-act{width:56px;height:56px} }
      /* Landscape / short viewports — the game is 16:9 inside a ~2:1 screen, so
         when it fits by height there's spare width at the sides. Put the controls
         in those side gutters instead of a bottom band: the canvas keeps its full
         height (much bigger play area) and nothing overlaps. */
      @media (max-height:460px){
        /* Gutters are sized per side to the controls that actually live there —
           the dpad needs ~150px on the left but the single action button only
           needs ~70px on the right, so an asymmetric page padding reclaims the
           difference for the canvas rather than mirroring the widest side. */
        body.sm-touch-active{ padding: 2px var(--sm-gut-r, 76px) 2px var(--sm-gut-l, 156px) !important; }
        /* at most two action buttons per row, so three-button layouts stack into a
           two-wide block instead of pushing a third button over the game */
        .sm-touch .sm-actions{flex-wrap:wrap;justify-content:flex-end;align-content:flex-end;max-width:118px}
        .sm-diag{grid-template-columns:repeat(2,50px);grid-template-rows:repeat(2,50px);gap:6px}
        .sm-diag .sm-dir{width:50px;height:50px;font-size:1.3rem}
        body.sm-touch-active #gameCanvas{ max-height: calc(100dvh - 26px) !important; max-width: 100% !important; }
        .sm-dir{width:44px;height:44px;font-size:1.2rem} .sm-dpad{grid-template-columns:repeat(3,44px);grid-template-rows:repeat(3,44px);gap:4px}
        .sm-lr{width:56px;height:48px;font-size:1.4rem} .sm-act{width:54px;height:54px;font-size:.66rem}
        .sm-touch{padding:6px 12px calc(6px + env(safe-area-inset-bottom))} }
    `;
    document.head.appendChild(css);
    document.body.classList.add('sm-touch-active');
    document.body.classList.add('sm-pad-' + layout.pad);
    // Landscape side gutters, sized to the controls that live on each side: the
    // pad on the left, up to two 54px action buttons per row on the right.
    const perRow = Math.min(2, layout.actions.length);
    document.body.style.setProperty('--sm-gut-l', ({ dpad: 156, lr: 138, diag: 128 }[layout.pad] || 138) + 'px');
    document.body.style.setProperty('--sm-gut-r', (perRow ? perRow * 54 + (perRow - 1) * 10 + 24 : 24) + 'px');
    addFullscreenBtn();

    const rotate = document.createElement('div');
    rotate.className = 'sm-rotate-hint';
    rotate.textContent = '⟳ Rotate your device for a bigger screen';
    document.body.appendChild(rotate);

    const bar = document.createElement('div');
    bar.className = 'sm-touch';

    // left cluster — directional
    const left = document.createElement('div');
    left.className = 'sm-cluster';
    if (layout.pad === 'dpad') {
      const pad = document.createElement('div');
      pad.className = 'sm-dpad';
      pad.appendChild(makeBtn('sm-dir sm-up', '▲', 'ArrowUp'));
      pad.appendChild(makeBtn('sm-dir sm-left', '◀', 'ArrowLeft'));
      pad.appendChild(makeBtn('sm-dir sm-right', '▶', 'ArrowRight'));
      pad.appendChild(makeBtn('sm-dir sm-down', '▼', 'ArrowDown'));
      left.appendChild(pad);
    } else if (layout.pad === 'diag') {
      const pad = document.createElement('div');
      pad.className = 'sm-diag';
      pad.appendChild(makeBtn('sm-dir', '↖', 'ArrowLeft'));
      pad.appendChild(makeBtn('sm-dir', '↗', 'ArrowUp'));
      pad.appendChild(makeBtn('sm-dir', '↙', 'ArrowDown'));
      pad.appendChild(makeBtn('sm-dir', '↘', 'ArrowRight'));
      left.appendChild(pad);
    } else { // lr
      left.appendChild(makeBtn('sm-lr', '◀', 'ArrowLeft'));
      left.appendChild(makeBtn('sm-lr', '▶', 'ArrowRight'));
    }
    bar.appendChild(left);

    // right cluster — action buttons
    const right = document.createElement('div');
    right.className = 'sm-cluster sm-actions';
    layout.actions.forEach(([label, code]) => right.appendChild(makeBtn('sm-act', label, code)));
    bar.appendChild(right);

    document.body.appendChild(bar);

    // Aim games: drag anywhere on the play area to aim (and auto-fire) via the
    // game's existing mouse handlers. touch-action:none is essential — without
    // it mobile browsers steal the drag as a scroll and aim never registers.
    if (layout.aim) {
      const cv = document.getElementById('gameCanvas');
      if (cv) {
        cv.style.touchAction = 'none';
        const toMouse = (type, t) => cv.dispatchEvent(new MouseEvent(type, { clientX: t.clientX, clientY: t.clientY, bubbles: true }));
        /* When touch-controls.js is driving the twin sticks, stay out of it.
           These synthetic mouse events used to run alongside the sticks: the
           mousedown from ANY touch (even the move thumb, or a resting aim
           thumb) left mouse.down stuck true, and the synthetic mousemove made
           TouchPad think a real mouse had taken over, so nothing released it —
           the gun kept firing with the aim stick not pushed. */
        const padOwns = () => typeof TouchPad !== 'undefined' && TouchPad.enabled;
        cv.addEventListener('touchstart', e => { if (padOwns()) return; e.preventDefault(); const t = e.changedTouches[0]; toMouse('mousemove', t); toMouse('mousedown', t); }, { passive: false });
        cv.addEventListener('touchmove', e => { if (padOwns()) return; e.preventDefault(); toMouse('mousemove', e.changedTouches[0]); }, { passive: false });
        cv.addEventListener('touchend', e => { if (padOwns()) return; e.preventDefault(); toMouse('mouseup', e.changedTouches[0]); }, { passive: false });
        cv.addEventListener('touchcancel', e => { if (padOwns()) return; toMouse('mouseup', e.changedTouches[0]); }, { passive: false });
      }
    }
  }
  if (isTouch && typeof document !== 'undefined') {
    if (document.body) initTouchControls();
    else window.addEventListener('DOMContentLoaded', initTouchControls);
  }

  // ---- Gamepad support (Bluetooth or USB, via the standard Gamepad API) ----
  // A connected controller drives the SAME synthetic key/mouse events as the
  // touch buttons, so every game works untouched. Standard mapping:
  //   left stick + D-pad → arrow keys · face buttons A/B/X/Y → the game's
  //   actions · Start → begin/restart · right stick → aim cursor (aim games).
  let gamepadIndex = null;
  let gamepadTimer = null;       // ~60Hz input poll (setInterval, not rAF, so it
                                 // keeps polling even when the tab isn't painting)
  let aimCursor = null;          // virtual aim cursor in canvas coords (aim games)
  const vk = {};                 // synthetic-key held-state for edge detection
  let prevStart = false, prevAimFire = false;

  function setVK(code, pressed) {
    if (!!vk[code] === !!pressed) return;
    vk[code] = !!pressed;
    key(code, pressed ? 'keydown' : 'keyup');
  }

  function gamepadBadge(on) {
    let b = document.getElementById('sm-gp-badge');
    if (on) {
      if (!b) {
        b = document.createElement('div');
        b.id = 'sm-gp-badge';
        b.textContent = '🎮 Controller';
        // top-centre so it never collides with the back-links (left) or the
        // fullscreen button (right)
        b.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9998;' +
          'font:600 .72rem system-ui,sans-serif;color:#e0d4ff;background:rgba(26,16,37,.85);' +
          'border:1px solid #7c3aed;border-radius:6px;padding:.3rem .6rem;box-shadow:0 0 12px rgba(124,58,237,.4)';
        document.body.appendChild(b);
      }
    } else if (b) { b.remove(); }
  }

  // ---- Fullscreen toggle (touch devices) ----
  // Reclaims the browser's URL bar / toolbars — that chrome is what pushes the
  // bottom controls out of reach — and gives the game the whole screen.
  // Feature-detected: iPhone Safari can't fullscreen arbitrary elements, so the
  // button is simply not shown there rather than silently failing.
  function fullscreenSupported() {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  }
  async function toggleFullscreen() {
    const el = document.documentElement;
    try {
      const isFs = document.fullscreenElement || document.webkitFullscreenElement;
      if (!isFs) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        // Android/Chrome can lock orientation once fullscreen; unsupported
        // elsewhere, so failure here is fine.
        try {
          if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
        } catch (e) {}
      } else {
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (e) {}
  }
  function addFullscreenBtn() {
    if (attract || document.getElementById('sm-fs') || !fullscreenSupported()) return;
    const b = document.createElement('button');
    b.id = 'sm-fs';
    b.textContent = '⛶';
    b.title = 'Fullscreen';
    b.style.cssText = 'position:fixed;top:10px;right:10px;z-index:9998;cursor:pointer;' +
      'font:700 1rem system-ui,sans-serif;color:#c084fc;background:rgba(26,16,37,.8);' +
      'border:1px solid #3b2660;border-radius:6px;padding:.25rem .5rem;line-height:1;touch-action:manipulation';
    b.addEventListener('click', toggleFullscreen);
    document.body.appendChild(b);
  }

  function pollGamepad() {
    if (attract || gamepadIndex === null) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[gamepadIndex];
    if (!gp) return;
    const ax = gp.axes || [], btn = gp.buttons || [];
    const DZ = 0.4;
    const held = i => !!(btn[i] && btn[i].pressed);
    const axis = i => (typeof ax[i] === 'number' ? ax[i] : 0);
    const layout = CONTROL_LAYOUTS[deriveSlug()] || { pad: 'dpad', actions: [] };

    // Directions: left stick + D-pad → arrow keys (edge-detected)
    setVK('ArrowLeft',  axis(0) < -DZ || held(14));
    setVK('ArrowRight', axis(0) >  DZ || held(15));
    setVK('ArrowUp',    axis(1) < -DZ || held(12));
    setVK('ArrowDown',  axis(1) >  DZ || held(13));

    // Face buttons A/B/X/Y (0-3) → the game's actions in order; RT (7) also fires action 0
    layout.actions.forEach(([label, code], i) => {
      setVK(code, held(i) || (i === 0 && held(7)));
    });

    // Start (9) → a momentary Enter to begin / restart (universal start key).
    // Not Space: that is the fire/jump key, and a game must never restart on
    // the same button the player is already mashing.
    const startNow = held(9);
    if (startNow !== prevStart) key('Enter', startNow ? 'keydown' : 'keyup');
    prevStart = startNow;

    // Aim games: right stick steers a virtual cursor; deflection (or RT) fires
    if (layout.aim) {
      const cv = document.getElementById('gameCanvas');
      if (cv) {
        const rx = axis(2), ry = axis(3);
        const mag = Math.hypot(rx, ry);
        if (!aimCursor) aimCursor = { x: cv.width / 2, y: cv.height / 2 };
        if (mag > DZ) {
          aimCursor.x = Math.max(0, Math.min(cv.width, aimCursor.x + rx * 12));
          aimCursor.y = Math.max(0, Math.min(cv.height, aimCursor.y + ry * 12));
        }
        const rect = cv.getBoundingClientRect();
        const clientX = rect.left + (aimCursor.x / cv.width) * rect.width;
        const clientY = rect.top + (aimCursor.y / cv.height) * rect.height;
        cv.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY, bubbles: true }));
        const fireNow = mag > DZ || held(7);
        if (fireNow !== prevAimFire) {
          cv.dispatchEvent(new MouseEvent(fireNow ? 'mousedown' : 'mouseup', { clientX, clientY, bubbles: true }));
          prevAimFire = fireNow;
        }
      }
    }
  }

  function releaseAllVK() {
    Object.keys(vk).forEach(c => setVK(c, false));
    if (prevStart) { key('Enter', 'keyup'); prevStart = false; }
  }

  // Standard gamepads are owned by arcade-controls.js. A second poller here
  // used to dispatch competing key releases and could cancel held input.

  const API = {
    slug: deriveSlug(),
    attract,
    isTouch,
    GAMES,
    get, add, top, qualifies, boardHTML, hallOfFame, promptInitials, submitFlow, injectStyle
  };
  window.Arcade = API;

  // On a real game page, fetch the live board and a run token up front, so
  // qualifies() at game over compares against the global top 10 and the run is
  // timed from when the page opened.
  if (!attract && typeof document !== 'undefined' && slugs.has(API.slug)) {
    fetchTop(API.slug);
    newRun(API.slug);
  }

  // Make the .sm-lb board styling available on every game page (for game-over boards)
  if (typeof document !== 'undefined') {
    if (document.head) injectStyle();
    else window.addEventListener('DOMContentLoaded', injectStyle);
  }
})();
