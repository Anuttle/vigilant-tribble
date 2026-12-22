import { urgency } from '../needs.js';
import { traitAffinity } from '../traits.js';
import { emotionAffinity, resolveMoods } from '../mood.js';
import { stageOf } from '../lifeStages.js';
import { travelMinutes, resolveDestination } from '../locations.js';
import { isStormy, isExposed } from '../drama.js';
import { canPerform, makeContext, resolveNeeds, actionCost } from '../actions/engine.js';

/**
 * Utility AI: every available (action, target) option gets a score; the
 * best one wins. The same scorer powers autonomous characters *and* the
 * "suggestions" shown to a player who has taken a character over.
 */

/** People worth considering for a social action. */
export function candidateTargets(world, actor, limit = 7) {
  const nearby = world.charactersAt(actor.locationId).filter((c) => c.id !== actor.id);
  const known = Object.entries(actor.relationships)
    .map(([id, rel]) => ({ c: world.getCharacter(id), weight: rel.friendship + rel.romance }))
    .filter((x) => x.c?.alive)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((x) => x.c);
  const partner = world.getCharacter(actor.partnerId);
  const unique = new Map();
  for (const c of [partner, ...nearby, ...known]) if (c?.alive && c.id !== actor.id) unique.set(c.id, c);
  return [...unique.values()].slice(0, limit);
}

export function scoreOption(world, actor, action, target = null, { jitter = true } = {}) {
  const ctx = makeContext(world, actor, target);
  let score = 0;

  for (const [needId, gain] of Object.entries(resolveNeeds(action, ctx))) {
    const value = actor.needs[needId];
    if (value === undefined) continue;
    if (gain > 0) score += (Math.min(gain, 100 - value) * urgency(value)) / 8;
    else score += gain * (value < 30 ? 0.45 : 0.15);
  }

  score += traitAffinity(world.era.traits, actor, action.tags);
  // How they feel pulls them too: angry people pick fights, inspired ones paint.
  score += emotionAffinity(actor, action.tags);
  // ...and people look forward to things that usually feel good.
  score += Math.min(4, expectedMood(action) * 0.25);
  score += action.score?.(ctx) ?? 0;

  const destination = resolveDestination(world, actor, action, target);
  score -= travelMinutes(world, actor.locationId, destination) / 12;

  if (destination && isStormy(world) && (action.outside || isExposed(world, destination))) score -= 45;

  const cost = actionCost(action, ctx);
  if (cost > 0) score -= (cost / Math.max(1, ctx.household?.funds ?? 0)) * 30;

  if (actor.lastActionId === action.id && action.category !== 'rest') score -= 4;
  if (jitter) score += world.rng.float(0, 4);
  return score;
}

/**
 * All currently possible options for a character, best first.
 * @returns {{action: object, target: object|null, score: number}[]}
 */
export function rankOptions(world, actor, { jitter = false, limit = Infinity } = {}) {
  const stage = stageOf(world, actor);
  const targets = candidateTargets(world, actor);
  const options = [];

  for (const action of world.era.actions) {
    if (action.selectable === false || !action.stages.includes(stage)) continue;
    const pool = action.target ? targets : [null];
    for (const target of pool) {
      if (!canPerform(world, actor, action, target).ok) continue;
      options.push({ action, target, score: scoreOption(world, actor, action, target, { jitter }) });
    }
  }
  return options.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function chooseAction(world, actor) {
  return rankOptions(world, actor, { jitter: true, limit: 1 })[0] ?? null;
}

/** The usual feeling an action leaves (static moods only; outcomes are a surprise). */
function expectedMood(action) {
  if (action._expectedMood !== undefined) return action._expectedMood;
  const field = action.mood ?? action.targetMood;
  const value = typeof field === 'function' ? 0 : resolveMoods(field).reduce((s, m) => s + m.value, 0);
  Object.defineProperty(action, '_expectedMood', { value, enumerable: false });
  return value;
}
