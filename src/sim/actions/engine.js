import { applyNeedDeltas } from '../needs.js';
import { adjustSkill, fullName } from '../character.js';
import { stageOf } from '../lifeStages.js';
import { resolveDestination, travelMinutes, roundUpToTick, effectiveLocation } from '../locations.js';
import { assignSpot } from '../interiors.js';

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
export function canPerform(world, actor, action, target = null, { internal = false } = {}) {
  if (!actor.alive) return no('is no longer alive');
  if (!action) return no('unknown action');
  if (action.selectable === false && !internal) return no('cannot be chosen');
  const ctx = makeContext(world, actor, target);
  if (!action.stages.includes(ctx.stage)) return no(`not for a ${ctx.stage}`);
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
    if (!action.targetStages.includes(stageOf(world, target))) return no(`not with a ${stageOf(world, target)}`);
  }

  if (action.available) {
    const result = action.available(ctx);
    if (result !== true && result !== undefined) return no(typeof result === 'string' ? result : 'not possible right now');
  }
  const destination = resolveDestination(world, actor, action, target);
  if (destination == null) return no('nowhere to do that');
  if (action.target && !action.remote && action.where !== 'target' && effectiveLocation(target) !== destination) {
    return no(`${target.firstName} isn't there`);
  }
  return { ok: true };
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

  const destination = resolveDestination(world, actor, action, target);
  const travel = travelMinutes(world, actor.locationId, destination);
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
    fromPosition,
  };
  if (travel === 0) beginPerforming(world, actor, action, target, ctx);
  world.bus.emit('activityStarted', { characterId: actor.id, actionId: action.id });
  return { ok: true };
}

/** Arrived (or already there): claim a spot inside, then run onStart. */
function beginPerforming(world, actor, action, target, ctx) {
  actor.activity.spot = assignSpot(world, actor, action, target);
  action.onStart?.(ctx);
}

export function cancelActivity(world, actor, reason) {
  if (!actor.activity) return;
  const { label } = actor.activity;
  if (actor.activity.phase === 'travel') actor.locationId = actor.activity.from;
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
  const ctx = makeContext(world, actor, target);
  const keepGoing = action.target && !target?.alive ? `${target?.firstName ?? 'they'} passed away` : action.continueWhile?.(ctx) ?? true;
  if (keepGoing !== true) {
    cancelActivity(world, actor, typeof keepGoing === 'string' ? keepGoing : 'it was no longer possible');
    return;
  }
  const fraction = Math.min(minutes, activity.remaining) / activity.duration;
  applyNeedDeltas(actor, resolveNeeds(action, ctx), fraction);
  for (const [skill, gain] of Object.entries(action.skills ?? {})) adjustSkill(actor, skill, gain * fraction);
  action.onProgress?.(ctx, minutes);
  activity.remaining -= minutes;

  if (activity.remaining <= 0) {
    const result = action.complete?.(ctx);
    actor.activity = null;
    actor.lastActionId = action.id;
    if (typeof result === 'string') ctx.log(result);
    else if (result?.text) ctx.log(result.text, result);
    else if (actor.controller === 'player') ctx.log(`${actor.firstName} finished: ${activityLabel(world, action, target)}.`);
    world.bus.emit('activityCompleted', { characterId: actor.id, actionId: action.id });
  }
}
