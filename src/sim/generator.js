import { createCharacter } from './character.js';
import { setRelationship, adjustRelationship } from './relationships.js';
import { stageAgeRange, stageOf, ageInYears } from './lifeStages.js';
import { openJobs, assignJob } from './jobs.js';
import { distance } from './locations.js';
import { sleepCapacity } from './buildings/walls.js';
import { settlementOf } from './settlement.js';
import { hashString } from '../core/random.js';

/** A tiny founding village: 14 people, most of them able to work. */
const VILLAGE = [['couple', 'child'], ['couple', 'teen'], ['couple', 'child'], ['couple'], ['adult'], ['adult'], ['adult']];

/**
 * Populate a fresh world with households built from the era's data
 * (names, homes, jobs, life stages). Works for any era.
 */
export function populateWorld(world, { households = world.era.population.households, size = 'town' } = {}) {
  const { era, rng } = world;
  const usedSurnames = new Set();

  const village = size === 'village' ? VILLAGE : null;
  for (let i = 0; i < (village?.length ?? households); i++) {
    const surname = pickUnique(rng, era.names.surnames, usedSurnames);
    const household = world.addHousehold({
      id: world.newId('h'),
      name: surname,
      funds: Math.round(era.economy.startingFunds * rng.float(0.5, 1.6)),
      homeId: null,
      memberIds: [],
      inDebt: false,
    });
    household.homeId = createHome(world, household).id;
    buildFamily(world, household, village?.[i] ?? rng.weighted(era.population.compositions, (c) => c.weight).members);
    fitHome(world, household);
  }

  // Neighbours know each other a little; some are already friends.
  const people = world.livingCharacters().filter((c) => stageOf(world, c) !== 'baby');
  for (const c of people) {
    for (const other of rng.sample(people, 3)) {
      if (other.id === c.id || other.householdId === c.householdId) continue;
      adjustRelationship(c, other, { friendship: rng.int(-10, 45) });
    }
  }

  settlementOf(world);
  fillEssentialJobs(world, people);

  // Employment.
  for (const c of rng.shuffle(people)) {
    if (c.jobId) continue;
    const stage = stageOf(world, c);
    const wantsJob = stage === 'adult' ? 0.85 : stage === 'elder' && !era.retirement ? 0.6 : 0;
    if (!rng.chance(wantsJob)) continue;
    const options = openJobs(world, c);
    if (options.length) assignJob(world, c, rng.weighted(options, (j) => 1 + (c.skills[j.skill] ?? 0)));
  }
  for (const c of people) if (stageOf(world, c) === 'elder' && era.retirement && !c.jobId) c.retired = true;

  for (const c of world.livingCharacters()) c.lastStage = stageOf(world, c);
  world.log = [];
  world.record(`Welcome to ${era.settingName}, ${era.name}.`, { importance: 'major', kind: 'event' });
}

/** Farmers, builders and the like first, so a new town can sustain itself. */
function fillEssentialJobs(world, people) {
  const { era, rng } = world;
  const essential = era.jobs.filter((j) => j.essential);
  const pool = rng.shuffle(people.filter((c) => stageOf(world, c) === 'adult'));
  // One of each before a second of any; half the adults stay free for the rest.
  for (let round = 1; round <= 2; round++) {
    for (const job of essential) {
      if (job.essential < round || (round > 1 && pool.length <= people.length * 0.25)) continue;
      const i = pool.findIndex((c) => openJobs(world, c).includes(job));
      if (i >= 0) assignJob(world, pool.splice(i, 1)[0], job);
    }
  }
}

/** Free ground for a home, or null when the area is full. */
export function findHomeSpot(world, { gap = 10, tries = 120 } = {}) {
  const { area, lots } = world.era.homes;
  const others = [...world.locations.values()];
  if (lots) {
    const free = lots.map(([x, y]) => ({ x, y })).filter((s) => others.every((o) => o.structure || distance(o, s) > gap));
    return free.length ? world.rng.pick(free) : null;
  }
  for (let i = 0; i < tries; i++) {
    const spot = { x: world.rng.int(area.x[0], area.x[1]), y: world.rng.int(area.y[0], area.y[1]) };
    if (others.every((o) => distance(o, spot) > gap)) return spot;
  }
  return null;
}

function createHome(world, household) {
  const { era, rng } = world;
  const { area, labels } = era.homes;
  const others = [...world.locations.values()];
  let spot = realHome(world);
  if (spot) return addHome(world, household, spot, 'Residence');
  spot = { x: 50, y: 50 };
  for (let tries = 0; tries < 60; tries++) {
    spot = { x: rng.int(area.x[0], area.x[1]), y: rng.int(area.y[0], area.y[1]) };
    if (others.every((o) => distance(o, spot) > 10)) break;
  }
  return addHome(world, household, spot, rng.pick(labels));
}

