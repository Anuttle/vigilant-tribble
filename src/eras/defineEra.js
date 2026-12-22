import { CORE_ACTIONS } from '../sim/actions/library.js';
import { BASE_TRAITS } from '../sim/traits.js';
import { STAGE_ORDER } from '../sim/lifeStages.js';
import { buildCatalog, DEFAULT_CATALOG } from '../sim/buildings/index.js';

/**
 * An era is a data bundle plugged into the shared engine: places, jobs,
 * names, actions, traits, random events, and tuning numbers. defineEra()
 * fills in defaults, merges shared content, builds lookup tables and
 * validates the result so mistakes surface at load time, not mid-game.
 *
 * Minimal era: see docs in README ("Adding an era").
 */
const DEFAULTS = {
  daysPerYear: 28,
  travel: { minutesPerUnit: 0.8, minimum: 10, mode: 'walking' },
  needDecay: {},
  traits: {},
  events: [],
  systems: [],
  school: null,
  retirement: false,
  starvationDays: 3,
  marriage: { marriedChance: 0.7, takeSurname: false, childSurname: 'father' },
  population: {
    households: 10,
    compositions: [
      { weight: 3, members: ['couple', 'child', 'child'] },
      { weight: 2, members: ['couple', 'baby'] },
      { weight: 2, members: ['couple', 'teen', 'child'] },
      { weight: 3, members: ['adult'] },
      { weight: 2, members: ['couple'] },
      { weight: 1, members: ['adult', 'child'] },
      { weight: 1, members: ['elderCouple'] },
      { weight: 1, members: ['elder'] },
    ],
  },
};

export function defineEra(spec) {
  const era = {
    ...DEFAULTS,
    ...spec,
    travel: { ...DEFAULTS.travel, ...spec.travel },
    marriage: { ...DEFAULTS.marriage, ...spec.marriage },
    population: { ...DEFAULTS.population, ...spec.population },
  };

  era.traits = { ...BASE_TRAITS, ...spec.traits };
  era.actions = [...CORE_ACTIONS, ...spec.actions];
  era.actionsById = Object.fromEntries(era.actions.map((a) => [a.id, a]));
  era.jobs = spec.jobs.map((job) => ({ minAge: 18, slots: 2, days: [0, 1, 2, 3, 4], ...job }));
  era.jobsById = Object.fromEntries(era.jobs.map((j) => [j.id, j]));
  era.locationsById = Object.fromEntries(era.locations.map((l) => [l.id, l]));
  era.formatMoney = makeMoneyFormatter(era.currency);
  // Building types (floor plans + furniture) are shared; eras may add more.
  era.buildings = spec.buildingTypes || spec.furniture ? buildCatalog(spec.buildingTypes, spec.furniture) : DEFAULT_CATALOG;

  validateEra(era);
  return era;
}

function makeMoneyFormatter({ symbol, suffix = false, decimals = 0 }) {
  return (amount) => {
    const value = Math.round(amount * 10 ** decimals) / 10 ** decimals;
    const text = value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return suffix ? `${text}${symbol}` : `${symbol}${text}`;
  };
}

export function validateEra(era) {
  const problems = [];
  const required = ['id', 'name', 'settingName', 'startYear', 'lifeStages', 'lifespan', 'names', 'locations', 'jobs', 'actions', 'skills', 'currency', 'economy', 'homes', 'fertility'];
  for (const key of required) if (era[key] == null) problems.push(`missing "${key}"`);

  const ids = new Set();
  for (const a of era.actions) {
    if (!a.id) problems.push(`action without id: ${a.label}`);
    if (ids.has(a.id)) problems.push(`duplicate action id "${a.id}"`);
    ids.add(a.id);
  }
  const stageIds = era.lifeStages?.map((s) => s.id) ?? [];
  if (stageIds.join() !== STAGE_ORDER.join()) problems.push(`lifeStages must be ${STAGE_ORDER.join(', ')}`);

  for (const job of era.jobs ?? []) {
    if (!era.locationsById[job.locationId]) problems.push(`job "${job.id}" has unknown location "${job.locationId}"`);
    if (job.skill && !(job.skill in era.skills)) problems.push(`job "${job.id}" uses unknown skill "${job.skill}"`);
  }
  if (era.school && !era.locationsById[era.school.locationId]) problems.push('school location not found');

  // Buildings: every place is a known type, and every job's station exists there.
  const types = era.buildings?.types ?? {};
  if (era.homes && !types[era.homes.building]) problems.push(`homes use unknown building type "${era.homes.building}"`);
  for (const id of era.homes?.buildings ?? []) {
    if (!types[id]) problems.push(`homes use unknown building type "${id}"`);
    else if (types[id].category !== 'home') problems.push(`home building "${id}" is not a home`);
  }
  for (const loc of era.locations ?? []) {
    if (!types[loc.building]) problems.push(`location "${loc.id}" has unknown building type "${loc.building}"`);
  }
  for (const job of era.jobs ?? []) {
    const type = types[era.locationsById[job.locationId]?.building];
    if (!type || job.trips) continue; // trip jobs have no fixed station
    const staffed = type.rooms.flatMap((r) => r.furniture).filter((p) => p.def.staff);
    if (!staffed.length) problems.push(`job "${job.id}": building "${type.id}" has no work stations`);
    if (job.station && !staffed.some((p) => p.kind === job.station)) {
      problems.push(`job "${job.id}": station "${job.station}" is not in building "${type.id}"`);
    }
  }

  // Every location tag an action relies on must exist somewhere.
  const special = new Set(['here', 'home', 'work', 'school', 'target']);
  const tags = new Set(era.locations.flatMap((l) => l.tags ?? []));
  for (const a of era.actions) {
    if (typeof a.where !== 'function' && !a.optionalPlace && !special.has(a.where) && !tags.has(a.where)) problems.push(`action "${a.id}" needs a location tagged "${a.where}"`);
    for (const skill of Object.keys(a.skills ?? {})) if (!(skill in era.skills)) problems.push(`action "${a.id}" uses unknown skill "${skill}"`);
    for (const kind of a.objects ?? []) if (!era.buildings.furniture[kind]) problems.push(`action "${a.id}" uses unknown object "${kind}"`);
  }
  // Basic groceries are part of household upkeep: nobody should starve just
  // because they're broke. Require a free meal every non-baby can make.
  for (const stage of ['child', 'teen', 'adult', 'elder']) {
    const freeMeal = era.actions.some((a) => a.tags.includes('food') && a.cost === 0 && a.stages.includes(stage) && !a.hours);
    if (!freeMeal) problems.push(`no free, always-available food action for stage "${stage}"`);
  }
  for (const [name, list] of Object.entries(era.names ?? {})) if (!list?.length) problems.push(`names.${name} is empty`);

  if (problems.length) throw new Error(`Era "${era.id}" is invalid:\n  - ${problems.join('\n  - ')}`);
}
