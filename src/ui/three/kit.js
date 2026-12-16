import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Visual styles per era "look". An era picks one with `theme.style`; new
 * eras can reuse an existing style or add one here.
 */
export const STYLES = {
  modern: {
    walls: ['#e8e4da', '#d9cbb5', '#c7d3dc', '#e6d1c3', '#b9c6b0', '#f0e6c8', '#d6dde4'],
    roofs: ['#4a4f57', '#6b3f2e', '#3d5a73', '#5d5d5d', '#7a4a3a'],
    trim: '#f4f4f4',
    door: '#5b3a29',
    window: '#ffd98a',
    glass: '#7fb2d6',
    path: '#5c6066',
    pathWidth: 1.8,
    skin: ['#f1c9a5', '#e0ac85', '#c68863', '#9a6646', '#6f4630', '#f6d7bd'],
    hair: ['#2b1d14', '#4a3020', '#8a5a2b', '#d8b26a', '#1a1a1a', '#a0462a'],
    pants: ['#2f3e5c', '#3b3b3b', '#5a4a3a', '#244a6b', '#6b6b6b'],
    tunic: false,
  },
  medieval: {
    walls: ['#e3d3ad', '#d8c39a', '#cdb88f', '#e8dcc0'],
    roofs: ['#b59a5c', '#a3884f', '#c2a868'],
    trim: '#4a3423',
    door: '#4a3423',
    window: '#ffbf5e',
    glass: '#4a3423',
    stone: '#8f8b82',
    timber: '#4a3423',
    path: '#8a6f4a',
    pathWidth: 1.3,
    skin: ['#f1c9a5', '#e8b996', '#d9a07c', '#f6d7bd'],
    hair: ['#3b2a1a', '#6a4426', '#a0682e', '#c9a25b', '#2a1d12'],
    pants: ['#5b4a36', '#4b4b3a', '#6b5a44'],
    tunic: true,
  },
};

export function styleFor(era) {
  return STYLES[era.theme?.style] ?? STYLES.modern;
}

/** Stable small hash so a character or house always looks the same. */
export function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function pickBy(list, key, salt = '') {
  return list[hash(key + salt) % list.length];
}

/**
 * Shared materials and primitive helpers. All builders draw through a Kit so
 * materials are cached and night-time window glow is one switch.
 */
export class Kit {
  constructor(style) {
    this.style = style;
    this.materials = new Map();
    this.glow = [];
    this.windowMat = this.glowing(style.window, 1);
  }

