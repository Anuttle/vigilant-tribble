import { fullName, adjustSkill } from '../character.js';
import { applyNeedDeltas, moodScore } from '../needs.js';
import { getRelationship, adjustRelationship, compatibility, isFamily } from '../relationships.js';
import { stageOf } from '../lifeStages.js';
import { formPartnership, marry, breakUp, canHaveChildren, conceive } from '../family.js';
import { openJobs, isShiftTime, minutesLeftInShift, hourlyPay, assignJob, leaveJob } from '../jobs.js';
import { jobOf } from '../locations.js';

/**
 * Reusable action building blocks.
 *
 * An action definition looks like:
 * {
 *   id, label, category,            // category is also added to tags
 *   tags: [],                       // matched against trait affinities
 *   where: 'home'|'here'|'work'|'school'|'target'|<location tag>,
 *   duration: minutes | (ctx) => minutes,
 *   cost: number | (ctx) => number, // paid from household funds
 *   stages: ['adult', ...],         // who may do it
 *   target: null | 'character',     // social actions need a target
 *   targetStages, remote,           // remote = no need to be together
 *   hours: [start, end], days: [0..6],
 *   needs: { hunger: +40 } | (ctx) => ({...}),  // spread over the duration
 *   skills: { cooking: 0.5 },                    // spread over the duration
 *   available(ctx) -> true | 'reason',
 *   score(ctx) -> number,           // extra AI preference
 *   onStart(ctx), onProgress(ctx, minutes), complete(ctx) -> log text
 *   continueWhile(ctx) -> true | 'reason'   // cancel mid-way if false
 *   selectable: false               // engine-only (e.g. passing out)
 * }
 *
 * Eras assemble their action lists from these factories, overriding labels
 * and numbers to fit the period. New eras rarely need new code.
 */

export const ALL_STAGES = ['baby', 'child', 'teen', 'adult', 'elder'];
export const NON_BABY = ['child', 'teen', 'adult', 'elder'];
export const ADULTS = ['adult', 'elder'];
export const YOUNG = ['child', 'teen'];

export function defineAction(spec) {
  const category = spec.category ?? 'leisure';
  return {
    where: 'here',
    duration: 60,
    cost: 0,
    stages: NON_BABY,
    targetStages: NON_BABY,
    target: null,
    ...spec,
    category,
    tags: [...new Set([category, ...(spec.tags ?? [])])],
  };
}

const isNight = (clock) => clock.hour >= 21 || clock.hour < 6;

// ---------------------------------------------------------------------------
// Core actions every era gets automatically (see eras/defineEra.js)
// ---------------------------------------------------------------------------

export const CORE_ACTIONS = [
  defineAction({
    id: 'wait',
    label: 'Wait around',
    category: 'rest',
    duration: 30,
    stages: ALL_STAGES,
    score: () => -8,
  }),
  defineAction({
    id: 'passOut',
    label: 'Passed out from exhaustion',
    category: 'rest',
    duration: 240,
    stages: ALL_STAGES,
    selectable: false,
    needs: { energy: 60 },
    complete: ({ actor }) => `${fullName(actor)} woke up after collapsing from exhaustion.`,
  }),
];

// ---------------------------------------------------------------------------
// Needs
// ---------------------------------------------------------------------------

export function sleepAction({ id = 'sleep', label = 'Sleep', duration = 480, energy = 100, where = 'home', ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'rest',
    where,
    duration,
    stages: ALL_STAGES,
    needs: { energy },
    available: ({ actor, clock }) => actor.needs.energy < 70 || (isNight(clock) && actor.needs.energy < 90) || 'not tired',
    score: ({ clock }) => (isNight(clock) ? 25 : clock.hour >= 20 ? 8 : -12),
    ...rest,
  });
}

export function napAction({ id = 'nap', label = 'Take a nap', duration = 90, energy = 30, ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'rest',
    where: 'home',
    duration,
    needs: { energy },
    available: ({ actor }) => actor.needs.energy < 65 || 'not tired',
    score: ({ clock }) => (isNight(clock) ? -10 : 0),
    ...rest,
  });
}

/**
 * Eating. `skill` makes food better the more skilled the cook is.
 */
