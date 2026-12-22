import { applyNeedDeltas } from '../needs.js';
import { adjustSkill, fullName } from '../character.js';
import { stageOf } from '../lifeStages.js';
import { resolveDestination, travelMinutes, roundUpToTick, effectiveLocation } from '../locations.js';
import { assignSpot } from '../interiors.js';
import { applyMoods, addMoodlet, skillMultiplier } from '../mood.js';
import { objectFits, workingObject, brokenObjectsAt, maybeBreak, resolveObject } from '../objects.js';

/**
 * The action engine runs *any* action definition, from any era. Actions are
 * pure data plus optional hooks (see actions/library.js for the shape), so
 * adding content never requires touching this file.
 *
 * An activity runs in two phases: 'travel' (getting to the right place) then
 * 'perform' (need/skill gains are spread across each tick). An action may
 * define continueWhile(ctx) -> true | 'reason' to stop early if its
 * preconditions disappear mid-way (e.g. getting laid off during a shift).
 */

export function makeContext(world, actor, target = null, extra = {}) {
  return {
    world,
    actor,
    target,
    era: world.era,
    rng: world.rng,
    clock: world.clock,
    stage: stageOf(world, actor),
    household: world.households.get(actor.householdId),
    log: (text, meta = {}) =>
      world.record(text, { characters: [actor.id, target?.id].filter(Boolean), ...meta }),
    ...extra,
  };
}

export function resolveNeeds(action, ctx) {
  return typeof action.needs === 'function' ? action.needs(ctx) : action.needs ?? {};
}

export function actionCost(action, ctx) {
  return typeof action.cost === 'function' ? action.cost(ctx) : action.cost ?? 0;
}

/**
 * Can `actor` do `action` (with `target`) right now?
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function canPerform(world, actor, action, target = null, { internal = false, object = null } = {}) {
  if (!actor.alive) return no('is no longer alive');
  if (!action) return no('unknown action');
  if (action.selectable === false && !internal) return no('cannot be chosen');
  const ctx = makeContext(world, actor, target);
  if (!action.stages.includes(ctx.stage)) return no(`not for ${article(ctx.stage)} ${ctx.stage}`);
  if (action.hours && !world.clock.isWithin(action.hours)) {
    return no(`only between ${action.hours[0]}:00 and ${action.hours[1] % 24}:00`);
  }
  if (action.days && !action.days.includes(world.clock.dayOfWeek)) return no('not available today');
  const cost = actionCost(action, ctx);
  if (cost > 0 && (ctx.household?.funds ?? 0) < cost) return no('cannot afford it');

  if (action.target) {
    if (!target) return no('needs someone to do it with');
    if (target.id === actor.id) return no('cannot target yourself');
    if (!target.alive) return no(`${target.firstName} has passed away`);
    if (!action.targetStages.includes(stageOf(world, target))) return no(`not with ${article(stageOf(world, target))} ${stageOf(world, target)}`);
  }

  if (action.available) {
    const result = action.available(ctx);
    if (result !== true && result !== undefined) return no(typeof result === 'string' ? result : 'not possible right now');
  }
  const destination = destinationOf(world, actor, action, target, object);
  if (destination == null) return no('nowhere to do that');
  if (object) {
    const fits = objectFits(world, actor, action, object);
    if (fits !== true) return no(fits);
  } else if (action.repairs) {
    if (!brokenObjectsAt(world, destination, action.objects).length) return no('nothing needs fixing');
  } else if (action.objects && !workingObject(world, destination, action.objects)) {
    const kind = world.era.buildings.furniture[action.objects[0]]?.label ?? action.objects[0];
    return no(`needs ${kind}${brokenObjectsAt(world, destination, action.objects).length ? ' (it’s broken)' : ''}`);
  }
  if (action.target && !action.remote && (action.where !== 'target' || object) && effectiveLocation(target) !== destination) {
    return no(`${target.firstName} isn't there`);
  }
  return { ok: true };
}

/** Where an action happens: at the chosen object, or wherever `where` says. */
export function destinationOf(world, actor, action, target, object = null) {
  return object ? object.locationId : resolveDestination(world, actor, action, target);
}

function no(reason) {
  return { ok: false, reason };
}

export function activityLabel(world, action, target) {
  return target ? `${action.label} (${target.firstName})` : action.label;
}

