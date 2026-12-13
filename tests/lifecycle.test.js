import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { stageOf } from '../src/sim/lifeStages.js';
import { conceive } from '../src/sim/family.js';
import { killCharacter } from '../src/sim/death.js';
import { startActivity, progressActivity } from '../src/sim/actions/engine.js';
import { getRelationship } from '../src/sim/relationships.js';

const adults = (world) => world.livingCharacters().filter((c) => stageOf(world, c) === 'adult');

test('pregnancy leads to a birth with linked family', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 11 });
  const mother = adults(world).find((c) => c.sex === 'female' && c.partnerId);
  const father = world.getCharacter(mother.partnerId);
  conceive(world, mother, father);
  sim.runDays(world.era.fertility.pregnancyDays + 1);

  const baby = world.getCharacter(mother.childIds.at(-1));
  assert.ok(baby, 'a baby is born');
  assert.equal(stageOf(world, baby), 'baby');
  assert.deepEqual(baby.parentIds, [mother.id, father.id]);
  assert.ok(world.households.get(mother.householdId).memberIds.includes(baby.id));
});

test('characters age into new life stages', () => {
  const { world, sim } = createGame({ eraId: 'medieval', seed: 5 });
  const kid = world.livingCharacters().find((c) => stageOf(world, c) === 'child');
  const teenAt = world.era.lifeStages.find((s) => s.id === 'teen').from;
  kid.birthDay = world.clock.minutes / 1440 - (teenAt - 0.1) * world.era.daysPerYear; // just shy of teen
  assert.equal(stageOf(world, kid), 'child');
  const announced = [];
  world.bus.on('log', (e) => e.kind === 'aging' && e.characters.includes(kid.id) && announced.push(e.text));
  sim.runDays(world.era.daysPerYear * 0.2);
  assert.equal(stageOf(world, kid), 'teen');
  assert.equal(announced.length, 1);
});

test('orphaned children are taken in by another household', () => {
  const { world } = createGame({ eraId: 'modern', seed: 11 });
  const kid = world.livingCharacters().find((c) => stageOf(world, c) === 'child' && c.parentIds.length);
  const oldHome = kid.householdId;
  for (const id of world.households.get(oldHome).memberIds.slice()) {
    const c = world.getCharacter(id);
    if (['adult', 'elder', 'teen'].includes(stageOf(world, c))) killCharacter(world, c, 'test');
  }
  assert.notEqual(kid.householdId, oldHome);
});

test('social interactions change relationships for both people', () => {
  const { world } = createGame({ eraId: 'modern', seed: 2 });
  const [a, b] = adults(world);
  b.activity = null;
  a.locationId = b.locationId;
  a.activity = null;
  const before = getRelationship(a, b.id).friendship;
  const started = startActivity(world, a, world.era.actionsById.chat, b);
  assert.equal(started.ok, true);
  while (a.activity) progressActivity(world, a, world.tickMinutes);
  assert.notEqual(getRelationship(a, b.id).friendship, before);
  assert.equal(getRelationship(b, a.id).friendship, getRelationship(a, b.id).friendship);
});

test('an interaction stops if the other person dies mid-way', () => {
  const { world } = createGame({ eraId: 'modern', seed: 2 });
  const [a, b] = adults(world);
  b.activity = null;
  a.activity = null;
  a.locationId = b.locationId;
  startActivity(world, a, world.era.actionsById.chat, b);
  killCharacter(world, b, 'test');
  progressActivity(world, a, world.tickMinutes);
  assert.equal(a.activity, null);
});
