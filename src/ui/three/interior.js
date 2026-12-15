import * as THREE from 'three';
import { buildFurniture, buildChair, paletteFor } from './furniture.js';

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
      const floor = k.box(this.group, room.w, 0.05, room.d, color, 0, -0.04, 0, { roughness: 0.95 });
      floor.position.copy(this.at(room.x + room.w / 2, 0.025 - 0.04, room.z + room.d / 2));
      floor.castShadow = false;
    }
  }

  buildWalls() {
    const { rooms } = this.type;
    const k = this.kit;
    const wallMat = k.mat(this.wallColor, { roughness: 0.95 });
    const D = this.type.depth;
    const segment = (x1, z1, x2, z2, h, mat = wallMat) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.05) return;
      const horizontal = Math.abs(z2 - z1) < 1e-6;
      const mesh = k.box(this.group, horizontal ? len + T : T, h, horizontal ? T : len + T, mat, 0, 0, 0);
      mesh.position.copy(this.at((x1 + x2) / 2, h / 2, (z1 + z2) / 2));
      if (h > WALL_LOW) mesh.castShadow = false;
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
