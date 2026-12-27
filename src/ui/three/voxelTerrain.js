import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { StreetNetwork } from '../../maps/streets.js';
import { hash } from './kit.js';
import { Landmarks } from './landmarks.js';
import { LiftBridge } from './liftBridge.js';
import { waterTexture } from './terrain.js';

/**
 * A real place made of one-metre blocks. Drop-in replacement for Terrain
 * (same questions: how high is the ground, can I walk here, which way is
 * it?), filled from a map built by tools/gis.
 *
 * The world is stored as columns: ground height, surface, building top and
 * bridge deck per square metre. Only faces that can be seen are drawn, equal
 * neighbours merge into one quad, and the shader draws the block pattern and
 * windows, so a 1.4 million column city stays light. Knocking blocks out
 * (meteors) edits the columns and redraws just the chunks around the hole.
 */
const CHUNK = 64;
const FLOOR = -14; // underside of the diorama
const WATER_Y = -0.35;
const [WATER, GRASS, ROAD, PAVED, SAND, ROCK, PARKING, FOREST, RAIL, PATH] = Array.from({ length: 10 }, (_, i) => i);
const SURFACE = ['#4d6b6b', '#79ab58', '#55585e', '#b9b3a6', '#e2cd97', '#8d877f', '#6c6f75', '#4f8145', '#83715c', '#cbbd9d', '#6b5140', '#4f93b5'];
const SCORCHED = 10;
const POND = 11;
const DIRT = '#7d5f42';
const STONE = '#77716a';
/** Wall and roof colours by building style (see build_map.py). */
const WALLS = [
  ['#a4553f', '#b0654a', '#8f4a3a', '#9c5b45'], // brick
  ['#c9b48f', '#d3c3a2', '#bda57f'], // tan
  ['#a7a39b', '#98958f', '#b5b1a8'], // grey stone
  ['#dcd6c9', '#e4dfd4', '#cfcabf'], // pale
  ['#7f98a8', '#6f8796', '#a99a84'], // tower
  ['#8b7f74', '#a08f7d'], // church stone
  ['#b8b6b0', '#c4c2bc'], // car park
  ['#8e9aa0', '#a4877a', '#7f8f86'], // sheds
  ['#d9cbb0', '#a9c0c9', '#c9a69a', '#b9c7a8', '#e6e1d6'], // houses
];
const ROOFS = ['#6a6661', '#77736c', '#5d5f63', '#8a857c', '#5a6068', '#544f4c', '#9b9994', '#70777b', '#6b4a3f'];
const CHURCH = 5;
const HOUSE = 8;
const PARKING_RAMP = 6;

const KIND = { ground: 0, wall: 1, plain: 2 };

export class VoxelTerrain {
  constructor(world, scene, style, map) {
    this.world = world;
    this.scene = scene;
    this.map = map;
    this.isVoxel = true;
    this.w = map.width;
    this.d = map.depth;
    // Scene x = column + ox. Map units have 50,50 at the scene's origin.
    this.ox = -this.w / 2;
    this.oz = -this.d / 2;
    this.bridges = [];
    this.group = new THREE.Group();
    scene.add(this.group);
    this.original = { ground: map.ground, building: map.building, top: this.raiseBuildings() };
    this.ground = map.ground.slice();
    this.building = map.building.slice();
    this.top = this.original.top.slice();
    this.surface = map.surface.slice();
    this.deck = map.deck;
    this.streets = new StreetNetwork(map.streets);
    this.holes = [];
    this.dirty = null; // null: everything
    this.chunks = new Map();
    this.night = { value: 0 };
    this.material = this.buildMaterial();
    const spots = Object.values(map.places);
    const mean = (k) => spots.reduce((n, p) => n + p[k], 0) / spots.length - 50;
    /** Middle of the lived-in part of town: what cameras frame. */
    this.core = new THREE.Vector3(mean('x'), 0, mean('y'));
    this.core.y = Math.max(0, this.heightAt(this.core.x, this.core.z));
    this.buildWater();
    this.landmarks = new Landmarks(this.group, map.extras, { ox: this.ox, oz: this.oz, waterY: WATER_Y, groundAt: (x, z) => this.heightAt(x, z) });
    if (map.lift) this.lift = new LiftBridge(this.group, map.lift, { ox: this.ox, oz: this.oz, waterY: WATER_Y });
  }

