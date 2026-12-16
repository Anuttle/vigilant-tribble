/**
 * World objects are the furniture pieces of every place (sim/buildings).
 * Their layout is shared by all copies of a building type; what differs per
 * place is kept here, keyed "locationId/furnitureId": currently whether the
 * piece is broken. Plain data on world.objects, so it saves and loads.
 */
export const objectKey = (locationId, furnitureId) => `${locationId}/${furnitureId}`;

export function isBroken(world, locationId, furnitureId) {
  return Boolean(world.objects?.[objectKey(locationId, furnitureId)]?.broken);
}

export function setBroken(world, locationId, furnitureId, broken) {
  world.objects ??= {};
  const key = objectKey(locationId, furnitureId);
  if (broken) world.objects[key] = { ...world.objects[key], broken: true, since: world.clock.minutes };
  else delete world.objects[key];
  world.bus.emit('objectChanged', { locationId, furnitureId, broken });
}

const GENERIC_TAGS = new Set(['leisure', 'needs', 'solo', 'rest', 'skill']);

/**
 * How well a furniture piece suits an action (0 = not at all). Actions that
 * name object kinds (`objects: ['tv']`) only happen at those; others match
 * the piece's `uses` by action id (best), tag, or category.
 */
export function suitability(piece, action) {
  const { def } = piece;
  if (action.objects) return action.objects.includes(piece.kind) ? 6 : 0;
  let score = 0;
  if (def.uses.includes(action.id)) score = 6;
  else if (action.tags.some((t) => !GENERIC_TAGS.has(t) && def.uses.includes(t))) score = 3;
  else if (def.uses.includes(action.category)) score = 1;
  else if (def.fallback?.includes(action.id) || action.tags.some((t) => def.fallback?.includes(t))) score = 0.5;
  return score;
}
