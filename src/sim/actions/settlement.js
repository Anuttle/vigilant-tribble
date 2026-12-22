import { defineAction, feel, ADULTS } from './library.js';
import { fullName, adjustSkill } from '../character.js';
import { jobOf, locationsWithTag, distance } from '../locations.js';
import { isShiftTime, hourlyPay } from '../jobs.js';
import { workDrive } from '../drive.js';
import { workMultiplier, addMoodlet } from '../mood.js';
import { adjustRelationship } from '../relationships.js';
import { addStock, advanceProject, settlementOf, RESOURCES } from '../settlement.js';
import { hashString } from '../../core/random.js';

/**
 * What people do for the town: gather wood, stone and food and haul them to
 * storage, build, patrol, explore, and meet around the fire at night. Jobs
 * with `trips: true` are made of these trips instead of one long shift at a
 * work station. Both eras share all of it; they only rename things.
 */
const WORKERS = ['teen', 'adult', 'elder'];

const onDuty = (world, actor, role) => {
  const job = jobOf(world, actor);
  return Boolean(job?.trips && job.role === role && isShiftTime(world, job));
};

/** Off-duty people can pitch in by daylight (mostly when you tell them to). */
const mayHelp = (ctx, role) => onDuty(ctx.world, ctx.actor, role) || ctx.clock.isWithin([6, 20]) || 'too dark to work';

const dutyScore = (ctx, role, base = 46) => {
  if (!onDuty(ctx.world, ctx.actor, role)) return -14;
  return (ctx.actor.needs.energy < 20 ? 10 : base) + (workDrive(ctx.world, ctx.actor) - 50) / 5;
};

/** Pay for time worked: the job's wage, or a labourer's share for helpers. */
function payFor(ctx, minutes) {
  const { world, actor, household } = ctx;
  const job = jobOf(world, actor);
  const lowest = Math.min(...world.era.jobs.map((j) => j.wage));
  const rate = job?.trips ? hourlyPay(job, actor) : lowest * 0.6;
  if (household) household.funds += (rate * minutes * workMultiplier(actor)) / 60;
  if (job?.trips) {
    adjustSkill(actor, job.skill, (0.6 * minutes) / 480);
    actor.lastWorkDay = world.clock.day;
  }
}

function gatherAction({ id, label, role, kind, where, amount, icon, pose, tool, prop, done, ...rest }) {
  return defineAction({
    id,
    label,
    category: 'work',
    tags: ['outdoors', 'gather'],
    where,
    duration: 70,
    stages: WORKERS,
    icon,
    pose,
    tool,
    needs: { energy: -6, fun: -3, hygiene: -6 },
    available: (ctx) => (ctx.actor.carrying ? 'hands are full' : mayHelp(ctx, role)),
    score: (ctx) => dutyScore(ctx, role),
    complete: (ctx) => {
      ctx.actor.carrying = { kind, amount: amount + (ctx.rng.chance(0.25) ? 1 : 0), prop, minutes: 70 };
      return done(ctx);
    },
    ...rest,
  });
}