  // ---- shape

  index(x, z) {
    const i = Math.floor(x - this.ox);
    const j = Math.floor(z - this.oz);
    return i < 0 || j < 0 || i >= this.w || j >= this.d ? -1 : j * this.w + i;
  }

  /** Roof height for every built column: gables on houses, parapets, a steeple. */
  raiseBuildings() {
    const { map, w, d } = this;
    const { building, buildings } = map;
    const top = new Int16Array(w * d);
    // How many blocks each column is in from its building's edge (up to 4).
    const inset = new Uint8Array(w * d);
    for (let k = 0; k < inset.length; k++) if (building[k]) inset[k] = 1;
    for (let pass = 1; pass < 4; pass++) {
      for (let j = 1; j < d - 1; j++) {
        for (let i = 1; i < w - 1; i++) {
          const k = j * w + i;
          const b = building[k];
          if (b && inset[k] === pass && [k - 1, k + 1, k - w, k + w].every((n) => building[n] === b && inset[n] >= pass)) inset[k] = pass + 1;
        }
      }
    }
    const deepest = new Map();
    for (let k = 0; k < top.length; k++) {
      const b = building[k];
      if (!b) continue;
      const style = buildings[b * 3 + 2];
      let h = buildings[b * 3 + 1];
      if (style === HOUSE) h += inset[k] - 1;
      else if (style !== PARKING_RAMP && inset[k] === 1) h += 1;
      // Air handlers and stair heads on flat roofs.
      else if (style < 5 && inset[k] === 4 && hash(`${(k % w) >> 2}:${Math.floor(k / w) >> 2}`) % 23 === 0) h += 2;
      top[k] = h;
      if (style === CHURCH && !deepest.has(b)) deepest.set(b, k);
    }
    for (const b of map.extras.domes) this.raiseDome(top, b);
    for (const [b, height] of map.extras.towers) this.raiseTower(top, b, height);
    for (const [b, k] of deepest) {
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 5; i++) {
          const n = k + j * w + i;
          if (building[n] === b) top[n] = buildings[b * 3 + 1] + 9 + 2 * Math.min(i, j, 4 - i, 4 - j) ** 2;
        }
      }
    }
    return top;
  }

  /** Middle of a building's footprint, and its area. */
  middleOf(b) {
    const { building } = this.map;
    let [n, x, y] = [0, 0, 0];
    for (let k = 0; k < building.length; k++) if (building[k] === b) [n, x, y] = [n + 1, x + (k % this.w), y + Math.floor(k / this.w)];
    return [Math.round(x / n), Math.round(y / n), n];
  }

  /** A clock tower with a pointed cap, `height` metres to its tip. */
  raiseTower(top, b, height) {
    const [cx, cy] = this.middleOf(b);
    const { building, buildings } = this.map;
    const tip = buildings[b * 3] + height;
    for (let j = -5; j <= 5; j++) {
      for (let i = -5; i <= 5; i++) {
        const k = (cy + j) * this.w + cx + i;
        if (building[k] === b) top[k] = Math.max(top[k], tip - 4 * Math.max(Math.abs(i), Math.abs(j)) - (Math.abs(i) + Math.abs(j) ? 3 : 0));
      }
    }
  }

  /** A drum and dome over the middle of a building. */
  raiseDome(top, b) {
    const { building, buildings } = this.map;
    const [cx, cy, n] = this.middleOf(b);
    const r = Math.max(5, Math.min(11, Math.round(Math.sqrt(n) / 7)));
    const roof = buildings[b * 3 + 1];
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const d = Math.hypot(i, j);
        const k = (cy + j) * this.w + cx + i;
        if (d <= r + 0.3 && building[k] === b) top[k] = roof + 7 + Math.round(Math.sqrt(Math.max(0, r * r - d * d)) * 1.15) + (d < 1.5 ? 5 : 0);
      }
    }
  }

  /** Feet level: ground, or the deck of a bridge. */
  groundY(x, z) {
    const k = this.index(x, z);
    if (k < 0) return 0;
    return this.deck[k] || Math.max(this.ground[k], WATER_Y - 0.3);
  }

  heightAt(x, z) {
    const k = this.index(x, z);
    return k < 0 ? FLOOR : Math.max(this.ground[k], WATER_Y);
  }

  /** Level before anything was blown up. */
  levelAt(x, z) {
    const k = this.index(x, z);
    return k < 0 ? 0 : Math.max(this.original.ground[k], 0);
  }

  /** Highest solid thing here, roofs included. */
  topAt(x, z) {
    const k = this.index(x, z);
    return k < 0 ? FLOOR : Math.max(this.ground[k], this.deck[k], this.building[k] ? this.top[k] : FLOOR);
  }

  edge(x, z) {
    return Math.max(Math.abs(x) / (this.w / 2), Math.abs(z) / (this.d / 2));
  }

  riverDistance() {
    return Infinity;
  }

  walkable(x, z) {
    const k = this.index(x, z);
    return k >= 0 && this.edge(x, z) < 0.998 && (this.deck[k] > 0 || (this.surface[k] !== WATER && this.surface[k] !== POND));
  }

  /** Is a step to (x, z) from height `y` stopped by a wall or too tall a ledge? */
  blocks(x, z, y) {
    const k = this.index(x, z);
    if (k < 0) return true;
    if (this.building[k] && this.top[k] > y + 1.2) return true;
    return this.groundY(x, z) > y + 2.1;
  }

  /** Is this spot in or right beside a tree's leaves? */
  inLeaves({ x, y, z }) {
    if (y > this.heightAt(x, z) + 8) return false;
    for (const dx of [-2.6, 0, 2.6]) for (const dz of [-2.6, 0, 2.6]) if (this.leafy.has(`${Math.floor((x + dx) / 4)},${Math.floor((z + dz) / 4)}`)) return true;
    return false;
  }

  /** Nothing solid between two points? */
  clear(a, b) {
    const n = Math.ceil(a.distanceTo(b));
    for (let i = 0; i <= n; i++) {
      const t = i / (n || 1);
      if (this.topAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t) return false;
    }
    return true;
  }

  /** Along the streets, as scene points. */
  route(a, b) {
    const { ox, oz } = this;
    return this.streets.route(a.x - ox, a.z - oz, b.x - ox, b.z - oz).map(([x, y]) => new THREE.Vector3(x + ox, 0, y + oz));
  }

  /** Long straight stretches of street near the middle, for flythroughs. */
  avenues() {
    const { ox, oz } = this;
    const out = [];
    for (const [a, b, bends] of this.map.streets.edges) {
      if (bends.length) continue;
      const [p, q] = [this.streets.at(a), this.streets.at(b)].map(([x, y]) => new THREE.Vector3(x + ox, 0, y + oz));
      const mid = p.clone().lerp(q, 0.5);
      if (p.distanceTo(q) > 28 && mid.distanceTo(this.core) < 420 && this.surface[this.index(mid.x, mid.z)] === ROAD) out.push([p, q]);
    }
    return out;
  }

  // ---- change

  /** Blow holes where the craters are; anywhere else goes back to how it was. */
  shape(places) {
    const holes = places.filter((p) => p.crater).map((p) => ({ x: p.pos.x, z: p.pos.z }));
    const key = (h) => `${h.x},${h.z}`;
    const before = new Set(this.holes.map(key));
    const after = new Set(holes.map(key));
    for (const h of this.holes) if (!after.has(key(h))) this.dig(h, true);
    for (const h of holes) if (!before.has(key(h))) this.dig(h, false);
    this.holes = holes;
  }

  /** Remove (or restore) a bowl of blocks, buildings and all. */
  dig({ x, z }, restore) {
    const R = 9;
    const level = this.levelAt(x, z);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const k = this.index(x + dx, z + dz);
        const r = Math.hypot(dx, dz);
        if (k < 0 || r > R) continue;
        if (restore) {
          this.ground[k] = this.original.ground[k];
          this.surface[k] = this.map.surface[k];
          this.building[k] = this.original.building[k];
          this.top[k] = this.original.top[k];
          continue;
        }
        const ragged = (hash(`${k}`) % 3) - 1;
        const bowl = Math.round(level - 3.2 + (r / 4.6) ** 2 * 3.2);
        if (r < 5.5 && this.surface[k] !== WATER) {
          this.ground[k] = Math.max(-3, Math.min(this.ground[k], bowl));
          this.surface[k] = SCORCHED;
        }
        // Walls caught in the blast are torn down in a rough cone.
        if (this.building[k]) {
          const left = Math.round(level + Math.max(0, r - 4) * 2.2 + ragged);
          if (left < this.top[k]) this.top[k] = left;
          if (this.top[k] <= this.ground[k]) this.building[k] = 0;
        }
      }
    }
    if (!this.dirty) return;
    for (const sx of [-R, 0, R]) for (const sz of [-R, 0, R]) this.dirty.add(this.chunkKey(x + sx - this.ox, z + sz - this.oz));
  }

  chunkKey(i, j) {
    return Math.floor(j / CHUNK) * 1000 + Math.floor(i / CHUNK);
  }

  // ---- meshes

  build() {
    const first = !this.dirty;
    if (first) {
      this.dirty = new Set();
      for (let j = 0; j < this.d; j += CHUNK) for (let i = 0; i < this.w; i += CHUNK) this.dirty.add(this.chunkKey(i, j));
    }
    for (const key of this.dirty) this.buildChunk(key);
    if (first || this.dirty.size) this.plantTrees();
    this.dirty = new Set();
  }

  buildChunk(key) {
    const old = this.chunks.get(key);
    old?.removeFromParent();
    old?.geometry.dispose();
    this.chunks.delete(key);
    const ci = (key % 1000) * CHUNK;
    const cj = Math.floor(key / 1000) * CHUNK;
    if (ci < 0 || cj < 0 || ci >= this.w || cj >= this.d) return;
    const geo = new Quads();
    this.meshTops(geo, ci, cj);
    this.meshSides(geo, ci, cj);
    if (!geo.count) return;
    const mesh = new THREE.Mesh(geo.build(), this.material);
    mesh.position.set(this.ox + ci, 0, this.oz + cj);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.chunks.set(key, mesh);
  }

  colorOf(b, k) {
    if (!b) return surfaceColor(this.surface[k]);
    const style = this.map.buildings[b * 3 + 2];
    return ROOF_COLORS[style];
  }

  meshTops(geo, ci, cj) {
    const { w, d } = this;
    const W = Math.min(CHUNK, w - ci);
    const D = Math.min(CHUNK, d - cj);
    const layer = (heightOf, idOf, draw) => {
      const mask = new Float64Array(W * D);
      for (let j = 0; j < D; j++) {
        for (let i = 0; i < W; i++) {
          const k = (cj + j) * w + ci + i;
          const h = heightOf(k);
          mask[j * W + i] = h === null ? 0 : (h + 64) * 100000 + idOf(k) + 1;
        }
      }
      greedy(mask, W, D, (i, j, a, b) => {
        const k = (cj + j) * w + ci + i;
        draw(i, j, a, b, heightOf(k), k);
      });
    };
    layer(
      (k) => (this.building[k] ? this.top[k] : this.ground[k]),
      (k) => (this.building[k] ? 100 + this.building[k] : this.surface[k]),
      (i, j, a, b, h, k) => geo.top(i, j, a, b, h, this.colorOf(this.building[k], k), this.building[k] ? KIND.plain : KIND.ground),
    );
    const lift = this.lift;
    const deck = (k) => (this.deck[k] && !lift?.covers(k % w, Math.floor(k / w)) ? this.deck[k] : null);
    layer(deck, () => ROAD, (i, j, a, b, h) => {
      geo.top(i, j, a, b, h, SURFACE_COLORS[ROAD], KIND.ground);
      geo.top(i, j, a, b, h - 1, STONE_COLOR, KIND.plain, true);
    });
  }

  meshSides(geo, ci, cj) {
    const { w, d, map } = this;
    const { buildings } = map;
    const W = Math.min(CHUNK, w - ci);
    const D = Math.min(CHUNK, d - cj);
    const solid = (k) => (this.building[k] ? Math.max(this.top[k], this.ground[k]) : this.ground[k]);
    // Each direction: walk along the wall, merging runs that match.
    const dirs = [
      { nx: 1, nz: 0, step: 1 },
      { nx: -1, nz: 0, step: -1 },
      { nx: 0, nz: 1, step: w },
      { nx: 0, nz: -1, step: -w },
    ];
    for (const { nx, nz, step } of dirs) {
      const alongX = nz !== 0;
      const lines = alongX ? D : W;
      const length = alongX ? W : D;
      for (let line = 0; line < lines; line++) {
        const runs = [null, null, null, null]; // building, ground top block, soil, deck
        const flush = (slot) => {
          const r = runs[slot];
          if (r) geo.side(r.from, r.to, line, nx, nz, r.lo, r.hi, r.color, r.kind, r.info);
          runs[slot] = null;
        };
        const put = (slot, at, lo, hi, color, kind, info = NO_INFO, id = 0) => {
          const r = runs[slot];
          if (r && r.to === at && r.lo === lo && r.hi === hi && r.color === color && r.id === id) r.to = at + 1;
          else {
            flush(slot);
            if (hi > lo) runs[slot] = { from: at, to: at + 1, lo, hi, color, kind, info, id };
          }
        };
        for (let n = 0; n < length; n++) {
          const i = ci + (alongX ? n : line);
          const j = cj + (alongX ? line : n);
          const k = j * w + i;
          const out = i + nx < 0 || i + nx >= w || j + nz < 0 || j + nz >= d;
          const nk = k + step;
          const beside = out ? FLOOR : solid(nk);
          const g = this.ground[k];
          const b = this.building[k];
          if (b && this.top[k] > Math.max(beside, g)) {
            const style = buildings[b * 3 + 2];
            const outer = out || this.building[nk] !== b;
            put(0, n, Math.max(beside, g), this.top[k], WALL_COLORS[style][b % WALL_COLORS[style].length], outer ? KIND.wall : KIND.plain, [buildings[b * 3], buildings[b * 3 + 1], style, b % 251], b * 2 + (outer ? 1 : 0));
          } else flush(0);
          if (g > beside) {
            put(1, n, Math.max(beside, g - 1), g, b ? STONE_COLOR : sideColor(this.surface[k]), KIND.ground);
            put(2, n, beside, Math.max(beside, g - 1), g - beside > 5 ? STONE_COLOR : DIRT_COLOR, KIND.plain);
          } else {
            flush(1);
            flush(2);
          }
          const deck = this.deck[k];
          if (deck && !this.lift?.covers(i, j) && (out || Math.abs(this.deck[nk] - deck) > 0) && beside < deck) put(3, n, deck - 1, deck + (out || !this.deck[nk] ? 1 : 0), STONE_COLOR, KIND.plain);
          else flush(3);
        }
        for (let slot = 0; slot < 4; slot++) flush(slot);
      }
    }
  }

  /** Lit by the sun like everything else; blocks and windows drawn by the shader. */
  buildMaterial() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.night = this.night;
      shader.vertexShader = `attribute float kind; attribute vec4 info; varying float vKind; varying vec4 vInfo; varying vec3 vBlock; varying vec3 vFace;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvKind = kind; vInfo = info; vFace = normal; vBlock = (modelMatrix * vec4(position, 1.0)).xyz;',
      );
      shader.fragmentShader = `uniform float night; varying float vKind; varying vec4 vInfo; varying vec3 vBlock; varying vec3 vFace;
        float rnd(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float lit = 0.0;
        ${shader.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 cell = floor(vBlock - vFace * 0.5);
          vec2 uv2 = abs(vFace.y) > 0.5 ? vBlock.xz : vec2(abs(vFace.x) > 0.5 ? vBlock.z : vBlock.x, vBlock.y);
          float far = fwidth(uv2.x) + fwidth(uv2.y);
          float near = clamp(1.0 - far * 2.2, 0.0, 1.0);
          diffuseColor.rgb *= mix(1.0, 0.92 + 0.15 * rnd(cell + 7.0), 0.35 + 0.65 * near);
          vec2 e = abs(fract(uv2) - 0.5);
          diffuseColor.rgb *= 1.0 - 0.2 * near * smoothstep(0.455, 0.5, max(e.x, e.y));
          if (vKind > 0.5 && vKind < 1.5) {
            float style = vInfo.z;
            float v = vBlock.y - vInfo.x;
            float storey = style > 7.5 ? 3.0 : 4.0;
            float wide = style > 3.5 && style < 4.5 ? 2.0 : style > 5.5 && style < 6.5 ? 5.0 : 3.0;
            vec2 w = vec2(uv2.x / wide, v / storey);
            vec2 f = fract(w);
            float shop = step(v, 3.6) * step(style, 4.5);
            vec2 lo = mix(vec2(0.22, 0.3), vec2(0.06, 0.12), shop);
            vec2 hi = mix(vec2(0.78, 0.8), vec2(0.94, 0.8), shop);
            float inside = step(lo.x, f.x) * step(f.x, hi.x) * step(lo.y, f.y) * step(f.y, hi.y);
            inside *= step(v, vInfo.y - vInfo.x - 0.9) * step(0.0, v) * step(style, 6.9) + step(7.5, style) * step(v, vInfo.y - vInfo.x - 0.4) * step(0.0, v);
            float soft = clamp(1.6 - far * 1.1, 0.0, 1.0);
            vec3 id = vec3(floor(w.x), floor(w.y), vInfo.w + vFace.x * 3.0 + vFace.z * 5.0);
            float r = rnd(id);
            vec3 glass = mix(vec3(0.07, 0.11, 0.15), vec3(0.2, 0.3, 0.38), r);
            if (style > 5.5 && style < 6.5) glass = vec3(0.05);
            diffuseColor.rgb = mix(diffuseColor.rgb, glass, inside * mix(0.45, 1.0, soft));
            lit = inside * step(shop > 0.5 ? 0.25 : 0.5, r) * step(style, 5.4) + inside * step(7.5, style) * step(0.4, r);
          }`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * lit * night * 0.55;');
    };
    return material;
  }

  buildWater() {
    this.flow = waterTexture();
    this.flow.repeat.set(this.w / 26, this.d / 26);
    this.waterMat = new THREE.MeshStandardMaterial({ map: this.flow, color: '#d7e8ee', roughness: 0.16, metalness: 0.2, transparent: true, opacity: 0.86 });
    const h = WATER_Y - FLOOR * 0.2;
    const water = new THREE.Mesh(new THREE.BoxGeometry(this.w - 0.1, h, this.d - 0.1), this.waterMat);
    water.position.y = WATER_Y - h / 2;
    water.receiveShadow = true;
    this.group.add(water);
    // Lake bed and underside.
    const base = new THREE.Mesh(new THREE.BoxGeometry(this.w - 0.2, 2, this.d - 0.2), new THREE.MeshStandardMaterial({ color: '#4c463f', roughness: 1 }));
    base.position.y = FLOOR - 1;
    this.group.add(base);
  }

  plantTrees() {
    const { trees } = this.map;
    const kinds = [[], []];
    this.leafy = new Set();
    for (let n = 0; n < trees.length; n += 2) {
      const x = trees[n] / 8 + this.ox;
      const z = trees[n + 1] / 8 + this.oz;
      if (this.holes.some((h) => Math.hypot(h.x - x, h.z - z) < 8)) continue;
      const k = this.index(x, z);
      if (k < 0) continue;
      this.leafy.add(`${Math.floor(x / 4)},${Math.floor(z / 4)}`);
      const r = hash(`${n}t`);
      kinds[this.surface[k] === FOREST ? (r % 3 ? 0 : 1) : r % 4 ? 1 : 0].push({ x: Math.floor(x) + 0.5, y: this.ground[k], z: Math.floor(z) + 0.5, s: 0.85 + (r % 40) / 80, turn: ((r >> 4) % 4) * (Math.PI / 2) });
    }
    this.treeMeshes?.forEach((m) => {
      m.removeFromParent();
      m.dispose();
    });
    this.treeMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.treeGeos ??= [blockPine(), blockTree()];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    this.treeMeshes = kinds.map((list, i) => {
      const mesh = new THREE.InstancedMesh(this.treeGeos[i], this.treeMat, Math.max(1, list.length));
      list.forEach((t, n) => mesh.setMatrixAt(n, m.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), new THREE.Vector3(t.s, t.s, t.s))));
      mesh.count = list.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      return mesh;
    });
  }

  update(t, { night = 0, dt = 0 } = {}) {
    this.night.value = night;
    this.flow.offset.set(t * 0.004, -t * 0.007);
    this.lift?.update(t, dt, night);
    this.landmarks.update(t);
  }
}

const linear = (hex) => {
  const c = new THREE.Color(hex); // stored linear, as vertex colours must be
  return [c.r, c.g, c.b].map((v) => Math.round(v * 255));
};
const SURFACE_COLORS = SURFACE.map(linear);
const SIDE_COLORS = SURFACE.map((hex) => linear(`#${new THREE.Color(hex).multiplyScalar(0.82).getHexString()}`));
const WALL_COLORS = WALLS.map((list) => list.map(linear));
const ROOF_COLORS = ROOFS.map(linear);
const DIRT_COLOR = linear(DIRT);
const STONE_COLOR = linear(STONE);
const NO_INFO = [0, 0, 0, 0];
const surfaceColor = (s) => SURFACE_COLORS[s];
const sideColor = (s) => SIDE_COLORS[s];

/** Merge equal neighbours into rectangles: draw(column, row, width, depth). 0 is empty. */
export function greedy(mask, W, D, draw) {
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const id = mask[j * W + i];
      if (!id) continue;
      let a = 1;
      while (i + a < W && mask[j * W + i + a] === id) a++;
      let b = 1;
      grow: while (j + b < D) {
        for (let n = 0; n < a; n++) if (mask[(j + b) * W + i + n] !== id) break grow;
        b++;
      }
      for (let n = 0; n < b; n++) mask.fill(0, (j + n) * W + i, (j + n) * W + i + a);
      draw(i, j, a, b);
      i += a - 1;
    }
  }
}

