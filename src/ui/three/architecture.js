import * as THREE from 'three';
import { pickBy } from './kit.js';
import { TEXTURES } from './textures.js';
import { wallLayout } from '../../sim/buildings/walls.js';

/**
 * Building exteriors, worked out from the same floor plan people walk
 * around inside. Rooms become wings (rooms with the same height and roof
 * merge into one block), so an L-shaped plan gives an L-shaped house; the
 * front door is where the plan's door is; windows sit on the outside walls
 * of real rooms; the chimney rises above the hearth or stove.
 *
 * A building type describes its outside with plain data (types.js):
 *   exterior: {
 *     storeys: 1,                 default height of every room (rooms may override)
 *     roof: 'gable' | 'hip' | 'flat' | 'thatch' | 'shed' | 'none',
 *     ridge: 'x' | 'z',           gable direction (default: along the long side)
 *     walls: 'siding' | 'brick' | 'plaster' | 'stone' | 'concrete' | 'glass',
 *     windows: 'normal' | 'tall' | 'small' | 'shop' | 'band' | 'lancet',
 *     porch, chimney, garden, halfTimber, jetty: true/false, bands: false (no storey lines),
 *     features: ['columns', 'dome', 'belfry', ...]  (see FEATURES below)
 *   }
 * Rooms may set `storeys` and `roof` to make a lower byre, a lean-to or a
 * tall tower block over a low lobby. Everything is drawn at EXTERIOR_SCALE
 * across the ground (the town is compact) but full height upward.
 */
export const EXTERIOR_SCALE = 0.62;
export const STOREY = 2.8;

const WALL_TEXTURES = { brick: TEXTURES.brick, siding: TEXTURES.siding, plaster: TEXTURES.plaster, stone: TEXTURES.ashlar, concrete: TEXTURES.concrete };
const BRICKS = ['#a5543c', '#8f4a35', '#b0664a', '#9a5a45'];
const CONCRETE = ['#d4d2cc', '#c2c6c9', '#e0dbd0'];

/** Box geometry whose texture repeats every `tile` metres on every face. */
function boxGeo(w, h, d, tile = 2) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const j = f * 4 + i;
      uv.setXY(j, (uv.getX(j) * dims[f][0]) / tile, (uv.getY(j) * dims[f][1]) / tile);
    }
  }
  return geo;
}

function solid(k, parent, w, h, d, material, x, y, z, tile) {
  const mesh = new THREE.Mesh(boxGeo(w, h, d, tile), material);
  mesh.position.set(x, y + h / 2, z);
  parent.add(k.shadow(mesh));
  return mesh;
}

function texturedMat(k, key, make, color, opts = {}) {
  const id = `tex|${key}|${color}`;
  if (!k.materials.has(id)) k.materials.set(id, new THREE.MeshStandardMaterial({ map: make(color), roughness: 0.9, ...opts }));
  return k.materials.get(id);
}

/** Rooms → blocks: neighbours with the same height and roof merge into one rectangle. */
export function blocksOf(type) {
  const ext = type.exterior ?? {};
  const blocks = type.rooms.map((r) => ({
    x0: r.x, x1: r.x + r.w, z0: r.z, z1: r.z + r.d,
    storeys: r.storeys ?? ext.storeys ?? 1,
    roof: r.roof ?? ext.roof ?? 'gable',
    rooms: [r],
  }));
  const eq = (p, q) => Math.abs(p - q) < 1e-6;
  for (let merged = true; merged; ) {
    merged = false;
    outer: for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (a.storeys !== b.storeys || a.roof !== b.roof) continue;
        const rows = eq(a.z0, b.z0) && eq(a.z1, b.z1) && (eq(a.x1, b.x0) || eq(b.x1, a.x0));
        const cols = eq(a.x0, b.x0) && eq(a.x1, b.x1) && (eq(a.z1, b.z0) || eq(b.z1, a.z0));
        if (!rows && !cols) continue;
        blocks[i] = {
          ...a,
          x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1),
          rooms: [...a.rooms, ...b.rooms],
        };
        blocks.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }
  return blocks;
}

/**
 * Draw the outside of a building type into group `g` (origin = the
 * location, front faces +z).
 * @returns {{radius: number, height: number, footprint: object[], door: {x: number, z: number}, animate?: Function}}
 */
export function buildExterior(k, g, type, ctx) {
  const ext = type.exterior ?? {};
  const S = EXTERIOR_SCALE;
  const style = k.style;
  const medieval = Boolean(style.tunic);
  const W = type.width;
  const D = type.depth;
  const L = (px, pz) => ({ x: (px - W / 2) * S, z: (pz - D / 2) * S });

  // Palette for this building.
  const wallKind = ext.walls ?? (medieval ? 'plaster' : 'siding');
  const wallColor =
    ext.color ??
    (wallKind === 'brick' ? pickBy(BRICKS, ctx.key, 'b') : wallKind === 'stone' ? (medieval ? style.stone : '#d8d1c0') : wallKind === 'concrete' ? pickBy(CONCRETE, ctx.key, 'c') : pickBy(style.walls, ctx.key, 'w'));
  const wallMat = wallKind === 'glass' ? k.mat(style.glass, { roughness: 0.18, metalness: 0.45 }) : texturedMat(k, wallKind, WALL_TEXTURES[wallKind] ?? TEXTURES.plaster, wallColor);
  const trim = medieval ? style.timber : ext.trim ?? (wallKind === 'brick' || wallKind === 'stone' ? '#efebe3' : '#f6f4ef');
  const roofKind = ext.roof ?? 'gable';
  const roofColor = ext.roofColor ?? (roofKind === 'thatch' ? pickBy(style.roofs, ctx.key, 'r') : medieval ? '#5e5a54' : pickBy(style.roofs, ctx.key, 'r'));
  const info = { k, g, type, ext, S, L, W, D, style, medieval, wallMat, wallKind, wallColor, trim, roofColor, ctx, animate: [] };

  // ---- blocks: walls, plinth, trims, roofs
  const blocks = blocksOf(type).map((b) => {
    const a = L(b.x0, b.z0);
    const c = L(b.x1, b.z1);
    return { ...b, lx0: a.x, lz0: a.z, lx1: c.x, lz1: c.z, w: c.x - a.x, d: c.z - a.z, cx: (a.x + c.x) / 2, cz: (a.z + c.z) / 2, H: b.storeys * STOREY };
  });
  info.blocks = blocks;
  info.main = blocks.reduce((best, b) => (b.w * b.d * b.storeys > best.w * best.d * best.storeys ? b : best), blocks[0]);
  info.tallest = blocks.reduce((best, b) => (b.H > best.H ? b : best), blocks[0]);
  for (const b of blocks) {
    buildBlock(info, b);
    b.roofHeight = buildRoof(info, b);
  }

  // ---- openings
  const door = L(type.door.x, type.door.z);
  info.door = door;
  buildWindows(info);
  buildDoor(info);
  if (ext.porch) buildPorch(info);
  if (ext.chimney) buildChimney(info);
  if (ext.garden) buildGarden(info);
  for (const name of ext.features ?? []) FEATURES[name]?.(info);

  // ---- what the town needs to know
  const footprint = blocks.map((b) => ({ x0: b.lx0, x1: b.lx1, z0: b.lz0, z1: b.lz1 }));
  for (const extra of info.extraFootprint ?? []) footprint.push(extra);
  let radius = 0;
  for (const f of footprint) for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]]) radius = Math.max(radius, Math.hypot(x, z));
  const height = Math.max(...blocks.map((b) => b.H + (b.roofHeight ?? 0)), info.peak ?? 0);
  return {
    radius: radius + (info.reach ?? 0.4),
    height,
    footprint,
    door: { x: door.x, z: door.z },
    animate: info.animate.length ? (t) => info.animate.forEach((fn) => fn(t)) : null,
  };
}

