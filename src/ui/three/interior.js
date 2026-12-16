import * as THREE from 'three';
import { buildFurniture, buildChair, paletteFor } from './furniture.js';
import { floorTexture, TEXTURES } from './textures.js';
import { wallLayout } from '../../sim/buildings/walls.js';

const FLOORS = {
  wood: '#b48a5e', tile: '#d9d6cf', carpet: '#7d8fa3', stone: '#9b978f', earth: '#8a7354',
  rubber: '#3b3f45', grass: '#6aa352',
};
const WALL_FULL = 2.7;
const WALL_LOW = 1.05;
const WALL_FRONT = 0.3;
const T = 0.14; // wall thickness

/**
 * A cut-away model of one building type's interior: floors, walls (low at
 * the front and between rooms so you can see in, full height at the back
 * and sides), doors, windows, furniture and lighting. It knows nothing about
 * people; `seatPoint`/`roomPoint` turn simulation spots into positions.
 */
export class InteriorModel {
  constructor(kit, type, style, { walls, accent } = {}) {
    this.type = type;
    this.kit = kit;
    this.palette = paletteFor(style);
    this.group = new THREE.Group();
    this.offset = new THREE.Vector3(-type.width / 2, 0, -type.depth / 2);
    this.wallColor = walls ?? (style.tunic ? '#d8c39a' : '#ece6da');
    this.accent = accent;
    this.buildFloors();
    this.buildWalls();
    this.buildFurniture();
    this.buildDecor();
  }

  /** Building coordinates (metres from the back-left corner) → scene. */
  at(x, y, z) {
    return new THREE.Vector3(x, y, z).add(this.offset);
  }

  buildFloors() {
    const k = this.kit;
    // A ground apron so the cut-away floats on something.
    k.box(this.group, this.type.width + 3, 0.05, this.type.depth + 3, this.palette.medieval ? '#6f7f45' : '#5d6a55', 0, -0.06, 0);
    for (const room of this.type.rooms) {
      const color = FLOORS[room.floor] ?? FLOORS.wood;
      const material = new THREE.MeshStandardMaterial({ map: floorTexture(room.floor, color, room.w, room.d, room.floor === 'tile' ? 1.2 : 2.2), roughness: room.floor === 'tile' ? 0.45 : 0.85 });
      const floor = k.box(this.group, room.w, 0.05, room.d, material, 0, -0.04, 0);
      floor.position.copy(this.at(room.x + room.w / 2, 0.025 - 0.04, room.z + room.d / 2));
      floor.castShadow = false;
    }
  }

