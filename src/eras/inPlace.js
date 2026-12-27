import { validateEra } from './defineEra.js';

/**
 * The same era, lived in a real place: jobs, actions and names stay as they
 * are, while every location moves to where the map says it stands, families
 * live in real houses and new homes go up on real empty lots.
 *
 * @param {object} era  a defineEra() result
 * @param {object} map  from src/maps
 */
export function inPlace(era, map, extra = {}) {
  const missing = era.locations.filter((l) => !map.places[l.id]).map((l) => l.id);
  if (missing.length) throw new Error(`Map "${map.id}" has no place for: ${missing.join(', ')}`);
  const locations = era.locations.map((l) => ({ ...l, ...map.places[l.id] }));
  const placed = {
    ...era,
    id: map.id,
    era: era.id,
    settingName: map.name,
    map: { id: map.id, title: `${map.name}, ${map.region}`, credits: map.credits },
    locations,
    locationsById: Object.fromEntries(locations.map((l) => [l.id, l])),
    homes: { ...era.homes, sites: map.homes, lots: map.lots },
    // One map unit is a real metre here, and trips are drawn at street scale.
    travel: { ...era.travel, minutesPerUnit: 0.15, minimum: 10 },
    pace: 0.35,
    terrain: null,
    bounds: { x: [50 - map.width / 2, 50 + map.width / 2], y: [50 - map.depth / 2, 50 + map.depth / 2] },
    ...extra,
  };
  validateEra(placed);
  return placed;
}