// ---------------------------------------------------------------- blocks

function buildBlock(info, b) {
  const { k, g, ext, wallMat, medieval, trim, wallKind, wallColor } = info;
  const plinthColor = medieval ? '#6f6a60' : wallKind === 'brick' || wallKind === 'concrete' ? '#9a958c' : k.shade(wallColor, -0.18, -0.1);
  k.box(g, b.w + 0.14, 0.32, b.d + 0.14, plinthColor, b.cx, 0, b.cz);
  if (ext.jetty && b.storeys >= 2) {
    // Upper floors overhang the street, as timber-framed buildings did.
    solid(k, g, b.w, STOREY, b.d, wallMat, b.cx, 0, b.cz);
    solid(k, g, b.w + 0.5, b.H - STOREY, b.d + 0.5, wallMat, b.cx, STOREY, b.cz);
    k.box(g, b.w + 0.56, 0.18, b.d + 0.56, trim, b.cx, STOREY - 0.09, b.cz);
    b.jettied = true;
  } else solid(k, g, b.w, b.H, b.d, wallMat, b.cx, 0, b.cz);

  if (ext.halfTimber) halfTimber(info, b);
  else if (wallKind === 'glass') curtainWall(info, b);
  else {
    // Storey lines and corner boards.
    for (let s = 1; s < Math.floor(b.storeys + 0.01) && ext.bands !== false; s++) k.box(g, b.w + 0.08, 0.14, b.d + 0.08, trim, b.cx, s * STOREY - 0.07, b.cz);
    if (wallKind === 'siding' || wallKind === 'plaster') {
      for (const [x, z] of [[b.lx0, b.lz0], [b.lx1, b.lz0], [b.lx0, b.lz1], [b.lx1, b.lz1]]) k.box(g, 0.16, b.H, 0.16, trim, x, 0, z);
    }
  }
}

function halfTimber(info, b) {
  const { k, g, style } = info;
  const beam = k.mat(style.timber ?? '#4a3423');
  const t = 0.12;
  const out = b.jettied ? 0.25 : 0;
  const faces = [
    { axis: 'x', c: b.lz1 + 0.02, a: b.lx0, len: b.w, n: 1 },
    { axis: 'x', c: b.lz0 - 0.02, a: b.lx0, len: b.w, n: -1 },
    { axis: 'z', c: b.lx1 + 0.02, a: b.lz0, len: b.d, n: 1 },
    { axis: 'z', c: b.lx0 - 0.02, a: b.lz0, len: b.d, n: -1 },
  ];
  const floors = Math.max(1, Math.round(b.storeys));
  for (const f of faces) {
    for (let s = 0; s < floors; s++) {
      const y0 = s * STOREY;
      const h = Math.min(STOREY, b.H - y0);
      const grow = s >= 1 ? out : 0;
      const c = f.c + f.n * grow;
      const a = f.a - grow;
      const len = f.len + grow * 2;
      const posts = Math.max(2, Math.round(len / 1.3) + 1);
      const place = (along, y, w, hh, rotZ = 0) => {
        const m = f.axis === 'x' ? k.box(g, w, hh, t, beam, along, y, c) : k.box(g, t, hh, w, beam, c, y, along);
        if (rotZ) {
          if (f.axis === 'x') m.rotation.z = rotZ;
          else m.rotation.x = -rotZ;
        }
        m.castShadow = false;
        return m;
      };
      for (let i = 0; i < posts; i++) place(a + (len * i) / (posts - 1), y0, t, h);
      place(a + len / 2, y0 + 0.05, len, t);
      place(a + len / 2, y0 + h - t, len, t);
      place(a + len / 2, y0 + h * 0.5, len, t * 0.8);
      // Braces in the end panels.
      const panel = len / (posts - 1);
      const diag = Math.hypot(panel, h * 0.5);
      const angle = Math.atan2(h * 0.5, panel);
      place(a + panel / 2, y0 + h * 0.25 - diag / 2 + 0.05, t, diag, angle - Math.PI / 2).position.y = y0 + h * 0.25;
      place(a + len - panel / 2, y0 + h * 0.25, t, diag, Math.PI / 2 - angle).position.y = y0 + h * 0.25;
    }
  }
}

function curtainWall(info, b) {
  const { k, g } = info;
  const mullion = k.mat('#2d343b', { roughness: 0.5, metalness: 0.4 });
  const floors = Math.max(1, Math.floor(b.storeys + 0.01));
  for (let s = 0; s < floors; s++) {
    // Lit floor plates behind the glass, and a dark spandrel between floors.
    const y = s * STOREY;
    k.box(g, b.w + 0.04, 1.3, b.d + 0.04, k.windowMat, b.cx, y + 0.9, b.cz).castShadow = false;
    k.box(g, b.w + 0.06, 0.5, b.d + 0.06, mullion, b.cx, y + 2.3, b.cz).castShadow = false;
  }
  const n = Math.max(2, Math.round(b.w / 1.4));
  const m = Math.max(2, Math.round(b.d / 1.4));
  for (let i = 0; i <= n; i++) {
    const x = b.lx0 + (b.w * i) / n;
    k.box(g, 0.08, b.H, 0.08, mullion, x, 0, b.lz1 + 0.03).castShadow = false;
    k.box(g, 0.08, b.H, 0.08, mullion, x, 0, b.lz0 - 0.03).castShadow = false;
  }
  for (let i = 0; i <= m; i++) {
    const z = b.lz0 + (b.d * i) / m;
    k.box(g, 0.08, b.H, 0.08, mullion, b.lx1 + 0.03, 0, z).castShadow = false;
    k.box(g, 0.08, b.H, 0.08, mullion, b.lx0 - 0.03, 0, z).castShadow = false;
  }
}