export function mealAction({ id, label, where = 'home', duration = 45, cost = 0, hunger = 55, skill, extraNeeds = {}, tags = [], ...rest }) {
  return defineAction({
    id,
    label,
    category: 'needs',
    tags: ['food', ...tags],
    where,
    duration,
    cost,
    needs: ({ actor }) => ({ hunger: hunger + (skill ? (actor.skills[skill] ?? 0) * 3 : 0), ...extraNeeds }),
    skills: skill ? { [skill]: 0.4 } : undefined,
    available: ({ actor }) => actor.needs.hunger < 85 || 'not hungry',
    ...rest,
  });
}

export function hygieneAction({ id, label, where = 'home', duration = 20, hygiene = 75, extraNeeds = {}, ...rest }) {
  return defineAction({
    id,
    label,
    category: 'needs',
    tags: ['hygiene'],
    where,
    duration,
    needs: { hygiene, ...extraNeeds },
    available: ({ actor }) => actor.needs.hygiene < 90 || 'already clean',
    ...rest,
  });
}

/** Any solo pastime: fun, fitness, study, hobbies. */
export function activityAction(spec) {
  return defineAction({ category: 'leisure', ...spec, tags: ['solo', ...(spec.tags ?? [])] });
}

// ---------------------------------------------------------------------------
// Babies
// ---------------------------------------------------------------------------

export function babyActions({ fed = 'Be fed', play = 'Play with toys', babble = 'Babble and giggle' } = {}) {
  return [
    defineAction({ id: 'beFed', label: fed, category: 'needs', where: 'home', duration: 30, stages: ['baby'], needs: { hunger: 65 } }),
    defineAction({ id: 'babyPlay', label: play, where: 'home', duration: 60, stages: ['baby'], needs: { fun: 40, energy: -5 } }),
    defineAction({ id: 'babble', label: babble, category: 'social', where: 'home', duration: 40, stages: ['baby'], needs: { social: 40, fun: 10 } }),
    defineAction({ id: 'bathed', label: 'Get a bath', category: 'needs', where: 'home', duration: 20, stages: ['baby'], needs: { hygiene: 80 } }),
  ];
}

// ---------------------------------------------------------------------------
// Work & school
// ---------------------------------------------------------------------------

export function workAction({ id = 'work', label = 'Go to work', needs = { energy: -18, fun: -12, social: 12, hygiene: -10 }, ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'work',
    where: 'work',
    stages: ['teen', 'adult', 'elder'],
    needs,
    duration: ({ world, actor, travelMinutes = 0 }) => Math.max(30, minutesLeftInShift(world, jobOf(world, actor)) - travelMinutes),
    available: ({ world, actor }) => {
      const job = jobOf(world, actor);
      if (!job) return 'no job';
      if (actor.lastWorkDay === world.clock.day) return 'already worked today';
      if (!isShiftTime(world, job)) return 'not during working hours';
      if (minutesLeftInShift(world, job) < 40) return 'shift is nearly over';
      return true;
    },
    score: ({ actor }) => (actor.needs.energy < 20 ? 25 : 55),
    continueWhile: ({ world, actor }) => Boolean(jobOf(world, actor)) || 'no longer has the job',
    onProgress: ({ world, actor, household }, minutes) => {
      const pay = (hourlyPay(jobOf(world, actor), actor) * minutes) / 60;
      if (household) household.funds += pay;
      actor.activity.progress.earned = (actor.activity.progress.earned ?? 0) + pay;
    },
    complete: ({ world, actor }) => {
      const job = jobOf(world, actor);
      actor.lastWorkDay = world.clock.day;
      adjustSkill(actor, job?.skill, 0.6);
      const earned = actor.activity?.progress?.earned ?? 0;
      return `${fullName(actor)} finished a shift as a ${job?.title ?? 'worker'} (earned ${world.era.formatMoney(earned)}).`;
    },
    ...rest,
  });
}