  buildWalls() {
    const k = this.kit;
    const wallMat = new THREE.MeshStandardMaterial({ map: TEXTURES.plaster(this.wallColor), roughness: 0.95 });
    const capMat = k.mat(this.palette.medieval ? this.palette.dark : '#f7f5f0');
    const segment = (x1, z1, x2, z2, h, mat = wallMat) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.05) return;
      const horizontal = Math.abs(z2 - z1) < 1e-6;
      const mesh = k.box(this.group, horizontal ? len + T : T, h, horizontal ? T : len + T, mat, 0, 0, 0);
      mesh.position.copy(this.at((x1 + x2) / 2, h / 2, (z1 + z2) / 2));
      if (h > WALL_LOW) mesh.castShadow = false;
      // A crisp cap on top reads as "cut here", plus a skirting board.
      const cap = k.box(this.group, horizontal ? len + T + 0.02 : T + 0.04, 0.05, horizontal ? T + 0.04 : len + T + 0.02, capMat, 0, 0, 0);
      cap.position.copy(this.at((x1 + x2) / 2, h + 0.02, (z1 + z2) / 2));
      cap.castShadow = false;
      if (h > 0.4) {
        const skirt = k.box(this.group, horizontal ? len + T : T + 0.04, 0.1, horizontal ? T + 0.04 : len + T, capMat, 0, 0, 0);
        skirt.position.copy(this.at((x1 + x2) / 2, 0.05, (z1 + z2) / 2));
        skirt.castShadow = false;
      }
    };
    // The shared wall layout (sim/buildings/walls.js): the same walls people
    // bump into when you walk them around. Front walls are cut low so you
    // can see in; interior walls are half height; the rest are full.
    const { walls, doorways } = wallLayout(this.type);
    for (const w of walls) {
      const h = w.kind === 'interior' ? WALL_LOW : w.side === 'front' ? WALL_FRONT : WALL_FULL;
      this.wallRun(segment, w.axis, w.c, w.a, w.b, h);
      if (w.kind === 'exterior' && w.side === 'back') this.backWindows(w.a, w.b, w.c);
    }
    for (const d of doorways) {
      if (!d.front) continue;
      k.box(this.group, 1.1, 0.03, 0.6, this.palette.dark, 0, 0, 0).position.copy(this.at(d.at, 0.01, d.c + 0.3));
    }
  }

  wallRun(segment, axis, c, a, b, h) {
    if (b - a < 0.05) return;
    if (axis === 'x') segment(a, c, b, c, h);
    else segment(c, a, c, b, h);
  }

  backWindows(a, b, c = 0) {
    const k = this.kit;
    const n = Math.max(1, Math.floor((b - a) / 3));
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.5)) / n;
      const pane = k.box(this.group, 1.1, 0.9, 0.05, k.windowMat, 0, 0, 0);
      pane.position.copy(this.at(x, 1.55, c + T / 2 + 0.03));
      pane.castShadow = false;
    }
  }

  buildFurniture() {
    const k = this.kit;
    /** Furniture groups the pointer can pick (userData.furnitureId). */
    this.pickables = [];
    for (const room of this.type.rooms) {
      for (const piece of room.furniture) {
        const g = buildFurniture(k, piece, this.palette);
        g.position.copy(this.at(room.x + piece.x, 0, room.z + piece.z));
        g.rotation.y = (piece.rot % 4) * (Math.PI / 2);
        g.userData.furnitureId = piece.id;
        this.group.add(g);
        this.pickables.push(g);
        if (piece.def.chairs) {
          piece.seats.forEach((seat) => {
            if (seat.pose !== 'sit') return;
            const chair = buildChair(k, this.palette, seat.y || 0.45);
            chair.position.copy(this.at(seat.x, 0, seat.z));
            chair.rotation.y = seat.heading;
            chair.userData.furnitureId = piece.id;
            this.group.add(chair);
            this.pickables.push(chair);
          });
        }
      }
    }
  }

  /** Rugs, plants and hanging lamps: no gameplay, just a lived-in look. */
  buildDecor() {
    const k = this.kit;
    const p = this.palette;
    const rugColors = p.medieval ? ['#7d3b2c', '#5a6b3a', '#8a6a3a'] : ['#b5533c', '#3f6e8c', '#6b5a8a', '#c9a24a'];
    this.lampBulbs = [];
    this.type.rooms.forEach((room, i) => {
      const pieces = room.furniture;
      const free = (x, z, r) => pieces.every((pc) => Math.abs(pc.x - x) > pc.def.size[0] / 2 + r || Math.abs(pc.z - z) > pc.def.size[1] / 2 + r);
      // Rug under the middle of homely rooms.
      if (['wood', 'stone', 'earth'].includes(room.floor) && room.w * room.d > 10 && room.w * room.d < 80) {
        const rug = k.box(this.group, room.w * 0.45, 0.012, room.d * 0.4, rugColors[i % rugColors.length], 0, 0, 0, { roughness: 1 });
        rug.position.copy(this.at(room.x + room.w / 2, 0.012, room.z + room.d * 0.55));
        rug.castShadow = false;
        const border = k.box(this.group, room.w * 0.45 + 0.12, 0.008, room.d * 0.4 + 0.12, p.white, 0, 0, 0, { roughness: 1 });
        border.position.copy(this.at(room.x + room.w / 2, 0.006, room.z + room.d * 0.55));
        border.castShadow = false;
      }
      // A potted plant in a free corner.
      for (const [cx, cz] of [[0.45, 0.45], [room.w - 0.45, 0.45], [0.45, room.d - 0.5], [room.w - 0.45, room.d - 0.5]]) {
        if (!free(cx, cz, 0.55) || room.floor === 'grass') continue;
        const plant = new THREE.Group();
        k.cylinder(plant, 0.2, 0.15, 0.35, p.medieval ? '#8a5a3a' : '#d9d2c4', 0, 0, 0, 8);
        k.sphere(plant, 0.3, '#4f8a3f', 0, 0.62, 0);
        k.sphere(plant, 0.22, '#5aa04a', 0.12, 0.85, 0.05);
        plant.position.copy(this.at(room.x + cx, 0, room.z + cz));
        this.group.add(plant);
        break;
      }
      // Hanging lamp(s) over the room.
      const n = room.w * room.d > 50 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const x = room.x + (room.w * (j + 0.5)) / n;
        const z = room.z + room.d / 2;
        const lamp = new THREE.Group();
        if (p.medieval) {
          k.box(lamp, 0.9, 0.06, 0.06, p.dark, 0, 0.1, 0);
          for (const dx of [-0.35, 0, 0.35]) k.cylinder(lamp, 0.03, 0.03, 0.12, k.glowing('#ffcf7a', 0.6, 0.9), dx, 0.16, 0, 6);
          k.box(lamp, 0.02, 0.5, 0.02, p.dark, 0, 0.16, 0);
        } else {
          k.box(lamp, 0.015, 0.5, 0.015, '#333', 0, 0.2, 0);
          k.cone(lamp, 0.25, 0.22, '#2f3338', 0, 0, 0, 12).rotation.x = Math.PI;
          k.sphere(lamp, 0.08, k.glowing('#fff2c8', 0.5, 0.7), 0, -0.04, 0);
        }
        lamp.traverse((o) => {
          o.castShadow = false;
          o.userData.noAO = true;
        });
        lamp.position.copy(this.at(x, 2.55, z));
        this.group.add(lamp);
      }
    });
  }

  /** Scene position + facing for a furniture seat. */
  seatPoint(furnitureId, seat) {
    const piece = this.type.furnitureById[furnitureId];
    const s = piece?.seats[seat];
    if (!s) return null;
    return { pos: this.at(s.x, s.y, s.z), heading: s.heading, pose: s.pose };
  }

  /** The furniture piece under a ray, if any. */
  pickFurniture(ray) {
    const hit = ray.intersectObjects(this.pickables, true)[0];
    let o = hit?.object;
    while (o && !o.userData.furnitureId) o = o.parent;
    return o?.userData.furnitureId ?? null;
  }

  /** Centre of a piece in scene space, at its top. */
  piecePoint(furnitureId) {
    const piece = this.type.furnitureById[furnitureId];
    if (!piece) return null;
    const room = this.type.roomsById[piece.roomId];
    return this.at(room.x + piece.x, piece.def.height, room.z + piece.z);
  }

  /** Standing beside a piece (in front of it), facing it. */
  nearPoint(furnitureId) {
    const piece = this.type.furnitureById[furnitureId];
    if (!piece) return null;
    const room = this.type.roomsById[piece.roomId];
    const angle = (piece.rot % 4) * (Math.PI / 2);
    const reach = piece.def.size[1] / 2 + 0.5;
    const clamp = (v, lo, hi) => Math.max(lo + 0.3, Math.min(hi - 0.3, v));
    const x = clamp(room.x + piece.x + Math.sin(angle) * reach, room.x, room.x + room.w);
    const z = clamp(room.z + piece.z + Math.cos(angle) * reach, room.z, room.z + room.d);
    return { pos: this.at(x, 0, z), heading: angle + Math.PI };
  }

  /** A stable standing spot inside a room for a given key (character id). */
  roomPoint(roomId, key) {
    const room = this.type.roomsById[roomId] ?? this.type.entry;
    const h = hashKey(key);
    const fx = ((h % 1000) / 1000) * 0.7 + 0.15;
    const fz = (((h >>> 10) % 1000) / 1000) * 0.6 + 0.3;
    return this.at(room.x + room.w * fx, 0, room.z + room.d * fz);
  }

  /** Just inside the front door. */
  doorPoint(outside = false) {
    return this.at(this.type.door.x, 0, this.type.door.z + (outside ? 1.2 : -0.6));
  }

  /** Building metres → scene position (for people walked around by hand). */
  planPoint(x, z) {
    return this.at(x, 0, z);
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
  }
}

function hashKey(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
