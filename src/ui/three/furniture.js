import * as THREE from 'three';

/**
 * Low-poly furniture models, one builder per furniture kind (see
 * sim/buildings/furniture.js). Each draws centred on the origin with its
 * front facing +z and its footprint matching `def.size`. Unknown kinds fall
 * back to a plain block, so new furniture shows up before it has a model.
 */
const PALETTES = {
  modern: { wood: '#a87a4f', dark: '#5b3d28', fabric: '#4f7cab', fabric2: '#b05a4a', metal: '#b9c0c8', white: '#f1f1ee', black: '#2b2d31', sheet: '#e9eef5', accent: '#e0a23a', straw: '#d8bf7a', stone: '#9a968e' },
  medieval: { wood: '#8a6038', dark: '#4a3423', fabric: '#7a5a3c', fabric2: '#7d3b2c', metal: '#7d7d80', white: '#e8dcc0', black: '#2b241d', sheet: '#d8ccb0', accent: '#c98a2e', straw: '#cdb36a', stone: '#8f8b82', medieval: true },
};

export function paletteFor(style) {
  return style.tunic ? PALETTES.medieval : PALETTES.modern;
}

const legs = (k, g, w, d, h, color, inset = 0.08, t = 0.07) => {
  for (const x of [-w / 2 + inset, w / 2 - inset]) for (const z of [-d / 2 + inset, d / 2 - inset]) k.box(g, t, h, t, color, x, 0, z);
};

const table = (k, g, [w, d], h, p, top = p.wood) => {
  k.box(g, w, 0.06, d, top, 0, h - 0.06, 0);
  legs(k, g, w, d, h - 0.06, p.dark);
};

