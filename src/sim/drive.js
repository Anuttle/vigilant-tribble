import { moodScore } from './mood.js';

/**
 * Work Drive: how ready for work someone is, 0..100. It isn't a need of its
 * own but follows from energy, mood and temperament, so a rested, cheerful,
 * hard-working person has plenty and an exhausted slob has none.
 */
export function workDrive(world, c) {
  const temper = c.traits.reduce((sum, id) => sum + (world.era.traits[id]?.affinity?.work ?? 0), 0);
  return Math.max(0, Math.min(100, Math.round(c.needs.energy * 0.5 + moodScore(c) * 0.45 + temper * 2)));
}
