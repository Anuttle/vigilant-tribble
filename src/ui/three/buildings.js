import * as THREE from 'three';
import { pickBy } from './kit.js';

/**
 * Hand-built models for open-air places (parks, fields, a market, the forge
 * yard...). Roofed buildings are drawn from their floor plans instead (see
 * architecture.js). Each builder draws into `g` (local origin = the
 * location, front faces +z) and returns the radius people stand outside of,
 * plus an optional per-frame animation. Unknown models fall back to
 * `generic`, so new eras always render.
 */
export const BUILDINGS = {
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
