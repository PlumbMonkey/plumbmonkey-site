/* ============================================================
   Room hotspots — make every clickable thing in a 3D room discoverable.

   The rooms used to reveal what could be clicked only on hover: a label
   appeared once the pointer happened to cross a screen. On a phone there is no
   hover at all, and on a desktop a visitor who did not think to sweep the mouse
   over the furniture never learned the room held apps. So:

     · a numbered pin floats over each target, always, with its name. A pin
       hides while its target is behind something or off screen, so close-up
       views are not littered with pins for things you cannot see.
     · an "In this room" panel lists the same targets as real buttons, numbered
       to match the pins. It is the keyboard / screen-reader route too. It is
       open on arrival and folds itself away the first time the visitor drags
       to look around (unless they opened or closed it themselves).

   createHotspots({ camera, renderer, root, targets, title, side })
     targets: [{ label, sub, live, open(), anchor: Object3D, meshes: [Mesh] }]
     returns { update() }   call update() once per rendered frame.
   ============================================================ */
import * as THREE from 'three';

const CSS = `
.pm-hs-layer { position: fixed; inset: 0; pointer-events: none; z-index: 29; }
.pm-hs-pin { position: absolute; left: 0; top: 0; pointer-events: auto; cursor: pointer;
  display: flex; align-items: center; gap: 7px; padding: 4px 11px 4px 4px; border-radius: 999px;
  background: rgba(10,8,16,.82); border: 1px solid var(--pm-hs-accent, rgba(240,194,116,.6));
  color: #f3eefc; font: 700 11px/1 system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase;
  white-space: nowrap; box-shadow: 0 4px 18px rgba(0,0,0,.55); transition: opacity .25s ease;
  transform: translate(-50%, -100%); will-change: transform; }
.pm-hs-pin:hover, .pm-hs-pin:focus-visible { background: rgba(30,22,44,.95); outline: none;
  box-shadow: 0 0 0 2px var(--pm-hs-accent, #f0c274), 0 6px 22px rgba(0,0,0,.6); }
.pm-hs-pin i { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center;
  background: var(--pm-hs-accent, #f0c274); color: #120d1f; font-style: normal; font-size: 11px; }
.pm-hs-pin::after { content: ""; position: absolute; left: 50%; bottom: calc(-1 * var(--lead, 7px)); width: 1px; height: var(--lead, 7px);
  background: var(--pm-hs-accent, #f0c274); opacity: .7; }
.pm-hs-pin.dim { opacity: 0; pointer-events: none; }
.pm-hs-pin.off { opacity: 0; pointer-events: none; }
.pm-hs-pin.soon i { background: #6c6580; }
.pm-hs-pin .pulse { position: absolute; left: 4px; top: 4px; width: 20px; height: 20px; border-radius: 50%;
  border: 2px solid var(--pm-hs-accent, #f0c274); animation: pm-hs-pulse 2.4s ease-out infinite; pointer-events: none; }
@keyframes pm-hs-pulse { 0% { transform: scale(1); opacity: .8 } 100% { transform: scale(2.1); opacity: 0 } }

.pm-hs-panel { position: fixed; top: 12px; left: 12px; z-index: 31; width: min(280px, calc(100vw - 24px));
  background: rgba(12,10,20,.86); border: 1px solid rgba(240,194,116,.26); border-radius: 12px;
  backdrop-filter: blur(8px); color: #e8e4f2; font: 400 13px/1.35 system-ui, sans-serif;
  box-shadow: 0 8px 30px rgba(0,0,0,.5); }
.pm-hs-panel.right { left: auto; right: 12px; top: 64px; }
.pm-hs-panel > button.head { all: unset; box-sizing: border-box; width: 100%; cursor: pointer;
  display: flex; align-items: center; justify-content: space-between; padding: 10px 13px;
  font: 700 11px system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; color: #f0c274; }
.pm-hs-panel > button.head:focus-visible { outline: 2px solid #f0c274; border-radius: 12px; }
.pm-hs-panel > button.head span { color: #8d86a3; font-size: 14px; letter-spacing: 0; }
.pm-hs-panel ol { list-style: none; margin: 0; padding: 0 6px 8px; }
.pm-hs-panel.closed ol, .pm-hs-panel.closed p { display: none; }
.pm-hs-panel p { margin: -2px 13px 8px; color: #8d86a3; font-size: 11.5px; }
.pm-hs-panel li button { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: grid;
  grid-template-columns: 22px 1fr; gap: 2px 9px; align-items: center; padding: 7px; border-radius: 8px; }
.pm-hs-panel li button:hover, .pm-hs-panel li button:focus-visible { background: rgba(240,194,116,.12); }
.pm-hs-panel li button[disabled] { cursor: not-allowed; opacity: .55; }
.pm-hs-panel li i { grid-row: span 2; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
  background: var(--pm-hs-accent, #f0c274); color: #120d1f; font: 700 11px system-ui; font-style: normal; }
.pm-hs-panel li b { font-weight: 650; color: #f6f1ff; }
.pm-hs-panel li small { color: #9a93ad; font-size: 11.5px; }
@media (max-width: 640px) { .pm-hs-pin b { display: none; } .pm-hs-pin { padding-right: 4px; } }
@media (prefers-reduced-motion: reduce) { .pm-hs-pin .pulse { animation: none; } .pm-hs-pin { transition: none; } }
`;

