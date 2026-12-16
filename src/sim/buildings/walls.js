/**
 * Wall layout of a building type, worked out once from its rooms: where the
 * walls run, where the doorways between rooms are, and which walls face the
 * outside (and in which direction). Renderers draw from it (the cut-away
 * interior, the exterior windows) and movement collides with it, so a wall
 * is in the same place for everyone.
 *
 * Coordinates are building metres (see types.js). A wall is a straight run
 * along x (`axis: 'x'`, at z = c, from x = a to b) or along z.
 */

export const DOORWAY = 1.0; // gap left between rooms that share a long wall
export const FRONT_DOOR = 1.1;
export const WALL_THICKNESS = 0.14;

/**
 * @returns {{
 *   walls: {axis: 'x'|'z', c: number, a: number, b: number, kind: 'interior'|'exterior', side: 'front'|'back'|'left'|'right'|null, room: object}[],
 *   doorways: {axis: 'x'|'z', c: number, at: number, width: number, front: boolean}[],
 * }}
 */
export function wallLayout(type) {
  const { rooms } = type;
  const edges = [];
  for (const r of rooms) {
    edges.push({ room: r, axis: 'x', c: r.z, a: r.x, b: r.x + r.w, side: 'back' });
    edges.push({ room: r, axis: 'x', c: r.z + r.d, a: r.x, b: r.x + r.w, side: 'front' });
    edges.push({ room: r, axis: 'z', c: r.x, a: r.z, b: r.z + r.d, side: 'left' });
    edges.push({ room: r, axis: 'z', c: r.x + r.w, a: r.z, b: r.z + r.d, side: 'right' });
  }
  const walls = [];
  const doorways = [];
  const done = new Set();
  const push = (e, a, b, kind) => {
    if (b - a > 0.04) walls.push({ axis: e.axis, c: e.c, a, b, kind, side: kind === 'exterior' ? e.side : null, room: e.room });
  };
  for (const e of edges) {
    // The parts of this edge another room shares become interior walls.
    const shared = [];
    for (const o of edges) {
      if (o.room === e.room || o.axis !== e.axis || Math.abs(o.c - e.c) > 1e-6) continue;
      const a = Math.max(e.a, o.a);
      const b = Math.min(e.b, o.b);
      if (b - a > 0.05) shared.push({ a, b });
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
      const mid = (s.a + s.b) / 2;
      if (s.b - s.a > 1.6) {
        push(e, s.a, mid - DOORWAY / 2, 'interior');
        push(e, mid + DOORWAY / 2, s.b, 'interior');
        doorways.push({ axis: e.axis, c: e.c, at: mid, width: DOORWAY, front: false });
      } else push(e, s.a, s.b, 'interior');
    }
    if (cursor < e.b) free.push([cursor, e.b]);
    for (const [a, b] of free) {
      const door = e.room === type.entry && e.side === 'front' ? type.door.x : null;
      if (door != null && door > a && door < b) {
        push(e, a, door - FRONT_DOOR / 2, 'exterior');
        push(e, door + FRONT_DOOR / 2, b, 'exterior');
        doorways.push({ axis: 'x', c: e.c, at: door, width: FRONT_DOOR, front: true });
      } else push(e, a, b, 'exterior');
    }
  }
  return { walls, doorways };
}

/** Is (x, z) inside one of the rooms? */
export function roomAt(type, x, z) {
  return type.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d) ?? null;
}

/** Footprints people cannot walk through: furniture that stands up off the floor. */
export function furnitureObstacles(type) {
  const out = [];
  for (const room of type.rooms) {
    for (const piece of room.furniture) {
      const { def } = piece;
      if (def.layout === 'spread' || (def.height ?? 1) < 0.1) continue;
      const turned = piece.rot % 2 === 1;
      const [w, d] = turned ? [def.size[1], def.size[0]] : def.size;
      out.push({ x0: room.x + piece.x - w / 2, x1: room.x + piece.x + w / 2, z0: room.z + piece.z - d / 2, z1: room.z + piece.z + d / 2 });
    }
  }
  return out;
}

/** Walls and furniture as axis-aligned boxes, cached per building type. */
export function obstaclesOf(type) {
  if (type._obstacles) return type._obstacles;
  const half = WALL_THICKNESS / 2;
  const boxes = wallLayout(type).walls.map((w) =>
    w.axis === 'x' ? { x0: w.a - half, x1: w.b + half, z0: w.c - half, z1: w.c + half } : { x0: w.c - half, x1: w.c + half, z0: w.a - half, z1: w.b + half },
  );
  const result = { walls: boxes, furniture: furnitureObstacles(type) };
  Object.defineProperty(type, '_obstacles', { value: result, enumerable: false });
  return result;
}

/**
 * Move a walker of radius `r` from `from` by (dx, dz) inside a building,
 * sliding along walls and furniture. Furniture the walker already stands in
 * (they just got out of bed) never traps them.
 * @returns {{x: number, z: number, outside: boolean}} outside: walked out of the front door
 */
export function moveInside(type, from, dx, dz, r = 0.25) {
  const { walls, furniture } = obstaclesOf(type);
  const hits = (x, z, box) => x + r > box.x0 && x - r < box.x1 && z + r > box.z0 && z - r < box.z1;
  const startInside = furniture.filter((b) => hits(from.x, from.z, b));
  const blocked = (x, z) => walls.some((b) => hits(x, z, b)) || furniture.some((b) => !startInside.includes(b) && hits(x, z, b));
  let { x, z } = from;
  if (!blocked(x + dx, z)) x += dx;
  if (!blocked(x, z + dz)) z += dz;
  // Never wander off into the void: stay inside a room unless leaving by the door.
  const outside = !roomAt(type, x, z);
  if (outside) {
    const nearDoor = Math.abs(x - type.door.x) < FRONT_DOOR / 2 && z > type.door.z - 0.2;
    if (!nearDoor) return { x: from.x, z: from.z, outside: false };
  }
  return { x, z, outside };
}

/** How many people can sleep in a building type (cribs count for babies). */
export function sleepCapacity(type) {
  let beds = 0;
  for (const room of type.rooms) {
    for (const piece of room.furniture) {
      if (piece.def.uses.includes('sleep') && !piece.def.fallback?.includes('sleep')) beds += piece.seats.length;
    }
  }
  return beds;
}