// ---------------------------------------------------------------- roofs

/** Builds the block's roof; returns how far it rises above the walls. */
function buildRoof(info, b) {
  const { k, g, roofColor, medieval } = info;
  const kind = b.roof;
  const roofMat = kind === 'thatch' ? texturedMat(k, 'thatch', TEXTURES.thatch, roofColor) : texturedMat(k, 'shingles', TEXTURES.shingles, roofColor);
  const top = b.H;
  const grow = b.jettied ? 0.25 : 0;
  const w = b.w + grow * 2;
  const d = b.d + grow * 2;
  switch (kind) {
    case 'gable':
    case 'thatch': {
      const ridge = b.rooms.find((r) => r.ridge)?.ridge ?? info.ext.ridge ?? (w >= d ? 'x' : 'z');
      const span = ridge === 'x' ? d : w;
      const len = ridge === 'x' ? w : d;
      const thatch = kind === 'thatch';
      const pitch = thatch ? 0.95 : 0.62;
      const over = thatch ? 0.45 : 0.32;
      const thick = thatch ? 0.32 : 0.12;
      const h = (span / 2) * pitch;
      // The triangular gable ends are wall.
      const shape = new THREE.Shape([new THREE.Vector2(-span / 2, 0), new THREE.Vector2(span / 2, 0), new THREE.Vector2(0, h)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
      geo.translate(0, 0, -len / 2);
      const gableEnds = new THREE.Mesh(geo, info.wallKind === 'glass' ? k.mat('#3a434c') : info.wallMat);
      gableEnds.position.set(b.cx, top, b.cz);
      if (ridge === 'x') gableEnds.rotation.y = Math.PI / 2;
      g.add(k.shadow(gableEnds));
      const angle = Math.atan2(h, span / 2);
      const run = span / 2 + over;
      const slabW = run / Math.cos(angle);
      for (const s of [-1, 1]) {
        const off = run / 2;
        const y = top + h - off * Math.tan(angle) + thick / 2 / Math.cos(angle) - 0.02;
        const slab = ridge === 'x' ? solid(k, g, len + over * 2, thick, slabW, roofMat, b.cx, 0, b.cz + s * off) : solid(k, g, slabW, thick, len + over * 2, roofMat, b.cx + s * off, 0, b.cz);
        slab.position.y = y;
        if (ridge === 'x') slab.rotation.x = s * angle;
        else slab.rotation.z = -s * angle;
      }
      const cap = ridge === 'x' ? k.box(g, len + over * 2, 0.16, 0.26, thatch ? k.shade(roofColor, -0.12) : '#3a3a3a', b.cx, top + h - 0.02, b.cz) : k.box(g, 0.26, 0.16, len + over * 2, thatch ? k.shade(roofColor, -0.12) : '#3a3a3a', b.cx, top + h - 0.02, b.cz);
      cap.castShadow = false;
      // Eaves trim under the overhang.
      if (!thatch && !medieval) {
        if (ridge === 'x') for (const s of [-1, 1]) k.box(g, len + 0.3, 0.14, 0.1, info.trim, b.cx, top - 0.14, b.cz + s * (d / 2 + 0.05));
        else for (const s of [-1, 1]) k.box(g, 0.1, 0.14, len + 0.3, info.trim, b.cx + s * (w / 2 + 0.05), top - 0.14, b.cz);
      }
      b.ridge = ridge;
      return h + thick;
    }
    case 'hip': {
      const over = 0.35;
      const geo = hipGeometry(w + over * 2, d + over * 2, 0.55);
      const roof = new THREE.Mesh(geo, roofMat);
      roof.position.set(b.cx, top - 0.08, b.cz);
      g.add(k.shadow(roof));
      k.box(g, w + 0.2, 0.18, d + 0.2, info.trim, b.cx, top - 0.18, b.cz).castShadow = false;
      return geo.userData.height;
    }
    case 'shed': {
      // A lean-to: slopes down away from its taller neighbour.
      const tall = info.blocks.find((o) => o !== b && o.H > b.H && touches(o, b));
      let dir = { x: 0, z: 1 };
      if (tall) {
        if (Math.abs(tall.lx1 - b.lx0) < 0.01) dir = { x: 1, z: 0 };
        else if (Math.abs(tall.lx0 - b.lx1) < 0.01) dir = { x: -1, z: 0 };
        else if (Math.abs(tall.lz0 - b.lz1) < 0.01) dir = { x: 0, z: -1 };
      }
      const across = dir.x ? w : d;
      const along = dir.x ? d : w;
      const rise = Math.min(across * 0.45, 1.2);
      const angle = Math.atan2(rise, across);
      const slabW = (across + 0.6) / Math.cos(angle);
      const slab = dir.x ? solid(k, g, slabW, 0.12, along + 0.5, roofMat, b.cx, 0, b.cz) : solid(k, g, along + 0.5, 0.12, slabW, roofMat, b.cx, 0, b.cz);
      slab.position.y = top + rise / 2 + 0.06;
      if (dir.x) slab.rotation.z = -dir.x * angle;
      else slab.rotation.x = dir.z * angle;
      // Fill under the slope with wall.
      const shape = new THREE.Shape([new THREE.Vector2(-across / 2, 0), new THREE.Vector2(across / 2, 0), new THREE.Vector2(-across / 2, rise)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: along, bevelEnabled: false });
      geo.translate(0, 0, -along / 2);
      const fill = new THREE.Mesh(geo, info.wallMat);
      fill.position.set(b.cx, top, b.cz);
      fill.rotation.y = dir.x === 1 ? 0 : dir.x === -1 ? Math.PI : dir.z === 1 ? -Math.PI / 2 : Math.PI / 2;
      g.add(k.shadow(fill));
      return rise + 0.12;
    }
    case 'flat': {
      k.box(g, w + 0.1, 0.16, d + 0.1, '#55585c', b.cx, top, b.cz).castShadow = false;
      const p = 0.16;
      const ph = 0.5;
      const pm = info.wallKind === 'glass' ? k.mat('#2d343b') : info.wallMat;
      solid(k, g, w + 0.1, ph, p, pm, b.cx, top, b.lz0 - grow + p / 2 - 0.05);
      solid(k, g, w + 0.1, ph, p, pm, b.cx, top, b.lz1 + grow - p / 2 + 0.05);
      solid(k, g, p, ph, d + 0.1, pm, b.lx0 - grow + p / 2 - 0.05, top, b.cz);
      solid(k, g, p, ph, d + 0.1, pm, b.lx1 + grow - p / 2 + 0.05, top, b.cz);
      k.box(g, w + 0.3, 0.1, d + 0.3, info.trim, b.cx, top + ph, b.cz).castShadow = false;
      return ph + 0.1;
    }
    default:
      return 0;
  }
}

function touches(a, b) {
  const overlapX = Math.min(a.lx1, b.lx1) - Math.max(a.lx0, b.lx0);
  const overlapZ = Math.min(a.lz1, b.lz1) - Math.max(a.lz0, b.lz0);
  return (overlapX > 0.1 && overlapZ > -0.01) || (overlapZ > 0.1 && overlapX > -0.01);
}

/** A hipped roof over a w x d rectangle: four slopes meeting at a ridge. */
function hipGeometry(w, d, pitch) {
  const along = w >= d;
  const span = along ? d : w;
  const h = (span / 2) * pitch;
  const r = Math.abs(w - d) / 2;
  const v = (x, y, z) => (along ? [x, y, z] : [z, y, x]);
  const L = along ? w : d;
  const b0 = v(-L / 2, 0, -span / 2);
  const b1 = v(L / 2, 0, -span / 2);
  const b2 = v(L / 2, 0, span / 2);
  const b3 = v(-L / 2, 0, span / 2);
  const r0 = v(-r, h, 0);
  const r1 = v(r, h, 0);
  const tris = [b3, b2, r1, b3, r1, r0, b1, b0, r0, b1, r0, r1, b2, b1, r1, b0, b3, r0];
  const pos = new Float32Array(tris.flat());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    uv[i * 2] = pos[i * 3] / 2;
    uv[i * 2 + 1] = (pos[i * 3 + 2] + pos[i * 3 + 1]) / 2;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  // Make sure every face points outwards (up), whatever the winding.
  const n = geo.attributes.normal;
  if (n.getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) {
      for (let j = 0; j < 3; j++) [pos[i + 3 + j], pos[i + 6 + j]] = [pos[i + 6 + j], pos[i + 3 + j]];
    }
    geo.computeVertexNormals();
  }
  geo.userData.height = h;
  return geo;
}

// ---------------------------------------------------------------- openings

const OUTWARD = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };
const FACING = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };

