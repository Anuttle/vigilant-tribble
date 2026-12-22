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
      // Rows of separate plants, with walking room between them.
      for (let r = 0; r < 6; r++) {
        for (let i = 0; i < 11; i++) k.box(g, 0.34, 0.5 + ((r * 7 + i * 5) % 4) * 0.08, 0.5, i % 3 ? color : k.shade(color, 0.05), ox - 2 + r * 0.8, 0.05, -4 + i * 0.8);
      }
    });
    for (let i = 0; i < 9; i++) k.box(g, 0.12, 0.9, 0.12, k.style.timber ?? '#8a6a48', -8.4 + i * 2.1, 0, 4.9);
    k.box(g, 17, 0.1, 0.1, k.style.timber ?? '#8a6a48', 0, 0.7, 4.9);
    // A scarecrow to watch over it all.
    k.box(g, 0.1, 1.9, 0.1, '#6b4a2b', 2.75, 0, -1);
    k.box(g, 1.3, 0.1, 0.1, '#6b4a2b', 2.75, 1.25, -1);
    k.box(g, 0.5, 0.6, 0.25, '#a5543c', 2.75, 0.85, -1);
    k.sphere(g, 0.2, '#e8cf8a', 2.75, 1.75, -1);
    k.cone(g, 0.34, 0.35, '#c9a24a', 2.75, 1.85, -1);
    const stations = Array.from({ length: 8 }, (_, i) => {
      const x = (Math.floor(i / 3) - 1) * 5.5 + (i % 2 ? 0.4 : -1.2);
      const z = -3 + (i % 3) * 3;
      return { x, z, fx: x + 0.6, fz: z };
    });
    return { radius: 2, clear: 9.5, height: 3, stations: { cropRows: stations } };
  },
  forest(k, g, ctx) {
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (i / 13) * Math.PI;
      const r = 5.6 + (i % 3) * 1.7;
      ctx.tree(g, i % 4 === 3 ? 'round' : 'pine', Math.cos(a) * r, Math.sin(a) * r - 0.5, 0.95 + (i % 3) * 0.25);
    }
    // The ones that get felled: each stands on its own so it can topple.
    const spots = [[-4.8, 1.5], [-2.6, 0], [0, -1.2], [2.6, -0.2], [4.9, 1.2], [-3.6, 4.2], [3.4, 4], [0.4, 3]];
    const trees = spots.map(([x, z], i) => {
      k.cylinder(g, 0.24, 0.28, 0.22, '#8a6238', x, 0, z, 7); // the stump left behind
      const pivot = new THREE.Group();
      pivot.position.set(x, 0, z);
      pivot.userData.dynamic = true;
      ctx.tree(pivot, 'pine', 0, 0, 0.85 + (i % 3) * 0.15);
      g.add(pivot);
      return pivot;
    });
    logPile(k, g, -6.6, 6, 6);
    return { radius: 2, clear: 8.5, height: 5, trees, stations: { treeStand: spots.map(([x, z]) => ({ x: x + 0.3, z: z + 1, fx: x, fz: z })) } };
  },
  /** The river itself is part of the terrain; this is its bank. */
  river(k, g) {
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1;
      const x = s * (4.6 + (i % 3) * 0.4);
      const z = -7 + i * 0.95;
      k.cylinder(g, 0.03, 0.04, 1 + (i % 4) * 0.2, '#6f8a45', x, -0.4, z, 4);
      k.cylinder(g, 0.07, 0.07, 0.24, '#6b4a2b', x, 0.5 + (i % 4) * 0.2, z, 5);
    }
    k.box(g, 4, 0.14, 1.5, k.style.timber ?? '#8a6a48', 4, 0, 5.5);
    return { radius: 3.5, clear: 3, height: 3 };
  },
  plaza(k, g) {
    const { style } = k;
    const paving = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.6, 0.1, 28), k.mat(style.tunic ? '#a08a66' : '#c9c2b4'));
    paving.position.y = 0.05;
    paving.receiveShadow = true;
    g.add(paving);
    if (!style.tunic) for (let i = 0; i < 12; i++) k.box(g, 0.5, 0.03, 0.9, '#aaa293', Math.cos(i * 0.524) * 6.6, 0.09, Math.sin(i * 0.524) * 6.6).rotation.y = -i * 0.524;
    // Fire ring.
    for (let i = 0; i < 10; i++) k.box(g, 0.45, 0.32, 0.4, '#8f8b82', Math.cos(i * 0.628) * 1.25, 0.05, Math.sin(i * 0.628) * 1.25).rotation.y = -i * 0.628;
    for (let i = 0; i < 4; i++) {
      const log = k.cylinder(g, 0.13, 0.13, 1.5, '#5a3d24', 0, 0.1, 0, 6);
      log.rotation.set(1.05, (i * Math.PI) / 4, 0, 'YXZ');
      log.position.y = 0.45;
    }
    const fire = new THREE.Group();
    fire.userData.dynamic = true;
    const flames = [['#ff7a1a', 0.55, 1.5], ['#ffb03a', 0.38, 1.15], ['#fff0a8', 0.2, 0.75]].map(([color, r, h]) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      m.position.y = 0.35 + h / 2;
      m.userData.noAO = true;
      fire.add(m);
      return m;
    });
    const light = new THREE.PointLight('#ff9a4a', 0, 22, 1.5);
    light.position.y = 2;
    fire.add(light);
    g.add(fire);
    // Log seats in two rings.
    const seats = [];
    for (let i = 0; i < 16; i++) {
      const outer = i >= 8;
      const a = ((i % 8) + (outer ? 0.5 : 0)) * (Math.PI / 4) + 0.2;
      const r = outer ? 4.5 : 3;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const log = k.box(g, 1.1, 0.34, 0.4, '#7a5230', x, 0.08, z);
      log.rotation.y = -a + Math.PI / 2;
      seats.push({ x, z, y: 0.42, fx: 0, fz: 0 });
    }
    // Lamp posts, with bunting strung between them on festival nights.
    const lanterns = new THREE.Group();
    lanterns.userData.dynamic = true;
    lanterns.visible = false;
    const colors = ['#ff5d73', '#ffd166', '#4fc3f7', '#7ae582', '#c792ea'];
    const bulbs = colors.map((c) => k.glowing(c, 1.6, 0.5));
    const flags = colors.map((c) => k.mat(c));
    const posts = Array.from({ length: 6 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 3 + 0.26) * 7.1, z: Math.sin((i * Math.PI) / 3 + 0.26) * 7.1 }));
    posts.forEach((p, i) => {
      k.box(g, 0.14, 3.6, 0.14, style.tunic ? style.timber : '#3a4148', p.x, 0, p.z);
      k.box(g, 0.34, 0.42, 0.34, k.windowMat, p.x, 3.5, p.z);
      k.box(g, 0.44, 0.08, 0.44, '#2d2d2d', p.x, 3.92, p.z);
      const q = posts[(i + 1) % 6];
      for (let n = 1; n < 10; n++) {
        const t = n / 10;
        const y = 3.5 - Math.sin(t * Math.PI) * 0.8;
        const x = p.x + (q.x - p.x) * t;
        const z = p.z + (q.z - p.z) * t;
        const m = n % 2 ? new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), bulbs[(i + n) % 5]) : new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.38, 3), flags[(i + n) % 5]);
        m.position.set(x, y, z);
        if (n % 2 === 0) m.rotation.x = Math.PI;
        lanterns.add(m);
      }
    });
    g.add(lanterns);
    const dance = Array.from({ length: 40 }, (_, i) => {
      const ring = i < 14 ? 5.7 : i < 26 ? 6.6 : 8.4;
      const n = i < 14 ? [i, 14] : i < 26 ? [i - 14 + 0.5, 12] : [i - 26, 14];
      const a = (n[0] / n[1]) * Math.PI * 2;
      return { x: Math.cos(a) * ring, z: Math.sin(a) * ring, fx: 0, fz: 0 };
    });
    return {
      radius: 5.4, clear: 9, height: 4.5,
      stations: { campfire: seats, dancingGreen: dance },
      animate: (t) => {
        flames.forEach((m, i) => {
          m.scale.set(1 + Math.sin(t * 9 + i) * 0.1, 1 + Math.sin(t * 11 + i * 2) * 0.18, 1 + Math.cos(t * 8 + i) * 0.1);
          m.rotation.y = t * (1 + i);
        });
      },
      update: ({ night, festival, t }) => {
        // Embers by day, a proper fire from dusk.
        const heat = Math.max(0.35, Math.min(1, night * 1.6));
        fire.scale.set(heat, heat, heat);
        light.intensity = night * (42 + Math.sin(t * 13) * 5);
        lanterns.visible = festival;
      },
    };
  },
  /** Open barn whose piles grow and shrink with the town's real stock. */
  storehouse(k, g) {
    const timber = k.style.timber ?? '#7a5a3c';
    for (const x of [-4.6, 0, 4.6]) for (const z of [-3, 1]) k.box(g, 0.28, 3.4, 0.28, timber, x, 0, z);
    k.box(g, 9.4, 3.2, 0.2, k.style.tunic ? '#8a6a48' : '#a5543c', 0, 0, -3.1);
    for (const s of [-1, 1]) k.box(g, 0.2, 3.2, 4, k.style.tunic ? '#8a6a48' : '#a5543c', s * 4.65, 0, -1);
    const roof = k.gable(g, 5.6, 10.6, 2, k.style.tunic ? '#a3884f' : '#5b6168', 3.3, 0, -1);
    roof.rotation.y = Math.PI / 2;
    k.box(g, 9.2, 0.1, 5, k.style.tunic ? '#7a6242' : '#9a958a', 0, 0, -0.6);
    const pile = (n, make) =>
      Array.from({ length: n }, (_, i) => {
        const m = make(i);
        m.userData.dynamic = true;
        return m;
      });
    const wood = pile(18, (i) => {
      const row = i < 7 ? 0 : i < 13 ? 1 : 2;
      const n = i - [0, 7, 13][row];
      const m = k.cylinder(g, 0.2, 0.2, 2.6, i % 3 ? '#8a6238' : '#9c7246', -4 + n * 0.42 + row * 0.21, 0, -1, 7);
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.3 + row * 0.36;
      return m;
    });
    const stone = pile(14, (i) => k.box(g, 0.62, 0.42, 0.62, i % 2 ? '#a19c92' : '#8f8b82', -0.2 + (i % 3) * 0.66, 0.1 + Math.floor(i / 6) * 0.43, -2.2 + Math.floor((i % 6) / 3) * 0.7));
    const food = pile(14, (i) => {
      const m = k.box(g, 0.66, 0.5, 0.66, '#b98c55', 2.5 + (i % 3) * 0.74, 0.1 + Math.floor(i / 6) * 0.52, -2.2 + Math.floor((i % 6) / 3) * 0.76);
      k.box(m, 0.5, 0.12, 0.5, ['#d9584a', '#e6b84f', '#7fae4d'][i % 3], 0, 0.22, 0);
      return m;
    });
    const show = (list, amount, per) => list.forEach((m, i) => (m.visible = i < Math.ceil(amount / per)));
    return {
      radius: 4.6, clear: 6.5, height: 5.6,
      stations: { stockpile: [[-3.4, 1.9], [-2.4, 2.1], [0, 1.9], [0.9, 2.1], [2.8, 1.9], [3.8, 2.1]].map(([x, z]) => ({ x, z, fx: x, fz: -2 })) },
      update: ({ stock }) => {
        show(wood, stock.wood, 9);
        show(stone, stock.stone, 9);
        show(food, stock.food, 12);
      },
    };
  },
  sawmill(k, g) {
    const timber = k.style.timber ?? '#6b4a2b';
    for (const [x, z] of [[-3, -2.4], [3, -2.4], [-3, 1.4], [3, 1.4]]) k.box(g, 0.26, 3, 0.26, timber, x, 0, z);
    const roof = k.box(g, 7, 0.18, 4.9, k.style.tunic ? '#a3884f' : '#6b3f2e', 0, 3, -0.5);
    roof.rotation.x = 0.16;
    k.box(g, 6.2, 2.4, 0.18, '#9a7449', 0, 0, -2.5);
    k.box(g, 3.6, 0.75, 1, timber, 0, 0, 0);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 18), k.mat('#cfd6da', { roughness: 0.3, metalness: 0.7 }));
    blade.rotation.x = Math.PI / 2;
    const axle = new THREE.Group();
    axle.userData.dynamic = true;
    axle.position.set(0.2, 0.95, 0);
    axle.add(blade);
    for (let i = 0; i < 8; i++) k.box(axle, 0.12, 0.12, 0.06, '#aab2b6', Math.cos(i * 0.785) * 0.76, Math.sin(i * 0.785) * 0.76 - 0.06, 0);
    g.add(axle);
    const log = k.cylinder(g, 0.24, 0.24, 2, '#8a6238', -1.2, 0, 0.25, 7);
    log.rotation.z = Math.PI / 2;
    log.position.y = 0.98;
    logPile(k, g, -5, 1.4, 10);
    for (let i = 0; i < 6; i++) k.box(g, 2.4, 0.12, 0.8, i % 2 ? '#d9b27a' : '#c99f64', 5.2, i * 0.15, 0.6);
    return {
      radius: 4, clear: 7, height: 4.4,
      stations: { sawbench: [[-1.1, 1.3], [1.3, 1.3], [-1.6, -1.2], [1.6, -1.2]].map(([x, z]) => ({ x, z, fx: x, fz: 0 })) },
      animate: (t) => (axle.rotation.z = -t * 9),
    };
  },
  /** A rocky mountain with a face to cut into. */
  quarry(k, g) {
    const greys = ['#8f8b82', '#a19c92', '#7d7a73', '#99948a'];
    const rock = (r, x, y, z, i, sy = 1) => {
      const m = k.sphere(g, r, greys[i % 4], x, y, z);
      m.scale.set(1, sy, 0.9);
      m.rotation.set(i * 1.3, i * 2.1, i * 0.7);
      return m;
    };
    [[4.6, 0, 1.5, -6.5, 1.5], [3.8, -4.8, 0.8, -5.2, 1.25], [3.6, 4.8, 0.7, -5.4, 1.2], [2.8, -2, 1, -4.2, 1.1], [2.6, 2.6, 0.7, -4, 1], [2.4, 7.6, 0, -4, 0.9], [2.4, -7.6, 0, -3.6, 0.9]].forEach(([r, x, y, z, sy], i) => rock(r, x, y, z, i, sy));
    const faces = [[-5.4, 0.4], [-3.4, -0.6], [-1.2, -1], [1, -1], [3.2, -0.6], [5.3, 0.4], [-6.6, 2.6], [6.6, 2.6]];
    faces.forEach(([x, z], i) => rock(0.75 + (i % 3) * 0.15, x, 0.3, z, i));
    // Cart on rails.
    for (const x of [-0.35, 0.35]) k.box(g, 0.08, 0.08, 5, '#5b5f63', x, 0, 3.4);
    for (let i = 0; i < 7; i++) k.box(g, 1.2, 0.05, 0.2, '#6b4a2b', 0, 0, 1.2 + i * 0.75);
    k.box(g, 1, 0.6, 1.3, k.style.timber ?? '#6b4a2b', 0, 0.3, 4.4);
    for (let i = 0; i < 4; i++) rock(0.28, -0.25 + (i % 2) * 0.5, 0.95, 4.1 + Math.floor(i / 2) * 0.55, i);
    return { radius: 5, clear: 9, height: 8.5, stations: { rockFace: faces.map(([x, z]) => ({ x, z: z + 1.25, fx: x, fz: z })) } };
  },
  crater(k, g, ctx) {
    const glow = k.glowing('#ff6a2a', 1.4, 0.9);
    const core = k.sphere(g, 1.1, '#3c3430', 0, -1.6, 0);
    core.scale.y = 0.8;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      k.box(g, 0.16, 0.5, 0.16, glow, Math.cos(a) * 0.95, -1.8 + (i % 3) * 0.2, Math.sin(a) * 0.95).rotation.set(i, i * 2, 0);
    }
    for (let i = 0; i < 18; i++) {
      const a = i * 0.35 + (ctx.variant % 3);
      const r = 4.4 + (i % 4) * 0.7;
      k.sphere(g, 0.2 + (i % 3) * 0.13, i % 2 ? '#4b3f36' : '#6b5134', Math.cos(a) * r, 0.5 - (r - 4.4) * 0.2, Math.sin(a) * r);
    }
    const rim = Array.from({ length: 12 }, (_, i) => ({ x: Math.cos(i * 0.524) * 5.6, z: Math.sin(i * 0.524) * 5.6, fx: 0, fz: 0 }));
    return { radius: 5.6, clear: 6.5, height: 1.5, stations: { craterRim: rim } };
  },
  generic(k, g, ctx) {
    k.box(g, 5, 3.5, 4.5, pickBy(k.style.walls, ctx.key, 'w'));
    k.gable(g, 5.5, 5, 1.6, pickBy(k.style.roofs, ctx.key, 'r'), 3.5);
    k.door(g, 5, 4.5);
    k.windows(g, 5, 4.5, { perRow: 2, y0: 1.3, sides: false });
    return 3.5;
  },
};

