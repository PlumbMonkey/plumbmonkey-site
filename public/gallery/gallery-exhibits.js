/* ============================================================
   Gallery exhibits — make the collection something you can look at.

   The hall was a place to orbit and nothing more: no exhibit could be
   picked, and the 21 paintings were small rectangles on far walls. This:

     · lists the exhibits ("In this room", numbered pins over each) and flies
       the camera up to whichever is picked;
     · makes every painting clickable: the camera flies to face it and a
       viewer opens with the picture at full size, ‹ › to walk the
       collection (the camera follows), Esc or ✕ to close.

   Flights turn and travel together over ~1 s, eased; a drag cancels one.
   Reduced motion jumps instead.

   setupExhibits({ camera, controls, renderer, root, createHotspots })
     -> { update(dt) }   call once per rendered frame.
   ============================================================ */
import * as THREE from 'three';

const EXHIBITS = [
  { label: 'Electric guitar', node: 'EX_Guitar_Pivot' },
  { label: 'Ibanez RG', node: 'EX_Ibanez_RG_Pivot' },
  { label: 'Bass guitar', node: 'EX_Bass_Pivot' },
  { label: 'Keyboard', node: 'EX_Keyboard' },
  { label: 'The fountain', node: 'GAL_Fnt_Basin', size: 3.4 },
  { label: 'The manor, in miniature', node: 'EX_HouseMini_Pivot' },
  { label: 'Drum kit', node: 'EX_DrumKit_Mini' },
  { label: 'Guitar amp', node: 'EX_Guitar_Amp' },
  { label: 'The band wing', node: 'EX_GuitarAmp_WingEN', also: ['EX_BassAmp_WingEN'], camera: 'CAM_WingEN' },
];

// Texture names that are only a file's default name, not a title.
const UNTITLED = /^(screenshot|sddefault|maxresdefault|hqdefault|mqdefault|mq\d|image|img)/i;

const CSS = `
#gal-view{position:fixed;inset:0;z-index:60;display:none;place-items:center;
  background:rgba(4,3,8,.82);backdrop-filter:blur(3px)}
#gal-view.on{display:grid}
#gal-view figure{margin:0;display:grid;gap:12px;justify-items:center;max-width:min(1100px,94vw)}
#gal-view canvas{max-width:min(1100px,94vw);max-height:76vh;width:auto;height:auto;border-radius:4px;
  box-shadow:0 0 0 10px #2a1d12,0 0 0 13px #b08a4a,0 24px 80px rgba(0,0,0,.8)}
#gal-view figcaption{font:600 13px system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#e9d6ad}
#gal-view figcaption small{display:block;margin-top:4px;text-align:center;letter-spacing:.06em;
  text-transform:none;font-weight:500;color:#9a8fae}
#gal-view button{position:absolute;cursor:pointer;border:1px solid rgba(240,194,116,.45);border-radius:999px;
  background:rgba(14,11,20,.9);color:#f3e2bf;font:700 18px/1 system-ui,sans-serif;width:46px;height:46px}
#gal-view button:hover,#gal-view button:focus-visible{background:rgba(240,194,116,.9);color:#17121f;outline:none}
#gal-view .x{top:16px;right:16px}
#gal-view .prev{left:16px;top:50%;transform:translateY(-50%)}
#gal-view .next{right:16px;top:50%;transform:translateY(-50%)}
#gal-tip{position:fixed;z-index:32;pointer-events:none;opacity:0;transform:translate(-50%,-160%);
  transition:opacity .15s;padding:6px 11px;border-radius:999px;background:rgba(10,8,16,.9);
  border:1px solid rgba(240,194,116,.45);color:#f0c274;font:700 11px system-ui,sans-serif;
  letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
#gal-tip.on{opacity:1}
@media (prefers-reduced-motion: reduce){#gal-tip{transition:none}}`;