function buildWindows(info) {
  const { type, ext, blocks, S } = info;
  if (info.wallKind === 'glass') return;
  const kind = ext.windows ?? 'normal';
  const { walls } = wallLayout(type);
  for (const wall of walls) {
    if (wall.kind !== 'exterior') continue;
    const block = blocks.find((b) => b.rooms.includes(wall.room));
    if (!block) continue;
    const lenLocal = (wall.b - wall.a) * S;
    if (lenLocal < 0.8) continue;
    const rows = kind === 'lancet' ? 1 : Math.max(1, Math.floor(block.storeys + 0.01));
    const doorWall = wall.side === 'front' && Math.abs(wall.c - type.door.z) < 1e-6;
    for (let row = 0; row < rows; row++) {
      const shop = kind === 'shop' && row === 0 && wall.side === 'front';
      const band = kind === 'band';
      const grow = block.jettied && row >= 1 ? 0.25 : 0;
      if (shop || band) {
        const margin = shop ? 0.25 : 0.3;
        const span = lenLocal - margin * 2;
        if (span < 0.6) continue;
        const mid = (wall.a + wall.b) / 2;
        placeWindow(info, wall, mid, row, { width: span, height: shop ? 1.9 : 1.2, y: shop ? 0.45 : 0.9, grow, kind: shop ? 'shop' : 'band' });
        continue;
      }
      const spacing = kind === 'tall' ? 1.5 : kind === 'small' ? 1.9 : 1.8;
      const n = Math.max(1, Math.floor(lenLocal / spacing));
      for (let i = 0; i < n; i++) {
        const along = wall.a + ((wall.b - wall.a) * (i + 0.5)) / n;
        if (row === 0 && doorWall && Math.abs(along - type.door.x) * S < 0.95) continue;
        const dims = kind === 'lancet' ? { width: 0.55, height: Math.min(3.4, block.H - 1.8), y: 1.3 } : kind === 'tall' ? { width: 0.75, height: 1.8, y: 0.75 } : kind === 'small' ? { width: 0.5, height: 0.6, y: 1.35 } : { width: info.medieval ? 0.6 : 0.85, height: info.medieval ? 0.7 : 1.05, y: info.medieval ? 1.2 : 1.0 };
        // Bathrooms get a smaller, higher window.
        if (wall.room.id === 'bath' && row === 0) Object.assign(dims, { width: 0.5, height: 0.5, y: 1.6 });
        placeWindow(info, wall, along, row, { ...dims, grow, kind });
      }
    }
  }
  upperWindows(info);
}

function placeWindow(info, wall, along, row, dims) {
  const p = wall.axis === 'x' ? info.L(along, wall.c) : info.L(wall.c, along);
  placeWindowAt(info, p, wall.side, row, dims);
}

/**
 * Where a tall wing rises above a lower one (a tower over its lobby), the
 * part of its wall that shows above the low roof gets windows too.
 */
