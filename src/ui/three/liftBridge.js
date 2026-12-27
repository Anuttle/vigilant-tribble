import * as THREE from 'three';
import { blocks } from './voxelTerrain.js';

/**
 * Duluth's Aerial Lift Bridge, and a lake freighter to raise it for. Built
 * between the two bridge ends the map gives, so any vertical-lift bridge in
 * another town works the same way.
 */
const CYCLE = 150; // seconds between ships
const RISE = 41; // the real span clears the water by about this much
const TOWER = 69;
const STEEL = '#8d969c';

export class LiftBridge {
  constructor(parent, { from, to, deck, width }, { ox, oz, waterY }) {
    this.deckY = deck;
    this.a = new THREE.Vector2(from[0], from[1]);
    this.b = new THREE.Vector2(to[0], to[1]);
    this.half = width / 2 + 1.5;
    const length = this.a.distanceTo(this.b);
    const along = this.b.clone().sub(this.a).normalize();
    this.along = along;
    this.length = length;

    // Everything is modelled along +x, then turned to match.
    const g = new THREE.Group();
    g.position.set((from[0] + to[0]) / 2 + ox, 0, (from[1] + to[1]) / 2 + oz);
    g.rotation.y = Math.atan2(-along.y, along.x);
    parent.add(g);
    this.group = g;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35 });
    const add = (list, to_) => {
      const m = new THREE.Mesh(blocks(list), mat);
      m.castShadow = m.receiveShadow = true;
      to_.add(m);
      return m;
    };
    const H = this.half;
    const tower = [];
    for (const s of [-1, 1]) {
      const x = s * (length / 2 - 2);
      for (const z of [-H, H]) {
        for (const dx of [-3, 3]) tower.push([1, TOWER, 1, x + dx, -3, z, STEEL]);
        for (let y = 8; y < TOWER - 6; y += 7) {
          tower.push([7, 0.8, 0.8, x, y, z, STEEL]);
          for (let n = 0; n < 6; n++) tower.push([1, 1.1, 0.6, x - 2.5 + n, y + 1 + n, z, STEEL]);
        }
      }
      for (let y = 14; y < TOWER; y += 14) for (const dx of [-3, 3]) tower.push([0.8, 0.8, H * 2, x + dx, y, 0, STEEL]);
      tower.push([8, 2, H * 2 + 2, x, TOWER - 4, 0, '#7b848a']);
      tower.push([6, 3, 6, x, -3, 0, '#a7a39b']);
    }
    // The old transfer bridge's truss still ties the tower tops together.
    for (const z of [-H, H]) {
      tower.push([length, 1, 0.8, 0, TOWER - 6, z, STEEL], [length, 1, 0.8, 0, TOWER - 14, z, STEEL]);
      for (let x = -length / 2 + 6; x < length / 2 - 4; x += 8) for (let n = 0; n < 7; n++) tower.push([1.2, 1.2, 0.6, x + n, TOWER - 13 + n, z, STEEL]);
    }
    add(tower, g);

    // The part that moves: road deck and its truss.
    this.span = new THREE.Group();
    g.add(this.span);
    const L = length - 9;
    const span = [[L, 1, H * 2, 0, -1, 0, '#55585e'], [L, 0.06, 0.4, 0, 0, 0, '#e3c55a']];
    for (const z of [-H, H]) {
      span.push([L, 1, 0.8, 0, 0, z, STEEL], [L * 0.86, 1, 0.8, 0, 10, z, STEEL]);
      for (let x = -L / 2 + 4; x < L / 2 - 3; x += 9) {
        span.push([0.8, 10, 0.7, x, 0, z, STEEL]);
        for (let n = 0; n < 8; n++) span.push([1.2, 1.3, 0.5, x + n, 1 + n * 1.1, z, STEEL]);
      }
    }
    add(span, this.span);
    this.beacons = new THREE.Mesh(blocks([[1, 1, 1, -L / 2, 11, 0, '#ff5a3a'], [1, 1, 1, L / 2, 11, 0, '#ff5a3a'], [1, 1, 1, 0, 11, 0, '#7dffb0']]), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.span.add(this.beacons);

    // An ore boat, sailing out through the canal (across the bridge: local z).
    const S = 130;
    const hull = [];
    for (let i = 0; i < 13; i++) {
      const w = i === 0 ? 6 : i === 1 ? 11 : 15;
      hull.push([w, 7, 10, 0, -2, -S / 2 + 5 + i * 10, '#7d2f27'], [w + 0.2, 0.8, 10, 0, 5, -S / 2 + 5 + i * 10, '#d9d3c6']);
      if (i > 2 && i < 11) hull.push([10, 0.8, 7, 0, 5.8, -S / 2 + 5 + i * 10, '#9b4a3e']);
    }
    hull.push([11, 5, 8, 0, 5.8, -S / 2 + 17, '#ece8de'], [13, 3, 5, 0, 10.8, -S / 2 + 16, '#ece8de'], [13.2, 1, 5.2, 0, 11.8, -S / 2 + 16, '#26323a']);
    hull.push([12, 9, 14, 0, 5.8, S / 2 - 14, '#ece8de'], [4, 7, 5, 0, 14.8, S / 2 - 12, '#26323a'], [4.2, 1.6, 5.2, 0, 18, S / 2 - 12, '#c8452f']);
    this.ship = add(hull, g);
    this.ship.position.y = waterY;
    this.ship.visible = false;
  }

  /** Is this column under the moving span (so the fixed deck isn't drawn)? */
  covers(i, j) {
    const x = i + 0.5 - this.a.x;
    const y = j + 0.5 - this.a.y;
    const t = x * this.along.x + y * this.along.y;
    return t > 0 && t < this.length && Math.abs(-x * this.along.y + y * this.along.x) < this.half + 1;
  }

  update(t, dt, night) {
    // 0-1 through the cycle: rise, ship passes, lower, traffic for a while.
    const c = (t % CYCLE) / CYCLE;
    const ease = (k) => k * k * (3 - 2 * k);
    const up = c < 0.1 ? ease(c / 0.1) : c < 0.55 ? 1 : c < 0.65 ? 1 - ease((c - 0.55) / 0.1) : 0;
    this.span.position.y = this.deckY + up * RISE;
    const k = (c - 0.04) / 0.58;
    this.ship.visible = k > 0 && k < 1;
    if (this.ship.visible) {
      this.ship.position.z = 420 - k * 830;
      this.ship.scale.setScalar(Math.min(1, k * 14, (1 - k) * 14) || 0.01);
    }
    this.beacons.material.color.setScalar(0.5 + night * (0.8 + 0.5 * Math.sin(t * 3)));
  }
}
