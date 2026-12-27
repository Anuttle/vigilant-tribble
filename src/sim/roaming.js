import { cancelActivity } from './actions/engine.js';
import { distance } from './locations.js';
import { buildingTypeOf } from './interiors.js';
import { moveInside } from './buildings/walls.js';

/**
 * Walking a character around by hand (WASD). A roaming character has a
 * free `position` instead of standing at a place:
 *
 *   { x, y }                town map coordinates (same units as locations)
 *   { inside, x, z }        building metres inside location `inside`
 *
 * Their `locationId` follows along (the nearest place in town, or the
 * building they are in), so every action works from wherever they walked
 * to: "here" means the nearest place and travel starts from there. Choosing
 * an action ends roaming; the engine takes over again. Only characters the
 * player controls can roam, and the AI never moves them while they do.
 *
 * Positions are plain data, so they save and load like everything else.
 * Renderers decide how fast a step is and where buildings stand in town;
 * this module owns the rules: who may walk, what "here" becomes, and
 * walls/furniture inside buildings.
 */

export function isRoaming(c) {
  return Boolean(c?.position);
}

/** Start walking from `position`. Stops whatever they were doing. */
export function startRoaming(world, characterId, position) {
  const c = world.getCharacter(characterId);
  if (!c?.alive || c.controller !== 'player') return false;
  if (c.activity) cancelActivity(world, c);
  c.queue = [];
  setPosition(world, c, position);
  world.bus.emit('roaming', { characterId, roaming: true });
  return true;
}

/** Stand still where they are and hand back to the normal rules. */
export function stopRoaming(world, c) {
  if (!c?.position) return null;
  const last = c.position;
  c.position = null;
  world.bus.emit('roaming', { characterId: c.id, roaming: false });
  return last;
}

/**
 * Move a roaming character to a new town position (the renderer has already
 * checked buildings and edges), or inside a building by (dx, dz) metres with
 * walls and furniture in the way.
 * @returns {{ok: boolean, outside?: boolean}} outside: walked out the front door
 */
export function roamTo(world, characterId, position) {
  const c = world.getCharacter(characterId);
  if (!c?.position || c.controller !== 'player') return { ok: false };
  setPosition(world, c, position);
  return { ok: true };
}

export function stepInside(world, characterId, dx, dz) {
  const c = world.getCharacter(characterId);
  if (!c?.position?.inside) return { ok: false };
  const type = buildingTypeOf(world, world.locations.get(c.position.inside));
  const next = moveInside(type, c.position, dx, dz);
  c.position = { inside: c.position.inside, x: next.x, z: next.z };
  return { ok: true, outside: next.outside };
}

/** Walk in through a building's front door. */
export function enterBuilding(world, characterId, locationId) {
  const c = world.getCharacter(characterId);
  const loc = world.locations.get(locationId);
  const type = buildingTypeOf(world, loc);
  if (!c?.position || !type?.indoor) return false;
  setPosition(world, c, { inside: locationId, x: type.door.x, z: type.door.z - 0.6 });
  world.record(`${c.firstName} went into ${loc.name}.`, { characters: [c.id], kind: 'move' });
  return true;
}

/** The place nearest a town position. */
export function nearestPlace(world, x, y) {
  let best = null;
  for (const loc of world.locations.values()) {
    const d = distance(loc, { x, y });
    if (!best || d < best.d) best = { d, loc };
  }
  return best?.loc ?? null;
}

function setPosition(world, c, position) {
  if (position.inside) {
    c.position = { inside: position.inside, x: position.x, z: position.z };
    c.locationId = position.inside;
  } else {
    const { x: [x0, x1], y: [y0, y1] } = world.era.bounds ?? BOUNDS;
    c.position = { x: Math.max(x0, Math.min(x1, position.x)), y: Math.max(y0, Math.min(y1, position.y)) };
    c.locationId = nearestPlace(world, c.position.x, c.position.y)?.id ?? c.locationId;
  }
}

const BOUNDS = { x: [-20, 120], y: [-20, 120] };