/** Begin an action: pay for it, then travel or start performing. */
export function startActivity(world, actor, action, target = null, opts = {}) {
  const check = canPerform(world, actor, action, target, opts);
  if (!check.ok) return check;

  const destination = destinationOf(world, actor, action, target, opts.object);
  const travel = travelMinutes(world, actor.locationId, destination);
  // Fixing things: go to whatever is broken there.
  let object = opts.object ?? null;
  if (action.repairs && !object) {
    const broken = brokenObjectsAt(world, destination, action.objects)[0];
    if (broken) object = { locationId: broken.locationId, furnitureId: broken.furnitureId };
  }
  const ctx = makeContext(world, actor, target, { travelMinutes: travel });
  const rawDuration = typeof action.duration === 'function' ? action.duration(ctx) : action.duration;
  const duration = roundUpToTick(world, rawDuration);

  const cost = actionCost(action, ctx);
  if (cost > 0 && ctx.household) ctx.household.funds -= cost;

  // Walking around by hand ends here: the action takes over from where they stood.
  const fromPosition = actor.position ?? null;
  if (fromPosition) {
    actor.position = null;
    world.bus.emit('roaming', { characterId: actor.id, roaming: false });
  }

  actor.activity = {
    actionId: action.id,
    targetId: target?.id ?? null,
    label: activityLabel(world, action, target),
    from: actor.locationId,
    destination,
    phase: travel > 0 ? 'travel' : 'perform',
    travelTotal: travel,
    duration,
    remaining: travel > 0 ? travel : duration,
    progress: {},
    spot: null,
    object,
    fromPosition,
  };
  if (travel === 0) beginPerforming(world, actor, action, target, ctx);
  world.bus.emit('activityStarted', { characterId: actor.id, actionId: action.id });
  return { ok: true };
}

/** Arrived (or already there): claim a spot inside, then run onStart. */
function beginPerforming(world, actor, action, target, ctx) {
  actor.activity.spot = assignSpot(world, actor, action, target, actor.activity.object?.furnitureId ?? null);
  action.onStart?.(ctx);
}

export function cancelActivity(world, actor, reason) {
  if (!actor.activity) return;
  const { label } = actor.activity;
  if (actor.activity.phase === 'travel' && world.locations.has(actor.activity.from)) actor.locationId = actor.activity.from;
  actor.activity = null;
  if (reason) world.record(`${fullName(actor)} stopped "${label}": ${reason}.`, { characters: [actor.id] });
}

/** Advance the actor's current activity by `minutes`. */
export function progressActivity(world, actor, minutes) {
  const activity = actor.activity;
  if (!activity) return;
  const action = world.era.actionsById[activity.actionId];
  const target = world.getCharacter(activity.targetId) ?? null;
  if (!action) {
    actor.activity = null;
    return;
  }

  if (activity.phase === 'travel') {
    activity.remaining -= minutes;
    if (activity.remaining > 0) return;
    actor.locationId = activity.destination;
    if (action.target && !action.remote && (!target?.alive || effectiveLocation(target) !== actor.locationId)) {
      const where = world.locations.get(actor.locationId)?.name ?? 'there';
      world.record(`${actor.firstName} went to ${where} to find ${target?.firstName ?? 'someone'}, but they had left.`, {
        characters: [actor.id],
      });
      actor.activity = null;
      return;
    }
    activity.phase = 'perform';
    activity.remaining = activity.duration;
    beginPerforming(world, actor, action, target, makeContext(world, actor, target));
    return;
  }

  // perform
  const ctx = makeContext(world, actor, target, { object: activity.object });
  const keepGoing = action.target && !target?.alive ? `${target?.firstName ?? 'they'} passed away` : action.continueWhile?.(ctx) ?? true;
  if (keepGoing !== true) {
    cancelActivity(world, actor, typeof keepGoing === 'string' ? keepGoing : 'it was no longer possible');
    return;
  }
  const fraction = Math.min(minutes, activity.remaining) / activity.duration;
  applyNeedDeltas(actor, resolveNeeds(action, ctx), fraction);
  for (const [skill, gain] of Object.entries(action.skills ?? {})) adjustSkill(actor, skill, gain * fraction * skillMultiplier(actor, skill));
  action.onProgress?.(ctx, minutes);
  activity.remaining -= minutes;

  if (activity.remaining <= 0) finishActivity(world, actor, action, target, ctx);
}