function upperWindows(info) {
  const { blocks } = info;
  const kind = info.ext.windows === 'shop' ? 'normal' : info.ext.windows ?? 'normal';
  for (const tall of blocks) {
    const rows = Math.max(1, Math.floor(tall.storeys + 0.01));
    for (const low of blocks) {
      if (low === tall || low.H >= tall.H) continue;
      const faces = [
        { side: 'front', hit: Math.abs(tall.lz1 - low.lz0) < 0.01, axis: 'x', c: tall.lz1 },
        { side: 'back', hit: Math.abs(tall.lz0 - low.lz1) < 0.01, axis: 'x', c: tall.lz0 },
        { side: 'right', hit: Math.abs(tall.lx1 - low.lx0) < 0.01, axis: 'z', c: tall.lx1 },
        { side: 'left', hit: Math.abs(tall.lx0 - low.lx1) < 0.01, axis: 'z', c: tall.lx0 },
      ];
      for (const f of faces) {
        if (!f.hit) continue;
        const a = f.axis === 'x' ? Math.max(tall.lx0, low.lx0) : Math.max(tall.lz0, low.lz0);
        const b = f.axis === 'x' ? Math.min(tall.lx1, low.lx1) : Math.min(tall.lz1, low.lz1);
        if (b - a < 0.8) continue;
        const dims = kind === 'band' ? null : kind === 'tall' ? { width: 0.75, height: 1.8, y: 0.75 } : kind === 'small' ? { width: 0.5, height: 0.6, y: 1.35 } : { width: info.medieval ? 0.6 : 0.85, height: info.medieval ? 0.7 : 1.05, y: info.medieval ? 1.2 : 1.0 };
        for (let row = 0; row < rows; row++) {
          if (row * STOREY + (dims?.y ?? 0.9) < low.H + 0.7) continue;
          if (!dims) {
            const mid = (a + b) / 2;
            placeWindowAt(info, f.axis === 'x' ? { x: mid, z: f.c } : { x: f.c, z: mid }, f.side, row, { width: b - a - 0.6, height: 1.2, y: 0.9, kind: 'band' });
            continue;
          }
          const n = Math.max(1, Math.floor((b - a) / 1.8));
          for (let i = 0; i < n; i++) {
            const t = a + ((b - a) * (i + 0.5)) / n;
            placeWindowAt(info, f.axis === 'x' ? { x: t, z: f.c } : { x: f.c, z: t }, f.side, row, { ...dims, kind });
          }
        }
      }
    }
  }
}

function placeWindowAt(info, p, side, row, { width, height, y, grow = 0, kind }) {
  const { k, g, medieval, trim } = info;
  const [nx, nz] = OUTWARD[side];
  const win = new THREE.Group();
  win.position.set(p.x + nx * (0.02 + grow), row * STOREY + y, p.z + nz * (0.02 + grow));
  win.rotation.y = FACING[side];
  g.add(win);
  const frame = medieval ? k.mat(info.style.timber) : k.mat(kind === 'shop' ? '#2d343b' : trim);
  const f = (w, h, d, mat, x, yy, z) => {
    const m = k.box(win, w, h, d, mat, x, yy, z);
    m.castShadow = false;
    return m;
  };
  f(width + 0.14, height + 0.14, 0.06, frame, 0, -0.07, 0);
  f(width, height, 0.06, k.windowMat, 0, 0, 0.02);
  // Glazing bars.
  if (kind === 'shop' || kind === 'band') {
    const bars = Math.max(1, Math.round(width / 1.2));
    for (let i = 1; i < bars; i++) f(0.06, height, 0.08, frame, -width / 2 + (width * i) / bars, 0, 0.03);
  } else {
    f(0.05, height, 0.08, frame, 0, 0, 0.03);
    if (height > 0.6) f(width, 0.05, 0.08, frame, 0, height * 0.55, 0.03);
  }
  if (kind !== 'shop') f(width + 0.24, 0.07, 0.16, frame, 0, -0.1, 0.06);
  if (kind === 'lancet') {
    // A pointed head over a tall narrow light.
    const head = new THREE.Mesh(new THREE.ConeGeometry(width / 2 + 0.07, 0.45, 4, 1), k.mat(medieval ? info.style.timber : trim));
    head.rotation.y = Math.PI / 4;
    head.scale.z = 0.15;
    head.position.set(0, height + 0.2, 0);
    win.add(head);
  } else if (medieval && kind !== 'small') {
    // Shutters, folded open.
    const shutter = k.mat(pickBy(['#5a6b3a', '#6b3a2a', '#4a5a6a', '#6b5a3a'], info.ctx.key, 'sh'));
    for (const s of [-1, 1]) f(width / 2, height, 0.05, shutter, s * (width * 0.75 + 0.08), 0, 0.03);
  }
}

function buildDoor(info) {
  const { k, g, door, medieval, ctx, ext } = info;
  const d = new THREE.Group();
  d.position.set(door.x, 0, door.z + 0.02);
  g.add(d);
  const shopFront = ext.windows === 'shop' || ext.windows === 'band';
  const color = shopFront ? '#2d343b' : medieval ? info.style.timber : pickBy(['#5b3a29', '#2f5d8a', '#8a2f2f', '#2f6b4a', '#333a40'], ctx.key, 'door');
  k.box(d, 1.3, 2.3, 0.06, k.mat(medieval ? info.style.timber : info.trim), 0, 0.3, 0);
  if (shopFront) {
    k.box(d, 1.1, 2.1, 0.08, k.mat('#9cc3d8', { roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.6 }), 0, 0.3, 0.02);
    k.box(d, 0.06, 2.1, 0.1, color, 0, 0.3, 0.03);
  } else {
    k.box(d, 1.05, 2.05, 0.08, color, 0, 0.3, 0.02);
    k.sphere(d, 0.05, '#d4b34a', 0.36, 1.35, 0.09);
    if (medieval) for (const y of [0.7, 1.6]) k.box(d, 1.05, 0.06, 0.1, '#2a2a2a', 0, y, 0.03);
    else k.box(d, 0.5, 0.35, 0.09, k.windowMat, 0, 1.75, 0.03);
  }
  // A step (or three) up to the threshold.
  k.box(d, 1.6, 0.18, 0.55, medieval ? '#8a8478' : '#bdb8ae', 0, 0, 0.3);
  if (!medieval && !ext.porch) {
    const hood = k.box(d, 1.7, 0.1, 0.75, info.trim, 0, 2.75, 0.38);
    hood.rotation.x = 0.12;
    for (const s of [-1, 1]) k.box(d, 0.08, 0.3, 0.6, info.trim, s * 0.75, 2.45, 0.3);
  }
}