export const FURNITURE_MODELS = {
  bed(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h - 0.15, d, p.wood, 0, 0, 0);
    k.box(g, w - 0.08, 0.15, d - 0.1, p.sheet, 0, h - 0.15, 0.03);
    k.box(g, w - 0.1, 0.06, d * 0.55, p.fabric, 0, h, d * 0.2);
    k.box(g, w, 0.9, 0.1, p.dark, 0, 0, -d / 2 + 0.05);
    const pillows = w > 1.4 ? [-w / 4, w / 4] : [0];
    for (const x of pillows) k.box(g, 0.5, 0.1, 0.3, p.white, x, h, -d / 2 + 0.3);
  },
  singleBed(k, g, def, p) {
    FURNITURE_MODELS.bed(k, g, def, { ...p, fabric: p.fabric2 });
  },
  crib(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, 0.08, d, p.white, 0, h - 0.3, 0);
    for (const x of [-w / 2, w / 2]) k.box(g, 0.05, h + 0.2, d, p.white, x, 0, 0, { transparent: true, opacity: 0.85 });
    for (const z of [-d / 2, d / 2]) k.box(g, w, h + 0.2, 0.05, p.white, 0, 0, z);
    k.box(g, w - 0.1, 0.08, d - 0.1, p.sheet, 0, h - 0.22, 0);
  },
  pallet(k, g, { size: [w, d] }, p) {
    k.box(g, w, 0.12, d, p.straw, 0, 0, 0);
    k.box(g, w * 0.6, 0.05, d * 0.5, p.fabric, w * 0.1, 0.12, d * 0.15);
  },
  hospitalBed(k, g, def, p) {
    FURNITURE_MODELS.bed(k, g, def, { ...p, wood: p.metal, dark: p.metal, fabric: '#9fc6d9' });
  },
  stove(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.white, 0, 0, 0);
    k.box(g, w - 0.1, 0.02, d - 0.1, p.black, 0, h, 0);
    for (const x of [-w / 4, w / 4]) k.cylinder(g, 0.14, 0.14, 0.03, '#444', x, h, 0, 12);
    k.box(g, w * 0.7, 0.4, 0.02, p.black, 0, 0.2, d / 2 + 0.01);
  },
  fridge(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.white, 0, 0, 0);
    k.box(g, 0.04, 0.5, 0.04, p.metal, w / 2 - 0.12, h * 0.55, d / 2 + 0.02);
  },
  counter(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h - 0.05, d, p.wood, 0, 0, 0);
    k.box(g, w + 0.04, 0.05, d + 0.04, p.stone, 0, h - 0.05, 0);
  },
  hearth(k, g, { size: [w, d] }, p) {
    k.box(g, w, 0.25, d, p.stone, 0, 0, 0);
    k.box(g, w, 2.2, 0.3, p.stone, 0, 0, -d / 2 + 0.15);
    k.box(g, w * 0.5, 0.25, d * 0.4, k.glowing('#ff7a1a', 0.4, 1.2), 0, 0.25, 0.05);
    k.cylinder(g, 0.22, 0.18, 0.3, p.black, 0, 0.5, 0.05, 10);
  },
  diningTable(k, g, def, p) {
    table(k, g, def.size, def.height, p);
  },
  cafeTable(k, g, { size: [w], height: h }, p) {
    k.cylinder(g, w / 2, w / 2, 0.05, p.white, 0, h - 0.05, 0, 16);
    k.cylinder(g, 0.05, 0.05, h - 0.05, p.metal, 0, 0, 0, 8);
    k.cylinder(g, 0.25, 0.25, 0.03, p.metal, 0, 0, 0, 12);
  },
  tavernTable(k, g, def, p) {
    table(k, g, def.size, def.height, p, p.wood);
  },
  longTable(k, g, def, p) {
    table(k, g, def.size, def.height, p, p.wood);
    k.box(g, def.size[0] * 0.8, 0.01, 0.35, p.fabric2, 0, def.height, 0);
  },
  booth(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w * 0.55, 0.05, d * 0.45, p.dark, 0, h - 0.05, 0);
    k.box(g, 0.1, h - 0.05, 0.1, p.metal, 0, 0, 0);
  },
  sofa(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.fabric, 0, 0, 0);
    k.box(g, w, 0.45, 0.22, p.fabric, 0, h, -d / 2 + 0.11);
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.box(g, 0.2, 0.25, d, p.fabric, x, h, 0);
  },
  armchair(k, g, def, p) {
    FURNITURE_MODELS.sofa(k, g, def, { ...p, fabric: p.fabric2 });
  },
  tv(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w * 0.8, 0.5, d, p.dark, 0, 0, 0);
    k.box(g, w, 0.62, 0.06, p.black, 0, 0.6, 0);
    k.box(g, w - 0.08, 0.54, 0.01, k.glowing('#5fa8ff', 0.4, 0.6), 0, 0.64, 0.035);
  },
  desk(k, g, def, p) {
    table(k, g, def.size, def.height, p);
    if (!p.medieval) k.box(g, 0.5, 0.32, 0.04, p.black, 0, def.height, -0.1);
  },
  workDesk(k, g, def, p) {
    table(k, g, def.size, def.height, p, p.white);
    k.box(g, 0.6, 0.38, 0.04, p.black, 0, def.height + 0.05, -0.15);
    k.box(g, 0.08, 0.06, 0.08, p.black, 0, def.height, -0.15);
  },
  easel(k, g, { height: h }, p) {
    k.box(g, 0.05, h, 0.05, p.wood, -0.25, 0, -0.1);
    k.box(g, 0.05, h, 0.05, p.wood, 0.25, 0, -0.1);
    k.box(g, 0.7, 0.55, 0.03, p.white, 0, 0.85, -0.05);
    k.box(g, 0.5, 0.3, 0.01, p.accent, 0, 0.95, -0.03);
  },
  playmat(k, g, { size: [w, d] }, p) {
    k.box(g, w, 0.02, d, p.accent, 0, 0, 0);
    k.box(g, 0.25, 0.25, 0.25, '#e05a5a', w / 3, 0.02, -d / 4);
    k.sphere(g, 0.12, '#5aa0e0', -w / 4, 0.14, d / 5);
  },
  bench(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, 0.07, d, p.wood, 0, h - 0.07, 0);
    for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) k.box(g, 0.08, h - 0.07, d * 0.8, p.dark, x, 0, 0);
  },
  pew(k, g, { size: [w, d], height: h }, p) {
    FURNITURE_MODELS.bench(k, g, { size: [w, d], height: h }, p);
    k.box(g, w, 0.5, 0.06, p.dark, 0, h, -d / 2 + 0.03);
  },
  waitingChairs(k, g, { size: [w, d], height: h }, p) {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      k.box(g, w / n - 0.08, 0.06, d, p.fabric, x, h - 0.06, 0);
      k.box(g, w / n - 0.08, 0.45, 0.05, p.fabric, x, h, -d / 2 + 0.03);
    }
    k.box(g, w, 0.05, 0.06, p.metal, 0, 0.1, 0);
  },
  shrine(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h * 0.6, d, p.wood, 0, 0, 0);
    k.box(g, 0.06, 0.45, 0.04, p.accent, 0, h * 0.6, 0);
    k.box(g, 0.25, 0.06, 0.04, p.accent, 0, h * 0.6 + 0.28, 0);
    k.cylinder(g, 0.04, 0.04, 0.15, k.glowing('#ffd27a', 0.5, 1), 0.25, h * 0.6, 0.05, 6);
  },
  spinningWheel(k, g, _def, p) {
    k.box(g, 0.7, 0.08, 0.25, p.wood, 0, 0.35, 0);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 16), k.mat(p.dark));
    wheel.position.set(0.15, 0.75, 0);
    wheel.rotation.y = Math.PI / 2;
    g.add(wheel);
    k.box(g, 0.06, 0.4, 0.06, p.dark, -0.25, 0.4, 0);
  },
  wardrobe(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.wood, 0, 0, 0);
    k.box(g, 0.02, h - 0.2, 0.02, p.dark, 0, 0.1, d / 2 + 0.01);
  },
  hayPile(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h * 0.6, d, p.straw, 0, 0, 0);
    k.box(g, w * 0.8, h * 0.4, d * 0.75, p.straw, 0.05, h * 0.6, -0.05).rotation.y = 0.08;
  },
  trough(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.wood, 0, 0, 0);
    k.box(g, w - 0.12, 0.04, d - 0.12, '#4a90c2', 0, h - 0.06, 0);
  },
  chest(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.wood, 0, 0, 0);
    k.box(g, w + 0.02, 0.06, d + 0.02, p.dark, 0, h * 0.7, 0);
  },
  shower(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, 0.06, d, p.white, 0, 0, 0);
    k.box(g, 0.04, h, d, '#bcd8e6', w / 2, 0, 0, { transparent: true, opacity: 0.35 });
    k.box(g, 0.2, 0.04, 0.2, p.metal, 0, h - 0.1, -d / 2 + 0.15);
  },
  bathtub(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, 0.08, p.white, 0, 0, -d / 2 + 0.04);
    k.box(g, w, h, 0.08, p.white, 0, 0, d / 2 - 0.04);
    k.box(g, 0.08, h, d, p.white, -w / 2 + 0.04, 0, 0);
    k.box(g, 0.08, h, d, p.white, w / 2 - 0.04, 0, 0);
    k.box(g, w, 0.1, d, p.white, 0, 0, 0);
    k.box(g, w - 0.16, 0.02, d - 0.16, '#8fd0ea', 0, h - 0.15, 0, { transparent: true, opacity: 0.6 });
  },
  toilet(k, g, _def, p) {
    k.box(g, 0.4, 0.42, 0.5, p.white, 0, 0, 0.05);
    k.box(g, 0.45, 0.4, 0.18, p.white, 0, 0.42, -0.22);
  },
  basin(k, g, { size: [w, d], height: h }, p) {
    if (p.medieval) {
      k.box(g, w * 0.7, h - 0.2, d * 0.7, p.wood, 0, 0, 0);
      k.cylinder(g, w / 2, w / 2.6, 0.2, p.wood, 0, h - 0.2, 0, 10);
      k.cylinder(g, w / 2.3, w / 2.3, 0.02, '#8fb4c9', 0, h - 0.05, 0, 10);
    } else {
      k.box(g, 0.12, h - 0.15, 0.12, p.white, 0, 0, -0.1);
      k.box(g, w, 0.15, d, p.white, 0, h - 0.15, 0);
      k.box(g, w * 0.6, 0.5, 0.03, '#cfe6f0', 0, h + 0.3, -d / 2);
    }
  },
  serviceCounter(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h - 0.05, d, p.dark, 0, 0, 0);
    k.box(g, w + 0.1, 0.05, d + 0.1, p.wood, 0, h - 0.05, 0);
    k.box(g, 0.35, 0.25, 0.3, p.black, -w / 3, h, -0.1);
  },
  barCounter(k, g, def, p) {
    FURNITURE_MODELS.serviceCounter(k, g, def, p);
    const [w, d] = def.size;
    k.box(g, w, 1.2, 0.3, p.dark, 0, 1.2, -d / 2 - 0.9);
    for (let i = 0; i < 6; i++) k.cylinder(g, 0.05, 0.05, 0.28, ['#3f8f5a', '#b5532e', '#d8b24a'][i % 3], -w / 2 + 0.3 + i * (w / 6), 2.4, -d / 2 - 0.9, 6);
  },
  checkout(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.white, 0, 0, 0);
    k.box(g, w * 0.6, 0.02, d * 0.6, p.black, 0.15, h, 0);
    k.box(g, 0.3, 0.3, 0.25, p.black, -w / 2 + 0.25, h, -0.1);
  },
  nurseStation(k, g, def, p) {
    FURNITURE_MODELS.serviceCounter(k, g, def, { ...p, dark: p.white, wood: '#9fc6d9' });
  },
  lectern(k, g, { height: h }, p) {
    k.box(g, 0.5, h, 0.4, p.wood, 0, 0, 0);
    k.box(g, 0.6, 0.05, 0.5, p.dark, 0, h, 0);
    k.box(g, 2.6, 1.1, 0.05, p.medieval ? p.dark : '#2f5a40', 0, 0.9, -1.4);
  },
  altar(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.stone, 0, 0, 0);
    k.box(g, w + 0.1, 0.02, d + 0.1, p.white, 0, h, 0);
    k.box(g, 0.08, 0.7, 0.05, p.accent, 0, h, -0.2);
    k.box(g, 0.4, 0.08, 0.05, p.accent, 0, h + 0.45, -0.2);
    for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) k.cylinder(g, 0.04, 0.04, 0.3, k.glowing('#ffe0a0', 0.4, 1), x, h, 0, 6);
  },
  writingDesk(k, g, def, p) {
    table(k, g, def.size, def.height, p);
    k.box(g, 0.4, 0.02, 0.3, p.white, 0, def.height, 0);
    k.cylinder(g, 0.04, 0.04, 0.1, p.black, 0.4, def.height, -0.15, 6);
  },
  workTable(k, g, def, p) {
    table(k, g, def.size, def.height, p);
    k.cylinder(g, 0.2, 0.16, 0.2, p.dark, -0.5, def.height, 0, 8);
    k.sphere(g, 0.1, '#c9a25b', 0.4, def.height + 0.1, 0.1);
  },
  anvil(k, g, { height: h }, p) {
    k.cylinder(g, 0.25, 0.3, h - 0.25, p.dark, 0, 0, 0, 8);
    k.box(g, 0.8, 0.25, 0.3, p.metal, 0, h - 0.25, 0);
  },
  forge(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.stone, 0, 0, 0);
    k.box(g, w * 0.6, 0.1, d * 0.6, k.glowing('#ff6a1a', 0.5, 1.5), 0, h, 0);
  },
  millstone(k, g, { size: [w] }, p) {
    k.box(g, w, 0.4, w, p.wood, 0, 0, 0);
    k.cylinder(g, w * 0.42, w * 0.42, 0.25, p.stone, 0, 0.4, 0, 16);
    k.cylinder(g, w * 0.4, w * 0.4, 0.2, p.stone, 0, 0.65, 0, 16);
    k.box(g, 0.1, 1.6, 0.1, p.dark, 0, 0.85, 0);
  },
  stall(k, g, { size: [w, d], height: h }, p) {
    table(k, g, [w, d], h, p);
    for (const x of [-w / 2, w / 2]) k.box(g, 0.08, 2.2, 0.08, p.dark, x, 0, -d / 2);
    k.box(g, w + 0.3, 0.06, d + 0.4, p.fabric2, 0, 2.2, 0);
    for (let i = 0; i < 4; i++) k.sphere(g, 0.12, ['#c9a25b', '#9a3b2b', '#6a8a3a'][i % 3], -w / 2 + 0.4 + i * 0.5, h + 0.12, 0);
  },
  shelf(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, 0.06, p.metal, 0, 0, -d / 2 + 0.03);
    const colors = ['#d9534f', '#f0ad4e', '#5cb85c', '#5bc0de', '#f7f7f7'];
    for (let level = 0; level < 4; level++) {
      const y = 0.1 + level * (h / 4);
      k.box(g, w, 0.04, d, p.metal, 0, y, 0);
      for (let i = 0; i < 6; i++) k.box(g, w / 7, 0.25, d * 0.6, colors[(i + level) % colors.length], -w / 2 + (w * (i + 0.5)) / 6, y + 0.04, 0);
    }
  },
  bookshelf(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w, h, d, p.dark, 0, 0, 0);
    const colors = ['#8a2b2b', '#2b4a8a', '#2b6a3a', '#c9a25b', '#5a3a6a'];
    for (let level = 0; level < 5; level++) {
      for (let i = 0; i < 10; i++) {
        k.box(g, w / 11, 0.3, 0.05, colors[(i * 3 + level) % colors.length], -w / 2 + (w * (i + 0.5)) / 10, 0.1 + level * (h / 5), d / 2);
      }
    }
  },
  readingTable(k, g, def, p) {
    table(k, g, def.size, def.height, p);
    k.cylinder(g, 0.05, 0.12, 0.35, k.glowing('#ffe7a8', 0.5, 0.6), 0, def.height, 0, 8);
  },
  schoolDesk(k, g, def, p) {
    table(k, g, def.size, def.height, p, p.medieval ? p.wood : '#d9c39a');
  },
  conferenceTable(k, g, def, p) {
    table(k, g, def.size, def.height, p, p.dark);
  },
  treadmill(k, g, { size: [w, d] }, p) {
    k.box(g, w, 0.2, d, p.black, 0, 0, 0);
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box(g, 0.05, 1.2, 0.05, p.metal, x, 0, -d / 2 + 0.1);
    k.box(g, w, 0.3, 0.08, p.black, 0, 1.1, -d / 2 + 0.1);
  },
  weightBench(k, g, { size: [w, d], height: h }, p) {
    k.box(g, w * 0.5, h, d, p.black, 0, 0, 0);
    for (const x of [-0.6, 0.6]) k.box(g, 0.05, 1.1, 0.05, p.metal, x, 0, -d / 2 + 0.2);
    k.cylinder(g, 0.02, 0.02, 1.6, p.metal, 0, 1.1, -d / 2 + 0.2, 6).rotation.z = Math.PI / 2;
  },
  exerciseMat(k, g, { size: [w, d] }) {
    k.box(g, w, 0.03, d, '#3d6fa8', 0, 0, 0);
  },
  danceFloor(k, g, { size: [w, d] }) {
    const n = 4;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const color = (i + j) % 2 ? '#7a3cff' : '#ff3c9a';
        k.box(g, w / n, 0.03, d / n, k.glowing(color, 0.3, 0.5), -w / 2 + (w * (i + 0.5)) / n, 0, -d / 2 + (d * (j + 0.5)) / n);
      }
    }
  },
  cropRows(k, g, { size: [w, d] }, p) {
    for (let i = 0; i < 8; i++) k.box(g, w, 0.25, 0.5, i % 2 ? '#c9b24a' : '#7c9a3a', 0, 0, -d / 2 + (d * (i + 0.5)) / 8);
  },
  clearing(k, g, { size: [w, d] }) {
    for (let i = 0; i < 6; i++) k.sphere(g, 0.4, '#3f6b2e', -w / 2 + ((i * 37) % 10) / 10 * w, 0.3, -d / 2 + ((i * 53) % 10) / 10 * d);
  },
  shallows(k, g, { size: [w, d] }) {
    k.box(g, w, 0.04, d, '#5f9fc9', 0, 0, 0, { transparent: true, opacity: 0.85 });
  },
  lawn() {},
  playground(k, g, { size: [w, d] }, p) {
    k.box(g, w, 0.03, d, '#d8c08a', 0, 0, 0);
    k.box(g, 0.08, 1.8, 0.08, p.metal, -w / 2 + 0.6, 0, 0);
    k.box(g, 0.08, 1.8, 0.08, p.metal, -w / 2 + 2, 0, 0);
    k.box(g, 1.5, 0.08, 0.08, p.metal, -w / 2 + 1.3, 1.8, 0);
    k.box(g, 1.2, 0.08, 0.6, '#e05a5a', w / 4, 1.0, 0).rotation.z = -0.5;
  },
};

/** Stool or chair under a sitter (for 'front'/'around' furniture with chairs). */
export function buildChair(k, p, seatY) {
  const g = new THREE.Group();
  if (seatY > 0.6) {
    k.cylinder(g, 0.18, 0.18, 0.05, p.dark, 0, seatY - 0.05, 0, 10);
    k.cylinder(g, 0.03, 0.03, seatY - 0.05, p.metal, 0, 0, 0, 6);
  } else {
    k.box(g, 0.42, 0.05, 0.42, p.wood, 0, seatY - 0.05, 0);
    legs(k, g, 0.42, 0.42, seatY - 0.05, p.dark, 0.04, 0.04);
    k.box(g, 0.42, 0.45, 0.04, p.wood, 0, seatY, -0.2);
  }
  return g;
}

export function buildFurniture(k, piece, palette) {
  const g = new THREE.Group();
  const builder = FURNITURE_MODELS[piece.kind];
  if (builder) builder(k, g, piece.def, palette);
  else k.box(g, piece.def.size[0], piece.def.height, piece.def.size[1], palette.wood, 0, 0, 0);
  return g;
}