export function settlementActions({
  chop = 'Chop wood',
  mine = 'Cut stone',
  farm = 'Work the crops',
  build = 'Build',
  saw = 'Saw planks',
  patrol = 'Patrol the town',
  explore = 'Explore the wilds',
  campfire = 'Gather round the campfire',
  festival = 'Celebrate the festival',
} = {}) {
  return [
    gatherAction({
      id: 'chopWood', label: chop, role: 'lumberjack', kind: 'wood', where: 'timber', amount: 4,
      icon: '🪓', pose: 'chop', tool: 'axe', prop: 'logs', done: ({ actor }) => `${actor.firstName} felled a tree and shouldered the logs.`,
    }),
    gatherAction({
      id: 'mineStone', label: mine, role: 'quarryman', kind: 'stone', where: 'quarry', amount: 4,
      icon: '⛏️', pose: 'chop', tool: 'pick', prop: 'stone', done: ({ actor }) => `${actor.firstName} broke a load of stone loose.`,
    }),
    gatherAction({
      id: 'farmCrops', label: farm, role: 'farmer', kind: 'food', where: 'farm', amount: 5,
      icon: '🌾', pose: 'harvest', tool: 'hoe', prop: 'crate', done: ({ actor }) => `${actor.firstName} filled a crate from the fields.`,
    }),
    defineAction({
      id: 'deliver', label: 'Haul it to storage', category: 'work', tags: ['outdoors'], where: 'storage', duration: 10,
      stages: WORKERS, icon: '📦', pose: 'work',
      available: ({ actor }) => Boolean(actor.carrying) || 'nothing to deliver',
      score: () => 90,
      complete: (ctx) => {
        const { actor, world } = ctx;
        const load = actor.carrying;
        actor.carrying = null;
        addStock(world, load.kind, load.amount);
        payFor(ctx, load.minutes + 60);
        world.bus.emit('delivered', { characterId: actor.id, kind: load.kind, amount: load.amount });
        return `${RESOURCES[load.kind].icon} ${actor.firstName} delivered ${load.amount} ${load.kind}.`;
      },
    }),
    defineAction({
      id: 'sawPlanks', label: saw, category: 'work', tags: ['outdoors'], where: 'sawmill', duration: 120, stages: WORKERS,
      icon: '🪚', pose: 'work', tool: 'hammer', needs: { energy: -9, fun: -5, hygiene: -8 },
      available: (ctx) => mayHelp(ctx, 'sawyer'),
      score: (ctx) => dutyScore(ctx, 'sawyer'),
      complete: (ctx) => {
        addStock(ctx.world, 'wood', 2);
        payFor(ctx, 120);
        return `${ctx.actor.firstName} sawed logs into planks (+2 wood).`;
      },
    }),
    defineAction({
      id: 'build', label: build, category: 'work', tags: ['outdoors'], where: 'site', optionalPlace: true, outside: true, duration: 60, stages: WORKERS,
      icon: '🔨', pose: 'work', tool: 'hammer', needs: { energy: -6, fun: -1, hygiene: -5 },
      available: (ctx) => (settlementOf(ctx.world).project ? mayHelp(ctx, 'builder') : 'nothing to build right now'),
      continueWhile: ({ world }) => Boolean(settlementOf(world).project) || 'the building is finished',
      score: (ctx) => dutyScore(ctx, 'builder', 52),
      onProgress: (ctx, minutes) => {
        payFor(ctx, minutes);
        const project = settlementOf(ctx.world).project;
        // The site may change under the builder; only work on what's here.
        if (project?.locationId === ctx.actor.locationId) advanceProject(ctx.world, minutes * workMultiplier(ctx.actor), ctx.actor);
      },
    }),
    // Builders between projects fetch their own timber.
    defineAction({
      id: 'fetchTimber', label: 'Fetch building timber', category: 'work', tags: ['outdoors', 'gather'], where: 'timber', duration: 90, stages: WORKERS,
      icon: '🪓', pose: 'chop', tool: 'axe', needs: { energy: -7, fun: -3, hygiene: -6 }, 
      available: (ctx) => (ctx.actor.carrying ? 'hands are full' : onDuty(ctx.world, ctx.actor, 'builder') || 'a builder’s job'),
      score: (ctx) => (settlementOf(ctx.world).project ? -20 : dutyScore(ctx, 'builder', 40)),
      complete: ({ actor }) => {
        actor.carrying = { kind: 'wood', amount: 3, prop: 'logs', minutes: 90 };
      },
    }),
    defineAction({
      id: 'patrol', label: patrol, category: 'work', tags: ['outdoors'], duration: 20, stages: WORKERS, where: patrolStop, outside: true,
      icon: '🛡️', pose: 'guard', needs: { energy: -2, fun: -1, social: 4 },
      available: (ctx) => mayHelp(ctx, 'guard'),
      score: (ctx) => dutyScore(ctx, 'guard') + 4,
      complete: (ctx) => {
        payFor(ctx, 40);
        for (const c of ctx.world.charactersAt(ctx.actor.locationId)) {
          if (c.id !== ctx.actor.id && ctx.rng.chance(0.2)) addMoodlet(ctx.world, c, feel('calm', 'Safe with the watch about', 3, 4));
        }
      },
    }),
    defineAction({
      id: 'explore', label: explore, category: 'work', tags: ['outdoors'], duration: 80, stages: WORKERS, where: wildStop, outside: true,
      icon: '🧭', pose: 'look', needs: { energy: -7, fun: 8, hygiene: -5 },
      available: (ctx) => (ctx.actor.carrying ? 'hands are full' : mayHelp(ctx, 'explorer')),
      score: (ctx) => dutyScore(ctx, 'explorer'),
      complete: (ctx) => payFor(ctx, 80),
      outcomes: [
        { chance: 0.35, text: ({ actor }) => `🫐 ${actor.firstName} found a thicket of ripe berries.`, mood: feel('happy', 'Berry haul', 4, 4), apply: ({ actor }) => void (actor.carrying = { kind: 'food', amount: 4, prop: 'crate', minutes: 40 }) },
        { chance: 0.25, text: ({ actor }) => `🪨 ${actor.firstName} found good loose stone.`, apply: ({ actor }) => void (actor.carrying = { kind: 'stone', amount: 3, prop: 'stone', minutes: 40 }) },
        {
          chance: 0.12,
          mood: feel('inspired', 'Discovered something wonderful', 10, 12),
          apply: (ctx) => ({ text: `🗺️ ${fullName(ctx.actor)} discovered ${ctx.rng.pick(['a hidden spring', 'an old carved stone', 'a cave behind the falls', 'a meadow of rare flowers', 'fossils in the rock'])}.`, importance: 'major', kind: 'discovery' }),
        },
        { chance: 0.15, text: ({ actor }) => `${actor.firstName} took a wrong turn in the brambles.`, mood: feel('uncomfortable', 'Scratched by brambles', -4, 4) },
      ],
    }),
    defineAction({
      id: 'campfire', label: campfire, category: 'social', tags: ['outdoors'], where: 'gathering', hours: [18, 1], duration: 80,
      icon: '💬', pose: 'sit', needs: { social: 40, fun: 34, energy: 4 },
      available: (ctx) => ctx.stage !== 'child' || ctx.clock.isWithin([18, 22]) || 'past bedtime',
      score: ({ actor, clock }) => (actor.needs.energy < 25 ? -12 : clock.hour >= 19 || clock.hour < 1 ? 15 : 8),
      onStart: (ctx) => {
        const vibe = ctx.actor.needs.energy < 30 ? 'doze' : ctx.rng.pick(['chat', 'chat', 'music', 'trade', 'story']);
        ctx.actor.activity.progress.vibe = vibe;
      },
      complete: (ctx) => {
        const { world, actor, rng } = ctx;
        const circle = world.charactersAt(actor.locationId).filter((c) => c.id !== actor.id && c.activity?.actionId === 'campfire');
        if (!circle.length) return undefined;
        const friend = rng.pick(circle);
        adjustRelationship(actor, friend, { friendship: rng.int(4, 9) });
        addMoodlet(world, actor, feel('happy', 'Warm evening by the fire', 6, 8));
        return `🔥 ${actor.firstName} and ${friend.firstName} ${rng.pick(['swapped stories', 'sang together', 'traded trinkets', 'laughed until late'])} by the fire.`;
      },
    }),
    defineAction({
      id: 'festival', label: festival, category: 'social', tags: ['outdoors'], where: 'gathering', duration: 60,
      icon: '🎉', pose: 'dance', needs: { social: 35, fun: 50, energy: -5, hunger: 12 },
      available: ({ world, clock }) => {
        const f = settlementOf(world).festival;
        return Boolean(f && clock.minutes >= f.from && clock.minutes < f.until) || 'no festival right now';
      },
      score: ({ actor }) => (actor.needs.energy < 12 ? 0 : 85),
      mood: feel('playful', 'What a festival!', 10, 14),
    }),
    defineAction({
      id: 'visitCrater', label: 'Marvel at the crater', tags: ['outdoors', 'learning'], where: 'crater', optionalPlace: true, duration: 40,
      icon: '☄️', pose: 'look', needs: { fun: 28, social: 8 },
      available: ({ actor, clock }) => (clock.isWithin([6, 21]) ? actor.sawCrater !== true || 'seen it already' : 'too dark'),
      score: ({ stage }) => (ADULTS.includes(stage) ? 14 : 20),
      mood: feel('inspired', 'Saw a fallen star', 7, 10),
      complete: ({ actor }) => {
        actor.sawCrater = true;
        return `☄️ ${actor.firstName} stood at the rim of the crater, amazed.`;
      },
    }),
  ];
}

