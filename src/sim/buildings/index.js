import { FURNITURE } from './furniture.js';
import { BUILDING_TYPES } from './types.js';

export { FURNITURE, BUILDING_TYPES };
export { wallLayout, moveInside, sleepCapacity, furnitureObstacles } from './walls.js';

/**
 * Prepare a building catalog: give every furniture piece a stable id and its
 * kind definition, check rooms and pieces fit, and precompute seat geometry.
 * Eras call this through defineEra with the shared catalog plus their own.
 */
export function buildCatalog(extraTypes = {}, extraFurniture = {}) {
  const furniture = { ...FURNITURE, ...extraFurniture };
  const types = {};
  const problems = [];
  for (const [id, spec] of Object.entries({ ...BUILDING_TYPES, ...extraTypes })) {
    const type = prepareType(id, spec, furniture, problems);
    types[id] = type;
  }
  if (problems.length) throw new Error(`Invalid building catalog:\n  - ${problems.join('\n  - ')}`);
  return { types, furniture };
}

function prepareType(id, spec, furniture, problems) {
  const rooms = spec.rooms.map((room) => ({ ...room, furniture: [] }));
  const entries = rooms.filter((r) => r.entry);
  if (entries.length !== 1) problems.push(`building "${id}" needs exactly one entry room`);
  const width = Math.max(...rooms.map((r) => r.x + r.w));
  const depth = Math.max(...rooms.map((r) => r.z + r.d));

  spec.rooms.forEach((roomSpec, ri) => {
    const room = rooms[ri];
    for (const other of rooms.slice(0, ri)) {
      if (room.x < other.x + other.w && other.x < room.x + room.w && room.z < other.z + other.d && other.z < room.z + room.d) {
        problems.push(`building "${id}": rooms "${room.id}" and "${other.id}" overlap`);
      }
    }
    (roomSpec.furniture ?? []).forEach((item, i) => {
      const def = furniture[item.kind];
      if (!def) {
        problems.push(`building "${id}" room "${room.id}" has unknown furniture "${item.kind}"`);
        return;
      }
      const piece = { id: `${room.id}-${item.kind}-${i}`, roomId: room.id, rot: 0, ...item, def };
      piece.seats = seatLayout(piece, room);
      room.furniture.push(piece);
    });
  });
  const entry = entries[0] ?? rooms[0];
  return {
    id,
    label: spec.label,
    category: spec.category,
    model: spec.model ?? id,
    indoor: spec.indoor !== false,
    exterior: spec.exterior ?? null,
    width,
    depth,
    rooms,
    roomsById: Object.fromEntries(rooms.map((r) => [r.id, r])),
    entry,
    door: { x: entry.x + (entry.door ?? entry.w / 2), z: entry.z + entry.d },
    furnitureById: Object.fromEntries(rooms.flatMap((r) => r.furniture.map((p) => [p.id, p]))),
  };
}

/**
 * Seat positions for one piece, in building coordinates.
 * Staff seats come first (indices 0..staff-1), then ordinary seats.
 * `heading` follows three.js rotation.y: 0 faces +z (the building front).
 */
function seatLayout(piece, room) {
  const { def } = piece;
  const [w, d] = def.size;
  const local = [];
  const across = (n, z, y, heading, pose, staff, span = w) => {
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -span / 2 + (span * (i + 0.5)) / n;
      local.push({ x, z, y, heading, pose, staff });
    }
  };
  const staffPose = def.staffPose ?? 'work';
  const pose = def.pose ?? 'stand';
  const sitY = (p, y = def.seatY ?? 0.45) => (p === 'sit' ? y : 0);
  if (def.staff) {
    if (def.layout === 'spread') spread(local, def.staff, w, d, staffPose, true);
    else across(def.staff, -d / 2 - 0.45, sitY(staffPose), 0, staffPose, true);
  }
  const n = def.seats ?? 0;
  switch (def.layout) {
    case 'front':
      across(n, d / 2 + 0.45, sitY(pose), Math.PI, pose, false);
      break;
    case 'on':
      across(n, 0, pose === 'lie' || pose === 'bathe' ? def.height : 0, 0, pose, false);
      break;
    case 'row':
      across(n, 0, def.seatY ?? def.height, 0, pose, false, w * 0.9);
      break;
    case 'around': {
      // Long sides first, then the ends.
      const perSide = Math.max(1, Math.ceil(Math.min(n, Math.max(2, n - 2)) / 2));
      const front = Math.min(perSide, n);
      const back = Math.min(perSide, n - front);
      across(front, d / 2 + 0.4, sitY(pose), Math.PI, pose, false, w * 0.9);
      across(back, -d / 2 - 0.4, sitY(pose), 0, pose, false, w * 0.9);
      const ends = n - front - back;
      if (ends > 0) local.push({ x: -w / 2 - 0.4, z: 0, y: sitY(pose), heading: Math.PI / 2, pose, staff: false });
      if (ends > 1) local.push({ x: w / 2 + 0.4, z: 0, y: sitY(pose), heading: -Math.PI / 2, pose, staff: false });
      break;
    }
    case 'spread':
      spread(local, n, w, d, pose, false);
      break;
    default:
      break;
  }
  // Rotate by the piece's quarter turns and move into building space.
  const angle = (piece.rot % 4) * (Math.PI / 2);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = room.x + piece.x;
  const cz = room.z + piece.z;
  // Keep seats inside the room (a chest against the front wall is used from the side).
  const m = 0.3;
  const clamp = (v, lo, hi) => Math.max(lo + m, Math.min(hi - m, v));
  return local.map((s) => ({
    ...s,
    x: clamp(cx + s.x * cos + s.z * sin, room.x, room.x + room.w),
    z: clamp(cz - s.x * sin + s.z * cos, room.z, room.z + room.d),
    heading: s.heading + angle,
  }));
}

/** Evenly scatter n spots over a w x d area (deterministic). */
function spread(out, n, w, d, pose, staff) {
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / d)));
  const rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const jitter = ((i * 7919) % 13) / 13 - 0.5;
    out.push({
      x: -w / 2 + (w * (c + 0.5)) / cols + jitter * (w / cols) * 0.3,
      z: -d / 2 + (d * (r + 0.5)) / rows,
      y: pose === 'sit' ? 0.05 : 0,
      heading: ((i * 2.399) % (Math.PI * 2)) - Math.PI,
      pose,
      staff,
    });
  }
}

/** Shared default catalog (eras without extra types reuse this instance). */
export const DEFAULT_CATALOG = buildCatalog();
