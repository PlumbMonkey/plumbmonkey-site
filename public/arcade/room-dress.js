/* ============================================================
   The Arcade, dressed.
   The cabinets and their live screens were right; the room around them read
   as a beige corridor with a flat brown floor. This gives it an arcade's
   own look without touching the model:

   - a neon arcade carpet. ROOM_Carpet ships with a texture slot but no UVs,
     so it rendered as one flat colour; it gets planar UVs and a generated,
     tiling pattern that glows faintly, like carpet under blacklight;
   - deep plum panelling in place of the white-lit beige, so the neon strips,
     marquees and screens carry the room;
   - a warm spotlight on the high-score board, which sat in the darkest
     corner.
   ============================================================ */

const NEON = ['#29f0ff', '#ff3fd2', '#ffe14a', '#8a5cff', '#3dff9a'];

// One tile of carpet: dark navy with scattered neon squiggles, triangles,
// rings and dots. Every shape is drawn at its wrap-around offsets too, so the
// tile repeats with no seam.
function carpetTile(size = 512, seed = 11) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  g.fillStyle = '#0c0a1e';
  g.fillRect(0, 0, size, size);
  // faint speckle
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(120,110,200,${0.05 + rnd() * 0.08})`;
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
  const wrap = (fn) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 34; i++) {
    const x = rnd() * size, y = rnd() * size, col = NEON[Math.floor(rnd() * NEON.length)];
    const kind = Math.floor(rnd() * 4), r = 10 + rnd() * 20, a = rnd() * Math.PI * 2;
    wrap(() => {
      g.translate(x, y); g.rotate(a);
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 4;
      g.beginPath();
      if (kind === 0) {                          // squiggle
        g.moveTo(-r * 1.6, 0);
        for (let k = -1.6; k <= 1.6; k += 0.4) g.lineTo(k * r, Math.sin(k * 4) * r * 0.35);
        g.stroke();
      } else if (kind === 1) {                   // triangle outline
        g.moveTo(0, -r); g.lineTo(r * 0.9, r * 0.6); g.lineTo(-r * 0.9, r * 0.6); g.closePath(); g.stroke();
      } else if (kind === 2) {                   // ring
        g.arc(0, 0, r * 0.6, 0, Math.PI * 2); g.stroke();
      } else {                                   // dot cluster
        for (let k = 0; k < 3; k++) { g.moveTo(k * 9 + 4, 0); g.arc(k * 9, 0, 4, 0, Math.PI * 2); }
        g.fill();
      }
    });
  }
  return cv;
}

export function dressCarpet(THREE, root, renderer) {
  const carpet = root.getObjectByName('ROOM_Carpet');
  if (!carpet) return;
  const geo = carpet.geometry;
  const pos = geo.attributes.position;
  // Planar UVs in metres across the floor: one tile per 1.6 m.
  const TILE = 2.4;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / TILE;
    uv[i * 2 + 1] = pos.getZ(i) / TILE;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const tex = new THREE.CanvasTexture(carpetTile());
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const m = carpet.material.clone();
  m.map = tex;
  m.color.set(0xffffff);
  m.emissiveMap = tex;                 // the blacklight glow
  m.emissive.set(0xffffff);
  m.emissiveIntensity = 0.12;
  m.roughness = 0.95;
  m.metalness = 0;
  m.needsUpdate = true;
  carpet.material = m;
}

export function darkenPanels(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh || seen.has(o.material) || o.material.name !== 'ROOM_Panel') return;
    seen.add(o.material);
    o.material.color.set(0xa06a9c);   // plum (the room's dim rig darkens it a lot)
    o.material.roughness = 0.6;
  });
}

export function lightBoard(THREE, scene, centre) {
  const spot = new THREE.SpotLight(0xffd8a0, 16, 6, Math.PI / 6, 0.6, 2);
  spot.position.set(centre.x + 1.6, centre.y + 1.5, centre.z);
  spot.target.position.copy(centre);
  scene.add(spot, spot.target);
  return spot;
}
