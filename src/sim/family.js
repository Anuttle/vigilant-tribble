import { createCharacter, fullName, remember } from './character.js';
import { setRelationship } from './relationships.js';
import { stageOf, ageInYears } from './lifeStages.js';

/** Partnerships, marriage, households and babies: shared across eras. */

export function formPartnership(world, a, b) {
  a.partnerId = b.id;
  b.partnerId = a.id;
  remember(world, a, `Started a relationship with ${fullName(b)}.`);
  remember(world, b, `Started a relationship with ${fullName(a)}.`);
  world.record(`${fullName(a)} and ${fullName(b)} are now a couple.`, {
    characters: [a.id, b.id],
    importance: 'major',
    kind: 'romance',
  });
}

export function breakUp(world, a, b) {
  const wasMarried = a.married;
  a.partnerId = b.partnerId = null;
  a.married = b.married = false;
  const word = wasMarried ? 'divorced' : 'broke up';
  remember(world, a, `${wasMarried ? 'Divorced' : 'Broke up with'} ${fullName(b)}.`);
  remember(world, b, `${wasMarried ? 'Divorced' : 'Broke up with'} ${fullName(a)}.`);
  world.record(`${fullName(a)} and ${fullName(b)} ${word}.`, {
    characters: [a.id, b.id],
    importance: 'major',
    kind: 'romance',
  });
}

export function marry(world, a, b) {
  a.married = b.married = true;
  if (a.householdId !== b.householdId) moveIntoHousehold(world, b, a.householdId);
  if (world.era.marriage?.takeSurname && b.sex === 'female' && a.sex === 'male') b.lastName = a.lastName;
  remember(world, a, `Married ${fullName(b)}.`);
  remember(world, b, `Married ${fullName(a)}.`);
  world.record(`💍 ${fullName(a)} and ${fullName(b)} got married!`, {
    characters: [a.id, b.id],
    importance: 'major',
    kind: 'romance',
  });
}

/** Move a character (and any of their dependants) into another household. */
export function moveIntoHousehold(world, character, householdId) {
  const from = world.households.get(character.householdId);
  const to = world.households.get(householdId);
  if (!to || from === to) return;

  const movers = [character];
  for (const childId of character.childIds) {
    const child = world.getCharacter(childId);
    if (child?.alive && child.householdId === from?.id && !['adult', 'elder'].includes(stageOf(world, child))) movers.push(child);
  }
  for (const m of movers) {
    if (from) from.memberIds = from.memberIds.filter((id) => id !== m.id);
    to.memberIds.push(m.id);
    m.householdId = to.id;
  }
  // An emptied household's savings come along.
  if (from && from.memberIds.length === 0) {
    to.funds += from.funds;
    from.funds = 0;
  }
}

export function canHaveChildren(world, a, b) {
  const mother = a.sex === 'female' ? a : b.sex === 'female' ? b : null;
  const father = mother === a ? b : a;
  if (!mother || father.sex === mother.sex) return 'needs a mother and a father';
  if (mother.pregnancy) return `${mother.firstName} is already expecting`;
  if (ageInYears(world, mother) > world.era.fertility.maxAge) return 'too old to have children';
  if (stageOf(world, mother) !== 'adult' || !['adult', 'elder'].includes(stageOf(world, father))) return 'too young';
  return true;
}

export function conceive(world, a, b) {
  const mother = a.sex === 'female' ? a : b;
  const father = mother === a ? b : a;
  mother.pregnancy = { dueDay: world.clock.day + world.era.fertility.pregnancyDays, otherParentId: father.id };
  world.record(`🍼 ${fullName(mother)} and ${fullName(father)} are expecting a baby!`, {
    characters: [mother.id, father.id],
    importance: 'major',
    kind: 'family',
  });
}

export function giveBirth(world, mother) {
  const { rng, era } = world;
  const father = world.getCharacter(mother.pregnancy?.otherParentId);
  mother.pregnancy = null;
  const sex = rng.chance(0.5) ? 'female' : 'male';
  const siblingNames = new Set(mother.childIds.map((id) => world.getCharacter(id)?.firstName));
  const pool = era.names[sex].filter((n) => !siblingNames.has(n));
  const lastName = era.marriage?.childSurname === 'mother' || !father ? mother.lastName : father.lastName;

  const baby = createCharacter(world, {
    firstName: rng.pick(pool.length ? pool : era.names[sex]),
    lastName,
    sex,
    ageYears: 0,
    householdId: mother.householdId,
    locationId: world.households.get(mother.householdId)?.homeId ?? mother.locationId,
    parentIds: [mother.id, father?.id].filter(Boolean),
  });
  world.households.get(mother.householdId)?.memberIds.push(baby.id);

  for (const parent of [mother, father].filter(Boolean)) {
    // Siblings first, so they are linked before this baby joins the list.
    for (const sibId of parent.childIds) {
      const sib = world.getCharacter(sibId);
      if (sib?.alive && !baby.relationships[sib.id]) setRelationship(baby, sib, { friendship: 30, romance: 0 });
    }
    parent.childIds.push(baby.id);
    setRelationship(baby, parent, { friendship: 60, romance: 0 });
    remember(world, parent, `Welcomed a baby, ${baby.firstName}.`);
  }
  world.record(`👶 ${fullName(mother)}${father ? ` and ${father.firstName}` : ''} welcomed baby ${baby.firstName}!`, {
    characters: [mother.id, father?.id, baby.id].filter(Boolean),
    importance: 'major',
    kind: 'family',
  });
  world.bus.emit('birth', { characterId: baby.id });
  return baby;
}