export function schoolAction({ id = 'school', label = 'Go to school', needs = { fun: -8, social: 20, energy: -10 }, ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'work',
    tags: ['learning'],
    where: 'school',
    stages: ['child', 'teen'],
    needs,
    duration: ({ world, travelMinutes = 0 }) => Math.max(30, world.clock.minutesUntilHour(world.era.school.hours[1]) - travelMinutes),
    available: ({ world, actor }) => {
      const school = world.era.school;
      if (!school) return 'no school in this era';
      if (actor.lastSchoolDay === world.clock.day) return 'already went today';
      if (!school.days.includes(world.clock.dayOfWeek) || !world.clock.isWithin(school.hours)) return 'school is closed';
      if (world.clock.minutesUntilHour(school.hours[1]) < 40) return 'school is nearly over';
      return true;
    },
    score: () => 55,
    complete: ({ world, actor }) => {
      actor.lastSchoolDay = world.clock.day;
      adjustSkill(actor, world.era.school.skill, 0.5);
      return `${fullName(actor)} finished the school day.`;
    },
    ...rest,
  });
}

export function findJobAction({ id = 'findJob', label = 'Look for work', where = 'home', duration = 60, ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'work',
    tags: ['career'],
    where,
    duration,
    stages: ['teen', 'adult', 'elder'],
    available: ({ world, actor }) => {
      if (actor.retired) return 'retired';
      return betterJobs(world, actor).length > 0 || (actor.jobId ? 'no better-paying openings' : 'no openings right now');
    },
    score: ({ actor, stage, household }) => {
      const broke = (household?.funds ?? 0) < 100;
      if (actor.jobId) return broke ? 15 : -8;
      return (stage === 'adult' ? 25 : 0) + (broke ? 15 : 0);
    },
    complete: ({ world, actor, rng }) => {
      const options = betterJobs(world, actor);
      if (!options.length) return `${fullName(actor)} couldn't find any openings.`;
      const job = rng.weighted(options, (j) => 1 + (actor.skills[j.skill] ?? 0) * 2);
      if (actor.jobId) leaveJob(world, actor, 'left');
      assignJob(world, actor, job);
      return undefined;
    },
    ...rest,
  });
}

/** Openings that pay more than the character's current job (or any, if unemployed). */
function betterJobs(world, actor) {
  const current = jobOf(world, actor);
  return openJobs(world, actor).filter((j) => !current || j.wage > current.wage * 1.15);
}

export function quitJobAction({ id = 'quitJob', label = 'Quit job', ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'work',
    tags: ['career'],
    duration: 10,
    stages: ['teen', 'adult', 'elder'],
    available: ({ actor }) => Boolean(actor.jobId) || 'no job to quit',
    score: () => -60,
    complete: ({ world, actor }) => leaveJob(world, actor, 'quit'),
    ...rest,
  });
}

export function retireAction({ id = 'retire', label = 'Retire', ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'work',
    tags: ['career'],
    duration: 10,
    stages: ['elder'],
    available: ({ world, actor }) => (world.era.retirement && actor.jobId ? true : 'nothing to retire from'),
    score: () => 20,
    complete: ({ world, actor }) => {
      actor.retired = true;
      leaveJob(world, actor, 'retired');
    },
    ...rest,
  });
}

// ---------------------------------------------------------------------------
// Social
// ---------------------------------------------------------------------------

const clamp01 = (v) => Math.max(0.02, Math.min(0.98, v));

/** Generic preference for spending time with people you like. */
function socialPreference({ actor, target }) {
  const rel = getRelationship(actor, target.id);
  let s = rel.friendship / 12;
  if (actor.partnerId === target.id) s += 5;
  if (isFamily(actor, target)) s += 2;
  return s;
}

/**
 * Build a two-person interaction. Success odds blend trait compatibility,
 * existing friendship, the actor's charisma and the target's mood.
 */