export function setupExhibits({ camera, controls, renderer, root, createHotspots }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  // ---- Flight ---------------------------------------------------------------
  let flight = null;
  function flyTo(pos, target) {
    if (still) {
      camera.position.copy(pos); controls.target.copy(target); controls.update(); return;
    }
    flight = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target };
  }
  renderer.domElement.addEventListener('pointerdown', () => { flight = null; });

  const meshesOf = (o) => { const m = []; o.traverse((n) => { if (n.isMesh) m.push(n); }); return m; };
  const boxOf = (objs) => { const b = new THREE.Box3(); objs.forEach((o) => b.expandByObject(o)); return b; };

  /* Which way a flat thing faces: its thinnest axis, signed toward open
     space (the side where a short ray meets nothing). */
  const probe = new THREE.Raycaster();
  function facing(box) {
    const size = box.getSize(new THREE.Vector3());
    const axis = size.x < size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const c = box.getCenter(new THREE.Vector3());
    let best = axis, room = -1;
    for (const s of [1, -1]) {
      const d = axis.clone().multiplyScalar(s);
      probe.set(c.clone().addScaledVector(d, Math.max(size.x, size.z) < 0.5 ? 0.3 : 0.15), d);
      probe.far = 4;
      const hit = probe.intersectObject(root, true)[0];
      const free = hit ? hit.distance : 4;
      if (free > room) { room = free; best = d; }
    }
    return best;
  }

  // ---- Exhibits ---------------------------------------------------------------
  const camByName = {};
  root.traverse((o) => { if (o.isCamera) camByName[o.name] = o; });

  function visitExhibit(ex) {
    const objs = [ex.obj, ...(ex.alsoObjs || [])];
    if (ex.camera && camByName[ex.camera]) {
      const c = camByName[ex.camera];
      const p = c.getWorldPosition(new THREE.Vector3());
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()));
      flyTo(p, p.clone().addScaledVector(d, 6));
      return;
    }
    const box = boxOf(objs.flatMap(meshesOf).length ? objs.flatMap(meshesOf) : objs);
    const c = box.getCenter(new THREE.Vector3());
    const size = ex.size || Math.max(0.6, box.getSize(new THREE.Vector3()).length());
    // Step back toward the middle of the hall, a little above eye level.
    const out = Math.abs(c.x) > 1 ? new THREE.Vector3(-Math.sign(c.x), 0, 0) : new THREE.Vector3(0, 0, 1);
    const dist = Math.max(1.8, size * 1.5);
    flyTo(c.clone().addScaledVector(out, dist).add(new THREE.Vector3(0, Math.min(1.2, size * 0.35), 0)), c);
  }

  const exhibits = EXHIBITS.map((e) => ({ ...e, obj: root.getObjectByName(e.node),
    alsoObjs: (e.also || []).map((n) => root.getObjectByName(n)).filter(Boolean) }))
    .filter((e) => e.obj);

  // ---- Paintings --------------------------------------------------------------
  const works = [];
  root.traverse((o) => {
    if (!o.isMesh || !/^GAL_Artwork_/.test(o.name)) return;
    const img = o.material && o.material.map && o.material.map.image;
    if (!img) return;
    const name = (o.material.map.name || '').trim();
    works.push({ mesh: o, img, title: name && !UNTITLED.test(name) ? name : '' });
  });
  // A walk round the hall: west niches, west wings, the balcony, east wings, east niches.
  const orderKey = (m) => { const p = m.getWorldPosition(new THREE.Vector3()); return (p.x < 0 ? 0 : 2) + (p.x < 0 ? -p.z : p.z) / 100 + (Math.abs(p.x) < 1 ? 1 : 0); };
  works.sort((a, b) => orderKey(a.mesh) - orderKey(b.mesh));
  const workByMesh = new Map(works.map((w, i) => [w.mesh, i]));

  function visitWork(i) {
    const w = works[i];
    const box = new THREE.Box3().setFromObject(w.mesh);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const n = facing(box);
    const tall = Math.max(size.y, Math.max(size.x, size.z) / camera.aspect);
    const dist = Math.max(1.4, (tall / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.5);
    flyTo(c.clone().addScaledVector(n, dist), c);
  }

  // The viewer
  const view = document.createElement('div');
  view.id = 'gal-view';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', 'Painting');
  view.innerHTML = '<figure><canvas></canvas><figcaption></figcaption></figure>' +
    '<button class="prev" type="button" aria-label="Previous painting">‹</button>' +
    '<button class="next" type="button" aria-label="Next painting">›</button>' +
    '<button class="x" type="button" aria-label="Close">✕</button>';
  document.body.appendChild(view);
  const canvas = view.querySelector('canvas');
  const cap = view.querySelector('figcaption');
  let current = -1;

  function show(i) {
    current = (i + works.length) % works.length;
    const w = works[current];
    const iw = w.img.width || w.img.naturalWidth, ih = w.img.height || w.img.naturalHeight;
    canvas.width = iw; canvas.height = ih;
    canvas.getContext('2d').drawImage(w.img, 0, 0, iw, ih);
    cap.innerHTML = '';
    cap.appendChild(document.createTextNode(w.title || 'From the collection'));
    const s = document.createElement('small');
    s.textContent = `Painting ${current + 1} of ${works.length}`;
    cap.appendChild(s);
    view.classList.add('on');
    visitWork(current);
  }
  function hide() { view.classList.remove('on'); current = -1; }
  view.querySelector('.prev').addEventListener('click', () => show(current - 1));
  view.querySelector('.next').addEventListener('click', () => show(current + 1));
  view.querySelector('.x').addEventListener('click', hide);
  view.addEventListener('click', (e) => { if (e.target === view) hide(); });
  addEventListener('keydown', (e) => {
    if (current < 0) return;
    if (e.key === 'Escape') hide();
    else if (e.key === 'ArrowLeft') show(current - 1);
    else if (e.key === 'ArrowRight') show(current + 1);
  });

  // ---- The list and pins ------------------------------------------------------
  const hotspots = createHotspots({
    camera, renderer, root,
    title: 'In this room',
    hint: 'Pick an exhibit to walk up to it, or click any painting.',
    targets: [
      ...exhibits.map((e) => ({ label: e.label, sub: e.camera ? 'Amps and gear' : 'On display', live: true,
        meshes: meshesOf(e.obj).length ? meshesOf(e.obj) : undefined, anchor: e.obj,
        open: () => { hide(); visitExhibit(e); } })),
      ...(works.length ? [{ label: 'The paintings', sub: `${works.length} works · walk the collection`, live: true,
        anchor: works[0].mesh, meshes: [works[0].mesh], open: () => show(0) }] : []),
    ],
  });

  // ---- Clicking a painting ------------------------------------------------------
  const tip = document.createElement('div');
  tip.id = 'gal-tip';
  tip.textContent = 'View painting';
  document.body.appendChild(tip);
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function workAt(x, y) {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(root, true)[0];
    return hit && workByMesh.has(hit.object) ? workByMesh.get(hit.object) : -1;
  }
  let down = null, pending = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  el.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    down = null;
    if (moved > 6) return;
    const i = workAt(e.clientX, e.clientY);
    if (i >= 0) show(i);
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pending = [e.clientX, e.clientY]; });
  el.addEventListener('pointerleave', () => { pending = null; tip.classList.remove('on'); el.style.cursor = ''; });

  return {
    update(dt) {
      if (flight) {
        flight.t = Math.min(1, flight.t + dt / 1.0);
        const k = flight.t < 0.5 ? 2 * flight.t * flight.t : 1 - Math.pow(-2 * flight.t + 2, 2) / 2;
        camera.position.lerpVectors(flight.p0, flight.p1, k);
        controls.target.lerpVectors(flight.t0, flight.t1, k);
        if (flight.t >= 1) flight = null;
      }
      if (pending) {
        const i = workAt(pending[0], pending[1]);
        tip.classList.toggle('on', i >= 0);
        el.style.cursor = i >= 0 ? 'pointer' : '';
        if (i >= 0) { tip.style.left = pending[0] + 'px'; tip.style.top = pending[1] + 'px'; }
        pending = null;
      }
      hotspots.update();
    },
    works: () => works.map((w) => w.title || w.mesh.name),
    show, visitExhibit: (i) => visitExhibit(exhibits[i]),
  };
}