function buildPorch(info) {
  const { k, g, type, L, S, door, medieval } = info;
  const entry = type.entry;
  const recess = type.depth - type.door.z;
  const depth = recess > 0.5 ? recess * S : 1.6;
  let x0 = door.x - 1.9;
  let x1 = door.x + 1.9;
  const left = L(entry.x, 0).x;
  const right = L(entry.x + entry.w, 0).x;
  x0 = Math.max(x0, left);
  if (recess > 0.5) x1 = Math.max(x1, Math.min(right, door.x + 1.9));
  x1 = Math.min(x1, info.blocks.reduce((m, b) => Math.max(m, b.lx1), -Infinity));
  const w = x1 - x0;
  const z0 = door.z;
  const deck = medieval ? '#7a6a52' : '#a88b66';
  k.box(g, w, 0.22, depth, deck, (x0 + x1) / 2, 0, z0 + depth / 2);
  for (let i = 0; i < Math.round(w / 0.4); i++) k.box(g, 0.02, 0.01, depth, k.shade(deck, -0.15), x0 + 0.2 + i * 0.4, 0.22, z0 + depth / 2).castShadow = false;
  const posts = [x0 + 0.15, x1 - 0.15];
  for (const x of posts) k.box(g, 0.16, STOREY - 0.2, 0.16, info.trim, x, 0.2, z0 + depth - 0.15);
  // Railing either side of the steps.
  for (const [a, b] of [[x0 + 0.15, door.x - 0.7], [door.x + 0.7, x1 - 0.15]]) {
    if (b - a < 0.3) continue;
    k.box(g, b - a, 0.07, 0.07, info.trim, (a + b) / 2, 0.95, z0 + depth - 0.15);
    for (let x = a + 0.2; x < b; x += 0.25) k.box(g, 0.04, 0.72, 0.04, info.trim, x, 0.22, z0 + depth - 0.15).castShadow = false;
  }
  const roof = k.box(g, w + 0.4, 0.12, depth + 0.4, medieval ? texturedMat(k, 'thatch', TEXTURES.thatch, info.roofColor) : k.mat(info.roofColor), (x0 + x1) / 2, STOREY - 0.05, z0 + depth / 2);
  roof.rotation.x = 0.1;
  k.box(g, 1.5, 0.15, 0.5, '#bdb8ae', door.x, 0, z0 + depth + 0.25);
  info.reach = Math.max(info.reach ?? 0, recess > 0.5 ? 0.4 : depth + 0.6);
  info.porch = { x0, x1, z0, z1: z0 + depth };
}

function buildChimney(info) {
  const { k, g, type, L, blocks, medieval } = info;
  const piece = type.rooms.flatMap((r) => r.furniture.map((p) => ({ p, r }))).find(({ p }) => ['hearth', 'stove', 'forge'].includes(p.kind));
  if (!piece) return;
  const pos = L(piece.r.x + piece.p.x, piece.r.z + Math.max(0.35, piece.p.z - 0.2));
  const block = blocks.find((b) => pos.x >= b.lx0 && pos.x <= b.lx1 && pos.z >= b.lz0 && pos.z <= b.lz1) ?? blocks[0];
  const top = block.H + (block.roofHeight ?? 0) + 0.7;
  const color = medieval ? info.style.stone ?? '#8f8b82' : '#8f4a35';
  const mat = texturedMat(k, medieval ? 'stone' : 'brick', medieval ? TEXTURES.ashlar : TEXTURES.brick, color);
  solid(k, g, 0.62, top - block.H + 0.4, 0.62, mat, pos.x, block.H - 0.4, pos.z, 1);
  k.box(g, 0.78, 0.12, 0.78, k.shade(color, -0.15), pos.x, top, pos.z);
  k.box(g, 0.22, 0.25, 0.22, '#3a3a3a', pos.x, top + 0.12, pos.z);
  info.peak = Math.max(info.peak ?? 0, top + 0.4);
}

function buildGarden(info) {
  const { k, g, door, blocks, medieval, ctx } = info;
  const front = Math.max(...blocks.map((b) => b.lz1));
  const flowers = ['#f6e05e', '#f4a7c0', '#ffffff', '#b9a4f5', '#f28c5b', '#e05a5a'];
  // Flower beds along the front wall, either side of the door.
  for (const s of [-1, 1]) {
    const bx = door.x + s * 1.7;
    if (!blocks.some((b) => bx > b.lx0 + 0.3 && bx < b.lx1 - 0.3 && Math.abs(b.lz1 - door.z) < 0.01)) continue;
    k.box(g, 1.5, 0.22, 0.5, '#5a4230', bx, 0, door.z + 0.3);
    for (let i = 0; i < 4; i++) k.sphere(g, 0.12, pickBy(flowers, ctx.key, `f${s}${i}`), bx - 0.55 + i * 0.37, 0.34, door.z + 0.3).castShadow = false;
  }
  // A path out to the street.
  const start = info.porch ? info.porch.z1 + 0.5 : door.z + 0.6;
  for (let z = start; z < front + 3.2; z += 0.7) k.box(g, 0.9, 0.04, 0.5, medieval ? '#9a8a6a' : '#c9c3b6', door.x, 0, z + 0.25).castShadow = false;
  // Bushes at the corners and a touch of each era.
  for (const b of blocks) {
    for (const [x, z] of [[b.lx0 - 0.3, b.lz1 + 0.3], [b.lx1 + 0.3, b.lz1 + 0.3]]) {
      if (Math.abs(x - door.x) < 1.6) continue;
      k.sphere(g, 0.45, medieval ? '#4f7a3a' : '#3f7f3f', x, 0.35, z);
    }
  }
  if (medieval) {
    const side = info.main.lx1 + 0.45;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) k.cylinder(g, 0.14, 0.14, 1.1, '#7a5a3a', side, 0.14 + i * 0.26, info.main.cz - 0.5 + j * 0.3 + i * 0.15, 7).rotation.x = Math.PI / 2;
    k.cylinder(g, 0.32, 0.3, 0.8, '#6b4a2b', info.main.lx0 - 0.45, 0, info.main.cz + 0.6, 10);
  } else {
    k.box(g, 0.08, 1.0, 0.08, '#444', door.x + 0.9, 0, front + 3);
    k.box(g, 0.35, 0.25, 0.45, pickBy(['#2f5d8a', '#8a2f2f', '#333'], ctx.key, 'mb'), door.x + 0.9, 1.0, front + 3);
  }
}

// ---------------------------------------------------------------- features

/** A canvas texture with a place's name, for shop signs. */
function signTexture(text, bg, fg) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const size = 64;
  ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  const w = Math.ceil(ctx.measureText(text).width + 60);
  canvas.width = w;
  canvas.height = 110;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, 110);
  ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 58);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, aspect: w / 110 };
}

function frontBlock(info) {
  const { blocks, door } = info;
  return blocks.find((b) => Math.abs(b.lz1 - door.z) < 0.01 && door.x >= b.lx0 && door.x <= b.lx1) ?? info.main;
}

function addSign(info, { glow = false } = {}) {
  const { k, g, ctx, door } = info;
  const block = frontBlock(info);
  const accent = ctx.accent ?? '#2e8b57';
  const { tex, aspect } = signTexture(ctx.name ?? '', glow ? '#14101a' : accent, glow ? '#ff5fb0' : '#ffffff');
  const h = 0.6;
  const w = Math.min(block.w * 0.85, h * aspect);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: glow ? 0.9 : 0.15 });
  if (glow) k.glow.push({ m: mat, strength: 0.8, base: 0.9 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), [k.mat('#222'), k.mat('#222'), k.mat('#222'), k.mat('#222'), mat, k.mat('#222')]);
  sign.position.set(door.x, Math.min(block.H - 0.5, 3.35), block.lz1 + 0.08);
  sign.userData.noAO = true;
  g.add(sign);
}

