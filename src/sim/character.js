import { createNeeds } from './needs.js';
import { pickTraits } from './traits.js';

/**
 * Characters are plain serializable objects; functions in sim/ operate on
 * them. `controller` decides who picks their next action: 'ai' or 'player'.
 * Taking over a character is nothing more than flipping that field.
 */
export function createCharacter(world, spec) {
  const { era, rng, clock } = world;
  const ageYears = spec.ageYears ?? 0;
  const birthDay = clock.minutes / 1440 - ageYears * era.daysPerYear - rng.float(0, spec.ageYears ? era.daysPerYear * 0.9 : 0);

  const skills = Object.fromEntries(Object.keys(era.skills).map((id) => [id, 0]));
  // Older characters start with some life experience.
  const experience = Math.min(ageYears / 12, 4);
  for (const id of Object.keys(skills)) skills[id] = round1(Math.max(0, rng.float(-1, 1) + experience * rng.float(0.2, 1)));

  const character = {
    id: world.newId('c'),
    firstName: spec.firstName,
    lastName: spec.lastName,
    sex: spec.sex,
    birthDay,
    lifespanYears: spec.lifespanYears ?? Math.max(ageYears + 2, rng.gaussian(era.lifespan.mean, era.lifespan.sd)),
    traits: spec.traits ?? pickTraits(rng, era.traits, 3),
    needs: createNeeds(rng),
    skills,
    householdId: spec.householdId ?? null,
    locationId: spec.locationId ?? null,
    jobId: null,
    retired: false,
    relationships: {},
    partnerId: null,
    married: false,
    parentIds: spec.parentIds ?? [],
    childIds: [],
    activity: null,
    lastActionId: null,
    lastWorkDay: -1,
    lastSchoolDay: -1,
    controller: 'ai',
    queue: [],
    position: null,
    carrying: null,
    memories: [],
    moodlets: [],
    pregnancy: null,
    starvingMinutes: 0,
    alive: true,
    diedOnDay: null,
    causeOfDeath: null,
  };
  return world.addCharacter(character);
}

export function fullName(c) {
  return `${c.firstName} ${c.lastName}`;
}

export function pronoun(c) {
  return c.sex === 'female' ? 'she' : 'he';
}

export function possessive(c) {
  return c.sex === 'female' ? 'her' : 'his';
}

/** Remember a significant life event (shown in the inspector). */
export function remember(world, character, text) {
  character.memories.unshift({ day: world.clock.day, year: world.clock.year, text });
  if (character.memories.length > 30) character.memories.length = 30;
}

export function adjustSkill(character, skillId, amount) {
  if (!skillId || !(skillId in character.skills)) return;
  character.skills[skillId] = round1(Math.min(10, Math.max(0, character.skills[skillId] + amount)), 2);
}

function round1(n, digits = 1) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
