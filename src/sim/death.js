import { fullName, remember } from './character.js';
import { closeFamily } from './relationships.js';
import { stageOf } from './lifeStages.js';
import { moveIntoHousehold } from './family.js';
import { cancelActivity } from './actions/engine.js';

export function killCharacter(world, character, cause = 'old age') {
  if (!character.alive) return;
  const family = closeFamily(world, character);
  const wasPossessed = character.controller === 'player';

  character.alive = false;
  character.diedOnDay = world.clock.day;
  character.causeOfDeath = cause;
  character.activity = null;
  character.queue = [];
  character.jobId = null;
  character.carrying = null;
  character.controller = 'ai';

  const partner = world.getCharacter(character.partnerId);
  if (partner) {
    partner.partnerId = null;
    partner.married = false;
  }
  for (const other of world.livingCharacters()) {
    if (other.activity?.targetId === character.id) cancelActivity(world, other);
  }
  const household = world.households.get(character.householdId);
  if (household) household.memberIds = household.memberIds.filter((id) => id !== character.id);

  for (const relative of family) remember(world, relative, `Mourned the loss of ${fullName(character)}.`);
  world.record(`🕯️ ${fullName(character)} died (${cause}).`, {
    characters: [character.id],
    importance: 'major',
    kind: 'death',
  });
  if (household) rehomeDependents(world, household, family);
  world.bus.emit('death', { characterId: character.id, wasPossessed, heirs: family.map((c) => c.id) });
}

const isGuardian = (world, c) => ['adult', 'elder'].includes(stageOf(world, c));

/** If only children are left in a household, a relative or neighbour takes them in. */
export function rehomeDependents(world, household, relatives = []) {
  const members = household.memberIds.map((id) => world.getCharacter(id)).filter((c) => c?.alive);
  if (!members.length || members.some((c) => isGuardian(world, c))) return;

  const hasGuardian = (h) => h.memberIds.some((id) => isGuardian(world, world.getCharacter(id)));
  const familyHome = relatives
    .filter((r) => isGuardian(world, r) && r.householdId !== household.id)
    .map((r) => world.households.get(r.householdId))
    .find(Boolean);
  const neighbours = [...world.households.values()].filter((h) => h.id !== household.id && hasGuardian(h));
  const newHome = familyHome ?? world.rng.weighted(neighbours, (h) => Math.max(1, h.funds));
  if (!newHome) return;

  for (const child of members) {
    moveIntoHousehold(world, child, newHome.id);
    remember(world, child, `Went to live with the ${newHome.name} family.`);
  }
  world.record(`The ${newHome.name} family took in ${members.map((c) => c.firstName).join(' and ')}.`, {
    characters: members.map((c) => c.id),
    importance: 'major',
    kind: 'family',
  });
}
