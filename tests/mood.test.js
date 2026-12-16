import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { World } from '../src/core/world.js';
import { ERAS } from '../src/eras/index.js';
import { possess, enqueue } from '../src/sim/control.js';
import { stageOf } from '../src/sim/lifeStages.js';
import { homeOf } from '../src/sim/locations.js';
import { canPerform, startActivity } from '../src/sim/actions/engine.js';
import { addMoodlet, moodScore, dominantEmotion, activeMoodlets, feel } from '../src/sim/mood.js';
import { objectActions, objectsAt, setBroken, isBroken, mayUseObjectsAt } from '../src/sim/objects.js';

/** An adult at home, in control, with nothing going on. */
function setup(eraId = 'modern', seed = 5) {
  const game = createGame({ eraId, seed });
  const { world } = game;
  const hero = world.livingCharacters().find((c) => stageOf(world, c) === 'adult');
  possess(world, hero.id);
  hero.activity = null;
  hero.queue = [];
  hero.locationId = homeOf(world, hero);
  return { ...game, world, hero, home: hero.locationId };
}

const objectAt = (world, locationId, kind) => objectsAt(world, locationId).find((o) => o.piece.kind === kind);
const ref = (o) => ({ locationId: o.locationId, furnitureId: o.furnitureId });

/** Tick until the hero has finished `actionId` (or give up). */
function runUntilDone(game, hero, actionId, maxTicks = 80) {
  for (let i = 0; i < maxTicks; i++) {
    game.sim.tick();
    if (hero.lastActionId === actionId && !hero.activity) return true;
  }
  return false;
}

test('feelings add up to a mood and wear off', () => {
  const { world, hero, sim } = setup();
  for (const id of Object.keys(hero.needs)) hero.needs[id] = 60;
  hero.moodlets = [];
  const before = moodScore(hero);
  addMoodlet(world, hero, feel('inspired', 'Saw a sunset', 12, 1));
  assert.equal(moodScore(hero), before + 12);
  assert.equal(dominantEmotion(hero).id, 'inspired');
  addMoodlet(world, hero, feel('angry', 'Stubbed a toe', -20, 1));
  assert.equal(dominantEmotion(hero).id, 'angry', 'the stronger feeling wins');
  for (let i = 0; i < 8; i++) sim.tick();
  assert.equal(hero.moodlets.length, 0, 'both wore off after an hour');
});

test('needs show up as feelings too', () => {
  const { hero } = setup();
  hero.moodlets = [];
  hero.needs.hunger = 5;
  const hungry = activeMoodlets(hero).find((m) => m.need === 'hunger');
  assert.equal(hungry.label, 'Starving');
  assert.ok(hungry.value < 0);
  hero.needs.hunger = 95;
  assert.ok(activeMoodlets(hero).find((m) => m.need === 'hunger').value > 0);
});

test('objects offer the things you can do with them', () => {
  const { world, hero, home } = setup();
  const tv = objectAt(world, home, 'tv');
  const tvActions = objectActions(world, hero, ref(tv)).map((a) => a.id);
  assert.ok(tvActions.includes('watchComedy'));
  assert.ok(tvActions.includes('videoGames'));
  assert.ok(!tvActions.includes('chat'), 'plain conversation is not something a TV offers');
  const table = objectAt(world, home, 'diningTable');
  assert.ok(objectActions(world, hero, ref(table)).some((a) => a.id === 'boardGame'));
  const park = objectAt(world, 'park', 'lawn');
  assert.ok(objectActions(world, hero, ref(park)).some((a) => a.id === 'picnic'));
  // Place-bound actions stay put: no café meal at your own dining table.
  assert.ok(!objectActions(world, hero, ref(table)).some((a) => a.id === 'cafe'));
});

test('using an object pins the activity to it and leaves a feeling', () => {
  const game = setup();
  const { world, hero, home } = game;
  hero.moodlets = [];
  const tv = objectAt(world, home, 'tv');
  const result = enqueue(world, hero.id, 'watchComedy', null, { now: true, object: ref(tv) });
  assert.ok(result.ok, result.reason);
  game.sim.tick();
  assert.equal(hero.activity.actionId, 'watchComedy');
  assert.deepEqual(hero.activity.object, ref(tv));
  const seat = world.era.buildings.types[world.locations.get(home).building].furnitureById[hero.activity.spot.furnitureId];
  assert.ok(['sofa', 'armchair'].includes(seat.kind), `watched from the ${seat.kind}`);
  assert.ok(runUntilDone(game, hero, 'watchComedy'));
  assert.ok(hero.moodlets.some((m) => m.label === 'Laughed till it hurt' && m.value > 0));
});

