/**
 * Places and movement. Locations live on a 0-100 x 0-100 map; travel time
 * depends on distance and the era's transport (cars vs. walking).
 */
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function roundUpToTick(world, minutes) {
  const t = world.tickMinutes;
  return Math.max(t, Math.ceil(minutes / t) * t);
}

export function travelMinutes(world, fromId, toId) {
  if (!fromId || !toId || fromId === toId) return 0;
  const a = world.locations.get(fromId);
  const b = world.locations.get(toId);
  if (!a || !b) return 0;
  const { minutesPerUnit, minimum = 10 } = world.era.travel;
  return roundUpToTick(world, Math.max(minimum, distance(a, b) * minutesPerUnit));
}

export function locationsWithTag(world, tag) {
  return [...world.locations.values()].filter((l) => l.tags?.includes(tag));
}

export function nearestWithTag(world, fromId, tag) {
  const from = world.locations.get(fromId);
  const options = locationsWithTag(world, tag);
  if (!from) return options[0];
  return options.sort((a, b) => distance(from, a) - distance(from, b))[0];
}

export function homeOf(world, character) {
  return world.households.get(character.householdId)?.homeId ?? null;
}

export function jobOf(world, character) {
  return character.jobId ? world.era.jobsById[character.jobId] : null;
}

/** Where a character currently is, or is heading. */
export function effectiveLocation(character) {
  return character.activity?.phase === 'travel' ? character.activity.destination : character.locationId;
}

/**
 * Turn an action's `where` into a concrete location id.
 *   'here'   - wherever the actor is
 *   'home'   - the actor's household home
 *   'work'   - the actor's job site
 *   'school' - the era's school (if any)
 *   'target' - wherever the social target is
 *   a function  - (world, actor) => location id (patrol routes...)
 *   anything else is treated as a location tag ('food', 'fitness', ...)
 */
export function resolveDestination(world, actor, action, target) {
  if (typeof action.where === 'function') return action.where(world, actor);
  switch (action.where) {
    case 'here':
      return actor.locationId;
    case 'home':
      return homeOf(world, actor);
    case 'work':
      return jobOf(world, actor)?.locationId ?? null;
    case 'school':
      return world.era.school?.locationId ?? null;
    case 'target':
      return target ? effectiveLocation(target) : null;
    default:
      return nearestWithTag(world, actor.locationId, action.where)?.id ?? null;
  }
}
