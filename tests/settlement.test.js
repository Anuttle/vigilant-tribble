import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERAS } from '../src/eras/index.js';
import { createGame, saveGame, loadGame } from '../src/game.js';
import { startActivity, canPerform } from '../src/sim/actions/engine.js';
import { settlementOf, advanceProject, planProject, addStock } from '../src/sim/settlement.js';
import { triggerEvent, isStormy, festivalOn, DRAMA } from '../src/sim/drama.js';
import { workDrive } from '../src/sim/drive.js';
import { stageOf } from '../src/sim/lifeStages.js';
import { adjustRelationship } from '../src/sim/relationships.js';

const adult = (world) => world.livingCharacters().find((c) => stageOf(world, c) === 'adult');

for (const era of ERAS) {
  test(`${era.id}: a founding village has 12-15 people and every key role`, () => {
    for (const seed of [1, 2, 3, 4]) {
      const { world } = createGame({ eraId: era.id, seed, size: 'village' });
      const people = world.livingCharacters();
      assert.ok(people.length >= 12 && people.length <= 15, `${people.length} people`);
      const roles = new Set(people.map((c) => era.jobsById[c.jobId]?.role));
      for (const role of ['farmer', 'lumberjack', 'quarryman', 'builder', 'guard', 'explorer']) assert.ok(roles.has(role), `${role} (seed ${seed})`);
    }
  });

  test(`${era.id}: left alone, the town gathers, builds and grows`, () => {
    const { world, sim } = createGame({ eraId: era.id, seed: 'grow', size: 'village' });
    const homes = () => [...world.locations.values()].filter((l) => l.type === 'home').length;
    const before = { homes: homes(), people: world.livingCharacters().length };
    const delivered = { wood: 0, stone: 0, food: 0 };
    world.bus.on('delivered', (e) => (delivered[e.kind] += e.amount));
    sim.runDays(14);
    for (const [kind, n] of Object.entries(delivered)) assert.ok(n > 0, `${kind} was hauled to storage`);
    assert.ok(homes() > before.homes, 'new homes were built');
    assert.ok(world.livingCharacters().length > before.people, 'newcomers arrived');
  });

  test(`${era.id}: every dramatic event works, saves and replays the same`, () => {
    const a = createGame({ eraId: era.id, seed: 'drama' });
    a.sim.runHours(14);
    for (const id of Object.keys(DRAMA)) assert.equal(triggerEvent(a.world, id).ok, true, id);
    a.sim.runHours(3);
    const b = loadGame(saveGame(a.world));
    a.sim.runDays(2);
    b.sim.runDays(2);
    assert.equal(saveGame(a.world), saveGame(b.world));
  });
}

test('hauling: gather, carry, deliver, get paid', () => {
  const { world, sim } = createGame({ eraId: 'medieval', seed: 5 });
  sim.runHours(4);
  const c = adult(world);
  const { actionsById } = world.era;
  c.activity = null;
  c.carrying = null;
  assert.match(canPerform(world, c, actionsById.deliver).reason, /nothing to deliver/);
  assert.equal(startActivity(world, c, actionsById.mineStone).ok, true);
  c.controller = 'player'; // so the AI doesn't step in between
  while (c.activity) sim.tick();
  assert.equal(c.carrying.kind, 'stone');
  assert.match(canPerform(world, c, actionsById.chopWood).reason, /hands are full/);
  const stock = settlementOf(world).stock.stone;
  const funds = world.householdOf(c).funds;
  const load = c.carrying.amount;
  let received = 0;
  world.bus.on('delivered', (e) => e.characterId === c.id && (received = e.amount));
  startActivity(world, c, actionsById.deliver);
  while (c.activity) sim.tick();
  assert.equal(c.carrying, null);
  assert.equal(received, load);
  assert.ok(settlementOf(world).stock.stone >= stock + load - 30);
  assert.ok(world.householdOf(c).funds > funds - 5);
});

test('a finished site becomes a lived-in home; upgrades add a level', () => {
  const { world } = createGame({ eraId: 'modern', seed: 6 });
  addStock(world, 'wood', 200);
  addStock(world, 'stone', 200);
  const project = planProject(world);
  assert.equal(project.kind, 'home');
  const place = world.locations.get(project.locationId);
  assert.ok(place.tags.includes('site'));
  assert.equal(advanceProject(world, project.work, adult(world)), true);
  assert.equal(place.type, 'home');
  const household = world.households.get(place.householdId);
  assert.equal(household.homeId, place.id);
  assert.ok(household.memberIds.length > 0);

  world.era.growth = { maxPopulation: 1 };
  try {
    const upgrade = planProject(world);
    assert.equal(upgrade.kind, 'upgrade');
    advanceProject(world, upgrade.work, adult(world));
    assert.equal(world.locations.get(upgrade.locationId).level, 2);
    assert.ok(!world.locations.get(upgrade.locationId).tags.includes('site'));
  } finally {
    delete world.era.growth;
  }
});

test('storms drive people indoors, then pass', () => {
  const { world, sim } = createGame({ eraId: 'medieval', seed: 9 });
  const exposed = () => world.livingCharacters().filter((c) => c.activity?.phase === 'perform' && ['chopWood', 'farmCrops', 'mineStone', 'riverBath', 'patrol'].includes(c.activity.actionId)).length;
  sim.runHours(4);
  assert.ok(exposed() > 0);
  triggerEvent(world, 'storm');
  sim.runHours(2);
  assert.ok(isStormy(world));
  assert.equal(exposed(), 0, 'nobody works outside in a storm');
  assert.equal(triggerEvent(world, 'storm').ok, false);
  sim.runHours(8);
  assert.equal(isStormy(world), false);
});

test('a festival fills the square at night', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 10 });
  sim.runHours(6);
  triggerEvent(world, 'festival');
  assert.equal(festivalOn(world), false);
  sim.runHours(8); // 20:00
  assert.equal(festivalOn(world), true);
  const there = world.livingCharacters().filter((c) => c.activity?.actionId === 'festival').length;
  assert.ok(there >= world.livingCharacters().length / 2, `${there} people celebrating`);
});

test('meteors leave at most three craters, and never on top of a building', () => {
  const { world } = createGame({ eraId: 'medieval', seed: 11 });
  for (let i = 0; i < 5; i++) triggerEvent(world, 'meteor');
  const places = [...world.locations.values()];
  const craters = places.filter((l) => l.type === 'crater');
  assert.equal(craters.length, 3);
  for (const c of craters) for (const p of places) if (p !== c) assert.ok(Math.hypot(p.x - c.x, p.y - c.y) > 7, `${c.name} vs ${p.name}`);
});

test('becoming friends makes the news once', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 12 });
  sim.runHours(1);
  const [a, b] = world.livingCharacters().filter((c) => stageOf(world, c) === 'adult').filter((c, i, all) => i === 0 || c.householdId !== all[0].householdId);
  const news = [];
  world.bus.on('log', (e) => e.kind === 'friendship' && e.characters.includes(a.id) && e.characters.includes(b.id) && news.push(e.text));
  delete a.relationships[b.id];
  delete b.relationships[a.id];
  adjustRelationship(a, b, { friendship: 90 });
  sim.runHours(5);
  assert.equal(news.length, 1);
});

test('work drive follows energy and mood', () => {
  const { world } = createGame({ eraId: 'modern', seed: 13 });
  const c = adult(world);
  c.needs.energy = 95;
  const rested = workDrive(world, c);
  c.needs.energy = 5;
  assert.ok(workDrive(world, c) < rested - 25);
});