function logPile(k, g, x, z, n) {
  for (let i = 0; i < n; i++) {
    const row = i < Math.ceil(n * 0.55) ? 0 : 1;
    const c = row ? i - Math.ceil(n * 0.55) + 0.5 : i;
    const log = k.cylinder(g, 0.22, 0.22, 2.4, i % 2 ? '#8a6238' : '#7a5530', 0, 0, 0, 7);
    log.rotation.z = Math.PI / 2;
    log.position.set(x, 0.23 + row * 0.38, z + c * 0.46);
  }
}

/**
 * Scaffolding around a footprint, plus where builders stand. `height` is
 * how tall the finished work will be.
 */
export function buildScaffold(k, g, footprint, height) {
  const x0 = Math.min(...footprint.map((f) => f.x0)) - 0.5;
  const x1 = Math.max(...footprint.map((f) => f.x1)) + 0.5;
  const z0 = Math.min(...footprint.map((f) => f.z0)) - 0.5;
  const z1 = Math.max(...footprint.map((f) => f.z1)) + 0.5;
  const H = Math.min(7, Math.max(2.8, height * 0.85));
  const pole = '#b98c55';
  const lines = [
    { a: [x0, z1], b: [x1, z1] }, { a: [x0, z0], b: [x1, z0] }, { a: [x0, z0], b: [x0, z1] }, { a: [x1, z0], b: [x1, z1] },
  ];
  const stations = [];
  for (const { a, b } of lines) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(2, Math.round(len / 2));
    const alongX = a[1] === b[1];
    for (let i = 0; i <= n; i++) k.box(g, 0.1, H, 0.1, pole, a[0] + ((b[0] - a[0]) * i) / n, 0, a[1] + ((b[1] - a[1]) * i) / n);
    for (let y = 1.6; y < H; y += 1.7) k.box(g, alongX ? len : 0.45, 0.07, alongX ? 0.45 : len, '#d9b27a', (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
    const out = alongX ? [0, Math.sign(a[1]) * 0.8] : [Math.sign(a[0]) * 0.8, 0];
    for (const t of [0.25, 0.75]) {
      const x = a[0] + (b[0] - a[0]) * t + out[0];
      const z = a[1] + (b[1] - a[1]) * t + out[1];
      stations.push({ x, z, fx: x - out[0] * 2, fz: z - out[1] * 2 });
    }
  }
  for (let i = 0; i < 4; i++) k.box(g, 1.8, 0.1, 0.3, '#d9b27a', x1 + 1.6, i * 0.12, z1 - 0.6);
  return stations;
}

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
