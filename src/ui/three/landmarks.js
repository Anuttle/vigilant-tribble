import * as THREE from 'three';
import { blocks } from './voxelTerrain.js';

/**
 * Things a town is known for that its building map can't describe. Each kind
 * is drawn between the two points its settings give, so it works anywhere:
 * `arch`, `obelisk`, `suspension` (bridge towers and cables; the deck comes
 * from the map), `funicular` (cable railway) and `towboat`. Also bridge piers.
 */
export class Landmarks {
  constructor(parent, { piers, landmarks }, site) {
    this.moving = [];
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    if (piers.length) this.add(parent, piers.map(([x, y, top]) => [2, top - 1 + 4, 2, x + 0.5 + site.ox, -4, y + 0.5 + site.oz, '#9a948a']), solid);
    for (const m of landmarks) {
      const a = new THREE.Vector3(m.from[0] + site.ox, m.level[0], m.from[1] + site.oz);
      const b = new THREE.Vector3(m.to[0] + site.ox, m.level[1], m.to[1] + site.oz);
      this[m.kind](parent, a, b, m, solid, site);
    }
  }

  add(parent, list, material) {
    const mesh = new THREE.Mesh(blocks(list), material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** A group at `a` whose +x points at `b`. */
  facing(parent, a, b) {
    const g = new THREE.Group();
    g.position.copy(a);
    g.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
    parent.add(g);
    return g;
  }

  /** A weighted catenary in stainless steel, thick at the feet and slim on top. */
  arch(parent, a, b, { height }) {
    const g = this.facing(parent, a.clone().lerp(b, 0.5).setY(Math.min(a.y, b.y) - 1), b);
    const half = a.distanceTo(b) / 2;
    const [foot, crown] = [height * 0.086, height * 0.027];
    const c = 3.0022; // the real curve's flatness
    const reach = half - foot / 2;
    const at = (t) => (1 - (Math.cosh(c * t) - 1) / (Math.cosh(c) - 1)) * (height - crown / 2);
    const list = [];
    let last = null;
    for (let t = -1; t <= 1; t += 0.0006) {
      const [x, y] = [Math.round(t * reach), Math.round(at(t))];
      // One slab of blocks per step along the curve.
      if (last && Math.hypot(x - last[0], y - last[1]) < 2) continue;
      last = [x, y];
      const w = Math.max(4, Math.round(foot + (crown - foot) * (y / height)));
      list.push([w, w, w, x, Math.max(0, y - w / 2), 0, list.length % 2 ? '#c9d0d6' : '#bfc7ce']);
    }
    const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.55 });
    this.add(g, list, steel);
  }

  /** A tall stone monument on a stepped base. */
  obelisk(parent, a, b, { height }, solid) {
    const g = this.facing(parent, a.clone().lerp(b, 0.5).setY(Math.min(a.y, b.y)), b);
    const list = [[26, 1, 26, 0, 0, 0, '#c9c2b2'], [20, 2, 20, 0, 1, 0, '#d3ccbc'], [13, 5, 13, 0, 3, 0, '#c9c2b2']];
    const shaft = height - 18;
    for (let y = 8; y < shaft; y++) {
      const w = Math.round(8 - (4 * y) / shaft);
      list.push([w, 1, w, 0, y, 0, y % 2 ? '#d3ccbc' : '#cbc4b4']);
    }
    list.push([7, 2, 7, 0, shaft, 0, '#d8d1c2'], [3, 5, 3, 0, shaft + 2, 0, '#c9c2b2'], [2, height - shaft - 7, 2, 0, shaft + 7, 0, '#5f8f7a']);
    this.add(g, list, solid);
  }

  /**
   * Towers and cables for a bridge from `from` to `to`. `towers` are fractions
   * along it; cables sag between them, or run straight if `stayed`.
   */
  suspension(parent, a, b, { height, deck, width = 12, towers, stayed = false, color = '#4f7fa6', stone = '#b39b7a' }, solid) {
    const g = this.facing(parent, a.clone().setY(0), b);
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const list = [];
    const half = width / 2 + 1;
    const at = towers.map((k) => k * L);
    for (const x of at) {
      for (const z of [-half, half]) list.push([stayed ? 2 : 6, height + 3, 3, x, -3, z, stone]);
      list.push([stayed ? 2 : 6, 4, half * 2, x, height - 4, 0, stone]);
      if (!stayed) list.push([6, 5, half * 2, x, -3, 0, stone]);
    }
    const reach = stayed ? (L * 0.48) / towers.length : 0;
    const cable = (x) => {
      if (stayed) return Math.max(...at.map((t) => height - (Math.abs(x - t) / reach) * (height - deck)));
      const next = at.findIndex((t) => t > x);
      if (next > 0) {
        const [p, q] = [at[next - 1], at[next]];
        const k = ((x - p) / (q - p)) * 2 - 1;
        return deck + 3 + (height - deck - 3) * k * k;
      }
      return next === 0 ? deck + ((height - deck) * x) / at[0] : height - ((height - deck) * (x - at.at(-1))) / (L - at.at(-1));
    };
    for (let x = 0; x < L; x++) {
      const y = cable(x);
      if (y < deck) continue;
      const step = Math.max(1, Math.ceil(Math.abs(cable(x + 1) - y)));
      for (const z of [-half, half]) {
        list.push([1, step, 0.7, x + 0.5, y, z, color]);
        if (x % 6 === 0 && !stayed) list.push([0.3, y - deck, 0.3, x + 0.5, deck, z, color]);
      }
    }
    if (stayed) {
      // A fan of cables rather than one curve.
      for (const t of at) for (const f of [0.25, 0.5, 0.75]) for (const s of [-1, 1]) for (let n = 0; n < reach * f; n++) for (const z of [-half, half]) list.push([1, Math.ceil((height - deck) / (reach * f)), 0.4, t + s * n, height - ((height - deck) * (n + 1)) / (reach * f), z, color]);
    }
    this.add(g, list, solid);
  }