export function interaction(spec) {
  const {
    friendship = [3, 8],
    romance = [0, 0],
    failFriendship = [-6, -2],
    failRomance = [0, 0],
    targetNeeds = { social: 15 },
    baseChance = 0.75,
    always = false,
    successText = ({ actor, target }) => `${actor.firstName} and ${target.firstName} had a nice time: ${spec.label.toLowerCase()}.`,
    failureText = ({ actor, target }) => `${actor.firstName}'s attempt to ${spec.label.toLowerCase()} with ${target.firstName} fell flat.`,
    onSuccess,
    onFailure,
    score,
    ...rest
  } = spec;

  return defineAction({
    category: 'social',
    where: 'target',
    duration: 30,
    needs: { social: 25, fun: 5 },
    ...rest,
    target: 'character',
    score: (ctx) => {
      // Liking someone only matters much when you actually want company.
      const appetite = 0.25 + (0.75 * (100 - ctx.actor.needs.social)) / 100;
      const extra = score?.(ctx) ?? 0;
      return socialPreference(ctx) * appetite + (extra > 0 ? extra * appetite : extra);
    },
    complete(ctx) {
      const { actor, target, rng } = ctx;
      const rel = getRelationship(actor, target.id);
      const chance = always
        ? 1
        : clamp01(baseChance + compatibility(actor, target) * 0.15 + rel.friendship / 400 + (actor.skills.charisma ?? 0) * 0.02 + (moodScore(target) - 50) / 400);
      adjustSkill(actor, 'charisma', 0.1);
      if (rng.chance(chance)) {
        adjustRelationship(actor, target, { friendship: rng.float(...friendship), romance: rng.float(...romance) });
        applyNeedDeltas(target, targetNeeds);
        return onSuccess?.(ctx) ?? successText(ctx);
      }
      adjustRelationship(actor, target, { friendship: rng.float(...failFriendship), romance: rng.float(...failRomance) });
      return onFailure?.(ctx) ?? failureText(ctx);
    },
  });
}

const notFamily = ({ actor, target }) => !isFamily(actor, target);
const singleOrTogether = ({ actor, target }) =>
  (actor.partnerId == null || actor.partnerId === target.id) && (target.partnerId == null || target.partnerId === actor.id);

/**
 * The standard social repertoire. Eras rename or tune entries through
 * `overrides` (e.g. medieval "Go on a date" becomes "Court"), drop entries
 * with `exclude`, and add era-only interactions alongside.
 */
