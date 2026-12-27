import { modern } from './modern/index.js';
import { medieval } from './medieval/index.js';
import { inPlace } from './inPlace.js';
import { MAPS } from '../maps/index.js';

/** Eras set in real places. */
const duluth = inPlace(modern, MAPS.duluth, {
  name: 'Modern Day, Real Map',
  blurb: 'Canal Park, the Lift Bridge and downtown Duluth, Minnesota, rebuilt block by block from real map data.',
});

/**
 * Era registry. To add an era: create src/eras/<id>/index.js exporting a
 * defineEra(...) result and register it here. Order = order shown in the UI.
 */
export const ERAS = [modern, medieval, duluth];

/** Eras on the roadmap, shown as "coming soon" in the era picker. */
export const PLANNED_ERAS = [
  { id: 'eighties', name: 'The 1980s', year: 1985, blurb: 'Arcades, mixtapes and landlines.' },
  { id: 'jazzAge', name: 'The Jazz Age', year: 1925, blurb: 'Speakeasies, radio and factory shifts.' },
  { id: 'victorian', name: 'Victorian London', year: 1885, blurb: 'Gaslight, mills and penny dreadfuls.' },
  { id: 'rome', name: 'Ancient Rome', year: 79, blurb: 'Forum, bathhouses and gladiator games.' },
];

const byId = new Map(ERAS.map((e) => [e.id, e]));

export function getEra(id) {
  const era = byId.get(id);
  if (!era) throw new Error(`Unknown era "${id}". Known: ${[...byId.keys()].join(', ')}`);
  return era;
}