export function createHotspots({ camera, renderer, root, targets, title = 'In this room', hint, side = 'left', pins = true, folded = false }) {
  if (!document.getElementById('pm-hs-style')) {
    const s = document.createElement('style');
    s.id = 'pm-hs-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  const layer = document.createElement('div');
  layer.className = 'pm-hs-layer';
  document.body.appendChild(layer);
  if (!pins) layer.style.display = 'none';

  const panel = document.createElement('nav');
  panel.className = 'pm-hs-panel' + (side === 'right' ? ' right' : '');
  panel.setAttribute('aria-label', title);
  const head = document.createElement('button');
  head.className = 'head';
  head.type = 'button';
  head.setAttribute('aria-expanded', 'true');
  head.innerHTML = `${title}<span>▾</span>`;
  panel.appendChild(head);
  if (hint) {
    const p = document.createElement('p');
    p.textContent = hint;
    panel.appendChild(p);
  }
  const list = document.createElement('ol');
  panel.appendChild(list);
  document.body.appendChild(panel);
  const setOpen = (open) => {
    panel.classList.toggle('closed', !open);
    head.setAttribute('aria-expanded', String(open));
    head.querySelector('span').textContent = open ? '▾' : '▸';
  };
  let touched = false;
  head.addEventListener('click', () => { touched = true; setOpen(panel.classList.contains('closed')); });
  if (folded || innerWidth < 640) setOpen(false);  // phones: start folded, pins carry it
  renderer.domElement.addEventListener('pointerdown', () => { if (!touched) setOpen(false); touched = true; }, { once: true });

  const items = targets.map((t, i) => {
    const n = String(i + 1);
    const accent = t.accent || '#f0c274';

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'pm-hs-pin' + (t.live === false ? ' soon' : '');
    pin.style.setProperty('--pm-hs-accent', accent);
    pin.setAttribute('aria-label', `${t.label}${t.live === false ? ' (coming soon)' : ''}`);
    pin.innerHTML = `<i>${n}</i><b></b>${t.live === false ? '' : '<span class="pulse"></span>'}`;
    pin.querySelector('b').textContent = t.label;
    pin.tabIndex = -1;                             // the panel is the keyboard route
    pin.addEventListener('click', (e) => { e.stopPropagation(); if (t.live !== false) t.open(); });
    layer.appendChild(pin);

    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--pm-hs-accent', accent);
    b.innerHTML = `<i>${n}</i><b></b><small></small>`;
    b.querySelector('b').textContent = t.label;
    b.querySelector('small').textContent = t.live === false ? 'Coming soon' : (t.sub || 'Open');
    if (t.live === false) b.disabled = true;
    b.addEventListener('click', () => t.open());
    li.appendChild(b);
    list.appendChild(li);

    // pin sits just above the top-centre of the target
    const bb = new THREE.Box3();
    (t.meshes && t.meshes.length ? t.meshes : [t.anchor]).forEach((m) => bb.expandByObject(m));
    const point = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + (t.lift ?? 0.06), (bb.min.z + bb.max.z) / 2);
    // Visibility is judged at the target's centre, not at the pin: a chain or
    // a frame edge just above a screen must not hide the pin for a screen
    // that is in plain view.
    const centre = bb.getCenter(new THREE.Vector3());
    const own = new Set(t.meshes || [t.anchor]);
    return { t, pin, point, centre, own, dim: false, small: b.querySelector('small') };
  });

  const v = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  let frame = 0;

  function update() {
    if (!pins) return;                 // list-only mode: no pins to place
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    const checkOcclusion = root && (frame++ % 12 === 0);
    const placed = [];
    for (const it of items) {
      v.copy(it.point).project(camera);
      const behind = v.z > 1 || v.z < -1;
      const out = Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
      it.pin.classList.toggle('off', behind || out);
      if (behind || out) continue;
      // Pins whose targets are close on screen (a far-off console, say)
      // would cover each other: lift a pin above any already placed one it
      // overlaps, and stretch its leader line down to the target.
      const px = (v.x * 0.5 + 0.5) * w, py = (-v.y * 0.5 + 0.5) * h;
      let lift = 0;
      if (!it.dim) {
        const pw = it.pin.offsetWidth, ph = it.pin.offsetHeight;
        const hits = (y) => placed.some((b) => px - pw / 2 < b.r && px + pw / 2 > b.l && y - ph < b.b && y > b.t);
        while (lift < 4 * (ph + 6) && hits(py - lift)) lift += ph + 6;
        placed.push({ l: px - pw / 2, r: px + pw / 2, t: py - lift - ph, b: py - lift });
      }
      it.pin.style.setProperty('--lead', (7 + lift) + 'px');
      it.pin.style.transform = `translate(${px}px, ${py - lift}px) translate(-50%, -100%)`;
      if (checkOcclusion) {
        const dir = it.centre.clone().sub(camera.position);
        const dist = dir.length();
        ray.set(camera.position, dir.normalize());
        ray.far = dist;
        const hit = ray.intersectObject(root, true).find((x) => x.object.visible !== false);
        it.dim = !!hit && hit.distance < dist - 0.25 && !it.own.has(hit.object);
        it.pin.classList.toggle('dim', it.dim);
      }
    }
  }

  return {
    update,
    setVisible(on) { panel.style.display = on ? '' : 'none'; layer.style.display = on && pins ? '' : 'none'; },
    // Change one entry's second line in the list (e.g. once a room knows more).
    setSub(index, text) { const it = items[index]; if (it) it.small.textContent = text; },
    setOpen,
  };
}
