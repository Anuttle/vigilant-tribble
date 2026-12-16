import * as THREE from 'three';

/**
 * Procedural textures drawn on canvases at start-up, so the game still
 * ships with no image files. Each is cached by name; callers clone() when
 * they need their own repeat.
 */
const cache = new Map();

function canvasTexture(key, size, draw) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  draw(g, size, rng(key));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

function rng(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const shade = (hex, amount) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
};

/** Speckled noise over a base colour (grass, earth, carpet). */
function speckle(g, size, r, base, spread, dots, dotSize = 2) {
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < dots; i++) {
    g.fillStyle = shade(base, (r() - 0.5) * spread);
    g.globalAlpha = 0.35 + r() * 0.5;
    const s = dotSize * (0.5 + r());
    g.fillRect(r() * size, r() * size, s, s * (1 + r() * 2));
  }
  g.globalAlpha = 1;
}

export const TEXTURES = {
  grass: (base = '#6aa352') =>
    canvasTexture(`grass${base}`, 256, (g, s, r) => {
      speckle(g, s, r, base, 0.14, 2600, 2);
      // A few soft patches so tiling is less obvious.
      for (let i = 0; i < 9; i++) {
        const grd = g.createRadialGradient(r() * s, r() * s, 0, r() * s, r() * s, 40 + r() * 50);
        grd.addColorStop(0, `${shade(base, (r() - 0.5) * 0.12)}55`);
        grd.addColorStop(1, `${base}00`);
        g.fillStyle = grd;
        g.fillRect(0, 0, s, s);
      }
    }),
  planks: (base = '#b48a5e') =>
    canvasTexture(`planks${base}`, 256, (g, s, r) => {
      const rows = 8;
      const h = s / rows;
      for (let y = 0; y < rows; y++) {
        let x = -r() * 120;
        while (x < s) {
          const len = 80 + r() * 110;
          g.fillStyle = shade(base, (r() - 0.5) * 0.12);
          g.fillRect(x, y * h, len, h);
          // grain
          g.strokeStyle = shade(base, -0.08);
          g.globalAlpha = 0.25;
          for (let k = 0; k < 4; k++) {
            g.beginPath();
            const gy = y * h + r() * h;
            g.moveTo(x, gy);
            g.bezierCurveTo(x + len * 0.3, gy + (r() - 0.5) * 6, x + len * 0.6, gy + (r() - 0.5) * 6, x + len, gy);
            g.stroke();
          }
          g.globalAlpha = 1;
          g.fillStyle = shade(base, -0.2);
          g.fillRect(x, y * h, 1.5, h);
          x += len;
        }
        g.fillStyle = shade(base, -0.22);
        g.fillRect(0, y * h, s, 1.5);
      }
    }),
  tiles: (base = '#d9d6cf') =>
    canvasTexture(`tiles${base}`, 256, (g, s, r) => {
      const n = 4;
      const t = s / n;
      g.fillStyle = shade(base, -0.15);
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          g.fillStyle = shade(base, (r() - 0.5) * 0.05);
          g.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
        }
      }
    }),
  stone: (base = '#9b978f') =>
    canvasTexture(`stone${base}`, 256, (g, s, r) => {
      g.fillStyle = shade(base, -0.18);
      g.fillRect(0, 0, s, s);
      const rows = 6;
      const h = s / rows;
      for (let y = 0; y < rows; y++) {
        let x = y % 2 ? -h * 0.6 : 0;
        while (x < s) {
          const w = h * (1 + r() * 0.9);
          g.fillStyle = shade(base, (r() - 0.5) * 0.12);
          g.fillRect(x + 2, y * h + 2, w - 4, h - 4);
          x += w;
        }
      }
    }),
  carpet: (base = '#7d8fa3') => canvasTexture(`carpet${base}`, 128, (g, s, r) => speckle(g, s, r, base, 0.08, 2200, 1.2)),
  earth: (base = '#8a7354') =>
    canvasTexture(`earth${base}`, 256, (g, s, r) => {
      speckle(g, s, r, base, 0.18, 1800, 3);
      g.strokeStyle = shade(base, 0.1);
      g.globalAlpha = 0.3;
      for (let i = 0; i < 40; i++) {
        g.beginPath();
        const x = r() * s;
        const y = r() * s;
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 30, y + (r() - 0.5) * 8);
        g.stroke();
      }
      g.globalAlpha = 1;
    }),
  rubber: (base = '#3b3f45') => canvasTexture(`rubber${base}`, 128, (g, s, r) => speckle(g, s, r, base, 0.25, 900, 1.5)),
  road: (base = '#5c6066') => canvasTexture(`road${base}`, 128, (g, s, r) => speckle(g, s, r, base, 0.12, 1400, 1.5)),
  plaster: (base = '#ece6da') => canvasTexture(`plaster${base}`, 128, (g, s, r) => speckle(g, s, r, base, 0.04, 900, 3)),
  // ---- facades and roofs (one tile = 2 m square, see wallMaterial)
  brick: (base = '#a5543c') =>
    canvasTexture(`brick${base}`, 256, (g, s, r) => {
      g.fillStyle = '#cfc6b8';
      g.fillRect(0, 0, s, s);
      const rows = 26;
      const h = s / rows;
      const w = h * 3.2;
      for (let y = 0; y < rows; y++) {
        for (let x = (y % 2) * (-w / 2); x < s; x += w) {
          g.fillStyle = shade(base, (r() - 0.5) * 0.16);
          g.fillRect(x + 1, y * h + 1, w - 2, h - 2);
        }
      }
    }),
  siding: (base = '#e8e4da') =>
    canvasTexture(`siding${base}`, 128, (g, s, r) => {
      const rows = 16;
      const h = s / rows;
      for (let y = 0; y < rows; y++) {
        g.fillStyle = shade(base, (r() - 0.5) * 0.03);
        g.fillRect(0, y * h, s, h);
        g.fillStyle = shade(base, -0.14);
        g.fillRect(0, y * h + h - 2, s, 2);
        g.fillStyle = shade(base, 0.06);
        g.fillRect(0, y * h, s, 1);
      }
    }),
  concrete: (base = '#c9c7c2') =>
    canvasTexture(`concrete${base}`, 128, (g, s, r) => {
      speckle(g, s, r, base, 0.05, 700, 2);
      g.fillStyle = shade(base, -0.1);
      g.fillRect(0, s / 2 - 1, s, 1.5);
      g.fillRect(s / 2 - 1, 0, 1.5, s);
    }),
  ashlar: (base = '#a39d92') =>
    canvasTexture(`ashlar${base}`, 256, (g, s, r) => {
      g.fillStyle = shade(base, -0.16);
      g.fillRect(0, 0, s, s);
      const rows = 8;
      const h = s / rows;
      for (let y = 0; y < rows; y++) {
        let x = y % 2 ? -h * 0.7 : 0;
        while (x < s) {
          const w = h * (1.2 + r() * 1.1);
          g.fillStyle = shade(base, (r() - 0.5) * 0.1);
          g.fillRect(x + 1.5, y * h + 1.5, w - 3, h - 3);
          x += w;
        }
      }
    }),
  thatch: (base = '#b59a5c') =>
    canvasTexture(`thatch${base}`, 128, (g, s, r) => {
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        g.strokeStyle = shade(base, (r() - 0.5) * 0.25);
        g.globalAlpha = 0.6;
        const x = r() * s;
        const y = r() * s;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 3, y + 6 + r() * 10);
        g.stroke();
      }
      g.globalAlpha = 1;
      for (let y = 0; y < s; y += s / 4) {
        g.fillStyle = shade(base, -0.15);
        g.fillRect(0, y, s, 2);
      }
    }),
  shingles: (base = '#4a4f57') =>
    canvasTexture(`shingles${base}`, 128, (g, s, r) => {
      const rows = 10;
      const h = s / rows;
      for (let y = 0; y < rows; y++) {
        for (let x = (y % 2) * (-h * 0.6); x < s; x += h * 1.2) {
          g.fillStyle = shade(base, (r() - 0.5) * 0.12);
          g.fillRect(x, y * h, h * 1.2 - 1.5, h - 1.5);
        }
      }
    }),
};

/** A texture for a floor type, repeated to cover w x d metres at ~`scale` m per tile. */
export function floorTexture(kind, color, w, d, scale = 2) {
  const make = { wood: TEXTURES.planks, tile: TEXTURES.tiles, carpet: TEXTURES.carpet, stone: TEXTURES.stone, earth: TEXTURES.earth, rubber: TEXTURES.rubber, grass: TEXTURES.grass }[kind] ?? TEXTURES.planks;
  const tex = make(color).clone();
  tex.needsUpdate = true;
  tex.repeat.set(w / scale, d / scale);
  return tex;
}
