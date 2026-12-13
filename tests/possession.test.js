import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { possess, release, enqueue } from '../src/sim/control.js';
import { stageOf } from '../src/sim/lifeStages.js';

function adultOf(world) {
  return world.livingCharacters().find((c) => stageOf(world, c) === 'adult');
}

function finishCurrentActivity(world, sim, character) {
  for (let i = 0; i < 200 && character.activity; i++) sim.tick();
}

test('a possessed character with an empty queue waits for the player', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 7 });
  const hero = adultOf(world);
  possess(world, hero.id);
  finishCurrentActivity(world, sim, hero);
  sim.run(6);
  assert.equal(hero.activity, null, 'AI must not act for a possessed character');
});

test('the player queue drives a possessed character', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 7 });
  const hero = adultOf(world);
  possess(world, hero.id);
  hero.needs.hygiene = 10;
  const result = enqueue(world, hero.id, 'shower', null, { now: true });
  assert.equal(result.ok, true);
  sim.tick();
  assert.equal(hero.activity?.actionId, 'shower');
});

test('impossible queued actions are rejected with a reason', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 7 });
  const hero = adultOf(world);
  possess(world, hero.id);
  hero.needs.hunger = 99;
  const rejected = [];
  world.bus.on('playerActionRejected', (e) => rejected.push(e));
  enqueue(world, hero.id, 'sandwich', null, { now: true });
  sim.tick();
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason, /not hungry/);
});

test('possession is exclusive by default and release hands back to the AI', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 7 });
  const [a, b] = world.livingCharacters();
  possess(world, a.id);
  possess(world, b.id);
  assert.equal(a.controller, 'ai');
  assert.equal(b.controller, 'player');

  release(world, b.id);
  assert.equal(b.controller, 'ai');
  finishCurrentActivity(world, sim, b);
  sim.tick();
  assert.ok(b.activity, 'AI resumes control after release');
});

test('autonomyWhenIdle lets the AI fill gaps in the player queue', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 7 });
  const hero = adultOf(world);
  world.settings.autonomyWhenIdle = true;
  possess(world, hero.id);
  finishCurrentActivity(world, sim, hero);
  sim.tick();
  assert.ok(hero.activity);
});
