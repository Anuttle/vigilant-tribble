import { fullName, adjustSkill } from '../character.js';
import { applyNeedDeltas } from '../needs.js';
import { moodScore, applyMoods, socialBonus, removeMoodlets, workMultiplier, feel, addMoodlet } from '../mood.js';
import { buildingTypeOf } from '../interiors.js';
import { setBroken, resolveObject, brokenObjectsAt } from '../objects.js';

export { feel };
import { getRelationship, adjustRelationship, compatibility, isFamily } from '../relationships.js';
import { stageOf } from '../lifeStages.js';
import { formPartnership, marry, breakUp, canHaveChildren, conceive } from '../family.js';
import { openJobs, isShiftTime, minutesLeftInShift, hourlyPay, assignJob, leaveJob, withArticle } from '../jobs.js';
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
 *   objects: ['tv', ...]            // only with these furniture kinds
 *   mood: feel(...) | [..] | (ctx) => ..   // feelings left behind
 *   shared: feel(...)               // felt by household members present
 *   outcomes: [{ chance, text, mood, apply(ctx) }]  // first roll that hits
 *   repairs: true                   // fixes a broken object
 * }
 *
 * Interactions (two people) use mood / failMood for the actor and
 * targetMood / targetFailMood for the other person.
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

/** The furniture piece someone is using right now (bed, sofa...), if any. */
export function pieceInUse({ world, actor }) {
  const id = actor.activity?.spot?.furnitureId;
  if (!id) return null;
  return buildingTypeOf(world, world.locations.get(actor.locationId))?.furnitureById[id] ?? null;
}

/** How well someone slept depends on what they slept on (furniture `comfort`). */
export function sleepQuality(ctx) {
  const piece = pieceInUse(ctx);
  const comfort = piece ? piece.def.comfort ?? 0 : -2;
  if (comfort >= 2) return feel('energized', 'Slept like a log', 6, 6);
  if (comfort === 1) return feel('happy', 'Good night’s sleep', 4, 5);
  if (comfort === -1) return feel('uncomfortable', `Stiff back from ${piece.def.label.replace(/^(the|a) /, '')}`, -6, 5);
  if (comfort <= -2) return feel('uncomfortable', 'Slept on the floor', -10, 6);
  return null;
}

