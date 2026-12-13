import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERAS } from '../src/eras/index.js';
import { defineEra } from '../src/eras/defineEra.js';
import { modern } from '../src/eras/modern/index.js';
import { createGame } from '../src/game.js';
import { moodScore } from '../src/sim/needs.js';

for (const era of ERAS) {
  test(`${era.id}: a world survives 60 simulated days in good shape`, () => {
    const { world, sim } = createGame({ eraId: era.id, seed: `health-${era.id}` });
    const starting = world.livingCharacters().length;
    const starved = [];
    world.bus.on('log', (e) => e.text.includes('starvation') && starved.push(e.text));
    sim.runDays(60);

    const living = world.livingCharacters();
    assert.ok(living.length >= starting * 0.6, 'population should not collapse');
    assert.deepEqual(starved, [], 'nobody should starve');
    const avgMood = living.reduce((s, c) => s + moodScore(c), 0) / living.length;
    assert.ok(avgMood > 50, `average mood ${avgMood.toFixed(0)} should be decent`);
    for (const c of living) for (const v of Object.values(c.needs)) assert.ok(v >= 0 && v <= 100);
  });

  test(`${era.id}: every action can be scored without throwing`, async () => {
    const { rankOptions } = await import('../src/sim/ai/utility.js');
    const { world, sim } = createGame({ eraId: era.id, seed: 3 });
    for (let hour = 0; hour < 48; hour += 5) {
      sim.runHours(5);
      for (const c of world.livingCharacters()) rankOptions(world, c);
    }
  });
}

test('defineEra rejects broken era data with helpful messages', () => {
  const broken = {
    ...modern,
    id: 'broken',
    actions: modern.actions.filter((a) => !['wait', 'passOut'].includes(a.id) && !a.tags.includes('food')),
    jobs: [{ id: 'ghost', title: 'Ghost', locationId: 'nowhere', wage: 1, skill: 'haunting', hours: [0, 1] }],
  };
  assert.throws(() => defineEra(broken), (err) => {
    assert.match(err.message, /unknown location "nowhere"/);
    assert.match(err.message, /unknown skill "haunting"/);
    assert.match(err.message, /no free, always-available food/);
    return true;
  });
});
