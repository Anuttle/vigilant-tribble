import { traitCompatibility } from './traits.js';

/**
 * Relationships are stored per character as { [otherId]: { friendship, romance } },
 * each -100..100. They are kept symmetric by `adjustRelationship`.
 */
const EMPTY = Object.freeze({ friendship: 0, romance: 0 });

export function getRelationship(a, bId) {
  return a.relationships[bId] ?? EMPTY;
}

export function knows(a, bId) {
  return bId in a.relationships;
}

function ensure(a, bId) {
  return (a.relationships[bId] ??= { friendship: 0, romance: 0 });
}

const clamp = (v) => Math.max(-100, Math.min(100, v));

export function adjustRelationship(a, b, { friendship = 0, romance = 0 }, mutual = true) {
  const ab = ensure(a, b.id);
  ab.friendship = clamp(ab.friendship + friendship);
  ab.romance = clamp(ab.romance + romance);
  if (mutual) {
    const ba = ensure(b, a.id);
    ba.friendship = clamp(ba.friendship + friendship);
    ba.romance = clamp(ba.romance + romance);
  }
}

export function setRelationship(a, b, values) {
  Object.assign(ensure(a, b.id), values);
  Object.assign(ensure(b, a.id), values);
}

export function isFamily(a, b) {
  if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
  return a.parentIds.some((p) => b.parentIds.includes(p)); // siblings
}

export function compatibility(a, b) {
  return traitCompatibility(a, b);
}

export function relationshipLabel(a, b) {
  if (a.partnerId === b.id) return a.married ? 'Spouse' : 'Partner';
  if (a.parentIds.includes(b.id)) return 'Parent';
  if (b.parentIds.includes(a.id)) return 'Child';
  if (isFamily(a, b)) return 'Sibling';
  const { friendship } = getRelationship(a, b.id);
  if (friendship >= 70) return 'Best friend';
  if (friendship >= 30) return 'Friend';
  if (friendship <= -60) return 'Enemy';
  if (friendship <= -20) return 'Disliked';
  return 'Acquaintance';
}

/** Living relatives in rough order of closeness (used for "continue as heir"). */
export function closeFamily(world, c) {
  const ids = [c.partnerId, ...c.childIds, ...c.parentIds];
  for (const other of world.livingCharacters()) {
    if (other.id !== c.id && isFamily(c, other)) ids.push(other.id);
  }
  return [...new Set(ids)]
    .map((id) => world.getCharacter(id))
    .filter((x) => x && x.alive && x.id !== c.id);
}
