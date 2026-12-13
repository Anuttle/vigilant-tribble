import * as THREE from 'three';
import { pickBy } from './kit.js';

/**
 * Procedural low-poly building catalog. Each builder draws into `g` (local
 * origin = the location, front faces +z) and returns the footprint radius
 * people should stand outside of, plus an optional per-frame animation.
 *
 * Eras pick a model per location (`model: 'church'`); unknown or missing
 * models fall back to a generic building, so new eras always render.
 */
export const BUILDINGS = {
  // ---------------- modern ----------------
  tower(k, g) {
    k.box(g, 8, 17, 8, k.mat(k.style.glass, { roughness: 0.25, metalness: 0.35 }));
    for (let f = 0; f < 7; f++) k.box(g, 8.1, 0.55, 8.1, k.windowMat, 0, 1.5 + f * 2.2);
    k.box(g, 5, 1.2, 5, '#4d5966', 0, 17);
    k.cylinder(g, 0.08, 0.08, 3, '#cccccc', 1.5, 18.2, 1.5, 6);
    return 5;
  },
  civic(k, g) {
    k.box(g, 12, 0.6, 8, '#cfc9bb');
    k.box(g, 10, 5, 6, '#e6e0d2', 0, 0.6, -0.6);
    for (let i = 0; i < 6; i++) k.cylinder(g, 0.3, 0.3, 4.6, '#f2eee4', -4.2 + i * 1.68, 0.6, 3, 10);
    k.box(g, 11, 0.6, 1.8, '#e6e0d2', 0, 5.2, 2.6);
    k.gable(g, 11, 1.8, 1.4, '#d8d1c0', 5.8, 0, 2.6);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat('#7fa79a', { metalness: 0.3, roughness: 0.4 }));
    dome.position.set(0, 5.6, -0.6);
    g.add(k.shadow(dome));
    k.windows(g, 10, 4.8, { perRow: 4, y0: 1.8, sides: false });
    return 6.5;
  },
  hospital(k, g) {
    k.box(g, 11, 8, 7, '#f5f6f7');
    k.box(g, 6, 3, 4, '#e9ecef', 6.5, 0, 0.5);
    k.windows(g, 11, 7, { floors: 3, perRow: 5, y0: 1.2 });
    k.box(g, 0.6, 2.2, 0.15, '#d9363e', 0, 5.6, 3.55);
    k.box(g, 2.2, 0.6, 0.15, '#d9363e', 0, 6.4, 3.55);
    k.box(g, 4, 0.3, 2.2, '#c9d0d6', 0, 2.6, 4.3);
    return 6.5;
  },
  school(k, g) {
    k.box(g, 13, 4.2, 6, '#b5583e');
    k.box(g, 13.3, 0.4, 6.3, '#e9e2d6', 0, 4.2);
    k.windows(g, 13, 6, { perRow: 6, y0: 1.3, sides: false });
    k.door(g, 13, 6, '#2f5d8a', 0, 1.6, 2.2);
    k.cylinder(g, 0.07, 0.07, 7, '#dddddd', 7.5, 0, 3.5, 6);
    k.box(g, 1.6, 1, 0.05, '#c8313e', 8.3, 5.8, 3.5);
    return 7;
  },
  cafe(k, g) {
    k.box(g, 6, 3.4, 5, '#f3e3c3');
    k.box(g, 6.2, 0.4, 5.2, '#6b3f2e', 0, 3.4);
    k.windows(g, 6, 5, { perRow: 2, y0: 1, size: 1.2, sides: false });
    const awning = k.box(g, 6.2, 0.15, 1.6, '#d9534f', 0, 2.6, 3.2);
    awning.rotation.x = 0.35;
    for (const x of [-2, 2]) {
      k.cylinder(g, 0.5, 0.5, 0.08, '#ffffff', x, 0.75, 4.8);
      k.cylinder(g, 0.05, 0.05, 2.2, '#888888', x, 0, 4.8, 5);
      k.cone(g, 1.1, 0.5, '#f0c419', x, 2.1, 4.8);
    }
    return 4.5;
  },
  gym(k, g) {
    k.box(g, 8, 4.5, 6, '#3c4a57');
    k.box(g, 8.05, 0.6, 6.05, '#f28c28', 0, 3.4);
    k.windows(g, 8, 6, { perRow: 3, y0: 1, size: 1.3, sides: false });
    return 5;
  },
  store(k, g) {
    k.box(g, 11, 4, 7, '#eeeeea');
    k.box(g, 11.05, 0.9, 7.05, '#2e8b57', 0, 3.1);
    k.windows(g, 11, 7, { perRow: 4, y0: 0.7, size: 1.6, sides: false });
    return 6.5;
  },
  bar(k, g) {
    k.box(g, 6.5, 4, 5, '#5a2e2a');
    k.box(g, 6.7, 0.3, 5.2, '#2a2a2a', 0, 4);
    k.windows(g, 6.5, 5, { perRow: 2, y0: 1.1, size: 1, sides: false });
    k.box(g, 3.2, 0.5, 0.1, k.glowing('#ff4fa3', 1, 0.9), 0, 3, 2.6);
    k.door(g, 6.5, 5, '#1d1d1d');
    return 4.5;
  },
  library(k, g) {
    k.box(g, 9, 0.5, 7, '#cfc6b0');
    k.box(g, 8, 5, 5, '#ddd3bb', 0, 0.5, -0.5);
    for (let i = 0; i < 4; i++) k.cylinder(g, 0.28, 0.28, 4.5, '#f0ebdf', -2.7 + i * 1.8, 0.5, 2.6, 10);
    k.box(g, 8.6, 0.5, 1.6, '#ddd3bb', 0, 5, 2.4);
    k.gable(g, 8.6, 1.6, 1.3, '#cbbf9f', 5.5, 0, 2.4);
    return 5.5;
  },
  park(k, g, ctx) {
    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.12, 24), k.mat('#6fb35a'));
    lawn.position.y = 0.06;
    lawn.receiveShadow = true;
    g.add(lawn);
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.14, 20), k.mat('#4a90c2', { roughness: 0.15, metalness: 0.2 }));
    pond.position.set(-2.5, 0.08, -2);
    g.add(pond);
    for (const [x, z] of [[3.5, -3], [-5, 2.5], [4.5, 3], [0.5, -5.5]]) ctx.tree(g, 'round', x, z, 1.1);
    k.box(g, 1.8, 0.15, 0.5, '#7a5230', 1.5, 0.5, 1.5);
    return 3;
  },
  house(k, g, ctx) {
    const wall = pickBy(k.style.walls, ctx.key, 'w');
    const roof = pickBy(k.style.roofs, ctx.key, 'r');
    const wide = ctx.variant % 2 === 0;
    const w = wide ? 5 : 4;
    const d = 3.8;
    k.box(g, w, 2.8, d, wall);
    k.gable(g, w + 0.5, d + 0.5, 1.7, roof, 2.8);
    k.door(g, w, d, k.style.door, wide ? -1.2 : 0);
    k.windows(g, w, d, { perRow: wide ? 2 : 1, y0: 1.2, size: 0.8, sides: false });
    if (wide) k.box(g, 0.9, 0.9, 0.08, k.windowMat, 1.2, 1.2, d / 2 + 0.03);
    if (ctx.variant % 3 === 0) k.box(g, 0.6, 1.6, 0.6, '#7d6a5a', w / 2 - 0.8, 3.2, -0.6);
    return 3.2;
  },

  // ---------------- medieval ----------------
  castle(k, g) {
    const stone = k.style.stone;
    k.box(g, 7, 8, 7, stone);
    for (let i = -3; i <= 3; i += 1.5) {
      for (const z of [-3.3, 3.3]) k.box(g, 0.7, 0.8, 0.7, stone, i, 8, z);
      for (const x of [-3.3, 3.3]) k.box(g, 0.7, 0.8, 0.7, stone, x, 8, i);
    }
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
      k.cylinder(g, 1.3, 1.4, 10, stone, x, 0, z, 10);
      k.cone(g, 1.7, 3, '#5b4f7a', x, 10, z, 10);
    }
    k.box(g, 1.8, 2.6, 0.2, k.style.timber, 0, 0, 3.6);
    k.windows(g, 7, 7, { floors: 2, perRow: 2, y0: 3.5, floorHeight: 2.4, size: 0.5, sides: false });
    k.cylinder(g, 0.05, 0.05, 2.5, '#444', 0, 8, 0, 5);
    k.box(g, 1.2, 0.7, 0.05, '#b8312f', 0.6, 9.6, 0);
    return 6;
  },
  church(k, g) {
    const stone = k.style.stone;
    k.box(g, 5, 5, 9, stone, 0, 0, -1.5);
    k.gable(g, 5.6, 9.4, 2.8, '#5e5a54', 5, 0, -1.5);
    k.box(g, 3, 9, 3, stone, 0, 0, 3.5);
    k.pyramid(g, 3.2, 4, '#5e5a54', 9, 0, 3.5);
    k.box(g, 1.2, 2.2, 0.15, k.style.timber, 0, 0, 5.05);
    k.box(g, 0.8, 1.4, 0.1, k.windowMat, 0, 5.5, 5.05);
    for (const z of [-4, -1.5, 1]) {
      k.box(g, 0.1, 1.6, 0.7, k.windowMat, 2.55, 2, z - 1.5);
      k.box(g, 0.1, 1.6, 0.7, k.windowMat, -2.55, 2, z - 1.5);
    }
    return 5.5;
  },
  tavern(k, g) {
    const { timber } = k.style;
    k.box(g, 7, 3, 5, '#e3d3ad');
    k.box(g, 7.4, 2.6, 5.4, '#ecdfc0', 0, 3);
    for (const x of [-3.7, -1.2, 1.2, 3.7]) k.box(g, 0.2, 2.6, 0.1, timber, x, 3, 2.75);
    k.box(g, 7.4, 0.2, 0.1, timber, 0, 3, 2.75);
    k.gable(g, 7.9, 5.9, 2.4, '#6e5a3c', 5.6);
    k.windows(g, 7, 5, { floors: 2, perRow: 3, y0: 1, floorHeight: 2.9, size: 0.8, sides: false });
    k.door(g, 7, 5, timber, 0, 1.1, 2);
    k.box(g, 0.1, 0.1, 1.2, timber, 2.2, 2.6, 3.1);
    k.box(g, 0.9, 0.7, 0.06, '#b8312f', 2.2, 1.85, 3.6);
    return 5;
  },
  smithy(k, g) {
    const { timber, stone } = k.style;
    for (const [x, z] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) k.box(g, 0.3, 3, 0.3, timber, x, 0, z);
    const roof = k.box(g, 7, 0.25, 5, '#6e5a3c', 0, 3);
    roof.rotation.x = -0.12;
    k.box(g, 6.4, 3, 0.3, stone, 0, 0, -2.1);
    k.box(g, 1.6, 1.1, 1.4, stone, -1.6, 0, -1);
    k.box(g, 1.2, 0.1, 1, k.glowing('#ff7a1a', 1, 1.2), -1.6, 1.1, -1);
    k.box(g, 0.7, 5, 0.7, stone, -1.6, 1.1, -1.6);
    k.box(g, 0.9, 0.5, 0.4, '#2d2d2d', 1.2, 0.6, 0.3);
    k.box(g, 0.4, 0.6, 0.4, timber, 1.2, 0, 0.3);
    return 4.5;
  },
  stalls(k, g) {
    const canopies = ['#b8312f', '#2f6db8', '#d9a11b', '#3f8f4a'];
    [[-3, -2], [3, -2], [-3, 3], [3, 3]].forEach(([x, z], i) => {
      k.box(g, 2.6, 0.9, 1.3, k.style.timber, x, 0, z);
      for (const [dx, dz] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]]) k.box(g, 0.12, 2.3, 0.12, k.style.timber, x + dx, 0, z + dz);
      k.gable(g, 2.9, 1.8, 0.7, canopies[i], 2.3, x, z);
      k.box(g, 0.5, 0.3, 0.5, '#c0392b', x - 0.6, 0.9, z);
      k.box(g, 0.5, 0.3, 0.5, '#e6b84f', x + 0.5, 0.9, z);
    });
    k.cylinder(g, 0.8, 0.9, 1, k.style.stone, 0, 0, 0.5, 10);
    return 2.5;
  },
  mill(k, g) {
    k.box(g, 5, 5, 5, k.style.stone);
    k.gable(g, 5.6, 5.6, 2.4, '#6e5a3c', 5);
    k.door(g, 5, 5, k.style.timber);
    k.windows(g, 5, 5, { perRow: 1, y0: 3, size: 0.7, sides: false });
    const water = k.box(g, 3, 0.05, 14, k.mat('#4a90c2', { roughness: 0.15, metalness: 0.2 }), 4.2, 0.01, 0);
    water.castShadow = false;
    const wheel = new THREE.Group();
    wheel.position.set(3.2, 2.2, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2, 0.18, 6, 16), k.mat(k.style.timber));
    rim.rotation.y = Math.PI / 2;
    wheel.add(k.shadow(rim));
    for (let i = 0; i < 8; i++) {
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4, 0.25), k.mat(k.style.timber));
      paddle.rotation.x = (i * Math.PI) / 8;
      wheel.add(k.shadow(paddle));
    }
    g.add(wheel);
    return { radius: 4, animate: (t) => (wheel.rotation.x = t * 0.8) };
  },
  fields(k, g) {
    const crops = ['#d9b44a', '#8fb64a', '#c9a23f'];
    crops.forEach((color, p) => {
      const ox = (p - 1) * 5.5;
      k.box(g, 5, 0.08, 9, '#6b5134', ox, 0, 0).castShadow = false;
      for (let r = 0; r < 6; r++) k.box(g, 0.5, 0.6, 8.4, color, ox - 2 + r * 0.8, 0.05, 0);
    });
    for (let i = 0; i < 9; i++) k.box(g, 0.12, 0.9, 0.12, k.style.timber, -8.4 + i * 2.1, 0, 4.9);
    k.box(g, 17, 0.1, 0.1, k.style.timber, 0, 0.7, 4.9);
    return 2;
  },
  forest(k, g, ctx) {
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const r = 2.5 + (i % 5) * 1.3;
      ctx.tree(g, 'pine', Math.cos(a) * r, Math.sin(a) * r - 1, 0.9 + (i % 3) * 0.25);
    }
    return 2;
  },
  river(k, g, ctx) {
    // A winding ribbon running the full height of the map.
    const water = k.mat('#4a90c2', { roughness: 0.15, metalness: 0.2 });
    const startZ = -55 - ctx.local.z;
    for (let i = 0; i < 14; i++) {
      const z = startZ + i * 9;
      const x = Math.sin(i * 0.7) * 2.5;
      const next = Math.sin((i + 1) * 0.7) * 2.5;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 9.8), water);
      seg.position.set((x + next) / 2, 0.03, z + 4.5);
      seg.rotation.y = Math.atan2(next - x, 9);
      seg.receiveShadow = true;
      g.add(seg);
    }
    return 3.5;
  },
  cottage(k, g, ctx) {
    const { timber } = k.style;
    const w = ctx.variant % 2 ? 4.6 : 4;
    const d = 3.4;
    k.box(g, w, 2.3, d, pickBy(k.style.walls, ctx.key, 'w'));
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.box(g, 0.18, 2.3, 0.18, timber, x, 0, z);
    k.box(g, w, 0.15, 0.1, timber, 0, 2.2, d / 2 + 0.02);
    k.gable(g, w + 0.8, d + 0.8, 2.4, pickBy(k.style.roofs, ctx.key, 'r'), 2.3);
    k.door(g, w, d, timber, -0.6, 0.8, 1.5);
    k.box(g, 0.7, 0.6, 0.08, k.windowMat, 0.9, 1, d / 2 + 0.03);
    if (ctx.variant % 2 === 0) k.box(g, 0.6, 1.8, 0.6, k.style.stone, w / 2 - 0.6, 2.8, -0.5);
    return 3;
  },

  generic(k, g, ctx) {
    k.box(g, 5, 3.5, 4.5, pickBy(k.style.walls, ctx.key, 'w'));
    k.gable(g, 5.5, 5, 1.6, pickBy(k.style.roofs, ctx.key, 'r'), 3.5);
    k.door(g, 5, 4.5);
    k.windows(g, 5, 4.5, { perRow: 2, y0: 1.3, sides: false });
    return 3.5;
  },
};

export function buildTree(k, parent, kind, x, z, scale = 1) {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  t.scale.setScalar(scale);
  if (kind === 'pine') {
    k.cylinder(t, 0.15, 0.2, 1, '#5a3d24', 0, 0, 0, 6);
    k.cone(t, 1.3, 2, '#2f6b3a', 0, 0.8, 0, 7);
    k.cone(t, 1, 1.7, '#3a7d45', 0, 2, 0, 7);
    k.cone(t, 0.65, 1.3, '#448f4f', 0, 3, 0, 7);
  } else {
    k.cylinder(t, 0.15, 0.22, 1.6, '#6b4a2b', 0, 0, 0, 6);
    k.sphere(t, 1.15, '#4f9a45', 0, 2.3, 0);
    k.sphere(t, 0.8, '#5aa84f', 0.5, 2.9, 0.2);
  }
  parent.add(t);
  return t;
}