/**
 * Done: run the action's own completion, roll for an outcome, then the
 * feelings it leaves behind, how the character's traits took it, and wear
 * and tear on whatever they used.
 */
function finishActivity(world, actor, action, target, ctx) {
  const activity = actor.activity;
  let result = action.complete?.(ctx);
  const outcome = rollOutcome(action, ctx);
  if (outcome) {
    const applied = outcome.apply?.(ctx);
    const text = typeof outcome.text === 'function' ? outcome.text(ctx) : outcome.text;
    result = applied ?? text ?? result;
    applyMoods(world, actor, outcome.mood, ctx);
    if (target) applyMoods(world, target, outcome.targetMood, ctx);
    for (const other of outcome.shared ? sharers(world, actor) : []) applyMoods(world, other, outcome.shared, ctx);
  } else if (!action.target) {
    applyMoods(world, actor, action.mood, ctx);
    for (const other of action.shared ? sharers(world, actor) : []) applyMoods(world, other, action.shared, ctx);
  }
  traitReaction(world, actor, action);
  const broke = wearAndTear(world, actor, action, activity);

  actor.activity = null;
  actor.lastActionId = action.id;
  if (typeof result === 'string') ctx.log(result);
  else if (result?.text) ctx.log(result.text, result);
  else if (actor.controller === 'player') ctx.log(`${actor.firstName} finished: ${activityLabel(world, action, target)}.`);
  if (broke) {
    addMoodlet(world, actor, { label: `${capitalize(broke.def.label)} broke!`, emotion: 'tense', value: -6, hours: 4 });
    ctx.log(`💥 ${capitalize(broke.def.label)} broke while ${actor.firstName} was using it.`, { importance: actor.controller === 'player' ? 'major' : 'minor', kind: 'object' });
  }
  world.bus.emit('activityCompleted', { characterId: actor.id, actionId: action.id });
}

function rollOutcome(action, ctx) {
  for (const outcome of action.outcomes ?? []) {
    const p = typeof outcome.chance === 'function' ? outcome.chance(ctx) : outcome.chance ?? 1;
    if (ctx.rng.chance(Math.max(0, Math.min(1, p)))) return outcome;
  }
  return null;
}

/** Household members in the same place (they smell the cookies too). */
function sharers(world, actor) {
  return world.charactersAt(actor.locationId).filter((c) => c.id !== actor.id && c.householdId === actor.householdId);
}

/** Traits colour how an activity felt: bookworms love reading, slobs hate showers. */
function traitReaction(world, actor, action) {
  if (action.selectable === false || action.id === 'wait') return;
  let best = null;
  for (const id of actor.traits) {
    const trait = world.era.traits[id];
    for (const tag of action.tags) {
      const v = trait?.affinity?.[tag];
      if (v && (!best || Math.abs(v) > Math.abs(best.v))) best = { id, trait, v };
    }
  }
  if (!best) return;
  if (best.v >= 8) {
    addMoodlet(world, actor, { id: `trait-${best.id}-joy`, label: `Loved that (${best.trait.label})`, emotion: best.trait.emotion ?? 'happy', value: 5, hours: 3 });
  } else if (best.v <= -6) {
    addMoodlet(world, actor, { id: `trait-${best.id}-dislike`, label: `Hated that (${best.trait.label})`, emotion: 'tense', value: -5, hours: 3 });
  }
}

/** The object an activity actually used (the TV, not the sofa in front of it). */
function usedObject(world, actor, action, activity) {
  if (activity?.object) return activity.object;
  if (action.objects) {
    const o = workingObject(world, actor.locationId, action.objects);
    if (o) return { locationId: o.locationId, furnitureId: o.furnitureId };
  }
  const id = activity?.spot?.furnitureId;
  return id ? { locationId: actor.locationId, furnitureId: id } : null;
}

function wearAndTear(world, actor, action, activity) {
  if (action.repairs) return null;
  const ref = usedObject(world, actor, action, activity);
  if (!ref || !resolveObject(world, ref)) return null;
  return maybeBreak(world, actor, ref.locationId, ref.furnitureId);
}

function article(word) {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
