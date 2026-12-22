import { hashString } from '../core/random.js';
import { stageOf } from './lifeStages.js';
import { jobOf } from './locations.js';
import { suitability, isBroken } from './objectState.js';

/**
 * Inside buildings. Every location is an instance of a building type
 * (sim/buildings): rooms full of furniture with seats. When someone starts
 * performing an action indoors they claim a spot - a room, and usually a
 * free seat on a piece of furniture that suits the action (a bed to sleep,
 * the stove to cook, their own desk at work). Spots are plain data on the
 * activity, so they save, load and replay deterministically, and renderers
 * simply read them.
 */

/** The building type of a location (old saves fall back gracefully). */
export function buildingTypeOf(world, location) {
  if (!location) return null;
  const { types } = world.era.buildings;
  const typeId =
    location.building ??
    (location.type === 'home' ? world.era.homes.building : world.era.locationsById[location.id]?.building);
  return types[typeId] ?? types.generic;
}

/** Is the character inside a roofed building right now (not on the road)? */
export function isIndoors(world, c) {
  if (c.activity?.phase === 'travel') return false;
  if (c.position) return Boolean(c.position.inside);
  if (isOutsideWork(world, c)) return false;
  return Boolean(buildingTypeOf(world, world.locations.get(c.locationId))?.indoor);
}

/** Doing something around the outside of a place (building it, patrolling past). */
function isOutsideWork(world, c) {
  return c.activity?.phase === 'perform' && Boolean(world.era.actionsById[c.activity.actionId]?.outside);
}

/** Living characters inside a location (travellers are on the road). */
export function occupantsOf(world, locationId) {
  return world.livingCharacters().filter((c) => c.locationId === locationId && c.activity?.phase !== 'travel' && !isOutsideWork(world, c));
}

/** Seats already taken at a location: "furnitureId#seat" keys, plus who is on each piece. */
function takenSeats(world, locationId, except) {
  const taken = new Set();
  taken.users = new Map();
  for (const c of occupantsOf(world, locationId)) {
    if (c === except) continue;
    const spot = c.activity?.spot;
    if (spot?.furnitureId == null) continue;
    taken.add(`${spot.furnitureId}#${spot.seat}`);
    if (!taken.users.has(spot.furnitureId)) taken.users.set(spot.furnitureId, []);
    taken.users.get(spot.furnitureId).push(c);
  }
  return taken;
}

/** Shared beds: partners together, nobody squeezes in with someone else's. */
function bedShareBonus(world, actor, piece, taken) {
  if (piece.def.layout !== 'on' || piece.seats.length < 2) return 0;
  const others = taken.users.get(piece.id) ?? [];
  if (!others.length) return actor.partnerId ? 1 : 0;
  if (others.some((o) => o.id === actor.partnerId)) return 4;
  if (others.some((o) => o.partnerId)) return -8;
  return -1;
}

function freeSeat(piece, taken, { staff }) {
  for (let i = 0; i < piece.seats.length; i++) {
    if (piece.seats[i].staff !== staff) continue;
    if (!taken.has(`${piece.id}#${i}`)) return i;
  }
  return null;
}

/**
 * Choose where `actor` does `action` at their current location.
 * @returns {{roomId: string, furnitureId: string|null, seat: number|null}|null}
 */