const stopIndex = (world, actor, n, minutes) => hashString(`${actor.id}:${Math.floor(world.clock.minutes / minutes)}`) % n;

/** Guards walk from landmark to landmark; the stop changes every half hour. */
function patrolStop(world, actor) {
  const stops = [...world.locations.values()].filter((l) => l.type !== 'home' && l.type !== 'site' && l.id !== actor.locationId);
  const here = world.locations.get(actor.locationId);
  if (!here || !stops.length) return stops[0]?.id ?? null;
  // Prefer nearby stops, so a patrol reads as a walk around town.
  stops.sort((a, b) => distance(here, a) - distance(here, b));
  return stops[stopIndex(world, actor, Math.min(4, stops.length), 30)].id;
}

/** Explorers head for the edges: woods, quarry, farm, craters, riverbanks. */
function wildStop(world, actor) {
  const wild = ['timber', 'quarry', 'crater', 'outdoors', 'farm'].flatMap((tag) => locationsWithTag(world, tag));
  const stops = [...new Set(wild)].filter((l) => l.id !== actor.locationId);
  return stops.length ? stops[stopIndex(world, actor, stops.length, 90)].id : null;
}

/**
 * The town's working roles. `wage` scales to the era; `places` says which
 * location each is based at. `essential` roles are filled first, so every
 * new town can feed and build itself.
 */