export function sleepAction({ id = 'sleep', label = 'Sleep', duration = 480, energy = 100, where = 'home', ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'rest',
    where,
    duration,
    stages: ALL_STAGES,
    needs: { energy },
    mood: sleepQuality,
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
    mood: (ctx) => (pieceInUse(ctx)?.def.comfort ?? 0) < 0 ? feel('uncomfortable', 'Cramped nap', -3, 2) : feel('calm', 'Refreshing nap', 3, 2),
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
      if (job.trips) return 'works out and about';
      if (actor.lastWorkDay === world.clock.day) return 'already worked today';
      if (!isShiftTime(world, job)) return 'not during working hours';
      if (minutesLeftInShift(world, job) < 40) return 'shift is nearly over';
      return true;
    },
    score: ({ actor }) => (actor.needs.energy < 20 ? 25 : 55),
    continueWhile: ({ world, actor }) => Boolean(jobOf(world, actor)) || 'no longer has the job',
    onProgress: ({ world, actor, household }, minutes) => {
      // A focused, confident worker gets more done; a miserable one less.
      const pay = (hourlyPay(jobOf(world, actor), actor) * minutes * workMultiplier(actor)) / 60;
      if (household) household.funds += pay;
      actor.activity.progress.earned = (actor.activity.progress.earned ?? 0) + pay;
    },
    complete: ({ world, actor }) => {
      const job = jobOf(world, actor);
      actor.lastWorkDay = world.clock.day;
      adjustSkill(actor, job?.skill, 0.6);
      const earned = actor.activity?.progress?.earned ?? 0;
      if (actor.needs.energy < 25) addMoodlet(world, actor, feel('tense', 'Exhausting shift', -6, 4));
      else if (actor.needs.fun > 50) addMoodlet(world, actor, feel('confident', 'Good day at work', 5, 4));
      return `${fullName(actor)} finished a shift as ${withArticle(job?.title ?? 'worker')} (earned ${world.era.formatMoney(earned)}).`;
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
// Fixing things
// ---------------------------------------------------------------------------

/**
 * Repair a broken object at home. `reliable` (paying a professional) always
 * works; doing it yourself depends on `skill` and can go wrong.
 */
export function repairAction({ id = 'repair', label = 'Repair it yourself', skill, cost = 0, duration = 60, reliable = false, ...rest } = {}) {
  return defineAction({
    id,
    label,
    category: 'needs',
    tags: ['chores'],
    where: 'home',
    duration,
    cost,
    repairs: true,
    stages: ['teen', ...ADULTS],
    skills: skill && !reliable ? { [skill]: 0.3 } : undefined,
    // The longer something stays broken, the more it nags at people.
    score: ({ world, actor }) => {
      const home = world.households.get(actor.householdId)?.homeId;
      const since = Math.min(...brokenObjectsAt(world, home).map((o) => world.objects[`${home}/${o.furnitureId}`]?.since ?? world.clock.minutes));
      const hours = Number.isFinite(since) ? (world.clock.minutes - since) / 60 : 0;
      return (reliable ? 10 : 16) + Math.min(40, hours * 2.5);
    },
    complete: ({ world, actor, rng, object }) => {
      const found = resolveObject(world, object);
      if (!found) return undefined;
      const name = found.piece.def.label;
      const chance = reliable ? 1 : Math.min(0.95, 0.45 + (actor.skills[skill] ?? 0) * 0.08);
      if (rng.chance(chance)) {
        setBroken(world, object.locationId, object.furnitureId, false);
        addMoodlet(world, actor, reliable ? feel('calm', 'Good as new', 3, 3) : feel('confident', 'Fixed it myself!', 8, 6));
        return reliable ? `A repairer fixed ${name} for ${actor.firstName}.` : `${actor.firstName} fixed ${name}.`;
      }
      if (rng.chance(0.35)) {
        applyNeedDeltas(actor, { energy: -10 });
        addMoodlet(world, actor, feel('uncomfortable', 'Got a nasty shock', -8, 3));
      } else addMoodlet(world, actor, feel('embarrassed', 'Repair went wrong', -6, 3));
      return `${actor.firstName} tried to fix ${name}, but it's still broken.`;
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
    mood,
    failMood,
    targetMood,
    targetFailMood,
    ...rest
  } = spec;

  return defineAction({
    category: 'social',
    where: 'target',
    duration: 30,
    needs: { social: 25, fun: 5 },
    ...rest,
    mood,
    targetMood,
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
        : clamp01(
            baseChance +
              compatibility(actor, target) * 0.15 +
              rel.friendship / 400 +
              (actor.skills.charisma ?? 0) * 0.02 +
              (moodScore(target) - 50) / 400 +
              socialBonus(actor, this),
          );
      adjustSkill(actor, 'charisma', 0.1);
      if (rng.chance(chance)) {
        adjustRelationship(actor, target, { friendship: rng.float(...friendship), romance: rng.float(...romance) });
        applyNeedDeltas(target, targetNeeds);
        applyMoods(ctx.world, actor, mood, ctx);
        applyMoods(ctx.world, target, targetMood, ctx);
        return onSuccess?.(ctx) ?? successText(ctx);
      }
      adjustRelationship(actor, target, { friendship: rng.float(...failFriendship), romance: rng.float(...failRomance) });
      applyMoods(ctx.world, actor, failMood, ctx);
      applyMoods(ctx.world, target, targetFailMood, ctx);
      return onFailure?.(ctx) ?? failureText(ctx);
    },
  });
}

const notFamily = ({ actor, target }) => !isFamily(actor, target);
/** Family, partner, or at least this friendly. */
const closeEnough = ({ actor, target }, friendship) =>
  isFamily(actor, target) || actor.partnerId === target.id || actor.householdId === target.householdId || getRelationship(actor, target.id).friendship >= friendship;
const hasFeeling = (c, emotion) => (c.moodlets ?? []).some((m) => m.emotion === emotion);
/** Any table people sit around. */
export const TABLES = ['diningTable', 'cafeTable', 'tavernTable', 'longTable', 'readingTable', 'booth', 'conferenceTable'];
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
      mood: feel('happy', 'Nice chat', 3, 2),
      targetMood: feel('happy', 'Nice chat', 3, 2),
      failMood: feel('embarrassed', 'Awkward conversation', -3, 2),
      successText: ({ actor, target }) => `${actor.firstName} had a friendly chat with ${target.firstName}.`,
      failureText: ({ actor, target }) => `${actor.firstName}'s chat with ${target.firstName} was awkward.`,
    },
    joke: {
      label: 'Tell a joke',
      mood: feel('playful', 'Got a laugh', 5, 3),
      targetMood: feel('playful', 'Heard a good joke', 5, 3),
      failMood: feel('embarrassed', 'Joke bombed', -5, 3),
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
      mood: feel('calm', 'Heart-to-heart', 7, 6),
      targetMood: feel('calm', 'Heart-to-heart', 7, 6),
      duration: 60,
      friendship: [7, 13],
      needs: { social: 35 },
      targetNeeds: { social: 30 },
      available: ({ actor, target }) => getRelationship(actor, target.id).friendship >= 25 || 'need to be friends first',
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} opened up to each other.`,
    },
    comfort: {
      label: 'Comfort',
      tags: ['kindness', 'comfort'],
      mood: feel('happy', 'Helped a friend', 4, 4),
      onSuccess: ({ world, actor, target }) => {
        // A shoulder to cry on takes the edge off sadness and worry.
        removeMoodlets(target, (m) => (m.emotion === 'sad' || m.emotion === 'tense') && m.value > -15);
        addMoodlet(world, target, feel('happy', `Comforted by ${actor.firstName}`, 8, 6));
        return `${actor.firstName} comforted ${target.firstName}, who feels a little better.`;
      },
      friendship: [6, 12],
      targetNeeds: { social: 20, fun: 15 },
      available: ({ target }) => moodScore(target) < 50 || 'they seem fine',
      score: () => 4,
    },
    argue: {
      label: 'Pick a fight',
      mood: feel('angry', 'Had a row', -8, 4),
      targetMood: (ctx) => feel('angry', `Fought with ${ctx.actor.firstName}`, -10, 6),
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
      mood: feel('flirty', 'Flirted', 5, 3),
      targetMood: feel('flirty', 'Someone flirted with me', 6, 4),
      failMood: feel('embarrassed', 'Shot down', -7, 4),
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
      mood: feel('flirty', 'Wonderful date', 9, 8),
      targetMood: feel('flirty', 'Wonderful date', 9, 8),
      failMood: feel('sad', 'Date went badly', -8, 6),
      targetFailMood: feel('bored', 'Dull date', -4, 4),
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
      mood: feel('happy', 'Engaged!', 25, 48),
      targetMood: feel('happy', 'Engaged!', 25, 48),
      failMood: feel('sad', 'Proposal rejected', -25, 48),
      targetFailMood: feel('uncomfortable', 'Awkward proposal', -6, 6),
      tags: ['romance', 'family'],
      stages: ADULTS,
      targetStages: ADULTS,
      baseChance: 0.7,
      romance: [10, 15],
      failRomance: [-15, -8],
      available: ({ actor, target }) =>
        (actor.partnerId === target.id && !actor.married && getRelationship(actor, target.id).romance >= 60) ||
        'need a serious, unmarried partner',
      // Both may propose at once: whoever finishes first settles it.
      continueWhile: ({ actor, target }) =>
        actor.partnerId !== target.id ? 'they are no longer together' : !actor.married || 'they are already married',
      score: ({ actor, target }) => (getRelationship(actor, target.id).romance - 55) / 4,
      onSuccess: ({ world, actor, target }) => {
        marry(world, actor, target);
        return undefined;
      },
      failureText: ({ actor, target }) => `${target.firstName} turned down ${actor.firstName}'s proposal!`,
    },
    tryForBaby: {
      label: 'Try for a baby',
      mood: feel('happy', 'Intimate moment', 8, 6),
      targetMood: feel('happy', 'Intimate moment', 8, 6),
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
      continueWhile: ({ world, actor, target }) =>
        actor.partnerId !== target.id ? 'they are no longer together' : canHaveChildren(world, actor, target),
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
    // ---- warmth
    hug: {
      label: 'Hug',
      duration: 10,
      tags: ['kindness'],
      baseChance: 0.8,
      friendship: [4, 8],
      needs: { social: 12 },
      targetNeeds: { social: 12 },
      available: (ctx) => closeEnough(ctx, 20) || 'only with friends and family',
      mood: feel('happy', 'Warm hug', 5, 3),
      targetMood: feel('happy', 'Warm hug', 5, 3),
      failMood: feel('embarrassed', 'Awkward hug', -5, 3),
      targetFailMood: feel('uncomfortable', 'Unwanted hug', -4, 3),
      successText: ({ actor, target }) => `${actor.firstName} gave ${target.firstName} a big hug.`,
      failureText: ({ actor, target }) => `${target.firstName} wasn't in the mood for ${actor.firstName}'s hug.`,
    },
    compliment: {
      label: 'Compliment',
      duration: 10,
      tags: ['kindness'],
      baseChance: 0.8,
      friendship: [3, 7],
      needs: { social: 10 },
      targetNeeds: { social: 10 },
      mood: feel('happy', 'Made someone smile', 2, 2),
      targetMood: feel('confident', 'Got a compliment', 6, 4),
      targetFailMood: feel('embarrassed', 'Backhanded compliment', -4, 3),
      successText: ({ actor, target }) => `${actor.firstName} complimented ${target.firstName}, who beamed.`,
      failureText: ({ actor, target }) => `${actor.firstName}'s compliment came out wrong. ${target.firstName} looked hurt.`,
    },
    gift: {
      label: 'Give a gift',
      cost: 20,
      tags: ['kindness'],
      friendship: [8, 14],
      baseChance: 0.9,
      score: () => -2,
      mood: feel('happy', 'Gave a gift', 4, 4),
      targetMood: feel('happy', 'Got a gift', 10, 8),
      targetFailMood: feel('uncomfortable', 'Unwanted gift', -2, 2),
      successText: ({ actor, target }) => `${actor.firstName} gave ${target.firstName} a gift. ${target.firstName} was touched.`,
    },
    apologize: {
      label: 'Apologize',
      duration: 15,
      tags: ['kindness'],
      baseChance: 0.65,
      friendship: [8, 16],
      failFriendship: [-3, 0],
      available: ({ actor, target }) =>
        getRelationship(actor, target.id).friendship < 5 || hasFeeling(actor, 'angry') || 'nothing to apologize for',
      score: ({ actor, target }) => (getRelationship(actor, target.id).friendship < -10 ? 4 : -4),
      onSuccess: ({ world, actor, target }) => {
        removeMoodlets(actor, (m) => m.emotion === 'angry');
        removeMoodlets(target, (m) => m.emotion === 'angry');
        addMoodlet(world, actor, feel('calm', 'Cleared the air', 6, 6));
        addMoodlet(world, target, feel('calm', 'Got an apology', 4, 4));
        return `${actor.firstName} apologized to ${target.firstName}, and they made up.`;
      },
      failMood: feel('sad', 'Apology rejected', -6, 6),
      failureText: ({ actor, target }) => `${target.firstName} wouldn't accept ${actor.firstName}'s apology.`,
    },
    // ---- mischief & meanness
    prank: {
      label: 'Play a prank',
      duration: 15,
      tags: ['humor', 'play'],
      baseChance: 0.55,
      friendship: [3, 7],
      failFriendship: [-8, -4],
      score: () => -3,
      mood: feel('playful', 'Pulled off a prank', 6, 3),
      targetMood: feel('playful', 'Good-natured prank', 3, 2),
      failMood: feel('embarrassed', 'Prank backfired', -5, 3),
      targetFailMood: (ctx) => feel('angry', `Pranked by ${ctx.actor.firstName}`, -7, 4),
      successText: ({ actor, target }) => `${actor.firstName} pranked ${target.firstName}. Even ${target.firstName} laughed.`,
      failureText: ({ actor, target }) => `${actor.firstName}'s prank on ${target.firstName} went too far.`,
    },
    insult: {
      label: 'Insult',
      duration: 10,
      tags: ['conflict'],
      always: true,
      friendship: [-12, -6],
      needs: { social: 5 },
      targetNeeds: { fun: -10 },
      score: ({ actor, target }) => -18 + (getRelationship(actor, target.id).friendship < -10 ? 8 : 0),
      targetMood: (ctx) => feel('sad', `Insulted by ${ctx.actor.firstName}`, -10, 8),
      successText: ({ actor, target }) => `${actor.firstName} insulted ${target.firstName}.`,
    },
    // ---- romance
    kiss: {
      label: 'Kiss',
      duration: 10,
      tags: ['romance'],
      stages: ADULTS,
      targetStages: ADULTS,
      baseChance: 0.75,
      romance: [5, 10],
      friendship: [1, 3],
      failRomance: [-8, -4],
      available: (ctx) =>
        (notFamily(ctx) && singleOrTogether(ctx) && (ctx.actor.partnerId === ctx.target.id || getRelationship(ctx.actor, ctx.target.id).romance >= 35)) ||
        'need more romance first',
      score: ({ actor, target }) => (actor.partnerId === target.id ? 3 : getRelationship(actor, target.id).romance / 15 - 2),
      mood: feel('flirty', 'Sweet kiss', 8, 4),
      targetMood: feel('flirty', 'Sweet kiss', 8, 4),
      failMood: feel('embarrassed', 'Rejected kiss', -10, 6),
      targetFailMood: feel('uncomfortable', 'Unwanted kiss', -6, 4),
      successText: ({ actor, target }) => `${actor.firstName} kissed ${target.firstName}.`,
      failureText: ({ actor, target }) => `${target.firstName} turned away from ${actor.firstName}'s kiss.`,
    },
    cuddle: {
      label: 'Cuddle',
      duration: 45,
      tags: ['romance', 'rest'],
      stages: ADULTS,
      targetStages: ADULTS,
      objects: ['sofa', 'bed', 'bench', 'hayPile', 'pallet'],
      always: true,
      romance: [3, 7],
      friendship: [2, 4],
      needs: { social: 25, energy: 5 },
      targetNeeds: { social: 25 },
      available: ({ actor, target }) => actor.partnerId === target.id || 'only with your partner',
      mood: feel('happy', 'Cuddled up', 6, 5),
      targetMood: feel('happy', 'Cuddled up', 6, 5),
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} cuddled up together.`,
    },
    // ---- doing things together
    boardGame: {
      label: 'Play a board game',
      duration: 60,
      tags: ['humor', 'play'],
      objects: TABLES,
      baseChance: 0.85,
      friendship: [4, 9],
      needs: { fun: 25, social: 15 },
      targetNeeds: { fun: 25, social: 15 },
      score: () => -4,
      mood: feel('playful', 'Game time', 6, 4),
      targetMood: feel('playful', 'Game time', 6, 4),
      failMood: feel('angry', 'Argued over the rules', -5, 3),
      targetFailMood: feel('angry', 'Argued over the rules', -5, 3),
      onSuccess: ({ world, actor, target, rng }) => {
        const [winner, loser] = rng.chance(0.5 + ((actor.skills.logic ?? 0) - (target.skills.logic ?? 0)) / 20) ? [actor, target] : [target, actor];
        adjustSkill(actor, 'logic', 0.2);
        addMoodlet(world, winner, feel('confident', 'Won the game', 4, 3));
        return `${actor.firstName} and ${target.firstName} played a game. ${winner.firstName} won.`;
      },
      failureText: ({ actor, target }) => `${actor.firstName} and ${target.firstName}'s game ended in a squabble over the rules.`,
    },
    shareMeal: {
      label: 'Share a meal',
      duration: 45,
      tags: ['food'],
      objects: TABLES,
      always: true,
      friendship: [3, 7],
      needs: { hunger: 30, social: 20 },
      targetNeeds: { hunger: 25, social: 15 },
      available: ({ actor, target }) => (actor.needs.hunger < 70 && target.needs.hunger < 85) || 'not hungry',
      score: () => -4,
      mood: feel('happy', 'Lovely meal together', 5, 4),
      targetMood: feel('happy', 'Lovely meal together', 5, 4),
      successText: ({ actor, target }) => `${actor.firstName} and ${target.firstName} shared a meal.`,
    },
    danceTogether: {
      label: 'Dance together',
      duration: 45,
      tags: ['play'],
      stages: ['teen', ...ADULTS],
      targetStages: ['teen', ...ADULTS],
      objects: ['danceFloor', 'lawn'],
      baseChance: 0.8,
      friendship: [3, 6],
      needs: { fun: 30, social: 20, energy: -8 },
      targetNeeds: { fun: 25, social: 15 },
      mood: feel('playful', 'Danced together', 7, 4),
      targetMood: feel('playful', 'Danced together', 7, 4),
      failMood: feel('embarrassed', 'Stepped on toes', -5, 3),
      targetFailMood: feel('uncomfortable', 'Sore toes', -3, 2),
      onSuccess: ({ actor, target }) => {
        if (notFamily({ actor, target }) && singleOrTogether({ actor, target }) && getRelationship(actor, target.id).romance > 10) adjustRelationship(actor, target, { romance: 4 });
        return `${actor.firstName} and ${target.firstName} danced together.`;
      },
    },
    // ---- family
    helpHomework: {
      label: 'Help with homework',
      duration: 60,
      tags: ['learning', 'family', 'kindness'],
      stages: ['teen', ...ADULTS],
      targetStages: YOUNG,
      objects: ['desk', 'diningTable', 'readingTable'],
      always: true,
      friendship: [4, 8],
      needs: { social: 15 },
      targetNeeds: { social: 15, fun: -5 },
      available: (ctx) => closeEnough(ctx, 10) || 'only for family and friends',
      mood: feel('happy', 'Helped with homework', 4, 4),
      targetMood: feel('focused', 'Got homework help', 6, 4),
      onSuccess: ({ world, actor, target }) => {
        adjustSkill(target, world.era.school?.skill ?? 'letters', 0.4);
        return `${actor.firstName} helped ${target.firstName} with ${world.era.school ? 'homework' : 'lessons'}.`;
      },
    },
    bedtimeStory: {
      label: 'Read a bedtime story',
      duration: 30,
      hours: [18, 24],
      tags: ['family', 'kindness', 'reading'],
      stages: ['teen', ...ADULTS],
      targetStages: ['child'],
      objects: ['bed', 'singleBed', 'pallet'],
      always: true,
      friendship: [5, 9],
      needs: { social: 10 },
      targetNeeds: { social: 20, energy: 8 },
      available: ({ actor, target }) => isFamily(actor, target) || 'only for your own family',
      mood: feel('happy', 'Bedtime story', 5, 4),
      targetMood: feel('calm', 'Bedtime story', 8, 8),
      successText: ({ actor, target }) => `${actor.firstName} told ${target.firstName} a bedtime story.`,
    },
    playWithChild: {
      label: 'Play tag',
      duration: 45,
      tags: ['play', 'family', 'humor'],
      targetStages: ['child'],
      always: true,
      friendship: [4, 8],
      needs: { fun: 25, energy: -8, social: 10 },
      targetNeeds: { fun: 35, social: 15, energy: -5 },
      available: (ctx) => closeEnough(ctx, 0) || 'they don’t know you',
      mood: feel('playful', 'Played with the kids', 6, 4),
      targetMood: feel('playful', 'Played tag', 8, 4),
      successText: ({ actor, target }) => `${actor.firstName} played tag with ${target.firstName}.`,
    },
    cuddleBaby: {
      label: 'Cuddle the baby',
      duration: 20,
      tags: ['family', 'kindness'],
      stages: ['teen', ...ADULTS],
      targetStages: ['baby'],
      always: true,
      friendship: [5, 10],
      needs: { social: 10 },
      targetNeeds: { social: 40, fun: 15 },
      available: (ctx) => closeEnough(ctx, 30) || 'only family and close friends',
      mood: feel('happy', 'Baby cuddles', 7, 4),
      targetMood: feel('happy', 'Cuddled', 8, 4),
      successText: ({ actor, target }) => `${actor.firstName} cuddled baby ${target.firstName}.`,
    },
    breakUp: {
      label: 'Break up',
      mood: feel('sad', 'Broke up', -15, 48),
      targetMood: feel('sad', 'Heartbroken', -25, 72),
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
      continueWhile: ({ actor, target }) => actor.partnerId === target.id || 'they are no longer together',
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
