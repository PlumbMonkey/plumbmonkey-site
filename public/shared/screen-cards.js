/* ============================================================
   Screen cards — crisp, readable "app screens" for the 3D rooms.

   The rooms' screens were either baked textures (blurry at a distance, and
   they showed busy UI that did not say what the screen was for) or plain
   emissive boxes with no texture at all (the Luminarium's three consoles read
   as blank pastel panels). Each screen is a door into an app, so it should say
   which app, what it does, and that you can click it.

   Two ways onto a mesh:
     paintScreen(mesh, spec)   the screen is a textured quad: its UVs already
                               span the glass, so the card replaces its map.
     overlayScreen(mesh, spec) the screen is a box with no UVs: a plane carrying
                               the card is laid just in front of its face.

   spec = { accent, kicker, title, body: [lines], cta, art(g, x, y, w, h) ,
            width, height }   (width/height = canvas pixels; default 1024×640)

   The card is drawn once. Nothing here animates, so it costs one texture.
   ============================================================ */
import * as THREE from 'three';

const FONT = '"Futura", "Century Gothic", "Josefin Sans", "Trebuchet MS", system-ui, sans-serif';

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fitFont(g, text, weight, size, maxW, min = 14) {
  g.font = `${weight} ${size}px ${FONT}`;
  while (size > min && g.measureText(text).width > maxW) g.font = `${weight} ${--size}px ${FONT}`;
  return size;
}

export function drawCard(spec) {
  const W = spec.width || 1024, H = spec.height || 640;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const accent = spec.accent || '#f0c274';
  const pad = Math.round(W * 0.06);

  // glass: deep background, faint accent wash from the top, scanlines
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#120d1f');
  bg.addColorStop(1, '#07050d');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const wash = g.createRadialGradient(W * 0.5, -H * 0.2, 10, W * 0.5, -H * 0.2, H * 1.2);
  wash.addColorStop(0, accent + '55');
  wash.addColorStop(1, accent + '00');
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);

  // frame
  g.strokeStyle = accent;
  g.globalAlpha = 0.85;
  g.lineWidth = Math.max(4, W * 0.006);
  roundRect(g, g.lineWidth, g.lineWidth, W - g.lineWidth * 2, H - g.lineWidth * 2, W * 0.025);
  g.stroke();
  g.globalAlpha = 1;

  let y = pad;
  g.textBaseline = 'top';
  g.textAlign = 'left';

  if (spec.kicker) {
    g.fillStyle = accent;
    fitFont(g, spec.kicker.toUpperCase(), 600, Math.round(H * 0.055), W - pad * 2);
    g.fillText(spec.kicker.toUpperCase(), pad, y);
    y += H * 0.085;
  }

  g.fillStyle = '#f6f1ff';
  const titleSize = fitFont(g, spec.title, 700, Math.round(H * (spec.titleScale || 0.15)), W - pad * 2, 20);
  g.shadowColor = accent;
  g.shadowBlur = titleSize * 0.35;
  g.fillText(spec.title, pad, y);
  g.shadowBlur = 0;
  y += titleSize * 1.12;

  const bodySize = Math.round(H * (spec.bodyScale || 0.058));
  g.fillStyle = '#cbc2de';
  for (const line of spec.body || []) {
    fitFont(g, line, 500, bodySize, W - pad * 2, 12);
    g.fillText(line, pad, y);
    y += bodySize * 1.35;
  }

  // the call to action pill, bottom-left
  const ctaH = Math.round(H * 0.13);
  const ctaY = H - pad - ctaH;
  if (spec.art) {
    const top = y + H * 0.02, bottom = ctaY - H * 0.04;
    if (bottom - top > H * 0.08) spec.art(g, pad, top, W - pad * 2, bottom - top, accent);
  }
  if (spec.cta !== false) {
    const text = (spec.cta || 'Click to open') + '  ▶';
    g.font = `700 ${Math.round(ctaH * 0.42)}px ${FONT}`;
    const tw = g.measureText(text).width + ctaH * 0.9;
    g.fillStyle = accent;
    roundRect(g, pad, ctaY, tw, ctaH, ctaH / 2);
    g.fill();
    g.fillStyle = '#120d1f';
    g.textBaseline = 'middle';
    g.fillText(text, pad + ctaH * 0.45, ctaY + ctaH / 2 + 1);
  }
  return cv;
}

function textureFrom(canvas, flipY) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.anisotropy = 8;
  return tex;
}

/* Replace a textured quad's picture with a card. The quad's own UVs and its
   map's flipY say which way up the glass is, so the card is drawn the same
   way round as the texture it replaces. */
export function paintScreen(mesh, spec) {
  const old = mesh.material.emissiveMap || mesh.material.map;
  const tex = textureFrom(drawCard(spec), old ? old.flipY : false);
  const m = mesh.material.clone();
  m.map = tex;
  m.emissiveMap = tex;
  m.emissive = new THREE.Color(0xffffff);
  m.color = new THREE.Color(0xffffff);
  m.emissiveIntensity = spec.glow ?? 1.0;
  m.needsUpdate = true;
  mesh.material = m;
  return m;
}

/* Lay a card over a box-shaped screen with no UVs. `facing` is the world axis
   the glass looks along (default +z). The plane is parented to the screen's
   parent so it moves with the room, and it ignores rays so the screen itself
   stays the click target. */
