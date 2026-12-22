import { buildingTypeOf } from './interiors.js';
import { homeOf } from './locations.js';
import { getRelationship, isFamily } from './relationships.js';
import { stageOf } from './lifeStages.js';
import { suitability, isBroken, setBroken } from './objectState.js';

export { isBroken, setBroken, suitability };

/**
 * Interacting with world objects, Sims-style: click the stove, the TV or the
 * park lawn and pick what to do with it. An "object" is a furniture piece at
 * a place: { locationId, furnitureId }. These helpers answer "what can I do
 * with this?" and "may I?", and the action engine pins the activity to it.
 * The same actions are what the AI does on its own: objects simply list the
 * actions that suit them, so nothing here is player-only.
 */

/** { location, type, piece } for an object reference, or null. */
export function resolveObject(world, ref) {
  if (!ref) return null;
  const location = world.locations.get(ref.locationId);
  const type = buildingTypeOf(world, location);
  const piece = type?.furnitureById[ref.furnitureId];
  return piece ? { location, type, piece } : null;
}

/** All pieces at a place, with their broken state. */
export function objectsAt(world, locationId) {
  const location = world.locations.get(locationId);
  const type = buildingTypeOf(world, location);
  if (!type) return [];
  return type.rooms.flatMap((room) =>
    room.furniture.map((piece) => ({ locationId, furnitureId: piece.id, piece, room, broken: isBroken(world, locationId, piece.id) })),
  );
}

/** Broken pieces at a place (optionally only some kinds). */
export function brokenObjectsAt(world, locationId, kinds = null) {
  return objectsAt(world, locationId).filter((o) => o.broken && (!kinds || kinds.includes(o.piece.kind)));
}

/**
 * May `actor` use things at this place? Public places: yes. Their own home:
 * yes. Someone else's home: only family or good friends of a resident.
 */
export function mayUseObjectsAt(world, actor, locationId) {
  const location = world.locations.get(locationId);
  if (!location) return 'nowhere';
  if (location.type !== 'home') return true;
  if (homeOf(world, actor) === locationId) return true;
  const household = [...world.households.values()].find((h) => h.homeId === locationId);
  const residents = (household?.memberIds ?? []).map((id) => world.getCharacter(id)).filter((c) => c?.alive);
  const welcome = residents.some((r) => isFamily(actor, r) || getRelationship(actor, r.id).friendship >= 30 || actor.partnerId === r.id);
  return welcome || `you'd need an invitation to ${location.name}`;
}

/**
 * Can this action be done with this particular object (ignoring time,
 * money and the actor's state, which canPerform checks)?
 * @returns {true|string}
 */
export function objectFits(world, actor, action, ref) {
  const found = resolveObject(world, ref);
  if (!found) return 'that object is gone';
  const { location, piece } = found;
  if (action.repairs) {
    if (!action.objects?.includes(piece.kind) && !piece.def.breakable) return `can't repair ${piece.def.label}`;
    if (!isBroken(world, location.id, piece.id)) return `${piece.def.label} isn't broken`;
  } else {
    if (suitability(piece, action) < 3) return `not something to do at ${piece.def.label}`;
    if (isBroken(world, location.id, piece.id)) return `${piece.def.label} is broken`;
  }
  if (piece.def.stages && actor && !piece.def.stages.includes(stageOf(world, actor))) return `${piece.def.label} isn't for you`;
  // Place-bound actions stay at their kind of place: no café meals at home.
  if (typeof action.where === 'function') return 'not something to do here';
  switch (action.where) {
    case 'work':
    case 'school':
      return 'only at your workplace';
    case 'home':
      if (location.type !== 'home') return 'only at home';
      break;
    case 'here':
    case 'target':
      break;
    default:
      if (!location.tags?.includes(action.where)) return `not at ${location.name}`;
  }
  return actor ? mayUseObjectsAt(world, actor, location.id) : true;
}

/** Actions offered by an object, for its menu (most specific first). */
export function objectActions(world, actor, ref) {
  const found = resolveObject(world, ref);
  if (!found) return [];
  const stage = actor ? stageOf(world, actor) : null;
  if (stage && found.piece.def.stages && !found.piece.def.stages.includes(stage)) return [];
  const broken = isBroken(world, ref.locationId, ref.furnitureId);
  const out = [];
  for (const action of world.era.actions) {
    if (action.selectable === false || action.category === 'work' && (action.where === 'work' || action.where === 'school')) continue;
    if (stage && !action.stages.includes(stage)) continue;
    if (action.repairs) {
      if (broken && (action.objects?.includes(found.piece.kind) || found.piece.def.breakable)) out.push({ action, score: 10 });
      continue;
    }
    // Talking to people happens by clicking them; objects only offer the
    // social things that need them (a board game needs a table).
    if (action.target && !action.objects) continue;
    const fit = suitability(found.piece, action);
    if (fit < 3) continue;
    const where = objectFits(world, null, action, ref);
    if (where !== true && !where.endsWith('is broken')) continue;
    out.push({ action, score: fit });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.action);
}

/** A working piece of one of these kinds at the place, if any. */
export function workingObject(world, locationId, kinds) {
  return objectsAt(world, locationId).find((o) => kinds.includes(o.piece.kind) && !o.broken) ?? null;
}

/**
 * Wear and tear: breakable things sometimes break after use (homes only;
 * businesses fix their own). Returns the piece if it just broke.
 */
export function maybeBreak(world, actor, locationId, furnitureId) {
  const found = resolveObject(world, { locationId, furnitureId });
  if (!found?.piece.def.breakable || found.location.type !== 'home') return null;
  if (isBroken(world, locationId, furnitureId)) return null;
  const chance = found.piece.def.breakChance ?? 0.015;
  if (!world.rng.chance(chance)) return null;
  setBroken(world, locationId, furnitureId, true);
  return found.piece;
}