export function assignSpot(world, actor, action, target = null, pinnedId = null) {
  const location = world.locations.get(actor.locationId);
  const type = buildingTypeOf(world, location);
  if (!type || !action || (action.outside && type.indoor)) return null;
  const taken = takenSeats(world, location.id, actor);

  // The player picked this very object: use it (or what it's used from, like
  // the sofa in front of a TV), else stand beside it.
  const pinned = pinnedId ? type.furnitureById[pinnedId] : null;
  if (pinned) {
    const seat = freeSeat(pinned, taken, { staff: false });
    if (seat != null) return { roomId: pinned.roomId, furnitureId: pinned.id, seat };
    const room = type.roomsById[pinned.roomId];
    for (const kind of pinned.def.useVia ?? []) {
      for (const piece of room.furniture) {
        if (piece.kind !== kind) continue;
        const s = freeSeat(piece, taken, { staff: false });
        if (s != null) return { roomId: piece.roomId, furnitureId: piece.id, seat: s };
      }
    }
    return { roomId: pinned.roomId, furnitureId: null, seat: null, near: pinned.id };
  }
  const stage = stageOf(world, actor);
  const isWork = action.category === 'work' && action.where === 'work';
  const station = isWork ? jobOf(world, actor)?.station : null;

  // Join the person you're talking to, if there's room beside them.
  const theirs = action.target && target?.locationId === location.id ? target.activity?.spot : null;
  if (theirs?.furnitureId) {
    const piece = type.furnitureById[theirs.furnitureId];
    const seat = piece && !piece.def.stages && freeSeat(piece, taken, { staff: false });
    if (seat != null && piece.def.layout !== 'on') return { roomId: piece.roomId, furnitureId: piece.id, seat };
  }

  let best = null;
  const salt = hashString(`${actor.id}:${action.id}`);
  for (const room of type.rooms) {
    for (const piece of room.furniture) {
      const { def } = piece;
      let score;
      if (isWork) {
        if (!def.staff) continue;
        score = piece.kind === station ? 10 : 2;
      } else {
        if (def.stages && !def.stages.includes(stage)) continue;
        if (isBroken(world, location.id, piece.id)) continue;
        score = suitability(piece, action);
        if (!score) continue;
        if (def.stages) score += 4;
        if (theirs && room.id === theirs.roomId) score += 2;
        score += bedShareBonus(world, actor, piece, taken);
        if (score <= 0) continue;
      }
      const seat = freeSeat(piece, taken, { staff: isWork });
      if (seat == null) continue;
      // Deterministic variety between equally good choices.
      const tiebreak = ((hashString(piece.id) ^ salt) >>> 0) % 1000 / 10000;
      if (!best || score + tiebreak > best.score) best = { score: score + tiebreak, piece, seat };
    }
  }
  if (best) return { roomId: best.piece.roomId, furnitureId: best.piece.id, seat: best.seat };

  // Nowhere to sit: stand in the most fitting room.
  const roomId = theirs?.roomId ?? roomForAction(type, action, station) ?? type.entry.id;
  return { roomId, furnitureId: null, seat: null };
}

function roomForAction(type, action, station) {
  for (const room of type.rooms) {
    if (room.furniture.some((p) => (station && p.kind === station) || suitability(p, action) >= 3)) return room.id;
  }
  return null;
}

/** "in the kitchen, at the stove" style description of where someone is. */
export function describeSpot(world, c) {
  const location = world.locations.get(c.locationId);
  const type = buildingTypeOf(world, location);
  const spot = c.activity?.phase === 'perform' ? c.activity.spot : null;
  const room = spot ? type?.roomsById[spot.roomId] : null;
  const piece = spot?.furnitureId ? type?.furnitureById[spot.furnitureId] : null;
  const parts = [];
  if (room && type.rooms.length > 1) parts.push(room.label);
  if (piece) parts.push(piece.def.label);
  return parts.join(', ');
}

/** One-line "where" for the inspector. */
export function whereLabel(world, c) {
  const activity = c.activity;
  if (c.position) {
    const loc = world.locations.get(c.locationId);
    if (!c.position.inside) return `Out walking, near ${loc?.name ?? 'town'}`;
    const type = buildingTypeOf(world, loc);
    const room = type?.rooms.find((r) => c.position.x >= r.x && c.position.x <= r.x + r.w && c.position.z >= r.z && c.position.z <= r.z + r.d);
    return `Inside ${loc?.name ?? '?'}${room && type.rooms.length > 1 ? ` · ${room.label}` : ''}`;
  }
  if (activity?.phase === 'travel') {
    const from = world.locations.get(activity.from)?.name ?? '?';
    const to = world.locations.get(activity.destination)?.name ?? '?';
    return `On the way from ${from} to ${to}`;
  }
  const location = world.locations.get(c.locationId);
  const type = buildingTypeOf(world, location);
  const detail = describeSpot(world, c);
  if (type?.indoor && !isIndoors(world, c)) return `Outside ${location?.name ?? '?'}`;
  const prefix = type?.indoor ? 'Inside' : 'At';
  return `${prefix} ${location?.name ?? '?'}${detail ? ` · ${detail}` : ''}`;
}
