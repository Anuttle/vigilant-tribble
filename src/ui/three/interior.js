import * as THREE from 'three';
import { buildFurniture, buildChair, paletteFor } from './furniture.js';
import { floorTexture, TEXTURES } from './textures.js';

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
    const { rooms } = this.type;
    const k = this.kit;
    const wallMat = new THREE.MeshStandardMaterial({ map: TEXTURES.plaster(this.wallColor), roughness: 0.95 });
    const capMat = k.mat(this.palette.medieval ? this.palette.dark : '#f7f5f0');
    const D = this.type.depth;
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
    // Every room edge, split where it touches another room (interior wall
    // with a doorway) or the outside (exterior wall).
    const edges = [];
    for (const r of rooms) {
      edges.push({ room: r, axis: 'x', c: r.z, a: r.x, b: r.x + r.w });
      edges.push({ room: r, axis: 'x', c: r.z + r.d, a: r.x, b: r.x + r.w });
      edges.push({ room: r, axis: 'z', c: r.x, a: r.z, b: r.z + r.d });
      edges.push({ room: r, axis: 'z', c: r.x + r.w, a: r.z, b: r.z + r.d });
    }
    const done = new Set();
    for (const e of edges) {
      // Shared parts with other rooms' collinear edges.
      const shared = [];
      for (const o of edges) {
        if (o.room === e.room || o.axis !== e.axis || Math.abs(o.c - e.c) > 1e-6) continue;
        const a = Math.max(e.a, o.a);
        const b = Math.min(e.b, o.b);
        if (b - a > 0.05) shared.push({ a, b, other: o.room });
      }
      shared.sort((p, q) => p.a - q.a);
      let cursor = e.a;
      const free = [];
      for (const s of shared) {
        if (s.a > cursor) free.push([cursor, s.a]);
        cursor = Math.max(cursor, s.b);
        const key = [e.axis, e.c, s.a, s.b].join('|');
        if (done.has(key)) continue;
        done.add(key);
        // Interior wall with a 1m doorway in the middle.
        const mid = (s.a + s.b) / 2;
        const gap = s.b - s.a > 1.6 ? 0.5 : 0;
        this.wallRun(segment, e.axis, e.c, s.a, mid - gap, WALL_LOW);
        this.wallRun(segment, e.axis, e.c, mid + gap, s.b, WALL_LOW);
      }
      if (cursor < e.b) free.push([cursor, e.b]);
      for (const [a, b] of free) {
        const front = e.axis === 'x' && Math.abs(e.c - D) < 1e-6;
        const back = e.axis === 'x' && Math.abs(e.c) < 1e-6;
        if (front) {
          const door = e.room.entry ? this.type.door.x : null;
          if (door != null && door > a && door < b) {
            this.wallRun(segment, 'x', e.c, a, door - 0.55, WALL_FRONT);
            this.wallRun(segment, 'x', e.c, door + 0.55, b, WALL_FRONT);
            k.box(this.group, 1.1, 0.03, 0.6, this.palette.dark, 0, 0, 0).position.copy(this.at(door, 0.01, D + 0.3));
          } else this.wallRun(segment, 'x', e.c, a, b, WALL_FRONT);
        } else {
          this.wallRun(segment, e.axis, e.c, a, b, WALL_FULL);
          if (back) this.backWindows(a, b);
        }
      }
    }
  }

  wallRun(segment, axis, c, a, b, h) {
    if (b - a < 0.05) return;
    if (axis === 'x') segment(a, c, b, c, h);
    else segment(c, a, c, b, h);
  }

  backWindows(a, b) {
    const k = this.kit;
    const n = Math.max(1, Math.floor((b - a) / 3));
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.5)) / n;
      const pane = k.box(this.group, 1.1, 0.9, 0.05, k.windowMat, 0, 0, 0);
      pane.position.copy(this.at(x, 1.55, T / 2 + 0.03));
      pane.castShadow = false;
    }
  }

  buildFurniture() {
    const k = this.kit;
    for (const room of this.type.rooms) {
      for (const piece of room.furniture) {
        const g = buildFurniture(k, piece, this.palette);
        g.position.copy(this.at(room.x + piece.x, 0, room.z + piece.z));
        g.rotation.y = (piece.rot % 4) * (Math.PI / 2);
        this.group.add(g);
        if (piece.def.chairs) {
          piece.seats.forEach((seat) => {
            if (seat.pose !== 'sit') return;
            const chair = buildChair(k, this.palette, seat.y || 0.45);
            chair.position.copy(this.at(seat.x, 0, seat.z));
            chair.rotation.y = seat.heading;
            this.group.add(chair);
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
    return this.at(this.type.door.x, 0, this.type.depth + (outside ? 1.2 : -0.6));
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
