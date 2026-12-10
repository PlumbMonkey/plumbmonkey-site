/* ============================================================
   Gallery atmosphere — what the export could not carry.

   The README lists what the .blend had and glTF does not: the sky behind the
   windows, the fountain's volumetric mist, dust in the air, and most of the
   lighting. This puts a web-side stand-in for each:

     · a moonlit night sky (gradient, stars, moon) on a dome far outside the
       hall, so the clerestory and wing windows look out on something;
     · a slow column of mist over the fountain (soft additive sprites);
     · faint dust drifting through the hall;
     · a museum spotlight over each plinth, so the exhibits read as exhibits
       instead of shapes in the gloom.

   addGalleryLife({ scene, root, plinths }) -> update(dt)
     plinths: Object3D[] (the MOUNT_Pedestal_ nodes), lit from above.
   ============================================================ */
import * as THREE from 'three';

export function addGalleryLife({ scene, root, plinths }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Sky dome -----------------------------------------------------------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { moonDir: { value: new THREE.Vector3(-0.15, 0.55, -1).normalize() } },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 moonDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      void main(){
        float y = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(vec3(0.10,0.09,0.20), vec3(0.015,0.02,0.07), smoothstep(0.0, 0.8, y));
        col = mix(vec3(0.05,0.04,0.06), col, smoothstep(-0.2, 0.05, y));   // dark horizon
        vec3 g = floor(vDir * 420.0);
        float s = h(g);
        col += vec3(0.85,0.88,1.0) * step(0.9975, s) * smoothstep(0.0, 0.25, y) * (0.5 + 0.5 * h(g + 3.1));
        float m = dot(vDir, moonDir);
        col += vec3(0.95,0.93,0.85) * smoothstep(0.9993, 0.9996, m);       // the disc
        col += vec3(0.35,0.40,0.60) * pow(max(m, 0.0), 180.0) * 0.6;          // its halo
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 48, 24), skyMat);
  sky.name = 'GallerySky';
  sky.renderOrder = -10;
  sky.raycast = () => {};
  scene.add(sky);
  scene.background = null;

  // ---- Soft round sprite, shared by mist and dust ----------------------------
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const soft = new THREE.CanvasTexture(c);

  // ---- Fountain mist ------------------------------------------------------
  const fountain = root.getObjectByName('NAV_Fountain');
  const fpos = fountain ? fountain.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.4, 2);
  const MN = 70;
  const mistPos = new Float32Array(MN * 3);
  const mist = [];
  for (let i = 0; i < MN; i++) mist.push({ a: Math.random() * 6.28, r: Math.random() * 1.6, y: Math.random() * 2.2, v: 0.12 + Math.random() * 0.18 });
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  const mistPts = new THREE.Points(mistGeo, new THREE.PointsMaterial({
    map: soft, color: 0xb9a6ff, size: 0.7, transparent: true, opacity: 0.07,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  mistPts.name = 'FountainMist';
  mistPts.frustumCulled = false;
  mistPts.raycast = () => {};
  scene.add(mistPts);

  // ---- Dust ---------------------------------------------------------------
  const DN = 260;
  const dustPos = new Float32Array(DN * 3);
  const dust = [];
  for (let i = 0; i < DN; i++) dust.push({ x: (Math.random() - 0.5) * 22, y: 0.4 + Math.random() * 8, z: (Math.random() - 0.5) * 30, ph: Math.random() * 10, v: 0.02 + Math.random() * 0.04 });
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: soft, color: 0xffe2b8, size: 0.05, transparent: true, opacity: 0.45,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dustPts.name = 'GalleryDust';
  dustPts.frustumCulled = false;
  dustPts.raycast = () => {};
  scene.add(dustPts);

  // ---- Plinth spotlights ----------------------------------------------------
  plinths.forEach((p) => {
    const at = p.getWorldPosition(new THREE.Vector3());
    const s = new THREE.SpotLight(0xfff1dc, 22, 9, Math.PI / 9, 0.55, 1.6);
    s.position.set(at.x * 0.82, at.y + 5.2, at.z);      // tipped in from the aisle side
    s.target.position.copy(at).add(new THREE.Vector3(0, 0.5, 0));
    scene.add(s, s.target);
  });

  let t = 0;
  return function update(dt) {
    dt = Math.min(dt, 0.1);
    if (!still) t += dt;
    for (let i = 0; i < MN; i++) {
      const m = mist[i];
      if (!still) { m.y += m.v * dt; m.a += dt * 0.25; m.r += dt * 0.12; }
      if (m.y > 2.4) { m.y = 0; m.r = Math.random() * 0.6; }
      mistPos[i * 3] = fpos.x + Math.cos(m.a) * m.r;
      mistPos[i * 3 + 1] = fpos.y - 0.2 + m.y;
      mistPos[i * 3 + 2] = fpos.z + Math.sin(m.a) * m.r;
    }
    mistGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < DN; i++) {
      const d = dust[i];
      if (!still) d.y += d.v * dt;
      if (d.y > 8.6) d.y = 0.4;
      dustPos[i * 3] = d.x + 0.3 * Math.sin(t * 0.2 + d.ph);
      dustPos[i * 3 + 1] = d.y;
      dustPos[i * 3 + 2] = d.z + 0.3 * Math.cos(t * 0.16 + d.ph);
    }
    dustGeo.attributes.position.needsUpdate = true;
  };
}