  mat(color, { roughness = 0.85, metalness = 0, transparent = false, opacity = 1 } = {}) {
    const key = `${color}|${roughness}|${metalness}|${opacity}`;
    if (!this.materials.has(key)) {
      this.materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true, transparent, opacity }));
    }
    return this.materials.get(key);
  }

  /** A colour lighter/darker (and optionally more/less saturated) than `hex`. */
  shade(hex, light, saturation = 0) {
    return `#${new THREE.Color(hex).offsetHSL(0, saturation, light).getHexString()}`;
  }

  /** A material that lights up at night. `base` keeps some glow by day (forges, neon). */
  glowing(color, strength = 1, base = 0) {
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: base, roughness: 0.4 });
    this.glow.push({ m, strength, base });
    return m;
  }

  setNight(amount) {
    for (const g of this.glow) g.m.emissiveIntensity = g.base + amount * g.strength * 1.4;
  }

  // ---- primitives (y is the bottom of the shape) -------------------------

  shadow(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  box(parent, w, h, d, color, x = 0, y = 0, z = 0, opts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? this.mat(color, opts) : color);
    m.position.set(x, y + h / 2, z);
    parent.add(this.shadow(m));
    return m;
  }

  cylinder(parent, rTop, rBottom, h, color, x = 0, y = 0, z = 0, segments = 10) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), typeof color === 'string' ? this.mat(color) : color);
    m.position.set(x, y + h / 2, z);
    parent.add(this.shadow(m));
    return m;
  }

  cone(parent, r, h, color, x = 0, y = 0, z = 0, segments = 8) {
    return this.cylinder(parent, 0, r, h, color, x, y, z, segments);
  }

  sphere(parent, r, color, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), typeof color === 'string' ? this.mat(color) : color);
    m.position.set(x, y, z);
    parent.add(this.shadow(m));
    return m;
  }

  /** Triangular-prism roof spanning width w (x) and depth d (z). */
  gable(parent, w, d, h, color, y, x = 0, z = 0) {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, this.mat(color));
    m.position.set(x, y, z);
    parent.add(this.shadow(m));
    return m;
  }

  pyramid(parent, w, h, color, y, x = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(w * 0.71, h, 4), this.mat(color));
    m.rotation.y = Math.PI / 4;
    m.position.set(x, y + h / 2, z);
    parent.add(this.shadow(m));
    return m;
  }

  /** Rows of lit windows on the front (+z) and sides of a w×d block. */
  windows(parent, w, d, { floors = 1, floorHeight = 2.5, y0 = 1, perRow = 3, size = 0.7, sides = true } = {}) {
    for (let f = 0; f < floors; f++) {
      const y = y0 + f * floorHeight;
      for (let i = 0; i < perRow; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / perRow;
        this.box(parent, size, size, 0.08, this.windowMat, x, y, d / 2 + 0.02);
        if (sides && perRow > 1 && i < Math.max(1, Math.floor(perRow * (d / w)))) {
          const z = -d / 2 + ((i + 0.5) * d) / Math.max(1, Math.floor(perRow * (d / w)));
          this.box(parent, 0.08, size, size, this.windowMat, w / 2 + 0.02, y, z);
          this.box(parent, 0.08, size, size, this.windowMat, -w / 2 - 0.02, y, z);
        }
      }
    }
  }

  door(parent, w, d, color = this.style.door, x = 0, width = 0.9, height = 1.6) {
    this.box(parent, width, height, 0.1, color, x, 0, d / 2 + 0.03);
  }
}

/**
 * Merge a static model's meshes into one mesh per material, so a building
 * made of hundreds of boxes costs a handful of draw calls. Anything marked
 * `userData.dynamic` (turning wheels, swinging signs) is left alone, as are
 * meshes with several materials.
 */
export function bakeStatic(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const buckets = new Map();
  const remove = [];
  const visit = (o) => {
    if (o.userData.dynamic) return;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
      const key = `${o.material.uuid}|${o.castShadow}`;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, noAO: false, parts: [] });
      const bucket = buckets.get(key);
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.clearGroups();
      bucket.parts.push(geo);
      bucket.noAO ||= Boolean(o.userData.noAO);
      remove.push(o);
    }
    for (const child of o.children) visit(child);
  };
  for (const child of group.children) visit(child);
  for (const o of remove) {
    o.geometry.dispose();
    o.parent.remove(o);
  }
  // Drop groups left empty.
  const prune = (o) => {
    for (const child of [...o.children]) {
      prune(child);
      if (child.type === 'Group' && !child.children.length && !child.userData.dynamic) o.remove(child);
    }
  };
  prune(group);
  for (const { material, cast, noAO, parts } of buckets.values()) {
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.userData.noAO = noAO;
    group.add(mesh);
  }
  return group;
}

/** Canvas-text sprite (labels, emoji bubbles). */
/**
 * @param {object} [opts]
 * @param {number} [opts.height]  world units tall, or with `screen`, a
 *   fraction of the view height so the label stays readable at any zoom
 */
export function textSprite(text, { size = 48, color = '#fff', background = 'rgba(10,14,18,0.72)', padding = 14, height = 1, screen = false } = {}) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width + padding * 2);
  const h = Math.ceil(size * 1.35 + padding);
  canvas.width = w;
  canvas.height = h;
  ctx.font = font;
  if (background) {
    ctx.fillStyle = background;
    const r = h / 2;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, r);
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true, sizeAttenuation: !screen }));
  sprite.scale.set((height * w) / h, height, 1);
  return sprite;
}
