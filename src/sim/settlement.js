import { fullName, remember } from './character.js';
import { stageOf } from './lifeStages.js';
import { cancelActivity } from './actions/engine.js';
import { addMoodlet, feel } from './mood.js';
import { moveIntoHousehold } from './family.js';
import { sleepCapacity } from './buildings/walls.js';
import { findHomeSpot, buildFamily } from './generator.js';

/**
 * The town as a whole: a shared stock of wood, stone and food, and the
 * building projects paid for with it. Workers fill the stock one trip at a
 * time (see actions/settlement.js), builders turn it into new homes and
 * bigger buildings, and new homes bring new people.
 *
 * Everything lives on `world.settlement` as plain data, shared by all eras.
 * `version` goes up whenever a place appears or changes, so renderers know
 * when to redraw.
 */
export const RESOURCES = {
  wood: { label: 'Wood', icon: '🪵' },
  stone: { label: 'Stone', icon: '🪨' },
  food: { label: 'Food', icon: '🧺' },
};

const DEFAULT_GROWTH = {
  maxPopulation: 46,
  maxLevel: 2,
  start: { wood: 24, stone: 14, food: 40 },
  homeCost: { wood: 24, stone: 14 },
  upgradeCost: { wood: 18, stone: 16 },
  /** Builder-minutes a project takes. */
  homeWork: 700,
  upgradeWork: 600,
  foodPerPerson: 0.5,
  /** What the storehouse can hold of each resource. */
  storage: 240,
};

export function growthOf(world) {
  return { ...DEFAULT_GROWTH, ...world.era.growth };
}

/** The settlement's data, created on first use (older saves have none). */
export function settlementOf(world) {
  world.settlement ??= {
    stock: { ...growthOf(world).start },
    project: null,
    built: 0,
    version: 1,
    weather: null,
    festival: null,
    craters: 0,
  };
  return world.settlement;
}

export function touchPlaces(world) {
  settlementOf(world).version += 1;
}

export function addStock(world, kind, amount) {
  const { stock } = settlementOf(world);
  stock[kind] = Math.min(growthOf(world).storage, Math.max(0, Math.round((stock[kind] + amount) * 10) / 10));
}

/** 0..1 how far along the current building project is. */
export function projectProgress(project) {
  return project ? Math.min(1, project.done / project.work) : 0;
}

const affordable = (stock, cost) => Object.entries(cost).every(([kind, n]) => stock[kind] >= n);

/** Start the next project once the stock can pay for it. */
export function planProject(world) {
  const s = settlementOf(world);
  if (s.project) return null;
  const growth = growthOf(world);
  const population = world.livingCharacters().length;
  // Every third project improves an old home, so the town grows up as well as out.
  if (s.built % 3 === 2 && affordable(s.stock, growth.upgradeCost)) {
    const upgrade = startUpgrade(world, growth);
    if (upgrade) return upgrade;
  }
  if (population < growth.maxPopulation && s.stock.food >= population * growth.foodPerPerson && affordable(s.stock, growth.homeCost)) {
    const spot = findHomeSpot(world);
    if (spot) return startHome(world, spot, growth);
  }
  if (affordable(s.stock, growth.upgradeCost)) return startUpgrade(world, growth);
  return null;
}

function pay(world, cost) {
  for (const [kind, n] of Object.entries(cost)) addStock(world, kind, -n);
}

function startHome(world, spot, growth) {
  const { era, rng } = world;
  const s = settlementOf(world);
  const options = era.homes.buildings ?? [era.homes.building];
  const building = rng.pick(options);
  const label = era.buildings.types[building].label;
  pay(world, growth.homeCost);
  const site = world.addLocation({
    id: world.newId('site'),
    name: `New ${label}`,
    type: 'site',
    building: 'site',
    future: building,
    icon: '🏗️',
    tags: ['site'],
    ...spot,
  });
  s.project = { kind: 'home', locationId: site.id, building, label, work: growth.homeWork, done: 0 };
  touchPlaces(world);
  world.record(`🏗️ Work began on a new ${label.toLowerCase()}.`, { importance: 'major', kind: 'building' });
  return s.project;
}

function startUpgrade(world, growth) {
  const s = settlementOf(world);
  const types = world.era.buildings.types;
  const candidates = [...world.locations.values()].filter(
    (l) => l.type === 'home' && !l.structure && (l.level ?? 1) < growth.maxLevel && types[l.building]?.exterior && residents(world, l).length,
  );
  if (!candidates.length) return null;
  const home = world.rng.pick(candidates);
  pay(world, growth.upgradeCost);
  home.tags = [...new Set([...home.tags, 'site'])];
  s.project = { kind: 'upgrade', locationId: home.id, building: home.building, label: home.name, work: growth.upgradeWork, done: 0 };
  touchPlaces(world);
  world.record(`🏗️ Builders started adding a storey to ${home.name}.`, { importance: 'major', kind: 'building' });
  return s.project;
}

function residents(world, home) {
  return world.livingCharacters().filter((c) => c.householdId === home.householdId);
}

/** Builder-minutes put into the current project; finishes it when done. */
export function advanceProject(world, minutes, builder) {
  const s = settlementOf(world);
  if (!s.project) return false;
  s.project.done += minutes;
  s.project.lastBuilderId = builder?.id ?? s.project.lastBuilderId;
  if (s.project.done < s.project.work) return false;
  finishProject(world);
  return true;
}