const FEATURES = {
  sign: (info) => addSign(info),
  neon: (info) => addSign(info, { glow: true }),
  columns(info) {
    const { k, g, door, trim } = info;
    const block = frontBlock(info);
    const width = Math.min(block.w - 0.4, 7.5);
    const n = width > 5 ? 6 : 4;
    const h = Math.min(block.H, STOREY * 2) - 0.6;
    const depth = 1.8;
    const z = block.lz1 + depth / 2;
    k.box(g, width + 0.8, 0.5, depth + 0.6, '#d8d2c4', door.x, 0, z + 0.1);
    for (let i = 0; i < n; i++) {
      const x = door.x - width / 2 + (width * i) / (n - 1);
      k.cylinder(g, 0.2, 0.23, h, '#f2eee4', x, 0.5, block.lz1 + depth - 0.35, 12);
      k.box(g, 0.5, 0.14, 0.5, '#e6e0d2', x, 0.5, block.lz1 + depth - 0.35);
    }
    k.box(g, width + 0.6, 0.55, depth + 0.2, trim === '#f6f4ef' ? '#ece6d8' : '#ece6d8', door.x, 0.5 + h, z);
    k.gable(g, width + 0.6, depth + 0.2, 1.2, '#e2dccd', 0.5 + h + 0.55, door.x, z);
    info.reach = Math.max(info.reach ?? 0, depth + 0.8);
  },
  steps(info) {
    const { k, g, door } = info;
    const z = frontBlock(info).lz1 + (info.ext.features.includes('columns') ? 2.4 : 0.2);
    for (let i = 0; i < 3; i++) k.box(g, 4 - i * 0.3, 0.16 * (3 - i), 0.4, '#d0cabc', door.x, 0, z + (2 - i) * 0.38);
  },
  dome(info) {
    const { k, g } = info;
    const b = info.main;
    const r = Math.min(b.w, b.d) * 0.26;
    const y = b.H + (b.roofHeight ?? 0) * 0.55;
    k.cylinder(g, r * 1.05, r * 1.1, 1.1, '#e6e0d2', b.cx, y, b.cz - 0.3, 20);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat('#7fa79a', { metalness: 0.3, roughness: 0.4 }));
    dome.position.set(b.cx, y + 1.1, b.cz - 0.3);
    g.add(k.shadow(dome));
    k.cylinder(g, 0.25, 0.3, 0.8, '#e6e0d2', b.cx, y + 1.1 + r * 0.95, b.cz - 0.3, 8);
    info.peak = Math.max(info.peak ?? 0, y + 2 + r);
  },
  flag(info) {
    const { k, g, ctx } = info;
    const b = frontBlock(info);
    const x = b.lx1 + 1.2;
    const z = b.lz1 + 1.4;
    k.cylinder(g, 0.06, 0.08, 7.5, '#d8d8d8', x, 0, z, 8);
    k.box(g, 1.5, 0.9, 0.04, ctx.accent ?? '#c8313e', x + 0.78, 6.4, z).castShadow = false;
    info.extraFootprint = [...(info.extraFootprint ?? []), { x0: x - 0.15, x1: x + 0.15, z0: z - 0.15, z1: z + 0.15 }];
  },
  cross(info) {
    const { k, g } = info;
    const b = info.tallest;
    const y = b.H - 2.2;
    const c = k.glowing('#d9363e', 0.6, 0.4);
    k.box(g, 0.5, 1.7, 0.12, c, b.cx, y, b.lz1 + 0.06);
    k.box(g, 1.7, 0.5, 0.12, c, b.cx, y + 0.6, b.lz1 + 0.06);
  },
  canopy(info) {
    const { k, g, door } = info;
    const b = frontBlock(info);
    k.box(g, 3.2, 0.16, 1.8, '#2d343b', door.x, 3.0, b.lz1 + 0.9);
    for (const s of [-1, 1]) k.cylinder(g, 0.05, 0.05, 3, '#9aa3ab', door.x + s * 1.45, 0, b.lz1 + 1.65, 6);
    info.reach = Math.max(info.reach ?? 0, 2);
  },
  rooftop(info) {
    const { k, g } = info;
    const b = info.tallest;
    if (b.roof !== 'flat') return;
    const y = b.H + 0.16;
    k.box(g, 1.2, 0.8, 0.9, '#b7bcc1', b.cx - b.w * 0.2, y, b.cz);
    k.box(g, 0.9, 0.7, 0.9, '#a9aeb3', b.cx + b.w * 0.15, y, b.cz - b.d * 0.2);
    k.cylinder(g, 0.18, 0.18, 1, '#9aa0a6', b.cx + b.w * 0.25, y, b.cz + b.d * 0.2, 8);
    info.peak = Math.max(info.peak ?? 0, y + 1);
  },
  awning(info) {
    const { k, g } = info;
    const b = frontBlock(info);
    const w = b.w * 0.92;
    const stripes = Math.max(4, Math.round(w / 0.5));
    const awning = new THREE.Group();
    awning.position.set(b.cx, 2.75, b.lz1 + 0.7);
    awning.rotation.x = 0.38;
    for (let i = 0; i < stripes; i++) k.box(awning, w / stripes + 0.005, 0.06, 1.5, i % 2 ? '#ffffff' : info.ctx.accent ?? '#d9534f', -w / 2 + (w * (i + 0.5)) / stripes, 0, 0);
    for (let i = 0; i < stripes; i++) k.box(awning, w / stripes, 0.25, 0.04, i % 2 ? '#ffffff' : info.ctx.accent ?? '#d9534f', -w / 2 + (w * (i + 0.5)) / stripes, -0.25, 0.74);
    g.add(awning);
    info.reach = Math.max(info.reach ?? 0, 1.6);
  },
  outdoorSeating(info) {
    const { k, g } = info;
    const b = frontBlock(info);
    for (const x of [b.lx0 + 0.9, b.lx1 - 0.9]) {
      const z = b.lz1 + 2.2;
      k.cylinder(g, 0.45, 0.45, 0.06, '#ffffff', x, 0.72, z, 14);
      k.cylinder(g, 0.05, 0.05, 0.72, '#555', x, 0, z, 6);
      k.cylinder(g, 0.04, 0.04, 2.2, '#888', x, 0.72, z, 5);
      k.cone(g, 1.05, 0.45, info.ctx.accent ?? '#f0c419', x, 2.5, z, 10);
      for (const s of [-1, 1]) k.box(g, 0.4, 0.45, 0.4, '#6b4a2b', x + s * 0.7, 0, z);
    }
    info.reach = Math.max(info.reach ?? 0, 3);
  },
  stripe(info) {
    const { k, g } = info;
    for (const b of info.blocks) k.box(g, b.w + 0.06, 0.55, b.d + 0.06, info.ctx.accent ?? '#f28c28', b.cx, b.H - 0.95, b.cz).castShadow = false;
  },
  crenellations(info) {
    const { k, g } = info;
    const stone = k.mat(info.style.stone ?? '#8f8b82');
    for (const b of info.blocks) {
      if (b.roof !== 'flat') continue;
      const y = b.H + 0.6;
      const run = (x0, z0, x1, z1) => {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(2, Math.round(len / 0.9));
        for (let i = 0; i <= n; i += 1) {
          if (i % 2) continue;
          const t = i / n;
          k.box(g, 0.45, 0.55, 0.45, stone, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t);
        }
      };
      run(b.lx0, b.lz0, b.lx1, b.lz0);
      run(b.lx0, b.lz1, b.lx1, b.lz1);
      run(b.lx0, b.lz0, b.lx0, b.lz1);
      run(b.lx1, b.lz0, b.lx1, b.lz1);
    }
  },
  towers(info) {
    const { k, g } = info;
    const b = info.main;
    const stone = texturedMat(k, 'stone', TEXTURES.ashlar, info.style.stone ?? '#8f8b82');
    const h = b.H + 2.4;
    const extra = [];
    for (const [x, z] of [[b.lx0, b.lz0], [b.lx1, b.lz0], [b.lx0, b.lz1], [b.lx1, b.lz1]]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, h, 12), stone);
      tower.position.set(x, h / 2, z);
      g.add(k.shadow(tower));
      k.cone(g, 1.55, 3, '#5b4f7a', x, h, z, 12);
      for (const y of [h * 0.45, h * 0.75]) k.box(g, 0.25, 0.6, 0.1, k.windowMat, x, y, z + 1.2 * Math.sign(z || 1)).castShadow = false;
      extra.push({ x0: x - 1.15, x1: x + 1.15, z0: z - 1.15, z1: z + 1.15 });
    }
    info.extraFootprint = [...(info.extraFootprint ?? []), ...extra];
    info.peak = Math.max(info.peak ?? 0, h + 3);
    info.reach = Math.max(info.reach ?? 0, 1.2);
  },
  banner(info) {
    const { k, g, ctx } = info;
    const b = info.main;
    const y = b.H + 0.2;
    k.cylinder(g, 0.05, 0.05, 3.2, '#444', b.cx, y, b.cz, 5);
    const flag = k.box(g, 1.3, 0.75, 0.04, ctx.accent ?? '#b8312f', b.cx + 0.68, y + 2.3, b.cz);
    flag.castShadow = false;
    flag.userData.dynamic = true;
    info.animate.push((t) => (flag.rotation.y = Math.sin(t * 2.2) * 0.25));
  },
  belfry(info) {
    const { k, g } = info;
    const b = info.main;
    const size = Math.min(2.8, b.w * 0.5);
    const x = b.lx0 + size / 2 - 0.3;
    const z = b.lz1 - size / 2 + 0.3;
    const h = b.H + (b.roofHeight ?? 0) + 2.6;
    solid(k, g, size, h, size, info.wallMat, x, 0, z);
    for (const [dx, dz, ry] of [[0, size / 2, 0], [size / 2, 0, Math.PI / 2], [-size / 2, 0, Math.PI / 2], [0, -size / 2, 0]]) {
      const opening = k.box(g, 0.7, 1.2, 0.08, '#1d1b19', x + dx, h - 1.8, z + dz);
      opening.rotation.y = ry;
      opening.castShadow = false;
    }
    k.box(g, size + 0.2, 0.25, size + 0.2, k.shade(info.wallColor, -0.1), x, h, z);
    k.pyramid(g, size + 0.1, 4.2, '#5e5a54', h + 0.25, x, z);
    k.box(g, 0.06, 0.9, 0.06, '#c9a24a', x, h + 4.4, z);
    k.box(g, 0.45, 0.06, 0.06, '#c9a24a', x, h + 4.95, z);
    info.peak = Math.max(info.peak ?? 0, h + 5.4);
  },
  hangingSign(info) {
    const { k, g, door } = info;
    const b = frontBlock(info);
    const x = door.x + 1.2;
    const grow = b.jettied ? 0.25 : 0;
    k.box(g, 0.08, 0.08, 1.1, info.style.timber ?? '#4a3423', x, 3.4, b.lz1 + grow + 0.55);
    const board = k.box(g, 0.08, 0.7, 0.85, info.ctx.accent ?? '#b8312f', x, 2.6, b.lz1 + grow + 0.75);
    board.userData.dynamic = true;
    info.animate.push((t) => (board.rotation.x = Math.sin(t * 1.3) * 0.06));
  },
  waterwheel(info) {
    const { k, g } = info;
    const b = info.main;
    const water = k.box(g, 1.5, 0.05, 5, k.mat('#4a90c2', { roughness: 0.15, metalness: 0.2 }), b.lx1 + 0.95, 0.03, b.cz);
    for (const s of [-1, 1]) k.box(g, 0.2, 0.18, 5.2, '#8f8b82', b.lx1 + 0.95 + s * 0.85, 0, b.cz); // the millrace
    water.castShadow = false;
    const wheel = new THREE.Group();
    wheel.position.set(b.lx1 + 0.9, 2.2, b.cz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2, 0.18, 6, 16), k.mat(info.style.timber ?? '#4a3423'));
    rim.rotation.y = Math.PI / 2;
    wheel.add(k.shadow(rim));
    for (let i = 0; i < 8; i++) {
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4, 0.25), k.mat(info.style.timber ?? '#4a3423'));
      paddle.rotation.x = (i * Math.PI) / 8;
      wheel.add(k.shadow(paddle));
    }
    wheel.userData.dynamic = true;
    g.add(wheel);
    info.animate.push((t) => (wheel.rotation.x = t * 0.8));
    info.extraFootprint = [...(info.extraFootprint ?? []), { x0: b.lx1, x1: b.lx1 + 3.3, z0: b.cz - 7, z1: b.cz + 7 }];
    info.reach = Math.max(info.reach ?? 0, 3);
  },
};