export function standardSocialActions({ overrides = {}, exclude = [] } = {}) {
  const base = {
    chat: {
      label: 'Chat',
      friendship: [3, 7],
      successText: ({ actor, target }) => `${actor.firstName} had a friendly chat with ${target.firstName}.`,
      failureText: ({ actor, target }) => `${actor.firstName}'s chat with ${target.firstName} was awkward.`,
    },
    joke: {
      label: 'Tell a joke',
      duration: 20,
      baseChance: 0.6,
      friendship: [5, 10],
      needs: { social: 15, fun: 15 },
      targetNeeds: { social: 10, fun: 15 },
      tags: ['humor'],
      successText: ({ actor, target }) => `${target.firstName} laughed at ${actor.firstName}'s joke.`,
      failureText: ({ actor, target }) => `${actor.firstName}'s joke went right over ${target.firstName}'s head.`,
    },
    deepTalk: {
      label: 'Have a heart-to-heart',
      duration: 60,
      friendship: [7, 13],
      needs: { social: 35 },
      targetNeeds: { social: 30 },
      available: ({ actor, target }) => getRelationship(actor, target.id).friendship >= 25 || 'need to be friends first',
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} opened up to each other.`,
    },
    comfort: {
      label: 'Comfort',
      tags: ['kindness'],
      friendship: [6, 12],
      targetNeeds: { social: 20, fun: 15 },
      available: ({ target }) => moodScore(target) < 50 || 'they seem fine',
      score: () => 4,
      successText: ({ actor, target }) => `${actor.firstName} comforted ${target.firstName}, who feels a little better.`,
    },
    argue: {
      label: 'Pick a fight',
      tags: ['conflict'],
      always: true,
      friendship: [-14, -6],
      needs: { social: 5, fun: -5 },
      targetNeeds: { fun: -10 },
      score: ({ actor, target }) => -14 + (getRelationship(actor, target.id).friendship < -10 ? 8 : 0),
      successText: ({ actor, target }) => `${actor.firstName} got into an argument with ${target.firstName}.`,
    },
    flirt: {
      label: 'Flirt',
      hours: [8, 24],
      tags: ['romance'],
      stages: ADULTS,
      targetStages: ADULTS,
      friendship: [1, 4],
      romance: [6, 12],
      failRomance: [-6, -2],
      baseChance: 0.6,
      available: (ctx) =>
        (notFamily(ctx) && singleOrTogether(ctx) && getRelationship(ctx.actor, ctx.target.id).friendship >= 15) ||
        'not appropriate',
      score: ({ actor, target }) => getRelationship(actor, target.id).romance / 12 - 2,
      successText: ({ actor, target }) => `${actor.firstName} flirted with ${target.firstName}, who seemed charmed.`,
      failureText: ({ actor, target }) => `${target.firstName} wasn't interested in ${actor.firstName}'s flirting.`,
    },
    date: {
      label: 'Go on a date',
      hours: [10, 23],
      tags: ['romance'],
      stages: ADULTS,
      targetStages: ADULTS,
      duration: 120,
      romance: [10, 18],
      friendship: [3, 6],
      needs: { social: 35, fun: 30 },
      targetNeeds: { social: 30, fun: 25 },
      available: (ctx) =>
        (notFamily(ctx) && singleOrTogether(ctx) && getRelationship(ctx.actor, ctx.target.id).romance >= 20) ||
        'need more romantic spark first',
      score: ({ actor, target }) => getRelationship(actor, target.id).romance / 10,
      onSuccess: ({ world, actor, target }) => {
        if (!actor.partnerId && !target.partnerId && getRelationship(actor, target.id).romance >= 45) {
          formPartnership(world, actor, target);
        }
        return `${actor.firstName} and ${target.firstName} went on a lovely date.`;
      },
    },
    propose: {
      label: 'Propose marriage',
      tags: ['romance', 'family'],
      stages: ADULTS,
      targetStages: ADULTS,
      baseChance: 0.7,
      romance: [10, 15],
      failRomance: [-15, -8],
      available: ({ actor, target }) =>
        (actor.partnerId === target.id && !actor.married && getRelationship(actor, target.id).romance >= 60) ||
        'need a serious, unmarried partner',
      score: ({ actor, target }) => (getRelationship(actor, target.id).romance - 55) / 4,
      onSuccess: ({ world, actor, target }) => {
        marry(world, actor, target);
        return undefined;
      },
      failureText: ({ actor, target }) => `${target.firstName} turned down ${actor.firstName}'s proposal!`,
    },
    tryForBaby: {
      label: 'Try for a baby',
      tags: ['romance', 'family'],
      stages: ADULTS,
      targetStages: ADULTS,
      where: 'home',
      duration: 60,
      always: true,
      romance: [3, 6],
      needs: { social: 20, fun: 20 },
      available: (ctx) => {
        if (ctx.actor.partnerId !== ctx.target.id) return 'only with your partner';
        if (ctx.actor.householdId !== ctx.target.householdId) return 'you need to live together';
        return canHaveChildren(ctx.world, ctx.actor, ctx.target);
      },
      score: ({ world, household }) => {
        const kids = (household?.memberIds ?? []).filter((id) => ['baby', 'child'].includes(stageOf(world, world.getCharacter(id)))).length;
        return kids >= 2 ? -25 : -6;
      },
      onSuccess: ({ world, actor, target, rng }) => {
        if (rng.chance(world.era.fertility.chance)) {
          conceive(world, actor, target);
          return undefined;
        }
        return `${actor.firstName} and ${target.firstName} spent some quiet time together.`;
      },
    },
    breakUp: {
      label: 'Break up',
      tags: ['conflict'],
      stages: ADULTS,
      targetStages: ADULTS,
      always: true,
      duration: 20,
      friendship: [-25, -15],
      romance: [-60, -40],
      needs: { social: -10, fun: -20 },
      available: ({ actor, target }) => actor.partnerId === target.id || 'not your partner',
      score: ({ actor, target }) => -40 + (getRelationship(actor, target.id).romance < 5 ? 45 : 0),
      onSuccess: ({ world, actor, target }) => {
        breakUp(world, actor, target);
        return undefined;
      },
    },
  };

  return Object.entries(base)
    .filter(([id]) => !exclude.includes(id))
    .map(([id, spec]) => interaction({ id, ...spec, ...(overrides[id] ?? {}) }));
}