function finishProject(world) {
  const s = settlementOf(world);
  const { project } = s;
  const builder = world.getCharacter(project.lastBuilderId);
  const place = world.locations.get(project.locationId);
  s.project = null;
  s.built += 1;
  place.builtDay = world.clock.day;
  place.tags = place.tags.filter((t) => t !== 'site');
  // The scaffolding is gone, so nobody can still be standing on it.
  for (const c of world.livingCharacters()) if (c.locationId === place.id && c.activity?.spot) c.activity.spot = null;
  const who = builder ? fullName(builder) : 'The builders';
  if (project.kind === 'home') {
    openHome(world, place, project);
    world.record(`🏠 ${who} built a new ${project.label}: ${place.name}.`, { characters: [builder?.id].filter(Boolean), importance: 'major', kind: 'building' });
  } else {
    place.level = (place.level ?? 1) + 1;
    world.record(`🏘️ ${who} finished a new storey on ${place.name}.`, { characters: [builder?.id].filter(Boolean), importance: 'major', kind: 'building' });
    for (const c of residents(world, place)) addMoodlet(world, c, feel('happy', 'More room at home', 8, 24));
  }
  if (builder) {
    addMoodlet(world, builder, feel('confident', 'Built something to last', 10, 24));
    remember(world, builder, project.kind === 'home' ? `Built ${place.name}.` : `Added a storey to ${place.name}.`);
  }
  touchPlaces(world);
  world.bus.emit('built', { locationId: place.id, kind: project.kind });
}

/** Turn a finished site into a home and give it a family. */
function openHome(world, place, project) {
  const { era, rng } = world;
  const mover = grownChild(world);
  const surname = mover?.lastName ?? rng.pick(unusedSurnames(world));
  const household = world.addHousehold({
    id: world.newId('h'),
    name: surname,
    funds: Math.round(era.economy.startingFunds * rng.float(0.5, 1.2)),
    homeId: place.id,
    memberIds: [],
    inDebt: false,
  });
  delete place.future;
  Object.assign(place, {
    type: 'home',
    building: project.building,
    icon: era.homes.icon,
    name: `${surname} ${project.label}`,
    householdId: household.id,
    tags: ['home'],
  });

  if (mover) {
    const partner = world.getCharacter(mover.partnerId);
    const together = partner?.alive && partner.householdId === mover.householdId;
    moveIntoHousehold(world, mover, household.id);
    if (together) moveIntoHousehold(world, partner, household.id);
    addMoodlet(world, mover, feel('confident', 'A place of my own', 12, 48));
    remember(world, mover, `Moved into ${place.name}.`);
    world.record(`${fullName(mover)} left the family home for ${place.name}.`, { characters: [mover.id], importance: 'major', kind: 'family' });
    return;
  }
  const beds = sleepCapacity(era.buildings.types[project.building]);
  const size = (members) => members.reduce((n, m) => n + (/couple/i.test(m) ? 2 : 1), 0);
  const fits = era.population.compositions.filter((c) => size(c.members) <= beds);
  const { members } = rng.weighted(fits.length ? fits : era.population.compositions, (c) => c.weight);
  buildFamily(world, household, members);
  const people = household.memberIds.map((id) => world.getCharacter(id));
  for (const c of people) {
    c.lastStage = stageOf(world, c);
    if (c.lastStage === 'elder' && era.retirement) c.retired = true;
    addMoodlet(world, c, feel('happy', 'A new home', 10, 48));
  }
  const text = people.length === 1 ? `${fullName(people[0])} moved to ${era.settingName}` : `The ${surname} family (${people.length}) moved to ${era.settingName}`;
  world.record(`🧳 ${text}.`, { characters: people.map((c) => c.id), importance: 'major', kind: 'family' });
}

/** An adult still living with a parent, ready for a place of their own. */
function grownChild(world) {
  return world.livingCharacters().find(
    (c) =>
      c.controller !== 'player' &&
      stageOf(world, c) === 'adult' &&
      c.parentIds.some((id) => {
        const p = world.getCharacter(id);
        return p?.alive && p.householdId === c.householdId && ['adult', 'elder'].includes(stageOf(world, p));
      }),
  );
}

function unusedSurnames(world) {
  const used = new Set([...world.households.values()].filter((h) => h.memberIds.length).map((h) => h.name));
  const free = world.era.names.surnames.filter((n) => !used.has(n));
  return free.length ? free : world.era.names.surnames;
}

/** People keep a location even when a place is taken away. */
export function removePlace(world, id) {
  const fallback = [...world.locations.values()].find((l) => l.tags?.includes('gathering')) ?? [...world.locations.values()][0];
  for (const c of world.livingCharacters()) {
    if (c.locationId === id || c.activity?.destination === id || c.activity?.from === id) {
      cancelActivity(world, c);
      if (c.locationId === id) c.locationId = fallback.id;
    }
  }
  world.locations.delete(id);
  touchPlaces(world);
}

/** How ready for work someone feels, 0..100: energy, mood and temperament. */
export { workDrive } from './drive.js';

export const settlementSystem = {
  name: 'settlement',
  onHour(world) {
    settlementOf(world);
    planProject(world);
  },
  onNewDay(world) {
    const s = settlementOf(world);
    const { foodPerPerson } = growthOf(world);
    const people = world.livingCharacters();
    const need = people.length * foodPerPerson;
    const short = s.stock.food < need;
    addStock(world, 'food', -need);
    if (short && !s.shortage) {
      for (const c of people) addMoodlet(world, c, feel('tense', 'The food stores are bare', -5, 24));
      world.record('🥣 The town’s food stores ran empty. Everyone hopes for a better harvest.', { importance: 'major', kind: 'event' });
    }
    s.shortage = short;
  },
};