/** Collects axis-aligned quads into one compact geometry. */
export class Quads {
  constructor() {
    this.count = 0;
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.kind = [];
    this.info = [];
  }

  push(corners, n, color, kind, info) {
    for (const c of corners) {
      this.pos.push(c[0], c[1], c[2]);
      this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0);
      this.col.push(color[0], color[1], color[2], 255);
      this.kind.push(kind);
      this.info.push(info[0], info[1], info[2], info[3]);
    }
    this.count++;
  }

  top(i, j, a, b, y, color, kind, under = false) {
    const c = [[i, y, j], [i, y, j + b], [i + a, y, j + b], [i + a, y, j]];
    this.push(under ? c.reverse() : c, [0, under ? -1 : 1, 0], color, kind, NO_INFO);
  }

  side(from, to, line, nx, nz, lo, hi, color, kind, info) {
    const at = line + (nx + nz > 0 ? 1 : 0);
    const p = (s, y) => (nz ? [s, y, at] : [at, y, s]);
    const c = [p(from, lo), p(to, lo), p(to, hi), p(from, hi)];
    const outward = nz > 0 || nx < 0;
    this.push(outward ? c : c.reverse(), [nx, 0, nz], color, kind, info);
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Int16Array(this.pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    geo.setAttribute('kind', new THREE.BufferAttribute(new Uint8Array(this.kind), 1));
    geo.setAttribute('info', new THREE.BufferAttribute(new Uint16Array(this.info), 4));
    const index = new Uint32Array(this.count * 6);
    for (let q = 0; q < this.count; q++) index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

export function blocks(list) {
  return mergeGeometries(
    list.map(([w, h, d, x, y, z, color]) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed();
      const c = new THREE.Color(color);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat()), 3));
      return g;
    }),
  );
}

const blockTree = () =>
  blocks([[0.7, 3, 0.7, 0, 0, 0, '#6b4c31'], [4, 2, 4, 0, 2.6, 0, '#4f8d3e'], [3, 1.4, 3, 0.3, 4.4, 0, '#5c9c48'], [1.6, 0.9, 1.6, -0.4, 5.6, 0.2, '#69a953'], [1.4, 1.4, 1.4, 2.2, 3, 0.8, '#5c9c48']]);
const blockPine = () =>
  blocks([[0.7, 1.6, 0.7, 0, 0, 0, '#5d4229'], [4, 1.2, 4, 0, 1.4, 0, '#2f6338'], [3, 1.4, 3, 0, 2.6, 0, '#356d3f'], [2, 1.5, 2, 0, 4, 0, '#3c7847'], [1, 1.5, 1, 0, 5.5, 0, '#44834f']]);