export function settlementJobs({ wage, skills, places, titles = {}, hours = [7, 17], days = [0, 1, 2, 3, 4, 5], minAge = 16 }) {
  const role = (id, title, locationId, factor, skill, opts = {}) => ({
    id, role: id, title: titles[id] ?? title, locationId, wage: Math.round(wage * factor * 100) / 100, skill, hours, days, minAge, trips: true, slots: 2, essential: 1, ...opts,
  });
  return [
    role('farmer', 'Farmer', places.farm, 1, skills.farm, { slots: 4, essential: 2 }),
    role('lumberjack', 'Lumberjack', places.timber, 1, skills.strength, { slots: 3, essential: 2 }),
    role('quarryman', 'Quarry Worker', places.quarry, 1.1, skills.strength, { essential: 2 }),
    role('builder', 'Builder', places.storage, 1.3, skills.strength, { slots: 3, essential: 2 }),
    role('explorer', 'Explorer', places.gathering, 1.1, skills.wits),
    role('guard', 'Guard', places.gathering, 1.2, skills.strength, { hours: [10, 20], days: [0, 1, 2, 3, 4, 5, 6] }),
    role('sawyer', 'Sawyer', places.sawmill, 1.1, skills.strength, { slots: 1, essential: 0 }),
  ];
}

