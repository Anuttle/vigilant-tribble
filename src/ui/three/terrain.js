import * as THREE from 'three';
import { TEXTURES } from './textures.js';
import { Random } from '../../core/random.js';
import { hash } from './kit.js';

/**
 * The land: a floating island with rolling hills, a winding river that
 * spills over both edges, and bridges. Hills flatten out around places and
 * roads, so buildings stay on level ground wherever the town grows.
 *
 * An era shapes it with `terrain: { river: [[x, y], ...], bridges: [y, ...] }`
 * in map coordinates (rivers run from low y to high y).
 */
const RX = 86;
const RZ = 70;
const RIVER_HALF = 3.1;
const BANK = 5.2;
export const WATER_Y = -0.5;
const GRID = 100; // cached heights cover -GRID..GRID, one per metre
const N = GRID * 2 + 1;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Terrain {
  constructor(world, scene, style) {
    this.world = world;
    this.scene = scene;
    this.style = style;
    const rng = new Random(`${world.seed}-land`);
    this.phase = Array.from({ length: 8 }, () => rng.float(0, Math.PI * 2));
    const spec = world.era.terrain ?? {};
    this.river = spec.river ? new THREE.CatmullRomCurve3(spec.river.map(([x, y]) => new THREE.Vector3(x - 50, 0, y - 50))).getPoints(160) : null;
    this.bridges = (this.river ? spec.bridges ?? [] : []).map((y) => ({ x: this.riverX(y - 50), z: y - 50, half: 6 }));
    this.heights = new Float32Array(N * N);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.flow = null;
  }

  // ---- shape

  /** 0 at the island's middle, 1 at its (wobbly) edge. */
  edge(x, z) {
    const a = Math.atan2(z / RZ, x / RX);
    const [p, q, r] = this.phase;
    const wobble = 1 + 0.035 * Math.sin(a * 3 + p) + 0.025 * Math.sin(a * 7 + q) + 0.015 * Math.sin(a * 13 + r);
    return Math.hypot(x / RX, z / RZ) / wobble;
  }

  riverX(z) {
    const pts = this.river;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].z >= z) {
        const t = (z - pts[i - 1].z) / (pts[i].z - pts[i - 1].z || 1);
        return pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      }
    }
    return pts[pts.length - 1].x;
  }

  riverDistance(x, z) {
    return this.river ? Math.abs(x - this.riverX(z)) : Infinity;
  }

  hill(x, z) {
    const [a, b, c, d, e, f] = this.phase;
    const h = 1.5 + 1.9 * Math.sin(x * 0.07 + a) * Math.cos(z * 0.08 + b) + 1.1 * Math.sin(x * 0.13 + z * 0.09 + c) + 0.6 * Math.sin(z * 0.21 - x * 0.05 + d) + 0.25 * Math.sin(x * 0.4 + e) * Math.sin(z * 0.37 + f);
    // Higher ground toward the rim, so the valley reads as a valley.
    return Math.max(0, h) * (0.75 + 0.9 * smooth(0.55, 0.9, this.edge(x, z)));
  }

  /** Recompute heights for the places and roads the town has now. */
  shape(places, roads) {
    this.craters = places.filter((p) => p.crater).map((p) => p.pos);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = i - GRID;
        const z = j - GRID;
        const edge = this.edge(x, z);
        if (edge > 1.15) continue;
        let flat = 1;
        let bowl = 0;
        for (const p of places) {
          const d = Math.hypot(x - p.pos.x, z - p.pos.z);
          flat = Math.min(flat, smooth(p.clear + 1.5, p.clear + 10, d));
          if (p.crater && d < 6.5) bowl = d < 4.2 ? -2.2 + 2.9 * (d / 4.2) ** 2 : 0.7 * (1 - smooth(4.2, 6.5, d));
          if (flat === 0 && !p.crater) break;
        }
        if (flat > 0) for (const [a, b] of roads) flat = Math.min(flat, smooth(2.4, 9, segmentDistance(x, z, a, b)));
        let h = this.hill(x, z) * flat + bowl;
        const rd = this.riverDistance(x, z);
        if (rd < BANK + 4) h = Math.min(h, 2.2 * smooth(BANK, BANK + 6, rd) + (rd < BANK ? -1.5 * smooth(BANK, RIVER_HALF - 0.6, rd) : 0));
        h -= 1.4 * smooth(0.93, 1, edge);
        this.heights[j * N + i] = h;
      }
    }
  }

  heightAt(x, z) {
    const fx = Math.max(0, Math.min(N - 1.001, x + GRID));
    const fz = Math.max(0, Math.min(N - 1.001, z + GRID));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const h = this.heights;
    const k = j * N + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + N] * (1 - u) + h[k + N + 1] * u) * v;
  }

  /** Where feet go: the ground, a bridge deck, or wading in the river. */
  groundY(x, z) {
    for (const b of this.bridges) {
      if (Math.abs(z - b.z) < 1.5 && Math.abs(x - b.x) < b.half) return bridgeY(x - b.x, b.half);
    }
    return Math.max(this.heightAt(x, z), WATER_Y - 0.35);
  }

  /** Can someone walk here (not off the edge of the world)? */
  walkable(x, z) {
    return this.edge(x, z) < 0.95;
  }

  /** The way from a to b, over a bridge if the river is between them. */
  route(a, b) {
    if (!this.bridges.length) return [a, b];
    const sa = a.x - this.riverX(a.z);
    const sb = b.x - this.riverX(b.z);
    if (sa * sb >= 0 || Math.abs(sa) < 2.5 || Math.abs(sb) < 2.5) return [a, b];
    let best = null;
    for (const br of this.bridges) {
      const near = new THREE.Vector3(br.x + Math.sign(sa) * br.half, 0, br.z);
      const far = new THREE.Vector3(br.x + Math.sign(sb) * br.half, 0, br.z);
      const len = a.distanceTo(near) + far.distanceTo(b);
      if (!best || len < best.len) best = { len, path: [a, near, far, b] };
    }
    return best.path;
  }

  // ---- meshes

  /** (Re)build the ground after shape(). The underside, water and bridges are made once. */
  build() {
    if (this.ground) {
      this.ground.geometry.dispose();
      this.ground.geometry = this.groundGeometry();
      return;
    }
    const map = TEXTURES.grass(this.world.era.theme?.grass ?? '#6a9c4f').clone();
    map.needsUpdate = true;
    this.ground = new THREE.Mesh(this.groundGeometry(), new THREE.MeshStandardMaterial({ map, roughness: 1, vertexColors: true }));
    this.ground.receiveShadow = true;
    this.group.add(this.ground);
    this.buildUnderside();
    if (this.river) this.buildRiver();
    for (const b of this.bridges) this.buildBridge(b);
  }

  groundGeometry() {
    const SEG = 240;
    const RINGS = 78;
    const pos = [];
    const uv = [];
    const col = [];
    const index = [];
    const c = new THREE.Color();
    const push = (x, z) => {
      const h = this.heightAt(x, z);
      pos.push(x, h, z);
      uv.push(x / 6, z / 6);
      const n = 0.5 + 0.5 * Math.sin(x * 0.31 + this.phase[2]) * Math.sin(z * 0.27 + this.phase[5]);
      c.setRGB(0.86 + n * 0.16 + h * 0.02, 0.9 + n * 0.1 + h * 0.015, 0.84 + n * 0.08);
      const rd = this.riverDistance(x, z);
      const sand = Math.max(1 - smooth(RIVER_HALF - 0.5, BANK, rd), smooth(0.955, 1, this.edge(x, z)) * 0.6);
      if (sand > 0) c.lerp(SAND, sand);
      for (const p of this.craters) c.lerp(SCORCH, 1 - smooth(4, 8, Math.hypot(x - p.x, z - p.z)));
      col.push(c.r, c.g, c.b);
    };
    push(0, 0);
    for (let r = 1; r <= RINGS; r++) {
      for (let s = 0; s < SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        // Scale along the ray to the wobbly rim.
        const e = this.edge(Math.cos(a) * RX, Math.sin(a) * RZ);
        const k = r / RINGS / e;
        push(Math.cos(a) * RX * k, Math.sin(a) * RZ * k);
      }
    }
    const at = (r, s) => (r === 0 ? 0 : 1 + (r - 1) * SEG + (s % SEG));
    for (let s = 0; s < SEG; s++) index.push(0, at(1, s + 1), at(1, s));
    for (let r = 1; r < RINGS; r++) {
      for (let s = 0; s < SEG; s++) {
        index.push(at(r, s), at(r, s + 1), at(r + 1, s), at(r, s + 1), at(r + 1, s + 1), at(r + 1, s));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }

  /** The rocky underside that makes the island float. */
  buildUnderside() {
    const SEG = 72;
    const rings = [[1, -1.35], [1.0, -3.2], [0.95, -7], [0.8, -14], [0.6, -23], [0.36, -33], [0.14, -43], [0, -50]];
    const soil = [new THREE.Color('#7a5a3a'), new THREE.Color('#6b4e35'), new THREE.Color('#75695c'), new THREE.Color('#6a645e'), new THREE.Color('#5a5754')];
    const points = rings.map(([k, y], r) =>
      Array.from({ length: SEG }, (_, s) => {
        const a = (s / SEG) * Math.PI * 2;
        const e = this.edge(Math.cos(a) * RX, Math.sin(a) * RZ);
        const j = r < 1 ? 0 : (hash(`${r}:${s}`) % 100) / 100 - 0.5;
        const f = (k * (1 + j * 0.09)) / e;
        const top = r === 0 ? this.heightAt((Math.cos(a) * RX) / e, (Math.sin(a) * RZ) / e) : null;
        return new THREE.Vector3(Math.cos(a) * RX * f, top ?? y + j * 4, Math.sin(a) * RZ * f);
      }),
    );
    const pos = [];
    const col = [];
    const tri = (a, b, c, color) => {
      for (const p of [a, b, c]) pos.push(p.x, p.y, p.z), col.push(color.r, color.g, color.b);
    };
    for (let r = 0; r < rings.length - 1; r++) {
      for (let s = 0; s < SEG; s++) {
        const n = (s + 1) % SEG;
        const color = soil[Math.min(soil.length - 1, r)].clone().offsetHSL(0, 0, ((hash(`c${r}:${s}`) % 100) / 100 - 0.5) * 0.06);
        tri(points[r][s], points[r][n], points[r + 1][s], color);
        tri(points[r][n], points[r + 1][n], points[r + 1][s], color);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    this.group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide })));
  }

  buildRiver() {
    this.flow = waterTexture();
    const water = new THREE.MeshStandardMaterial({ map: this.flow, color: '#ffffff', roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.9 });
    const inside = this.river.filter((p) => this.edge(p.x, p.z) < 0.995);
    const ribbon = (points, half, across) => {
      const pos = [];
      const uv = [];
      const index = [];
      let run = 0;
      points.forEach((p, i) => {
        if (i) run += p.distanceTo(points[i - 1]);
        const side = across(i);
        pos.push(p.x - side.x * half, p.y, p.z - side.z * half, p.x + side.x * half, p.y, p.z + side.z * half);
        uv.push(0, run / 9, 1, run / 9);
        if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(index);
      geo.computeVertexNormals();
      return geo;
    };
    const across = (pts) => (i) => {
      const t = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      return new THREE.Vector3(t.z, 0, -t.x);
    };
    const surface = inside.map((p) => p.clone().setY(WATER_Y));
    const river = new THREE.Mesh(ribbon(surface, RIVER_HALF + 1, across(surface)), water);
    water.side = THREE.DoubleSide;
    river.receiveShadow = true;
    this.group.add(river);

    // Waterfalls where the river leaves the island.
    const fall = new THREE.MeshStandardMaterial({ map: this.flow, color: '#eaf6ff', roughness: 0.4, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
    this.falls = [];
    for (const [end, dir] of [[surface[0], -1], [surface[surface.length - 1], 1]]) {
      const drop = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(end.x, end.y - (i / 13) ** 1.6 * 44, end.z + dir * (0.2 + Math.sqrt(i / 13) * 5)));
      const mesh = new THREE.Mesh(ribbon(drop, RIVER_HALF - 0.2, () => new THREE.Vector3(1, 0, 0)), fall);
      mesh.userData.noAO = true;
      this.group.add(mesh);
      this.falls.push(end.clone());
    }
  }

  buildBridge({ x, z, half }) {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: this.style.tunic ? '#7a5a38' : '#8a8d90', roughness: 0.9, flatShading: true });
    const add = (w, h, d, px, py, pz, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
      m.position.set(px, py, pz);
      m.rotation.z = rz;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const px = -half + ((i + 0.5) * half * 2) / steps;
      const slope = Math.atan2(bridgeY(px + 0.4, half) - bridgeY(px - 0.4, half), 0.8);
      add((half * 2) / steps + 0.06, 0.16, 2.8, px, bridgeY(px, half) - 0.08, 0, slope);
      for (const s of [-1, 1]) {
        add((half * 2) / steps + 0.08, 0.1, 0.1, px, bridgeY(px, half) + 0.85, s * 1.35, slope);
        if (i % 2 === 0) add(0.12, 0.9, 0.12, px, bridgeY(px, half) + 0.4, s * 1.35);
      }
    }
    for (const s of [-1, 1]) add(0.7, 2, 2.4, s * 2.4, -0.8, 0);
    g.position.set(x, 0, z);
    this.group.add(g);
  }

  update(t) {
    if (this.flow) this.flow.offset.y = -t * 0.22;
  }
}

const SCORCH = new THREE.Color(0.5, 0.24, 0.2);
const SAND = new THREE.Color(1.25, 1.02, 0.86);

const bridgeY = (dx, half) => 0.12 + 0.75 * Math.cos((Math.min(half, Math.abs(dx)) / half) * (Math.PI / 2));

export function segmentDistance(x, z, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** Streaky, tileable water. */
export function waterTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3f8fc4';
  g.fillRect(0, 0, 128, 256);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = rand() * 128;
    const y = rand() * 256;
    const len = 14 + rand() * 46;
    g.fillStyle = `rgba(${rand() > 0.5 ? '190,230,250' : '40,110,165'},${0.12 + rand() * 0.25})`;
    for (const dy of [0, -256]) g.fillRect(x, y + dy, 2 + rand() * 3, len);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