/** A real house or apartment building nobody in the game lives in yet. */
function realHome(world) {
  const { sites } = world.era.homes;
  if (!sites) return null;
  const taken = new Set([...world.locations.values()].map((l) => l.structure?.id));
  const free = sites.filter((s) => !taken.has(s.structure.id));
  return free.length ? world.rng.pick(free) : findHomeSpot(world);
}

function addHome(world, household, spot, label) {
  const { era } = world;
  return world.addLocation({
    id: `home-${household.id}`,
    name: `${household.name} ${label}`,
    type: 'home',
    building: era.homes.building,
    icon: era.homes.icon,
    tags: ['home'],
    householdId: household.id,
    ...spot,
  });
}

/**
 * Eras may offer several home layouts (`homes.buildings`). Each household
 * gets one with a bed for everyone, chosen by a stable hash among those
 * that fit, so a couple may get a bungalow and a big family the house.
 */
function fitHome(world, household) {
  const { era } = world;
  const options = era.homes.buildings;
  if (!options?.length) return;
  const home = world.locations.get(household.homeId);
  const size = household.memberIds.length;
  const types = options.map((id) => era.buildings.types[id]);
  const fits = types.filter((t) => sleepCapacity(t) >= size);
  const pool = fits.length ? fits : [types.reduce((a, b) => (sleepCapacity(b) > sleepCapacity(a) ? b : a))];
  const type = pool[hashString(household.id) % pool.length];
  home.building = type.id;
  if (!home.structure) home.name = `${household.name} ${type.label}`;
}

/**
 * members: list of role codes:
 *   'adult' | 'elder' | 'child' | 'teen' | 'baby' — an independent person
 *   'couple' / 'elderCouple' — two partners
 * Children are linked to the first adult(s) in the household as parents.
 */
export function buildFamily(world, household, members) {
  const { era, rng } = world;
  const parents = [];

  const usedNames = new Set();
  const make = (stage, sex = rng.chance(0.5) ? 'female' : 'male') => {
    const [lo, hi] = stageAgeRange(era, stage);
    const c = createCharacter(world, {
      firstName: pickUnique(rng, era.names[sex], usedNames),
      lastName: household.name,
      sex,
      ageYears: rng.int(lo, Math.min(hi, lo + 25)),
      householdId: household.id,
      locationId: household.homeId,
      parentIds: ['child', 'teen', 'baby'].includes(stage) ? parents.map((p) => p.id) : [],
    });
    household.memberIds.push(c.id);
    return c;
  };

  for (const role of members) {
    if (role === 'couple' || role === 'elderCouple') {
      const stage = role === 'couple' ? 'adult' : 'elder';
      const a = make(stage, 'female');
      const b = make(stage, 'male');
      // Keep couples close in age, without pushing anyone out of their stage.
      const [lo, hi] = stageAgeRange(era, stage);
      const ageA = ageInYears(world, a);
      const targetAge = Math.min(hi, Math.max(lo + 1, ageA + rng.float(-4, 4)));
      b.birthDay += (ageInYears(world, b) - targetAge) * era.daysPerYear;
      b.lifespanYears = Math.max(b.lifespanYears, targetAge + 2);
      a.partnerId = b.id;
      b.partnerId = a.id;
      a.married = b.married = rng.chance(era.marriage?.marriedChance ?? 0.7);
      setRelationship(a, b, { friendship: rng.int(50, 85), romance: rng.int(55, 90) });
      if (stage === 'adult') parents.push(a, b);
    } else {
      const c = make(role);
      if (role === 'adult' && parents.length === 0) parents.push(c);
      else if (['child', 'teen', 'baby'].includes(role)) {
        for (const p of parents) {
          p.childIds.push(c.id);
          setRelationship(c, p, { friendship: rng.int(40, 80), romance: 0 });
        }
      }
    }
  }

  // Siblings.
  const kids = household.memberIds.map((id) => world.getCharacter(id)).filter((c) => c.parentIds.length);
  for (const a of kids) for (const b of kids) if (a.id < b.id) setRelationship(a, b, { friendship: rng.int(10, 60), romance: 0 });

  // Parents must be old enough for their children.
  for (const kid of kids) {
    for (const p of parents) {
      const gap = ageInYears(world, p) - ageInYears(world, kid);
      const minGap = era.lifeStages.find((s) => s.id === 'adult').from;
      if (gap < minGap) p.birthDay -= (minGap - gap + rng.int(0, 6)) * era.daysPerYear;
      if (p.lifespanYears < ageInYears(world, p) + 3) p.lifespanYears = ageInYears(world, p) + rng.int(5, 20);
    }
  }
}

function pickUnique(rng, pool, used) {
  const free = pool.filter((n) => !used.has(n));
  const name = rng.pick(free.length ? free : pool);
  used.add(name);
  return name;
}