  /** Two cars on one cable: as one climbs, the other comes down. */
  funicular(parent, a, b, _, solid, { groundAt }) {
    const g = this.facing(parent, a, b);
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    const rise = b.y - a.y;
    // The track rests on the hill where it bulges above the straight line.
    let bulge = 0;
    for (let k = 0; k <= 1; k += 0.05) bulge = Math.max(bulge, groundAt(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) - (a.y + rise * k));
    const y = (k) => rise * k + Math.sin(Math.PI * k) * bulge * 1.1 + 0.6;
    const track = [];
    for (let i = 0; i < run; i++) {
      const h = y(i / run);
      for (const z of [-2, 2]) track.push([1.05, 0.5, 2.2, i + 0.5, h - 0.5, z, i % 2 ? '#6b5236' : '#5b4630']);
      if (i % 8 === 0) track.push([0.7, h + 2, 5.4, i + 0.5, -2.4, 0, '#7d6244']);
    }
    track.push([5, 5, 8, -2, 0, 0, '#3f6b4a'], [6, 1, 9, -2, 5, 0, '#dcd6c9'], [6, 6, 8, run + 3, rise, 0, '#3f6b4a'], [7, 1, 9, run + 3, rise + 6, 0, '#dcd6c9']);
    this.add(g, track, solid);
    const cars = [-2, 2].map((z) => this.add(g, [[3, 2.4, 1.9, 0, 0, z, '#2f6e4c'], [3.2, 0.3, 2.1, 0, 2.4, z, '#e8dcb0'], [2.4, 0.9, 2, 0, 1.2, z, '#26323a']], solid));
    this.moving.push((t) => {
      // Wait, travel, wait, travel back.
      const c = (t % 60) / 60;
      const ease = (k) => k * k * (3 - 2 * k);
      const k = c < 0.12 ? 0 : c < 0.5 ? ease((c - 0.12) / 0.38) : c < 0.62 ? 1 : 1 - ease((c - 0.62) / 0.38);
      cars[0].position.set(k * run, y(k), 0);
      cars[1].position.set((1 - k) * run, y(1 - k), 0);
    });
  }

  /** A river tow: a pusher behind a raft of barges, going up and later down. */
  towboat(parent, a, b, _, solid, { waterY }) {
    const g = this.facing(parent, a.clone().setY(waterY), b);
    const tow = [];
    for (let i = 0; i < 3; i++) {
      for (const z of [-5.6, 5.6]) tow.push([30, 3, 11, 24 + i * 30.6, -0.8, z, '#6d4a3c'], [26, 0.9, 8, 24 + i * 30.6, 2.2, z, i % 2 ? '#a9a498' : '#8f5a45']);
    }
    tow.push([22, 3, 10, -4, -0.6, 0, '#26323a'], [16, 3, 8, -5, 2.4, 0, '#ece8de'], [10, 3, 7, -3, 5.4, 0, '#ece8de'], [5, 3, 5, -1, 8.4, 0, '#ece8de'], [5.2, 1.2, 5.2, -1, 9.3, 0, '#26323a'], [1.4, 5, 1.4, -10, 5.4, 2, '#b23b2e'], [1.4, 5, 1.4, -10, 5.4, -2, '#b23b2e']);
    const boat = this.add(g, tow, solid);
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    this.moving.push((t) => {
      const c = (t % 480) / 240;
      const up = c < 1;
      const k = up ? c : 2 - c;
      boat.position.x = k * run;
      boat.rotation.y = up ? 0 : Math.PI;
      // Shrinks away at the edge of the map, like the lake ships.
      boat.scale.setScalar(Math.max(0.01, Math.min(1, k * 14, (1 - k) * 14)));
    });
  }

  update(t) {
    for (const move of this.moving) move(t);
  }
}
