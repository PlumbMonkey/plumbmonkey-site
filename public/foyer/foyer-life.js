/* ============================================================
   Foyer life — small motion that makes the hall feel inhabited.

     · every candle flame (chandelier and sconces) flickers on its own,
       and the lights they stand for flicker with them;
     · the orb over each open door breathes slowly, out of step with its
       neighbours, so the eye is drawn to where you can go;
     · now and then lightning flashes behind the tall window;
     · dust drifts through the chandelier's light.

   The light rig in viewer.html is fitted to the entry film's last frame, so
   nothing here changes the average level: the flicker swings around 1, and
   the first lightning waits until well after the handover.

   startFoyerLife({ scene, root, chandelier, sconces, moon, liveOrbs })
     returns update(dt), to call once per rendered frame.
   ============================================================ */
import * as THREE from 'three';

export function startFoyerLife({ scene, root, chandelier, sconces, moon, liveOrbs }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Flames: each gets its own material so they do not flicker in lockstep.
  const flames = [];
  root.traverse((o) => {
    if (!o.isMesh || !/^(Sconce|Chand)_Flame/.test(o.name)) return;
    o.material = o.material.clone();
    flames.push({ m: o.material, base: o.material.emissiveIntensity ?? 1,
                  ph: Math.random() * 100, sp: 0.8 + Math.random() * 0.5 });
  });

  const base = {
    chandelier: chandelier.intensity,
    sconces: sconces.map((l) => l.intensity),
    moon: moon.intensity,
  };

  const orbs = liveOrbs.map((o, i) => {
    o.material = o.material.clone();
    return { m: o.material, base: o.material.emissiveIntensity ?? 1, ph: i * 1.7 };
  });

  const sky = root.getObjectByName('Foy_Backdrop');
  const skyBase = sky && sky.material ? sky.material.emissiveIntensity ?? 1 : 1;

  // Dust in the chandelier's light: a slow column of faint specks.
  const N = 180;
  const pos = new Float32Array(N * 3);
  const seed = [];
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * 3.4, a = Math.random() * Math.PI * 2;
    seed.push({ x: Math.cos(a) * r, z: Math.sin(a) * r + 0.2, y: 0.6 + Math.random() * 5,
                ph: Math.random() * 10, v: 0.03 + Math.random() * 0.05 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffd6a0, size: 0.016, transparent: true, opacity: 0.32,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.name = 'FoyerDust';
  dust.raycast = () => {};            // never steals a click from a doorway
  dust.frustumCulled = false;
  scene.add(dust);

  let t = 0, flash = 0, nextFlash = 14 + Math.random() * 8;

  return function update(dt) {
    dt = Math.min(dt, 0.1);
    t += dt;

    // Flicker: a few unrelated sines, so it never settles into a visible beat.
    const f = (ph, sp) => 1 + 0.07 * Math.sin((t * 11.3 + ph) * sp)
                            + 0.05 * Math.sin((t * 17.9 + ph * 1.3) * sp)
                            + 0.03 * Math.sin((t * 5.1 + ph * 0.7) * sp);
    if (!still) {
      for (const fl of flames) fl.m.emissiveIntensity = fl.base * f(fl.ph, fl.sp);
      chandelier.intensity = base.chandelier * (1 + (f(3.1, 1) - 1) * 0.6);
      sconces.forEach((l, i) => { l.intensity = base.sconces[i] * f(7 + i * 4.3, 1.1); });
      for (const o of orbs) o.m.emissiveIntensity = o.base * (1 + 0.22 * Math.sin(t * 1.3 + o.ph));
    }

    // Lightning: a double strike through the window, then a fast fade.
    if (!still) {
      if (t > nextFlash) { flash = 1; nextFlash = t + 9 + Math.random() * 12; }
      const strike = flash > 0.75 || (flash > 0.45 && flash < 0.6) ? flash : flash * 0.3;
      moon.intensity = base.moon * (1 + strike * 5);
      if (sky && sky.material) sky.material.emissiveIntensity = skyBase * (1 + strike * 1.6);
      flash = Math.max(0, flash - dt * 2.2);
    }

    // Dust: rises a little, sways, wraps round.
    for (let i = 0; i < N; i++) {
      const s = seed[i];
      if (!still) s.y += s.v * dt;
      if (s.y > 5.8) s.y = 0.6;
      pos[i * 3] = s.x + 0.25 * Math.sin(t * 0.21 + s.ph);
      pos[i * 3 + 1] = s.y;
      pos[i * 3 + 2] = s.z + 0.25 * Math.cos(t * 0.17 + s.ph);
    }
    geo.attributes.position.needsUpdate = true;
  };
}