test('broken things block their actions until repaired', () => {
  const game = setup();
  const { world, hero, home } = game;
  const stove = objectAt(world, home, 'stove');
  setBroken(world, home, stove.furnitureId, true);
  const cook = world.era.actionsById.cook;
  hero.needs.hunger = 30;
  const check = canPerform(world, hero, cook);
  assert.equal(check.ok, false);
  assert.match(check.reason, /broken/);
  assert.equal(canPerform(world, hero, cook, null, { object: ref(stove) }).ok, false);
  assert.ok(objectActions(world, hero, ref(stove)).some((a) => a.repairs), 'the menu offers a repair');

  hero.needs.energy = 90;
  world.households.get(hero.householdId).funds = 500;
  const ok = enqueue(world, hero.id, 'callRepair', null, { now: true, object: ref(stove) });
  assert.ok(ok.ok, ok.reason);
  assert.ok(runUntilDone(game, hero, 'callRepair'));
  assert.equal(isBroken(world, home, stove.furnitureId), false);
  hero.needs.hunger = 30;
  assert.ok(canPerform(world, hero, cook).ok, canPerform(world, hero, cook).reason);
});

test('the AI repairs things on its own', () => {
  const game = createGame({ eraId: 'modern', seed: 9 });
  const { world } = game;
  const home = [...world.households.values()][0].homeId;
  const stove = objectAt(world, home, 'stove');
  setBroken(world, home, stove.furnitureId, true);
  game.sim.runDays(3);
  assert.equal(isBroken(world, home, stove.furnitureId), false, 'someone fixed the stove within three days');
});

test("you need an invitation to use other people's things", () => {
  const { world, hero } = setup();
  const strangers = [...world.households.values()].find((h) => h.id !== hero.householdId && h.memberIds.every((id) => !hero.relationships[id] || hero.relationships[id].friendship < 30));
  assert.match(String(mayUseObjectsAt(world, hero, strangers.homeId)), /invitation/);
  assert.equal(mayUseObjectsAt(world, hero, 'park'), true);
  const tv = objectAt(world, strangers.homeId, 'tv');
  assert.equal(canPerform(world, hero, world.era.actionsById.watchComedy, null, { object: ref(tv) }).ok, false);
});

test('social object actions need the other person there', () => {
  const { world, hero, home } = setup();
  const table = objectAt(world, home, 'diningTable');
  const other = world.livingCharacters().find((c) => c.householdId !== hero.householdId && stageOf(world, c) === 'adult');
  other.activity = null;
  other.locationId = 'park';
  const game = world.era.actionsById.boardGame;
  assert.match(canPerform(world, hero, game, other, { object: ref(table) }).reason, /isn't there/);
  other.locationId = home;
  assert.ok(canPerform(world, hero, game, other, { object: ref(table) }).ok);
});

test('traits colour how activities feel', () => {
  const game = setup();
  const { world, hero } = game;
  hero.traits = ['bookworm'];
  hero.moodlets = [];
  hero.needs.fun = 40;
  assert.ok(enqueue(world, hero.id, 'read', null, { now: true }).ok);
  assert.ok(runUntilDone(game, hero, 'read'));
  assert.ok(hero.moodlets.some((m) => m.label === 'Loved that (Bookworm)'));
});

test('feelings and object state survive save and load', () => {
  const { world, hero, home } = setup();
  addMoodlet(world, hero, feel('playful', 'Saved feeling', 7, 10));
  setBroken(world, home, objectAt(world, home, 'shower').furnitureId, true);
  const loaded = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())), (id) => ERAS.find((e) => e.id === id));
  assert.ok(loaded.getCharacter(hero.id).moodlets.some((m) => m.label === 'Saved feeling'));
  assert.ok(isBroken(loaded, home, objectAt(world, home, 'shower').furnitureId));
});

test('a few days of life brings good and bad feelings in both eras', () => {
  for (const eraId of ['modern', 'medieval']) {
    const game = createGame({ eraId, seed: 21 });
    const seen = { pos: 0, neg: 0 };
    game.world.bus.on('moodlet', ({ moodlet }) => (moodlet.value > 0 ? seen.pos++ : seen.neg++));
    game.sim.runDays(4);
    assert.ok(seen.pos > 50, `${eraId}: plenty of good feelings (${seen.pos})`);
    assert.ok(seen.neg > 5, `${eraId}: some bad ones too (${seen.neg})`);
  }
});

test('medieval homes have their own things to do', () => {
  const { world, hero, home } = setup('medieval', 3);
  const hearth = objectAt(world, home, 'hearth');
  const ids = objectActions(world, hero, ref(hearth)).map((a) => a.id);
  for (const id of ['pottage', 'warmUp', 'stories']) assert.ok(ids.includes(id), `hearth offers ${id}`);
  const river = objectAt(world, 'river', 'shallows');
  assert.ok(objectActions(world, hero, ref(river)).some((a) => a.id === 'fish'));
});