export function overlayScreen(mesh, spec, facing = new THREE.Vector3(0, 0, 1)) {
  mesh.updateWorldMatrix(true, false);
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  const size = bb.getSize(new THREE.Vector3());
  const centre = bb.getCenter(new THREE.Vector3());

  // the two box extents across the glass
  const ax = Math.abs(facing.x) > 0.5 ? ['z', 'y'] : Math.abs(facing.y) > 0.5 ? ['x', 'z'] : ['x', 'y'];
  const w = size[ax[0]] * 0.96, h = size[ax[1]] * 0.94;
  const card = drawCard({ width: 1024, height: Math.round(1024 * h / w), ...spec });
  const mat = new THREE.MeshBasicMaterial({ map: textureFrom(card, true), toneMapped: false });
  mat.color.setScalar(spec.glow ?? 1.0);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.name = mesh.name + '_Card';
  plane.lookAt(facing);                                   // from the origin: orient only
  const half = Math.abs(facing.x) * size.x + Math.abs(facing.y) * size.y + Math.abs(facing.z) * size.z;
  plane.position.copy(centre).addScaledVector(facing, half / 2 + 0.004);
  plane.raycast = () => {};
  const parent = mesh.parent || mesh;
  parent.updateWorldMatrix(true, false);
  parent.worldToLocal(plane.position);
  const pq = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  plane.quaternion.premultiply(pq);
  parent.add(plane);
  return plane;
}

/* Small illustrations for the cards. Each draws inside (x, y, w, h). */
export const art = {
  steps(rows = 4, seed = 7) {
    return (g, x, y, w, h, accent) => {
      const cols = 16, gap = Math.max(3, w * 0.006);
      const cw = (w - gap * (cols - 1)) / cols, ch = Math.min(cw, (h - gap * (rows - 1)) / rows);
      let s = seed;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        s = (s * 9301 + 49297) % 233280;
        const on = (r === 0 && c % 4 === 0) || (r === 1 && c % 8 === 4) || (s / 233280) > 0.72;
        g.fillStyle = on ? accent : 'rgba(255,255,255,0.08)';
        g.globalAlpha = on ? (c % 4 === 0 ? 1 : 0.75) : 1;
        roundRect(g, x + c * (cw + gap), y + r * (ch + gap), cw, ch, cw * 0.18);
        g.fill();
      }
      g.globalAlpha = 1;
    };
  },
  wave(kind = 'saw') {
    return (g, x, y, w, h, accent) => {
      g.strokeStyle = accent;
      g.lineWidth = Math.max(3, h * 0.05);
      g.shadowColor = accent; g.shadowBlur = 12;
      g.beginPath();
      const n = 3, mid = y + h / 2, amp = h * 0.38;
      for (let i = 0; i <= 240; i++) {
        const t = i / 240, p = (t * n) % 1;
        const v = kind === 'saw' ? 1 - 2 * p : kind === 'square' ? (p < 0.5 ? 1 : -1) : Math.sin(p * Math.PI * 2);
        const px = x + t * w, py = mid - v * amp;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.stroke();
      g.shadowBlur = 0;
    };
  },
  keys() {
    return (g, x, y, w, h, accent) => {
      const n = 14, kw = w / n;
      for (let i = 0; i < n; i++) {
        g.fillStyle = i === 4 || i === 9 ? accent : '#e9e3f5';
        roundRect(g, x + i * kw + 2, y, kw - 4, h, 6); g.fill();
      }
      g.fillStyle = '#120d1f';
      [0, 1, 3, 4, 5, 7, 8, 10, 11, 12].forEach((i) => {
        if (i + 1 >= n) return;
        roundRect(g, x + (i + 1) * kw - kw * 0.3, y, kw * 0.6, h * 0.6, 4); g.fill();
      });
    };
  },
  lanes(names, accentFor) {
    return (g, x, y, w, h) => {
      const rows = names.length, rh = h / rows, labelW = w * 0.18;
      names.forEach((name, r) => {
        const yy = y + r * rh;
        const c = accentFor(r);
        g.fillStyle = c;
        g.font = `600 ${Math.round(rh * 0.42)}px ${FONT}`;
        g.textBaseline = 'middle';
        g.fillText(name, x, yy + rh / 2);
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(x + labelW, yy + rh * 0.15, w - labelW, rh * 0.7);
        const blocks = [[0, 2], [2, 2], [5, 3]].slice(0, 1 + ((r * 7) % 3));
        blocks.forEach(([s, l]) => {
          g.fillStyle = c;
          g.globalAlpha = 0.85;
          roundRect(g, x + labelW + (w - labelW) * s / 8 + 2, yy + rh * 0.2, (w - labelW) * l / 8 - 4, rh * 0.6, 6);
          g.fill();
          g.globalAlpha = 1;
        });
      });
    };
  },
  flow(steps) {
    return (g, x, y, w, h, accent) => {
      const n = steps.length, bw = (w - (n - 1) * w * 0.035) / n, bh = Math.min(h, w * 0.09);
      steps.forEach((s, i) => {
        const bx = x + i * (bw + w * 0.035), by = y + (h - bh) / 2;
        g.strokeStyle = accent; g.lineWidth = 3;
        roundRect(g, bx, by, bw, bh, 10); g.stroke();
        g.fillStyle = '#f6f1ff';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        fitFont(g, s, 600, Math.round(bh * 0.36), bw - 14, 10);
        g.fillText(s, bx + bw / 2, by + bh / 2);
        if (i < n - 1) {
          g.fillStyle = accent;
          g.fillText('→', bx + bw + w * 0.0175, by + bh / 2);
        }
      });
      g.textAlign = 'left';
    };
  },
};
